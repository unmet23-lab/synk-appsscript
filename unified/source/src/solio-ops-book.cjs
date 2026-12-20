'use strict';

const {workbook} = require('./solio-ops-pack-excel.cjs');
const {readBankWorkbook} = require('./card-statement-xlsx.cjs');
const {readZip, writeZip, tags, attr} = require('./office-ooxml.cjs');

const purpose = {
  마케팅근거:'잠재 수요와 경쟁사 홍보 비교', 홍보소재:'공개할 상품과 소개 문구',
  홍보성과:'방문부터 구매까지 추적하고 두 안 비교', 단골기록:'재구매 시기와 연락 동의 확인',
  문의:'고객이 보낸 질문과 내 답장', 후속:'다시 연락할 날짜와 안내 자료',
  견적:'합의한 작업 범위와 가격', 추가요청:'처음 합의한 범위 밖의 작업',
  입금:'받은 돈과 환불 내역', 취소자리:'취소로 빈 예약 시간', 대기자:'빈 시간에 연락할 고객과 순서',
  납품:'고객별 최종본과 개인 백업', 카드거래:'카드 결제와 환불 내역', 영수증:'카드 내역과 대조할 증빙 파일',
  가게정보:'공개 안내와 대조할 영업 정보', 예약가능:'실제로 받을 수 있는 예약 시간',
  주문:'거래처별로 합칠 주문 품목', 수업:'월별 출석과 학습 기록', 원가:'한 번에 쓰는 재료와 비용', 현장:'작업 기록과 현장 사진',
};
const dateColumn = /^(?:날짜|일자|약속일|재주문일|확인일|시작일|종료일)$/;
const timeColumn = /^(?:시작|종료|시각)$/;
const style = col => dateColumn.test(col) ? 5 : timeColumn.test(col) ? 6 : col==='응답기한' ? 7 :
  /(?:금액|단가|수량|순서|^판)$/.test(col) ? 0 : 4;
const width = col => /(?:내용|과제|안내|자료|주소|사항)$/.test(col) ? 48 : /파일|사진|응답기한/.test(col) ? 30 :
  /시작|종료|통화|단위|방향|동의|수량|순서/.test(col) ? 14 : 21;
const M = 1024**2;
const fail = (message,code='TABLE') => {throw Object.assign(new Error('사업자료.xlsx  ' + message),{ops:true,code});};
const local = t => t.name.slice(t.name.lastIndexOf(':')+1);

function styles() {
  const font = extra => '<font><name val="맑은 고딕"/><sz val="11"/>' + extra + '</font>';
  const fill = color => '<fill><patternFill patternType="solid"><fgColor rgb="' + color + '"/><bgColor indexed="64"/></patternFill></fill>';
  const xf = (n=0,f=0,bg=0,wrap=false) => '<xf xfId="0" numFmtId="' + n + '" fontId="' + f + '" fillId="' + bg +
    '" borderId="0" applyNumberFormat="1" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="' + (wrap?1:0) + '"/></xf>';
  return '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="hh:mm"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd hh:mm"/></numFmts>' +
    '<fonts count="3">' + font('') + font('<b/><color rgb="FFFFFFFF"/>') + font('<b/><u/><color rgb="FF174977"/>') + '</fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    fill('FF17191C') + fill('FFF0F3F6') + '</fills><borders count="1"><border/></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="8">' + xf() + xf(0,1,2) + xf(0,2,3,true) + xf(0,0,0,true) + xf(49,0,0,true) + xf(164) + xf(165) + xf(166) +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
}

