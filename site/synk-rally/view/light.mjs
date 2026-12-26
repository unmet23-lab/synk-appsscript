// 모든 셰이더가 함께 쓰는 빛의 셈: 불이 켜진 정도, 등불의 웅덩이, 전조등, 밤안개, 마지막 색.
// 불은 길을 따라 놓인 값 한 줄(uLit)이다. 말을 알아들으면 이 줄이 앞으로 물들고, 그러면 온 거리가 켜진다.

export const LAMP = { gap: 18, side: 6.9, reach: 5.3, high: 5.2 };   // 가로등: 한쪽에 18m마다, 양쪽이 엇갈린다

/** 모든 셰이더의 앞머리. 옷마다 다른 것은 둘이다: ink는 물건의 바탕색(ALB)과 뒷불(RED)과 빛무리(SHINE)의 색을 고치는 문, grade는 화면에 내보낼 색이다 */
export const dress = ({ ink, grade }) => `
${ink}
// 한 장 내내 같은 값 한 묶음(frame이 채운다). 유니폼 버퍼로 묶으면 가상 아이폰의 그림 장치가 넘겨받다가 죽어, 셰이더마다 줄 하나로 받는다
uniform vec4 uFrame[14];
#define uVP mat4(uFrame[0], uFrame[1], uFrame[2], uFrame[3])
#define uEye uFrame[4]    // 눈의 자리, w 시각
#define uCar uFrame[5]    // 차의 자리, w 길에서 간 거리
#define uFwd uFrame[6]    // 차가 보는 쪽, w 전조등 세기
#define uSize uFrame[7]   // 화면 폭과 높이(화소), 비침 그림의 폭과 높이
#define uAir uFrame[8]    // x 켜진 길의 안개 거리, y 꺼진 길의 안개 거리, z 젖은 정도, w 터널 안인 정도
#define uLow uFrame[9]    // 지평선의 하늘빛
#define uHigh uFrame[10]  // 꼭대기의 하늘빛
#define uMoon uFrame[11]  // 달빛, w 세기
#define uWarm uFrame[12]  // 등불의 빛, w 세기
#define uTail uFrame[13]  // 뒷불의 세기, 가속의 세기, 터널이 시작하는 자리와 끝나는 자리
uniform sampler2D uLit;

// 기본 smoothstep은 앞뒤를 뒤집어 쓰면 규격상 값이 정해지지 않는다. 뒤집어도 늘 같은 셈으로 바꿔 둔다
float ease_(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
#define smoothstep ease_
float lit(float s) { return texture(uLit, vec2((s * .5 + .5) / 4096., .5)).r * 1.25; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float sq(float x) { return x * x; }
float within(float s) { return smoothstep(uTail.z - 2., uTail.z + 6., s) * smoothstep(uTail.w + 2., uTail.w - 6., s); }

/** 하늘. 낮은 띠는 안개와 같은 빛이라, 멀어진 길이 하늘로 녹아든다. */
vec3 skyAt(vec3 d) {
  float e = max(d.y, 0.);
  vec3 c = mix(uLow.rgb, uHigh.rgb, 1. - exp(-pow(e * 2.6, 1.25)));
  return c;
}

#ifdef FRAG
float gDeep = 0., gFog = 0.;          // 터널 속에 있는 겉이면 1, 안개에 묻힌 정도
/** 터널 어귀가 밤안개 밖으로 드러난 정도. 굴속의 어둠은 어귀가 보일 때만 보인다 */
float door() { float d = max(uTail.z - uCar.w + 8., 0.), c = 1. - exp(-sq(d / uAir.x)); return 1. - mix(max(smoothstep(uAir.y * .42, uAir.y, d), c), c, clamp(lit(uTail.z + 1.), 0., 1.)); }
/** 안개에 다 묻힌 물건은 녹아 없어진다. 그래야 멀리 도시의 불빛을 오려 낸 종이처럼 가리지 않는다 */
float melt() { return 1. - smoothstep(.80, .985, gFog); }
/** 밤안개. 불이 꺼진 데는 가까이서부터 덮이고, 켜진 데는 멀리까지 걷힌다. */
vec3 mist(vec3 c, vec3 world, float on) {
  vec3 to = world - uEye.xyz; float d = length(to);
  float dark = smoothstep(uAir.y * .42, uAir.y, d), clear = 1. - exp(-sq(d / uAir.x));
  float m = mix(max(dark, clear), clear, clamp(on, 0., 1.));
  vec3 air = skyAt(vec3(0., max(to.y, 0.) / d * .4, 0.)) + uWarm.rgb * .035 * on * clear; air = mix(air, vec3(.0020, .0026, .0052) + uWarm.rgb * .05 * on * clear, gDeep * door());
  gFog = m * (1. - uAir.w * .85); return mix(c, air, gFog);
}
/** 전조등. 앞으로 벌어지는 두 갈래 빛이고 30미터쯤에서 사라진다. n은 겉의 방향 */
vec3 beam(vec3 world, vec3 n) {
  vec3 v = world - uCar.xyz; vec2 f = uFwd.xz, r = vec2(-f.y, f.x);
  float z = dot(v.xz, f) - 1.6, x = dot(v.xz, r); if (z < .0) return vec3(0.);
  float w = .75 + z * .34, a = exp(-sq((x - .55) / w)) + exp(-sq((x + .55) / w));
  float up = exp(-sq(max(v.y - .9 - z * .02, 0.) / (.55 + z * .11)));
  float fall = smoothstep(0., 3.2, z) * (1. - smoothstep(13., 33., z)) / (1. + sq(z / 15.));
  vec3 l = normalize(vec3(-f.x, .16, -f.y)); float nl = clamp(dot(n, l) * .75 + .3, 0., 1.);
  return vec3(1., .86, .66) * a * up * fall * nl * uFwd.w;
}
${grade}
#endif
`;
/** 펠트로 지은 밤의 서울. 밝은 곳은 부드럽게 눕히고 어두운 곳의 계단은 잔 알갱이로 지운다 */
export const HEAD = dress({ ink: '#define ALB(c) (c)\n#define RED(c, s) (c)\n#define SHINE(c) (c)', grade: `vec3 grade(vec3 c) {
  c = max(c, 0.) * 1.06;
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);          // 필름의 어깨
  float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.10);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  return c + (hash(gl_FragCoord.xy + fract(uEye.w) * 61.) - .5) / 200.;
}` });

