'use strict';

const {isMeasuredValue,isRecordValue,isTabularValue} = require('./office-bizplan-pdf-values.cjs');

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
  const project = ([x,y]) => [x * dx + y * dy, x * dy - y * dx];
  const positioned = items.map((item, order) => {
    const [, , , , tx, ty] = item.transform;
    const x = tx * dx + ty * dy;
    return { text: item.str, x, end: x + Math.abs(item.width), y: tx * dy - ty * dx,
      h: Math.max(1, Math.abs(item.height)), font: item.fontName, id: item.markId, order };
  });
  return { positioned, project };
}

function rowsOf(items, taggedCells, textBlocks) {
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
      const tag = taggedCells?.get(item.order);
      const block = textBlocks?.get(item.order);
      if (!item.text.trim()) {
        if (cell && gap < item.h && item.end - item.x < item.h * 1.7 && !/\s$/.test(cell.text)) cell.text += ' ';
        continue;
      }
      if (!cell || gap > item.h * 1.7 || tag !== cell.tag || block !== cell.block) {
        cells.push(cell = { x: item.x, end: item.end, text: item.text, h: item.h, font: item.font,
          first: item.order, last: item.order });
        if (tag) cell.tag = tag;
        if (block) cell.block = block;
      } else {
        if (gap > item.h * 0.14 && !/\s$/.test(cell.text) && !/^\s/.test(item.text)) cell.text += ' ';
        cell.text += item.text;
        cell.end = Math.max(item.end, cell.end);
        cell.first = Math.min(cell.first, item.order);
        cell.last = Math.max(cell.last, item.order);
      }
    }
    return { y: row.y, h: row.h, cells };
  }).filter(row => row.cells.length);
}

function positionedRow(row,page) {
  const p = paragraph(row.cells.map(c => c.text.trim()).join('\t'));
  if (row.cells.length > 1) {
    p.pdfRow = { page, y: row.y, cells: row.cells.map(c => ({ x: c.x, text: c.text.trim().normalize('NFC') })) };
  }
  return p;
}

// Join cell-by-cell strokes along one axis, keeping the actual endpoints.
// An unrelated page rule or neighbouring table is not a vertical cell side.
function axisRules(rules, fixed) {
  const axis = 1-fixed, parts = [];
  for (const [a,b] of rules) {
    if (Math.abs(a[fixed]-b[fixed]) <= 1.5 && Math.abs(a[axis]-b[axis]) >= 2) {
      parts.push({at:(a[fixed]+b[fixed])/2,lo:Math.min(a[axis],b[axis]),hi:Math.max(a[axis],b[axis])});
    }
  }
  parts.sort((a,b) => a.at-b.at);
  const joined = [];
  for (let i=0; i<parts.length;) {
    let j=i+1;
    while (j<parts.length && parts[j].at-parts[i].at <= 1.5) j++;
    let last;
    for (const p of parts.slice(i,j).sort((a,b) => a.lo-b.lo)) {
      if (last && p.lo <= last.hi+1.5) last.hi = Math.max(last.hi,p.hi);
      else joined.push(last = {at:parts[i].at,lo:p.lo,hi:p.hi});
    }
    i=j;
  }
  return joined;
}

// A field separator belongs to the outer text, or to a single set of brackets
// enclosing the whole field. Colons in a title's notes belong to the note.
function hasFieldLabel(line) {
  const normalized = line.normalize('NFKC');
  if (!normalized.includes(':')) return false;
  // A clock after a date or AM/PM may be part of a heading. Without that
  // context, "품목 2:30 개" could be a separate field: keep its physical row.
  const text = normalized.replace(/((?:오전|오후|\d(?:년|월|일))\s*(?:[01]?\d|2[0-3])):[0-5]\d(?::[0-5]\d)?(?=$|[\s)\]}]|[,.](?:$|\s))/gu,'$1시');
  const closing = {'(':')','[':']','{':'}'};
  const frame = (end,eligible,separator) => ({end,eligible,separator,directText:false,hasLetter:false});
  const stack = [frame('',true,false)];
  for (const match of text.matchAll(/[()[\]{}:]|[^()[\]{}:]+/gu)) {
    const part = match[0];
    const current = stack.at(-1);
    if (Object.hasOwn(closing,part)) {
      // Leading brackets can enclose a field. Brackets after heading text
      // enclose an annotation, as in "매출 현황(기준: 2025년)".
      // Once a field separator is seen, its value can be enclosed at any depth.
      stack.push(frame(closing[part],current.eligible && !current.directText,current.separator));
    } else if (part === current.end && stack.length > 1) {
      stack.pop();
      const parent = stack.at(-1);
      parent.hasLetter ||= current.hasLetter;
    } else if (part === ':') {
      if (current.eligible && current.hasLetter && !text.startsWith('//',match.index+1)) current.separator = true;
    } else if (part.trim()) {
      if (current.separator) return true;
      current.directText = true;
      current.hasLetter ||= /\p{L}/u.test(part);
    }
  }
  return false;
}

