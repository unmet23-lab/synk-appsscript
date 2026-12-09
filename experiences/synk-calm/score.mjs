// 숨 곡선. 장식이 아니라 계기다.
// - 곡선은 소리를 모는 것과 같은 함수(evaluateBreathState)로 그린다. 어느 장면에서나 1초의 길이가 같다.
// - 올라가면 들숨, 내려가면 날숨. 흰 먹선 끝의 펜촉이 지금이고, 오른쪽에는 다가올 숨이 미리 보인다.
// - 다가올 숨은 가는 회색 밑그림이고, 지나온 숨은 흰 먹선이다. 먹선은 숨을 채운 만큼 굵다
//   (들이마신 자리는 굵고 내쉰 자리는 가늘다. 큰 숫자의 굵기가 숨을 따르는 것과 같은 말이다).
// - 세션이 끝나는 자리에서 선도 끝난다.
// - 수평선 판(기본, 옛 판은 주소에 frame=column): 곡선이 사진 판과 글 판의 이음매에 걸려 글 기둥보다 넓게 눕는다.
//   1초의 길이와 지금 자리는 그대로 글 기둥에 맞추고, 기둥 밖으로 나간 곡선(사진 위)은 캔버스 안에서 잦아들게 그린다
//   (숨 쉬는 동안 지나온 숨은 흰 붓선, 첫 화면 도면의 앞 주기는 가는 밑그림).
import { evaluateBreathState, BREATH_CYCLES } from './core/index.mjs';

const WINDOW_SEC = 14; // 글 기둥 너비에 보이는 시간
const NOW_AT = 0.25; // 지금 자리(글 기둥 왼쪽에서 4분의 1, 장면 줄의 첫 칸 선과 같은 자리)
const AGE_SEC = 18; // 수평선 판에서 지나온 숨이 사진 위에 남아 있다가 다 잦아드는 시간
const LEAD_SEC = 10; // 수평선 판 첫 화면 도면에서 같은 숨이 글 기둥 왼쪽(넓은 화면은 사진 위)으로 이어지다 잦아드는 길이
const FUTURE = 'rgba(255,255,255,0.46)';
const RULE = 'rgba(255,255,255,0.16)';
const CLEAR = 'rgba(255,255,255,0)';

function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  return { ctx, W: r.width, H: r.height, dpr, r };
}

// 글 기둥(글 판의 안쪽 칸)이 캔버스 안에서 차지하는 자리. 기본 판에서는 캔버스가 곧 글 기둥이다.
// 매 장마다 글 판을 재지 않도록 캔버스 자리와 창 크기가 그대로면 앞서 잰 값을 쓴다.
function column(canvas, r) {
  if (!canvas.closest('[data-frame="horizon"]')) return { x0: 0, cw: r.width, horizon: false };
  const key = `${r.left}|${r.width}|${window.innerWidth}|${window.innerHeight}`;
  if (canvas._column && canvas._column.key === key) return canvas._column;
  const panel = canvas.closest('.k-panel');
  let x0 = 0;
  let cw = r.width;
  if (panel) {
    const pr = panel.getBoundingClientRect();
    const cs = getComputedStyle(panel);
    x0 = pr.left + parseFloat(cs.paddingLeft) - r.left;
    cw = Math.max(1, pr.right - parseFloat(cs.paddingRight) - r.left - x0);
  }
  // 캔버스가 글 기둥 밖으로 나가지 않으면 기본 판처럼 그린다
  const wide = x0 > 1 || r.width - (x0 + cw) > 1;
  canvas._column = wide ? { key, x0, cw, horizon: true } : { key, x0: 0, cw: r.width, horizon: false };
  return canvas._column;
}

function fadeIn(ctx, from, to, color) {
  const g = ctx.createLinearGradient(from, 0, to, 0);
  g.addColorStop(0, CLEAR);
  g.addColorStop(1, color);
  return g;
}

// 1px 선이 번지지 않게 기기 픽셀 한가운데에 놓는다
const crisp = (v, dpr) => (Math.round(v * dpr) + 0.5) / dpr;

function strokeCurve(ctx, pts, width, color) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

