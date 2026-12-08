// 1080x1350 "My Seoul First-Day Card" PNG generator for the 30-second workplace explorer.
// Pure browser Canvas 2D, zero network calls, embeds a scannable live QR code.
import { COPY, pickLang } from './copy.mjs?v=3';
import { EXPLORER_COPY, EXPLORER_QUESTIONS, matchWorkplaces } from './explorer_data.mjs?v=3';
import { drawQrToCanvas } from './qr_svg.mjs?v=3';

export const CARD_W = 1080;
export const CARD_H = 1350;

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
  for (const word of words) {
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
      lines.push(word);
      current = '';
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export function buildExplorerCardModel({ answers = {}, lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const ex = EXPLORER_COPY[code];
  const hub = COPY[code];
  const matched = matchWorkplaces(answers);
  const picks = matched.picks.map((id, idx) => ({
    id,
    rank: idx + 1,
    badge: hub.cards[id]?.badge || '',
    title: hub.cards[id]?.title || id,
    place: hub.cards[id]?.place || '',
    reason: ex.reasons[id] || '',
  }));
  const choices = EXPLORER_QUESTIONS.map((q) => {
    const optId = answers?.[q.id];
    return ex.questions[q.id]?.options?.[optId] || '';
  }).filter(Boolean);
  const qrUrl = code === 'ko' ? 'https://synk.im/path/vr/' : `https://synk.im/path/vr/?lang=${code}`;
  return {
    width: CARD_W,
    height: CARD_H,
    lang: code,
    complete: matched.complete,
    filename: `synk-path-firstday-${formatIsoStamp(date)}.png`,
    pill: 'SYNK PATH',
    dateText: formatDisplayDate(date),
    title: ex.cardTitle,
    sub: ex.cardSub,
    picksHead: ex.cardPicksHead,
    choicesHead: ex.cardChoicesHead,
    picks,
    choices,
    qrUrl,
    footer: [`${ex.cardFooter} | synk.im/path/vr/`, hub.notice],
  };
}

export function renderExplorerCardCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 76;
  const innerW = W - L * 2;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#120f0c');
  grad.addColorStop(1, '#1e1712');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.84, H * 0.12, 30, W * 0.84, H * 0.12, W * 0.72);
  glow.addColorStop(0, 'rgba(232, 198, 128, 0.20)');
  glow.addColorStop(1, 'rgba(232, 198, 128, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  roundRect(ctx, 34, 34, W - 68, H - 68, 34);
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top badge & date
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

  // Title & subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6efe2';
  fitFont(ctx, model.title, 800, 50, 32, FONT, innerW);
  ctx.fillText(model.title, L, 194);

  ctx.fillStyle = '#d9cdb8';
  fitFont(ctx, model.sub, 500, 24, 18, FONT, innerW);
  ctx.fillText(model.sub, L, 236);

  // Section 1: Matched 2 workplaces
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(model.picksHead, L, 294);

  let y = 316;
  for (const pick of model.picks) {
    const boxH = 224;
    roundRect(ctx, L, y, innerW, boxH, 24);
    ctx.fillStyle = pick.rank === 1 ? 'rgba(232, 198, 128, 0.10)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fill();
    ctx.strokeStyle = pick.rank === 1 ? 'rgba(232, 198, 128, 0.60)' : 'rgba(156, 219, 209, 0.36)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const padX = L + 30;
    const textW = innerW - 60;
    ctx.fillStyle = pick.rank === 1 ? '#e8c680' : '#9cdbd1';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(`0${pick.rank}  ${pick.badge}`, padX, y + 42);

    ctx.fillStyle = '#f6efe2';
    fitFont(ctx, pick.title, 800, 34, 24, FONT, textW);
    ctx.fillText(pick.title, padX, y + 90);

    ctx.fillStyle = '#bdb2a0';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(pick.place, padX, y + 124);

    ctx.fillStyle = '#d9cdb8';
    ctx.font = `500 20px ${FONT}`;
    const rLines = wrapLines(ctx, pick.reason, textW, 2);
    let ry = y + 162;
    for (const line of rLines) {
      ctx.fillText(line, padX, ry);
      ry += 28;
    }
    y += boxH + 20;
  }

  // Section 2: Choices + scannable QR side-by-side
  const bottomY = y + 20;
  const qrBoxSize = 230;
  const leftW = innerW - qrBoxSize - 32;

  ctx.fillStyle = '#9cdbd1';
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(model.choicesHead, L, bottomY + 22);

  let cy = bottomY + 56;
  for (const ch of model.choices) {
    roundRect(ctx, L, cy, leftW, 56, 16);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 128, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#f6efe2';
    fitFont(ctx, ch, 600, 20, 15, FONT, leftW - 36);
    ctx.fillText(ch, L + 18, cy + 35);
    cy += 68;
  }

  // QR box on the right
  const qrX = W - L - qrBoxSize;
  const qrY = bottomY + 26;
  roundRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  drawQrToCanvas(ctx, model.qrUrl, qrX + 16, qrY + 16, qrBoxSize - 32, { dark: '#110e0b', light: '#ffffff' });

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = '#bdb2a0';
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText(model.footer[0], L, H - 96);
  ctx.fillStyle = '#8f8474';
  ctx.font = `500 16px ${FONT}`;
  ctx.fillText(model.footer[1], L, H - 66);

  return canvas;
}

export async function renderExplorerCardBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    if (doc.fonts?.ready) await doc.fonts.ready;
    const canvas = renderExplorerCardCanvas(model, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}
