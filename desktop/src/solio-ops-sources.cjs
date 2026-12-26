'use strict';
// Read only user-selected exports and the active Solio account's existing snapshots.
const {createHash}=require('node:crypto');
const {checkUrl}=require('./site-check.cjs');
const {createPageFetcher}=require('./office-page-fetch.cjs');
const {readMail}=require('./billing-assistant-mime.cjs');
const {inbox,mailProof,refused}=require('./solio-order-mail.cjs');
const {parseManualCandidate}=require('./billing-assistant-parser.cjs');
const {parseCardFile}=require('./card-statement-input.cjs');
const {currencyDigits}=require('./card-currency.cjs');
const {phoneRow,TOPIC_KEYS}=require('./solio-ops-shop-faq.cjs');
const {error}=require('./solio-ops-files.cjs');
const {readLink}=require('./solio-studio-confirm.cjs');
const {declines,nudgedOn}=require('./solio-ops-sales.cjs');
const {lines:hourLines,withLead}=require('./solio-shop-hours.cjs');
const hash=x=>createHash('sha256').update(x).digest('hex').slice(0,24);
const pad=n=>String(n).padStart(2,'0');
function localDay(d){
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
}

async function mobileSites(links,signal) {
  const fetcher=createPageFetcher({mobile:true});
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(9000)]);
  return Promise.all(links.map(async ({url,label})=>{
    try{
      const target=checkUrl(url);
      const r=await fetcher.read(target.href,{signal:timeout});
      const down=r.http===404||r.http===410;
      return {url,label,finalUrl:r.finalUrl,text:r.status==='ok'&&r.contentType.includes('html')?r.text.slice(0,524288):'',mobile:r.status==='ok'||down,status:r.status==='ok'?'ok':down?'down':'unknown'};
    } catch {return {url,label,status:'unknown'};}
  }));
}
// 휴대폰 통화 녹음을 이 PC에서 받아쓴 줄(solio-phone-calls.cjs). 손님 글 없이 주제 열쇠만 있다. 꼴이 다른 줄은 버리고 반복 질문 입력의 칸만 넘긴다
const CALL_MAX=1000; // 장부가 30일 동안 받아쓸 수 있는 900통보다 넉넉하게
function callRows(calls){
  if(!calls?.ok||!Array.isArray(calls.rows))return [];
  const rows=[],ids=new Set();
  for(const r of calls.rows){
    if(rows.length>=CALL_MAX)break;
    if(!r||typeof r!=='object'||typeof r.문의번호!=='string'||!/^call-[0-9a-f]{24}$/.test(r.문의번호)||ids.has(r.문의번호)||
      typeof r.고객!=='string'||!/^P[0-9a-f]{10}$/.test(r.고객)||r.건번호!==r.고객||typeof r.날짜!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.날짜)||
      r.방향!=='수신'||!Array.isArray(r.주제)||r.주제.some(k=>!TOPIC_KEYS.includes(k))||new Set(r.주제).size!==r.주제.length||(r.동의!==''&&r.동의!=='아니오'))continue;
    ids.add(r.문의번호);
    rows.push(phoneRow({문의번호:r.문의번호,건번호:r.건번호,고객:r.고객,날짜:r.날짜,방향:'수신',주제:[...r.주제],동의:r.동의}));
  }
  return rows;
}
function fromApp({plan,sites,estimate,calls,orderRules,hours},notices){
  const canon={};
  if(orderRules)canon.orderRules=withLead(orderRules,hours);
  if(plan?.ok){
    for(const section of ['identity','essence','audience','taste'])
      for(const [key,value] of Object.entries(plan.canon?.[section]||{}))
        if(typeof value==='string')canon[key]=value;
  }else notices.push('사업계획서 내용을 읽지 못했습니다.');
  // 가게 업무에 저장한 영업시간. 받을 수 있는 때를 재는 곳은 모두 이 줄을 먼저 본다
  delete canon.hours;
  if(hours)canon.hours=hourLines(hours);
  if(hours?.unavailable)notices.push('저장해 둔 영업시간을 읽지 못했습니다. 가게 업무의 자료 탭에서 「영업시간」을 다시 저장해 주세요.');
  const urls=(sites?.items||[]).filter(s=>!s.secretMasked&&!s.defaultSeed).map(s=>({
    label:s.label,url:s.url,status:s.result?.status==='ok'?'ok':s.result?.status==='error'?'down':'unknown'
  }));
  const cards=[],items=inbox(estimate);
  if(estimate?.ok){
    if(estimate.data?.watchStopped)notices.push(estimate.data.watchStopped);
    if(estimate.data?.closedAt)notices.push('견적 비서 창이 닫혀 있습니다. '+new Date(estimate.data.closedAt).toLocaleString('ko-KR')+'에 확인한 목록입니다. 새 메일 확인과 답장 준비는 창을 다시 열면 이어집니다.');
    for(const item of items){
      const t=item.t;
      item.cardId='inbox-'+hash(String(t.id));
      if(item.closed&&!['reply','promise','draft','review'].includes(t.status))continue;
      if(item.closed){
        cards.push({id:item.cardId,kind:'lead',title:'확인 대기 '+item.ref,detail:t.reason,blocked:true});
        continue;
      }
      if(item.paused&&!['reply','promise','draft','review'].includes(t.status))continue;
      if(item.paused||t.orderFields&&t.status==='reply'&&!item.allowed){
        cards.push({id:item.cardId,kind:'lead',title:'최신 원문 확인 '+item.ref,detail:'메일 확인이 끝난 뒤 답장과 처리 상태를 확인해 주세요.',blocked:true});
        continue;
      }
      if(t.orderAlert){
        const {copy}=require('./estimate-order-events.cjs');
        cards.push({id:item.cardId,kind:'lead',title:copy.attention+' '+item.ref,detail:t.reason,urgent:true,blocked:true});
        continue;
      }
      if(t.status==='review'&&(t.orderFields||t.tradeHeld)){
        cards.push({id:item.cardId,kind:'lead',title:'주문 원문 확인 '+item.ref,detail:t.reason,blocked:true});
        continue;
      }
      if(!['reply','promise','draft'].includes(t.status)||t.awaitingEvidence)continue;
      const stop=refused.test(t.evidence||t.request||'');
      if(stop||item.proof?.blocked)continue;
      const draft=t.status==='reply'&&t.replyDraft?String(t.replyDraft):'';
      const detail=[t.reason,t.request||t.evidence,'견적 비서에서 마지막으로 동기화한 메일입니다. 원문과 최근 회신을 확인해 주세요.'].filter(Boolean).join('\n');
      cards.push({id:'inbox-'+hash(String(t.id)),kind:'lead',title:String(t.subject||'답변할 문의').slice(0,150),detail,
        draft,label:'답장 자료 저장',outputs:[{name:'문의와 답장 준비.txt',bytes:detail+'\n\n'+draft}]});
    }
  }
  // 끝까지 읽은 메일함은 새 메일을 다시 확인하는 동안에도 다 읽은 것으로 본다. 훑을 때마다 자료가 바뀐 것으로 세지 않는다
  const boxes=(estimate?.ok&&!estimate.data?.closedAt?estimate.data?.boxes||[]:[]).map(b=>b.phase==='scanning'&&b.settled?{...b,phase:'complete'}:b);
  return {canon,hours:hours||null,sites:urls,cards,inbox:items,boxes,watch:estimate?.ok&&estimate.data?.watch,scope:estimate?.ok&&estimate.data?.scope||'',calls:callRows(calls)};
}
// 앞사람 글을 뺀, 그 사람이 쓴 말. 날짜를 읽지 못한 글은 가장 나중에 온 것으로 본다
const address=from=>(from.match(/<([^>]+)>/)?.[1]||from).toLowerCase();
const own=text=>text.split(/\n(?:>|On .*wrote:|.*Original Message.*|보낸 사람\s*:)/i)[0].trim(),LATE=8.64e15;
function addMail(ctx,notices,cards){
  const mail=[], ids=new Map(), customer=new Map(), twins=[], ways=new Map();
  for(const f of ctx.files.filter(f=>f.name.startsWith('메일/'))){
    const [,direction,job]=f.name.split('/');
    if(!/\.eml$/i.test(f.name)){notices.push(f.name+'은 이메일 원본(.eml)이 아닙니다.');continue;}
    const msg=readMail({raw:f.bytes});
    const invalid=!msg?.text||!Number.isFinite(Date.parse(msg.date));
    if(invalid)notices.push(f.name+'의 본문과 날짜를 확인해 주세요.');
    const headerId=invalid&&/^message-id:[ \t]*(<[^<>\s]{1,500}>)[ \t]*\r?$/im.exec(
      f.bytes.subarray(0,16384).toString('latin1').split(/\r?\n\r?\n/,1)[0])?.[1];
    const messageId=hash(msg?.messageId||headerId||f.bytes);
    const previous=ids.get(messageId);
    ways.set(messageId,(ways.get(messageId)||new Set()).add(direction));
    const raw=f.bytes.toString('latin1'),auto=/^(?:auto-submitted:\s*(?!no\s*$)\S|x-auto(?:reply|respond):)/im.test(raw);
    const unsafe=auto||/^(?:content-disposition:\s*attachment|content-type:\s*multipart\/mixed)/im.test(raw);
    const proof=direction==='수신'?mailProof({...msg,hasAttachments:unsafe}):null;
    const file={job,proof,valid:false,ambiguous:!!(invalid||msg.bulk),messageId};
    if(unsafe||invalid)(ctx.unsafeJobs??=new Set()).add(job);
    if(previous){
      if(!file.ambiguous&&!previous.file.ambiguous&&!unsafe&&!previous.unsafe&&previous.job===job&&previous.direction===direction&&
        (previous.f.bytes.equals(f.bytes)||proof?.exact&&previous.file.proof?.exact===proof.exact))continue;
      file.ambiguous=previous.file.ambiguous=true;
      (ctx.unsafeJobs??=new Set()).add(previous.job).add(job);
      notices.push('같은 메일 번호가 서로 다른 파일에 있어 원문을 확인해 주세요.');
    }
    if(proof)(ctx.fileMessages??=[]).push(file);
    if(previous)twins.push({msg,direction,job,auto,messageId});
    else ids.set(messageId,{f,file,msg,direction,job,unsafe,auto,messageId});
  }
  // 문의에 넣지 않는 메일(첨부, 깨진 글, 겹친 번호)도 누가 언제 썼는지는 대화에 남긴다. 견적에 온 답을 읽지 못하고도 답이 없다고 하지 않게 한다.
  // 자동 회신과 홍보 메일은 손님의 답이 아니다. 같은 메일이 두 편지함에 모두 있으면(나에게도 함께 보낸 견적) 쓴 사람의 주소로 누구 글인지 가린다.
  // 우리 주소(ours)는 보낸 편지함에만 있는 메일을 쓴 주소와, 견적 주소를 가장 먼저 적어 보낸 주소다. 손님도 그 견적 주소를 붙여 답할 수 있으므로,
  // 견적 주소가 적혔다는 것만으로는 우리 글로 보지 않는다
  const all=[...ids.values(),...twins].filter(x=>x.msg?.from),solo=way=>all.filter(x=>x.direction===way&&ways.get(x.messageId).size===1).map(x=>address(x.msg.from));
  const theirs=new Set(solo('수신')),first=new Map();
  for(const {msg} of all)for(const link of own(msg.text||'').match(/https:\/\/synk\.im\/shift\/solio\/confirm\/#[\w-]+/g)||[]){
    const time=Date.parse(msg.date);
    if(time<(first.get(link)?.time??Infinity))first.set(link,{time,from:address(msg.from)});
  }
  const ours=new Set([...solo('발신'),...[...first.values()].map(x=>x.from).filter(from=>!theirs.has(from))]);
  const dark=({msg,direction,job,auto,messageId})=>{
    if(auto||msg?.bulk||!['수신','발신'].includes(direction)||!job||
      msg&&ways.get(messageId).size>1&&direction!==(ours.has(address(msg.from))?'발신':'수신'))return;
    const time=Date.parse(msg?.date);
    mail.push({time:Number.isFinite(time)?time:LATE,job,direction,body:msg?.text?own(msg.text):'',dark:true});
  };
  twins.forEach(dark);
  // Resolve all ID collisions before adding any message, receipt or sender.
  for(const {f,file,msg,direction,job,unsafe,auto,messageId} of ids.values()){
    if(file.ambiguous){dark({msg,direction,job,auto,messageId});continue;}
    const receipt=parseManualCandidate(f.bytes);
    if(receipt){
      const digits=currencyDigits(receipt.currency);
      if(receipt.kind!=='receipt'||digits==null||!Number.isSafeInteger(receipt.amountMinor)||receipt.amountMinor<=0){
        notices.push(f.name+'의 결제 상태와 금액을 확인해 주세요.');continue;
      }
      const amount=String(receipt.amountMinor/(10**digits)), merchant=String(receipt.service);
      const key='receipt-'+hash(f.bytes);
      const filename='결제내역-'+key.slice(-12)+'.txt';
      const detail=[receipt.occurredOn,merchant,amount+' '+receipt.currency,f.name].join('\n');
      if(ctx.state[key]===true){
        (ctx.tables.영수증??=[]).push({거래번호:'',날짜:receipt.occurredOn,가맹점:merchant,금액:amount,통화:receipt.currency,파일:filename});
        ctx.files.push({name:'증빙/'+filename,bytes:Buffer.from('사장님이 확인한 이메일 결제 내역 (원본 별도 확인)\n'+[receipt.occurredOn,merchant,amount+' '+receipt.currency].join('\n'))});
      }
      cards.push({kind:'tax',id:key,title:ctx.state[key]?'확인한 결제 메일':'결제 메일 확인',detail,
        choices:[{id:'receipt',label:ctx.state[key]?'확인 취소':'내역을 확인하고 정산에 포함',key,value:ctx.state[key]?null:true}]});
      continue;
    }
    // 주고받은 지 오래된 메일은 앞 글이 모두 딸려 와 길어진다. 쓰지 않는 인용문은 빼고, 그 사람이 쓴 말만 잰다.
    // 그래도 읽지 못하면 이 대화는 다 읽은 것이 아니다. 남은 메일만 보고 답이 필요하다거나 다시 연락하라고 하지 않는다
    if(!['수신','발신'].includes(direction)||f.name.split('/').length!==4||!job||own(msg.text).length>16000){
      dark({msg,direction,job,auto,messageId});
      if(job)(ctx.unsafeJobs??=new Set()).add(job);
      notices.push(f.name+'은 메일/수신 또는 메일/발신 아래 건번호 폴더에 넣고 본문을 확인해 주세요.');continue;
    }
    if(unsafe){
      dark({msg,direction,job,auto,messageId});
      notices.push(f.name+'은 첨부나 자동 발신 표시가 있어 원문 확인이 필요합니다.');continue;
    }
    const time=Date.parse(msg.date), user=msg.from.replace(/<.*?>/g,'').replace(/"/g,'').trim()||msg.from;
    if(direction==='수신'){
      const senders=customer.get(job)||new Map();
      senders.set(address(msg.from),user);
      customer.set(job,senders);
    }
    mail.push({time,job,id:'mail-'+messageId,proof:hash(f.bytes),direction,body:own(msg.text)});
  }
  // Only index intact public quote links, never the recipient.
  const sent=new Map(),talks=new Map(),quoted=new Map(),listed=new Set((ctx.tables.문의||[]).map(row=>row.건번호));
  // 문의 줄(solio-ops-sales.cjs)이 서지 않는 대화: 읽지 못한 메일이 섞였거나, 손님 주소가 둘이거나, 손으로 적은 문의표가 같은 건번호를 쓴다
  const lone=job=>!!ctx.unsafeJobs?.has(job)||customer.get(job)?.size>1||listed.has(job);
  for(const m of mail){
    talks.set(m.job,[...(talks.get(m.job)||[]),m]);
    if(m.direction==='수신'||m.time===LATE)continue;
    // 메일 앱이 같은 주소를 글자와 연결로 두 번 적기도 한다
    const links=[...new Set([...m.body.matchAll(/(?:^|[\s<(])(https:\/\/synk\.im\/shift\/solio\/confirm\/#[\w-]+)(?=$|[\s>),.!])/g)].map(h=>h[1]))];
    const quotes=links.map(link=>({...readLink(link),link,time:m.time})).filter(q=>q.id);
    quoted.set(m.job,[...(quoted.get(m.job)||[]),...quotes]);
    // 견적 여럿을 한 통에 보내기도 한다. 저마다 보낸 것으로 적되, 한 주문의 조건 둘을 함께 적었으면 어느 것을 권한 것인지 모른다
    for(const {id,link,expires} of quotes){
      if(quotes.filter(q=>q.id===id).length>1)continue;
      const jobs=sent.get(link)||new Map(),first=jobs.get(m.job);
      if(!first||m.time<first.time)jobs.set(m.job,{time:m.time,expires});
      sent.set(link,jobs);
    }
  }
  // 문의 줄은 이 대화에 견적을 보냈는지를 여기서 안다
  ctx.offers=new Map([...quoted].filter(([job,quotes])=>quotes.length&&!lone(job)));
  // time은 견적 주소를 처음 보낸 때, last는 그 대화에서 우리가 마지막으로 보낸 때다. 손님의 답은 last 뒤에 온 글이라,
  // 다시 답장했으면 또 손님을 기다리는 견적이다. shared는 그 대화에서 같은 때에 답을 기다린 견적의 수(이것까지)다.
  // 그 가운데 하나를 확정하거나 지워도 그대로다. 온 답이 어느 견적의 것인지 앱은 모른다.
  // unread는 온 답 가운데 앱이 읽지 못한 글이 있다는 뜻이다
  ctx.sentLinks=new Map();
  for(const [key,jobs] of sent){
    const found=[...jobs].map(([job,{time,expires}])=>{
      const talk=talks.get(job).sort((x,y)=>x.time-y.time),last=talk.filter(x=>x.direction==='발신'&&x.time<LATE).at(-1).time;
      const replies=talk.filter(x=>x.direction==='수신'&&x.time>=last),asked=talk.findLast(x=>x.direction==='수신')?.time||0;
      // 이 견적을 이미 한 번 더 챙겼는가. 문의 줄이 서지 않는 대화도 메일 글로 안다.
      // 새 견적을 처음 적어 보낸 글(opened)은 「다시 연락드립니다」로 시작했어도 재촉이 아니다
      const opened=new Map(),dayOf=at=>localDay(new Date(at));
      for(const q of quoted.get(job))opened.set(q.link,Math.min(q.time,opened.get(q.link)??Infinity));
      const news=new Set(opened.values()),nudged=!!nudgedOn(talk.map(x=>({ours:x.direction==='발신',day:dayOf(x.time),text:x.body,opens:x.direction==='발신'&&news.has(x.time)})),dayOf(time));
      return {time,last,job,asked,chased:nudged,lone:lone(job),refused:talk.some(x=>x.direction==='수신'&&declines(x.body)),shared:new Set(quoted.get(job).filter(q=>q.time<expires&&q.expires>time).map(q=>q.id)).size,
        answered:replies.length>0,unread:replies.some(x=>x.dark||!x.body),reply:recent(replies.map(x=>x.body).filter(Boolean).join('\n\n')),at:replies.at(-1)?.time||0};
    });
    // 같은 견적을 두 대화에 보냈으면 답이 온 쪽을, 아직 없으면 우리가 나중에 쓴 쪽을 본다. jobs는 이 견적의 답을 기다리는 대화 모두다.
    // 어느 대화에서든 손님이 연락을 마다했으면(refused) 이 견적으로는 재촉하지 않는다. 문의 줄이 서지 않는 대화의 말도 센다.
    // 문의표에 재연락 동의를 「아니오」로 적은 대화도 그렇다. 그 표시는 문의를 읽을 때 정해지므로 이 견적을 보낸 대화를 모두(all) 넘긴다.
    // asked는 그 대화들에서 손님이 마지막으로 말한 때다
    found.sort((a,b)=>b.at-a.at||b.last-a.last);
    ctx.sentLinks.set(key,{...found[0],asked:Math.max(...found.map(x=>x.asked)),refused:found.some(x=>x.refused),jobs:found.filter(x=>!x.lone).map(x=>x.job),all:found.map(x=>x.job)});
  }
  for(const m of mail.sort((a,b)=>a.time-b.time)){
    if(m.dark)continue;
    const senders=customer.get(m.job);
    if(senders?.size!==1||listed.has(m.job)||!m.body){
      notices.push(m.job+' 메일의 고객 또는 문의표와 중복된 건번호를 확인해 주세요.');continue;
    }
    const original=ids.get(m.id.slice(5)).file;
    if(ctx.unsafeJobs?.has(m.job))continue;
    original.valid=true;
    (ctx.mailProof??=new Map()).set(m.id,m.proof);
    (ctx.tables.문의??=[]).push({문의번호:m.id,고객:[...senders.values()][0],날짜:localDay(new Date(m.time)),방향:m.direction,내용:m.body,동의:'',건번호:m.job});
  }
}
// 답이 길면 마지막에 한 말을 남기고, 앞을 줄였다는 것도 함께 적는다
const recent=text=>text.length<=2000?text:'(글이 길어 앞부분을 줄였습니다. 전체 글은 메일에서 볼 수 있습니다.)\n\n'+text.slice(-1900);
function addStatements(ctx,notices){
  const seen=new Set();
  for(const file of ctx.files.filter(f=>f.name.startsWith('카드/'))){
    const digest=hash(file.bytes);
    if(seen.has(digest)){notices.push(file.name+' 중복 파일을 한 번만 읽었습니다.');continue;}
    seen.add(digest);
    let parsed;
    try{parsed=parseCardFile({...file,role:'statement'});}catch{throw error('TABLE',file.name+'의 카드사 엑셀 또는 카드 명세 CSV 형식을 확인해 주세요.');}
    if(parsed.invalid)throw error('TABLE',file.name+'에 읽을 수 없는 거래가 있습니다. 거래일과 금액을 확인해 주세요.');
    if(parsed.pending)notices.push(file.name+'에서 확정 전 거래 '+parsed.pending+'개를 제외했습니다.');
    parsed.rows.forEach((r,i)=>(ctx.tables.카드거래??=[]).push({
      거래번호:r.id||'card-'+digest+'-'+i,날짜:r.date,가맹점:r.merchant,금액:String(r.kind==='refund'?-r.amount:r.amount),통화:r.currency
    }));
  }
}
module.exports={mobileSites,fromApp,addMail,addStatements,localDay,hash};
