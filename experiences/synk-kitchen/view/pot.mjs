// 그릇 하나에 담긴 음식. 냄비와 손님 그릇이 같은 것을 쓴다.
// 위에서 본 높이 그림 하나로 떡과 어묵과 국물을 한 덩이로 잇고, 카메라에서 광선을 쏘아 그 면을 찾는다.
// 그래서 되직한 양념이 떡에 달라붙어 오르고, 떡 사이에 고이고, 알전구가 그 위에 맺힌다.
import { VERT_FULL } from './gl.mjs';
import { LIGHT } from './light.mjs';
import { RIM } from './stage.mjs';
import { BEND } from './mesh.mjs';

const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n';
const TAU = Math.PI * 2, FLAT = [0, 0, 0, 0];

const VS_SOLID = `${HEAD}
in vec3 p; in vec3 n; in vec2 t; in vec4 c; in vec3 p2; in vec3 n2; uniform float uMorph;
uniform mat4 uM; uniform float uRm, uTop; out vec3 vO; out vec2 vT; out vec4 vC; out float vZ;
${BEND}
void main(){ vec3 g = mix(p, p2, uMorph), h = mix(n, n2, uMorph); bend(g, h); vec4 w = uM*vec4(g, 1.); vO = p; vT = t; vC = c; vZ = w.z; gl_Position = vec4(w.xy/uRm, 1. - 2.*clamp(w.z/uTop, 0., 1.), 1.); }`;
// 고체 판: r 높이, g 양념이 붙는 정도, b 물든 정도, a 있음 / 색 판: rgb 제 빛깔, a 매끈함
const FS_SOLID = `${HEAD}
in vec3 vO; in vec2 vT; in vec4 vC; in float vZ; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform sampler2D uSkin; uniform float uHasSkin, uCoat, uStain, uGloss, uInner, uThin; uniform vec3 uTint;
float h3(vec3 p){ uvec3 q = uvec3(ivec3(p))*uvec3(1597334673u, 3812015801u, 2798796415u); return float((q.x ^ q.y ^ q.z)*1597334673u)*(1./4294967295.); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3. - 2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 a = uInner > .5 ? mix(vec3(.985, .985, .93), uTint, vC.r) : vC.rgb*uTint; if (uHasSkin > .5) a *= texture(uSkin, vT*vec2(1., .5) + vec2(0., .5)).rgb;
  float s = vn(vO*vec3(16., 22., 22.) + uStain*3.);
  o0 = vec4(vZ, uCoat*vC.a, uStain*(.75 + .5*s)*mix(.22, 1., vC.a), 1.); o1 = vec4(a, uGloss); o2 = vec4(uThin*10., 0., 0., 1.);          // 두께: 얇은 것은 밑이 비어 있다
}`;
// 끓는 거품: 부풀어 오르는 둥근 지붕. 가장 높은 것만 남긴다
const VS_BUB = `${HEAD}
in vec2 p; out vec2 q; uniform vec4 uB; uniform float uRm; void main(){ q = p*2. - 1.; gl_Position = vec4((uB.xy + q*uB.z)/uRm, 0., 1.); }`;
const FS_BUB = `${HEAD}
in vec2 q; out vec4 o; uniform vec4 uB; uniform float uDome, uSeed; void main(){ float an = atan(q.y, q.x), d = dot(q, q)*(1.12 + .13*sin(an*2. + uSeed) + .08*sin(an*3. + uSeed*2.3)); if (d > 1.) discard; float s = 1. - d; o = vec4(0., 0., 0., uB.w*mix(s*s*(3. - 2.*s), sqrt(s), uDome)); }`;

const FS_WAVE = `${HEAD}
in vec2 uv; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uDamp, uC, uBack, uRm, uRw, uT, uRoll, uVisc; uniform vec4 uDrop[8];
float hash(vec2 p){ uvec2 q = uvec2(ivec2(p))*uvec2(1597334673u, 3812015801u); return float((q.x ^ q.y)*1597334673u)*(1./4294967295.); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); vec4 h = vec4(hash(i), hash(i + vec2(1,0)), hash(i + vec2(0,1)), hash(i + vec2(1,1))); return mix(mix(h.x,h.y,f.x), mix(h.z,h.w,f.x), f.y); }
void main(){
  vec2 q = (uv*2. - 1.)*uRm; vec4 s = texture(uS, uv); float r = length(q);
  vec3 n4 = texture(uS, uv + vec2(uPx.x, 0.)).xyz + texture(uS, uv - vec2(uPx.x, 0.)).xyz + texture(uS, uv + vec2(0., uPx.y)).xyz + texture(uS, uv - vec2(0., uPx.y)).xyz; float a = n4.x + n4.z, va = n4.y*.25; s.x += s.z;          // 높이는 두 칸에 나눠 담는다. 반정밀도 한 칸에 쌓으면 반올림이 모여 물낯이 자글거린다
  float v = mix(s.y, va, uVisc) + (a*.25 - s.x)*uC; v = (v - s.x*uBack)*uDamp;
  for (int i = 0; i < 8; i++){ vec4 d = uDrop[i]; if (d.w != 0.){ float e = length(q - d.xy)/d.z; v += d.w*exp(-e*e)*(1. - e*e*.55); } }
  if (uRoll > 0.){ float e = n2(q*6. + vec2(0., uT*1.7))*n2(q*3.7 - vec2(uT*1.2, 0.)) - .25; v += e*uRoll; }
  float h = (s.x + v)*smoothstep(uRw + .02, uRw - .01, r), hi = unpackHalf2x16(packHalf2x16(vec2(h, 0.))).x; o = vec4(hi, v*smoothstep(uRw + .02, uRw - .01, r), h - hi, 1.);
}`;
// 번지는 양념: r 고추장의 진하기, g 우러난 정도, b 거품과 기름
const FS_DYE = `${HEAD}
in vec2 uv; out vec4 o; uniform sampler2D uS, uVel; uniform float uDt, uRm, uRw, uDiff, uMix; uniform vec2 uPx; uniform vec4 uAdd[4], uFoam[4]; uniform vec3 uAvg; uniform float uBoil, uTime;
uniform sampler2D uGrid; float nn(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(uGrid, (i + f*f*(3. - 2.*f) + 64.5)/256., 0.).r; }
void main(){
  vec2 q = (uv*2. - 1.)*uRm; vec2 v = texture(uVel, uv).xy; vec2 b = uv - v*uDt/(2.*uRm); vec2 bq = (b*2. - 1.)*uRm; float br = length(bq); if (br > uRw) b = (bq/br*uRw/uRm)*.5 + .5;
  vec4 s = texture(uS, b); vec4 a = (texture(uS, b + vec2(uPx.x, 0.)) + texture(uS, b - vec2(uPx.x, 0.)) + texture(uS, b + vec2(0., uPx.y)) + texture(uS, b - vec2(0., uPx.y)))*.25;
  s = mix(s, a, uDiff); float pat = nn(q*3.1 + 5.)*.6 + nn(q*7.3 - 2.)*.4 - .5; s.r = mix(s.r, uAvg.r*(1. + pat*.95), uMix);
  float roil = nn(q*4.6 + vec2(uTime*.21, -uTime*.16))*.6 + nn(q*9.5 - vec2(uTime*.17, uTime*.24))*.4; s.b = s.b*exp(-uDt*.75) + uDt*uBoil*1.25*smoothstep(.54, .78, roil);
  for (int i = 0; i < 4; i++){ vec4 d = uFoam[i]; if (d.w > 0.){ float e = length(q - d.xy)/d.z; s.b += d.w*exp(-e*e); } }
  for (int i = 0; i < 4; i++){ vec4 d = uAdd[i]; if (d.w > 0.){ float e = length(q - d.xy)/d.z; s.r += d.w*exp(-e*e*e); } }
  o = vec4(min(s.rgb, vec3(2.4, 2.4, 1.2)), 1.);
}`;
// 고체와 국물과 거품을 매끈하게 하나로 잇는다. r 겉면의 높이, g 그 아래 고체의 높이, b 양념의 진하기, a 고체가 있는가
const SMAX = 'float smax(float a, float b, float k){ float h = max(k - abs(a - b), 0.)/k; return max(a, b) + h*h*k*.25; }';
const FS_JOIN = `${HEAD}
in vec2 uv; out vec4 o; uniform sampler2D uSolid, uThick2, uWave, uDye, uBub; uniform float uLv, uK, uRm, uRw, uMen, uThick; uniform vec2 uWpx;
${SMAX}
// 물결 판은 성기니 매끈하게 이어 읽는다(네모진 결이 빛에 드러나지 않게)
float smoothRead(sampler2D t, vec2 u, vec2 px){ u = u/px + .5; vec2 i = floor(u), a = u - i, a2 = a*a, a3 = a2*a, w0 = (1. - 3.*a + 3.*a2 - a3)/6., w1 = (4. - 6.*a2 + 3.*a3)/6., w3 = a3/6., w2 = 1. - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 1. + w1/g0 - .5)*px, h1 = (i + 1. + w3/g1 - .5)*px;
  vec3 q = g0.y*(g0.x*texture(t, h0).xyz + g1.x*texture(t, vec2(h1.x, h0.y)).xyz) + g1.y*(g0.x*texture(t, vec2(h0.x, h1.y)).xyz + g1.x*texture(t, h1).xyz); return q.x + q.z; }
void main(){
  vec2 q = (uv*2. - 1.)*uRm; float r = length(q);
  vec2 h = .75/vec2(textureSize(uSolid, 0)); vec4 s = .25*(texture(uSolid, uv + h) + texture(uSolid, uv - h) + texture(uSolid, uv + vec2(h.x, -h.y)) + texture(uSolid, uv + vec2(-h.x, h.y))); float w = smoothRead(uWave, uv, uWpx); vec3 d = texture(uDye, uv).rgb; float bub = texture(uBub, uv).a;
  float hs = s.a > .004 ? s.r/max(s.a, .25)*smoothstep(0., .5, s.a) : 0.;
  vec2 h2 = 4./vec2(textureSize(uSolid, 0)); vec4 sb = .25*(textureLod(uSolid, uv + h2, 2.) + textureLod(uSolid, uv - h2, 2.) + textureLod(uSolid, uv + vec2(h2.x, -h2.y), 2.) + textureLod(uSolid, uv + vec2(-h2.x, h2.y), 2.));
  float hb = sb.r/max(sb.a, .25)*smoothstep(0., .6, sb.a); w *= 1. - .85*smoothstep(.018, .042, hb - uLv);          // 두꺼운 떡 둘레에서만 물결을 부드럽게 재운다. 칸 하나에서 뚝 끊으면 떡 옆구리에 빗살이 서고, 얇은 파까지 재우면 그 자리가 구멍처럼 꺼진다
  float men = (.0045 + .0085*smoothstep(.05, .35, uThick))*exp(-max(uMen - r, 0.)/.020);
  float hl = uLv <= 0.0005 ? -.01 : uLv + w + men;
  if (uLv > .0005) hl = smax(hl, uLv*.42, .020); if (uLv > .0005) hl += bub;
  float q1 = max(uK - abs(hb - hl), 0.)/uK, H = max(mix(min(hb, hs), hs, smoothstep(.002, .012, hs - hl)), hl) + q1*q1*uK*.25;
  // 얇은 것(어묵, 파)은 물 위로 드러난 만큼 밑이 비어 있다. 바닥까지 찬 벽을 세우지 않고 물낯을 그대로 둔다
  float th = .25*(texture(uThick2, uv + h).r + texture(uThick2, uv - h).r + texture(uThick2, uv + vec2(h.x, -h.y)).r + texture(uThick2, uv + vec2(-h.x, h.y)).r)/max(s.a, .01); if (uLv > .0005) H = mix(H, hl, smoothstep(.95, .80, th)*step(.004, s.a)*smoothstep(.003, .011, hs - hl));
  o = vec4(H - uLv, hs - uLv, d.r, hl - uLv);
}`;

