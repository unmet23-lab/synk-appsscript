'use strict';
// 보관함에 모집대장이 있는 1기 운영 PC에서만 실행한다. 발송 경로는 없다.
const fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {kst,assert}=require('./intake.cjs');
const {schedule}=require('../../experiences/academy-cohort/notices.cjs');
const A=require('../../experiences/academy-cohort/core.js');
const groups=['강사','3회반','1회반'], kinds=['강사1기','사장님3회','사장님1회'];
const states=['미접촉','문의 중','허용','게시','거절','보류','종료'];
const dir='1기_실제모집_20261216';

function read(folder){
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'창구목록.json'),'utf8').replace(/^\uFEFF/,''));
  const rows=JSON.parse(execFileSync('python',['-I','-B',path.join(__dirname,'campaign_status.py'),path.join(folder,'모집대장.xlsx')],
    {encoding:'utf8',timeout:20000,maxBuffer:128*1024,windowsHide:true,stdio:['ignore','pipe','pipe']}));
  assert(Array.isArray(manifest)&&manifest.length===80&&rows.length===80);
  const map=new Map(rows.map(r=>[r[0],r]));
  assert(map.size===80&&new Set(manifest.map(x=>x.id)).size===80);
  return manifest.map(p=>{
    const [,team,name,state]=map.get(p.id)||[];
    assert(/^([TO])\d\d$/.test(p.id)&&name===p.name&&team===p.focus&&states.includes(state)&&groups.includes(team)&&
      Number.isInteger(p.day)&&p.day>=16&&p.day<=24&&typeof p.paid==='boolean'&&
      (team==='강사')===(p.id[0]==='T')&&typeof name==='string'&&!/[\r\n]/.test(name));
    return {...p,state};
  });
}

// 실제 게시 여부와 접수 수만으로 할 일을 고른다. 방문자 수나 신청 원인은 추정하지 않는다.
function nextStep(group,places,count,target,day){
  const has=state=>places.some(p=>p.focus===group&&p.state===state);
  const prep=group==='강사'?'첫 교안과 수정 교안, 132만 원 수강료와 무료 10분 시연':
    group==='3회반'?'두 번의 필수 참석과 세 번째 수업일, 가상 주문표 검산':
    '공고 하나를 직접 고르는 실습과 회차별 세 자리, 첫 참여 조건';
  const channel=group==='강사'?'실무 강사 모임':group==='3회반'?'1인 창조기업 지원센터':'업종별 지부와 지역 상인회';
  const stage=day<20?'초기 준비':day<=23?'중간 점검':'마감 전 점검';
  let action;
  if(!has('게시')){
    action=has('허용')?'허용된 곳의 게시 범위와 링크 조건을 확인하세요.':
      '대장에 게시 기록이 없습니다. '+channel+'의 외부 공지 기준을 먼저 확인하세요.';
  }else if(count===0){
    action='게시 기록이 있습니다. 신청 링크의 과정 선택과 휴대폰 제출 안내를 먼저 대조하세요.';
  }else if(count*2<target){
    action=channel+'의 새 후보와 첫 문장을 검토하세요.';
  }else{
    action='추가 노출 전에 기존 신청의 일정과 참여 조건을 대조하세요.';
  }
  const special=group==='강사'&&day>=20&&count*2<target?' 무료 공개수업은 일시와 진행자가 확정된 경우에만 안내를 검토하세요.':'';
  return '  '+stage+'   '+action+' 안내문에서 '+prep+'을 확인하세요.'+special;
}

