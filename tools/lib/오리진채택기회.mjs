// 구현 담당자가 실제로 받은 추천만 기회로 센다. 일반 조회, 화면 표시 가능 여부와 채택 증거는 독립이다.
import { 이름 as 결정모델 } from './오리진Decision2.mjs';

import {조회일치,맡음} from './세션별추천.mjs';
const 날짜=t=>new Date(t+32400000).toISOString().slice(0,10);
const 키=/^[0-9a-f]{16}$/;
const 엔진=['taste','fluency','motif','guard'];
const 일반=['원인','사례','개선'];
const 합=(rows,f)=>rows.reduce((n,x)=>n+f(x),0);

// 읽기 명령은 판을 바꾸지 않는다. 담당자가 실제 받은 줄을 같은 작업의 적기 기록으로 남긴다.
export function 구현기록(장,근거,기준,ms) {
  if (장?.머리?.상태!=='만드는중' || !기준?.날 || !근거?.length) return undefined;
  const codes=[...new Set(근거.map(x=>x.코드))];
  if (!codes.every(x=>키.test(x))) return undefined;
  return {조회문구:'판단조회 '+기준.날+' '+ms+' '+codes.join(','),
    미채택문구:codes.map(x=>'판단미채택 '+x)};
}

function 출처(r,d,판단,지문) {
  // 같은 모델이 여러 종류의 점검을 해도 모델은 하나다. 배치에 모델 이름만 남아 있으면 출처로 쓰지 않는다.
  if (엔진.includes(r.구분)) {
    const x=d.목록?.find(a=>a.종류===r.구분);
    if (x?.우선점검 && 지문(r.id,r.구분,x.판단,x.우선점검,null)===r.코드) {
      if (x.판단==='자체 대조') return '자체 규칙';
      if (x.판단==='추천' && d.모델===결정모델) return 결정모델;
    }
  } else if (일반.includes(r.구분) && 판단?.상태==='성공' && 판단.모델===결정모델) {
    for (const a of 판단.목록??[]) {
      if (a?.결과!=='제안'||a.구분!==r.구분||a.대상!==(r.구분==='원인'?r.유형:r.id)) continue;
      const 유형=a.구분==='사례'?null:a.구분==='원인'?a.대상:a.선택;
      if (지문(r.id,a.구분,a.선택,a.내용,유형)===r.코드) return 결정모델;
    }
  }
  return '출처 미확인';
}

function 대조(r,장,날별,ms) {
  let 만드는중=false,시작=0,착수=false,미조회=false,전달=null,거절=false;
  for (const [i,e] of (장?.전체기록??[]).entries()) {
    if (!Number.isFinite(e.ms) || e.ms>ms) continue;
    if (e.종류==='상태') {
      if (만드는중 && e.ms+60000>r.처음) 착수=true;
      만드는중=e.상태==='만드는중';
      시작=e.ms;
      continue;
    }
    if (!만드는중 || e.종류!=='적음' || e.ms+60000<=r.처음) continue;
    if (e.글==='판단미조회') 미조회=true;
    if (전달 && e.글==='판단미채택 '+r.코드) 거절=true;
    const m=/^판단조회 (\d{4}-\d\d-\d\d) (\d{13}) ([0-9a-f]{16}(?:,[0-9a-f]{16})*)$/.exec(e.글??'');
    if (!m || !m[3].split(',').includes(r.코드)) continue;
    const t=Number(m[2]);
    if (!조회일치(m[1],t,시작,e,날별,ms)) continue;
    if (전달) continue;
    전달={시각:t,순서:i,날:m[1]};
  }
  착수 ||= 만드는중;
  const 채택=r.상태==='적용';
  if (채택 && 전달 && !(전달.순서<r.순서 && 전달.시각<=r.커밋시각)) 전달=null;
  const 별도적용=채택 && 맡음(장?.전체기록?.slice(0,r.순서).findLast(e=>e.종류==='상태'));
  const 경로일치=채택 && 전달 && !별도적용 && r.다른세션?.활용!=='확인';
  let 상태;
  if (채택) 상태=경로일치?'채택':'채택 경로 미확인';
  else if (r.상태==='철회') 상태='철회';
  else if (r.상태==='근거 확인 필요') 상태='적용 근거 부족';
  else if (전달) 상태=거절?'검토 후 미채택':'조회 후 결정 미확인';
  else if (미조회) 상태='미조회 명시';
  else if (착수 || r.진행==='만드는중' || r.진행==='검수중') 상태='조회 여부 미확인';
  else if (r.유효==='담당 확인 필요') 상태='담당 확인 필요';
  else if (r.별도담당) 상태='다른 세션 담당';
  else if (r.진행==='보류') 상태='작업 보류';
  else if (r.진행==='설계중') 상태='설계 중';
  else if (r.진행==='기획됨') 상태='구현 대기';
  else 상태='기회 미확인';
  return {상태,전달:!!전달,기준일:전달?.날??null,채택:!!경로일치};
}

