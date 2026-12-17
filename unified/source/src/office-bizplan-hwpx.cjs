'use strict';

const path = require('node:path').posix;
const {writeZip, escape, decode, clean} = require('./office-ooxml.cjs');
const {openZip, xmlPart, parseXml, safePath, invalid} = require('./office-bizplan-hwpx-package.cjs');

const hp = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
const hs = 'http://www.hancom.co.kr/hwpml/2011/section';
const opf = new Set(['http://www.idpf.org/2007/opf/', 'http://www.idpf.org/2007/opf']);
const containerNS = 'urn:oasis:names:tc:opendocument:xmlns:container';
const controlText = new Map([['lineBreak','\n'], ['tab','\t'], ['nbSpace','\u00a0'], ['fwSpace','\u2003'], ['hyphen','-']]);
const newRanges = () => ({fields:0, insertions:0, deletions:0});
const is = (n, name) => n.uri === hp && n.local === name;
const partsOf = (node, name) => node.children.filter(n => n.uri === node.uri && n.local === name);

function resolveRef(zip, base, href) {
  if (!href) throw invalid();
  const name = safePath(decodeURIComponent(href).replace(/^(?:\.\/)+/, ''));
  const relative = path.join(path.dirname(base), name);
  if (zip.has(name) && relative !== name && zip.has(relative)) throw invalid();
  if (zip.has(name)) return name;
  if (zip.has(relative)) return relative;
  throw invalid();
}

function spine(zip, root, base) {
  if (!opf.has(root.uri) || root.local !== 'package') throw invalid();
  const manifest = partsOf(root, 'manifest'), order = partsOf(root, 'spine');
  if (manifest.length !== 1 || order.length !== 1) throw invalid();
  const spineIDs = partsOf(order[0], 'itemref').map(n => n.attrs.idref);
  const required = new Set(spineIDs);
  const byID = new Map();
  for (const item of partsOf(manifest[0], 'item')) {
    const {id, href, isEmbeded} = item.attrs;
    if (!id || !href || byID.has(id)) throw invalid();
    // Linked illustrations need no local file to read or edit body text. Keep the
    // original reference opaque; never open the target on disk or the network.
    const linkedImage = !required.has(id) && /^(?:0|false)$/.test(isEmbeded) &&
      /^image\//i.test(item.attrs['media-type'] || '');
    byID.set(id, linkedImage ? null : resolveRef(zip, base, href));
  }
  const names = spineIDs.map(id => byID.get(id));
  if (!names.length || names.some(n => !n) || new Set(names).size !== names.length) throw invalid();
  return names;
}

// A hp:t element can contain control elements, comments or CDATA. Use the
// validated lexical ranges so a change never serializes the surrounding markup.
function textPieces(xml, start, end, add) {
  const content = xml.slice(start, end);
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|[^<]+/g;
  for (const match of content.matchAll(tokens)) {
    if (match[0][0] === '<' && match[1] === undefined) continue;
    const cdata = match[1] !== undefined;
    const raw = (cdata ? match[1] : match[0]).replace(/\r\n?/g, '\n');
    add(cdata ? raw : decode(raw), start + match.index, start + match.index + match[0].length, cdata);
  }
}

function cellNumber(node, attr, fallback, min) {
  const raw = node?.attrs[attr];
  if (raw === undefined) return fallback;
  if (!/^\d{1,6}$/.test(raw) || Number(raw) < min) throw invalid();
  return Number(raw);
}

