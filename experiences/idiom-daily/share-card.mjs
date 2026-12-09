/* 하루 3문제 관용구 성취 카드(PNG). 이 브라우저의 Canvas 2D로만 그리고 서버로는 아무것도 보내지 않는다.
   맞힌 수, 연속 기록, 최근 7일 도장, 오늘 배운 관용구와 뜻(누구에게나 같은 문제)만 싣는다. 내 녹음과 기기 정보는 싣지 않는다. */

export const CARD_FILE_NAME = 'synk-korean-idioms-card.png';
export const CARD_LABEL = 'SYNK KOREAN / 하루 3문제 관용구';
export const CARD_URL = 'synk.im/korean/idioms/';
export const CARD_NOTE = '하루 3문제, 1분 만에 푸는 한국어 관용구.';

const count = (n, max = 9999) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0;
};

/**
 * 끝 화면의 값 → 카드 모델. 순수 함수.
 * week: weekStamps() 결과(7칸), learned: [{ idiom, meaning }] 세 개
 */
export function buildShareCardModel({ score = 0, run = 0, week = [], learned = [] } = {}) {
  const n = count(score, 3);
  const r = count(run);
  const stamps = week.filter((d) => d && d.done).length;
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fileName: CARD_FILE_NAME,
    label: CARD_LABEL,
    head: `${n} / 3 정답`,
    streak: r >= 2 ? `${r}일 연속 학습 중` : `최근 7일 도장 ${stamps}개`,
    week: week.slice(-7).map((d) => ({ day: count(d?.day, 31), weekday: count(d?.weekday, 6), done: Boolean(d?.done) })),
    learned: learned.slice(0, 3).map((x) => ({ idiom: String(x?.idiom || ''), meaning: String(x?.meaning || '') })),
    url: CARD_URL,
    note: CARD_NOTE,
  };
}

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

/** 본문: 큰 점수, 연속 기록, 7일 도장 행(끝낸 날은 금색 칸, 아닌 날은 1px 테두리), 오늘 배운 관용구 셋 */
function bodyOps(ops, model, measureAt) {
  const inner = CARD_WIDTH - CARD_PAD * 2;
  const big = fitText(model.head, { width: inner, sizes: [128, 112, 96], maxLines: 1, weight: 800 }, measureAt);
  let y = textOps(ops, big, { x: CARD_PAD, y: 206, color: CARD_COLORS.ink, lineHeight: 1.12 });
  const run = fitText(model.streak, { width: inner, sizes: [40, 36, 32], maxLines: 1, weight: 700 }, measureAt);
  y = textOps(ops, run, { x: CARD_PAD, y: y + 8, color: CARD_COLORS.gold, lineHeight: 1.3 });
  // 7일 도장
  const gap = 16;
  const cell = Math.floor((inner - gap * 6) / 7);
  const side = Math.min(cell, 96);
  const labelsY = y + 36;
  const boxY = labelsY + 40;
  model.week.forEach((d, i) => {
    const x = CARD_PAD + i * (cell + gap);
    const wd = fitText(WEEKDAY[d.weekday] || '', { width: cell, sizes: [24], maxLines: 1 }, measureAt);
    textOps(ops, wd, { x, y: labelsY, color: CARD_COLORS.muted, lineHeight: 1.3, align: 'center', width: cell });
    const bx = x + Math.floor((cell - side) / 2);
    if (d.done) ops.push({ kind: 'rect', x: bx, y: boxY, w: side, h: side, color: CARD_COLORS.gold });
    else ops.push({ kind: 'box', x: bx, y: boxY, w: side, h: side, color: CARD_COLORS.hair });
    const num = fitText(String(d.day), { width: side, sizes: [32, 28], maxLines: 1, weight: 700 }, measureAt);
    textOps(ops, num, { x: bx, y: boxY + Math.round((side - num.size * 1.2) / 2), color: d.done ? CARD_COLORS.bg : CARD_COLORS.ink,
      lineHeight: 1.2, align: 'center', width: side });
  });
  // 오늘 배운 관용구 셋: 1px 선으로 나눈 줄
  y = boxY + side + 40;
  rule(ops, y, CARD_COLORS.hair);
  for (const item of model.learned) {
    const w = fitText(item.idiom, { width: inner, sizes: [40, 34, 30, 26], maxLines: 1, weight: 700 }, measureAt);
    let rowY = textOps(ops, w, { x: CARD_PAD, y: y + 14, color: CARD_COLORS.ink, lineHeight: 1.25 });
    const m = fitText(item.meaning, { width: inner, sizes: [28, 24], maxLines: 2 }, measureAt);
    rowY = textOps(ops, m, { x: CARD_PAD, y: rowY + 4, color: CARD_COLORS.muted, lineHeight: 1.35 });
    y = rowY + 14;
    rule(ops, y, CARD_COLORS.hair);
  }
  return y;
}

/* 공통: 1080 x 1350 흑 바탕 카드. 줄바꿈과 배치는 순수 함수, 그리기와 저장만 브라우저에 기댄다 */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
export const CARD_PAD = 96;
export const CARD_COLORS = Object.freeze({
  bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)',
});
export const CARD_FONT_FAMILY = '"SUIT Variable", SUIT, "Inter Tight", sans-serif';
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