function readRuledBand(band, xs, page, order) {
  const physical = [];
  const bounded = band.xs === xs && !band.partialDivider;
  // Several baselines between horizontal rules can be a wrapped cell, a list
  // or independent columns. Keep the suggested grouping and its source rows.
  const inferredRows = !bounded && band.rows.length > 1;
  const sourceRow = row => ({page,y:row.y,cells:row.cells.map(c => ({x:c.x,text:c.text.trim().normalize('NFC')}))});
  function located(row,fields) {
    const p = paragraph(fields.join('\t'),true);
    p.pdfRow = sourceRow(row);
    return p;
  }
  function confirmed(fields,rows) {
    if (rows.length === 1) return {...located(rows[0],fields),pdfOrderUncertain:inferredRows};
    return {...paragraph(fields.join('\t'),true),pdfRows:rows.map(sourceRow),pdfOrderUncertain:inferredRows};
  }
  let conflict = Boolean(band.partialDivider), columnConflict = false;
  for (const row of band.rows) {
    const fields = Array(xs.length-1).fill(''), bounds = Array(fields.length);
    let col = 0;
    for (const c of row.cells) {
      while (col+1 < fields.length && c.x >= xs[col+1]-1) col++;
      if ((!bounded && fields[col]) || c.x < xs[col]-2 || c.end > xs[col+1]+2) columnConflict = true;
      if (bounds[col]) bounds[col].end = Math.max(bounds[col].end,c.end);
      else bounds[col] = {x:c.x,end:c.end};
      fields[col] += (fields[col] ? ' ' : '') + c.text.trim();
    }
    physical.push({row,fields,bounds});
  }
  if (columnConflict) return physical.map(({row}) => located(row,row.cells.map(c => c.text.trim())));
  // The outer column assignment is uncertain. Keep each text fragment on its
  // own physical baseline even when the local grid allows cell lines to merge.
  if (order === 'estimated') return physical.map(({row,fields}) => located(row,fields));
  // Parenthesized negatives are separate observations. A trailing thousands
  // separator alone is not a complete amount.
  const numericValue = isRecordValue;
  const wrapsAmount = (first,next) => bounded && /^[₩$€+−-]?\s*\d{1,3}(?:,\d{3})*,$/u.test(first) &&
    /^\d{3}(?:,\d{3})*(?:\s*(?:%|원|만\s?원|억\s?원|명|개|건))?$/u.test(next);
  const appendField = (first,next) => first+(first && !wrapsAmount(first,next) ? ' ' : '')+next;
  function separateEntries(lines,col) {
    const values=lines.map(line=>line.fields[col]);
    // Compare the structure of serial values, including the words around
    // their numbers. A document-specific prefix need not be in a dictionary.
    const serials=new Set();
    for (const value of values) {
      if (numericValue(value) || !/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) continue;
      const key=value.normalize('NFKC').toLowerCase().replace(/\s+/gu,'').replace(/\p{Nd}+/gu,'#');
      if (serials.has(key)) return true;
      serials.add(key);
    }
    // A column containing just names or single tokens can be a vertical list.
    // Complete numeric observations are handled by the record splitter below.
    const date=s=>/^\d{4}(?:년\d{1,2}월\d{1,2}일|[-./]\d{1,2}[-./]\d{1,2}\.?)$/u.test(s.normalize('NFKC').replace(/\s+/gu,''));
    if (values.filter(date).length>1 && !values.every(numericValue)) return true;
    // A unit note can qualify a heading or a value, including an accounting
    // negative. If the previous line already names a field, keep both fields.
    const unitNote=s=>/^\(\s*단위\s*[:：]\s*[^()\s][^()]*\)$/u.test(s);
    if (values.length===2 && unitNote(values[1])) return hasFieldLabel(values[0]);
    if (values.every(s=>/^\([^()]+\)$/u.test(s)) && !values.every(numericValue)) return true;
    if (!values.every(s=>!/\s/u.test(s)) || values.filter(numericValue).length>=2) return false;
    return !values.slice(1).every((word,i)=>{
      if (wrapsAmount(values[i],word)) return true;
      const annotation=/^\((?:단위\s*:\s*)?([^()\d]+)\)$/u.exec(word);
      if (annotation && isMeasuredValue('1'+annotation[1])) return true;
      // A short word can wrap at the space in a narrow physical cell. When
      // both words would fit, the geometry also permits two independent names.
      if (!bounded) return false;
      const previous=lines[i].bounds[col], current=lines[i+1].bounds[col];
      const em=lines[i].row.h;
      // A shared start and visibly different right ends establish a left
      // indent. Other alignments can use the full width as text reflows.
      const fixedStart=Math.abs(previous.x-current.x)<=Math.min(1,em*0.06) &&
        Math.abs(previous.end-current.end)>em*0.4;
      const start=fixedStart?Math.min(previous.x,current.x):xs[col];
      // The two separate text objects supply no inter-word space width.
      // Only ink that already exceeds the available width proves a wrap.
      const inkWidth = (previous.end-previous.x) + (current.end-current.x);
      return inkWidth > xs[col+1]-start+1e-6;
    });
  }
  // Vertical alignment is independent for each physical cell. A single
  // wrapping column need not start or end on the same baseline as a label.
  if ((bounded || (band.alignedRecord && !band.partialDivider)) && physical.length >= 2) {
    const compact = physical.every(({row},i) => !i ||
      row.y-physical[i-1].row.y <= Math.max(row.h,physical[i-1].row.h)*1.65);
    if (compact) {
      const columns = xs.slice(1).map((_,k) => physical.map(p => p.fields[k]).filter(Boolean));
      const repeated = columns.filter(col => col.length>1);
      if (repeated.length === 1 && columns.some(col => col.length===1)) {
        const values = repeated[0];
        // Complete codes/dates on separate lines can be independent records.
        // Preserve their baselines when the surrounding cells cannot decide.
        const col=columns.indexOf(values);
        if (separateEntries(physical.filter(p=>p.fields[col]),col))
          return physical.map(({row,fields}) => located(row,fields));
        if (values.filter(numericValue).length<=1)
          return [confirmed(columns.map(col => col.reduce(appendField,'')),band.rows)];
      }
    }
  }
  const records = [];
  for (let i=0; i<physical.length; i++) {
    const {row,fields} = physical[i], prior = physical[i-1];
    if (!prior) { records.push({fields:fields.slice(),rows:[row]}); continue; }
    const dy = (row.y-prior.row.y) / Math.max(row.h,prior.row.h);
    const record = records.at(-1), previous = record.fields;
    // A repeated amount in the same column identifies a new observation even
    // if the label is blank. Widely separated, labelled lines also start rows.
    if (fields.some((s,k) => numericValue(s) && numericValue(previous[k])) ||
        (fields[0] && previous[0] && dy >= 1.8 && fields.slice(1).some(Boolean))) {
      records.push({fields:fields.slice(),rows:[row]});
    } else if (dy <= 1.65 && fields.every((s,k) => !s || wrapsAmount(previous[k],s) ||
        (previous[0] && !fields[0] && previous[k] && !numericValue(s) &&
          (!prior.fields[k] || !separateEntries([prior,physical[i]],k))))) {
      for (let k=0; k<fields.length; k++) if (fields[k]) {
        previous[k] = appendField(previous[k],fields[k]);
      }
      record.rows.push(row);
    } else {
      // The ink establishes column ownership but not the logical record break.
      conflict = true;
    }
  }
  return conflict ? physical.map(({row,fields}) => located(row,fields))
    : records.map(record => confirmed(record.fields,record.rows));
}

