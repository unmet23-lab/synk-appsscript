'use strict';
// A proposal is a local, editable suggestion. No registration from a mail
// scan, no invitation, and no automatic completion of the underlying task.
const {randomUUID}=require('node:crypto');
const {reference}=require('./office-mail-progress.cjs');
const {dayValid,trial,calendar}=require('./solio-chief-mail.cjs');
const {fail}=require('./office-mail-http.cjs');
const zone='Asia/Seoul',dayMs=86400000;
const seoul=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const epoch=(day,time)=>Date.parse(day+'T'+(time||'00:00')+':00+09:00');
const full=s=>!s.error&&s.report?.weekScope&&!s.report.partial&&s.report.originals&&
  s.report.originals.read===s.report.originals.total;
const types=[
  ['meeting',/미팅|회의|면담|상담\s*(?:일정|예약)|\b(?:meeting|appointment|interview|video call)\b/i],
  ['submit',/제출|접수\s*마감|업로드|제안서\s*마감|\b(?:submit|submission|upload|apply by)\b/i],
  ['pay',/결제|납부|입금|송금|지급\s*기한|\b(?:payment|pay by|invoice due)\b/i]
];
const dates=/(?<!\d)(?:20\d{2}[-./]\d{1,2}[-./]\d{1,2}(?!\d)|(?:20\d\d\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![가-힣])(?:오늘|내일|모레|금일)(?=부터|까지|이|가|예요|면|라면|라서|엔|인|일|였|입|에|과|와|은|는|을|를|로|의|도|만|쯤|경|중|오전|오후|저녁|아침|밤|[^가-힣]|$)|\b(?:today|tomorrow)\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2},?\s+20\d\d\b)/gi;
const times=/(?<![\d:])(?:(오전|오후|(?<![a-z])(?:am|pm))\s*)?(\d{1,2})(?::(\d{2})(?!\d)|\s*시(?!간|안|작|연|행|스|설|장|즌|트|험|청|범|제품)(?:\s*(?:(\d{1,2})\s*분|(반)(?=(?:정도|쯤|경)?(?:이(?:에요|예요|며|면|고|라면|라고|죠|네요|다)?|인(?:가요|데요|데|지)?|일(?:까요|지|(?=\s*(?:것|듯|경우|때|수|거|겁|예정)))|입(?:니다(?:만|마는)?|니까)|였(?:어요|습니다)|으로|부터|까지|에|엔|과|은|을|도|만|중)?(?:[^가-힣]|$))))?|(?=\s*(?:am|pm)\b))\s*(am\b|pm\b)?|(?<![a-z\d])(am|pm)\s*(\d{1,2})(?!\d|:|층|명|개)/gi;
const foreign=/(?:현지|미국|유럽|시간대|시차|기준시|뉴욕|상하이|로스앤젤레스|파리\s*(?:시간|시각)|독일\s*(?:시간|시각)|하노이|태국\s*시간|일본\s*시간|동부|서부|중부|태평양|런던|도쿄|베이징|싱가포르|호주|홍콩|중국|대만|베트남|인도네시아|\b(?:pst|pdt|est|edt|cst|cdt|mst|mdt|akst|akdt|hst|awst|acst|acdt|ast|adt|cest|eet|aedt|aest|sast|gst|utc|gmt|et|pt|cet|bst|ist|tz|sgt|hkt|ict|pht|jst|almt|wib|wita|wit|msk|edt|eastern|pacific|london|tokyo|sydney|singapore|local time|new york|nzdt|nzst|aest|aedt|cest|eest|mesz|wat|cat|pkt|npt|mmt|eat|brt|art|hawaii|dubai|india|taiwan|china|greenwich)\b|[+-]\d\d:?\d\d|:\d\dZ\b)/i;
const unclear=/(?:[~～–—]|부터|사이|이전|이후|또는|혹은|다음\s*주|이번\s*주|중순|하순|새벽|저녁|아침|점심|낮|밤|정오|자정|[일월화수목금토]요일|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)|\b(?:or|between|from|through|until|next|morning|evening|noon|midnight|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)/i;
const ambiguous={day:'',time:'',reason:'원문에서 날짜와 시각을 확인하고 직접 선택해 주세요.'};
function normalizedClock(text){
  return text.replace(/(?<![가-힣])내일모레/g,'모레')
    .replace(/(?<![a-z])([ap])\.\s*m\.?(?![a-z])/gi,'$1m')
    .replace(/(?:한국|서울)\s*(?:시간|시각)|\b(?:seoul|korea|korean standard)\s+time\b/gi,'')
    .replace(/(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})\.(?=\s|$)/g,'$1')
    .replace(/\b(Mr|Ms|Dr|Mrs|Prof)\.(?=\s)/gi,'$1');
}
// Unknown adjacent abbreviations are safer to review than to silently
// interpret as Seoul time. Exclude common labels for the task itself.
function zoneUnclear(rest){
  if(foreign.test(rest))return true;
  const labels=rest.replace(/\b(?:KST|ZOOM|PDF|VAT|PPTX?|DOCX?|XLSX?|JPG|PNG|CEO|QA|PM|AM|MEETING)\b/g,'')
    .replace(/(?:회의|미팅|제출|접수|마감|결제|납부|시작|종료|예정|가능|안내|상담|예약|업무|신청|희망|입금)\s*(?:시간|시각)/g,'')
    .replace(/\b(?:meeting|submission|payment|due|start|end|scheduled|appointment|interview)\s+time\b/gi,'');
  return /@\s*[(\[]?\s*[A-Z]{2,6}\b|\b[A-Z]{2,6}\s*[)\]]?\s*@/.test(labels)||
    /(?:[가-힣]{2,10}\s*(?:시간|시각)|\b[a-z]+\s+time\b)/i.test(labels);
}
function proposed(text,received,at){
  text=normalizedClock(text);
  const ds=text.match(dates)||[],masked=text.replace(dates,' # ');
  const clock=masked;
  const ts=[...clock.matchAll(times)];
  if(!ds.length&&!ts.length&&!/(?:기한|예정일|마감|다음\s*주|[일월화수목금토]요일|\d{1,2}\/\d{1,2}|\b(?:due|next week|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\s+\d|\bdue\b|\bnext week\b)/i.test(text))return;
  const rest=clock.replace(times,' @ ').replace(/\bKST\b/gi,'')
    .replace(/(?:\(\s*|\[\s*)[일월화수목금토](?:요일)?\s*[)\]]/g,'');
  if(zoneUnclear(rest))return ambiguous;
  const days=ds.map(d=>calendar(d.replace(/\s+/g,' ').replace(/ *월/g,'월').replace(/ *일/g,'일'),seoul(received)+'T12:00:00'));
  const now=seoul(at);
  const open=/#[ \t]*(?:이후|부터(?!\s*(?:#|\d{1,2}\s*일))|[~～–—](?!\s*(?:#|\d))|onward)|\bafter\s*#/i.test(rest);
  if(open)return ambiguous;
  if(ds.length!==1){
    if(days.length&&days.every(d=>dayValid(d)&&d<now))return;
    return ambiguous;
  }
  const [day]=days;
  if(!dayValid(day))return ambiguous;
  // In a range such as “12월 15일~18일”, only the start has a
  // month. A past start does not imply that the whole range is past.
  const range=/#\s*(?:[~～–—,-]|이나|와|부터|에서|또는|혹은|or\b|to\b)\s*(\d{1,2})(?:\s*일|(?=\s|$))/i.exec(rest);
  if(range){
    const last=day.slice(0,8)+range[1].padStart(2,'0');
    if(dayValid(last)&&last>=day&&last<seoul(at))return;
    return ambiguous;
  }
  if(/\d{1,2}\s*일/.test(rest))return ambiguous;
  if(day<seoul(at))return;
  // A duration or unfamiliar word can look like a half-hour. A full
  // noun can follow the hour. Never discard an unresolved half-hour.
  const suffix=/@\s*반([가-힣]*)(?=\s|[^가-힣]|$)/.exec(rest);
  if(suffix?.[1]==='일'&&!/@\s*반일\s+(?:미팅|회의|일정|휴가|근무|교육|연수|행사|세미나|워크숍)/.test(rest))return {...ambiguous,day};
  if(suffix&&!/^(?:드시|(?:영|납|도체|입|일|인분|응|이중)(?:이|을|를|에|과|은|는|도|만|의|으로|까지|부터)?)$/.test(suffix[1]))return {...ambiguous,day};
  if(ts.length>1||unclear.test(rest)||/[#@][ \t]*(?:~|-(?=\s*(?:#|@|\d)))|\d\s*(?:일|시|분|월|년)|\d:\d|\b(?:am|pm)\b|\bto\s+\d/i.test(rest))return ambiguous;
  const [t]=ts;
  let time='';
  if(t){
    let hour=Number(t[2]||t[8]),minute=Number(t[3]||t[4]||(t[5]?30:0));
    const mer=(t[1]||t[6]||t[7]||'').toLowerCase();
    if(hour>23||minute>59||t[1]&&t[6]||mer&&(hour<1||hour>12))return ambiguous;
    if(mer)hour=hour%12+(['pm','오후'].includes(mer)?12:0);
    else if(hour>=1&&hour<=12&&(!t[3]||t[2].length<2))return {...ambiguous,day};
    time=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
    if(epoch(day,time)<=at)return;
  }
  return {day,time,reason:time?'원문 날짜와 시각을 서울 기준으로 확인해 주세요.':'원문 날짜를 확인하고 필요한 시각을 선택해 주세요.'};
}
function extract(m,at){
  if(m.folder!=='inbox'||!m.thread||m.missingContext||m.bulk||m.autoReply||m.uncertainHtml||
    m.files?.review||trial(m.subject)||typeof m.original!=='string'||m.original.length>20000)return;
  let body=m.original.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu,'')
    .split(/(?:^|\n)\s*(?:>|--(?:\s|$)|-{2,}|On .{1,280} wrote:|.{1,180}님이 작성\s*:|From:|보낸 사람\s*:|Sent from |Best regards|Regards,)/i)[0]
    .replace(/(?:https?:\/\/|www\.)\S+/gi,' ').trim();
  // Thanks can be a greeting. Treat it as a closing only after a
  // substantive request, or before a recognizable signature block.
  const closing=/(?:^|\n)\s*감사합니다[.!]?\s*\n/.exec(body);
  if(closing){
    const before=body.slice(0,closing.index);
    const tail=body.slice(closing.index+closing[0].length);
    if(types.some(([,p])=>p.test(before))&&before.match(dates)||
        /^[^\n]{1,48}(?:드림|올림|배상)\s*(?:\n|$)/.test(tail))body=before;
  }
  // Keep all dates and actions in the original text. A conditional
  // request to contact the organizer is not itself a cancellation.
  body=normalizedClock(body);
  const conditional=/(?:참석(?:이|하시기)?\s*)?(?:어려우시(?:다)?면|(?:어려우[실신]|어려울|어려운|불가하[실신]|힘드[실신]|못하시는)\s*(?:경우|때)(?:에는|엔|에)?|불가하시면|못하시면)(?![가-힣])((?:[^\n.!?。]|\.(?=\d))*)/g;
  // Distinguish a request to change arrangements if needed from an
  // announcement of a change. Preserve explicit cancellation statements.
  const forDecision=s=>s
    .replace(conditional,(_,tail)=>tail.replace(/(?:변경|취소)(?!\s*(?:(?:이|가|을|를)\s*)?(?:합|했|되|됐|해[요드]|한|하겠|하였|하기로|할\s*예정|입니|됨|확정|완료))(?=[^.!?。\n]*(?:부탁|가능|위해|연락|회신|말씀|알려|통지|문의|요청|주세|주시|주십))/g,''))
    .replace(/\bif you (?:cannot|can['’]t|are unable to) attend\b([^.!?\n]*)/gi,(all,tail)=>
      /(?:let (?:me|us) know|notify|reply)/i.test(tail)?tail.replace(/\b(?:reschedule|cancel)\b/gi,''):all)
    .replace(/완료(?=\s*(?:(?:해|하여)\s*(?:주(?:세요|시(?:기|길|면|고|지요|죠|어요)|십시오|실|셔야|셔요|길|면|기)|줘(?:요)?(?![가-힣])|달라|부탁|바랍니다)|하(?:시[기길]|세요|십시오|실|셔야)|부탁|요청|바랍니다))/g,'');
  if(!body||/(?:광고|홍보|수신\s*거부|취소|무효|철회|거절|보류|변경|연기|미(?:루|뤄|뤘|룹|룰|룬|룸)|미정|불필요|불가|(?<![가-힣])안\s*(?:됩|해|하|될|되|돼|갈|감|가)|어렵|어려|힘들|힘듭|곤란|참석\s*불|못(?:\s*(?:했|합|하|해|가|갈|갑|드|할|참석))|않|아닙|없(?:습니다|어요|음|다|는)|필요\s*없|아니|지났|완료|종료|마감되었|받았|제출했|결제했|입금했|지난\s*주|어제|unsubscribe|\b(?:not|no|never|can['’]t|cannot|unable|won['’]t|unavailable|decline|failed|cancel\w*|reschedul\w*|postpon\w*|paid|submitted|received|completed|expired|yesterday|declined)\b)/i.test(forDecision(m.subject||'')+'\n'+forDecision(body)))return;
  const kinds=types.filter(([,pattern])=>pattern.test(body));
  if(!kinds.length)return;
  const when=proposed(body,Date.parse(m.date),at);
  if(!when)return;
  // Cross-sentence dates may refer to an unrelated delivery or earlier
  // request. Never attach them or one shared date to several actions.
  const parts=body.split(/[!?。;]|\.(?=\s|$)|\n/).map(t=>t.trim()).filter(Boolean);
  const field=/^\s*[-*•]?\s*(?:일시|일자|시각|마감|기한|날짜|시간|date|time|when|deadline)\s*[:：]/i;
  const clockField=/^\s*[-*•]?\s*(?:(?:회의|미팅|제출|결제|meeting|submission|payment)\s*)?(?:시각|시간|time)\s*[:：]/i;
  return kinds.map(([kind,pattern])=>{
    const linked=parts.some((s,i)=>(pattern.test(s)||field.test(s)&&i>0&&pattern.test(parts[i-1]))&&s.match(dates)&&
      (!when.time||s.replace(dates,' # ').match(times)||
        clockField.test(parts[i+1]||'')&&parts[i+1].match(times)&&!/배송|출고|납품|shipping|delivery/i.test(parts[i+1]))&&!/배송|납품일|출고|주문일|결제\s*(?:방법|수단)|\b(?:shipping|delivery|payment method)\b/i.test(s));
    return {kind,...(linked&&kinds.length===1?when:ambiguous)};
  });
}
function active(s,at){
  return (s.mailEvents||[]).filter(e=>epoch(e.day,'')>=epoch(seoul(at),'')-30*dayMs);
}
function capture(s,groups,at){
  s.mailEvents=active(s,at);
  s.mailProposals=[];
  if(!full(s))return;
  const byMail=new Map(),latest=new Map();
  for(const group of groups)for(const m of group.items){
    const ref=reference(m),t=Date.parse(m.date),key=m.provider+':'+m.thread;
    if(!ref||byMail.has(ref))continue;
    byMail.set(ref,m);
    // The weekly report already discounts a later outgoing signature.
    // Consider only the newest inbound request it actually selected.
    if(m.folder!=='inbox'||!Number.isFinite(t))continue;
    const prev=latest.get(key);
    if(!prev||t>prev.t)latest.set(key,{t,ref});
    else if(t===prev.t)prev.ref='';
  }
  for(const item of s.report.items){
    const ref=reference(item),m=byMail.get(ref);
    if(!m||!Number.isFinite(Date.parse(m.date))||Date.parse(m.date)>at||
        latest.get(m.provider+':'+m.thread)?.ref!==ref)continue;
    for(const p of extract(m,at)||[])s.mailProposals.push({...p,id:randomUUID(),mailId:item.id,ref,reportAt:s.report.at});
  }
}
function current(s,at){
  if(!full(s))return [];
  const items=new Map(s.report.items.map(i=>[i.id,i]));
  const registered=new Set(active(s,at).map(e=>e.ref+e.kind));
  const done=new Set(s.work.filter(t=>t.done).map(t=>t.id));
  return (s.mailProposals||[]).filter(p=>{
    const i=items.get(p.mailId);
    if(!i||p.reportAt!==s.report.at||reference(i)!==p.ref||trial(i.subject)||i.attachmentReview||
       i.status==='판단 보류'||i.status==='처리'||i.correction&&i.correction!=='auto'||registered.has(p.ref+p.kind)||
       i.links?.length&&i.links.every(t=>done.has(t.id)))return false;
    return !p.day||p.day>=seoul(at)&&(!p.time||epoch(p.day,p.time)>at);
  });
}
function view(s,at){
  const links=new Map((s.report?.items||[]).map(i=>[reference(i),i.id]));
  return {zone,proposals:current(s,at).map(({ref,reportAt,...p})=>p),
    events:active(s,at).map(({id,ref,kind,day,time,subject})=>({id,kind,day,time,subject,
      ...(links.has(ref)?{mailId:links.get(ref)}:{})})).sort((a,b)=>epoch(a.day,a.time)-epoch(b.day,b.time))};
}
function register(s,{id,day,time},at){
  const p=current(s,at).find(x=>x.id===id);
  if(!p)throw fail('MAIL_CHANGED');
  if(!dayValid(day)||day<seoul(at)||typeof time!=='string'||(!time&&p.kind==='meeting')||
      time&&(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||epoch(day,time)<=at))throw fail('VALUE');
  const list=active(s,at);
  if(list.length>=500)throw fail('MAIL_LIMIT');
  if(time&&list.some(e=>e.time&&Math.abs(epoch(day,time)-epoch(e.day,e.time))<1800000))throw fail('VALUE');
  const item=s.report.items.find(i=>i.id===p.mailId);
  s.mailEvents=[...list,{id:randomUUID(),ref:p.ref,kind:p.kind,day,time,subject:String(item.subject||'제목 없음').slice(0,320)}];
}
function cancel(s,id,at){
  const list=active(s,at);
  if(!list.some(e=>e.id===id))throw fail('MAIL_CHANGED');
  s.mailEvents=list.filter(e=>e.id!==id);
}
function reminders(s,at){
  let count=0;
  for(const event of active(s,at)){
    if(event.day===seoul(at)&&!event.reminded){event.reminded=true;count++;}
  }
  return count;
}
module.exports={capture,view,register,cancel,reminders};