// Sort origins, not covered coordinates: a merged cell occurs exactly once.
// Keep explicit row/column metadata even for empty or multi-paragraph cells.
function readSection(part, root, tableState, budget) {
  const headers = [], body = [], footers = [];
  function walk(node, dest, context) {
    if (is(node, 'tbl')) { table(node, dest, context); return; }
    if (is(node, 'p')) { paragraph(node, dest, context); return; }
    for (const child of node.children) walk(child, dest, context);
  }
  function table(node, dest, context) {
    const id = tableState.length;
    const cells = [], rows = partsOf(node, 'tr');
    tableState.push({id, rows: cellNumber(node, 'rowCnt', rows.length, 0), columns: cellNumber(node, 'colCnt', null, 0), cells: []});
    rows.forEach((row, ri) => {
      partsOf(row, 'tc').forEach((tc, ci) => {
        const addr = partsOf(tc, 'cellAddr')[0], span = partsOf(tc, 'cellSpan')[0];
        const cell = {table: id, row: cellNumber(addr, 'rowAddr', ri, 0), col: cellNumber(addr, 'colAddr', ci, 0),
          rowSpan: cellNumber(span, 'rowSpan', 1, 1), colSpan: cellNumber(span, 'colSpan', 1, 1)};
        cells.push({tc, cell});
      });
    });
    cells.sort((a,b) => a.cell.row - b.cell.row || a.cell.col - b.cell.col);
    const dimensions = tableState[id];
    if (cells.some(({cell}, i) => cell.row + cell.rowSpan > dimensions.rows ||
        (dimensions.columns !== null && cell.col + cell.colSpan > dimensions.columns) ||
        (i && cell.row === cells[i-1].cell.row && cell.col === cells[i-1].cell.col))) throw invalid();
    const caption = partsOf(node, 'caption')[0];
    if (caption && caption.attrs.side !== 'BOTTOM') walk(caption, dest, context);
    for (const {cell, tc} of cells) {
      tableState[id].cells.push(cell);
      walk(tc, dest, {...context, cell, ranges:newRanges()});
    }
    if (caption?.attrs.side === 'BOTTOM') walk(caption, dest, context);
  }
  function paragraph(node, dest, context) {
    const ranges = context.ranges;
    let p, emitted = false, styleLock = Number(node.attrs.paraTcId) > 0 ? 1 : 0;
    const notes = [];
    const fresh = () => ({text: '', segs: [], boundaries: [], level: null, toc: false, inTable: !!context.cell,
      cell: context.cell, role: context.role, part: part.name, source: node, insertable: false});
    p = fresh();
    function flush() {
      if (p.segs.length) { dest.push(p); emitted = true; p = fresh(); }
    }
    function add(value, start, end, cdata = false) {
      if (!value || ranges.deletions) return;
      budget.text += value.length;
      if (budget.text > 200000) throw invalid('PLAN_TOO_LONG');
      const offset = p.text.length;
      p.text += value;
      p.segs.push({from: offset, to: p.text.length, start, end, cdata,
        editable: start !== null && !ranges.fields && !ranges.insertions && !styleLock});
    }
    function visit(n) {
      if (is(n, 'switch')) {
        const branch = partsOf(n, 'default')[0] || partsOf(n, 'case')[0];
        styleLock++;
        if (branch) for (const child of branch.children) visit(child);
        styleLock--;
        return;
      }
      if (is(n, 'header') || is(n, 'footer') || is(n, 'footNote') || is(n, 'endNote')) {
        const target = is(n,'header') ? headers : is(n,'footer') ? footers : notes;
        const nested = {role:n.local, cell:null, ranges:newRanges()};
        for (const child of n.children) walk(child, target, nested);
        p.boundaries.push(p.text.length);
        return;
      }
      if (is(n, 'tbl') || is(n, 'p')) {
        flush();
        walk(n, dest, context);
        emitted = true;
        return;
      }
      if (is(n, 't')) {
        let at = n.openEnd;
        for (const child of n.children) {
          textPieces(part.xml, at, child.start, add);
          visit(child);
          at = child.end;
        }
        textPieces(part.xml, at, n.closeStart, add);
        return;
      }
      if (n.uri === hp && controlText.has(n.local)) { add(controlText.get(n.local), null, null); return; }
      if (is(n, 'fieldBegin')) ranges.fields++;
      if (is(n, 'fieldEnd')) ranges.fields = Math.max(0, ranges.fields - 1);
      if (is(n, 'insertBegin')) ranges.insertions++;
      if (is(n, 'insertEnd')) ranges.insertions = Math.max(0, ranges.insertions - 1);
      if (is(n, 'deleteBegin')) ranges.deletions++;
      if (is(n, 'deleteEnd')) ranges.deletions = Math.max(0, ranges.deletions - 1);
      // Opaque controls between two text spans stay at their original position.
      if (is(n, 'ctrl') || n.uri === hp && /(?:Begin|End)$/.test(n.local)) p.boundaries.push(p.text.length);
      const protectedRun = is(n, 'run') && (Number(n.attrs.charTcId) > 0 || Number(n.attrs.paraTcId) > 0);
      if (protectedRun) styleLock++;
      for (const child of n.children) visit(child);
      if (protectedRun) styleLock--;
    }
    for (const child of node.children) visit(child);
    if (p.segs.length || !emitted) {
      p.empty = !p.text;
      p.insertable = context.role === 'body' && !context.cell && !notes.length &&
        !styleLock && !ranges.fields && !ranges.insertions && !ranges.deletions;
      dest.push(p);
    }
    for (const note of notes) dest.push(note);
  }
  walk(root, body, {role:'body', cell:null, ranges:newRanges()});
  return headers.concat(body, footers);
}

