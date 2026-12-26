// 소리. 녹음은 미리 풀어 두고 누른 그 자리에서 낸다. 손님이 말할 때는 끓는 소리와 밤소리가 한 걸음 물러난다.
import { ALWAYS, grab, spoil } from './net.mjs';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), pick = (a) => a[Math.floor(Math.random() * a.length)];

/** 아이폰의 소리 자리. 무음 단추를 눌러 둔 전화에서도 들리게 한다. 놀이 셋이 한 곳에서 함께 세어, 앞 놀이의 소리가 줄어드는 사이 다음 놀이가 앉아도 마지막 놀이가 놓을 때만 앱이 쓰던 자리로 되돌린다. 그사이 앱이 다른 자리로 바꾸었으면 그대로 두고, 그 뒤에 앉는 놀이는 바뀐 자리를 돌려줄 자리로 적는다. 답은 놓는 손잡이다 */
function soundSeat() {
  const s = globalThis.navigator?.audioSession; if (!s) return () => {}; const all = globalThis[Symbol.for('synk.games.sound')] ??= { n: 0, was: null }; let mine = true;
  try { if (!all.n || s.type !== 'playback') all.was = s.type; s.type = 'playback'; } catch { /* 바꾸지 못하는 기기 */ } all.n += 1;
  return () => { if (!mine) return; mine = false; all.n -= 1; try { if (!all.n && s.type === 'playback') s.type = all.was; } catch { /* 바꾸지 못하는 기기 */ } };
}

export class Sound {
  constructor({ base = 'assets', mute = false, phone = false, get = grab } = {}) { this.base = base; this.get = get; this.phone = phone; this.mute = mute; this.buf = new Map(); this.loops = {}; this.map = {}; this.vo = {}; this.none = new Map([['map', 'snd/snd.json'], ['vo', 'vo.json']]); this.last = {}; this.raw = new Map(); this.got = new Set(); this.torn = new Set(); this.now = null; }

  /** 소리의 목록과 급한 소리(first)를 받는다. 나머지는 rest가, 손님의 목소리는 more가 받는다. 풀기는 첫 손길 뒤에 한다 */
  async load(first = []) { await this.list(); await this.rest(first); }
  /** 아직 못 받은 목록(none)만 받는다. 끝내 못 받으면 소리 없이 가고, 다음에 부를 때 다시 받는다 */
  async list() { await Promise.all([...this.none].map(async ([k, u]) => { const a = await this.get(`${this.base}/${u}`, 'json', ALWAYS).catch(() => null); if (a) { this[k] = a; this.none.delete(k); } })); }
  rest(names = Object.keys(this.map)) { return this.fetch([...new Set(names.flatMap((n) => this.map[n]?.files ?? []))].map((f) => 'snd/' + f)); }
  /** 손님의 목소리를 받는다. 다 받은 손님은 got에 적힌다 */
  async more(who) { await this.fetch(Object.keys(this.vo).filter((id) => who.some((w) => id.startsWith(w + '.'))).map((id) => `vo/${id.replace('.', '-')}.mp3`)); for (const w of who) this.got.add(w); }
  /** 받는 동안은 자리만 잡아 둔다. 끝내 못 받은 것은 자리를 비워, 다음에 부를 때 다시 받는다 */
  async fetch(list) { await Promise.all(list.filter((f) => !this.raw.has(f)).map(async (f) => { this.raw.set(f, null); const a = await this.get(`${this.base}/${f}`, 'arrayBuffer', ALWAYS).catch(() => null); if (!a) { this.raw.delete(f); return; } this.raw.set(f, a); if (this.ctx) this.decode(); })); }

