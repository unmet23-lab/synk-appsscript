'use strict';
const {randomUUID}=require('node:crypto');
const {validDay}=require('./solio-order-shop.cjs');
const templates={
  공방:['제작과 발주','확정 주문과 재료표 대조','부족 재료 주문','포장과 픽업 확인'],
  미용:['예약 공백 확인','오늘 방문과 취소 확인','빈 시간 안내 초안 준비','재방문 동의 확인'],
  사진:['촬영과 보정','촬영 일정과 준비물 확인','보정 요청 정리','납품과 잔금 확인'],
  디자인:['시안 마감','승인된 시안 확인','추가 수정과 비용 확인','최종 파일 전달'],
  영상:['영상 납품','편집 변경 정리','음원 사용 범위 확인','검수본과 잔금 대조'],
  쇼핑몰:['발주와 배송','상품 수량 집계','재고와 발주량 대조','송장과 반품 확인'],
  교육:['수업 후 관리','출결 확인','과제와 보강 일정 확인','재등록 대상 확인'],
  크리에이터:['협찬 관리','게시 예정일 확인','광고 표시와 성과 확인','정산일 확인'],
  대행:['고객사 보고','채널별 성과 집계','문의와 계약 검토','보고서 초안 확인'],
  시공:['현장 마감','진행 공정 대조','자재비 확인','추가 작업과 잔금 확인'],
  기타:['주간 점검','미회신 견적 확인','납기와 입금 확인']
};
const add=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const check=(ok,msg='할 일과 처리할 차례를 다시 확인하세요.')=>{if(!ok)throw Error(msg);};
function modify(ctx,data,v){
  const list=data.daily.routine??=[];
  if(v.op==='add'){
    check(list.length<40,'반복 업무는 최대 40개입니다.');
    check(Object.hasOwn(templates,v.industry)&&typeof v.date==='string'&&validDay(v.date)&&v.date>=ctx.today&&v.date<'9998-01-01'
      &&[1,7,14,28].includes(v.every),'오늘 이후의 시작일과 반복 간격을 확인하세요.');
    const text=s=>typeof s==='string'&&s.length<=80&&!!s.trim()&&!/[\p{Cc}<>]/u.test(s);
    check(text(v.title)&&Array.isArray(v.steps)&&v.steps.length>=1&&v.steps.length<=12&&v.steps.every(text),
      '제목과 할 일을 한 줄에 80자 이내로 적어 주세요. 할 일은 최대 12개입니다.');
    check(!list.some(r=>r.title===v.title.trim()),'이미 같은 제목이 있습니다.');
    list.push({id:randomUUID(),industry:v.industry,title:v.title.trim(),steps:v.steps.map(s=>s.trim()),next:v.date,every:v.every,checked:[]});
  }else{
    const r=list.find(r=>r.id===v.id&&r.next===v.next);
    check(r);
    if(v.op==='pause')r.paused=!r.paused;
    else if(v.op==='remove'&&v.approved===true)data.daily.routine=list.filter(t=>t!==r);
    else{
      check(!r.paused&&r.next<=ctx.today);
      if(v.op==='check'){
        check(Number.isInteger(v.index)&&v.index>=0&&v.index<r.steps.length&&typeof v.checked==='boolean');
        r.checked=r.checked.filter(i=>i!==v.index);
        if(v.checked)r.checked.push(v.index);
      }else{
        check(v.op==='complete'&&r.checked.length===r.steps.length,'모든 단계를 확인하세요.');
        r.last=ctx.today;r.checked=[];
        const periods=Math.floor((Date.parse(ctx.today)-Date.parse(r.next))/86400000/r.every)+1;
        r.next=add(r.next,periods*r.every);
        check(validDay(r.next));
      }
    }
  }
  return {message:'반복 업무를 저장했습니다.'};
}
function view(ctx,data){
  const {today,tables}=ctx;
  const jobs=[...(data.daily.routine||[])].sort((a,b)=>a.next.localeCompare(b.next));
  const todayCount=(table,dateKey)=>tables[table]?.filter(x=>x[dateKey]===today).length;
  const signals={교육:todayCount('수업','일자'),시공:todayCount('현장','일자'),쇼핑몰:tables.주문?.filter(x=>x.상태==='접수').length,
    크리에이터:todayCount('게시반응','날짜'),대행:todayCount('영업진행','다음확인일')};
  const labels={교육:'오늘 수업 기록',시공:'오늘 현장 기록',쇼핑몰:'접수된 주문 행',크리에이터:'오늘 게시반응 행',대행:'오늘 다시 확인할 영업 기록'};
  const orders=data.orders.filter(o=>o.confirmed&&o.date===today&&!data.daily.records?.[o.id]?.delivered);
  const details=jobs.map(r=>({...r,signal:Object.hasOwn(labels,r.industry)?labels[r.industry]+'  '+(signals[r.industry]==null?'표 미연결':signals[r.industry]+'건'):
    '오늘 전달할 확정 견적  '+orders.length+'건'}));
  const alerts=jobs.filter(r=>r.next<=today&&!r.paused).map(r=>r.next+'  '+r.title+'  '+r.checked.length+'/'+r.steps.length);
  return {templates,jobs:details,alerts,today,industry:data.daily.setup?.industry||'기타'};
}
module.exports={view,modify};