const VS_FLAKE = `${HEAD}
in vec3 p; out float k; void main(){ k = p.z; gl_Position = vec4(p.xy, 0., 1.); }`;
const FS_FLAKE = `${HEAD}
in float k; out vec4 o; void main(){ o = vec4(k); }`;

const VS_VIEW = `${HEAD}
in vec2 p; out vec2 vUv; uniform vec4 uBox; uniform vec4 uFit; void main(){ vUv = mix(uBox.xy, uBox.zw, p); vec2 n = vUv*2. - 1.; gl_Position = vec4(n*uFit.xy + uFit.zw, 0., 1.); }`;

// 국물의 겉면(relief)과 그 위로 드러난 재료(모형)가 함께 쓰는 빛과 양념. 자리 p는 그릇 바닥 가운데에서 잰다
const FOOD = `
${RIM}
float rimAt(vec3 w){ if (cOn < .5) return 1.; vec3 d = w - cE; float t = (cRim.z - cE.z)/d.z; float r = length((cE + d*t).xy - cRim.xy), a = fwidth(r)*.75 + 1e-5; return smoothstep(cRim.w - a, cRim.w + a, r); }
uniform sampler2D uSurf, uSolid, uSkin, uPlate, uDye, uFlake; uniform vec3 uC; uniform vec3 uCamR, uCamU, uCamF; uniform float uCamK, uAsp;
uniform vec2 uMir; uniform float uBare, uRm, uRt, uRb, uRimH, uMaxH, uLv, uThick, uCook, uGrain, uTime, uSpec, uResid, uFade, uPlateOn, uResY; uniform vec2 uTx; uniform vec3 uFloorC; uniform vec4 uPlateBox;
${LIGHT}
uniform sampler2D uGrid; float n2(vec2 p){ vec2 i = floor(p), f = p - i; return textureLod(uGrid, (i + f*f*(3. - 2.*f) + .5)/256., 0.).r; }
float fbm(vec2 p){ return n2(p)*.55 + n2(p*2.03 + 7.1)*.28 + n2(p*4.1 + 3.7)*.17; }
float h3(vec3 p){ uvec3 q = uvec3(ivec3(p))*uvec3(1597334673u, 3812015801u, 2798796415u); return float((q.x ^ q.y ^ q.z)*1597334673u)*(1./4294967295.); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3. - 2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 toUv(vec2 q){ return q/uRm*.5 + .5; }
float wallR(float z){ return mix(uRb, uRt, clamp(z/uRimH, 0., 1.)); }
vec4 surf(vec2 q){ vec4 s = textureLod(uSurf, toUv(q), 0.) + vec4(uLv, uLv, 0., uLv); s.r = mix(s.r, min(s.r, s.a), uBare); return s; }
float hAt(vec2 u, float l){ vec2 s = textureLod(uSurf, u, l).rg; return max(s.r, s.g) + uLv; }

// 양념의 빛깔: 진하기 c, 익은 정도 k. cover는 두께마다 밑을 덮는 힘
vec3 deep(float c, float k){
  vec3 broth = vec3(.62, .30, .085), a = vec3(.72, .088, .010), b = vec3(.54, .034, .0052), d = vec3(.385, .0165, .0034), e = vec3(.21, .0078, .0024);
  vec3 r = c < .35 ? mix(broth, a, smoothstep(.0, .10, c)) : c < .65 ? mix(a, b, (c - .35)/.30) : c < 1.05 ? mix(b, d, (c - .65)/.40) : mix(d, e, smoothstep(1.05, 1.7, c));
  return r*mix(1.06, .84, k)*mix(vec3(1.), vec3(.90, .60, .60), uDay*smoothstep(.01, .14, c));          // 한낮의 흰빛에서는 붉은 국물이 바래 보이니 한 겹 짙게
}
vec3 cover(float c){ return mix(mix(vec3(.75, 1.35, 3.4), vec3(.26, .92, 3.5), uDay), vec3(24., 110., 240.)*(1. + 1.1*uCook), pow(clamp(c/.55, 0., 1.), 1.15)); }

// 알전구 하나하나의 그림자. 높이 그림을 불빛 쪽으로 여섯 걸음 더듬는다
float shadowTo(vec3 p, vec3 l){ float sh = 1.; for (int j = 1; j <= 6; j++){ float q = .0175*float(j); vec3 ps = p + l*q; if (ps.z > uMaxH) break; float over = hAt(toUv(ps.xy), 1.) - ps.z; sh = min(sh, 1. - clamp(over/(q*.34 + .004), 0., 1.)); } return sh; }

// 한낮의 맑은 국물 바닥: 우리는 다시마 한 장과, 볕이 물결에 모여 생긴 느슨한 빛 몇 줄
float kelp(vec2 q){ q = mat2(.857, .515, -.515, .857)*(q - vec2(.115, -.045)); q += vec2(n2(q*13. + 4.) - .5, n2(q*11. + 9.) - .5)*.030; q.y += sin(q.x*15. + .6)*.010; vec2 d = abs(q) - vec2(.150, .082); return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .012; }
// 물결에 모인 빛줄기. 느슨한 몇 줄만 천천히 흐른다
float web(vec2 q){ vec2 w = q*2.7 + vec2(fbm(q*3.1 + uTime*.06), fbm(q*3.1 + 7. - uTime*.05))*.9; float a = 1. - abs(2.*n2(w + vec2(uTime*.05, 0.)) - 1.), b = 1. - abs(2.*n2(w*1.35 + vec2(5.2, -uTime*.06)) - 1.); return pow(a, 9.) + .7*pow(b, 11.); }
vec3 broth(vec3 fl, vec2 q, float depth){
  fl *= 1. + (web(q)*.34 - .07)*smoothstep(.01, .06, depth);
  float k = kelp(q), sh = smoothstep(.030, -.012, kelp(q - vec2(.014, -.016))); fl *= 1. - .46*sh*smoothstep(-.006, -.001, k)*(1. - .35*smoothstep(0., .02, k));
  float in_ = smoothstep(.0035, -.0035, k), thin = exp(min(k, 0.)/.012), fold = fbm(q*vec2(22., 30.) + 3.); vec3 leaf = mix(vec3(.020, .026, .008), vec3(.115, .125, .022), thin*.75 + .20*smoothstep(.45, .75, fold)); leaf += vec3(.055, .060, .040)*smoothstep(.60, .78, fold)*(1. - thin);
  return mix(fl, leaf*(.55 + dot(fl, vec3(.33))*1.1), in_); }

struct Look { vec3 base; float coat, stain, solid, depth, deep, film, rough, shine, sss, fleck, foam, raw, bub; };
vec3 shade(vec3 p, vec3 n, vec3 v, vec3 D, float c, Look m, vec3 floorCol){
  vec3 pos = p + uC; vec2 u = toUv(p.xy); float nv = max(dot(n, v), .08*m.solid);
  // 그늘: 둘레보다 낮은 자리일수록 어둡다. 넓이를 셋으로 본다
  float b2 = hAt(u, 3.), b4 = hAt(u, 4.6), b6 = hAt(u, 6.);
  float occ = max(b2 - p.z, 0.)*15. + max(b4 - p.z, 0.)*13. + max(b6 - p.z, 0.)*8.; float ao = 1./(1. + occ*1.35);
  ao *= mix(.70, 1., smoothstep(.0, .16, wallR(p.z) - length(p.xy)));
  vec3 dc = deep(c, uCook); dc = mix(dc, dc*vec3(1.35, 1.9, 2.6) + vec3(.055, .020, .006)*smoothstep(.05, .4, c), max(m.foam*.62, m.bub*.50)); vec3 nd = normalize(mix(n, vec3(0., 0., 1.), m.sss*mix(.46, .16, uDay))), dif = irradiance(nd)*ao; float shSum = 0.;
  for (int i = 0; i < 3; i++){ vec3 L = uBulbP[i] - pos; float sh = shadowTo(p + n*.008, normalize(L)); dif += orbDiff(pos, nd, uBulbP[i], uBulbC[i], .22 + m.sss*.3)*mix(.14 + m.sss*.22, 1., sh)*mix(1., ao, .5); shSum += sh/3.; }
  dif += orbDiff(pos, n, uFireP, uFireC, .3); dif *= mix(mix(1., .78, uDay), dayK(n), m.solid);
  dif += dc*irradiance(vec3(0., 0., 1.))*(1. - ao)*1.2*smoothstep(.05, .4, c);           // 둘레의 붉은 양념이 되비친 빛
  vec3 under = vec3(0.); float wet = mix(smoothstep(0., .010, m.deep), smoothstep(0., .010, m.depth), m.solid);
  if (m.solid > .004){
    vec3 st = mix(m.base, m.base*mix(vec3(1.), vec3(.93, .30, .095), clamp(c*1.2, 0., 1.)), clamp(m.stain, 0., 1.));
    under = mix(dc, st, exp(-cover(c)*(m.film + m.depth*.85)*2.))*m.solid;
  }
  if (m.solid < .996){
    vec3 T = exp(-cover(c)*m.deep*1.9*(1. + 2.2*uCook*(1. - smoothstep(0., .1, c)))), body = dc*dif/PI*mix(.10 + .75*uCook, 1., smoothstep(0., .10, c)), col = mix(body, floorCol*mix(vec3(1.), mix(vec3(1., .86, .62), vec3(1.), uDay), smoothstep(0., .05, m.deep)), T); under += col*PI/max(dif, vec3(1e-4))*(1. - m.solid);
  }
  // 속이 비치는 떡은 그늘진 쪽에 잿빛이 아니라 우윳빛 온기가 남는다
  if (m.raw > .001){ float lum = dot(dif, vec3(.34, .40, .26)), up_ = dot(irradiance(vec3(0., 0., 1.)), vec3(.34, .40, .26)); for (int i = 0; i < 3; i++) up_ += dot(orbDiff(pos, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2), vec3(.34, .40, .26)); float dark = 1. - clamp(lum/max(up_, 1e-4), 0., 1.); under *= mix(vec3(1.), mix(vec3(1.), vec3(1.10, .955, .80), dark), m.raw); dif += m.raw*(1. - uDay)*up_*.36*(.5 - .5*n.z)*vec3(1.10, .95, .74); }          // 아래를 보는 단면에는 냄비 바닥에서 되비친 빛이 든다. 없으면 떡 끝이 뚫린 대롱처럼 보인다
  under = mix(under, vec3(.17, .010, .0025), m.fleck*.72);                                  // 고춧가루
  vec3 col = under*dif/PI; col += under*irradiance(normalize(mix(n, vec3(0., 0., 1.), .5)))*(1. - nv)*(1. - nv)*m.solid*.10;     // 가장자리로 스민 빛
  float glaze = max(wet, m.solid*mix(mix(.86, .30, m.raw), 1., m.coat*smoothstep(.05, .4, c))), ro = mix(m.rough, mix(.075, .095, clamp(c*1.4, 0., 1.)) + .30*m.foam, glaze);
  vec3 dn = fwidth(n); ro = sqrt(ro*ro + min(dot(dn, dn)*.35, .20));                       // 화소보다 잔 굴곡은 거칠기로 바꾼다
  vec3 f0 = vec3(.043), R = reflect(D, n); R.z = abs(R.z)*.96 + .02; R = normalize(R); float up = mix(1., smoothstep(-.10, .55, reflect(D, n).z), m.solid); vec3 ev = mix(dc*irradiance(vec3(0., 0., 1.))*.18, envSpec(R, max(ro, .17 + .03*m.solid)), up); ev = ev/(1. + max(ev.r, max(ev.g, ev.b))*.45); ev = mix(ev, vec3(dot(ev, vec3(.30, .50, .20)))*vec3(1.08, 1., .90), .80*smoothstep(.05, .30, c)); vec3 sp = ev*fresnel(nv, f0, ro)*mix(.35, 1., ao); float al = max(ro*ro, max(mix(.006, .055, uDay*m.solid), .034*m.bub));          // 한낮의 빛은 넓게 맺힌다. 좁으면 떡 등에 점선처럼 끊긴다
 
  vec3 far = vec3(0., uMir.y*(1. - m.solid), 0.); float sx = mix(uMir.x, 1., m.solid);          // 물에 비친 알전구는 화면 안쪽으로 조금 물려 냄비 안에 맺히게 한다
  for (int i = 0; i < 3; i++) sp += orbSpec(pos, n, v, uBulbP[i]*vec3(sx, 1., 1.) + far, uBulbC[i]*mix(mix(.26, 1.15, m.bub), 1., m.solid), uBulbR*mix(mix(.58, .80, m.bub), 1., m.solid), al, f0)*mix(.2, 1., shSum);          // 물낯에는 작고 또렷하게 맺힌다. 크게 맺히면 물결에 쪼개져 흰 얼룩이 된다
  sp += orbSpec(pos, n, v, uFireP, uFireC, .16, max(al, .01), f0)*mix(1., .10, uDay); sp = sp*mix(1., mix(.45, 1., m.solid), uDay) + winSpec(pos, normalize(mix(n, vec3(0., 0., 1.), .45*(1. - m.solid))), v, ro, f0);
  col += sp*uSpec*mix(.55, 1., glaze)*m.shine; float top = max(col.r, max(col.g, col.b)); return col/(1. + max(top - 1.1, 0.)*.42);          // 아주 밝은 값은 눌러 둔다(테두리의 톱니를 막는다)
}`;

