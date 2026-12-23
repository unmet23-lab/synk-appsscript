'use strict';
// 대조를 통과한 사전 신청의 고정 위치 선택지만 읽는다. 발송이나 약속을 바꾸지 않는다.
const A=require('../../experiences/academy-cohort/core.js');
const G=require('../../experiences/academy-cohort/growth.js');
const {kst}=require('./intake.cjs');
const kinds=A.kinds.slice(0,3);
const channels=['인스타그램','유튜브','지인 소개','창업 모임','카카오톡','기관 소개','사장님 안내 페이지','SYNK 홈페이지','검색','SNS와 커뮤니티','기타','미선택'];
const labels=new Map(G.slots.map(x=>[x.code,x.label]));
function details(row,msg,at){
  const list=msg.split(/\r?\n/),teacher=row.kind===kinds[0];
  // 신청 경로는 끝에서 세 번째 줄이다. 필수 날짜를 확인받던 옛 3회반과 강사 신청만 한 줄 위에 있다.
  const ix=list.at(-3)?.startsWith('신청경로 ')?-3:-4;
  const source=channels.find(k=>list.at(ix)==='신청경로 '+k)||'미선택';
  const hint=list.at(ix-1);
  const res=()=>({source,options:[]});
  if(!teacher||!list.at(ix)?.startsWith('신청경로 ')||!hint?.startsWith('시연희망 ')||
    list.at(ix-2)!=='2월10일대체 '+row.f10||list.at(ix-3)!=='2월9일가능 '+row.f9)return res();
  const options=hint.slice('시연희망 '.length).split(',');
  if(options.length>16||new Set(options).size!==options.length||options.some(c=>!G.slots.some(s=>s.code===c&&s.at>at)))return res();
  return {source,options};
}
function suggest(people,input,now,all=people){
  const panel=G.panel(input);
  const held=new Map(panel.held.map(x=>[x.id,x.code])),reserved=new Set(held.values());
  const shared=G.slots.filter(x=>x.at>now&&panel.a.includes(x.code)&&panel.b.includes(x.code));
  const open=shared.filter(x=>!reserved.has(x.code)).map(x=>x.code);
  const match=new Map(), warnings=[];
  for(const [key,code] of held){
    if(G.slots.find(s=>s.code===code).at<=now)continue;
    const p=all.find(p=>p.id===key);
    // 별도 조율 후 세 사람이 수락한 시각은 신청 당시의 희망 시각보다 우선한다.
    if(!p||!panel.a.includes(code)||!panel.b.includes(code))warnings.push(key+' '+labels.get(code)+' 기존 약속 재확인. 자리는 비우지 않음');
  }
  // 가능 시간이 하나뿐인 사람이 뒤에 와도 먼저 들어온 신청을 다른 빈 시각으로 옮겨 본다.
  function seat(p,seen){
    for(const code of open){
      if(!p.options.includes(code)||seen.has(code))continue;
      seen.add(code);
      const other=match.get(code);
      if(!other||seat(other,seen)){match.set(code,p);return true;}
    }
    return false;
  }
  const left=[];
  for(const p of people){
    if(held.has(p.id))continue;
    if(!seat(p,new Set()))left.push(p.id+(p.options.length?' 공통 빈 시각 없음':' 시연 희망 시각 확인 필요'));
  }
  return {pairs:open.filter(c=>match.has(c)).map(code=>({id:match.get(code).id,code})),warnings,left,shared:shared.length};
}
const actions=[
 '현업 추천과 유튜브 시연 안내를 점검하세요.',
 '기존 창업자 모임과 의왕 3회반 공지 가능 여부를 확인하세요.',
 '안양 기관과 인스타그램, 카카오톡의 1회반 빈 날짜를 확인하세요.'
];
function report(batch,panel,now){
  const today=kst(now);
  const records=[];
  for(const r of batch.merged){
    const x=batch.active.get(r.id);
    if(!x?.pre||!kinds.includes(r.kind)||r.state==='취소')continue;
    records.push({id:r.id,kind:r.kind,at:x.at,...details(r,x.item.message,x.at),
      done:r.state==='확정'&&r.accepted===true&&r.verified===true,applied:r.state==='접수'});
  }
  const lines=['','1기 모집 확인   강사, 3회반, 1회반 순서로 사전 신청만 집계','신청은 대조된 접수와 대기, 확정의 합계입니다. 시험, 취소, 보류 중인 연결과 2월 추가 모집은 제외합니다.',
    '등록은 본인 수락과 담당자 확인을 마친 확정입니다. 결제 여부는 집계하지 않습니다.'];
  const summary=kinds.map((kind,i)=>{
    const set=records.filter(x=>x.kind===kind),registered=set.filter(x=>x.done).length;
    const dated=A.cohort.dated,closed=now>=A.closeAt(kind);
    const mid=dated&&today<='2026-12-23';
    const target=closed?[4,6,12][i]:mid?[6,6,12][i]:[12,12,24][i];
    const count=closed?registered:set.length;
    const gap=Math.max(0,target-count);
    lines.push('',kind+'   신청 '+set.length+' / '+[12,12,24][i]+'명   등록 '+registered+' / '+[4,6,12][i]+'명');
    const stage=closed?'1월 5일 등록':mid?'12월 20~23일 중간 신청':dated?'마감 신청':'사전 신청';
    const next=closed?'마감 후에는 기존 신청자의 수락과 대기 의사를 확인하세요.':dated?actions[i]:'날짜가 정해질 때까지 모집 연락은 보류합니다.';
    if(!dated||today<='2027-01-05')lines.push(stage+' 목표 '+target+'명   '+(gap?'부족 '+gap+'명. '+next:'도달'));
    const byChannel=[];
    for(const name of channels){
      const group=set.filter(x=>x.source===name);
      if(!group.length)continue;
      const confirmed=group.filter(x=>x.done).length;
      byChannel.push({name,count:group.length,confirmed});
      lines.push('  '+name+'   신청 '+group.length+'명 중 등록 '+confirmed+'명 ('+Math.round(100*confirmed/group.length)+'%)');
    }
    return {kind,target,count,registered,gap,byChannel};
  });
  const people=records.filter(r=>r.kind===kinds[0]&&r.applied).sort((x,y)=>x.at-y.at||x.id.localeCompare(y.id));
  const trainers=records.filter(r=>r.kind===kinds[0]);
  const schedule=suggest(people,panel,now,trainers);
  if(!A.cohort.dated)lines.push('','1기 날짜와 신청 마감은 아직 정하지 않았습니다. 강사 시연 시간은 지원을 확인한 뒤 본인과 메일로 정합니다.');
  else if(today<='2026-12-31'){
    lines.push('','강사 시연 시간 제안   한국 시간, 20분 간격','두 평가자의 공통 가능 시간과 지원자가 고른 시각을 대조했습니다. 본인과 두 평가자의 확인 전에는 미확정입니다.');
    if(!panel.a.length||!panel.b.length)lines.push('성장 기록부에서 평가자 두 명의 가능 시각을 입력해 시연일정.json을 내보내세요.');
    for(const p of schedule.pairs)lines.push(p.id+' '+labels.get(p.code)+' 제안');
    lines.push(...schedule.warnings,...schedule.left);
    // 지원자가 대기나 확정으로 바뀌어도 약속 자체는 유지한다. 실제 참석이나 합격은 추정하지 않는다.
    const times=new Map(G.slots.map(s=>[s.code,s.at]));
    const roster=new Map(trainers.map(p=>[p.id,p]));
    const booked=panel.held.filter(h=>roster.has(h.id)&&!roster.get(h.id).done);
    const past=booked.filter(h=>times.get(h.code)<=now);
    const total=new Set([...trainers.filter(p=>p.done),...booked,...schedule.pairs].map(p=>p.id)).size;
    lines.push('등록 '+summary[0].registered+'명   예정된 약속 '+(booked.length-past.length)+'명   약속 시각 경과 후 등록 전 '+past.length+'명   새 제안 '+schedule.pairs.length+'명');
    if(past.length)lines.push('지난 약속은 참석과 심사 결과를 확인하세요. 불참하거나 철회한 약속은 기록부에서 정리하세요.');
    if(today>='2026-12-20'&&!(now>=A.closeAt(kinds[0]))&&total<4)
      lines.push('등록, 기존 약속, 새 제안을 합쳐 4명 미만입니다. 평가자 일정과 현업 추천처를 먼저 확인하세요.');
  }
  return {summary,schedule,text:lines.join('\n')};
}
module.exports={details,report,suggest};
