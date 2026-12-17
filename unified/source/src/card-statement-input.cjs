'use strict';

const {createHash} = require('node:crypto');
const path = require('node:path');
const {currencyDigits,normalizeAmounts} = require('./card-currency.cjs');
const {readBankWorkbook} = require('./card-statement-xlsx.cjs');

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 20000;
const MAX_COLUMNS = 128;
const CSV_HEADER = ['거래일','가맹점명','종류','금액','통화'];
const BANK_HEADER = ['거래일','이용카드','가맹점명','승인번호','금액','매입구분','거래통화','최초결제일자','해외이용금액','취소상태'];
const fail = (code = 'CARD_FORMAT') => Object.assign(new Error(code), {code});
const digest = value => createHash('sha256').update(value).digest('hex');
const clean = value => String(value ?? '').trim();
// In a workbook, null marks an unreadable cell. An empty cell has no value.
const hasContent = cells => cells.some(value => value === null || clean(value) !== '');

function csvTable(buffer) {
  let text;
  try { text = new TextDecoder('utf-8', {fatal:true}).decode(buffer); }
  catch { text = new TextDecoder('euc-kr', {fatal:true}).decode(buffer); }
  if (text.includes('\0')) throw fail();
  const table = [];
  let row = [], value = '', quoted = false, closed = false;
  function field() {
    row.push(value);
    if (row.length > MAX_COLUMNS) throw fail('CARD_LIMIT');
    value = '';
    closed = false;
  }
  function record() {
    field();
    table.push(row);
    if (table.length > MAX_ROWS) throw fail('CARD_LIMIT');
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === ',') field();
    else if (c === '\r' || c === '\n') {
      record();
      if (c === '\r' && text[i+1] === '\n') i++;
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (closed || c === '"') throw fail();
    else value += c;
    if (value.length > 65536) throw fail('CARD_LIMIT');
  }
  if (quoted) throw fail();
  if (row.length || value || closed) record();
  return table;
}

function dateTime(value) {
  const found = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(clean(value));
  if (!found) throw fail();
  const [year, month, day, hour, minute, second] = found.slice(1,7).map(v => Number(v || 0));
  if (year < 1900 || hour > 23 || minute > 59 || second > 59) throw fail();
  const millis = Number((found[7] || '').padEnd(3, '0'));
  const date = new Date(Date.UTC(year,month-1,day,hour,minute,second,millis));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month-1 || date.getUTCDate() !== day) throw fail();
  return date.toISOString().slice(0,-1);
}

function money(value, allowNegative = false) {
  const text = clean(value);
  if (text.length > 40 || !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text) ||
      (!allowNegative && text.startsWith('-'))) throw fail();
  return text.replace(/[,-]/g,'');
}

function transaction(row, kind, currency, amount, original) {
  const merchant = clean(row['가맹점명']);
  if (!merchant || merchant.length > 512 || !/^[A-Z]{3}$/.test(currency)) throw fail();
  const timestamp = dateTime(row['거래일']);
  const date = timestamp.slice(0,10);
  const result = {date,merchant,kind,currency,amount};
  if (clean(row['거래일']).includes(':')) result.occurredAt = timestamp;
  if (clean(original)) {
    result.originalDate = dateTime(original).slice(0,10);
    if (result.originalDate > date) throw fail();
  }
  return result;
}

function csvTransaction(row, role) {
  const source = clean(row['출처']);
  if (role === 'statement' ? source !== '카드명세' : source && source !== '영수증') throw fail();
  const kind = clean(row['종류']);
  if (kind !== '청구' && kind !== '환불') return null;
  const refund = kind === '환불';
  const posted = role === 'statement' ? (refund ? '환불확정' : '청구확정') : (refund ? '환불완료' : '결제완료');
  if (Object.hasOwn(row,'상태') && clean(row['상태']) !== posted) return null;
  const out = transaction(row,refund ? 'refund' : 'charge',clean(row['통화']).toUpperCase(),money(row['금액']),row['원거래일']);
  for (const [column,key] of [['주문번호','reference'],['거래ID','id'],['서비스','service']]) {
    const value = clean(row[column]);
    if (value.length > 512) throw fail();
    if (value) out[key] = value;
  }
  if (role === 'receipt' && clean(row['연결근거'])) out.candidateOnly = true;
  out.scope = null;
  return out;
}

