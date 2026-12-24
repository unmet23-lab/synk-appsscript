// "My live shift record" card: one 1080 x 1350 PNG made in the browser with Canvas 2D.
// Shared by the hotel front and the export trade desk; each passes its own words in (defineJobRecordCard).
// No library, nothing sent anywhere. buildRecordCardModel() is pure so Node can check every line.

import { common, durationText, normalizeLang } from './i18n_common.mjs?v=1';

export const CARD_W = 1080;
export const CARD_H = 1350;
export const SAID_MAX = 46;

export const CARD_THEMES = Object.freeze({
  hotel: { bgTop: '#0b0b0b', bgBottom: '#0a0a0a', accent: '#fed027', ink: '#ffffff', soft: '#d4d4d4', panel: 'rgba(255, 255, 255, 0.05)' },
  trade: { bgTop: '#0b0b0b', bgBottom: '#0a0a0a', accent: '#fed027', ink: '#ffffff', soft: '#d4d4d4', panel: 'rgba(238, 242, 248, 0.05)' }
});

export const CARD_TITLES = Object.freeze({
  hotel: {
    ko: '호텔 프런트 실전 체험 기록',
    mn: 'Зочид буудлын бодит ажлын тэмдэглэл',
    en: 'Hotel Front Desk Shift Record',
    vi: 'Nhật ký ca làm lễ tân khách sạn',
    zh: '酒店前台实景体验记录',
    uz: 'Mehmonxona amaliy tajriba yozuvi'
  },
  trade: {
    ko: '해외영업과 무역 실전 체험 기록',
    mn: 'Гадаад худалдааны бодит ажлын тэмдэглэл',
    en: 'Export Trade Shift Record',
    vi: 'Nhật ký ca làm xuất nhập khẩu',
    zh: '海外贸易实景体验记录',
    uz: 'Eksport savdo amaliy tajriba yozuvi'
  }
});

export const CARD_LABELS = Object.freeze({
  ko: { time: '소요 시간', footer: '실전 일터 체험 기록 | synk.im/path/vr/', assigned: '배정', approved: '승인' },
  mn: { time: 'Хугацаа', footer: 'Бодит ажлын туршлагын тэмдэглэл | synk.im/path/vr/', assigned: 'Өрөө', approved: 'Баталсан' },
  en: { time: 'Time', footer: 'Live workplace record | synk.im/path/vr/', assigned: 'Room', approved: 'Approved' },
  vi: { time: 'Thời gian', footer: 'Nhật ký trải nghiệm nơi làm việc | synk.im/path/vr/', assigned: 'Phòng', approved: 'Đã duyệt' },
  zh: { time: '用时', footer: '实景职场体验记录 | synk.im/path/vr/', assigned: '分配', approved: '批准' },
  uz: { time: 'Vaqt', footer: 'Amaliy ish tajribasi yozuvi | synk.im/path/vr/', assigned: 'Xona', approved: 'Tasdiqlandi' }
});

const FILE_PREFIX = Object.freeze({ hotel: 'synk-path-hotel', trade: 'synk-path-trade' });
const FONT = '"SUIT", "InterTight", "Apple SD Gothic Neo", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
const LATIN = '"InterTight", "SUIT", "Noto Sans SC", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';

/** YYYY.MM.DD in local time. */
export function formatCardDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** synk-path-hotel-YYYYMMDD.png (or trade). */
export function recordFilename(job, dateText) {
  const prefix = FILE_PREFIX[job] || FILE_PREFIX.hotel;
  const digits = String(dateText || formatCardDate()).replace(/\D/g, '').slice(0, 8);
  return `${prefix}-${digits}.png`;
}