const F = 16 + 4 * 10;
/** 한 장마다 바뀌는 값을 모아 한 번에 올린다. */
export function frame(gl) {
  const data = new Float32Array(F), now = gl.frame = { data: data.slice(), n: 1 };
  const at = { vp: 0, eye: 16, car: 20, fwd: 24, size: 28, air: 32, low: 36, high: 40, moon: 44, warm: 48, tail: 52 };
  return { set(k, v) { data.set(v, at[k]); }, get: (k, n = 4) => data.subarray(at[k], at[k] + n), /** 이번 장의 값이 다 찼다. 셰이더마다 이번 장에 처음 쓸 때 한 번 받아 간다 */ send() { now.data.set(data); now.n++; } };
}

/** 길을 따라 놓인 불. 켜지는 순간 백열등처럼 살짝 넘쳤다가 가라앉는다. 같은 줄에 지나온 뒷바퀴의 자국(옆 자리와 미끄러진 정도)도 함께 적는다. */
export function litLine(gl) {
  const W = 4096, now = new Float32Array(W), vel = new Float32Array(W), px = new Uint8Array(W * 4), tex = gl.createTexture(); let live = 0, trod = 0;
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return {
    tex, now, clear() { now.fill(0); vel.fill(0); px.fill(0); live = 2; trod = 0; },
    update(goal, s, dt, x = 0, slip = 0) {
      const a = Math.max(0, Math.floor(s / 2) - 60), b = Math.min(W, goal.length, a + 260); let moved = false;
      for (let i = a; i < b; i++) { const d = goal[i] - now[i]; if (Math.abs(d) < 0.002 && Math.abs(vel[i]) < 0.02) continue; vel[i] += (d * 150 - vel[i] * 13) * dt; now[i] = Math.max(0, now[i] + vel[i] * dt); moved = true; }
      if (moved) for (let i = Math.max(5, a); i < b - 5; i++) px[i * 4] = Math.min(255, Math.round(((now[i - 5] + 2 * now[i - 3] + 3 * now[i - 1] + 3 * now[i] + 3 * now[i + 1] + 2 * now[i + 3] + now[i + 5]) / 15 / 1.25) * 255));          // 켜진 길과 꺼진 길의 경계는 칼로 자르지 않고 스무 걸음에 걸쳐 푼다
      // 바퀴 자국: 지금 밟는 칸과 바로 다음 칸에 뒷바퀴의 자리를 적는다
      const c = Math.floor((s - 1.1) / 2), q = Math.max(0, Math.min(65535, Math.round((x / 16 + 0.5) * 65536))); if (trod > c + 2 || trod < c - 40) trod = c - 1;
      for (let i = Math.max(0, Math.min(trod, c)); i <= Math.min(W - 1, c + 1); i++) { px[i * 4 + 1] = q >> 8; px[i * 4 + 3] = q & 255; px[i * 4 + 2] = Math.round(Math.min(1, slip) * 255); } trod = c + 1; moved = true;
      if (moved || live) { live = Math.max(0, live - 1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (live) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); else gl.texSubImage2D(gl.TEXTURE_2D, 0, a, 0, b - a, 1, gl.RGBA, gl.UNSIGNED_BYTE, px, a * 4); }
    },
  };
}
