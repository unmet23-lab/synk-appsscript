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
    valid(stat.isFile()&&stat.size<=800000);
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
    valid(value.seq>last.seq);
  }
  valid(value.at<=now+300000&&now-value.at<DAY);
  put(file,value);
  return 'UPDATED';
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
    for await(const chunk of process.stdin){total+=chunk.length;valid(total<=800000);chunks.push(chunk);}
    console.log(accept('/var/lib/solio-brief',JSON.parse(Buffer.concat(chunks).toString('utf8'))));
  }catch{console.error('SYNC_REJECTED');process.exitCode=1;}
}
