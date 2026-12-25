// 끝나고 남는 노랫말 한 장. 내가 친 글자는 잉크로 찍히고, 놓친 글자는 눌린 자국만 남는다. 후렴은 크게, 나머지는 작게 짜고 행마다 너비를 채운다.
// 노랑은 부른 만큼 아래에서 차오른다. 빈자리가 하나도 없어야 온통 노란 한 장이 된다.
const FONT = '"SUIT","Pretendard",sans-serif', LATIN = '"Inter Tight","SUIT",sans-serif', ADV = .905, GAP = .30, BREAK = .62, W = 1080, H = 1920, PAD = 60;
/** 차례(제너레이터)를 끝까지 밟는다 */
const all = (steps) => { for (;;) { const s = steps.next(); if (s.done) return s.value; } };
/** 차례를 잘게 나눠 밟는다. ms를 넘기면 다음 장면에 자리를 내준다. 한 번에 다 그리면 노래의 마지막 한 방에서 PC는 0.1초, 느린 휴대폰은 0.5초를 멈췄다(2026-12-25). alive가 거짓이 되면 그만두고 null을 준다 */
async function inTurns(steps, alive, ms = 8) { for (let from = performance.now(); ;) { const s = steps.next(); if (s.done) return s.value; if (performance.now() - from > ms) { await new Promise((done) => { setTimeout(done, 0); }); if (!alive()) return null; from = performance.now(); } } }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 줄을 앉힌다. 한 구간의 짧은 줄은 이어 붙여 행마다 너비를 채우고, 그 가운데 온 곡이 종이에 가장 꽉 차는 묶음을 고른다. 답: [{ i, ch, x, y, size }] (y는 글자 칸의 가운데). side(글자)는 그 글자의 잉크가 칸의 왼쪽과 오른쪽 끝에서 얼마나 들어와 있는지(글자 크기의 몇 배) */
export const compose = (song, box, side) => all(composing(song, box, side));
function* composing(song, box, side = () => [0, 0]) {
  const parts = []; song.lines.forEach((l, li) => {
    if (l.talk) return;      // 말로 먼저 익힌 줄은 노랫말이 아니다
    if (parts.at(-1)?.sec !== l.sec) parts.push({ sec: l.sec, big: (song.sections.find((s) => s.id === l.sec)?.light ?? 0) >= 1, lines: [] }); parts.at(-1).lines.push(song.notes.map((n, i) => [n, i]).filter(([n]) => n[4] === li));
  });
  const space = (a, b) => (!a ? 0 : a[4] !== b[4] ? BREAK : a[5] !== b[5] ? GAP : 0), long = (list) => list.reduce((sum, [n], k) => sum + ADV + space(list[k - 1]?.[0], n), 0);
  const split = ({ sec, big, lines }, want) => {      // 한 구간을 바라는 너비에 가장 고르게 나눈다
    const best = [{ cost: 0, rows: [] }];
    for (let j = 1; j <= lines.length; j += 1) for (let i = 0; i < j; i += 1) { const list = lines.slice(i, j).flat(), len = long(list), cost = best[i].cost + Math.log(len / want) ** 2; if (!best[j] || cost < best[j].cost) best[j] = { cost, rows: [...best[i].rows, { list, len, sec, big, solo: lines.length < 2, size: Math.min(box.w / len, big ? 124 : 80) }] }; }
    return best.at(-1).rows;
  };
  // 크기는 몇 단으로 묶는다. 행마다 다르면 너비에 맞춰 저절로 늘고 준 티가 난다. 후렴과 나머지가 저마다 나눠 볼 수 있는 꼴을 모두 짜 두고, 종이를 가장 채우면서 단이 적고 두 크기가 또렷이 갈리는 짝을 고른다(한 줄뿐인 들머리와 맺음은 크기를 따지지 않는다)
  const shapes = function* shapes(big) { const seen = new Map(); for (const step of [1.07, 1.15]) for (let want = 6; want < 36; want += .5) { yield; const rows = parts.map((p) => (p.big === big ? split(p, want) : [])), key = step + rows.map((r) => r.map((x) => x.list.length).join()).join('|'); if (seen.has(key)) continue; const list = rows.flat().sort((a, b) => a.size - b.size), sizes = []; for (let i = 0; i < list.length;) { const from = list[i].size; let alone = true; for (; i < list.length && list[i].size <= from * step; i += 1) { list[i].set = from * 1.02; alone &&= list[i].solo; } if (!alone) sizes.push(from); } seen.set(key, { rows, list, sizes, sum: list.reduce((a, r) => a + r.set, 0) }); } return [...seen.values()]; };
  const fit = (A, B) => {
    const n = A.list.length + B.list.length, slack = n - 1 + (parts.length - 1) * 1.4, text = A.sum + B.sum, least = text / n * .08, k = Math.min(1, (box.h - least * slack) / text), air = Math.min((box.h - text * k) / slack, 22); let area = 0, pull = 0, tiny = 0;
    for (const { list } of [A, B]) for (const r of list) { const s = r.set * k, over = box.w / (s * r.len) - 1, full = over < .15; area += (full ? box.w : s * r.len) * (s + air) / (box.w * box.h); pull += full ? over * over / n : .012; if (s < 25) tiny = 1; }
    const near = A.sizes.length && B.sizes.length ? A.sizes[0] / B.sizes.at(-1) : 1.5, far = A.sizes.length && B.sizes.length ? A.sizes[0] / B.sizes[0] : 1.5;
    return { k, air, cost: 1 - area + 3 * pull + .5 * tiny + .02 * (A.sizes.length + B.sizes.length - 2) + .40 * Math.max(0, 1.3 - near) + .20 * Math.max(0, far - 2.1) };
  };
  let best = null; const small = yield* shapes(false); for (const A of yield* shapes(true)) { yield; for (const B of small) { const f = fit(A, B); if (!best || f.cost < best.cost) best = { ...f, rows: parts.flatMap((p, m) => (p.big ? A : B).rows[m]) }; } }
  const { rows, k, air } = best, out = []; let y = box.y;
  // 행 사이의 숨은 작은 글 쪽에 더 준다. 큰 글자는 칸 안에 이미 위아래 빈자리가 있어, 고르게 나누면 작은 글만 뭉쳐 검은 줄무늬로 보인다
  const most = Math.max(...rows.map((r) => r.set)), gapOf = rows.map((r, j) => (j ? (rows[j - 1].sec !== r.sec ? 2.4 : 1) * (1.9 - 1.5 * Math.min(1, (r.set + rows[j - 1].set) / 2 / most)) : 0)), share = gapOf.reduce((a, g, j) => a + (j ? (rows[j - 1].sec !== rows[j].sec ? 2.4 : 1) : 0), 0) / gapOf.reduce((a, g) => a + g, 0);
  rows.forEach((r, j) => {
    y += air * share * gapOf[j];
    const s = r.set * k, l = side(r.list[0][0][0])[0], want = box.w / s + l + side(r.list.at(-1)[0][0])[1], over = want / r.len - 1, n = r.list.length, gaps = r.len - n * ADV, full = box.w / s / r.len - 1 < .15, track = full ? 1 + Math.min(.045, Math.max(-.02, over)) : 1, gap = full && gaps > 0 ? Math.max(.55, (want - n * ADV * track) / gaps) : 1; let x = box.x - l * s;      // 너비를 채우지 못하는 짧은 행은 왼쪽에 맞춰 둔다
    r.list.forEach(([note, i], m) => { x += space(r.list[m - 1]?.[0], note) * s * gap; out.push({ i, ch: note[0], x: x + ADV * s * track / 2, y: y + s / 2, size: s }); x += ADV * s * track; }); y += s;
  });
  return out;
}

