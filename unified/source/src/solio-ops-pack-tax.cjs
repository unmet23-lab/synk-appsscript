'use strict';

const {currencyDigits} = require('./card-currency.cjs');
const {inspect, archive, key, safe} = require('./solio-ops-pack-files.cjs');
const {workbook} = require('./solio-ops-pack-excel.cjs');

function money(text, currency) {
  const places = currencyDigits(currency);
  if (places === null || !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text) || text.length > 32) return;
  const [whole, fraction=''] = text.replaceAll(',','').split('.');
  if (fraction.length > places) return;
  // 통화의 최소 단위 정수로 대조 및 합계. Excel의 유효 숫자 15자리를 벗어나는 값은 보류한다.
  const units = BigInt(whole + fraction.padEnd(places,'0'));
  if (units === 0n || units <= -1000000000000000n || units >= 1000000000000000n) return;
  return units;
}

function amount(units,currency) {
  const digits = currencyDigits(currency);
  const value = (units<0n ? -units : units).toString().padStart(digits+1,'0');
  const text = (units<0n?'-':'') + (digits ? value.slice(0,-digits) + '.' + value.slice(-digits) : value);
  return value.length>15 ? text : Number(text);
}

function transaction(row,index,receipt,ctx,lookup) {
  const id = row.거래번호, day = row.날짜, merchant = row.가맹점, currency = row.통화.toUpperCase();
  const units = money(row.금액,currency);
  const valid = /^[1-9]\d{3}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
  const file = receipt && lookup('증빙/' + row.파일);
  const rec = {id, day, merchant, currency, units, row, file, receipt, line:index+2, valid, active:valid && day.slice(0,7)===ctx.month};
  if (!rec.active) return rec;
  if (day > ctx.today) rec.issue = '미래 날짜';
  else if (!merchant || /[\p{Cc}\p{Cf}]/u.test(merchant+id)) rec.issue = '거래번호 또는 가맹점 확인';
  else if (units === undefined) rec.issue = '금액 또는 통화 확인';
  else {
    rec.signature = JSON.stringify([day, key(merchant).replace(/\s+/g,' '), currency, String(units)]);
    if (!receipt && !id) rec.issue = '거래번호 누락';
    if (receipt && (file.error || !safe(currency + '/' + row.파일))) rec.issue = file.error || '파일 경로를 줄여 주세요.';
  }
  return rec;
}

function duplicates(rows, selector, reason) {
  for (const [value,group] of Map.groupBy(rows,selector)) {
    if (value && group.length>1) for (const row of group) row.duplicate = reason;
  }
}

async function reconcile(cards, receipts, signal) {
  // 다른 달을 포함해 거래번호나 같은 증빙을 재사용한 행은 자동 연결하지 않는다.
  for (const rows of [cards,receipts]) duplicates(rows, r=>r.id && key(r.id), '거래번호 중복');
  duplicates(receipts, r=>key(r.row.파일), '같은 영수증 경로');
  duplicates(receipts, r=>r.file.digest, '같은 영수증 내용');
  const active = [...cards,...receipts].filter(r=>r.active);
  const identified = new Map(receipts.filter(r=>r.id).map(r=>[key(r.id),r]));
  for (const r of active) {
    if (r.receipt && !r.issue && !r.duplicate) r.issue = (await inspect(r.file,true,signal)).error;
  }
  function pair(card,proof) {
    if (proof.duplicate || card.duplicate) {
      card.duplicate ||= proof.duplicate;
      proof.duplicate ||= card.duplicate;
    } else if (proof.signature !== card.signature || proof.issue) {
      card.issue ||= proof.issue || '같은 거래번호의 영수증과 날짜, 가맹점, 통화 또는 금액이 다름';
      proof.issue ||= '같은 거래번호의 카드 기록과 불일치';
    } else {
      card.proof = proof;
      proof.paired = true;
    }
  }
  // 먼저 거래번호로 확인한다. 다른 영수증이 같은 날 같은 금액이어도 이 쌍은 유지한다.
  for (const card of active) {
    if (card.receipt || card.issue) continue;
    const proof = identified.get(key(card.id));
    if (proof) pair(card,proof);
  }
  for (const [sig, all] of Map.groupBy(active,r=>r.signature)) {
    if (!sig) continue;
    const group = all.filter(r=>!r.proof && !r.paired);
    const statements = group.filter(r=>!r.receipt), proofs = group.filter(r=>r.receipt);
    const anonymous = proofs.some(r=>!r.id);
    if ((anonymous && (proofs.length>1 || statements.length>1 || (!statements.length && group.length<all.length))) ||
        (statements.length>1 && !proofs.length)) {
      for (const row of group) row.duplicate ||= '같은 날과 가맹점에 같은 금액이 여러 건';
      continue;
    }
    if (anonymous && statements.length===1 && !statements[0].issue) pair(statements[0],proofs[0]);
  }
  return active.filter(r=>!r.paired);
}

