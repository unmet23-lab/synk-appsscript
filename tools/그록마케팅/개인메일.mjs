// PC 개인 비서 전용. Gmail 원문과 대조 키는 이 프로세스에서만 쓰고 고정 분류의 건수만 반환한다.
import {계정묶음} from '../자동화서버/메일연결.mjs';
import {원본주소,본문뽑기,병렬실행} from '../자동화서버/bin/메일훑기.mjs';
import {DAY} from './선별.mjs';

const need=ok=>{if(!ok)throw Error('메일 대조 미완료');};
const address=s=>원본주소(s).toLowerCase();
const emailList=s=>[...s.replace(/"(?:[^"\\]|\\.)*"/g,'').matchAll(/(?:^|,)\s*([^,]+)/g)].map(x=>address(x[1])).filter(Boolean);
const topic=s=>s.normalize('NFKC').toLowerCase().replace(/^(?:(?:re|답장|회신)\s*:\s*)+/i,'').replace(/\s+/g,'');
const ids=s=>s.match(/<[^<>\s]+>/g)||[];
const automated=m=>/^(?:auto-replied|auto-generated)/i.test(m.auto)||/^(?:automatic reply|out of office|부재중|자동\s*응답)/i.test(m.subject);
const forward=s=>/^(fw|fwd|전달)\s*:/i.test(s);
const bulk=m=>m.list||/^(bulk|list|junk)$/i.test(m.precedence)||m.labels.includes('CATEGORY_PROMOTIONS');
const robot=m=>/no[._-]?reply|do[._-]?not[._-]?reply|notifications?@/i.test(m.from);
function fresh(text){
  const lines=text.split(/\r?\n/),body=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(/^>/.test(line))continue;
    if(/^(?:[- ]+Original Message[- ]+|보낸 사람:|From:)/i.test(line))break;
    if(/^(?:On .{1,300} wrote:|.{1,120}님이 작성:)/i.test(line)){
      if(!/^\s*>/.test(lines.slice(i+1).find(s=>s.trim())||''))break;
      continue;
    }
    body.push(line);
  }
  return body.join('\n').trim();
}

function message(raw,account){
  const h=raw.payload?.headers===undefined?[]:raw.payload.headers;
  if(raw.labelIds===undefined)raw.labelIds=[];
  need(Array.isArray(h)&&Array.isArray(raw.labelIds)&&raw.threadId&&Number.isSafeInteger(+raw.internalDate)&&+raw.internalDate>0);
  const get=name=>h.filter(x=>x.name.toLowerCase()===name).map(x=>x.value).join(', ').trim();
  const from=address(get('from')),reply=emailList(get('reply-to'));
  const to=['to','cc','bcc'].flatMap(k=>emailList(get(k))).filter(Boolean);
  return {at:+raw.internalDate,thread:account+':'+raw.threadId,mid:ids(get('message-id'))[0],
    subject:get('subject'),from,target:get('reply-to')?(reply.length===1?reply[0]:''):from,to,labels:raw.labelIds,
    direct:ids(get('in-reply-to')),refs:ids(get('references')),auto:get('auto-submitted'),
    list:get('list-unsubscribe')||get('list-id'),precedence:get('precedence'),text:raw.snippet||''};
}

