'use strict';
// 학생 관리의 「틀」(자료 · 동작). 설계 docs/디자인/학생관리_20261127/설계.md.
// 해외 지점과 국내 담당이 한 화면에서 지점별 오늘 출결, 학생 한 명의 길, 재학생 만료 알림을 본다.
// 자료는 「LAB 한국어 수업」과 같은 SYNK ID 로그인으로 중앙 수업 서버의 교사 개요(/api/teacher/overview 붙임)에서 읽는다. 회사 서버에는 학생 자료를 두지 않는다.
// 볼 수 있는 반은 중앙의 반 배정이 정한다. 출결 찍기와 TOPIK 넣기는 LAB 반 화면이 맡고, 이 화면은 재학 기록과 반의 지점만 고친다.
// 겉(HTML)은 students-view.js(StudentsView)가 그린다. 이 파일은 보기 자료(vm)를 만들어 넘기고 단추의 data-st-action만 읽는다.
// 학생 카드는 시안 3 「한 장」대로 「챙길 차례」 목록 안에서 펼쳐진다. 목록을 다시 그릴 때 쓰던 칸 · 초점 · 고른 알약 자리를 지킨다.
// view는 「밀착 관리」(care)와 「출결 · 만료」(records) 가운데 보는 판이다. tone · pick · railAll은 밀착 관리의 고른 알약 · 고른 학생 · 줄을 다 펼쳤는지다.
const ST_FRESH=()=>({desktopOld:false,bridge:null,owner:null,canListen:false,unsubscribe:null,data:null,auth:null,loading:false,error:'',notice:'',branch:'all',stage:'',card:null,saving:false,away:false,others:false,focusNext:null,focusLater:null,
  view:'care',tone:'',pick:null,railAll:false,permitSaving:false,permitNote:null,permitDraft:null,permitOld:false,report:null});
const students={...ST_FRESH(),epoch:0};
// 중앙 lib/synk-classroom-students.js의 STAGES · VISAS와 같은 값이다. 이름은 화면 글이다(맹검 「설명 없는 PATH」 지적으로 「유학 수속」).
const ST_STAGES=[['academy','어학원 재원','반에서 TOPIK · 회화 · 영어 수업'],['path','유학 수속','PATH로 서류 점검 · 번역 초안 · 면접 연습'],['arrived','입국 · 정착','주거 계약 · 정착 멘토'],['enrolled','한국 재학','출석 · 체류 · TOPIK 유지']];
const ST_VISAS=[['D-2-1','D-2-1 전문학사'],['D-2-2','D-2-2 학사'],['D-2-3','D-2-3 석사'],['D-2-4','D-2-4 박사'],['D-2-5','D-2-5 연구'],['D-2-6','D-2-6 교환'],['D-2-7','D-2-7 일-학습 연계'],['D-2-8','D-2-8 단기'],['D-4-1','D-4-1 대학 부설 어학연수'],['D-4-7','D-4-7 외국어 연수']];
const ST_RETURN='synk-students-return',ST_RETURN_MS=15*60*1000;
// 돌아오기 표시는 시각을 함께 적는다. 15분이 지났거나 로그인 시작이 실패했거나 탭을 떠나면 지워 다른 로그인을 가로채지 않는다(Fable 최종 F6).
const stReturnMark=()=>{try{sessionStorage.setItem(ST_RETURN,String(Date.now()));}catch{}};
const stReturnClear=()=>{try{sessionStorage.removeItem(ST_RETURN);}catch{}};
// 「내 수업」 로그인은 끝나면 LAB 수업으로 돌아온다(회사 서버의 고정 콜백). 이 화면에서 시작한 로그인이면 app.js가 주소를 읽기 전에 이 화면으로 옮긴다.
(function studentsReturnFromSignIn(){
  try{
    const url=new URL(location.href);
    const marked=Number(sessionStorage.getItem(ST_RETURN));if(!marked)return;
    if(!(Date.now()-marked>=0&&Date.now()-marked<ST_RETURN_MS)){sessionStorage.removeItem(ST_RETURN);return;}
    if(url.searchParams.get('tab')!=='teaching'||!(url.searchParams.has('teachingConnected')||url.searchParams.has('teachingError')))return;
    sessionStorage.removeItem(ST_RETURN);const failed=url.searchParams.has('teachingError');
    url.searchParams.delete('teachingConnected');url.searchParams.delete('teachingError');url.searchParams.set('tab','students');
    history.replaceState(null,'',url.pathname+url.search+url.hash);if(failed)students.error='SYNK ID 로그인을 마치지 못했어요. 다시 눌러 주세요.';
  }catch{}
})();
function studentsOwner(){return JSON.stringify([state.user?.id||null,state.synkUserId||null]);}
// 계정이 바뀌거나 로그아웃하면 앞 계정의 학생 자료 · 거르기 · 안내 · 열린 카드를 모두 지운다(카본 A5). 카드는 목록 안에 있으므로 다음 그리기에서 사라진다.
function studentsCloseCard(){students.card=null;students.saving=false;}
function studentsReset(){
  students.epoch++;studentsUnlisten();try{students.bridge?.dispose?.();}catch{}
  studentsCloseCard();const {away}=students;Object.assign(students,ST_FRESH(),{away});
}
// 다른 탭으로 가거나 로그아웃하면 app.js render()가 부른다. 카드를 닫고 로그인 듣기를 그치며, 돌아올 때 로그인을 다시 확인하게 표시한다.
function studentsLeave(){
  if(students.owner&&(!state.user||students.owner!==studentsOwner()))studentsReset();
  if(students.card)studentsCloseCard();studentsUnlisten();students.away=true;
  if(!state.user||state.tab!=='teaching')stReturnClear();
}
async function studentsBridge(){
  if(students.owner&&students.owner!==studentsOwner())studentsReset();
  if(students.bridge)return students.bridge;
  const epoch=students.epoch,owner=studentsOwner(),module=window.synkDesktop?.teacher?null:await import('/teaching-host.js');
  if(epoch!==students.epoch)throw Object.assign(new Error('로그인한 계정이 바뀌었어요. 학생 관리를 다시 열어 주세요.'),{code:'ACCOUNT_CHANGED'});
  if(students.bridge)return students.bridge;
  const raw=window.synkDesktop?.teacher||module.createBrowserTeacherBridge();
  const bridge=typeof teachingBridgeForCompany==='function'?teachingBridgeForCompany(raw,owner):raw;
  students.bridge=bridge;students.owner=owner;students.canListen=typeof raw.onAuthChanged==='function';studentsListen();return bridge;
}
// 저장된 로그인을 되살리는 중(restoring)이거나 PC 앱처럼 쪽을 옮기지 않고 로그인이 끝나도 화면이 따라오게, 이 탭에 있는 동안 로그인 바뀜을 듣는다(카본 A3).
// 브라우저 다리는 듣는 동안 30초마다 로그인을 확인하므로 탭을 떠나면 그친다.
function studentsViewActive(){return typeof state!=='undefined'&&(state.tab==='students'||(state.tab==='crm'&&typeof crmHubState!=='undefined'&&crmHubState.section==='students'));}
function studentsListen(){
  if(!students.bridge||!students.canListen||students.unsubscribe||!studentsViewActive())return;
  const epoch=students.epoch;
  students.unsubscribe=students.bridge.onAuthChanged(auth=>{
    if(epoch!==students.epoch)return;const was=students.auth?.signedIn===true;students.auth=auth;
    if(auth.signedIn){if((!was||!students.data)&&!students.loading)studentsLoad({quiet:Boolean(students.data)});}
    else{if(was){students.data=null;studentsCloseCard();}studentsPaint();}
  });
}
function studentsUnlisten(){try{students.unsubscribe?.();}catch{}students.unsubscribe=null;}
async function studentsRequest(operation,params={}){
  const bridge=await studentsBridge(),result=await bridge.accountRequest('classroom',{operation,...params});
  if(result?.ok!==true)throw Object.assign(new Error(result?.error?.message||'수업 서버에 닿지 못했어요. 잠시 뒤 다시 해 주세요.'),{code:result?.error?.code,status:result?.error?.status});
  return result;
}
// 새 학생 자료를 받아 바꿨으면 true를 돌려준다(저장 뒤 카드가 새 값을 읽었는지 안다).
async function studentsLoad({quiet=false}={}){
  const epoch=students.epoch;let fresh=false;students.loading=true;if(!quiet)studentsPaint();
  try{
    const bridge=await studentsBridge(),auth=await bridge.authStatus();if(epoch!==students.epoch)return;students.auth=auth;
    if(!auth.signedIn){students.data=null;return;}
    // 안부를 이번에 못 붙였는지는 중앙의 careUnavailable이 가른다. 앞 응답과 견주면 스위치를 끈 때와 섞인다(Fable ws-care-checkin F1).
    const data=await studentsRequest('teacherOverview');if(epoch!==students.epoch)return;
    // 중앙이 이번에 학생 기록을 붙이지 못했으면(시간 예산 · 실패) 앞서 읽은 학생 자료를 덮지 않는다(Fable 최종 F3).
    if(!data.students&&data.studentsUnavailable&&students.data?.students){students.error='학생 기록을 새로 읽지 못했어요. 앞서 읽은 내용을 보여 드려요. 잠시 뒤 「새로 고침」을 눌러 주세요.';return;}
    students.data=data;students.error='';fresh=Boolean(data.students);
  }catch(error){if(epoch===students.epoch)students.error=error.message||'학생 관리를 불러오지 못했어요.';}
  finally{if(epoch===students.epoch){students.loading=false;studentsPaint();}}
  return fresh;
}
function ensureStudents(){
  if(!studentsViewActive())return;
  studentsBars(document.getElementById('students-root'));
  if(students.owner&&students.owner!==studentsOwner())studentsReset();
  const entered=students.away;students.away=false;studentsListen();
  // 처음 열 때, 그리고 자료 없이 떠났다 돌아올 때(로그인 확인 중 · 로그인 안 함 · 오류) 다시 확인한다.
  if(!students.loading&&(!students.auth||entered&&!students.data))studentsLoad();
}
// 회사 화면의 CSP는 인라인 style을 막는다. 막대 너비는 그린 뒤 CSSOM으로 넣는다.
function studentsBars(root){for(const bar of root?.querySelectorAll?.('[data-st-w]')||[])bar.style.width=Math.max(0,Math.min(100,Number(bar.dataset.stW)||0))+'%';}
function studentsPage(){return StudentsView.page(StudentsView.inner(studentsModel()));}

