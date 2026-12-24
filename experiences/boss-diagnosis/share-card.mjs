/* 60초 진단 결과 카드(PNG). 이 브라우저의 Canvas 2D로만 그리고 서버로는 아무것도 보내지 않는다.
   카드에는 고른 값의 이름(업종, 핵심 병목, 예산 범위)과 추천 경로, 준비서 제목만 싣고
   이어받기 코드, 메일 주소 같은 개인 식별 값은 싣지 않는다.
   한국어와 영문 화면이 함께 쓰는 정본이다. 언어마다 다른 글, 주소, 흐름 값은 data.mjs에만 두고,
   고친 뒤 node experiences/boss-diagnosis/sync-en.mjs로 영문 폴더에 옮긴다. */
import { COPY, PATHS, QUESTIONS, CARD, DOC } from './data.mjs?v=5';

export const CARD_FILE_NAME = CARD.fileName;
export const CARD_LABEL = CARD.label;
export const CARD_URL = CARD.url;
/** 카드 요약표에 싣는 준비서 칸(이 셋만 싣는다) */
export const CARD_FACT_KEYS = [DOC.facts.role, DOC.facts.bottleneck, DOC.facts.budget];

/** 요약표 칸(폭 274px)에 맞춘 짧은 이름. 예산은 cardLabel이 있으면 그것을 쓰고, 없으면 준비서의 이름을 그대로 쓴다 */
const CARD_SHORT_KEYS = { [DOC.facts.budget]: 'budget' };
const cardLabelOf = (key, id) => QUESTIONS.find((q) => q.key === key)?.list.find((o) => o.id === id)?.cardLabel || '';

const cleanCardText = (s) => String(s ?? '').replace(/\s*\u00b7\s*/g, ', ').replace(/\s*[\u2014\u2013]\s*/g, ', ').trim();

/**
 * 진단 결과(recommendLadder)와 준비서(buildDeliverable) → 카드 모델. 순수 함수.
 * 고른 값의 이름 말고는 아무것도 옮기지 않는다(이어받기 상태, 코드, 자유 입력은 받지도 않는다).
 */
export function buildShareCardModel(result, deliverable) {
  if (!result || !PATHS[result.primary] || !PATHS[result.secondary] || !deliverable) return null;
  const facts = CARD_FACT_KEYS.map((key) => {
    const found = (deliverable.facts || []).find(([k]) => k === key);
    const short = CARD_SHORT_KEYS[key] ? cardLabelOf(CARD_SHORT_KEYS[key], result.pick?.[CARD_SHORT_KEYS[key]]) : '';
    return [key, cleanCardText(short || (found ? found[1] : ''))];
  });
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fileName: CARD_FILE_NAME,
    label: CARD_LABEL,
    title: cleanCardText(PATHS[result.primary].short),
    subtitle: cleanCardText(`${COPY.secondPrefix}${CARD.secondSep}${PATHS[result.secondary].short}`),
    facts,
    docLabel: cleanCardText(COPY.deliverableTitle),
    docTitle: cleanCardText(deliverable.title || ''),
    url: CARD_URL,
    note: cleanCardText(COPY.h1),
  };
}

/** 본문: 큰 제목(1순위 경로), 부제(2순위), 3칸 요약표, 준비서 제목(CARD.docLines줄까지) */
function bodyOps(ops, model, measureAt) {
  const inner = CARD_WIDTH - CARD_PAD * 2;
  let y = 226;
  const title = fitText(model.title, { width: inner, sizes: [84, 76, 68, 60], maxLines: 2, weight: 700 }, measureAt);
  y = textOps(ops, title, { x: CARD_PAD, y, color: CARD_COLORS.ink, lineHeight: 1.2 });
  const sub = fitText(model.subtitle, { width: inner, sizes: [40, 36, 32], maxLines: 2, weight: 500 }, measureAt);
  y = textOps(ops, sub, { x: CARD_PAD, y: y + 24, color: CARD_COLORS.muted, lineHeight: 1.35 });
  // 3칸 요약표: 위아래 1px 선과 칸 사이 1px 세로선
  const tableTop = y + 56;
  const gap = 32;
  const col = Math.floor((inner - gap * 2) / 3);
  rule(ops, tableTop, CARD_COLORS.hair);
  let tableBottom = tableTop;
  model.facts.forEach(([key, value], i) => {
    const x = CARD_PAD + i * (col + gap);
    const k = fitText(key, { width: col, sizes: [24, 22], maxLines: 1 }, measureAt);
    const ky = textOps(ops, k, { x, y: tableTop + 24, color: CARD_COLORS.muted, lineHeight: 1.3 });
    const v = fitText(value, { width: col, sizes: [32, 28, 26], maxLines: 3, weight: 700 }, measureAt);
    tableBottom = Math.max(tableBottom, textOps(ops, v, { x, y: ky + 10, color: CARD_COLORS.ink, lineHeight: 1.3 }));
    if (i) ops.push({ kind: 'rect', x: x - gap / 2, y: tableTop + 24, w: 1, h: 0, color: CARD_COLORS.hair, grow: true });
  });
  tableBottom += 24;
  for (const op of ops) if (op.grow) { op.h = tableBottom - 24 - op.y; delete op.grow; }
  rule(ops, tableBottom, CARD_COLORS.hair);
  const dl = fitText(model.docLabel, { width: inner, sizes: [24, 22], maxLines: 1 }, measureAt);
  const dy = textOps(ops, dl, { x: CARD_PAD, y: tableBottom + 48, color: CARD_COLORS.muted, lineHeight: 1.3 });
  const doc = fitText(model.docTitle, { width: inner, sizes: [30, 28, 26, 24], maxLines: CARD.docLines, weight: 500 }, measureAt);
  return textOps(ops, doc, { x: CARD_PAD, y: dy + 10, color: CARD_COLORS.ink, lineHeight: 1.3 });
}

