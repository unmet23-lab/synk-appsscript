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
  // 담당이 바뀌어도 같은 종류의 기회를 비교한다. 고객별 식별자는 PC에서만 사용한다.
  const lanes=Object.fromEntries(['국내수주','국내제휴','해외영상','해외기업'].map(k=>[k,{후보:0,제출:0,문의:0,회신:0,상담:0,계약:0,거절:0}]));
  const seen=new Set(),lost=new Map();
  for(const x of leads.values()){
    conversion[x.owner].후보++;
    if(Object.hasOwn(lanes,x.lane))lanes[x.lane].후보++;
  }
  for(const e of events){
    const source=leads.get(e.id);
    if(!valid(e,source,day,now))continue;
    if(e.stage==='거절'){
      const reason=reasons.includes(e.reason)?e.reason:'미분류';
      const old=lost.get(e.id);
      lost.set(e.id,!old||old===reason?reason:'미분류');
    }
    if(![...stages,'제출','회신','거절'].includes(e.stage)||seen.has(e.id+e.stage))continue;
    seen.add(e.id+e.stage);
    if(Object.hasOwn(lanes,source.lane))lanes[source.lane][e.stage]++;
    if(stages.includes(e.stage))conversion[source.owner][e.stage]++;
  }
  const rejection={};
  for(const r of lost.values())rejection[r]=(rejection[r]||0)+1;
  const lines=['','## 최근 30일 발굴 후보의 실제 전환','',
    '기간 안에서 처음 확인한 출처를 기준으로 같은 후보를 단계마다 한 번씩 셉니다. 기록이 없는 단계는 추정하지 않습니다.',''];
  for(const [owner,v] of Object.entries(conversion)){
    const result=stages.map(k=>k+' '+v[k]+'/'+v.후보+'건 ('+(100*v[k]/v.후보).toFixed(1)+'%)');
    if(v.후보||owner!=='공통')lines.push('- '+owner+'  '+(v.후보?result.join(', '):'비교할 후보 없음'));
  }
  return {conversion,rejection,lines,lanes};
}
// PC가 위험하다고 본 제안은 별도로 넘긴다. 모델의 자유 서술이나 고객 원문은 읽지 않는다.
const holds=new Map([['기획 중복','보류'],['표현과 사용 권한','보류'],['담당 채널','수정']]);
const sectors=['국내수주','국내제휴','해외영상','해외기업'];
const reactions=['계약','상담','문의'];
export function focusFromResults(lanes){
  for(const stage of reactions){
    const groups=sectors.filter(k=>count(lanes?.[k]?.[stage])&&lanes[k][stage]<=lanes[k].후보);
    if(groups.length)return {stage,groups};
  }
  return null;
}
export function digest(rejection,repeat,verdict,pc,focus){
  const out={거절30일:only(rejection,[...reasons,'미분류'],1),반복요청7일:repeat==null?null:only(repeat,requests,2),
    뮤즈검토:['검토','수정','보류'].includes(verdict)?verdict:null};
  if(holds.has(pc?.hold)&&holds.get(pc.hold)===pc.local)out.PC재검토={local:pc.local,hold:pc.hold};
  if(reactions.includes(focus?.stage)&&Array.isArray(focus.groups)){
    const groups=sectors.filter(k=>focus.groups.includes(k));
    if(groups.length)out.확인반응={stage:focus.stage,groups};
  }
  return out;
}
export function yesterday(dir,date){
  try{
    const value=JSON.parse(fs.readFileSync(path.join(dir,date+'.요약.json'),'utf8'));
    if(value.date!==date||!value.feedback)return null;
    const x=value.feedback;
    return digest(x.거절30일,x.반복요청7일,value.owner==='뮤즈'?x.뮤즈검토:null,x.PC재검토,x.확인반응);
  }catch{return null;}
}
export function direction(f){
  if(!f)return '전날 자료 미수신';
  const priority=(obj)=>Object.entries(obj||{}).filter(([k])=>k!=='미분류').sort((a,b)=>b[1]-a[1])[0]?.[0];
  const reason=priority(f.거절30일),request=priority(f.반복요청7일);
  const pc=f.PC재검토;
  const action=holds.has(pc?.hold)&&holds.get(pc.hold)===pc.local?
    'PC '+pc.local+' 사유인 '+pc.hold+' 확인 전 같은 제안 재사용 금지':null;
  const hit=f.확인반응;
  return [action,hit&&hit.groups.join(', ')+'에서 '+hit.stage+' 단계까지 확인한 조건을 다음 조사에서 대조',reason&&'거절 사유 중 '+reason+' 조건을 먼저 확인',request&&request+' 요청의 실제 수요 확인',
    f.뮤즈검토==='수정'||f.뮤즈검토==='보류'?'전날 제안 재사용 전 보류 조건 재점검':null].filter(Boolean).join(', ')||'확인된 우선순위 없음';
}