// ── 다시 그리기: 쓰던 칸 · 초점 · 고른 알약 자리를 지킨다 ──
// 화면은 innerHTML로 통째 다시 그린다. 그 전에 카드의 쓰던 칸(카본 A1 · A7)과 초점 자리([data-st-focus] 또는 칸 이름)를 읽고, 그린 뒤 되돌린다.
function studentsCardKeep(root){
  const form=root?.querySelector?.('[data-st-form]');if(!form||!students.card||form.dataset.key!==students.card.classId+':'+students.card.learnerId)return null;
  const draft={};for(const name of ST_FIELDS)if(form.elements[name])draft[name]=form.elements[name].value;
  return draft;
}
function studentsFocusRead(root){
  const el=document.activeElement;if(!el||!root.contains(el))return null;
  if(el.name&&el.form?.matches?.('[data-st-form]')){let caret=null;try{if(typeof el.selectionStart==='number')caret=[el.selectionStart,el.selectionEnd];}catch{}return {name:el.name,caret};}
  if(el.matches('[data-st-form]'))return students.focusLater?{key:students.focusLater}:{form:true};
  const key=el.closest('[data-st-focus]')?.dataset.stFocus;return key?{key}:null;
}
function studentsFocusWrite(root,kept){
  const moved=students.focusNext;students.focusNext=null;
  const want=moved?{key:moved}:kept;if(!want)return;
  let el=want.name?root.querySelector(`[data-st-form] [name="${CSS.escape(want.name)}"]`):want.key?root.querySelector(`[data-st-focus="${CSS.escape(want.key)}"]`):want.form?root.querySelector('[data-st-form]'):null;
  // 저장하는 동안 저장 단추가 잠기면 카드에 초점을 두었다가, 풀리면 그 단추로 돌려준다.
  // 그 자리가 사라졌으면(지우기 뒤의 지우기 단추, 옮겨 간 줄) 열린 카드에 초점을 둔다(카본 A4).
  if(!el&&students.card&&(want.name||want.form||/^(card-|ag:|care-edit$)/.test(want.key||'')))el=root.querySelector('[data-st-form]');
  if(el?.disabled){students.focusLater=want.key||null;el=root.querySelector('[data-st-form]');}else if(want.key)students.focusLater=null;
  if(!el)return;el.focus({preventScroll:true});
  if(want.caret)try{el.setSelectionRange(want.caret[0],want.caret[1]);}catch{}
  if(moved)el.scrollIntoView?.({block:'nearest'});
}
// 고르는 줄(지점 · 단계)은 회색 홈 안 흰 알약이다. 고른 칸이 바뀌면 앞 칸에서 새 칸으로 앞쪽 끝이 먼저 닿게 옮겨 간다(420ms). 움직임 줄이기면 바로 바뀐다.
function studentsJellyRead(root){
  const at={};for(const group of root.querySelectorAll('[data-st-jelly]')){const b=group.querySelector(':scope>[aria-pressed="true"]');at[group.dataset.stJelly]={scroll:group.scrollLeft,...(b&&b.offsetWidth?{id:b.dataset.stFocus,x:b.offsetLeft,w:b.offsetWidth}:{})};}
  return at;
}
function studentsJellyWrite(root,at){
  const still=matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  for(const group of root.querySelectorAll('[data-st-jelly]')){
    const was=at[group.dataset.stJelly];if(!was)continue;group.scrollLeft=was.scroll;
    const b=group.querySelector(':scope>[aria-pressed="true"]');
    if(still||!was.id||!b||was.id===b.dataset.stFocus||!b.offsetWidth||typeof b.animate!=='function')continue;
    const pill=document.createElement('span');pill.className='st-jelly';pill.setAttribute('aria-hidden','true');group.prepend(pill);b.classList.add('st-arriving');
    const A={x:was.x,w:was.w},B={x:b.offsetLeft,w:b.offsetWidth},right=B.x>A.x,mix=(p,q,t)=>p+(q-p)*t;
    const lead=right?mix(A.x,B.x,.22):mix(A.x,B.x,.78),tail=right?mix(A.x+A.w,B.x+B.w,.78):mix(A.x+A.w,B.x+B.w,.22);
    const frame=(x,w,y)=>({transform:`translateX(${x}px) scaleY(${y})`,width:w+'px'});
    const motion=pill.animate([frame(A.x,A.w,1),{...frame(lead,tail-lead,.88),offset:.45},{...frame(B.x,B.w,1.05),offset:.78},frame(B.x,B.w,1)],{duration:420,easing:'cubic-bezier(.3,.7,.25,1)'});
    const done=()=>{pill.remove();b.classList.remove('st-arriving');};motion.onfinish=done;motion.oncancel=done;
  }
}
// 쓰던 칸은 사용자가 바꾼 칸만이다. 마지막으로 그린 저장값(card.base)과 다른 칸만 남긴다.
// 그래서 카드를 연 채 다시 읽으면 손대지 않은 칸에는 새 값이 들어오고, 옛 값이 새 판 번호와 함께 저장되어 남의 고침을 덮지 않는다(Fable 최종 F1).
function studentsChanged(typed,base){
  if(!base)return typed;const out={};
  for(const [name,value] of Object.entries(typed))if(String(value??'')!==String(base[name]??''))out[name]=value;
  return Object.keys(out).length?out:null;
}
// 판 안 허가 칸: 마지막으로 그린 값과 다르게 적은 칸만 적던 값으로 남긴다. 저장 성공 · 409처럼 코드가 비운 적던 값은
// 그려진 값과 같아 되살리지 않는다(Fable ws-care-report F2: 「미리 보기」를 누르면 적던 허가 시간이 사라지던 자리).
function studentsPermitKeep(root){
  const form=root?.querySelector?.('[data-st-permit]');if(!form)return;
  // 다른 학생을 고른 다시 그리기에서는 앞 학생의 칸을 남기지 않는다. 돌아왔을 때 저장하지 않은 값이 저장된 값처럼 서지 않게 한다.
  const key=form.dataset.class+':'+form.dataset.learner;if(key!==students.pick)return;
  // 그린 값과 달라진 칸만 적던 값에 더한다. 한 칸만 고쳤으면 다른 칸은 중앙 값으로 그린다(Fable ws-care-report FA1: 다른 직원이 바꾼 체크를 옛 화면 값으로 덮던 자리).
  const hours=form.elements.weeklyHours?.value??'',free=Boolean(form.elements.offtimeFree?.checked);
  const draft={...(students.permitDraft?.key===key?students.permitDraft:{key})};
  if(hours!==form.dataset.baseHours)draft.hours=hours;
  if(free!==Boolean(form.dataset.baseFree))draft.free=free;
  if('hours' in draft||'free' in draft)students.permitDraft=draft;
}
function studentsPaint(){
  const root=document.getElementById('students-root');if(!root)return;
  studentsPermitKeep(root);
  const draft=studentsCardKeep(root),focus=studentsFocusRead(root),jelly=studentsJellyRead(root);
  if(students.card){if(draft&&!students.card.draftCleared)students.card.draft=studentsChanged(draft,students.card.base);students.card.draftCleared=false;}
  root.innerHTML=StudentsView.inner(studentsModel());studentsBars(root);studentsFocusWrite(root,focus);studentsJellyWrite(root,jelly);
}

