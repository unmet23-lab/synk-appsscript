'use strict';

// Only local classification results enter the report. Never quote extracted files.
const progress=require('./office-mail-progress.cjs');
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
  const timing=content.replace(/[^\S\n]+/g,' ');
  const dates=[...timing.matchAll(datePattern)];
  // 적용 일정과 실제 조치 기한이 한 안내에 섞일 수 있다. 날짜 바로 앞뒤의 동사만 본다.
  const around=m=>[timing.slice(Math.max(0,m.index-96),m.index),timing.slice(m.index+m[0].length,m.index+m[0].length+108)];
  const availability=m=>{
    const [left,right]=around(m);
    // 날짜 한쪽에 '요청'이 있고 다른 쪽에 새 일정이 이어지면 요청이 우선이다.
    if(/(?:마감(?:일)?|기한|deadline|검토|회신|action (?:advised|required)|please (?:review|reply|submit|start))\s*(?:(?:on or )?(?:by|before))?\s*[:：]?\s*$/i.test(left))return false;
    // 날짜 앞 서술에서만 자동 줄바꿈을 일반 공백으로 읽는다. 요청문과 다음 줄의 일정은 합치지 않는다.
    const schedule=left.replace(/\s+/g,' ').trimEnd().replace(/ (?:on or )?(?:before|by)$/i,'').replace(/[:：]$/,'').trimEnd();
    // 'your availability'처럼 상대의 가능한 일시를 묻는 말은 제공 일정이 아니다.
    if(/\b(?:general|service) availability$/i.test(schedule))return true;
    if(/\b(?:will (?:be (?:available|enabled|launched)|roll out|start|launch)|becomes? available)$/i.test(schedule))return true;
    if(/\b(?:services?|controls?|settings?|updates?|features?|rollouts?|migrations?|changes?) (?:(?:is|are) available|rolls? out|starts?|launch(?:es)?)$/i.test(schedule))return true;
    // 범용 명사 '서비스 제공 계약서'는 일정 라벨이 아니다. 다른 줄의 명사와도 연결하지 않는다.
    const tail=right.replace(/^[ \t]*(?:(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일)[ \t]*)?(?:까지[ \t]*)?[:：;,–—-]?[ \t]*/,'');
    return /^(?:(?:admin |new )?(?:controls?|features?|settings?|services?) +(?:(?:will be|becomes?|is|are) +)?(?:available|enabled|launched)\b|(?:rollout|migration|service) (?:starts?|begins?)\b)/i.test(tail)||
      /^(?:관리자[ \t]*)?(?:기능|서비스)[ \t]*(?:제공|시작)(?:됩니다|합니다|예정)?[ \t]*(?=$|[.!?。\n])/u.test(tail);
  };
  const markedDates=dates.filter(m=>!availability(m)).filter(m=>
    /^\s*(?:(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일)\s*)?(?:까지|마감|기한)/.test(timing.slice(m.index+m[0].length,m.index+m[0].length+24))||
    !/^\s*(?:부터|에서|[~–—-])/.test(timing.slice(m.index+m[0].length,m.index+m[0].length+12))&&
    /(?:\b(?:by|before|deadline|due)|마감(?:일)?|기한)\s*[:：]?\s*$/i.test(timing.slice(Math.max(0,m.index-24),m.index)));
  const marked=markedDates[0];
  const due=/(?:까지|마감|기한|deadline|before|on or before|due by|action advised)/i.test(timing);
  // 상대 날짜는 보고 시점이 아닌 수신일 기준이다. 임의의 본문 대신 날짜·시각 꼴만 표시한다.
  const dueTimes=[...timing.matchAll(/((?<![가-힣])(?:오늘|금일|당일|내일|모레)|\d{1,2}월\s*\d{1,2}일|20\d{2}[-./]\d{1,2}[-./]\d{1,2})(?:\s*(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일))?\s*((?:오전|오후)?\s*(?:[01]?\d|2[0-3])(?:시(?:\s*[0-5]?\d분| 반)?|:[0-5]\d))\s*(?:까지|마감|기한)/g)];
  const dueTime=dueTimes[0];
  const stamp=new Date(row.date);
  const relative=dueTime?.[1]||'';
  const when=relative&&!/\d/.test(relative)?(stamp.getMonth()+1)+'월 '+stamp.getDate()+'일 수신 기준 '+relative:relative;
  // 분리된 상담 시간과 제출일을 합치지 않는다. 연결 근거가 없으면 메일의 날짜만 표시한다.
  const clockOnly=/((?:오전|오후)?\s*(?:[01]?\d|2[0-3])(?:시(?:\s*[0-5]?\d분| 반)?|:[0-5]\d))\s*(?:까지|마감|기한)/.exec(timing);
  const date=marked||(!dueTime&&!clockOnly&&due?dates.find(m=>!availability(m)):null);
  const dateFirst=date&&(!dueTime||date.index<dueTime.index);
  const deadline=dateFirst?'메일에 적힌 날짜 '+date[0]:dueTime?when+' '+dueTime[2].trim():clockOnly?clockOnly[1].trim():
    due&&/(?<![가-힣])(?:오늘|금일)|due today|by today/i.test(timing)?'수신 당일':'';
  // 날짜 소개 문구는 그대로 두되 알림은 마감과 직접 연결되는 달력 날짜만 사용한다.
  // before는 그 날이 시작되기 전까지다. on or before와 by는 그 날도 포함한다.
  function dayFor(value,exclusive,right){
    const afterDay=right.replace(/^\s*(?:\([월화수목금토일](?:요일)?\)|[월화수목금토일]요일)\s*/,'');
    if(!exclusive||/^\s*(?:,\s*)?(?:(?:at|by|오전|오후)\s*)?(?:\d{1,2}(?:[:.]\d\d|\s*(?:[ap]\.?m|시))|noon|midnight)/i.test(afterDay))return value;
    const day=calendar(value,row.date);
    return day?new Date(Date.parse(day)-86400000).toISOString().slice(0,10):'';
  }
  const candidates=markedDates.map(m=>{
    const [left,right]=around(m);
    return dayFor(m[0],/\bbefore\s*[:：]?\s*$/i.test(left)&&!/\bon or before\s*[:：]?\s*$/i.test(left),right);
  });
  for(const match of dueTimes){
    if(availability(match))continue;
    const koreanYear=/(20\d\d)\s*년\s*$/.exec(timing.slice(Math.max(0,match.index-20),match.index));
    candidates.push(koreanYear?koreanYear[0]+match[1]:match[1]);
  }
  for(const m of timing.matchAll(/(?<![가-힣])(오늘|금일|내일|모레)\s*(?:까지|마감|기한)|\b(due(?: by)?|by|on or before|before)\s+(today|tomorrow)\b/gi)){
    candidates.push(dayFor(m[1]||m[3],/^before$/i.test(m[2]),around(m)[1]));
  }
  if(!candidates.length&&admin&&/action advised/i.test(timing)&&dates.length===1&&!availability(dates[0]))candidates.push(dates[0][0]);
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

