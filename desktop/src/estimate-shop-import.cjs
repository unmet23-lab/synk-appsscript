'use strict';

const {readZip, tags, decode} = require('./office-ooxml.cjs');

const MiB = 1024 * 1024;
const TEXT_LIMIT = 256 * 1024;
const ZIP_LIMITS = {entries: 512, entryBytes: 4 * MiB, totalBytes: 16 * MiB};
const utf8 = bytes => new TextDecoder('utf-8', {fatal: true}).decode(bytes);
const invalid = () => { throw Object.assign(new Error('VALUE'), {code: 'VALUE'}); };
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd\ufffe\uffff\ud800-\udfff]/u;

// Node의 euc-kr 변환기가 KS X 1001만 지원하는 경우에도 CP949 확장 한글을 빠뜨리지 않는다.
// office-page-fetch의 UHC 순서와 같되, 가격표는 ASCII·한글·원화 기호 외의 대체 해독을 허용하지 않는다.
function koreanCsv(bytes) {
  const pairs = Buffer.alloc(2350 * 2);
  for (let i = 0; i < 2350; i++) {
    pairs[i * 2] = 0xb0 + Math.floor(i / 94);
    pairs[i * 2 + 1] = 0xa1 + i % 94;
  }
  const core = new TextDecoder('euc-kr', {fatal:true}).decode(pairs);
  const assigned = new Set(core);
  if (assigned.size !== 2350 || /[^가-힣]/.test(core)) invalid();
  let extra = '';
  for (let code = 0xac00; code <= 0xd7a3; code++) {
    const syllable = String.fromCharCode(code);
    if (!assigned.has(syllable)) extra += syllable;
  }
  let text = '';
  for (let i = 0; i < bytes.length; i++) {
    const a = bytes[i];
    if (a < 0x80) { text += String.fromCharCode(a); continue; }
    const b = bytes[++i];
    if (a === 0xa3 && b === 0xdc) { text += '₩'; continue; }
    if (a >= 0xb0 && a <= 0xc8 && b >= 0xa1 && b <= 0xfe) {
      text += core[(a - 0xb0) * 94 + b - 0xa1];
      continue;
    }
    const offset = b >= 0x41 && b <= 0x5a ? b - 0x41 :
      b >= 0x61 && b <= 0x7a ? 26 + b - 0x61 :
      b >= 0x81 && b <= (a < 0xa1 ? 0xfe : 0xa0) ? 52 + b - 0x81 : -1;
    const index = (a < 0xa1 ? (a - 0x81) * 178 : 32 * 178 + (a - 0xa1) * 84) + offset;
    if (a < 0x81 || offset < 0 || index >= extra.length) invalid();
    text += extra[index];
  }
  return text;
}

function csvText(bytes) {
  try { return utf8(bytes); }
  catch {
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) invalid();
    return koreanCsv(bytes);
  }
}

function won(value, max) {
  const match = /^(?:₩\s*)?(0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\s*원)?$/.exec(value);
  if (!match) return null;
  const price = Number(match[1].replaceAll(',', ''));
  return price <= max ? price : null;
}

const headings = {
  flavor: /^(?:상품명?|제품명?|메뉴명?|품명|품목명?|이름|맛|종류)$/,
  size: /^(?:크기|사이즈|규격)$/,
  base: /^(?:가격|단가|기본가|기본가격|기본금액|판매가|금액)$/,
  name: /^(?:옵션명?|추가옵션명?|추가항목명?)$/,
  price: /^(?:옵션가격|옵션가|옵션금액|옵션추가금|추가금액?|추가요금|추가가격|추가비용)$/
};

