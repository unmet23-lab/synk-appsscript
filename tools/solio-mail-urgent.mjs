import path from 'node:path';
import {read,put} from './solio-mail-state.mjs';
const minute=60000,day=1440*minute;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const valid=ok=>{if(!ok)throw Error('INVALID_URGENT_STATE');};
const stamp=v=>Number.isSafeInteger(v)&&v>=0;
function load(dir,account){
  const file=path.join(dir,'urgent.json');
  valid(hex(account));
  const state=read(file);
  if(!state)return {file};
  const {start,through,seen,unknown}=state;
  valid(state.account===account&&stamp(start)&&stamp(through)&&start<=through&&stamp(unknown));
  valid(Array.isArray(seen)&&seen.length<=6000&&seen.every(e=>Array.isArray(e)&&e.length===2&&hex(e[0])&&stamp(e[1])));
  return {file,state};
}
export function uncertain(dir,account,at=Date.now()){
  // A damaged urgent cursor must not take down the regular report.
  try{
    const last=load(dir,account).state?.unknown;
    return !!last&&last>=at-day;
  }catch{return true;}
}
// A dedicated systemd instance holds urgent.lock. Never share the normal slot
// or advance the cursor after an incomplete Gmail scan.
export async function urgent({dir,account,collect,send,off,now=Date.now}){
  const at=now();
  valid(stamp(at));
  if(off())return 'OFF';
  const {file,state}=load(dir,account);
  if(!state){
    put(file,{account,start:at,through:at,seen:[],unknown:0});
    return 'OK';
  }
  if(state.through>at)return 'RETRY';
  const since=Math.max(state.start,state.through-10*minute,at-day);
  const matches=await collect(since,at);
  if(off())return 'OFF';
  valid(Array.isArray(matches));
  const seen=new Map(state.seen.filter(([,time])=>time>=since));
  const fresh=new Set();
  for(const item of matches){
    valid(hex(item?.key)&&stamp(item.at));
    if(item.at<since||item.at>at||seen.has(item.key))continue;
    fresh.add(item.key);
    seen.set(item.key,item.at);
  }
  valid(seen.size<=6000);
  const next={account,start:state.start,through:at,seen:[...seen],unknown:state.unknown};
  if(!fresh.size){put(file,next);return 'OK';}
  const text='솔리오 메일 비서\n새로 온 긴급 메일 '+fresh.size+'건';
  if(off())return 'OFF';
  // Persist before network I/O. A crash here is indistinguishable from a
  // successful delivery with a lost acknowledgement. Do not repeat the batch.
  put(file,{...next,unknown:at});
  if(off()){put(file,state);return 'OFF';}
  let sent;
  try{sent=await send(text);}
  catch(error){
    if(!['EAI_AGAIN','ENOTFOUND','ENETUNREACH','ECONNREFUSED'].includes(error?.cause?.code))return 'UNKNOWN';
    sent=false;
  }
  if(sent===false){put(file,state);return 'RETRY';}
  if(sent!==true)return 'UNKNOWN';
  put(file,next);
  return 'SENT';
}
