'use strict';

function paragraph(text, inTable = false, level = null) {
  return { text, inTable, level, toc: false, empty: false };
}

// Normalize to the predominant baseline direction. /Rotate and text matrices need
// not agree, e.g. a landscape sheet may store all its text at a 90-degree angle.
function positions(items) {
  const counts = [0, 0, 0, 0];
  for (const item of items) {
    const [a, b] = item.transform;
    const quadrant = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) + 4) % 4;
    counts[quadrant] += item.str.length;
  }
  const dir = counts.indexOf(Math.max(...counts));
  const dx = [1, 0, -1, 0][dir], dy = [0, 1, 0, -1][dir];
  return items.map(item => {
    const [, , , , tx, ty] = item.transform;
    const x = tx * dx + ty * dy;
    return { text: item.str, x, end: x + Math.abs(item.width), y: tx * dy - ty * dx,
      h: Math.max(1, Math.abs(item.height)), id: item.markId };
  });
}

function rowsOf(items) {
  const rows = [];
  for (const item of items.slice().sort((a, b) => a.y - b.y || a.x - b.x)) {
    let row = rows.at(-1);
    if (!row || item.y - row.y > Math.min(item.h, row.h) * 0.4) {
      rows.push(row = { y: item.y, h: item.h, items: [] });
    }
    row.items.push(item);
  }
  return rows.map(row => {
    const cells = [];
    for (const item of row.items.sort((a, b) => a.x - b.x)) {
      let cell = cells.at(-1);
      const gap = cell ? item.x - cell.end : Infinity;
      if (!item.text.trim()) {
        if (cell && gap < item.h && item.end - item.x < item.h * 1.7 && !/\s$/.test(cell.text)) cell.text += ' ';
        continue;
      }
      if (!cell || gap > item.h * 1.7) {
        cells.push(cell = { x: item.x, end: item.end, text: item.text, h: item.h });
      } else {
        if (gap > item.h * 0.14 && !/\s$/.test(cell.text) && !/^\s/.test(item.text)) cell.text += ' ';
        cell.text += item.text;
        cell.end = Math.max(item.end, cell.end);
      }
    }
    return { y: row.y, h: row.h, cells };
  }).filter(row => row.cells.length);
}

function rowParagraph(row) {
  return paragraph(row.cells.map(c => c.text.trim()).join('\t'), row.cells.length > 1);
}

// In untagged files there is no paragraph or column order. Find a persistent
// vertical gutter, treating rows that span it as headings or section breaks.
function geometric(items) {
  const rows = rowsOf(items);
  if (rows.length < 2) return rows.map(rowParagraph);
  let xMin = Infinity, xMax = -Infinity;
  for (const row of rows) for (const cell of row.cells) {
    xMin = Math.min(xMin, cell.x);
    xMax = Math.max(xMax, cell.end);
  }
  const middle = (xMin + xMax) / 2, width = xMax - xMin;
  let split = null, best = 0;
  for (let i = 7; i <= 33; i++) {
    const x = xMin + width * i / 40;
    let left = 0, right = 0, cross = 0;
    for (const row of rows) {
      if (row.cells.some(c => c.x < x + 4 && c.end > x - 4)) cross++;
      if (row.cells.some(c => c.end <= x - 4)) left++;
      if (row.cells.some(c => c.x >= x + 4)) right++;
    }
    const score = Math.min(left, right) - cross * 0.75 - Math.abs(x - middle) / Math.max(width, 1);
    if (Math.min(left, right) >= 2 && score > best) { best = score; split = x; }
  }
  if (split === null) return rows.map(rowParagraph);

  const result = [];
  let band = [];
  function flush() {
    if (!band.length) return;
    const left = [], right = [];
    let paired = 0, numeric = 0;
    for (const row of band) {
      const a = row.cells.filter(c => c.end <= split);
      const b = row.cells.filter(c => c.x >= split);
      if (a.length && b.length) paired++;
      if (b.some(c => /^[\s\d₩$.,%()+-]+(?:원|명|건|개|만\s?원|억\s?원)?$/u.test(c.text))) numeric++;
      if (a.length) left.push({ cells: a });
      if (b.length) right.push({ cells: b });
    }
    const short = band.every(r => r.cells.every(c => c.text.trim().length <= 12));
    const tabular = paired >= band.length * 0.65 &&
      (short || numeric >= paired / 2 || band.some(r => r.cells.length >= 3));
    const ordered = left.length >= 2 && right.length >= 2 && !tabular ? [...left, ...right] : band;
    for (const row of ordered) result.push(rowParagraph(row));
    band = [];
  }
  for (const row of rows) {
    if (row.cells.some(c => c.x < split && c.end > split)) {
      flush();
      result.push(rowParagraph(row));
    } else {
      if (band.length && row.y - band.at(-1).y > Math.max(row.h, band.at(-1).h) * 2.7) flush();
      band.push(row);
    }
  }
  flush();
  return result;
}

// Prefer author-provided logical order when it accounts for every text object.
// Partially tagged PDFs fall back as a whole so untagged cells are never lost.
function tagged(items, tree) {
  if (!tree || items.some(i => !i.id)) return null;
  const byId = new Map();
  for (const item of items) {
    if (!byId.has(item.id)) byId.set(item.id, []);
    byId.get(item.id).push(item);
  }
  const used = new Set(), result = [];
  let group = [], previousBlock, inTable = false, level = null;
  function flush() {
    if (!group.length) return;
    const rows = rowsOf(group);
    if (rows.length) result.push(paragraph(rows.map(r => r.cells.map(c => c.text.trim()).join(' ')).join(' '), inTable, level));
    group = [];
  }
  const stack = [{ node: tree, block: tree, inCell: false, heading: null }];
  let visits = 0;
  while (stack.length) {
    const { node, block, inCell, heading } = stack.pop();
    if (++visits > 300000) return null;
    if (node.type === 'content') {
      const found = byId.get(node.id);
      if (!found || used.has(node.id)) continue;
      if (block !== previousBlock) flush();
      previousBlock = block;
      inTable = inCell;
      level = heading;
      for (const item of found) group.push(item);
      used.add(node.id);
      continue;
    }
    const cell = inCell || node.role === 'TD' || node.role === 'TH';
    const semanticBlock = /^(P|H[1-6]?|TD|TH|LI|Caption|Figure|LBody)$/.test(node.role) ? node : block;
    const nextHeading = /^H[1-6]$/.test(node.role) ? Number(node.role[1]) - 1 : heading;
    for (let i = (node.children || []).length - 1; i >= 0; i--) {
      stack.push({ node: node.children[i], block: semanticBlock, inCell: cell, heading: nextHeading });
    }
  }
  flush();
  return used.size === byId.size && result.length ? result : null;
}

module.exports = function pageParagraphs(items, tree) {
  const positioned = positions(items);
  return tagged(positioned, tree) || geometric(positioned);
};
