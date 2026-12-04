import {createLifeTutor} from './life-tutor.mjs';
import {lifeTutorExercise} from './life-tutor-lines.mjs';
import {homeTutorRecommendation,homeTutorPracticeRecommendation,homeTutorLine} from './home-tutor-lines.mjs';
import {homeTutorDays} from './home-tutor-days.mjs';
import {createHomeTutorRecap} from './home-tutor-recap.mjs';
// 화면 언어(10-19 1판): 카드의 단추·상태 글만 화면 언어로. 튜터 말풍선(대사)은 2판까지 한국어 그대로다.
import {t,tMessage,currentLang} from './world-lang.mjs';

// 시작 단추의 기다림(B 전 묶음 15 · 한계 잣대 30): 누른 길이 delay(0.3초) 안에 공부를 열지 못하면 shown이 참이 되고 onChange를 부른다.
// 누르기 직전에 arm을 건다. 누른 길이 그 자리에서 공부를 열면(홈이 가려져 stop) 기다림이 서지 않는다. 그 길의 약속은 follow로 넘긴다.
// 약속이 풀리거나 거절되면, 또는 stop을 부르면 거둔다(보이던 때만 onChange). 다시 누르면 앞 기다림을 거두고 새로 잰다. 약속이 아닌 값은 곧 끝난 길이다.
export function createPressWait({delay=300,onChange=()=>{},timers=globalThis}={}){
 let current=null;
 function stop(){if(!current)return;timers.clearTimeout(current.timer);const was=current.shown;current=null;if(was)onChange();}
 function arm(){
  stop();
  const mine={timer:0,shown:false};current=mine;
  mine.timer=timers.setTimeout(()=>{if(current!==mine)return;mine.shown=true;onChange();},delay);
  const end=()=>{if(current===mine)stop();};
  return Object.freeze({follow(run){Promise.resolve(run).then(end,end);},drop:end});
 }
 return Object.freeze({arm,stop,shown:()=>!!current?.shown});
}

// 조용히 다시 읽기(12-05): 같은 주인의 계정 기록을 다시 세우는 동안(1분 넘겨 창으로 돌아옴 · 게임 뒤) 홈은 앞 계획을 그대로 두고 시작 단추가 눌린다 —
// 다시 세울 때마다 단추가 2.7초쯤(느린 날 5초대) 「기록 확인 중」으로 꺼졌다(12-05 라이브에서 잼). start(owner)부터 그 주인의 「불러오는 중」 요약과
// 「확인 중」 계획은 그리지 않고 마지막 것만 쥔다(learning · study가 참을 돌려주면 홈은 그리지 않는다). 새 계획이 서면(확인 중이 아닌 계획) 쥐어 둔 요약을
// 먼저 그리고 놓는다 — 그 계획은 부른 쪽이 이어서 그린다. 읽지 못함 · 맞지 않음 · 다른 주인의 요약이 오면 쥔 것을 버리고 놓아 그 요약을 그대로 그리게 한다.
// 그사이 누른 시작은 wait()가 풀린 뒤(새 계획이 선 뒤)에 연다 — 앞 기록의 학습 화면은 이미 버려졌다. limit(ms)가 지나도 계획이 서지 않으면 쥔 것을
// 요약 → 계획 차례로 그리고 놓는다(그때는 전처럼 「기록 확인 중」이 보인다).
export function createLearningHold({paintLearning=()=>{},paintStudy=()=>{},limit=15000,timers=globalThis}={}){
 let held=null;
 function release({paint=true}={}){
  const mine=held;if(!mine)return false;
  held=null;timers.clearTimeout(mine.timer);
  try{if(paint&&mine.learning)paintLearning(...mine.learning);if(paint&&mine.study)paintStudy(...mine.study);}
  finally{mine.open();}
  return true;
 }
 function start(owner){
  if(held?.owner===owner)return true;
  release();
  let open=()=>{};const done=new Promise(resolve=>{open=resolve;});
  const mine={owner,learning:null,study:null,done,open,timer:0};
  mine.timer=timers.setTimeout(()=>{if(held===mine)release();},limit);
  held=mine;return true;
 }
 function learning(summary,details){
  if(!held)return false;
  const status=summary?.status;
  if(summary?.owner!==held.owner||['unreadable','conflict'].includes(status?.phase)||status?.rejected||status?.code==='LIFE_PROGRESS_REJECTED'){release({paint:false});return false;}
  // 새 기록이 서기 시작했다 — 앞서 쥔 것은 버려진 기록의 것이다.
  if(status?.phase==='loading'){held.learning=held.study=null;return true;}
  held.learning=[summary,details];return true;
 }
 function study(plan){
  if(!held)return false;
  if(plan&&plan.today?.state!=='checking'){held.study=null;release();return false;}
  held.study=[plan];return true;
 }
 return Object.freeze({start,learning,study,release:()=>release(),active:()=>!!held,wait:()=>held?held.done:Promise.resolve()});
}

