// 성적표 카드(1080x1350 세로 PNG)와 링크 미리 보기 그림(1200x630 PNG)을 브라우저 안에서만 그린다. 서버로 보내는 것은 없다.
// 이름 · 기기 · 날짜처럼 사람을 알아볼 수 있는 것은 싣지 않는다. 시험 이름, 영역 점수, 스스로 매긴 쓰기, 가장 많이 놓친 능력만 싣는다.
// 배치(layoutCard · layoutOg)는 글자 폭을 재는 함수만 받아 칠할 목록을 돌려주는 순수 함수라서 시험에서 세 말의 넘침을 잰다.
// 칠하기(drawCard · drawOg)는 글꼴과 로고를 다 받은 뒤에 캔버스 2D로만 그린다(CSP: 인라인 style · 바깥 주소 없음).
// 글꼴 값 { family, weight, size, spacing }의 spacing은 자간(글자 크기에 곱하는 비율)이다. 재는 쪽과 칠하는 쪽이 같은 값을 쓴다.
import { t } from './copy.mjs';

export const CARD = { width: 1080, height: 1350 };
export const OG = { width: 1200, height: 630 };
const LOGO = { src: 'brand/synk-master-white.svg', ratio: 538.61 / 133.74 };
const COLOR = { bg: '#0b0b0b', ink: '#ffffff', soft: '#a8a8a8', faint: '#555555', hair: 'rgba(255, 255, 255, 0.18)', key: '#fed027', keyInk: '#0b0b0b' };
const KO = '"SUIT", "Inter Tight", sans-serif';
const LATIN = '"Inter Tight", "SUIT", sans-serif';
const EXAM_NAMES = { 'topik-i': 'TOPIK I', 'topik-ii': 'TOPIK II' };
const SITE = 'synk.im';

const familyOf = lang => (lang === 'ko' ? KO : LATIN);
const font = (family, weight, size, spacing = 0) => ({ family, weight, size, spacing });
export const fontCss = f => `${f.weight} ${f.size}px ${f.family}`;

/** 결과 화면이 넘기는 값으로 카드에 쓸 글을 고른다. rows: [{ section, period, points, max } | { section, period, skipped: true }] */
export function cardModel(lang, { exam, rows, self = null, weakSkill = null }) {
  return {
    lang,
    title: t(lang, 'app.title'),
    exam: EXAM_NAMES[exam] || String(exam),
    rows: rows.map(row => ({
      label: `${t(lang, 'entry.period', { n: row.period })} ${t(lang, `section.${row.section}`)}`,
      ...(row.skipped ? { skipped: true } : { points: row.points, max: row.max }),
    })),
    self: self ? { label: t(lang, 'result.selfWriting'), note: t(lang, 'result.selfNote'), points: self.points, max: self.max } : null,
    weak: weakSkill ? { label: t(lang, 'result.weakest'), name: t(lang, `skill.${weakSkill}`) } : null,
    note: t(lang, 'app.notOfficial'),
  };
}

// 폭에 맞을 때까지 글자 크기를 줄인다(가장 작게 floor까지).
function fit(measure, text, f, maxWidth, floor) {
  let size = f.size;
  while (size > floor && measure(text, { ...f, size }) > maxWidth) size -= 2;
  return { ...f, size };
}

// 낱말 사이에서 줄을 나눈다. 한 낱말이 폭보다 길면 글자 단위로 자른다. lines를 넘으면 그 줄까지만 쓰고 끝에 …를 붙인다.
export function wrapText(measure, text, f, maxWidth, lines) {
  const out = [];
  let line = '';
  const push = word => {
    const next = line ? `${line} ${word}` : word;
    if (measure(next, f) <= maxWidth) { line = next; return; }
    if (line) out.push(line);
    line = '';
    if (measure(word, f) <= maxWidth) { line = word; return; }
    let part = '';
    for (const ch of word) {
      if (measure(part + ch, f) > maxWidth && part) { out.push(part); part = ''; }
      part += ch;
    }
    line = part;
  };
  for (const word of String(text).split(/\s+/).filter(Boolean)) push(word);
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  let last = kept[lines - 1];
  while (last && measure(`${last}…`, f) > maxWidth) last = last.slice(0, -1);
  kept[lines - 1] = `${last}…`;
  return kept;
}

