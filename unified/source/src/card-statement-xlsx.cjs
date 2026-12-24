'use strict';

const {readZip, wellFormed, tags, attr, decode, formatKinds} = require('./office-ooxml.cjs');

const fail = (code = 'CARD_FORMAT') => Object.assign(new Error(code), {code});
const ZIP_LIMITS = {entries:1000,entryBytes:16*1024*1024,totalBytes:32*1024*1024};
const localName = token => token.name.slice(token.name.lastIndexOf(':')+1);

function xmlPart(zip,name,sheet) {
  if (!zip.has(name)) throw fail();
  const text = new TextDecoder('utf-8',{fatal:true}).decode(zip.read(name));
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA\[/i.test(text) || !wellFormed(text)) throw fail();
  // Native indexing starts only after the original JS validation succeeds.
  if (sheet) sheet.index = require('./solio-sheet.cjs').sheetIndex(text);
  return text;
}

function sharedStrings(xml) {
  const strings = [];
  let entry = null, textStart = null, phonetic = false;
  for (const tag of tags(xml)) {
    const name = localName(tag);
    if (name === 'si') {
      if (tag.self) strings.push('');
      else if (tag.close) { strings.push(entry); entry=null; }
      else entry = '';
      if (strings.length > 100000) throw fail('CARD_LIMIT');
    } else if (name === 'rPh' && !tag.self) phonetic = !tag.close;
    else if (name === 't' && entry !== null && !tag.self && !phonetic) {
      if (!tag.close) textStart = tag.end;
      else {
        entry += decode(xml.slice(textStart,tag.start));
        if (entry.length > 65536) throw fail('CARD_LIMIT');
        textStart = null;
      }
    }
  }
  return strings;
}

const compareNumber = {
  '<':(value,limit)=>value<limit, '<=':(value,limit)=>value<=limit,
  '=':(value,limit)=>value===limit, '<>':(value,limit)=>value!==limit,
  '>':(value,limit)=>value>limit, '>=':(value,limit)=>value>=limit,
};

