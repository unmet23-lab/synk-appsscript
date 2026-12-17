'use strict';
// Only repeated categories leave the in-memory sample. No quotations, names,
// dates, addresses or amounts are used as personalisation tokens.
const {trial}=require('./solio-chief-mail.cjs');
const {readQuoteRequest}=require('./estimate-repeat.cjs');
const {cakeNote,describe}=require('./solio-cake-inquiry.cjs');
const {shopNote}=require('./solio-order-shop.cjs');
const {build}=require('./solio-ops-sales.cjs');
const strip=text=>String(text||'').normalize('NFKC').replace(/\r\n?/g,'\n')
  .split(/^(?:\s*>|\s*On .{0,360}wrote:|\s*(?:보낸 사람|From|받는 사람|Sent|원본 메일)\s*:|.*님이 작성:|\s*-{2,}(?:\s|$)|\s*Sent from my )/im)[0].trim();
const sender=raw=>/^(?:(?:"(?:[^"\\\r\n]|\\[^\r\n])*"\s*|[^"<>,;@]*)<([^<>,;\s@]+@[^<>,;\s@]+)>|([^<>,;\s@]+@[^<>,;\s@]+))$/.exec(String(raw||'').trim())?.slice(1).find(Boolean)?.toLowerCase();
const suitable=m=>!!m.thread&&!m.missingContext&&!m.autoReply&&!m.uncertainHtml&&!m.bulk&&!trial(m.subject)&&!!m.original;
const fields=/(일정|납기|수량|사양|규격|자료|시안|도면)/g;
const label=x=>({납기:'일정',규격:'사양',시안:'자료',도면:'자료'}[x]||x);
const dominant=(a,n)=>a.find(x=>x&&a.filter(v=>v===x).length>=Math.max(3,Math.ceil(n*.75)))||'';
function profile(groups){
  if(!Array.isArray(groups)||groups.some(g=>g.error||!g.originals||!Array.isArray(g.items)))return null;
  const data=groups.flatMap(g=>g.items).filter(suitable);
  const cases=new Map();
  for(const m of data){
    const me=m.address?.toLowerCase(),recipient=sender(m.to);
    if(m.folder!=='sent'||!me||sender(m.from)!==me||!recipient||recipient===me||!m.singleTo)continue;
    if(!data.some(x=>x.provider===m.provider&&x.thread===m.thread&&x.folder==='inbox'&&
      sender(x.from)===recipient&&Date.parse(x.date)<Date.parse(m.date)))continue;
    const text=strip(m.original).split(/^(?:감사합니다|고맙습니다|좋은 하루 보내세요)[.!]?\s*$/m)[0].trim();
    if(!/[가-힣]/.test(text)||/부재중|자동\s*(?:회신|응답)|휴가 중|out of office|이 메일은|발신 전용/i.test(text)||
       !/(?:알려|문의|일정|부탁|검토|가능|확인|보내|제작|수량|전달|견적|주문|드리|요청|공유|답변)/.test(text)||
       !/(?:[가-힣]{2,}(?:세요|니다|까요|게요|어요|해요|돼요|예요|아요))[!.? \n]|[가-힣]{2,}(?:세요|니다|까요|게요|어요|해요|돼요|예요|아요)$/.test(text))continue;
    const order=[...new Set((text.match(fields)||[]).map(label))].slice(0,3);
    const key=m.provider+':'+m.thread;
    if(cases.has(key)&&cases.get(key).at>=Date.parse(m.date))continue;
    cases.set(key,{at:Date.parse(m.date),short:text.length<=110,polite:/(?:게요|세요|어요|아요|해요)[.!?\s]*$/.test(text),
      start:/^안녕하세요[!. ,\n]/.test(text),order:order.length>=2?order.join('/'):''});
  }
  const a=[...cases.values()],samples=a.length;
  if(samples<3)return null;
  const common=k=>dominant(a.map(v=>v[k]?'yes':'no'),samples);
  const concise=common('short')==='yes',soft=common('polite')==='yes',noHello=common('start')==='no';
  const order=dominant(a.map(v=>v.order),samples);
  const style=[concise&&'짧게 답하기',soft&&'부드러운 존댓말',noHello&&'바로 본론으로 시작',order&&order.split('/').join(', ')+' 순서로 확인'].filter(Boolean);
  return style.length?{samples,concise,soft,noHello,order,summary:style.join(' / ')}:null;
}
function adapt(p,suggestion){
  if(!p||p.samples<3||typeof suggestion!=='string'||!/[가-힣]/.test(suggestion))return '';
  let s=suggestion;
  if(p.noHello)s=s.replace(/^안녕하세요\.\s*/,'');
  if(p.concise)s=s.replace(/문의해 주셔서 감사합니다\.\s*/,'').replace('말씀하신 내용을 확인한 뒤','확인 후');
  if(p.soft)s=s.replaceAll('드리겠습니다.','드릴게요.').replaceAll('검토하겠습니다.','검토할게요.');
  if(p.order?.includes('일정')&&p.order.includes('수량')&&p.order.indexOf('일정')<p.order.indexOf('수량'))
    s=s.replace('희망 수량과 일정을','희망 일정과 수량을');
  return s===suggestion?'':s.trim();
}
function prepare(target,{subject,body,date}){
  const text=strip(body).slice(0,4000);
  const intent=(String(subject||'')+'\n'+text).normalize('NFKC');
  if(!['quote','order'].includes(target)||!text||trial(subject)||
     /수신\s*거부|연락(?:은|을|도)?\s*(?:(?:하지|주지|주시지|드리지|하시지)\s*)?(?:말(?:아|고|라|기|것|[.!?\s]|$)|마세|마시|금지|중단|그만|하지\s*않|원치\s*않|원하[지진]\s*않)|(?:그만|다시는)\s*연락|do\s+not\s+contact|don't\s+contact|unsubscribe/i.test(intent))return null;
  // A policy question must not become a new-order acknowledgement. For a
  // mixed message only offer a neutral review of terms, never quantities.
  if(/취소|환불|\bcancel(?:l?ed|s|l?ing|lation)?\b|\brefund(?:s|ed|ing)?\b/i.test(intent)){
    const query=/(?:취소|환불)(?:이|가|도|은|는)?\s*(?:가능(?:한가|할까|해요|합니까|한지)|정책|규정|조건|수수료)|(?:refund|cancellation)\s+polic(?:y|ies)\b/i.test(intent);
    const execute=/(?:환불|취소)\s*(?:절차|처리|접수|신청|진행|해|하|할|했|합니다|부탁|요청)|(?:대로|따라)\s*(?:해|처리|진행)|주문\s*(?:건|번호)|결제한|주문한|기존\s*주문|\bcancel(?:l?ed|l?ing|s)?\b|\brefund(?:ed|ing)\b/i.test(intent);
    if(!query||execute)return null;
    return {facts:['취소 또는 환불 조건 문의'],checks:['기존 주문에 대한 요청인지 먼저 확인해 주세요.'],
      draft:'안녕하세요. 문의하신 조건을 확인한 뒤 안내드리겠습니다.'};
  }
  const now=new Date(date===''||date==null?Date.now():date);
  if(!Number.isFinite(now.getTime()))return null;
  const day=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(v=>String(v).padStart(2,'0')).join('-');
  const f=readQuoteRequest(text,subject||'');
  const facts=[],checks=[];
  const sales=build({today:day,canon:{},tables:{문의:[{건번호:'MAIL1',문의번호:'M1',고객:'고객',방향:'수신',날짜:day,내용:text}]}}).find(c=>c.kind==='lead'&&c.draft);
  const cake=target==='order'&&cakeNote(text,subject||'');
  if(cake){
    const note=shopNote(cake,text,{today:day});
    const detail=describe(note);
    for(const part of detail.summary.split('  ').slice(1))if(part)facts.push(part.slice(0,180));
    checks.push(...detail.missing.map(x=>x+' 확인'));
    if(note.review)checks.unshift('주문 조건을 원문과 대조해 주세요.');
    if(!checks.length)checks.push('제작 가능 여부와 금액을 확인해 주세요.');
    return {facts:facts.slice(0,6),checks:checks.slice(0,6),draft:detail.draft||'안녕하세요. 보내주신 주문 조건을 확인한 뒤 안내드리겠습니다.'};
  }
  if(f.scope&&!f.review)facts.push('요청 항목 '+f.scope.slice(0,110));
  if(f.quantity&&f.unit&&!f.review)facts.push('수량 '+f.quantity+f.unit);
  if(f.deadline&&!f.review)facts.push('희망 기한 '+f.deadline);
  const ref=/도면\s*(?:번호|no\.?)?\s*[:#]?\s*([a-z0-9]+(?:-[a-z0-9]+)+)/i.exec(text);
  if(ref)facts.push('도면 번호 '+ref[1].slice(0,64));
  if(!facts.length||f.review)facts.push('요청 원문 일부  '+text.replace(/\s+/g,' ').slice(0,120));
  if(f.review)checks.push('수량과 조건을 원문에서 대조해 주세요.');
  if(target==='quote')checks.push('단가와 포함 범위 확인','납기와 견적 유효기간 검토');
  else checks.push('품목과 재고 확인','출고 또는 픽업 가능일 확인','결제 내역 확인');
  const draft=target==='quote'&&sales?.draft&&!f.review&&!/[₩$€]|\d\s*(?:만|천|억)?\s*원|확정|입금/.test(sales.draft)?sales.draft:
    target==='quote'?'안녕하세요. 문의하신 사양과 제작 가능 여부를 확인한 뒤 견적을 안내드리겠습니다.':
    '안녕하세요. 주문 요청을 확인했습니다. 수량과 가능한 일정을 검토한 뒤 안내드리겠습니다.';
  return {facts,checks,draft:draft.slice(0,1500)};
}
module.exports={profile,adapt,prepare};
