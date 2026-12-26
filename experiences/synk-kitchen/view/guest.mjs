// 손님. 따로 구운 몸, 머리, 얼굴, 잎, 팔을 이어 붙이고 용수철로 움직인다. 입이 없으니 몸짓과 눈과 잎이 말한다.
import { Camera } from './gl.mjs';
import { RIM, loadBitmap } from './stage.mjs';
import { grab } from '../net.mjs';

const HEAD = '#version 300 es\nprecision highp float;\n';
const VS = `${HEAD}in vec2 p; out vec2 q; out vec2 vP; uniform vec4 uBox, uFit; uniform mat3 uA; uniform float uAsp;
void main(){ q = mix(uBox.xy, uBox.zw, p); vec2 w = (uA*vec3(q.x*uAsp, q.y, 1.)).xy; w.x /= uAsp; vP = w; gl_Position = vec4((w*2. - 1.)*uFit.xy + uFit.zw, 0., 1.); }`;
// 얼굴은 머리와 한 번에 그린다. 고개를 돌리면 얼굴 자리만 살짝 밀려 둥근 머리가 도는 것처럼 보인다
const FS = `${HEAD}in vec2 q; in vec2 vP; out vec4 o; ${RIM} uniform sampler2D uC, uAl, uF; uniform vec4 uBox, uRect, uFaceBox, uFaceA, uFaceB, uBall; uniform vec2 uLook, uPx, uHot; uniform sampler2D uInk; uniform float uHasInk; uniform vec2 uI0, uI1, uI2; uniform float uMix, uHasFace, uMax, uMaxF, uKb, uKf, uFade, uRed, uChar, uRuddy;
vec3 dec(sampler2D t, vec2 u, float m){ return pow(texture(t, u).rgb, vec3(2.4))*m; }
vec2 at(vec4 r, vec4 b, vec2 s){ vec2 t = clamp((s - b.xy)/(b.zw - b.xy), vec2(.5)/r.zw, 1. - vec2(.5)/r.zw); vec2 u = vec2(r.x + t.x*r.z, r.y + (1. - t.y)*r.w)*uPx; return vec2(u.x, 1. - u.y); }
void main(){
  vec2 s = q; if (uHasFace > .5){ vec2 d = (q - uBall.xy)/uBall.zw; s -= uLook*smoothstep(1., .25, length(d)); }
  vec2 u = at(uRect, uBox, s); vec4 al = texture(uAl, u); float a = al.r; vec3 c = dec(uC, u, uMax);
  if (uHasFace > .5){ vec2 t = (s - uFaceBox.xy)/(uFaceBox.zw - uFaceBox.xy); vec2 e = smoothstep(vec2(0.), vec2(.06, .12), t)*smoothstep(vec2(0.), vec2(.06, .12), 1. - t); float w = e.x*e.y;
    if (w > 0.){ vec3 f = mix(dec(uC, at(uFaceA, uFaceBox, s), uMax), dec(uC, at(uFaceB, uFaceBox, s), uMax), uMix); c = mix(c, f, w); } }
  vec3 fire = uKf > .002 ? dec(uF, u, uMaxF)*uKf : vec3(0.);
  if (uHasInk > .5){ vec2 d = q - uI0, t = vec2(dot(d, uI1), dot(d, uI2)); if (t.x > 0. && t.x < 1. && t.y > 0. && t.y < 1.) c *= mix(vec3(1.), vec3(.055, .045, .05), texture(uInk, t).a*.94); }          // 팻말에 쓴 글씨
  // 매운 기운: 아래에서 위로 새빨개진다
  float r = uRed*smoothstep(uHot.x + uHot.y + .03, uHot.x + uHot.y - .03, q.y); float l = dot(c, vec3(.3, .4, .3)); c = c*mix(vec3(1.), vec3(1.28, .24, .13), r) + l*exp(-l*9.)*vec3(3.1, .30, .10)*uRuddy*r; c *= 1. - uChar*.86;          // 짙은 털은 곱하기만으로는 붉어지지 않아 조금 얹는다
  o = vec4(c*uKb + fire, a)*uFade*clearOfRim(vP);
}`;