/** 성적표 카드 배치: 칠할 것의 목록. measure(text, font)는 자간을 넣은 글자 폭(px)을 돌려준다. */
export function layoutCard(model, measure) {
  const W = CARD.width, H = CARD.height, PAD = 96, inner = W - PAD * 2;
  const text = familyOf(model.lang);
  const ops = [{ type: 'rect', x: 0, y: 0, w: W, h: H, color: COLOR.bg }];
  const say = (value, x, y, f, color, extra = {}) => ops.push({ type: 'text', text: value, x, y, font: f, color, ...extra });
  const logoH = 40;
  ops.push({ type: 'logo', x: PAD, y: PAD, w: Math.round(logoH * LOGO.ratio), h: logoH });
  say(SITE, W - PAD, PAD + 31, font(LATIN, 600, 26), COLOR.soft, { align: 'right' });

  // 제목: 가는 300 한 줄 아래에 시험 이름을 800으로 크게
  say(model.title, PAD, 300, fit(measure, model.title, font(text, 300, 48, -0.03), inner, 30), COLOR.ink);
  // 로마 숫자 I가 이어 붙어 보이지 않게 시험 이름은 점수 숫자보다 자간을 덜 좁힌다.
  const examFont = fit(measure, model.exam, font(LATIN, 800, 160, -0.03), inner, 96);
  say(model.exam, PAD - 5, 320 + Math.round(examFont.size * 0.82), examFont, COLOR.ink);

  // 영역 점수 줄: 이름은 왼쪽, 점수는 오른쪽 끝에 맞춘다. 줄 높이는 바닥 글 위까지 남는 자리를 나눠 정한다.
  let y = 520;
  ops.push({ type: 'line', x: PAD, y, w: inner, color: COLOR.ink, h: 2 });
  const count = model.rows.length + (model.self ? 1 : 0);
  const room = 646 - (model.weak ? 190 : 0);
  const ROW = Math.max(140, Math.min(210, Math.floor(room / Math.max(1, count))));
  const scoreRow = (label, sub, value, of, skipped) => {
    const numFont = font(LATIN, skipped ? 300 : 800, ROW >= 190 ? 150 : ROW >= 160 ? 132 : 112, -0.055);
    const ofFont = font(LATIN, 300, 44, -0.02);
    const numW = measure(value, numFont), ofW = of ? measure(of, ofFont) + 14 : 0;
    const right = W - PAD, labelMax = inner - numW - ofW - 32;
    const base = y + Math.round(ROW * 0.66);
    say(label, PAD, sub ? base - 26 : base, fit(measure, label, font(text, 600, 34, -0.02), labelMax, 22), skipped ? COLOR.faint : COLOR.soft, { maxWidth: labelMax });
    if (sub) say(sub, PAD, base + 14, fit(measure, sub, font(text, 400, 24, -0.01), labelMax, 16), COLOR.faint, { maxWidth: labelMax });
    say(value, right - ofW, base + 8, numFont, skipped ? COLOR.faint : COLOR.ink, { align: 'right' });
    if (of) say(of, right, base + 8, ofFont, COLOR.soft, { align: 'right' });
    y += ROW;
    ops.push({ type: 'line', x: PAD, y, w: inner, color: COLOR.hair, h: 1 });
  };
  for (const row of model.rows) scoreRow(row.label, null, row.skipped ? '–' : String(row.points), row.skipped ? null : `/ ${row.max}`, row.skipped);
  if (model.self) scoreRow(model.self.label, model.self.note, String(model.self.points), `/ ${model.self.max}`, false);

  // 가장 많이 놓친 능력: 노란 표 하나와 능력 이름
  if (model.weak) {
    const tagFont = fit(measure, model.weak.label, font(text, 700, 26), inner - 28, 18);
    const tagW = Math.min(measure(model.weak.label, tagFont) + 28, inner);
    const top = y + 40;
    ops.push({ type: 'rect', x: PAD, y: top, w: tagW, h: 44, color: COLOR.key });
    say(model.weak.label, PAD + 14, top + 31, tagFont, COLOR.keyInk, { maxWidth: inner - 28 });
    say(model.weak.name, PAD, top + 44 + 60, fit(measure, model.weak.name, font(text, 700, 48, -0.035), inner, 28), COLOR.ink);
  }

  // 바닥: 공식 문제가 아니라는 말(두 줄까지)
  const noteFont = font(text, 400, 24, -0.01);
  const lines = wrapText(measure, model.note, noteFont, inner, 2);
  const first = H - PAD - (lines.length - 1) * 36;
  ops.push({ type: 'line', x: PAD, y: first - 52, w: inner, color: COLOR.hair, h: 1 });
  lines.forEach((line, i) => say(line, PAD, first + i * 36, noteFont, COLOR.soft));
  return { width: W, height: H, ops };
}