/** Cut a line to max characters with an ellipsis. */
export function ellipsize(text, max = SAID_MAX) {
  const chars = [...String(text || '').trim()];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

const UPGRADE = Object.freeze({ ko: '업그레이드', mn: 'дэвшүүлсэн', en: 'upgrade', vi: 'nâng hạng', zh: '升级', uz: 'yuqori toifa' });

/** The pure card content builder for one workplace. tr and personName come from its i18n_hints.mjs. */
export function defineJobRecordCard({ tr, personName }) {
  // "802호 업그레이드" or "승인 EX-1204 확정" into the chosen language.
  function resultText(lang, item) {
    const L = CARD_LABELS[lang];
    const room = /^(\d+)호( 업그레이드)?$/.exec(item.room || '');
    if (room) {
      const up = room[2] ? ` ${UPGRADE[lang]}` : '';
      if (lang === 'ko') return `${L.assigned} ${room[1]}호${up}`;
      if (lang === 'mn') return `${room[1]} тоот өрөө${up}`;
      if (lang === 'zh') return `${L.assigned} ${room[1]}号房${up}`;
      if (lang === 'uz') return `${room[1]}-xona${up}`;
      return `${L.assigned} ${room[1]}${up}`;
    }
    const order = /^승인 (\S+)(?: (.+))?$/.exec(item.order || '');
    if (order) return [`${L.approved} ${order[1]}`, order[2] ? tr(lang, order[2]) : ''].filter(Boolean).join(' ');
    return '';
  }

  /**
   * Pure card content. debriefView is the closing card view of the app (guests for the hotel,
   * cases for trade); each item may also carry its id for the translated name.
   */
  function buildRecordCardModel({ job = 'hotel', debriefView, lang = 'ko', dateText } = {}) {
    const code = normalizeLang(lang);
    const kind = CARD_THEMES[job] ? job : 'hotel';
    const view = debriefView || {};
    const L = CARD_LABELS[code];
    const date = dateText || formatCardDate();
    const items = (view.guests || view.cases || []).slice(0, 3).map((g) => {
      const spoken = (g.spoken || []).filter(Boolean);
      const said = spoken.length ? spoken[0] : '';
      const method = g.method ? tr(code, g.method) : '';
      return {
        name: g.id ? personName(code, g.id, g.name) : g.name || '',
        reaction: tr(code, g.reaction || ''),
        result: resultText(code, g),
        said: said ? ellipsize(`“${said}”`, SAID_MAX + 2) : method,
        saidIsKorean: Boolean(said)
      };
    });
    const time = view.total ? `${L.time} ${durationText(code, view.total)}` : '';
    return {
      job: kind,
      lang: code,
      width: CARD_W,
      height: CARD_H,
      theme: CARD_THEMES[kind],
      pill: 'SYNK PATH',
      title: CARD_TITLES[kind][code],
      date,
      meta: [date, view.modeLabel ? tr(code, view.modeLabel) : '', time].filter(Boolean),
      badges: (view.badges || []).map((b) => tr(code, b)),
      items,
      footer: [L.footer, common(code, 'notice')],
      filename: recordFilename(kind, date)
    };
  }

  return { buildRecordCardModel };
}

/** Every visible line of a model, for checks. */
export function modelText(model) {
  return [
    model.pill, model.title, ...model.meta, ...model.badges,
    ...model.items.flatMap((i) => [i.name, i.reaction, i.result, i.said]),
    ...model.footer
  ].filter(Boolean);
}

/** Break text into at most maxLines lines that fit maxWidth; the last one ends with an ellipsis if cut. */
export function wrapLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  const pushWord = (w) => {
    if (fits(w)) return [w];
    // A word wider than the line (long Korean run): break by characters.
    const parts = [];
    let cur = '';
    for (const ch of [...w]) {
      if (cur && !fits(cur + ch)) { parts.push(cur); cur = ch; } else cur += ch;
    }
    if (cur) parts.push(cur);
    return parts;
  };
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (fits(test)) { line = test; continue; }
    if (line) lines.push(line);
    const parts = pushWord(word);
    line = parts.pop() || '';
    lines.push(...parts);
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && !fits(`${last}…`)) last = [...last].slice(0, -1).join('');
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/** Draw the card on a new 1080 x 1350 canvas. Every line is drawn with a max width. */
export function renderRecordCardCanvas(model, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  const t = model.theme;
  const PAD = 88;
  const INNER = CARD_W - PAD * 2;

  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, t.bgTop);
  bg.addColorStop(1, t.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = t.accent;
  ctx.lineWidth = 3;
  roundRect(ctx, 32, 32, CARD_W - 64, CARD_H - 64, 36);
  ctx.stroke();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // SYNK PATH pill.
  ctx.font = `800 26px ${LATIN}`;
  const pillW = Math.min(INNER, ctx.measureText(model.pill).width + 48);
  roundRect(ctx, PAD, 84, pillW, 50, 25);
  ctx.fillStyle = t.accent;
  ctx.fill();
  ctx.fillStyle = t.bgTop;
  ctx.fillText(model.pill, PAD + 24, 118, pillW - 48);

  // Title.
  let y = 210;
  ctx.fillStyle = t.ink;
  ctx.font = `800 54px ${FONT}`;
  for (const line of wrapLines(ctx, model.title, INNER, 2)) {
    ctx.fillText(line, PAD, y, INNER);
    y += 66;
  }

  // Date, work mode and time.
  ctx.fillStyle = t.soft;
  ctx.font = `600 28px ${FONT}`;
  ctx.fillText(model.meta.join('   |   '), PAD, y + 4, INNER);
  y += 56;

  // Earned badges as pills.
  ctx.font = `700 25px ${FONT}`;
  let x = PAD;
  let rows = 1;
  for (const label of model.badges) {
    const w = Math.min(INNER, ctx.measureText(label).width + 40);
    if (x > PAD && x + w > PAD + INNER) {
      if (rows === 2) break;
      rows += 1;
      x = PAD;
      y += 60;
    }
    roundRect(ctx, x, y, w, 46, 23);
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = t.accent;
    ctx.fillText(label, x + 20, y + 32, w - 40);
    x += w + 12;
  }
  if (model.badges.length) y += 76;

  // Three short case cards.
  const footerTop = CARD_H - 170;
  const gap = 20;
  const count = Math.max(1, model.items.length);
  const cardH = Math.min(220, (footerTop - y - gap * (count - 1)) / count);
  for (const item of model.items) {
    roundRect(ctx, PAD, y, INNER, cardH, 22);
    ctx.fillStyle = t.panel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const cx = PAD + 32;
    const cw = INNER - 64;
    let ly = y + 50;
    ctx.fillStyle = t.ink;
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText(item.name, cx, ly, cw);
    ly += 42;
    ctx.fillStyle = t.accent;
    ctx.font = `700 25px ${FONT}`;
    ctx.fillText([item.reaction, item.result].filter(Boolean).join('   |   '), cx, ly, cw);
    ly += 44;
    ctx.fillStyle = item.saidIsKorean ? t.ink : t.soft;
    ctx.font = `500 26px ${FONT}`;
    const lines = wrapLines(ctx, item.said, cw, cardH >= 200 ? 2 : 1);
    for (const line of lines) {
      ctx.fillText(line, cx, ly, cw);
      ly += 36;
    }
    y += cardH + gap;
  }

  // Footer.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, footerTop + 34);
  ctx.lineTo(PAD + INNER, footerTop + 34);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = t.accent;
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(model.footer[0], CARD_W / 2, footerTop + 84, INNER);
  ctx.fillStyle = t.soft;
  ctx.font = `500 23px ${FONT}`;
  ctx.fillText(model.footer[1], CARD_W / 2, footerTop + 122, INNER);
  ctx.textAlign = 'left';
  return canvas;
}

