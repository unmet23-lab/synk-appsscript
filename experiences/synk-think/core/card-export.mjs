// SYNK Think 1장 생각 구조도 내보내기(1080x1350 PNG 카드, .md 파일)
// - 모두 이 브라우저 안에서 만든다. 서버로 보내지 않고, localStorage에도 쓰지 않는다.
// - 카드 4칸 중 앞의 3칸(내 핵심 판단, 내가 세운 기준과 포기한 것, 아직 확인이 필요한 가정)을 구조도로 그리고,
//   마크다운에는 실행 브리프까지 함께 담는다.
// - 흑백 에디토리얼: 순흑 머리 밴드(핵심 판단) → 순백 본문(1px 헤어라인) → 순흑 꼬리.

import { COPY, MICROCOPY } from './copy.mjs';

export const CARD_SIZE = Object.freeze({ width: 1080, height: 1350 });

/* 카드가 쓰는 글꼴(그리기 전에 document.fonts.load로 불러 둔다) */
export const CARD_FONTS = Object.freeze([
  '700 50px "SUIT Variable"',
  '600 22px "SUIT Variable"',
  '500 24px "SUIT Variable"',
  '700 26px "SYNK Latin"',
  '600 20px "SYNK Latin"',
  '500 22px "DM Mono"',
]);

const pad2 = (n) => String(n).padStart(2, '0');
function validDate(date) {
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
}

