// 물소리. 작은 잔을 손에 들고 기울인 소리에서 한 번 일었다 저절로 잦아드는 출렁임을 여럿 떼어 두고, 화면 속 물이 한쪽으로 쏠릴 때마다 하나를 들려준다.
// 물이 벽으로 달리는 동안 여리게 일어 벽에 닿을 때 가장 크고, 달린 만큼 커진다. 한 번에 하나만 내고 사이를 비운다. 겹쳐 내면 작은 그릇이 아니라 통에 담긴 많은 물로 들린다.
// 끝없이 도는 소리, 셈으로 지어낸 소리, 압축기, 띠 거르개는 쓰지 않는다(SYNK Calm의 소리 규칙).
const LAPS = 6, SLOT = 1.9, PEAK = 0.62, LEAD = 0.35, LEAST = 0.10;      // slosh.mp3: 1.9초마다 하나씩, 가장 센 때가 0.62초에 온다. 앞의 것이 더 좋게 들린다
const NOTES = [1, 9 / 8, 5 / 4, 3 / 4, 5 / 6, 1];     // 잔잔해질 때마다 하나씩 나는 음. 여섯 번이면 처음 음으로 돌아와 가락 하나가 끝난다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), pause = (ms) => new Promise((k) => setTimeout(k, ms));

/** 물이 벽에 닿을 때를 미리 읽는다. 한쪽으로 달리는 물살은 둥근 언덕처럼 일었다 잦아든다. 꼭대기에서 얼마나 내려왔고 얼마나 빨리 내려오는지를 보면
 *  벽에 다 오르기까지 남은 초(left)를 안다. 0.35초 앞에서 어림해도 열에 아홉은 0.13초 안에서 맞는다 */
export class Knock {
  constructor() { this.runs = [0, 1].map((axis) => ({ axis, way: 0, v: 0, age: 0, top: 0, fall: 0, low: 9, since: 0, left: 9, told: false, hit: false })); }
  read(water, dt) {
    const hits = [];
    for (const r of this.runs) {
      const f = r.axis ? water.flowY : water.flowX, v = Math.abs(f), way = Math.sign(f), knock = () => { if (!r.hit && r.top > LEAST) hits.push({ speed: r.top, way: r.axis ? 0 : r.way, axis: r.axis }); r.hit = true; };
      if (way !== r.way) { knock(); Object.assign(r, { way, v, age: 0, top: 0, fall: 0, low: 9, told: false, hit: false }); }
      r.age += dt; r.fall += ((r.v - v) / dt - r.fall) * (1 - Math.exp(-dt / 0.04)); r.v = v; r.top = Math.max(r.top, v); r.left = 9;
      if (v < r.top * 0.99) {
        const a = Math.asin(v / r.top), byAge = r.age * a / (Math.PI - a), byFall = r.fall > 0.02 ? a * r.top * Math.cos(a) / r.fall : 9;
        r.left = byFall > 3 ? byAge : (byAge + byFall) / 2;
        if (v < r.low) { r.low = v; r.since = 0; } else r.since += dt;
        if (r.told && v > r.low + 0.05) Object.assign(r, { age: r.since, top: v, low: 9, left: 9, told: false, hit: false });      // 멈췄다가 같은 쪽으로 한 번 더 민 것
        else if (r.left < 0.04) knock();
      }
    }
    return hits;
  }
}

export class Sound {
  constructor(base = './art/') { Object.assign(this, { base, on: false, ac: null, ready: false, broke: false, run: null, last: [], played: 0, feel: { rest: 0.44, loud: 0.95 } }); }

  /** 파일은 화면이 열릴 때 미리 받아 둔다. 첫 손끝에서는 풀기만 하면 되어 곧바로 들린다 */
  fetch() {
    this.files ??= Promise.all(['slosh', 'bell'].map(async (n) => { const r = await fetch(`${this.base}${n}.mp3`); if (!r.ok) throw new Error(`${n} ${r.status}`); return r.arrayBuffer(); })).catch((e) => { this.files = null; throw e; });
    return this.files;
  }

