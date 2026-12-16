// 문의, 계약은 확인 기록이 있을 때만 센다. 기존 영업 원장의 이름과 메시지는 모델에 보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,seoul} from './선별.mjs';
import {기본보관폴더} from '../영업자동화/lib/원장.mjs';
import {전체대상읽기} from '../영업자동화/lib/파서.mjs';

export const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
export function ledger(day) {
  try{
    const db=readJson(path.join(기본보관폴더(),'원장.json'));
    if(db.schema!=='synk-sales-ledger/v1')return null;
    const keys=new Map(전체대상읽기().map(r=>[r.id,r.brand]));
    const stats={};
    const inRange=x=>x&&Number.isFinite(Date.parse(x))&&seoul(Date.parse(x))<=day&&
      Date.parse(day)-Date.parse(seoul(Date.parse(x)))<14*DAY;
    for(const [id,r] of Object.entries(db.entries)) {
      const k=keys.get(id);
      if(!k)continue;
      const s=stats[k]??={대상:0,첫연락:0,회신:0};
      s.대상++;
      if(inRange(r.firstSentAt))s.첫연락++;
      if(inRange(r.repliedAt))s.회신++;
    }
    return Object.keys(stats).length?stats:null;
  }catch{return null;}
}

export function previous(root,day) {
  return fs.readdirSync(root).filter(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d<day&&Date.parse(day)-Date.parse(d)<=14*DAY)
   .sort().flatMap(d=>{
     const f=path.join(root,d,'결과.json');
     return fs.existsSync(f)?[readJson(f)]:[];
   });
}

const stages=['제외','보류','제출','회신','상담','계약','거절'];
export function record(root,id,stage,at=seoul()) {
  if(!stages.includes(stage)||!/^[a-f0-9]{16}$/.test(id))throw Error('결과입력');
  const day=fs.readdirSync(root).sort().reverse().find(d=>{
    const f=path.join(root,d,'결과.json');
    return /^\d{4}-\d\d-\d\d$/.test(d)&&fs.existsSync(f)&&readJson(f).cards.some(c=>c.id===id);
  });
  if(!day)throw Error('후보없음');
  const time=new Date().toISOString();
  fs.appendFileSync(path.join(root,'확인기록.jsonl'),JSON.stringify({at,id,stage,...(seoul(Date.parse(time))===at?{time}:{})})+'\n');
}
export function feedback(root,day) {
  const f=path.join(root,'확인기록.jsonl');
  if(!fs.existsSync(f))return [];
  return fs.readFileSync(f,'utf8').split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l))
    .filter(x=>x.at<=day&&stages.includes(x.stage)&&/^[a-f0-9]{16}$/.test(x.id));
}

export function learn(history,events,day) {
  const byId=new Map(history.flatMap(h=>h.cards).map(c=>[c.id,c]));
  const stats={};
  const blocked=new Set();
  for (const {id,stage,at} of events) {
    if(['거절','제외','제출','회신','계약','상담','보류'].includes(stage))blocked.add(id);
    const card=byId.get(id);
    if(!card||Date.parse(day)-Date.parse(at)>=14*DAY)continue;
    const k=card.product+'/'+card.role;
    const s=stats[k]??={};
    (s[stage]??=new Set()).add(id);
  }
  return {blocked,results:Object.fromEntries(Object.entries(stats).map(([k,v])=>
    [k,Object.fromEntries(Object.entries(v).map(([name,set])=>[name,set.size]))]))};
}