function readDocument(bytes) {
  const zip = openZip(bytes);
  if (!zip.has('mimetype') || zip.read('mimetype').toString('ascii') !== 'application/hwp+zip') throw invalid();
  const budget = {elements:0, text:0}, visited = new Set(['mimetype']);
  function load(name, keep = true) {
    const part = xmlPart(zip.read(name));
    visited.add(name);
    return {...part, name, root: parseXml(part.xml, budget, keep)};
  }
  // A protected package or section contains ciphertext, so inspect its
  // encryption metadata before trying to decode any protected XML.
  if (zip.has('META-INF/manifest.xml')) load('META-INF/manifest.xml', false);
  let packagePath = 'Contents/content.hpf';
  if (zip.has('META-INF/container.xml')) {
    const {root} = load('META-INF/container.xml');
    if (root.uri !== containerNS || root.local !== 'container') throw invalid();
    const refs = partsOf(root, 'rootfiles').flatMap(n => partsOf(n, 'rootfile'))
      .filter(n => n.attrs['media-type'] === 'application/hwpml-package+xml');
    if (refs.length !== 1) throw invalid();
    packagePath = safePath(decodeURIComponent(refs[0].attrs['full-path']));
  }
  const names = spine(zip, load(packagePath).root, packagePath);
  const sections = new Map(), paragraphs = [], tables = [];
  for (const name of names) {
    if (visited.has(name)) throw invalid();
    const part = load(name);
    if (part.root.uri === hs && part.root.local === 'sec') {
      sections.set(name, {name, xml: part.xml, encode: part.encode});
      for (const p of readSection(part, part.root, tables, budget)) {
        p.index = paragraphs.length;
        paragraphs.push(p);
      }
    } else if (part.root.uri !== 'http://www.hancom.co.kr/hwpml/2011/head' || part.root.local !== 'head') throw invalid();
  }
  if (!sections.size) throw invalid();
  for (const entry of zip.entries) {
    if (visited.has(entry.name)) continue;
    if (/\.(?:xml|hpf|rdf|rels)$/i.test(entry.name)) load(entry.name, false);
    else zip.read(entry.name);
  }
  const signed = !!budget.signed || zip.names().some(name => /(?:^|\/)(?:signatures?|documentsignatures)(?:[./]|$)/i.test(name));
  if (signed) for (const p of paragraphs) { p.signed = true; p.insertable = false; }
  return {zip, sections, paragraphs, tables, guides: [], signed};
}
function hwpxDocument(bytes) {
  try { return readDocument(bytes); }
  catch (err) { if (['TOO_BIG','PLAN_TOO_LONG','HWPX_INVALID','HWPX_UNSAFE','HWPX_ENCRYPTED'].includes(err.code)) throw err; throw invalid(); }
}

function scalarBoundary(text, at) {
  return !(at > 0 && at < text.length && /[\uD800-\uDBFF]/.test(text[at-1]) && /[\uDC00-\uDFFF]/.test(text[at]));
}
function canReplace(para, from, to) {
  return !!para && !para.signed && Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= para.text.length &&
    scalarBoundary(para.text, from) && scalarBoundary(para.text, to) &&
    !para.boundaries.some(i => from < i && i < to) && !para.segs.some(s => s.from < to && from < s.to && !s.editable);
}
const canInsertAfter = para => !!para?.insertable;

function applyRanges(source, edits) {
  let previous = 0;
  const result = [];
  for (const e of edits.sort((a,b) => a.start-b.start || a.end-b.end)) {
    if (e.start < previous || e.end < e.start) throw invalid();
    result.push(source.slice(previous, e.start), e.text);
    previous = e.end;
  }
  result.push(source.slice(previous));
  return result.join('');
}

function insertedParagraph(p, text, plain) {
  const node = p.source, run = partsOf(node, 'run')[0];
  const num = value => /^\d{1,10}$/.test(value) ? value : '0';
  const paraStyle = plain ? '0' : num(node.attrs.paraPrIDRef), style = plain ? '0' : num(node.attrs.styleIDRef);
  const charStyle = plain ? '0' : num(run?.attrs.charPrIDRef);
  const body = text.split('\n').map(escape).join('<hp:lineBreak/>');
  // A fresh prefix declaration also works when an input paragraph declared
  // its own prefix locally. ID zero is the unspecified paragraph ID in HWPX.
  return '<hp:p xmlns:hp="' + hp + '" id="0" paraPrIDRef="' + paraStyle + '" styleIDRef="' + style +
    '" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="' + charStyle +
    '"><hp:t>' + body + '</hp:t></hp:run></hp:p>';
}

