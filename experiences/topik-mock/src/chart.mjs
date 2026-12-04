// 그래프 그리기 — 문항의 수치 자료(작성덧장 1절 그래프 꼴)를 SVG 나무로 만든다. 그림 파일을 쓰지 않으므로 지문 · 해설의 수치와 어긋나지 않는다.
// 시험지 꼴(막대 · 꺾은선 · 원)을 그대로 두고 먹과 회갈만 쓴다. 표시점은 작은 네모이고 원 그래프에 구멍(도넛)을 내지 않는다.
// chartTree(spec) → { tag, attrs, children }(DOM 없음, 시험이 그대로 본다), renderTree(tree, document) → SVG 요소.
// 스타일은 app.css의 .ch-* 클래스가 맡고, 여기서는 SVG 속성(fill · stroke · x · y)만 쓴다(인라인 style 없음, CSP).

const INK = '#161513', MUTE = '#7a746b', LINE = '#bcb5a9', GROOVE = '#E5DFD5', CARD = '#FBF9F4';
const PIE_FILLS = [INK, MUTE, LINE, GROOVE, CARD];

const el = (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.flat().filter(child => child != null && child !== false) });
// 소수는 유효숫자 12자리까지만 적는다(계산하며 붙은 꼬리를 떼고, 아주 작은 값도 1e-8 꼴로 쓰지 않는다).
const fmt = n => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumSignificantDigits: 12, useGrouping: false }));
// 글 폭 어림: 한글 1, 숫자 · 영문 0.6, 나머지 0.5(글자 크기 배수).
export const textWidth = (text, size) => [...String(text)].reduce((w, ch) => w + (/[ㄱ-힣]/u.test(ch) ? 1 : /[0-9A-Za-z]/.test(ch) ? 0.6 : 0.5), 0) * size;

export function checkChart(spec) {
  const problems = [];
  if (!spec || typeof spec !== 'object') return ['그래프 자료가 없다'];
  if (!['bar', 'line', 'pie'].includes(spec.type)) problems.push(`그래프 꼴 ${spec.type}`);
  if (!spec.title) problems.push('제목이 없다');
  if (!Array.isArray(spec.categories) || spec.categories.length < 2) problems.push('가름(categories)이 둘보다 적다');
  const seriesList = Array.isArray(spec.series) ? spec.series : [];
  if (!seriesList.length) problems.push('계열이 없다');
  const max = spec.type === 'line' ? 2 : 1;
  if (seriesList.length > max) problems.push(`${spec.type}는 계열 ${max}개까지`);
  for (const s of seriesList) {
    if (!s || typeof s !== 'object') { problems.push('계열 꼴이 아니다'); continue; }
    if (!Array.isArray(s.values) || s.values.length !== (spec.categories || []).length) problems.push(`계열 ${s.name || ''}의 값 수가 가름 수와 다르다`);
    else if (!s.values.every(v => Number.isFinite(v) && v >= 0)) problems.push(`계열 ${s.name || ''}에 0보다 작거나 수가 아닌 값`);
  }
  if (spec.type === 'pie' && Array.isArray(seriesList[0]?.values) && seriesList[0].values.every(Number.isFinite)) {
    const sum = seriesList[0].values.reduce((a, v) => a + v, 0);
    if (!(sum > 0)) problems.push('원 그래프 값의 합이 0이다');
    else if (spec.unit === '%' && Math.abs(sum - 100) > 0.05) problems.push(`원 그래프 합이 ${sum}%`);
  }
  if (spec.type === 'pie' && (spec.categories || []).length > PIE_FILLS.length) problems.push(`원 그래프 가름은 ${PIE_FILLS.length}개까지`);
  if (spec.source != null && !/가상/.test(spec.source)) problems.push('출처에 「가상」이 없다');
  return problems;
}

// 눈금: 0부터 최댓값을 덮는 깔끔한 간격 4~6칸.
export function ticks(maxValue) {
  if (!(maxValue > 1e-12)) return [0, 1];
  const raw = maxValue / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * pow).find(s => raw <= s) || 10 * pow;
  return Array.from({ length: Math.ceil(maxValue / step - 1e-9) + 1 }, (_, k) => k * step);
}