/** 링크 미리 보기 그림(og:image) 배치. */
export function ogModel(lang) {
  return { lang, title: t(lang, 'app.title'), line: t(lang, 'entry.headline'), names: Object.values(EXAM_NAMES) };
}
export function layoutOg(model, measure) {
  const W = OG.width, H = OG.height, PAD = 72, inner = W - PAD * 2;
  const text = familyOf(model.lang);
  const ops = [{ type: 'rect', x: 0, y: 0, w: W, h: H, color: COLOR.bg }];
  const say = (value, x, y, f, color, extra = {}) => ops.push({ type: 'text', text: value, x, y, font: f, color, ...extra });
  const logoH = 34;
  ops.push({ type: 'logo', x: PAD, y: PAD, w: Math.round(logoH * LOGO.ratio), h: logoH });
  say(SITE, W - PAD, PAD + 26, font(LATIN, 600, 24), COLOR.soft, { align: 'right' });
  const lineFont = font(text, 300, 40, -0.03);
  const lines = wrapText(measure, model.line, lineFont, inner, 2);
  lines.forEach((line, i) => say(line, PAD, 250 + i * 52, lineFont, COLOR.soft));
  const titleFont = fit(measure, model.title, font(text, 700, 104, -0.05), inner, 56);
  say(model.title, PAD - 4, 250 + (lines.length - 1) * 52 + 128, titleFont, COLOR.ink);
  ops.push({ type: 'line', x: PAD, y: H - PAD - 46, w: inner, color: COLOR.hair, h: 1 });
  const nameFont = font(LATIN, 800, 30, -0.01);
  let x = PAD;
  for (const name of model.names) {
    say(name, x, H - PAD, nameFont, COLOR.ink);
    x += measure(name, nameFont) + 40;
  }
  return { width: W, height: H, ops };
}

// ── 칠하기(브라우저) ──
async function ready(lang) {
  const sample = lang === 'ko' ? '한국어 TOPIK 0123' : lang === 'mn' ? 'Монгол TOPIK 0123' : 'TOPIK 0123';
  const fonts = ['300', '400', '600', '700', '800'].flatMap(w => [`${w} 40px "Inter Tight"`, `${w} 40px "SUIT"`]);
  await Promise.all(fonts.map(f => document.fonts.load(f, sample)));
  const logo = new Image();
  logo.src = LOGO.src;
  await logo.decode();
  return logo;
}

function setFont(ctx, f) {
  ctx.font = fontCss(f);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${((f.spacing || 0) * f.size).toFixed(2)}px`;
}

function measurer(ctx) {
  return (value, f) => { setFont(ctx, f); return ctx.measureText(value).width; };
}

function paint(canvas, layout, logo) {
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  for (const op of layout.ops) {
    if (op.type === 'rect') { ctx.fillStyle = op.color; ctx.fillRect(op.x, op.y, op.w, op.h); }
    else if (op.type === 'line') { ctx.fillStyle = op.color; ctx.fillRect(op.x, op.y, op.w, op.h || 1); }
    else if (op.type === 'logo') ctx.drawImage(logo, op.x, op.y, op.w, op.h);
    else if (op.type === 'text') {
      setFont(ctx, op.font);
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align || 'left';
      if (op.maxWidth) ctx.fillText(op.text, op.x, op.y, op.maxWidth);
      else ctx.fillText(op.text, op.x, op.y);
    }
  }
}

export async function drawCard(canvas, model) {
  const logo = await ready(model.lang);
  paint(canvas, layoutCard(model, measurer(document.createElement('canvas').getContext('2d'))), logo);
  return canvas;
}

export async function drawOg(canvas, lang = 'ko') {
  const logo = await ready(lang);
  paint(canvas, layoutOg(ogModel(lang), measurer(document.createElement('canvas').getContext('2d'))), logo);
  return canvas;
}

/** 다 그린 카드를 PNG로 내준다. 휴대폰에서 파일 공유를 받는 브라우저면 공유 창(사진에 저장)을, 아니면 내려받기를 연다. */
export function saveCanvas(canvas, name, { share = false } = {}) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async blob => {
      if (!blob) { reject(new Error('PNG를 만들지 못했다')); return; }
      try {
        const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
        if (share && file && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          resolve('shared');
          return;
        }
      } catch (error) {
        if (error?.name === 'AbortError') { resolve('cancelled'); return; }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve('downloaded');
    }, 'image/png');
  });
}
