/* 카드(DOM)를 그대로 종이의 무늬로 옮긴다. 글은 브라우저가 놓은 줄과 자리를 읽어 같은 글꼴로 다시 쓴다.
   skip에 맞는 요소(단추, 넘기기)는 비워 둔다 */
export function snap(card, { scale = 2, skip = null, grain = null } = {}) {
  const r0 = card.getBoundingClientRect(), W = card.offsetWidth, H = card.offsetHeight;
  const c = document.createElement('canvas');
  c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  const cs0 = getComputedStyle(card), num = v => parseFloat(v) || 0, seen = v => v && v !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(v);
  const plate = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  plate(0, 0, W, H, num(cs0.borderTopLeftRadius));
  g.fillStyle = cs0.backgroundColor;
  g.fill();
  if (grain) { g.save(); g.clip(); g.fillStyle = g.createPattern(grain, 'repeat'); g.scale(0.5, 0.5); g.fillRect(0, 0, W * 2, H * 2); g.restore(); }
  const walk = n => {
    if (n.nodeType === 3) { write(n); return; }
    if (n.nodeType !== 1 || (skip && n.matches(skip))) return;
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
    if (n !== card) {
      const b = n.getBoundingClientRect(), x = b.left - r0.left, y = b.top - r0.top;
      if (seen(cs.backgroundColor)) { plate(x, y, b.width, b.height, num(cs.borderTopLeftRadius)); g.fillStyle = cs.backgroundColor; g.fill(); }
      if (num(cs.borderLeftWidth) && seen(cs.borderLeftColor)) { g.fillStyle = cs.borderLeftColor; g.fillRect(x, y, num(cs.borderLeftWidth), b.height); }
    }
    if (n.tagName === 'svg') return;
    for (const x of n.childNodes) walk(x);
  };
  const range = document.createRange();
  function write(t) {
    const s = t.data;
    if (!s.trim()) return;
    const cs = getComputedStyle(t.parentElement);
    g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
    g.fillStyle = cs.color;
    g.textBaseline = 'alphabetic';
    const m = g.measureText('가'), rows = [];
    for (let i = 0; i < s.length; i++) {
      range.setStart(t, i); range.setEnd(t, i + 1);
      const b = range.getClientRects()[0];
      if (!b || !b.width) continue;
      const last = rows.at(-1);
      if (last && Math.abs(last.top - b.top) < 3) last.text += s[i]; else if (s[i] !== ' ') rows.push({ top: b.top, h: b.height, x: b.left, text: s[i] });
    }
    for (const r of rows) {
      const a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent;
      g.fillText(r.text.replace(/\s+$/, ''), r.x - r0.left, r.top - r0.top + (r.h - a - d) / 2 + a);
    }
  }
  walk(card);
  return c;
}

/* 종이의 결: 같은 무늬 한 장을 카드와 종이가 함께 쓴다 */
export function paperGrain(size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), im = g.createImageData(size, size), n = new Float32Array(size * size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const put = (x, y, v) => { n[((y + size) % size) * size + ((x + size) % size)] += v; };
  for (let i = 0; i < size * size; i++) n[i] = (rnd() - 0.5) * 0.5;
  for (let i = 0; i < 900; i++) {   // 짧은 섬유
    let x = rnd() * size, y = rnd() * size, a = rnd() * 6.28; const v = (rnd() - 0.45) * 0.9;
    for (let k = 0; k < 9 + rnd() * 16; k++) { put(x | 0, y | 0, v); x += Math.cos(a); y += Math.sin(a); a += (rnd() - 0.5) * 0.5; }
  }
  for (let i = 0; i < n.length; i++) { const v = n[i]; im.data[i * 4] = v > 0 ? 255 : 92; im.data[i * 4 + 1] = v > 0 ? 255 : 74; im.data[i * 4 + 2] = v > 0 ? 255 : 52; im.data[i * 4 + 3] = Math.min(255, Math.abs(v) * 21); }
  g.putImageData(im, 0, 0);
  return c;
}
