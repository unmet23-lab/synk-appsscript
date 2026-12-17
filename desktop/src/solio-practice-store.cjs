'use strict';
const path=require('node:path');
const fs=require('./write-guard.cjs').fsp;
const {randomBytes}=require('node:crypto');
const C=require('./solio-design-common.cjs');
const {readCanonFile}=require('./solio-canon.cjs');
const {check,exact,line,measure,one,toneOK,day}=require('./solio-practice.cjs');
const J=require('./solio-journey.cjs');
const key=()=>randomBytes(16).toString('hex');
const digest=v=>C.sha256Hex(JSON.stringify(v));
const cap=2000000;
const min=v=>Number.isInteger(v)&&v>=0&&v<=1440;
const minutes=(a,b)=>a===null&&b===null||min(a)&&min(b);
const kind=k=>['inquiry','quote','delivery'].includes(k);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const identifier=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
function clean(s,max){
  const x=line(s,max);
  check(x===s&&!/(?:01[016789][- .]?\d{3,4}[- .]?\d{4}|\S+@\S+\.\S+|https?:\/\/)/iu.test(x));
  return x;
}
function preferences(p){
  check(measure(clean(p.unit,8))&&toneOK(p.tone)&&one(p.price,1e9));
  clean(p.terms,240);
  return {unit:p.unit,tone:p.tone,price:p.price,terms:p.terms};
}
function validate(body,owner){
  exact(body,['owner','rev','orders']);
  check(body.owner===owner&&identifier(body.rev)&&Array.isArray(body.orders)&&body.orders.length<=32);
  const ids=new Set();
  for(const o of body.orders){
    exact(o,['ref','basis','preference','tasks','period',...Object.hasOwn(o,'journey')?['journey']:[]]);
    check(hex(o.ref)&&!ids.has(o.ref)&&Array.isArray(o.tasks)&&o.tasks.length<=300);
    ids.add(o.ref);
    exact(o.period,['month','completed','samples','savedMinutes']);
    const a=o.period;
    check(day(a.month+'-01')&&Number.isSafeInteger(a.completed)&&a.completed>=0&&a.completed<=1e9&&
      Number.isInteger(a.samples)&&a.samples>=0&&a.samples<=a.completed&&Number.isSafeInteger(a.savedMinutes)&&Math.abs(a.savedMinutes)<=1440*a.samples);
    if(o.preference!==null){
      exact(o.preference,['price','unit','terms','tone']);preferences(o.preference);check(hex(o.basis));
    }else check(o.basis===null);
    for(const task of o.tasks){
      exact(task,['id','title','due','kind']);
      check(identifier(task.id)&&!ids.has(task.id)&&clean(task.title,64)&&day(task.due)&&kind(task.kind));
      ids.add(task.id);
    }
    J.validate(o,clean);
  }
  return body;
}
async function readOnce(file,root,owner){
  await C.assertNotSymlink(file,{checkParentsUpTo:root});
  let fh;
  try{fh=await fs.open(file,'r')}catch(e){
    if(e.code==='ENOENT')return {owner,rev:'0',orders:[]};
    throw e;
  }
  try{
    const st=await fh.stat();check(st.isFile()&&st.size>0&&st.size<=cap,'CORRUPT');
    const buf=Buffer.alloc(st.size+1);let n=0;
    while(n<buf.length){
      const r=await fh.read(buf,n,buf.length-n,null);if(!r.bytesRead)break;n+=r.bytesRead;
    }
    check(n===st.size);
    const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
    exact(doc,['body','checksum']);check(doc.checksum===digest(doc.body));
    return validate(doc.body,owner);
  }catch(err){
    if(err?.syscall)throw err;
    throw C.fail('CORRUPT');
  }finally{await fh.close()}
}
async function read(file,root,owner){
  try{return await readOnce(file,root,owner)}catch(error){
    if(!['EIO','EBUSY','EAGAIN','EMFILE'].includes(error.code))throw error;
    await new Promise(resolve=>setTimeout(resolve,120));
    return readOnce(file,root,owner);
  }
}
function monthFor(today){return {month:today.slice(0,7),completed:0,samples:0,savedMinutes:0}}
function report(o,basis,rev,today){
  const tasks=o.tasks.slice().sort((a,b)=>a.due.localeCompare(b.due))
    .map(({id,title,kind,due})=>({id,title,kind,due,stage:due<today?'overdue':due===today?'today':
      Date.parse(due)-Date.parse(today)<=3*86400000?'soon':'later'}));
  const changed=!!o.preference&&o.basis!==basis;
  return {rev,today,tasks,changed,preference:changed?null:o.preference,...o.period,...J.report(o,today)};
}
function apply(o,c,today,basis){
  const fields=keys=>exact(c,['op','orderRef','rev',...keys]);
  switch(c.op){
    case 'learn':
      fields(['consent','unit','price','tone','terms']);check(c.consent===true,'CONSENT');
      o.preference=preferences({...c,terms:line(c.terms,240),unit:line(c.unit,8)});o.basis=basis;break;
    case 'forget':
      fields([]);o.preference=null;o.basis=null;break;
    case 'add':{
      fields(['kind','title','due']);check(day(c.due)&&c.due>=today&&Date.parse(c.due)-Date.parse(today)<=366*86400000);
      const title=clean(c.title,64);check(title&&kind(c.kind));
      check(o.tasks.length<300,'FULL');
      o.tasks.push({id:key(),kind:c.kind,title,due:c.due});break;
    }
    case 'finish':case 'remove':{
      const close=c.op==='finish';
      fields(close?['id','before','after']:['id']);
      const i=o.tasks.findIndex(t=>t.id===c.id);check(i!==-1,'STALE');
      J.finish(o,c,today);
      if(!close)o.tasks.splice(i,1);
      else{
        check(minutes(c.before,c.after));
        o.period.completed++;
        if(c.before!==null){
          o.period.samples++;
          o.period.savedMinutes+=c.before-c.after;
        }
        o.tasks.splice(i,1);
      }break;
    }
    default:check(false);
  }
}
// An erase ticket pins the first confirmation to this generation of the file.
// Corrupt data is recoverable through explicit reset without parsing the body.
async function eraseTicket(file,owner){
  let fh;
  try{
    fh=await fs.open(file,'r');
    const st=await fh.stat({bigint:true});
    check(st.isFile(),'CORRUPT');
    const tag=[st.ino,st.size,st.mtimeNs,st.ctimeNs].map(String);
    if(st.size<=BigInt(cap)){
      const bytes=Buffer.alloc(Number(st.size));
      const {bytesRead}=await fh.read(bytes,0,bytes.length,0);
      check(bytesRead===bytes.length,'STALE');
      tag.push(C.sha256Hex(bytes.toString('base64')));
    }
    return digest(['erase',owner,tag]);
  }catch(e){
    if(e.code==='ENOENT')return digest(['erase',owner,'empty']);
    throw e;
  }finally{await fh?.close()}
}
async function deskStore({cmd,who,userData,stable,snap,verify,now=Date.now,commitDocument}){
  check(userData&&stable(),'ACCOUNT_CHANGED');
  const erase=cmd.op==='erase'||cmd.op==='planErase',owner=who.subjectHash;
  if(cmd.op==='planErase')exact(cmd,['op']);
  else if(erase){
    exact(cmd,cmd.scope==='allCases'?['op','confirm','scope','ticket']:['op','confirm']);
    check(cmd.confirm===true,'CONSENT');
  }
  else{
    check(hex(cmd.orderRef)&&snap.expectedVersion>0,'NOT_READY');
    if(cmd.op==='list')exact(cmd,['op','orderRef']);
  }
  const root=path.resolve(userData,'SolioCanon'),dir=C.memberRoot(root,owner),file=path.join(dir,'practice-v1.json');
  const answer=await C.withFileLock(path.join(dir,'.canon.lock'),async()=>{
    check(stable(),'ACCOUNT_CHANGED');
    if(erase){
      await C.assertNotSymlink(file,{checkParentsUpTo:root});
      check(stable(),'ACCOUNT_CHANGED');
      if(cmd.op==='planErase')return {ticket:await eraseTicket(file,owner)};
      if(cmd.scope==='allCases'){
        check(hex(cmd.ticket)&&cmd.ticket===await eraseTicket(file,owner),'STALE');
      }else{
        const current=await read(file,root,owner);
        check(!current.orders.some(o=>o.journey?.book.length||o.journey?.rates?.length),'CONSENT');
      }
      const body={owner,rev:key(),orders:[]};
      await C.writeJson(file,{body,checksum:digest(body)},root,{checkpoint:stable});
      return {erased:true};
    }
    const profile=await readCanonFile(userData,who.id);
    check(stable(),'ACCOUNT_CHANGED');
    check(profile&&profile.version===snap.expectedVersion&&digest(profile)===digest(snap.canon),'VERSION_CONFLICT');
    const basis=digest(profile);
    const b=await read(file,root,owner),today=C.kstDay(now());
    const ref=digest(cmd.orderRef);
    let order=b.orders.find(o=>o.ref===ref);
    if(!order){order={ref,basis:null,preference:null,tasks:[],period:monthFor(today)};b.orders.push(order)}
    if(order.period.month!==today.slice(0,7))order.period=monthFor(today);
    if(cmd.op!=='list'){
      check(cmd.rev===b.rev,'STALE');
      check(b.orders.length<=32,'FULL');
      if(cmd.op.endsWith('Case')){
        const reply=J.apply(order,cmd,{basis,today,key,clean,owner,brand:profile.identity?.brandName});
        if(commitDocument){
          check(cmd.op==='pdfCase'&&reply);
          check(stable(),'ACCOUNT_CHANGED');
          return commitDocument(reply);
        }
        if(reply)return reply;
      }else apply(order,cmd,today,basis);
      b.rev=key();validate(b,owner);
      const doc={body:b,checksum:digest(b)};
      check(Buffer.byteLength(JSON.stringify(doc,null,2))+1<=cap,'FULL');
      await C.writeJson(file,doc,root,{checkpoint:stable});
    }
    check(stable(),'ACCOUNT_CHANGED');
    return report(order,basis,b.rev,today);
  },{rootBoundary:root});
  check(stable(),'ACCOUNT_CHANGED');
  if(!erase&&!commitDocument)await verify();
  return answer;
}
module.exports={deskStore};