// 숨을 채운 만큼 굵어지는 먹선. 점마다 굵기가 다른 띠를 곡선의 법선 방향으로 펼쳐 한 번에 채운다(마디 이음 자국이 없다)
const inkWidth = (v, thin, thick) => thin + (thick - thin) * Math.min(1, Math.max(0, v));
function strokeInk(ctx, pts, values, thin, thick, color) {
  const n = pts.length;
  if (n < 2) return;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len; ty /= len;
    const hw = inkWidth(values[i], thin, thick) / 2;
    left.push([pts[i][0] - ty * hw, pts[i][1] + tx * hw]);
    right.push([pts[i][0] + ty * hw, pts[i][1] - tx * hw]);
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n; i += 1) ctx.lineTo(left[i][0], left[i][1]);
  for (let i = n - 1; i >= 0; i -= 1) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();
  ctx.fill();
  for (const i of [0, n - 1]) {
    ctx.beginPath();
    ctx.arc(pts[i][0], pts[i][1], inkWidth(values[i], thin, thick) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 장면의 첫 숨 한 주기에서 구간마다 몇 초인지 돌려준다. */
export function cycleSegments(protocol) {
  const first = evaluateBreathState(protocol, 0, protocol.defaultDurationSec);
  const cycle = BREATH_CYCLES[first.stageId] || [];
  return cycle.map((s) => ({ name: s.name, dur: s.dur }));
}

export function createBreathScore() {
  /** 첫 화면: 멈춰 있는 도면. 첫 주기는 흰 먹선(숨을 채운 만큼 굵게), 이어지는 숨은 가는 밑그림. 구간 경계에 눈금. */
  function drawPreview(canvas, protocol) {
    const { ctx, W, H, dpr, r } = fit(canvas);
    const { x0, cw, horizon } = column(canvas, r);
    const base = crisp(H - 9, dpr);
    const top = 5;
    const amp = base - top;
    const pps = cw / WINDOW_SEC;
    const total = protocol.defaultDurationSec;
    const segs = cycleSegments(protocol);
    const cycleSec = segs.reduce((s, x) => s + x.dur, 0);
    const vOf = (t) => evaluateBreathState(protocol, t, total).breathValue;

    ctx.fillStyle = RULE;
    ctx.fillRect(x0, base - 0.5 / dpr, W - x0, 1 / dpr);

    const firstPts = [];
    const firstVals = [];
    const restPts = [];
    for (let x = x0; x <= W; x += 1.5) {
      const t = (x - x0) / pps;
      const v = vOf(t);
      if (t <= cycleSec) { firstPts.push([x, base - amp * v]); firstVals.push(v); }
      else restPts.push([x, base - amp * v]);
    }
    if (firstPts.length && restPts.length) restPts.unshift(firstPts[firstPts.length - 1]);
    // 수평선 판: 오른쪽 끝은 캔버스 안에서 잦아든다(기본 판은 CSS 가림이 맡는다)
    let restStroke = FUTURE;
    if (horizon) {
      const g = ctx.createLinearGradient(W - 0.2 * cw, 0, W, 0);
      g.addColorStop(0, FUTURE);
      g.addColorStop(1, CLEAR);
      restStroke = g;
    }
    strokeCurve(ctx, restPts, 1, restStroke);
    strokeInk(ctx, firstPts, firstVals, 1, 3.5, '#fff');

    // 수평선 판: 글 기둥 왼쪽(사진 위)에는 같은 숨이 가는 밑그림으로 이어지다 장면 쪽으로 잦아든다.
    // 흰 붓선으로 또렷하게 그리면 사진 속 너울 마루와 어긋나 사진에 그래프를 덧그린 합성처럼 읽혔다(12-09 밤 맹검 짝 비교에서 밑그림이 이겼다)
    if (horizon && x0 > 2) {
      const lead = [];
      for (let x = x0; x >= 0; x -= 1.5) {
        const t = (x - x0) / pps;
        const tc = ((t % cycleSec) + cycleSec) % cycleSec;
        lead.push([x, base - amp * vOf(tc)]);
      }
      const from = Math.max(0, x0 - LEAD_SEC * pps);
      strokeCurve(ctx, lead, 1, fadeIn(ctx, from, x0, FUTURE));
      ctx.fillStyle = fadeIn(ctx, from, x0, RULE);
      ctx.fillRect(0, base - 0.5 / dpr, x0, 1 / dpr);
    }

    // 구간 경계 눈금(도면의 치수선). 한 번 더 들이쉬는 구간은 들숨에 묶어 그 사이에는 치지 않는다
    // (가운데 눈금을 치면 들숨 칸이 2초와 1초로 갈려 「두 번 들숨 3초」가 헷갈리고 도면 아래가 붐볐다, 12-09 밤 맹검.
    // 두 번 들이쉬는 모양은 곡선의 턱과 「두 번 들숨」 글이 함께 말한다)
    let t = 0;
    const marks = [0];
    segs.forEach((s, i) => { t += s.dur; if (segs[i + 1]?.name !== 'inhale2') marks.push(t); });
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (const m of marks) {
      // 도면 밖으로 나가는 눈금은 치지 않는다(한 바퀴가 14초 창보다 긴 숨이 생기면 오른쪽 끝에 엉뚱한 눈금이 찍힌다).
      // 끝에 딱 닿는 눈금만 캔버스 안으로 당긴다
      if (x0 + m * pps > W + 1) continue;
      const x = Math.min(W - 1 / dpr, Math.round((x0 + m * pps) * dpr) / dpr);
      ctx.fillRect(x, base, 1 / dpr, 7);
    }
    return { pps, segs, marks, width: cw };
  }

  /** 세션: 지금 자리는 고정, 곡선이 다가온다. */
  function drawLive(canvas, state, history) {
    const { ctx, W, H, dpr, r } = fit(canvas);
    const { x0, cw, horizon } = column(canvas, r);
    const { protocol, elapsedSec, durationSec, breath } = state;
    const base = crisp(H - 12, dpr);
    const top = 8;
    const amp = base - top;
    const pps = cw / WINDOW_SEC;
    const xNow = crisp(x0 + cw * NOW_AT, dpr);
    const total = durationSec;
    const yOf = (v) => base - amp * v;
    const at = (t) => evaluateBreathState(protocol, t, total);

    // 세션 중에는 바닥선과 구간 눈금을 그리지 않는다. 아래의 남은 시간 선과 헷갈리지 않게 곡선 하나만 남긴다.

    // 지나온 숨(흰 먹선, 숨을 채운 만큼 굵게). 손끝 호흡처럼 엔진 곡선과 다르게 쉰 숨은 기록에서 그린다.
    const past = [];
    const pastVals = [];
    if (history) {
      for (const h of history) {
        const x = xNow - (elapsedSec - h.t) * pps;
        if (x >= -4 && x <= xNow) { past.push([x, yOf(h.v)]); pastVals.push(h.v); }
      }
    } else {
      for (let x = Math.max(0, xNow - elapsedSec * pps); x < xNow; x += 1.5) {
        const v = at(elapsedSec - (xNow - x) / pps).breathValue;
        past.push([x, yOf(v)]);
        pastVals.push(v);
      }
    }
    const yNow = yOf(breath.breathValue);
    past.push([xNow, yNow]);
    pastVals.push(breath.breathValue);

    // 다가올 숨(가늘게). 세션이 끝나는 자리에서 선도 끝난다.
    const future = [[xNow, yNow]];
    let endX = null;
    if (!history) {
      for (let x = xNow + 1.5; x <= W; x += 1.5) {
        const t = elapsedSec + (x - xNow) / pps;
        if (t >= total) { endX = x; break; }
        future.push([x, yOf(at(t).breathValue)]);
      }
    }
    // 수평선 판: 다가올 숨은 오른쪽 끝에서, 지나온 숨은 오래된 쪽(사진 위)에서 캔버스 안에서 잦아든다.
    // 지나온 숨은 지금 자리에 가까울수록 희고, AGE_SEC가 지나면 사라진다(장면 위에 남았다가 잦아드는 숨)
    let futureStroke = FUTURE;
    let pastFill = '#fff';
    if (horizon) {
      const g = ctx.createLinearGradient(W - 0.12 * cw, 0, W, 0);
      g.addColorStop(0, FUTURE);
      g.addColorStop(1, CLEAR);
      futureStroke = g;
      // 지나온 숨은 사진 위에서도 숨을 따라 굵어지는 흰 붓선 그대로 두고, 오래된 끝만 잦아든다.
      // 사진 위에서 옅고 가늘게 줄이면 곡선이 굵기 고른 기본 사인 곡선으로 돌아가 「그래프」로 읽혔다(12-09 저녁 맹검 짝 비교)
      const fadeLen = Math.max(24, Math.min(xNow, AGE_SEC * pps));
      const p = ctx.createLinearGradient(xNow - fadeLen, 0, xNow, 0);
      p.addColorStop(0, CLEAR);
      p.addColorStop(0.55, '#fff');
      p.addColorStop(1, '#fff');
      pastFill = p;
    }
    strokeCurve(ctx, future, 1.25, futureStroke);
    // 가장 굵은 자리도 3.25px로 둔다. 더 굵으면 지나온 숨이 혜성 꼬리처럼 무거워진다(12-09 맹검)
    strokeInk(ctx, past, pastVals, 1.25, 3.25, pastFill);
    if (endX !== null) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(Math.round(endX * dpr) / dpr, base - 10, 1 / dpr, 10);
    }
    // 지금 자리: 먹선 끝의 펜촉. 붓을 멈춘 자리에 먹이 고이듯 선보다 조금 굵고, 숨을 채운 만큼 커진다
    // (지름은 다 내쉬면 5px, 다 들이쉬면 7.4px).
    // 크기가 늘 같은 지름 10px 흰 점은 재생 막대의 손잡이 같은 기본 꼴로 여섯 판 이어 읽혔고,
    // 점을 아예 빼면 흰 선이 회색으로 바뀌는 자리만 남아 눈이 지금 자리를 붙잡지 못했으며,
    // 다 내쉰 자리에서 4px까지 줄이면 너무 작아 눈으로 더듬어야 했다(12-09 밤 맹검).
    // 바닥까지 내린 세로선은 차트의 커서처럼 읽혔다.
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(xNow, yNow, 0.6 * inkWidth(breath.breathValue, 1.25, 3.25) + 1.75, 0, Math.PI * 2);
    ctx.fill();
  }

  return { drawPreview, drawLive };
}

export const SCORE_WINDOW_SEC = WINDOW_SEC;