function venues(places,summary,now){
  const today=kst(now), d=Number(today.slice(-2));
  const result=['모집처 검토   공지 허락과 무관한 내부 추천입니다. 연락과 게시는 하지 않습니다.'];
  assert(summary.length===3&&summary.every((s,i)=>s.kind===kinds[i]));
  result.push(states.map(s=>s+' '+places.filter(p=>p.state===s).length+'곳').join('   '));
  summary.forEach(({kind,count,target,gap,registered},i)=>{
    const timeLeft=A.closeAt(kind)-now;
    const closed=timeLeft<=0;
    const need=Math.max(0,[4,6,12][i]-registered);
    const line=kind+'   '+(closed?'등록 '+registered:'신청 '+count)+'/'+target+'명, 등록까지 '+need+'명. ';
    if(closed||!need||!gap){
      result.push(line+(closed?'접수 마감. 기존 수락과 대기 동의만 확인합니다.':'신규 추천을 쉬고 기존 신청을 확인합니다.'));return;
    }
    const candidates=places.filter(p=>p.focus===groups[i]&&!p.paid&&p.state==='미접촉'&&p.day<=d);
    // 검토일 당일 후보부터, 이후 날짜에는 미검토 후보를 순환한다. 같은 날은 같은 순서다.
    const fresh=candidates.filter(p=>p.day===d), prior=candidates.filter(p=>p.day!==d);
    if(timeLeft<=48*3600000){
      result.push(line+'마감 48시간 이내입니다. 기존 신청과 빈자리 확인을 우선하세요.');
      return;
    }
    const offset=(2*(d-16))%Math.max(prior.length,1);
    const picks=[...fresh,...prior.slice(offset),...prior.slice(0,offset)].slice(0,Math.min(2,gap));
    result.push(line+'현재 신청 목표까지 '+gap+'명. '+(picks.length?'검토 후보  '+picks.map(p=>p.id+' '+p.name).join(' / '):'오늘까지 검토할 새 창구가 없습니다.'));
    result.push(nextStep(groups[i],places,count,target,d));
  });
  return result;
}
function attendance(batch,feb,now){
  const result=['참석 준비   자동 발송 없이 수업별로 한 줄씩 확인합니다.'];
  const today=kst(now), tomorrow=kst(now+86400000), soon=kst(now+172800000);
  for(const row of batch.merged){
    const rec=batch.active.get(row.id);
    if(!rec?.pre||!kinds.includes(row.kind)||!rec.enabled||row.state==='취소')continue;
    if(row.state==='접수'&&!rec.item){result.push(row.id+' 접수 원본 미확인');continue;}
    if(row.state==='접수'&&rec.item.status==='new'&&now-rec.at>=86400000){
      result.push(row.id+' 접수 24시간 경과. 기존 답장과 일정 변경 요청을 먼저 대조하세요.');continue;
    }
    if(row.state!=='확정'||!row.accepted||!row.verified)continue;
    if(row.kind==='사장님3회'&&row.date!=='2027-02-16'&&(!['09','10'].includes(feb)||row.date!=='2027-02-'+feb))continue;
    let dates;
    try{dates=schedule(row,feb);}catch{result.push(row.id+' 수업 일정 미확인');continue;}
    for(const day of dates){
      const label=row.id+' '+row.kind+' '+day+' ';
      if(day===soon)result.push(label+'이틀 전 준비물과 접속 안내 이력을 확인하세요. '+(row.kind==='강사1기'?'시연용 가상 자료':row.kind==='사장님3회'&&day.startsWith('2027-02')?'가상 주문표':'노트북과 본인 AI 계정'));
      if(day===tomorrow)result.push(label+'전날 참석 의사와 변경 요청을 확인하세요. 미회신만으로 취소하지 마세요.');
      if(day===today)result.push(label+'실제 출석과 변경 여부를 기록하세요. 취소가 확정된 뒤에만 대기 초안을 확인하세요.');
    }
  }
  if(result.length===1)result.push('현재 별도로 확인할 준비 항목이 없습니다.');
  return result;
}
// 한 번만 두 파일을 다시 연다. 직전 실행의 명단이나 연락 상태는 재사용하지 않는다.
function loadPlaces(folder,reader){
  for(let attempt=0;attempt<2;attempt++){
    try{return {places:reader(folder),retried:attempt===1};}
    catch(err){
      const issue=err.code==='ETIMEDOUT'?'대장 읽기 시간 초과':
        err.code==='ENOENT'?(err.syscall?.startsWith('spawn')?'Python 실행 경로':'대장 또는 창구 목록 경로'):
        err.code==='EACCES'||err.code==='EBUSY'?'파일 접근 상태':
        Number.isInteger(err.status)?'대장 읽기 프로그램과 엑셀 파일':'대장과 창구 목록의 형식 및 내용';
      if(attempt===1)return {issue};
    }
  }
}
function report(base,batch,summary,feb,now,reader=read){
  const folder=path.join(base,dir);
  if(!fs.existsSync(folder))return '';
  const today=kst(now), lines=[];
  if(!A.cohort.dated)lines.push('모집처 추천을 쉽니다. 개강일이 정해질 때까지 모든 모집 연락을 보류합니다.');
  else if(today>='2026-12-16'&&today<='2026-12-30'){
    const {places,retried,issue}=loadPlaces(folder,reader);
    if(issue)lines.push('모집처 추천 미확인. 두 차례 대조에 실패했습니다. 확인할 항목은 '+issue+'입니다.');
    if(places){
      if(retried)lines.push('모집대장과 창구 목록을 다시 읽어 현재 상태를 확인했습니다.');
      try{lines.push(...venues(places,summary,now));}
      catch{lines.push('모집처 추천 미확인. 신청 집계의 과정 순서와 형식을 확인하세요.');}
    }
  }
  try{lines.push(...attendance(batch,feb,now));}
  catch{lines.push('참석 준비 미확인. 기존 수업 보고를 확인하세요.');}
  return '\n\n'+lines.join('\n');
}
module.exports={report,read,venues,attendance};