// 문장 본문을 보관하거나 지시로 실행하지 않는다. 확인된 대화의 주제와 빠진 조건만 문안에 반영한다.
const proposal=/협업|제휴|협찬|공동\s*(?:기획|제작)|\b(?:collaborat(?:e|ion)|partnership|sponsorship|joint project)\b/i;
const estimate=/견적|단가|납품가|\b(?:quotes?|quotation|estimate|pricing|price quote)\b/i;
const marketing=/구독\s*취소|수신\s*거부|뉴스레터|^\s*\(광고\)|\b(?:unsubscribe|opt out|reply stop|newsletter|backlinks?)\b/i;
const automated=m=>m.autoReply||/(?:^|[<\s])(?:do.?not.?reply|no.?reply|mailer-daemon|notifications?)@/i.test(m.from||'');
const partner=(row)=>String((row.folder==='sent'?row.to:row.from)||'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,190);
function template(row,kind,topic,thread){
  const body=authored(row.original);
  const korean=/[가-힣]/.test(body||row.subject);
  const language=(ko,en)=>korean?ko:en;
  if(kind==='후속 연락')return language(
    '안녕하세요. 앞서 말씀드린 '+(topic==='견적 문의'?'견적':'제안')+' 건을 검토하셨는지 궁금합니다. 추가로 필요한 자료나 조정이 필요한 부분이 있으면 알려주세요. 감사합니다.',
    'Hello, I wanted to follow up on the '+(topic==='견적 문의'?'quote':'proposal')+' we discussed. Have you had a chance to review it? Please let me know if you need more details or any changes.');
  const inbound=thread.filter(m=>m.folder==='inbox'&&!automated(m)&&m.original&&Date.parse(m.date)<=Date.parse(row.date));
  const history=inbound.map(m=>authored(m.original)).join('\n');
  const intro=inbound.length>1?language('추가로 알려주신 내용까지 확인했습니다.','Thank you for the additional details.'):language('문의해 주셔서 감사합니다.','Thank you for getting in touch.');
  let next;
  if(topic==='견적 문의'){
    const qty=/\d[\d,.]*\s*(?:개|장|명|부|대|세트|매|건|pcs?|units?|pieces?)|수량|quantity/i.test(history);
    const date=/납기|마감|일정|까지|[0-9]월|20\d\d[-./]|delivery|deadline|by\s+\w+/i.test(history);
    next=!qty&&!date?language('견적 검토를 위해 희망 수량과 일정을 알려주실 수 있을까요?','Could you share your target quantity and timeline for the quote?')
      :!date?language('견적을 검토하겠습니다. 희망 일정이 있으시면 알려주세요.','Do you have a preferred timeline for this quote?')
      :language('말씀하신 조건으로 비용과 일정이 가능한지 확인한 뒤 안내드리겠습니다.','I will check the pricing and feasibility against the requirements you shared and get back to you.');
  }else if(topic==='협업 제안'){
    next=language('협업 제안을 검토해 보겠습니다. 말씀하신 내용 외에 역할이나 일정에 관해 참고할 점이 있다면 함께 알려주세요.','I will review the collaboration proposal. Please share any additional constraints on roles or timing.');
  }else if(/납기|일정|예약|가능한\s*시간|schedule|availability|delivery/i.test(body)){
    next=language('요청하신 일정이 가능한지 확인해서 답변드리겠습니다.','I will check availability for your requested timing and get back to you.');
  }else if(/자료|파일|문서|document|file/i.test(body)){
    next=language('요청하신 자료와 공유 가능한 범위를 확인해 회신드리겠습니다.','I will check which of the requested materials we can share and get back to you.');
  }else next=language('말씀하신 내용을 확인한 뒤 다시 답변드리겠습니다.','I will look into your request and get back to you.');
  return language('안녕하세요.\n','Hello,\n')+intro+'\n'+next;
}
function assistance(row,thread,kind){
  if(automated(row)||row.uncertainHtml||!row.original)return {};
  const text=(row.subject||'')+'\n'+authored(row.original);
  const chase=kind==='후속 연락';
  const receivedOffer=!chase&&(
    dispatch(authored(row.original))||
    /(?:견적(?:서)?|단가표)\s*(?:송부|첨부|전달|제출|발송|안내)(?:드립니다|합니다)?\s*[.!]?$|(?:quotation|quote|price list)\s+(?:attached|enclosed)\s*$/i.test(row.subject||'')
  );
  // 협업은 상대의 제안서를 받은 경우에도 검토 대상이다. 공급사의 견적은 판매 기회로 만들지 않는다.
  const sales=marketing.test(text)?'':proposal.test(text)?'협업 제안':estimate.test(text)&&!receivedOffer?'견적 문의':'';
  const client=partner(row);
  const suggestion=kind===reply||chase||kind===optional&&sales?template(row,kind,sales,thread):'';
  return {...(suggestion?{suggestion}:{}),...(sales||chase?{sales,client}:{}),...(chase?{chase:true}:{})};
}

// 방향은 발신 메시지의 실제 전달 구절로 정한다. '도면을 첨부하니 견적 부탁'은 견적 발송이 아니다.
function* documents(text){
  for(const match of text.matchAll(/견적(?:서)?|단가(?:표)?|제안서|\b(?:quotation|quote|proposal|estimate|price list)\b/gi)){
    const before=text.slice(Math.max(0,match.index-100),match.index).split(/[;.!?。,，\n]/u).pop().trimEnd();
    const after=text.slice(match.index+match[0].length,match.index+match[0].length+96);
    // 요청 양식은 견적서와 별개의 문서다. 같은 문장의 다음 문서까지 버리지는 않는다.
    if(/^\s*(?:을|를|의)?\s*(?:요청|문의|의뢰|신청|부탁|자료|양식|관련|requests?\b|inquir(?:y|ies)\b|form\b)/i.test(after))continue;
    yield {name:match[0],before,after};
  }
}
function koreanDelivery(before,after){
  if(/(?:첨부된|첨부한|동봉한|보내드린|전달드린|송부드린|첨부해\s*드린|첨부\s*파일의)$/.test(before))return true;
  const action=after.replace(/^(?:을|를|도|는)?\s*(?:(?:다시|함께|아래에|파일로)\s*)?/,'');
  // 전달 사실이 있는 문형만 사용한다. 요청, 질문과 향후 계획만 있으면 보류한다.
  if(/^(?:첨부|송부|전달|발송|공유)\s*(?:$|[.!\n])/.test(action))return true;
  const verb=action.replace(/^(?:첨부|송부|전달|발송|공유)\s*(?:하여|해서|해)\s*(?=보내|보냅|드)/,'');
  return /^(?:(?:첨부|송부|전달|발송|공유)\s*(?:합니다|하였(?:습니다|으니)|했(?:습니다|어요|으니)|하오니|하니|해요|함)|(?:(?:첨부|송부|전달|발송|공유|보내)\s*)?(?:드립니다|드렸(?:습니다|어요|으니)|드리니|드리오니)|보냅니다|보내(?:요|었습니다|놨습니다))(?=$|[\s.,!。，])/u.test(verb);
}
function dispatch(text){
  for(const {name,before,after} of documents(text)){
    if(/[가-힣]/.test(name)){
      if(koreanDelivery(before,after))return true;
      continue;
    }
    // Only a verb next to the document can establish delivery. 'Attached a drawing, please provide a quote' is a request.
    const prior=before.replace(/(?:\b(?:the|a|an|your|my|our|this|updated|final|revised|requested|new|latest|detailed)\s*)+$/i,'').trimEnd();
    if(/\b(?:could|can|would|will) you\b|\b(?:please|kindly) (?:send|provide|attach|share|submit|forward)\b|\b(?:request for|thank you for|thanks for|received)\b/i.test(before))continue;
    if(/\b(?:attached (?:is|are)|here (?:is|are)|here['’]s|enclosed (?:is|are)|attached|enclosed|attaching|sending|sharing|sent|please find)$/i.test(prior)
      ||/\b(?:please (?:find|see|review) (?:the )?|(?:i|we) (?:have )?)attached(?: (?:the|our|your|revised|requested|updated))*$/i.test(before)
      ||/^\s*(?:(?:is|was|has been)\s+)?(?:attached|enclosed|for your review)\b/i.test(after))return true;
  }
  return false;
}
function outboundTopic(m,text){
  if(!text||marketing.test(text))return false;
  if(dispatch(text))return true;
  // 제목에서만 견적이 확인되는 경우에도 어떤 자료인지 명시되지 않은 첨부는 보류한다.
  return [...documents(m.subject||'')].some(d=>/^(?:견적서|제안서|proposal|quotation)$/i.test(d.name))
    && /^(?:첨부드립니다|송부드립니다|please find (?:it )?attached)[.!]?\s*$/i.test(text.trim());
}
const has=(it,s)=>it.status===s||it.tags.includes(s);
function withFiles(row,at){
  const base=decide(row,at);
  if(!row.files?.texts?.length)return base;
  if(marketing.test(row.subject+' '+row.original)){
    row.files.review=row.files.total;
    return base;
  }
  const parts=row.files.texts.map(original=>decide({...row,subject:'',original},at));
  const all=[base,...parts];
  const due=[...new Set(all.map(p=>p.dueDay).filter(Boolean))];
  const actions=[direct,reply].filter(k=>all.some(p=>has(p,k)));
  const dates=[...new Set(all.map(p=>p.deadline).filter(Boolean))];
  const conflict=due.length>1||dates.length>1&&(due.length!==1||all.some(p=>p.deadline&&!p.dueDay));
  if(conflict)row.files.review=row.files.total;
  const date=conflict?{deadline:dates.slice(0,2).join(' / '),dueDay:''}:
    {deadline:dates[0]||'',dueDay:due[0]||''};
  if(!actions.length)return {...base,...date};
  const labels=[...(all.some(p=>has(p,urgent))?[urgent]:[]),...actions];
  const fromFile=parts.some(p=>has(p,reply)||has(p,direct)||p.dueDay);
  return {...base,...date,status:labels[0],tags:labels.slice(1),
    ...(fromFile?{reason:conflict?'본문과 첨부의 기한을 대조하세요.':'첨부에서 요청이나 기한을 확인했습니다.',
      summary:actions[0]===direct?'첨부와 함께 직접 처리할 일을 확인하세요.':'첨부 내용을 확인하고 답장하세요.'}:{})};
}
// Match an actual reply to one original. A later message in a merged thread
// is insufficient. No text, address or header is copied into the proof.
function resolved(thread,incoming,out,at){
  const found=[];
  const sender=require('./office-mail-insights.cjs').sender;
  if(thread.some(m=>m.uncertainHtml||m.files?.review))return found;
  const recent=thread[0];
  if(!recent?.parentRef||recent.bulk||automated(recent)||!recent.original||
    !progress.reference(recent)||thread.some(m=>m!==recent&&m.date===recent.date))return found;
  const targets=thread.filter(m=>m.messageRef===recent.parentRef);
  if(targets.length!==1)return found;
  const src=targets[0];
  const intent=incoming.find(i=>i.row===src);
  if(!intent||!src.aligned||src.bulk||automated(src)||!sender(src)||
    !src.original||!progress.reference(src)||Date.parse(recent.date)<=Date.parse(src.date)||
    Date.parse(recent.date)>at||marketing.test(src.subject+' '+src.original))return found;
  const sent=recent.folder==='sent';
  const last=sent&&out.find(o=>o.m===recent);
  if(sent?(!recent.singleTo||last?.confidence!=='body'||sender({...src,from:recent.to})!==sender(src)):
    (!recent.aligned||sender(recent)!==sender(src)))return found;
  const body=(sent?last.text:authored(recent.original)).trim();
  if(!body||body.length>220||marketing.test(body)||/[?？]|아직|보류|불가|예정|취소|오류|실패|안\s*됐|못했|다시|추가|부탁|바랍|필요|하지만|않|미완|대기|검토|진행\s*중|확인\s*중|준비\s*중|나중|보낼|드릴|미정|조건|않|해야|문의(?!하신)|요청드립니다|가능할|지연|어렵|힘듭|곤란|안\s*되|지\s*못|보내겠|이후|다가|할\s*수|예상|\b(?:no|not|cannot|can't|pending|will|wait|later|failed|please|but|except|need)\b/i.test(body))return found;
  const closed=/^(?:(?:요청하신|해당|관련)\s*)?(?:(?:자료|서류|계약서|신청서|양식|파일|요청|문제|건)(?:을|를|은|는|이|가)?\s*)?(?:제출|등록|서명|업로드|입금|납부|처리|해결|완료)(?:을|를)?\s*(?:까지\s*)?(?:완료)?(?:했습니다|하였습니다|됐습니다|되었습니다|마쳤습니다|완료)[.!。 ]*$|^(?:(?:the |your )?(?:issue|request|task|form|document|payment) (?:has been |was |is )?|i(?: have|'ve)? )?(?:resolved|completed|submitted|uploaded|signed|paid)(?: the (?:form|document|invoice))?[.! ]*$/i.test(body);
  const answered=sent&&/^(?:(?:(?:요청하신|문의하신)\s*)?(?:(?:자료|파일|도면|서류|계약서|견적서|사진|내용|답변)(?:을|를|은|는)?\s*)?(?:보내드렸습니다|공유했습니다|전달했습니다|보냈습니다|송부했습니다|올렸습니다)|(?:일정|예약|회의)(?:을|를)?\s*확정했습니다|(?:I|We) (?:have )?(?:sent|attached|shared|confirmed) (?:the |your )?(?:quote|file|document|contract|date|meeting|schedule|price|invoice)|The (?:price|cost) is (?:USD |\$)?[\d,.]+(?: USD)?)[.!。 ]*$/i.test(body);
  const mark=kind=>found.push({row:src,kind,at:recent.date,proof:progress.reference(recent),sent});
  if(has(intent,reply)&&(answered||closed))mark(reply);
  if(has(intent,direct)&&closed)mark(direct);
  return found;
}

function assessed(thread,at,{evidence,authoredText,awaitsResponse,categoryOf,incomplete,classify}){
  const failed=thread.some(m=>typeof m.original!=='string'||m.missingContext||!m.thread);
  const incoming=thread.filter(m=>m.folder==='inbox'&&typeof m.original==='string').map(row=>{
    const correction=classify?.(row)||'auto';
    return {row,correction,...progress.adjust(withFiles(row,at),correction)};
  });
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
  const uncertain=failed||tied||incomplete;
  const closed=[];
  let help={};
  for(const i of incoming){
    const src=i.row, fresh=open.includes(i);
    const add=(kind,extra)=>{
      const hint=fresh&&!uncertain?assistance(src,thread,kind):{};
      if(src===row)help={...help,...hint};
      tasks.push({row:src,kind,due:i.dueDay||'',label:i.deadline,urgent:has(i,urgent),...extra,...hint});
    };
    if(has(i,direct))add(direct);
    if(has(i,reply)&&fresh)add(reply,{pending:uncertain});
    if(fresh&&!uncertain&&(has(i,optional)||has(i,'확인'))&&!has(i,reply)&&!has(i,direct)){
      const hint=assistance(src,thread,optional);
      if(hint.sales){if(src===row)help=hint;tasks.push({row:src,kind:'영업 검토',due:'',...hint});}
    }
    // 회신 확인은 영업용 추천만 철회한다. 직접 해야 하는 일은 사용자가 완료한다.
    if(!fresh&&!uncertain)closed.push({row:src,kind:reply},{row:src,kind:'영업 검토'});
  }
  for(const s of out){
    if(s.confidence!=='body'||!outboundTopic(s.m,s.text))continue;
    if(s!==last || incoming.some(i=>!automated(i.row)&&laterThan(i.row,s.m))){
      if(!uncertain)closed.push({row:s.m,kind:'후속 연락'});
      continue;
    }
    if(uncertain||out.some(o=>o!==s&&o.confidence!=='signature'&&Date.parse(o.m.date)>=Date.parse(s.m.date)))continue;
    if(at-Date.parse(s.m.date)<3*86400000)continue;
    const hint=assistance(s.m,thread,'후속 연락');
    if(!hint.chase)continue;
    if(!hint.sales)hint.sales='협업 제안';
    if(row===s.m)help=hint;
    tasks.push({row:s.m,kind:'후속 연락',due:'',...hint});
  }
  const incomingRequest=incoming.some(i=>i.correction!=='note'&&!automated(i.row)&&!marketing.test(i.row.subject+' '+i.row.original)&&
    (has(i,reply)||!!assistance(i.row,thread,optional).sales));
  const pendingQuote=!!last&&!uncertain&&outboundTopic(last.m,last.text)&&
    /견적|\b(?:quotation|quote|estimate)\b/i.test(last.m.subject+' '+last.text)&&
    !incoming.some(i=>!automated(i.row)&&laterThan(i.row,last.m));
  const correction=selected&&!uncertain&&progress.reference(row)?selected.correction:undefined;
  const review=thread.some(m=>m.files?.review);
  if(review)reason+=' 첨부 내용을 직접 확인해 주세요.';
  const solved=uncertain?[]:resolved(thread,incoming,out,at);
  const eligible=correction&&row.aligned&&!row.bulk&&!automated(row)&&!row.uncertainHtml&&!review&&
    !marketing.test(row.subject+' '+row.original)&&!row.replyTo;
  return {row,tasks,closed,solved,eligible,incomingRequest,pendingQuote,info:{status,tags,summary,reason,deadline,
    ...(correction?{correction}:{}),...(review?{attachmentReview:true}:{}),category:categoryOf(row.subject+' '+(row.original||'')),...help}};
}
module.exports={assessed};
