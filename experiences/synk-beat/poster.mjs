// 끝나고 남는 노랫말 한 장. 내가 친 글자는 잉크로 찍히고, 놓친 글자는 눌린 자국만 남는다. 후렴은 크게, 나머지는 작게 짜고 행마다 너비를 채운다.
// 노랑은 부른 만큼 아래에서 차오른다. 빈자리가 하나도 없어야 온통 노란 한 장이 된다.
const FONT = '"SUIT","Pretendard",sans-serif', LATIN = '"Inter Tight","SUIT",sans-serif', ADV = .905, GAP = .30, BREAK = .62, W = 1080, H = 1920, PAD = 60;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 줄을 앉힌다. 한 구간의 짧은 줄은 이어 붙여 행마다 너비를 채우고, 그 가운데 온 곡이 종이에 가장 꽉 차는 묶음을 고른다. 답: [{ i, ch, x, y, size }] (y는 글자 칸의 가운데) */
export function compose(song, box) {
  const parts = []; song.lines.forEach((l, li) => {
    if (l.talk) return;      // 말로 먼저 익힌 줄은 노랫말이 아니다
    if (parts.at(-1)?.sec !== l.sec) parts.push({ sec: l.sec, big: (song.sections.find((s) => s.id === l.sec)?.light ?? 0) >= 1, lines: [] }); parts.at(-1).lines.push(song.notes.map((n, i) => [n, i]).filter(([n]) => n[4] === li));
  });
  const space = (a, b) => (!a ? 0 : a[4] !== b[4] ? BREAK : a[5] !== b[5] ? GAP : 0), long = (list) => list.reduce((sum, [n], k) => sum + ADV + space(list[k - 1]?.[0], n), 0);
  const split = ({ sec, big, lines }, want) => {      // 한 구간을 바라는 너비에 가장 고르게 나눈다
    const best = [{ cost: 0, rows: [] }];
    for (let j = 1; j <= lines.length; j += 1) for (let i = 0; i < j; i += 1) { const list = lines.slice(i, j).flat(), len = long(list), cost = best[i].cost + Math.log(len / want) ** 2; if (!best[j] || cost < best[j].cost) best[j] = { cost, rows: [...best[i].rows, { list, len, sec, big, size: Math.min(box.w / len, big ? 124 : 80) }] }; }
    return best.at(-1).rows;
  };
  const fit = (want) => {
    const rows = parts.flatMap((p) => split(p, p.big ? want : want * 1.55)), slack = rows.length - 1 + (parts.length - 1) * 1.4, text = rows.reduce((sum, r) => sum + r.size, 0), least = text / rows.length * .07, k = Math.min(1, (box.h - least * slack) / text), air = Math.min((box.h - text * k) / slack, 20);
    return { rows, k, air, full: rows.reduce((sum, r) => sum + r.len * r.size * k / box.w, 0) / rows.length * (text * k + air * slack) / box.h };
  };
  const { rows, k, air } = Array.from({ length: 80 }, (_, i) => fit(5 + i * .25)).reduce((a, b) => (b.full > a.full ? b : a)), out = []; let y = box.y;
  rows.forEach((r, j) => { if (j) y += air * (rows[j - 1].sec !== r.sec ? 2.4 : 1); const s = r.size * k, wide = Math.min(1.10, box.w / (r.len * s)); let x = box.x; r.list.forEach(([n, i], m) => { x += space(r.list[m - 1]?.[0], n) * s * wide; out.push({ i, ch: n[0], x: x + ADV * s * wide / 2, y: y + s / 2, size: s }); x += ADV * s * wide; }); y += s; });
  return out;
}