function createBook(schemas,guide={}) {
  const names = Object.keys(schemas);
  if(!names.length) fail('입력 시트가 하나 이상 필요합니다.');
  const intro = [
    ['솔리오 사업자료','어디에 쓰나요?','어떻게 입력하나요?'],
    ['시작하기','필요한 표만 고르세요.','아래 표 이름을 누르면 해당 시트로 이동합니다. 제목 바로 아래부터 한 줄에 한 건씩 적으세요. 쓰지 않는 시트는 비워 두세요.'],
    ['입력하기','같은 일에는 같은 번호를 쓰세요.','날짜는 2026-12-14, 시간은 09:30처럼 적으세요. 번호에 앞자리 0이 있으면 텍스트 형식을 유지하세요. 수식이나 셀 병합은 사용하지 마세요.'],
    ['확인하기','저장한 뒤 오늘에서 다시 읽으세요.','시트 이름과 맨 위의 열 이름은 그대로 두세요. 같은 표는 엑셀과 CSV 중 한 곳에만 입력하세요. 원본과 증빙은 업무 폴더에 넣으세요.'],
  ];
  const first = intro.length + 1;
  const data = names.map(name=>{
    if (!name || name==='안내' || name.length>31 || /[<>&"'\[\]*?:/\\]/.test(name) || !Array.isArray(schemas[name]) || !schemas[name].length || schemas[name].length>26) fail('양식 이름과 열 수를 확인하세요.');
    intro.push([name,purpose[name] || name,guide[name] || '열 이름에 맞게 입력하세요.']);
    return [name,schemas[name].map(width),[schemas[name]]];
  });
  const zip = readZip(workbook([['안내',[18,34,94],intro],...data]));
  const changes = new Map([['xl/styles.xml',styles()]]);
  for (let i=0;i<=names.length;i++) {
    const part = 'xl/worksheets/sheet' + (i+1) + '.xml';
    let xml = zip.text(part).replace('<cols>','<sheetFormatPr defaultRowHeight="23"/><cols>').replace(' ht="23"',' ht="30"');
    if (!i) {
      const links = names.map((name,j)=>'<hyperlink ref="A' + (first+j) + '" location="&apos;' + name + '&apos;!A1"/>');
      xml = xml.replace(/<autoFilter [^>]+\/>/,'<hyperlinks>' + links.join('') + '</hyperlinks>')
        .replace(/<row r="(\d+)">/g,(_,n)=>{
          const lines = intro[n-1][2].split('\n').reduce((count,s)=>count+Math.max(1,Math.ceil(s.replace(/[^\x00-\x7f]/g,'xx').length/82)),0);
          return '<row r="' + n + '" ht="' + Math.min(402,Math.max(48,lines*19+12)) + '" customHeight="1">';
        }).replace(/<c r="([A-C])(\d+)" s="0"/g,(_,col,n)=>'<c r="' + col + n + '" s="' + (col==='A' && n>=first ? 2 : 3) + '"');
    } else {
      const columns = schemas[names[i-1]];
      xml = xml.replace(/<col min="(\d+)"/g,(_,n)=>'<col min="' + n + '" style="' + style(columns[n-1]) + '"');
    }
    changes.set(part,xml);
  }
  return writeZip(zip,changes);
}

// 카드 명세 판독기는 시트 순서대로 값을 준다. 순서를 바꾸거나 시트를 지워도 연결 관계로 이름을 찾는다.
function sheetList(zip) {
  const rels = new Map(), sheets = [], seen = new Set();
  for (const t of tags(zip.text('xl/_rels/workbook.xml.rels'))) {
    if (t.close || local(t)!=='Relationship' || !/\/worksheet$/.test(attr(t.attrs,'Type'))) continue;
    rels.set(attr(t.attrs,'Id'),'xl/' + attr(t.attrs,'Target').replace(/^\/xl\//,''));
  }
  for (const t of tags(zip.text('xl/workbook.xml'))) {
    if (t.close || local(t)!=='sheet') continue;
    const name = attr(t.attrs,'name')?.normalize('NFC');
    if (!name || seen.has(name)) fail('같은 이름의 시트가 두 개이거나 이름이 비어 있습니다.');
    seen.add(name);
    sheets.push([name,rels.get(attr(t.attrs,'r:id'))]);
  }
  return sheets;
}

function numberFormats(zip) {
  const formats = [], custom = new Map();
  if (!zip.has('xl/styles.xml')) return formats;
  let cells = false;
  for (const t of tags(zip.text('xl/styles.xml'))) {
    if (local(t)==='numFmt' && !t.close) custom.set(Number(attr(t.attrs,'numFmtId')),attr(t.attrs,'formatCode'));
    if (local(t)==='cellXfs') cells = !t.close && !t.self;
    if (cells && local(t)==='xf' && !t.close) {
      const id = Number(attr(t.attrs,'numFmtId') ?? 0), code = custom.get(id)?.replace(/_ /g,'').trim();
      if (/^general$/i.test(code)) formats.push(0);
      else if (code==='@') formats.push(49);
      else formats.push(code ?? ([18,19,20,21,32,33].includes(id)?'h:mm':id));
    }
  }
  return formats;
}

// 명세 판독기의 시각과 번호 표시를 보완하고 Excel이 기록한 소수를 원래 자릿수로 복원한다.
function applyFormats(xml, grid, formats, name, index) {
  let inside=false, cell=false, i=-1, j=-1, numeric=false, format, start, ref;
  const bad = () => fail(name + ' 시트 ' + (ref || '') + '의 표시 형식을 확인하거나 값을 텍스트로 입력해 주세요.');
  for (const t of index ? index() : tags(xml)) {
    const kind = local(t);
    if (kind==='mergeCell') fail(name + ' 시트에서 셀 병합을 풀어 주세요.');
    if (kind==='sheetData') inside = !t.close && !t.self;
    if (!inside) continue;
    if (cell && kind==='f') fail(name + ' 시트 ' + (ref || '') + '의 수식을 값으로 붙여 넣으세요.');
    // readBankWorkbook은 행 번호의 공백과 <row/>를 건너뛰고 </row>마다 한 행을 돌려준다.
    if (kind==='row' && !t.close && !t.self) {i++;j=-1;}
    if (kind==='c') {
      cell = !t.close && !t.self;
      numeric = cell && (attr(t.attrs,'t') || 'n')==='n';
      if (!t.close) {
        ref = attr(t.attrs,'r');
        j = ref ? [...ref.match(/^[A-Z]+/)[0]].reduce((k,c)=>k*26+c.charCodeAt(0)-64,0)-1 : j+1;
        format = formats[Number(attr(t.attrs,'s') || 0)];
      }
    }
    if (kind!=='v' || !numeric || i<1 || t.self) continue;
    if (!t.close) {start=t.end;continue;}
    const raw = xml.slice(start,t.start).trim(), col = grid[0][j]?.trim();
    if (!raw || !col) continue;
    if (timeColumn.test(col)) {
      const ms = Math.round(Number(raw)*86400000);
      const mask = String(format).replace(/\[\$[^\]]*\]|"[^"]*"|\\.|_.|\*./g,'');
      if (!/h.*m/i.test(mask) || /[yd%]|\[h+\]/i.test(mask) || !Number.isFinite(ms) || ms<0 || ms>=86400000 || ms%60000) bad();
      grid[i][j] = new Date(ms).toISOString().slice(11,16);
    } else if (dateColumn.test(col) || col==='응답기한') {
      const iso = grid[i][j];
      if (iso!==null && !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:00\.000)?$/.test(iso)) bad();
      if (dateColumn.test(col) && iso?.includes('T') && !iso.endsWith('T00:00:00.000')) bad();
    } else if (/번호$/.test(col)) {
      if (!/^\d{1,15}$/.test(raw)) bad();
      if (typeof format==='string' && /^0{1,64}$/.test(format)) grid[i][j]=raw.padStart(format.length,'0');
      else if (format!==undefined && ![0,1,49].includes(format)) bad();
    } else if (/(?:금액|단가|수량)$/.test(col)) {
      // 0.3을 0.29999999999999999로 쓰기도 한다. 15자리로 되돌려도 똑같은 수만 허용한다.
      const n = Number(raw);
      if (grid[i][j]?.trim()!==raw || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
          Math.abs(n)>=1e15 || Number(n.toPrecision(15))!==n || (n===0 && /[1-9]/.test(raw.split(/e/i)[0]))) bad();
      grid[i][j] = String(n);
    }
  }
}

function value(text,col,name) {
  if (text===null) fail(name + ' 시트에 읽을 수 없는 셀이 있습니다. 표시 형식과 값을 확인하세요.');
  const s = (text || '').replace(/\r\n?/g,'\n').trim();
  if (s.length>16000) fail(name + ' 시트에서 한 칸에 16,000자까지만 입력하세요.','LIMIT');
  if (dateColumn.test(col)) return s.replace(/^(\d{4}-\d\d-\d\d)[T ]00:00(?::00(?:\.0+)?)?$/,'$1');
  if (timeColumn.test(col)) return s.replace(/^(\d\d:\d\d):00(?:\.0+)?$/,'$1');
  if (col==='응답기한') return s.replace(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)(?::00(?:\.0+)?)?$/,'$1 $2');
  return s;
}

function readBook(bytes, schemas, sheets) {
  if (bytes?.length > 8*M) fail('엑셀 파일은 8MB까지 읽을 수 있습니다.','LIMIT');
  try {
    const zip = readZip(bytes), names = sheetList(zip);
    for (const [name,part] of names) if(!part||!zip.has(part)) fail(name+' 시트 형식을 읽을 수 없습니다. 차트 시트를 제외한 원래 양식으로 저장해 주세요.');
    const indexes = new Map();
    const grids = readBankWorkbook(bytes,indexes), formats = numberFormats(zip);
    const tables = {};
    for (const [i,[name,part]] of names.entries()) {
      const grid = grids[i];
      const sheet = indexes.get(part);
      applyFormats(sheet?.xml ?? zip.text(part),grid,formats,name,sheet?.index);
      indexes.delete(part);
      if (name==='안내' || !grid.length) continue;
      if (!Object.hasOwn(schemas,name)) fail('양식에 없는 시트가 있습니다. 시트 이름을 확인하세요.');
      const cols = schemas[name], header = Array.from(grid[0],v=>(v || '').trim());
      if (!cols.every(c=>header.includes(c)) || header.slice(cols.length).some(Boolean)) {
        fail(name + ' 시트 첫 줄에 열 이름을 빠짐없이 한 번씩 적어 주세요.');
      }
      const rows = [];
      let size=0;
      for (const line of grid.slice(1)) {
        if (line.slice(cols.length).some(v=>v===null || v?.trim())) fail(name + ' 시트에 제목이 없는 열이 있습니다.');
        const row = header.slice(0,cols.length).map((col,j)=>[col,value(line[j],col,name)]);
        if (!row.some(([,v])=>v)) continue;
        for (const [,v] of row) size+=Buffer.byteLength(v)+1;
        if (rows.length>=5000 || size>2*M) fail(name + ' 시트는 5천 행, 입력 내용 2MB까지 읽을 수 있습니다.','LIMIT');
        rows.push(Object.fromEntries(row));
      }
      sheets?.add(name);
      if (rows.length) tables[name]=rows;
    }
    return tables;
  } catch (e) {
    if (e.ops) throw e;
    if (['CARD_LIMIT','ZIP_TOO_BIG'].includes(e.code)) fail('엑셀 전체는 2만 행까지 읽을 수 있습니다. 자료 크기와 행 수를 확인하세요.','LIMIT');
    fail('원래 양식으로 저장했는지, 암호나 손상된 시트가 있는지 확인하세요.');
  }
}

module.exports = {createBook, readBook};
