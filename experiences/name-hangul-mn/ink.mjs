import { syllableStrokes, decompose } from './hangul-strokes.mjs';
import { drawGuide, nib, shapeOf } from './name-ink.mjs';

const COLOR_INK = '#0a0a0a';
const COLOR_PAPER = '#ffffff';
const COLOR_GUIDE = '#888888';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const CARD_MARGIN_X = 108;
const CARD_MARGIN_Y = 140;

const FONT_HANGUL = '"SUIT", sans-serif';
const FONT_ORIGINAL = '"Inter Tight", sans-serif';

/**
 * 디바이스 픽셀 비율을 안전한 범위(1~3)로 반환한다.
 */
function getDpr() {
  if (typeof window === 'undefined') return 1;
  return Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
}

/**
 * 문자열에서 공백을 제외한 음절(코드포인트) 배열을 추출한다.
 */
function toGlyphArray(word) {
  return [...String(word ?? '').replace(/\s+/g, '')];
}

/**
 * 8자까지는 한 줄, 9자 이상이면 반반 두 줄로 나눈다.
 */
function splitHangulRows(glyphs) {
  if (glyphs.length === 0) return [];
  if (glyphs.length <= 8) return [glyphs];
  const mid = Math.ceil(glyphs.length / 2);
  return [glyphs.slice(0, mid), glyphs.slice(mid)];
}

/**
 * 음절을 분해하여 초·중·종성 자모를 이어 붙인 문자열을 만든다.
 */
function formatJamoCaption(ch) {
  const parts = decompose(ch);
  if (!parts || typeof parts !== 'object') return ch;
  const joined = [parts.L, parts.V, parts.T].filter(Boolean).join('');
  return joined || ch;
}

/**
 * 단일 점 또는 중복 좌표에서도 nib이 안전하게 그려지도록 점과 굵기 배열을 보정한다.
 */
function normalizeNibSeries(points, weights, dpr = 1) {
  if (!Array.isArray(points) || points.length === 0) return null;

  const cleanP = [];
  const cleanK = [];

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    const w = Number.isFinite(weights?.[i]) ? Math.max(0.25, weights[i]) : 1;

    if (cleanP.length > 0) {
      const prev = cleanP[cleanP.length - 1];
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.25) {
        cleanK[cleanK.length - 1] = (cleanK[cleanK.length - 1] + w) * 0.5;
        continue;
      }
    }
    cleanP.push([pt[0], pt[1]]);
    cleanK.push(w);
  }

  if (cleanP.length === 0) return null;

  if (cleanP.length === 1) {
    const [x, y] = cleanP[0];
    const k = cleanK[0];
    const delta = Math.max(0.35, 0.38 * dpr);
    return {
      p: [
        [x - delta, y - delta],
        [x, y],
        [x + delta, y + delta],
      ],
      K: [k * 0.85, k, k * 0.85],
    };
  }

  return { p: cleanP, K: cleanK };
}

/**
 * 정규화 획 데이터를 지정된 셀 영역의 픽셀 좌표 획으로 변환하고 누적 길이를 계산한다.
 */
function prepareSyllableStrokes(ch, boxX, boxY, boxSize, penH, dpr = 1) {
  const rawList = syllableStrokes(ch) ?? [];
  const inset = boxSize * 0.12;
  const span = Math.max(1, boxSize - inset * 2);
  const prepared = [];

  for (const stroke of rawList) {
    if (!stroke || !Array.isArray(stroke.p) || stroke.p.length === 0) continue;
    const pixelPoints = stroke.p.map(([nx, ny]) => [
      boxX + inset + nx * span,
      boxY + inset + ny * span,
    ]);

    const shaped = shapeOf(stroke.k, pixelPoints);
    const normalized = normalizeNibSeries(
      shaped?.p ?? pixelPoints,
      shaped?.K ?? pixelPoints.map(() => 1),
      dpr,
    );
    if (!normalized) continue;

    const { p, K } = normalized;
    const cum = new Float64Array(p.length);
    let totalLen = 0;
    for (let i = 1; i < p.length; i += 1) {
      totalLen += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      cum[i] = totalLen;
    }

    prepared.push({ p, K, cum, totalLen, h: penH });
  }

  return prepared;
}

/**
 * 진행률(0~1)에 맞춰 획의 부분 점 배열과 굵기 배수 배열을 잘라낸다.
 */
function slicePreparedStroke(stroke, progress) {
  const { p, K, cum, totalLen } = stroke;
  if (progress >= 0.999 || totalLen <= 0.6 || p.length <= 2) {
    return { p, K };
  }

  const target = Math.max(0.45, Math.min(totalLen, progress * totalLen));
  const subP = [p[0]];
  const subK = [K[0]];

  for (let i = 1; i < p.length; i += 1) {
    const prevLen = cum[i - 1];
    const currLen = cum[i];

    if (currLen <= target) {
      subP.push(p[i]);
      subK.push(K[i]);
      continue;
    }

    const segLen = currLen - prevLen;
    const ratio = segLen > 1e-6 ? (target - prevLen) / segLen : 1;
    const tx = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * ratio;
    const ty = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * ratio;
    const tk = K[i - 1] + (K[i] - K[i - 1]) * ratio;

    const last = subP[subP.length - 1];
    if (Math.hypot(tx - last[0], ty - last[1]) >= 0.25) {
      subP.push([tx, ty]);
      subK.push(tk);
    }
    break;
  }

  if (subP.length === 1) {
    const dx = p[1][0] - p[0][0];
    const dy = p[1][1] - p[0][1];
    const len = Math.hypot(dx, dy) || 1;
    const step = Math.min(0.6, len);
    subP.push([p[0][0] + (dx / len) * step, p[0][1] + (dy / len) * step]);
    subK.push(K[0]);
  }

  return { p: subP, K: subK };
}