export async function paintPoster(canvas, { song, sung, score, grain }) {
  canvas.width = W; canvas.height = H; const c = canvas.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  // 빨강은 진하기, 초록은 글자가 덮은 자리, 파랑은 눌린 자국
  const at = (ch, x, y, size, weight = 800) => { c.font = `${weight} ${size}px ${FONT}`; const m = c.measureText('한'); c.fillText(ch, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); };
  const title = [...song.title.ko], ts = Math.min(250, (W - PAD * 2) * .62 / (title.length * ADV)); c.fillStyle = 'rgb(255,255,0)'; title.forEach((ch, i) => at(ch, PAD + ts * ADV * (i + .5) - ts * .03, PAD + ts * .5, ts, 850));
  c.textAlign = 'right'; c.font = `700 ${ts * .30}px ${LATIN}`; c.fillText(String(score.letters), W - PAD, PAD + ts * .27); c.font = `500 ${ts * .30}px ${LATIN}`; c.fillStyle = 'rgb(150,255,0)'; c.fillText(String(score.all), W - PAD, PAD + ts * .60); c.textAlign = 'center';
  for (const g of compose(song, { x: PAD, y: PAD + ts + 26, w: W - PAD * 2, h: H - PAD * 2 - ts - 26 - 46 })) { 
    const s = sung.get(g.i), ink = s?.ink ?? 0, tone = `rgb(${Math.round(ink * 255)},255,0)`; c.fillStyle = ink > 0 && !(s.held < 1) ? tone : 'rgb(0,0,255)'; at(s?.wrong ?? g.ch, g.x, g.y, g.size);
    // 길게 부르다 일찍 뗀 글자는 누른 만큼만 아래에서 차 있다
    if (ink > 0 && s.held < 1) { c.save(); c.beginPath(); c.rect(g.x - g.size, g.y + g.size * (.47 - .92 * (.10 + .90 * s.held)), g.size * 2, g.size); c.clip(); c.fillStyle = tone; at(g.ch, g.x, g.y, g.size); c.restore(); }
  }
  c.fillStyle = 'rgb(255,255,0)'; c.textAlign = 'left'; c.font = `800 26px ${LATIN}`; c.fillText('SYNK', PAD, H - PAD); c.textAlign = 'right'; c.font = `500 26px ${LATIN}`; const d = new Date(); c.fillText(`${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, W - PAD, H - PAD);
  let salt = null, gw = 1, gh = 1; try { const b = await createImageBitmap(await (await fetch(grain)).blob()), g = document.createElement('canvas'); gw = g.width = b.width; gh = g.height = b.height; const x = g.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); salt = x.getImageData(0, 0, gw, gh).data; } catch { /* 결이 없으면 민종이 */ }
  const full = score.all ? score.letters / score.all : 0, edge = (x) => (full > .9995 ? -99 : full < .02 ? H + 99 : H * (1 - full) + 15 * Math.sin(x * .0093 + 1.1) + 9 * Math.sin(x * .0231 + 2.6) + 4 * Math.sin(x * .061 + .4) + 2 * Math.sin(x * .149));
  const src = c.getImageData(0, 0, W, H).data, im = c.createImageData(W, H), p = im.data;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const o = (y * W + x) * 4, cover = src[o + 1] / 255, dent = src[o + 2] / 255, g = salt ? salt[((y % gh) * gw + (x % gw)) * 4] / 255 : .5; const wet = Math.min(1, Math.max(0, y - edge(x) + .5)); let v = 246 + (g - .5) * 9, ink = 0;
    if (dent > 0 || (x && y && src[o - W * 4 - 2] > 0)) v += ((x && y ? src[o - W * 4 - 2] / 255 : 0) - dent) * 26 - dent * 9;      // 눌린 자국: 왼쪽 위는 그늘, 오른쪽 아래는 빛
    if (cover > 0) { const den = Math.min(1, src[o] / 255 / cover), thin = smooth(.74, .34, den), q = smooth(-.12, .30, den * 1.22 - g * .62) * Math.min(1, den * 1.6) * (1 - thin) + smooth(-.05, .05, den * 1.34 - g) * thin; ink = cover * q; }
    const dark = (11 + g * 8) * ink, k = v / 246, on = (a, b) => (a * (1 - wet) + b * k * wet) * (1 - ink) + dark; p[o] = on(v, 254); p[o + 1] = on(v - .5, 208); p[o + 2] = on(v - 2.5, 39); p[o + 3] = 255;
  }
  c.putImageData(im, 0, 0); return canvas;
}
