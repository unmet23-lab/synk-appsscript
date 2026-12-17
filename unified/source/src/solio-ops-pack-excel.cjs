'use strict';

const {clean, escape, newZip} = require('./office-ooxml.cjs');
const {readBankWorkbook} = require('./card-statement-xlsx.cjs');

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006';
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const styles =
  '<styleSheet xmlns="' + main + '">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF242B33"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="3"><xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
  '<xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFill="1" applyFont="1"/>' +
  '<xf xfId="0" numFmtId="3" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const column = i => String.fromCharCode(65+i);
const literal = value => clean(value ?? '').replace(/_(?=x[0-9a-f]{4}_)/ig,'_x005F_');
function worksheet([, widths, rows]) {
  const columns = widths.map((width,i)=>'<col min="' + (i+1) + '" max="' + (i+1) + '" width="' + width + '" customWidth="1"/>');
  const body = rows.map((row,i)=>{
    const cells = row.map((value,j)=>{
      const start = '<c r="' + column(j) + (i+1) + '"';
      if (typeof value === 'number') return start + ' s="' + (Number.isInteger(value)?2:0) + '"><v>' + value + '</v></c>';
      // 모든 원문은 inlineStr로 쓴다. =, +, -와 @로 시작하는 가맹점명도 수식이 되지 않는다.
      return start + ' s="' + (i?0:1) + '" t="inlineStr"><is><t xml:space="preserve">' + escape(literal(value)) + '</t></is></c>';
    });
    return '<row r="' + (i+1) + '"' + (i?'':' ht="23" customHeight="1"') + '>' + cells.join('') + '</row>';
  });
  return '<worksheet xmlns="' + main + '"><sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + columns.join('') + '</cols><sheetData>' + body.join('') + '</sheetData>' +
    '<autoFilter ref="A1:' + column(widths.length-1) + rows.length + '"/></worksheet>';
}

function workbook(sheets) {
  const rel = (id, type, target) => '<Relationship Id="rId' + id + '" Type="' + office + '/' + type + '" Target="' + target + '"/>';
  const rels = xml => '<Relationships xmlns="' + pkg + '/relationships">' + xml + '</Relationships>';
  const part = (name,type) => '<Override PartName="/xl/' + name + '" ContentType="' + mime + type + '+xml"/>';
  const files = [['_rels/.rels', rels(rel(1,'officeDocument','xl/workbook.xml'))], ['xl/styles.xml', styles]];
  let types = part('workbook.xml','sheet.main') + part('styles.xml','styles');
  let links = rel('Style','styles','styles.xml'), tabs = '';
  sheets.forEach((sheet,i)=>{
    const id = i+1, file = 'worksheets/sheet' + id + '.xml';
    tabs += '<sheet name="' + sheet[0] + '" sheetId="' + id + '" r:id="rId' + id + '"/>';
    types += part(file,'worksheet');
    links += rel(id,'worksheet',file);
    files.push(['xl/' + file, worksheet(sheet)]);
  });
  files.push(['[Content_Types].xml', '<Types xmlns="' + pkg + '/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + types + '</Types>'],
    ['xl/_rels/workbook.xml.rels', rels(links)],
    ['xl/workbook.xml', '<workbook xmlns="' + main + '" xmlns:r="' + office + '"><sheets>' + tabs + '</sheets></workbook>']);
  const buffer = newZip(files);
  const check = readBankWorkbook(buffer);
  if (check.length !== sheets.length || sheets.some(([, , rows],i)=>rows.length !== check[i].length ||
      rows.some((row,j)=>row.some((value,k)=>literal(value) !== check[i][j][k])))) throw new Error('PACK_EXCEL');
  return buffer;
}

module.exports = {workbook};