const FS_VIEW = `${HEAD}
in vec2 vUv; out vec4 o; uniform vec4 uRing[4];
${FOOD}
/** 떨어진 자리에서 퍼져 나가는 물결 한 겹: xy 기울기, z 바닥에 모인 빛. 겹겹의 고리가 되지 않게 마루 하나만 둔다 */
vec3 rings(vec2 p){ vec3 s = vec3(0.); for (int i = 0; i < 4; i++){ vec4 q = uRing[i]; if (q.w <= 0.) continue; vec2 d = p - q.xy; float r = length(d) + (n2(p*9. + q.xy*31.) - .5)*.046, w = .021 + q.z*.055, x = (r - .050 - q.z*.78)/w, a = q.w*exp(-q.z*2.7)*smoothstep(0., .05, q.z), e = exp(-x*x); s += vec3(d/max(r, 1e-4)*(-2.*x/w)*e*a*.0060, (e - .45*exp(-(x + 1.7)*(x + 1.7)))*a); } return s; }
void main(){
  vec2 nd = vUv*2. - 1.; vec3 D = normalize(uCamF + uCamR*(nd.x*uAsp/uCamK) + uCamU*(nd.y/uCamK));
  vec3 E = uEye - uC; float t0 = (uRimH - E.z)/D.z; float r0 = length((E + D*t0).xy);
  float aa = fwidth(r0)*.8 + 1e-5, edge = smoothstep(uRt + aa, uRt - aa, r0)*clearOfRim(vUv); if (edge <= 0.) discard;
  // 테 높이에서 바닥까지 내려가며 겉면이나 벽을 찾는다. 테보다 높이 드러난 재료는 모형이 따로 그린다
  float tA = (min(uRimH, uMaxH) - E.z)/D.z, tB = (-.002 - E.z)/D.z, hitT = -1.; bool wall = false;
  const int N = 22; float dt = (tB - tA)/float(N), t = tA, lo = -1.;
  for (int i = 0; i <= N; i++){ vec3 q = E + D*t; if (min(q.z - surf(q.xy).r, wallR(q.z) - length(q.xy)) < 0.){ lo = i == 0 ? t : t - dt; hitT = t; break; } t += dt; }
  if (hitT > 0.){ for (int j = 0; j < 5; j++){ float m = (lo + hitT)*.5; vec3 q = E + D*m; if (min(q.z - surf(q.xy).r, wallR(q.z) - length(q.xy)) < 0.) hitT = m; else lo = m; } vec3 q = E + D*hitT; wall = (wallR(q.z) - length(q.xy)) < (q.z - surf(q.xy).r); }
  if (hitT < 0.) hitT = tB;
  vec3 p = E + D*hitT, v = -D; vec2 u = toUv(p.xy);
  if (wall){
    // 벽: 구운 판을 그대로 두고, 닦인 쇠에 비친 양념의 붉은 빛만 얹는다
    if (uLv < .001 && uResid < .01) discard;
    vec2 dir = normalize(p.xy); float sl = (uRt - uRb)/uRimH; vec3 wn = normalize(vec3(-dir, sl)); vec3 R = reflect(D, wn);
    float up = max(p.z - uLv, 0.); vec2 q2 = p.xy; float reach = smoothstep(.02, .42, -R.z); if (R.z < -.02) q2 = p.xy + R.xy*(up/-R.z);
    q2 *= min(1., (uRt*.97)/max(length(q2), 1e-3)); vec4 al = textureLod(uSkin, toUv(q2), 4.); float c = textureLod(uDye, toUv(q2), 0.).r;
    vec3 cs = mix(deep(c, uCook), al.rgb*al.rgb/max(al.a, .3), al.a*.35), lit = irradiance(vec3(0., 0., 1.)); for (int i = 0; i < 3; i++) lit += orbDiff(p + uC, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2);
    vec3 refl = cs*lit/PI*.72; float a = reach*exp(-up/.055)*.80*smoothstep(0., .25, c + .10)*smoothstep(.001, .014, uLv);          // 다 비운 그릇의 벽에는 비칠 국물이 없다
    // 졸아들며 남은 자국
    float ph = atan(p.y, p.x), rs = smoothstep(uResid + .004, uResid - .010, p.z + .010*fbm(vec2(ph*9., 2.)) - .004)*step(.001, uResid)*(.55 + .45*fbm(vec2(ph*22., p.z*60.)));
    vec3 film = deep(.95, min(1., uCook + .2))*lit/PI*.9; float ra = rs*mix(.52, .86, step(uLv, .001))*smoothstep(.1, .5, c)*(.35 + .65*smoothstep(.35, .62, fbm(vec2(ph*7., p.z*26. + 5.))));
    // 다 비운 그릇: 국물이 찼던 높이까지 얇은 막이 남고, 아래로 갈수록 짙게 흘러내렸다
    if (uLv < .001){ float top = uResid*(.90 + .22*(fbm(vec2(cos(ph), sin(ph))*2.1 + 7.) - .5)), y = p.z/max(top, 1e-3), run = fbm(vec2(ph*6.5, p.z*5. + 1.)), th = smoothstep(1.03, .97, y)*(.10 + .75*pow(clamp(1. - y, 0., 1.), 1.5) + .55*smoothstep(.46, .66, run)*(1. - .55*y) + .30*smoothstep(.10, .0, abs(y - .95)))*smoothstep(.05, .3, c);
      vec3 tr = exp(-th*vec3(.10, 1.9, 4.6)); float al2 = clamp(1. - tr.b, 0., 1.); vec3 wet = vec3(.82, .80, .74)*tr*lit/PI; vec3 bn = normalize(wn + vec3(0., 0., .35)); for (int i = 0; i < 3; i++) wet += orbSpec(p + uC, bn, v, uBulbP[i], uBulbC[i], uBulbR, .012, vec3(.04))*smoothstep(.12, .5, th)*.8; o = vec4(wet*al2, al2)*edge*uFade; return; }
    o = vec4(refl*a*(1. - ra) + film*ra, a + ra - a*ra)*edge*uFade; return;
  }
  float foot = hitT*2./(uCamK*uResY)/max(-D.z, .2), whole = edge; edge *= smoothstep(-.2*foot, 1.3*foot, wallR(p.z) - length(p.xy));
  vec4 s = surf(p.xy), so = textureLod(uSolid, u, .7); float H = s.r, hs = s.g, c = s.b, solid = step(.3, so.a), depth = max(H - hs, 0.); c *= 1. + (fbm(p.xy*5.2 + 3.1) - .5)*.34*smoothstep(.1, .5, c)*(.4 + .6*uThick);
  if (uLv < .001 && solid < .5){ float b4 = hAt(u, 4.6), b2 = hAt(u, 3.), sh = 1. - 1./(1. + b2*22. + b4*16.); vec2 dr = p.xy*vec2(9., 15.); float left = smoothstep(.0, .02, uResid)*smoothstep(.05, .3, c), th = left*(.30 + 1.5*smoothstep(.34, .62, fbm(dr*.8 + 3.) + .22*smoothstep(.75, 1., length(p.xy)/uRb))); vec3 tr = exp(-th*vec3(.10, 1.9, 4.6)); left = clamp(1. - tr.b, 0., 1.)*.96;
    vec3 lit = irradiance(vec3(0., 0., 1.)); for (int i = 0; i < 3; i++) lit += orbDiff(p + uC, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2); vec3 pool = vec3(.82, .80, .74)*tr*lit/PI*(1. - .55*sh); for (int i = 0; i < 3; i++) pool += orbSpec(p + uC, normalize(vec3((vec2(fbm(p.xy*30.), fbm(p.xy*30. + 9.)) - .5)*.22, 1.)), v, uBulbP[i], uBulbC[i], uBulbR, .010, vec3(.04))*smoothstep(.2, .9, th); o = vec4(pool*left, sh + left - sh*left)*whole*uFade; return; }      // 마른 바닥: 재료의 그늘만 얹는다
  bool clear = uBare > .35 && uLv > .001; if (clear && solid > .5){ solid = 0.; hs = 0.; depth = H; }          // 맑은 물에서는 물 밑까지 모형이 그린다. 여기서는 물과 바닥만 맡는다
  bool below = !clear && uLv > .001 && hs - s.r > .003;          // 얇은 어묵 밑으로 들여다보이는 국물
  float dim = below ? smoothstep(.1, .8, textureLod(uSolid, u, 2.6).a) : 0.; if (below){ solid = 0.; hs = 0.; H = s.a; depth = H; }
  if (uDay > .5 && solid < .5) depth = max(H - max(hs, clamp((length(p.xy) - uRb)/(uRt - uRb), 0., 1.)*uRimH), 0.);          // 비스듬한 벽 위에서는 얕다. 가장자리로 갈수록 맑아져 바닥이 비쳐 보인다
  // 겉면의 기울기: 가까운 차이와 조금 넓은 차이를 섞어 잔물결은 살리고 계단은 지운다
  int ch = clear || below ? 3 : 0;          // 맑은 물에서는 물낯만 본다. 재료의 높이가 섞이면 둘레에 흰 점이 튄다
  vec2 e = uTx*1.4, e2 = uTx*3.2; vec2 g1 = vec2(textureLod(uSurf, toUv(p.xy + vec2(e.x, 0.)), 0.)[ch] - textureLod(uSurf, toUv(p.xy - vec2(e.x, 0.)), 0.)[ch], textureLod(uSurf, toUv(p.xy + vec2(0., e.y)), 0.)[ch] - textureLod(uSurf, toUv(p.xy - vec2(0., e.y)), 0.)[ch])/(2.*e);
  vec2 g2 = vec2(textureLod(uSurf, toUv(p.xy + vec2(e2.x, 0.)), 1.)[ch] - textureLod(uSurf, toUv(p.xy - vec2(e2.x, 0.)), 1.)[ch], textureLod(uSurf, toUv(p.xy + vec2(0., e2.y)), 1.)[ch] - textureLod(uSurf, toUv(p.xy - vec2(0., e2.y)), 1.)[ch])/(2.*e2);
  // 모형 아래로 드러난 절벽(재료의 옆면): 칸마다 재료와 국물이 번갈아 읽히지 않게 안쪽 색을 고르게 읽고, 옆을 보는 면으로 친다
  float cliff = clear || below ? 0. : step(1.5, length(g2)); if (cliff > .5){ vec2 iq = toUv(p.xy + normalize(g2)*uTx*6.); vec4 si = textureLod(uSolid, iq, 2.); if (si.a > .35){ so = si; u = iq; solid = 1.; H = hs = p.z; depth = 0.; } else cliff = 0.; }
  vec2 g = mix(g2, g1, .4*(1. - cliff)*(1. - smoothstep(.10, .45, length(g2)))); 
  // 재료 둘레의 물낯은 넓게 읽어, 감겨 오르는 자리에 걸린 빛이 점점이 끊기지 않고 한 줄로 이어지게 한다
  float cov = textureLod(uSolid, u, 2.4).a, near = smoothstep(.02, .22, cov)*(1. - smoothstep(.80, .99, cov))*(1. - cliff); if (near > .01){ vec2 e3 = uTx*5.; g = mix(g, vec2(textureLod(uSurf, toUv(p.xy + vec2(e3.x, 0.)), 2.4)[ch] - textureLod(uSurf, toUv(p.xy - vec2(e3.x, 0.)), 2.4)[ch], textureLod(uSurf, toUv(p.xy + vec2(0., e3.y)), 2.4)[ch] - textureLod(uSurf, toUv(p.xy - vec2(0., e3.y)), 2.4)[ch])/(2.*e3), near); }
  float fine = uGrain*(1. - smoothstep(.10, .45, length(fwidth(p.xy))*46.)); vec2 gp = p.xy*46.; float gr = n2(gp + 3.) - .5;
  vec2 gg = vec2(n2(gp + vec2(3.5, 3.)) - .5 - gr, n2(gp + vec2(3., 3.5)) - .5 - gr)*fine*(.003 + .006*smoothstep(.2, .9, c));
  vec2 lq = p.xy*8.5 + vec2(uTime*.05, -uTime*.035); float lr = fbm(lq); gg += vec2(fbm(lq + vec2(.35, 0.)) - lr, fbm(lq + vec2(0., .35)) - lr)*(.05 + .055*uThick + .03*uCook)*smoothstep(0., .02, depth)*uGrain; vec2 lw = p.xy*4.3 + vec2(-uTime*.16, uTime*.11); float l0 = fbm(lw); gg += vec2(fbm(lw + vec2(.4, 0.)) - l0, fbm(lw + vec2(0., .4)) - l0)*.16*(1. - smoothstep(.0, .22, uThick))*smoothstep(0., .02, depth)*uGrain;
  float bub = (1. - solid)*(clear ? 0. : 1.)*smoothstep(.006, .020, s.a - uLv)*smoothstep(.02, .06, wallR(uLv) - length(p.xy)); gg *= 1. - .9*bub; c *= 1. - .46*bub; depth -= bub*clamp(s.a - uLv, 0., depth*.92); vec3 ring = solid < .5 && uLv > .01 ? rings(p.xy)*(1. - .8*smoothstep(.1, .6, uThick)) : vec3(0.); gg += ring.xy;
  // 맑은 물은 물 밖으로 나온 재료의 옆을 타고 살짝 감겨 올라간다. 그 비탈에 빛이 걸려야 재료가 물에 잠겨 있는 것이 보인다
  if (uBare > .5 && uLv > .01 && solid < .5){ vec2 em = uTx*5.; vec4 q4 = vec4(textureLod(uSurf, toUv(p.xy + vec2(em.x, 0.)), 3.3).g, textureLod(uSurf, toUv(p.xy - vec2(em.x, 0.)), 3.3).g, textureLod(uSurf, toUv(p.xy + vec2(0., em.y)), 3.3).g, textureLod(uSurf, toUv(p.xy - vec2(0., em.y)), 3.3).g); q4 = smoothstep(vec4(uLv*.25), vec4(uLv*1.15), q4 + uLv); gg += vec2(q4.x - q4.y, q4.z - q4.w)/(2.*em)*.0030; }
  if (solid < .5 && !clear) g *= mix(1., .62, smoothstep(.05, .30, uThick)*(1. - smoothstep(.06, .30, length(g))));          // 되직한 국물에서는 잔물결이 죽는다
  vec3 n = normalize(mix(vec3(-g - gg, 1.), vec3(-normalize(g2 + 1e-6), .30), cliff)), sk = textureLod(uSkin, u, cliff > 0. ? 2. : .7).rgb/clamp(so.a, .3, 1.); so.gb /= clamp(so.a, .3, 1.);          // 가장자리에서 빈칸의 검정이 섞이지 않게
  Look m; m.bub = bub; m.base = sk*sk; m.coat = so.g; m.stain = so.b; m.solid = solid; m.depth = m.deep = depth; m.raw = 0.; m.film = so.g*(.004 + cliff*.010*exp(-max(p.z - s.a, 0.)/.010)); m.rough = .34; m.sss = solid*.6; vec4 fk = textureLod(uFlake, u, 0.); m.fleck = fk.a*smoothstep(.0, .006, depth); m.foam = (1. - solid)*clamp(textureLod(uDye, u, 0.).b, 0., 1.)*smoothstep(.0, .02, depth)*mix(.30, 1., smoothstep(.05, .35, c)); if (m.foam > .01){ vec2 fq = p.xy*92.; float f0_ = n2(fq); n = normalize(n + vec3(n2(fq + vec2(.6, 0.)) - f0_, n2(fq + vec2(0., .6)) - f0_, 0.)*.03*m.foam*(1. - smoothstep(.2, .7, length(fwidth(fq))))); }
  m.shine = (1. - .60*m.foam)*(1. - solid*smoothstep(-.002, .004, hs - s.a)*.9)*(1. - .92*smoothstep(.55, 1.7, length(g)));
  m.shine *= 1. - (1. - solid)*smoothstep(.03, .30, cov)*smoothstep(.10, .42, length(g));          // 재료에 닿은 자리의 가파른 물낯은 칸마다 튀지 않게 재운다
  m.shine = mix(m.shine, 1.25*(1. - .55*smoothstep(.9, 2.2, length(g))), m.bub); m.shine *= 1. - .85*dim; vec3 fl = uFloorC;
  if (solid < .5 && uPlateOn > .5){ vec3 w = vec3(p.xy + uC.xy + n.xy*depth*.42 + D.xy*depth*.25, uC.z) - uEye; float wz = dot(w, uCamF); vec2 pu = vec2(dot(w, uCamR)*uCamK/uAsp, dot(w, uCamU)*uCamK)/wz*.5 + .5; fl = texture(uPlate, (pu - uPlateBox.xy)/uPlateBox.zw).rgb;
    // 닦인 쇠 바닥은 어두운 천장을 비춰 검다. 맑은 물이 간장처럼 보이지 않게, 물속 바닥이 알전구 빛을 받아 드러나게 한다
    if (uDay < .5){ vec3 lf = irradiance(vec3(0., 0., 1.)); for (int i = 0; i < 3; i++) lf += orbDiff(p + uC, vec3(0., 0., 1.), uBulbP[i], uBulbC[i], .2); float wk = smoothstep(.0, .05, depth)*(1. - smoothstep(.0, .12, c)); lf = vec3(dot(lf, vec3(.34, .40, .26))); fl = mix(fl, (mix(fl, vec3(dot(fl, vec3(.34, .40, .26)))*vec3(1.18, 1., .80), .55)*1.55 + vec3(.40, .312, .222)*lf/PI*.29)*(1. + web(p.xy + n.xy*depth*.42 + D.xy*depth*.25)*1.35), wk); }
    float b4 = hAt(u, 4.6); fl *= 1./(1. + max(b4 - H, 0.)*18. + max(hAt(u, 3.2) - H, 0.)*34.);
    // 물결이 볼록한 자리로 빛이 모여 바닥에 어른거린다
    vec2 e3 = uTx*12.; float mid = hAt(u, 2.), lap = (hAt(toUv(p.xy + vec2(e3.x, 0.)), 2.) + hAt(toUv(p.xy - vec2(e3.x, 0.)), 2.) + hAt(toUv(p.xy + vec2(0., e3.y)), 2.) + hAt(toUv(p.xy - vec2(0., e3.y)), 2.) - 4.*mid)/(e3.x*e3.x); fl *= clamp(1. - lap*depth*mix(.30, .85, uDay), .72, 1.75);
    { float k = ring.z*smoothstep(.01, .04, depth); fl = fl*(1. + k*mix(.9, .3, uDay)) + max(k, 0.)*mix(vec3(.34, .265, .175), vec3(.16), uDay); }
    if (uDay > .5) fl = broth(fl, p.xy + n.xy*depth*.42 + D.xy*depth*.25, depth); }
  // 국물에 잠긴 재료의 가장자리는 국물로 서서히 풀린다(높이 그림의 칸이 각져 보이지 않게)
  if (solid > .5 && cliff < .5 && c > .06){ float k = mix(1., smoothstep(.55, .97, textureLod(uSolid, u, 2.6).a), smoothstep(.06, .18, c)); m.solid = k; m.sss *= k; m.film *= k; m.deep = max(H, .02); }
  vec3 col = shade(p, n, v, D, c, m, fl)*(1. - .30*dim);
  o = vec4(col, 1.)*edge*uFade;
}`;