/* 공통: 1080 x 1350 흑 바탕 카드. 줄바꿈과 배치는 순수 함수, 그리기와 저장만 브라우저에 기댄다 */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
export const CARD_PAD = 96;
export const CARD_COLORS = Object.freeze({
  bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)',
});
export const CARD_FONT_FAMILY = 'SUIT, "Inter Tight", sans-serif';
const ELLIPSIS = '…';

export const cardFont = (size, weight = 400) => `${weight} ${size}px ${CARD_FONT_FAMILY}`;

/** 한 낱말이 칸보다 길면 글자 단위로 나눈다(서로게이트 쌍은 가르지 않는다) */
function splitLong(word, maxWidth, measure) {
  const out = [];
  let line = '';
  for (const ch of Array.from(word)) {
    if (line && measure(line + ch) > maxWidth) { out.push(line); line = ch; } else line += ch;
  }
  if (line) out.push(line);
  return out;
}

/**
 * measure(글) → 너비로 줄을 나눈다. 띄어쓰기에서 먼저 나누고(한글 낱말을 가운데서 자르지 않는다),
 * 한 낱말이 칸보다 길 때만 글자 단위로 나눈다. 줄바꿈 문자는 그대로 새 줄이다.
 */
export function wrapText(text, maxWidth, measure) {
  const lines = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(' ').filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxWidth) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      if (measure(word) <= maxWidth) { line = word; continue; }
      const parts = splitLong(word, maxWidth, measure);
      line = parts.pop() || '';
      lines.push(...parts);
    }
    lines.push(line);
  }
  return lines;
}

/**
 * 글자 크기 후보(sizes) 가운데 maxLines 안에 드는 가장 큰 크기를 고른다. 가장 작은 크기로도 넘치면
 * 마지막 줄 끝을 말줄임표로 줄여 maxLines에 맞춘다(캔버스 밖으로 넘치지 않는다).
 * measureAt(font, 글) → 너비
 */
export function fitText(text, { width, sizes, maxLines, weight = 400 }, measureAt) {
  for (const size of sizes) {
    const font = cardFont(size, weight);
    const lines = wrapText(text, width, (s) => measureAt(font, s));
    if (lines.length <= maxLines) return { size, weight, font, lines };
  }
  const size = sizes[sizes.length - 1];
  const font = cardFont(size, weight);
  const measure = (s) => measureAt(font, s);
  const lines = wrapText(text, width, measure).slice(0, maxLines);
  let last = Array.from(lines[maxLines - 1] || '');
  while (last.length && measure(last.join('') + ELLIPSIS) > width) last.pop();
  lines[maxLines - 1] = last.join('').trimEnd() + ELLIPSIS;
  return { size, weight, font, lines };
}

/** 글 덩이 하나를 그리기 명령으로 옮기고 아래 끝 y를 돌려준다 */
function textOps(ops, fit, { x, y, color, lineHeight = 1.3, align = 'left', width }) {
  const step = Math.round(fit.size * lineHeight);
  fit.lines.forEach((line, i) => {
    ops.push({ kind: 'text', text: line, x: align === 'center' ? x + width / 2 : align === 'right' ? x + width : x, y: y + i * step,
      font: fit.font, size: fit.size, color, align, box: { x, width, height: step } });
  });
  return y + fit.lines.length * step;
}

const rule = (ops, y, color, x = CARD_PAD, width = CARD_WIDTH - CARD_PAD * 2) => ops.push({ kind: 'rect', x, y, w: width, h: 1, color });

/** 위 라벨과 금색 1px 선, 아래 1px 구분선과 공식 주소, 설명 한 줄(세 카드 공통 틀) */
function frameOps(ops, model, measureAt) {
  const inner = CARD_WIDTH - CARD_PAD * 2;
  const label = fitText(model.label, { width: inner, sizes: [32, 28, 24], maxLines: 1, weight: 700 }, measureAt);
  textOps(ops, label, { x: CARD_PAD, y: CARD_PAD, color: CARD_COLORS.gold, lineHeight: 1.3 });
  rule(ops, 170, CARD_COLORS.gold);
  rule(ops, FOOTER_TOP, CARD_COLORS.hair);
  const url = fitText(model.url, { width: inner, sizes: [36, 32, 28], maxLines: 1, weight: 700 }, measureAt);
  textOps(ops, url, { x: CARD_PAD, y: FOOTER_TOP + 32, color: CARD_COLORS.ink, lineHeight: 1.25 });
  const note = fitText(model.note, { width: inner, sizes: [26, 24, 22], maxLines: 1 }, measureAt);
  textOps(ops, note, { x: CARD_PAD, y: FOOTER_TOP + 86, color: CARD_COLORS.muted, lineHeight: 1.3 });
}

