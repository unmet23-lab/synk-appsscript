'use strict';
// 홈택스 「전자(세금)계산서 일괄발급」에 올릴 엑셀(2026-12-24). 칸 차례와 코드는 홈택스가 내려 주는 양식(엑셀 업로드 양식, 전자세금계산서 일반과 영세율, 100건 이하)의 59칸 그대로다.
// 근거: 국세상담센터 「홈택스 발급방법」 문답(엑셀을 올려 한 번의 전자서명으로 50건까지)과 국세청의 일괄발급 화면 안내(xls와 xlsx, 계산식과 암호는 오류), 실제 양식을 옮겨 적은 공개 코드 여섯 벌(칸 차례가 모두 같다).
// 우리가 만든 파일을 홈택스에 직접 올려 본 적은 아직 없다. 그래서 화면에는 옮겨 적으실 값도 늘 함께 보인다. 면세사업자의 계산서는 양식이 따로라 여기서 만들지 않는다.
const {newZip} = require('./office-ooxml.cjs');
const {goodNo} = require('./solio-bill-find.cjs');

/* 한 번 서명해 끊을 수 있는 만큼만 한 파일에 담는다 */
const MAX = 50, SHEET = '엑셀업로드양식', TITLE = '엑셀 업로드 양식(전자세금계산서-일반(영세율)) - 100건 이하', HEAD_AT = 6;
const goods = n => [`일자${n}\n(2자리, 작성년월 제외)`, `품목${n}`, `규격${n}`, `수량${n}`, `단가${n}`, `공급가액${n}`, `세액${n}`, `품목비고${n}`];
const HEAD = ['전자(세금)계산서 종류\n(01:일반, 02:영세율)', '작성일자',
  '공급자 등록번호\n("-" 없이 입력)', '공급자\n 종사업장번호', '공급자 상호', '공급자 성명', '공급자 사업장주소', '공급자 업태', '공급자 종목', '공급자 이메일',
  '공급받는자 등록번호\n("-" 없이 입력)', '공급받는자 \n종사업장번호', '공급받는자 상호 ', '공급받는자 성명', '공급받는자 사업장주소', '공급받는자 업태', '공급받는자 종목', '공급받는자 이메일1', '공급받는자 이메일2',
  '공급가액\n합계', '세액\n합계', '비고', ...[1, 2, 3, 4].flatMap(goods), '현금', '수표', '어음', '외상미수금', '영수(01),\n청구(02)'];

/* 글의 길이는 한글을 둘로 센다(홈택스의 칸 길이) */
const LONG = Object.freeze({name: 70, boss: 30, mail: 40, item: 100}), widthOf = s => [...String(s)].reduce((n, c) => n + (c.codePointAt(0) > 0x7f ? 2 : 1), 0);
/* 칸에 적을 글. 보이지 않는 글자와 그림 글자만 뺀다. 모든 칸을 글자로 적으므로 「-18도 냉동 보관」처럼 부호로 시작해도 계산식으로 읽히지 않는다 */
const plain = s => String(s ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u2028\u2029]|\p{Extended_Pictographic}|[\u{10000}-\u{10FFFF}\uFE00-\uFE0F]/gu, ' ').replace(/\s+/g, ' ').trim();
/* 그대로 담을 수 있는 글인가. 넘치는 글을 잘라 담으면 상호나 이름이 달라지니, 자르지 않고 다시 적어 주시기를 청한다 */
const good = (v, k) => { const s = plain(v); return !!s && widthOf(s) <= LONG[k]; };
/* 메일은 비워 두어도 되는 칸이다. 온전한 주소가 아니면 담지 않는다. 점이 이어지거나 마디가 부호로 시작하고 끝나는 것은 잘못 적으신 것이다 */
const goodMail = v => typeof v === 'string' && v.length <= LONG.mail && /^\w[\w+-]*(?:\.[\w+-]+)*@(?:[A-Za-z0-9]+(?:-+[A-Za-z0-9]+)*\.)+[A-Za-z]{2,}$/.test(v);

