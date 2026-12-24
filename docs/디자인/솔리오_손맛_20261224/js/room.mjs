/* 다가간 방과 살아 있는 몽글을 그린다.
   그림은 모두 블렌더로 구운 것이다(굽기/손맛굽기.py). 브라우저는 구운 그림을 골라 겹치고 휘기만 한다. 3D 모형을 실시간으로 그리지 않는다.
   자리의 단위는 사무실 그림의 픽셀(3200x1720)이고, 화면의 점으로는 cam(s, ox, oy)이 옮긴다 */
import { openGL, picture } from './gl.mjs';
import { clamp, mix } from './spring.mjs';

const BASE = [746, 902], TALL = 386;              // 몽글의 밑단 앞과 키
const AXIS = [748.8, 725.3];                      // 밑과 꼭대기의 가운데 x

/* 몸이 휘는 셈. 같은 셈이 셰이더와 여기에 한 벌씩 있다: 머리 위에 얹은 편지와 말풍선이 몸을 따라가야 한다 */
const BEND = `
uniform vec4 pose;    // 키(늘어남), 기울기, 뜀, 밑단
uniform vec4 dent;    // 눌린 자리 x, y, 너비, 오목한 정도
uniform vec2 pull;    // 끌린 만큼
float dentAt(vec2 p){ vec2 d = p - dent.xy; return exp(-dot(d,d)/(2.*dent.z*dent.z)); }
vec2 bend(vec2 p){
  float g = dentAt(p);
  p += (dent.xy - p)*dent.w*g + pull*g;
  float h = clamp((${BASE[1].toFixed(1)} - p.y)/${TALL.toFixed(1)}, -.06, 1.25);
  float xc = mix(${AXIS[0].toFixed(1)}, ${AXIS[1].toFixed(1)}, h);
  float w = 1. + (inversesqrt(pose.x) - 1.)*mix(.8, 1.4, sin(3.14159*clamp(h*.92, 0., 1.)));
  vec2 o = vec2(xc + (p.x - xc)*w, ${BASE[1].toFixed(1)} - (${BASE[1].toFixed(1)} - p.y)*pose.x);
  o.x += pose.y*pow(max(h, 0.), 1.6) + pose.w*pow(1. - clamp(h*1.6, 0., 1.), 2.);
  o.y += .0011*pose.y*pose.y*max(h, 0.) - pose.z;
  return o;
}`;
export function bend(m, [x, y]) {
  const g = Math.exp(-((x - m.dent[0]) ** 2 + (y - m.dent[1]) ** 2) / (2 * m.dent[2] ** 2));
  x += (m.dent[0] - x) * m.dent[3] * g + m.pull[0] * g;
  y += (m.dent[1] - y) * m.dent[3] * g + m.pull[1] * g;
  const [sy, lean, hop, hem] = m.pose, h = clamp((BASE[1] - y) / TALL, -0.06, 1.25), xc = mix(AXIS[0], AXIS[1], h);
  const w = 1 + (1 / Math.sqrt(sy) - 1) * mix(0.8, 1.4, Math.sin(3.14159 * clamp(h * 0.92)));
  return [xc + (x - xc) * w + lean * Math.max(h, 0) ** 1.6 + hem * (1 - clamp(h * 1.6)) ** 2, BASE[1] - (BASE[1] - y) * sy + 0.0011 * lean * lean * Math.max(h, 0) - hop];
}

const VIEW = `
uniform vec3 cam; uniform vec2 res;
vec4 seen(vec2 p){ vec2 s = (p*cam.x + cam.yz)/res*2. - 1.; return vec4(s.x, -s.y, 0., 1.); }`;

const VS_PLATE = `layout(location=0) in vec2 q; uniform vec4 box; out vec2 p; out vec2 t; ${VIEW}
void main(){ p = mix(box.xy, box.zw, q); t = q; gl_Position = seen(p); }`;