// ── 보기 자료(vm): 겉이 바뀌어도 그대로인 셈 ──
const stStage=id=>ST_STAGES.find(row=>row[0]===id)?.[1]||'어학원 재원';
const stJosa=(word,a,b)=>{const w=String(word||''),c=w.charCodeAt(w.length-1)-0xAC00;return c>=0&&c<11172&&c%28?a:b;};
const stMd=value=>{if(!value)return '';const [,m,d]=value.split('-').map(Number);return `${m}.${String(d).padStart(2,'0')}`;};
function stDateLabel(value){if(!value)return '';const [y,m,d]=value.split('-').map(Number);return `${m}월 ${d}일 ${'일월화수목금토'[new Date(Date.UTC(y,m-1,d)).getUTCDay()]}요일`;}
const stLeft=n=>n>0?`${n}일 남음`:n===0?'오늘 만료':`${-n}일 지남`;
// 알림 하나(학생 한 명의 한 종류)를 「챙길 차례」 한 줄로. 날짜 없는 알림(연속 결석 · 출석)과 이미 지난 만료는 「지금」에 둔다.
function stAgendaItems(alert,l){
  const v=l.stay||{},out=[],base={classId:alert.classId,learnerId:alert.learnerId,name:l.name||'이름 없음'},mentor=v.mentorName?`멘토 ${v.mentorName}`:'';
  const where=(...bits)=>[...bits,mentor].filter(Boolean).join(' · ');
  for(const k of alert.kinds){
    if(k.kind==='streak')out.push({...base,anchor:'streak',rank:0,date:null,what:`${k.count}회 이어서 결석`,say:`${k.count}회 연속 결석`,where:where(l.className),tone:'bad',tail:''});
    else if(k.kind==='attendance'){const uni=k.source==='university';out.push({...base,anchor:uni?'attendance-university':'attendance',rank:1,date:null,what:`${uni?'대학 ':''}출석 ${k.percent}%`,say:`${uni?'대학 ':''}출석 ${k.percent}%`,where:uni?where(v.university,v.program):where(l.className),tone:'bad',tail:''});}
    else if(k.kind==='stay'||k.kind==='topik'){
      const stay=k.kind==='stay',label=stay?'체류':'TOPIK',t=l.topikBest,n=k.daysLeft;
      out.push({...base,anchor:k.kind,rank:2,date:k.expiresOn||null,daysLeft:n,what:`${label} 만료`,
        say:n>0?`${label} 만료 ${n}일 전`:n===0?`오늘 ${label} 만료`:`이미 ${-n}일 지난 ${label} 만료`,
        where:stay?where(v.university||l.className,v.program,k.visaKind?`비자 ${k.visaKind}`:''):where(l.className,`TOPIK ${t?.kind==='I'?'I':'II'} ${k.level}급`),
        tone:n<=30?'bad':'warn',tail:n>0?`D-${n}`:`${stMd(k.expiresOn)} 만료`,spoken:`, ${stLeft(n)}`});
    }
  }
  return out;
}
// ── 밀착 관리: 학생 한 명의 다섯 신호(설계 docs/디자인/학생관리_20261127/밀착관리.md) ──
// 다섯 신호는 카드의 점과 같은 차례다: 출석, 주간 안부, TOPIK, 체류, 시간제 취업. 출석 · TOPIK · 체류는 중앙 개요의 학생 기록으로,
// 주간 안부와 시간제 취업은 중앙이 학생 줄에 붙인 checkin · work 칸(2 · 3조각)으로 이 화면이 가른다. 스위치가 꺼져 칸이 없으면 「준비 중」이다.
// 판정은 규칙이다(언어 모델 없음). 묶어 읽은 글은 켜진 신호를 사실 그대로 말하고, 근거가 된 신호 이름을 함께 단다. 진단이나 단정은 쓰지 않는다.
const ST_TONES=[['bad','급함'],['warn','살핌'],['ok','순조'],['before','입국 전']];
const ST_LEVEL={bad:0,warn:1,ok:2,none:3};
const ST_RAIL=4,ST_TOPIK_URGENT=30,ST_WATCH_GAP=10;
const stPeople=n=>n>=1&&n<=10?['한','두','세','네','다섯','여섯','일곱','여덟','아홉','열'][n-1]+' 명':n+'명';
const stDays=(from,to)=>{const at=v=>{const [y,m,d]=v.split('-').map(Number);return Date.UTC(y,m-1,d)/86400000;};return at(to)-at(from);};
function stAttendanceTile(l,alert,rules){
  const v=l.stay||{},rate=l.attendanceRate,min=rules.attendanceMinimum,watch=min+ST_WATCH_GAP;
  const streak=alert?.kinds?.find(k=>k.kind==='streak')?.count||0,lit=streak>=rules.streakMinimum,uni=v.universityAttendance??null,d4=String(v.visaKind||'').startsWith('D-4');
  const counted=rate&&rate.recorded>=rules.attendanceMinRecords?rate:null;
  // 급함은 중앙 알림과 같은 셈이다. 반 출석은 중앙이 반올림 전 값으로 가른 below를 쓴다(Fable F2: 16/23처럼 반올림하면 70%가 되는 비율).
  const classLow=Boolean(counted?.below),classWatch=Boolean(counted)&&counted.percent<watch,uniLow=uni!==null&&uni<min,uniWatch=uni!==null&&uni<watch;
  const level=lit||classLow||uniLow&&d4?'bad':uniWatch||classWatch?'warn':counted||uni!==null?'ok':'none';
  // 연속 결석은 반 수업에서 센 값이라 켜지면 반 출석을 보인다(Fable F1). 아니면 대학 · 반 가운데 낮은 쪽을 보인다. 반 출석은 기록이 모자라면 보이기만 하고 가르지 않는다.
  const source=lit&&rate?'class':uni!==null&&(!counted||uni<=counted.percent)?'university':rate?'class':null;
  const tile={key:'attendance',level,streak,lit,source,uni,uniWatch,classLow,classWatch,classPercent:rate?.percent??null};
  if(source==='university')return {...tile,label:'대학 출석',value:`${uni}%`,sub:v.universityAttendanceOn?`${stMd(v.universityAttendanceOn)} 기준`:'대학이 알려 준 값',percent:uni};
  if(source==='class')return {...tile,label:'반 출석',value:`${rate.percent}%`,sub:lit?`${streak}회 연속 결석`:counted?`최근 ${rate.recorded}회`:`기록 ${rate.recorded}회 · 가르기 전`,percent:rate.percent};
  return {...tile,label:'출석',value:'—',sub:'기록 없음'};
}
function stDateTile(key,label,daysLeft,soon,urgent,sub){
  if(daysLeft===null||daysLeft===undefined)return {key,level:'none',label,value:'—',sub:sub.none};
  const n=daysLeft,level=n<=urgent?'bad':n<=soon?'warn':'ok';
  return {key,level,label,daysLeft:n,value:n>0?`D-${n}`:'만료',sub:n<0?`${-n}일 지남`:n===0?'오늘 만료':n<=urgent?sub.urgent:n<=soon?sub.soon:sub.ok};
}
// 주간 안부(2조각): 중앙 개요가 학생 줄마다 붙인 checkin 칸을 읽는다. 중앙이 안부를 붙이지 않았으면(스위치 꺼짐) checkinWeek가 없다.
// 급함은 답 없는 주가 2주 이상일 때(이번 주는 아직 낼 수 있어 세지 않는다), 살핌은 마지막 답에 「힘들어요」가 있을 때다. 한 번도 답하지 않았으면 가르지 않는다.
const ST_CHECKIN_QUIET=2,ST_CHECKIN_FIELDS=[['study','수업'],['money','생활비'],['mind','몸과 마음']];
// 중앙이 안부를 붙이려다 이번에 못 붙였으면(시간 예산 · 실패, careUnavailable) 스위치 꺼짐과 다른 글을 쓴다(Fable ws-care-checkin F1).
const ST_CARE_MISSED='이번에는 읽지 못했어요';
function stCheckinTile(l,week,missed=false){
  const base={key:'checkin',label:'주간 안부'},c=l.checkin;
  if(!week)return missed?{...base,level:'none',value:'—',sub:ST_CARE_MISSED,missed:true}:{...base,level:'none',value:'—',sub:'학생 앱에서 준비 중',later:true};
  // 중앙은 동의한 적 없는 학생과 동의를 거둔 학생을 똑같이 consent:false로 준다. 두 경우에 모두 맞는 「없음」으로 쓴다(Fable ws-care-checkin F3).
  if(!c||c.consent!==true)return {...base,level:'none',value:'—',sub:c?.consent===false?'안부 동의 없음':'안부 기록 없음'};
  const last=c.last||null,quiet=Number.isInteger(c.quietWeeks)?c.quietWeeks:null,mine=last&&last.week===week;
  // 중앙은 26주가 지난 답을 지운다. 그래서 한 번도 답하지 않은 학생과 26주 넘게 답이 없는 학생을 가르지 못한다. 둘 다 맞는 글로 쓴다(Fable ws-care-checkin F2).
  if(!last)return {...base,level:'none',value:'—',sub:'최근 26주 답 없음'};
  const hard=ST_CHECKIN_FIELDS.filter(([k])=>last[k]==='hard').map(([,label])=>label),when=mine?'이번 주':`${stMd(last.week)} 주`;
  const tile={...base,quiet,hard,lastWeek:last.week,mine};
  // 타일의 큰 글은 좁은 칸에 한 줄로 서게 짧게 둔다(「100%」 · 「D-40」과 같은 꼴).
  if(quiet!==null&&quiet>=ST_CHECKIN_QUIET)return {...tile,level:'bad',value:`${quiet}주`,sub:`답 없음 · 마지막 ${stMd(last.week)} 주`};
  if(hard.length)return {...tile,level:'warn',value:'힘듦',sub:`${hard.join(' · ')} · ${when}`};
  return {...tile,level:'ok',value:'답함',sub:when};
}
// 시간제 취업(3조각): 중앙 개요가 학생 줄마다 붙인 work 칸을 읽는다. 시간제 취업 표가 없으면 workWeek가 없다(설계 7-2절).
// 셀 시간은 「주말 · 공휴일 · 방학 제한 없음」 허가면 평일 시간(방학 주면 0)이고, 아니면 평일과 주말을 더한 시간이다.
// 급함은 셀 시간이 허가 시간을 넘을 때다(허가 없음이면 1시간부터). 살핌은 허가 시간 기록 전인데 일했다고 적었을 때다. 답이 없거나 0시간이면 가르지 않는다.
// 이번 주(아직 적는 중)와 지난주 가운데 허가를 넘긴 주를 먼저 본다. 허가 기록 전이면 일했다고 적은 주를 먼저 본다(카본 A2).
// 그런 주가 없으면 지난주, 지난주가 없으면 이번 주를 보인다.
function stWorkTile(l,week,missed=false){
  const base={key:'work',label:'시간제 취업'},w=l.work;
  if(!week)return missed?{...base,level:'none',value:'—',sub:ST_CARE_MISSED,missed:true}:{...base,level:'none',value:'—',sub:'학생 앱에서 준비 중',later:true};
  if(!w)return {...base,level:'none',value:'—',sub:'기록 없음'};
  // 「제한 없음」은 주당 허가 시간이 있을 때만 뜻이 있다. 허가 없음(0)이나 기록 전이면 주말 · 방학 시간도 센다(카본 A3).
  const hours=Number.isInteger(w.permit?.hours)?w.permit.hours:null,free=w.permit?.offtimeFree===true&&hours>0;
  const permitText=hours===null?'허가 시간 기록 전':hours===0?'허가 없음':`허가 ${hours}시간`;
  if(w.consent!==true)return {...base,level:'none',value:'—',sub:`${permitText} · 근무 동의 없음`,hours};
  const counted=r=>free?(r.vacation?0:r.weekday):r.weekday+r.weekend,sum=r=>r.weekday+r.weekend;
  const rows=[w.last,w.current].filter(r=>r&&Number.isInteger(r.weekday)&&Number.isInteger(r.weekend));
  const over=hours===null?null:rows.find(r=>counted(r)>hours),worked=hours===null?rows.find(r=>sum(r)>0):null,shown=over||worked||rows[0]||null;
  if(!shown)return {...base,level:'none',value:'—',sub:`${permitText} · 근무 답 없음`,hours};
  const total=sum(shown),n=counted(shown),when=shown.week===week?'이번 주':'지난주',offWeek=free&&shown.vacation;
  // 큰 글은 허가와 견주는 셀 시간이다. 제한 없는 허가면 평일 시간만이라 「평일」을 단다.
  // 제한 없는 허가의 방학 주는 세지 않으므로 적은 시간 전부를 「방학 주 · 제한 없음」으로 보인다(카본 A1: 「0시간」으로 보이던 자리).
  const tile={...base,hours,free,total,counted:n,weekday:shown.weekday,weekend:shown.weekend,vacation:shown.vacation,when,value:String(offWeek?total:n),unit:'시간'};
  const sub=offWeek?`방학 주 · 제한 없음 · ${when}`:free?`평일 · ${permitText} · ${when}`:`${permitText} · ${when}`;
  if(over)return {...tile,level:'bad',sub};
  if(hours===null&&total>0)return {...tile,level:'warn',sub:`허가 시간 기록 전 · ${when}`};
  return {...tile,level:total>0||hours!==null?'ok':'none',sub};
}
function stSignals(l,alert,rules,week,workWeek,missed=false){
  const v=l.stay||{},t=l.topikBest;
  const tiles=[
    stAttendanceTile(l,alert,rules),
    stCheckinTile(l,week,missed),
    stDateTile('topik',t?`TOPIK ${t.level}급`:'TOPIK',t?t.daysLeft:null,rules.topikSoonDays,ST_TOPIK_URGENT,{none:'유효한 성적 없음',urgent:'곧 만료',soon:'만료까지',ok:'만료까지'}),
    stDateTile('stay','체류 기간',v.stayExpiresOn&&v.expiry?v.expiry.daysLeft:null,rules.staySoonDays,rules.stayUrgentDays,{none:'만료일 없음',urgent:'곧 만료',soon:'연장 신청 열림',ok:'여유 있음'}),
    stWorkTile(l,workWeek,missed)];
  if(tiles[2].level!=='none')tiles[2].topikLevel=t.level;
  return tiles;
}
// 카드 맨 위의 큰 글: 가장 급한 신호 하나. 같은 급이면 날짜 없는 출석을 먼저, 그다음 끝나는 날이 가까운 차례다.
function stLead(tiles){
  // 근무 시간은 날짜가 없지만 지난 체류 · 성적(남은 날 0 아래) 뒤, 앞으로 올 만료 앞에 둔다(Fable F2: 체류가 지난 학생이 근무 건으로 읽히던 자리).
  const order=x=>x.daysLeft??(x.key==='work'?0:-1e6);
  const lit=tiles.filter(x=>x.level==='bad'||x.level==='warn').sort((a,b)=>ST_LEVEL[a.level]-ST_LEVEL[b.level]||order(a)-order(b));
  return lit[0]||null;
}
function stLeadTitle(x){
  if(x.key==='attendance')return x.lit&&x.level==='bad'?`결석 ${x.streak}회 연속`:`${x.label} ${x.value}`;
  if(x.key==='checkin')return x.level==='bad'?`안부 ${x.quiet}주째 없음`:x.hard.length===1?`${x.hard[0]} 힘들어요`:`안부 힘듦 ${x.hard.length}가지`;
  if(x.key==='work')return x.level==='bad'?(x.hours===0?`허가 없이 ${x.counted}시간`:`근무 ${x.counted}시간 · 허가 ${x.hours}`):`근무 ${x.total}시간 · 허가 기록 전`;
  if(x.key==='topik')return x.daysLeft>0?`${x.label} D-${x.daysLeft}`:`${x.label} 만료`;
  return x.daysLeft>0?`체류 만료 D-${x.daysLeft}`:x.daysLeft===0?'체류 오늘 만료':`체류 ${-x.daysLeft}일 지남`;
}
// 묶어 읽은 글: 켜진 신호마다 한 문장, 사실만. 근거(tag)는 신호 타일 이름이다.
function stReading(tiles,l){
  const out=[];
  for(const x of tiles){
    if(x.level!=='bad'&&x.level!=='warn')continue;
    if(x.key==='attendance'){
      // 타일을 켠 근거를 그대로 말한다. 기준 수를 따로 적지 않고 타일이 넘긴 판정을 쓴다(Fable F5). 연속 결석은 반 수업의 것이다(Fable F1).
      if(x.lit)out.push({tag:'반 출석',level:x.level,text:`수업 결석이 ${x.streak}회 이어졌어요.`});
      if(x.uniWatch)out.push({tag:'대학 출석',level:x.level,text:`대학이 알려 준 출석률이 ${x.uni}%예요.`});
      if((x.classLow||x.classWatch)&&!x.lit)out.push({tag:'반 출석',level:x.level,text:`최근 반 수업 출석이 ${x.classPercent}%예요.`});
    }else if(x.key==='checkin'){
      // 학생이 고른 답을 그대로 옮긴다. 까닭이나 상태를 짐작해 붙이지 않는다.
      if(x.level==='bad')out.push({tag:x.label,level:x.level,text:`안부 답이 ${x.quiet}주째 없어요. 마지막 답은 ${stMd(x.lastWeek)} 주예요.`});
      else out.push({tag:x.label,level:x.level,text:`${x.mine?'이번 주':`${stMd(x.lastWeek)} 주`} 안부에서 ${x.hard.join(' · ')}${stJosa(x.hard.at(-1),'을','를')} 「힘들어요」라고 답했어요.`});
    }else if(x.key==='work'){
      // 학생이 적은 숫자와 직원이 적은 허가만 말한다. 위반이라고 단정하지 않는다.
      const said=x.free?`${x.when} 평일에 ${x.weekday}시간`:`${x.when} ${x.total}시간`;
      if(x.level==='bad')out.push({tag:x.label,level:x.level,text:x.hours===0?`허가 없음으로 적혀 있는데 ${said} 일했다고 적었어요.`:`${said} 일했다고 적었어요. 허가는 주당 ${x.hours}시간이에요.`});
      else out.push({tag:x.label,level:x.level,text:`${x.when} ${x.total}시간 일했다고 적었어요. 허가 시간은 아직 적지 않았어요.`});
    }else if(x.key==='topik')out.push({tag:x.label,level:x.level,text:x.daysLeft>0?`${x.label} 만료가 ${x.daysLeft}일 남았어요.`:`${x.label} 성적이 만료됐어요.`});
    else if(x.key==='stay')out.push({tag:x.label,level:x.level,text:x.daysLeft<0?`체류 기간이 ${-x.daysLeft}일 지났어요.`:x.daysLeft===0?'체류 기간이 오늘 끝나요.':x.level==='bad'?`체류 만료가 ${x.daysLeft}일 남았어요.`:`체류 만료가 ${x.daysLeft}일 남아 연장 신청을 할 수 있어요.`});
  }
  if(!l.stay?.mentorStaffId&&(l.stage==='arrived'||l.stage==='enrolled'))out.push({tag:'멘토',level:'warn',text:'담당 멘토가 아직 정해지지 않았어요.'});
  return out;
}
// 다음 할 일: 켜진 신호에서 규칙으로 고른 제안 셋까지. 급한 것부터.
function stTodo(tiles,l){
  const out=[],get=key=>tiles.find(x=>x.key===key),a=get('attendance'),s=get('stay'),t=get('topik'),c=get('checkin'),w=get('work');
  if(s.level==='bad')out.push(s.daysLeft<0?'체류 기간이 지났어요. 오늘 학생에게 연락해 출입국 · 외국인청 상담을 함께 확인해 주세요.':'이번 주 안에 체류 연장 신청을 함께 챙겨 주세요.');
  // 허가를 넘긴 근무는 체류에 닿을 수 있어 체류 만료 바로 다음이다(설계 7-2).
  if(w?.level==='bad')out.push(`${w.when} 근무 시간을 학생과 함께 확인하고 허가 범위를 다시 안내해 주세요.`);
  if(a.level==='bad')out.push('이번 주 안에 멘토 면담을 잡아 결석 사정을 들어 보세요.');
  else if(a.level==='warn')out.push('출석이 내려가고 있어요. 다음 면담 때 수업 사정을 물어봐 주세요.');
  if(c.level==='bad')out.push('이번 주 안에 학생에게 먼저 연락해 지내는 사정을 물어봐 주세요.');
  // 수업만 힘들다고 했고 출석 제안이 이미 「수업 사정」을 물으면 같은 말을 두 번 하지 않는다.
  else if(c.level==='warn'){
    if(c.hard.includes('몸과 마음'))out.push('이번 주 안에 멘토가 따로 만나 이야기를 들어 주세요.');
    else if(c.hard.includes('생활비'))out.push('다음 면담 때 생활비 사정을 물어봐 주세요.');
    else if(a.level!=='warn')out.push('다음 면담 때 수업 사정을 물어봐 주세요.');
  }
  if(t.level==='bad'||t.level==='warn')out.push(t.daysLeft>0?'다음 TOPIK 접수 일정을 학생과 함께 확인해 주세요.':'TOPIK 다시 보기 계획을 학생과 함께 세워 주세요.');
  if(s.level==='warn')out.push('체류 연장 서류를 미리 안내해 주세요.');
  if(w?.level==='warn')out.push('아래 「시간제 취업 허가」에 이 학생의 주당 허가 시간을 적어 주세요.');
  if(!l.stay?.mentorStaffId&&(l.stage==='arrived'||l.stage==='enrolled'))out.push('재학 기록에서 담당 멘토를 정해 주세요.');
  return out.slice(0,3);
}
// ── 4조각: 대학 · 부모 리포트 미리 보기(설계 8절). 보내기는 없다. 화면이 받은 개요만 쓰고 저장하거나 보내지 않는다.
// 주간 안부 답, 몸과 마음, 근무 시간과 허가 시간, 재학 기록 메모는 어느 리포트에도 담지 않는다(설계 8-4).
const ST_REPORT_SKIP='주간 안부 답, 몸과 마음, 근무 시간과 허가 시간, 재학 기록 메모는 담지 않아요.';
const stYmd=value=>value?String(value).replace(/-/g,'.'):'';
const stUni=value=>String(value||'').trim().replace(/\s+/g,' ');
function stTopikText(t){return t?`TOPIK ${t.kind==='I'?'I':'II'} ${t.level}급 · ${stYmd(t.expiresOn)}${t.daysLeft<0?' 만료':'까지'}`:'유효한 TOPIK 성적 없음';}
// 대학 국제처 월간 리포트: 재학 기록의 대학이 같은 학생을 한 장에 모은다. 대학이 알려 준 출석률은 대학이 가진 값이라 담지 않는다(설계 8-2).
// 입국한 학생(입국 · 정착, 재학)만 모은다. 입국 전 학생의 재학 기록에 적힌 대학은 지원한 대학일 수 있다(Fable ws-care-report F1).
const stInKorea=l=>l.stage==='arrived'||l.stage==='enrolled';
function stUniversityReport(l,everyone,basis){
  const to=stUni(l.stay?.university);if(!to)return null;
  if(!stInKorea(l))return {to,before:true};
  const ko=(a,b)=>String(a||'').localeCompare(String(b||''),'ko');
  const mine=everyone.filter(x=>stInKorea(x)&&stUni(x.stay?.university)===to),named=new Map();
  for(const x of mine)named.set(x.name||'',(named.get(x.name||'')||0)+1);
  const rows=mine.map(x=>{
    const v=x.stay||{},r=x.attendanceRate,past=v.expiry&&v.expiry.daysLeft<0;
    // 같은 이름이 두 줄이면(두 반에 있는 한 사람이거나 동명이인) 반 이름을 단다. 개요가 사람 번호를 주지 않는다(Fable ws-care-report F4).
    return {name:x.name||'이름 없음',className:x.className||'',classShown:named.get(x.name||'')>1?x.className||'반 이름 없음':'',me:x.classId===l.classId&&x.id===l.id,
      bits:[[v.program,v.visaKind].filter(Boolean).join(' · '),r?`반 출석 ${r.percent}% · 최근 ${r.recorded}회`:'반 출석 기록 없음',stTopikText(x.topikBest),
        v.stayExpiresOn?`체류 ${stYmd(v.stayExpiresOn)}${past?' 만료':'까지'}`:'체류 만료일 없음',v.mentorName?`담당 멘토 ${v.mentorName}`:''].filter(Boolean)};
  }).sort((a,b)=>ko(a.name,b.name)||ko(a.className,b.className));
  return {to,title:`${to} 국제처 귀하`,sub:`월간 리포트 · ${stDateLabel(basis)} 기준`,rows};
}
// 부모 안심 리포트: 학생 한 명에 한 장. 줄마다 몽골어와 그 아래 직원이 읽을 한국어. 판정 말과 할 일은 담지 않는다(설계 8-3).
// 몽골어는 정해 둔 틀이고 보내기를 열기 전에 몽골어 검수를 지난다.
function stParentReport(l,attendance,basis){
  const v=l.stay||{},name=l.name||'이름 없음',t=l.topikBest,r=l.attendanceRate,lines=[];
  lines.push({mn:`Сайн байна уу. ${name} сурагчийн энэ сарын мэдээг хүргэж байна.`,ko:`안녕하세요. ${name} 학생의 이달 소식을 전해 드려요.`});
  lines.push({mn:`Огноо: ${stYmd(basis)}`,ko:`기준일: ${stYmd(basis)}`});
  // 출석은 다섯 신호의 출석 타일이 고른 값이다(대학 · 반 가운데 낮은 쪽, 연속 결석이면 반).
  if(attendance.source==='university'){const on=v.universityAttendanceOn?`${stYmd(v.universityAttendanceOn)}, `:'';lines.push({mn:`Их сургуулийн ирц: ${attendance.uni}% (${on}их сургуулиас ирүүлсэн)`,ko:`대학 출석: ${attendance.uni}% (${on}대학이 알려 준 값)`});}
  else if(attendance.source==='class'&&r)lines.push({mn:`Ангийн хичээлийн ирц: сүүлийн ${r.recorded} хичээлээс ${r.percent}%`,ko:`반 수업 출석: 최근 ${r.recorded}회 가운데 ${r.percent}%`});
  else lines.push({mn:'Ирцийн бүртгэл одоогоор алга.',ko:'출석 기록은 아직 없어요.'});
  if(t&&t.daysLeft>=0)lines.push({mn:`TOPIK ${t.level}-р түвшин, ${stYmd(t.expiresOn)} хүртэл хүчинтэй.`,ko:`TOPIK ${t.level}급, ${stYmd(t.expiresOn)}까지 유효해요.`});
  else lines.push({mn:'TOPIK-ийн хүчинтэй оноо одоогоор байхгүй.',ko:'유효한 TOPIK 성적은 아직 없어요.'});
  if(v.stayExpiresOn)lines.push({mn:`Визний хугацаа дуусах огноо: ${stYmd(v.stayExpiresOn)}`,ko:`체류 만료일: ${stYmd(v.stayExpiresOn)}`});
  if(v.mentorName){
    // 「ментор」는 맞춤법 사전에 없는 빌린 말이라 옛 부모 안내가 쓰던 「зөвлөх багш」(조언하는 선생님)로 적는다.
    lines.push({mn:`Хариуцсан зөвлөх багш: ${v.mentorName}`,ko:`담당 멘토: ${v.mentorName}`});
    lines.push({mn:'Асуух зүйл байвал хариуцсан зөвлөх багштай холбогдоно уу.',ko:'궁금한 점은 담당 멘토에게 연락해 주세요.'});
  }else lines.push({mn:'Асуух зүйл байвал SYNK-тэй холбогдоно уу.',ko:'궁금한 점은 SYNK로 연락해 주세요.'});
  return {title:`${name} 학생 부모님께`,sub:`부모 안심 리포트 · 몽골어 · ${stDateLabel(basis)} 기준`,lines};
}
// 판 아래 리포트 줄 두 칸과 열린 미리 보기 하나. 다른 학생을 고르면 열린 미리 보기는 닫힌다(열린 것은 학생 키로 묶는다).
function stReports(p,l,everyone,basis){
  const key=p.classId+':'+p.learnerId,uni=stUniversityReport(l,everyone,basis),uniReady=Boolean(uni&&!uni.before);
  if(students.report&&(students.report.key!==key||students.report.kind==='university'&&!uniReady))students.report=null;
  const open=students.report?.kind||'';
  return {open,status:'보내기 꺼짐 · 받는 곳 동의 전',skip:ST_REPORT_SKIP,
    cells:[{kind:'university',label:'대학 국제처 월간 리포트',to:uniReady?uni.to:'',what:'출석 · TOPIK · 체류',ready:uniReady,none:uni?'입국한 뒤에 대학 리포트가 열려요':'재학 기록에 대학이 없어요'},
      {kind:'parent',label:'부모 안심 리포트 (몽골어)',to:'부모님',what:'출석 · 성적 · 체류 · 담당 멘토',ready:true}],
    preview:open==='university'?{kind:'university',...uni}:open==='parent'?{kind:'parent',...stParentReport(l,p.tiles[0],basis)}:null};
}
function studentsCareModel(learners,alerts,s,week,workWeek,everyone=learners.filter(l=>l.shared),missed=false){
  const rules=s.rules,basis=s.basisDate,ko=(a,b)=>String(a||'').localeCompare(String(b||''),'ko');
  const alertOf=new Map(alerts.map(a=>[a.classId+':'+a.learnerId,a]));
  week=typeof week==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(week)?week:'';
  workWeek=typeof workWeek==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(workWeek)?workWeek:'';
  const people=learners.filter(l=>l.shared).map(l=>{
    const tiles=stSignals(l,alertOf.get(l.classId+':'+l.id),rules,week,workWeek,missed),lead=stLead(tiles),before=l.stage==='academy'||l.stage==='path';
    const tone=lead?.level==='bad'?'bad':lead?'warn':before?'before':'ok',v=l.stay||{};
    const entered=v.enteredOn&&basis?stDays(v.enteredOn,basis):null;
    let kicker,title;
    if(lead){kicker=tone==='bad'?'가장 급한 신호':'살필 신호';title=stLeadTitle(lead);}
    else if(before){kicker=stStage(l.stage);title=entered!==null&&entered<0?`입국 예정 ${stMd(v.enteredOn)}`:tiles[2].level!=='none'?`${tiles[2].label} ${tiles[2].value}`:'입국 전';}
    else{kicker='순조';const a=tiles[0];title=a.level!=='none'?`${a.label} ${a.value}`:tiles[3].level!=='none'?`체류 ${tiles[3].value}`:stStage(l.stage);}
    return {classId:l.classId,learnerId:l.id,name:l.name||'이름 없음',className:l.className,stage:l.stage,stageLabel:stStage(l.stage),tone,kicker,title,
      where:[v.university||l.className,v.program].filter(Boolean).join(' · '),since:!before&&entered!==null&&entered>=0?`입국 ${entered}일`:'',
      enteredOn:v.enteredOn||'',mentorName:v.mentorName||'',hasRecord:Boolean(l.stay),stay:l.stay||null,tiles,lead,
      // 판 안의 허가 시간 칸: 시간제 취업 표가 있을 때만. 허가 줄의 판과 공유 판은 저장 때 그대로 보낸다.
      permit:workWeek&&l.work?{hours:Number.isInteger(l.work.permit?.hours)?l.work.permit.hours:null,offtimeFree:l.work.permit?.offtimeFree===true,revision:l.work.permit?.revision||0,sharingRevision:l.work.sharingRevision}:null,
      sortDays:lead?(lead.daysLeft??-1e6):0};
  });
  const order={bad:0,warn:1,ok:2,before:3};
  people.sort((a,b)=>order[a.tone]-order[b.tone]||a.sortDays-b.sortDays||ko(a.name,b.name)||ko(a.className,b.className));
  const count=tone=>people.filter(p=>p.tone===tone).length;
  // 고른 알약의 학생이 다시 읽은 뒤 없으면 「전체」로 돌아간다. 카드를 연 학생이 저장 뒤 다른 알약으로 옮겨 가도 「전체」로 돌려 그 학생 판을 지킨다.
  const editing=students.view==='care'&&students.card?people.find(p=>p.classId===students.card.classId&&p.learnerId===students.card.learnerId):null;
  if(students.tone&&(!count(students.tone)||editing&&editing.tone!==students.tone))students.tone='';
  const tones=[{id:'',label:'전체',count:people.length,pressed:!students.tone},...ST_TONES.map(([id,label])=>({id,label,count:count(id),pressed:students.tone===id}))];
  const shown=people.filter(p=>!students.tone||p.tone===students.tone);
  // 고른 학생이 거르기나 다시 읽기로 사라지면 맨 앞 학생을 고른다. 고른 학생이 접힌 줄에 있으면 줄을 펼친다.
  const key=p=>p.classId+':'+p.learnerId;
  let pick=shown.find(p=>students.pick&&key(p)===students.pick)||shown[0]||null;
  students.pick=pick?key(pick):null;
  // 허가 칸에 적던 값은 그 학생을 고른 동안만 지킨다. 다른 학생으로 가면 버린다(Fable ws-care-report F2).
  if(students.permitDraft&&students.permitDraft.key!==students.pick)students.permitDraft=null;
  const at=pick?shown.indexOf(pick):-1,open=students.railAll||at>=ST_RAIL;
  const visible=open?shown:shown.slice(0,ST_RAIL),rows=[];
  for(let i=0;i<visible.length;i+=ST_RAIL)rows.push(visible.slice(i,i+ST_RAIL).map(({stay,...p})=>({...p,picked:key(p)===students.pick})));
  const arrived=people.filter(p=>p.stage==='arrived'||p.stage==='enrolled'),steady=arrived.filter(p=>p.tone==='ok').length;
  const share=tone=>arrived.length?Math.round(arrived.filter(p=>p.tone===tone).length*100/arrived.length):0;
  const board=pick?{...(({stay,...rest})=>rest)(pick),reading:stReading(pick.tiles,pick),todo:stTodo(pick.tiles,pick),
    permitNote:students.permitNote?.key===key(pick)?students.permitNote:null,permitSaving:students.permitSaving,permitOld:students.permitOld,permitOldText:students.permitOld?ST_PERMIT_OLD:'',
    permitDraft:students.permitDraft?.key===key(pick)?students.permitDraft:null,
    reports:stReports(pick,learners.find(l=>l.classId===pick.classId&&l.id===pick.learnerId)||{},everyone,basis),
    meta:[pick.stageLabel,pick.enteredOn?`${pick.enteredOn.slice(0,4)}년 ${Number(pick.enteredOn.slice(5,7))}월 입국${stDays(pick.enteredOn,basis)<0?' 예정':''}`:'',pick.mentorName?`담당 멘토 ${pick.mentorName}`:(pick.stage==='arrived'||pick.stage==='enrolled')?'담당 멘토 정하지 않음':'',pick.className].filter(Boolean)}:null;
  const watching=count('bad')+count('warn');
  return {count:people.length,watching,watchingWords:stPeople(watching),tones,rows,more:shown.length-visible.length,open,canFold:open&&shown.length>ST_RAIL,shownCount:shown.length,
    stat:{arrived:arrived.length,steady,bars:[['ok',share('ok')],['warn',share('warn')],['bad',share('bad')]]},board,
    rules:{attendance:rules.attendanceMinimum,watch:rules.attendanceMinimum+ST_WATCH_GAP,stay:rules.staySoonDays,topik:rules.topikSoonDays,quiet:week?ST_CHECKIN_QUIET:null},careMissed:Boolean(missed),checkinOn:Boolean(week),workOn:Boolean(workWeek)};
}
function studentsModel(){
  const notice=students.error?{text:students.error,error:true}:students.notice?{text:students.notice,error:false}:null;
  if(students.loading&&!students.data)return {phase:'loading',notice};
  if(students.auth&&!students.auth.signedIn)return {phase:'signin',notice,signin:{restoring:students.auth.status==='restoring',message:students.auth.error?.message||''}};
  const o=students.data;if(!o)return {phase:'empty',notice,canReload:Boolean(students.error)};
  const s=o.students;if(!s)return {phase:'closed',notice,closed:{classCount:o.classes?.length||0,unavailable:o.studentsUnavailable===true,loading:students.loading}};
  const all=o.classes||[],open=(o.branches||[]).filter(b=>b.active||all.some(c=>c.branch?.id===b.id));
  const chipList=[{id:'all',label:'전체 지점'},...open.map(b=>({id:b.id,label:b.name})),...(all.some(c=>!c.branch)?[{id:'none',label:'지점 미정'}]:[])];
  // 고른 칩이 다시 읽은 자료에서 사라지면(마지막 미정 반에 지점을 정함 · 닫힌 지점의 마지막 반을 옮김) 전체 지점으로 돌아간다(카본 A4).
  if(!chipList.some(c=>c.id===students.branch))students.branch='all';
  // 밀착 관리에서 카드를 연 학생의 반이 다시 읽은 뒤 고른 지점 밖이면(그사이 다른 직원이 반의 지점을 바꿈) 「전체 지점」으로 돌린다.
  // 그래야 카드가 다른 학생 판 안에 서거나 판 없이 남지 않는다(Fable F4).
  if(students.view==='care'&&students.card&&students.branch!=='all'){
    const at=all.find(c=>c.id===students.card.classId),b=students.branch;
    if(at&&!(b==='none'?!at.branch:at.branch?.id===b))students.branch='all';
  }
  const branch=students.branch,stage=students.stage,chips=chipList.map(c=>({...c,pressed:branch===c.id}));
  // 반 차례는 중앙 응답 차례에 기대지 않는다. 지점이 있는 반을 지점 이름 · 반 이름 차례로, 지점 미정 반을 끝에 둔다.
  const ko=(a,b)=>String(a||'').localeCompare(String(b||''),'ko');
  const classes=all.filter(c=>branch==='all'||(branch==='none'?!c.branch:c.branch?.id===branch)).sort((a,b)=>(a.branch?0:1)-(b.branch?0:1)||ko(a.branch?.name,b.branch?.name)||ko(a.name,b.name));
  const ids=new Set(classes.map(c=>c.id)),learners=classes.flatMap(c=>(c.learners||[]).map(l=>({...l,classId:c.id,className:c.name||''})));
  const alerts=s.alerts.filter(a=>ids.has(a.classId));
  const today={present:0,late:0,absent:0,excused:0,unrecorded:0};
  for(const c of classes)for(const key of Object.keys(today))today[key]+=c.branchToday?.counts?.[key]||0;
  const counted=today.present+today.late+today.absent,shared=learners.filter(l=>l.shared);
  let primary=false;
  const rows=classes.map(c=>{const k=c.branchToday?.counts||{},total=c.branchToday?.sharedLearnerCount||0,done=(k.present||0)+(k.late||0),marked=done+(k.absent||0)+(k.excused||0);
    const first=!primary&&total>0&&(k.unrecorded||0)>0;if(first)primary=true;
    return {id:c.id,name:c.name||'이름 없는 반',branchId:c.branch?.id||'',branchName:c.branch?.name||'',sessionDate:c.branchToday?.sessionDate||'',total,done,recorded:marked>0,primary:first,width:total?Math.round(done*100/total):0,counts:{absent:k.absent||0,late:k.late||0,excused:k.excused||0,unrecorded:k.unrecorded||0}};});
  // 챙길 차례: 알림을 종류마다 한 줄로 풀고, 날짜 없는 것 → 이미 지난 것 → 끝나는 날 차례로 둔다.
  const byKey=new Map(learners.map(l=>[l.classId+':'+l.id,l])),alerted=new Set(),items=[];
  for(const a of alerts){const l=byKey.get(a.classId+':'+a.learnerId);if(!l)continue;alerted.add(a.classId+':'+a.learnerId);if(stage&&l.stage!==stage)continue;items.push(...stAgendaItems(a,l));}
  const sortKey=i=>i.date===null?'0'+i.rank:(i.daysLeft<=0?'1':'2')+i.date;
  items.sort((a,b)=>sortKey(a).localeCompare(sortKey(b))||ko(a.name,b.name)||ko(a.anchor,b.anchor));
  const basisYear=String(s.basisDate||'').slice(0,4),groups=[];
  for(const i of items){
    const key=i.date===null||i.daysLeft<=0?'now':i.date.slice(0,7),[y,m]=key.split('-');
    if(groups.at(-1)?.key!==key)groups.push({key,label:key==='now'?'지금':`${y!==basisYear?y+'년 ':''}${Number(m)}월`,items:[]});
    groups.at(-1).items.push({...i,date:key==='now'?'':stMd(i.date)});
  }
  const others=shared.filter(l=>!alerted.has(l.classId+':'+l.id)&&(!stage||l.stage===stage)).sort((a,b)=>ko(a.name,b.name)).map(l=>({classId:l.classId,learnerId:l.id,anchor:'other',name:l.name||'이름 없음',date:'',what:stStage(l.stage),
    where:[l.className,l.stay?.university,l.stay?.program].filter(Boolean).join(' · '),tail:l.attendanceRate?`출석 ${l.attendanceRate.percent}%`:'',tone:''}));
  const off=learners.filter(l=>!l.shared).map(l=>l.name||'이름 없음');
  // 펼친 카드는 연 줄 아래에 선다. 그 줄이 다시 읽은 뒤 사라졌으면(저장으로 알림이 바뀜) 같은 학생의 첫 줄, 그것도 없으면 목록 위에 따로 선다.
  let othersOpen=students.others,cardVm=null,loose=false;
  const card=students.card,found=card&&studentsFind(card.classId,card.learnerId);
  if(card&&!found)students.card=null;
  // 밀착 관리에서는 카드가 고른 학생 판 안에 선다. 카드를 연 학생을 고른 채 둔다.
  else if(card&&students.view==='care'){students.pick=card.classId+':'+card.learnerId;cardVm=studentsCardModel(found.c,found.l);}
  else if(card){
    const mine=i=>i.classId===card.classId&&i.learnerId===card.learnerId,rowsNow=[...groups.flatMap(g=>g.items),...others];
    let at=groups.flatMap(g=>g.items).find(i=>mine(i)&&i.anchor===card.anchor)||(othersOpen||card.anchor==='other'?others.find(mine):null)||rowsNow.find(mine);
    if(at&&at.anchor==='other')othersOpen=students.others=true;
    if(at){at.open=true;card.anchor=at.anchor;card.from=`ag:${at.classId}:${at.learnerId}:${at.anchor}`;}else loose=true;
    cardVm=studentsCardModel(found.c,found.l);
  }
  const who=new Set(items.map(i=>i.classId+':'+i.learnerId)).size,top=items[0]||null;
  const branchLabel=chipList.find(c=>c.id===branch)?.label||'';
  const scope=branch==='all'?'오늘':branch==='none'?'오늘 지점을 정하지 않은 반은':`오늘 ${branchLabel}${stJosa(branchLabel,'은','는')}`;
  const ending=what=>/[%\d]$/.test(what)?'예요':stJosa(what,'이에요','예요');
  // 밀착 관리는 지점 거르기만 따른다(학생 한 명의 길 거르기는 「출결 · 만료」 판의 것).
  // 대학 리포트는 지점 거르기와 상관없이 이 직원에게 배정된 반의 공유 학생 전부에서 같은 대학을 모은다(설계 8-2).
  const everyone=all.flatMap(c=>(c.learners||[]).filter(l=>l.shared).map(l=>({...l,classId:c.id,className:c.name||''})));
  const care=studentsCareModel(learners,s.alerts.filter(a=>ids.has(a.classId)),s,o.checkinWeek,o.workWeek,everyone,o.careUnavailable===true);
  return {phase:'ready',notice,view:students.view,care,ready:{basisDate:s.basisDate,dateLabel:stDateLabel(s.basisDate),assignedClassCount:s.assignedClassCount,loading:students.loading,chips,rules:s.rules,
    // 공결만 찍힌 날도 찍은 것으로 센다. 출석률은 공결을 뺀 셈이고, 모두 공결이면 그렇게 말한다(카본 A5).
    // 챙길 학생 수와 가장 급한 일은 오른쪽 단계 거르기를 따르므로 단계 이름을 함께 말한다(카본 A2).
    say:{scope,classCount:classes.length,recorded:counted+today.excused>0,came:today.present+today.late,rate:counted?Math.round((today.present+today.late)*100/counted):null,who,stageLabel:stage?stStage(stage):'',
      top:top?{classId:top.classId,learnerId:top.learnerId,anchor:top.anchor,name:top.name,tone:top.tone,what:top.say,ending:ending(top.say)}:null},
    sharedCount:shared.length,stages:ST_STAGES.map(([id,label])=>({id,label,count:shared.filter(l=>l.stage===id).length,pressed:stage===id})),stageFilter:stage,
    desktopOld:Boolean(students.desktopOld),classes:rows,branchOptions:(o.branches||[]).filter(b=>b.active).map(b=>({id:b.id,name:b.name})),
    agenda:groups,emptyText:stage?`${stStage(stage)} 학생 가운데 지금 챙길 학생은 없어요.`:'지금 챙길 학생은 없어요.',
    others:{open:othersOpen,items:others,off},card:cardVm,cardLoose:loose}};
}
// ── 학생 카드 ──
function studentsFind(classId,learnerId){const c=students.data?.classes?.find(x=>x.id===classId);const l=c?.learners?.find(x=>x.id===learnerId);return c&&l&&l.shared?{c,l}:null;}
const ST_FIELDS=['stage','visaKind','university','program','stayExpiresOn','enteredOn','mentorStaffId','universityAttendance','universityAttendanceOn','note'];
function studentsSaved(l){const v=l.stay||{};return {stage:l.stage||'academy',visaKind:v.visaKind||'',university:v.university||'',program:v.program||'',stayExpiresOn:v.stayExpiresOn||'',enteredOn:v.enteredOn||'',mentorStaffId:v.mentorStaffId||'',universityAttendance:v.universityAttendance??'',universityAttendanceOn:v.universityAttendanceOn||'',note:v.note||''};}
function studentsCardModel(c,l){
  const v=l.stay||{},draft=students.card?.draft||null,t=l.topikBest,saved=studentsSaved(l);
  if(students.card)students.card.base=saved;
  const fields=draft?{...saved,...draft}:saved,step=ST_STAGES.findIndex(r=>r[0]===(l.stage||'academy')),e=v.expiry;
  // 멘토가 이 반 담당에서 빠졌어도 저장된 멘토를 고른 채 보인다. 「정하지 않음」으로 보여 다른 칸만 고쳐 저장할 때 멘토가 지워지지 않게 한다.
  // 중앙은 반 담당이 아닌 멘토 저장을 MENTOR_NOT_IN_CLASS로 거절하므로, 카드가 다시 고르라고 먼저 알린다(릴리스 카본 A1).
  const staff=(c.staff||[]).map(s=>({id:s.id,label:s.name})),gone=saved.mentorStaffId&&!staff.some(s=>s.id===saved.mentorStaffId);
  if(gone)staff.push({id:saved.mentorStaffId,label:`${v.mentorName||'이전 멘토'} (이 반 담당 아님)`});
  const mentorGone=Boolean(fields.mentorStaffId)&&!(c.staff||[]).some(s=>s.id===fields.mentorStaffId);
  return {key:c.id+':'+l.id,name:l.name||'이름 없음',className:c.name||'',branchName:c.branch?.name||'',steps:ST_STAGES.map(([,label],i)=>({label,state:i<step?'done':i===step?'now':''})),
    topik:t?{kind:t.kind==='I'?'I':'II',level:t.level,expiresOn:t.expiresOn,daysLeft:t.daysLeft}:null,attendance:l.attendanceRate?{percent:l.attendanceRate.percent,recorded:l.attendanceRate.recorded}:null,
    stay:e&&v.stayExpiresOn?{expiresOn:v.stayExpiresOn,daysLeft:e.daysLeft,tone:e.state==='expired'||e.state==='within30'?'bad':e.state==='within120'?'warn':''}:null,
    fields,options:{stages:ST_STAGES.map(([id,label])=>({id,label})),visas:ST_VISAS.map(([id,label])=>({id,label})),staff},
    mentorGone:mentorGone?(staff.find(s=>s.id===fields.mentorStaffId)?.label||'').replace(/ \(이 반 담당 아님\)$/,''):'',
    error:students.card?.error||'',done:students.card?.done||'',saving:students.saving,hasRecord:Boolean(l.stay),desktopOld:students.desktopOld};
}
// 카드는 대화 상자가 아니라 목록 안에 펼쳐지므로 다른 줄 · 지점 · 단계를 누르면 닫힌다. 쓰던 칸이 있으면 먼저 묻는다.
function studentsCardDirty(){
  const card=students.card,found=card&&studentsFind(card.classId,card.learnerId);if(!found)return false;
  const typed=studentsCardKeep(document.getElementById('students-root'))||card.draft;if(!typed)return false;
  const saved=studentsSaved(found.l);return ST_FIELDS.some(name=>name in typed&&String(typed[name]??'')!==String(saved[name]??''));
}
function studentsMayDropCard(){return !students.card||!students.saving&&(!studentsCardDirty()||confirm('쓰던 재학 기록을 저장하지 않고 닫을까요?'));}
function studentsCloseCardHere(){
  const card=students.card;if(!card||!studentsMayDropCard())return;
  students.card=null;students.focusNext=card.from||null;studentsPaint();
}
async function studentsSaveCard(remove=false){
  const card=students.card,found=card&&studentsFind(card.classId,card.learnerId),form=document.querySelector('#students-root [data-st-form]');if(!found||!form||students.saving)return;
  if(!remove&&!form.reportValidity())return;
  const {c,l}=found,read=name=>form.elements[name]?.value??'';
  let body;
  if(remove)body={action:'delete',learnerId:l.id,id:l.stay.id,revision:l.stay.revision};
  else{
    const rate=read('universityAttendance');
    // 첫 저장은 화면이 읽은 공유 판을 함께 보낸다. 그사이 공유를 껐다 켰으면 중앙이 SCOPE_CHANGED로 거절한다.
    body={action:'save',learnerId:l.id,stage:read('stage'),visaKind:read('visaKind')||null,university:read('university'),program:read('program'),stayExpiresOn:read('stayExpiresOn')||null,enteredOn:read('enteredOn')||null,
      mentorStaffId:read('mentorStaffId')||null,universityAttendance:rate===''?null:Number(rate),universityAttendanceOn:read('universityAttendanceOn')||null,note:read('note'),
      ...(l.stay?{id:l.stay.id,revision:l.stay.revision}:{idempotencyKey:card.key||(card.key=crypto.randomUUID()),sharingRevision:l.sharingRevision})};
  }
  students.saving=true;card.error='';card.done='';studentsPaint();
  try{
    await studentsRequest('stay',{classId:c.id,body});card.done=remove?'재학 기록을 지웠어요.':'재학 기록을 저장했어요.';card.key=null;
    const typed=studentsCardKeep(document.getElementById('students-root'));card.draft=null;card.draftCleared=true;
    // 저장은 됐는데 다시 읽기가 새 기록을 못 받았으면 옛 값으로 되돌리지 않고 쓴 칸을 두고 그렇게 알린다(Fable 다시 검수 FA2).
    if(!await studentsLoad({quiet:true})&&students.card===card){card.done+=' 새 값을 아직 다시 읽지 못했어요. 잠시 뒤 카드를 닫고 「새로 고침」을 눌러 주세요.';if(!remove){card.draft=typed;card.draftCleared=true;}}
  }catch(error){
    if(error.status===409){
      // 다른 곳에서 먼저 고쳤거나 공유가 바뀌었다. 새 판을 다시 읽되 쓰던 칸은 그대로 둔다.
      card.key=null;card.error=`${error.message} 새 기록을 다시 불러왔어요. 쓰신 칸은 그대로 두었으니 확인한 뒤 다시 저장해 주세요.`;await studentsLoad({quiet:true});
    }else if(error.status===404){if(await studentsGoneCheck())card.error=studentsErrorText(error);}
    else card.error=studentsErrorText(error);
  }finally{students.saving=false;studentsPaint();}
}
// 시간제 취업 허가 시간(판 안의 작은 칸, 설계 7-1): 주당 시간과 「주말 · 공휴일 · 방학 제한 없음」을 적는다. 비우면 「기록 전」으로 돌린다.
// 허가 줄의 판(revision)과 공유 판을 함께 보내, 다른 화면이 먼저 고쳤거나 공유가 바뀌었으면 중앙이 409로 거절한다.
async function studentsSavePermit(form){
  const found=studentsFind(form.dataset.class,form.dataset.learner);if(!found||students.permitSaving)return;
  if(!form.reportValidity())return;
  const {c,l}=found,key=c.id+':'+l.id,raw=String(form.elements.weeklyHours?.value??'').trim(),w=l.work||{};
  const body={learnerId:l.id,weeklyHours:raw===''?null:Number(raw),offtimeFree:Boolean(form.elements.offtimeFree?.checked),revision:w.permit?.revision||0,...(w.sharingRevision!==undefined?{sharingRevision:w.sharingRevision}:{})};
  // 다시 그리는 동안과 실패한 뒤에도 적던 값을 지킨다. 저장되거나 409로 새 값을 읽으면 놓는다(Fable F3).
  // 저장하는 동안에도 중앙 값과 달라진 칸만 적던 값으로 담는다. 실패한 뒤 새로 읽으면 손대지 않은 칸은 중앙 값으로 선다(Fable ws-care-followup F1).
  const cur=w.permit||{},draft={key};
  if(raw!==(Number.isInteger(cur.hours)?String(cur.hours):''))draft.hours=raw;
  if(body.offtimeFree!==(cur.offtimeFree===true))draft.free=body.offtimeFree;
  students.permitDraft='hours' in draft||'free' in draft?draft:null;
  students.permitSaving=true;students.permitNote={key,text:'',error:false};studentsPaint();
  try{
    await studentsRequest('workPermit',{classId:c.id,body});
    students.permitNote={key,text:raw===''?'허가 시간을 비웠어요.':'허가 시간을 저장했어요.',error:false};
    // 다시 읽기가 새 값을 받았을 때만 적던 값을 놓는다. 못 받으면 저장한 값을 그대로 보인다(Fable ws-care-work FA2).
    if(await studentsLoad({quiet:true}))students.permitDraft=null;
    else students.permitNote.text+=' 새 값을 아직 다시 읽지 못했어요. 잠시 뒤 「새로 고침」을 눌러 주세요.';
  }catch(error){
    if(error.status===409){students.permitDraft=null;students.permitNote={key,text:`${error.message} 새 값을 다시 불러왔어요. 확인한 뒤 다시 저장해 주세요.`,error:true};await studentsLoad({quiet:true});}
    else if(error.status===404){if(await studentsGoneCheck())students.permitNote={key,text:studentsPermitErrorText(error),error:true};}
    else students.permitNote={key,text:studentsPermitErrorText(error),error:true};
  }finally{students.permitSaving=false;studentsPaint();}
}
// 허가 저장을 모르는 옛 PC 앱은 INVALID_REQUEST로 거절한다. 재학 기록 저장은 되는 판이라 그 단추는 그대로 두고 허가 칸만 막는다(Fable F1).
// 옛 앱의 거절은 다리에서 나서 HTTP 상태가 없다. 서버가 낸 400 INVALID_REQUEST는 옛 앱으로 보지 않는다(Fable ws-care-work FA3).
const ST_PERMIT_OLD='이 PC 앱은 아직 허가 시간 저장을 몰라요. PC 앱을 새 판으로 업데이트하거나 브라우저의 워크스페이스에서 저장해 주세요.';
function studentsPermitErrorText(error){
  if(window.synkDesktop?.teacher&&error?.code==='INVALID_REQUEST'&&error?.status==null){students.permitOld=true;return ST_PERMIT_OLD;}
  return error?.message||'저장하지 못했어요. 잠시 뒤 다시 해 주세요.';
}
// 저장 · 지점 요청의 404는 둘이다. 쓰는 사이 중앙 스위치가 꺼진 RECORDS_UNAVAILABLE과, 그사이 지워진 기록(STAY_NOT_FOUND)이다.
// 회사 중계는 이 길의 코드를 넘기지 않으므로 다시 읽어 가른다. 학생 기록이 닫혔으면 오류를 남기지 않고 카드를 닫아
// 「아직 열리지 않았어요」 화면으로 조용히 바꾸고 false를, 아직 열려 있으면 true를 돌려준다(릴리스 카본 A3).
async function studentsGoneCheck(){
  await studentsLoad({quiet:true});if(students.data?.students)return true;
  students.card=null;students.error='';students.notice='';return false;
}
// 저장 경로를 모르는 옛 PC 앱은 INVALID_REQUEST로 거절한다. 뜻 모를 글 대신 업데이트를 안내하고, 그 뒤로는 저장 단추를 막는다(Fable 최종 F2).
function studentsErrorText(error){
  if(window.synkDesktop?.teacher&&error?.code==='INVALID_REQUEST'){students.desktopOld=true;return ST_DESKTOP_OLD;}
  return error?.message||'저장하지 못했어요. 잠시 뒤 다시 해 주세요.';
}
const ST_DESKTOP_OLD='이 PC 앱은 아직 학생 기록 저장을 몰라요. PC 앱을 새 판으로 업데이트하거나 브라우저의 워크스페이스에서 저장해 주세요.';
// 지점 고르기: 처음 정할 때는 바로, 이미 정한 지점을 바꿀 때는 한 번 묻는다(Fable 최종 F7).
async function studentsSetBranch(classId,branchId,select){
  const c=students.data?.classes?.find(x=>x.id===classId);if(!branchId||branchId===c?.branch?.id)return;
  const name=students.data?.branches?.find(b=>b.id===branchId)?.name||'';
  if(c?.branch&&!confirm(`이 반의 지점을 「${name}」(으)로 바꿀까요? 반의 「오늘」 날짜와 지점별 집계가 그 지점 기준으로 바뀌어요.`)){if(select)select.value=c.branch.id;return;}
  try{await studentsRequest('classBranch',{classId,body:{action:'set',branchId,revision:c?.branch?.revision||0}});students.notice=c?.branch?'반의 지점을 바꿨어요.':'반의 지점을 정했어요.';students.error='';await studentsLoad({quiet:true});}
  catch(error){if(error.status===404&&!await studentsGoneCheck()){studentsPaint();return;}students.error=studentsErrorText(error);studentsPaint();}
}
// 쓰던 칸이 있는 카드를 두고 다른 탭(「반에서 찍기」, 왼쪽 메뉴, 아래 탭)으로 가면 먼저 묻는다. 거절하면 이 화면에 남는다.
// 로그인이 풀려 지우는 길은 묻지 않는다. 앱의 탭 처리보다 먼저 듣도록 window에서 잡는다(Fable 최종 F2).
// CRM 안 「수강생」 섹션도 같은 화면이다(검수 GC4): 다른 CRM 섹션 · CRM 안 바로가기 · 다른 상위 탭으로 떠날 때도 묻는다.
function studentsInCrmSection(){return state.tab==='crm'&&typeof crmHubState!=='undefined'&&crmHubState.section==='students';}
function studentsLeaveTarget(event){
  const go=event.target.closest?.('[data-action="tab"]');
  if(go)return go.dataset.tab==='students'||studentsInCrmSection()&&go.dataset.tab==='crm'&&!go.dataset.section?null:go;
  if(!studentsInCrmSection())return null;
  const section=event.target.closest?.('[data-crm-section]');
  if(section)return section.dataset.crmSection==='students'?null:section;
  return event.target.closest?.('[data-crm-jump]')||null;
}
window.addEventListener('click',event=>{
  const go=studentsLeaveTarget(event);
  if(!go||!(state.tab==='students'||studentsInCrmSection())||!students.card||students.saving||!studentsCardDirty())return;
  if(confirm('쓰던 재학 기록을 저장하지 않고 이 화면을 떠날까요?'))return;
  event.preventDefault();event.stopImmediatePropagation();
},true);
document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-st-action]');if(!target||!target.closest('#students-root'))return;
  const action=target.dataset.stAction;
  if(action==='branch'){if(students.branch===target.dataset.branch||!studentsMayDropCard())return;students.card=null;students.branch=target.dataset.branch;studentsPaint();}
  // 밀착 관리: 판 고르기, 급함 · 살핌 · 순조 · 입국 전 알약, 줄의 카드 고르기, 줄 펼치기, 고른 학생의 재학 기록 열기.
  else if(action==='view'){if(students.view===target.dataset.view||!studentsMayDropCard())return;students.card=null;students.view=target.dataset.view==='records'?'records':'care';studentsPaint();}
  else if(action==='tone'){if(students.tone===target.dataset.tone||!studentsMayDropCard())return;students.card=null;students.tone=target.dataset.tone||'';students.railAll=false;studentsPaint();}
  else if(action==='pick'){
    const key=target.dataset.class+':'+target.dataset.learner;if(students.pick===key||!studentsMayDropCard())return;
    students.card=null;students.pick=key;studentsPaint();
  }
  else if(action==='rail-more'){
    if(students.railAll||target.getAttribute('aria-expanded')==='true'){if(!studentsMayDropCard())return;students.card=null;students.railAll=false;students.pick=null;}else students.railAll=true;
    studentsPaint();
  }
  // 리포트 미리 보기 열기 · 닫기(설계 8-1). 한 번에 하나만 연다. 보내기는 없다.
  else if(action==='report'){
    const key=target.dataset.class+':'+target.dataset.learner,kind=target.dataset.kind==='parent'?'parent':'university';
    students.report=students.report?.key===key&&students.report.kind===kind?null:{key,kind};studentsPaint();
  }
  else if(action==='care-edit'){
    if(students.saving)return;
    students.card={classId:target.dataset.class,learnerId:target.dataset.learner,anchor:'care',from:'care-edit',error:'',done:'',key:null,draft:null};students.notice='';studentsPaint();
  }
  else if(action==='stage'){if(students.stage===target.dataset.stage||!studentsMayDropCard())return;students.card=null;students.stage=target.dataset.stage;studentsPaint();}
  else if(action==='others'){if(students.others&&students.card?.anchor==='other'){if(!studentsMayDropCard())return;students.card=null;}students.others=!students.others;studentsPaint();}
  else if(action==='reload'){students.error='';students.notice='';studentsLoad({quiet:Boolean(students.data?.students)});}
  else if(action==='sign-in'){
    // 브라우저는 로그인 쪽으로 옮겨 갔다가 돌아온다. PC 앱처럼 그 자리에서 끝나면 바로 다시 읽는다(카본 A3).
    stReturnMark();const epoch=students.epoch;
    studentsBridge().then(bridge=>bridge.authSignIn()).then(auth=>{if(epoch===students.epoch&&auth?.signedIn){stReturnClear();studentsLoad();}})
      .catch(error=>{stReturnClear();if(epoch===students.epoch){students.error=error.message;studentsPaint();}});
  }
  else if(action==='card'){
    // 같은 줄을 다시 누르면 접는다. 문장 속 이름을 누르면 「챙길 차례」의 그 줄로 초점이 옮겨 간다.
    const next={classId:target.dataset.class,learnerId:target.dataset.learner,anchor:target.dataset.anchor||''},card=students.card;
    const same=card&&card.classId===next.classId&&card.learnerId===next.learnerId&&(card.anchor===next.anchor||target.dataset.stFocus==='say-name');
    if(same&&target.dataset.stFocus!=='say-name'){studentsCloseCardHere();return;}
    if(same){students.focusNext=card.from||null;studentsPaint();return;}
    if(!studentsMayDropCard())return;
    students.card={...next,error:'',done:'',key:null,draft:null};students.notice='';
    if(target.dataset.stFocus==='say-name')students.focusNext=`ag:${next.classId}:${next.learnerId}:${next.anchor}`;
    studentsPaint();
  }
  else if(action==='stay-close'){event.preventDefault();studentsCloseCardHere();}
  // 저장은 폼 제출로 한다. 칸에서 Enter를 눌러도 저장되고, 브라우저가 칸 검사(출석률 0~100 등)를 먼저 한다(카본 A1 · A2).
  else if(action==='stay-save'){event.preventDefault();target.form?.requestSubmit?.();}
  else if(action==='stay-delete'){event.preventDefault();if(!students.saving&&confirm('이 학생의 재학 기록을 지울까요? 지운 기록은 되돌릴 수 없어요.'))studentsSaveCard(true);}
});
document.addEventListener('submit',event=>{const form=event.target;if(!form?.matches?.('#students-root [data-st-form]'))return;event.preventDefault();studentsSaveCard(false);});
document.addEventListener('submit',event=>{const form=event.target;if(!form?.matches?.('#students-root [data-st-permit]'))return;event.preventDefault();studentsSavePermit(form);});
document.addEventListener('change',event=>{const select=event.target.closest?.('[data-st-branch-for]');if(select&&select.closest('#students-root'))studentsSetBranch(select.dataset.stBranchFor,select.value,select);});
// 펼친 카드 안에서 Esc를 누르면 카드를 접고 연 줄로 초점을 돌린다. 저장하는 동안에는 접지 않는다(카본 A2).
// 초점이 카드를 연 줄에 있어도 접는다(카본 A3).
document.addEventListener('keydown',event=>{if(event.key!=='Escape'||!students.card||!event.target.closest?.('#students-root [data-st-form], #students-root .st-ag[aria-expanded="true"]'))return;event.preventDefault();studentsCloseCardHere();});
window.addEventListener('pagehide',studentsReset);