/** 본문이 쓸 수 있는 가장 아래 y(아래 구분선 위 여백) */
export const FOOTER_TOP = 1130;
export const CONTENT_BOTTOM = FOOTER_TOP - 24;

/** 모델 → 그리기 명령(배경, 선, 글). measureAt(font, 글) → 너비. 순수 함수라 Node 시험에서 넘침을 잰다 */
export function layoutShareCard(model, measureAt) {
  const ops = [{ kind: 'rect', x: 0, y: 0, w: CARD_WIDTH, h: CARD_HEIGHT, color: CARD_COLORS.bg }];
  frameOps(ops, model, measureAt);
  const bottom = bodyOps(ops, model, measureAt);
  return { ops, bottom };
}

/* 브라우저: 그리기, 저장, 공유 */

/** 카드에 쓰는 글꼴을 내려받은 뒤에 그린다(대체 글꼴로 흐릿하게 그려지지 않게) */
async function fontsReady(doc, model) {
  const fonts = doc?.fonts;
  if (!fonts) return;
  const sample = JSON.stringify(model);
  try {
    await Promise.all([400, 500, 700, 800].map((w) => fonts.load(cardFont(40, w), sample)));
  } catch { /* 글꼴을 못 받아도 그릴 수는 있다 */ }
  try { await fonts.ready; } catch { /* 같은 까닭 */ }
}

/** 캔버스에 카드를 그린다. 그림자, 그라데이션 없이 단색 사각형과 글만 쓴다 */
export async function renderShareCardCanvas(model, canvas, { doc = canvas?.ownerDocument } = {}) {
  await fontsReady(doc, model);
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d');
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.textBaseline = 'top';
  const measureAt = (font, s) => { ctx.font = font; return ctx.measureText(s).width; };
  const { ops } = layoutShareCard(model, measureAt);
  for (const op of ops) {
    if (op.kind === 'rect') { ctx.fillStyle = op.color; ctx.fillRect(op.x, op.y, op.w, op.h); continue; }
    if (op.kind === 'box') {
      ctx.strokeStyle = op.color; ctx.lineWidth = 1; ctx.strokeRect(op.x + 0.5, op.y + 0.5, op.w - 1, op.h - 1);
      continue;
    }
    ctx.font = op.font;
    ctx.fillStyle = op.color;
    ctx.textAlign = op.align;
    ctx.fillText(op.text, op.x, op.y);
  }
  return canvas;
}

/** 휴대폰, 태블릿만 공유 시트를 먼저 연다. 데스크톱은 바로 내려받는다 */
export function isMobileDevice(nav) {
  if (!nav) return false;
  if (nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean' && nav.userAgentData.mobile) return true;
  const ua = String(nav.userAgent || '');
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && Number(nav.maxTouchPoints) > 1);
}

const toBlob = (canvas) => new Promise((resolve) => {
  try { canvas.toBlob((b) => resolve(b || null), 'image/png'); } catch { resolve(null); }
});

/**
 * 그린 카드를 PNG로 넘긴다. 휴대폰에서 파일 공유가 되면 공유 시트, 아니면 a[download]로 바로 내려받는다.
 * 돌려주는 값: 'shared' | 'saved' | 'cancelled'(공유 시트를 닫음) | 'failed'. 서버로는 아무것도 보내지 않는다.
 */
export async function downloadShareCard(model, { doc, nav, win } = {}) {
  try {
    const canvas = await renderShareCardCanvas(model, doc.createElement('canvas'), { doc });
    const blob = await toBlob(canvas);
    if (!blob) return 'failed';
    if (isMobileDevice(nav) && typeof nav.share === 'function' && typeof nav.canShare === 'function' && typeof File === 'function') {
      const file = new File([blob], model.fileName, { type: 'image/png' });
      let can = false;
      try { can = nav.canShare({ files: [file] }); } catch { can = false; }
      if (can) {
        try { await nav.share({ files: [file] }); return 'shared'; } catch (e) {
          if (e && e.name === 'AbortError') return 'cancelled';
          // 공유가 막히면 아래 내려받기로 넘어간다
        }
      }
    }
    const urls = win?.URL || URL;
    const href = urls.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = href;
    a.download = model.fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    doc.body.append(a);
    a.click();
    a.remove();
    // 내려받기가 시작된 뒤에 Blob 주소를 거둔다
    setTimeout(() => urls.revokeObjectURL(href), 4000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
