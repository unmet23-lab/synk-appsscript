// 끝나고 남는 노랫말 한 장. 내가 친 글자는 잉크로 찍히고, 놓친 글자는 눌린 자국만 남는다. 후렴은 크게, 나머지는 두 줄을 한 줄에 작게 짠다.
// 노랑은 부른 만큼 아래에서 차오른다. 빈자리가 하나도 없어야 온통 노란 한 장이 된다.
const FONT = '"SUIT","Pretendard",sans-serif', LATIN = '"Inter Tight","SUIT",sans-serif', ADV = .905, GAP = .30, W = 1080, H = 1920, PAD = 60;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 줄을 앉힌다. 답: [{ i, ch, x, y, size }] (y는 글자 칸의 가운데) */
export function compose(song, box) {
  const byLine = song.lines.map((_, li) => song.notes.map((n, i) => [n, i]).filter(([n]) => n[4] === li)), big = (li) => (song.sections.find((s) => s.id === song.lines[li].sec)?.light ?? 0) >= 1, rows = [];
  for (let li = 0; li < song.lines.length; li += 1) {
    if (song.lines[li].talk) continue;      // 말로 먼저 익힌 줄은 노랫말이 아니다
    const pair = !big(li) && li + 1 < song.lines.length && song.lines[li + 1].sec === song.lines[li].sec && !big(li + 1); rows.push({ list: pair ? [...byLine[li], ...byLine[li + 1]] : byLine[li], sec: song.lines[li].sec, big: big(li) }); if (pair) li += 1;
  }
  for (const r of rows) { r.len = 0; r.list.forEach(([n], k) => { r.len += ADV + (k && (r.list[k - 1][0][5] !== n[5] || r.list[k - 1][0][4] !== n[4]) ? GAP : 0); }); r.size = Math.min(box.w / r.len, r.big || rows.filter((q) => q.sec === r.sec).length === 1 ? 112 : 60); }
  const breaks = rows.map((r, j) => (j && rows[j - 1].sec !== r.sec ? 1 : 0)), text = rows.reduce((a, r) => a + r.size * 1.0, 0), nb = breaks.reduce((a, b) => a + b, 0); let k = 1, air = (box.h - text) / (rows.length + nb * 2.2); if (air < 3) { k = (box.h - 3 * (rows.length + nb * 2.2)) / text; air = 3; } air = Math.min(air, 16);
  let y = box.y + Math.max(0, box.h - (text * k + air * (rows.length + nb * 2.2))) * .5; const out = [];
  rows.forEach((r, j) => { y += breaks[j] * air * 2.2; const s = r.size * k, wide = Math.min(1.16, box.w / (r.len * s)); let x = box.x; r.list.forEach(([n, i], m) => { const p = m ? r.list[m - 1][0] : null; if (p && (p[5] !== n[5] || p[4] !== n[4])) x += GAP * s * wide; out.push({ i, ch: n[0], x: x + ADV * s * wide / 2, y: y + s / 2, size: s }); x += ADV * s * wide; }); y += s + air; });
  return out;
}

export async function paintPoster(canvas, { song, sung, score, grain }) {
  canvas.width = W; canvas.height = H; const c = canvas.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  // 빨강은 진하기, 초록은 글자가 덮은 자리, 파랑은 눌린 자국
  const at = (ch, x, y, size, weight = 800) => { c.font = `${weight} ${size}px ${FONT}`; const m = c.measureText('한'); c.fillText(ch, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); };
  const title = [...song.title.ko], ts = Math.min(250, (W - PAD * 2) * .62 / (title.length * ADV)); c.fillStyle = 'rgb(255,255,0)'; title.forEach((ch, i) => at(ch, PAD + ts * ADV * (i + .5) - ts * .03, PAD + ts * .5, ts, 850));
  c.textAlign = 'right'; c.font = `700 ${ts * .30}px ${LATIN}`; c.fillText(String(score.letters), W - PAD, PAD + ts * .27); c.font = `500 ${ts * .30}px ${LATIN}`; c.fillStyle = 'rgb(150,255,0)'; c.fillText(String(score.all), W - PAD, PAD + ts * .60); c.textAlign = 'center';
  for (const g of compose(song, { x: PAD, y: PAD + ts + 26, w: W - PAD * 2, h: H - PAD * 2 - ts - 26 - 46 })) { const s = sung.get(g.i), ink = s?.ink ?? 0; c.fillStyle = ink > 0 ? `rgb(${Math.round(ink * 255)},255,0)` : 'rgb(0,0,255)'; at(s?.wrong ?? g.ch, g.x, g.y, g.size); }
  c.fillStyle = 'rgb(255,255,0)'; c.textAlign = 'left'; c.font = `800 26px ${LATIN}`; c.fillText('SYNK', PAD, H - PAD); c.textAlign = 'right'; c.font = `500 26px ${LATIN}`; const d = new Date(); c.fillText(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, W - PAD, H - PAD);
  let salt = null, gw = 1, gh = 1; try { const b = await createImageBitmap(await (await fetch(grain)).blob()), g = document.createElement('canvas'); gw = g.width = b.width; gh = g.height = b.height; const x = g.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); salt = x.getImageData(0, 0, gw, gh).data; } catch { /* 결이 없으면 민종이 */ }
  const full = score.all ? score.letters / score.all : 0, edge = (x) => (full > .9995 ? -99 : full < .02 ? H + 99 : H * (1 - full) + 15 * Math.sin(x * .0093 + 1.1) + 9 * Math.sin(x * .0231 + 2.6) + 4 * Math.sin(x * .061 + .4) + 2 * Math.sin(x * .149));
  const src = c.getImageData(0, 0, W, H).data, im = c.createImageData(W, H), p = im.data;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const o = (y * W + x) * 4, cover = src[o + 1] / 255, dent = src[o + 2] / 255, g = salt ? salt[((y % gh) * gw + (x % gw)) * 4] / 255 : .5; const wet = Math.min(1, Math.max(0, y - edge(x) + .5)); let v = 246 + (g - .5) * 9, ink = 0;
    if (dent > 0 || (x && y && src[o - W * 4 - 2] > 0)) v += ((x && y ? src[o - W * 4 - 2] / 255 : 0) - dent) * 26 - dent * 9;      // 눌린 자국: 왼쪽 위는 그늘, 오른쪽 아래는 빛
    if (cover > 0) { const den = Math.min(1, src[o] / 255 / cover), q = smooth(-.12, .30, den * 1.22 - g * .62) * Math.min(1, den * 1.6); ink = cover * q; }
    const dark = (11 + g * 8) * ink, k = v / 246, on = (a, b) => (a * (1 - wet) + b * k * wet) * (1 - ink) + dark; p[o] = on(v, 254); p[o + 1] = on(v - .5, 208); p[o + 2] = on(v - 2.5, 39); p[o + 3] = 255;
  }
  c.putImageData(im, 0, 0); return canvas;
}
