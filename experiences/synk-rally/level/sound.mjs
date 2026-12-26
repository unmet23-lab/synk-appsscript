// 흑백의 밤의 소리. 음악은 없다. 문장이 가장 앞에 있고, 알아들으면 젤리에 불이 차오르며 가로등의 스위치가 앞으로 달려가며 하나씩 딸깍 켜진다.
// 문장을 알아들을 때마다 음이 한 칸씩 올라가, 시청에 닿을 때쯤이면 내가 켠 불만큼의 가락이 된다. 교통 방송은 좁은 라디오 소리로 들린다.
// 시각은 모두 now()로만 잰다. 그래서 같은 판을 진짜로도, 영상으로 뽑을 때 미리 계산으로도 똑같이 낼 수 있다.
import { BAR, NAP, clamp, mix, smooth } from '../road.mjs';
import { cave as hall, hang, last as till, loop, master, motor, reel } from '../desk.mjs';
import { due, glow } from '../sim.mjs';
import { json } from '../view/art.mjs';
import { SAY } from './calls.mjs';

const HERE = new URL('./assets/', import.meta.url), db = (v) => 10 ** (v / 20), OUT = 0.8, STEP = [0, 2, 4, 7, 9, 12, 14, 16];          // STEP: 문장을 알아들을 때마다 오르는 음
export async function load({ base = HERE } = {}) {
  const v = json('voice.json', base), s = json('sfx.json', base), [vm, sm, vb, sb] = await Promise.all([v, s, reel('voice.mp3', base, 32000, v.then(till)), reel('sfx.mp3', base, 44100, s.then(till))]); return { vm, sm, vb, sb, more: Promise.resolve() };
}
/** 쉬운 말로 한 번 더 부를 때의 녹음 */
const EASY = (p) => (p.kind === 'turn' ? (p.dir < 0 ? 'L' : 'R') : p.kind === 'after' || p.kind === 'fork' ? p.kind + (p.dir < 0 ? 'L' : 'R') : p.kind);

const AIR = new RegExp(`^(radio|${Object.values(SAY).filter((c) => c.who === 'radio').map((c) => c.id).join('|')})`);          // 라디오로 들리는 줄

