import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const MEMBER='/api/native/solio/cake-inbox';
const PUBLIC='/api/public/solio/cake-inbox';
const KIND='solioCakeLinksV1';
const DAY=86400000, LIFETIME=14*DAY;
const files=new Map([['/solio-cake/',['index.html','text/html']],['/solio-cake/cake.css',['cake.css','text/css']],['/solio-cake/cake.js',['cake.js','text/javascript']]]);
const hash=s=>createHash('sha256').update(s).digest('hex');
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const linkPattern=/^[a-zA-Z0-9_-]{32}$/;
const str=(x,re)=>typeof x==='string'&&re.test(x);
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const kst=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const fail=(code='VALUE',status=400)=>{throw Object.assign(new Error('cake inquiry'),{cake:code,status});};
const publicKeys=['action','link','requestId','date','time','flavor','size','amount','lettering','consent'];
const kinds=['','딸기 케이크','초코 케이크','피스타치오 케이크','생크림 케이크','쑥 케이크'];
const stamp=()=>randomBytes(12).toString('hex');
function validOrder(v){
  if(!exact(v,publicKeys)||v.consent!==true||!str(v.requestId,uuid)||!str(v.date,/^20\d\d-\d\d-\d\d$/)||
    v.time!==''&&!str(v.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/)||!kinds.includes(v.flavor)||!['','1호','2호','3호'].includes(v.size)||
    !Number.isInteger(v.amount)||v.amount<1||v.amount>10||!['','yes','no'].includes(v.lettering))fail();
  const {date,time,flavor,size,amount,lettering}=v;
  return {date,time,flavor,size,amount,lettering};
}
function rateGate(){
  const counts=new Map();
  let minute=-1;
  return (now,key,cap)=>{
    const tick=Math.floor(now/60000);
    if(tick!==minute){counts.clear();minute=tick;}
    const n=1+(counts.get(key)||0);
    if(n>cap)fail('RATE',429);
    counts.set(key,n);
  };
}
export function createCakeInbox({store,body,identity,clientAddress,origin,now=Date.now,stopping=()=>false}){
  const rate=rateGate(), webOrigin=new URL(origin).origin;
  let nextSweep=0;
  const links=new Map(), prior=new Map();
  let initialized=false;
  function initialize(){
    if(initialized)return;
    for(const row of store.all(KIND)){
      if(row.link)links.set(row.link,row.id);
      for(const item of row.rows)prior.set(item.key,row.id);
    }
    initialized=true;
  }
  function save(v){
    const prev=store.get(KIND,v.id);
    const old=prev?.link;
    store.put(KIND,v.id,v);
    if(old&&old!==v.link)links.delete(old);
    if(v.link)links.set(v.link,v.id);
    if(initialized){
      for(const item of prev?.rows||[])prior.delete(item.key);
      for(const item of v.rows)prior.set(item.key,v.id);
    }
  }
  function prune(row,t){
    if(!row)return;
    const keep=row.rows.filter(x=>x.at+LIFETIME>t);
    if(keep.length===row.rows.length)return row;
    const updated={...row,rows:keep,rev:stamp(),expired:row.expired+row.rows.filter(x=>x.fields&&x.at+LIFETIME<=t).length};
    save(updated);
    return updated;
  }
  function sweep(t=now()){
    if(stopping()||t<nextSweep)return;
    for(const row of store.all(KIND)){
      const fresh=prune(row,t);
      if(!fresh.rows.length&&fresh.until+30*DAY<t){store.remove(KIND,row.id);links.delete(row.link);}
    }
    nextSweep=t+60000;
  }
  function member(id,v,t){
    const orig=prune(store.get(KIND,id),t);
    let row=orig||{id,rev:'new',link:'',until:0,rows:[],expired:0};
    const {action}=v||{};
    if(action==='read'){if(!exact(v,['action']))fail();}
    else {
      if(!['open','renew','close','finish'].includes(action)||
        !exact(v,action==='finish'?['action','revision','receipt']:['action','revision']))fail();
      if(row.rev!==v.revision)fail('STALE',409);
      if(action==='open'){
        if(row.until>t)fail('STALE',409);
        if(!orig&&store.all(KIND).length>=2000)fail('FULL',429);
        const link=randomBytes(24).toString('base64url');
        if(links.has(link))fail('TEMPORARY',503);
        row={...row,link,until:t+7*DAY};
      }else if(action==='close'||action==='renew'){
        if(!row.link||row.until<=t)fail('STALE',409);
        row=action==='close'?{...row,link:'',until:t}:{...row,until:t+7*DAY};
      }else{
        const item=row.rows.find(x=>x.receipt===v.receipt);
        if(!item?.fields)fail('STALE',409);
        row={...row,rows:row.rows.map(x=>x===item?{...item,fields:null}:x)};
      }
      row.rev=stamp();save(row);
    }
    return {revision:row.rev,link:row.until>t?row.link:'',until:row.until,expired:row.expired,
      entries:row.rows.filter(x=>x.fields).map(({at,receipt,fields})=>({at,receipt,...fields}))};
  }
  function inquiry(v,t){
    if(!str(v?.link,linkPattern))fail();
    const id=links.get(v.link);
    const source=id&&store.get(KIND,id);
    const row=source?.link===v.link?prune(source,t):null;
    const active=!!row&&row.until>t;
    if(v.action==='check'&&exact(v,['action','link']))return {active,today:kst(t),last:kst(t+13*DAY)};
    if(v.action!=='submit')fail();
    const fields=validOrder(v);
    const key=hash(v.link+'|'+v.requestId.toLowerCase()), proof=hash(JSON.stringify(fields));
    const fallback=!row&&prior.get(key);
    const saved=row||(fallback&&prune(store.get(KIND,fallback),t));
    const existing=saved&&saved.rows.find(x=>x.key===key);
    if(existing){
      if(existing.proof!==proof)fail('CONFLICT',409);
      return {receipt:existing.receipt,expiresAt:existing.at+LIFETIME};
    }
    if(!active)fail('CLOSED',410);
    const when=Date.parse(fields.date+'T'+(fields.time||'23:59')+':00+09:00');
    if(!Number.isFinite(when)||kst(when)!==fields.date||fields.date<kst(t)||fields.date>kst(t+13*DAY)||fields.time&&when<=t)fail();
    rate(t,'s'+row.id,12);
    if(row.rows.filter(x=>x.fields).length>=50||row.rows.length>=500)fail('FULL',429);
    const receipt=randomBytes(8).toString('hex').toUpperCase();
    if(row.rows.some(x=>x.receipt===receipt))fail('TEMPORARY',503);
    save({...row,rev:stamp(),rows:row.rows.concat({key,proof,receipt,at:t,fields})});
    return {receipt,expiresAt:t+LIFETIME};
  }
  async function handle(req,res,url){
    const path=url.pathname;
    const file=files.get(path);
    if(!file&&path!==MEMBER&&path!==PUBLIC)return false;
    const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:"};
    const reply=(status,obj)=>{res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));};
    try{
      if(stopping())fail('TEMPORARY',503);
      if((url.search&&!file)||url.origin!==webOrigin)fail();
      if(file){
        if(req.method!=='GET'&&req.method!=='HEAD')fail('VALUE',405);
        const bytes=await readFile(new URL('./solio-cake-public/'+file[0],import.meta.url));
        res.writeHead(200,{...headers,'Content-Type':file[1]+'; charset=utf-8'});
        res.end(req.method==='HEAD'?undefined:bytes);
        return true;
      }
      if(req.method!=='POST')fail('VALUE',405);
      if(req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()!=='application/json')fail();
      if(path===PUBLIC&&(req.headers.origin!==webOrigin||req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))fail('VALUE',403);
      const clock=now();
      rate(clock,(path===PUBLIC?'p':'m')+clientAddress(req),path===PUBLIC?60:100);
      rate(clock,path===PUBLIC?'customers':'members',1200);
      let owner;
      if(path===MEMBER){
        try{owner=await identity(req);}catch(error){fail('LOGIN',error.status===403?403:401);}
        if(!str(owner,uuid))fail('LOGIN',401);
        owner=owner.toLowerCase();
      }
      let input;
      try{input=await body(req,{maxBytes:2048,maxChars:2048});}catch(error){fail('VALUE',error.status===413?413:400);}
      if(stopping()||req.aborted||res.destroyed)fail('TEMPORARY',503);
      // No await between lookup, duplicate check and the atomic single-row replacement.
      if(owner&&req.headers['x-solio-account']!==owner)fail('LOGIN',403);
      const t=now();
      initialize();sweep(t);
      const result=owner?member(owner,input,t):inquiry(input,t);
      reply(200,{ok:true,...result});
    }catch(error){
      if(!res.headersSent)reply(error.cake?error.status:503,{ok:false,code:error.cake||'TEMPORARY'});
    }
    return true;
  }
  return {handle,maintain:()=>sweep()};
}
