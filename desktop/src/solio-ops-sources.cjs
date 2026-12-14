'use strict';
// Read only user-selected exports and the active Solio account's existing snapshots.
const {createHash}=require('node:crypto');
const {checkUrl}=require('./site-probe.cjs');
const {createPageFetcher}=require('./office-page-fetch.cjs');
const {readMail}=require('./billing-assistant-mime.cjs');
const {parseManualCandidate}=require('./billing-assistant-parser.cjs');
const {parseCardFile}=require('./card-statement-input.cjs');
const {currencyDigits}=require('./card-currency.cjs');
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
function fromApp({plan,sites,estimate},notices){
  const canon={};
  if(plan?.ok){
    for(const section of ['identity','essence','audience','taste'])
      for(const [key,value] of Object.entries(plan.canon?.[section]||{}))
        if(typeof value==='string')canon[key]=value;
  }else notices.push('사업계획서 내용을 읽지 못했습니다.');
  const urls=(sites?.items||[]).filter(s=>!s.secretMasked&&!s.defaultSeed).map(s=>({
    label:s.label,url:s.url,status:s.result?.status==='ok'?'ok':s.result?.status==='error'?'down':'unknown'
  }));
  const cards=[];
  if(estimate?.ok){
    for(const t of estimate.data?.threads||[]){
      if(!['reply','promise','draft'].includes(t.status)||t.awaitingEvidence)continue;
      const draft=t.status==='reply'&&t.replyDraft?String(t.replyDraft):'';
      const detail=[t.reason,t.request||t.evidence,'견적 비서에서 마지막으로 동기화한 메일입니다. 원문과 최근 회신을 확인해 주세요.'].filter(Boolean).join('\n');
      cards.push({id:'inbox-'+hash(String(t.id)),kind:'lead',title:String(t.subject||'답변할 문의').slice(0,150),detail,
        draft,label:'답장 자료 저장',outputs:[{name:'문의와 답장 준비.txt',bytes:detail+'\n\n'+draft}]});
    }
  }
  return {canon,sites:urls,cards};
}
function addMail(ctx,notices,cards){
  const mail=[], ids=new Set(), customer=new Map();
  for(const f of ctx.files.filter(f=>f.name.startsWith('메일/'))){
    const [,direction,job]=f.name.split('/');
    if(!/\.eml$/i.test(f.name)){notices.push(f.name+'은 이메일 원본(.eml)이 아닙니다.');continue;}
    const msg=readMail({raw:f.bytes});
    if(!msg||!msg.text||!Number.isFinite(Date.parse(msg.date))){notices.push(f.name+'의 본문과 날짜를 확인해 주세요.');continue;}
    if(msg.bulk)continue;
    const messageId=hash(msg.messageId||f.bytes);
    if(ids.has(messageId))continue;
    ids.add(messageId);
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
    const time=Date.parse(msg.date), user=msg.from.replace(/<.*?>/g,'').replace(/"/g,'').trim()||msg.from;
    if(direction==='수신'){
      const senders=customer.get(job)||new Map();
      senders.set((msg.from.match(/<([^>]+)>/)?.[1]||msg.from).toLowerCase(),user);
      customer.set(job,senders);
    }
    mail.push({time,job,id:'mail-'+messageId,proof:hash(f.bytes),direction,body:msg.text.split(/\n(?:>|On .*wrote:|.*Original Message.*|보낸 사람\s*:)/i)[0].trim()});
  }
  const seen=new Set((ctx.tables.문의||[]).map(row=>row.건번호));
  for(const m of mail.sort((a,b)=>a.time-b.time)){
    const senders=customer.get(m.job);
    if(senders?.size!==1||seen.has(m.job)||!m.body){
      notices.push(m.job+' 메일의 고객 또는 문의표와 중복된 건번호를 확인해 주세요.');continue;
    }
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
