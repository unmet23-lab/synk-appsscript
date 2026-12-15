'use strict';
// This module has no networking, account credentials or external command entry point.
// An operator must pair one encrypted company mailbox before it produces any files.
const {createHmac,randomUUID}=require('node:crypto');
const path=require('node:path');
const {hex}=require('./office-mail-insights.cjs');
const hour=3600000;
const valid=ok=>{if(!ok)throw Error('INVALID_MAIL_SNAPSHOT');};
function mac(secret,purpose,value){
  valid(hex(secret));
  return createHmac('sha256',Buffer.from(secret,'hex')).update(JSON.stringify(['mail-v1',purpose,value])).digest('hex');
}
function taskToken(secret,item){
  const {provider,sourceId}=item.source||{};
  valid(provider==='gmail'&&typeof sourceId==='string'&&/^[a-f0-9]{1,40}$/i.test(sourceId)&&
    ['답장 필요','직접 처리','영업 검토','후속 연락'].includes(item.kind));
  return mac(secret,'task',[sourceId,item.kind]);
}
function packet(secret,mail,state,at,previous){
  const enabled=state?.on===true,done=[],high=[],low=[];
  if(enabled){
    for(const item of state.work)if(item.done&&item.source?.provider==='gmail'&&Date.parse(item.date)>=at-9*24*hour)
      done.push(taskToken(secret,item));
    for(const item of state.priorities||[]){
      valid(hex(item.key)&&['high','low'].includes(item.level));
      (item.level==='high'?high:low).push(mac(secret,'sender',item.key));
    }
  }
  const body={account:mac(secret,'registration',mail),enabled,done:done.sort(),high:high.sort(),low:low.sort()};
  const tag=mac(secret,'body',body);
  if(previous?.tag===tag&&previous.at<=at&&at-previous.at<6*hour)return previous;
  const seq=Math.max(at,(previous?.seq||0)+1);
  return {...body,tag,seq,at,signature:mac(secret,'snapshot',[seq,at,tag])};
}
function verify(secret,mail,value){
  const {account,enabled,done,high,low,tag,seq,at,signature}=value;
  valid(Object.keys(value).length===9&&account===mac(secret,'registration',mail)&&typeof enabled==='boolean');
  valid([seq,at].every(n=>Number.isSafeInteger(n)&&n>0)&&seq>=at);
  for(const ids of [done,high,low])valid(Array.isArray(ids)&&ids.length<=5000&&ids.every(hex));
  valid(enabled||!(done.length+high.length+low.length));
  valid(tag===mac(secret,'body',{account,enabled,done,high,low})&&signature===mac(secret,'snapshot',[seq,at,tag]));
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
      valid(stat.isFile()&&stat.size<=800000);
      const raw=io.readFileSync(out,'utf8');
      // Only this derived queue can be rebuilt. Never trust a counter from an invalid packet.
      try{old=verify(cfg.secret,cfg.mail,JSON.parse(raw));}
      catch{old=undefined;}
    }
    const next=packet(cfg.secret,cfg.mail,same?state:null,now(),old);
    if(next===old)return 'unchanged';
    verify(cfg.secret,cfg.mail,next);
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
module.exports={mac,packet,verify,taskToken,publish};