export function createHomeTutor({container,getTutor,learn,choose,profile,reduced=()=>false}){
 let data=null,companion=null,identity='',recommendation={kind:'loading'},practiceRecommendation=null,completed='',active=true,practiceRecord=null,recap=null,days=homeTutorDays(null),dayButton=null,practiceButton=null,reviewButton=null;
 const practised=new Map();
 // 추천 이유 한 줄(10-20 검수 #6): 눈으로 보는 자리. 화면 읽기는 같은 글을 홈 줄의 #study-reason(바뀌면 알림)에서 한 번만 읽는다(10-21 검수).
 const note=document.createElement('p');note.className='home-tutor-context';note.setAttribute('aria-hidden','true');
 const wait=createPressWait({onChange:()=>paintStart()});
 // 시작 단추의 글과 막힘. 기다림이 보이는 동안은 눌린 모양(data-waiting)과 「여는 중이에요」이고, 화면 읽기에는 aria-busy로 알린다.
 function paintStart(){
  const button=companion?.element.querySelector('.game-tutor-help');if(!button)return;
  const held=wait.shown();
  button.textContent=held?t('homeTutor.opening'):tMessage(recommendation.label)||t(recommendation.kind==='loading'?'homeTutor.checking':'homeTutor.status');button.disabled=recommendation.kind==='loading';
  if(held){button.setAttribute('aria-busy','true');button.dataset.waiting='';}else{button.removeAttribute('aria-busy');delete button.dataset.waiting;}
 }
 function openPractice(candidate){
  if(!active||recap||!companion||companion.metrics().practice||candidate?.kind!=='difficult'||getTutor().owner!==data?.snapshot?.owner)return;
  practiceRecord={id:candidate.id,lastAt:candidate.lastAt,owner:getTutor().owner};
  companion.openPractice(candidate.id);
  if(!companion.metrics().practice)practiceRecord=null;
 }
 function closeRecap({focus=true}={}){recap?.dispose();recap=null;companion?.setActive(active);if(focus)dayButton?.focus({preventScroll:true});}
 function openRecap(){
  if(recap||!data||['loading','unavailable'].includes(recommendation.kind))return;
  const owner=getTutor().owner;companion?.setActive(false);
  recap=createHomeTutorRecap({container,tutorId:getTutor().tutor,days,status:data.summary.status,reduced,
   onClose:closeRecap,onFinish(){if(getTutor().owner!==owner||data.snapshot?.owner!==owner)return;return data.finishDay?.();}});
 }
 function refresh(){
  const selected=getTutor(),key=`${selected.owner}:${selected.tutor||''}`;
  if(identity!==key){wait.stop();closeRecap({focus:false});companion?.dispose();companion=null;dayButton=null;practiceButton=null;reviewButton=null;container.replaceChildren();identity=key;practised.clear();completed='';practiceRecord=null;}
  const ownsData=data?.snapshot?.owner===selected.owner&&data?.summary?.owner===selected.owner;
  const nextDays=homeTutorDays(ownsData?data.snapshot:null,data?.lessons);if(nextDays.date!==days.date){practised.clear();completed='';}days=nextDays;
  recommendation=homeTutorRecommendation({owner:selected.owner,summary:data?.summary,snapshot:data?.snapshot,lessons:data?.lessons,practised});
  practiceRecommendation=homeTutorPracticeRecommendation({owner:selected.owner,summary:data?.summary,snapshot:data?.snapshot,lessons:data?.lessons,practised});
  if(!selected.tutor){
   if(!container.querySelector('.home-tutor-choose')||container.dataset.lang!==currentLang()){
    container.dataset.lang=currentLang();
    container.innerHTML=`<p class="home-tutor-invitation">${t('homeTutor.invite')}</p><button type="button" class="home-tutor-choose">${t('settings.tutorChoose')} <span aria-hidden="true">→</span></button>`;
    container.querySelector('button').addEventListener('click',choose);
   }
   return;
  }
  // A newly unreadable/conflicting source must close any old practice immediately.
  if(['loading','unavailable'].includes(recommendation.kind)){wait.stop();closeRecap({focus:false});if(companion?.metrics().practice){companion.dispose();companion=null;practiceRecord=null;completed='';}}
  if(!companion){
   container.replaceChildren();
   companion=createLifeTutor({tutorId:selected.tutor,container,state:{scope:'home'},reduced,
    lineForState:()=>homeTutorLine(selected.tutor,recommendation,{completed,day:days.today}),
    onHelp(){
     if(recommendation.command==='practice')openPractice(recommendation);
     else if(recommendation.kind==='unavailable')profile();
     else if(recommendation.command){completed='';const press=wait.arm();try{press.follow(learn(recommendation.command));}catch(error){press.drop();throw error;}}
    },
    getExercise(id){
     if(getTutor().owner!==data?.snapshot?.owner||practiceRecord?.owner!==getTutor().owner||id!==practiceRecord?.id)return null;
     return lifeTutorExercise(data.lessons.find(l=>l.questions.some(q=>q.id===id)),id);
    },
    onPreparePractice(id){return practiceRecord?.owner===getTutor().owner&&practiceRecord?.id===id&&data?.preparePractice?.(id)===true;},
    onPracticeSuccess(id){if(practiceRecord?.owner===getTutor().owner&&practiceRecord?.id===id)return data?.completePractice?.(id,selected.tutor);},
    onPracticeComplete(id){
     if(practiceRecord?.id!==id||practiceRecord?.owner!==getTutor().owner)return;
     practised.set(id,practiceRecord.lastAt);completed=id;practiceRecord=null;refresh();
    }
   });
   companion.element.classList.add('home-tutor-companion');
   companion.element.classList.remove('life-tutor');
   companion.element.querySelector('.life-tutor-help').classList.replace('life-tutor-help','home-tutor-action');
   companion.element.querySelector('.game-tutor-message').append(note);
   practiceButton=document.createElement('button');practiceButton.type='button';practiceButton.className='home-tutor-practice';practiceButton.textContent=t('homeTutor.practice');practiceButton.addEventListener('click',()=>openPractice(practiceRecommendation));container.append(practiceButton);
   // 하던 레슨을 이어 갈 때도 돌아온 복습은 같이 보인다(이어 하기가 복습을 가리지 않게).
   reviewButton=document.createElement('button');reviewButton.type='button';reviewButton.className='home-tutor-practice home-tutor-review';reviewButton.addEventListener('click',()=>{completed='';learn('review');});container.append(reviewButton);
   dayButton=document.createElement('button');dayButton.type='button';dayButton.className='home-tutor-day';dayButton.addEventListener('click',openRecap);container.append(dayButton);
   companion.setActive(active);
  }
  companion.update({scope:'home',practiceCompleted:!!completed||days.today.closed});
  paintStart();
  container.dataset.recommendation=recommendation.kind;
  practiceButton.hidden=!practiceRecommendation||recommendation.command==='practice';
  practiceButton.textContent=t('homeTutor.practice');practiceButton.setAttribute('aria-label',practiceRecommendation?t('homeTutor.practiceWith',{title:practiceRecommendation.title}):t('homeTutor.practice'));
  // 새 길 홈(§20-5): 「돌아온 표현 n개 복습하기」 곁 단추를 두지 않는다 — 돌아온 복습은 세 줄의 복습 줄이 맡는다.
  const due=recommendation.kind==='resume'&&!data?.summary?.education?.today&&data?.summary?.owner===selected.owner?data.summary.dueExpressions??data.summary.dueCount??0:0;
  reviewButton.hidden=!due||!practiceButton.hidden;reviewButton.textContent=t('homeTutor.reviewDue',{n:due});
  const pending=data?.summary.status?.phase==='unsaved';
  // 새 길 홈(4-3 — 단계4_계획 §20-8): 이유는 세 줄이 줄마다 말한다(줄이 없는 날은 그 자리의 문장 하나). 튜터 카드의 이유 줄에 같은 문장을
  // 한 번 더 두지 않는다(4c 리허설에서 잼). 연습을 마친 표시와 저장 대기 표시는 그대로다.
  const rowsSpeak=!!data?.summary?.education?.today;
  note.textContent=(completed?t('homeTutor.note.practised'):rowsSpeak?'':tMessage(recommendation.reason)|| (recommendation.kind==='difficult'?t('homeTutor.note.difficult',{title:recommendation.lessonTitle}):recommendation.kind==='review'?t('homeTutor.note.review'):recommendation.kind==='resume'?t('homeTutor.note.resume'):recommendation.kind==='start'?t('homeTutor.note.start'):''))+(pending?t('homeTutor.note.pending'):'');
  dayButton.hidden=!days.today.count||['loading','unavailable'].includes(recommendation.kind);dayButton.textContent=days.today.closed?t('homeTutor.day.closed'):t('homeTutor.day.count',{n:days.today.count});
  recap?.update(days,data.summary.status);
 }
 return {
  update(summary,details={}){if(data?.snapshot?.revision!==details.snapshot?.revision)completed='';data={summary,...details};refresh();},
  refresh,openRecap,
  setActive(value){const changed=active!==!!value;active=!!value;if(!active)wait.stop();if(changed)companion?.setActive(active&&!recap);},
  metrics:()=>({owner:getTutor().owner,tutor:getTutor().tutor,recommendation:{...recommendation},practiceRecommendation:practiceRecommendation?{...practiceRecommendation}:null,completed,days,recapOpen:!!recap,waiting:wait.shown(),companion:companion?.metrics()||null}),
  dispose(){wait.stop();closeRecap({focus:false});companion?.dispose();container.replaceChildren();}
 };
}
