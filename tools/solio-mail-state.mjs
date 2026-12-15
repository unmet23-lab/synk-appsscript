// Receive one full, authenticated snapshot from the paired Windows installation.
// No email text, headers, tokens, message IDs or addresses are accepted.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import outbox from '../desktop/src/office-mail-outbox.cjs';
import insights from '../desktop/src/office-mail-insights.cjs';
const DAY=86400000;
const valid=flag=>{if(!flag)throw Error('STATE_INVALID');};
export function read(file){
  try{
    const stat=fs.lstatSync(file);
    valid(stat.isFile()&&stat.size<=(path.basename(file)==='slot.json'?12000000:2400000));
    return JSON.parse(fs.readFileSync(file,'utf8'));
  }catch(e){if(e.code!=='ENOENT')throw e;}
}
export function put(file,value){
  const tmp=file+'.'+randomUUID()+'.tmp';
  try{
    fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600,flush:true});
    fs.renameSync(tmp,file);
  }finally{try{fs.unlinkSync(tmp);}catch{}}
}
export function accept(dir,value,now=Date.now()){
  const {secret,mail}=read(path.join(dir,'device.json'));
  valid(insights.hex(mail)&&insights.hex(secret));
  outbox.verify(secret,mail,value);
  const file=path.join(dir,'snapshot.json'),last=read(file);
  if(last){
    outbox.verify(secret,mail,last);
    if(last.signature===value.signature)return 'KNOWN';
    valid(value.seq>last.seq&&(value.v??1)>=(last.v??1));
  }
  valid(value.at<=now+300000&&now-value.at<DAY);
  put(file,value);
  return 'UPDATED';
}
// Shipment keys are scoped to the one paired device. The signing secret never
// enters the report, its history, or the notification transport.
export function profile(dir,account,now=Date.now()){
  const {secret,mail}=read(path.join(dir,'device.json'));
  valid(mail===account&&insights.hex(mail)&&insights.hex(secret));
  const raw=read(path.join(dir,'snapshot.json'));
  const snap=raw&&outbox.verify(secret,mail,raw);
  const current=snap?.enabled&&snap.at<=now+300000&&now-snap.at<7*DAY;
  const data=current?snap:null;
  // v2 holds durable per-original choices and explicit completions. Only
  // sender preferences and the sync freshness indicator expire at day 7.
  const stable=(snap?.v===2||snap?.v===3)&&snap.enabled&&snap.at<=now+300000?snap:data;
  const rules=new Map(stable?.rules||[]),done=new Set(stable?.done||[]);
  for(const [id,,,,closed] of stable?.jobs||[])if(closed)done.add(id);
  const high=new Set(data?.high||[]),low=new Set(data?.low||[]);
  return {
    epoch:snap?.epoch||outbox.mac(secret,'epoch','legacy'),
    seq:snap?.seq||0,at:data?.at||0,registered:!!snap?.enabled,
    jobs:stable?.jobs||[],rules:stable?.rules||[],
    task:t=>outbox.record(secret,t),
    ref:key=>outbox.mac(secret,'source',key),
    completed:t=>done.has(outbox.taskToken(secret,t)),
    correction:key=>rules.get(outbox.mac(secret,'source',key))||0,
    priority:key=>{
      const token=outbox.mac(secret,'sender',key);
      return high.has(token)?'high':low.has(token)?'low':'normal';
    }
  };
}
export function lookup(dir,account,now=Date.now()){
  try{
    const {secret,mail}=read(path.join(dir,'device.json'));
    valid(mail===account&&insights.hex(mail));
    const snap=outbox.verify(secret,mail,read(path.join(dir,'snapshot.json')));
    if(!snap.enabled)return null;
    valid(snap.at<=now+300000&&now-snap.at<7*DAY);
    const done=new Set(snap.done),high=new Set(snap.high),low=new Set(snap.low);
    return {at:snap.at,completed:task=>done.has(outbox.taskToken(secret,task)),priority:key=>{
      const token=outbox.mac(secret,'sender',key);
      return high.has(token)?'high':low.has(token)?'low':'normal';
    }};
  }catch{return null;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(fs.realpathSync(process.argv[1])).href){
  try{
    valid(process.argv[2]==='--receive');
    const chunks=[];let total=0;
    for await(const chunk of process.stdin){total+=chunk.length;valid(total<=2400000);chunks.push(chunk);}
    console.log(accept('/var/lib/solio-brief',JSON.parse(Buffer.concat(chunks).toString('utf8'))));
  }catch{console.error('SYNC_REJECTED');process.exitCode=1;}
}