/* 방: 창가의 잎과 뒤에 흐린 유주가 몇 점씩 흔들린다. 몽글이 뛰면 그 아래의 그늘이 걷힌다 */
const FS_ROOM = `in vec2 p; in vec2 t; out vec4 o; uniform sampler2D near, bare, foot; uniform vec4 box, spot, floor_; uniform vec3 fr; uniform vec2 grid, cell; uniform float time, lift, still;
vec3 ground(float i, vec2 q){ return texture(foot, (vec2(mod(i, grid.x), floor(i/grid.x)) + clamp(q, .75/cell, 1. - .75/cell))/grid).rgb; }
void main(){
  float leaf = smoothstep(560., 210., p.y)*exp(-pow((p.x - 390.)/215., 2.));
  float yuzu = exp(-pow((p.x - 1475.)/190., 2.) - pow((p.y - 660.)/230., 2.));
  float moru = exp(-pow((p.x - 1950.)/200., 2.) - pow((p.y - 640.)/300., 2.));
  vec2 s = leaf*vec2(2.6*sin(time*.83 + p.y*.011) + 1.2*sin(time*1.97 + p.x*.027), 1.1*sin(time*1.21 + p.x*.019));
  s.y += (yuzu*2.4*sin(time*1.05) + moru*2.6*sin(time*.86 + 1.3))*clamp((940. - p.y)/420., 0., 1.2);
  s *= still;
  vec3 c = texture(near, (p - s - box.xy)/(box.zw - box.xy)).rgb;
  vec2 f = (p - floor_.xy)/(floor_.zw - floor_.xy);
  if (f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) {
    vec2 e = min(f, 1. - f)*(floor_.zw - floor_.xy);
    c = mix(c, mix(ground(fr.x, f), ground(fr.y, f), fr.z), smoothstep(0., 22., min(e.x, e.y)));
  }
  vec2 b = (p - spot.xy)/(spot.zw - spot.xy);
  if (lift > .001 && b.x > 0. && b.x < 1. && b.y > 0. && b.y < 1.) {
    vec2 e = min(b, 1. - b)*(spot.zw - spot.xy);
    float m = smoothstep(0., 26., min(e.x, e.y))*lift;
    vec3 under = texture(bare, b).rgb;
    vec2 d = (p - vec2(752., 858.))/vec2(176., 47.);
    under *= 1. - .55*exp(-dot(d, d)*1.15)*(1. - .35*lift);
    c = mix(c, under, m);
  }
  o = vec4(c, 1.);
}`;

/* 몽글의 몸: 6도마다 구운 두 장을, 겉면이 옮겨 가는 만큼 밀어 맞춘 뒤 섞는다 */
const VS_BODY = `layout(location=0) in vec2 q; uniform vec4 box; out vec2 t; out vec2 p; ${VIEW} ${BEND}
void main(){ t = q; p = mix(box.xy, box.zw, q); gl_Position = seen(bend(p)); }`;
const FS_BODY = `in vec2 t; in vec2 p; out vec4 o; uniform sampler2D atlas, drift; uniform vec3 fr; uniform vec2 grid, cell; uniform vec4 box, dent, load; uniform float lift;
vec4 look(float i, vec2 q){
  q = clamp(q, .5/cell, 1. - .5/cell);
  return texture(atlas, (vec2(mod(i, grid.x), floor(i/grid.x)) + q)/grid);
}
void main(){
  vec2 D = (texture(drift, t).rg*2. - 1.)*5./(box.zw - box.xy);
  vec4 c = mix(look(fr.x, t - D*fr.z*6.), look(fr.y, t + D*(1. - fr.z)*6.), fr.z);
  vec2 d = p - dent.xy; float g = exp(-dot(d,d)/(2.*dent.z*dent.z));
  c.rgb *= 1. - dent.w*g*vec3(.26, .66, .72) + dent.w*g*dot(d/dent.z, vec2(.42, .5))*vec3(.34, .46, .46);   // 눌린 펠트는 잿빛이 아니라 짙은 산호색이 된다
  vec2 l = (p - load.xy)/vec2(load.z, load.z*.5);
  c.rgb *= 1. - load.w*exp(-dot(l,l))*vec3(.36, .86, .92);   // 봉투의 그늘도 잿빛이 아니라 짙은 산호색이다
  // 밑단 아래로 삐친 까만 그늘 털은 걷는다. 바닥의 그늘은 방향마다 따로 구워 두었다
  float black = 1. - smoothstep(.12, .40, c.r/max(c.a, .001));
  c *= 1. - black*smoothstep(846., 874., p.y)*mix(.82, 1., lift);
  o = c;
}`;

/* 구슬 눈: 눈의 한가운데를 정확한 자리에 놓고, 눈 둘레의 털은 몸에 녹인다. 몸이 휘어도 구슬은 동그랗다 */
const VS_EYE = `layout(location=0) in vec2 q; uniform vec2 at; uniform float half_; out vec2 d; ${VIEW} ${BEND}
void main(){ d = (q*2. - 1.)*half_; vec2 c = bend(at); float r = length(d); vec2 soft = bend(at + d); gl_Position = seen(mix(c + d, soft, smoothstep(17., 32., r))); }`;
const FS_EYE = `in vec2 d; out vec4 o; uniform sampler2D eyes; uniform vec4 ij; uniform vec2 fr, n; uniform vec2 off[4]; uniform float e, px, k;
vec4 look(float i, float j, vec2 f){ vec2 a = clamp(vec2(px*.5) + (d - f)*k, vec2(.5), vec2(px - .5)); return texture(eyes, vec2((i*px + a.x)/(n.x*px), ((j*2. + e)*px + a.y)/(n.y*2.*px))); }
void main(){
  vec4 c = mix(mix(look(ij.x, ij.z, off[0]), look(ij.y, ij.z, off[1]), fr.x), mix(look(ij.x, ij.w, off[2]), look(ij.y, ij.w, off[3]), fr.x), fr.y);
  o = c*(1. - smoothstep(24., 38., length(d)));
}`;

