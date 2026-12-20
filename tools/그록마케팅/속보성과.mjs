// 실제 발견 시각과 상세 대조 시각을 나눈다. 분 단위 게시 시각이 없는 글은 속도 계산에서 뺀다.
import {seoul,DAY} from './선별.mjs';
import {loadBook} from './속보장부.mjs';
export function week(dir,now,events){
  const firstDay=seoul(now-6*DAY);
  const initial=new Map(),last=new Map(),ever=new Set();
  const start=Date.parse(firstDay+'T00:00:00+09:00');
  for(let i=6;i>=0;i--){
    const b=loadBook(dir,seoul(now-i*DAY));
    if(!b)continue;
    for(const [id,x] of Object.entries(b.list)){
      if(x.first>=start&&!initial.has(id))initial.set(id,x);
    }
    for(const [id,v] of Object.entries(b.changes)){
      if(v.row)ever.add(id);
      last.set(id,v);
    }
  }
  const count={firstDay,seen:initial.size,known:0,before:0,timed:0,within:0,inspected:0,profitable:0,events:{}};
  for(const [id,x] of initial){
    const v=last.get(id),end=v?.record?.deadline;
    if(v?.record)count.inspected++;
    if(end&&end!==seoul(x.first)){
      count.known++;
      if(seoul(x.first)<end)count.before++;
    }
    if(x.postedAt&&x.postedAt<=x.first){
      count.timed++;
      if(x.first-x.postedAt<=3600000)count.within++;
    }
    if(v?.row?.estimate?.grade==='우선 검토')count.profitable++;
  }
  for(const stage of ['문의발송','정기계약','견적요청','제출','견적','회신','유료테스트','계약','입금']){
    count.events[stage]=new Set(events.filter(e=>e.stage===stage&&e.at>=firstDay&&e.at<=seoul(now)&&ever.has(e.id)&&
      (!['제출','견적','문의발송','정기계약'].includes(stage)||/^[a-f0-9]{64}$/.test(e.receipt))).map(e=>e.id)).size;
  }
  const fraction=(a,n)=>n?a+'/'+n+'건 ('+Math.round(a/n*100)+'%)':'판정 가능 자료 없음';
  return {count,lines:['## 최근 7일 외주 속보','',
    '처음 확인한 주소 '+count.seen+'건, 상세 판독 '+count.inspected+'건, 편당 하한과 예상 잔액 기준을 통과한 후보 '+count.profitable+'건.',
    '원문 마감일 전에 발견한 비율은 '+fraction(count.before,count.known)+'입니다. 시각을 모르는 당일 건은 제외합니다.',
    '게시 시각이 표시된 글 중 1시간 내 발견은 '+fraction(count.within,count.timed)+'입니다. 첫 수집에 포함된 기존 게시물도 셉니다.',
    '속보에서 선별한 주소의 단계별 기록은 '+Object.entries(count.events).map(([k,v])=>k+' '+v+'건').join(', ')+'입니다.','']};
}
