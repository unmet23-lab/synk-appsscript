// 관찰은 증빙 번호만 사용한다. 체험 파일 생성, 내부 조작 또는 조사 카드 수로 고객 행동을 추정하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,key,seoul} from './선별.mjs';
import {eventTime} from './성과.mjs';
import locks from '../lib/backup-primitives.cjs';
const stages=['발견','체험','재사용','문의','상담','계약'];
const ledger=root=>path.join(root,'발견확인.jsonl');
function rows(root){
  if(!fs.existsSync(ledger(root)))return [];
  return fs.readFileSync(ledger(root),'utf8').split(/\r?\n/).map((s,i)=>{
    if(!s.trim())return null;
    try{return JSON.parse(s);}
    catch(e){e.discoveryFile='발견확인.jsonl '+(i+1)+'행';throw e;}
  }).filter(Boolean);
}
function accept(list,r,now){
  if(!r||!['공개',...stages].includes(r.stage)||!Number.isSafeInteger(r.ms)||r.ms>now||
     ![r.id,r.token].every(x=>typeof x==='string'&&/^[a-f0-9]{16}$/.test(x)))return false;
  const own=list.filter(a=>a.id===r.id),start=own.find(a=>a.stage==='공개');
  if(list.some(a=>a.token===r.token))return false;
  if(r.stage==='공개')return !start;
  if(!start||r.ms<start.ms||!/^[a-f0-9]{16}$/.test(r.caseId))return false;
  if(own.some(a=>a.stage===r.stage&&a.caseId===r.caseId))return false;
  if(r.stage==='재사용'&&!own.some(a=>a.caseId===r.caseId&&a.stage==='체험'&&a.ms<r.ms))return false;
  return true;
}
export function observe(root,[day,id,stage,at,receipt,session],now=Date.now()){
  // 공개는 이미 승인되어 실행한 일을 기록할 뿐, 이 명령으로 발송하거나 공개하지 않는다.
  const code=s=>typeof s==='string'&&/^[a-z][a-z0-9_-]{5,48}$/i.test(s);
  const ms=eventTime(at,now);
  if(!at||!/^20\d\d-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||
    seoul(ms)<day||!code(receipt)||(stage==='공개'?session!==undefined:!code(session)))throw Error('실험 시각과 확인 번호 점검');
  const pick=JSON.parse(fs.readFileSync(path.join(root,day,'선정.json'),'utf8'));
  if(pick.day!==day||pick.id!==id)throw Error('선정된 실험 아님');
  const row={id,stage,ms,token:key(receipt.toLowerCase()),...(session?{caseId:key(session.toLowerCase())}:{})};
  const release=locks.acquireLock(path.join(root,'.discovery.lock'));
  if(!release)throw Error('기록 중');
  try{
    const list=rows(root);
    if(list.some(x=>x.token===row.token&&x.stage===stage&&x.id===id&&x.ms===ms&&x.caseId===row.caseId))return false;
    if(!accept(list,row,now))throw Error('선행 근거 또는 중복 확인');
    fs.appendFileSync(ledger(root),JSON.stringify(row)+'\n',{mode:0o600});
    return true;
  }finally{release();}
}
export function performanceOf(root,history,now){
  const valid=[],rank={lead:0,promo:0,market:0,partner:0};
  for(const r of rows(root))if(accept(valid,r,now))valid.push(r);
  const tally=entries=>Object.fromEntries(stages.map(k=>[k,entries.filter(e=>e.stage===k).length]));
  const scoped=[],reviews=[];
  for(const h of history){
    const mine=valid.filter(x=>x.id===h.id&&seoul(x.ms)>=h.day);
    const start=mine.find(x=>x.stage==='공개');
    if(!start)continue;
    scoped.push(...mine);
    const n=tally(mine);
    rank[h.desk]+=n.계약*4+n.상담*2+n.문의;
    const end=start.ms+2*DAY,early=tally(mine.filter(x=>x.ms<end));
    reviews.push({day:h.day,form:h.form,early,status:now<end?'관찰 중':early.문의||early.상담||early.계약?'수주 후속 확인':
      early.체험?'문의로 넘어가는 단계 점검':'유입과 관찰 기록 점검'});
  }
  return {rank,reviews,counts:reviews.length?tally(scoped):null};
}
