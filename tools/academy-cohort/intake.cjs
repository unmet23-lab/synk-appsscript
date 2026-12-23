'use strict';
const crypto=require('node:crypto');
const A=require('../../experiences/academy-cohort/core.js');
const {extract}=require('../../experiences/academy-cohort/notices.cjs');
const [teacher,three,once,custom]=A.kinds;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const kst=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const email=i=>String(i.email||'').trim().toLowerCase();
const isTest=i=>i.classification?.isTest===true || /SYNK 기능 점검|실제 문의 아님|실제 신청 아님|실제 지원 아님|수신 시험/.test(i.message);
const header=/^\[(?:(?:강사1기|사장님[13]회) 사전 신청|사장님 (?:무료 실습|출강) 신청)\]\r?\n/;
const idOK=x=>typeof x==='string'&&/^[A-Z]\d{3}$/.test(x);
const refOK=x=>typeof x==='string'&&/^[a-f0-9]{20}$/.test(x);
const unique=(arr,key)=>new Set(arr.map(x=>x[key])).size===arr.length;
function assert(ok) { if(!ok)throw Error('검증 실패'); }
function valid(i,now) {
  const at=Date.parse(i.submittedAt);
  return i.classification?.isTest===false && i.classification.category==='shift-lecture' && !i.classification.reviewNeeded &&
    !isTest(i) && ['new','replied'].includes(i.status) && typeof i.responseId==='string' && !!i.responseId &&
    typeof i.id==='string' && /^[a-z0-9_-]{1,220}$/i.test(i.id) && Number.isSafeInteger(i.revision) &&
    /^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(email(i)) && i.type==='SHIFT · 학교·기업·기관 AI 강의' &&
    i.consent==='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.' &&
    at>=Date.parse('2026-12-15T00:00+09:00') && at<=now;
}
// 날짜를 정하기 전에 받는 강사 신청의 확인 글이다. 공개 신청 쪽 app.js가 보내는 글과 같아야 한다.
const undatedTerm='과정조건확인 132만원 유료 과정 2027년 2월 시작 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인';
const terms=[
  '과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인',
  '참여조건확인 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인',
  '참여조건확인 사장님 실습 최초 참여(처음 참여) 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인'
];
function read(i,now) {
  if(!valid(i,now))return;
  const lines=i.message.split(/\r?\n/);
  const pre=extract(i,now);
  if(pre){
    const {r}=pre;
    const undated=lines[1]==='가능일 '+A.undated;
    if(lines.at(-2)!==(undated&&r.kind===teacher?undatedTerm:terms[A.kinds.indexOf(r.kind)]))return;
    if(undated)return {...pre,pre:true};
    // 날짜를 걷기 전 화면에서 낸 신청이다. 1월 일정에 답한 것이라 새 일정을 알리고 다시 여쭐 때까지 자동으로 등록하지 않는다.
    if(!A.cohort.dated)return;
    if(r.kind===three && lines.at(-3)!=='필수일정확인 2027-01-19 및 2027-01-26 필수 참석 가능')return;
    if(r.kind===teacher && (!r.f9||!r.f10||lines.at(-3)!=='필수일정확인 2027-01-12 첫 수업 참석 필수 확인' ||
       !lines.includes('2월9일가능 '+r.f9)||!lines.includes('2월10일대체 '+r.f10)))return;
    return {...pre,pre:true};
  }
  const received=kst(Date.parse(i.submittedAt));
  if(received<'2027-02-01')return;
  let r;
  if(lines[0]==='[사장님 무료 실습 신청]'){
    if(!/^실습 과제 \S/.test(lines[2]) || lines.at(-1)!=='무료 실습 확인 첫 참여 1인 사업자, 준비물 확인, 7일과 14일 뒤 회신 동의')return;
    r=A.parse(lines.slice(0,2).join('\n'));
  }else if(lines[0]==='[사장님 출강 신청]'){
    if(!/^인원 [1-9]\d*명$/.test(lines[2])||!Number.isSafeInteger(Number(lines[2].slice(3,-1))))return;
    let pos=4;
    if(lines[3]==='방식 방문 출강 (visit)'){
      if(!/^방문 지역\(시군구\) \S/.test(lines[pos++]))return;
    }else if(lines[3]!=='방식 실시간 온라인 (online)')return;
    const features=[];
    if(lines[pos]?.startsWith('먼저 배울 기능 '))features.push(lines[pos++]);
    if(lines[pos]?.startsWith('함께 배우고 싶은 기능 '))features.push(lines[pos++]);
    if(pos<lines.length&&!/^실습 과제 \S/.test(lines[pos]) || !features.length&&pos===lines.length)return;
    r=A.parse([...lines.slice(0,2),...features].join('\n'));
  }else return;
  if(r.date<=received)return;
  return {r,ref:hash([i.responseId,email(i),i.message,i.submittedAt]).slice(0,20),pre:false};
}
function intake({items,rows,controls,ledger,now,salt}) {
  A.dump(rows);
  const people=controls.people;
  assert(Array.isArray(items)&&Array.isArray(people)&&Array.isArray(ledger)&&typeof salt==='string'&&/^[a-f0-9]{64}$/.test(salt));
  assert(['','09','10'].includes(controls.feb)&&typeof controls.open==='boolean');
  for(const list of [people,ledger])assert(unique(list,'id')&&unique(list,'ref')&&list.every(x=>idOK(x.id)&&refOK(x.ref)));
  assert(people.every(c=>rows.some(r=>r.id===c.id)&&typeof c.inquiry==='string'&&/^[a-z0-9_-]{1,220}$/i.test(c.inquiry))&&unique(people,'inquiry'));
  assert(unique(ledger,'contact')&&unique(ledger,'key'));
  assert(ledger.every(x=>Object.keys(x).length===4&&[x.key,x.contact].every(k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k))));
  const keyed=v=>crypto.createHmac('sha256',salt).update(v).digest('hex');
  const manual=rows.some(r=>!people.some(c=>c.id===r.id)&&!ledger.some(l=>l.id===r.id));
  const merged=rows.slice(), next=ledger.slice(), proposals=[], active=new Map(), pending=[], coaching=[];
  const apps=items.filter(i=>!isTest(i)&&header.test(i.message)).sort((a,b)=>Date.parse(a.submittedAt)-Date.parse(b.submittedAt));
  const protectedMail=i=>items.some(j=>email(j)===email(i)&&(j.classification?.category==='privacy'||j.classification?.reviewNeeded));
  const reserved=new Set([...rows,...ledger].map(r=>r.id));
  let number=1;
  if(manual)pending.push('수기 접수와 메일 중복 대조 필요. 신규 자동 등록 보류');
  for(const i of apps) {
    const key=keyed('response/'+i.responseId), contact=keyed('email/'+email(i));
    const old=ledger.find(x=>x.key===key||x.contact===contact);
    const before=/\n가능일 2027-/.test(i.message)&&!A.cohort.dated;
    const hold=()=>pending.push((old?.id||key.slice(0,10))+(before?' 옛 1월 일정으로 낸 신청. 새 일정 안내와 원본 대조':' 원본 및 철회 여부 대조'));
    if(i.status==='closed')continue;
    let data;
    try{ data=read(i,now); }catch{}
    if(!data||protectedMail(i)||apps.some(j=>j!==i&&(email(j)===email(i)||i.responseId===j.responseId||i.id===j.id))) {hold();continue;}
    const {r,ref,pre}=data;
    const ctl=people.find(x=>x.ref===ref||x.inquiry===i.id||old&&x.id===old.id);
    if(old&&(old.ref!==ref||old.contact!==contact||old.key!==key) ||
       ctl&&(ctl.ref!==ref||ctl.inquiry!==i.id||old&&old.id!==ctl.id)||
       (!ctl&&!old&&(manual||i.status!=='new'))){hold();continue;}
    while(reserved.has('W'+String(number).padStart(3,'0')))number++;
    const id=old?.id||ctl?.id||('W'+String(number).padStart(3,'0'));
    if(next.some(x=>x!==old&&(x.id===id||x.ref===ref||x.key===key||x.contact===contact))||active.has(id)){hold();continue;}
    const prev=rows.find(x=>x.id===id);
    // 날짜 없이 낸 신청은 뒤에 담당자가 본인에게 확인해 날짜를 채운다. 그 날짜를 신청 원문과 견주지 않는다.
    const blank=pre&&!r.dates.length;
    if(!idOK(id)||!prev&&merged.length>=2000||prev&&(!ctl||r.kind!==prev.kind||r.wait!==prev.wait||
      (pre && r.shop!==prev.shop)||!blank&&(r.f9!==prev.f9||r.f10!==prev.f10)||
      (r.primary && r.primary!==prev.primary)||JSON.stringify(r.extra)!==JSON.stringify(prev.extra)||
      !blank&&(prev.date&&!(r.kind===custom?r.date===prev.date:r.dates.includes(prev.date))||
      r.kind!==custom&&JSON.stringify([...prev.dates].sort())!==JSON.stringify([...r.dates].sort())))){hold();continue;}
    reserved.add(id);
    if(!old)next.push({key,contact,ref,id});
    if(!prev)merged.push({...r,id});
    if(!ctl)proposals.push({id,ref,inquiry:i.id,active:false,accessSent:false,result:''});
    active.set(id,{pre,at:Date.parse(i.submittedAt),item:i,enabled:ctl?.active===true});
  }
  for(const row of rows)if(!active.has(row.id)&&row.state!=='취소')pending.push(row.id+' 수기 또는 변경 자료. 연결과 동의 재확인');
  for(const old of ledger)if(!active.has(old.id)&&!rows.some(r=>r.id===old.id))pending.push(old.id+' 이전 접수 재확인. 연결 보류');
  assert(['id','ref','key','contact'].every(k=>unique(next,k)));
  A.dump(merged);
  // 수기 확정 강사와 정상 답변 종료 건만 담당자가 재확인할 수 있다. 연락 승인과 별개다.
  const manualTeachers=new Set();
  for(const row of rows.filter(r=>r.kind===teacher&&r.state==='확정'&&!active.has(r.id))){
    const ctl=people.find(c=>c.id===row.id);
    const old=ledger.find(x=>x.id===row.id);
    if(!ctl&&!old&&!row.id.startsWith('W')){manualTeachers.add(row.id);continue;}
    if(!ctl||ctl.active!==true||old&&ctl.ref!==old.ref)continue;
    const closed=apps.find(i=>i.id===ctl.inquiry&&i.status==='closed');
    if(!closed||protectedMail(closed)||apps.some(i=>i!==closed&&(i.responseId===closed.responseId||email(i)===email(closed))))continue;
    const source=extract({...closed,status:'replied'},now);
    if(source?.ref===ctl.ref&&source.r.kind===teacher&&(!source.r.dates.length||source.r.f9===row.f9&&source.r.f10===row.f10))manualTeachers.add(row.id);
  }
  // 질문과 회신은 본인 대조와 검토 전까지 원본과 분리한다.
  for(const i of items.filter(x=>!isTest(x)&&/^\[수업 (복습 문의|성과 회신)\]/.test(x.message)&&x.status==='new')){
    let line='검토 대기 '+keyed('response/'+i.responseId).slice(0,10);
    const entry=[...active].find(([,v])=>email(v.item)===email(i)&&v.enabled);
    const row=entry&&merged.find(x=>x.id===entry[0]&&x.state==='확정');
    const [tag,topic,body,...extra]=i.message.split(/\r?\n/);
    if(valid(i,now)&&!protectedMail(i)&&row&&!extra.length&&topic==='업무 '+row.primary&&row.primary){
      const m=/^(\d{4}-\d\d-\d\d) (7|14|30) (미사용|자동|직접) (\d{1,7}) (\d{1,4}(?:\.\d)?) (\d{1,4}(?:\.\d)?)$/.exec(body);
      if(tag==='[수업 성과 회신]'&&m){
        const x={lesson:m[1],day:+m[2],mode:m[3],count:+m[4],before:+m[5],after:+m[6]};
        const window=A.days(row).find(d=>d.lesson===x.lesson&&d.day===x.day);
        if(window&&window.due<=kst(Date.parse(i.submittedAt))&&!row.observations.some(v=>v.lesson===x.lesson&&v.day===x.day)){
          try{A.observe([structuredClone(row)],row.id,x);line+=' '+row.id+' '+row.staff+' 결과 대조 '+body;}catch{}
        }
      }else if(tag==='[수업 복습 문의]'&&A.shops.some(s=>body?.startsWith(s+' '))&&/^\S+ (첫걸음|검산|재시도|수업질문|추가설명)$/.test(body)){
        line+=' '+row.id+' '+row.staff+' '+topic+' '+body;
      }
    }
    coaching.push(line);
  }
  return {merged,next,proposals,active,pending,coaching,manualTeachers};
}
module.exports={intake,read,kst,hash,assert,idOK};
