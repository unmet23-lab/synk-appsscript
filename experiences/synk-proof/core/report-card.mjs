// SYNK Proof 마감 리포트 카드(1080x1350 PNG, 브라우저 안에서만 그린다)
// - 카드에는 초안 문장, 마감본, 개인정보 원문을 넣지 않는다. 사실 잠금 결과와 수정 요약의 숫자, 정해진 라벨, 가림 종류 이름만 그린다.
// - buildReportSummary()가 숫자와 라벨만 담은 요약을 만들고, paintReportCard()는 그 요약만 읽어 캔버스에 그린다(원문을 받지 않는다).
// - 흑백 에디토리얼: 순흑 머리 밴드(큰 숫자) → 순백 두 칸 표(1px 헤어라인) → 오프화이트 가림 줄 → 순흑 꼬리.

import { extractFacts, verifySegment } from './fact-lock.mjs';
import { PERSONAS } from './reader-lens.mjs';
import { PII_LABEL } from './pii-mask.mjs';
import { COPY, MICROCOPY } from './copy.mjs';

export const REPORT_SIZE = Object.freeze({ width: 1080, height: 1350 });

/* 사실 잠금 항목 종류(카드 왼쪽 칸). 라벨은 계약 문구표 밖 보조 문구다 */
export const FACT_KINDS = Object.freeze([
  Object.freeze({ id: 'nums', label: '수치' }),
  Object.freeze({ id: 'dates', label: '날짜와 시각' }),
  Object.freeze({ id: 'propers', label: '고유명사' }),
  Object.freeze({ id: 'laws', label: '법령 조항' }),
  Object.freeze({ id: 'links', label: '링크와 메일' }),
  Object.freeze({ id: 'models', label: '모델명과 버전' }),
]);

/* 카드가 쓰는 글꼴(그리기 전에 document.fonts.load로 불러 둔다) */
export const REPORT_FONTS = Object.freeze([
  '500 25px "SUIT Variable"',
  '700 36px "SUIT Variable"',
  '600 240px "Inter Tight"',
  '400 120px "Inter Tight"',
  '600 20px "SYNK Latin"',
  '700 22px "SYNK Latin"',
  '500 22px "DM Mono"',
]);

function countFacts(text) {
  const f = extractFacts(text);
  return {
    nums: f.nums.length,
    dates: f.dates.length,
    propers: f.propers.length,
    laws: f.laws.length,
    links: f.urls.length + f.emails.length,
    models: f.models.length,
  };
}

function pad2(n) { return String(n).padStart(2, '0'); }
export function reportDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

/**
 * 카드에 그릴 요약(숫자와 라벨만). 원문 문장은 담지 않는다.
 * @param {{ result:object, decisions?:object, external?:object, externalRolled?:object, persona?:string, date?:Date }} input
 */