// 국물 위로 드러난 재료: 모형 그대로 그려 테두리와 자른 면이 또렷하다
const VS_PIECE = `${HEAD}
in vec3 p; in vec3 n; in vec2 t; in vec4 c; in vec3 p2; in vec3 n2; uniform float uMorph; uniform mat4 uM, uVP; uniform vec4 uFit; uniform vec3 uC; centroid out vec3 vP; centroid out vec3 vN; centroid out vec2 vT; centroid out vec4 vC; centroid out vec3 vO;
${BEND}
void main(){ vec3 g = mix(p, p2, uMorph), h = mix(n, n2, uMorph); bend(g, h); vec4 w = uM*vec4(g, 1.); vP = w.xyz; vN = mat3(uM)*h; vT = t; vC = c; vO = p; vec4 q = uVP*vec4(w.xyz + uC, 1.); q.xy = q.xy*uFit.xy + uFit.zw*q.w; gl_Position = q; }`;
const FS_PIECE = `${HEAD}
centroid in vec3 vP; centroid in vec3 vN; centroid in vec2 vT; centroid in vec4 vC; centroid in vec3 vO; out vec4 o; uniform sampler2D uSkinP; uniform float uHasSkin, uCoat, uStain, uRough, uInner; uniform vec3 uTint; uniform mat4 uM;
${FOOD}
void main(){
  vec3 v = normalize(uEye - uC - vP), D = -v, n = normalize(vN); if (!gl_FrontFacing) n = -n;
  // 앞쪽 테에 가려지는 자리는 그리지 않는다
  float tr = (uRimH - vP.z)/v.z, r0 = length((vP + v*tr).xy), aa = fwidth(r0) + 1e-5, edge = (vP.z < uRimH ? smoothstep(uRt + aa, uRt - aa, r0) : 1.)*rimAt(vP + uC); if (edge <= 0.) discard;
  vec2 u = toUv(vP.xy); vec4 s = surf(vP.xy); float hl = s.a, above = vP.z - hl, clear = smoothstep(.0, .35, uBare)*(1. - smoothstep(.05, .20, s.b)), a = uLv < .001 ? 1. : max(smoothstep(-.0015, .0060, above), clear), sub = uLv < .001 ? 0. : clear*smoothstep(.0012, -.0022, above); if (a <= .003) discard;
  vec3 base = uInner > .5 ? mix(vec3(.985, .985, .93), uTint, vC.r) : vC.rgb*uTint; if (uHasSkin > .5) base *= texture(uSkinP, vT*vec2(1., .5) + vec2(0., .5)).rgb; base *= base; if (uHasSkin > .5) base *= mix(vec3(1.), vec3(.84, .66, .40), uDay);          // 낮빛에서 어묵이 연어처럼 분홍으로 뜨지 않게 갈색을 한 겹
  if (uHasSkin > .5){ vec2 st = vT*vec2(1., .5); float e = 1./220., h0 = texture(uSkinP, st).r; vec2 dh = vec2(texture(uSkinP, st + vec2(e, 0.)).r - h0, texture(uSkinP, st + vec2(0., e*.5)).r - h0)/e; n = normalize(n - (normalize(uM[0].xyz)*dh.x + normalize(uM[1].xyz)*dh.y)*mix(.016, .007, uDay)*sign(n.z + .001)); }
  // 날것은 통 위의 작은 등 아래에서 본 빛깔 그대로 냄비에 앉는다
  float raw = uInner > .5 ? 0. : clamp(1. - uCoat*1.4, 0., 1.); base *= mix(vec3(1.), uHasSkin > .5 ? vec3(1.13, 1.30, 1.42) : vec3(1.46, 1.38, 1.20), raw*(1. - uDay));
  // 묻은 양념: 흘러내려 아래로 갈수록 두껍고, 도드라진 등은 얇다
  float w = vn(vO*vec3(15., 24., 24.) + uStain*2.), w2 = vn(vO*vec3(38., 60., 60.) + 9.), film = uCoat*vC.a*(.0016 + .0050*uThick)*(.10 + 2.1*w*w*w + .25*w2)*(1. + 1.1*(1. - max(n.z, 0.))) + uCoat*vC.a*.0013*smoothstep(.12, .62, uStain) + uCoat*.010*exp(-max(above, 0.)/.010);
  vec3 b = vec3(vn(vO*34.), vn(vO*34. + 11.), vn(vO*34. + 23.)) - .5; Look m; m.bub = 0.; m.base = base; m.coat = uCoat; m.stain = uStain*(.75 + .5*w)*mix(.22, 1., vC.a); m.solid = 1.; m.deep = 0.; m.fleck = smoothstep(.86, .93, vn(vO*vec3(150., 175., 175.) + 31. + b*3.6))*smoothstep(.40, .60, vn(vO*vec3(22., 30., 30.) + 13.))*uCoat*vC.a*smoothstep(.2, .6, uThick)*.8; m.depth = sub*max(-above, 0.); m.film = film; m.rough = uRough + .14*uDay*uHasSkin + .16*raw*uHasSkin*(1. - uDay); m.shine = (1. - sub)*(1. - .55*raw*uHasSkin*(1. - uDay)); m.foam = 0.; m.sss = uInner > .5 ? 1. : .62; m.raw = uInner > .5 ? .35 : clamp(1. - uCoat*1.4, 0., 1.)*(uHasSkin > .5 ? .7 : 1.);
  n = normalize(n + b*.10*uCoat); if (m.raw > .001 && uInner < .5){ vec3 r1 = vec3(vn(vO*vec3(26., 40., 40.) + 5.), vn(vO*vec3(26., 40., 40.) + 17.), vn(vO*vec3(26., 40., 40.) + 29.)) - .5, r2 = vec3(vn(vO*110. + 3.), vn(vO*110. + 13.), vn(vO*110. + 31.)) - .5; n = normalize(n + (r1*.20 + r2*.16*(1. - smoothstep(.25, .9, length(fwidth(vO))*110.)))*m.raw); m.rough += (vn(vO*52. + 7.) - .5)*.16*m.raw; }
  // 맑은 물에 잠긴 자리도 물낯에서 받는 빛을 받는다. 물낯이 빛을 가리는 것으로 치면 가운데가 구멍처럼 까매진다
  o = vec4(shade(vec3(vP.xy, mix(vP.z, max(vP.z, hl), clear)), n, v, D, max(s.b, .0), m, vec3(0.)), 1.)*edge*a*uFade;
}`;