export function sound(ctx, data, { now = () => ctx.currentTime, mute = false } = {}) {
  const N = (k, v = {}) => { const n = ctx[`create${k}`](); for (const [q, x] of Object.entries(v)) if (n[q] instanceof AudioParam) n[q].value = x; else n[q] = x; return n; }, chain = (...a) => { for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]); return a[0]; };
  const last = new Map(), to = (p, v, tau = 0.05, t = now()) => { const q = last.get(p); if (q !== undefined && Math.abs(q - v) < Math.max(1e-4, Math.abs(v) * 0.008)) return; last.set(p, v); p.setTargetAtTime(v, t, tau); };
  const out = master(ctx, N, { gain: mute ? 0 : OUT, last: 0.95 });
  const CAR = 1.4, FX = 1.35, car = N('Gain', { gain: CAR }), amb = N('Gain', { gain: 1 }), hole = N('BiquadFilter', { type: 'peaking', frequency: 1900, Q: 0.6, gain: 0 }), fx = N('Gain', { gain: FX }), dent = N('BiquadFilter', { type: 'peaking', frequency: 2300, Q: 0.5, gain: 0 }), voice = N('Gain', { gain: 0.92 }), vhi = N('BiquadFilter', { type: 'highshelf', frequency: 3600, gain: 2 }); chain(car, hole, out); chain(fx, dent, out); chain(amb, out); chain(voice, vhi, out);
  // 교통 방송: 작은 스피커를 지난 좁은 소리
  const radio = N('Gain', { gain: 1.5 }), clip = N('WaveShaper', { oversample: '2x' }); { const c = new Float32Array(257); for (let i = 0; i < 257; i++) c[i] = Math.tanh((i / 128 - 1) * 2.1) / Math.tanh(2.1); clip.curve = c; } chain(radio, N('BiquadFilter', { type: 'highpass', frequency: 520, Q: 0.9 }), clip, N('BiquadFilter', { type: 'peaking', frequency: 1600, Q: 0.9, gain: 7 }), N('BiquadFilter', { type: 'lowpass', frequency: 3000, Q: 0.9 }), N('Gain', { gain: 0.33 }), vhi);
  // 터널의 울림
  const wet = N('Gain', { gain: 0 }), room = N('Convolver'); room.buffer = hall(ctx, { long: 1.9, fade: 3.4, dark: [0.5, 0.1, 1], taps: [[0.019, 0.6], [0.041, 0.45], [0.067, 0.3]], seed: 11 }); chain(car, wet); chain(fx, wet); { const v = N('Gain', { gain: 0.5 }); chain(voice, v, wet); } chain(wet, room, N('Gain', { gain: 0.8 }), out);

  let live = null, talk = null, quiet = 0, gone = false, n = 0, shone = 1, was = null, inside = null, bend = 0; const told = new Set(), seed = { v: 7 }, rnd = () => { seed.v = (seed.v * 16807) % 2147483647; return seed.v / 2147483647; };
  const shot = (name, { gain = 1, rate = 1, pan = 0, when = now(), cut = 0, bus = fx, len, loose = 0.03 } = {}) => { const m = data.sm[name]; if (!m || gone) return; const s = ctx.createBufferSource(), g = N('Gain', { gain: gain * (1 + (rnd() - 0.5) * 0.16) }); s.buffer = data.sb; s.playbackRate.value = rate * (1 + (rnd() - 0.5) * 2 * loose); let tail = g; if (cut) { const f = N('BiquadFilter', { type: 'lowpass', frequency: cut }); g.connect(f); tail = f; } if (pan && ctx.createStereoPanner) { const p = N('StereoPanner', { pan: clamp(pan, -1, 1) }); tail.connect(p); tail = p; } s.connect(g); tail.connect(bus); const at = Math.max(when, now()); if (len) { g.gain.setValueAtTime(g.gain.value, at + len * 0.35); g.gain.linearRampToValueAtTime(0, at + len); } s.start(at, m.t, len ?? m.d); };
  const ring = (name, ...mid) => { const { s, g } = loop(ctx, N, data, name, now()); chain(s, ...mid, g, car); return { s, g: g.gain, r: s.playbackRate, out: g }; };
  function begin() {
    const low = N('BiquadFilter', { type: 'lowpass', frequency: 1500, Q: 0.4 }), skid = N('BiquadFilter', { type: 'lowpass', frequency: 700, Q: 0.5 }), engine = motor(N, ring, to, 0.34);
    live = { engine, eng: engine.eng, eng2: engine.eng2, roll: ring('road', N('BiquadFilter', { type: 'highpass', frequency: 170 }), low), low, spray: ring('spray', N('BiquadFilter', { type: 'bandpass', frequency: 1900, Q: 0.5 })), drift: ring('drift', skid), skid, gale: ring('gale', N('BiquadFilter', { type: 'highpass', frequency: 260 })), night: ring('night'), fall: ring('fall') }; for (const k of ['night', 'fall']) { live[k].out.disconnect(); live[k].out.connect(amb); }
  }
  const busy = () => talk && now() < talk.end;
  /** 한 줄 말한다. 앞길을 말하는 줄은 하던 말을 끊는다 */
  function say(id, { strong = false, when = now(), gain = 1 } = {}) {
    const m = data.vm[id]; if (!m || gone) return null; if (busy()) { if (!strong) return null; talk.g.gain.cancelScheduledValues(now()); talk.g.gain.setTargetAtTime(0, now(), 0.02); }
    const air = AIR.test(id), s = ctx.createBufferSource(), g = N('Gain', { gain }); s.buffer = data.vb; chain(s, g, air ? radio : voice); if (air) shot(id === 'radio-on' ? 'tuner' : 'key', { gain: id === 'radio-on' ? 0.6 : 0.35, when: id === 'radio-on' ? Math.max(now(), when - 0.16) : when, cut: 3200 }); s.start(when, m.t, m.d + 0.03); talk = { id, s, g, start: when, end: when + m.d }; quiet = when + m.d; if (air && id !== 'radio-on') shot('tuner', { gain: 0.3, rate: 1.3, when: when + m.d + 0.02, cut: 3000, len: 0.22 }); return m;
  }
  /** 가로등이 옆을 스치는 바람. 쪽을 번갈아 지나가니 빠르기가 귀로 들린다 */
  function pass(side, v, loud = 1, low = 1) {
    const m = data.sm.wind; if (!m) return; const t = now(), s = ctx.createBufferSource(), g = N('Gain', { gain: 0 }), f = N('BiquadFilter', { type: 'bandpass', frequency: 1500, Q: 0.7 }), n = clamp(4.6 / Math.max(v, 8), 0.1, 0.3) * (low < 1 ? 1.6 : 1), chainEnd = ctx.createStereoPanner ? N('StereoPanner', { pan: side * 0.8 }) : N('Gain'); s.buffer = data.sb; s.playbackRate.value = 1.1 + v * 0.012 + rnd() * 0.12; f.frequency.setValueAtTime(1700 * low, t); f.frequency.linearRampToValueAtTime(800 * low, t + n * 2.2);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(clamp(v / 32, 0, 1.2) ** 2 * 0.75 * loud, t + n * 0.55); g.gain.linearRampToValueAtTime(0, t + n * 2.2); chain(s, f, g, chainEnd, car); s.start(t, m.t + rnd() * (m.d - 1), n * 5);
  }
  /** 불이 켜지는 물결: 가로등 자리마다 스위치가 딸깍이며 앞으로 달려가고, 셋에 하나는 불꽃이 유리를 채운다 */
  function wave(g, e) { const t = now(); for (let i = Math.max(0, Math.ceil((e.from - 24) / 17)), s; (s = 24 + i * 17) <= e.to; i++) { const k = 1 / (1 + Math.max(0, s - g.s) / 58), pan = (i % 2 ? 0.55 : -0.55) * k; shot(`lamp${i % 3}`, { gain: 0.72 * k * (0.5 + e.level * 0.5), rate: [0.90, 1.04, 0.97, 1.12][i % 4], pan, cut: 1500 + 5200 * k, when: t }); if (i % 3 === 0) shot('flame', { gain: 0.42 * k * e.level, rate: 1.08 + 0.06 * (i % 4), pan: pan * 0.7, cut: 1200 + 4200 * k, when: t + 0.02 }); } }
  /** 알아들은 문장 하나에 음이 한 칸씩 오른다: 밑음, 다섯째 음, 한 옥타브 위 */
  function rise(when, level) { const k = STEP[n++ % STEP.length]; for (const [up, late, loud] of [[0, 0, 1], [7, 0.13, 0.66], [12, 0.26, 0.5]]) shot('note', { gain: 0.62 * loud * (0.6 + 0.4 * level), rate: 2 ** ((k + up) / 12), when: when + late, pan: up ? 0.3 * (up > 7 ? -1 : 1) : 0, len: 1.7, loose: 0 }); }

  function step(g, dt, events) {
    if (gone) return; const t = now(); if (!live) begin(); const { lap } = g, p = lap.parts[g.ask], next = lap.calls[g.next]; let calling = false;
    for (const e of events) {
      if (e.type === 'call') { calling = true; if (g.talk.take) say(g.talk.take, { strong: true }); }
      else if (e.type === 'light') { if (e.level > 0.3) { shot('blop', { gain: 0.8, rate: 0.82 }); shot('flame', { gain: 1.1, rate: 0.88, when: t + 0.03 }); if (e.part) rise(t + 0.05, e.level); } }          // 젤리에 불이 차오른다
      else if (e.type === 'leap') { const k = clamp(e.power / 16, 0.6, 1.15); shot('jelly', { gain: 0.9 * k, rate: 0.96 + 0.08 * k }); shot('whoosh', { gain: 0.55 * k, rate: 1.15, when: t + 0.03 }); shot('rev', { gain: 0.20 * k, rate: 1.3 + 0.25 * k, bus: car, when: t + 0.02 }); }          // 말랑한 몸이 눌렸다 튀어 나간다
      else if (e.type === 'wave') wave(g, e);
      else if (e.type === 'bump' && e.board) { shot('land', { gain: 1.2, rate: 0.78, pan: e.side * 0.4 }); shot('planks', { gain: 1.0, rate: 0.86, pan: e.side * 0.4, when: t + 0.03 }); shot('squish', { gain: 0.5, rate: 0.8 }); }          // 가림판을 퍽 치고, 판이 덜컹 넘어가 눕는다
      else if (e.type === 'bump') { shot('bump', { gain: clamp(e.hit / 7, 0.35, 1.1), pan: e.side * 0.5 }); shot('squish', { gain: 0.8, rate: 0.8, pan: e.side * 0.4 }); shot('spray', { gain: 0.5, pan: e.side * 0.6, len: 0.4 }); }
      else if (e.type === 'touch') { shot('bump', { gain: 0.7, rate: 1.1, pan: e.side * 0.5 }); shot('squish', { gain: 0.5, rate: 0.95, pan: e.side * 0.3 }); }          // 다른 차와 톡 맞닿는다
      else if (e.type === 'boost') { shot('wind', { gain: 0.18 + e.power * 0.022, rate: 1.05 }); shot('jelly', { gain: 0.16 + e.power * 0.030, rate: 1.12 }); shot('rev', { gain: 0.10 + e.power * 0.014, rate: 1.4 + e.power * 0.02, bus: car }); }
      else if (e.type === 'cat') { shot('bump', { gain: 0.6, rate: 0.8, cut: 900 }); shot('spray', { gain: 1.7, rate: 0.8, len: 1.0 }); shot('spray', { gain: 0.9, rate: 1.1, pan: 0.35, when: t + 0.06, len: 0.7 }); shot('trickle', { gain: 0.9, when: t + 0.5 }); }          // 고인 물이 촤악 갈라지고, 물방울이 뒤늦게 떨어진다
      else if (e.type === 'pass' || e.type === 'passed') pass(e.side, e.type === 'pass' ? g.v : 24, e.who === 'jam' ? 2.0 : 3.2, 0.52);
      else if (e.type === 'train') { shot('arm', { gain: 1.1, rate: 0.94 }); shot('spray', { gain: 0.5, len: 0.4 }); }
      else if (e.type === 'side' && !e.ok) say('lost', { when: t + 0.35 });
      else if (e.type === 'finish') say('finish', { strong: true, when: t + 0.3 });
    }
    for (const q of lap.parts) if (q.kind === 'fast' && !told.has(q) && g.result[q.index].level > 0.3 && g.s > q.s0 + BAR) { told.add(q); shot('whoosh', { gain: 0.45, rate: 1.2 }); shot('arm', { gain: 1.0, when: t + 0.16, cut: 4200 }); }          // 차단기가 우리 뒤로 탁 내려온다
    for (const q of lap.parts) if (q.kind === 'slow' && !told.has(q) && g.s > q.s0 + NAP - 1) { told.add(q); if (g.result[q.index].level > 0.3) { shot('spray', { gain: 0.40, rate: 0.72, cut: 2200, len: 0.9 }); shot('trickle', { gain: 0.9, rate: clamp(0.5 + g.v * 0.02, 0.62, 0.95) }); } }          // 고인 물을 살살 가른다
    // 방송이 이어질 자리면 먼저 이름을 밝힌다
    const eta = next ? (due(g) - g.s) / Math.max(g.v, 1) : 9; if (next?.who === 'radio' && !told.has(next) && !busy() && !calling && t > quiet + 0.2 && eta > 0.9 && eta < data.vm['radio-on']?.d + 0.34) { told.add(next); say('radio-on', { when: t + 0.16 }); }
    // 손이 안 움직이면 쉬운 말로 한 번 더 부른다
    if (p && g.talk && !g.talk.twice && g.talk.call.index === p.call && !g.result[p.index].answer && t > quiet + (p.kind === 'after' ? 0.2 : 1.1) && (p.kind === 'after' ? g.s > p.gate + 12 && g.s < p.gate + 34 : ((p.kind === 'fork' ? p.s0 : p.s0 - 30) - g.s) / Math.max(g.v, 1) > 0.5)) { g.talk.twice = true; say(`easy-${EASY(p)}`, { strong: true }); }
    const speak = talk && t > talk.start - 0.1 && t < talk.end - 0.04 ? 1 : 0, tau = speak ? 0.05 : 0.25; to(car.gain, CAR * (speak ? 0.42 : 1), tau); to(hole.gain, speak ? -11 : 0, tau); to(fx.gain, FX * (speak ? db(-7) : 1), tau); to(dent.gain, speak ? -8 : 0, tau); to(amb.gain, speak ? 0.6 : 1, tau);
    const v = clamp(g.v / 34, 0, 1.4), zone = lap.zones[lap.zone[clamp(Math.floor(g.s + 4), 0, lap.length - 1)]].id; shone += ((glow(g, g.s) > 0.5 ? 1 : 0) - shone) * (1 - Math.exp(-dt / 0.12)); const go = 0.10 + 0.90 * v; to(live.roll.g, go * mix(0.30, 0.44, shone), 0.08); to(live.roll.r, 0.52 + g.v * 0.021 + g.boost * 0.012, 0.08); to(live.low.frequency, mix(900, 1500, shone) + g.v * 34, 0.1); live.engine.step(g, dt);          // 빨라질수록 구르는 소리가 높아진다
    const cave = zone === 'tunnel' ? 1 : 0, D = lap.deck, over = D ? smooth(clamp((g.s - D.from + 30) / 40, 0, 1)) * smooth(clamp((D.to + 20 - g.s) / 40, 0, 1)) : 0; to(live.gale.g, clamp(v, 0, 1.2) ** 1.8 * mix(0.22, 0.32, over) * (1 - cave * 0.8) + g.boost * 0.016, 0.12); to(live.gale.r, 0.78 + g.v * 0.013 + g.boost * 0.014, 0.1); to(live.night.g, mix(0.55, 0.16, clamp(v, 0, 1)) * (1 - cave), 0.4); to(live.fall.g, over * shone * 0.42, 0.35);
    if (cave !== inside) { if (inside !== null) shot('whoosh', { gain: cave ? 0.6 : 0.75, rate: cave ? 0.82 : 1.0 }); inside = cave; }          // 굴에 들고 날 때 공기가 한 번 밀린다
    if (was !== null && g.s > was && g.s - was < 6) {
      if (zone !== 'tunnel') for (let i = Math.max(0, Math.ceil((was + 1 - 24) / 17)); 24 + i * 17 <= g.s + 1; i++) if (g.v > 9) pass(i % 2 ? 1 : -1, g.v);
      if (D && g.s > D.from && g.s < D.to && Math.floor(g.s / 24) !== Math.floor(was / 24)) for (const [k, w] of [[1, 0], [0.7, 2.1 / Math.max(g.v, 8)]]) shot('bump', { gain: 0.3 * k * v, rate: 1.7, cut: 620, bus: car, when: t + w, len: 0.25 });          // 다리의 이음매: 앞바퀴와 뒷바퀴가 한 번씩
    }
    was = g.s; to(live.spray.g, clamp(g.slip * 0.9 + Math.abs(g.st) * v * 0.14, 0, 1) * mix(0.12, 0.42, shone), 0.05); to(live.spray.r, 0.82 + g.v * 0.007, 0.1); to(wet.gain, cave * 1.05, 0.12);
    { const turn = Math.abs(g.st - bend) / Math.max(dt, 1e-3); bend = g.st; to(live.drift.g, clamp(g.slip * 1.5 + Math.abs(g.st) * Math.min(1, g.v / 24) * 0.13 + Math.min(1, turn * 0.05) * Math.min(1, g.v / 20) * 0.12, 0, 1) * 0.34, 0.05); to(live.skid.frequency, 620 + 2300 * smooth(clamp(g.slip * 1.6, 0, 1)), 0.06); to(live.drift.r, 0.82 + g.v * 0.009 + g.slip * 0.10, 0.08); }          // 젖은 길을 비비며 감아 도는 바퀴
  }
  const LOOPS = ['eng', 'eng2', 'roll', 'spray', 'drift', 'gale', 'night', 'fall'];
  return {
    /** 첫 화면: 밤바람이 낮게 부는 언덕에서 엔진이 가르랑거리며 기다린다 */
    wait() { if (!live) begin(); to(live.night.g, 0.8, 0.5); live.engine.idle(); },
    go() { const t = now(); if (!live) begin(); shot('jelly', { gain: 0.9 }); shot('lift', { gain: 0.7 }); shot('rev', { gain: 0.5, rate: 1.05, bus: car, when: t + 0.04 }); say('go', { strong: true, when: t + 0.35 }); },
    solo(name) { for (const [k, q] of Object.entries({ car, fx, voice, amb })) if (k !== name) q.disconnect(); if (name !== 'voice') radio.disconnect(); },
    ctx, step, say, shot, data, get speaking() { return !!busy(); },
    get line() { return busy() ? talk.id : null; },
    /** 지금 나오는 말소리의 크기(0..1). 위의 앞길 줄이 이만큼 떨린다 */
    get energy() { const t = now(); if (!talk || t < talk.start || t > talk.end) return 0; const c = data.vb.getChannelData(0), i = Math.floor((data.vm[talk.id].t + t - talk.start) * data.vb.sampleRate); let e = 0; for (let k = 0; k < 800; k += 5) e += Math.abs(c[i + k] || 0); return clamp((e / 160) * 6.5, 0, 1); }, get song() { return null; },
    rest() { if (!live) return; for (const k of LOOPS) to(live[k].g, k === 'night' ? 0.3 : 0, 0.4); to(wet.gain, 0, 0.4); },
    mute(on) { to(out.gain, on ? 0 : OUT, 0.03); }, hush(on) { to(out.gain, on ? 0 : OUT, 0.08); },
    /** 이 판의 소리를 모두 거둔다. 하던 말도 거둬, 다시 떠날 때 첫 말과 겹치지 않는다 */
    end(tau) { if (gone) return; gone = true; hang(out, [talk?.s, ...LOOPS.map((k) => live?.[k].s)], now(), tau); },
  };
}