function customFormatKind(format) {
  // 따옴표, 이스케이프, 채움 및 여백에 쓰는 글자는 서식 구문이 아니다.
  const masks = format.replace(/"[^"]*"|\\.|_.|\*./g,'').split(';').slice(0,3);
  const sections = masks.map(mask => {
    const match = /\[\s*(<=|>=|<>|=|<|>)\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*\]/i.exec(mask);
    const tokens = mask.replace(/\[[^\]]*\]/g,'');
    let kind = null;
    if (/\[(?:h+|m+|s+)\]/i.test(mask)) kind = null;
    else if (tokens.includes('%')) kind = 'pct';
    else if (/[hs]/i.test(tokens)) kind = /[yd]/i.test(tokens) ? 'datetime' : 'clock';
    else if (/[yd]/i.test(tokens) || (/m/i.test(tokens) && !/[0#]/.test(tokens))) kind = 'date';
    const matches = match ? value=>compareNumber[match[1]](value,Number(match[2])) : null;
    return {kind,matches};
  });
  if (sections.some(section=>section.matches)) {
    if (!sections[0].matches || sections[2]?.matches) return null;
    return value => {
      const [first, second, third] = sections;
      if (first.matches(value)) return first.kind;
      if (!second) return null;
      // 세 구간에서 조건을 생략한 둘째 구간은 음수에만 쓰인다. 두 구간이면 나머지 값 전체에 쓰인다.
      const secondApplies = second.matches ? second.matches(value) : !third || value < 0;
      return secondApplies ? second.kind : third?.kind ?? null;
    };
  }
  if (sections.length===1) return sections[0].kind;
  return value => {
    if (value===0 && sections.length===3) return sections[2].kind;
    return value<0 ? sections[1].kind : sections[0].kind;
  };
}

function bankFormatKinds(xml) {
  const kinds = formatKinds(xml), custom = new Map(), formatIds = [];
  const parents = [];
  for (const tag of tags(xml)) {
    const name = localName(tag);
    if (tag.close) { parents.pop(); continue; }
    const parent = parents.at(-1), inStyles = parents.length===2 && parents[0]==='styleSheet';
    if (name==='numFmt' && inStyles && parent==='numFmts') {
      const id=Number(attr(tag.attrs,'numFmtId')), code=attr(tag.attrs,'formatCode');
      if (custom.has(id) && custom.get(id)!==code) custom.set(id,null);
      else custom.set(id,code);
    }
    if (name==='xf' && inStyles && parent==='cellXfs') formatIds.push(Number(attr(tag.attrs,'numFmtId')));
    if (!tag.self) parents.push(name);
  }
  // 판독 대상은 셀의 기본 숫자 서식이다. 워크시트 cfRule의 차등 서식(dxf)은 읽지 않는다.
  return formatIds.map((id,index) => {
    if (id===22) return 'datetime';
    if (id===46) return null; // [h]:mm:ss는 거래일이 아닌 경과시간이다.
    if ((id>=18 && id<=21) || id===45 || id===47) return 'clock';
    if (!custom.has(id)) return id>=164 ? null : kinds[index];
    const format=custom.get(id);
    return format ? customFormatKind(format) : null;
  });
}

function cellValue(cell,strings,kinds,date1904,stored) {
  if (cell.bad) return null;
  if (stored && cell.type === 'b') return ['1', 'true'].includes(cell.value) ? 'TRUE' : ['0', 'false'].includes(cell.value) ? 'FALSE' : cell.value === '' ? '' : null;
  if (cell.value === '' && (cell.type === 'n' || cell.type === 's')) return '';
  if (cell.type === 's') {
    if (!/^\d+$/.test(cell.value)) return null;
    return strings[Number(cell.value)] ?? null;
  }
  if (cell.type === 'inlineStr' || cell.type === 'str' || cell.type === 'd') return cell.value;
  if (cell.type !== 'n') return null;
  const style = kinds[cell.style];
  const kind = typeof style === 'function' ? style(Number(cell.value)) : style;
  if (kind === 'pct') return null;
  if (!['date','datetime','clock'].includes(kind)) return cell.value;
  const n = Number(cell.value);
  if (kind==='clock' && n<1) return null;
  if (!Number.isFinite(n) || n < 0 || n >= 2958466 || (!date1904 && Math.floor(n) === 60)) return null;
  const epoch = date1904 ? 24107 : (n < 60 ? 25568 : 25569);
  const ms = Math.round((n-epoch)*86400000);
  const timestamp = new Date(ms).toISOString();
  // 날짜만 담긴 정수 셀에서 거래 시각을 추정하지 않는다.
  return Number.isInteger(n) && kind === 'date' ? timestamp.slice(0,10) : timestamp.slice(0,-1);
}

function worksheet(xml,strings,kinds,date1904,budget,index,stored) {
  const table = [];
  let data = false, row = null, rowNumber = 0, column = 0, cell = null, valueStart = null, phonetic = false;
  function finishCell() {
    row[column-1] = cellValue(cell,strings,kinds,date1904,stored);
    cell = null;
  }
  for (const tag of index ? index() : tags(xml)) {
    const name = localName(tag);
    if (name === 'sheetData' && !tag.self) { data = !tag.close; continue; }
    if (!data) continue;
    if (name === 'row') {
      if (tag.close) { if (!row || cell) throw fail(); table.push(row); row=null; continue; }
      if (row) throw fail();
      if (++budget.rows > 20000) throw fail('CARD_LIMIT');
      const index = attr(tag.attrs,'r');
      const next = index === null ? rowNumber+1 : Number(index);
      if (!Number.isInteger(next) || next <= rowNumber) throw fail();
      rowNumber=next; column=0;
      if (!tag.self) row = [];
      continue;
    }
    if (!row) continue;
    if (name === 'c') {
      if (tag.close) { if (!cell) throw fail(); finishCell(); continue; }
      if (cell || ++budget.cells > 300000) throw fail('CARD_LIMIT');
      const address = attr(tag.attrs,'r');
      let next = column+1;
      if (address !== null) {
        const match = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
        if (!match || Number(match[2]) !== rowNumber) throw fail();
        next = [...match[1]].reduce((n,c) => n*26+c.charCodeAt(0)-64,0);
      }
      if (next <= column) throw fail();
      if (next > 128) throw fail('CARD_LIMIT');
      column=next;
      cell = {type:attr(tag.attrs,'t') || 'n',style:Number(attr(tag.attrs,'s') || 0),value:'',bad:false};
      if (tag.self) finishCell();
    } else if (cell && name === 'f') cell.bad = !stored;
    else if (cell && name === 'rPh' && !tag.self) phonetic = !tag.close;
    else if (cell && !phonetic && !tag.self && (name === 'v' || (name === 't' && cell.type === 'inlineStr'))) {
      if (!tag.close) valueStart = tag.end;
      else {
        cell.value += decode(xml.slice(valueStart,tag.start));
        if (cell.value.length > 65536) throw fail('CARD_LIMIT');
        valueStart = null;
      }
    }
  }
  return table;
}

/* indexes: 시트마다 빠른 색인을 받아 둘 Map. stored: 수식 칸도 파일에 저장해 둔 값으로 읽고, 참과 거짓 칸을 글로 낸다. 장부(solio-tax-sheet.cjs)만 쓴다. 명세 대조는 수식 칸을 믿지 않는다 */
function readBankWorkbook(buffer, indexes, {stored = false} = {}) {
  const zip = readZip(buffer, ZIP_LIMITS);
  if (zip.entries.some(entry => /(?:^|\/)vbaProject\.bin$|^xl\/(?:externalLinks\/|connections\.xml$)/i.test(entry.name))) throw fail();
  const workbook = xmlPart(zip,'xl/workbook.xml');
  const relations = new Map(), sheets = [], titles = [];
  for (const tag of tags(xmlPart(zip,'xl/_rels/workbook.xml.rels'))) {
    if (localName(tag) !== 'Relationship' || tag.close) continue;
    if (attr(tag.attrs,'TargetMode') === 'External') throw fail();
    if (!/\/worksheet$/.test(attr(tag.attrs,'Type') || '')) continue;
    const target = attr(tag.attrs,'Target') || '', id = attr(tag.attrs,'Id');
    const match = /^(?:\/xl\/)?(worksheets\/[A-Za-z0-9_-]+\.xml)$/.exec(target);
    if (!id || !match || relations.has(id)) throw fail();
    relations.set(id,'xl/'+match[1]);
  }
  let date1904 = false;
  for (const tag of tags(workbook)) {
    if (tag.close) continue;
    const name = localName(tag);
    if (name === 'workbookPr') date1904 = /^(?:true|1)$/.test(attr(tag.attrs,'date1904') || '');
    if (name === 'sheet') {
      const part = relations.get(attr(tag.attrs,'r:id'));
      if (!part || sheets.includes(part)) throw fail();
      if (sheets.length >= 64) throw fail('CARD_LIMIT');
      sheets.push(part); titles.push(attr(tag.attrs,'name') || '');
    }
  }
  if (!sheets.length) throw fail();
  const strings = zip.has('xl/sharedStrings.xml') ? sharedStrings(xmlPart(zip,'xl/sharedStrings.xml')) : [];
  const kinds = zip.has('xl/styles.xml') ? bankFormatKinds(xmlPart(zip,'xl/styles.xml')) : [];
  const budget = {rows:0,cells:0};
  return sheets.map((part,i) => {
    const sheet = {};
    const xml = xmlPart(zip,part,sheet);
    if (sheet.index && indexes instanceof Map) indexes.set(part,{xml,index:sheet.index});
    return Object.defineProperty(worksheet(xml,strings,kinds,date1904,budget,sheet.index,stored),'title',{value:titles[i]});
  });
}

module.exports = {readBankWorkbook};