const mix = (a, b, t) => a + (b - a) * t;
/** 꼬치를 쥘 때 쓰는 팔 그림과, 그 그림에서 손바닥 가운데가 있는 자리 */
const PALM = { yuzu: ['hold_r', 0.44, 0.50], bito: ['hold_r', 0.38, 0.43], moru: ['up_r', 0.53, 0.74] };

export class Spring {
  constructor(x = 0, k = 170, c = 16) { this.x = x; this.v = 0; this.to = x; this.k = k; this.c = c; }
  step(dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; }
  kick(v) { this.v += v * (this.soft ?? 1); }
}

/** 손님을 그리는 셰이더 */
export const guestProgram = (G) => (G.guestProgram ??= G.program(VS, FS));

/** 손님 하나를 이루는 파일 */
export const filesOf = (who) => ['.json', '.webp', '_a.webp', '_f.webp'].map((t) => who + t);
/** 손님 그림을 받아 둔다 */
export async function loadGuest(G, base, who, get = grab, tries = 4) {
  const [s, c, a, f] = await Promise.all(filesOf(who).map((f, i) => (i ? loadBitmap(`${base}/${f}`, get, tries) : get(`${base}/${f}`, 'json', tries))));
  const up = (b, one) => { const t = G.image(b, { flip: false, one }); b.close?.(); return t; }; return { ...s, lens: new Camera(s.cam), T: { c: up(c), a: up(a, true), f: up(f) } };
}

export class Guest {
  constructor(stage, set, calm = false) {
    this.st = stage; this.s = set; const { G } = stage; this.pr = guestProgram(G); this.t = 0;
    this.rise = new Spring(0, 120, 13); this.y = new Spring(0, 220, 13); this.x = new Spring(0, 90, 13); this.tilt = new Spring(0, 130, 11); this.dip = new Spring(0, 90, 13); this.sink = new Spring(0, 60, 12); this.squash = new Spring(0, 320, 13); this.leaf = new Spring(0, 95, 6.5); this.fat = new Spring(0, 120, 9);
    this.lx = new Spring(0, 90, 15); this.ly = new Spring(0, 90, 15); this.armL = { pose: 'rest', k: new Spring(1, 260, 17) }; this.armR = { pose: 'rest', k: new Spring(1, 260, 17) }; this.hands = new Spring(0, 240, 15);
    this.faceA = this.faceB = this.first = this.faceOf('warm') ?? set.faces[0]; this.blinkIn = 3; this.signK = new Spring(0, 150, 15); this.mix = 0; this.red = new Spring(0, 14, 7.4); this.char = 0; this.lift = new Spring(0, 130, 13); this.still = !!set.still; this.on = false; this.fade = 1; this.warmth = 1; this.vox = 0; this.talk = null; this.lean = new Spring(0, 70, 12); this.eyes = [0, 0]; this.gaze = [0, 0]; this.gazeIn = 1.6;
    // 움직임 줄이기: 뛰고 까딱이고 흔들리는 세기를 셋에 하나로 낮춘다
    this.soft = calm ? 0.35 : 1; for (const k of ['y', 'tilt', 'dip', 'squash', 'leaf']) this[k].soft = this.soft;
  }

  /** 눈 이름은 손님마다 다르다(구슬 눈, 불빛 눈, 네모 점 눈). 뜻으로 부르면 그 손님의 눈을 찾아 준다 */
  faceOf(k) { const f = this.s.map?.[k] ?? k; return this.s.faces.includes(f) ? f : null; }
  get armless() { return !this.s.parts.hold_l; }

