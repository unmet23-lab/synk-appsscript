// 노래와 시계. 목소리와 반주를 한 번에 틀어 두고, 치면 목소리가 앞으로 오고 놓치면 멀어진다. 아주 끊지는 않는다.
import { grab } from './grab.mjs';
const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext, OFF = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
const db = (x) => 10 ** (x / 20);
/** 아이폰의 소리 자리. 무음 단추를 눌러 둔 전화에서도 들리게 한다. 놀이 셋이 한 곳에서 함께 세어, 앞 놀이의 소리가 줄어드는 사이 다음 놀이가 앉아도 마지막 놀이가 놓을 때만 앱이 쓰던 자리로 되돌린다. 그사이 앱이 다른 자리로 바꾸었으면 그대로 두고, 그 뒤에 앉는 놀이는 바뀐 자리를 돌려줄 자리로 적는다. 답은 놓는 손잡이다 */
function soundSeat() {
  const s = globalThis.navigator?.audioSession; if (!s) return () => {}; const all = globalThis[Symbol.for('synk.games.sound')] ??= { n: 0, was: null }; let mine = true;
  try { if (!all.n || s.type !== 'playback') all.was = s.type; s.type = 'playback'; } catch { /* 바꾸지 못하는 기기 */ } all.n += 1;
  return () => { if (!mine) return; mine = false; all.n -= 1; try { if (!all.n && s.type === 'playback') s.type = all.was; } catch { /* 바꾸지 못하는 기기 */ } };
}
const fetchTo = (url, rate) => grab(url, async (r) => { const data = await r.arrayBuffer(); return new Promise((done, fail) => { new OFF(1, 1, rate).decodeAudioData(data, done, fail); }); });
/** 파일 맨 앞에 심어 둔 짧은 표시음의 자리. 인코더가 앞에 붙이는 빈 소리의 길이가 브라우저마다 달라 여기서 잰다 */
export function markOf(data, rate, until = .4) {
  let top = 0; const n = Math.min(data.length, Math.round(rate * until)); for (let i = 0; i < n; i += 1) top = Math.max(top, Math.abs(data[i]));
  if (top < .05) return null; for (let i = 0; i < n; i += 1) if (Math.abs(data[i]) > top * .5) return i / rate; return null;
}
/** 목소리가 멀어질 때 남는 방의 울림 */
function room(ctx, seconds = 1.5) {
  const n = Math.round(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate); let s = 7;
  for (let c = 0; c < 2; c += 1) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i += 1) { s = (s * 16807) % 2147483647; const x = s / 1073741823.5 - 1, t = i / n; low += (x - low) * (.55 - .42 * t); d[i] = low * (1 - t) ** 3.2 * Math.min(1, i / (ctx.sampleRate * .008)); } }
  return b;
}