// Infer gutters from the whole horizontal strip sequence. Every row with the
// maximum number of fields contributes the left and right extent of each
// column, so right-aligned amounts do not depend on the width of a header.
const GRID_CELLS = 60000;
function keepSourceRows(run) {
  for (const band of run) band.unresolvedGrid = true;
}

function inferHorizontalGrid(run) {
  const multi = run.filter(b => b.rows.some(r => r.cells.length > 1));
  if (multi.length < 2) return;
  const rows = run.flatMap(b => b.rows);
  let count = 0;
  for (const row of rows) count = Math.max(count,row.cells.length);
  if (count * rows.length > GRID_CELLS) return keepSourceRows(run);
  const ranges = Array.from({length:count},() => ({left:Infinity,right:-Infinity,startMax:-Infinity,endMin:Infinity}));
  for (const row of rows) if (row.cells.length === count) {
    row.cells.forEach((c,i) => {
      ranges[i].left = Math.min(ranges[i].left,c.x);
      ranges[i].right = Math.max(ranges[i].right,c.end);
      ranges[i].startMax = Math.max(ranges[i].startMax,c.x-c.h*0.6);
      ranges[i].endMin = Math.min(ranges[i].endMin,c.end+c.h*0.6);
    });
  }
  // Extend a column to cover a sparse cell only when the existing ink
  // identifies a single owner. Overlapping columns cannot define a gutter.
  const evidence = ranges.map(r => ({...r}));
  const sparseCells = Array.from({length:count},() => []);
  for (const band of run) for (const row of band.rows) if (row.cells.length < count) {
    for (const c of row.cells) {
      // Both the minimum starts and maximum ends are monotone by ordinal.
      const left = c.x-c.h*0.6, right = c.end+c.h*0.6;
      let lo = 0, hi = count;
      while (lo < hi) {
        const mid = (lo+hi) >>> 1;
        if (evidence[mid].right <= left) lo = mid+1;
        else hi = mid;
      }
      if (lo === count || evidence[lo].left >= right || (lo+1 < count && evidence[lo+1].left < right)) {
        band.unresolvedGrid = true;
        continue;
      }
      const r = ranges[lo];
      sparseCells[lo].push(c);
      r.left = Math.min(r.left,c.x);
      r.right = Math.max(r.right,c.end);
    }
  }
  const gutters = [];
  // Two entirely disjoint ink positions at the same ordinal might also
  // represent different columns which are never both filled on one row.
  // A centered heading may not touch any right-aligned number below it.
  // Require the same numeric right margin in two separately ruled data rows.
  function numericColumn(i) {
    const heading = multi[0];
    if (!heading.rows.some(r => r.cells.length === count && /\p{L}/u.test(r.cells[i].text))) return false;
    let anchor, records = 0;
    const matches = c => isMeasuredValue(c.text) &&
      (anchor === undefined || Math.abs(c.end-anchor) <= c.h*0.65);
    for (const b of multi.slice(1)) {
      const full = b.rows.filter(r => r.cells.length === count);
      for (const row of full) {
        const c = row.cells[i];
        if (!matches(c)) return false;
        anchor ??= c.end;
      }
      if (full.length) records++;
    }
    // A status in a sparsely populated row can sit under the heading while
    // a separately aligned amount sits farther right on other rows.
    return records >= 2 && sparseCells[i].every(matches);
  }
  // A centered header can also sit above left-aligned descriptions. Derive
  // the cell widths from repeated data starts and the observed outer rules,
  // then verify each heading at either that start or the inferred center.
  function centeredHeader() {
    const head = multi[0];
    if (head !== run[0] || head.rows.length !== 1 || head.rows[0].cells.length !== count) return false;
    let anchors, records = 0;
    for (const band of multi.slice(1)) {
      let complete = false;
      for (const row of band.rows) if (row.cells.length === count) {
        anchors ??= row.cells;
        if (row.cells.some((c,i)=>Math.abs(c.x-anchors[i].x)>c.h*0.7)) return false;
        complete = true;
      }
      if (complete) records++;
    }
    if (records < 2) return false;
    const left = Math.max(head.top.lo,head.bottom.lo), inset = anchors[0].x-left;
    if (inset < -1 || inset > anchors[0].h*2) return false;
    const edges = anchors.map(c=>c.x-inset);
    edges.push(Math.min(head.top.hi,head.bottom.hi));
    return head.rows[0].cells.every((c,i) => {
      const centered = Math.abs((c.x+c.end-edges[i]-edges[i+1])/2) <= c.h*1.3;
      return /\p{L}/u.test(c.text) && (centered || Math.abs(c.x-anchors[i].x)<=c.h) &&
        c.x >= edges[i]-1 && c.end <= edges[i+1]+1 &&
        sparseCells[i].every(s=>Math.abs(s.x-anchors[i].x)<=s.h);
    });
  }
  const uncertainCount = ranges.some((c,i) => c.startMax > c.endMin && !numericColumn(i)) && !centeredHeader();
  for (let i=1;i<count;i++) {
    if (ranges[i].left <= ranges[i-1].right+1) {
      for (const b of run) b.unresolvedGrid = true;
      return;
    }
    gutters.push((ranges[i-1].right+ranges[i].left)/2);
  }
  // Consecutive sparse strips can be rows of this table or a smaller one
  // drawn on precisely the same column positions. Preserve the wider
  // projection and every original baseline, even for emphasized headings.
  const sparse = run.map(b=>b.rows.every(row=>row.cells.length<count));
  for (const [i,b] of run.entries()) {
    const left = Math.max(b.top.lo,b.bottom.lo), right = Math.min(b.top.hi,b.bottom.hi);
    if (gutters[0] <= left || gutters.at(-1) >= right) { b.unresolvedGrid = true; continue; }
    const sole = b.rows.length === 1 && b.rows[0].cells.length === 1 ? b.rows[0].cells[0] : null;
    const edge = i === 0 || i === run.length-1;
    // A lone first-column label at the outer edge can also be an appendix
    // or a note between a table border and a page rule.
    if (edge && sole && sole.x < gutters[0] && !isMeasuredValue(sole.text)) {
      b.unresolvedGrid = true;
      continue;
    }
    if (uncertainCount || (edge && sole) || (sparse[i] && (sparse[i-1] || sparse[i+1]))) b.verifyCell = true;
    b.horizontalXs = [left,...gutters,right];
  }
}

