'use strict';
// Read only user-selected exports and the active Solio account's existing snapshots.
const {createHash}=require('node:crypto');
const {checkUrl}=require('./site-probe.cjs');
const {createPageFetcher}=require('./office-page-fetch.cjs');
const {readMail}=require('./billing-assistant-mime.cjs');
const {inbox,mailProof,refused}=require('./solio-order-mail.cjs');
const {parseManualCandidate}=require('./billing-assistant-parser.cjs');
const {parseCardFile}=require('./card-statement-input.cjs');
const {currencyDigits}=require('./card-currency.cjs');
const {phoneRow,TOPIC_KEYS}=require('./solio-ops-shop-faq.cjs');
const {error}=require('./solio-ops-files.cjs');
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
function fromApp({plan,sites,estimate,calls,orderRules},notices){
  const canon={};
  if(orderRules)canon.orderRules=orderRules;
  if(plan?.ok){
    for(const section of ['identity','essence','audience','taste'])
      for(const [key,value] of Object.entries(plan.canon?.[section]||{}))
        if(typeof value==='string')canon[key]=value;
  }else notices.push('사업계획서 내용을 읽지 못했습니다.');
  const urls=(sites?.items||[]).filter(s=>!s.secretMasked&&!s.defaultSeed).map(s=>({
    label:s.label,url:s.url,status:s.result?.status==='ok'?'ok':s.result?.status==='error'?'down':'unknown'
  }));
  const cards=[],items=inbox(estimate);
  if(estimate?.ok){
    if(estimate.data?.watchStopped)notices.push('창을 닫은 뒤 새 메일 확인이 중지되었습니다. '+estimate.data.watchStopped);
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
  const boxes=estimate?.ok&&!estimate.data?.closedAt?estimate.data?.boxes||[]:[];
  return {canon,sites:urls,cards,inbox:items,boxes,watch:estimate?.ok&&estimate.data?.watch,calls:callRows(calls)};
}
function addMail(ctx,notices,cards){
  const mail=[], ids=new Map(), customer=new Map();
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
    const unsafe=/^(?:content-disposition:\s*attachment|auto-submitted:\s*(?!no\s*$)\S|x-auto(?:reply|respond):|content-type:\s*multipart\/mixed)/im.test(f.bytes.toString('latin1'));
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
    if(!previous)ids.set(messageId,{f,file,msg,direction,job,unsafe,messageId});
  }
  // Resolve all ID collisions before adding any message, receipt or sender.
  for(const {f,file,msg,direction,job,unsafe,messageId} of ids.values()){
    if(file.ambiguous)continue;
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
    if(!['수신','발신'].includes(direction)||f.name.split('/').length!==4||!job||msg.text.length>16000){
      notices.push(f.name+'은 메일/수신 또는 메일/발신 아래 건번호 폴더에 넣고 본문을 확인해 주세요.');continue;
    }
    if(unsafe){
      notices.push(f.name+'은 첨부나 자동 발신 표시가 있어 원문 확인이 필요합니다.');continue;
    }
    const time=Date.parse(msg.date), user=msg.from.replace(/<.*?>/g,'').replace(/"/g,'').trim()||msg.from;
    if(direction==='수신'){
      const senders=customer.get(job)||new Map();
      senders.set((msg.from.match(/<([^>]+)>/)?.[1]||msg.from).toLowerCase(),user);
      customer.set(job,senders);
    }
    mail.push({time,job,id:'mail-'+messageId,proof:hash(f.bytes),direction,body:msg.text.split(/\n(?:>|On .*wrote:|.*Original Message.*|보낸 사람\s*:)/i)[0].trim()});
  }
  // Only index intact public quote links, never the recipient or the body.
  const sent=new Map(),answered=new Map();
  for(const m of mail){
    if(!m.body||ctx.unsafeJobs?.has(m.job)||customer.get(m.job)?.size>1)continue;
    if(m.direction==='수신'){answered.set(m.job,Math.max(m.time,answered.get(m.job)||0));continue;}
    const hits=[...m.body.matchAll(/(?:^|[\s<(])(https:\/\/synk\.im\/shift\/solio\/confirm\/#[\w-]+)(?=$|[\s>),.!])/g)];
    if(hits.length!==1)continue;
    const key=hits[0][1],prior=sent.get(key);
    if(prior?.ambiguous||prior&&prior.job!==m.job)sent.set(key,{ambiguous:true});
    else if(!prior||prior.time<m.time)sent.set(key,{time:m.time,job:m.job});
  }
  ctx.sentLinks=new Map();
  for(const [key,m] of sent)if(!m.ambiguous)ctx.sentLinks.set(key,{time:m.time,answered:answered.get(m.job)>=m.time});
  const seen=new Set((ctx.tables.문의||[]).map(row=>row.건번호));
  for(const m of mail.sort((a,b)=>a.time-b.time)){
    const senders=customer.get(m.job);
    if(senders?.size!==1||seen.has(m.job)||!m.body){
      notices.push(m.job+' 메일의 고객 또는 문의표와 중복된 건번호를 확인해 주세요.');continue;
    }
    const original=ids.get(m.id.slice(5)).file;
    if(ctx.unsafeJobs?.has(m.job))continue;
    original.valid=true;
    (ctx.mailProof??=new Map()).set(m.id,m.proof);
    (ctx.tables.문의??=[]).push({문의번호:m.id,고객:[...senders.values()][0],날짜:localDay(new Date(m.time)),방향:m.direction,내용:m.body,동의:'',건번호:m.job});
  }
}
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
