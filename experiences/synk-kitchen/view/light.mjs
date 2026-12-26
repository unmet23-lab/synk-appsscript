// 빛. 블렌더에서 무리마다(밤, 알전구, 가스 불, 손님의 불) 따로 구운 것을 여기서 더한다.
// 판(plate)과 손님은 층을 더하면 되고, 실시간 음식은 같은 자리에서 구운 둘레 그림(env)과 알전구 셋으로 비춘다.
export const GROUPS = ['night', 'bulbs', 'flame', 'fire'];

/** 실시간으로 그리는 모든 것이 함께 쓰는 빛 셈 */
export const LIGHT = `
uniform vec3 uSH[9];            // 둘레에서 오는 고른 빛(무리를 이미 더한 값)
uniform sampler2D uEnv;         // 둘레 비침. 세로로 거칠기 다섯 단
uniform vec3 uBulbP[3]; uniform vec3 uBulbC[3]; uniform float uBulbR;   // 자리, 세기(복사 세기), 반지름
uniform vec3 uFireP; uniform vec3 uFireC;
uniform vec3 uEye;
uniform float uDay; uniform vec4 uWin; uniform float uWinZ;      // 흰 부엌인가, 긴 창의 자리(가운데와 반쪽 크기), 창의 높이
const float PI = 3.14159265;

vec3 irradiance(vec3 n){
  vec3 e = uSH[0]*.886227 + 2.*.511664*(uSH[1]*n.y + uSH[2]*n.z + uSH[3]*n.x)
    + 2.*.429043*(uSH[4]*n.x*n.y + uSH[5]*n.y*n.z + uSH[7]*n.x*n.z) + uSH[6]*(.743125*n.z*n.z - .247708) + .429043*uSH[8]*(n.x*n.x - n.y*n.y);
  return max(e, vec3(0.));
}
const float ENV_N = 5.;
vec3 envAt(vec3 d, float lv){
  float u = atan(d.x, d.y)/(2.*PI) + .5, v = asin(clamp(d.z, -1., 1.))/PI + .5;
  v = clamp(v, .012, .988);
  return texture(uEnv, vec2(u, (lv + v)/ENV_N)).rgb;
}
// 단마다의 거칠기는 0.06, 0.18, 0.36, 0.62, 1.0
vec3 envSpec(vec3 d, float rough){
  float l = rough < .18 ? (rough - .06)/.12 : rough < .36 ? 1. + (rough - .18)/.18 : rough < .62 ? 2. + (rough - .36)/.26 : 3. + (rough - .62)/.38;
  l = clamp(l, 0., 4.); float a = floor(min(l, 3.)), f = l - a;
  return mix(envAt(d, a), envAt(d, a + 1.), f);
}
// 가까운 알전구를 공으로 보고 가장 가까운 점을 비춘다. 볼록한 양념 위에 또렷한 불빛이 맺히는 까닭이다
vec3 orbSpec(vec3 p, vec3 n, vec3 v, vec3 lp, vec3 li, float rad, float a, vec3 f0){
  vec3 L = lp - p, r = reflect(-v, n); float d = length(L);
  vec3 c = dot(L, r)*r - L; vec3 q = L + c*clamp(rad/max(length(c), 1e-4), 0., 1.); vec3 l = normalize(q);
  vec3 h = normalize(l + v); float nl = max(dot(n, l), 0.), nh = max(dot(n, h), 0.), vh = max(dot(v, h), 0.), nv = max(dot(n, v), .02);
  float a2 = a*a, k = nh*nh*(a2 - 1.) + 1., D = a2/(PI*k*k), w = clamp(a + rad/(2.*d), 0., 1.); D *= (a/w)*(a/w);
  float g = (a + 1.)*(a + 1.)*.125, G = 1./((nl*(1. - g) + g)*(nv*(1. - g) + g)*4.);
  vec3 F = f0 + (1. - f0)*pow(1. - vh, 5.);
  return D*G*F*nl*li/(d*d);
}
vec3 orbDiff(vec3 p, vec3 n, vec3 lp, vec3 li, float wrap){
  vec3 L = lp - p; float d2 = dot(L, L); float nl = (dot(n, L)/sqrt(d2) + wrap)/((1. + wrap)*(1. + wrap)); return li*max(nl, 0.)/d2;
}
// 흰 부엌의 빛은 왼쪽 뒤의 긴 창에서 온다. 둘레가 온통 희어 고르게만 비추면 흰 떡이 종이처럼 납작해지니, 창 쪽은 밝고 이쪽은 그늘지게 한다
float dayK(vec3 n){ return uDay < .5 ? 1. : .36 + .42*smoothstep(-.70, .95, dot(n, vec3(-.36, .50, .787))); }
vec3 fresnel(float nv, vec3 f0, float rough){ return f0 + (max(vec3(1. - rough), f0) - f0)*pow(1. - nv, 5.); }
// 흰 부엌에서는 젖은 겉면마다 긴 창 하나가 낮게 비친다
vec3 winSpec(vec3 p, vec3 n, vec3 v, float ro, vec3 f0){
  if (uDay < .5) return vec3(0.); vec3 r = reflect(-v, n); if (r.z < .06) return vec3(0.);
  vec2 q = p.xy + r.xy/r.z*(uWinZ - p.z) - uWin.xy; float s = .02 + ro*.55;
  // 둥근 등에서는 창이 화소보다 얇게 비친다. 화소가 덮는 만큼 고르게 섞어 읽어야 점선으로 끊기지 않는다
  vec2 w = max(min(fwidth(q), vec2(6.)), vec2(2.*s)), e = max(min(q + w*.5, uWin.zw) - max(q - w*.5, -uWin.zw), 0.)/w; e = mix(e, e*e*(3. - 2.*e), step(w, 2.*uWin.zw)); float bar = mix(smoothstep(.012, .012 + s*.7, abs(abs(q.x) - uWin.z*.34)), .86, smoothstep(.10, .30, w.x));
  return vec3(13., 13.4, 14.)*e.x*e.y*mix(.22, 1., bar)*fresnel(max(dot(n, v), .05), f0, .1);
}
`;