function hwpxApply(doc, changes) {
  if (doc.signed) throw invalid();
  const pieces = new Map(), editsByPart = new Map(), expected = new Map(), inserts = new Map();
  const list = (map, key) => { if (!map.has(key)) map.set(key, []); return map.get(key); };
  for (const c of changes) {
    const p = doc.paragraphs[c.after ?? c.para];
    if (!p || typeof c.text !== 'string' || clean(c.text) !== c.text) throw invalid();
    if (c.after != null) {
      if (!canInsertAfter(p)) throw invalid();
      const text = c.text.replace(/\r\n?|\u2028|\u2029/g, '\n');
      list(editsByPart, p.part).push({start:p.source.end, end:p.source.end, text:insertedParagraph(p, text, c.plain)});
      list(inserts, p.index).push(text);
      continue;
    }
    if (!canReplace(p, c.from, c.to)) throw invalid();
    const text = c.text.replace(/[\r\n\u2028\u2029]+/g, ' ');
    list(expected, p.index).push({start:c.from, end:c.to, text});
    let from = c.from, to = c.to, left = 0, right = text.length;
    // Retain stylistic boundaries for common leading/trailing text; distribute
    // the edited middle across the original runs without splitting surrogate pairs.
    while (from < to && left < right && p.text[from] === text[left]) { from++; left++; }
    if (!scalarBoundary(p.text, from)) { from--; left--; }
    while (to > from && right > left && p.text[to-1] === text[right-1]) { to--; right--; }
    if (!scalarBoundary(p.text, to)) { to++; right++; }
    if (from === to && left === right) continue;
    let targets = p.segs.filter(s => s.from < to && from < s.to);
    if (from === to) targets = [p.segs.find(s => s.from < from && from <= s.to && s.editable) ||
      p.segs.find(s => s.from === from && s.editable)];
    targets.forEach((s, i) => {
      const a = Math.max(from, s.from), b = Math.min(to, s.to);
      let end = i === targets.length-1 ? right : Math.min(right, left + b-a);
      if (!scalarBoundary(text, end)) end--;
      if (!pieces.has(s)) pieces.set(s, {p, edits:[]});
      pieces.get(s).edits.push({start:a-s.from, end:b-s.from, text:text.slice(left, end)});
      left = end;
    });
  }
  const affected = new Set();
  for (const [s, {p, edits}] of pieces) {
    const text = applyRanges(p.text.slice(s.from, s.to), edits);
    const encoded = s.cdata ? '<![CDATA[' + text.replace(/\]\]>/g, ']]]]><![CDATA[>') + ']]>' : escape(text);
    list(editsByPart, p.part).push({start:s.start, end:s.end, text:encoded});
    if (!affected.has(p.source)) {
      // These are computed line positions and widths for the original text.
      // Preserve all paragraph/run styles; let the reader reflow this paragraph.
      for (const cache of partsOf(p.source, 'linesegarray'))
        list(editsByPart, p.part).push({start:cache.start, end:cache.end, text:''});
      affected.add(p.source);
    }
  }
  const replace = new Map();
  for (const [name, edits] of editsByPart) {
    const section = doc.sections.get(name);
    replace.set(name, section.encode(applyRanges(section.xml, edits)));
  }
  const wanted = doc.paragraphs.flatMap(p => [applyRanges(p.text, expected.get(p.index) || []), ...(inserts.get(p.index) || [])]);
  if (replace.size && doc.zip.has('Preview/PrvText.txt')) {
    // Keep the existing manifest reference. Show only the revised text.
    const preview = wanted.join('\r\n').slice(0, 3000).replace(/[\uD800-\uDBFF]$/, '');
    replace.set('Preview/PrvText.txt', Buffer.from(preview, 'utf8'));
  }
  if (replace.size && doc.zip.has('Preview/PrvImage.png')) {
    // No presentation engine runs locally. A valid transparent PNG clears
    // the stale first-page screenshot, which might still disclose removed text.
    replace.set('Preview/PrvImage.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64'));
  }
  const bytes = writeZip(doc.zip, replace);
  const reopened = hwpxDocument(bytes);
  if (wanted.length !== reopened.paragraphs.length || wanted.some((t,i) => t !== reopened.paragraphs[i].text) ||
      JSON.stringify(doc.tables) !== JSON.stringify(reopened.tables)) throw invalid();
  return bytes;
}

module.exports = {hwpxDocument, hwpxApply, canReplace, canInsertAfter};
