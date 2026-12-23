'use strict';
const A=require('../../experiences/academy-cohort/core.js');
const {schedule}=require('../../experiences/academy-cohort/notices.cjs');
const {assert,idOK,kst}=require('./intake.cjs');
const [teacher,three,once,custom]=A.kinds;
const thirdA='2027-02-09',thirdB='2027-02-10';
const group=d=>d===thirdB?thirdA:d;
const iso=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const known=(a,values)=>Array.isArray(a)&&a.every(v=>values.includes(v));
function blank(){
  return {rank:[],instructors:A.staff.map(staff=>({staff,id:'',days:[],topics:[],shops:[],external:false,manualApproved:false}))};
}
function plan(batch,profiles,feb,now){
  const {merged:rows,active,pending,coaching}=batch;
  const today=kst(now),{rank,instructors}=profiles;
  assert(Array.isArray(rank)&&rank.every(idOK)&&new Set(rank).size===rank.length);
  assert(Array.isArray(instructors)&&instructors.length===5&&instructors.every((p,i)=>p.staff===A.staff[i]&&
    (i===0?p.id==='':!p.id||idOK(p.id))&&Array.isArray(p.days)&&p.days.every(iso)&&known(p.topics,A.topics)&&
    known(p.shops,A.shops)&&typeof p.external==='boolean'&&[undefined,true,false].includes(p.manualApproved)));
  const ids=instructors.map(p=>p.id).filter(Boolean);
  assert(new Set(ids).size===ids.length);
  const confirmed=rows.filter(r=>r.state==='확정');
  const assigned=(kind,d)=>confirmed.filter(x=>x.kind===kind&&group(x.date)===group(d));
  A.dump(rows);
  const dated=A.cohort.dated;
  const setup=!dated?['1기 날짜가 아직 정해지지 않았습니다. 정해질 때까지 사전 신청만 받고 회차 배정은 하지 않습니다.']:
    ['09','10'].includes(feb)?[]:['강사와 3회반의 2월 9일 또는 대체일 10일을 정한 뒤 배정할 수 있습니다.'];
  const counts=[],matches=[],drafts=[],follow=[],review=pending.slice();
  const earlier=(a,b)=>Number(active.get(b.id).pre)-Number(active.get(a.id).pre)||active.get(a.id).at-active.get(b.id).at||a.id.localeCompare(b.id);
  const hasFeb=['09','10'].includes(feb);
  const firstDay=(k,d)=>k===three?'2027-01-19':d;
  const fixed=d=>group(d)===thirdA&&hasFeb?'2027-02-'+feb:d;
  const allowed=r=>active.get(r.id)?.enabled===true;
  const authorized=(p,r)=>allowed(r)||p.manualApproved===true&&batch.manualTeachers?.has(r.id);
  const ready=p=>p.staff==='대표'||confirmed.some(r=>r.id===p.id&&r.kind===teacher&&authorized(p,r)&&hasFeb&&r[feb==='09'?'f9':'f10']==='가능');
  const possible=rows.filter(r=>r.state==='접수'&&active.has(r.id)).sort(earlier);
  const waiting=rows.filter(r=>r.state==='대기'&&r.wait&&allowed(r)).sort(earlier);
  const used=new Set(),bookings=[];
  const trainers=confirmed.filter(r=>r.kind===teacher);
  const dates=(k,d)=>k===three?['2027-01-19','2027-01-26',d]:[d];
  const conflict=(staff,k,d)=>{
    // 3회반 두 조가 1월 19일과 26일에는 한 교실에서 함께 수업한다.
    const same=x=>x.kind===k&&(k===three||k===once&&x.date===d);
    const runs=dates(k,d);
    if(dated&&k===custom&&(runs.some(day=>['2027-01-12','2027-01-19','2027-01-26','2027-02-02','2027-02-09','2027-02-10',
      '2027-02-16','2027-02-23','2027-03-02','2027-03-09','2027-03-16','2027-03-23','2027-03-30'].includes(day))))return true;
    return [...confirmed,...bookings].some(x=>x.kind!==teacher&&!same(x)&&
      (x.staff===staff||x.kind===once&&staff==='대표'||k===once&&x.staff==='대표') &&
      runs.some(day=>dates(x.kind,x.date).includes(day)));
  };
  function choose(r,date){
    const {kind,shop,primary,extra}=r;
    if(!primary)return;
    const existing=[...confirmed,...bookings].find(x=>x.kind===kind&&x.date===date);
    const choices=instructors.filter(p=>ready(p)&&p.topics.includes(primary)&&dates(kind,date).every(day=>p.days.includes(day))&&
      (kind===custom?p.external&&p.staff==='대표':kind===three?p.staff==='대표':p.staff!=='대표'&&instructors[0].days.includes(date)&&
        (!existing||p.staff===existing.staff)&&![...confirmed,...bookings].some(x=>x.kind===once&&x.date!==date&&x.staff===p.staff))&&
      !conflict(p.staff,kind,date)).map(p=>({staff:p.staff,fit:shop!=='기타'&&p.shops.includes(shop),extra:extra.filter(t=>p.topics.includes(t))}));
    return choices.sort((a,b)=>b.extra.length-a.extra.length||Number(b.fit)-Number(a.fit))[0];
  }
  if(!dated)[teacher,three,once].forEach((k,i)=>counts.push(k+' 정원 '+[4,6,12][i]+'명, 날짜 미정'));
  else for(const k of [teacher,three,once]){
    const cap=k===teacher?4:3;
    for(const d of A.options(k).filter(d=>d!==thirdB)){
      const list=assigned(k,d);
      let date=list[0]?.date||fixed(d);
      const seats=cap-list.length;
      const slot=k+' '+(d===thirdA&&!hasFeb&&!list.length?'2월 9일 또는 10일':date);
      counts.push(slot+' 확정 '+list.length+'/'+cap+'명, 잔여 '+seats+'명');
      if(seats<=0||firstDay(k,date)<=today)continue;
      if(d===thirdA&&(!hasFeb||date!==fixed(d))||k===teacher&&!hasFeb){
        if(hasFeb)review.push(slot+' 확정한 대체일과 실제 배정 날짜 대조');
        continue;
      }
      if(k===three&&trainers.some(r=>!hasFeb||r[feb==='09'?'f9':'f10']!=='가능')){review.push(slot+' 강사 일정 재확인');continue;}
      const fits=r=>r.kind===k&&!used.has(r.id)&&r.dates.includes(date)&&(k!==teacher||r[feb==='09'?'f9':'f10']==='가능');
      const canceled=rows.filter(r=>r.state==='취소'&&r.verified&&r.accepted&&r.kind===k&&group(r.date)===d);
      const wait=waiting.filter(fits);
      if(k===teacher)wait.sort((a,b)=>rank.indexOf(a.id)-rank.indexOf(b.id));
      if(rows.some(r=>r.state==='대기'&&fits(r)&&(!allowed(r)||k===teacher&&!rank.includes(r.id)))){
        review.push(slot+' 대기 동의와 순번 확인');continue;
      }
      let remaining=seats;
      for(const r of [...wait,...(k===teacher?[]:possible.filter(fits))]){
        if(remaining<=0)break;
        const isWait=r.state==='대기';
        const pick=k===teacher?{staff:'대표',extra:[]}:choose(r,date);
        if(!pick){
          review.push(r.id+' '+slot+' 담당자 가능일과 자격 확인. 이 날짜 제안 보류');
          continue;
        }
        if(isWait&&canceled.length){
          canceled.pop();
          drafts.push(r.id+' 대기 '+(wait.indexOf(r)+1)+'순위. 발송 전 본인과 결원 재확인\n'+
           k+' 과정에 자리가 생겼습니다. '+dates(k,date).join(', ')+' 한국 시간 오후 2시부터 5시까지 참여하실 수 있을까요? 회신 후 담당자가 확정 여부를 별도로 알려 드립니다.');
        }
        {
          matches.push(r.id+' '+slot+' '+pick.staff+' 추천. 가능일 일치'+(k===teacher?' 및 시연 순위 확인':', '+r.primary+' 지도 가능'+(pick.fit?', 업종 경험 일치':'')+(k===once?', 대표 참관 확인 필요':'')));
          bookings.push({kind:k,date,staff:pick.staff});
        }
        used.add(r.id);remaining--;
      }
    }
  }
  for(const r of possible.filter(r=>r.kind===custom)){
    const pick=r.date>today&&choose(r,r.date);
    if(!pick){review.push(r.id+' 맞춤 의뢰 일정, 첫 기능과 출강 자격 협의');continue;}
    bookings.push({kind:custom,date:r.date,staff:pick.staff});
    matches.push(r.id+' '+r.date+' '+pick.staff+' 맞춤 추천. '+[r.primary,...pick.extra].join(', ')+' 지도 가능'+(pick.fit?', 업종 경험 일치':'')+'. 이동과 시간 확인 필요');
    used.add(r.id);
  }
  for(const r of possible)if(!used.has(r.id)&&r.kind!==custom)review.push(r.id+' '+(r.kind===teacher?'시연과 자격 확인':dated?'일정과 남은 자리 확인':'날짜가 정해지면 가능일 확인'));
  for(const r of confirmed){
    const label=(allowed(r)?'':'연락 보류. 수기 자료와 철회 여부 확인 ')+r.id;
    if(schedule(r,feb).includes(today))follow.push(label+' 오늘 수업 '+r.staff);
    for(const w of A.days(r)){
      if(w.due>today||r.observations.some(x=>x.lesson===w.lesson&&x.day===w.day))continue;
      follow.push(label+' '+r.staff+' '+w.lesson+' 수업 '+w.day+'일 점검 '+w.due+' 미기록'+
        (!allowed(r)||w.day===30||r.kind===custom?' 자율 회신만 확인':' 출석과 회신 확인 후 안내 검토')+' https://synk.im/ai/owners/coach/#impact');
    }
  }
  const section=(name,lines)=>['',name+' '+lines.length+'건',...lines];
  const text=['1기 수업 보고 '+today+' 한국 시간 '+new Date(now+32400000).toISOString().slice(11,16),
    '내부 검토용입니다. 배정, 성과 반영과 발송은 별도 승인합니다.',
    ...A.kinds.map(k=>k+'  '+A.states.map(st=>st+' '+rows.filter(r=>r.kind===k&&r.state===st).length+'명').join('  ')),
    ...section('신청과 배정 확인',review),...section('개강 준비',setup),...section('수업과 후속 확인',follow),...section('질문과 회신 대조',coaching),
    ...section('취소 후 대기 안내 초안',drafts),...section('배정 추천',matches),...section('회차별 정원',counts)].join('\n');
  return {counts,matches,drafts,follow,review,text};
}
module.exports={blank,plan};