/**
 * drawGuide의 내부 마스크 컨텍스트 규약에 맞춰 흐린 회색 본을 오프스크린/대상 캔버스에 그린다.
 */
function paintGuideStrokes(canvas, strokeGroups) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const flat = strokeGroups.flat();
  if (flat.length === 0) return;

  drawGuide(
    ctx,
    (maskCtx) => {
      maskCtx.fillStyle = COLOR_INK;
      for (const st of flat) {
        nib(maskCtx, st.p, st.K, { h: st.h });
      }
    },
    { fill: COLOR_GUIDE },
  );
}

/**
 * 사용자 포인터 샘플로부터 매끄러운 곡선 좌표와 속도·필압 기반 굵기 배수 배열을 만든다.
 */
function buildFreehandStroke(samples, dpr, isFinished) {
  if (!samples || samples.length === 0) return null;

  let pathLen = 0;
  for (let i = 1; i < samples.length; i += 1) {
    pathLen += Math.hypot(
      samples[i].x - samples[i - 1].x,
      samples[i].y - samples[i - 1].y,
    );
  }

  const minDotThreshold = 0.85 * dpr;
  if (samples.length === 1 || pathLen < minDotThreshold) {
    const s = samples[0];
    const baseK = s.hasPenPressure ? 0.78 + Math.min(0.36, s.pressure * 0.42) : 0.96;
    const delta = Math.max(0.38, 0.42 * dpr);
    return {
      p: [
        [s.x - delta, s.y - delta],
        [s.x, s.y],
        [s.x + delta, s.y + delta],
      ],
      K: [baseK * 0.84, baseK, baseK * 0.84],
    };
  }

  const rawWeights = new Float64Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const curr = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y) / dpr;
    const dt = Math.max(4, curr.t - prev.t);
    const speed = i === 0 ? 0.35 : dist / dt;
    const speedFactor = Math.max(0.68, Math.min(1.08, 1.08 - speed * 0.22));
    const pressureFactor = curr.hasPenPressure
      ? 0.72 + Math.min(0.46, curr.pressure * 0.52)
      : 1;
    rawWeights[i] = speedFactor * pressureFactor;
  }

  const smoothWeights = new Float64Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const a = rawWeights[Math.max(0, i - 1)];
    const b = rawWeights[i];
    const c = rawWeights[Math.min(samples.length - 1, i + 1)];
    smoothWeights[i] = a * 0.25 + b * 0.5 + c * 0.25;
  }

  const curveP = [[samples[0].x, samples[0].y]];
  const curveK = [smoothWeights[0]];

  if (samples.length === 2) {
    curveP.push([samples[1].x, samples[1].y]);
    curveK.push(smoothWeights[1]);
  } else {
    for (let i = 1; i < samples.length - 1; i += 1) {
      const curr = samples[i];
      const next = samples[i + 1];
      const midX = (curr.x + next.x) * 0.5;
      const midY = (curr.y + next.y) * 0.5;
      const midK = (smoothWeights[i] + smoothWeights[i + 1]) * 0.5;

      const startPt = curveP[curveP.length - 1];
      const startK = curveK[curveK.length - 1];
      const approxLen =
        Math.hypot(curr.x - startPt[0], curr.y - startPt[1]) +
        Math.hypot(midX - curr.x, midY - curr.y);
      const steps = Math.max(1, Math.min(6, Math.ceil(approxLen / (2.5 * dpr))));

      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const inv = 1 - t;
        const qx = inv * inv * startPt[0] + 2 * inv * t * curr.x + t * t * midX;
        const qy = inv * inv * startPt[1] + 2 * inv * t * curr.y + t * t * midY;
        const qk = inv * startK + t * midK;
        curveP.push([qx, qy]);
        curveK.push(qk);
      }
    }

    const last = samples[samples.length - 1];
    curveP.push([last.x, last.y]);
    curveK.push(smoothWeights[samples.length - 1]);
  }

  const totalPts = curveP.length;
  const entrySpan = Math.min(5, Math.floor(totalPts * 0.35));
  for (let i = 0; i < entrySpan; i += 1) {
    const ratio = (i + 1) / (entrySpan + 1);
    curveK[i] *= 0.76 + 0.24 * ratio;
  }

  if (isFinished) {
    const exitSpan = Math.min(6, Math.floor(totalPts * 0.4));
    for (let i = 0; i < exitSpan; i += 1) {
      const idx = totalPts - 1 - i;
      const ratio = (i + 1) / (exitSpan + 1);
      curveK[idx] *= 0.7 + 0.3 * ratio;
    }
  }

  return normalizeNibSeries(curveP, curveK, dpr);
}

/**
 * 연습용 trace 캔버스의 논리 크기(CSS px)와 각 음절 셀 배치를 계산한다.
 */