  /** 첫 손끝에서 부른다. 브라우저는 손이 닿아야 소리를 내준다 */
  async open() {
    this.on = true;
    if (this.ac) { this.ac.resume(); if (this.ready) this.turn(true); else await this.wire(this.ac); return; }   // 앞에서 파일을 못 받았으면 다시 받아 잇는다
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 아이폰의 무음 단추와 상관없이 들리게 하는 자리. 없으면 그대로 간다 */ }
    const ac = new AC({ latencyHint: 'interactive' });
    ac.resume();
    await this.wire(ac);
  }

  /** 소리의 길을 잇는다. 시험에서는 미리 셈하는 소리판(OfflineAudioContext)을 넣는다 */
  async wire(ac) {
    this.ac = ac; this.on = true; this.broke = false;
    if (!this.out) { this.out = ac.createGain(); this.out.gain.value = 0; this.out.connect(ac.destination); }
    try {
      const [slosh, bell] = await Promise.all((await this.fetch()).map((d) => new Promise((ok, no) => { const p = ac.decodeAudioData(d.slice(0), ok, no); p?.catch?.(no); })));
      Object.assign(this, { slosh, bellTake: bell, ready: true });
    } catch (e) { this.files = null; this.broke = true; throw e; }      // 잘못 온 파일은 버리고 다음 손길에서 새로 받는다
    this.turn(this.on);                                      // 받는 사이에 손님이 껐으면 끈 채로 둔다
  }

  /** 정말 소리가 흐르나. 켜졌다고 하면서 시계가 멈춰 있는 때가 있어(가상 아이폰 26에서 보았다), 그러면 한 번 재웠다 다시 깨운다 */
  async flows() {
    const goes = async (ms) => { for (let t = 0; t < ms && !(this.ac?.currentTime > 0); t += 60) await pause(60); return this.ac?.currentTime > 0; };
    if (await goes(1500) || this.ac?.state !== 'running') return this.ac?.currentTime > 0;
    await Promise.race([this.ac.suspend().then(() => this.ac.resume()), pause(1500)]);
    return goes(1000);
  }

  now() { return this.ac.currentTime; }
  turn(on) { this.on = on; if (this.out) this.out.gain.setTargetAtTime(on ? 1 : 0, this.now(), on ? 0.25 : 0.12); }

  /** 화면 한 장마다 두 쪽으로 달리는 물을 받는다. 벽에 닿을 때가 다가온 것의 소리를 미리 일으켜 닿는 순간에 가장 크게 한다. light는 화면이 밝아진 정도(첫 소리도 빛과 함께 든다) */
  follow(runs, light = 1) {
    if (!this.ready || !this.on) return;
    const t = this.now(), late = Math.min(0.2, this.ac.outputLatency || 0);      // 블루투스 이어폰처럼 늦게 들리는 길이면 그만큼 먼저 낸다
    for (const r of [...runs].sort((a, b) => b.top - a.top)) {
      if (r.told || r.top < LEAST || r.left > LEAD + late || r.left < 0.04) continue;
      const peak = t + r.left, gap = this.run ? peak - this.run.peak : 9;
      if (gap < this.feel.rest && !(r.top > this.run.top * 1.3 && gap > 0.12)) continue;      // 앞의 소리와 바짝 붙으면 쉰다. 훨씬 세게 오는 것이면 자리를 내준다
      r.told = true; this.lap(r.axis, r.way, r.top, peak, r.left - late, light); return;
    }
  }

  /** 물이 달린 빠르기를 소리의 크기로 바꾼다. 살살 기울여도 휴대폰 스피커로 들리게 여린 쪽을 조금 올렸다 */
  loud(v) { return 0.05 + (this.feel.loud - 0.05) * Math.pow(clamp((v - 0.05) / 0.50, 0, 1), 0.8); }

  /** 출렁임 하나. lead초 뒤에 가장 커진다. 앞의 것이 남아 있으면 재운다 */
  lap(axis, way, top, peak, lead, light) {
    const { ac, last } = this, t = this.now(); let k;
    do k = Math.floor(LAPS * Math.pow(Math.random(), 1.4)); while (last.includes(k));   // 앞의 것을 더 자주 쓰고, 방금 쓴 셋은 건너뛴다
    last.push(k); if (last.length > 3) last.shift();
    this.run?.sleep.setTargetAtTime(0, t + Math.max(0, lead - 0.12), 0.12);
    const wait = this.ring ? clamp(lead - 0.1, 0, 0.2) : 0;       // 물을 건드리면 울리던 그릇이 손에 닿은 것처럼 먼저 잦아들고, 그 뒤에 물소리가 든다
    this.ring?.setTargetAtTime(0, t, 0.035); this.ring = null;
    const src = ac.createBufferSource(), g = ac.createGain(), sleep = ac.createGain(), rate = (axis ? 0.95 : 1.02) * (0.93 + Math.random() * 0.14), from = Math.min(PEAK, Math.max(0.03, lead) * rate);
    src.buffer = this.slosh; src.playbackRate.value = rate;
    g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(this.loud(top) * light, t + wait, 0.05);
    src.connect(g); g.connect(sleep);
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = axis ? 0 : way * 0.6; sleep.connect(p); p.connect(this.out); } else sleep.connect(this.out);
    src.start(t, k * SLOT + PEAK - from, SLOT - PEAK + from - 0.02);
    this.run = { top, peak, sleep: sleep.gain }; this.played++;
  }

  bell(turn = 0) {
    if (!this.ready || !this.on) return;
    const { ac } = this, src = ac.createBufferSource(), g = ac.createGain();
    const t = this.now();
    src.buffer = this.bellTake; src.playbackRate.value = NOTES[turn % NOTES.length]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.40, t + 0.004);   // 조용해진 뒤라 작게 울려도 또렷하다
    const hush = ac.createGain(); this.ring = hush.gain; src.onended = () => { if (this.ring === hush.gain) this.ring = null; };
    this.run?.sleep.setTargetAtTime(0, t, 0.05);
    src.connect(g); g.connect(hush); hush.connect(this.out); src.start(t);
  }
}
