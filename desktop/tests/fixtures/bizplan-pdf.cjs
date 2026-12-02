'use strict';

const { deflateSync } = require('node:zlib');

// A tiny PDF writer for text-extraction tests. Offsets and stream lengths refer
// to the actual bytes, including binary Flate data.
function serialize(objects) {
  const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')], offsets = [0];
  let length = parts[0].length;
  for (let i = 0; i < objects.length; i++) {
    offsets.push(length);
    const obj = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(objects[i], 'latin1'), Buffer.from('\nendobj\n')]);
    parts.push(obj);
    length += obj.length;
  }
  const xref = offsets.map((v, i) => String(v).padStart(10, '0') + (i ? ' 00000 n \n' : ' 65535 f \n')).join('');
  parts.push(Buffer.from(`xref\n0 ${offsets.length}\n${xref}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return Buffer.concat(parts);
}

function stream(body, compressed) {
  const data = compressed ? deflateSync(Buffer.from(body, 'latin1')) : Buffer.from(body, 'latin1');
  return Buffer.concat([Buffer.from(`<< /Length ${data.length}${compressed ? ' /Filter /FlateDecode' : ''} >>\nstream\n`), data, Buffer.from('\nendstream')]);
}
const line = (text, x = 40, y = 740, mark = null) => ({ text, x, y, mark });
function makePdf(pages, { encoding = 'UniKS-UCS2-H', compress = true, rotation = 0, scan = false, outlines = false, tagged = false, tableRows = [], pageWidth = 600, pageHeight = 800, badEncoding = false, grid = null, drawing = [], underlay = [] } = {}) {
  const contentId = i => 7 + 2 * i;
  const pageId = i => contentId(i) + 1;
  const extra = pageId(pages.length - 1) + 1;
  const tableRow = new Map(tableRows.flatMap((marks,r) => marks.map(mark => [mark,r])));
  const role = mark => tableRow.has(mark) ? (tableRow.get(mark) === 0 ? 'TH' : 'TD') : 'P';
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${tagged ? '/MarkInfo << /Marked true >> /StructTreeRoot ' + extra + ' 0 R' : ''} >>`,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => pageId(i) + ' 0 R').join(' ')}] >>`,
    `<< /Type /Font /Subtype /Type0 /BaseFont /HYSMyeongJo-Medium /Encoding /${encoding} /DescendantFonts [4 0 R] ${badEncoding ? '/ToUnicode ' + extra + ' 0 R' : ''} >>`,
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYSMyeongJo-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 2 >> /FontDescriptor 5 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HYSMyeongJo-Medium /Flags 6 /FontBBox [0 -200 1000 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 720 /StemV 80 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  pages.forEach((lines, i) => {
    const commands = lines.map(item => {
      const {mark} = item;
      const op = (item.runs || [item]).map(({text,x,y,bytes,size=11})=>{
        const hex = bytes || Buffer.from(text, 'utf16le').swap16().toString('hex');
        return `BT /F ${size} Tf 1 0 0 1 ${x} ${y} Tm <${hex}> Tj ET`;
      }).join('\n');
      return mark == null ? op : `/${role(mark)} << /MCID ${mark} >> BDC ${op} EMC`;
    });
    if (scan === true || scan === i || (Array.isArray(scan) && scan.includes(i))) commands.push('q 500 0 0 600 30 60 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q');
    if (outlines) commands.push('q 10 w 50 520 m 170 520 l 170 390 l S 65 455 m 125 455 l 125 410 l S Q');
    if (grid) {
      if (!grid.horizontalOnly) for (const x of grid.xs) commands.push(`${x} ${grid.ys[0]} m ${x} ${grid.ys.at(-1)} l S`);
      for (const y of grid.ys) commands.push(`${grid.xs[0]} ${y} m ${grid.xs.at(-1)} ${y} l S`);
    }
    const background = typeof underlay === 'function' ? underlay(i) : underlay;
    objects.push(stream([...background,...commands,...drawing].join('\n'), compress));
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Rotate ${rotation} /Resources << /Font << /F 3 0 R >> >> /Contents ${contentId(i)} 0 R ${tagged ? '/StructParents '+i : ''} >>`);
  });
  if (tagged) {
    const refs = ids => ids.map(id => id + ' 0 R').join(' ');
    const rootKids=[], parentEntries=[], children=[];
    pages.forEach((page,i)=>{
      const marks = page.flatMap(o => o.mark == null ? [] : [o.mark]).sort((a,b)=>a-b);
      const first = extra + 2 + children.length;
      const ref = m => first + m;
      const tableRef = first + marks.length;
      const rowRef = r => tableRef + 1 + r;
      rootKids.push(...new Set(marks.map(m=>tableRow.has(m) ? tableRef : ref(m))));
      parentEntries.push(`${i} [${refs(marks.map(ref))}]`);
      for (const m of marks) {
        const parent = tableRow.has(m) ? rowRef(tableRow.get(m)) : extra;
        children.push(`<< /Type /StructElem /S /${role(m)} /P ${parent} 0 R /Pg ${pageId(i)} 0 R /K ${m} >>`);
      }
      if (tableRows.length) {
        children.push(`<< /Type /StructElem /S /Table /P ${extra} 0 R /K [${refs(tableRows.map((_,r) => rowRef(r)))}] >>`);
        for (const row of tableRows) children.push(`<< /Type /StructElem /S /TR /P ${tableRef} 0 R /K [${refs(row.map(ref))}] >>`);
      }
    });
    objects.push(`<< /Type /StructTreeRoot /K [${refs(rootKids)}] /ParentTree ${extra + 1} 0 R >>`);
    objects.push(`<< /Nums [${parentEntries.join(' ')}] >>`,...children);
  }
  if (badEncoding) {
    const code = badEncoding === 'private' ? 'E000' : 'FFFD';
    objects.push(stream(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfchar <AC00> <${code}> endbfchar endcmap end end`, false));
  }
  return serialize(objects);
}

function koreanPlan() {
  return makePdf([[line('사업계획서'), line('지역 서점의 주문을 한곳에서 받습니다.', 40, 710)]]);
}

function ambiguousPlan() {
  const rows = [
    ['분야', '고객 요구', '실행 방안'],
    ['지역 서점의 온라인 주문', '원하는 책의 재고를 확인하기', '가까운 서점을 안내하는 서비스'],
    ['동네 식당의 단체 예약', '원하는 시간에 예약을 확정하기', '예약 가능한 곳을 알려주는 화면'],
  ];
  return makePdf([rows.flatMap((cells,r) => cells.map((text,c) => line(text,15+195*c+(r%2)*2,750-20*r)))]);
}

module.exports = { line, makePdf, koreanPlan, ambiguousPlan };