const OPEN = 20000;
/** 소리의 길. 손맛 영상을 소리까지 다시 섞을 때도 같은 길을 쓴다. lid는 반주 위에 덮는 뚜껑이다 */
export function wire(ctx, level = .92) {
  const out = ctx.createGain(), guard = ctx.createDynamicsCompressor(); guard.threshold.value = -5; guard.ratio.value = 9; guard.attack.value = .002; guard.release.value = .12; out.connect(guard); guard.connect(ctx.destination); out.gain.value = level;
  const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; n.connect(to); return n; }, front = g(1, out), far = ctx.createBiquadFilter(), farOut = g(0, out), wet = ctx.createConvolver(), wetOut = g(0, out), bed = g(1, out), backOut = g(1, bed), lid = ctx.createBiquadFilter(), hands = g(db(-10), out), solo = g(1, out), air = ctx.createConvolver();
  lid.type = 'lowpass'; lid.frequency.value = OPEN; lid.Q.value = .7; lid.connect(backOut); far.type = 'lowpass'; far.frequency.value = 850; far.Q.value = .4; far.connect(farOut); wet.normalize = true; wet.buffer = room(ctx); far.connect(wet); wet.connect(wetOut); 
  // 치는 소리도 노래와 한 방에서 난다. 마른 소리를 그대로 얹으면 노래 위에 따로 떠 있고, 이보다 넓히면 빠른 글자에서 번진다
  air.normalize = true; air.buffer = room(ctx, .6); hands.connect(air); air.connect(g(.30, out));
  return { ctx, out, front, far, farOut, wetOut, bed, backOut, lid, hands, solo, sung: new Set() };
}
/** 목소리의 자리. near 앞, half 숨 고르는 자리, far 멀리, gone 떼창(가수가 아주 물러난다. 희미하게라도 들리면 답을 불러 주는 셈이다). 값: 앞, 멀리, 울림, 옮겨 가는 시간 */
const PLACES = { near: [1, 0, 0, .006], half: [.62, .10, .10, .05], far: [0, .17, .34, .035], gone: [0, 0, 0, .12] };
const acts = {
  play(m, buf, marks, t, { where }) { const run = (b, mark, ...to) => { const s = m.ctx.createBufferSource(); s.buffer = b; for (const n of to) s.connect(n); const p = where + mark; if (p >= 0) s.start(t, p); else s.start(t - p, 0); return s; }; return { voice: run(buf.voice, marks.voice, m.front, m.far), back: run(buf.back, marks.back, m.lid) }; },
  voice(m, buf, marks, t, { where, ramp }) { const v = PLACES[where], k = Math.max(.0015, (ramp ?? v[3]) / 3); [m.front, m.farOut, m.wetOut].forEach((n, i) => { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(v[i], t, k); }); },
  /** 반주를 눌러 덮거나 연다. to 헤르츠까지 seconds에 걸쳐, back초 뒤에 다시 열린다 */
  lid(m, buf, marks, t, { to = OPEN, seconds = .012, back = 0 }) { const f = m.lid.frequency; f.cancelScheduledValues(t); if (seconds > .1) { f.setValueAtTime(9000, t); f.exponentialRampToValueAtTime(to, t + seconds); } else f.setTargetAtTime(to, t, seconds / 3); if (back) f.setTargetAtTime(OPEN, t + back, .09); },
  /** 치는 순간 반주가 살짝 비켜선다. 치는 소리를 더 키우지 않아도 손이 앞에 선다 */
  duck(m, buf, marks, t, { by = .7, hold = .05 }) { const g = m.bed.gain; g.cancelScheduledValues(t); g.setTargetAtTime(by, t, .003); g.setTargetAtTime(1, t + hold, .045); },
  /** 떼창에서 글자 하나를 불러낸다 */
  sing(m, buf, marks, t, { a, b, gain }) { const s = m.ctx.createBufferSource(), g = m.ctx.createGain(), long = Math.max(.09, b - a); s.buffer = buf.voice; s.connect(g); g.connect(m.solo); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .006); g.gain.setValueAtTime(gain, t + long - .02); g.gain.linearRampToValueAtTime(0, t + long + .05); s.start(t, marks.voice + a - .012, long + .08); m.last = g; const mine = { s, g }; m.sung.add(mine); s.onended = () => m.sung.delete(mine); },
  /** 불러낸 긴 글자를 손을 뗀 데서 거둔다 */
  hush(m, buf, marks, t) { const g = m.last?.gain; if (!g) return; m.last = null; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .03); },
  /** 노래를 멈추거나 다른 데로 옮길 때, 아직 불리고 있는 말을 모두 거둔다. 그대로 두면 새 판에 앞 판의 노랫소리가 겹친다 */
  cut(m, buf, marks, t) { for (const { s, g } of m.sung) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .008); try { s.stop(t + .06); } catch { /* 이미 끝났다 */ } } m.sung.clear(); m.last = null; },
  touch(m, buf, marks, t, { at, rate, gain }) { const s = m.ctx.createBufferSource(), g = m.ctx.createGain(); s.buffer = buf.bits; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(m.hands); s.start(t, at[0], at[1]); return s; },
  level(m, buf, marks, t, { to, k }) { m.out.gain.cancelScheduledValues(t); m.out.gain.setTargetAtTime(to, t, k); },
};
/** 적어 둔 일을 같은 길로 다시 섞는다. log: [{ t, act, ... }], from: 어느 때부터, 답: AudioBuffer */
export async function remix(log, buf, marks, from, seconds, rate = 44100) {
  const ctx = new OFF(2, Math.ceil(seconds * rate), rate), m = wire(ctx); let live = null;
  for (const e of log) { const t = e.t - from; if (e.act === 'stop') { if (live) for (const s of Object.values(live)) s.stop(Math.max(0, t)); live = null; acts.cut(m, buf, marks, Math.max(0, t)); continue; } if (e.act === 'play') { const late = Math.max(0, -t); live = acts.play(m, buf, marks, Math.max(0, t), { where: e.where + late }); continue; } if (t < 0) { if (e.act === 'voice') acts.voice(m, buf, marks, 0, { ...e, ramp: 0 }); continue; } acts[e.act](m, buf, marks, t, e); }
  return ctx.startRendering();
}

