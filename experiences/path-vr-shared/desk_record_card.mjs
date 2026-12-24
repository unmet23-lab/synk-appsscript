// "My live shift record" card for the five desks with a hint language: one 1080 x 1350 PNG the visitor keeps.
// Each workplace passes its title, file name and accent tones from its src/record_card.mjs.
// recordCardSpec() is pure (testable in Node); drawRecordCard() only uses plain 2D canvas calls;
// saveRecordCard() draws on a fresh canvas and downloads it. Nothing leaves the device.
import { hintUi, normalizeLang } from './hint_lang.mjs?v=1';

export const RECORD_W = 1080;
export const RECORD_H = 1350;

const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";
const LATIN = "InterTight, SUIT, 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** 2026년 12월 7일 */
export function recordDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function cardFileName(prefix, date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${prefix}-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.png`;
}

function seconds(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}분 ${s}초` : `${s}초`;
}

/** Shorten a spoken line for the card, keeping whole words where it can. */
export function clipLine(text, max = 46) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}…`;
}

/** Every visible string on the card, for checks. */
export function recordCardTexts(spec) {
  return [
    spec.brand, spec.kicker, spec.title, spec.subtitle, spec.headline, spec.meta,
    ...spec.cases.flatMap((c) => [c.name, c.reaction, c.order, c.extra, c.said]),
    ...spec.badges, spec.langLine, spec.notice
  ].filter(Boolean);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fitFont(g, text, weight, start, min, family, maxW) {
  let px = start;
  for (; px > min; px -= 1) {
    g.font = `${weight} ${px}px ${family}`;
    if (g.measureText(text).width <= maxW) break;
  }
  g.font = `${weight} ${px}px ${family}`;
  return px;
}

/** Hand the PNG to the browser as a download. */
function downloadBlob(blob, fileName, { doc, url }) {
  const href = url.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = href;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => url.revokeObjectURL(href), 4000);
}

/** The phone's share sheet: 'shared', 'cancelled' by the visitor, or null when it is not available. */
async function shareFile(blob, spec, shareUrl, nav) {
  if (typeof File !== 'function' || !nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return null;
  try {
    const file = new File([blob], spec.fileName, { type: 'image/png' });
    const payload = { files: [file], title: spec.title, text: spec.headline };
    if (shareUrl) payload.url = shareUrl;
    const shareData = nav.canShare(payload)
      ? payload
      : nav.canShare({ files: [file] })
        ? { files: [file] }
        : null;
    if (!shareData) return null;
    await nav.share(shareData);
    return 'shared';
  } catch (err) {
    return err && err.name === 'AbortError' ? 'cancelled' : null;
  }
}

/**
 * Build one workplace's record card.
 *  filePrefix: download name before the date; colors: tones that differ from the shared black and yellow;
 *  accent, glow, chip, rule: the r, g, b of the soft light and its strength behind the card, badges and footer.
 */
export function defineRecordCard({ filePrefix, title, subtitle, completeTitle, colors: tones, accent = '255, 255, 255', glow = 0.18, chip = 0.15, rule = 0.22 }) {
  const colors = Object.freeze({
    bgTop: '#0a0a0a',
    bgBottom: '#0b0b0b',
    panel: 'rgba(11, 11, 11, 0.90)',
    ink: '#ffffff',
    soft: '#d4d4d4',
    gold: '#fed027',
    mint: '#ffffff',
    line: 'rgba(255, 255, 255, 0.44)',
    caseLine: 'rgba(255, 255, 255, 0.28)',
    ...tones
  });
  const recordFileName = (date) => cardFileName(filePrefix, date);

  /** Everything the card says, from state.buildDebrief(). No ranking words: reactions, charts, time, own words. */
  function recordCardSpec(debrief, { pilot = {}, lang = 'ko', date = new Date() } = {}) {
    const methodVoice = pilot.complete?.methodVoice || '직접 음성 안내';
    const methodHand = pilot.complete?.methodHand || '안내 카드 직접 전달';
    const total = seconds(debrief?.totalSec);
    const ui = hintUi(lang);
    const cases = (debrief?.cases || []).map((c) => {
      const said = c.spokenLines?.length ? c.spokenLines[c.spokenLines.length - 1] : '';
      return {
        id: c.id,
        name: c.name || '',
        reaction: c.reaction || '',
        order: c.order ? `확정 ${c.order}${c.orderStatus ? `  ${c.orderStatus}` : ''}` : '',
        extra: [
          c.perks?.length ? c.perks.join(', ') : '',
          c.elapsedSec === null || c.elapsedSec === undefined ? '' : `소요 ${seconds(c.elapsedSec)}`,
          c.method === 'voice' ? methodVoice : c.method === 'hand' ? methodHand : ''
        ].filter(Boolean).join('  |  '),
        said: said ? `“${clipLine(said)}”` : ''
      };
    });
    return {
      width: RECORD_W,
      height: RECORD_H,
      fileName: recordFileName(date),
      brand: 'SYNK PATH',
      kicker: '내 실전 체험 기록',
      title,
      subtitle,
      headline: debrief?.title || pilot.complete?.title || completeTitle,
      meta: [debrief?.modeLabel || '', total ? `근무 시간 ${total}` : '', recordDate(date)].filter(Boolean).join('  |  '),
      cases,
      badges: (debrief?.badges || []).map((b) => b.label).filter(Boolean),
      langLine: ui ? ui.record : '',
      lang: normalizeLang(lang),
      notice: pilot.complete?.notice || pilot.notice || '체험 시안 | 2027년 2월 정식 출시 예정'
    };
  }

  /** Paint the card on a 2D context that is RECORD_W x RECORD_H. */
  function drawRecordCard(g, spec) {
    const C = colors;
    const W = spec.width;
    const H = spec.height;
    const L = 88;
    const innerW = W - L * 2;

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, C.bgTop);
    bg.addColorStop(1, C.bgBottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // Faint glow in the upper right.
    const light = g.createRadialGradient(W * 0.82, H * 0.08, 20, W * 0.82, H * 0.08, W * 0.7);
    light.addColorStop(0, `rgba(${accent}, ${glow})`);
    light.addColorStop(1, `rgba(${accent}, 0)`);
    g.fillStyle = light;
    g.fillRect(0, 0, W, H);

    roundRect(g, 40, 40, W - 80, H - 80, 40);
    g.strokeStyle = C.line;
    g.lineWidth = 2;
    g.stroke();

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';

    // Brand pill.
    g.font = `700 24px ${LATIN}`;
    const bw = g.measureText(spec.brand).width + 44;
    roundRect(g, L, 96, bw, 46, 23);
    g.strokeStyle = C.gold;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = C.gold;
    g.fillText(spec.brand, L + 22, 127);

    g.fillStyle = C.mint;
    g.font = `700 28px ${FONT}`;
    g.fillText(spec.kicker, L + bw + 24, 129);

    g.fillStyle = C.ink;
    fitFont(g, spec.title, 800, 76, 48, FONT, innerW);
    g.fillText(spec.title, L, 244);

    g.fillStyle = C.soft;
    fitFont(g, spec.subtitle, 600, 32, 22, FONT, innerW);
    g.fillText(spec.subtitle, L, 296);

    g.fillStyle = C.gold;
    fitFont(g, spec.headline, 700, 34, 24, FONT, innerW);
    g.fillText(spec.headline, L, 360);

    g.fillStyle = C.faint;
    fitFont(g, spec.meta, 500, 26, 18, FONT, innerW);
    g.fillText(spec.meta, L, 404);

    // Three patient rows.
    let y = 440;
    const rowH = 206;
    for (const c of spec.cases.slice(0, 3)) {
      roundRect(g, L - 16, y, innerW + 32, rowH - 18, 24);
      g.fillStyle = C.panel;
      g.fill();
      g.strokeStyle = C.caseLine;
      g.lineWidth = 2;
      g.stroke();
      const x = L + 14;
      const w = innerW - 28;
      g.fillStyle = C.ink;
      g.font = `800 36px ${FONT}`;
      g.fillText(c.name, x, y + 54);
      if (c.reaction) {
        g.textAlign = 'right';
        g.fillStyle = C.mint;
        fitFont(g, c.reaction, 700, 26, 18, FONT, w * 0.55);
        g.fillText(c.reaction, x + w, y + 52);
        g.textAlign = 'left';
      }
      g.fillStyle = C.gold;
      fitFont(g, c.order || '', 700, 27, 18, FONT, w);
      if (c.order) g.fillText(c.order, x, y + 98);
      g.fillStyle = C.soft;
      fitFont(g, c.extra || '', 500, 24, 16, FONT, w);
      if (c.extra) g.fillText(c.extra, x, y + 136);
      if (c.said) {
        g.fillStyle = C.ink;
        fitFont(g, c.said, 500, 25, 16, FONT, w);
        g.fillText(c.said, x, y + 172);
      }
      y += rowH;
    }

    // Badges as champagne chips, wrapping onto a second row when needed.
    let bx = L;
    let by = y + 18;
    g.font = `800 26px ${FONT}`;
    for (const label of spec.badges) {
      const cw = g.measureText(label).width + 44;
      if (bx + cw > L + innerW) {
        bx = L;
        by += 62;
      }
      roundRect(g, bx, by, cw, 50, 25);
      g.fillStyle = `rgba(${accent}, ${chip})`;
      g.fill();
      g.strokeStyle = C.gold;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = C.gold;
      g.fillText(label, bx + 22, by + 35);
      bx += cw + 14;
    }

    if (spec.langLine) {
      g.fillStyle = C.mint;
      fitFont(g, spec.langLine, 600, 26, 18, FONT, innerW);
      g.fillText(spec.langLine, L, H - 132);
    }

    g.strokeStyle = `rgba(${accent}, ${rule})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(L, H - 108);
    g.lineTo(W - L, H - 108);
    g.stroke();
    g.fillStyle = C.faint;
    g.textAlign = 'center';
    g.font = `500 24px ${FONT}`;
    g.fillText(spec.notice, W / 2, H - 70);
    g.textAlign = 'left';
  }

  async function renderRecordCardBlob(spec, { doc = globalThis.document } = {}) {
    if (!doc?.createElement) return null;
    try {
      if (doc.fonts?.ready) await doc.fonts.ready;
      const canvas = doc.createElement('canvas');
      canvas.width = spec.width;
      canvas.height = spec.height;
      const g = canvas.getContext('2d');
      if (!g) return null;
      drawRecordCard(g, spec);
      return await new Promise((resolve) => {
        try { canvas.toBlob((b) => resolve(b), 'image/png'); } catch { resolve(null); }
      });
    } catch {
      return null;
    }
  }

  /** Draw the card on a fresh canvas and download it as a PNG. Resolves true when the file was handed over. */
  async function saveRecordCard(spec, { doc = globalThis.document, url = globalThis.URL } = {}) {
    try {
      const blob = await renderRecordCardBlob(spec, { doc });
      if (!blob || !url?.createObjectURL) return false;
      downloadBlob(blob, spec.fileName, { doc, url });
      return true;
    } catch {
      return false;
    }
  }

  /** Share the card, or download it and copy the link where sharing files is not available. */
  async function shareRecordCard(spec, { shareUrl = '', doc = globalThis.document, nav = globalThis.navigator, url = globalThis.URL } = {}) {
    try {
      const blob = await renderRecordCardBlob(spec, { doc });
      if (!blob) return { ok: false, mode: 'error' };
      const shared = await shareFile(blob, spec, shareUrl, nav);
      if (shared === 'shared') return { ok: true, mode: 'file-share' };
      if (shared === 'cancelled') return { ok: false, mode: 'cancelled' };
      if (url?.createObjectURL) downloadBlob(blob, spec.fileName, { doc, url });
      let copied = false;
      if (shareUrl && nav?.clipboard?.writeText) {
        try { await nav.clipboard.writeText(shareUrl); copied = true; } catch { copied = false; }
      }
      return { ok: true, mode: copied ? 'download-and-copy' : 'download-only' };
    } catch {
      return { ok: false, mode: 'error' };
    }
  }

  return { RECORD_COLORS: colors, recordFileName, recordCardSpec, drawRecordCard, renderRecordCardBlob, saveRecordCard, shareRecordCard };
}
