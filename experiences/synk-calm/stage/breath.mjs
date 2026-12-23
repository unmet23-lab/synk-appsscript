// 숨의 모양. 소리를 모는 것과 같은 숨 함수(core)를 초 단위 그대로 쓴다.
// 윤곽만 조금 둥글려 이음매의 모난 자리를 없앤다. 봉우리는 들숨이 끝나는 바로 그 초에, 골은 날숨이 끝나는 초에 선다.
import { BREATH_CYCLES, breathPlan, cycleLength, evaluateCycle } from '../core/index.mjs';

const RES = 50;
const TAPS = Array.from({ length: 17 }, (_, i) => Math.exp(-0.5 * ((i - 8) / 3) ** 2));
const TAP_SUM = TAPS.reduce((a, b) => a + b, 0);
const LEAD = 1.4; // 혼자 선 숨의 앞뒤로 표가 닿는 거리(초)
const tables = new Map();

/** 한 주기에서 들이쉬는 초 */
const inhaleOf = (stageId) => BREATH_CYCLES[stageId].reduce((sum, s) => (s.name === 'exhale' ? sum : sum + s.dur), 0);

/** 한 단계의 숨. loop = 되풀이되는 숨, lone = 앞뒤가 잔잔한 숨 하나. soft = 둥글리는 폭(초) */
function table(stageId, soft) {
  const key = `${stageId}:${soft}`;
  if (tables.has(key)) return tables.get(key);
  const len = cycleLength(stageId);
  const n = Math.round(len * RES);
  const smooth = (sec, alone) => {
    let a = 0;
    for (let k = 0; k < 17; k += 1) {
      const at = sec + ((k - 8) / 3) * soft;
      if (!alone || (at > 0 && at < len)) a += TAPS[k] * evaluateCycle(stageId, at).breathValue;
    }
    return a / TAP_SUM;
  };
  // 들숨과 날숨의 빠르기가 다르면 둥글린 봉우리가 완만한 쪽으로 밀린다(많게는 0.3초). 그만큼 때를 되돌려 놓는다
  const peak = inhaleOf(stageId);
  let late = 0;
  for (let d = -0.6, top = -1; d <= 0.6; d += 0.005) { const v = smooth(peak + d, false); if (v > top) { top = v; late = d; } }
  const ease = (k) => (k <= 0 ? 0 : (1 - Math.cos(Math.PI * k)) / 2);
  const on = (sec) => sec + late * ease(sec < peak ? sec / peak : (len - sec) / (len - peak));
  const t = {
    len, n,
    loop: Float32Array.from({ length: n }, (_, i) => smooth(on(i / RES), false)),
    lone: Float32Array.from({ length: n + 2 * LEAD * RES + 1 }, (_, i) => smooth(on(i / RES - LEAD), true)),
  };
  tables.set(key, t);
  return t;
}

/** 되풀이되는 숨에서 sec초의 숨의 양(0..1) */
export function loopValue(stageId, sec, soft) {
  const { len, n, loop } = table(stageId, soft);
  const f = (((sec % len) + len) % len) * RES;
  const i = Math.floor(f);
  const a = loop[i % n];
  return a + (loop[(i + 1) % n] - a) * (f - i);
}

/** 앞뒤가 잔잔한 숨 하나에서 sec초의 숨의 양 */
export function loneValue(stageId, sec, soft) {
  const { lone } = table(stageId, soft);
  const f = (sec + LEAD) * RES;
  if (f <= 0 || f >= lone.length - 1) return 0;
  const i = Math.floor(f);
  return lone[i] + (lone[i + 1] - lone[i]) * (f - i);
}

export const firstStage = (protocol) => breathPlan(protocol.breathProfile, 0).stages[0].stageId;

/** 첫 화면에 보이는 숨 한 주기의 초와 그 가운데 들이쉬는 초 */
export function beatOf(protocol) {
  const id = firstStage(protocol);
  return { stageId: id, cycle: cycleLength(id), inhale: inhaleOf(id) };
}

/** 단계마다 이어 구운 한 주기의 그림. warp = 구운 숨과 들숨, 날숨의 길이가 다른 단계에서 때를 맞춘다 */
const RUNS = {
  'cyclic-sigh': { art: 'reset-a' },
  'resonance-0.1hz': { art: 'reset-b' },
  'gentle-return': { art: 'reset-b', as: 'resonance-0.1hz', warp: (t) => (t < 4.5 ? (t / 4.5) * 5 : 5 + ((t - 4.5) / 5.5) * 5) },
};
function runOf(protocolId, stageId, sec) {
  const own = protocolId === 'reset' ? RUNS[stageId] || RUNS['resonance-0.1hz'] : { art: protocolId };
  const len = cycleLength(stageId);
  const turn = Math.floor(sec / len);
  const t = sec - turn * len;
  const as = own.as || stageId;
  const at = own.warp ? own.warp(t) : t;
  return { art: own.art, stageId: as, sec: at, u: turn + at / cycleLength(as) };
}

