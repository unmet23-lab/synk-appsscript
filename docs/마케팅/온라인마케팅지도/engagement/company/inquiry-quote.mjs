// PC와 회사 서버가 공용으로 쓰는 견적 계약. 가격표, 문의 원문, 고객 예산, 내부 PDF를 인자로 받지 않는다.
import {createHash} from 'node:crypto';

export const quoteGrants='inquiryQuoteGrants';
export const quoteClaims='inquiryQuoteClaims';
export const quoteHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const error=()=>Object.assign(new Error('견적 내용과 승인 금액을 다시 확인해 주세요.'),{status:400,code:'SYNK_QUOTE_INVALID'});
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const range=(n,max,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const money=n=>range(n,999999999,1);
export const quoteBodyEnd='(답장 본문 끝. 최종 승인한 견적 명세와 PDF를 함께 보냅니다.)';
export function shownMailHash(detail,suffix=''){
  const parts=String(detail).split('보낼 제목\n');
  if(parts.length!==2||!parts[1].includes(quoteBodyEnd))throw error();
  const [subject,body,...rest]=parts[1].split('\n'+quoteBodyEnd)[0].split('\n\n보낼 본문\n');
  if(!subject||!body||rest.length||subject.includes('\n'))throw error();
  checkBaseReply(subject,body);
  if(suffix)checkQuoteText(subject,body.trim()+'\n\n'+suffix);
  return quoteHash([subject.trim().replace(/\s+/gu,' '),body.trim()]);
}
export function quoteBinding(email,subject,body,rows,watch=rows.map(r=>r.id)){
  if(!rows.length||new Set(rows.map(r=>r.id)).size!==rows.length||
    rows.some(r=>!r.id||!Number.isSafeInteger(r.revision)||r.revision<0||r.email.trim().toLowerCase()!==email.trim().toLowerCase()))throw error();
  return quoteHash([email.trim().toLowerCase(),[...watch].sort(),subject.trim().replace(/\s+/gu,' '),body.trim(),
    rows.map(r=>[r.id,r.revision]).sort(([a],[b])=>a<b?-1:a>b?1:0)]);
}
export function quoteData(q){
  if(!exact(q,['v','number','date','lang','binding','lines']))throw error();
  const {v,number,date,lang,binding,lines}=q;
  if(v!==1||typeof number!=='string'||!/^SQ-[0-9A-F]{12}$/.test(number)||typeof date!=='string'||
    !/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
    !['ko','en','ru','mn'].includes(lang)||typeof binding!=='string'||!/^([a-f0-9]{64})$/.test(binding)||
    !Array.isArray(lines)||!range(lines.length,8,1))throw error();
  return {v,number,date,lang,binding,lines:Array.from(lines,r=>{
    if(!exact(r,['kind','qty','people','minutes','amount']))throw error();
    const {kind,qty,people,minutes,amount}=r;
    if(!money(amount)||!(kind==='name'&&range(qty,50)&&people===0&&minutes===0||
      kind==='hotel'&&qty===0&&range(people,200)&&range(minutes,240)))throw error();
    return {kind,qty,people,minutes,amount};
  })};
}
export function quoteFingerprint(fp,q){
  if(!/^iq3:[0-9a-f]{40}$/.test(fp))throw error();
  return 'iq4:'+fp.slice(4)+':'+quoteHash(quoteData(q));
}
export function checkQuote(fp,q){
  if(!/^iq4:[0-9a-f]{40}:[0-9a-f]{64}$/.test(fp)||quoteFingerprint('iq3:'+fp.slice(4,44),q)!==fp)throw error();
  return quoteData(q);
}
export function quoteAmounts(q,amounts){
  if(!Array.isArray(amounts)||amounts.length!==q.lines.length||!Array.from(amounts).every(money))throw error();
  return [...amounts];
}
export function checkQuoteText(subject,body){
  if(!subject.startsWith('[SYNK] ')||subject.length>150||/[\x00-\x1f\x7f]/.test(subject)||
    !body.trim()||/[\x00-\x09\x0b-\x1f\x7f]/.test(body)||body.length>4000)throw error();
}
// 미리보기 전에 초안 자체에 남은 별도 가격 표현을 거른다. 숫자가 필요한 수량과 날짜는 그대로 둔다.
export function checkBaseReply(subject,body){
  checkQuoteText(subject,body);
  if(/(?:[₩$€₽₮¥]|\b(?:KRW|USD|EUR|MNT|RUB)\b|\d(?:[\d,.\u00a0 ]*\d)?[ \t]*(?:만|천|백)?[ \t]*(?:원|달러|유로|루블|투그릭|вон|төг|руб|тугрик|won\b|dollars?\b|euros?\b|rou?bles?\b|tugriks?\b)|[일이삼사오육칠팔구십백천만억]+[백천만억]\s*원)/iu.test((subject+'\n'+body).normalize('NFKC')))throw error();
}