function frame(spec, w, h, compact) {
  const parts = [];
  const titleSize = compact ? 13 : 15;
  if (!compact) parts.push(el('text', { x: w / 2, y: 22, 'text-anchor': 'middle', class: 'ch-title' }, spec.title));
  else parts.push(el('text', { x: w / 2, y: 16, 'text-anchor': 'middle', class: 'ch-title ch-small' }, spec.title));
  if (spec.source && !compact) parts.push(el('text', { x: w - 8, y: h - 6, 'text-anchor': 'end', class: 'ch-note' }, spec.source));
  return { parts, top: compact ? 30 + (spec.unit ? 10 : 0) : 44 + (spec.unit ? 4 : 0), titleSize };
}

function axisChart(spec, { compact, low }) {
  const w = compact ? 300 : 560, h = low ? 160 : compact ? 210 : 320;
  const { parts, top } = frame(spec, w, h, compact);
  const values = spec.series.flatMap(s => s.values);
  const scale = ticks(Math.max(...values));
  const maxTick = scale.at(-1);
  const left = compact ? 34 : 52, right = compact ? 10 : 20, bottom = compact ? 30 : 48;
  const plotW = w - left - right, plotH = h - top - bottom;
  const y = v => top + plotH - (v / maxTick) * plotH;
  const n = spec.categories.length, band = plotW / n;
  const x = i => left + band * (i + 0.5);
  if (spec.unit) parts.push(el('text', { x: left - (compact ? 4 : 8), y: top - (compact ? 6 : 12), 'text-anchor': 'start', class: compact ? 'ch-note ch-small' : 'ch-note' }, `(단위: ${spec.unit})`));
  for (const v of scale) {
    parts.push(el('line', { x1: left, x2: w - right, y1: y(v), y2: y(v), stroke: v === 0 ? INK : GROOVE, 'stroke-width': v === 0 ? 1.2 : 1 }));
    parts.push(el('text', { x: left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'ch-num' }, fmt(v)));
  }
  spec.categories.forEach((c, i) => parts.push(el('text', { x: x(i), y: top + plotH + (compact ? 16 : 20), 'text-anchor': 'middle', class: compact ? 'ch-cat ch-small' : 'ch-cat' }, c)));
  if (spec.type === 'bar') {
    const bw = Math.min(compact ? 26 : 44, band * 0.5);
    spec.series[0].values.forEach((v, i) => {
      parts.push(el('rect', { x: x(i) - bw / 2, y: y(v), width: bw, height: Math.max(0, top + plotH - y(v)), fill: INK }));
      if (!compact) parts.push(el('text', { x: x(i), y: y(v) - 6, 'text-anchor': 'middle', class: 'ch-num ch-val' }, fmt(v)));
    });
  } else {
    spec.series.forEach((s, k) => {
      const points = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      parts.push(el('polyline', { points, fill: 'none', stroke: k === 0 ? INK : MUTE, 'stroke-width': compact ? 1.6 : 2, 'stroke-dasharray': k === 0 ? null : '6 4', 'stroke-linejoin': 'round' }));
      s.values.forEach((v, i) => {
        const size = compact ? 5 : 6;
        parts.push(el('rect', { x: x(i) - size / 2, y: y(v) - size / 2, width: size, height: size, fill: k === 0 ? INK : MUTE }));
        const other = spec.series.length > 1 ? spec.series[1 - k].values[i] : -Infinity;
        const above = v > other || (v === other && k === 0);
        if (compact) return;
        // 낮은 쪽 값은 점 아래에 적는다. 바닥 가까운 점은 아래에 적으면 가로축 이름에 닿으므로(값 0이면 3px), 다른 계열의 글과 14px 넘게 떨어지면 점 위에,
        // 아니면 점 옆에 적는다. 옆으로 비킬 때는 위 계열의 글(점 위 가운데) 반 폭만큼 더 비키고, 그림 오른쪽 끝을 넘으면 왼쪽에 적는다.
        let tx = x(i), ty = y(v) + (above ? -9 : 17), anchor = 'middle';
        if (!above && ty > top + plotH + 20 - 14) {
          if (y(v) - y(other) >= 14) ty = y(v) - 9;
          else {
            const aside = Math.max(8, textWidth(fmt(other), 12) / 2 + 4);
            ty = y(v) - 6;
            if (x(i) + aside + textWidth(fmt(v), 12) <= w - 2) { tx = x(i) + aside; anchor = 'start'; } else { tx = x(i) - aside; anchor = 'end'; }
          }
        }
        parts.push(el('text', { x: tx, y: ty, 'text-anchor': anchor, class: 'ch-num ch-val' }, fmt(v)));
      });
    });
    if (spec.series.length > 1) {
      let lx = w - right - (compact ? 4 : 8);
      const ly = compact ? top - 6 : top - 14;
      for (let k = spec.series.length - 1; k >= 0; k--) {
        const name = spec.series[k].name;
        const tw = textWidth(name, 13);
        lx -= tw;
        parts.push(el('text', { x: lx, y: ly + 4, class: compact ? 'ch-note ch-small' : 'ch-note' }, name));
        lx -= 24;
        parts.push(el('line', { x1: lx, x2: lx + 18, y1: ly, y2: ly, stroke: k === 0 ? INK : MUTE, 'stroke-width': 2, 'stroke-dasharray': k === 0 ? null : '6 4' }));
        lx -= 14;
      }
    }
  }
  return el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'ch', role: 'img', 'aria-label': chartText(spec) }, parts);
}

