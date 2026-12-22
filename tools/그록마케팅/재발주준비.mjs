// 명부의 업체와 과거 발주를 원문 URL과 발주처로 연결한다. 연락처와 거래 조건은 PC에만 남긴다.
import {buyerId} from './반복발주.mjs';
import {DAY,publicUrl} from './선별.mjs';
import {quote} from './대행사거래.mjs';

const valid=d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const rubrics={
  '광고 후반':'기본 편집과 합성 비용을 구분하고 콘티, 소스와 그래픽의 전달 형태 확인',
  '인터뷰 묶음':'원본 시간과 완성본 길이, 짧은 영상으로 자를 구간의 지정 여부 확인',
  '커머스':'편집 단가와 도입부 변형 단가, 원본 프로젝트 인계 범위 확인',
  '푸드':'레시피, 조리와 촬영을 발주처가 맡고 편집만 분리할 수 있는지 먼저 확인'
};
export function pipelineBuyers(day,seeds,history,prep=[]){
  const groups=new Map();
  for(const s of seeds){
    if(!valid(s.date)||s.date>day||Date.parse(day)-Date.parse(s.date)>180*DAY||
       !s.url||publicUrl(s.url)!==s.url||!['광고대행사','제작사','겸업'].includes(s.kind))continue;
    const buyer=buyerId(s.name,true);
    const orig=history.find(r=>r.archive&&r.buyer===buyer&&r.date===s.date&&r.url===s.url&&
      ['마감','과거 원문'].includes(r.status)&&r.repeat&&!r.pool);
    if(!orig||!buyer)continue;
    const row=groups.get(buyer)||{name:s.name,kind:s.kind,buyer,urls:[],dates:[],last:s.date};
    if(!row.urls.includes(s.url))row.urls.push(s.url);
    if(!row.dates.includes(s.date))row.dates.push(s.date);
    if(row.last<s.date)row.last=s.date;
    groups.set(buyer,row);
  }
  for(const row of groups.values()){
    const options=prep.filter(p=>p&&row.urls.includes(p.url)&&p.buyer===row.buyer&&valid(p.checked))
      .reverse().sort((a,b)=>b.checked.localeCompare(a.checked));
    for(const choice of options){
      if(!choice||!valid(choice.checked)||choice.checked>day||Date.parse(day)-Date.parse(choice.checked)>30*DAY||
         !Object.hasOwn(rubrics,choice.scope))continue;
      const {hours,extras,price,units,scope,access}=choice;
      if(!Number.isFinite(hours)||hours<=0||hours>100||!Number.isSafeInteger(extras)||extras<0||extras>10000000||
         !Number.isSafeInteger(price)||price<=0||price>100000000||!Number.isInteger(units)||units<1||units>30)continue;
      const q=quote(hours,extras);
      const margin=(price-q.cost)/price;
      row.plan={scope,cost:q.cost,price,units,margin,floor:q.unit,total:price*units,
        channel:access==='회사 대표 문의'?'회사 대표 문의 가능. 협력 접수 여부 미확인':'공식 협력 접수처 재확인',
        action:price<q.unit?'손익 보류. 작업 범위나 단가 재협의':rubrics[scope]};
      break;
    }
  }
  return [...groups.values()].sort((a,b)=>Number(b.dates.length>1)-Number(a.dates.length>1)||b.last.localeCompare(a.last));
}
// 세 자리는 반복 의뢰 확인을 우선한다. 나머지는 순환하여 새 경로와 인재풀 조사도 이어 간다.
export function rotateTargets(names,rows,index){
  const cycle=(a,i)=>a.length?a.slice(i%a.length).concat(a.slice(0,i%a.length)):[];
  const top=cycle(rows.map(x=>x.name).filter(n=>names.includes(n)),index*3).slice(0,3);
  const rest=cycle(names,index*2).filter(n=>!top.includes(n));
  return [...new Set([...top,...rest])].slice(0,5);
}
export function buyerMemo(rows,day){
  const won=n=>n.toLocaleString('ko-KR')+'원';
  const lines=['# 반복 외주 제안 준비','',day+' 한국 시각 기준. 공개 모집 이력과 내부 예상 견적이다. 새 공고와 연락 허용 여부를 먼저 확인한다. 자동 연락이나 매출 반영은 없다.',''];
  for(const row of rows){
    lines.push('## '+row.name+' ('+row.kind+')','',row.dates.length+'일에 게시된 과거 공고 '+row.urls.length+'개. '+row.urls.map((u,i)=>'[원문 '+(i+1)+'](<'+u+'>)').join(' '),'');
    const p=row.plan;
    if(!p){lines.push('경로와 작업 범위, 원가를 다시 확인한다.','');continue;}
    lines.push(p.channel+'. '+p.action+'.',
      '유료 첫 작업 '+won(p.price)+' 가정. 예상 원가 '+won(p.cost)+', 목표 잔액 30% 기준 하한 '+won(p.floor)+', 예상 잔액률 '+(p.margin*100).toFixed(1)+'%.',
      p.price>=p.floor?'같은 범위로 월 '+p.units+'회 보장 시 '+won(p.total)+' 예시. 첫 납품의 실제 소요 시간과 비용을 반영한 뒤 수정 횟수, 초과 단가와 지급일을 서면 합의한다.':'조건이 바뀔 때까지 월 제안 보류.','');
  }
  return lines.join('\n');
}