function 요약(rows) {
  const 기회=rows.filter(x=>x.사용.전달);
  const 채택=기회.filter(x=>x.사용.채택);
  const 중복제외=new Map(),지적=new Map();
  for (const x of 채택) {
    const a=중복제외.get(x.id);
    if (!a || a.순서>x.순서) 중복제외.set(x.id,x);
    if (!x.지적대조 || !x.후속검수자료) continue;
    const k=x.id+'/'+x.유형, 이전=지적.get(k);
    if (!이전 || 이전.순서>x.순서) 지적.set(k,x);
  }
  const 검수=[...중복제외.values()].filter(x=>x.검수);
  const 대조=[...지적.values()];
  const 사유={};
  for (const x of rows) 사유[x.사용.상태]=(사유[x.사용.상태]??0)+1;
  const 수정=합(검수,x=>x.검수.수정횟수);
  const 짝=대조.filter(x=>x.이전검수자료);
  const 비교=검수.filter(x=>x.이전검수?.검수 && !x.이전검수.미통과 && !x.검수.미통과);
  const 평균=k=>합(비교,x=>x[k].수정횟수)/합(비교,x=>x[k].검수);
  return {추천:rows.length,현재유효:rows.filter(x=>x.유효==='현재 유효').length,
    다른세션추천:rows.filter(x=>x.다른세션).length,다른세션활용확인:rows.filter(x=>x.다른세션?.활용==='확인').length,
    기회:기회.length,채택:채택.length,채택률:기회.length?채택.length/기회.length:null,
    채택작업:중복제외.size,검수작업:검수.length,수정횟수:검수.length?수정:null,
    검수작업당수정:검수.length?수정/검수.length:null,미통과:검수.length?합(검수,x=>x.검수.미통과):null,
    첫통과:검수.length?합(검수,x=>x.검수.첫통과):null,
    수정전후:비교.length?{작업:비교.length,검수당적용전:평균('이전검수'),검수당적용후:평균('검수')}:null,
    동일유형전후:짝.length?{작업유형:짝.length,적용전:합(짝,x=>x.지적대조.적용전),
      적용후:합(짝,x=>x.지적대조.적용후)}:null,
    대조작업유형:대조.length,재지적:대조.length?합(대조,x=>x.지적대조.적용후):null,
    관련지적후보작업:new Set(채택.filter(x=>x.관련지적후보?.적용후>0).map(x=>x.id)).size,사유};
}

// 같은 코드가 여러 날에 반복되더라도 기회와 채택은 한 번이다. 마감 뒤 상태가 바뀌어도 과거의 전달은 보존한다.
export function 추천날짜표(집계,일별,판단일별,ms,지문) {
  const 판단표=new Map(판단일별.map(x=>[x.날,x]));
  const 날짜표=new Map();
  for (const d of 일별) {
    const t=Date.parse(d.연결시각??d.시각);
    if (!(t<=ms && d.날>=집계.시작 && 날짜(t)===d.날) || d.연결상태 || !Array.isArray(d.연결)) continue;
    for (const r of d.연결) {
      const k=r.id+'/'+r.코드;
      if (!날짜표.has(k)) 날짜표.set(k,new Map());
      날짜표.get(k).set(d.날,{연결:t,모델:출처(r,d,판단표.get(d.날),지문)});
    }
  }
  return 날짜표;
}

