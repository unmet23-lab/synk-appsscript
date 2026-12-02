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
function makePdf(pages, { encoding = 'UniKS-UCS2-H', compress = true, rotation = 0, scan = false, tagged = false, badEncoding = false } = {}) {
  const contentId = i => 7 + 2 * i;
  const pageId = i => contentId(i) + 1;
  const extra = pageId(pages.length - 1) + 1;
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${tagged ? '/MarkInfo << /Marked true >> /StructTreeRoot ' + extra + ' 0 R' : ''} >>`,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => pageId(i) + ' 0 R').join(' ')}] >>`,
    `<< /Type /Font /Subtype /Type0 /BaseFont /HYSMyeongJo-Medium /Encoding /${encoding} /DescendantFonts [4 0 R] ${badEncoding ? '/ToUnicode ' + extra + ' 0 R' : ''} >>`,
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYSMyeongJo-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 2 >> /FontDescriptor 5 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HYSMyeongJo-Medium /Flags 6 /FontBBox [0 -200 1000 1000] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 720 /StemV 80 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  pages.forEach((lines, i) => {
    const commands = lines.map(({ text, x, y, mark, bytes }) => {
      const hex = bytes || Buffer.from(text, 'utf16le').swap16().toString('hex');
      const op = `BT /F 11 Tf 1 0 0 1 ${x} ${y} Tm <${hex}> Tj ET`;
      return mark == null ? op : `/P << /MCID ${mark} >> BDC ${op} EMC`;
    });
    if (scan === true || scan === i) commands.push('q 500 0 0 600 30 60 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID ffffaaff> EI Q');
    objects.push(stream(commands.join('\n'), compress));
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Rotate ${rotation} /Resources << /Font << /F 3 0 R >> >> /Contents ${contentId(i)} 0 R ${tagged ? '/StructParents 0' : ''} >>`);
  });
  if (tagged) {
    const marks = pages[0].flatMap(o => o.mark == null ? [] : [o.mark]).sort((a, b) => a - b);
    const ref = m => extra + 2 + m;
    objects.push(`<< /Type /StructTreeRoot /K [${marks.map(m => ref(m) + ' 0 R').join(' ')}] /ParentTree ${extra + 1} 0 R >>`);
    objects.push(`<< /Nums [0 [${marks.map(m => ref(m) + ' 0 R').join(' ')}]] >>`);
    for (const m of marks) objects.push(`<< /Type /StructElem /S /P /P ${extra} 0 R /Pg ${pageId(0)} 0 R /K ${m} >>`);
  }
  if (badEncoding) objects.push(stream('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfchar <AC00> <FFFD> endbfchar endcmap end end', false));
  return serialize(objects);
}

function koreanPlan() {
  return makePdf([[line('사업계획서'), line('지역 서점의 주문을 한곳에서 받습니다.', 40, 710)]]);
}

module.exports = { line, makePdf, koreanPlan };