const FS_PLAIN = `in vec2 t; out vec4 o; uniform sampler2D pic; uniform float alpha; void main(){ o = texture(pic, t)*alpha; }`;

/* 우편함: 바닥은 책상에 붙어 있고 윗몸만 출렁인다. 덮개는 구운 여덟 장 사이를 잇는다 */
const BOXED = `uniform vec3 jig; uniform vec2 foot;   // 옆으로 쏠림, 키, 너비
vec2 boxed(vec2 p){ float h = (foot.y - p.y); return vec2(foot.x + (p.x - foot.x)*jig.z + jig.x*h/170.*(1. + h/400.), foot.y - h*jig.y); }`;
const VS_BOX = `layout(location=0) in vec2 q; uniform vec4 box; out vec2 t; ${VIEW} ${BOXED}
void main(){ t = q; gl_Position = seen(boxed(mix(box.xy, box.zw, q))); }`;
const FS_BOX = `in vec2 t; out vec4 o; uniform sampler2D pic; uniform vec3 fr; uniform float n;
vec4 look(float i){ return texture(pic, vec2((i + clamp(t.x, .003, .997))/n, t.y)); }
void main(){ o = mix(look(fr.x), look(fr.y), fr.z); }`;

/* 펠트 깃발: 지붕 구멍에서 솟아 펴지고, 흔들리다 선다 */
const VS_FLAG = `layout(location=0) in vec2 q; uniform vec4 box; uniform vec2 root; uniform vec4 fly; uniform float phase; out vec2 t; out float low; ${VIEW} ${BOXED}
void main(){
  t = q; vec2 p = mix(box.xy, box.zw, q);
  float x0 = root.x + 4., dx = max(0., p.x - x0), up = (root.y - p.y)/112.;
  p.x = min(p.x, x0) + dx*fly.y;
  p.y += fly.z*sin(dx*.082 - phase)*dx/60.;
  p.x += fly.w*up*up*20.;
  p.y += (1. - min(fly.x, 1.))*120.;
  p.y = root.y - (root.y - p.y)*(1. + max(fly.x - 1., 0.)*.55);   // 넘칠 때는 깃대가 빠지지 않고 늘어난다
  low = p.y - root.y;
  gl_Position = seen(boxed(p));
}`;
const FS_FLAG = `in vec2 t; in float low; out vec4 o; uniform sampler2D pic; void main(){ o = texture(pic, t)*(1. - smoothstep(-1.2, .4, low)); }`;