/** 카드에 찍는 날짜(2026.12.09) */
export function cardDate(date = new Date()) {
  const d = validDate(date);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

/** 내려받는 파일 이름(synk-think-20261209-2140.png, .md) */
export function exportFileName(ext, date = new Date()) {
  const d = validDate(date);
  const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  return `synk-think-${stamp}.${ext === 'md' ? 'md' : 'png'}`;
}

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** 카드에서 내보낼 내용만 골라 한 줄씩 다듬는다(빈 칸은 뺀다) */
export function cardOutline(card) {
  if (!card || typeof card !== 'object') return null;
  const coreJudgment = oneLine(card.coreJudgment);
  if (!coreJudgment) return null;
  const tradeoffs = (Array.isArray(card.chosenTradeoffs) ? card.chosenTradeoffs : [])
    .map((t) => ({
      question: oneLine(t && t.question),
      chosen: oneLine(t && t.chosen),
      gaveUp: oneLine(t && t.gaveUp) || MICROCOPY.gaveUpCustom,
    }))
    .filter((t) => t.chosen);
  const assumptions = (Array.isArray(card.openAssumptions) ? card.openAssumptions : []).map(oneLine).filter(Boolean);
  const brief = String(card.aiPromptBrief ?? '').replace(/\r\n?/g, '\n').trim();
  return { coreJudgment, tradeoffs, assumptions, brief };
}

/* 사용자 글이 마크다운 문법으로 읽히지 않도록 줄머리 기호와 강조 기호를 글자로 둔다 */
function mdText(s) {
  return oneLine(s)
    // 강조, 코드, 링크, 꺾쇠, 표, 지움줄(~~), 문자 참조(&lt;) 기호는 어디에 있든 글자로 둔다
    .replace(/([\\`*_[\]<>|~&])/g, '\\$1')
    // 줄머리의 제목(##), 인용, 목록, 가로줄 기호는 첫 글자를 글자로 둔다.
    // 번호 목록(1. 2))은 숫자 앞이 아니라 숫자 뒤 구두점을 글자로 둔다(CommonMark는 구두점 앞 역슬래시만 지운다)
    .replace(/^([#>+=-])/, '\\$1')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');
}

/* 브리프 안 백틱 줄보다 긴 울타리로 감싼다 */
function fenceFor(text) {
  const runs = String(text).match(/`+/g) || [];
  const longest = runs.reduce((n, r) => Math.max(n, r.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * 1장 생각 구조도를 마크다운으로.
 * @param {object} card buildCard() 결과
 * @param {{ date?: Date }} [opts]
 */
export function cardToMarkdown(card, { date = new Date() } = {}) {
  const o = cardOutline(card);
  if (!o) return '';
  const T = COPY.cardTitles;
  const lines = [`# SYNK Think ${cardDate(date)}`, ''];
  lines.push(`## 1. ${T.coreJudgment}`, '', mdText(o.coreJudgment), '');
  lines.push(`## 2. ${T.chosenTradeoffs}`, '');
  o.tradeoffs.forEach((t, i) => {
    if (i) lines.push('');
    if (t.question) lines.push(`### ${mdText(t.question)}`, '');
    lines.push(`- ${MICROCOPY.chosen}: ${mdText(t.chosen)}`);
    lines.push(`- ${MICROCOPY.gaveUp}: ${mdText(t.gaveUp)}`);
  });
  lines.push('', `## 3. ${T.openAssumptions}`, '');
  for (const a of o.assumptions) lines.push(`- ${mdText(a)}`);
  if (o.brief) {
    const fence = fenceFor(o.brief);
    lines.push('', `## ${T.aiPromptBrief}`, '', `${fence}text`, o.brief, fence);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * 주어진 너비에 맞춰 줄을 나눈다. 띄어쓰기에서 먼저 끊고, 한 낱말이 너무 길면 글자 단위로 끊는다.
 * 줄 수를 넘으면 마지막 줄 끝에 말줄임표를 붙인다.
 * @param {{ measureText:(s:string)=>{width:number} }} ctx
 */
export function wrapLines(ctx, text, maxWidth, maxLines = Infinity) {
  const src = oneLine(text);
  if (!src || maxLines < 1) return [];
  const fits = (s) => ctx.measureText(s).width <= maxWidth;
  const lines = [];
  let line = '';
  const pushWordByChars = (word) => {
    for (const ch of word) {
      if (line && !fits(line + ch)) { lines.push(line); line = ch; } else { line += ch; }
    }
  };
  for (const word of src.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) { line = next; continue; }
    if (line) { lines.push(line); line = ''; }
    if (fits(word)) line = word;
    else pushWordByChars(word);
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && !fits(`${last}…`)) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

/** 카드에 그릴 수 있는 글 전부(시험이 그려진 글이 카드 밖에서 오지 않았는지 대조할 때 쓴다) */
export function cardStrings(card, { date = new Date() } = {}) {
  const o = cardOutline(card);
  if (!o) return [];
  const T = COPY.cardTitles;
  return [
    'Think', cardDate(date), T.coreJudgment, T.chosenTradeoffs, T.openAssumptions, MICROCOPY.chosen, MICROCOPY.gaveUp,
    'SYNK SHIFT / SYNK Think', 'synk.im/think',
    o.coreJudgment, ...o.tradeoffs.flatMap((t) => [t.question, t.chosen, t.gaveUp]), ...o.assumptions,
  ].filter(Boolean);
}

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/**
 * 1장 생각 구조도를 1080x1350 캔버스에 그린다.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} card buildCard() 결과
 * @param {{ logo?: object|null, date?: Date }} [opts]
 * @returns {boolean} 그렸으면 true
 */
export function paintThinkCard(ctx, card, { logo = null, date = new Date() } = {}) {
  const o = cardOutline(card);
  if (!o) return false;
  const T = COPY.cardTitles;
  const W = CARD_SIZE.width;
  const H = CARD_SIZE.height;
  const M = 88;
  const TEXT_W = W - 2 * M;
  const DARK = '#0b0b0b';
  const INK = '#0a0a0a';
  const MUTE = '#555555';
  const MUTE_D = '#a8a8a8';
  const HAIR_L = 'rgba(10, 10, 10, 0.12)';
  const HAIR_D = 'rgba(255, 255, 255, 0.12)';
  const FOOT = 1280;

  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const write = (str, x, y, font, color, align = 'left', spacing = 0) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    setSpacing(ctx, spacing);
    ctx.fillText(str, x, y);
    setSpacing(ctx, 0);
  };
  const wrapIn = (font, text, width, max) => { ctx.font = font; return wrapLines(ctx, text, width, max); };
  ctx.textBaseline = 'alphabetic';

  // 순흑 머리 밴드: 로고, 제품 이름, 날짜, 내 핵심 판단(큰 글)
  const BAND = 580;
  rect(DARK, 0, 0, W, BAND);
  let x = M;
  if (logo) {
    const lw = logo.naturalWidth || logo.width;
    const lh = logo.naturalHeight || logo.height;
    const h = 40;
    const w = lh ? Math.round((h * lw) / lh) : 160;
    ctx.drawImage(logo, M, 84, w, h);
    x = M + w + 22;
    rect('rgba(255, 255, 255, 0.28)', x, 90, 1, 28);
    x += 22;
  }
  write('Think', x, 116, '600 26px "SYNK Latin"', '#ffffff', 'left', 0.5);
  write(cardDate(date), W - M, 116, '500 22px "DM Mono"', MUTE_D, 'right');
  rect(HAIR_D, 0, 172, W, 1);
  write(T.coreJudgment, M, 244, '600 22px "SUIT Variable"', 'rgba(255, 255, 255, 0.62)', 'left', -0.2);
  const coreFont = '700 50px "SUIT Variable"';
  const core = wrapIn(coreFont, o.coreJudgment, TEXT_W, 4);
  core.forEach((line, i) => write(line, M, 318 + i * 68, coreFont, '#ffffff', 'left', -1.2));

  // 순백 본문
  rect('#ffffff', 0, BAND, W, FOOT - BAND);
  let y = BAND + 76;
  const LIMIT = FOOT - 40;
  const section = (title) => {
    write(title, M, y, '700 22px "SUIT Variable"', MUTE, 'left', -0.2);
    rect(DARK, M, y + 20, TEXT_W, 2);
    y += 22;
  };

  // 2. 내가 세운 기준과 포기한 것
  section(T.chosenTradeoffs);
  const LABEL_W = 132;
  const tradeoffs = o.tradeoffs.slice(0, 2);
  tradeoffs.forEach((t, i) => {
    y += 40;
    if (t.question) {
      const qFont = '500 21px "SUIT Variable"';
      const q = wrapIn(qFont, t.question, TEXT_W, 1);
      if (q.length) write(q[0], M, y, qFont, MUTE, 'left', -0.2);
      y += 42;
    }
    const cFont = '700 26px "SUIT Variable"';
    const chosen = wrapIn(cFont, t.chosen, TEXT_W - LABEL_W, 2);
    write(MICROCOPY.chosen, M, y, '600 20px "SUIT Variable"', MUTE, 'left', -0.2);
    chosen.forEach((line, k) => write(line, M + LABEL_W, y + k * 36, cFont, INK, 'left', -0.4));
    y += chosen.length * 36 + 6;
    const gFont = '500 23px "SUIT Variable"';
    const gave = wrapIn(gFont, t.gaveUp, TEXT_W - LABEL_W, 1);
    write(MICROCOPY.gaveUp, M, y, '600 20px "SUIT Variable"', MUTE, 'left', -0.2);
    if (gave.length) write(gave[0], M + LABEL_W, y, gFont, MUTE, 'left', -0.3);
    y += 24;
    if (i < tradeoffs.length - 1) rect(HAIR_L, M, y, TEXT_W, 1);
  });

  // 3. 아직 확인이 필요한 가정(남은 자리만큼만 줄을 쓴다)
  y += 60;
  section(T.openAssumptions);
  y += 8;
  const aFont = '500 24px "SUIT Variable"';
  const LINE = 36;
  for (const a of o.assumptions.slice(0, 3)) {
    const room = Math.floor((LIMIT - (y + LINE)) / LINE) + 1;
    if (room < 1) break;
    const lines = wrapIn(aFont, a, TEXT_W - 28, Math.min(2, room));
    y += LINE;
    rect(INK, M, y - 9, 10, 2);
    lines.forEach((line, k) => write(line, M + 28, y + k * LINE, aFont, INK, 'left', -0.3));
    y += (lines.length - 1) * LINE + 10;
  }

  // 순흑 꼬리
  rect(DARK, 0, FOOT, W, H - FOOT);
  write('SYNK SHIFT / SYNK Think', M, 1324, '700 22px "SYNK Latin"', '#ffffff', 'left', 1);
  write('synk.im/think', W - M, 1324, '500 22px "DM Mono"', MUTE_D, 'right');
  return true;
}