// '단위'와 '천원'이 다른 칸일 수 있다. 값을 추측해 환산하지 않고 표 전체를 보류한다.
function checkUnit(text) {
  const compact = text.replace(/\s/g, '');
  if (/단위(?![:：]?[(\[（]?(?:원|₩|KRW))/i.test(compact) ||
      /[(\[（](?:십|백|천|만|십만|백만|k)(?:원)?[)\]）]/i.test(compact) ||
      /(?:^|기준|모두|금액|단가|가격|표기|표시|[:：])(?:십|백|천|만|십만|백만)원/.test(compact) ||
      /(?:십|백|천|만)원(?:기준|단위|표기|표시)/.test(compact) ||
      /(?:^|[:：])(1,?000|10,?000)원(?:기준|씩|으로|단위)/.test(compact) ||
      /(?:^|가격|금액|단가|단위)[(\[（](?:1,?000|10,?000)원/.test(compact) ||
      /[(\[（](?:1,?000|10,?000)원[)\]）](?:단위|기준)/.test(compact)) invalid();
}

function header(cells, bad = false) {
  // 이름이 '맛'이나 '옵션'인 데이터 한 줄 때문에 나머지 표를 버리지 않는다.
  if (cells.some(cell => cell && won(cell, 100_000_000) !== null)) return null;
  if (!bad && cells.filter(Boolean).length === 1) return null;
  const columns = {};
  let unknown = bad;
  for (const [i, cell] of cells.entries()) {
    if (!cell) continue;
    const label = cell.replace(/\s/g, '').replace(/\(원\)$/, '');
    const key = Object.keys(headings).find(k => headings[k].test(label));
    // 단위나 열 순서를 확인할 수 없는 머리행 뒤에서 기본 열 순서로 추측하지 않는다.
    if (!key) { unknown = true; continue; }
    if (key in columns) invalid();
    columns[key] = i;
  }
  if (!Object.keys(columns).length) return null;
  if (unknown || !('flavor' in columns && 'base' in columns)) invalid();
  if (('name' in columns) !== ('price' in columns)) invalid();
  return columns;
}

const two = {flavor: 0, base: 1};
const three = {flavor: 0, size: 1, base: 2};
const five = {...three, name: 3, price: 4};

function menuRow(line, cells, columns, explicitWon) {
  const map = columns ?? ({2: two, 3: three, 5: five})[cells.length];
  if (!map) return null;
  const indices = Object.values(map);
  if (cells.some((v, i) => v && (!indices.includes(i) || /^[=+@-]|[\r\n\t]/.test(v)))) return null;
  let flavor = cells[map.flavor] || '', size = cells[map.size] || '';
  const rawBase = cells[map.base] || '';
  if (!explicitWon && /^[1-9]\d{0,2}$/.test(rawBase.trim())) return null;
  const base = won(rawBase, 100_000_000);
  if (base === null || !flavor) return null;
  if (!('size' in map)) {
    const suffix = /\s(\d{1,2}호|미니|도시락|소형|중형|대형|기본|소|중|대|XS|S|M|L|XL|XXL)$/i.exec(flavor);
    if (suffix) {
      size = suffix[1];
      flavor = flavor.slice(0, suffix.index).trimEnd();
    }
  }
  const extras = [];
  const name = cells[map.name] || '', amount = cells[map.price] || '';
  // 따옴표가 빠진 42,000이나 1,000,000의 일부를 크기나 옵션명으로 읽지 않는다.
  if ([size, name].some(v => v && /^[₩\d,.\s원]+$/.test(v))) return null;
  if (name || amount) {
    const price = won(amount, 10_000_000);
    if (!name || price === null) return null;
    extras.push({name, price});
  }
  return {line, flavor, size, base, extras};
}

// 따옴표 안의 개행도 원본 줄 번호에 포함한다.
function delimited(text, separator, accept) {
  let cells = [], value = '', quoted = false, closed = false, line = 1, start = 1;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === undefined) invalid();
      else {
        if (ch === '\n') line++;
        value += ch;
      }
    } else if (ch === separator || ch === '\n' || ch === undefined) {
      cells.push(value.trim());
      value = '';
      closed = false;
      if (ch !== separator) {
        accept(start, cells, line !== start);
        start = ++line;
        cells = [];
      }
    } else if (closed) {
      if (!/\s/.test(ch)) invalid();
    } else if (ch === '"') {
      if (value.trim()) invalid();
      value = '';
      quoted = true;
    } else value += ch;
  }
}

function textRows(text, kind, accept) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (controls.test(text) || /[\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ue000-\uf8ff\ufeff]/.test(text)) invalid();
  if (kind === 'csv' || text.includes('\t')) {
    const first = text.split('\n').find(s => s.trim()) || '';
    const tab = kind !== 'csv' || first.replace(/"(?:[^"]|"")*"/g, '').includes('\t');
    delimited(text, tab ? '\t' : ',', accept);
    return;
  }
  for (const [i, raw] of text.split('\n').entries()) {
    const s = raw.trim();
    if (!s) continue;
    checkUnit(s);
    const parts = Array.from(s.matchAll(/\S+/g));
    if (!/\d/.test(s)) continue;
    // 사진에서는 맨 끝의 금액 한 개만 분리한다. 앞에 또 다른 금액이나 연산이 있으면 보류한다.
    let amount = parts.pop();
    if (amount[0] === '원' && parts.length) amount = parts.pop();
    if (parts.at(-1)?.[0] === '₩') amount = parts.pop();
    const name = s.slice(0, amount.index).trimEnd(), price = s.slice(amount.index);
    const ambiguous = /^\d{1,3}$/.test(price) || /[₩%~→=+$€£¥]|\d\s*(?:원|만)|할인|특가|정가|행사가|[/:,−–—-]$/.test(name) ||
      parts.some(([p]) => /\d/.test(p) && !/^\d{1,2}호$/.test(p));
    accept(i + 1, ambiguous ? [s] : [name, price], false, true);
  }
}