  /** 첫 손길에서 부른다 */
  unlock() {
    if (this.shut) return; if (!this.ctx) {
      const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; let c; try { c = this.ctx = new C({ latencyHint: 'interactive' }); } catch { return; } this.off = soundSeat(); try {
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.2; comp.attack.value = 0.004; comp.release.value = 0.16; this.master = c.createGain(); this.master.gain.value = this.mute ? 0 : 1; this.master.connect(comp); comp.connect(c.destination);
      this.bus = {}; for (const [n, g] of [['fx', 1], ['amb', 1], ['vo', 1.05]]) { const b = this.bus[n] = c.createGain(); b.gain.value = g; b.connect(this.master); } if (this.phone) this.wire(); this.decode(); } catch (e) { this.close(); throw e; }          // 짓다 넘어졌으면 연 소리판은 닫고 까닭을 던진다
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
  }
  /** 수화기를 지나온 목소리: 낮은 데와 높은 데가 깎이고 가운데가 도드라진다. 말은 또렷하게 남긴다 */
  wire() { const c = this.ctx, f = (type, freq, q, gain = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; b.gain.value = gain; return b; }, chain = [f('highpass', 270, 0.7), f('peaking', 1700, 0.8, 4.5), f('lowpass', 4600, 0.7)], v = this.bus.vo; v.disconnect(); chain.reduce((a, b) => (a.connect(b), b), v).connect(this.master); v.gain.value = 1.25; }
  /** 목소리는 지금 손님 것만 풀어 둔다. 모두 풀면 휴대폰에서 백 MB가 넘는다 */
  voices(who) { if (who === this.now) return; this.now = who; for (const f of [...this.buf.keys()]) if (!this.mine(f)) this.buf.delete(f); if (this.ctx) this.decode(); }
  mine(f) { return !f.startsWith('vo/') || f.startsWith(`vo/${this.now}-`); }
  decode() { for (const [f, a] of this.raw) if (a && !this.buf.has(f) && this.mine(f)) { this.buf.set(f, null); this.ctx.decodeAudioData(a.slice(0)).then((b) => { if (this.mine(f)) this.buf.set(f, b); else this.buf.delete(f); }, () => this.again(f)); } }
  /** 풀리지 않는 소리는 깨져서 온 것이니 한 번만 새로 받는다 */
  again(f) { if (!this.ctx || this.torn.has(f)) return; this.torn.add(f); spoil(`${this.base}/${f}`); this.raw.delete(f); this.buf.delete(f); this.fetch([f]); }

  setMute(m) { this.mute = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03); }

  /** 이름으로 한 번 낸다. gain 크기, rate 빠르기, pan 왼쪽 -1 오른쪽 1, wait 몇 초 뒤 */
  play(name, { gain = 1, rate = 1, pan = 0, wait = 0, vary = 0.05 } = {}) {
    const m = this.map[name], c = this.ctx; if (!m || !c || c.state !== 'running') return; const files = m.files.filter((f) => this.buf.get('snd/' + f)); if (!files.length) return;
    let f = pick(files); if (files.length > 1) while (f === this.last[name]) f = pick(files); this.last[name] = f; const s = c.createBufferSource(); s.buffer = this.buf.get('snd/' + f); s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    const g = c.createGain(); g.gain.value = (m.gain ?? 1) * gain * (1 + (Math.random() * 2 - 1) * vary); let o = g; if (pan && c.createStereoPanner) { o = c.createStereoPanner(); o.pan.value = clamp(pan, -1, 1); g.connect(o); } s.connect(g); o.connect(this.bus.fx); s.start(c.currentTime + wait); return s;
  }

  /** 이어지는 소리의 크기를 정한다. 처음 부를 때 켜진다 */
  loop(name, gain, rate = 1, t = 0.25) {
    const m = this.map[name], c = this.ctx; if (!m || !c) return; let l = this.loops[name];
    if (!l) { if (gain <= 0.001) return; const b = this.buf.get('snd/' + m.files[0]); if (!b) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; if (m.loop) { [s.loopStart, s.loopEnd] = m.loop; } g.gain.value = 0; s.connect(g); g.connect(this.bus.amb); s.start(c.currentTime, Math.random() * b.duration * 0.6); l = this.loops[name] = { s, g }; }
    const v = (m.gain ?? 1) * gain; if (l.v !== v) { l.v = v; l.g.gain.setTargetAtTime(v, c.currentTime, t); } if (l.r !== rate) { l.r = rate; l.s.playbackRate.setTargetAtTime(rate, c.currentTime, t); }
  }

