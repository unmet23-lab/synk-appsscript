'use strict';
// 홈택스와 은행에서 받은 표 파일을 글자 표로 읽는다(2026-12-19 솔리오 장부). 칸의 뜻은 모르고, 시트마다 [[칸, 칸, …], …]만 낸다.
// 홈택스 목록은 옛 엑셀(.xls, BIFF8)이고 은행은 .xls, .xlsx, 확장자만 .xls인 웹 표(HTML), CSV를 섞어 쓴다. 그래서 확장자가 아니라 앞 바이트로 가른다.
// 매크로와 수식은 돌리지 않는다. 수식 칸은 저장해 둔 값만 읽는다. 네트워크와 다른 파일은 건드리지 않는다.
const {readBankWorkbook} = require('./card-statement-xlsx.cjs');

/* 한도를 넘으면 앞부분만 읽지 않고 LIMIT으로 거절한다. 빠진 거래가 있는 장부는 없느니만 못하다 */
const MAX_BYTES = 20 * 1024 * 1024, MAX_ROWS = 30000, MAX_COLUMNS = 256, MAX_SHEETS = 60;
/* 칸 하나의 글은 2,000자까지만 쥔다. 날짜와 금액, 이름은 그 안에 다 들고, 넘치는 것은 표 둘레의 안내문뿐이다 */
const MAX_CELL = 2000;
const fail = code => Object.assign(new Error(code), {code});
const clean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f\u00a0]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, MAX_CELL);
const pad = n => String(n).padStart(2, '0');
/* 합친 칸을 펼친 글은 파일마다 모두 이만큼까지만 쥔다 */
const MAX_TEXT = 40e6, holder = () => { let size = 0; return v => { if ((size += v.length) > MAX_TEXT) throw fail('LIMIT'); return v; }; };
/* 위 칸과 합쳐져 값을 물려받은 칸. 합친 금액을 줄마다 다시 세지 않게 읽는 쪽(solio-tax-read.cjs)에 알린다 */
const mark = (row, k, value) => Object.defineProperty(row, k, {value}), keep = (row, c) => { if (!row.held) mark(row, 'held', new Set()); row.held.add(c); };

/* ── 옛 엑셀의 겉(OLE 복합 파일) ── */
function oleStreams(buf) {
  if (buf.length < 512) throw fail('FORMAT');
  const ss = 1 << buf.readUInt16LE(30), ms = 1 << buf.readUInt16LE(32), cutoff = buf.readUInt32LE(56), per = ss / 4;
  if (![512, 4096].includes(ss) || ms !== 64) throw fail('FORMAT');
  const END = 0xFFFFFFFA, max = Math.ceil(buf.length / ss), at = s => (s + 1) * ss;
  const u32 = (s, i) => { const p = at(s) + i * 4; if (p + 4 > buf.length) throw fail('FORMAT'); return buf.readUInt32LE(p); };
  const fatAt = [];
  for (let i = 0; i < 109; i++) { const s = buf.readUInt32LE(76 + i * 4); if (s < END) fatAt.push(s); }
  for (let s = buf.readUInt32LE(68), n = 0; s < END; n++) {
    if (n > max) throw fail('FORMAT');
    for (let i = 0; i < per - 1; i++) { const f = u32(s, i); if (f < END) fatAt.push(f); }
    s = u32(s, per - 1);
  }
  if (fatAt.length > max) throw fail('FORMAT');
  const next = s => { const f = fatAt[Math.floor(s / per)]; return f === undefined ? 0xFFFFFFFE : u32(f, s % per); };
  const chain = first => {
    const out = [];
    for (let s = first, n = 0; s < END; s = next(s), n++) {
      if (n > max || at(s) >= buf.length) throw fail('FORMAT');
      out.push(buf.subarray(at(s), Math.min(buf.length, at(s) + ss)));
    }
    return Buffer.concat(out);
  };
  const dir = chain(buf.readUInt32LE(48)), list = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const len = dir.readUInt16LE(p + 64), type = dir[p + 66];
    if (!type || len < 2 || len > 64) continue;
    list.push({name: dir.toString('utf16le', p, p + len - 2), type, start: dir.readUInt32LE(p + 116), size: dir.readUInt32LE(p + 120)});
  }
  const root = list.find(e => e.type === 5);
  let mini = null, miniFat = null;
  const read = e => {
    if (e.size > MAX_BYTES) throw fail('LIMIT');
    if (e.size >= cutoff) return chain(e.start).subarray(0, e.size);
    mini ??= root ? chain(root.start) : Buffer.alloc(0);
    miniFat ??= chain(buf.readUInt32LE(60));
    const out = [];
    for (let s = e.start, n = 0; s < END; n++) {
      if (n > mini.length / 64 + 1 || s * 4 + 4 > miniFat.length) throw fail('FORMAT');
      out.push(mini.subarray(s * 64, s * 64 + 64));
      s = miniFat.readUInt32LE(s * 4);
    }
    return Buffer.concat(out).subarray(0, e.size);
  };
  // 흐름의 이름은 크고 작은 글자를 가리지 않는다
  const find = name => list.find(e => e.type === 2 && e.name.toLowerCase() === name.toLowerCase());
  return {has: name => !!find(name), read: name => { const e = find(name); return e ? read(e) : null; }};
}