// A shared outer border does not identify a table. If each side repeats
// its own alignment in independent strips, a nonmatching set of column
// anchors starts a new grid. A sparse subset of the same grid stays joined.
function inferHorizontalSections(run) {
  const profiles = run.map(b => b.rows.reduce((a,r) => r.cells.length > a.length ? r.cells : a,[]));
  let work = 0;
  const maxWork = GRID_CELLS*8;
  function fits(a,b) {
    if (a.length > b.length) return false;
    // Irregular pages can revisit intermediate strips for different candidate
    // widths. Bound actual anchor comparisons independently of field count.
    if (work > maxWork) return false;
    let i = 0;
    for (let j=0;j<b.length;j++) {
      if (++work > maxWork) return false;
      const c = b[j];
      const p = a[i], slack = Math.max(p.h,c.h)*0.7;
      if (Math.abs(p.x-c.x) <= slack || Math.abs(p.end-c.end) <= slack ||
          Math.abs((p.x+p.end-c.x-c.end)/2) <= slack) i++;
      if (i === a.length) return true;
    }
    return false;
  }
  // A single full header can explain complementary groups of sparse rows.
  const widest = profiles.reduce((a,b) => b.length > a.length ? b : a,[]);
  if (profiles.length * widest.length > GRID_CELLS) return keepSourceRows(run);
  if (profiles.every(c=>fits(c,widest))) return inferHorizontalGrid(run);

  // Locate independently repeated layouts. A sparse strip between two
  // full rows is allowed if its ink occupies a subset of the same columns.
  const seen = new Map(), seeds = [];
  for (const [i,cells] of profiles.entries()) {
    if (cells.length < 2) continue;
    const prev = seen.get(cells.length);
    seen.set(cells.length,i);
    if (prev === undefined || !fits(profiles[prev],cells)) continue;
    let consistent = true;
    for (let j=prev+1;j<i && consistent;j++) consistent = fits(profiles[j],cells);
    if (consistent) seeds.push({first:prev,last:i,cells});
  }
  if (work > maxWork) return keepSourceRows(run);
  let start = 0, active;
  for (const seed of seeds) {
    if (!active) {
      active = {...seed};
      for (let j=0;j<seed.first;j++)
        if (profiles[j].length > active.cells.length && fits(active.cells,profiles[j])) active.cells = profiles[j];
      continue;
    }
    if (fits(seed.cells,active.cells) || fits(active.cells,seed.cells)) {
      if (seed.cells.length > active.cells.length) active.cells = seed.cells;
      active.last = seed.last;
      continue;
    }
    if (seed.first <= active.last) continue;
    const bridge = profiles.slice(active.last+1,seed.first);
    const common = bridge.find(c => fits(active.cells,c) && fits(seed.cells,c));
    if (common) { active = {cells:common,last:seed.last}; continue; }
    // Classify only the intervening strips. Unrelated or shared positions
    // cannot invalidate the proven region on either side of the boundary.
    const matches = bridge.map(c => ({left:fits(c,active.cells),right:fits(c,seed.cells)}));
    const firstRight = matches.findIndex(m => m.right && !m.left);
    const lastLeft = matches.findLastIndex(m => m.left && !m.right);
    const leftRows = run.slice(start,active.last+1).filter(b => !b.unresolvedGrid);
    let nextStart = seed.first;
    for (const [j,m] of matches.entries()) {
      const index = active.last+1+j;
      if (m.left && j <= lastLeft && (firstRight < 0 || j < firstRight)) leftRows.push(run[index]);
      else if (m.right && firstRight >= 0 && j >= firstRight && j > lastLeft) nextStart = Math.min(nextStart,index);
      else run[index].unresolvedGrid = true;
    }
    inferHorizontalGrid(leftRows);
    start = nextStart;
    active = {...seed};
  }
  if (work > maxWork) return keepSourceRows(run);
  inferHorizontalGrid(run.slice(start).filter(b => !b.unresolvedGrid));
}

