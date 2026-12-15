import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {put,read} from './solio-mail-state.mjs';

// Evaluate the last due slot in Korea, including the previous evening after midnight.
export function expected(at){
  const day=new Date(at+9*3600000);
  const hour=day.getUTCHours();
  if(hour<9)day.setUTCDate(day.getUTCDate()-1);
  day.setUTCHours(hour<9||hour>=17?17:9,0,0,0);
  const key=day.toISOString().slice(0,13).replace('T',' ');
  return {key,minutes:Math.floor((at+9*3600000-day.getTime())/60000)};
}

// An intentional pause must not look like a missed delivery when the operator resumes.
export function permitted(dir,at,paused,mode){
  // Only the scheduled report can record a skipped slot. Once any attempt
  // started, pausing later retries cannot suppress a real failure.
  if(mode==='run'){
    const {key,minutes}=expected(at);
    if(!paused)put(path.join(dir,'attempted.json'),{key});
    else if(minutes>=50&&minutes<58)put(path.join(dir,'paused.json'),{key});
  }
  return !paused;
}

function beforeRequest(e){
  if(e instanceof AggregateError)return e.errors.length>0&&e.errors.every(beforeRequest);
  if(e?.syscall==='connect')return true;
  return ['EAI_AGAIN','ENOTFOUND','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT'].includes(e?.code);
}

export async function watch({at,now=Date.now,dir,off,send}){
  if(off())return 'OFF';
  const {key,minutes}=expected(at);
  if(minutes<15)return 'EARLY';
  const file=path.join(dir,'warning.json');
  const last=read(file);
  if(last&&last.key>key)return 'CLOCK';
  let slot;
  try{slot=read(path.join(dir,'slot.json'));}catch{slot={key,state:'sending'};}
  if(slot?.key>key)return 'CLOCK';
  if(slot?.key===key&&slot.state==='sent')return 'OK';
  const uncertain=slot?.key===key&&slot.state==='sending';
  if(slot?.key!==key&&last?.key!==key&&read(path.join(dir,'paused.json'))?.key===key&&
     read(path.join(dir,'attempted.json'))?.key!==key)return 'PAUSED';
  // Grace period for scheduled retries. Alert as soon as the receipt is uncertain.
  if(minutes<58&&!uncertain)return 'RETRY_PENDING';
  // Never resend an uncertain report. An alert whose own receipt is missing can
  // be followed by one distinct status check in a later hour, never in a loop.
  const same=last?.key===key;
  if(same&&['sent','followup'].includes(last.state))return 'KNOWN';
  const follow=!!(same&&['sending','followRetry'].includes(last.state));
  // Allow up to five minutes of skew from service startup and the shared lock.
  if(follow&&minutes-(last.minute??minutes)<55)return 'PENDING';
  if(off()||expected(now()).key!==key)return 'SKIP';
  const text='솔리오 메일 비서 '+key+'시\n'+(follow?'이전 알림의 접수 여부가 불분명해 보고 상태를 다시 확인했습니다.\n':'')+(uncertain?
    '보고 접수 여부를 확인하지 못했습니다. 중복을 막기 위해 다시 보내지 않았습니다.':
    '정기 보고가 도착하지 않았습니다. 메일 연결과 예약 실행을 확인해 주세요.');
  put(file,{key,state:follow?'followup':'sending',minute:minutes});
  let confirmed;
  try{confirmed=await send(text);}
  catch(e){
    // Retry only when the request could not have reached the destination.
    if(!beforeRequest(e.cause))throw e;
    confirmed=false;
  }
  if(!confirmed){put(file,{key,state:follow?'followRetry':'retry',minute:minutes});return 'RETRY';}
  put(file,{key,state:'sent'});
  return 'WARNED';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(fs.realpathSync(process.argv[1])).href){
  try{
    if(process.argv[2]!=='--condition'||process.env.STATE_DIRECTORY!=='/var/lib/solio-brief')throw Error();
    const mode=process.argv[3];
    if(!['run','watch','check','urgent'].includes(mode))throw Error();
    if(!permitted(process.env.STATE_DIRECTORY,Date.now(),off(),mode))process.exitCode=1;
  }catch{process.exitCode=255;}
}
export function off(){
  for(const x of ['off','off.install','off.solio-mail']){
    try{fs.lstatSync('/etc/synk-auto/'+x);return true;}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return false;
}