/** 냄비 속의 느린 흐름: 저으면 양념과 재료가 함께 돈다(작은 칸 위의 유체 셈) */
export class Flow {
  constructor(n, Rm, Rw) { this.n = n; this.Rm = Rm; this.Rw = Rw; const z = () => new Float32Array(n * n); this.u = z(); this.v = z(); this.u0 = z(); this.v0 = z(); this.p = z(); this.d = z(); this.out = new Float32Array(n * n * 4); this.in = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.in[j * n + i] = Math.hypot(this.x(i), this.x(j)) < Rw ? 1 : 0; this.energy = 0; }
  x(i) { return ((i + 0.5) / this.n * 2 - 1) * this.Rm; }
  at(a, x, y) { const n = this.n, f = Math.max(0, Math.min(n - 1.001, (x / this.Rm * 0.5 + 0.5) * n - 0.5)), g = Math.max(0, Math.min(n - 1.001, (y / this.Rm * 0.5 + 0.5) * n - 0.5)), i = f | 0, j = g | 0, s = f - i, t = g - j, k = j * n + i; return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + n] * (1 - s) + a[k + n + 1] * s) * t; }
  push(x, y, vx, vy, r) { const n = this.n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const dx = this.x(i) - x, dy = this.x(j) - y, w = Math.exp(-(dx * dx + dy * dy) / (r * r)); if (w > 0.01) { const k = j * n + i; this.u[k] += (vx - this.u[k]) * w; this.v[k] += (vy - this.v[k]) * w; } } this.energy = 1; }
  step(dt, drag) {
    if (this.energy < 1e-4) return false;
    const { n, u, v, u0, v0, p, d, in: inn } = this, h = 2 * this.Rm / n; u0.set(u); v0.set(v); const k0 = Math.exp(-drag * dt); let e = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (!inn[k]) { u[k] = v[k] = 0; continue; } const x = this.x(i) - u0[k] * dt, y = this.x(j) - v0[k] * dt; u[k] = this.at(u0, x, y) * k0; v[k] = this.at(v0, x, y) * k0; }
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; d[k] = inn[k] ? -0.5 * h * (u[k + 1] - u[k - 1] + v[k + n] - v[k - n]) : 0; p[k] *= 0.8; }
    for (let q = 0; q < 14; q++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (!inn[k]) continue; const c = p[k], a = inn[k - 1] ? p[k - 1] : c, b = inn[k + 1] ? p[k + 1] : c, s = inn[k - n] ? p[k - n] : c, t = inn[k + n] ? p[k + n] : c; p[k] = (d[k] + a + b + s + t) * 0.25; }
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (!inn[k]) continue; const c = p[k], a = inn[k - 1] ? p[k - 1] : c, b = inn[k + 1] ? p[k + 1] : c, s = inn[k - n] ? p[k - n] : c, t = inn[k + n] ? p[k + n] : c; u[k] -= 0.5 * (b - a) / h; v[k] -= 0.5 * (t - s) / h; e += u[k] * u[k] + v[k] * v[k]; }
    this.energy = e / (n * n); return true;
  }
  pack() { const { n, u, v, out } = this; for (let k = 0; k < n * n; k++) { out[k * 4] = u[k]; out[k * 4 + 1] = v[k]; } return out; }
}

