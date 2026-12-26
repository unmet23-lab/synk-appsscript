// 흑백의 밤, 노란 불. 밤의 서울에서 물건의 색을 모두 걷고, 등불이 이긴 자리에만 노랑(#fed027)을 남긴다.
// 물건은 밝기만 갖고(ALB) 빛만 색을 가지니, 화면에 닿은 색에서 따뜻한 몫을 재면 그 자리에 노란 불이 얼마나 들었는지가 나온다.
import { dress } from '../../view/light.mjs';

/** #fed027의 선형 값. 등과 창과 간판의 불은 모두 이 빛 하나다 */
export const GOLD = [0.991, 0.631, 0.020];
/** 등불이 벽과 길과 연석에 닿은 빛. 물건까지 노랗게 물들지 않게 반쯤 희다. 온전한 노랑은 등과 창과 간판과 그 비침에만 있다 */
export const WASH = [0.82, 0.658, 0.383];

export const HEAD = dress({
  ink: `#define NOIR
#define BORELAMP vec3(.991, .631, .020)
#define ALB(c) vec3(dot(c, vec3(.32, .56, .12)))
#define RED(c, s) mix(vec3(.40), vec3(.991, .631, .020), clamp(lit(s), 0., 1.))
#define SHINE(c) shine(c)`,
  grade: `vec3 grade(vec3 c) {
  c = max(c, 0.) * 1.10;
  float l = dot(c, vec3(.2126, .7152, .0722)), y = max(c.r - c.b, 0.) * .6832, all = max(l, y), k = smoothstep(.25, .85, y / max(all, 1e-5));          // k: 노란 불의 몫. 전조등이나 달빛에 살짝 도는 온기는 흑백으로 둔다
  float t = (all * (2.51 * all + .03)) / (all * (2.43 * all + .59) + .14), v = pow(clamp(t, 0., 1.), 1. / 2.2);
  vec3 lamp = mix(vec3(1., .819, .154), vec3(1., .955, .74), smoothstep(1.4, 6., all));          // 등의 한가운데만 흰빛으로 탄다
  c = v * mix(vec3(1.), lamp, k * smoothstep(.10, .46, v));          // 어두운 노랑은 흙빛으로 탁해지니, 빛이 스러지는 데서는 회색으로 빠진다
  return c + (hash(gl_FragCoord.xy + fract(uEye.w) * 61.) - .5) / 110.;          // 고운 필름의 알갱이
}
/** 등 둘레의 빛무리. 겹쳐 더해도 레몬빛으로 튀지 않게, 밝아질수록 같은 노랑에서 흰빛으로만 간다 */
vec3 shine(vec3 c) { float a = max(c.r, 0.), k = clamp((c.r - c.b) / max(c.r, 1e-4) * 1.02, 0., 1.); return (1. - exp(-a * 1.25)) * mix(vec3(1.), mix(vec3(1., .819, .154), vec3(1., .965, .78), smoothstep(.75, 1.9, a)), k); }` });
