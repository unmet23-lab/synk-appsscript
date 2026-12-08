// Shared Canvas 2D text helpers for every PNG generator in the lobby.
// Line wrapping understands both space separated scripts (ko, mn, en, vi, uz) and Chinese,
// where a line may break between any two characters, so no language spills past the card edge.

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function isoStamp(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fitFont(ctx, text, weight, start, min, family, maxW) {
  let px = start;
  for (; px > min; px -= 1) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  ctx.font = `${weight} ${px}px ${family}`;
  return px;
}

function normalize(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

// Split into wrap units: whole words for spaced scripts, single characters for Chinese.
// sp marks whether a space stood before the unit in the original text.
export function tokenize(raw) {
  const out = [];
  let buf = '';
  let bufSp = false;
  let sp = false;
  const flush = () => {
    if (buf) out.push({ t: buf, sp: bufSp });
    buf = '';
  };
  for (const ch of raw) {
    if (ch === ' ') { flush(); sp = true; continue; }
    if (CJK.test(ch)) { flush(); out.push({ t: ch, sp }); sp = false; continue; }
    if (!buf) { bufSp = sp; sp = false; }
    buf += ch;
  }
  flush();
  return out;
}

function wrapAll(ctx, raw, maxW) {
  const lines = [];
  let cur = '';
  const fits = (s) => ctx.measureText(s).width <= maxW;
  for (const { t, sp } of tokenize(raw)) {
    const cand = cur ? `${cur}${sp ? ' ' : ''}${t}` : t;
    if (fits(cand)) { cur = cand; continue; }
    if (cur) lines.push(cur);
    cur = '';
    if (fits(t)) { cur = t; continue; }
    // A single word wider than the line: break it between characters.
    for (const ch of t) {
      const next = `${cur}${ch}`;
      if (cur && !fits(next)) { lines.push(cur); cur = ch; } else cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function wrapLines(ctx, text, maxW, maxLines = 2) {
  const raw = normalize(text);
  if (!raw) return [];
  const all = wrapAll(ctx, raw, maxW);
  if (all.length <= maxLines) return all;
  const keep = all.slice(0, maxLines - 1);
  let clip = all.slice(maxLines - 1).join(' ');
  while (clip.length > 1 && ctx.measureText(`${clip}…`).width > maxW) clip = clip.slice(0, -1).trimEnd();
  keep.push(`${clip}…`);
  return keep;
}

// Shrink the font 2px at a time from maxPx to minPx and keep the largest size whose wrapped lines
// fit within maxLines without any ellipsis. Only when even minPx overflows, fall back to wrapLines.
export function fitWrappedLines(ctx, text, weight, maxPx, minPx, family, maxW, maxLines = 2) {
  const raw = normalize(text);
  const bare = raw.replace(/\s/g, '');
  for (let px = maxPx; px >= minPx; px -= 2) {
    ctx.font = `${weight} ${px}px ${family}`;
    const lines = wrapLines(ctx, raw, maxW, maxLines);
    const fits = lines.join('').replace(/\s/g, '') === bare
      && lines.every((line) => !line.endsWith('…') && ctx.measureText(line).width <= maxW);
    if (fits) return { px, lines };
  }
  ctx.font = `${weight} ${minPx}px ${family}`;
  return { px: minPx, lines: wrapLines(ctx, raw, maxW, maxLines) };
}

export async function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
  });
}
