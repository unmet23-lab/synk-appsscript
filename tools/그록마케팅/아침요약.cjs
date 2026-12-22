'use strict';
const operation = require('./운영기록.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// 원문, 모델 자유문, 개인 비서 파일을 읽지 않는다. 전날 회사 보고의 검증된 숫자만 아침 보고 두 형식에서 공유한다.
function morning(day, dir=path.join(os.homedir(),'Documents','SYNK-보관함','홍보마케팅','뮤즈')) {
  const date=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
  const file=path.join(dir,date+'.요약.json');
  if(!fs.existsSync(file))return '전날 홍보 보고서 미수신';
  try{
    const v=JSON.parse(fs.readFileSync(file,'utf8'));
    const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
    if(v.date!==date||!['received','newItems','research','held','reviews','positive','stopped','sources'].every(k=>valid(v[k]))||
      v.received>4||v.positive+v.stopped>v.reviews||!['뮤즈','PC'].includes(v.owner))throw Error();
    const focus=v.top&&/^[a-z0-9_-]{1,62}$/i.test(v.top.id)&&valid(v.top.comments)
      ?' / '+v.top.id+' 7일 댓글 '+v.top.comments:'';
    const notes=[];
    let info=v.operation;
    try{
      // 실패한 재시도는 완성된 요약을 덮지 않는다. 별도 상태에서 같은 날, 같은 담당의 정해진 코드만 읽는다.
      const state=JSON.parse(fs.readFileSync(path.join(dir,date+'.운영.json'),'utf8'));
      if(state.day===date&&state.latest?.owner===v.owner)info=state;
    }catch{}
    const history=operation.describe(info);
    if(history)notes.push(history);
    else if(!info&&v.owner==='뮤즈'){
      try{
        const old=JSON.parse(fs.readFileSync(path.join(dir,'대체비교',date+'.json'),'utf8'));
        if(old.day===date&&old.substituted===true)notes.push('PC 대체 이력 (원인 미기록), 최종 뮤즈 처리');
      }catch{}
    }
    const add=(n,label)=>{if(valid(n)&&n)notes.push(label+' '+n+'건');};
    add(v.recovered,'복구');add(v.excluded,'검증 보류');add(v.aged,'승인 대기 24시간 경과');
    add(v.open,'남은 구매 질문');add(v.human,'댓글 직접 확인');add(v.alert,'평판 확인');
    add(v.pendingQuote,'견적 후속');add(v.pendingConsult,'상담 후속');add(v.staleReply,'미발송 24시간 경과');
    add(v.submitted,'실제 제출 판정');add(v.observed,'조사 전용 판정');
    if(v.priority===null)notes.push('전날 오리진 수주 선정 보류');
    else if(valid(v.priority)&&v.priority<=3)notes.push('전날 오리진 수주 우선 검토 '+v.priority+'건');
    if(valid(v.ready))notes.push('자격과 원가 근거 충족 '+v.ready+'건');
    if(valid(v.abroad)&&valid(v.holdAbroad)&&v.holdAbroad<=v.abroad)notes.push('해외 영상 '+v.abroad+'건 중 조건 확인 '+v.holdAbroad+'건');
    add(v.warm,'상담 또는 견적 후속 대상');
    const fileQueue=path.join(dir,'수주요약.json');
    if(fs.existsSync(fileQueue)){
      try{
        const q=JSON.parse(fs.readFileSync(fileQueue,'utf8'));
        if(![date,day].includes(q.day)||!Array.isArray(q.follow)||!q.follow.every(t=>Number.isSafeInteger(t)&&t>0))throw Error();
        add(q.rolling,'수시 모집 확인');add(q.submit,'승인 후 제출 대기');add(q.proof,'접수증 대조');
        add(q.response,'의뢰 회신 후속');
        add((q.inquiries||[]).filter(t=>t<=Date.now()).length,'문의 발송 후 회신 확인');
        add(q.follow.filter(t=>t<=Date.now()).length,'접수증 확인 후 48시간 경과');
        add((q.week||[]).filter(t=>t<=Date.now()).length,'지원 후 7일 회신 점검');
      }catch{notes.push('수주 목록 갱신 확인');}
    }
    if(v.brand==='수정'||v.brand==='보류')notes.push('홍보안 '+v.brand);
    // v.days는 전날 회사 보고 기준이다. 지난 날짜를 오늘의 만료일로 표시하지 않는다.
    if(valid(v.days)&&v.days<=8){
      const left=v.days-1;
      notes.push(left>0?'뮤즈 만료 예정까지 '+left+'일':left===0?'뮤즈 만료 예정일':'뮤즈 만료 예정일 경과, 현재 이용 상태 확인');
      if(valid(v.paired))notes.push('PC와 비교 '+v.paired+'일');
      const c=v.compare;
      if(c&&['reviews','diff','required','missing'].every(k=>valid(c[k]))&&c.diff<=c.reviews&&c.missing<=c.required){
        if(c.reviews)notes.push('제안 판정 차이 '+c.diff+'/'+c.reviews+'건');
        if(c.missing)notes.push('요약에서 재확인할 항목 '+c.missing+'/'+c.required+'개');
        if(v.paired<3)notes.push('비교 기간이 짧아 재구독 판단 보류');
      }
    }
    for(const owner of ['그록','뮤즈','공통']){
      const c=v.conversion?.[owner];
      if(valid(c?.후보)&&c.후보&&['문의','상담','계약'].every(k=>valid(c[k])&&c[k]<=c.후보))
        notes.push(owner+' 30일 후보 '+c.후보+'건 중 문의 '+c.문의+', 상담 '+c.상담+', 계약 '+c.계약);
    }
    if(new Date(day+'T00:00:00Z').getUTCDay()===1){
      for(const k of ['그록','뮤즈','공통']){
        const s=v.week?.[k];
        if(!s||!['기회','문의','회신','상담','계약','기록일수'].every(j=>valid(s[j])))continue;
        const measured=Number.isSafeInteger(s.절약초);
        if((!s.기록일수||k==='공통')&&!(s.기회+s.문의+s.회신+s.상담+s.계약)&&!measured)continue;
        const time=!measured?'절약 시간 미측정':s.절약초<0?'추가 소요 '+(-s.절약초)+'초':'절약 '+s.절약초+'초';
        notes.push(k+' 주간 '+s.기록일수+'일 기록, 새 기회 '+(s.기록일수?s.기회:'미확인')+', 연결된 문의 '+s.문의+', 회신 '+s.회신+', 상담 '+s.상담+', 계약 '+s.계약+', '+time);
      }
    }
    return '그록 '+v.received+'/4, 당일 출처 확인 '+v.newItems+'건(조사 전용 '+v.research+'), 기획 보류 '+v.held+', 48시간 재평가 '+v.reviews+'건(추가 검토 '+v.positive+', 중단 '+v.stopped+')'+
      ' / '+(v.owner==='뮤즈'?'뮤즈':'뮤즈 대신 PC')+' '+(valid(v.pending)?'답장 대기 '+v.pending+'건':'승인함 미확인')+
      focus+(v.sources?' / 해외 조사 보충 '+v.sources+'종':'')+(notes.length?' / '+notes.join(', '):'')+(v.incomplete===true?' / 일부 미확인':'');
  }catch{return '전날 홍보 집계 확인 필요';}
}
function snapshot(date,context,fallback,incomplete){
  const {data,ranked,followup}=context;
  const list=data.재평가||[];
  const top=(data.계정별성과||[]).filter(x=>x.기간[0]?.댓글집계수===x.기간[0]?.게시물&&x.기간[0]?.댓글>0)
    .sort((a,b)=>b.기간[0].댓글-a.기간[0].댓글)[0];
  return {date,feedback:context.feedback,conversion:context.flow?.conversion,operation:context.operation,owner:fallback?'PC':'뮤즈',received:data.오늘웹봇수??0,held:ranked.filter(x=>x.plan).length,
    newItems:ranked.filter(x=>x.day===date&&!x.older).length,research:ranked.filter(x=>x.day===date&&!x.older&&x.row.상태==='조사 전용').length,
    pending:followup?.문의답장승인대기??null,reviews:list.length,positive:list.filter(x=>['추가 조사','후속 검토'].includes(x.판정)).length,
    stopped:list.filter(x=>x.판정==='중단').length,sources:Object.values(data.해외조사).filter(x=>x.보충).length,
    top:top?{id:top.계정,comments:top.기간[0].댓글}:null,incomplete,
    recovered:context.flow?.today?.복구,excluded:context.flow?.today?.검증보류,aged:data.승인?.하루경과,
    open:data.댓글7일?.미처리질문,human:data.댓글7일?.사람확인,alert:data.댓글7일?.미처리주의,
    pendingQuote:data.후속?.견적후확인,pendingConsult:data.후속?.상담후확인,staleReply:data.후속?.답장하루경과,
    priority:context.joint?.order?.held?null:context.joint?.order?.shortlist.length,ready:data.수주검토?.근거충족,abroad:data.수주검토?.해외영상?.확인,holdAbroad:data.수주검토?.해외영상?.조건보류,warm:data.후속?.우선확인,
    submitted:list.filter(x=>x.구분==='제출').length,observed:list.filter(x=>x.구분==='조사').length,
    paired:context.analysis?.pair.summary.paired,compare:context.analysis?.pair.summary,brand:context.analysis?.assessment.verdict,
    days:context.subscription?.summary.days,week:context.flow?.weeks[0]?.담당};
}
module.exports={morning,snapshot};
