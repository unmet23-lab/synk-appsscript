// 1080x1350 PNG generators for the Workplace Phrasebook summary sheet and Offline Booth QR poster.
// Pure browser Canvas 2D, zero network calls, zero external dependencies.
import { PHRASES, PHRASEBOOK_COPY } from './phrases_data.mjs?v=4';
import { COPY, pickLang } from './copy.mjs?v=4';
import { drawQrToCanvas } from './qr_svg.mjs?v=4';

export const SHEET_W = 1080;
export const SHEET_H = 1350;

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const LATIN = "InterTight, SUIT, sans-serif";

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIsoStamp(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function formatDisplayDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitFont(ctx, text, weight, start, min, family, maxW) {
  let px = start;
  for (; px > min; px -= 1) {
    ctx.font = `${weight} ${px}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  ctx.font = `${weight} ${px}px ${family}`;
  return px;
}

function wrapLines(ctx, text, maxW, maxLines = 2) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxW) {
      current = candidate;
      continue;
    }
    if (lines.length === maxLines - 1) {
      let clipped = current ? `${current} ${word}` : word;
      while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxW) {
        clipped = clipped.slice(0, -1).trimEnd();
      }
      lines.push(`${clipped}…`);
      return lines;
    }
    if (current) {
      lines.push(current);
      current = word;
    } else {
      let chunk = word;
      while (chunk.length > 1 && ctx.measureText(`${chunk}…`).width > maxW) {
        chunk = chunk.slice(0, -1);
      }
      lines.push(`${chunk}…`);
      current = '';
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export function buildPhraseSheetModel({ workplace = 'all', lang = 'ko', practiced = {}, date = new Date() } = {}) {
  const code = pickLang(lang);
  const pb = PHRASEBOOK_COPY[code];
  const hub = COPY[code];
  const filtered = workplace === 'all'
    ? ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care'].map((id) => PHRASES.find((p) => p.workplace === id)).filter(Boolean)
    : PHRASES.filter((p) => p.workplace === workplace);
  const title = workplace === 'all'
    ? pb.cardTitle
    : `${pb.workplaceNames[workplace] || ''} | ${pb.cardTitle}`.trim();
  const practicedMap = practiced && typeof practiced === 'object' ? practiced : {};
  const practicedCount = PHRASES.filter((p) => Boolean(practicedMap[p.id])).length;
  const practicedLabel = practicedCount > 0
    ? pb.practicedProgress.replace('{n}', String(practicedCount)).replace('{total}', String(PHRASES.length))
    : '';
  return {
    width: SHEET_W,
    height: SHEET_H,
    lang: code,
    workplace,
    filename: `synk-path-phrases-${workplace}-${formatIsoStamp(date)}.png`,
    pill: 'SYNK PATH',
    dateText: formatDisplayDate(date),
    title,
    sub: practicedLabel ? `${pb.cardSub} | ${practicedLabel}` : pb.cardSub,
    practicedCount,
    practicedBadge: pb.practicedBadge,
    items: filtered.slice(0, 8).map((p) => ({
      id: p.id,
      badge: pb.workplaceNames[p.workplace] || p.workplace,
      practiced: Boolean(practicedMap[p.id]),
      ko: p.ko,
      meaning: p.meaning[code] || p.meaning.ko,
      tip: p.tip[code] || p.tip.ko,
    })),
    footer: [`${pb.cardFooter} | synk.im/path/vr/${code === 'ko' ? '' : `?lang=${code}`}#phrasebook`, hub.notice],
  };
}

export function renderPhraseSheetCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 76;
  const innerW = W - L * 2;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#13100d');
  grad.addColorStop(1, '#1f1812');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  roundRect(ctx, 34, 34, W - 68, H - 68, 34);
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.44)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header
  ctx.fillStyle = 'rgba(232, 198, 128, 0.14)';
  roundRect(ctx, L, 76, 196, 44, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.65)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 20px ${LATIN}`;
  ctx.textAlign = 'center';
  ctx.fillText(model.pill, L + 98, 105);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#d9cdb8';
  ctx.font = `600 20px ${LATIN}`;
  ctx.fillText(model.dateText, W - L, 105);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6efe2';
  fitFont(ctx, model.title, 800, 48, 30, FONT, innerW);
  ctx.fillText(model.title, L, 186);

  ctx.fillStyle = '#d9cdb8';
  fitFont(ctx, model.sub, 500, 24, 18, FONT, innerW);
  ctx.fillText(model.sub, L, 226);

  const count = Math.max(1, model.items.length);
  const availH = H - 252 - 144;
  const gap = count <= 3 ? 24 : 9;
  const cardH = Math.floor((availH - gap * (count - 1)) / count);
  let y = 250;

  for (const item of model.items) {
    roundRect(ctx, L, y, innerW, cardH, 18);
    ctx.fillStyle = item.practiced ? 'rgba(156, 219, 209, 0.07)' : 'rgba(255, 255, 255, 0.035)';
    ctx.fill();
    ctx.strokeStyle = item.practiced ? 'rgba(156, 219, 209, 0.45)' : 'rgba(232, 198, 128, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const padX = L + 24;
    const textW = innerW - 48;
    ctx.fillStyle = '#e8c680';
    ctx.font = `700 ${count <= 3 ? 18 : 16}px ${FONT}`;
    ctx.fillText(item.badge, padX, y + (count <= 3 ? 34 : 28));
    if (item.practiced && model.practicedBadge) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#9cdbd1';
      ctx.font = `700 ${count <= 3 ? 17 : 15}px ${FONT}`;
      ctx.fillText(`✓ ${model.practicedBadge}`, W - L - 24, y + (count <= 3 ? 34 : 28));
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#f6efe2';
    const koSize = count <= 3 ? 27 : 19;
    ctx.font = `800 ${koSize}px ${FONT}`;
    const koLines = wrapLines(ctx, item.ko, textW, count <= 3 ? 2 : 1);
    let cy = y + (count <= 3 ? 74 : 55);
    for (const line of koLines) {
      ctx.fillText(line, padX, cy);
      cy += count <= 3 ? 36 : 24;
    }

    ctx.fillStyle = '#d9cdb8';
    const meanSize = count <= 3 ? 21 : 15;
    ctx.font = `500 ${meanSize}px ${FONT}`;
    const meanLines = wrapLines(ctx, item.meaning, textW, count <= 3 ? 2 : 1);
    cy += count <= 3 ? 4 : 2;
    for (const line of meanLines) {
      ctx.fillText(line, padX, cy);
      cy += count <= 3 ? 28 : 19;
    }

    if (count <= 3 && item.tip) {
      ctx.fillStyle = '#9cdbd1';
      ctx.font = `600 19px ${FONT}`;
      const tipLines = wrapLines(ctx, item.tip, textW, 2);
      cy += 10;
      for (const line of tipLines) {
        ctx.fillText(line, padX, cy);
        cy += 26;
      }
    }

    y += cardH + gap;
  }

  // Footer
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(L, H - 134);
  ctx.lineTo(W - L, H - 134);
  ctx.stroke();

  ctx.fillStyle = '#e8c680';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText(model.footer[0], L, H - 94, innerW);

  ctx.fillStyle = '#bdb2a0';
  ctx.font = `500 19px ${FONT}`;
  ctx.fillText(model.footer[1], L, H - 60, innerW);

  return canvas;
}

export async function renderPhraseSheetBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    await doc.fonts?.ready;
    const canvas = renderPhraseSheetCanvas(model, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}

export function renderQrPosterCanvas({ url, title, sub, scanHint, notice, lang = 'ko' }, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = SHEET_W;
  canvas.height = SHEET_H;
  const ctx = canvas.getContext('2d');
  const W = SHEET_W;
  const H = SHEET_H;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#13100d');
  grad.addColorStop(1, '#201912');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  roundRect(ctx, 40, 40, W - 80, H - 80, 38);
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.6)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Brand pill
  ctx.fillStyle = 'rgba(232, 198, 128, 0.14)';
  roundRect(ctx, W / 2 - 115, 96, 230, 50, 25);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.72)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#e8c680';
  ctx.font = `800 22px ${LATIN}`;
  ctx.textAlign = 'center';
  ctx.fillText('SYNK PATH', W / 2, 129);

  // Title & sub
  ctx.fillStyle = '#f6efe2';
  fitFont(ctx, title, 800, 54, 34, FONT, W - 180);
  ctx.fillText(title, W / 2, 232);

  ctx.fillStyle = '#d9cdb8';
  fitFont(ctx, sub, 500, 26, 18, FONT, W - 180);
  ctx.fillText(sub, W / 2, 286);

  // White QR frame
  const qrBox = 560;
  const qrX = (W - qrBox) / 2;
  const qrY = 348;
  roundRect(ctx, qrX - 24, qrY - 24, qrBox + 48, qrBox + 48, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  drawQrToCanvas(ctx, url, qrX, qrY, qrBox, { margin: 2, dark: '#110e0b', light: '#ffffff' });

  // Scan hint + URL + languages
  ctx.fillStyle = '#e8c680';
  fitFont(ctx, scanHint, 700, 30, 20, FONT, W - 160);
  ctx.fillText(scanHint, W / 2, 1004);

  ctx.fillStyle = '#f6efe2';
  fitFont(ctx, url, 700, 26, 18, LATIN, W - 160);
  ctx.fillText(url, W / 2, 1062);

  ctx.fillStyle = '#d9cdb8';
  ctx.font = `700 22px ${LATIN}`;
  ctx.fillText(`KO   MN   EN   VI   (${String(lang).toUpperCase()})`, W / 2, 1138);

  ctx.fillStyle = '#bdb2a0';
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText(notice, W / 2, H - 84);

  return canvas;
}

export async function renderQrPosterBlob(opts, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    await doc.fonts?.ready;
    const canvas = renderQrPosterCanvas(opts, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}