function computeTraceLayout(glyphs, containerWidth) {
  const cssW = Math.max(280, Math.round(containerWidth || 680));
  const rows = splitHangulRows(glyphs);

  if (rows.length === 0) {
    const fallbackH = Math.round(Math.min(200, cssW * 0.35));
    return { cssW, cssH: fallbackH, penCssH: 8, cells: [] };
  }

  const rowCount = rows.length;
  const maxCols = Math.max(...rows.map((r) => r.length));

  const padX = maxCols >= 7 ? 8 : maxCols >= 5 ? 14 : 24;
  const gapX = maxCols >= 7 ? 4 : maxCols >= 5 ? 8 : 14;
  const maxCellCap = rowCount === 1 ? 188 : 164;
  const rawCell = (cssW - padX * 2 - gapX * (maxCols - 1)) / maxCols;
  // 폭 280 화면에서 8글자 양끝이 잘리지 않도록 40 하한(minComfortCell)을 제거함
  const cellSize = Math.max(1, Math.min(maxCellCap, Math.floor(rawCell)));

  const padY = Math.max(22, Math.round(cellSize * 0.24));
  const gapY = rowCount > 1 ? Math.max(14, Math.round(cellSize * 0.16)) : 0;
  const cssH = Math.round(padY * 2 + rowCount * cellSize + (rowCount - 1) * gapY);
  const penCssH = Math.max(cellSize * 0.032, 1.4);

  const cells = [];
  for (let r = 0; r < rowCount; r += 1) {
    const rowGlyphs = rows[r];
    const rowWidth = rowGlyphs.length * cellSize + (rowGlyphs.length - 1) * gapX;
    const startX = (cssW - rowWidth) * 0.5;
    const y = padY + r * (cellSize + gapY);

    for (let c = 0; c < rowGlyphs.length; c += 1) {
      cells.push({
        ch: rowGlyphs[c],
        x: startX + c * (cellSize + gapX),
        y,
        size: cellSize,
      });
    }
  }

  return { cssW, cssH, penCssH, cells };
}

/**
 * 캔버스의 복제본을 투명 상태로 생성하여 반환한다.
 */
function cloneTransparentCanvas(source) {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  ctx.drawImage(source, 0, 0);
  return copy;
}

/**
 * easeInOutCubic 보간 함수.
 */
function easeInOutStroke(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) * 0.5;
}

/**
 * 한글 이름 손글씨 시연(demo)과 따라 쓰기(trace) 화면을 생성한다.
 */