// Compare column anchors without using the number of physical lines in a
// table cell. An empty column or a wrapped label may change the text count.
function sharedColumnAnchors(a, b) {
  let i = 0, j = 0, matches = 0;
  while (i < a.length && j < b.length) {
    const x = a[i], y = b[j], h = Math.max(x.h,y.h);
    if (Math.abs(x.x-y.x) <= h || Math.abs(x.end-y.end) <= h ||
        Math.abs(x.x+x.end-y.x-y.end) <= 2*h) {
      matches++;
      i++; j++;
    } else if (x.x < y.x) i++;
    else j++;
  }
  return matches;
}

// Header and value alignment can differ within the same cells. Two full
// baselines are geometrically compatible if the same gutters separate every
// pair of columns on both. This is supporting evidence, not a table by itself.
function sameColumnSpace(a, b) {
  if (a.length !== b.length || a.length < 2) return sharedColumnAnchors(a,b) >= 2;
  for (let i=1;i<a.length;i++) {
    if (Math.max(a[i-1].end,b[i-1].end)+2 >= Math.min(a[i].x,b[i].x)) return false;
  }
  return true;
}

function wrapsInsideRecord(rows, full, next) {
  if (full.length < 2 || !sameColumnSpace(full,next)) return false;
  // Any baseline may contain the label: alignment within the cell is
  // independent of the other columns. A short line need not start at the
  // left margin if its ink lies inside the same field and crosses no gutter.
  const gutters = full.slice(1).map((c,i)=>(full[i].end+c.x)/2);
  for (const [i,row] of rows.entries()) {
    if (i && row.y-rows[i-1].y > Math.max(row.h,rows[i-1].h)*1.65) return false;
    if (row.cells === full) continue;
    if (row.cells.length >= full.length) return false;
    let prior = -1;
    for (const cell of row.cells) {
      let lo = 0, hi = gutters.length;
      while (lo < hi) {
        const mid = (lo+hi) >>> 1;
        if (cell.x >= gutters[mid]) lo = mid+1;
        else hi = mid;
      }
      const field = full[lo];
      if (lo <= prior || (lo < gutters.length && cell.end > gutters[lo]+1) ||
          cell.x > field.end+cell.h || cell.end < field.x-cell.h) return false;
      prior = lo;
    }
  }
  return true;
}

// A page divider above prose can share its width with the table below. Check
// neighbouring ruled strips on both sides before assigning a text block.
function proseBeforeTable(bands, i) {
  const b = bands[i], below = bands[i+1], after = bands[i+2], above = bands[i-1];
  if (b.rows.length < 2 || !below?.bottom || b.bottom !== below.top) return false;
  const profile = band => band.rows.reduce((a,r)=>r.cells.length>a.length ? r.cells : a,[]);
  const own = profile(b), next = profile(below);
  if (next.length < 2) return false;
  const separateData = Boolean(below.xs || (after?.top === below.bottom && after.bottom &&
    sameColumnSpace(next,profile(after))));
  const competingGrid = above?.bottom === b.top && sameColumnSpace(profile(above),own) && sameColumnSpace(own,next);

  // Repeated values support a row-wise reading even when a label is blank.
  // With horizontal rules alone, this is still a provisional grouping: the
  // dates or amounts might instead form an independent list beside prose.
  let priorValues = [], textRows = 0, parallelText = false;
  for (const row of b.rows) {
    const values = [];
    let words = 0;
    for (const cell of row.cells) {
      if (isRecordValue(cell.text)) values.push(cell);
      else if (/\S\s+\S/u.test(cell.text.trim())) words++;
    }
    if (values.length) {
      if (sharedColumnAnchors(priorValues,values)) return false;
      priorValues = values;
    }
    if (words) textRows++;
    if (words >= 2) parallelText = true;
  }

  if (wrapsInsideRecord(b.rows,own,next)) {
    if (competingGrid) {
      // Permit the reader to present a provisional cell while preserving the
      // original baselines. The same indentation can separate two activities.
      b.alignedRecord = true;
      return false;
    }
    if (!separateData) return false;
    // Identical ink could be a brief paragraph above an independent header
    // and data pair. A neighbouring table cannot certify this block.
    b.unresolvedGrid = true;
    return true;
  }

  if (!parallelText || textRows < 2) return false;

  // Without a divider inside the lower region, its heading and its data
  // cannot, on their own, certify the prose above or its own empty columns.
  if (!separateData) {
    if (below.rows.length < 2) return false;
    below.unresolvedGrid = true;
  }
  const first = b.rows[0], last = b.rows.at(-1);
  const pitch = (last.y-first.y)/(b.rows.length-1);
  if (!separateData || competingGrid || b.rows.some(r=>r.cells.length===1) ||
      below.rows[0].y-last.y <= Math.max(first.h*1.5,pitch*1.35)) b.unresolvedGrid = true;
  return true;
}