  seconds(who, line) { return this.vo[`${who}.${line}`]?.s ?? null; }
  words(who, line) { return this.vo[`${who}.${line}`]?.w ?? null; }
  /** 말의 크기 굴곡(1초에 50칸, 0~1). 손님의 몸이 이 굴곡을 따라 들썩인다 */
  shape(who, line) {
    const b = this.buf.get(`vo/${who}-${line}.mp3`); if (!b) return null; if (b.env) return b.env; const d = b.getChannelData(0), n = Math.round(b.sampleRate / 50), e = new Float32Array(Math.ceil(d.length / n)); let top = 1e-4;
    for (let i = 0; i < e.length; i++) { let s = 0, m = 0; for (let k = i * n; k < Math.min(d.length, (i + 1) * n); k += 3) { s += d[k] * d[k]; m++; } e[i] = Math.sqrt(s / (m || 1)); top = Math.max(top, e[i]); } for (let i = 0; i < e.length; i++) e[i] = Math.min(1, e[i] / top * 1.15); return (b.env = e);
  }
  /** 손님의 말 */
  say(who, line) {
    const c = this.ctx, f = `vo/${who}-${line}.mp3`, b = this.buf.get(f), a = this.raw.get(f), n = this.asked = {}; if (!c || (!b && !a)) return 0; if (b) this.speak(b); else c.decodeAudioData(a.slice(0)).then((x) => { if (this.asked === n && this.ctx) this.speak(x); }, () => this.again(f));          // 벽의 사진처럼 풀어 두지 않은 말은 그때 푼다
    return b?.duration ?? this.seconds(who, line) ?? 0;
  }
  speak(b) {
    const c = this.ctx, t = c.currentTime; if (this.voice) { const v = this.voice; v.g.gain.setTargetAtTime(0, t, 0.030); try { v.s.stop(t + 0.18); } catch { /* 이미 끝났다 */ } } const s = c.createBufferSource(), g = c.createGain(); this.voice = { s, g }; s.buffer = b; s.connect(g); g.connect(this.bus.vo); s.start(t);
    this.bus.amb.gain.cancelScheduledValues(t); this.bus.amb.gain.setTargetAtTime(0.42, t, 0.05); this.bus.amb.gain.setTargetAtTime(1, t + b.duration, 0.30);
  }

  /** 하던 말을 부드럽게 멈춘다. 물러났던 끓는 소리와 밤소리가 돌아온다 */
  hush() { this.asked = {}; const v = this.voice, c = this.ctx; if (!v || !c) return; const t = c.currentTime; this.voice = null; v.g.gain.setTargetAtTime(0, t, 0.040); try { v.s.stop(t + 0.24); } catch { /* 이미 끝났다 */ } const g = this.bus.amb.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1, t, 0.25); }

  pause() { this.ctx?.suspend(); }
  resume() { this.ctx?.resume(); }
  /** 소리가 나는 채로 나가면 0.6초쯤에 걸쳐 줄이고 닫는다. 가려진 화면이거나 자고 있던 소리판은 바로 닫는다 */
  close() {
    this.shut = true; this.asked = {}; const c = this.ctx, m = this.master, end = () => { c.close(); this.off?.(); }; this.ctx = this.master = null; if (!c) return; if (!m || c.state !== 'running' || globalThis.document?.hidden) { end(); return; }
    m.gain.cancelScheduledValues(c.currentTime); m.gain.setTargetAtTime(0, c.currentTime, 0.2); setTimeout(end, 900);
  }
}