export function buildReportSummary({ result, decisions = {}, external = {}, externalRolled = {}, persona = '', date = new Date() } = {}) {
  if (!result || !result.ok || !Array.isArray(result.segments)) return null;
  const totals = Object.fromEntries(FACT_KINDS.map((k) => [k.id, { total: 0, kept: 0 }]));
  let applied = 0;
  let kept = 0;
  for (const seg of result.segments) {
    const counts = countFacts(seg.text);
    const d = decisions[seg.sid];
    let keepAll = true;
    if (d && d.d === 'apply' && typeof d.text === 'string') {
      applied++;
      // 문장을 지운 제안이면 그 문장의 표기는 마감본에서 빠진다. 바꾼 문장은 사실 잠금을 다시 대조한다
      keepAll = d.text !== '' && verifySegment(seg.text, d.text).ok;
    } else if (d && d.d === 'keep') {
      kept++;
    }
    for (const k of FACT_KINDS) {
      totals[k.id].total += counts[k.id];
      if (keepAll) totals[k.id].kept += counts[k.id];
    }
  }
  const factTotal = FACT_KINDS.reduce((n, k) => n + totals[k.id].total, 0);
  const factKept = FACT_KINDS.reduce((n, k) => n + totals[k.id].kept, 0);

  const proposable = new Set([
    ...result.findings.filter((f) => f.status === 'proposed').map((f) => f.sid),
    ...Object.keys(external),
  ]);
  const pending = [...proposable].filter((sid) => !decisions[sid]).length;
  const restored = new Set([
    ...result.findings.filter((f) => f.status === 'rolledback').map((f) => f.sid),
    ...Object.keys(externalRolled),
  ]).size;

  const factRows = FACT_KINDS
    .filter((k) => totals[k.id].total > 0)
    .map((k) => ({ label: k.label, value: `${totals[k.id].kept} / ${totals[k.id].total}` }));
  if (!factRows.length) factRows.push({ label: MICROCOPY.report.noFacts, value: '0' });

  const editRows = [
    { label: MICROCOPY.report.sentences, value: String(result.segments.length) },
    { label: COPY.badges.slop, value: String(result.findings.length) },
    { label: MICROCOPY.report.applied, value: String(applied) },
    { label: COPY.buttons.keep, value: String(kept) },
  ];
  if (pending) editRows.push({ label: MICROCOPY.report.pending, value: String(pending) });
  editRows.push(
    { label: COPY.badges.readerStop, value: String(result.readerStops.length) },
    { label: COPY.badges.unverified, value: String(result.claims.length) },
  );
  if (restored) editRows.push({ label: MICROCOPY.report.restored, value: String(restored) });

  let status;
  if (!factTotal) status = MICROCOPY.report.noFacts;
  else if (factKept === factTotal) status = COPY.badges.factLocked;
  else status = MICROCOPY.report.factRemoved;

  const piiCount = result.pii && Number.isInteger(result.pii.count) ? result.pii.count : 0;
  const piiKinds = result.pii && Array.isArray(result.pii.kinds)
    ? result.pii.kinds.map((k) => PII_LABEL[k]).filter(Boolean)
    : [];
  const personaLabel = (PERSONAS.find((p) => p.id === persona) || {}).label || '';

  return Object.freeze({
    date: reportDate(date),
    kick: MICROCOPY.report.kick,
    factKept,
    factTotal,
    status,
    factTitle: MICROCOPY.report.factTitle,
    editTitle: MICROCOPY.report.editTitle,
    factRows: Object.freeze(factRows.map((r) => Object.freeze(r))),
    editRows: Object.freeze(editRows.map((r) => Object.freeze(r))),
    piiLine: piiCount ? `${MICROCOPY.report.piiLabel} ${piiCount}건` : MICROCOPY.report.piiNone,
    piiKinds: piiKinds.join(', '),
    personaLine: personaLabel ? `${MICROCOPY.personaGroup} ${personaLabel}` : '',
    footName: 'SYNK SHIFT / SYNK Proof',
    footUrl: 'synk.im/proof',
  });
}

/** 요약에 든 글 전부(시험이 그려진 글이 요약 밖에서 오지 않았는지 대조할 때 쓴다) */
export function reportStrings(s) {
  if (!s) return [];
  const out = [s.date, s.kick, String(s.factKept), `/ ${s.factTotal}`, s.status, s.factTitle, s.editTitle, s.piiLine, s.piiKinds, s.personaLine, s.footName, s.footUrl, 'Proof'];
  for (const r of [...s.factRows, ...s.editRows]) out.push(r.label, r.value);
  return out.filter(Boolean);
}