function collectHorizontalGrids(bands) {
  const width = l => l.hi-l.lo;
  const sameSpan = (a,b) => Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo) >= Math.max(width(a),width(b))*0.9;
  let connected = [];
  function finish() {
    if (!connected.length) return;
    // Compare unoccupied height with neighbouring data strips, rather than
    // rejecting a sparse row simply because all rows in this table are tall.
    const metrics = connected.map(b => {
      const first = b.rows[0], last = b.rows.at(-1);
      return { slack:b.bottom.at-b.top.at-(last.y-first.y), font:first.h,
        multi:b.rows.some(r => r.cells.length > 1) };
    });
    let run = [];
    for (let i=0;i<connected.length;i++) {
      const b = connected[i], m = metrics[i];
      const near = [metrics[i-1],metrics[i+1]].filter(Boolean);
      const unusuallyTall = near.length === 2 && m.slack > Math.max(...near.map(v => v.slack))*1.5 &&
        m.slack > m.font*3;
      if (!m.multi && unusuallyTall) {
        inferHorizontalSections(run); run = [];
        b.wideGap = true;
      } else run.push(b);
    }
    inferHorizontalSections(run);
    connected = [];
  }
  for (const [i,b] of bands.entries()) {
    if (b.xs || !b.top || !b.bottom || !sameSpan(b.top,b.bottom)) { finish(); continue; }
    if (proseBeforeTable(bands,i)) {
      finish(); continue;
    }
    const previous = connected.at(-1);
    if (previous) {
      const gap = b.top.at-previous.bottom.at;
      const pitch = Math.max(b.rows[0].h*3, Math.min(b.bottom.at-b.top.at,previous.bottom.at-previous.top.at));
      if (!sameSpan(previous.bottom,b.top) || gap < 0 || gap > pitch*1.25) finish();
    }
    connected.push(b);
  }
  finish();
}

function ruledTable(rows, rules, page, depth, order) {
  if (!rules.length) return null;
  // Short decorative strokes cannot enclose even the narrowest text row.
  // Discard them before spending the search budget on possible table edges.
  let narrowest = Infinity;
  for (const {cells} of rows) narrowest = Math.min(narrowest,cells[cells.length-1].end-cells[0].x);
  const horizontal = axisRules(rules,1).filter(rule => rule.hi-rule.lo >= narrowest-4);
  if (horizontal.length < 3) return null;
  const vertical = axisRules(rules,0);
  const bands = [];
  // Both baselines and rules are sorted by height. Start at the two closest
  // rules and look farther only if a segment does not cover the row's ink.
  let next = 0, remaining = 250000;
  for (const row of rows) {
    const left = row.cells[0].x, right = row.cells.at(-1).end;
    while (next < horizontal.length && horizontal[next].at <= row.y) next++;
    let above = next-1, below = next;
    while (above >= 0 && (horizontal[above].lo > left+2 || horizontal[above].hi < right-2)) {
      if (--remaining <= 0) return rows.map(r => uncertainRow(r,page));
      above--;
    }
    while (below < horizontal.length && (horizontal[below].lo > left+2 || horizontal[below].hi < right-2)) {
      if (--remaining <= 0) return rows.map(r => uncertainRow(r,page));
      below++;
    }
    const top = horizontal[above], bottom = horizontal[below];
    let band = bands.at(-1);
    if (!band || band.top !== top || band.bottom !== bottom) bands.push(band = {top,bottom,rows:[]});
    band.rows.push(row);
  }
  for (const band of bands) {
    const {top,bottom} = band;
    if (!top || !bottom) continue;
    remaining -= vertical.length;
    if (remaining < 0) return rows.map(r => uncertainRow(r,page));
    const left = Math.max(top.lo,bottom.lo), right = Math.min(top.hi,bottom.hi);
    const xs = vertical.filter(r => r.lo <= top.at+1.5 && r.hi >= bottom.at-1.5 &&
      r.at >= left-2 && r.at <= right+2).map(r => r.at);
    // A divider which begins or ends inside this strip may indicate a merged
    // cell. Its missing half cannot establish ownership of a sparse text line.
    band.partialDivider = vertical.some(r => r.at > left+2 && r.at < right-2 &&
      Math.min(r.hi,bottom.at)-Math.max(r.lo,top.at) > 3 &&
      (r.lo <= top.at+1.5) !== (r.hi >= bottom.at-1.5));
    if (xs.length >= 3 && xs[0] <= left+2 && xs.at(-1) >= right-2) band.xs = xs;
  }
  collectHorizontalGrids(bands);
  let recognised = false;
  const blocks = bands.map((band,i) => {
    const xs = band.xs || band.horizontalXs;
    if (band.unresolvedGrid || (band.wideGap && (bands[i-1]?.horizontalXs || bands[i+1]?.horizontalXs))) {
      recognised = true;
      // The ruled region has no proven column owner for these visual rows.
      return band.rows.map(row => uncertainRow(row,page));
    }
    if (!xs) return null;
    recognised = true;
    if (xs.length * band.rows.length > 60000) return band.rows.map(row => uncertainRow(row,page));
    const sole = band.rows.length === 1 && band.rows[0].cells.length === 1 ? band.rows[0].cells[0] : null;
    // A sentence alone may be a caption sharing a column start. Keep the
    // suggested cell and its original location for verification.
    const verify = band.verifyCell || (band.horizontalXs && sole && /\s/u.test(sole.text.trim()));
    return readRuledBand(band,xs,page,verify ? 'estimated' : order);
  });
  if (!recognised) return null;
  const result = [];
  let outside = [];
  function flush() {
    if (outside.length) for (const p of geometric(outside,[],page,depth,order)) result.push(p);
    outside = [];
  }
  for (let i=0;i<bands.length;i++) {
    if (blocks[i]) {
      flush();
      for (const p of blocks[i]) result.push(p);
    } else {
      for (const row of bands[i].rows) outside.push(row);
    }
  }
  flush();
  return result;
}

