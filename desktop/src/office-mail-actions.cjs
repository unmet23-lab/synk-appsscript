'use strict';

// 외부 모델·링크·첨부 파일을 사용하지 않는다. 보고서에는 분류와 정해진 설명만 돌려준다.
const reply='답장 필요',direct='직접 처리',optional='회신 선택',urgent='긴급';
function authored(text){
  // 줄에 표시된 인용과 과거 대화에 적힌 요청은 빼되 인용 사이에 쓴 말은 남긴다.
  const clean=text.normalize('NFKC').replace(/\r\n?/g,'\n').split('\n');
  const lines=[];
  for(const line of clean){
    const s=line.trim();
    if(/^>/.test(s))continue;
    if(/^(?:-{2,}\s*(?:Original Message|Forwarded message|원본 메시지|전달된 메시지)|On .{1,280} wrote:|.{1,180}님이 작성\s*:|From:\s+.*@|보낸 사람\s*:\s*.*@)/i.test(s))break;
    lines.push(s.replace(/(?:https?:\/\/|www\.)\S+/gi,' ').replace(/\s+/g,' '));
  }
  return lines.join('\n').trim();
}

// 수신 거부에 쓰는 회신인지 해당 절의 앞뒤에서 확인한다. 같은 문장의 거래 요청은 남긴다.
function stripOptOut(line){
  // 수신 거부 링크의 질문만 지운다. 같은 줄 앞뒤에 있는 업무 질문은 남긴다.
  const cleaned=line.replace(/\bstop (?:these|receiving these) e-?mails\s*[?？]|(?:이런|이러한|이)\s*(?:이메일|메일)(?:을|를)?\s*(?:더\s*이상\s*)?받고\s*싶지\s*않으세요\s*[?？]/gi,'. ');
  return cleaned.replace(/\b(?:please\s+)?(?:reply|respond|let (?:us|me) know)\b/gi,(verb,index)=>{
    const before=cleaned.slice(Math.max(0,index-150),index);
    const after=cleaned.slice(index+verb.length,index+verb.length+150);
    const purpose=/\b(?:to (?:opt[ -]out|unsubscribe|stop receiving)|(?:if you (?:would |do )?(?:prefer |like |want )?(?:not to (?:receive|hear)|to stop receiving|are not interested|(?:to )?unsubscribe|(?:to )?opt[ -]out)))[^.!?;]{0,65}$/i;
    const replyCode=/^\s+(?:(?:with|saying)\s+)?["'“‘]?(?:stop|unsubscribe|opt[ -]out|no(?!\s+later\b))\b/i;
    const end=/^\s+(?:to this (?:e-?mail|message)\s+)?(?:to (?:unsubscribe|opt[ -]out|stop)|if you (?:would like|want) (?:me|us) to stop|if you (?:want|would like) to (?:opt[ -]out|unsubscribe))\b/i;
    if(replyCode.test(after)||end.test(after)||purpose.test(before))return ' ';
    return verb;
  });
}

function requestClauses(text){
  // 같은 문장 안의 조건부 요청과 상대가 이어서 할 일은 각각 판정한다.
  const clauses=text.split(/(?<=주시면|주신다면|주시고|주십시오|주세요|부탁드리며|바라며)\s*|(?<=[.!?。;,])(?=\s|[가-힣A-Za-z])\s*/u);
  return clauses.map(part=>{
    const thanks=/주(?:셔서|신\s*(?:점|것|데|부분|덕분에)|심에|시어|셨기에|셨으니|신 바)[^.!?,\n]{0,18}(?:감사|고맙|고마)/u.test(part);
    const promise=/(?:드리겠습니다|드릴게요|하겠습니다|할게요|드렸습니다|드릴 예정|드리려고 합니다|드리고자 합니다)(?=\s|[.!?,]|$)/u.test(part);
    const request=/(?:주세|주시면|주실|주신다면|주시고|주십시오|주시기|주길|주셔야|줘|부탁|바랍|해\s*달|요청드립니다|[?？])/.test(part);
    // 모호하면 남긴다. 요청과 약속 사이의 구간을 통째로 자르지 않는다.
    if((promise||thanks)&&!request)return '';
    return part;
  }).join(' ').trim()
    .replace(/\b(?:(?:if|when|unless|because|since|as)\s+)?(?:you|we|i|they|customers?|recipients?)\s+(?:do not|don['’]t)\s+(?:reply|respond|send)\b/gi,' ');
}

const {calendar}=require('./solio-chief-mail.cjs');
function decide(row,at){
  const t=authored(row.original||'');
  const lines=t.split('\n').filter(l=>!/^(?:홈페이지|website|web|사이트)\s*[:：]/i.test(l));
  const requests=lines.map(l=>stripOptOut(l)
    .replace(/\b(?:(?:and\s+)?(?:please\s+)?(?:do\s+)?(?:let (?:me|us) know|contact (?:me|us)|reply)\s+)?if you have any questions\b/gi,' ')
    .replace(/\bif you(?:'re| are) not (?:the right (?:person|contact)|interested)|\b(?:if you )?(?:would rather not hear|rather I don['’]t)\b/gi,' '));
  const subject=row.subject||'';
  const asks=requests.map(requestClauses).join('\n');
  const content=requestClauses(stripOptOut(subject))+'\n'+asks;
  const sentences=content.split(/[.!?。\n]/u);
  const all=content.replace(/\s+/g,' ');
  const notice=/구독.{0,18}(?:끝나|종료|만료)|usage policy|약관.{0,10}(?:변경|업데이트)|개인정보.{0,15}변경|개인 정보 보호 설정|login link|로그인.{0,20}링크|verification code|인증\s*코드/i.test(all);
  const security=/보안 알림|새로 로그인|새로운 로그인|새 기기.{0,15}로그인|new sign[- ]in|security alert|unrecognized login/i.test(all);
  const admin=/admin console|관리자? 콘솔|관리 콘솔/i.test(all)&&/action advised|권장|정책을 설정|설정을 검토|review and configure/i.test(all);
  const publish=/approval queue|before approving|승인.{0,22}보완|등록.{0,18}보완|반려.{0,30}수정|missing details|승인.{0,20}추가 정보/i.test(all);
  const queue=/editorial queue|심사.{0,8}(?:대기|접수)|nothing else you need to send|추가.{0,15}보내실 필요/i.test(all);
  const pitch=/upvotes?|고객 유치|상품 소개|list (?:your|on)|\blisting\b[^.!?\n]{0,65}\bis free\b|listing fee|free to post|free (?:submission|listing)|reply stop|(?:invite|invitation).{0,65}list|discount|save \$|do.?follow|backlink|seo\b|search angles|competitor[s ]|newsletter|광고|홍보 제안|뉴스레터/i.test(subject+' '+t);
  const coverage=/editorial write.up|(?:cover|feature|article|interview).{0,65}(?:article|interested|like me|write.up)|put something together on this|기사.{0,18}(?:제안|작성|소개|다루|게재)|취재|인터뷰.{0,12}(?:제안|의향|가능)/i.test(all);
  const contact=/right (?:person|contact) to (?:talk|speak)|are you the right person|담당자.{0,10}(?:맞|연결)/i.test(t);
  const invite=/would you be interested in joining|등록.{0,15}(?:초대|관심 있으)/i.test(t);
  const noMail=/\b(?:do not|don['’]t) (?:reply|respond|send.{0,80}(?:by e-?mail|over e-?mail|via e-?mail|updates|details))\b|no (?:reply|response) (?:is )?(?:needed|required)|(?:답장|회신)(?:은|을|이)?\s*(?:불가|불필요|하지\s*(?:마|말|않으셔도)|할 필요.{0,4}없)|(?:메일|이메일)[^.!?]{0,25}(?:보내지\s*(?:마|말)|받지 않(?:습니다|아요)|접수 불가)/i.test(all);
  const noTask=/no (?:further )?action (?:is )?(?:necessary|required|needed)|별도.{0,18}조치.{0,10}없|취해야 할 조치.{0,10}없|필요한 조치가 없/i.test(all);
  const portalWord=/대시보드|사이트|관리 페이지|관리자 화면|웹페이지|앱에서|신청 페이지|포털|홈페이지|시스템에서|양식|콘솔|(?:아래|다음) 링크|웹사이트|누리집|서비스 화면|portal\b|dashboard|management page|website|online form|in your account|via (?:the )?(?:link|form)/i;
  const workWord=/(?:제출|업로드|등록|보완|변경|수정|동의|입력|갱신|승인|확인|서명|설정|신청|결제|인증|완료|작성|처리|접수|활성화|다운로드|누르|눌러)[^.!?。]{0,22}(?:세요|바랍니다|요청|부탁|필요|해 주|해야|주시|마감|하십시오|해요)|(?:please|must|need to|required to|action required|kindly).{0,75}\b(?:upload|manage|log in|sign in|sign|fill|complete|submit|update|verify|approve|review|pay|visit|open|register|use|add|change|renew)\b|(?:upload|submit|update|complete|sign)\b.{0,60}\b(?:before|by|in the portal|via|on the website)\b/i;
  const portal=sentences.some(sentence=>portalWord.test(sentence)&&workWord.test(sentence));
  const doWork=workWord.test(all);
  const combined=/(?:제출|업로드|등록|전자서명|서명|날인|신청|갱신|결제|입금|승인|수정|보완|변경|신청|입력|완료|작업)(?:을|를)?\s*(?:완료\s*)?(?:하신\s*(?:뒤|후)|한\s*(?:뒤|후)|후|해\s*주시고|하시고|하고)[^.!?。]{0,48}(?:회신|답변|답장|알려|연락|보내|전달)[^.!?。]{0,15}(?:부탁|바라|요청|주세|주실|주시|주길|주기|줄래|줘|해요|하세요|해야|바랍|필요|[?？])/i.test(all);
  const task=combined||/(?:제출|업로드|입금|납부|결제|전자서명|서명|날인|등록|갱신|승인|신청|방문|인증)(?:을|를|부터)?\s*(?:한 뒤|후|완료 후|하신 후|해 주시고|하고|하시고|하신 뒤|해 주시길|해주시기|을)?\s*(?:해\s*주|해\s*줘|부탁|하세요|바랍니다|해주세요|필요|해\s*야|마감|하셔야|결과|회신|답장|확인 메일)|(?:please|must|need to|kindly|could you|can you)\s+(?:upload|submit|pay|renew|sign|approve|log in|register|verify your|fill (?:out|in)|complete (?:the |your )?(?:form|verification))/i.test(all);
  const demand=/(?:견적|납기|재고|견본|계약서|발주|배송|제작|예약|비용|주문|견적서).{0,36}(?:문의|주실|부탁|주세요|주시|바랍니다|[?？]|가능|얼마)|(?:can|would|could) you.{0,60}(?:quote|price|delivery|order|ship|available|quotation)|(?:send|provide|need|request).{0,35}(?:quote|quotation|invoice|estimate|pricing|availability|delivery date)|(?:확인|가능|될|맞을|드릴|있을)까요[?？]?/i.test(all);
  const explicit=/(?:답장|회신|답변)(?:을|으로)?\s*(?:부탁|바랍니다|요청|주세|해\s*(?:주|줘)|해\s*달|주실|주시|필요|바라|해요)|(?:메일|이메일)로.{0,24}(?:부탁|(?:보내|알려|연락|전달)(?:해)?\s*(?:주세|주시|주실|줘|부탁|요청|바랍))|(?:please|kindly|can you|could you|would you|must)\s+(?:also\s+)?(?:reply|respond|e-?mail|let me know|send (?:me|us))\b|(?:and|then)\s+(?:reply|respond|email us)|reply (?:by|with|to confirm)|let (?:us|me) know (?:if|when|whether|your|once)|(?:and|then) (?:please )?let (?:us|me) know|(?:완료|처리).{0,18}알려\s*(?:주세|주실|주시|줘|부탁|바랍)|signature.{0,65}(?:cut off|missing)|서명만.{0,24}(?:왔|보여|도착)/i.test(all);
  const ask=/[?？]|보내\s*(?:주|줘)|알려\s*(?:주|줘)|공유해\s*(?:주|줘)|연락\s*(?:주|부탁)|(?:요청|문의)드립니다|please (?:send|share|provide|confirm|advise)|\b(?:could|can|would) you\b/i.test(asks);
  const urgentWord=/긴급|시급|즉시|\burgent\b|\basap\b/i.test(all);
  const time=/(?<![가-힣])(?:오늘|금일).{0,28}(?:까지|마감)|by (?:today|end of day)|due today/i.test(all);
  const datePattern=/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}\b|(?<!\d)20\d{2}[-./]\d{1,2}[-./]\d{1,2}(?!\d)|(?<!\d)(?:20\d{2}\s*년\s*)?\d{1,2}월\s*\d{1,2}일/gi;
  // 제목의 행사일이나 지난 회의 날짜보다 '까지', 'before' 등과 직접 연결된 날짜를 고른다.
  const dates=[...all.matchAll(datePattern)];
  const markedDates=dates.filter(m=>
    /^\s*(?:(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일)\s*)?(?:까지|마감|기한)/.test(all.slice(m.index+m[0].length,m.index+m[0].length+24))||
    !/^\s*(?:부터|에서|[~–—-])/.test(all.slice(m.index+m[0].length,m.index+m[0].length+12))&&
    /(?:\b(?:by|before|deadline|due)|마감(?:일)?|기한)\s*[:：]?\s*$/i.test(all.slice(Math.max(0,m.index-24),m.index)));
  const marked=markedDates[0];
  const due=/(?:까지|마감|기한|deadline|before|on or before|due by|action advised)/i.test(all);
  // 상대 날짜는 보고 시점이 아닌 수신일 기준이다. 임의의 본문 대신 날짜·시각 꼴만 표시한다.
  const dueTimes=[...all.matchAll(/((?<![가-힣])(?:오늘|금일|당일|내일|모레)|\d{1,2}월\s*\d{1,2}일|20\d{2}[-./]\d{1,2}[-./]\d{1,2})(?:\s*(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일))?\s*((?:오전|오후)?\s*(?:[01]?\d|2[0-3])(?:시(?:\s*[0-5]?\d분| 반)?|:[0-5]\d))\s*(?:까지|마감|기한)/g)];
  const dueTime=dueTimes[0];
  const stamp=new Date(row.date);
  const relative=dueTime?.[1]||'';
  const when=relative&&!/\d/.test(relative)?(stamp.getMonth()+1)+'월 '+stamp.getDate()+'일 수신 기준 '+relative:relative;
  // 분리된 상담 시간과 제출일을 합치지 않는다. 연결 근거가 없으면 메일의 날짜만 표시한다.
  const clockOnly=/((?:오전|오후)?\s*(?:[01]?\d|2[0-3])(?:시(?:\s*[0-5]?\d분| 반)?|:[0-5]\d))\s*(?:까지|마감|기한)/.exec(all);
  const date=marked||(!dueTime&&!clockOnly&&due?dates[0]:null);
  const dateFirst=date&&(!dueTime||date.index<dueTime.index);
  const deadline=dateFirst?'메일에 적힌 날짜 '+date[0]:dueTime?when+' '+dueTime[2].trim():clockOnly?clockOnly[1].trim():
    due&&/(?<![가-힣])(?:오늘|금일)|due today|by today/i.test(all)?'수신 당일':'';
  // 날짜 소개 문구는 그대로 두되 알림은 마감과 직접 연결되는 달력 날짜만 사용한다.
  const candidates=markedDates.map(m=>m[0]);
  for(const match of dueTimes){
    const koreanYear=/(20\d\d)\s*년\s*$/.exec(all.slice(Math.max(0,match.index-20),match.index));
    candidates.push(koreanYear?koreanYear[0]+match[1]:match[1]);
  }
  for(const m of all.matchAll(/(?<![가-힣])(오늘|금일|내일|모레)\s*(?:까지|마감|기한)|\b(?:due(?: by)?|by|before)\s+(today|tomorrow)\b/gi))candidates.push(m[1]||m[2]);
  if(!candidates.length&&admin&&/action advised/i.test(all)&&dates.length===1)candidates.push(dates[0][0]);
  const unique=new Set(candidates.map(d=>calendar(d,row.date)));
  const dueDay=unique.size===1?[...unique][0]:'';
  const result=(status,summary,reason,extra=[])=>{
    const tags=[status,...extra];
    if([reply,direct].includes(status)&&(urgentWord||time&&new Date(at).toDateString()===new Date(row.date).toDateString()))tags.unshift(urgent);
    return {status:tags[0],tags:tags.slice(1),summary,reason,deadline,dueDay};
  };
  const withReply=(explicit||combined)&&!noMail?[reply]:[];
  if(publish&&(portalWord.test(all)||noMail)&&!queue)return result(direct,'등록 정보를 보완해 재심사를 받으세요.','등록 관리 화면에서 누락된 항목을 확인하세요.'+(noMail?' 이메일로 제출하지 않도록 안내했습니다.':''),withReply);
  if(admin&&!noTask)return result(direct,'조직의 설정을 검토하세요.','관리 콘솔에서 정책 적용 여부를 결정해야 합니다.',withReply);
  if(security&&!demand)return result(direct,'본인의 로그인인지 확인하세요.','본인이 아니라면 계정 활동을 확인하세요. 알림 메일에 답장할 필요는 없습니다.');
  if(!noTask&&!queue&&(portal||task||noMail&&doWork)&&(!pitch||demand||noMail||admin||due||combined||portal&&/(?:서명|입금|납부|제출|업로드|승인|날인|계약|upload|submit|sign the|approve)/i.test(all)))
    return result(direct,portal?'안내된 화면에서 요청 사항을 처리하세요.':'메일에 적힌 업무를 직접 처리하세요.',
      withReply.length?'처리 후 요청한 회신도 보내세요.':noMail?'이메일 회신을 받지 않는 요청입니다.':'제출, 승인, 서명 등 실행할 내용을 원문에서 확인하세요.',withReply);
  // 홍보나 보안 관련 단어가 있어도 별도의 구체적인 질문이나 요청은 먼저 남긴다.
  const requested=/(?:보내|알려|공유해|전달해|답장|답변|회신|확인|연락)\s*(?:해\s*)?(?:주세|주실|주시|주길|주기|줄래|줘|부탁|바랍니다|요청)|(?:확인|검토|문의|요청)드립니다|(?:할|될|있을|나요|세요|인지|실|지요)(?:까요)?[?？]|(?:please|could you|can you|would you|kindly)\s+(?:also\s+)?(?:send|provide|share|confirm|advise|tell|check|help|reply|respond|e-?mail|let (?:us|me) know)\b/i.test(all);
  const trade=demand&&/(?:견적|납기|재고|견본|계약서|발주|배송|제작|예약|비용|주문|\b(?:quote|invoice|quotation|order|delivery)\b)/i.test(all);
  if(!noMail&&!queue&&(trade||(!coverage&&!contact&&!invite&&(demand||requested||!pitch&&explicit))))return result(reply,'거래 조건이나 요청에 답변이 필요합니다.','요청한 조건과 가능 여부를 확인해 답장하세요.');
  if(!noMail&&!queue&&(coverage||contact||invite))return result(optional,
    coverage?'기사 또는 인터뷰 제안입니다.':contact?'담당자 확인을 요청했습니다.':'제품 등록 초대입니다.',
    coverage?'관심이 있다면 주제와 유료 여부를 먼저 물어보세요.':'관심이 있을 때만 회신하세요.');
  if(queue)return result('참고','등록 심사 접수 안내입니다.','추가 자료 요청이 있는지 확인하고 심사 결과를 기다리세요.');
  if(pitch&&!demand&&!/please (?:reply|respond) (?:to confirm|by)|회신\s*부탁/i.test(t))
    return result('참고','홍보 또는 서비스 이용 제안입니다.','관심이 없으면 회신하지 않아도 됩니다.');
  if(notice||noTask)return result('참고','계정이나 서비스 변경 안내입니다.','회신이 필요한 업무 요청을 찾지 못했습니다.');
  if(!noMail&&(explicit||ask))return result(reply,'질문 또는 회신 요청을 확인했습니다.','내용을 검토해 답장하세요.');
  return result(noMail?'참고':'확인','받은 메일의 내용을 확인하세요.',noMail?'이메일 회신은 필요하지 않습니다.':'답장이나 별도 작업이 필요한지 명확하지 않습니다.');
}

const has=(it,s)=>it.status===s||it.tags.includes(s);
function assessed(thread,at,{evidence,authoredText,awaitsResponse,categoryOf,incomplete}){
  const failed=thread.some(m=>typeof m.original!=='string'||m.missingContext||!m.thread);
  const incoming=thread.filter(m=>m.folder==='inbox'&&typeof m.original==='string').map(row=>({row,...decide(row,at)}));
  const out=thread.filter(m=>m.folder==='sent'&&m.original).map(m=>{
    const msg={...m,snippet:m.original};
    const text=authoredText({...msg,snippet:authored(m.original)})
      .split(/(?:^|\n)[ \t]*(?:(?:(?:best|kind|warm|warmest)\s+)?regards\b|sincerely\b|best wishes\b|best\s*[,!]|(?:[가-힣]{2,4}\s+)?(?:드림|배상|올림)(?=[\s,.!]|$)|(?:confidentiality|privacy|legal)\s+(?:notice|disclaimer)\b|this (?:e-?mail|message) (?:and any attachments )?(?:is|may contain) (?:confidential|intended)|본\s*(?:메일|이메일|전자우편).{0,45}(?:기밀|비밀|수신인|수신자|무단))/i,1)[0].trim();
    // 긴 발신에도 서명 앞에서 실제 답변을 확인해야 한다.
    let confidence='signature';
    if(!m.autoReply&&!m.uncertainHtml){
      // 중간을 잘라 서명의 뒷부분을 독립된 회신으로 오인하지 않는다.
      confidence=evidence({...msg,snippet:text.slice(0,3800)});
    }
    return {m,text,confidence};
  });
  const last=out.find(s=>s.confidence==='body');
  const laterThan=(a,b)=>Date.parse(a.date)>Date.parse(b.date);
  const open=incoming.filter(i=>!last||!laterThan(last.m,i.row));
  const pending=open.find(i=>has(i,direct)&&has(i,urgent))||open.find(i=>has(i,direct));
  const action=pending||incoming.find(i=>has(i,direct)&&has(i,urgent))||incoming.find(i=>has(i,direct));
  const needed=open.find(i=>has(i,reply)&&has(i,urgent))||open.find(i=>has(i,reply));
  const choice=open.find(i=>has(i,optional));
  // 이미 한 번 답한 대화의 과거 작업은 별도 표시하되 이후 수신 내용을 가리지 않는다.
  const selected=needed||pending||choice||open[0]||action;
  const row=selected?.row||last?.m||thread[0];
  const tied=thread.some(m=>m.folder!==row.folder&&Date.parse(m.date)===Date.parse(row.date));
  let status=selected?.status,tags=selected?.tags.slice()||[],reason=selected?.reason,summary=selected?.summary;
  let deadline=selected?.deadline||'';
  if(action){
    if(selected!==action){
      if(!tags.includes(direct)&&status!==direct)tags.push(direct);
      if(has(action,urgent)&&status!==urgent&&!tags.includes(urgent))tags.push(urgent);
      reason+=' 같은 대화에서 직접 처리할 일도 확인하세요.';
      deadline=deadline||action.deadline;
    }else if(last&&laterThan(last.m,action.row)){
      // 답장을 보냈더라도 급한 직접 작업은 남는다.
      tags=tags.filter(t=>t!==reply);
      reason='이후 발신이 있습니다. 별도 작업까지 마쳤는지 확인하세요.';
    }
  }
  if(!selected){
    if(!last){
      status='판단 보류';summary='유효한 답변을 확인할 수 없습니다.';reason='서명이나 자동 발신만 있거나 내용이 불명확합니다.';
    }else if(awaitsResponse(row.subject+' '+last.text,last.text)){
      status='회신 대기';summary='답장을 요청한 메일을 보냈습니다.';reason='조회 기간에 이후 답장이 보이지 않습니다.';
    }else if(incoming.length){
      status='확인';summary='받은 메일 뒤에 직접 보낸 내용이 있습니다.';reason='답변이 요청 사항을 모두 다루었는지 확인하세요.';
    }else{
      status='참고';summary='보낸 메일입니다.';reason='추가로 요청한 회신을 찾지 못했습니다.';
    }
  }else if(out.some(s=>laterThan(s.m,row)&&s.confidence!=='body')){
    reason+=' 이후 자동 발신이나 불명확한 답장은 처리로 보지 않았습니다.';
  }
  if(row.original===''&&!tags.length&&status==='확인'){
    summary='텍스트 본문이 없는 메일입니다.';reason='첨부 파일이나 이미지가 있는지 직접 확인하세요.';
  }
  if(thread.some(m=>m.uncertainHtml&&(m.folder==='inbox'||!m.autoReply))){
    if(!tags.includes('확인')&&status!=='확인')tags.push('확인');
    reason+=' 서식에 따라 보이는 글이 다를 수 있으니 원문을 확인하세요.';
  }
  if(failed||tied||incomplete){
    tags=[...new Set([status,...tags].filter(s=>[urgent,reply,optional,direct].includes(s)))];
    status='판단 보류';
    reason=tied?'수신과 발신 시각이 같아 순서를 확인해야 합니다.':'모든 메일을 확인할 수 없어 원문 대조가 필요합니다.';
    if(!selected)summary='답변 여부를 확인할 수 없습니다.';
  }
  // 한 대화에 요청이 여러 개면 각각 실제로 받은 원문에 연결한다.
  const tasks=[];
  for(const i of incoming){
    if(has(i,direct))tasks.push({row:i.row,kind:direct,due:i.dueDay||'',label:i.deadline});
    if(has(i,reply)&&open.includes(i))tasks.push({row:i.row,kind:reply,due:i.dueDay||'',label:i.deadline,pending:failed||tied||incomplete});
  }
  return {row,tasks,info:{status,tags,summary,reason,deadline,category:categoryOf(row.subject+' '+(row.original||''))}};
}
module.exports={assessed};