/** Wait for fonts, draw the card and download it as a PNG file. */
export async function downloadRecordCard(model, filename = model.filename, { doc = globalThis.document, urlApi = globalThis.URL } = {}) {
  try {
    await doc.fonts?.ready;
  } catch {
    // Draw with whatever fonts are ready.
  }
  const canvas = renderRecordCardCanvas(model, doc);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { ok: false };
  const url = urlApi.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => urlApi.revokeObjectURL(url), 1500);
  return { ok: true, filename };
}

/** Mobile native file share via Web Share API, falling back to download + clipboard copy. */
export async function shareRecordCard(model, shareUrl = '', { doc = globalThis.document, nav = globalThis.navigator, urlApi = globalThis.URL } = {}) {
  try { await doc.fonts?.ready; } catch {}
  const canvas = renderRecordCardCanvas(model, doc);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { ok: false, mode: 'error' };
  if (typeof File === 'function' && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      const file = new File([blob], model.filename, { type: 'image/png' });
      const payload = { files: [file], title: model.title, text: model.headline };
      if (shareUrl) payload.url = shareUrl;
      const shareData = nav.canShare(payload)
        ? payload
        : nav.canShare({ files: [file] })
          ? { files: [file] }
          : null;
      if (shareData) {
        await nav.share(shareData);
        return { ok: true, mode: 'file-share' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, mode: 'cancelled' };
    }
  }
  if (urlApi?.createObjectURL) {
    const url = urlApi.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = model.filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => urlApi.revokeObjectURL(url), 1500);
  }
  let copied = false;
  if (shareUrl && nav?.clipboard?.writeText) {
    try { await nav.clipboard.writeText(shareUrl); copied = true; } catch { copied = false; }
  }
  return { ok: true, mode: copied ? 'download-and-copy' : 'download-only' };
}