export async function createRoom(canvas, base = '그림/') {
  const at = await (await fetch(`${base}자리.json`)).json();
  const names = ['near', 'bare', 'foot', 'bito', 'desk', 'box', 'flag', 'turn', 'eye'];
  const [drift, ...pics] = await Promise.all([picture(`${base}drift.png`), ...names.map(n => picture(`${base}${n}.webp`))]);
  const G = openGL(canvas, { antialias: false }), { gl } = G;
  const T = { drift: G.texture(drift, { mip: false }) };
  names.forEach((n, i) => { T[n] = G.texture(pics[i]); });
  const one = G.grid(1, 1), net = G.grid(26, 28), bead = G.grid(14, 14), cloth = G.grid(20, 10);
  const P = {
    room: G.program(VS_PLATE, FS_ROOM), plain: G.program(VS_PLATE, FS_PLAIN), body: G.program(VS_BODY, FS_BODY), eye: G.program(VS_EYE, FS_EYE),
    box: G.program(VS_BOX, FS_BOX), flag: G.program(VS_FLAG, FS_FLAG),
  };
  const { cuts, yaws, eyez, eyes, sheet, k } = at, C = at.cam, R = C.rot;

  /* 세계의 자리 → 사무실 그림의 픽셀. 블렌더의 카메라와 같은 셈이다 */
  const project = ([x, y, z]) => {
    const v = [x - C.at[0], y - C.at[1], z - C.at[2]], c = R.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
    return [C.cx + C.f * c[0] / -c[2], C.cy - C.f * c[1] / -c[2]];
  };
  const [MX, MY, MZ] = at.doll.at, [SX, SY, SZ] = at.slot.at;
  const near = (p, d) => { const a = project(p), b = project(p.map((v, i) => v + d[i] * 0.01)); return [(b[0] - a[0]) * 100, (b[1] - a[1]) * 100]; };
  const place = {
    head: project([MX, MY, MZ + 1.004]), headX: near([MX, MY, MZ + 1], [1, 0, 0]),
    slot: project([SX, SY, SZ]), slotX: near([SX, SY, SZ], [1, 0, 0]), slotY: near([SX, SY, SZ], [0, 1, 0]),
    face: [737, 690], base: BASE, foot: at.boxfoot, root: at.flagfoot, boxAt: [(cuts.box[0] + cuts.box[2]) / 2, (cuts.box[1] + cuts.box[3]) / 2],
    letter: at.letter,
  };

  let W = 1, H = 1;
  const view = { cam: [1, 0, 0], res: [1, 1] };
  return {
    at, place, project,
    size(w, h, dpr) { W = w; H = h; G.size(w, h, dpr); view.res = [w, h]; },
    toScreen: ([x, y]) => [x * view.cam[0] + view.cam[1], y * view.cam[0] + view.cam[2]],
    toRoom: ([x, y]) => [(x - view.cam[1]) / view.cam[0], (y - view.cam[2]) / view.cam[0]],
    aim(s, ox, oy) { view.cam = [s, ox, oy]; },
    /* m: 몽글(pose, dent, pull, yaw, eyeYaw, eye, load), b: 우편함(jig, flap), f: 깃발(up, open, wave, lean, phase), near: 앞에 선 비토의 어긋남 */
    draw({ time, still = 1, m, b, f, lift = 0, front = [0, 0] }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      const deform = { pose: m.pose, dent: m.dent, pull: m.pull }, sheetOf = s => ({ grid: [s[0], Math.ceil(yaws.length / s[0])], cell: [s[1], s[2]] });
      const yi = clamp((m.yaw - yaws[0]) / 6, 0, yaws.length - 1.0001), i0 = Math.floor(yi), fr = [i0, i0 + 1, yi - i0];
      P.room.use({ ...view, box: cuts.near, spot: cuts.bare, floor_: cuts.foot, near: T.near, bare: T.bare, foot: T.foot, fr, ...sheetOf(sheet.foot), time, lift, still });
      one.draw();

      P.body.use({ ...view, ...deform, box: cuts.turn, atlas: T.turn, drift: T.drift, fr, ...sheetOf(sheet.turn), load: m.load, lift });
      net.draw();

      const ei = clamp((m.eyeYaw - yaws[0]) / 6, 0, yaws.length - 1.0001), a = Math.floor(ei), u = ei - a;
      const ej = clamp(m.eye, 0, eyez.length - 1.0001), c = Math.floor(ej), v = ej - c;
      for (let e = 0; e < 2; e++) {
        const q = [eyes[a][c][e], eyes[a + 1][c][e], eyes[a][c + 1][e], eyes[a + 1][c + 1][e]], w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
        const spot = [0, 1].map(n => q.reduce((s, x, i) => s + x[n] * w[i], 0));
        P.eye.use({ ...view, ...deform, at: spot, half_: sheet.eye[0] / k / 2 - 0.6, eyes: T.eye, ij: [a, a + 1, c, c + 1], fr: [u, v], n: [sheet.eye[1], sheet.eye[2]], off: q.flatMap(x => [x[2], x[3]]), e, px: sheet.eye[0], k });
        bead.draw();
      }

      P.plain.use({ ...view, box: cuts.desk, pic: T.desk, alpha: 1 });
      one.draw();
      const fl = clamp(b.flap, 0, 1) * (sheet.box[0] - 1.0001), f0 = Math.floor(fl);
      P.box.use({ ...view, box: cuts.box, foot: place.foot, jig: b.jig, pic: T.box, fr: [f0, f0 + 1, fl - f0], n: sheet.box[0] });
      one.draw();
      if (f.up > 0.01) {
        P.flag.use({ ...view, box: cuts.flag, foot: place.foot, jig: b.jig, root: place.root, fly: [f.up, f.open, f.wave, f.lean], phase: f.phase, pic: T.flag });
        cloth.draw();
      }
      const s = view.cam[0];
      P.plain.use({ ...view, cam: [s, view.cam[1] + front[0] * s, view.cam[2] + front[1] * s], box: cuts.bito, pic: T.bito, alpha: 1 });
      one.draw();
    },
  };
}
