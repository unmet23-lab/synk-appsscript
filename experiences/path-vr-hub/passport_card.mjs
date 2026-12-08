// Browser-only workplace completion stamp passport and 1080x1350 PNG card generator.
// Reads and writes localStorage key 'synk-path-vr-stamps'. Nothing leaves the device.
import { COPY, CARDS, pickLang } from './copy.mjs?v=5';

export const STAMP_STORAGE_KEY = 'synk-path-vr-stamps';
export const WORKPLACE_IDS = Object.freeze(['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport']);
export const ALL_PASSPORT_IDS = Object.freeze(['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']);
export const PASSPORT_W = 1080;
export const PASSPORT_H = 1350;

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";
const LATIN = "InterTight, SUIT, 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatDisplayDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

export function passportFileName(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `synk-path-passport-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.png`;
}

export function readStamps(storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return {};
  try {
    const raw = store.getItem(STAMP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const id of ALL_PASSPORT_IDS) {
      const entry = parsed[id];
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        out[id] = { doneAt: typeof entry.doneAt === 'string' ? entry.doneAt : '' };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeStamp(jobId, meta = {}, storage = null) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store || !ALL_PASSPORT_IDS.includes(jobId)) return null;
  try {
    const raw = store.getItem(STAMP_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
    next[jobId] = { doneAt: formatIsoDate(), ...meta };
    store.setItem(STAMP_STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export function passportSummary(stamps = {}) {
  const map = stamps && typeof stamps === 'object' ? stamps : {};
  const count = WORKPLACE_IDS.filter((id) => Boolean(map[id])).length;
  const careDone = Boolean(map.care);
  const totalDone = count + (careDone ? 1 : 0);
  const items = ALL_PASSPORT_IDS.map((id) => ({
    id,
    isWorkplace: WORKPLACE_IDS.includes(id),
    done: Boolean(map[id]),
    doneAt: typeof map[id]?.doneAt === 'string' ? map[id].doneAt : ''
  }));
  return {
    count,
    total: WORKPLACE_IDS.length,
    allDone: count === WORKPLACE_IDS.length,
    careDone,
    totalDone,
    canSave: totalDone > 0,
    items
  };
}

export function passportCountText(summary, passportCopy) {
  const base = `${summary.count} / ${summary.total}`;
  return summary.careDone ? `${base} + ${passportCopy.careTag}` : base;
}

export function passportSubtitle(summary, passportCopy) {
  if (summary.allDone) return passportCopy.subFull;
  if (summary.count > 0) return passportCopy.subProgress.replace('{n}', String(summary.count));
  if (summary.careDone) return passportCopy.subCareOnly;
  return passportCopy.subEmpty;
}

export function buildPassportCardModel({ stamps = {}, lang = 'ko', date = new Date() } = {}) {
  const code = pickLang(lang);
  const t = COPY[code];
  const p = t.passport;
  const summary = passportSummary(stamps);
  const items = CARDS.map((c) => {
    const info = t.cards[c.id];
    const entry = stamps?.[c.id];
    return {
      id: c.id,
      title: info.title,
      place: info.place,
      done: Boolean(entry),
      doneAt: typeof entry?.doneAt === 'string' ? entry.doneAt.replace(/-/g, '.') : '',
      statusLabel: entry ? p.doneBadge : p.pendingBadge
    };
  });
  return {
    width: PASSPORT_W,
    height: PASSPORT_H,
    lang: code,
    pill: 'SYNK PATH',
    dateText: formatDisplayDate(date),
    filename: passportFileName(date),
    title: summary.allDone ? p.cardFullTitle : p.cardTitle,
    allDone: summary.allDone,
    count: summary.count,
    total: summary.total,
    careDone: summary.careDone,
    countLabel: passportCountText(summary, p),
    subline: passportSubtitle(summary, p),
    items,
    footer: ['실전 일터 체험 기록 | synk.im/path/vr/', t.notice]
  };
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

export function renderPassportCardCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  const W = model.width;
  const H = model.height;
  const L = 84;
  const innerW = W - L * 2;

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#14100d');
  grad.addColorStop(1, '#211913');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle gold radial highlight
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.08, 20, W * 0.85, H * 0.08, W * 0.72);
  glow.addColorStop(0, model.allDone ? 'rgba(232, 198, 128, 0.24)' : 'rgba(232, 198, 128, 0.14)');
  glow.addColorStop(1, 'rgba(232, 198, 128, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Outer gold frame
  roundRect(ctx, 36, 36, W - 72, H - 72, 36);
  ctx.strokeStyle = model.allDone ? 'rgba(232, 198, 128, 0.78)' : 'rgba(232, 198, 128, 0.36)';
  ctx.lineWidth = model.allDone ? 3 : 2;
  ctx.stroke();

  // Brand pill + date
  ctx.fillStyle = 'rgba(232, 198, 128, 0.14)';
  roundRect(ctx, L, 84, 210, 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#e8c680';
  ctx.font = `700 22px ${LATIN}`;
  ctx.textAlign = 'center';
  ctx.fillText(model.pill, L + 105, 116);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#d9cdb8';
  ctx.font = `600 22px ${LATIN}`;
  ctx.fillText(model.dateText, W - L, 116);

  // Count pill on right (auto-width for care tag)
  ctx.font = `800 24px ${FONT}`;
  const pillW = Math.max(134, Math.min(280, Math.ceil(ctx.measureText(model.countLabel).width) + 44));
  // Title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f6efe2';
  fitFont(ctx, model.title, 800, 56, 34, FONT, innerW - pillW - 20);
  ctx.fillText(model.title, L, 208);

  ctx.fillStyle = model.allDone ? '#e8c680' : 'rgba(232, 198, 128, 0.18)';
  roundRect(ctx, W - L - pillW, 158, pillW, 58, 29);
  ctx.fill();
  ctx.fillStyle = model.allDone ? '#1a140c' : '#f0dcae';
  fitFont(ctx, model.countLabel, 800, 26, 18, FONT, pillW - 24);
  ctx.textAlign = 'center';
  ctx.fillText(model.countLabel, W - L - pillW / 2, 196);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#d9cdb8';
  fitFont(ctx, model.subline, 500, 26, 18, FONT, innerW);
  ctx.fillText(model.subline, L, 260);

  // Eight stamp rows (7 live workplaces + 1 care interview)
  let y = 282;
  const rowH = 98;
  const gap = 12;
  for (const item of model.items) {
    roundRect(ctx, L, y, innerW, rowH, 18);
    ctx.fillStyle = item.done ? 'rgba(232, 198, 128, 0.11)' : 'rgba(255, 255, 255, 0.03)';
    ctx.fill();
    ctx.strokeStyle = item.done ? 'rgba(232, 198, 128, 0.62)' : 'rgba(246, 239, 226, 0.16)';
    ctx.lineWidth = item.done ? 2.5 : 1.5;
    ctx.stroke();

    // Circular stamp icon on left
    const cx = L + 48;
    const cy = y + rowH / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = item.done ? '#e8c680' : 'rgba(246, 239, 226, 0.06)';
    ctx.fill();
    ctx.strokeStyle = item.done ? '#f6e1ad' : 'rgba(246, 239, 226, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (item.done) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1a140c';
      ctx.font = `800 20px ${LATIN}`;
      ctx.fillText('✓', cx, cy + 7);
    }

    // Title and place
    ctx.textAlign = 'left';
    const textX = L + 90;
    const textMaxW = innerW - 318;
    ctx.fillStyle = item.done ? '#f6efe2' : '#bdb2a0';
    fitFont(ctx, item.title, 800, 26, 18, FONT, textMaxW);
    ctx.fillText(item.title, textX, y + 43);

    ctx.fillStyle = item.done ? '#d9cdb8' : '#8f8578';
    fitFont(ctx, item.place, 500, 18, 13, FONT, textMaxW);
    ctx.fillText(item.place, textX, y + 74);

    // Status pill & date on right
    const badgeW = 168;
    const badgeX = W - L - badgeW - 24;
    roundRect(ctx, badgeX, y + 16, badgeW, 34, 17);
    ctx.fillStyle = item.done ? 'rgba(232, 198, 128, 0.22)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = item.done ? '#f5dca4' : '#9c9284';
    fitFont(ctx, item.statusLabel, 700, 17, 13, FONT, badgeW - 18);
    ctx.fillText(item.statusLabel, badgeX + badgeW / 2, y + 39);

    if (item.doneAt) {
      ctx.fillStyle = '#d9cdb8';
      ctx.font = `600 15px ${LATIN}`;
      ctx.fillText(item.doneAt, badgeX + badgeW / 2, y + 78);
    }

    y += rowH + gap;
  }

  // Footer
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(232, 198, 128, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(L, H - 146);
  ctx.lineTo(W - L, H - 146);
  ctx.stroke();

  ctx.fillStyle = '#e8c680';
  ctx.font = `700 24px ${FONT}`;
  ctx.fillText(model.footer[0], L, H - 104, innerW);

  ctx.fillStyle = '#bdb2a0';
  ctx.font = `500 20px ${FONT}`;
  ctx.fillText(model.footer[1], L, H - 68, innerW);

  return canvas;
}

export async function renderPassportCardBlob(model, doc = globalThis.document) {
  if (!doc?.createElement) return null;
  try {
    await doc.fonts?.ready;
    const canvas = renderPassportCardCanvas(model, doc);
    return await new Promise((resolve) => {
      try { canvas.toBlob(resolve, 'image/png'); } catch { resolve(null); }
    });
  } catch {
    return null;
  }
}

export async function downloadPassportCard(model, { doc = globalThis.document, urlApi = globalThis.URL } = {}) {
  const blob = await renderPassportCardBlob(model, doc);
  if (!blob || !urlApi?.createObjectURL) return { ok: false, filename: model.filename };
  try {
    const href = urlApi.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = href;
    a.download = model.filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => { try { urlApi.revokeObjectURL(href); } catch {} }, 4000);
    return { ok: true, filename: model.filename };
  } catch {
    return { ok: false, filename: model.filename };
  }
}