// 가격표에 필요한 XML 부분만 읽는다. 깊이와 요소 수는 압축 해제 한도와 별도로 제한한다.
function xmlPart(zip, path, root) {
  const xml = utf8(zip.read(path)).replace(/^<\?xml\s[^<>]*\?>/, '');
  if (controls.test(xml) || /<[!?]|<[^<>]*<|&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});)/.test(xml)) invalid();
  for (const [entity] of xml.matchAll(/&#[^;]+;/g)) {
    const value = decode(entity);
    if (!value || controls.test(value)) invalid();
  }
  const stack = [], doc = {children: [], text: ''};
  let pos = 0, count = 0;
  const attribute = /\s+([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  for (const t of tags(xml)) {
    const parent = stack.at(-1) || doc;
    const text = xml.slice(pos, t.start);
    if (text.includes('<') || (!stack.length && text.trim())) invalid();
    if (text) parent.text += decode(text);
    pos = t.end;
    if (t.close) {
      if (t.self || t.attrs.trim() || stack.pop()?.tag !== t.name) invalid();
      continue;
    }
    if (++count > 60000 || stack.length >= 48 || t.attrs.length > 16384) invalid();
    const attrs = Object.create(null);
    const raw = t.attrs.trimEnd();
    attribute.lastIndex = 0;
    while (attribute.lastIndex < raw.length) {
      const m = attribute.exec(raw);
      if (!m || m[1] in attrs) invalid();
      attrs[m[1]] = decode(m[2] ?? m[3]);
    }
    const node = {tag: t.name, name: t.name.split(':').at(-1), attrs, children: [], text: ''};
    parent.children.push(node);
    if (!t.self) stack.push(node);
  }
  if (stack.length || xml.slice(pos).trim() || doc.children.length !== 1 || doc.children[0].name !== root) invalid();
  return doc.children[0];
}

function child(node, name) {
  const matches = node.children.filter(c => c.name === name);
  if (matches.length > 1) invalid();
  return matches[0];
}

function relationships(zip, path) {
  const rels = xmlPart(zip, path, 'Relationships');
  const ids = new Map();
  for (const {name, attrs: a} of rels.children) {
    if (name !== 'Relationship' || !a.Id || ids.has(a.Id) || !a.Target ||
        (a.TargetMode && a.TargetMode !== 'Internal') || /[:\\]|^\/\//.test(a.Target)) invalid();
    ids.set(a.Id, a);
  }
  return ids;
}

function firstSheet(zip, single) {
  const book = xmlPart(zip, 'xl/workbook.xml', 'workbook');
  if (single && child(book, 'sheets')?.children.length !== 1) invalid();
  const first = child(book, 'sheets')?.children.find(c => c.name === 'sheet')?.attrs;
  const id = first?.['r:id'];
  if (!id || (first.state && first.state !== 'visible') || child(book, 'externalReferences')) invalid();
  const path = 'xl/_rels/workbook.xml.rels';
  for (const name of zip.names()) {
    if (name !== path && name.endsWith('.rels')) relationships(zip, name);
  }
  const rels = relationships(zip, path);
  for (const {Target} of rels.values()) {
    if (/[%?#]|(?:^|\/)\.\.?(?:\/|$)|\/\//.test(Target)) invalid();
  }
  const sheet = rels.get(id);
  const match = /^(?:\/xl\/)?(worksheets\/[\w.-]+\.xml)$/.exec(sheet?.Target || '');
  if (!match || (sheet.Type && !sheet.Type.endsWith('/worksheet'))) invalid();
  return 'xl/' + match[1];
}

function numericStyles(zip) {
  if (!zip.has('xl/styles.xml')) return [true];
  const styles = xmlPart(zip, 'xl/styles.xml', 'styleSheet');
  const formats = new Map();
  for (const {attrs: a} of child(styles, 'numFmts')?.children || []) {
    if (!a.numFmtId || formats.has(a.numFmtId) || !a.formatCode || a.formatCode.length > 1024) invalid();
    // 날짜, 시간, 백분율, 지수 등으로 표시되는 숫자를 원화로 쓰지 않는다.
    // 따옴표나 이스케이프로 숫자를 덧붙이거나 후행 쉼표로 자릿수를 줄인 표시도 제외한다.
    const mask = a.formatCode.replace(/\[\$₩-[\da-f]+\]|\[(?:red|black|blue|green)\]/gi, '')
      .replace(/"[₩원 ()+-]*"|\\[₩원 ()+-]|_[ ()-]|\*[ -]/g, '');
    const numeric = /[0#]/.test(mask) && /^[0#.,₩원 ();@+-]+$/.test(mask) && !/,(?![0#])/.test(mask);
    formats.set(a.numFmtId, /^general$/i.test(mask) || numeric);
  }
  const xfs = child(styles, 'cellXfs');
  if (!xfs) return [true];
  return xfs.children.map(({attrs}) => {
    const id = attrs.numFmtId ?? '0';
    return formats.get(id) ?? /^(?:[0-8]|3[7-9]|4[0-4]|49)$/.test(id);
  });
}

function richText(node) {
  let value = '';
  for (const part of node.children) {
    if (part.name === 't') value += part.text;
    if (part.name === 'r') value += child(part, 't')?.text || '';
    if (value.length > 32767) invalid();
  }
  return value.trim();
}

function cellValue(cell, strings, styles) {
  const {t = 'n', s = '0'} = cell.attrs;
  if (child(cell, 'f') || !['n', 's', 'inlineStr', 'str'].includes(t)) return null;
  const inline = child(cell, 'is'), v = child(cell, 'v');
  if (inline && (v || t !== 'inlineStr')) invalid();
  if (inline) return richText(inline);
  const value = v?.text.trim() || '';
  if (!value) return '';
  if (v.children.length || value.length > 32767) invalid();
  if (t === 's') {
    if (!/^\d+$/.test(value) || !Object.hasOwn(strings, Number(value))) invalid();
    return strings[Number(value)];
  }
  if (t === 'str') return value;
  return t === 'n' && /^\d+$/.test(s) && styles[Number(s)] && /^\d+$/.test(value) ? value : null;
}

function workbookRows(bytes, accept, single = false) {
  const zip = readZip(Buffer.from(bytes), ZIP_LIMITS);
  if (zip.names().some(n => /^(?:\/|xl\/(?:externalLinks\/|connections\.xml))|[:\\]|(?:^|\/)\.\.?(?:\/|$)|vbaProject\.bin$/i.test(n))) invalid();
  if (zip.has('[Content_Types].xml') && /macroEnabled|vbaProject/i.test(utf8(zip.read('[Content_Types].xml')))) invalid();
  const path = firstSheet(zip, single);
  const strings = zip.has('xl/sharedStrings.xml')
    ? xmlPart(zip, 'xl/sharedStrings.xml', 'sst').children.filter(n => n.name === 'si').map(richText) : [];
  const styles = numericStyles(zip);
  const sheet = xmlPart(zip, path, 'worksheet');
  if (single && sheet.children.some(part => part.name === 'cols' && part.children.some(col =>
    ['1','true'].includes(col.attrs.hidden) || Number(col.attrs.width) === 0))) invalid();
  const data = child(sheet, 'sheetData');
  if (!data) invalid();
  // 병합이나 배열 수식 범위에서는 값이 있는 셀에도 수식이나 생략된 칸이 보이지 않을 수 있다.
  const spans = [];
  function exclude(ref) {
    const match = /^[A-Z]{1,3}([1-9]\d{0,6})(?::[A-Z]{1,3}([1-9]\d{0,6}))?$/.exec(ref);
    if (!match || spans.length >= 256) invalid();
    const start = Number(match[1]), end = Number(match[2] ?? start);
    if (end < start) invalid();
    spans.push([start, end]);
  }
  for (const range of child(sheet, 'mergeCells')?.children || []) exclude(range.attrs.ref);
  for (const row of data.children) for (const cell of row.children) {
    const ref = child(cell, 'f')?.attrs.ref;
    if (ref !== undefined) exclude(ref);
  }
  let last = 0;
  for (const row of data.children) {
    const index = row.attrs.r ?? row.children[0]?.attrs.r?.match(/\d+$/)?.[0] ?? String(last + 1);
    const line = Number(index);
    if (row.name !== 'row' || !/^[1-9]\d*$/.test(index) || line <= last || line > 1048576) invalid();
    last = line;
    const cells = [];
    let column = 0, bad = ['1', 'true'].includes(row.attrs.hidden) || spans.some(([a,b]) => a <= line && line <= b);
    for (const cell of row.children) {
      if (cell.name !== 'c') invalid();
      const address = cell.attrs.r;
      let next = column + 1;
      if (address !== undefined) {
        const match = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
        if (!match || Number(match[2]) !== line) invalid();
        next = [...match[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
      }
      if (next <= column || next > 16384) invalid();
      column = next;
      const value = cellValue(cell, strings, styles);
      if (value && (column > 64 || value.length > 256)) invalid();
      if (value === null) bad = true;
      else if (value) cells[column - 1] = value;
    }
    accept(line, cells, bad);
  }
}

function parsePriceSheet(input) {
  try {
    const {kind, bytes, text} = input;
    const binary = Object.hasOwn(input, 'bytes');
    if (binary === Object.hasOwn(input, 'text')) invalid();
    const rows = [];
    let skipped = 0, columns, explicitWon = false;
    function accept(line, cells, bad = false, plain = false) {
      if (!bad && !cells.some(Boolean)) return;
      checkUnit(cells.join(''));
      if (/^단위[:：]?(?:원|₩|KRW)$/i.test(cells.join('').replace(/\s/g,''))) explicitWon = true;
      const labels = plain ? null : header(cells, bad);
      if (labels) { columns = labels; return; }
      if (rows.length + skipped >= 100) invalid();
      const row = !bad && menuRow(line, cells, columns, explicitWon);
      if (row) rows.push(row);
      else skipped++;
    }
    if (binary) {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength > (kind === 'xlsx' ? 4 * MiB : TEXT_LIMIT)) invalid();
      if (kind === 'xlsx') workbookRows(bytes, accept);
      else if (kind === 'csv') textRows(csvText(bytes), kind, accept);
      else invalid();
    } else {
      if (!['csv', 'ocr', 'text'].includes(kind) || typeof text !== 'string' || Buffer.byteLength(text) > TEXT_LIMIT) invalid();
      textRows(text, kind, accept);
    }
    if (!rows.length) invalid();
    return {rows, skipped};
  } catch {
    invalid();
  }
}

module.exports = {parsePriceSheet, textRows, csvText, workbookRows};
