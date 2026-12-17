'use strict';
// This module has no networking, account credentials or external command entry point.
// An operator must pair one encrypted company mailbox before it produces any files.
const {createHmac,randomUUID}=require('node:crypto');
const path=require('node:path');
const {hex}=require('./office-mail-insights.cjs');
const {reference,choices}=require('./office-mail-progress.cjs');
const kinds=['답장 필요','직접 처리','영업 검토','후속 연락'];
const hour=3600000;
const valid=ok=>{if(!ok)throw Error('INVALID_MAIL_SNAPSHOT');};
function mac(secret,purpose,value){
  valid(hex(secret));
  return createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(['mail-v1',purpose,value])).digest('hex');
}
function taskToken(secret,item){
  const {provider,sourceId}=item.source||{};
  valid(provider==='gmail'&&typeof sourceId==='string'&&/^[a-f0-9]{1,40}$/i.test(sourceId)&&
    kinds.includes(item.kind));
  return mac(secret,'task',[sourceId,item.kind]);
}
function record(secret,t){
  const due=t.due||'';
  return [taskToken(secret,t),mac(secret,'source',reference(t)),kinds.indexOf(t.kind),due,!!t.done];
}
function packet(secret,mail,state,at,previous){
  const enabled=state?.on===true,done=[],high=[],low=[],jobs=[],rules=[];
  if(enabled){
    for(const item of state.work)if(item.source?.provider==='gmail'){
      const job=record(secret,item);
      if(item.wake&&!item.done)job.push(item.wake);
      jobs.push(job);
      // Keep the original short-lived completion filter for the seven-day
      // search. Full history (including older completions) travels in jobs.
      if(item.done&&Date.parse(item.date)>=at-9*24*hour)done.push(taskToken(secret,item));
    }
    for(const r of state.classifications||[])if(r.provider==='gmail')
      rules.push([mac(secret,'source',r.key),choices.indexOf(r.value)]);
    for(const item of state.priorities||[]){
      valid(hex(item.key)&&['high','low'].includes(item.level));
      (item.level==='high'?high:low).push(mac(secret,'sender',item.key));
    }
  }
  const body={account:mac(secret,'registration',mail),enabled,done:done.sort(),high:high.sort(),low:low.sort()};
  const seq=Math.max(at,(previous?.seq||0)+1);
  // Even if the relay missed "off", the next enabled snapshot starts a new history.
  const epoch=(previous?.v===2||previous?.v===3)&&previous.enabled===enabled?previous.epoch:mac(secret,'epoch',seq);
  // Rebuilding a lost local queue must never downgrade a v3 installation.
  const v=3;
  Object.assign(body,{v,epoch,jobs,rules});
  const tag=mac(secret,'body',body);
  if(previous?.tag===tag&&previous.at<=at&&at-previous.at<6*hour)return previous;
  return {...body,tag,seq,at,signature:mac(secret,'snapshot',[seq,at,tag])};
}
function verify(secret,mail,value){
  const {account,enabled,done,high,low,tag,seq,at,signature}=value;
  const body={account,enabled,done,high,low};
  if(value.v===2||value.v===3){
    const {v,epoch,jobs,rules}=value;
    valid(hex(epoch)&&Array.isArray(jobs)&&jobs.length<=5000&&Array.isArray(rules)&&rules.length<=2000);
    valid(enabled||!(jobs.length+rules.length));
    for(const entry of jobs){
      valid(Array.isArray(entry)&&(entry.length===5||v===3&&entry.length===6));
      if(entry.length===6)valid(!entry[4]&&typeof entry[5]==='string'&&/^20\d\d-\d\d-\d\d$/.test(entry[5])&&
        Number.isFinite(Date.parse(entry[5]))&&new Date(entry[5]).toISOString().slice(0,10)===entry[5]);
      const [id,ref,k,due,closed]=entry;
      valid(hex(id)&&hex(ref)&&Number.isInteger(k)&&!!kinds[k]&&typeof closed==='boolean'&&
        typeof due==='string'&&(!due||/^20\d\d-\d\d-\d\d$/.test(due)));
    }
    for(const r of rules)valid(Array.isArray(r)&&r.length===2&&hex(r[0])&&Number.isInteger(r[1])&&!!choices[r[1]]);
    Object.assign(body,{v,epoch,jobs,rules});
  }
  valid(Object.keys(value).length===Object.keys(body).length+4&&account===mac(secret,'registration',mail)&&typeof enabled==='boolean');
  valid([seq,at].every(n=>Number.isSafeInteger(n)&&n>0)&&seq>=at);
  for(const ids of [done,high,low])valid(Array.isArray(ids)&&ids.length<=5000&&ids.every(hex));
  valid(enabled||!(done.length+high.length+low.length));
  valid(tag===mac(secret,'body',body)&&signature===mac(secret,'snapshot',[seq,at,tag]));
  return value;
}
function publish({folder,secrets,member,department,state,current,now=Date.now,io}){
  const pairing=path.join(folder,'mail-pairing.bin'),out=path.join(folder,'mail-state.json');
  try{
    if(!io.existsSync(pairing))return 'unpaired';
    valid(current()&&secrets.available()&&io.statSync(pairing).size<=16384);
    const cfg=JSON.parse(secrets.decrypt(io.readFileSync(pairing)));
    valid(member===cfg.member&&department===cfg.department&&hex(cfg.mail)&&hex(cfg.secret));
    const same=state&&state.member===member&&state.department===department&&state.key===cfg.key;
    let old;
    if(io.existsSync(out)){
      const stat=io.lstatSync(out);
      valid(stat.isFile()&&stat.size<=2400000);
      const raw=io.readFileSync(out,'utf8');
      // Only this derived queue can be rebuilt. Never trust a counter from an invalid packet.
      try{old=verify(cfg.secret,cfg.mail,JSON.parse(raw));}
      catch{old=undefined;}
    }
    const next=packet(cfg.secret,cfg.mail,same?state:null,now(),old);
    if(next===old)return 'unchanged';
    verify(cfg.secret,cfg.mail,next);
    valid(Buffer.byteLength(JSON.stringify(next))<=2400000);
    const tmp=out+'.'+randomUUID()+'.tmp';
    try{
      valid(current());
      io.writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600,flush:true});
      valid(current());
      io.renameSync(tmp,out);
    }finally{try{io.unlinkSync(tmp);}catch{}}
    return 'queued';
  }catch{return 'unavailable';}
}
function permitsFiles({folder,io,secrets,member,department,key}){
  try{
    const file=path.join(folder,'mail-pairing.bin');
    if(!io.existsSync(file)||!secrets.available()||io.statSync(file).size>16384)return false;
    const cfg=JSON.parse(secrets.decrypt(io.readFileSync(file)));
    return cfg.member===member&&cfg.department===department&&cfg.key===key&&hex(cfg.secret)&&hex(cfg.mail);
  }catch{return false;}
}
module.exports={mac,packet,verify,taskToken,record,permitsFiles,publish};