  enter() { if (this.still) { this.on = true; this.rise.x = this.rise.to = 1; this.set(this.first, false); return; } this.on = true; this.sink.x = this.sink.to = 0; this.rise.x = 0; this.rise.v = 0; this.rise.to = 1; this.leaf.kick(-9); this.hands.x = 0; this.hands.to = 0; this.handsAt = this.t + 0.62; this.set(this.first); this.arms('rest', 'rest'); this.red.x = this.red.to = 0; this.char = 0; this.fat.to = 0; this.dip.to = 0; this.signK.x = this.signK.to = 0; this.blinkIn = 2.4; }
  /** 전화벨. 2.6초마다 한 번씩 수화기가 달그락거린다 */
  ring(on) { if (this.ringing === on) return; this.ringing = on; this.ringAt = this.t - 2.6; this.rang = -1; this.set(on ? 'on' : 'off', false); }
  leave() { if (this.still) return; this.hands.to = 0; this.rise.to = 0; this.goneAt = this.t + 0.7; this.leaf.kick(7); }
  /** 얼굴을 바꾼다. 털실 눈이 순간 바뀌고 온몸이 통 튄다 */
  set(face, pop = true) { const f = this.faceOf(face); if (!f) return; this.shut = 0; this.want = f; if (f === this.faceB) return; this.faceA = this.faceB; this.faceB = f; this.mix = 0; if (pop) this.squash.kick(-1.6); }
  arms(l, r = l) { if (this.signK.to && l === 'rest') l = r = 'sign'; for (const [a, p] of [[this.armL, l], [this.armR, r]]) if (a.pose !== p) { a.pose = p; a.k.x = 0; a.k.v = 0; a.k.to = 1; } }
  look(x, y) { this.eyes = [x, y]; this.gaze = [0, 0]; this.gazeIn = 1.4 + Math.random() * 1.6; }
  /** 말하는 동안 목소리의 굴곡을 따라 몸이 들썩인다. 굴곡을 모르면 낱말의 때로 흉내 낸다 */
  speak(env, cues, s) { this.talk = { env, cues, s, t: 0 }; this.lean.to = 1; }
  hush() { this.talk = null; this.lean.to = 0; }
  voiced() { const { env, cues, t } = this.talk; if (env) { const x = t * 50, i = Math.floor(x); return mix(env[i] ?? 0, env[i + 1] ?? 0, x - i); } for (let i = 0; i < (cues?.length ?? 0); i += 2) if (t >= cues[i] && t < cues[i + 1]) return 0.35 + 0.65 * Math.abs(Math.sin((t - cues[i]) * 17)); return 0; }
  /** 말 대신 팻말을 든다(모루). 글이 없으면 내린다 */
  sign(text) { if (!this.s.parts.sign) return; if (!text) { this.signK.to = 0; this.arms('rest', 'rest'); return; } const { G } = this.st, c = (this.ink ??= Object.assign(document.createElement('canvas'), { width: 640, height: 300 })), x = c.getContext('2d'), font = (n) => `${n}px "KT Pen","SUIT Variable",sans-serif`; x.clearRect(0, 0, 640, 300); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#000';
    const W = text.split(' '), size = (L) => { let n = 168; x.font = font(n); const w = Math.max(...L.map((l) => x.measureText(l).width)); return Math.min(n, n * 590 / w, 268 / L.length); }; let best = [text]; for (let i = 1; i < W.length; i++) { const L = [W.slice(0, i).join(' '), W.slice(i).join(' ')]; if (size(L) > size(best)) best = L; } const n = size(best); x.font = font(n);
    best.forEach((l, i) => { x.save(); x.translate(320, 150 + (i - (best.length - 1) / 2) * n * 0.94); x.rotate((i % 2 ? 1 : -1) * 0.012); x.fillText(l, 0, 0); x.lineWidth = n * 0.018; x.strokeText(l, 0, 0); x.restore(); }); const old = this.st.inkT; this.inkT = this.st.inkT = G.image(c, { flip: false, mips: true }); if (old) G.gl.deleteTexture(old.tex ?? old); this.signK.to = 1; if (this.signK.x > 0.4) this.signK.kick(-3); this.arms('sign', 'sign'); }
  hop(k = 1) { this.y.kick(0.30 * k); this.squash.kick(2.4 * k); this.leaf.kick(-8 * k); }
  nod(k = 1) { this.dip.kick(0.75 * k); this.leaf.kick(5.5 * k); this.squash.kick(-1.1 * k); }