/** 소음의 칸마다의 값을 적은 그림. 가로세로 256칸이고 이어 붙는다. 셰이더에서 칸마다 셈하면 윈도의 크롬이 그 셈을 다 펼쳐 짓느라 첫 손님이 아홉 초를 기다린다 */
export const gridOf = (G) => (G.grid ??= G.texture(256, 256, { format: 'r8', wrap: 'repeat', data: grid() }));
export function grid() { const d = new Uint8Array(65536), at = (i) => ((i + 128) & 255) - 128; for (let k = 0; k < 65536; k++) d[k] = Math.round((Math.imul(Math.imul(at(k & 255), 1597334673) ^ Math.imul(at(k >> 8), 3812015801), 1597334673) >>> 0) / 4294967295 * 255); return d; }

export class Pot {
  /** geo: 가운데 {x,y,floor}, 바닥 반지름 base, 테 반지름 top, 벽 높이 h. plate가 있으면 바닥은 구운 판에서 비쳐 보인다 */
  constructor(G, geo, { size = 1024, sim = 320, dye = 288 } = {}) {
    this.G = G; this.geo = geo; this.Rm = geo.top + 0.03; this.Rw = geo.base + 0.02; const { gl } = G;
    this.solid = G.target(size, size, { depth: true, count: 3, formats: ['rgba16f', 'rgba8', 'rgba8'], mips: [true, true, false] });
    this.surf = G.target(size, size, { format: 'rgba16f', mips: true }); this.flk = G.target(size, size, { format: 'rgba8', mips: true }); this.flakes = []; this.bub = G.target(size >> 1, size >> 1, { format: 'rgba16f' });
    this.wave = G.pair(sim, sim, { format: 'rgba16f' }); this.dye = G.pair(dye, dye, { format: 'rgba16f' }); this.sim = sim; this.dyeN = dye; this.size = size;
    this.flow = new Flow(44, this.Rm, this.Rw); this.vel = G.texture(44, 44, { format: 'rgba16f' });
    this.live = false;          // 셰이더가 다 지어진 뒤에 scene.fill이 켠다. 그전에는 빈 냄비다
    this.white = G.texture(1, 1, { data: new Uint8Array([255, 255, 255, 255]) });
    this.level = 0; this.thick = 0; this.cook = 0; this.resid = 0; this.boil = 0; this.fade = 1; this.t = 0; this.acc = 0;
    this.drops = []; this.rings = []; this.adds = []; this.foams = []; this.bubbles = []; this.pieces = []; this.maxH = geo.h; this.avg = [0, 0, 0]; this.mix = 0; this.gochu = 0; this.box = null; void gl;
  }