const endsSentence = text => /(?:[.!?。！？]["'”’」)]*|(?:습니다|니다|한다|된다))$/u.test(text.trim());

// Logical order is optional in PDF. Keep independent evidence from the source
// drawing sequence and from consecutive physical lines sharing a left margin.
function columnEvidence(rows, startY) {
  const flow = { first: Infinity, last: -Infinity, ends: 0, cells: 0, linked: false, wraps: false };
  let previous = [];
  for (const row of rows) {
    if (row.y < startY) continue;
    let i = 0;
    for (const cell of row.cells) {
      flow.cells++;
      if (endsSentence(cell.text)) flow.ends++;
      flow.first = Math.min(flow.first, cell.first);
      flow.last = Math.max(flow.last, cell.last);
      while (i + 1 < previous.length &&
          Math.abs(previous[i + 1].x - cell.x) < Math.abs(previous[i].x - cell.x)) i++;
      const prev = previous[i];
      if (!prev || Math.abs(prev.x - cell.x) > cell.h * 1.5) continue;
      const before = prev.text.trim();
      if (endsSentence(before) || !/\s/u.test(before)) continue;
      const width = prev.end - prev.x;
      // Long unfinished lines, especially when the next line is ragged,
      // can wrap in the middle of a word. No ending suffix is required.
      if (width >= 10 * prev.h && (endsSentence(cell.text) ||
          width >= (cell.end - cell.x) + 2 * cell.h)) flow.wraps = true;
      if (/(?:에게|에서|으로|하며|하고|지만|하여|위해|통해|처럼|[을를로고며,，-])$/u.test(before) ||
          (/\p{Script=Latin}/u.test(before) && /^\p{Ll}/u.test(cell.text.trim()))) flow.linked = true;
    }
    previous = row.cells;
  }
  return flow;
}

function columnFragment(row, page, order) {
  const p = positionedRow(row, page);
  if (order && row.cells.length === 1) {
    const cell = row.cells[0];
    p.pdfRow = { page, y: row.y, cells: [{ x: cell.x, text: p.text.normalize('NFC') }] };
    p.pdfOrderUncertain = order === 'estimated';
  }
  return p;
}

function uncertainRow(row,page) {
  return {...columnFragment(row,page,'estimated'),pdfOrderUncertain:true};
}

// In untagged files there is no paragraph or column order. Find a persistent
// vertical gutter, treating rows that span it as headings or section breaks.
function geometric(rows, rules, page, depth = 0, order = null) {
  if (order && rows.length < 2) return rows.map(r => columnFragment(r,page,order));
  if (rows.length < 2) return rows.map(row => {
    const p = positionedRow(row,page);
    if (p.pdfRow) p.pdfOrderUncertain = false;
    return p;
  });
  const ruled = ruledTable(rows,rules,page,depth,order);
  if (ruled) return ruled;
  let xMin = Infinity, xMax = -Infinity, minEnd = Infinity, maxStart = -Infinity;
  for (const row of rows) {
    // rowsOf joins overlapping ink and orders the remaining cells by x.
    const first = row.cells[0], last = row.cells.at(-1);
    xMin = Math.min(xMin,first.x);
    xMax = Math.max(xMax,last.end);
    minEnd = Math.min(minEnd,first.end);
    maxStart = Math.max(maxStart,last.x);
  }
  const middle = (xMin + xMax) / 2, width = xMax - xMin;
  const probes = [];
  for (let i = 7; i <= 33; i++) {
    const x = xMin + width * i / 40;
    if (minEnd <= x-4 && maxStart >= x+4) probes.push({x,left:0,right:0,cross:0});
  }
  if (!probes.length) return rows.map(row => columnFragment(row,page,order));
  // Probe the gutters from left to right. Once ink ends before a probe,
  // it cannot cross any later one on the same baseline.
  for (const {cells} of rows) {
    let index = 0;
    const first = cells[0], last = cells[cells.length-1];
    for (const probe of probes) {
      const lo = probe.x-4, hi = probe.x+4;
      if (first.end <= lo) probe.left++;
      if (last.x >= hi) probe.right++;
      while (index < cells.length && cells[index].end <= lo) index++;
      if (index < cells.length && cells[index].x < hi) probe.cross++;
    }
  }
  let split = null, best = 0;
  for (const {x,left,right,cross} of probes) {
    const score = Math.min(left, right) - cross * 0.75 - Math.abs(x - middle) / Math.max(width, 1);
    if (Math.min(left, right) >= 2 && score > best) { best = score; split = x; }
  }
  if (split === null) return rows.map(row => columnFragment(row,page,order));

  const result = [];
  let band = [];
  function flush() {
    if (!band.length) return;
    const grid = ruledTable(band,rules,page,depth,order);
    if (grid) {
      for (const p of grid) result.push(p);
      band = [];
      return;
    }
    const left = [], right = [];
    let paired = 0, numeric = 0;
    for (const row of band) {
      const a = row.cells.filter(c => c.end <= split);
      const b = row.cells.filter(c => c.x >= split);
      if (a.length && b.length) paired++;
      if (b.some(c => isTabularValue(c.text))) numeric++;
      if (a.length) left.push({ ...row, cells: a });
      if (b.length) right.push({ ...row, cells: b });
    }
    const tabular = paired >= band.length*0.65 && numeric > 0 && numeric >= paired/2;
    if (tabular) {
      for (const row of band) {
        const p = columnFragment(row,page,order);
        if (!order && p.pdfRow) p.pdfOrderUncertain = false;
        p.inTable = row.cells.length > 1;
        result.push(p);
      }
    } else if (left.length < 2 || right.length < 2) {
      for (const row of band) result.push(columnFragment(row,page,order));
    } else {
      const first = band[0], second = band[1];
      const distinctTitle = first.cells.length === second.cells.length && first.cells.every((c, i) =>
        c.h >= second.cells[i].h*1.15 || c.font !== second.cells[i].font);
      const titleGap = band.length > 2 && second.y-first.y > (band[2].y-second.y)*1.25;
      const shortLabels = band.length > 2 && first.cells.length === second.cells.length &&
        first.cells.every((c,i) => !endsSentence(c.text) && c.end-c.x < (second.cells[i].end-second.cells[i].x)*0.55);
      const hasHeader = distinctTitle || titleGap || shortLabels;
      const startY = hasHeader ? second.y : first.y;
      const startsWithSentences = !hasHeader && first.cells.every(c => endsSentence(c.text));
      const a = columnEvidence(left,startY), b = columnEvidence(right,startY);
      const columnDrawn = a.last < b.first || b.last < a.first;
      const completeBody = hasHeader && a.ends === a.cells && b.ends === b.cells;
      const linked = a.linked && b.linked;
      const prose = startsWithSentences && a.ends >= 2 && b.ends >= 2;
      const flowLeft = a.wraps || a.linked, flowRight = b.wraps || b.linked;
      if (!completeBody && depth < 3 && (prose || (flowLeft && flowRight) ||
          (columnDrawn && (flowLeft || flowRight)))) {
        // Every fragment keeps its coordinates. A caller can recover the
        // original physical rows even when the inferred column order is wrong.
        const confident = (columnDrawn && flowLeft && flowRight) || (linked && a.ends && b.ends) || prose;
        const nextOrder = confident && order !== 'estimated' ? 'column' : 'estimated';
        for (const side of [left, right]) {
          for (const p of geometric(side,rules,page,depth+1,nextOrder)) result.push(p);
        }
      } else {
        for (const row of band) result.push(columnFragment(row,page,order));
      }
    }
    band = [];
  }
  for (const row of rows) {
    if (row.cells.some(c => c.x < split && c.end > split)) {
      flush();
      result.push(columnFragment(row,page,order));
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
function tagged(items, tree, tableItemIndices, textBlocks) {
  if (!tree) return null;
  const partial=items.some(i=>!i.id);
  if (partial && !tableItemIndices) return null;
  const byId = new Map();
  for (const item of items) {
    if (!item.id) continue;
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
  const stack = [{ node: tree, block: tree, cell: null, table: null, row: null, heading: null }];
  let visits = 0;
  while (stack.length) {
    let {node,block,cell,table,row,heading} = stack.pop();
    if (++visits > 300000) return null;
    if (node.type === 'content') {
      const found = byId.get(node.id);
      if (!found || used.has(node.id)) continue;
      if (textBlocks && block!==tree) for (const item of found) textBlocks.set(item.order,block);
      if (cell && tableItemIndices) for (const item of found) {
        if (tableItemIndices instanceof Map) tableItemIndices.set(item.order,cell);
        else tableItemIndices.add(item.order);
        if (cell.role === 'TH' && table) {
          table.headers[cell.column] = cell;
          cell.text = (cell.text || '') + item.text;
        }
      }
      if (partial) {used.add(node.id);continue;}
      if (block !== previousBlock) flush();
      previousBlock = block;
      inTable = Boolean(cell);
      level = heading;
      for (const item of found) group.push(item);
      used.add(node.id);
      continue;
    }
    if (node.role === 'Table') {table = {headers:[]}; row = null; cell = null;}
    if (node.role === 'TR') row = {table,columns:0};
    if (node.role === 'TD' || node.role === 'TH') cell = {role:node.role,row,column:row ? row.columns++ : 0};
    const semanticBlock = /^(P|H[1-6]?|TD|TH|LI|Caption|Figure|LBody)$/.test(node.role) ? node : block;
    const nextHeading = /^H[1-6]$/.test(node.role) ? Number(node.role[1]) - 1 : heading;
    for (let i = (node.children || []).length - 1; i >= 0; i--) {
      stack.push({node:node.children[i],block:semanticBlock,cell,table,row,heading:nextHeading});
    }
  }
  flush();
  return !partial && used.size === byId.size && result.length ? result : null;
}

module.exports = async function pageParagraphs(items, tree, page, readRules, tableItemIndices, textBlocks) {
  const {positioned,project} = positions(items);
  const semantic = tagged(positioned, tree, tableItemIndices, textBlocks);
  if (semantic) return semantic;
  const rows = rowsOf(positioned);
  const rules = rows.length >= 2 && rows.some(row => row.cells.length > 1) ? await readRules(rows,project) : [];
  return geometric(rows,rules.map(([a,b]) => [project(a),project(b)]),page);
};

// Group adjacent PDF.js text runs by baseline and return their spans in PDF coordinates.
module.exports.scanRows = function scanRows(items, {include,taggedCells,textBlocks,paragraphs=[]} = {}) {
  const {positioned,project} = positions(items);
  // Match physical cells already attributed to a table by layout. A table
  // elsewhere on the page cannot establish ownership of a matching string.
  const bounds = new Map();
  for (const p of paragraphs) if (p.inTable) {
    for (const r of p.pdfRows || (p.pdfRow ? [p.pdfRow] : [])) {
      if (!bounds.has(r.y)) bounds.set(r.y,new Set());
      for (const c of r.cells) bounds.get(r.y).add(c.x);
    }
  }
  const selected = include ? positioned.filter(i=>include(items[i.order])) : positioned;
  return rowsOf(selected,taggedCells,textBlocks).map(row => row.cells.map(c => ({
    text:c.text.trim(),start:project([c.x,row.y]),end:project([c.end,row.y]),
    tag:c.tag,block:c.block,inTable:Boolean(c.tag || bounds.get(row.y)?.has(c.x)),
  })));
};
