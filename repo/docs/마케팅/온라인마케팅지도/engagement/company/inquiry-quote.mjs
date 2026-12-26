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
// 승인함의 초안을 사람이 직접 보냈다는 표시다. 서버가 그 카드를 이 말과 함께 닫으면, PC는 이 말을 보고 처음 초안 곁에 실제로 나간 글을 남긴다.
export const sentByHand='직접 보냄';
// 견적 카드에서 승인하는 분이 읽은 제목과 본문
function shownMail(detail){
  const parts=String(detail).split('보낼 제목\n');
  if(parts.length!==2||!parts[1].includes(quoteBodyEnd))throw error();
  const [subject,body,...rest]=parts[1].split('\n'+quoteBodyEnd)[0].split('\n\n보낼 본문\n');
  if(!subject||!body||rest.length||subject.includes('\n'))throw error();
  return {subject,body:body.trim()};
}
export function shownMailHash(detail,suffix=''){
  const {subject,body}=shownMail(detail);
  checkBaseReply(subject,body);
  if(suffix)checkQuoteText(subject,body+'\n\n'+suffix);
  return quoteHash([subject.trim().replace(/\s+/gu,' '),body]);
}
// 고쳐 승인한 견적은 승인한 메일의 해시에 고친 글까지 묶는다. 고친 글을 모르는 앞 판으로 서버를 되돌리면 해시가 맞지 않아 멈추고, 처음 초안이 대신 나가지 않는다
export const editedMailHash=(hash,reply)=>reply?quoteHash([hash,reply]):hash;
// 견적 카드에서 고쳐 적은 답장 글. 제목과 견적 명세는 그대로이고 답장 글만 바뀐다. 처음 글과 같으면 고치지 않은 것(null)이다.
export function editedReply(detail,raw,suffix=''){
  if(raw===undefined)return null;
  const wrong=message=>Object.assign(new Error(message),{status:400,code:'SYNK_QUOTE_REPLY'});
  if(typeof raw!=='string')throw error();
  const {subject,body}=shownMail(detail),text=raw.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/gu,'\n').replace(/\t/gu,' ').trim();
  if(!text)throw wrong('보낼 답장 글을 적어 주세요.');
  if(text===body)return null;
  const priced=pricedIn(text);
  if(priced)throw wrong(`답장 글에 금액이 적혀 있어요(「${priced[0].trim()}」). 금액은 견적 금액 칸에만 적어 주세요.`);
  if(text.length+(suffix?suffix.length+2:0)>4000)throw wrong('답장 글이 길어요. 견적 명세까지 4,000자 안에 들어가게 줄여 주세요.');
  checkQuoteText(subject,text);
  return text;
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
// 만이나 천에 이은 「원」과 수에 붙여 적은 「원」은 값이다. 띄어 적은 「원」은 「원하시면」, 「원어민」, 「원장님」, 「원서」의 첫 글자일 수 있어 그런 말이면 지나간다.
// 「교육만 원하시면」, 「8 won't」, 「3 рубрики」도 돈이 아니다. 「합계오십만원」처럼 앞말에 붙여 적은 값은 「원」까지 붙었을 때만 본다(「회사만 원활하게」).
const spaced='[ \\t]+원(?!하|할(?!인|부)|한(?![도정])|해|했|어민|격|래|본|칙|고|군|서|장|데이|포인트|스톱|스탑)';
const numeral='[일이삼사오육칠팔구십백천만억]';
const pricedText=new RegExp('[₩$€£₽₮¥]|(?<![A-Za-z])(?:KRW|USD|EUR|GBP|JPY|CNY|MNT|RUB)(?![A-Za-z])|'+
  '\\d(?:[\\d,.\\u00a0 ]*\\d)?(?:[ \\t]*여?[십백천만억]+여?[ \\t]*원(?!하[시신실셔])|여?원(?!어민|장|데이|칙)|여?'+spaced+'|'+
  '[ \\t]*[만천백억]?여?[ \\t]*(?:달러|유로|루블|투그릭|위안|엔(?![가-힣]))|'+
  '[ \\t]*(?:мянган|сая|тысяч[аи]?|тыс\\.?|миллион(?:а|ов)?|млн\\.?|thousand|million|US|[km])?[ \\t]*(?:вон|төг|руб(?!ри|еж)|тугрик|доллар|евро|won\\b(?![\'’]t)|dollars?\\b|euros?\\b|rou?bles?\\b|tugriks?\\b))|'+
  '(?<![가-힣])(?:일금|[몇수총약])?'+numeral+'*여?[백천만억](?:원(?!어민|장)|'+spaced+')|'+
  '[일이삼사오육칠팔구십]'+numeral+'*[백천만억]원(?!어민|장)','iu');
// 「1:1 원포인트」, 「3:30 원하시면」, 「1:1만 원하시면」의 비율과 시각은 값이 아니다. 뒤에 바로 이은 「원」은 다른 말의 첫 글자다
const ratio=/\d{1,2}:\d{1,2}(?=[ \t]*원|만[ \t]*원(?:하|할(?!인|부)|해|했|어민))/gu;
const pricedIn=text=>pricedText.exec(text.normalize('NFKC').replace(ratio,' '));
export function checkBaseReply(subject,body){
  checkQuoteText(subject,body);
  if(pricedIn(subject+'\n'+body))throw error();
}