  /** 국물의 셰이더. 냄비와 그릇이 함께 쓴다 */
  get S() { const { G } = this, A = ['p', 'n', 't', 'c', 'p2', 'n2']; return G.potPrograms ??= { solid: G.program(VS_SOLID, FS_SOLID, A), bub: G.program(VS_BUB, FS_BUB), wave: G.program(VERT_FULL, FS_WAVE), dye: G.program(VERT_FULL, FS_DYE), join: G.program(VERT_FULL, FS_JOIN), flake: G.program(VS_FLAKE, FS_FLAKE), view: G.program(VS_VIEW, FS_VIEW), piece: G.program(VS_PIECE, FS_PIECE, A) }; }

  /** 물결: 자리(그릇 가운데에서), 넓이, 세기(+ 솟음, - 꺼짐) */
  ripple(x, y, r, k) { this.drops.push([x, y, r, k]); }
  ringBuf() { const a = (this.rb ??= new Float32Array(16)); a.fill(0); this.rings.forEach((q, i) => a.set(q, i * 4)); return a; }
  /** 무엇이 떨어진 자리에서 물결이 퍼져 나간다. k는 크기(1이면 떡 하나) */
  ring(x, y, k = 1) { const q = this.rings; q.push([x, y, 0, k]); if (q.length > 4) q.shift(); }
  /** 양념 한 덩이가 풀린다 */
  spill(x, y, r, amount) { this.adds.push([x, y, r, amount]); }

  clear() { const { G } = this, { gl } = G; for (const p of [this.wave, this.dye]) for (const t of [p.src, p.dst]) { G.to(t); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } this.bubbles.length = 0; this.drops.length = 0; this.rings.length = 0; this.adds.length = 0; this.flakes.length = 0; this.gochu = 0; this.resid = 0; }

  update(dt) {
    if (!this.live) return; const { G, S } = this, { gl } = G; this.t += dt; for (const q of this.rings) q[2] += dt; if (this.rings[0]?.[2] > 1.3) this.rings.shift(); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    const visc = this.thick; this.acc = Math.min(this.acc + dt * 60, 3);
    const damp = 0.984 - 0.10 * visc, c = 0.42 - 0.22 * visc, px = [1 / this.sim, 1 / this.sim];
    while (this.acc >= 1) {
      this.acc -= 1; const d = new Float32Array(32); this.drops.splice(0, 8).forEach((x, i) => d.set(x, i * 4));
      G.to(this.wave.dst); G.blit(S.wave, { uS: this.wave.src, uPx: px, uDamp: damp, uC: c, uBack: 0.012, uVisc: 0.10 + 0.55 * visc, uRm: this.Rm, uRw: this.Rw, uT: this.t, uRoll: this.boil * 0.0015 * (1 - 0.45 * visc), uDrop: d }); this.wave.swap();
    }
    const moving = this.flow.step(Math.min(dt, 0.05), 1.1 + 2.6 * visc);
    if (moving) { gl.bindTexture(gl.TEXTURE_2D, this.vel.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 44, 44, gl.RGBA, gl.FLOAT, this.flow.pack()); }
    if (moving || this.adds.length || this.boil > 0 || this.mix > 0) {
      const a = new Float32Array(16), fo = new Float32Array(16); this.adds.splice(0, 4).forEach((x, i) => a.set(x, i * 4)); this.foams.splice(0, 4).forEach((x, i) => fo.set(x, i * 4));
      G.to(this.dye.dst); G.blit(S.dye, { uS: this.dye.src, uVel: this.vel, uGrid: gridOf(G), uDt: Math.min(dt, 0.05), uRm: this.Rm, uRw: this.Rw, uDiff: 0.05 + 0.45 * this.boil, uPx: [1 / this.dyeN, 1 / this.dyeN], uMix: this.mix, uAvg: this.avg, uAdd: a, uFoam: fo, uBoil: this.boil, uTime: this.t }); this.dye.swap();
    }
    this.driftFlakes(dt);
    // 거품: 크고 적게. 한 번에 아홉을 넘기지 않는다
    for (const b of this.bubbles) { b.t += dt / b.life; }
    for (const b of this.bubbles) if (b.t >= 1) { this.ripple(b.x, b.y, b.r * 1.5, -0.0030 * (b.r / 0.04)); this.foams.push([b.x, b.y, b.r * 1.25, 0.55]); } this.bubbles = this.bubbles.filter((b) => b.t < 1);
  }