/** 둘레 그림을 섞는 셰이더 */
export const mixer = (G) => (G.mixProgram ??= G.program(`#version 300 es\nin vec2 p; out vec2 uv; uniform vec4 uRect; void main(){ uv=p; gl_Position=vec4(uRect.xy+p*uRect.zw,0.,1.); }`,
      `#version 300 es\nprecision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA,uB,uC,uD; uniform vec4 uK; uniform vec4 uM;
       vec3 dec(sampler2D t, float m){ vec3 v=texture(t,uv).rgb; return (exp2(v*log2(1.+m*64.))-1.)/64.; }
       void main(){ o=vec4(dec(uA,uM.x)*uK.x+dec(uB,uM.y)*uK.y+dec(uC,uM.z)*uK.z+dec(uD,uM.w)*uK.w,1.); }`));

/** 구운 둘레 그림(무리마다 한 장)을 지금 켜진 세기로 더해 한 장으로 만든다. 세기가 바뀔 때만 다시 한다. */
export class Lights {
  constructor(G, stage, envs) {
    this.G = G; this.stage = stage; this.envs = envs; this.k = { night: 1, bulbs: 0, flame: 0, fire: 0 }; this.last = '';
    this.env = envs ? G.target(envs.night.w, envs.night.h, { format: 'rgba16f' }) : null;
    this.mix = envs ? mixer(G) : null;
    this.sh = new Float32Array(27); this.bulbP = new Float32Array(9); this.bulbC = new Float32Array(9); this.fireC = [0, 0, 0];
    stage.bulbs.forEach((b, i) => this.bulbP.set(b.at, i * 3));
    this.bulbK = stage.bulbs.map(() => 1);       // 알마다 따로(하나씩 켜지는 순간)
    this.vals = {};
  }

  /** 지금 세기로 셈을 새로 한다. 그리기 전에 한 번 부른다. */
  update(eye) {
    const { G, stage, k } = this, key = GROUPS.map((g) => k[g].toFixed(3)).join() + this.bulbK.map((x) => x.toFixed(2)).join();
    if (key !== this.last) {
      this.last = key; this.sh.fill(0);
      for (const g of GROUPS) { const s = stage.sh[g]; if (s && k[g]) for (let i = 0; i < 27; i++) this.sh[i] += s[i] * k[g]; }
      stage.bulbs.forEach((b, i) => { for (let c = 0; c < 3; c++) this.bulbC[i * 3 + c] = b.power[c] * k.bulbs * this.bulbK[i]; });
      this.fireC = (stage.fire?.power ?? [0, 0, 0]).map((x) => x * k.fire);
      if (this.env) {
        const { gl } = G; G.to(this.env); gl.disable(gl.BLEND); const e = this.envs, m = stage.envMax;
        G.blit(this.mix, { uA: e.night, uB: e.bulbs, uC: e.flame, uD: e.fire, uK: GROUPS.map((g) => k[g]), uM: GROUPS.map((g) => m[g]) });
      }
    }
    this.vals = { uSH: this.sh, uEnv: this.env, uBulbP: this.bulbP, uBulbC: this.bulbC, uBulbR: stage.bulbR, uFireP: stage.fire?.at ?? [0, 1.3, 1.4], uFireC: this.fireC, uEye: eye, uDay: this.day ? 1 : 0, uWin: this.win ?? [0, 3, 0.4, 0.14], uWinZ: 2.4 };
    return this.vals;
  }
}