// 메일에서 누가 누구에게 무엇을 요청했는지 확인한다. 안내문에 인용된 지난 질문은 제외한다.
function classify(m){
  const text=fresh(m.text),s=m.subject+' '+text;
  if(forward(m.subject)||/^(?:감사합니다|확인했습니다|잘 받았습니다|thanks|thank you)[.!\s]*$/i.test(text))return null;
  if(m.internal&&/시험|테스트|\btest\b/i.test(s))return null;
  if(/^(?:delivery status notification \(failure\)|undelivered mail returned|메일 전송 실패|메일 배달 실패)/i.test(m.subject))return '반송';
  if(/(unusual sign.in|suspicious (?:sign.in|activity)|비정상적인 로그인|의심스러운 (?:로그인|활동)|계정이 (?:도용|잠겼))/.test(s.toLowerCase()))return '보안';
  if(/결제(?:가|에)?\s*(?:실패|거절)|payment (?:failed|declined)|couldn.t process your payment/i.test(s))return '결제';
  if(/^(?:\[ALERT\b|양식 .+새로운 응답|New response to)|\[SYNK 사전예약\]/i.test(m.subject))return null;
  const passive=/(?:회신|답장)\s*(?:하실\s*)?(?:불필요|필요\s*없|하지\s*않으셔도|하지\s*마)|no (?:reply|response|action) (?:is )?(?:required|needed)|do not reply/i;
  if(/(?:서류|신청서|계약서|증빙).{0,40}(?:제출|보완|서명).{0,22}(?:바랍니다|요청|필요|주세요|주시면|주시기|하십시오)|please (?:sign|submit|upload) (?:your|the|this) (?:document|contract|application)/i.test(s))return '서류';
  if(passive.test(text)||/발신\s*전용|회신되지 않/.test(text))return null;
  const conditional=/(?:어려우|불참|취소|변경|수정|문의사항|이상이 있).{0,25}(?:경우|시면|시에는).{0,55}(?:답장|회신|연락)|(?:only|please) (?:reply|respond) if\b/i;
  const attendanceNotice=/(?:참석|참가|수강|출석)/.test(s)&&/(?:어려우|불참|불가|취소)/.test(text)&&conditional.test(text);
  const body=text.split(/(?<=[.!?。？！])\s+|\r?\n/)
    .filter(line=>!conditional.test(line)&&!(attendanceNotice&&/필요.{0,85}연락.{0,12}주시면.{0,90}(?:드립|드리|도와)/.test(line)))
    .map(line=>attendanceNotice?line.replace(/꼭\s*확인\s*(?:해\s*)?주세요/g,''):line).join('\n');
  if(bulk(m)||automated(m)||robot(m)||
    /unsubscribe|newsletter|수신거부|홍보해 드|saw your launch|book a demo|grow your|free trial|cold outreach|신규 모델 출시/i.test(s))return null;
  if(!body)return null;
  const request=/보내\s*(?:주세요|주시기|주실|주시면|주십시오)|(?:회신|답변|답장|연락|확인|검토|견적|참석 여부|일정|전달|안내|공유|발송|제출|보완|송부|알려)\s*(?:을|를|해|하여|해\s*주|해주시면|해주시기|해주시길|주시면|주실|해주실)?\s*(?:부탁|요청|주세요|바랍니다|가능|주십시오|주실|주시기|주시면|드려요)|(?:가능|되나요|될까요|하나요|있나요|있을까요|인지요|얼마|받을 수|싶습니다|궁금).{0,24}[?？]|(?:문의|의뢰)\s*드립니다|답장해\s*주세요|회신해\s*주세요|가능할까요|얼마인가요|please (?:reply|respond|confirm|review|send|share|provide)|(?:could|can|would) you (?:please )?(?:send|share|confirm|provide|tell|let|review|give)|(?:quote|pricing|availability|estimate|how much|available).{0,50}\?/i;
  // 기한 연장이나 접수 통지에서 '확인 바랍니다'만으로 별도 답장이 생기지 않는다.
  const notice=/(?:신청|예약|참석).{0,15}(?:접수|완료|확정)|기한을?.{0,25}연장해\s*드[리립렸]/.test(text);
  const actionable=notice?body.replace(/(?:준비물|일정|일시|접수\s*내역|안내\s*사항|장소)(?:을|를)?\s*확인\s*(?:부탁|바랍니다|주세요)/g,''):body;
  if(!request.test(actionable))return null;
  if(/견적|가격|비용|quote|pricing|how much/i.test(s))return '견적';
  if(/계약|contract/i.test(s))return '계약';
  if(/참가|참여/.test(s)&&/여부|희망/.test(s))return '참여';
  if(/일정|참석|미팅|meeting|availability/i.test(s))return '일정';
  return '회신';
}

function disposition(m,out,{byId,sameThread}){
  let unclear=false;
  for(const x of out){
    if(x.at<=m.at||!x.to.includes(m.target)||automated(x)||forward(x.subject))continue;
    const linked=x.direct.length?x.direct.includes(m.mid):x.refs.at(-1)===m.mid;
    // 같은 발신자가 같은 대화에 첨부 등을 보탠 뒤 그 메일에 답한 경우도 대조한다.
    const parent=byId.get(x.direct[0]||x.refs.at(-1));
    const continued=x.refs.includes(m.mid)&&parent&&sameThread(m,parent.thread)&&
      parent.at>m.at&&parent.at<x.at&&((parent.from===m.from&&parent.target===m.target)||
        (parent.labels.includes('SENT')&&parent.to.includes(m.target)));
    if(linked||continued||(!x.direct.length&&!x.refs.length&&sameThread(m,x.thread)&&topic(m.subject)&&topic(x.subject)===topic(m.subject)))return 'sent';
    if(x.refs.includes(m.mid)||sameThread(m,x.thread)||!x.direct.length&&topic(x.subject)===topic(m.subject))unclear=true;
  }
  return unclear?'unknown':'open';
}

export function summarize(messages,now,complete=true){
  const sent=[],incoming=[],counts={};
  let waiting=0,answered=0,uncertain=0;
  for(const m of messages){
    if(m.labels.includes('DRAFT')||m.labels.includes('SCHEDULED'))continue;
    if(m.labels.includes('SENT'))sent.push(m);
    else if(!m.labels.includes('SPAM')&&!m.labels.includes('TRASH'))incoming.push(m);
  }
  const sentIds=new Set(sent.filter(x=>x.mid).map(x=>x.mid));
  // 한 수신 원본이 여러 계정에 있으면 그 계정의 대화들을 연결한다. 같은 대화에서도 요청자는 나눈다.
  const byId=new Map(),parents=new Map(),groups=new Map();
  const root=k=>{
    while(parents.has(k))k=parents.get(k);
    return k;
  };
  const conversation=m=>JSON.stringify([m.thread,m.from,m.target]);
  for(const m of incoming.sort((a,b)=>a.at-b.at)){
    if(!m.mid||sentIds.has(m.mid))continue;
    const first=byId.get(m.mid);
    if(!first){byId.set(m.mid,m);continue;}
    if(first.from!==m.from||first.target!==m.target)continue;
    const a=root(conversation(first)),b=root(conversation(m));
    if(a!==b)parents.set(b,a);
  }
  for(const x of sent)if(x.mid&&!byId.has(x.mid))byId.set(x.mid,x);
  const links={byId,sameThread:(m,thread)=>root(conversation(m))===root(conversation({thread,from:m.from,target:m.target}))};
  for(const m of incoming){
    if(sentIds.has(m.mid))continue;
    const first=byId.get(m.mid);
    if(first&&first!==m&&first.from===m.from&&first.target===m.target)continue;
    if(!m.from&&!m.mid){uncertain++;continue;}
    const group=root(conversation(m)),kind=classify(m);
    if(!kind){
      if(/(?:요청|문의)(?:을|를)?\s*(?:철회|취소)|해결되었|no longer need|please disregard my/i.test(fresh(m.text)))groups.delete(group);
      continue;
    }
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push({m,kind});
  }
  for(const items of groups.values()){
    const {m,kind}=items.at(-1);
    if(!m.mid||!m.from||!m.target||!complete){uncertain++;continue;}
    const result=disposition(m,sent,links);
    if(result==='sent'){answered++;continue;}
    if(result==='unknown'){uncertain++;continue;}
    counts[kind]=(counts[kind]||0)+1;
    if(['반송','보안','결제','서류'].includes(kind))continue;
    // 재촉이 와도 기다린 기간은 마지막 회신 뒤 처음 남은 요청부터 센다.
    let since=m.at;
    for(let i=items.length-2;i>=0;i--){
      const prev=items[i];
      if(!prev.m.mid||['반송','보안','결제','서류'].includes(prev.kind)||disposition(prev.m,sent,links)!=='open')break;
      since=prev.m.at;
    }
    if(now-since>=DAY)waiting++;
  }
  return {counts,waiting24h:complete&&!uncertain?waiting:null,complete,answered,uncertain};
}

async function readAccount(a,client,since,fetcher,signal){
  const request=async (url,opts={})=>{
    for(let attempt=0;attempt<5;attempt++){
      signal.throwIfAborted();
      let r;
      try{
        r=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
      }catch(e){
        if(opts.method==='POST'||signal.aborted||attempt>=2||!(e instanceof TypeError||e.name==='TimeoutError'))throw e;
        continue;
      }
      if(r.ok)return r.json();
      const reason=(await r.json().catch(()=>null))?.error?.errors?.[0]?.reason;
      need(!signal.aborted&&(r.status===429||r.status>=500||['userRateLimitExceeded','rateLimitExceeded'].includes(reason))&&attempt<4);
      await new Promise(resolve=>setTimeout(resolve,3000*2**attempt));
    }
  };
  const grant=await request('https://oauth2.googleapis.com/token',{method:'POST',
    body:new URLSearchParams({client_id:client.id,client_secret:client.secret,refresh_token:a.refreshToken,grant_type:'refresh_token'})});
  need(typeof grant.access_token==='string'&&grant.access_token);
  let nextRead=0;
  const get=async(route,params)=>{
    const delay=Math.max(0,nextRead-Date.now());
    nextRead=Date.now()+delay+(params.format==='full'?850:300);
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    signal.throwIfAborted();
    return request('https://gmail.googleapis.com/gmail/v1/users/me/'+route+'?'+new URLSearchParams(params),
    {headers:{authorization:'Bearer '+grant.access_token}});
  };
  const profile=await get('profile',{fields:'emailAddress'});
  need(profile.emailAddress.toLowerCase()===a.email.toLowerCase());
  const found=new Map();
  for(const sent of [false,true]){
    let pageToken='';
    do{
      const page=await get('messages',{q:'after:'+Math.floor(since/1000)+(sent?' in:sent':' -in:sent -in:drafts -in:spam -in:trash'),
        ...(sent?{includeSpamTrash:'true'}:{}),maxResults:'500',...(pageToken?{pageToken}:{})});
      need(Array.isArray(page.messages)||(page.messages===undefined&&(page.resultSizeEstimate===0||page.nextPageToken)));
      for(const x of page.messages||[]){need(/^[a-f0-9]{1,40}$/i.test(x.id));found.set(x.id,sent);}
      need(found.size<=1500);
      const next=page.nextPageToken||'';
      need(!next||next!==pageToken);
      pageToken=next;
    }while(pageToken);
  }
  const headers=['From','Reply-To','To','Cc','Bcc','Message-ID','In-Reply-To','References','Subject','Precedence','List-ID','List-Unsubscribe','Auto-Submitted'];
  return 병렬실행([...found],3,async ([id,sent])=>{
    // 보낸 메일과 반복되는 서버 알림은 헤더만 본다. 자동 발신도 직접 처리할 요청이 있을 수 있다.
    const raw=await get('messages/'+id,[['format','metadata'],['fields','threadId,internalDate,labelIds,payload/headers,snippet'],
      ...headers.map(h=>['metadataHeaders',h])]);
    const m=message(raw,a.email);
    if(sent)need(m.labels.includes('SENT')&&raw.payload?.headers?.length);
    m.text=m.text.replace(/&#39;|&apos;/g,"'");
    if(!m.labels.some(l=>['SENT','DRAFT','SPAM','TRASH','SCHEDULED'].includes(l))&&
      !/^\[ALERT\b/i.test(m.subject)&&!forward(m.subject)&&
      (!bulk(m)||/보안|계정|결제|서명|계약|서류|security|payment|signature|sign[- ]?in|please sign|contract|invoice|document|submit|보완|신청서|실패|반송|제출/i.test(m.subject+' '+m.text))){
      const data=await get('messages/'+id,{format:'full',fields:'payload'});
      m.text=본문뽑기(data.payload,'')||m.text;
    }
    return m;
  });
}

// 조회 누락 시 다른 계정이나 전달받은 사본에서 답장했을 가능성을 배제할 수 없다.
export async function checkMail({accounts=계정묶음,fetcher=fetch,now=Date.now()}={}){
  try{
    const {accounts:boxes,client}=accounts();
    need(boxes.length&&client.id&&new Set(boxes.map(a=>a.email.toLowerCase())).size===boxes.length);
    // 건수 상한과 별도로 전체 조회 시간을 제한한다. 초과하면 미완료로 남긴다.
    const signal=AbortSignal.timeout(20*60*1000);
    const rows=await 병렬실행(boxes,3,async a=>{
      try{return await readAccount(a,client,now-7*DAY,fetcher,signal);}catch{return null;}
    });
    const complete=rows.length===boxes.length&&rows.every(Array.isArray);
    const own=new Set(boxes.map(a=>a.email.toLowerCase()));
    const messages=rows.filter(Array.isArray).flat();
    for(const m of messages)m.internal=own.has(m.from);
    const result=summarize(messages,now,complete);
    return {...result,accounts:rows.filter(Array.isArray).length,total:boxes.length};
  }catch{return summarize([],now,false);}
}
