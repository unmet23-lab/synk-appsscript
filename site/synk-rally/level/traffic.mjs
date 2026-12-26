// 길에 함께 있는 다른 차들. 그림도 소리도 모르고 셈만 한다.
//   빨리: 답이 정해지기 전에는 한 대도 보이지도 들리지도 않는다. 먼저 스쳐 가면 말을 듣지 않고도 답을 알게 된다. 알아들으면 앞으로 번지는 불빛에 앞차 둘이 드러나 우리가 줄줄이 제치고, 놓치면 뒤차 한 대가 우리를 앞질러 봉이 다 내려오기 전에 건널목을 지난다
//   갈림길: 틀린 쪽에는 다섯 대가 줄지어 기어간다. 맞은 쪽에서는 그 곁을 한 대씩 스쳐 지난다. 틀린 쪽으로 들면 그 꽁무니에 붙어 가다가, 두 길이 다시 만나면 앞차들이 먼저 풀려 멀어진다
import { BAR, JOIN, SIGHT, clamp } from '../road.mjs';
import { BESIDE, CLEAR, EDGE, echo, nudge } from '../rivals.mjs';
import { glow } from '../sim.mjs';

const START = [-19, 82, 118], LANE = [-3.4, -3.4, 3.4], NEED = BESIDE + 0.35, RUSH = [14, 32, 46], SHUT = 53, LINE_UP = 2.8, ABREAST = 4.1;          // START: 답이 정해질 때 우리에게서 떨어진 거리. 뒤(-)의 한 대는 놓쳤을 때, 앞의 둘은 알아들었을 때 나온다 · LANE: 달리는 옆 자리 · NEED: 우리와 스칠 때 두 차의 가운데 사이 · RUSH: 앞질러 가는 차가 우리보다 빠른 만큼(적어도, 많아야, 벌써 우리 앞으로 나왔으면) · SHUT: 못 알아들은 우리가 봉에서 이만큼 앞이면 봉이 거의 다 내려와 있다 · LINE_UP: 봉 앞에 설 때 차의 가운데가 봉에서 떨어진 거리 · ABREAST: 앞뒤로 이보다 떨어져 있으면 아직 나란하지 않다
export const LINE = [0, 6.2, 12.9, 19.1, 29.6];          // 막힌 길에 줄 선 다섯의 자리
const TAIL = 32, GONE = 100;          // 줄의 꽁무니가 처음 있는 자리(갈림길이 시작되고부터), 이만큼 멀어지면 어둠 속으로 사라진 것이다