export function createPractice({ word, demo, trace }) {
  const glyphs = toGlyphArray(word);
  const dpr = getDpr();
  const abortController = new AbortController();
  const { signal } = abortController;

  let destroyed = false;
  let rafId = 0;
  let animToken = 0;

  // 1. demo 영역 DOM 구성 (음절별 figure > 정방형 canvas + 자모 figcaption)
  demo.replaceChildren();
  if (typeof window !== 'undefined') {
    const computed = window.getComputedStyle(demo);
    if (computed.display === 'block') {
      demo.style.display = 'flex';
      demo.style.flexWrap = 'wrap';
      demo.style.gap = '12px';
      demo.style.alignItems = 'flex-start';
    }
  }

  const demoHostWidth =
    demo.getBoundingClientRect?.().width ||
    demo.clientWidth ||
    trace?.getBoundingClientRect?.().width ||
    640;
  const demoCols = Math.min(Math.max(glyphs.length, 1), 8);
  const idealDemoCss = Math.floor((demoHostWidth - (demoCols - 1) * 12) / demoCols);
  const demoCssSize = Math.max(68, Math.min(116, idealDemoCss || 96));
  const demoPixelSize = Math.round(demoCssSize * dpr);
  const demoPenH = Math.max(demoPixelSize * 0.032, 1.4 * dpr);

  const demoItems = glyphs.map((ch) => {
    const figure = document.createElement('figure');
    figure.style.margin = '0';
    figure.style.display = 'inline-flex';
    figure.style.flexDirection = 'column';
    figure.style.alignItems = 'center';
    figure.style.gap = '6px';

    const canvas = document.createElement('canvas');
    canvas.width = demoPixelSize;
    canvas.height = demoPixelSize;
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.aspectRatio = '1 / 1';
    canvas.style.display = 'block';

    const figcaption = document.createElement('figcaption');
    figcaption.textContent = formatJamoCaption(ch);
    figcaption.style.color = '';
    figcaption.style.fontSize = '0.82rem';
    figcaption.style.lineHeight = '1.2';
    figcaption.style.letterSpacing = '0.04em';

    figure.append(canvas, figcaption);
    demo.append(figure);

    const strokes = prepareSyllableStrokes(
      ch,
      0,
      0,
      demoPixelSize,
      demoPenH,
      dpr,
    );

    const guideCache = document.createElement('canvas');
    guideCache.width = demoPixelSize;
    guideCache.height = demoPixelSize;
    paintGuideStrokes(guideCache, [strokes]);

    return { canvas, guideCache, strokes };
  });

  function renderDemoSyllable(item, completedCount, partialStroke = null) {
    const ctx = item.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, item.canvas.width, item.canvas.height);
    ctx.drawImage(item.guideCache, 0, 0);

    ctx.fillStyle = COLOR_INK;
    const limit = Math.min(completedCount, item.strokes.length);
    for (let i = 0; i < limit; i += 1) {
      const st = item.strokes[i];
      nib(ctx, st.p, st.K, { h: st.h });
    }

    if (partialStroke) {
      nib(ctx, partialStroke.p, partialStroke.K, { h: partialStroke.h });
    }
  }

  function stopDemoAnimation() {
    animToken += 1;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function replay() {
    if (destroyed) return;
    stopDemoAnimation();

    for (const item of demoItems) {
      renderDemoSyllable(item, 0, null);
    }

    const timeline = [];
    for (let sIdx = 0; sIdx < demoItems.length; sIdx += 1) {
      const { strokes } = demoItems[sIdx];
      for (let kIdx = 0; kIdx < strokes.length; kIdx += 1) {
        const st = strokes[kIdx];
        const normLen = st.totalLen / Math.max(1, demoPixelSize);
        const duration = Math.round(Math.max(150, Math.min(340, 130 + normLen * 210)));
        const pauseAfter = kIdx === strokes.length - 1 ? 110 : 50;
        timeline.push({ sIdx, kIdx, duration, pauseAfter });
      }
    }

    if (timeline.length === 0) return;

    const myToken = animToken;
    let stepIndex = 0;
    let stepStart = null;

    const tick = (now) => {
      if (destroyed || myToken !== animToken) return;
      if (stepStart === null) stepStart = now;

      while (stepIndex < timeline.length) {
        const step = timeline[stepIndex];
        const item = demoItems[step.sIdx];
        const stroke = item.strokes[step.kIdx];
        const elapsed = now - stepStart;

        if (elapsed < step.duration) {
          const rawT = Math.max(0.02, elapsed / step.duration);
          const eased = easeInOutStroke(rawT);
          const sliced = slicePreparedStroke(stroke, eased);
          renderDemoSyllable(item, step.kIdx, {
            p: sliced.p,
            K: sliced.K,
            h: stroke.h,
          });
          rafId = requestAnimationFrame(tick);
          return;
        }

        renderDemoSyllable(item, step.kIdx + 1, null);

        if (elapsed < step.duration + step.pauseAfter) {
          rafId = requestAnimationFrame(tick);
          return;
        }

        stepStart += step.duration + step.pauseAfter;
        stepIndex += 1;
      }

      rafId = 0;
    };

    rafId = requestAnimationFrame(tick);
  }

  // 2. trace 캔버스 및 별도 투명 잉크 레이어 구성
  trace.style.width = '100%';
  trace.style.height = 'auto';
  trace.style.display = 'block';
  trace.style.touchAction = 'none';
  trace.style.userSelect = 'none';
  trace.style.webkitUserSelect = 'none';

  const traceGuideCanvas = document.createElement('canvas');
  const inkCanvas = document.createElement('canvas');

  let currentCssWidth = 0;
  let tracePenH = 6 * dpr;
  let hasInk = false;
  let activePointerId = null;
  let activeSamples = null;

  function compositeTrace(previewStroke = null) {
    const ctx = trace.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, trace.width, trace.height);
    ctx.drawImage(traceGuideCanvas, 0, 0);
    ctx.drawImage(inkCanvas, 0, 0);

    if (previewStroke) {
      ctx.fillStyle = COLOR_INK;
      nib(ctx, previewStroke.p, previewStroke.K, { h: tracePenH });
    }
  }

  let lastTraceLayout = null;

  function groupTraceRows(cells) {
    const rows = [];
    cells.forEach((cell, index) => {
        let row = rows.find((item) => Math.abs(item.y - cell.y) < 0.5);
        if (!row) {
          row = { y: cell.y, items: [] };
          rows.push(row);
        }
        row.items.push({ cell, index });
      });
    rows.sort((a, b) => a.y - b.y);
    rows.forEach((row) => {
        row.items.sort((a, b) => a.cell.x - b.cell.x);
      });
    return rows;
  }

  function setupTraceGeometry(targetCssW) {
    const prevInkCanvas = hasInk ? cloneTransparentCanvas(inkCanvas) : null;
    const prevLayout =
    lastTraceLayout ||
    (hasInk && currentCssWidth > 0 ? computeTraceLayout(glyphs, currentCssWidth) : null);
    const layout = computeTraceLayout(glyphs, targetCssW);

    const pixelW = Math.max(1, Math.round(layout.cssW * dpr));
    const pixelH = Math.max(1, Math.round(layout.cssH * dpr));
    for (const canvas of [trace, traceGuideCanvas, inkCanvas]) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    if (trace && trace.style) {
      trace.style.height = `${layout.cssH}px`;
    }

    currentCssWidth = layout.cssW;
    tracePenH = layout.penCssH * dpr;

    paintGuideStrokes(
      traceGuideCanvas,
      layout.cells.map((cell) =>
        prepareSyllableStrokes(
          cell.ch,
          cell.x * dpr,
          cell.y * dpr,
          cell.size * dpr,
          tracePenH,
          dpr
        )
      )
    );

    if (
      prevInkCanvas &&
      prevLayout &&
      Array.isArray(prevLayout.cells) &&
      prevLayout.cells.length === layout.cells.length &&
      layout.cells.length > 0 &&
      prevLayout.cells.every((cell, idx) => cell.ch === layout.cells[idx].ch)
    ) {
      const inkCtx = inkCanvas.getContext('2d');
      const oldW = prevInkCanvas.width;
      const oldH = prevInkCanvas.height;
      const prevRows = groupTraceRows(prevLayout.cells);

      inkCtx.save();
      inkCtx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in inkCtx) {
        inkCtx.imageSmoothingQuality = 'high';
      }

      let rowTopPx = 0;
      for (let r = 0; r < prevRows.length; r += 1) {
        const row = prevRows[r];
        let rowBottomPx = oldH;
        if (r < prevRows.length - 1) {
          const curBottomCss = Math.max(...row.items.map((item) => item.cell.y + item.cell.size));
          const nextTopCss = Math.min(...prevRows[r + 1].items.map((item) => item.cell.y));
          const midY = Math.round(((curBottomCss + nextTopCss) * 0.5) * dpr);
          rowBottomPx = Math.max(rowTopPx, Math.min(oldH, midY));
        }

        let colLeftPx = 0;
        for (let c = 0; c < row.items.length; c += 1) {
          const { cell: prevCell, index } = row.items[c];
          const nextCell = layout.cells[index];
          let colRightPx = oldW;
          if (c < row.items.length - 1) {
            const nextInRow = row.items[c + 1].cell;
            const midX = Math.round((((prevCell.x + prevCell.size) + nextInRow.x) * 0.5) * dpr);
            colRightPx = Math.max(colLeftPx, Math.min(oldW, midX));
          }

          const sw = colRightPx - colLeftPx;
          const sh = rowBottomPx - rowTopPx;
          if (sw > 0 && sh > 0 && prevCell.size > 0) {
            const scale = nextCell.size / prevCell.size;
            const oldCx = (prevCell.x + prevCell.size * 0.5) * dpr;
            const oldCy = (prevCell.y + prevCell.size * 0.5) * dpr;
            const newCx = (nextCell.x + nextCell.size * 0.5) * dpr;
            const newCy = (nextCell.y + nextCell.size * 0.5) * dpr;

            let dx = newCx + (colLeftPx - oldCx) * scale;
            let dy = newCy + (rowTopPx - oldCy) * scale;
            const dw = sw * scale;
            const dh = sh * scale;

            if (Math.abs(scale - 1) < 1e-4) {
              if (Math.abs(dx - Math.round(dx)) < 1e-4) dx = Math.round(dx);
              if (Math.abs(dy - Math.round(dy)) < 1e-4) dy = Math.round(dy);
            }

            inkCtx.drawImage(
              prevInkCanvas,
              colLeftPx,
              rowTopPx,
              sw,
              sh,
              dx,
              dy,
              dw,
              dh
            );
          }

          colLeftPx = colRightPx;
        }

        rowTopPx = rowBottomPx;
      }

      inkCtx.restore();

    }

    lastTraceLayout = {
      cssW: layout.cssW,
      cssH: layout.cssH,
      penCssH: layout.penCssH,
      cells: layout.cells.map((cell) => ({
            ch: cell.ch,
            x: cell.x,
            y: cell.y,
            size: cell.size,
          })),
    };

    compositeTrace(null);
  }

  const initialWidth =
    trace.getBoundingClientRect?.().width ||
    trace.clientWidth ||
    demoHostWidth ||
    680;
  setupTraceGeometry(initialWidth);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      if (destroyed || activePointerId !== null) return;
      const entry = entries[0];
      const measured = Math.round(
        entry?.contentRect?.width || trace.getBoundingClientRect?.().width || 0,
      );
      if (measured >= 160 && Math.abs(measured - currentCssWidth) > 8) {
        setupTraceGeometry(measured);
      }
    });
    resizeObserver.observe(trace);
  }

  function eventToCanvasSample(evt) {
    const rect = trace.getBoundingClientRect();
    const scaleX = rect.width > 0 ? trace.width / rect.width : dpr;
    const scaleY = rect.height > 0 ? trace.height / rect.height : dpr;
    const hasPenPressure =
      evt.pointerType === 'pen' && Number.isFinite(evt.pressure) && evt.pressure > 0;

    return {
      x: (evt.clientX - rect.left) * scaleX,
      y: (evt.clientY - rect.top) * scaleY,
      t: Number.isFinite(evt.timeStamp) ? evt.timeStamp : performance.now(),
      pressure: hasPenPressure ? evt.pressure : 0.5,
      hasPenPressure,
    };
  }

  function releaseCaptureSafely(pointerId) {
    try {
      if (trace.hasPointerCapture?.(pointerId)) {
        trace.releasePointerCapture(pointerId);
      }
    } catch {
      // 이미 해제된 포인터 캡처 예외 무시
    }
  }

  function onPointerDown(evt) {
    if (destroyed) return;
    if (evt.pointerType === 'mouse' && evt.button !== 0) return;
    if (activePointerId !== null) {
      if (evt.cancelable) evt.preventDefault();
      return;
    }
    if (evt.pointerType === 'touch' && evt.isPrimary === false) {
      if (evt.cancelable) evt.preventDefault();
      return;
    }

    if (evt.cancelable) evt.preventDefault();

    activePointerId = evt.pointerId;
    try {
      trace.setPointerCapture?.(evt.pointerId);
    } catch {
      // 합성 이벤트 등 캡처 미지원 환경 대응
    }

    const firstSample = eventToCanvasSample(evt);
    activeSamples = [firstSample];
    const preview = buildFreehandStroke(activeSamples, dpr, false);
    compositeTrace(preview);
  }

  function onPointerMove(evt) {
    if (destroyed || evt.pointerId !== activePointerId || !activeSamples) return;
    if (evt.cancelable) evt.preventDefault();

    const coalesced =
      typeof evt.getCoalescedEvents === 'function'
        ? evt.getCoalescedEvents()
        : null;
    const sourceEvents = coalesced && coalesced.length > 0 ? coalesced : [evt];
    const minStep = 1.2 * dpr;

    let added = false;
    for (const item of sourceEvents) {
      const sample = eventToCanvasSample(item);
      const last = activeSamples[activeSamples.length - 1];
      if (Math.hypot(sample.x - last.x, sample.y - last.y) >= minStep) {
        activeSamples.push(sample);
        added = true;
      }
    }

    if (added) {
      const preview = buildFreehandStroke(activeSamples, dpr, false);
      compositeTrace(preview);
    }
  }

  function finishActiveStroke(evt) {
    if (destroyed || evt.pointerId !== activePointerId || !activeSamples) return;
    if (evt.cancelable) evt.preventDefault();

    const endSample = eventToCanvasSample(evt);
    const last = activeSamples[activeSamples.length - 1];
    if (Math.hypot(endSample.x - last.x, endSample.y - last.y) >= 0.4 * dpr) {
      activeSamples.push(endSample);
    }

    const committed = buildFreehandStroke(activeSamples, dpr, true);
    if (committed) {
      const inkCtx = inkCanvas.getContext('2d');
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.fillStyle = COLOR_INK;
      nib(inkCtx, committed.p, committed.K, { h: tracePenH });
      hasInk = true;
    }

    const pid = activePointerId;
    activePointerId = null;
    activeSamples = null;
    releaseCaptureSafely(pid);
    compositeTrace(null);
  }

  function cancelActiveStroke(evt) {
    if (evt.pointerId !== activePointerId) return;
    const pid = activePointerId;
    activePointerId = null;
    activeSamples = null;
    releaseCaptureSafely(pid);
    if (!destroyed) {
      compositeTrace(null);
    }
  }

  trace.addEventListener('pointerdown', onPointerDown, { signal, passive: false });
  trace.addEventListener('pointermove', onPointerMove, { signal, passive: false });
  trace.addEventListener('pointerup', finishActiveStroke, { signal, passive: false });
  trace.addEventListener('pointercancel', cancelActiveStroke, { signal });
  trace.addEventListener('lostpointercapture', cancelActiveStroke, { signal });
  trace.addEventListener(
    'contextmenu',
    (evt) => {
      if (evt.cancelable) evt.preventDefault();
    },
    { signal },
  );

  function clear() {
    if (destroyed) return;
    if (activePointerId !== null) {
      const pid = activePointerId;
      activePointerId = null;
      activeSamples = null;
      releaseCaptureSafely(pid);
    }
    const inkCtx = inkCanvas.getContext('2d');
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
    hasInk = false;
    compositeTrace(null);
  }

  function ink() {
    if (!hasInk) return null;
    return cloneTransparentCanvas(inkCanvas);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stopDemoAnimation();
    if (activePointerId !== null) {
      releaseCaptureSafely(activePointerId);
      activePointerId = null;
      activeSamples = null;
    }
    abortController.abort();
    resizeObserver?.disconnect();
  }

  // 처음 자동 시연 재생
  replay();

  return { replay, clear, ink, destroy };
}