/** ctx를 주면 그 소리판을 이어 쓴다. 아이폰은 손이 닿은 때에 연 소리판만 소리를 내니, 노래를 바꿀 때마다 새로 열지 않는다 */
export function createAudio({ song, base, foley, mute = false, keep = false, latency = 0, log = null, ctx: shared = null, held = null /* 앞 노래가 잡아 둔 아이폰의 소리 자리를 놓는 손잡이. 자리는 노래가 바뀌어도 한 판에 하나다 */, wait = null }) {
  let ctx = shared, buf = null, marks = null, mix = shared ? wire(shared, mute ? 0 : .92) : null, soft = null, from = 0, startAt = 0, live = null, state = 'idle', near = 'near', drift = 0, seen = -1, off = latency, silent = mute, always = keep, shut = false, early = 0, woke = -9999, playback = held;
  const small = (navigator.deviceMemory ?? 8) <= 2, rate = small ? 32000 : 44100, lead = song.audio.lead;
  // 손맛 소리를 먼저 받아 첫 누름부터 소리가 난다. 노래는 그 뒤에 온다. 못 받았으면 다음에 찾을 때 다시 받는다
  let bits = null, coming = null, eager = null; const load = () => Promise.resolve(wait).then(async () => { if (shut) return []; early = setTimeout(warm, 150); if (foley && !bits) { bits = await fetchTo(foley.url, 44100); const f = eager; eager = null; if (!shut) f?.(); } return Promise.all([song.audio.vocal, song.audio.back].map((f) => fetchTo(new URL(f, base), rate))); }).then(([voice, back]) => {
    if (shut) return; buf = { voice, back, bits }; marks = { voice: (markOf(voice.getChannelData(0), voice.sampleRate) ?? song.audio.mark) + lead, back: (markOf(back.getChannelData(0), back.sampleRate) ?? song.audio.mark) + lead };
  });
  const run = (act, t, e = {}) => { log?.push({ t, act, ...e }); return acts[act]?.(mix, buf ?? { bits }, marks, t, e); };
  const open = () => { ctx = new AC({ latencyHint: 'interactive' }); mix = wire(ctx, silent ? 0 : .92); };
  /** 소리판을 처음 여는 동안 브라우저는 소리 장치를 깨우느라 손을 붙잡는다(PC에서 0.4초, 붐비면 2초). 첫 그림이 보인 바로 뒤에 미리 열어 두면 첫 누름이 멈칫하지 않는다. 손이 닿은 때에 연 것만 소리를 내는 아이폰과 사파리에서는 열지 않는다 */
  function warm() { if (!ctx && !shut && navigator.userAgentData) open(); }
  /** 손이 닿을 때마다 부른다. 닫은 뒤에 온 손으로는 다시 열지 않는다 */
  function wake() {
    if (shut) return null; playback ||= soundSeat(); if (!ctx) open();
    if (ctx.state !== 'running' && state !== 'paused') { woke = performance.now(); ctx.resume?.()?.catch?.(() => {}); }
    return ctx;
  }
  const heard = () => { const l = ctx.outputLatency || 0; return Math.max(l, ctx.baseLatency || 0); };
  /** 화면의 시계(performance.now)를 소리의 시계에 붙인다. 소리의 시계는 뚝뚝 끊겨 가므로 천천히 따라간다 */
  function sync(perf) {
    if (!ctx || ctx.state !== 'running') return; const a = ctx.currentTime; if (a === seen) return; seen = a;
    const d = a - perf / 1000; drift = Math.abs(d - drift) > .06 ? d : drift + (d - drift) * .08;
  }
  /** 화면의 어느 때에 들리는(손이 맞춰야 하는) 노래의 자리(초) */
  const at = (perf) => perf / 1000 + drift - startAt + from - heard() - off;
  /** 제목에서 노래의 한 대목을 조금 낮게 들려준다. 판을 여는 소리와 길이 따로라 언제 그쳐도 남는 것이 없다 */
  function taste(a, b, gain = .66) {
    untaste(); if (!buf || !ctx) return; const t = ctx.currentTime + .05, g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .06); g.gain.setTargetAtTime(0, t + b - a - 1.5, .42); g.connect(mix.out);
    soft = { a, b, t, g, list: ['voice', 'back'].map((k) => { const s = ctx.createBufferSource(); s.buffer = buf[k]; s.connect(g); s.start(t, marks[k] + a, b - a + .3); return s; }) };
  }
  function untaste(k = .05) { if (!soft) return; const { g, list } = soft, t = ctx.currentTime; soft = null; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, k); for (const s of list) s.stop(t + k * 6); }
  /** 들려주는 대목이 지금 노래의 어디인지(초). 그쳤으면 null */
  function tasting() { if (!soft || ctx?.state !== 'running') return null; const x = ctx.currentTime - heard() - soft.t + soft.a; if (x > soft.b - .5) { if (x > soft.b + .3) soft = null; return null; } return x < soft.a ? null : x; }
  function play(where = 0, wait = .12) { stop(); wake(); untaste(.03); from = where; startAt = ctx.currentTime + wait; drift = ctx.currentTime - performance.now() / 1000; seen = ctx.currentTime; live = run('play', startAt, { where }); state = 'playing'; near = ''; voice('half', 0); }
  function stop() { if (live) { log?.push({ t: ctx.currentTime, act: 'stop' }); for (const s of Object.values(live)) { try { s.stop(); } catch { /* 이미 끝났다 */ } s.disconnect(); } } live = null; if (mix) acts.cut(mix, buf, marks, ctx.currentTime); if (state === 'playing') state = 'idle'; }
  function voice(where, ramp = null) { if (!mix || near === where) return; near = where; run('voice', ctx.currentTime, { where: always && where !== 'gone' ? 'near' : where, ramp }); }
  /** 지금 소리의 길로 들어가고 있는 노래의 자리(초). 귀에 들리는 자리(at)보다 소리 늦음만큼 앞서 있다 */
  const fed = () => (ctx ? ctx.currentTime - startAt + from : -9);
  /** 떼창의 말을 불러낸다. 소리가 늦게 나가는 기기에서는 앞머리를 조금 넘겨, 반주보다 80밀리초 넘게 뒤처지지 않게 한다 */
  const sing = (a, b, gain = 1) => { if (mix && buf) run('sing', ctx.currentTime, { a: a + Math.max(0, Math.min(fed() - a - .08, b - a - .12)), b, gain }); };
  /** 소리판이 정말 돌기 시작할 때까지 기다린다. 끝내 깨어나지 않으면 false */
  const awake = async () => { const c = wake(); if (!c) return false; if (c.state !== 'running') await Promise.race([c.resume?.()?.catch?.(() => {}), new Promise((r) => { setTimeout(r, 900); })]); return ctx === c && c.state === 'running'; };
  const lid = (o = {}) => { if (mix) run('lid', ctx.currentTime, o); };
  /** 손맛 소리 한 토막 */
  function touch(name, { gain = 1, rate: r = 1, late = 0, loose = .03 } = {}) { const m = foley?.marks?.[name]; if (!m || !bits || !ctx || (ctx.state !== 'running' && performance.now() - woke > 300)) return null; /* 방금 깨운 소리판에 건 소리는 돌기 시작하자마자 난다 */ return run('touch', ctx.currentTime + late, { at: m, rate: r * (1 + (Math.random() * 2 - 1) * loose), gain }); }
  /** 손맛 소리가 오는 대로 한 번 부른다. 이미 와 있으면 바로 부른다. 마지막에 맡긴 것만 남는다 */
  const once = (f) => { if (bits) f(); else eager = f; };
  const duck = (by, hold) => { if (mix) run('duck', ctx.currentTime, { by, hold }); };
  const level = (to, k) => { if (mix) run('level', ctx.currentTime, { to, k }); };
  return {
    get ready() { return coming ??= load().catch((e) => { coming = null; throw e; }); }, wake, awake, play, stop, taste, untaste, tasting, voice, sing, lid, duck, touch, once, sync, at, log, hush() { if (mix) run('hush', ctx.currentTime); },
    /** 손이 닿은 때(event.timeStamp)를 노래의 자리로 */
    when: (stamp) => at(stamp > 1e12 ? stamp - performance.timeOrigin : stamp),
    pause() { if (state !== 'playing') return; state = 'paused'; return ctx.suspend?.(); },
    async resume() { if (state !== 'paused') return; state = 'playing'; const c = ctx; await c.resume?.()?.catch?.(() => {}); if (ctx === c) drift = c.currentTime - performance.now() / 1000; },
    get ctx() { return ctx; }, get held() { return playback; }, get state() { return state; }, get length() { return buf ? buf.back.duration - marks.back : song.seconds; }, get where() { return near; }, get mix() { return mix; }, get buffers() { return buf; }, get marks() { return marks; },
    get offset() { return off; }, set offset(v) { off = v; }, set mute(v) { silent = v; level(v ? 0 : .92, .02); }, get mute() { return silent; },
    set keep(v) { always = v; const w = near; near = ''; if (w) voice(w); }, get keep() { return always; },
    /** 가장 최근에 잰 소리 늦음(초) */
    get lag() { return ctx ? heard() : 0; },
    /** 판이 끝나면 밴드는 조금 물러나 제 끝까지 연주한다 */
    rest() { voice('near', .4); if (!silent) level(.60, .5); }, unfade() { if (!silent) level(.92, .02); },
    /** 판이 끝난 뒤 이어지는 연주가 지금 어디인지(초). 다 끝났으면 null */
    encore(perf) { if (state !== 'playing' || !live || !buf) return null; sync(perf); const x = at(perf); return x < buf.back.duration - marks.back - .5 ? x : null; },
    /** 소리가 나는 채로 나가면 0.6초쯤에 걸쳐 줄이고 닫는다. 화면이 먼저 걷혀도 노래는 숨을 고르며 물러난다. 가려진 화면에서는 바로 닫는다 */
    close() {
      clearTimeout(early); const c = ctx, seat = playback, end = () => { c?.close?.()?.catch?.(() => {}); seat?.(); };
      if ((live || soft) && c?.state === 'running' && !globalThis.document?.hidden) { const g = mix.out.gain; g.cancelScheduledValues(c.currentTime); g.setTargetAtTime(0, c.currentTime, .20); live = null; setTimeout(end, 850); } else { stop(); end(); } soft = null; shut = true; playback = null; ctx = null; mix = null; buf = bits = eager = null;
    },
    /** 소리판은 다음 노래에 넘기고 이 노래의 길만 걷는다 */
    part() { clearTimeout(early); stop(); soft = null; shut = true; mix?.out.disconnect(); ctx = null; mix = null; buf = bits = eager = null; },
  };
}