/** 한 줄에 맞추고 넘치면 말줄임표로 자른다 */
function fitLine(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/**
 * 요약을 1080x1350 캔버스에 그린다.
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<typeof buildReportSummary>} s
 * @param {{ logo?: { width:number, height:number, naturalWidth?:number, naturalHeight?:number } | null }} [opts]
 */
export function paintReportCard(ctx, s, { logo = null } = {}) {
  const W = REPORT_SIZE.width;
  const H = REPORT_SIZE.height;
  const M = 88;
  const DARK = '#0b0b0b';
  const INK = '#0a0a0a';
  const MUTE = '#555555';
  const MUTE_D = '#a8a8a8';
  const HAIR_L = 'rgba(10, 10, 10, 0.12)';
  const HAIR_D = 'rgba(255, 255, 255, 0.12)';

  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const write = (str, x, y, font, color, align = 'left', spacing = 0) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    setSpacing(ctx, spacing);
    ctx.fillText(str, x, y);
    setSpacing(ctx, 0);
  };
  ctx.textBaseline = 'alphabetic';

  // 순흑 머리 밴드
  const BAND = 640;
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
  write('Proof', x, 116, '600 26px "SYNK Latin"', '#ffffff', 'left', 0.5);
  write(s.date, W - M, 116, '500 22px "DM Mono"', MUTE_D, 'right');
  rect(HAIR_D, 0, 172, W, 1);
  write(s.kick, M, 256, '600 20px "SYNK Latin"', 'rgba(255, 255, 255, 0.62)', 'left', 3);

  // 큰 숫자: 지킨 표기 / 전체 표기
  ctx.font = '600 240px "Inter Tight"';
  setSpacing(ctx, -10);
  const keptText = String(s.factKept);
  const keptWidth = ctx.measureText(keptText).width;
  setSpacing(ctx, 0);
  write(keptText, M - 6, 492, '600 240px "Inter Tight"', '#ffffff', 'left', -10);
  if (s.factTotal) write(`/ ${s.factTotal}`, M + keptWidth + 18, 492, '400 120px "Inter Tight"', MUTE_D, 'left', -3);
  ctx.font = '700 36px "SUIT Variable"';
  write(fitLine(ctx, s.status, W - 2 * M), M, 572, '700 36px "SUIT Variable"', '#ffffff', 'left', -0.6);

  // 순백 두 칸 표
  rect('#ffffff', 0, BAND, W, 564);
  const colW = (W - 2 * M - 64) / 2;
  const cols = [
    { x: M, title: s.factTitle, rows: s.factRows },
    { x: M + colW + 64, title: s.editTitle, rows: s.editRows },
  ];
  for (const col of cols) {
    write(col.title, col.x, 720, '700 22px "SUIT Variable"', MUTE, 'left', -0.2);
    rect(DARK, col.x, 742, colW, 2);
    let top = 744;
    for (const row of col.rows.slice(0, 8)) {
      ctx.font = '500 25px "SUIT Variable"';
      write(fitLine(ctx, row.label, colW - 120), col.x, top + 37, '500 25px "SUIT Variable"', INK, 'left', -0.3);
      write(row.value, col.x + colW, top + 37, '600 27px "Inter Tight"', INK, 'right');
      rect(HAIR_L, col.x, top + 55, colW, 1);
      top += 56;
    }
  }

  // 오프화이트 가림 줄
  rect('#f6f6f4', 0, 1204, W, 76);
  rect(HAIR_L, 0, 1204, W, 1);
  write(s.piiLine, M, 1238, '700 22px "SUIT Variable"', INK, 'left', -0.2);
  if (s.personaLine) write(s.personaLine, W - M, 1238, '500 22px "SUIT Variable"', MUTE, 'right', -0.2);
  if (s.piiKinds) {
    ctx.font = '500 19px "SUIT Variable"';
    write(fitLine(ctx, s.piiKinds, W - 2 * M), M, 1268, '500 19px "SUIT Variable"', MUTE, 'left');
  }

  // 순흑 꼬리
  rect(DARK, 0, 1280, W, H - 1280);
  write(s.footName, M, 1324, '700 22px "SYNK Latin"', '#ffffff', 'left', 1);
  write(s.footUrl, W - M, 1324, '500 22px "DM Mono"', MUTE_D, 'right');
}