export function 기여집계(집계,장들,일별,판단일별,ms,지문,누락찾기,이력=new Map(),자료상태,
  날짜표=추천날짜표(집계,일별,판단일별,ms,지문)) {
  const 장표=new Map(장들.map(x=>[x.id,x]));
  const 목록=집계.목록.map(x=>{
    const 날짜들=날짜표.get(x.id+'/'+x.코드)??new Map();
    const 사용=대조(x,장표.get(x.id),날짜들,ms);
    const 모델=날짜들.get(사용.기준일??날짜(x.처음))?.모델??'출처 미확인';
    if (x.다른세션) x.다른세션.모델=날짜들.get(x.다른세션.사용.기준일??날짜(x.처음))?.모델??'출처 미확인';
    const 기록=자료상태==='정상'&&사용.채택?이력.get(x.id)?.검수시각??[]:[];
    return {...x,모델,사용,이전검수자료:기록.some(t=>t<x.적용시각),
      후속검수자료:기록.some(t=>t>=x.적용시각+60000 && t<=ms)};
  });
  const 누락=누락찾기(목록.filter(x=>x.상태==='적용 미확인'));
  for (const x of 목록) {
    const 커밋=누락.후보.get(x.id+'/'+x.코드);
    if (!커밋) continue;
    x.사용.기존판정=x.사용.상태;
    x.사용.상태='적용 기록 누락 후보';
    x.사용.후보커밋=커밋;
  }
  const 그룹=key=>Object.fromEntries([...new Set(목록.map(key))].map(k=>[k,요약(목록.filter(x=>key(x)===k))]));
  return {경로비교:경로대조(목록),채택기회:요약(목록),누락대조:누락.상태,모델별:그룹(x=>x.모델),경로별:그룹(x=>x.구분),목록};
}
// 두 경로 모두 추천은 작업과 코드마다 한 번, 수정은 처음 채택한 작업마다 한 번만 센다.
// 일반 구현은 판의 통과 기록, 다른 세션은 검수 파일이 일치한 커밋의 담당자 확인 횟수다.
function 비교요약(목록,별도) {
  const 전달=목록.map(x=>({x,u:별도?x.다른세션?.사용:x.사용})).filter(({u})=>u?.전달);
  const 채택=전달.filter(({u})=>u.채택);
  const 작업=new Map();
  for (const {x,u} of 채택) {
    const 기존=작업.get(x.id);
    if (!기존 || 기존.순서>x.순서) {
      const 검수=x.검수;
      const 수=별도?u.수정횟수:검수?.검수 && !검수.미통과?검수.수정횟수:null;
      작업.set(x.id,{순서:x.순서,수});
    }
  }
  const 확인=[...작업.values()].filter(x=>Number.isSafeInteger(x.수));
  const 수정=확인.length?합(확인,x=>x.수):null;
  const 수=k=>전달.filter(({u})=>u.상태===k).length;
  return {전달:전달.length,채택:채택.length,채택률:전달.length?채택.length/전달.length:null,
    검토후미채택:수('검토 후 미채택'),결정미확인:수('조회 후 결정 미확인'),철회:수('철회'),
    채택작업:작업.size,수정확인작업:확인.length,수정횟수:수정,작업당수정:확인.length?수정/확인.length:null};
}

function 경로대조(목록) {
  const 외부=목록.filter(x=>x.다른세션);
  return {일반구현:비교요약(목록,false),다른세션:{...비교요약(외부,true),
    표시가능:외부.filter(x=>x.다른세션.표시가능).length,
    조회미확인:외부.filter(x=>!x.다른세션.사용.전달).length},
    모델별:Object.fromEntries([...new Set(목록.flatMap(x=>[x.모델,x.다른세션?.모델]).filter(Boolean))].map(k=>[k,{
      일반구현:비교요약(목록.filter(x=>x.모델===k),false),
      다른세션:비교요약(외부.filter(x=>x.다른세션.모델===k),true)}]))};
}