/* ── 옛 엑셀의 속(BIFF8) ── 끝 표시 앞에서 끊긴 파일은 앞부분만 읽지 않고 거절한다. to: 다음 시트가 시작하는 자리. 그 앞에서 끝 표시가 나와야 한다 */
function* records(buf, from = 0, to = buf.length) {
  for (let p = from; p + 4 <= to;) {
    const type = buf.readUInt16LE(p), len = buf.readUInt16LE(p + 2);
    if (p + 4 + len > to) break;
    yield {type, at: p, data: buf.subarray(p + 4, p + 4 + len)};
    p += 4 + len;
  }
  throw fail('FORMAT');
}
/* 함께 쓰는 글 표. 긴 글은 CONTINUE로 이어지고, 이어진 조각의 첫 바이트가 글자 폭을 다시 말한다 */
function sharedStrings(parts) {
  let part = 0, p = 8;
  const out = [], total = parts[0].readUInt32LE(4);
  if (total > 400000) throw fail('LIMIT');
  const buf = () => parts[part];
  const more = () => { while (part < parts.length && p >= buf().length) { part++; p = 0; } if (part >= parts.length) throw fail('FORMAT'); };
  const byte = () => { more(); return buf()[p++]; };
  const u16 = () => byte() | (byte() << 8);
  const skip = n => { for (let left = n; left > 0;) { more(); const take = Math.min(left, buf().length - p); p += take; left -= take; } };
  for (let i = 0; i < total; i++) {
    const chars = u16();
    let flags = byte();
    const runs = flags & 8 ? u16() : 0, ext = flags & 4 ? u16() | (u16() << 16) : 0;
    let text = '';
    for (let left = chars; left > 0;) {
      if (p >= buf().length) { part++; p = 0; if (part >= parts.length) throw fail('FORMAT'); flags = buf()[p++]; }
      const wide = flags & 1, room = Math.floor((buf().length - p) / (wide ? 2 : 1)), take = Math.min(left, room);
      if (take <= 0) { p = buf().length; continue; }
      text += buf().toString(wide ? 'utf16le' : 'latin1', p, p + take * (wide ? 2 : 1));
      p += take * (wide ? 2 : 1);
      left -= take;
    }
    skip(runs * 4 + ext);
    out.push(text);
  }
  return out;
}
function unicode(buf, p, lenBytes = 2) {
  const chars = lenBytes === 2 ? buf.readUInt16LE(p) : buf[p], flags = buf[p + lenBytes], from = p + lenBytes + 1;
  // 적힌 글자 수보다 남은 것이 짧으면 잘린 글이다. 앞부분만 금액이나 이름으로 쓰지 않는다
  if (from + chars * (flags & 1 ? 2 : 1) > buf.length) throw fail('FORMAT');
  return buf.toString(flags & 1 ? 'utf16le' : 'latin1', from, from + chars * (flags & 1 ? 2 : 1));
}
const rk = v => { const n = v & 2 ? v >> 2 : (() => { const b = Buffer.alloc(8); b.writeInt32LE(v & ~3, 4); return b.readDoubleLE(0); })(); return v & 1 ? n / 100 : n; };
/* 서식 글이 날짜를 뜻하는가. 따옴표 안과 색 이름은 서식이 아니다. 「h"시" mm"분"」처럼 감싸 적은 날짜와 시각의 단위만 남긴다 */
const bare = f => String(f).replace(/([yhms]\]?)\s*(?:"\s*([년월시분초])\s*"|\\([년월시분초]))/gi, '$1$2$3').replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, ''), dateFormat = f => /[yd]|h+\]?[:시]|년|월/i.test(bare(f)) && !/[#?]/.test(String(f).replace(/"[^"]*"/g, '')), timeFormat = f => dateFormat(f) && !/[yd년월일]/i.test(bare(f)), monthFormat = f => dateFormat(f) && /[y년]/i.test(bare(f)) && /[m월]/i.test(bare(f)) && !/[dhs일시초]/i.test(bare(f));
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const TIME_IDS = new Set([18, 19, 20, 21, 32, 33, 45, 46, 47]);
/* 날은 정수 쪽에서만 정한다. 23시 59분 59.6초를 반올림해 다음 날로 넘기면 신고 기간이 바뀐다 */
function dateText(n, date1904, clock, month) {
  if (!(n >= 0 && n < 2958466)) return String(n);
  const t = Math.min(86399, Math.round((n % 1) * 86400)), time = `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
  if (n < 1) return clock || n > 0 ? time : String(n);
  const d = new Date((Math.floor(n) - (date1904 ? 24107 : n < 60 ? 25568 : 25569)) * 86400000), day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  // 「2026년 5월」로 보이게 해 둔 칸은 그 달 1일을 담고 있을 뿐이다
  return !Number.isInteger(n) ? `${day} ${time}` : month && day.endsWith('-01') ? day.slice(0, 7) : day;
}
const numberText = n => (Number.isSafeInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6));

function readXls(bytes) {
  const ole = oleStreams(bytes);
  if (ole.has('EncryptedPackage')) throw fail('LOCKED');
  const book = ole.read('Workbook') || ole.read('Book');
  if (!book) throw fail('FORMAT');
  const sheets = [], formats = new Map(), xfs = [], hold = holder();
  let strings = [], sst = null, date1904 = false, first = true;
  for (const {type, data} of records(book)) {
    if (first) { if (type !== 0x0809 || data.readUInt16LE(0) !== 0x0600) throw fail('FORMAT'); first = false; continue; }
    if (sst && type !== 0x003C) { strings = sharedStrings(sst); sst = null; }
    if (type === 0x002F) throw fail('LOCKED');
    if (type === 0x0022) date1904 = data.readUInt16LE(0) === 1;
    else if (type === 0x0085) sheets.push({at: data.readUInt32LE(0), kind: data[5], name: unicode(data, 6, 1)});
    else if (type === 0x041E) formats.set(data.readUInt16LE(0), unicode(data, 2));
    else if (type === 0x00E0) xfs.push(data.readUInt16LE(2));
    else if (type === 0x00FC) sst = [data];
    else if (type === 0x003C && sst) sst.push(data);
    else if (type === 0x000A) break;
  }
  if (sst) strings = sharedStrings(sst);
  const isDate = xfs.map(id => (formats.has(id) ? dateFormat(formats.get(id)) : DATE_IDS.has(id))), isTime = xfs.map(id => (formats.has(id) ? timeFormat(formats.get(id)) : TIME_IDS.has(id))), isMonth = xfs.map(id => (formats.has(id) ? monthFormat(formats.get(id)) : id === 17));
  const show = (n, xf) => (isDate[xf] ? dateText(n, date1904, isTime[xf], isMonth[xf]) : numberText(n)), shared = i => { if (i >= strings.length) throw fail('FORMAT'); return strings[i]; };
  const tables = sheets.filter(s => s.kind === 0);
  if (tables.length > MAX_SHEETS) throw fail('LIMIT');
  return tables.map(s => {
    const rows = new Map(), merged = [];
    let open = false, pending = null, inner = 0;
    const put = (r, c, v) => {
      if (c >= MAX_COLUMNS) throw fail('LIMIT');
      let row = rows.get(r);
      if (!row) { if (rows.size >= MAX_ROWS) throw fail('LIMIT'); rows.set(r, row = []); }
      row[c] = clean(v);
    };
    for (const {type, data} of records(book, s.at, Math.min(book.length, ...sheets.filter(x => x.at > s.at).map(x => x.at)))) {
      if (!open) { if (type !== 0x0809) throw fail('FORMAT'); open = true; continue; }
      // 시트 안에 끼워 넣은 차트도 제 처음과 끝이 있다. 그 안의 값은 거래가 아니고, 그 끝이 시트의 끝도 아니다
      if (type === 0x0809) { inner++; continue; }
      if (type === 0x000A) { if (!inner) break; inner--; continue; }
      if (inner) continue;
      if (type === 0x00FD) put(data.readUInt16LE(0), data.readUInt16LE(2), shared(data.readUInt32LE(6)));
      else if (type === 0x0204) put(data.readUInt16LE(0), data.readUInt16LE(2), unicode(data, 6));
      else if (type === 0x0203) put(data.readUInt16LE(0), data.readUInt16LE(2), show(data.readDoubleLE(6), data.readUInt16LE(4)));
      else if (type === 0x027E) put(data.readUInt16LE(0), data.readUInt16LE(2), show(rk(data.readInt32LE(6)), data.readUInt16LE(4)));
      else if (type === 0x00BD) for (let p = 4, c = data.readUInt16LE(2); p + 6 <= data.length - 2; p += 6, c++) put(data.readUInt16LE(0), c, show(rk(data.readInt32LE(p + 2)), data.readUInt16LE(p)));
      else if (type === 0x0006) {
        const r = data.readUInt16LE(0), c = data.readUInt16LE(2);
        if (data.readUInt16LE(12) !== 0xFFFF) put(r, c, show(data.readDoubleLE(6), data.readUInt16LE(4)));
        else { pending = data[6] === 0 ? [r, c] : null; if (data[6] === 1) put(r, c, data[8] ? 'TRUE' : 'FALSE'); }
      } else if (type === 0x0207 && pending) { put(...pending, unicode(data, 0)); pending = null; }
      // 참과 거짓으로 적은 칸. 「취소여부」가 이렇게 오기도 한다. 오류 칸(마지막 바이트가 1)은 값이 아니다
      else if (type === 0x0205 && !data[7]) put(data.readUInt16LE(0), data.readUInt16LE(2), data[6] ? 'TRUE' : 'FALSE');
      else if (type === 0x00E5) for (let i = 0, p = 2; i < data.readUInt16LE(0) && p + 8 <= data.length; i++, p += 8) merged.push([0, 2, 4].map(n => data.readUInt16LE(p + n)));
    }
    // 아래로 합친 칸은 그 아래 줄에도 같은 값이 선다. 글이 하나도 없는 줄은 새로 만들지 않는다
    const down = (r, c, v) => { const row = rows.get(r); if (row && !row[c]) { row[c] = hold(v); keep(row, c); } };
    for (const [from, to, c] of merged) { const v = rows.get(from)?.[c]; if (!v || to <= from) continue; if (to - from < rows.size) for (let r = from + 1; r <= to; r++) down(r, c, v); else for (const r of rows.keys()) if (r > from && r <= to) down(r, c, v); }
    return titled([...rows].sort((a, b) => a[0] - b[0]).map(([, row]) => { const full = Array.from(row, v => v ?? ''); return row.held ? mark(full, 'held', row.held) : full; }), s.name);
  });
}

/* ── 글로 된 표(HTML, 2003 XML, CSV) ── */
function text(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le', {fatal: true}).decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be', {fatal: true}).decode(bytes);
  try { return new TextDecoder('utf-8', {fatal: true}).decode(bytes); } catch { /* 은행 파일은 아직 EUC-KR이 많다 */ }
  try { return new TextDecoder('euc-kr', {fatal: true}).decode(bytes); } catch { throw fail('FORMAT'); }
}
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '};
const decode = s => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,6});/gi, (m, v) => {
  if (v[0] !== '#') return ENT[v.toLowerCase()] ?? m;
  const n = /^#x/i.test(v) ? parseInt(v.slice(2), 16) : Number(v.slice(1));
  return n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : '';
});
/* 화면에 보이지 않는 주석과 코드는 먼저 덜어 낸다. 그 안의 표 조각을 거래로 읽지 않는다. 닫히지 않았으면 내려받다 끊긴 파일이다 */
function visible(src, open = /<!--|<(script|style)\b[^>]*>/gi) {
  let out = '', at = 0;
  for (;;) {
    open.lastIndex = at;
    const m = open.exec(src);
    if (!m) return out + src.slice(at);
    const shut = m[1] ? new RegExp(`</${m[1]}\\s*>`, 'gi') : /-->/g;
    shut.lastIndex = m.index + (m[1] ? m[0].length : 4);
    const end = shut.exec(src);
    if (!end) throw fail('FORMAT');
    out += src.slice(at, m.index); at = end.index + end[0].length;
  }
}
/* 칸을 합친 수. 0은 끝까지라는 뜻이다 */
const span = (attrs, name, most) => { const n = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*["\']?\\s*(\\d+)', 'i').exec(attrs)?.[1]; return n === undefined ? 1 : Math.min(most, Number(n) || (name === 'rowspan' ? most : 1)); };
/* 따옴표 안의 꺾쇠(title="매출액 > 0")에서 태그가 끝나지 않는다. 따옴표의 짝이 맞지 않는 태그는 첫 꺾쇠에서 끝난 것으로 본다 */
const INSIDE = '(?:[^<>"\']|"[^"<]*"|\'[^\'<]*\')*', TAGS = new RegExp(`<${INSIDE}>|<[^>]*>`, 'g'), PARTS = new RegExp(`<(\\/?)(table|caption|thead|tbody|tfoot|tr|td|th)\\b(${INSIDE}|[^>]*)>`, 'gi');
function readHtml(src) {
  src = visible(src);
  const hold = holder();
  // 표 안에 표가 또 있으면 바깥 표를 잠시 두었다가 안쪽이 닫힌 뒤에 이어 읽는다
  const tables = [], outer = [];
  let t = null;
  const drop = c => { const d = t.down[c]; d.n--; t.row.push(hold(d.v)); if (d.v) keep(t.row, c); };
  const fill = () => { while (t.down[t.row.length]?.n > 0) drop(t.row.length); };
  const closeCell = end => {
    if (!t.cell || !t.row) return;
    const {cell} = t, v = clean(decode((cell.had + src.slice(cell.from, end)).replace(/<br\s*\/?>/gi, ' ').replace(TAGS, '')));
    fill();
    if (v && t.row.length >= MAX_COLUMNS) throw fail('LIMIT');
    for (let i = 0; i < cell.cols; i++) { const at = t.row.length; t.row.push(i ? '' : hold(v)); if (cell.rows > 1) t.down[at] = {n: cell.rows - 1, v: i ? '' : v}; }
    fill();
    t.cell = null;
  };
  const closeRow = end => {
    if (!t.row) return;
    closeCell(end);
    // 아래로 합친 칸은 이 줄에 칸이 모자라거나 하나도 없어도 한 줄씩 줄어든다
    for (let c = t.row.length; c < t.down.length; c++) if (t.down[c]?.n > 0) { while (t.row.length < c) t.row.push(''); drop(c); }
    if (t.row.length > MAX_COLUMNS) { while (t.row.length && !t.row.at(-1)) t.row.pop(); if (t.row.length > MAX_COLUMNS) throw fail('LIMIT'); }
    if (t.rows.length >= MAX_ROWS) throw fail('LIMIT');
    t.rows.push(t.row); t.row = null;
  };
  for (const m of src.matchAll(PARTS)) {
    const close = m[1] === '/', tag = m[2].toLowerCase(), next = m.index + m[0].length;
    // 표의 이름(caption)은 맨 윗줄에 적힌 제목과 같다. 무슨 자료인지가 여기에만 적혀 있기도 하다
    if (tag === 'caption') { if (t && !close) t.name = next; else if (t?.name) { const v = clean(decode(src.slice(t.name, m.index).replace(/<[^>]*>/g, ' '))); if (v) t.rows.unshift([v]); t.name = 0; } continue; }
    // 안쪽 표의 글은 바깥 칸의 글에 섞지 않는다
    if (tag === 'table' && !close) { if (t) { if (t.cell) t.cell.had += src.slice(t.cell.from, m.index) + ' '; outer.push(t); } t = {rows: [], row: null, cell: null, down: []}; tables.push(t.rows); if (tables.length > 200 || outer.length > 20) throw fail('LIMIT'); } else if (!t) continue;
    else if (tag === 'table') { closeRow(m.index); t = outer.pop() || null; if (t?.cell) t.cell.from = next; }
    // 줄 묶음이 끝나면 아래로 합친 칸도 거기서 끝난다
    else if (tag[0] === 't' && tag.length === 5) { closeRow(m.index); t.down = []; } else if (tag === 'tr') { closeRow(m.index); if (!close) t.row = []; } else if (close) closeCell(m.index);
    else { closeCell(m.index); t.row ??= []; t.cell = {from: next, had: '', cols: span(m[3], 'colspan', 1000), rows: span(m[3], 'rowspan', MAX_ROWS)}; }
  }
  // 닫히지 않은 표가 남았으면 내려받다 끊긴 것이다. 줄이 막 끝난 자리에서 끊겼어도 뒤의 거래가 없다
  if (t) throw fail('FORMAT');
  return tables.filter(x => x.length);
}
const attr = (attrs, name) => { const m = new RegExp(`(?:^|[\\s:])${name}\\s*=\\s*(["'])(.*?)\\1`).exec(attrs); return m ? m[2] : null; };
function readXmlSheet(src) {
  // 글 묶음(CDATA) 안의 꺾쇠는 태그가 아니라 글이다. 여기서는 주석만 덜어 낸다. 통합 문서의 Style은 웹 문서의 style이 아니다
  src = visible(src.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')), /<!--/g);
  const n = re => (src.match(re) || []).length;
  // 통합 문서가 끝까지 있고, 연 시트와 줄과 칸이 모두 닫혔는지 먼저 본다
  if (!/<\/(?:\w+:)?Workbook\s*>\s*$/.test(src)) throw fail('FORMAT');
  for (const tag of ['Worksheet', 'Row', 'Cell']) if (n(new RegExp(`<(?:\\w+:)?${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*(?<!/)>`, 'g')) !== n(new RegExp(`</(?:\\w+:)?${tag}\\s*>`, 'g'))) throw fail('FORMAT');
  // 빈 시트는 여는 태그 하나로 닫혀 있기도 하다. 다음 시트까지 한 시트로 읽지 않는다
  const sheets = [...src.matchAll(/<(?:\w+:)?Worksheet\b(?:[^>"']|"[^"]*"|'[^']*')*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?Worksheet\s*>)/g)];
  if (sheets.length > MAX_SHEETS) throw fail('LIMIT');
  const hold = holder();
  return sheets.map(([sheet]) => {
    const called = attr(/^<(?:\w+:)?Worksheet\b((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(sheet)?.[1] || '', 'Name');
    // 아래로 합친 칸(MergeDown)은 그 아래 줄에도 같은 값이 선다. 열마다 남은 줄 수와 값을 쥔다
    const rows = [], down = new Map();
    const fill = (row, until) => { while (row.length < until) { const v = down.get(row.length)?.v ?? ''; row.push(hold(v)); if (v) keep(row, row.length - 1); } };
    // 파일에는 빈 줄을 적지 않고 다음 줄 번호(Index)로 건너뛴다. 건너뛴 줄만큼 아래로 합친 칸도 줄어든다
    const pass = n => { for (const [c, m] of down) if ((m.n -= n) <= 0) down.delete(c); };
    let no = 0;
    for (const [, rowAttrs, body] of sheet.matchAll(/<(?:\w+:)?Row\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?Row\s*>)/g)) {
      if (rows.length >= MAX_ROWS) throw fail('LIMIT');
      const to = Number(attr(rowAttrs, 'Index') ?? no + 1), more = Number(attr(rowAttrs, 'Span') ?? 0);
      if (!Number.isSafeInteger(to) || to <= no || !Number.isSafeInteger(more) || more < 0) throw fail('FORMAT');
      if (to > no + 1) pass(to - no - 1);
      no = to + more;
      const row = [], merged = [];
      for (const [, attrs, inner] of String(body || '').matchAll(/<(?:\w+:)?Cell\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?Cell\s*>)/g)) {
        const at = attr(attrs, 'Index'), over = Number(attr(attrs, 'MergeAcross') || 0), deep = Number(attr(attrs, 'MergeDown') || 0);
        if (at === null) while (down.has(row.length)) fill(row, row.length + 1);
        const to = at === null ? row.length + 1 : Number(at);
        if (!Number.isSafeInteger(to) || to <= row.length || ![over, deep].every(n => Number.isSafeInteger(n) && n >= 0)) throw fail('FORMAT');
        if (to + over > MAX_COLUMNS) throw fail('LIMIT');
        fill(row, to - 1);
        row.push(clean(decode(String(/<(?:\w+:)?Data\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Data\s*>/.exec(inner || '')?.[1] ?? '').replace(/<[^>]*>/g, ''))).replace(/T00:00:00(?:\.0+)?$/, ''));
        for (let i = 0; i < over; i++) row.push('');
        if (deep) for (let i = 0; i <= over; i++) merged.push([to - 1 + i, {n: deep, v: i ? '' : row[to - 1]}]);
      }
      fill(row, Math.max(0, ...[...down.keys()].map(c => c + 1)));
      pass(1);
      for (const [c, m] of merged) down.set(c, m);
      rows.push(row);
      if (more) pass(more);
    }
    return titled(rows, clean(decode(called || '')));
  });
}
/* 구분자 하나로 나눠 본다. most 줄까지만. bad: 따옴표를 닫은 바로 뒤에 다른 글이 붙었다. over: 칸이 너무 많아 멈췄다 */
function split(src, sep, most = Infinity) {
  const rows = [];
  let row = [], v = '', quoted = false, shut = false, bad = false;
  const end = () => { row.push(v); v = ''; shut = false; rows.push(row); row = []; };
  for (let i = 0; i < src.length && rows.length < most; i++) {
    const c = src[i];
    if (quoted) { if (c !== '"') v += c; else if (src[i + 1] === '"') { v += '"'; i++; } else { quoted = false; shut = true; } } else if (c === '"' && !shut && !v.trim()) { quoted = true; v = ''; } else if (c === sep) { row.push(v); v = ''; shut = false; if (row.length > MAX_COLUMNS) { if (most === Infinity) throw fail('LIMIT'); return {rows, quoted, over: true}; } } else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; end(); if (rows.length > MAX_ROWS) throw fail('LIMIT'); } else if (shut && c !== ' ' && c !== '\t') bad = true; else v += c;
  }
  if (v || row.length) end();
  return {rows, quoted, bad};
}
const commas = (rows, yes) => Object.defineProperty(rows, 'comma', {value: yes === true});
/* 시트 이름. 매장마다 한 장씩 적고 매장은 시트 이름에만 있는 파일이 있다 */
const titled = (rows, title) => Object.defineProperty(rows, 'title', {value: String(title || '')});
function readDelimited(src) {
  if (src.includes('\0')) throw fail('FORMAT');
  src = src.replace(/^\uFEFF/, '');
  // 금액 속 쉼표에 속지 않게, 천 단위 쉼표를 지운 글에서 나눈 칸 수가 줄마다 가장 고르게 맞는 구분자를 고른다
  let best = null, over = false;
  const probe = src.slice(0, 400000).replace(/(?<![\d,])\d{1,3}(?:,\d{3})+(?!\d)/g, v => v.replace(/,/g, ''));
  for (const sep of ['\t', ',', ';', '|']) {
    const wide = new Map(), seen = split(probe, sep, 60);
    over ||= seen.over === true;
    for (const r of seen.rows) if (r.length > 1) wide.set(r.length, (wide.get(r.length) || 0) + 1);
    const [cols, n] = [...wide].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [1, 0];
    if (!best || n > best.n || (n === best.n && cols > best.cols)) best = {sep, n, cols};
  }
  if (over && !best.n) throw fail('LIMIT');
  const {rows, quoted, bad} = split(src, best.sep);
  // 닫지 않은 따옴표 뒤의 거래는 한 칸으로 뭉치거나 다음 줄과 섞인다. 일부만 읽지 않고 거절한다
  if (quoted || bad) throw fail('FORMAT');
  if (rows.length > MAX_ROWS || rows.some(r => r.length > MAX_COLUMNS)) throw fail('LIMIT');
  // 마지막 줄이 줄바꿈 없이 끝나고 앞의 거래 줄보다 칸이 모자라면 내려받다 끊긴 것일 수 있다(cut). 한 칸짜리 제목과 안내 줄은 견주지 않는다. 잘린 금액을 거래로 적지 않게 한다
  const last = rows.at(-1), near = rows.slice(-12, -1).map(r => r.length), cut = rows.length > 1 && !/[\r\n]\s*$/.test(src) && near.at(-1) > last.length && near.filter(n => n > 1).every(n => n > last.length);
  // 쉼표로 나눈 파일임을 적어 둔다. 따옴표 없이 적은 「11,000」이 갈라졌는지는 머리줄을 아는 쪽(solio-tax-read.cjs)이 본다
  return [commas(rows.map(r => (cut && r === last ? mark(r.map(clean), 'cut', true) : r.map(clean))), best.sep === ',')];
}

/* 시트마다 글자 표. 안 되면 까닭이 붙은 오류: LOCKED(비밀번호가 걸림), LIMIT(너무 큼), FORMAT(표가 아님) */
function readSheets(bytes) {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (!buf.length) throw fail('FORMAT');
  if (buf.length > MAX_BYTES) throw fail('LIMIT');
  let sheets;
  try {
    if (buf.length > 8 && buf.readUInt32BE(0) === 0xD0CF11E0) sheets = readXls(buf);
    else if ([0x504B0304, 0x504B0506, 0x504B0708].includes(buf.length > 3 ? buf.readUInt32BE(0) : 0)) sheets = readBankWorkbook(buf, null, {stored: true}).map(rows => titled(rows.map(r => Array.from(r, v => clean(v))), rows.title));
    else {
      // 꺾쇠로 시작해야 웹 문서다. CSV의 메모 칸에 적힌 태그에 속지 않는다
      const src = text(buf), tagged = /^[\s\uFEFF]*</.test(src), head = visible(src.slice(0, 200000).replace(/<!--(?![\s\S]*?-->)[\s\S]*$/, ''), /<!--/g).slice(0, 4000);
      if (tagged && /<(?:\w+:)?Workbook\b/.test(head)) sheets = readXmlSheet(src);
      else if (tagged && /<table\b/i.test(src)) sheets = readHtml(src);
      // 표가 없는 웹 문서는 로그인이 풀렸다는 안내 화면 따위다
      else if (/^[\s\uFEFF]*<(?:!doctype\s+html|html|\?xml)\b/i.test(src)) throw fail('FORMAT');
      else sheets = readDelimited(src);
    }
  } catch (e) {
    if (['LOCKED', 'LIMIT'].includes(e?.code)) throw e;
    throw fail(['CARD_LIMIT', 'ZIP_TOO_BIG'].includes(e?.code) ? 'LIMIT' : e?.code === 'ZIP_ENCRYPTED' ? 'LOCKED' : 'FORMAT');
  }
  return sheets.map(rows => titled(commas(rows.filter(r => r.some(Boolean)), rows.comma), rows.title)).filter(rows => rows.length);
}

module.exports = {readSheets, MAX_BYTES};