/**
 * 로컬 등록된 Inter Tight(300/800)와 SUIT(300/800) 폰트를 외부 통신 없이 대기한다.
 */
async function ensureLocalCardFonts(hangulSample, originalSample) {
  if (
    typeof document === 'undefined' ||
    !document.fonts ||
    typeof document.fonts.load !== 'function' ||
    !document.fonts.ready
  ) {
    throw new Error('로컬 카드 글꼴 로딩 API를 사용할 수 없습니다.');
  }

  const hangulText = String(hangulSample ?? '').trim();
  const originalText = String(originalSample ?? '').trim();

  const targets = [];
  if (hangulText) {
    targets.push({ spec: '800 16px "SUIT"', sample: hangulText });
  }
  if (originalText) {
    targets.push({ spec: '300 16px "Inter Tight"', sample: originalText });
  }

  if (targets.length === 0) {
    throw new Error('카드 글꼴을 확인할 문자열이 비어 있습니다.');
  }

  const TIMEOUT_MS = 12000;
  let timerId = null;

  const loadAllFonts = async () => {
    const faceGroups = await Promise.all(
      targets.map(({ spec, sample }) => document.fonts.load(spec, sample))
    );

    for (const faces of faceGroups) {
      if (!Array.isArray(faces) || faces.length === 0) {
        throw new Error('일치하는 로컬 카드 글꼴 결과가 비어 있습니다.');
      }
      await Promise.all(
        faces.map((face) => (face && face.loaded ? face.loaded : Promise.resolve(face)))
      );
      if (faces.some((face) => !face || (face.status && face.status !== 'loaded'))) {
        throw new Error('로컬 카드 글꼴 로딩에 실패했습니다.');
      }
    }

    await document.fonts.ready;
  };

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error('로컬 카드 글꼴 로딩이 제한 시간 12초를 초과했습니다.'));
    }, TIMEOUT_MS);
  });

  const task = loadAllFonts();
  task.catch(() => {});

  try {
    await Promise.race([task, timeoutPromise]);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

/**
 * measureText 기반으로 실제 좌우 오버행까지 고려한 텍스트 폭을 구한다.
 */
function measureExactWidth(ctx, text) {
  if (!text) return 0;
  const m = ctx.measureText(text);
  const bboxWidth =
    (Number.isFinite(m.actualBoundingBoxLeft) ? Math.max(0, m.actualBoundingBoxLeft) : 0) +
    (Number.isFinite(m.actualBoundingBoxRight) ? Math.max(0, m.actualBoundingBoxRight) : 0);
  return Math.max(m.width || 0, bboxWidth);
}

/**
 * 원래 이름(몽골 키릴·라틴)이 길 때 공백 기준으로 균형 있게 줄을 나눈다.
 */
function splitOriginalLines(ctx, text, weight, family, probeSize, maxWidth) {
  const clean = String(text ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  ctx.font = `${weight} ${probeSize}px ${family}`;
  if (measureExactWidth(ctx, clean) <= maxWidth) {
    return [clean];
  }

  const words = clean.split(' ');
  if (words.length >= 2) {
    let bestPair = null;
    let bestMax = Infinity;
    for (let i = 1; i < words.length; i += 1) {
      const left = words.slice(0, i).join(' ');
      const right = words.slice(i).join(' ');
      const wMax = Math.max(measureExactWidth(ctx, left), measureExactWidth(ctx, right));
      if (wMax < bestMax) {
        bestMax = wMax;
        bestPair = [left, right];
      }
    }
    if (bestPair && bestMax <= maxWidth * 1.45) {
      return bestPair;
    }

    // 3줄 이하 그리디 줄바꿈
    const lines = [];
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (measureExactWidth(ctx, candidate) <= maxWidth || lines.length >= 2) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
    return lines;
  }

  return [clean];
}

/**
 * 주어진 줄 배열이 maxWidth를 절대 넘지 않도록 폰트 크기를 맞추고 실제 상하 메트릭을 계산한다.
 */
function fitTextBlock(ctx, lines, { weight, family, maxFontSize, lineGapRatio, maxWidth }) {
  if (!lines || lines.length === 0) {
    return { fontSize: 0, totalHeight: 0, lines: [] };
  }

  const activeLines = [...lines];

  const fitsAt = (size) => {
    ctx.font = `${weight} ${size}px ${family}`;
    for (const line of activeLines) {
      if (measureExactWidth(ctx, line) > maxWidth) return false;
    }
    return true;
  };

  let low = 8;
  let high = Math.max(low, Math.floor(maxFontSize));
  let chosen = low;

  if (fitsAt(high)) {
    chosen = high;
  } else {
    while (low <= high) {
      const mid = Math.floor((low + high) * 0.5);
      if (fitsAt(mid)) {
        chosen = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
  }

  // 공백 없는 초장문 문자열이 최소 폰트에서도 넘칠 경우 문자 단위로 안전 분할
  ctx.font = `${weight} ${chosen}px ${family}`;
  const safeLines = [];
  for (const line of activeLines) {
    if (measureExactWidth(ctx, line) <= maxWidth) {
      safeLines.push(line);
      continue;
    }
    let chunk = '';
    for (const ch of [...line]) {
      const next = chunk + ch;
      if (chunk && measureExactWidth(ctx, next) > maxWidth) {
        safeLines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    if (chunk) safeLines.push(chunk);
  }

  ctx.font = `${weight} ${chosen}px ${family}`;
  const lineGap = Math.round(chosen * lineGapRatio);
  const metrics = safeLines.map((text) => {
    const m = ctx.measureText(text);
    const ascent =
      Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
        ? m.actualBoundingBoxAscent
        : chosen * 0.78;
    const descent =
      Number.isFinite(m.actualBoundingBoxDescent) && m.actualBoundingBoxDescent > 0
        ? m.actualBoundingBoxDescent
        : chosen * 0.22;
    return { text, ascent, descent, height: ascent + descent };
  });

  let totalHeight = 0;
  for (let i = 0; i < metrics.length; i += 1) {
    totalHeight += metrics[i].height;
    if (i > 0) totalHeight += lineGap;
  }

  return {
    fontSize: chosen,
    weight,
    family,
    lineGap,
    totalHeight,
    lines: metrics,
  };
}

/**
 * 계산된 텍스트 블록을 중앙 정렬로 정확히 topY부터 그린다.
 */
function drawFittedTextBlock(ctx, block, centerX, topY) {
  if (!block || block.lines.length === 0) return topY;

  ctx.save();
  ctx.fillStyle = COLOR_INK;
  ctx.font = `${block.weight} ${block.fontSize}px ${block.family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  let cursorY = topY;
  for (let i = 0; i < block.lines.length; i += 1) {
    const item = block.lines[i];
    const baselineY = cursorY + item.ascent;
    ctx.fillText(item.text, centerX, baselineY);
    cursorY += item.height + (i < block.lines.length - 1 ? block.lineGap : 0);
  }

  ctx.restore();
  return cursorY;
}

/**
 * 투명 잉크 캔버스에서 실제 필기 영역의 바운딩 박스를 찾고 순흑(#0a0a0a)으로 정규화한 레이어를 반환한다.
 */
function extractNormalizedInk(inkSource) {
  if (!inkSource || !inkSource.width || !inkSource.height) return null;

  const w = inkSource.width;
  const h = inkSource.height;
  const pure = document.createElement('canvas');
  pure.width = w;
  pure.height = h;
  const pCtx = pure.getContext('2d');
  pCtx.drawImage(inkSource, 0, 0);

  const { data } = pCtx.getImageData(0, 0, w, h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y += 1) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += 1) {
      if (data[rowOffset + x * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  // 안티앨리어싱 알파는 유지하면서 색상을 순흑(#0a0a0a)으로 고정
  pCtx.globalCompositeOperation = 'source-in';
  pCtx.fillStyle = COLOR_INK;
  pCtx.fillRect(0, 0, w, h);

  const pad = Math.max(4, Math.round(Math.min(w, h) * 0.02));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const ex = Math.min(w, maxX + 1 + pad);
  const ey = Math.min(h, maxY + 1 + pad);

  return {
    canvas: pure,
    sx,
    sy,
    sw: Math.max(1, ex - sx),
    sh: Math.max(1, ey - sy),
  };
}

/**
 * 1px 수평 구분선을 픽셀 그리드에 맞춰 선명하게 그린다.
 */
function drawCrispHairline(ctx, x1, x2, y) {
  const crispY = Math.round(y) + 0.5;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(Math.round(x1), crispY);
  ctx.lineTo(Math.round(x2), crispY);
  ctx.lineWidth = 1;
  ctx.strokeStyle = COLOR_INK;
  ctx.stroke();
  ctx.restore();
}

/**
 * 한글 이름, 원래 이름(몽골 키릴·라틴), 손글씨 잉크로 1080x1350 흑백 미니멀 카드를 생성해 PNG data URL을 반환한다.
 */
export async function makeCard({ word, original, ink }) {
  const hangulGlyphs = toGlyphArray(word);
  const hangulRows = splitHangulRows(hangulGlyphs).map((row) => row.join(''));
  const cleanOriginal = String(original ?? '').trim().replace(/\s+/g, ' ');

  await ensureLocalCardFonts(hangulRows.join(''), cleanOriginal);

  const card = document.createElement('canvas');
  card.width = CARD_WIDTH;
  card.height = CARD_HEIGHT;
  const ctx = card.getContext('2d');

  // 순백 배경
  ctx.fillStyle = COLOR_PAPER;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const contentW = CARD_WIDTH - CARD_MARGIN_X * 2;
  const safeH = CARD_HEIGHT - CARD_MARGIN_Y * 2;
  const centerX = CARD_WIDTH * 0.5;

  const extractedInk = extractNormalizedInk(ink);
  const hasHandwriting = Boolean(extractedInk);
  const hasOriginal = cleanOriginal.length > 0;

  if (hasHandwriting) {
    // 손글씨 잉크가 있을 때: 상단 타이포그래피(800 한글 + 300 원문) + 1px 구조선 + 비율 보존 손글씨
    let baseHangulMax = hangulRows.length > 1 ? 116 : 144;
    let baseOrigMax = 52;
    let gapNames = hasOriginal ? 36 : 0;
    let gapRuleTop = 64;
    let gapRuleBottom = 68;

    let hangulBlock = null;
    let origBlock = null;
    let inkDrawW = 0;
    let inkDrawH = 0;
    let totalBlockH = 0;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      hangulBlock = fitTextBlock(ctx, hangulRows, {
        weight: 800,
        family: FONT_HANGUL,
        maxFontSize: baseHangulMax,
        lineGapRatio: 0.24,
        maxWidth: contentW,
      });

      const origLines = hasOriginal
        ? splitOriginalLines(ctx, cleanOriginal, 300, FONT_ORIGINAL, baseOrigMax, contentW)
        : [];

      origBlock = fitTextBlock(ctx, origLines, {
        weight: 300,
        family: FONT_ORIGINAL,
        maxFontSize: baseOrigMax,
        lineGapRatio: 0.28,
        maxWidth: contentW,
      });

      const headerH =
        hangulBlock.totalHeight +
        (hasOriginal ? gapNames + origBlock.totalHeight : 0) +
        gapRuleTop +
        1 +
        gapRuleBottom;

      const availableInkH = Math.max(180, Math.min(480, safeH - headerH));
      const scale = Math.min(
        contentW / extractedInk.sw,
        availableInkH / extractedInk.sh,
        1.35,
      );
      inkDrawW = extractedInk.sw * scale;
      inkDrawH = extractedInk.sh * scale;

      totalBlockH = headerH + inkDrawH;
      if (totalBlockH <= safeH) break;

      const shrink = Math.max(0.75, (safeH / totalBlockH) * 0.96);
      baseHangulMax = Math.max(42, Math.floor(baseHangulMax * shrink));
      baseOrigMax = Math.max(24, Math.floor(baseOrigMax * shrink));
      gapNames = Math.max(20, Math.floor(gapNames * shrink));
      gapRuleTop = Math.max(40, Math.floor(gapRuleTop * shrink));
      gapRuleBottom = Math.max(40, Math.floor(gapRuleBottom * shrink));
    }

    let cursorY = Math.max(CARD_MARGIN_Y, (CARD_HEIGHT - totalBlockH) * 0.5);

    cursorY = drawFittedTextBlock(ctx, hangulBlock, centerX, cursorY);
    if (hasOriginal) {
      cursorY += gapNames;
      cursorY = drawFittedTextBlock(ctx, origBlock, centerX, cursorY);
    }

    cursorY += gapRuleTop;
    drawCrispHairline(ctx, CARD_MARGIN_X, CARD_WIDTH - CARD_MARGIN_X, cursorY);
    cursorY += 1 + gapRuleBottom;

    const inkX = centerX - inkDrawW * 0.5;
    ctx.drawImage(
      extractedInk.canvas,
      extractedInk.sx,
      extractedInk.sy,
      extractedInk.sw,
      extractedInk.sh,
      inkX,
      cursorY,
      inkDrawW,
      inkDrawH,
    );
  } else {
    // 손글씨가 없을 때: 한글(800)과 원래 이름(300)이 1px 구분선을 사이에 두고 균형 있게 중앙 배치
    let baseHangulMax = hangulRows.length > 1 ? 138 : 172;
    let baseOrigMax = 58;
    let gapAboveRule = 68;
    let gapBelowRule = hasOriginal ? 64 : 0;

    let hangulBlock = null;
    let origBlock = null;
    let totalBlockH = 0;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      hangulBlock = fitTextBlock(ctx, hangulRows, {
        weight: 800,
        family: FONT_HANGUL,
        maxFontSize: baseHangulMax,
        lineGapRatio: 0.25,
        maxWidth: contentW,
      });

      const origLines = hasOriginal
        ? splitOriginalLines(ctx, cleanOriginal, 300, FONT_ORIGINAL, baseOrigMax, contentW)
        : [];

      origBlock = fitTextBlock(ctx, origLines, {
        weight: 300,
        family: FONT_ORIGINAL,
        maxFontSize: baseOrigMax,
        lineGapRatio: 0.28,
        maxWidth: contentW,
      });

      totalBlockH =
        hangulBlock.totalHeight +
        gapAboveRule +
        1 +
        (hasOriginal ? gapBelowRule + origBlock.totalHeight : 0);

      if (totalBlockH <= safeH) break;

      const shrink = Math.max(0.75, (safeH / totalBlockH) * 0.96);
      baseHangulMax = Math.max(48, Math.floor(baseHangulMax * shrink));
      baseOrigMax = Math.max(24, Math.floor(baseOrigMax * shrink));
      gapAboveRule = Math.max(42, Math.floor(gapAboveRule * shrink));
      gapBelowRule = hasOriginal ? Math.max(40, Math.floor(gapBelowRule * shrink)) : 0;
    }

    let cursorY = Math.max(CARD_MARGIN_Y, (CARD_HEIGHT - totalBlockH) * 0.5);

    cursorY = drawFittedTextBlock(ctx, hangulBlock, centerX, cursorY);
    cursorY += gapAboveRule;

    drawCrispHairline(ctx, CARD_MARGIN_X, CARD_WIDTH - CARD_MARGIN_X, cursorY);
    cursorY += 1;

    if (hasOriginal) {
      cursorY += gapBelowRule;
      drawFittedTextBlock(ctx, origBlock, centerX, cursorY);
    }
  }

  return card.toDataURL('image/png');
}
