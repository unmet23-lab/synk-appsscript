'use strict';
// 방문 기록은 횟수이고 접수와 등록은 대조를 마친 사람이다. 개인별 연결은 하지 않는다.
const {줄들읽기,방문줄}=require('../사이트방문/방문셈.js');
const A=require('../../experiences/academy-cohort/core.js');
const links=new Map([['ig','인스타그램'],['yt','유튜브'],['friend','지인 소개'],['group','창업 모임'],['kakao','카카오톡'],['agency','기관 소개']]);
const other='그 밖의 경로와 미선택';
const start=Date.parse('2026-12-16T00:00:00+09:00');
// 마감이 정해지면 그 시각까지만 센다. 정하기 전에는 계속 센다.
const end=()=>A.closeAt('사장님1회');
const known=new Map([...links].map(([code,label])=>['ac1-'+code,label]));
function count(values,now){
  if(!Number.isFinite(now)||now<start||!Array.isArray(values)||!Array.isArray(values[0])||!['타임스탬프','기록'].every(h=>values[0].filter(k=>k===h).length===1))return null;
  const out=new Map([...links.values(),other].map(key=>[key,{arrivals:0,opens:0}]));

  for(const raw of 줄들읽기(values)){
    const row=방문줄(raw,540);
    if(row?.판!=='visit-v1'||row.쪽!=='/ai/owners/first/'||row.시각<start||row.시각>now||row.시각>=end())continue;
    const item=out.get(known.get(row.꼬리표)||other);
    if(row.기록==='들어옴')item.arrivals++;
    if(row.기록==='누름'&&row.누른것==='체험 열기')item.opens++;
  }
  return out;
}
function format(summary,totals,now){
  const lines=['','모집 경로별 반응   '+new Date(now+32400000).toISOString().slice(0,16).replace('T',' ')+' 한국 시간',
    '방문은 12월 16일 통계 적용 후 '+(end()?'신청 마감 전까지 ':'')+'사전 신청 페이지를 본 횟수입니다. 체험은 연습을 여는 단추를 누른 횟수입니다.',
    '신청과 등록은 사전 모집 세 과정만 모집 시작부터 신청자가 고른 경로로 셉니다. 주소를 바꾸거나 여러 번 방문할 수 있어 방문 대비 전환율은 계산하지 않습니다.'];
  if(!totals)lines.push('방문 통계 미확인   집계 시작 전이거나 이번 조회가 되지 않았습니다.');
  else if(!Array.from(totals.values()).some(row=>row.arrivals))lines.push('방문 시트 조회 성공   모집 페이지 방문 기록 0건. 첫 수신 전이므로 실제 방문 유무는 미확인입니다.');
  for(const name of [...links.values(),other]){
    let applied=0,registered=0;
    for(const group of summary)for(const v of group.byChannel){
      if((Array.from(links.values()).includes(v.name)?v.name:other)===name){applied+=v.count;registered+=v.confirmed;}
    }
    const n=totals?.get(name);
    lines.push(name+'   '+(n?'방문 '+n.arrivals+'회   체험 열기 '+n.opens+'회':'방문과 체험 미확인')+
      '   신청 '+applied+'명   등록 '+registered+'명   신청 후 등록 '+(applied?(100*registered/applied).toFixed(1)+'%':'계산 전'));
  }
  return lines.join('\n');
}
async function read(){
  const g=require('../사이트방문/구글.js'),config=require('../사이트방문/설정.json').방문기록;
  const signal=AbortSignal.timeout(12000);
  const fetch기=(url,opt)=>fetch(url,{...opt,signal});
  const 토큰=await g.접근토큰(g.열쇠읽기(),{fetch기});
  return g.시트읽기({...config,토큰,fetch기});
}
async function report(summary,now,fetchVisits){
  let totals=null;
  if(fetchVisits)try{totals=count(await fetchVisits(),now);}catch{/* 방문 수집 장애가 접수 대조를 막지 않는다. */}
  return format(summary,totals,now);
}
module.exports={count,format,read,report};