/** ghost: 같은 길을 다시 달릴 때 함께 달리는 지난번의 나 */
export function traffic(lap, ghost = null) {
  const self = echo(lap, ghost), cars = [], jams = []; for (const part of lap.parts) { if (part.kind === 'fast') START.forEach((gap, i) => cars.push({ who: 'car', part, i, gap, lane: LANE[i], s: 0, x: LANE[i], u: 0, v: 0, yaw: 0, set: false, on: false, done: false, ahead: gap > 0 })); if (part.kind === 'fork') jams.push({ part, s: part.s0 + TAIL, x: -part.dir * 3.2, v: 0, on: false, led: false, gone: false }); }
  return {
    cars, jams, self, place: () => 1,
    step(g, dt, events = []) {
      for (const c of cars) {
        const p = c.part, r = g.result[p.index], ok = r.level > 0.3, chase = c.gap < 0, bar = p.s0 + BAR, line = bar - LINE_UP; if (c.done) continue;
        if (!c.set) { if (chase ? ok || g.s < p.s0 - SIGHT - 6 : !ok) continue; c.set = true; c.s = chase ? g.s + c.gap : Math.max(g.s + c.gap, p.from + 6 + (c.i - 1) * 36); c.v = chase ? g.v + RUSH[0] : 14; if (chase && g.x < -0.4) c.lane = c.x = -c.lane; }          // 말의 답은 구간이 시작되기 36m 앞에서 닫힌다. 앞차는 그 말이 켤 어두운 길에 있다가 불빛에 드러난다. 뒤차는 왼쪽으로 앞지르고, 우리가 그쪽에 있으면 오른쪽으로 간다
        const gap = c.s - g.s; if (gap < -36 || (chase && gap > 190) || g.s > p.to + 40 || (c.quit && gap < -15)) { c.on = false; c.done = true; continue; } c.on ||= chase || glow(g, c.s) > 0.3;          // 앞차는 아무리 멀어도 지우지 않는다. 일찍 알아들으면 불빛이 거기까지 가는 데 두 숨이 걸린다
        // 봉이 내려오기 전에 건널목을 지날 만큼 빨리 간다. 우리에게 막혀 그럴 수 없으면 물러나 봉 앞에 선다. 이미 설 수 없으면 그대로 지나간다
        const rush = (left) => (c.s < bar ? (bar - c.s) / Math.max(0.05, (bar - left - g.s) / Math.max(g.v, 8)) - g.v : 0), most = RUSH[gap > CLEAR ? 2 : 1]; if (chase && c.s < line && rush(SHUT) > most && c.v * c.v < 90 * (line - c.s)) c.quit = true; c.wall = c.quit && !r.waited && c.s <= line ? line : 0;
        const my = clamp(g.x + g.u * 0.28, -EDGE, EDGE), slow = Math.max(0, g.v - 7); let want = !chase ? 14 : c.quit ? slow : Math.max(24, g.v + clamp(rush(SHUT + 9), RUSH[0], most)), goal = c.lane, quick = 0.5;
        if (Math.abs(gap) < 30) {          // 길을 막지 않고 늘 비켜 준다. 나란히 설 자리가 있는 쪽으로 붙고, 자리가 없으면 앞이나 뒤에서 기다린다. 반대쪽으로 건너가는 것은 앞뒤로 떨어져 있을 때만 한다
          const room = (d) => EDGE - d * my - NEED; let side = Math.sign(c.x - g.x) || 1; if (Math.abs(gap) > CLEAR) { side = Math.sign(c.lane); if (room(side) < 0 && room(-side) > room(side)) side = -side; }
          if (room(side) >= 0) goal = side > 0 ? Math.max(goal, my + NEED) : Math.min(goal, my - NEED); else { goal = side * EDGE; if (Math.abs(gap) < CLEAR + 4) { want = gap > 0 && !c.quit ? Math.max(want, g.v + 7) : Math.min(want, slow); quick = 0.25; } }
        }
        const was = c.s, tight = Math.abs(gap) > ABREAST && Math.min(Math.abs(c.x - g.x), Math.abs(c.x - my)) < BESIDE, near = 4 * Math.max(0, Math.abs(gap) - CLEAR); c.v += (want - c.v) * (1 - Math.exp(-dt / quick));
        if (tight) c.v = gap < 0 ? Math.min(c.v, g.v + near) : Math.max(c.v, g.v - near); if (c.wall) c.v = Math.min(c.v, Math.sqrt(56 * (line - c.s))); c.s = Math.min(c.s + c.v * dt, c.wall || Infinity);          // tight: 옆이 벌어지기 전에는 가까울수록 우리와 같은 빠르기로 달려, 앞뒤로 파고들지 않는다
        const roll = Math.min(1, c.v / 8); c.u = (c.u + ((clamp(goal, -EDGE, EDGE) - c.x) * 24 - c.u * 8.8) * dt * roll) * Math.exp(-dt * 9 * (1 - roll)); c.x = clamp(c.x + c.u * dt, -EDGE, EDGE); if (c.on) nudge(g, c, was, dt, events); c.yaw += (Math.atan2(c.u, Math.max(8, c.v)) - c.yaw) * (1 - Math.exp(-dt / 0.12));
        const lead = c.s - g.s; if (c.ahead ? lead < -0.6 : lead > 0.6) { c.ahead = !c.ahead; if (c.ahead) c.lane = Math.sign(c.x - g.x) * 3.4 || c.lane; if (c.on) events.push({ type: c.ahead ? 'passed' : 'pass', who: 'car', side: Math.sign(c.x - g.x) || 1 }); }
      }
      for (const q of jams) {
        const p = q.part; if (q.gone || p.s0 > g.s + 250) continue; const was = q.s; q.on = true; if (g.side && g.side !== p.dir && g.s > p.s0 && g.s < p.s1) q.led = true;
        if (!q.led) q.s = Math.max(q.s, Math.min(q.s + 2.2 * dt, p.s1 - JOIN - LINE.at(-1) - 6));          // 뚫린 길로 지나는 동안 줄은 두 길이 다시 만나는 데 못 미쳐 서 있다. 나와서 차선을 바꿔도 부딪치지 않는다
        else if (g.s < p.s1 - JOIN) { q.s = Math.max(q.s, g.s + 8.4); q.v = g.v; } else { q.v += (g.v + 24 - q.v) * (1 - Math.exp(-dt / 0.6)); q.s += q.v * dt; }
        if (g.s > p.s1 && (q.s - g.s > GONE || q.s + LINE.at(-1) < g.s - 20)) { q.gone = true; q.on = false; }
        for (const ahead of LINE) { const a = was + ahead - (g.s - g.v * dt), b = q.s + ahead - g.s; if (a > 0 && b <= 0) events.push({ type: 'pass', who: 'jam', side: Math.sign(q.x - g.x) || 1 }); }
      }
      self?.step(g, dt); return events;
    },
  };
}
