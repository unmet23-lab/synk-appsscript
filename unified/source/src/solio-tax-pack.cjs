'use strict';
// 솔리오 장부를 파일로 내는 자리(2026-12-19): 간편장부 엑셀, 세무사님께 드릴 세 파일. 글과 숫자를 짓기만 하고 쓰는 일은 solio-tax-desktop.cjs가 한다.
const {newZip} = require('./office-ooxml.cjs');
const {kindAt} = require('./solio-tax-days.cjs');
const {calledOf, ACCOUNT} = require('./solio-tax-words.cjs');
const {vatOf, formRows, net, live, within} = require('./solio-tax-vat.cjs');

const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const col = n => (n >= 26 ? String.fromCharCode(64 + Math.floor(n / 26)) : '') + String.fromCharCode(65 + (n % 26));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/* 엑셀 한 권. sheets: [{ name, widths, head: 머리줄 수, rows: [[글 또는 숫자 또는 null]] }]. 숫자는 천 단위 쉼표, 머리줄은 굵게 선다 */
function workbook(sheets) {
  const cell = (v, r, c, bold) => {
    const ref = col(c) + (r + 1);
    if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${bold ? 1 : 0}"/>`;
    return typeof v === 'number' ? `<c r="${ref}" s="${bold ? 3 : 2}"><v>${v}</v></c>` : `<c r="${ref}" s="${bold ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const body = s => HEAD + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + (s.head ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${s.head}" topLeftCell="A${s.head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : '')
    + `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>`
    + s.rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c, r < s.head || s.bold?.includes(r))).join('')}</row>`).join('') + '</sheetData></worksheet>';
  return newZip([
    ['[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', HEAD + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', HEAD + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="10"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="3" applyNumberFormat="1"/><xf xfId="0" fontId="1" numFmtId="3" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, body(s)]),
  ]);
}

/* 어떤 증빙인가(간편장부의 비고 칸). 세금이 붙는지가 아니라 실제로 받은 자료로 적는다. 통장에만 있는 거래는 비워 둔다 */
function proof(e) {
  const r = e.raws[0];
  if (e.part || r?.part) return e.proof ?? r?.proof ?? '';
  if (e.pay) return e.rate ? '원천징수 ' + e.rate : '';
  if (r?.kind === 'io' || r?.kind === 'ii') return r.free ? '계산서' : '세금계산서';
  if (r?.kind === 'cash' || r?.cash) return '현금영수증';
  return r?.kind === 'biz' || r?.kind === 'card' ? '카드' : '';
}
const word = y => y.slice(0, 4) + (y.endsWith('Y') ? '_한해' : y.endsWith('H2') ? '_하반기' : '_상반기');

/* 간편장부: 국세청 양식의 칸 차례 그대로. kinds: 과세 유형. 일반과세자인 동안의 거래만 부가세를 나눠 적는다.
   종합소득세의 계산과 함께 드릴 때는 그 계산에 맞춘다(모두 거래 id의 모음). off: 비용에 넣지 않은 지출, assets: 해마다 나눠 넣어 고정자산 칸에 적을 장비, taxes: 비용으로 넣은 간이과세자의 부가세 */
function simpleBook(entries, year, kinds, {off = new Set(), assets = new Set(), taxes = new Set()} = {}) {
  // 금액이 0원인 줄은 비용이 이미 다른 줄에 든 출금이다(solio-tax-part.cjs의 spends)
  const list = live(entries).filter(e => e.date.startsWith(year + '-') && !(e.part && !e.g) && !off.has(e.id) && (e.io !== 'tax' || taxes.has(e.id))), rows = [];
  const total = {a: 0, b: 0, c: 0, d: 0, e: 0, f: 0};
  for (const e of list) {
    const inn = e.io === 'in', asset = assets.has(e.id), tax = e.io === 'tax', g = tax ? e.g : net(e, kindAt(kinds, e.date) !== 'normal'), v = e.g - g, cost = !inn && !asset;
    if (inn) { total.a += g; total.b += v; } else if (asset) { total.e += g; total.f += v; } else { total.c += g; total.d += v; }
    rows.push([e.date, inn ? (e.cat === '지원금' ? '지원금' : '매출') : tax ? '제세공과금' : asset ? (e.cat === '차량' ? '차량운반구' : '비품') : e.account || (e.why === '이자' ? '지급이자' : ACCOUNT[e.cat]) || e.cat, e.note || e.cat, calledOf(e), inn ? g : null, inn ? v : null, cost ? g : null, cost ? v : null, asset ? g : null, asset ? v : null, proof(e)]);
  }
  return workbook([{name: '간편장부', head: 2, widths: [12, 16, 26, 26, 14, 12, 14, 12, 14, 12, 14], bold: [rows.length + 2],
    rows: [['일자', '계정과목', '거래내용', '거래처', '수입 금액', '수입 부가세', '비용 금액', '비용 부가세', '고정자산 증감 금액', '고정자산 증감 부가세', '비고'],
      [`${year}년`, null, `거래 ${rows.length}건`, null, null, null, null, null, null, null, null], ...rows, ['합계', null, null, null, total.a, total.b, total.c, total.d, total.e || null, total.f || null, null]]}]);
}

/* 세무사님께 드릴 것: 매출과 지출, 부가세 계산, 받은 파일 원본. 개인 돈으로 정하신 거래는 넣지 않는다. originals: [[이름, Buffer]] */
function vatPack(entries, p, opts, originals, date) {
  const list = within(entries, p).filter(e => !e.own && !(e.part && !e.g)), v = vatOf(entries, p, opts), w = word(p.key), say = e => (e.hold || e.open ? `아직 정하지 않음${e.ded && v.kind !== 'free' ? ', 뺀 부가세를 도로 더함' : ''}` : e.ded ? (v.kind === 'free' ? '면세사업자라 빼지 않음' : v.kind === 'simple' ? '공급대가의 0.5%를 뺌' : '공제') : e.why || '');
  // 정하시기 전에도 부가세 계산에 드는 것은 원래 산 것을 찾지 못한 취소 줄뿐이다. 세금이 줄지 않게 도로 더해 두었으니, 표의 세액 합이 계산과 맞도록 그렇게 적는다
  // 간이과세자와 면세사업자는 받은 돈에서 세액을 나눠 적지 않는다
  const vatIn = e => (e.io === 'in' && v.kind !== 'normal' ? 0 : e.vat);
  const rowsOf = io => list.filter(e => (io === 'in' ? e.io === 'in' : e.io === 'out')).map(e => [e.date, calledOf(e), e.cat, e.g, e.g - vatIn(e), vatIn(e), proof(e), say(e)]);
  const head = ['날짜', '거래처', '분류', '합계', '공급가액', '세액', '증빙', '부가세 처리'], widths = [12, 28, 16, 14, 14, 12, 14, 20];
  const calc = [['칸 이름', '금액', '세액'], ...formRows(entries, p, v), ['낼 부가세(장부로 계산한 예상 금액)', null, v.due]];
  return {folder: `부가세_${w}`, files: [
    [`매출과 지출_${w}.xlsx`, workbook([{name: '매출', head: 1, widths, rows: [head, ...rowsOf('in')]}, {name: '지출', head: 1, widths, rows: [head, ...rowsOf('out')]}])],
    [`부가세 계산_${w}.xlsx`, workbook([{name: '부가세 계산', head: 1, widths: [40, 16, 16], bold: [calc.length - 1], rows: calc}])],
    ...(originals.length ? [[`받은 파일_${w}.zip`, newZip(originals, {date})]] : []),
  ]};
}

module.exports = {workbook, simpleBook, vatPack, word};