function sheets(month, rows, omitted) {
  const totals = new Map();
  const summary = [['정산 월','통화','대조 건수','대조 금액','확인할 사항']];
  const columns = ['거래번호','날짜','가맹점','통화','금액','증빙 ZIP 안의 경로','카드 행','영수증 행'];
  const open = ['자료','원본 행','거래번호','날짜','가맹점','통화','금액','영수증 파일','확인할 사항'];
  const won = [columns], other = [columns], review = [open], duplicates = [open];
  const proofs = [];
  for (const r of rows) {
    const {id, day, merchant, currency, units, row, proof} = r;
    const value = units === undefined ? row.금액 : amount(units,currency);
    if (proof) {
      const name = currency + '/' + proof.row.파일;
      proofs.push({...proof.file,name});
      (currency==='KRW'?won:other).push([id,day,merchant,currency,value,name,r.line,proof.line]);
      const total = totals.get(currency) || {units:0n,count:0};
      total.units += units;
      total.count++;
      totals.set(currency,total);
    } else {
      (r.duplicate?duplicates:review).push([r.receipt?'영수증':'카드거래',r.line,id,day,merchant,currency,value,row.파일 || '',
        r.duplicate || r.issue || (r.receipt?'일치하는 카드 기록 없음':'일치하는 영수증 없음')]);
    }
  }
  for (const [currency,total] of totals) {
    summary.push([month,currency,total.count,amount(total.units,currency),'환불은 차감했습니다. 세무 처리는 별도로 확인하세요.']);
  }
  summary.push([month,'','','','미확인 ' + (review.length-1) + '행과 중복 의심 ' + (duplicates.length-1) + '행은 합계와 증빙에서 제외했습니다.']);
  if (omitted) summary.push([month,'','','','날짜를 알 수 없는 ' + omitted + '행은 정산 월을 확인할 수 없어 제외했습니다.']);
  const sizes = [24,16,28,10,21,54,12,12], check = [14,12,24,16,26,10,21,42,52];
  return {proofs, book:[['월별 요약',[15,12,14,22,78],summary],['원화 대조',sizes,won],['외화 대조',sizes,other],
    ['미확인',check,review],['중복 의심',check,duplicates]]};
}

async function taxCard(ctx,lookup) {
  const {month,tables} = ctx;
  const card = {kind:'tax', id:'pack-tax-' + month};
  const warning = detail => ({...card, blocked:true, title:'정산 자료를 확인하세요', detail});
  if (!tables.카드거래 || !tables.영수증) {
    return warning('사업자료.xlsx의 ' + ['카드거래','영수증'].filter(name=>!tables[name]).join(', ') +
      ' 시트에 자료를 입력하거나 연결하세요. 영수증 파일은 증빙 폴더에 넣어 주세요.');
  }
  const cards = tables.카드거래.map((r,i)=>transaction(r,i,false,ctx,lookup));
  const receipts = tables.영수증.map((r,i)=>transaction(r,i,true,ctx,lookup));
  const invalid = [...cards,...receipts].filter(r=>!r.valid);
  const dates = invalid.length ? '날짜 오류 ' + invalid.length + '행은 월을 정할 수 없어 제외합니다. ' +
    invalid.slice(0,8).map(r=>(r.receipt?'영수증':'카드거래') + ' ' + r.line + '행').join(', ') : '';
  const registered = new Set(receipts.map(r=>r.file.name));
  const extras = ctx.files?.filter(f=>f.name.startsWith('증빙/') && !registered.has(f.name)).length;
  const unlisted = extras ? '영수증 목록에 없는 증빙 파일 ' + extras + '개는 제외했습니다. 사업자료.xlsx의 영수증 시트에 등록해 주세요.' : '';
  const rows = await reconcile(cards,receipts,ctx.signal);
  if (!rows.length) return warning([month + '에 대조할 자료가 없습니다. 정산 월과 자료의 날짜를 확인하세요.',dates,unlisted].filter(Boolean).join('\n'));
  if (rows.length > 15000) return warning('한 달에 15,000행까지 내보낼 수 있습니다. 자료를 나누어 주세요.');
  const {proofs,book} = sheets(month,rows,invalid.length);
  const pending = rows.filter(r=>!r.proof);
  const detail = [month + ' 카드거래와 영수증 목록을 대조했습니다.',
    '미확인 ' + pending.filter(r=>!r.duplicate).length + '행, 중복 의심 ' + pending.filter(r=>r.duplicate).length + '행',
    ...pending.slice(0,6).map(r=>(r.receipt?'영수증':'카드거래') + ' ' + r.line + '행  ' + (r.duplicate || r.issue || '대응 기록 없음')),
    dates, unlisted, proofs.length ? '대조된 증빙만 통화별로 묶습니다.' : '대조된 증빙이 없어 엑셀만 만듭니다.',
    '영수증 원문과 입력값은 직접 확인하세요. 세금 처리 여부는 세무사와 상의하세요.'].filter(Boolean).join('\n');
  return {...card, title:month + ' 증빙 ' + proofs.length + '건 대조', detail,
    label:proofs.length?'엑셀과 증빙 ZIP 만들기':'확인할 엑셀 만들기', make:async()=>{
      const outputs = [{name:'세무사전달/' + month + '-증빙대조.xlsx',bytes:workbook(book)}];
      if (proofs.length) outputs.push({name:'세무사전달/' + month + '-증빙.zip',bytes:archive(proofs)});
      return outputs;
    }};
}

module.exports = {taxCard};