  update(dt) {
    if (!this.on) return; this.t += dt; const t = this.t; this.signK.step(dt);
    if (this.still) { if (this.talk) { this.talk.t += dt; this.vox += (this.voiced() - this.vox) * (1 - Math.exp(-dt * 24)); if (this.talk.t > this.talk.s) this.talk = null; } else this.vox *= Math.exp(-dt * 11); this.lift.step(dt); const q = this.ringing ? (t - this.ringAt) / 2.6 : 0, n = Math.floor(q), f = (q - n) * 2.6; if (this.ringing && n !== this.rang) { this.rang = n; this.onRing?.(n); } this.shake = this.ringing && f < 1.25 ? Math.min(1, (1.25 - f) * 5) : 0; if (this.ringing) { const k = f < 1.25 ? 'on' : 'dim'; if (this.faceB !== k) this.set(k, false); } }
    if (this.shut > 0) { this.shut -= dt; if (this.shut <= 0) { this.faceA = this.faceB; this.faceB = this.want ?? this.first; this.mix = 0; } } else if (this.s.blink && this.faceB === this.first && (this.blinkIn -= dt) < 0) { this.blinkIn = 2.2 + Math.random() * 3.6; this.want = this.faceB; this.faceA = this.faceB; this.faceB = this.s.blink; this.mix = 0.4; this.shut = 0.12; }
    if (this.handsAt && t > this.handsAt) { this.handsAt = 0; this.hands.x = 0.0; this.hands.to = 1; this.onHands?.(); } if (this.goneAt && t > this.goneAt) { this.goneAt = 0; this.on = false; }
    if (!this.still) { if (this.talk) { this.talk.t += dt; this.vox += (this.voiced() - this.vox) * (1 - Math.exp(-dt * 24)); if (this.talk.t > this.talk.s) { this.talk = null; this.lean.to = 0; } } else this.vox *= Math.exp(-dt * 11);
    // 가만히 기다릴 때는 이따금 냄비를 보거나 둘레를 두리번거린다
    if (!this.talk && !this.eyes[0] && !this.eyes[1] && (this.gazeIn -= dt) < 0) { this.gazeIn = 0.8 + Math.random() * 2.6; const r = Math.random(); this.gaze = r < 0.42 ? [0, 0] : r < 0.74 ? [0.004 * (Math.random() - 0.5), -0.0095] : [(r < 0.87 ? -1 : 1) * 0.0085, -0.001]; } }
    this.lx.to = this.eyes[0] + this.gaze[0]; this.ly.to = this.eyes[1] + this.gaze[1]; this.lean.step(dt); this.mix = Math.min(1, this.mix + dt / 0.07); const pv = this.y.v + this.rise.v * 0.4;
    for (const k of ['rise', 'y', 'x', 'tilt', 'dip', 'sink', 'squash', 'fat', 'lx', 'ly', 'hands', 'red']) this[k].step(dt); this.armL.k.step(dt); this.armR.k.step(dt);
    if (this.y.x < 0) { this.y.x = 0; if (this.y.v < -0.10) this.squash.kick(-this.y.v * -9); this.y.v *= -0.18; } this.y.to = 0;
    // 잎은 머리를 뒤따라 흔들린다
    this.leaf.v += ((pv - this.y.v - this.rise.v * 0.4) * -14 - this.tilt.v * 2.2 * dt * 60) * this.soft; this.leaf.to = (this.leafUp ?? 0) + Math.sin(t * 1.3) * 0.02 + Math.sin(t * 2.9 + 1) * 0.012; this.leaf.step(dt);
  }

