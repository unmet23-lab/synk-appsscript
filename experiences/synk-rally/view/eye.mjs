// 뒤따르는 눈과 차체의 용수철. 어느 옷을 입어도 같은 눈으로 보고 같은 몸으로 흔들린다. 화면은 기울이지 않는다(멀미).
import { lens, look, mul } from './gl.mjs';
import { clamp, mix, place, smooth } from '../road.mjs';

export function eyes() {
  const cam = { x: 0, zoom: 0, back: 8, eye: [0, 0, 0] }, Q = {}, R = {};
  return {
    cam,
    /** P는 차의 자리, shot은 첫 장면에서 차를 마주 보는 자리. 돌려주는 값: 눈의 자리와 화면으로 옮기는 셈 */
    step(g, lap, P, dt, { tall, ratio, front = 0, shot = {}, calm = false }) {
      const s = g.s, v = clamp(g.v / 45, 0, 1.2);
      // 옆으로는 덜 따라가고 커브에서는 앞길 쪽을 먼저 본다
      // 튀어 나갈 때는 차가 먼저 달아나고 눈이 뒤늦게 따라붙는다: 벌어지는 것은 빠르게, 돌아오는 것은 느리게
      const e = 1 - Math.exp(-dt / 0.22), jump = calm ? g.boost * 0.2 : g.boost, ease = (k, goal, out, back) => { cam[k] += (goal - cam[k]) * (1 - Math.exp(-dt / (goal > cam[k] ? out : back))); }; cam.x += (g.x * 0.74 - cam.x) * e; ease('back', (tall ? 7.7 : 7.0) + jump * 0.15, 0.12, 0.55); ease('zoom', v * 8 + jump * 0.62, 0.11, 0.55);
      place(lap, Math.max(0, s - cam.back), cam.x, Q); place(lap, s + 11, cam.x * 0.62, R); const up = tall ? 3.25 : 2.6; let eye = [Q.x, mix(Q.y, P.y, 0.5) + up, Q.z], aim = [R.x, R.y + (tall ? 0.75 : 0.9), R.z], fov = (tall ? 60 : 43) + cam.zoom;
      // 급한 커브에서도 차가 화면 밖으로 밀려나지 않게 눈길을 차 쪽으로 돌린다
      { const bx = P.x - eye[0], bz = P.z - eye[2], ax = aim[0] - eye[0], az = aim[2] - eye[2], off = Math.atan2(ax * bz - az * bx, ax * bx + az * bz), lim = Math.atan(Math.tan((fov * Math.PI) / 360) * ratio) * (tall ? 0.15 : 0.26), over = off - clamp(off, -lim, lim), c = Math.cos(over), n = Math.sin(over); aim = [eye[0] + ax * c - az * n, aim[1], eye[2] + ax * n + az * c]; }
      if (front > 0) {                                                // 첫 장면: 앞쪽 비스듬히에서 마주 보고 뒤로 돌아온다
        const o = { turn: tall ? 6 : 9, far: tall ? 7.1 : 6.6, up: 0.85, aim: tall ? 1.52 : 1.62, side: tall ? 0.12 : 0, fov: tall ? 46 : 35, ...shot }, k = smooth(front), a = P.th + Math.PI + (Math.PI + (o.turn * Math.PI) / 180) * k, far = mix(cam.back, o.far, k), hi = mix(up, o.up, k); eye = [P.x + Math.sin(a) * far, P.y + hi, P.z - Math.cos(a) * far];
        const c = [P.x - Math.cos(P.th) * o.side, P.y + o.aim, P.z - Math.sin(P.th) * o.side]; aim = aim.map((q, i) => mix(q, c[i], smooth(Math.min(1, k * 3.4)))); fov = mix(fov, o.fov, k);
      }
      cam.eye = eye; const V = look(eye, aim), f = Math.tan((fov * Math.PI) / 360), a = ratio; return { eye, V, vp: mul(lens(fov * (Math.PI / 180), ratio, 0.3, 700), V), right: [V[0], V[4], V[8]], up: [V[1], V[5], V[9]], ray: [V[0] * f * a, V[4] * f * a, V[8] * f * a, V[1] * f, V[5] * f, V[9] * f, -V[2], -V[6], -V[10]] };
    },
  };
}

/** 살아 있는 몸놀림: 용수철 하나로 눌리고 되튄다 */
export function springs() {
  const body = { lift: 0, liftV: 0, lean: 0, leanV: 0, nod: 0, nodV: 0, sway: 0, swayV: 0, roll: 0, rollV: 0, steer: 0, hop: 0, hopV: 0 };          // hop: 바퀴까지 땅에서 뜬 높이, roll: 탄 친구들이 쏠린 만큼
  const spring = (k, goal, dt, w = 13, z = 0.42) => { const v = k + 'V'; body[v] += ((goal - body[k]) * w * w - 2 * z * w * body[v]) * dt; body[k] += body[v] * dt; };
  return {
    body, spring,
    /** 폴짝. 알아들은 순간과 부딪힌 순간에 뛴다 */
    leap(v) { if (body.hop < 0.03) body.hopV = Math.max(body.hopV, v); },
    step(g, dt, { hop = 0, brake = 0.3 } = {}) {
      body.steer += (clamp(g.st, -1, 1) * 0.42 - body.steer) * (1 - Math.exp(-dt / 0.07)); spring('lean', clamp(-g.u * 0.012 + g.st * -0.10 * Math.min(1, g.v / 18), -0.2, 0.2), dt, 14, 0.36); spring('nod', clamp(-g.boost * 0.017 + (brake > 0.7 ? 0.12 : 0), -0.27, 0.18), dt, 12, 0.34); spring('roll', clamp(g.st * 0.75 * Math.min(1, g.v / 20) + g.u * 0.055, -1, 1), dt, 8.5, 0.2);
      if (body.hopV || body.hop > 0) { body.hopV -= 27 * dt; body.hop += body.hopV * dt; if (body.hop <= 0) { if (body.hopV < -1) body.liftV -= 2.6; body.hop = body.hopV = 0; } }
       spring('lift', Math.sin(g.s * 0.9) * 0.006 + hop, dt, 16, 0.3); spring('sway', clamp(-g.u * 0.05 - g.st * 0.3, -0.6, 0.6), dt, 9, 0.12); return body;
    },
  };
}
