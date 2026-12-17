'use strict';
const {cakeShop,describe}=require('./solio-cake-inquiry.cjs');
const {shopNote,validDay}=require('./solio-order-shop.cjs');
const copy=require('./solio-cake-labels.json');
const ORIGIN='https://workspace.synk.im';
const loadError=()=>Object.assign(new Error(copy.webError),{ops:true,code:'INBOX'});
const tokenPattern=/^[a-zA-Z0-9_-]{32}$/;
const receiptPattern=/^[0-9A-F]{16}$/;
const allowedFlavor=['','딸기 케이크','초코 케이크','피스타치오 케이크','생크림 케이크','쑥 케이크'];
function checked(data){
  if(!data?.ok||typeof data.revision!=='string'||!/^(?:new|[a-f0-9]{24})$/.test(data.revision)||
     typeof data.link!=='string'||(data.link!==''&&!tokenPattern.test(data.link))||
     !Number.isSafeInteger(data.expired)||data.expired<0||!Number.isSafeInteger(data.until)||data.until<0||data.until>8640000000000000||
     !Array.isArray(data.entries)||data.entries.length>50)throw loadError();
  const ids=new Set();
  for(const e of data.entries){
    if(typeof e?.receipt!=='string'||!receiptPattern.test(e.receipt)||ids.has(e.receipt)||
       !Number.isSafeInteger(e.at)||e.at<0||typeof e.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(e.date)||!validDay(e.date)||
       typeof e.time!=='string'||e.time!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(e.time)||
       !['','yes','no'].includes(e.lettering)||!allowedFlavor.includes(e.flavor)||!['','1호','2호','3호'].includes(e.size)||
       !Number.isInteger(e.amount)||e.amount<1||e.amount>10)throw loadError();
    ids.add(e.receipt);
  }
  return data;
}
function cakeClient({getAccessToken,fetcher=globalThis.fetch}){
  return async function call(payload,{guard,signal,owner}){
    guard();
    const token=await getAccessToken();
    guard();
    if(typeof token!=='string'||!token||token.length>16384||/\s/.test(token))throw loadError();
    const res=await fetcher(ORIGIN+'/api/native/solio/cake-inbox',{
      method:'POST',headers:{'X-Solio-Account':owner.toLowerCase(),Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(payload),redirect:'error',credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])
    });
    guard();
    if(res.status===409)throw Object.assign(new Error(copy.stale),{ops:true,code:'WEB_STALE'});
    if(!res.ok)throw loadError();
    const chunks=[];let n=0;
    for await(const buf of res.body){
      n+=buf.length;if(n>49152)throw loadError();
      chunks.push(Buffer.from(buf));
    }
    guard();return checked(JSON.parse(Buffer.concat(chunks).toString()));
  };
}
const won=value=>value.toLocaleString('ko-KR')+'원';
function webCard(v,ctx,revision,pending){
  const [year,month,day]=v.date.split('-').map(Number);
  const [hour,minute]=v.time.split(':').map(Number);
  const fields={date:year+'년 '+month+'월 '+day+'일',count:v.amount+'개'};
  if(v.time)fields.time=hour+'시'+(minute?' '+minute+'분':'');
  if(v.flavor)fields.flavor=v.flavor;
  if(v.size)fields.size=v.size;
  if(v.lettering==='no')fields.lettering='없음';
  const order=shopNote({fields},'',ctx);
  const {summary,missing,draft}=describe(order);
  const amount=!missing.length&&!order.review&&order.amount;
  const choice={key:'webFinish',value:v.receipt};
  const info=[copy.received,summary,amount?copy.estimated+' '+won(amount):copy.unknownAmount,copy.processed,copy.quoteCheck];
  if(v.lettering!=='no')info.splice(1,0,v.lettering==='yes'?copy.letteringYes:copy.letteringMissing);
  const response=v.lettering==='yes'?draft.replace(' 레터링이 필요 없으시면 없다고 적어 주세요.',''):draft;
  if(v.date<=ctx.today||v.at+13*86400000<=ctx.webNow)info.push(copy.danger);
  return {id:'web-order-'+v.receipt,title:copy.webOrder+' '+v.receipt+' / '+v.date+' '+v.time,
    kind:'work',detail:info.join('\n'),draft:response||undefined,urgent:true,
    choices:pending===v.receipt?[
      {id:'finish',label:copy.confirmFinish,remote:{action:'finish',revision,receipt:v.receipt}},
      {id:'back',label:copy.back,...choice,value:null}
    ]:[{id:'mark',label:copy.finish,...choice}]};
}
function webCards(ctx,data){
  if(!cakeShop(ctx.canon)&&!ctx.state.webRead)return [];
  const base={id:'web-inbox',title:copy.linkTitle,kind:'work'};
  if(!ctx.state.webRead)return [{...base,detail:[copy.once,copy.expire,copy.setup].join('\n'),
    choices:[{id:'read',label:copy.read,key:'webRead',value:true}]}];
  const pause={id:'pause',label:copy.pause,key:'webRead',value:null};
  if(!data)return [{...base,detail:copy.webError,choices:[pause]}];
  checked(data);
  const rev=data.revision;
  const choice=(action,label)=>({id:action,label,remote:{action,revision:rev}});
  const choices=data.link?[choice('renew',copy.renew),choice('close',copy.close)]:[choice('open',copy.open)];
  const detail=[copy.linkHelp,copy.expire,copy.ink,copy.gone+' '+data.expired];
  if(data.link)detail.push(new Date(data.until).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' (KST)');
  else detail.push(copy.inactive);
  const control={...base,choices:[...choices,pause],detail:detail.join('\n')};
  if(data.link)control.draft=ORIGIN+'/solio-cake/#'+data.link;
  return [control,...data.entries.map(row=>webCard(row,ctx,rev,ctx.state.webFinish))];
}
function revenueCard(cards){
  const seen=new Map(),skip=new Set();
  for(const row of cards){
    if(!row.ref||!row.settlement)continue;
    const v=row.settlement;
    if(seen.has(row.ref)||row.blocked||!v.known||v.code!=='KRW'||![v.total,v.paid,v.diff].every(Number.isSafeInteger)||
      v.total<0||v.paid<0||v.diff<0||v.total-v.paid!==v.diff)skip.add(row.ref);
    else seen.set(row.ref,v);
  }
  const sum={paid:0n,due:0n}; let partial=0;
  for(const [ref,v] of seen){
    if(skip.has(ref))continue;
    sum.paid+=BigInt(v.paid);sum.due+=BigInt(v.diff);
    if(v.paid>0&&v.diff>0)partial++;
  }
  const quoted=cards.filter(c=>!c.blocked&&c.stage==='quoted'&&c.choices?.some(v=>v.id==='reserved')).length;
  const info=[copy.quoted+' '+quoted+'건',copy.paid+' '+won(sum.paid),copy.balance+' '+won(sum.due),copy.partial+' '+partial+'건',copy.duplicate,copy.salesHelp];
  return {id:'order-finance',title:copy.salesLabel,kind:'work',detail:info.join('\n'),blocked:true};
}
module.exports={cakeClient,webCards,revenueCard,checked,loadError};
