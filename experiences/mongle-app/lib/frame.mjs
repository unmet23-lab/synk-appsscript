// SYNK HANGUL 365 — 사진을 놓는 셈: 넓은 화면, 휴대폰의 길 화면 (2026-12-20)
//
// 넓은 창에서는 사진이 왼쪽 칸을 너비대로 채운다. 그래서 창이 옆으로 길수록 그림의 위아래가 덜 보인다(창 안쪽이 1536×730이면 그림 높이의 43%).
// 사진마다 꼭 보여야 하는 위아래 범위가 있고(간판, 이름표, 누르는 자리), 그 범위가 칸보다 길면 사진을 줄여 다 보이게 한다.
// 줄인 사진의 양옆은 같은 그림을 흐리게 깔아 채운다(week.mjs backdrop). 화면 없이 시험할 수 있게 셈만 여기 둔다.

export const PANEL = 480; // 넓은 화면에서 오른쪽 판의 너비
const SPILL = 1.04; // 범위가 칸보다 이만큼까지 길면 줄이지 않는다. see에 든 위아래 여백이 넘침을 먹는다
const MOUNT = .9; // 줄인 사진은 칸의 이 너비를 넘지 않는다. 양옆에 실금 같은 띠가 생기는 대신 액자처럼 여백이 남는다

export const MIN_HEIGHT = 744; // 휴대폰에서 이보다 낮은 화면은 통째로 줄이고 양옆으로 사진을 넓힌다
// 휴대폰의 배율(s), 높이(H), 글이 서는 390 바깥으로 사진이 더 나가는 너비(bleed), 사진 칸의 너비(pw)
export function phoneOf(vw, vh) {
  const s = Math.min(vw / 390, vh / MIN_HEIGHT), bleed = Math.max(0, (vw / s - 390) / 2);
  return { s, H: vh / s, bleed, pw: 390 + bleed * 2 };
}

export const isDesk = (vw, vh) => vw >= 900 && vw > vh;
// 넓은 창의 배율(s), 높이(H), 사진 칸의 너비(pw), 사진 속 판과 글자를 휴대폰보다 몇 배로 키우는지(k)
export function deskOf(vw, vh) {
  const s = Math.max(.7, Math.min(1.25, vh / 844)), H = vh / s, pw = vw / s - PANEL;
  return { s, H, pw, k: Math.max(1, Math.min(2, (pw / 390) * .82, H / 528)) };
}

// 사진에서 꼭 보여야 하는 위아래 범위(그림 높이의 %). 걸음이 넘긴 것(이름표 걸음의 see), 사진 자료에 적은 것(see), 없으면 간판의 위아래다.
// 그림 전체가 판인 길 사진(홈의 거리)은 정하지 않는다. 오늘 간판이 보이는 높이로 따로 맞춘다
export const viewOf = (P, see = null) => see ?? P.see ?? (P.box[3] < 95 ? [P.box[1] - 2, P.box[1] + P.box[3] + 2] : null);
// 이름표 걸음: 간판(제목이 있을 때)과 이름표가 다 들어오는 범위. 사진에 적은 see가 더 넓으면 그것을 쓴다
export function cardsView(P, titled = false) {
  const spots = [...(P.cards ?? [P.box]), ...(titled ? [P.box] : [])];
  const top = Math.min(...spots.map(([, t]) => t)) - 2, end = Math.max(...spots.map(([, t, , h]) => t + h)) + 2;
  return P.see ? [Math.min(P.see[0], top), Math.max(P.see[1], end)] : [top, end];
}

// 휴대폰의 길 화면: 위쪽 띠(거리 이름 줄과 설정 단추)에 걸쳐 보이는 간판의 높이를 모두 더한다
// signs: 간판마다의 [왼쪽, 위, 너비, 높이](그림의 %), band: 띠의 [왼쪽, 위, 오른쪽, 아래](px)
export const bandOver = ({ x, y, W, Hp }, signs, [left, top, right, end]) => signs.reduce((sum, [l, t, w, h]) => {
  const a = x + (l / 100) * W, b = y + (t / 100) * Hp;
  return a + (w / 100) * W > left && a < right ? sum + Math.max(0, Math.min(b + (h / 100) * Hp, end) - Math.max(b, top)) : sum;
}, 0);
// 띠에 걸치는 간판이 가장 적은 자리 가운데, 처음 자리(y)에서 가장 가까운 곳을 고른다. 사진의 윗변과 아랫변은 화면 안으로 들어오지 않는다
// keep(오늘 간판)은 띠 아래와 판 위(foot) 사이에 남긴다. 둘 다 안 되는 낮은 화면에서는 판에 가리지 않는 쪽이 먼저다
export function streetY(at, signs, band, { keep = null, ph, foot = ph }) {
  const { y, Hp } = at, low = Math.min(0, Math.max(y, keep ? foot - ((keep[1] + keep[3]) / 100) * Hp : 0)), high = Math.min(low, Math.max(ph - Hp, keep ? band[3] + 4 - (keep[1] / 100) * Hp : ph - Hp));
  let best = y, least = Infinity;
  for (let v = low; v > high - 1; v -= 1) { const next = Math.max(v, high), cost = bandOver({ ...at, y: next }, signs, band) * 1000 + Math.abs(next - y); if (cost < least) { least = cost; best = next; } }
  return best;
}

// 넓은 화면에서 사진의 너비(W), 높이(Hp), 자리(x, y). 판 너비 bw는 휴대폰에서 정한 값이고 k배로 키운다. yd를 주면 간판의 가운데를 그 높이에 둔다
export function deskFrame(P, { bw = 330, yd = null, see = null } = {}, { H, pw, k }) {
  const [l, top, w, h] = P.box, ratio = P.size[1] / P.size[0], view = viewOf(P, see), listed = Boolean(see || P.see);
  // must: 이보다 덜 보이면 줄인다. 범위를 적은 사진은 범위의 거의 전부, 간판뿐인 사진은 간판과 가장자리
  const span = view ? view[1] - view[0] : 0, must = !view ? 0 : listed ? span / SPILL : h + 1;
  let W = Math.max((bw * k) / (w / 100), pw);
  if (W * ratio < H) W = H / ratio;
  if ((W * ratio * must) / 100 > H) { const fit = (H * 100) / (ratio * span); W = fit >= pw ? fit : Math.max(H / ratio, Math.min(fit, pw * MOUNT)); }
  const Hp = W * ratio, x = W < pw ? (pw - W) / 2 : Math.max(pw - W, Math.min(0, pw / 2 - ((l + w / 2) / 100) * W));
  let y = (yd ?? H * .43) - ((top + h / 2) / 100) * Hp;
  if (view) {
    // lo는 범위의 윗끝이 칸 윗변에 닿는 높이, hi는 아랫끝이 아랫변에 닿는 높이. 범위를 적은 사진과 칸보다 긴 범위는 가운데에 둔다
    const lo = -(view[0] / 100) * Hp, hi = H - (view[1] / 100) * Hp;
    y = listed || lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, y));
  }
  return { W, Hp, x, y: Math.max(H - Hp, Math.min(0, y)), ph: H };
}