  mat(px, py, rot, sx, sy, dx, dy) { const a = this.asp, x = px * a, y = py, c = Math.cos(rot), s = Math.sin(rot), A = c * sx, B = -s * sy, C = s * sx, D = c * sy; return new Float32Array([A, C, 0, B, D, 0, x - A * x - B * y + dx * a, y - C * x - D * y + dy, 1]); }
  static mul(a, b) { const o = new Float32Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]; return o; }

  /** 이 구도에서 그림이 놓일 자리: 구운 카메라와 다르면 앉는 자리를 맞추고 크기를 바꾼다 */
  place() { const { st } = this; if (this.key === st.key) return this.base; this.key = st.key; const from = this.s.lens, to = st.cam, [ay, az] = this.still ? [1.20, 0.10] : [1.60, 0.45], a = [0, ay, az], b = [this.seat ?? 0, ay, az], p = from.project(a), q = to.project(b), k = to.scaleAt(b) / from.scaleAt(a); this.asp = from.aspect; this.baseK = k; this.baseP = p; this.baseQ = q; return (this.base = { p, q, k }); }

  /** 지금 구도의 자리(판의 0~1)를 구운 구도의 자리로 되돌린다 */
  unplace([u, v]) { const b = this.place(); return [b.p[0] + (u - b.q[0]) * this.st.cam.aspect / (b.k * this.asp), b.p[1] + (v - b.q[1]) / b.k]; }

  /** 몸의 네모와 자리표로 조각 하나를 그린다 */
  part(name, m, o = {}) {
    const { st, s, pr } = this, { G } = st, { gl } = G, p = s.parts[name]; if (!p) return; const b = this.place(), a1 = this.asp, a2 = st.cam.aspect;
    // p 구도의 자리 → 지금 구도의 자리. 가로는 비율을 맞춰 셈한다
    const k = b.k, T = new Float32Array([k, 0, 0, 0, k, 0, b.q[0] * a2 - k * b.p[0] * a1, b.q[1] - k * b.p[1], 1]), A = Guest.mul(T, m), L = st.lights.k, lit = L.bulbs / (s.light[1] || 1.5) * 0.92 + L.night / (s.light[0] || 0.45) * 0.08, red = this.red.x;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const f = name === 'head', FA = s.parts['face_' + this.faceA], FB = s.parts['face_' + this.faceB];
    G.use(pr, { ...(o.rim ? st.rim : { cOn: 0 }), uC: s.T.c, uAl: s.T.a, uF: s.T.f, uPx: [1 / s.w, 1 / s.h], uBox: p.box, uRect: p.rect, uA: A, uAsp: a1, uFit: [st.fit[0], st.fit[1], st.fit[2], st.fit[3]], uMax: s.max, uMaxF: s.fire, uKb: lit * (o.lit ?? 1) * this.warmth, uKf: p.fire ? L.fire : L.fire * 0.0, uFade: this.fade, uHasFace: f ? 1 : 0, uLook: [this.lx.x, this.ly.x], uMix: this.mix * this.mix * (3 - 2 * this.mix), uRed: Math.min(1, red * 1.25), uHot: [s.parts.head.box[1] - 0.03, red * (s.parts.head.box[3] - s.parts.head.box[1] + 0.10)], uChar: this.char, uRuddy: s.ruddy ?? 0,
      ...(f && { uFaceBox: FA.box, uFaceA: FA.rect, uFaceB: FB.rect, uBall: p.ball }), uHasInk: name === 'sign' && this.inkT ? 1 : 0, ...(name === 'sign' && this.inkT ? this.inkBox(p.quad) : { uInk: s.T.c }) });
    // 화면 비율이 다른 구도: 세로 줄은 그대로, 가로는 판의 비율로 나눈다
    G.set(pr, 'uAsp', a1); const B = new Float32Array(A); B[0] *= a1 / a2; B[3] *= a1 / a2; B[6] *= a1 / a2; G.set(pr, 'uA', B); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** 팻말의 글자리(왼쪽 위에서 오른쪽, 아래로)를 0~1로 바꾸는 값 */
  inkBox(q) { const [a, b, , d] = q, ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - a[0], vy = d[1] - a[1], k = 1 / (ux * vy - uy * vx); return { uInk: this.inkT, uI0: a, uI1: [vy * k, -vx * k], uI2: [-uy * k, ux * k] }; }

  /** 온몸이 함께 받는 움직임, 머리의 움직임, 잎의 움직임 */
  mats() {
    if (this.still) return this.phone();
    this.place(); const s = this.s.parts, t = this.t, br = Math.sin(t * 1.9), sq = Math.max(-0.16, Math.min(0.16, this.squash.x * 0.09)), fat = this.fat.x, up = -(1 - this.rise.x) * 0.30 - this.sink.x + this.y.x + (this.s.float ? 0.0055 * Math.sin(t * 1.55) : 0) - (this.s.behind ? 0.009 : 0), bp = [0.5, 0.60], hp = s.head.pivot, lp = s.leaf?.pivot ?? hp;
    const body = this.mat(bp[0], bp[1], 0, (1 - sq * 0.6 + fat * 0.20 - this.vox * 0.020 - br * 0.003) * (1 + 0.020 * this.lean.x), (1 + sq + br * 0.009 + fat * 0.02 + this.vox * 0.042) * (1 + 0.020 * this.lean.x), this.x.x, up);
    const d = this.dip.x, head = Guest.mul(body, this.mat(hp[0], hp[1], this.tilt.x + this.lx.x * -1.2 + 0.010 * Math.sin(t * 0.83), 1 + fat * 0.10 + d * 0.02, 1 + br * 0.003 + fat * 0.05 - d * 0.02, this.lx.x * 0.35, br * 0.0009 - d * 0.030 + this.vox * 0.0045));
    const leaf = Guest.mul(head, this.mat(lp[0] - this.lx.x * 0.3, lp[1], this.leaf.x, 1, 1 + this.leaf.v * 0.004, this.lx.x * -0.3, -d * 0.004)); return { body, head, leaf };
  }

  /** 정수리의 자리(판의 0~1)와 이 구도에서의 크기 */
  crown() { const m = this.m?.head; if (!m) return null; const b = this.place(), a1 = this.asp, h = this.s.parts.head, x = h.pivot[0] * a1, y = h.box[3]; return [b.q[0] + b.k * (m[0] * x + m[3] * y + m[6] - b.p[0] * a1) / this.st.cam.aspect, b.q[1] + b.k * (m[1] * x + m[4] * y + m[7] - b.p[1]), b.k]; }

  /** 전화기: 몸통은 제자리에서 떨고, 수화기는 들리면 조금 떠서 말마다 까딱인다 */
  phone() {
    this.place(); const s = this.s.parts, t = this.t, k = this.shake ?? 0, sq = Math.max(-0.10, Math.min(0.10, this.squash.x * 0.05)), hp = s.head.pivot, lp = s.leaf.pivot, b = Math.sin(t * 71) * k * this.soft, foot = [hp[0], s.head.box[1]];
    const head = this.mat(foot[0], foot[1], b * 0.006, 1 - sq * 0.5, 1 + sq, b * 0.0010, this.y.x), up = this.lift.x, leaf = Guest.mul(head, this.mat(lp[0], lp[1], this.leaf.x * 0.35 + b * 0.030 - up * 0.13, 1, 1, up * 0.004, up * (0.0155 + 0.0012 * Math.sin(t * 2.1) + this.vox * 0.0042) + Math.abs(b) * 0.0028)); return { body: head, head, leaf };
  }

  /** 다 올라와 앉았는가. 그때부터 머리는 선반과 팔의 앞에 온다. 목이 긴 손님(tuck)의 머리는 늘 선반 뒤에 있다 */
  get seated() { return !this.s.behind && !this.s.tuck && this.rise.to > 0.5 && this.rise.x > 0.93 && !this.handsAt; }
  drawBehind() { if (!this.on || this.still) return; const m = this.m = this.mats(), T = this.s.parts.tail; if (T) this.part('tail', Guest.mul(m.body, this.mat(T.pivot[0], T.pivot[1], 0.055 * Math.sin(this.t * 1.15) + 0.028 * Math.sin(this.t * 2.7 + 1) + this.leaf.x * 0.22, 1, 1, 0, 0))); this.part('body', m.body); this.before = this.seated; if (!this.before) this.drawHead(); }
  drawHead() { const m = this.m; this.part('leaf', m.leaf); this.part('head', m.head); }

  /** 선반 앞의 몸: 얹은 팔, 머리, 든 팔의 차례 */
  drawFront() { if (this.on && this.still) { const m = this.m = this.mats(); for (const n of ['body', 'head', 'leaf']) this.part(n, m[n], { rim: true }); return; } if (!this.on || !this.m) return; this.drawHands('rest'); if (this.before) this.drawHead(); this.drawHands('up'); this.drawHands('hide'); }

  /** 팻말은 선반 위의 그릇과 컵보다 앞에 있다. 손은 팻말 뒤에서 받치고 위로 조금만 보여 글을 가리지 않는다 */
  drawSign() { if (!this.on || !this.m || this.signK.x < 0.02) return; this.drawHands('sign'); this.part('sign', Guest.mul(this.m.body, this.mat(0.5, 0.6, 0.02 * Math.sin(this.t * 1.3), 1, 1, 0, -(1 - this.signK.x) * 0.16)), { rim: true }); }

  /** 꼬치를 쥔 오른손. at은 손잡이의 자리(판의 0~1), w는 선반에서 손잡이까지 간 만큼 */
  drawGrip(at, w) {
    if (!this.on || this.still || !this.m) return; const [n, fx, fy] = PALM[this.s.who] ?? ['hold_r', 0.5, 0.5], p = this.s.parts[n], r = this.s.parts.rest_r; if (!p) return; const b = p.box, q = r.box, c = [mix(b[0], b[2], fx), mix(b[1], b[3], fy)], a = this.asp, h = this.m.body, x0 = mix(q[0], q[2], 0.42) * a, y0 = mix(q[1], q[3], 0.40), from = [(h[0] * x0 + h[3] * y0 + h[6]) / a, h[1] * x0 + h[4] * y0 + h[7]], to = this.unplace(at);
    const x = mix(from[0], to[0], w), y = mix(from[1], to[1], w) + 0.020 * Math.sin(Math.PI * w); this.part(n, this.mat(c[0], c[1], -0.10 * w, 1, 1, x - c[0], y - c[1]), { rim: true });
  }

  /** 손: 선반 위에 놓이거나 얼굴 앞으로 온다 */
  drawHands(only) {
    if (!this.on || this.still || this.rise.x < 0.35) return; const { body, head } = this.m, h = this.hands.x; if (h <= 0.01 && this.hands.to < 0.5) return;
    for (const [a, side] of [[this.armL, 'l'], [this.armR, 'r']]) { if (only && a.pose !== only) continue; const n = `${a.pose}_${side}`, p = this.s.parts[n]; if (!p) continue; const k = a.k.x, piv = p.pivot ?? [0.5, 0.65], s = side === 'l' ? -1 : 1, from = a.pose === 'rest' ? 0.030 : a.pose === 'sign' ? -0.10 : -0.034; const [gx, gy] = a.pose === 'sign' ? this.paw ?? [0, 0.036] : [0, 0]; this.part(n, Guest.mul(a.pose === 'rest' || a.pose === 'sign' ? body : head, this.mat(piv[0], piv[1], s * (1 - k) * 0.35 + (a.pose === 'up' ? Math.sin(this.t * 9 + s) * 0.05 * (this.wave ?? 0) : 0), 0.7 + 0.3 * Math.min(1.1, h), 0.7 + 0.3 * Math.min(1.1, h), s * gx, gy + (1 - k) * from * (h > 0.9 ? 1 : 0) + (1 - h) * 0.034)), { rim: true }); }
  }
}
