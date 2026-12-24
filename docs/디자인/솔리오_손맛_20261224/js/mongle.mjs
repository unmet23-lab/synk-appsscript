/* 몽글의 몸과 마음. 눈이 먼저 가고 몸이 따라온다. 숨은 늘 쉬고, 튀는 움직임은 손이 닿거나 편지가 왔을 때만 한 번이다.
   구슬 눈이라 깜빡이지 않는다. 기쁠 때도 눈은 그대로 두고 몸이 반죽처럼 늘었다 납작해진다 */
import { Spring, clamp, mix, drift } from './spring.mjs';

const GRAV = 2500;

export function createMongle(place) {
  const yaw = new Spring(0, 1.9, 0.86), eyeYaw = new Spring(0, 5.2, 0.92), eye = new Spring(1.35, 4.6, 0.9);
  const tall = new Spring(1, 3.7, 0.24), lean = new Spring(0, 2.7, 0.34), hem = new Spring(0, 2.9, 0.2);
  const pin = new Spring(0, 7, 0.7), px = new Spring(0, 4.4, 0.2), py = new Spring(0, 4.4, 0.2);
  const spot = [745, 700, 70];
  let hop = 0, hopV = 0, t = 0, landed = null, glance = null, glanceAt = 1.6, still = false;
  const look = { x: place.face[0], y: place.face[1] - 60, me: true };   // 지금 보는 곳(방의 자리). me면 사장님을 본다
  const out = { pose: [1, 0, 0, 0], dent: [745, 700, 70, 0], pull: [0, 0], yaw: 0, eyeYaw: 0, eye: 1.35, load: [0, 0, 60, 0] };

  const aimOf = () => {
    if (look.me) return [3, 1.4];
    const dx = look.x - place.face[0], dy = look.y - place.face[1];
    return [clamp(66 * Math.tanh(dx / 520), -34, 62), clamp(1.25 - dy / 175, 0, 3)];
  };
  return {
    out,
    get hop() { return hop; },
    get still() { return still; }, set still(v) { still = v; },
    gaze(x, y) { look.me = false; look.x = x; look.y = y; },
    face() { look.me = true; },
    /* 몸이 늘고 기우는 바탕. 편지가 다가오면 받으려고 늘어난다 */
    reach(up, side) { tall.to = 1 + up; lean.to = side; },
    kick(v) { if (!still) tall.v += v; },
    sway(v) { if (!still) lean.v += v; },
    jump(v, onLand = null) { if (still) { onLand?.(); return; } hopV = v; hop = Math.max(hop, 0.01); landed = onLand; },
    /* 손가락이 누른 자리(방의 자리)와 끈 만큼 */
    press(x, y) { spot[0] = x; spot[1] = y; spot[2] = 72; pin.to = 0.34; },
    drag(x, y) { px.to = x; py.to = y; },
    let() { pin.to = 0; px.to = 0; py.to = 0; },
    stroke(x, y, vx, vy) { if (pin.to > 0) return; spot[0] = mix(spot[0], x, 0.35); spot[1] = mix(spot[1], y, 0.35); spot[2] = 58; px.to = clamp(vx * 0.02, -9, 9); py.to = clamp(vy * 0.02, -7, 7); },
    load(x, y, w, a) { out.load = [x, y, w, a]; },
    step(dt) {
      t += dt;
      // 멍하니 있지 않는다: 아무 일이 없으면 이따금 책상이나 창을 흘끗 본다
      let [ay, ae] = aimOf();
      if (look.me && !still) {
        if (!glance && t > glanceAt) { const all = [[40, 0.5], [-26, 1.7], [20, 1.9], [48, 1.2]]; glance = { to: all[Math.floor(Math.random() * all.length)], until: t + 0.7 + Math.random() * 0.8 }; }
        if (glance) { if (t > glance.until) { glance = null; glanceAt = t + 2.6 + Math.random() * 3.4; } else [ay, ae] = glance.to; }
        ay += 1.6 * drift(t, 0.7, 1.13, 1.9);
      } else { glance = null; glanceAt = t + 2.2; }
      eyeYaw.to = ay; eye.to = ae;
      yaw.to = ay * 0.93;
      const v0 = yaw.v;
      yaw.step(dt); eye.step(dt); eyeYaw.step(dt);
      hem.v -= (yaw.v - v0) * 0.42;   // 몸이 돌면 밑단이 늦게 따라온다
      hem.step(dt);
      if (hop > 0 || hopV > 0) {
        hopV -= GRAV * dt; hop += hopV * dt;
        if (hop <= 0) { tall.v += hopV * 0.0085; hop = 0; hopV = 0; const f = landed; landed = null; f?.(); }
      }
      tall.step(dt); lean.step(dt); pin.step(dt); px.step(dt); py.step(dt);
      const breath = still ? 0 : 0.0085 * Math.sin(t * 1.72) + 0.002 * Math.sin(t * 0.61), away = still ? 0 : 1.5 * drift(t, 0.53, 0.91, 1.37);
      out.pose = [clamp(tall.x + breath, 0.66, 1.34), lean.x + away, hop, clamp(hem.x, -22, 22)];
      out.dent = [spot[0], spot[1], spot[2], pin.x]; out.pull = [px.x, py.x];
      out.yaw = yaw.x;
      out.eyeYaw = clamp(eyeYaw.x, yaw.x - 15, yaw.x + 15);
      out.eye = clamp(eye.x, 0, 3);
      return out;
    },
  };
}
