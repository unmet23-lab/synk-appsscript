import fs from 'node:fs';
import path from 'node:path';
import {seoul} from './선별.mjs';
import {reasons} from './성과.mjs';

const requests=['가격','신청','제작의뢰','체험','사용법','사업문의'];
const stages=['문의','상담','계약'];
const count=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000;
const only=(o,keys,min)=>Object.fromEntries(keys.filter(k=>count(o?.[k])&&o[k]>=min).map(k=>[k,o[k]]));
function valid(e,source,day,now){
  if(!source||typeof e.at!=='string'||!/^\d{4}-\d\d-\d\d$/.test(e.at)||e.at<source.date||e.at>day||
     !Number.isFinite(Date.parse(e.at))||new Date(e.at).toISOString().slice(0,10)!==e.at)return false;
  if(e.time===undefined)return true; // 구판은 날짜까지만 확인된다.
  const ms=Date.parse(e.time);
  return typeof e.time==='string'&&Number.isFinite(ms)&&ms<=now&&new Date(ms).toISOString()===e.time&&seoul(ms)===e.at;
}
export function measure(leads,events,day,now=Date.now()){
  const conversion=Object.fromEntries(['그록','뮤즈','공통'].map(k=>[k,{후보:0,문의:0,상담:0,계약:0}]));
  const seen=new Set(),lost=new Map();
  for(const x of leads.values())conversion[x.owner].후보++;
  for(const e of events){
    const source=leads.get(e.id);
    if(!valid(e,source,day,now))continue;
    if(e.stage==='거절'){
      const reason=reasons.includes(e.reason)?e.reason:'미분류';
      const old=lost.get(e.id);
      lost.set(e.id,!old||old===reason?reason:'미분류');
    }
    if(!stages.includes(e.stage)||seen.has(e.id+e.stage))continue;
    seen.add(e.id+e.stage);
    conversion[source.owner][e.stage]++;
  }
  const rejection={};
  for(const r of lost.values())rejection[r]=(rejection[r]||0)+1;
  const lines=['','## 최근 30일 발굴 후보의 실제 전환','',
    '기간 안에서 처음 확인한 출처를 기준으로 같은 후보를 단계마다 한 번씩 셉니다. 기록이 없는 단계는 추정하지 않습니다.',''];
  for(const [owner,v] of Object.entries(conversion)){
    const result=stages.map(k=>k+' '+v[k]+'/'+v.후보+'건 ('+(100*v[k]/v.후보).toFixed(1)+'%)');
    if(v.후보||owner!=='공통')lines.push('- '+owner+'  '+(v.후보?result.join(', '):'비교할 후보 없음'));
  }
  return {conversion,rejection,lines};
}
export function digest(rejection,repeat,verdict){
  return {거절30일:only(rejection,[...reasons,'미분류'],1),반복요청7일:repeat==null?null:only(repeat,requests,2),
    뮤즈검토:['검토','수정','보류'].includes(verdict)?verdict:null};
}
export function yesterday(dir,date){
  try{
    const value=JSON.parse(fs.readFileSync(path.join(dir,date+'.요약.json'),'utf8'));
    if(value.date!==date||!value.feedback)return null;
    const x=value.feedback;
    return digest(x.거절30일,x.반복요청7일,value.owner==='뮤즈'?x.뮤즈검토:null);
  }catch{return null;}
}
export function direction(f){
  if(!f)return '전날 자료 미수신';
  const priority=(obj)=>Object.entries(obj||{}).filter(([k])=>k!=='미분류').sort((a,b)=>b[1]-a[1])[0]?.[0];
  const reason=priority(f.거절30일),request=priority(f.반복요청7일);
  return [reason&&'거절 사유 중 '+reason+' 조건을 먼저 확인',request&&request+' 요청의 실제 수요 확인',
    f.뮤즈검토==='수정'||f.뮤즈검토==='보류'?'전날 제안 재사용 전 보류 조건 재점검':null].filter(Boolean).join(', ')||'확인된 우선순위 없음';
}