/* 세금계산서 한 장을 59칸의 한 줄로. 담을 수 있는지는 lacks가 먼저 본다 */
function row(x, me) {
  const r = Array(HEAD.length).fill('');
  r[0] = '01'; r[1] = x.date.replace(/-/g, '');
  r[2] = me.no; r[4] = plain(me.name); r[5] = plain(me.boss);
  r[10] = x.no; r[12] = plain(x.name); r[13] = plain(x.boss); r[17] = goodMail(x.mail) ? x.mail : '';
  r[19] = String(x.supply); r[20] = String(x.vat);
  r[22] = x.date.slice(8); r[23] = plain(x.item); r[27] = String(x.supply); r[28] = String(x.vat);
  r[58] = x.claim === '01' ? '01' : '02';
  return r;
}
/* 이 세금계산서를 파일에 담으려면 더 알아야 하거나 다시 적으셔야 할 것. 홈택스는 거래처의 대표자 이름까지 비워 두지 않게 한다 */
function lacks(x, me) {
  const out = [];
  if (!goodNo(me.no)) out.push('myNo'); if (!good(me.name, 'name')) out.push('myName'); if (!good(me.boss, 'boss')) out.push('myBoss');
  if (!goodNo(x.no)) out.push('no'); else if (x.no === me.no) out.push('same');
  for (const k of ['name', 'boss', 'item']) if (!good(x[k], k)) out.push(k);
  return out;
}

/* ── 엑셀 한 권. 모든 칸이 글자 서식(@)이라 0으로 시작하는 번호와 날짜가 숫자로 바뀌지 않는다 ── */
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = i => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + i % 26);
function sheet(rows, when) {
  const texts = new Map(), at = v => { if (!texts.has(v)) texts.set(v, texts.size); return texts.get(v); };
  let count = 0;
  // 빈 칸은 적지 않는다. rows: [줄 번호, 칸들]
  const body = rows.map(([n, cells]) => `<row r="${n}">${cells.map((v, i) => { if (v === '') return ''; count++; return `<c r="${col(i)}${n}" s="1" t="s"><v>${at(v)}</v></c>`; }).join('')}</row>`).join('');
  const last = `${col(HEAD.length - 1)}${rows.at(-1)[0]}`;
  return newZip([
    ['[Content_Types].xml', `${XML}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets><sheet name="${SHEET}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${NS}officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/styles.xml', `${XML}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><fonts count="1"><font><sz val="10"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${XML}<worksheet xmlns="${NS}spreadsheetml/2006/main"><dimension ref="A1:${last}"/><sheetData>${body}</sheetData></worksheet>`],
    ['xl/sharedStrings.xml', `${XML}<sst xmlns="${NS}spreadsheetml/2006/main" count="${count}" uniqueCount="${texts.size}">${[...texts.keys()].map(t => `<si><t xml:space="preserve">${esc(t)}</t></si>`).join('')}</sst>`],
  ], {date: when});
}
/* 올릴 엑셀들. list: 끊을 세금계산서(셈의 able), me: 우리 가게. → [{name, n, bytes}] */
function files(list, me, when) {
  const out = [], days = list.map(x => x.date).sort(), month = days[0].slice(0, 7) === days.at(-1).slice(0, 7) ? days[0].slice(0, 7) : `${days[0].slice(0, 7)}부터`;
  for (let i = 0; i < list.length; i += MAX) {
    const part = list.slice(i, i + MAX);
    out.push({name: `세금계산서_${month}_${part.length}건${list.length > MAX ? `_${i / MAX + 1}번째` : ''}`, n: part.length, bytes: sheet([[1, [TITLE]], [HEAD_AT, HEAD], ...part.map((x, k) => [HEAD_AT + 1 + k, row(x, me)])], when)});
  }
  return out;
}

module.exports = {MAX, HEAD, HEAD_AT, SHEET, TITLE, LONG, widthOf, plain, good, goodMail, row, lacks, files};