const FUSE = 0.4; // 단계가 바뀌는 자리는 앞뒤로 이만큼에 걸쳐 녹인다(초)
const APART = 1; // 그 앞뒤로 이만큼은 두 그림을 나란히 들고 있는다(초)
export const TAIL = 1.2; // 세션이 끝난 뒤 젤리가 잔잔해져 끝을 맺는 길이(초)

/** 세션에서 t의 숨(때는 모두 숨 차례표의 초). stages = 단계들, total = 세션이 끝나는 때.
 *  out = { v, art, stageId, sec, u } 와, pair면 그 위에 w만큼 섞을 짝 { art2, stageId2, sec2, u2 }.
 *  세로줄 사이는 이어 그리므로 한 칸 안에서 그림이 바뀌면 여러 주기가 그 칸에 뭉개져 금이 선다.
 *  그래서 첫째 자리는 w가 1일 때만, 둘째 자리는 w가 0일 때만 다른 그림으로 바꾼다 */
export function sessionBreath(protocol, t, stages, total, soft, out) {
  const at = Math.min(Math.max(t, 0), Math.max(0, total - 1e-4));
  let i = stages.length - 1;
  while (i > 0 && at < stages[i].from) i -= 1;
  const s = stages[i];
  const local = t < 0 ? t : at - s.from;
  out.v = t < LEAD ? loneValue(s.stageId, t, soft) : loopValue(s.stageId, local, soft);
  let a = runOf(protocol.id, s.stageId, local);
  let b = a;
  out.w = 0;
  out.pair = false;
  for (let n = 1; n < stages.length; n += 1) {
    const d = t - stages[n].from;
    if (d <= -APART || d >= 2 * APART) continue;
    out.pair = true;
    out.w = d >= FUSE ? 1 : d <= -FUSE ? 0 : 0.5 - 0.5 * Math.cos((d / FUSE + 1) * (Math.PI / 2)); // 경계에서 반반
    if (d >= APART) break; // 둘 다 뒤 단계의 그림이 되었다. 여기를 지나면 w를 0으로 되돌려도 티가 나지 않는다
    const [before, after] = [stages[n - 1], stages[n]];
    a = runOf(protocol.id, before.stageId, t - before.from);
    b = runOf(protocol.id, after.stageId, t - after.from);
    if (out.w > 0 && out.w < 1) {
      const v = loopValue(before.stageId, t - before.from, soft);
      out.v = v + (loopValue(after.stageId, t - after.from, soft) - v) * out.w;
    }
    break;
  }
  out.art = a.art; out.stageId = a.stageId; out.sec = a.sec; out.u = a.u;
  out.art2 = b.art; out.stageId2 = b.stageId; out.sec2 = b.sec; out.u2 = b.u;
  if (t > total) { const k = Math.min(1, (t - total) / TAIL); out.v *= 1 - k * k * (3 - 2 * k); }
  return out;
}

/** 기록에서 그때의 숨의 양 */
function recall(history, t) {
  let lo = 0;
  let hi = history.length - 1;
  if (t <= history[0].t) return history[0].v * Math.exp(-(((history[0].t - t) / 1.4) ** 2));
  if (t >= history[hi].t) return history[hi].v;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (history[m].t < t) lo = m; else hi = m; }
  const a = history[lo];
  const b = history[hi];
  return a.v + (b.v - a.v) * ((t - a.t) / Math.max(1e-4, b.t - a.t));
}

/** 직접 호흡 맞추기: 지나온 자리는 실제로 쉰 숨, 앞은 지금 숨이 가던 쪽으로 조금 더 갔다가 잔잔해진다. rel = 지금에서 잰 초 */
export function touchedValue(history, elapsed, rel, round) {
  if (!history.length) return 0;
  if (rel >= 0) {
    const go = (history.slope || 0) * Math.exp(-rel / 0.9);
    return Math.min(1, Math.max(0, history[history.length - 1].v + go * rel)) * Math.exp(-((rel / 2.5) ** 2));
  }
  const t = elapsed + rel;
  const w = Math.min(round, -rel * 0.5); // 지나간 자리는 조금씩 더 둥글어진다
  return 0.34 * recall(history, t) + 0.22 * (recall(history, t - w * 0.6) + recall(history, t + w * 0.6)) + 0.11 * (recall(history, t - w * 1.3) + recall(history, t + w * 1.3));
}

/** 숨의 양 v일 때 구운 한 주기의 어느 때를 볼지. rising = 들이쉬는 쪽 */
export function phaseOf(protocol, v, rising) {
  const stageId = protocol.id === 'reset' ? 'resonance-0.1hz' : firstStage(protocol);
  const len = cycleLength(stageId);
  const up = BREATH_CYCLES[stageId].reduce((sum, s) => (s.name === 'exhale' ? sum : sum + s.dur), 0);
  const s = Math.acos(1 - 2 * Math.min(1, Math.max(0, v))) / Math.PI;
  const sec = rising ? s * up : up + (1 - s) * (len - up);
  return { art: protocol.id === 'reset' ? 'reset-b' : protocol.id, stageId, sec, u: sec / len };
}