  /** 고춧가루 몇 점이 국물을 따라 떠다닌다. 드문드문 두고, 모양은 저마다 다르게 */
  flakesTo(n) { const { flakes, Rw } = this; if (flakes.length > n) flakes.length = n; while (flakes.length < n) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * Rw * 0.96, s = 0.0022 + 0.0080 * Math.random() ** 3.2; flakes.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, k: 0, a: Math.random() * TAU, w: 0.35 + 0.65 * Math.random(), q: Array.from({ length: 5 }, (_, i) => { const t = (i + 0.5 * Math.random()) / 5 * TAU, l = s * (0.65 + 0.7 * Math.random()); return [Math.cos(t) * l * 1.5, Math.sin(t) * l * 0.8]; }) }); } }
  driftFlakes(dt) { const { flakes, flow, Rw, boil } = this; for (const f of flakes) { const u = flow.at(flow.u, f.x, f.y), v = flow.at(flow.v, f.x, f.y), j = boil * 0.05; f.x += (u + j * Math.sin(this.t * 1.7 + f.a * 9)) * dt; f.y += (v + j * Math.cos(this.t * 1.3 + f.a * 7)) * dt; f.a += (u * f.y - v * f.x) * dt * 2; f.k = Math.min(1, f.k + dt * 1.4); const r = Math.hypot(f.x, f.y); if (r > Rw * 0.97) { f.x *= Rw * 0.97 / r; f.y *= Rw * 0.97 / r; } } }
  drawFlakes() {
    const { G, S, flakes } = this, { gl } = G; G.to(this.flk); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (!flakes.length) return; this.flBuf ??= (() => { const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return { vao, buf }; })();
    const d = new Float32Array(flakes.length * 27); let o = 0; for (const f of flakes) { const c = Math.cos(f.a), s = Math.sin(f.a), P = f.q.map(([x, y]) => [(f.x + x * c - y * s) / this.Rm, (f.y + x * s + y * c) / this.Rm]); for (let i = 1; i < 4; i++) for (const p of [P[0], P[i], P[i + 1]]) { d[o++] = p[0]; d[o++] = p[1]; d[o++] = f.k * f.w; } }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flBuf.buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); G.use(S.flake, {}); gl.bindVertexArray(this.flBuf.vao); gl.drawArrays(gl.TRIANGLES, 0, o / 3);
  }

  bubble(x, y, r, life) { if (this.bubbles.length < 9) this.bubbles.push({ x, y, r, life, a: Math.random() * TAU, t: 0 }); }

  /** 높이 그림을 새로 그린다. pieces: [{ mesh, m(행렬), coat, stain, gloss, tint, skin }] */
  compose(pieces) {
    this.pieces = pieces; if (!this.live) return; const { G, S } = this, { gl } = G, top = this.top = 0.30; G.to(this.solid); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); let hi = this.level + 0.02;
    for (const q of pieces) {
      G.use(S.solid, { uM: q.m, uRm: this.Rm, uTop: top, uCoat: q.coat ?? 1, uStain: q.stain ?? 0, uGloss: q.gloss ?? 1, uTint: q.tint ?? [1, 1, 1], uHasSkin: q.skin ? 1 : 0, uSkin: q.skin ?? this.white, uMorph: q.morph ?? 0, uBend: q.bend ?? FLAT, uInner: q.inner ? 1 : 0, uThin: q.thin ?? 0.1 });
      gl.bindVertexArray(q.mesh.vao); gl.drawElements(gl.TRIANGLES, q.mesh.count, gl.UNSIGNED_SHORT, 0); hi = Math.max(hi, q.m[14] + q.mesh.radius);
    }
    gl.disable(gl.DEPTH_TEST); G.mipmap(this.solid, 0); G.mipmap(this.solid, 1); this.maxH = Math.min(hi + 0.012, top);
    G.to(this.bub); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(G.quad);
    for (const b of this.bubbles) { const k = Math.sin(Math.min(1, b.t * 1.12) * Math.PI * 0.5), r = b.r * (0.35 + 0.65 * k); G.use(S.bub, { uB: [b.x, b.y, r, r * (0.66 - 0.20 * this.thick) * k * (b.t > 0.94 ? (1 - b.t) / 0.06 : 1)], uDome: 0.10 + 0.22 * this.boil, uSeed: b.a, uRm: this.Rm }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    G.to(this.surf); G.blit(S.join, { uSolid: this.solid.texs[0], uThick2: this.solid.texs[2], uWave: this.wave.src, uDye: this.dye.src, uBub: this.bub, uLv: this.level, uK: 0.012 + 0.024 * this.thick, uRm: this.Rm, uRw: this.Rw, uMen: this.geo.base + (this.geo.top - this.geo.base) * Math.min(1, (this.level + 0.012) / this.geo.h) + 0.004, uThick: this.thick, uWpx: [1 / this.sim, 1 / this.sim] });
    G.mipmap(this.surf); this.drawFlakes(); G.mipmap(this.flk);
  }

  /** 카메라에서 본 모습을 지금 그림판에 얹는다. */
  draw(cam, fit, light, { plate = null, plateBox = [0, 0, 1, 1], floorColor = [0.5, 0.5, 0.5], grain = 1, rim = null, resY = 1600, mirror = [1, 0.62], spec = 1 } = {}) {
    if (!this.live) return; const { G, S, geo } = this, { gl } = G; if (this.level <= 0 && !this.pieces.length && this.resid <= 0) return;
    const box = this.bounds(cam), all = { ...light, ...(rim ?? { cOn: 0 }), uFit: fit, uSurf: this.surf, uSolid: this.solid.texs[0], uSkin: this.solid.texs[1], uDye: this.dye.src, uGrid: gridOf(G), uFlake: this.flk, uPlate: plate ?? this.white, uPlateOn: plate ? 1 : 0, uPlateBox: plateBox, uC: [geo.x, geo.y, geo.floor], uCamR: cam.r, uCamU: cam.u, uCamF: cam.f, uCamK: cam.k, uAsp: cam.aspect,
      uRm: this.Rm, uRt: geo.top, uRb: geo.base, uRimH: geo.h, uMaxH: this.maxH, uLv: this.level, uThick: this.thick, uCook: this.cook, uGrain: grain, uTime: this.t, uBare: this.level > 0.001 ? Math.max(0, Math.min(1, 1 - (this.avg[0] * (this.mixed ?? 1) - 0.02) / 0.10)) : 0, uResid: this.resid, uFade: this.fade, uResY: resY, uMir: mirror, uTx: [2 * this.Rm / this.size, 2 * this.Rm / this.size], uFloorC: floorColor, uRing: this.ringBuf(), uSpec: spec };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); G.use(S.view, { ...all, uBox: box }); gl.bindVertexArray(G.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!this.pieces.length) return; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); G.use(S.piece, { ...all, uVP: cam.vp });
    for (const q of this.pieces) { G.use(S.piece, { uM: q.m, uCoat: q.coat ?? 1, uStain: q.stain ?? 0, uRough: q.rough ?? 0.34, uTint: q.tint ?? [1, 1, 1], uInner: q.inner ? 1 : 0, uHasSkin: q.skin ? 1 : 0, uSkinP: q.skin ?? this.white, uMorph: q.morph ?? 0, uBend: q.bend ?? FLAT }); gl.bindVertexArray(q.mesh.vao); gl.drawElements(gl.TRIANGLES, q.mesh.count, gl.UNSIGNED_SHORT, 0); }
    gl.disable(gl.DEPTH_TEST);
  }

  /** 테가 구운 판에서 차지하는 네모 */
  bounds(cam) { const { x, y, floor, h, top } = this.geo; let a = 1, b = 1, c = 0, d = 0; for (let i = 0; i < 48; i++) { const p = cam.project([x + Math.cos(i / 24 * TAU) * top * 1.01, y + Math.sin(i / 24 * TAU) * top * 1.01, floor + (i < 24 ? h : Math.max(h, this.maxH))]); a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [Math.max(0, a), Math.max(0, b), Math.min(1, c), Math.min(1, d)]; }
}