/** 다 그린 뒤에 canvas에 한꺼번에 앉힌다. 그리는 사이에 판을 떠나면(alive) 그만둔다 */
export async function paintPoster(canvas, { song, sung, score, grain, alive = () => true }) {
  let salt = null, gw = 1, gh = 1; try { const b = await createImageBitmap(await (await fetch(grain)).blob()), g = document.createElement('canvas'); gw = g.width = b.width; gh = g.height = b.height; const x = g.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); salt = x.getImageData(0, 0, gw, gh).data; } catch { /* 결이 없으면 민종이 */ }
  const im = alive() ? await inTurns(painting({ song, sung, score, salt, gw, gh }), alive) : null; if (!im) return null; canvas.width = W; canvas.height = H; canvas.getContext('2d', { willReadFrequently: true }).putImageData(im, 0, 0); return canvas;
}
function* painting({ song, sung, score, salt, gw, gh }) {
  const board = document.createElement('canvas'); board.width = W; board.height = H; const c = board.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  // 빨강은 진하기, 초록은 글자가 덮은 자리, 파랑은 눌린 자국
  const mids = new Map(), at = (ch, x, y, size, weight = 800) => { const font = `${weight} ${size}px ${FONT}`; c.font = font; if (!mids.has(font)) { const m = c.measureText('한'); mids.set(font, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); } c.fillText(ch, x, y + mids.get(font)); };
  const side = (ch, weight = 800) => { c.font = `${weight} 100px ${FONT}`; const m = c.measureText(ch); return [ADV / 2 - m.actualBoundingBoxLeft / 100, ADV / 2 - m.actualBoundingBoxRight / 100]; };      // 양끝은 글자 칸이 아니라 잉크의 끝으로 맞춘다. 큰 글자일수록 옆 빈자리도 커서 칸으로 맞추면 들쭉날쭉하다
  const title = [...song.title.ko], ts = Math.min(250, (W - PAD * 2) * .62 / (title.length * ADV)); c.fillStyle = 'rgb(255,255,0)'; const lean = side(title[0], 850)[0]; title.forEach((ch, i) => at(ch, PAD + ts * (ADV * (i + .5) - lean), PAD + ts * .5, ts, 850));
  c.textAlign = 'right'; c.font = `700 ${ts * .30}px ${LATIN}`; c.fillText(String(score.letters), W - PAD, PAD + ts * .27); c.font = `500 ${ts * .30}px ${LATIN}`; c.fillStyle = 'rgb(150,255,0)'; c.fillText(String(score.all), W - PAD, PAD + ts * .60); c.textAlign = 'center';
  yield; for (const g of yield* composing(song, { x: PAD, y: PAD + ts + 26, w: W - PAD * 2, h: H - PAD * 2 - ts - 26 - 46 }, side)) {
    yield; const s = sung.get(g.i), ink = s?.ink ?? 0, tone = `rgb(${Math.round(ink * 255)},255,0)`; c.fillStyle = ink > 0 && !(s.held < 1) ? tone : 'rgb(0,0,255)'; at(s?.wrong ?? g.ch, g.x, g.y, g.size);
    // 길게 부르다 일찍 뗀 글자는 누른 만큼만 아래에서 차 있다
    if (ink > 0 && s.held < 1) { c.save(); c.beginPath(); c.rect(g.x - g.size, g.y + g.size * (.47 - .92 * (.10 + .90 * s.held)), g.size * 2, g.size); c.clip(); c.fillStyle = tone; at(g.ch, g.x, g.y, g.size); c.restore(); }
  }
  c.fillStyle = 'rgb(255,255,0)'; c.textAlign = 'left'; c.font = `800 26px ${LATIN}`; c.fillText('SYNK', PAD, H - PAD); c.textAlign = 'right'; c.font = `500 26px ${LATIN}`; const d = new Date(); c.fillText(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, W - PAD, H - PAD);
  yield; const full = score.all ? score.letters / score.all : 0, edge = (x) => (full > .9995 ? -99 : full < .02 ? H + 99 : H * (1 - full) + 15 * Math.sin(x * .0093 + 1.1) + 9 * Math.sin(x * .0231 + 2.6) + 4 * Math.sin(x * .061 + .4) + 2 * Math.sin(x * .149));
  const src = c.getImageData(0, 0, W, H).data; yield; const im = c.createImageData(W, H), p = im.data;
  /** 잉크와 노랑과 자국을 y0에서 y1까지 입힌다 */
  const press = (y0, y1) => { for (let y = y0; y < y1; y += 1) for (let x = 0; x < W; x += 1) {
    const o = (y * W + x) * 4, cover = src[o + 1] / 255, dent = src[o + 2] / 255, g = salt ? salt[((y % gh) * gw + (x % gw)) * 4] / 255 : .5; const wet = Math.min(1, Math.max(0, y - edge(x) + .5)); let v = 246 + (g - .5) * 9, ink = 0, lip = 0;
    const low = v; if (dent > 0 || (x && y && src[o - W * 4 - 2] > 0)) { lip = (x && y ? src[o - W * 4 - 2] / 255 : 0) - dent; v += lip * 34 - dent * 20; }      // 눌린 자국: 왼쪽 위는 그늘, 오른쪽 아래는 빛
    if (cover > 0) { const den = Math.min(1, src[o] / 255 / cover), thin = smooth(.74, .34, den), q = smooth(-.12, .30, den * 1.22 - g * .62) * Math.min(1, den * 1.6) * (1 - thin) + smooth(-.05, .05, den * 1.34 - g) * thin; ink = cover * q; }
    const dark = (11 + g * 8) * ink, k = low / 246, pit = Math.min(1, dent), wall = Math.min(1, Math.max(0, -lip)) * .8, glow = Math.max(0, lip) * .55, sun = (b, deep, pale, well) => { let c = b + (deep - b) * pit; c += (well - c) * wall; return (c + (pale - c) * glow) * k; }, on = (a, b) => (a * (1 - wet) + b * wet) * (1 - ink) + dark;      // 노란 데의 자국은 곱하지 않고 더 깊은 노랑으로 옮긴다. 곱하면 올리브로 샌다
    p[o] = on(v, sun(254, 238, 255, 217)); p[o + 1] = on(v - .5, sun(208, 180, 238, 160)); p[o + 2] = on(v - 2.5, sun(39, 4, 150, 0)); p[o + 3] = 255;
  } };
  for (let y = 0; y < H; y += 12) { press(y, Math.min(H, y + 12)); yield; }
  return im;
}