function pieChart(spec, { compact }) {
  const w = compact ? 300 : 560, h = compact ? 210 : 320;
  const { parts, top } = frame(spec, w, h, compact);
  const values = spec.series[0].values, total = values.reduce((a, b) => a + b, 0) || 1;
  const r = compact ? 62 : 96, cx = compact ? 110 : 200, cy = top + (h - top - (compact ? 10 : 26)) / 2;
  let angle = -Math.PI / 2;
  values.forEach((v, i) => {
    const sweep = (v / total) * Math.PI * 2;
    const a0 = angle, a1 = angle + sweep;
    angle = a1;
    const p = a => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const large = sweep > Math.PI ? 1 : 0;
    if (sweep <= 0) return;
    const d = sweep >= Math.PI * 2 - 1e-9 ? `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0` : `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
    parts.push(el('path', { d, fill: PIE_FILLS[i], stroke: INK, 'stroke-width': 1 }));
  });
  // 범례는 오른쪽에 네모 + 이름 + 값(색에만 기대지 않게 값을 글로 적는다)
  const lx = compact ? 196 : 340;
  const gap = compact ? 22 : 30;
  const ly0 = cy - ((values.length - 1) * gap) / 2;
  spec.categories.forEach((c, i) => {
    const yy = ly0 + i * gap;
    parts.push(el('rect', { x: lx, y: yy - 9, width: 12, height: 12, fill: PIE_FILLS[i], stroke: INK, 'stroke-width': 1 }));
    parts.push(el('text', { x: lx + 20, y: yy + 2, class: compact ? 'ch-cat ch-small' : 'ch-cat' }, c));
    parts.push(el('text', { x: w - (compact ? 8 : 24), y: yy + 2, 'text-anchor': 'end', class: 'ch-num ch-val' }, `${fmt(values[i])}${spec.unit || ''}`));
  });
  return el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'ch', role: 'img', 'aria-label': chartText(spec) }, parts);
}

// compact는 보기에 넣는 작은 그래프, low는 폰에서 보기 넷을 한 줄에 하나씩 놓을 때 쓰는 낮은 그래프다.
export function chartTree(spec, { compact = false, low = false } = {}) {
  return spec.type === 'pie' ? pieChart(spec, { compact }) : axisChart(spec, { compact, low: compact && low });
}

// 화면 낭독기와 해설용 글: 「막대그래프, 제목. 가름 값단위, …」.
export function chartText(spec) {
  const kind = { bar: '막대그래프', line: '꺾은선그래프', pie: '원그래프' }[spec.type] || '그래프';
  const unit = spec.unit || '';
  const series = spec.series.map(s => `${spec.series.length > 1 ? `${s.name}: ` : ''}${spec.categories.map((c, i) => `${c} ${fmt(s.values[i])}${unit}`).join(', ')}`).join('. ');
  return `${kind}, ${spec.title}. ${series}`;
}

// 브라우저: 나무를 SVG 요소로. 글은 textContent로만 넣는다.
export function renderTree(tree, doc = globalThis.document) {
  const NS = 'http://www.w3.org/2000/svg';
  const make = node => {
    if (typeof node === 'string' || typeof node === 'number') return doc.createTextNode(String(node));
    const element = doc.createElementNS(NS, node.tag);
    for (const [key, value] of Object.entries(node.attrs || {})) if (value != null) element.setAttribute(key, String(value));
    for (const child of node.children || []) element.append(make(child));
    return element;
  };
  return make(tree);
}