function bankTransaction(row) {
  const status = clean(row['매입구분']), cancel = clean(row['취소상태']);
  const refund = ['취소매입','매입취소','환불확정'].includes(status);
  if (refund ? !['','취소','취소완료'].includes(cancel) : status !== '결제확정' || cancel) return null;
  const originalCurrency = clean(row['거래통화']).toUpperCase();
  if (originalCurrency && currencyDigits(originalCurrency) === null) throw fail();
  const amount = clean(row['금액']);
  const out = transaction(row, refund ? 'refund' : 'charge','KRW',money(amount,true),row['최초결제일자']);
  if (amount.startsWith('-') !== refund) {
    // 부호가 반대여도 원화의 최소 단위와 표현 범위를 벗어난 금액은 오류로 센다.
    if (!normalizeAmounts([out],{invalid:0}).length) throw fail();
    return null;
  }
  const card = clean(row['이용카드']), approval = clean(row['승인번호']);
  out.scope = card ? digest(JSON.stringify(['신한',card])) : null;
  if (approval) out.id = 'shinhan-' + digest(JSON.stringify([card,dateTime(row['거래일']),approval,out.kind]));
  return out;
}

function parseCardFile({name, bytes, role} = {}) {
  if (!['statement','receipt'].includes(role) || typeof name !== 'string' ||
      !(Buffer.isBuffer(bytes) || bytes instanceof Uint8Array || bytes instanceof ArrayBuffer)) throw fail();
  if (bytes.byteLength > MAX_BYTES) throw fail('CARD_LIMIT');
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const ext = path.extname(name).toLowerCase();
  const bank = role === 'statement' && ext === '.xlsx';
  if (!bank && ext !== '.csv') throw fail();
  try {
    const sheets = bank ? readBankWorkbook(data) : [csvTable(data)];
    const file = digest(data), counts = {pending:0,invalid:0}, rows = [];
    let found = false;
    for (const [sheet,table] of sheets.entries()) {
      const needed = bank ? BANK_HEADER : CSV_HEADER;
      const headerIndex = bank ? table.slice(0,30).findIndex(line => {
        const names = line.map(clean);
        return needed.every(key => names.includes(key));
      }) : 0;
      if (headerIndex < 0) {
        counts.invalid += table.filter(hasContent).length;
        continue;
      }
      const header = Array.from(table[headerIndex] || [], clean);
      const named = header.filter(Boolean);
      if (!needed.every(key => header.includes(key)) || new Set(named).size !== named.length) throw fail();
      if (!bank && role === 'statement' && (!header.includes('출처') || !header.includes('상태') ||
        header.includes('연결근거') || header.includes('영수증번호'))) throw fail();
      found = true;
      for (const values of table.slice(headerIndex+1)) {
        if (!hasContent(values)) continue;
        if (!bank && values.length !== header.length) { counts.invalid++; continue; }
        const row = Object.fromEntries(header.map((key,i) => [key, values[i] ?? '']));
        if (bank && !clean(row['거래일']) && !clean(row['매입구분']) &&
            /^(?:합계|총계|총합계|총\s*[\d,]+\s*건)$/.test(clean(row['가맹점명']))) continue;
        try {
          if (values.some(v => v === null)) throw fail();
          const tx = bank ? bankTransaction(row) : csvTransaction(row,role);
          if (tx) rows.push({...tx,file,sheet:bank ? String(sheet) : 'csv'});
          else counts.pending++;
        } catch { counts.invalid++; }
      }
    }
    if (!found) throw fail();
    return {rows:normalizeAmounts(rows,counts), ...counts};
  } catch (error) {
    throw fail(['CARD_LIMIT','ZIP_TOO_BIG'].includes(error.code) ? 'CARD_LIMIT' : 'CARD_FORMAT');
  }
}

module.exports = {parseCardFile};
