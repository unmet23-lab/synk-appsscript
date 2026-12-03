import {PACKS,LESSONS,lessonById,packById} from './life-content.mjs';
// 11-22에 더한 이름(사람 이야기 · 팩 사진 · 움직임 · 쓰임 줄)은 이름공간으로 부른다. 공개 주소 캐시(10분)에 옛 모듈이 남은 사람도
// 레슨 화면이 깨지지 않고, 그동안은 펠트 이야기 · 움직임 없는 판정 · 쓰임 줄 없는 보기로 보인다.
import * as lifeContentNext from './life-content.mjs';
import {CAFE_LESSON_ID,CAFE_COMPOSE_ID,CAFE_LESSON_IDS,CAFE_VISITS,isCafeLesson,resumeCafe,chooseCafe,advanceCafe,chooseCafeSeat,cafeQuestion,updateCafeOrder,submitCafeOrder} from './cafe-activity.mjs';
import {cafeMarkup,cafeCompletionMarkup,createCafeSpeech,cafeSpeechLabel} from './cafe-ui.mjs';
import {play,haptic,verdict,getPref} from '../brand-opening/world-sound.mjs'
import {storyPhotoFile,hasStoryPhoto,cafePhotoFile,hasCafePhoto} from '../brand-opening/tutor-photos.mjs';
import {storySigns} from '../brand-opening/story-signs.mjs';
import {storyLineMarkup,storySteps,createStoryDetail} from './life-story.mjs';
import {motionOn,ink,typeLabel,roll,drop,bindTilt,stitch,wash,shake,spring,stamp,confetti,slam,develop} from '../brand-opening/world-motion.mjs';
import * as motionNext from '../brand-opening/world-motion.mjs';
// 화면 언어(10-19 1판): 레슨 화면의 글(단추·안내·결과)은 고른 언어, 학습 내용(보기·표현·이야기 대사·포스터의 큰 한글)은 한국어 그대로.
// 인사 팩(첫 레슨들)의 문제 지시·상황·해설과 「뜻 보기」는 life-content-lang.mjs. 다른 팩의 문제 글은 2판까지 원문 그대로다.
import {t,tMessage,currentLang,formatDate,hasString} from '../brand-opening/world-lang.mjs';
import {lifeQuestionText,lifeExpressionText,lifeChoiceMeanings} from './life-content-lang.mjs';
import * as lifeLangNext from './life-content-lang.mjs';
const noMotion=()=>{};
const LIFE_PEOPLE=lifeContentNext.LIFE_PEOPLE||{},PACK_PRINTS=lifeContentNext.PACK_PRINTS||{},peopleStory=lifeContentNext.peopleStory||(()=>null);
const drawer=motionNext.drawer||noMotion,reveal=motionNext.reveal||noMotion,markIn=motionNext.markIn||noMotion;
const lifeChoiceNote=lifeLangNext.lifeChoiceNote||(()=>null);
// 내 말 뜻(배울 말의 짧은 뜻): 「뜻 보기」와 같은 표(보기 글 그대로가 열쇠). 한국어 화면에는 없다.
const CHOICE_GLOSS=lifeLangNext.LIFE_CHOICE_MEANINGS||{};
if(!document.querySelector('[data-life-style]')){const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./life-ui.css',import.meta.url).href;style.dataset.lifeStyle='true';document.head.append(style);}
// 거울 부품이 없을 때(묶음 없이 화면만 시험할 때)의 빈 거울.
const NO_TRAIL=Object.freeze({shown:()=>null,help(){},delivery(){},answer:()=>null,guided(){},release(){},metrics:()=>({slots:0,presented:0,answered:0}),dispose(){}});
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 돌아온 복습을 표현마다 한 줄로: 같은 표현이 레슨 · 이야기에서 따로 잡혀 돌아와도 목록에 겹쳐 보이지 않게 새 장면 수(scenes)로 묶는다(11-08 프론트 검수 — 곧 돌아올 표현과 같다).
// 곧 다시 나올 장면이 하나라도 있으면 soon. 복습 회차 · 수(1 / 6)는 그대로 장면 기준이다.
// 화면에 보이는 복습 수는 돌아온 표현 수다(홈 칩 · 튜터 단추 · 배우기 줄 · 복습 화면이 같은 단위, 11-09). 옛 묶음의 요약에는 이 칸이 없어 장면 수로 돌아간다.
const backCount=s=>s.dueExpressions??s.dueCount;
export function reviewRowsByExpression(rows){
 const out=new Map();
 for(const row of rows){if(!row.korean)continue;const kept=out.get(row.korean);if(kept){kept.scenes+=1;kept.soon=kept.soon===true||row.soon===true;kept.again=kept.again===true||row.again===true;}else out.set(row.korean,{...row,scenes:1});}
 return [...out.values()];
}
// 모든 줄의 때 · 곳이나 장면 수가 같으면 줄마다 되풀이하지 않는다(11-09 미학 맹검 — 복제된 자료처럼 읽혔다). 때 · 곳은 목록 위 한 줄로, 장면 수는 복습 화면 부제가 이미 말한다.
export function reviewListShape(items){
 const sameOrigin=items.length>1&&items.every(i=>i.origin===items[0].origin),sameScenes=items.every(i=>i.scenes===items[0].scenes);
 return {origin:sameOrigin?items[0].origin:'',rows:items.map(i=>({...i,origin:sameOrigin?'':i.origin,scenes:sameScenes?1:i.scenes}))};
}
// 「다른 보기는 언제 쓰나요?」를 누른 뒤(인사 팩 검수 world-life2-20261123 카본 A1 · B1): 숨긴 쓰임 줄을 열고 단추는 지운다.
// 연 쓰임 줄은 막힌 보기 단추 안이라 읽기 프로그램이 지나치기 쉽다. 그래서 「보기 글 + 쓰임 줄」 사본을 「다음」 바로 앞에 두고 초점을 사본으로 옮긴다.
// 다음 Tab은 「다음」이다. 「다음」의 설명(aria-describedby)으로 이으면 설명이 한 문자열이 되어, 11-29 NVDA로 들어 보니 몽골어 쓰임 줄까지
// NVDA 화면 언어 목소리 하나로 읽혔다. 사본에 초점을 두면 보기 글은 한국어, 쓰임 줄은 화면 언어로 한 번만 읽혔다(world-life2-ui-20261127b FA1).
// 판정 띠(role=status)에 덧붙이면 띠 전체가 다시 읽힐 수 있어 띠 밖에 둔다(world-life2-ui-20261127).
export function revealOtherNotes(content,button,{doc=document,open=n=>{n.hidden=false;}}={}){
 const opened=[...content.querySelectorAll('.life-choice:not(.is-correct) .life-choice-note[hidden]')];opened.forEach(open);
 const next=content.querySelector('[data-life-question-next]');
 let copy=null;
 if(next&&opened.length){
  copy=doc.createElement('span');copy.className='life-sr';copy.id='life-other-notes-copy';copy.tabIndex=-1;
  opened.forEach((n,i)=>{const word=doc.createElement('span');word.lang='ko';word.textContent=n.closest('.life-choice')?.querySelector('.life-choice-copy>[lang="ko"]')?.textContent||'';const note=doc.createElement('span');note.lang=n.lang;note.textContent=n.textContent;copy.append(...(i?[' ']:[]),word,/[.?!]$/.test(word.textContent)?' ':': ',note);});
  next.before(copy);
 }
 button.remove();(copy||next)?.focus({preventScroll:true});
 return opened.length;
}
// 세 친구: 카페 장면은 방 사진 속 작은 친구(home/friend-*), 이야기 무대는 정본 컷(assets/tutors).
const friends={mongle:{name:'몽글',file:'friend-mongle.webp',cut:'mongle'},kkamong:{name:'까몽',file:'friend-kkamong.webp',cut:'kkamong'},marine:{name:'마린',file:'friend-marine.webp',cut:'marin'}};
const phaseName=type=>t(`life.phase.${type}`);
const phaseLabels={expressions:'EXPRESSIONS',story:'STORY',apply:'PRACTICE',visit:'CAFE VISIT',compose:'MY ORDER'};
// 다음 복습 때(「다음 복습 {date}」 · 「{date}에 열려요」): 한 시간 안이면 「N분 뒤」, 오늘 · 내일이면 그 말과 시각, 그 뒤는 날짜만
// (11-08 프론트 검수 A4 — 「11. 8. 오후 7:26」 같은 기계식 시각은 복습 간격의 뜻을 가렸다).
const dayLabel=at=>{
 if(!Number.isFinite(at))return '';
 const now=Date.now(),minutes=Math.ceil((at-now)/60000);
 if(minutes<60)return t('life.when.minutes',{n:Math.max(1,minutes)});
 const time=formatDate(at,{hour:'numeric',minute:'2-digit'}),day=value=>new Date(value).toDateString();
 if(day(at)===day(now))return t('life.when.today',{time});
 if(day(at)===day(now+86400000))return t('life.when.tomorrow',{time});
 return formatDate(at,{month:'short',day:'numeric'});
};
// 새 길(4-2 — 단계 4 §19-1 ⑤ F)의 「다음 돌아올 때」는 엔진의 예상이라 날까지만, 예상으로 말한다 — 오늘 중 · 내일쯤 · ○월 ○일쯤(분 · 시각은 말하지 않는다).
// 문장(「다음 복습 {date}」 · 「{date}에 열려요」)은 지금 판과 같고 {date} 자리만 다르다.
const dayOnly=at=>{
 if(!Number.isFinite(at))return '';
 const now=Date.now(),day=value=>new Date(value).toDateString();
 if(at<=now||day(at)===day(now))return t('life.when.todayDay');
 const next=new Date(now);next.setDate(next.getDate()+1);
 if(day(at)===day(next.getTime()))return t('life.when.tomorrowDay');
 return t('life.when.aroundDay',{date:formatDate(at,{month:'short',day:'numeric'})});
};
// 진도에 새 길 판정이 들어 있으면(s.dueState) 날까지, 아니면 지금 판 그대로.
const whenOf=(s,at)=>s?.dueState?dayOnly(at):dayLabel(at);
// 복습에서 「언제 · 어디서」 배운 표현인지 붙인다. 시각은 그때그때 계산한다.
const ago=at=>{if(!Number.isFinite(at))return '';const minutes=Math.floor(Math.max(0,Date.now()-at)/60000);if(minutes<1)return t('life.ago.now');if(minutes<60)return t('life.ago.minutes',{n:minutes});const hours=Math.floor(minutes/60);return hours<24?t('life.ago.hours',{n:hours}):t('life.ago.days',{n:Math.floor(hours/24)});};
const placeAt=packId=>hasString(`life.place.${packId}`)?t(`life.place.${packId}`):'';
// 팩 이름·한 줄 설명·레슨 목표: 한국어는 원문(life-content.mjs), 영어·몽골어는 표. 레슨 제목은 학습 내용이라 한국어 그대로다.
const packTitle=pack=>currentLang()==='ko'||!hasString(`life.packTitle.${pack?.id}`)?pack?.title??'':t(`life.packTitle.${pack.id}`);
const packSub=pack=>currentLang()==='ko'||!hasString(`life.packSub.${pack?.id}`)?pack?.subtitle??'':t(`life.packSub.${pack.id}`);
const lessonGoal=lesson=>currentLang()==='ko'||!hasString(`life.lessonGoal.${lesson.id}`)?lesson.goal:t(`life.lessonGoal.${lesson.id}`);
const qText=(question,field)=>lifeQuestionText(question,field,currentLang());
// 팩마다 그 팩을 설명하는 펠트 사진 한 장과 짧은 한 낱말.
const packWords={greetings:['인사','GREETINGS'],cafe:['카페','CAFE'],store:['편의점','STORE'],directions:['길 찾기','DIRECTIONS'],transit:['버스','TRANSIT'],plans:['약속','PLANS']};
// 허브의 팩 카드 모양: 넓은 카드 → 키 큰 카드 둘 → 넓은 카드(사진 왼쪽) → 키 큰 카드 둘. 같은 틀이 줄줄이 반복되지 않게.
const packShapes=['wide','tall','low','wide-left','tall','low'];
const pad=value=>String(value).padStart(2,'0');
const percent=(done,total)=>total?Math.round(Math.max(0,Math.min(1,done/total))*100):0;
const progressLine=(done,total)=>`<span class="life-progress" aria-hidden="true"><i style="width:${percent(done,total)}%"></i></span>`;
const meter=(done,total,label=`${done} / ${total}`)=>`<span class="life-meter" aria-hidden="true"><span><i style="width:${percent(done,total)}%"></i></span><b>${label}</b></span>`;
// 문제의 표현: 문제가 가리키는 레슨 표현(없으면 정답 문장).
const expressionOf=(lesson,q)=>lesson?.expressions.find(e=>e.id===q?.expressionId)||{korean:q?.choices?.find(c=>c.id===q.answerId)?.text||'',meaning:''};
// learning: 배움의 거울이 쓰는 학습 호스트(world-learning-ui.mjs lifeLearning — {coach(), prepare()}). 없으면 거울 없이 지금과 같다.
export function createLifeExperience({home,getProgress,show=(title,html,options)=>home.showPanel(title,html,options),asset,onSummary=()=>{},onNext=null,presentation=null,leadRows=null,moreRows=null,positionTotal=null,learning=null,today=null}){
 const panel=document.querySelector('#world-panel'),content=document.querySelector('#panel-content');
 // 10-17 움직임: 고른 답의 초록이 손끝 자리에서 번지도록 마지막으로 누른 자리를 기억한다. 진행 막대는 같은 레슨에서 늘 때만 움직인다.
 let lastPoint=null,justChose=false,barMemo={key:'',value:-1},flight=0;
 content?.addEventListener('pointerdown',event=>{lastPoint={x:event.clientX,y:event.clientY};},{passive:true});
 // 내 위치 판(world-position-ui.mjs)의 인화지: 항목 지도는 채운 칸·빈칸 판, 한글 판은 한글 사진.
 for(const [variable,file]of Object.entries({'--cafe-room':'home/cafe-room-v1.webp','--cafe-drinks':'home/cafe-drinks-v2.png','--cafe-ice':'home/cafe-ice.webp','--life-print-goals':'world-felt/goals.webp','--life-print-position':'world-felt/complete.webp','--life-print-hangul':'world-felt/hangul.webp'}))panel.style.setProperty(variable,`url("${asset(file)}")`);
 for(const kind of ['counter','window','garden'])if(hasCafePhoto(kind))panel.style.setProperty('--cafe-'+kind,`url("${asset(cafePhotoFile(kind))}")`);
 // 흰 인화지에 붙인 펠트 사진(assets/world-felt). 한 화면에 같은 사진은 한 번만 쓴다.
 const print=(name,className='')=>`<span class="w-print ${className}${PACK_PRINTS[name]?' is-photo':''}" aria-hidden="true"><img src="${asset(PACK_PRINTS[name]||'world-felt/'+name+'.webp')}" alt="" width="640" height="640" decoding="async"></span>`;
 // helpBy: 지금 문제의 도움을 누가 열었나. 'setting'은 「한 단계씩 도움받기」가 답하기 전에 스스로 펼친 것, 'user'는 사람이 연 것.
 let screenView=null,reviewMark=null,context=null,shown=false,rendering=false,ended=false,reviewRun=null,lastFeedback=null,helped=false,helpBy=null,generation=0,timer,cafeRun=null,cafeView='',companion=null,place='life',signClip=null,viewPhase=null;
 const practised=new Set();
 const exposedTransfers=new Map(); // 복습 id → 그 표현을 보여 준 때(새 길은 같은 학습일에만 도움으로 — 진도 markReviewHelp seenAt)
 // 배움의 거울(Atlas × WORLD D, 11-08 — life-trail.mjs): 문항이 보이고 · 도움이 열리고 · 소리가 들리고 · 첫 답을 낸 순간을 Trail practice로 남긴다.
 // 제품 기록 · 판정 · 화면은 그대로이고, 거울이 실패해도 레슨은 그대로 간다.
 // 거울 부품(learning.life = worldLearning.life, life-trail.mjs)은 계정 묶음이 넘긴다 — 이 화면 모듈은 브라우저가 묶지 않고 바로 읽으므로
 // Strata(CJS) · 검수 판정(JSON)을 직접 부르지 않는다. 부품이 없으면 거울 없이 레슨만 간다.
 const life=learning?.life&&typeof learning.life.createLifeTrail==='function'?learning.life:null;
 // 새 길(atlasNext — 4-2, 단계 4 §19-1 ①): 셸이 learning.next를 넘긴 문서는 새 판 겉(world-life-next.mjs)이 새 코치(은행 world-life)로 적는다.
 // 판이 바뀌어 코치가 닫히면 이 화면도 안내 한 줄과 함께 닫는다. 입구가 있어도 판은 문서 동안 바뀐다(엔진 · 확인 중 · 지금 판 — 서버 스위치가
 // 꺼진 계정 · 엔진을 못 받은 연습은 지금 판) — 레슨 · 복습 · 안내 연습을 열 때마다 그때의 판으로 이번 시도의 기록부를 고른다: 새 길 · 확인 중이면
 // 새 판 겉(확인 중에는 쌓아 두었다가 코치가 서면 흘려보낸다), 지금 판이면 옛 거울과 옛 코치 준비(합친 끝 판 GB2 · B1). 한 시도의
 // 보임 · 답은 한 기록부에만 간다(한 답을 두 기록부에 쓰지 않는다).
 const nextPath=learning?.next&&typeof life?.createLifeNext==='function'?learning.next:null;
 const pathNow=()=>{if(!nextPath)return 'old';let value=null;try{value=nextPath.state?.()??null;}catch{value=null;}return value==='engine'?'engine':value==='old'||value==='disposed'?'old':'checking';};
 const oldTrail=life?life.createLifeTrail({coach:()=>{try{return learning?.coach?.()||null;}catch{return null;}},snapshot:()=>getProgress().exportSnapshot()}):NO_TRAIL;
 const newTrail=nextPath?life.createLifeNext({coach:()=>nextPath.coach(),watch:(made,fn)=>nextPath.retired(made,fn),snapshot:()=>getProgress().exportSnapshot(),note:(axis,detail)=>nextPath.note?.(axis,detail),onRetired:()=>retiredClose()}):null;
 let attemptTrail=null; // 이번 시도의 기록부 — 시도를 열 때(beginAttempt) 정한다. 열기 전의 일은 그때의 판으로.
 const pickTrail=()=>newTrail&&pathNow()!=='old'?newTrail:oldTrail;
 const via=()=>attemptTrail??pickTrail();
 const trail=newTrail?Object.freeze({shown:(...a)=>via().shown(...a),help:(...a)=>via().help(...a),delivery:(...a)=>via().delivery(...a),answer:(...a)=>via().answer(...a),guided:(...a)=>via().guided(...a),release:(...a)=>via().release(...a),
  metrics:()=>({...via().metrics(),path:pathNow(),record:via()===newTrail?'next':'old'}),dispose(){newTrail.dispose();oldTrail.dispose();}}):oldTrail;
 const lessonSlot=(attempt,id)=>life?life.lessonSlot(attempt,id):null,reviewSlot=(run,id)=>life?life.reviewSlot(run,id):null;
 // 진도가 앞선 때의 도움 표시를 걷었으면 그 문항의 칸을 두 기록부(옛 거울 · 새 판 겉) 모두에서 놓는다 — 표시는 두 판이 함께 쓰는 진도에 있어, 지금 쓰는
 // 기록부만 놓으면 판을 오간 뒤 다른 기록부가 어제 도움이 붙은 칸을 다시 썼다(지금 판 23:22 해설 → 새 길 → 다음 날 새 길에서 걷음 → 지금 판 답 2판 다시 검수 GA1).
 const releaseReview=key=>{for(const each of new Set([oldTrail,newTrail]))if(each)try{each.release(key);}catch{/* 다음 보임이 새 칸을 연다 */}};
 // 시도를 연다 — 그때의 판으로 기록부를 정한다(위). keep: 시도 가운데(레슨 · 카페 · 복습 문항이 열린 동안)의 안내 연습은 그 시도의 기록부를
 // 그대로 쓴다 — 레슨 도중 판이 바뀌어 다시 고르면 본문항 보임은 앞 기록부에, 답은 뒤 기록부에 가 슬롯을 못 찾고 버려졌다(처리 판 GA1).
 // 그 시도가 옛 거울이면 옛 코치를 준비하고(새 판 겉이면 하지 않는다 — 생활 코치는 셸이 문서 시작 때 연다, §19-1 ⑤ M7) 입구에 판을 다시
 // 묻는다(§19-3 7 — 열 때마다 묻는다, 새 길이 되면 다음 시도부터). 입구가 없는 지금 판(라이브)은 늘 옛 거울 · 옛 코치 준비 — 4-2 앞과 같다.
 // 새 판 겉이면 그 자리에서 코치를 청해 판 바뀜을 듣게 한다 — 첫 문항 전(소개 · 이야기 · 카페 인사)에 판이 내려가도 화면이 닫힌다(합친 끝 판 F7).
 const prepareLearning=({keep=false}={})=>{if(!(keep&&attemptTrail))attemptTrail=newTrail&&pathNow()!=='old'?newTrail:oldTrail;if(attemptTrail!==oldTrail){try{attemptTrail.prepare?.();}catch{/* 판 겉이 첫 일에 다시 청한다 */}return;}try{void learning?.prepare?.();}catch{/* the mirror retries when the coach appears */}if(nextPath)try{void Promise.resolve(nextPath.coach()).catch(()=>{});}catch{/* 다음 시도에 다시 묻는다 */}};
 // 판이 바뀌어 생활 코치가 닫혔다(새 길) — 열린 레슨 · 복습 화면이면 안내 한 줄과 함께 닫는다(진도는 남아 다시 열면 이어진다, §19-1 ①).
 function retiredClose(){if(ended||!shown)return;try{void getProgress().flush().catch(()=>{});}catch{}home.closePanel();updateHome();home.toast(t('life.next.changed'));}
 const engineItem=(lesson,question,review=false)=>life?life.lifeItem({lesson,question,review}):null;
 const lessonOfQuestion=id=>LESSONS.find(lesson=>lesson.questions.some(q=>q.id===id))||null;
 // 지금 화면의 판(레슨 시도 · 복습 회차 · 문항).
 function currentSlot(){
  if(!context)return null;
  if(context.phase==='review')return reviewRun&&context.reviewId?reviewSlot(reviewRun.id,context.reviewId):null;
  let attempt=null;try{attempt=getProgress().lessonState(context.lessonId).attemptId;}catch{attempt=null;}
  const q=context.phase==='cafe'?cafeQuestion(cafeRun?.step,context.lessonId):lessonById(context.lessonId)?.questions[context.questionIndex];
  return attempt&&q?lessonSlot(attempt,q.id):null;
 }
 // 튜터 「이 표현 같이 연습」이 복습 원고를 미리 보인다 — 그 복습 문항을 「보임 + 도움」으로.
 function guideTransfer(questionId){prepareLearning({keep:Boolean(context)});const lesson=lessonOfQuestion(questionId),q=lesson?.questions.find(x=>x.id===questionId);if(q)trail.guided(engineItem(lesson,q,true));}
 // 제품이 새 첫 답으로 저장했을 때만(duplicate:false — 두 번째 탭 · 묵은 화면의 답은 남기지 않는다) 저장된 답 그대로 거울에 적는다.
 // 저장이 던지면 이 줄에 오지 않는다(레슨은 그 오류를 알린다).
 function mirrorAnswer(slot,saved,stored,correctId){
  if(!saved||saved.duplicate!==false||!stored||typeof stored.correct!=='boolean')return;
  // helpBy: 설정(「한 단계씩」)이 스스로 편 도움이면 'setting' — 새 길은 그 답을 시범 답으로 적는다(§19-1 ② D). 옛 거울은 읽지 않는다.
  trail.answer(slot,{correct:stored.correct,choiceId:stored.choiceId??null,correctId,helped:stored.helped===true,helpBy:stored.helped===true?stored.helpSource==='setting'?'setting':'user':null});
 }
 // 한 자리에서 한 시간을 넘기면 「잠깐 쉬어도 돼요」를 한 번만 보여 준다(10분 넘게 자리를 비우면 다시 센다).
 let sittingSince=Date.now(),hiddenSince=0,restKey=null;
 const sitting=()=>{if(document.hidden){hiddenSince=Date.now();return;}if(hiddenSince&&Date.now()-hiddenSince>600000){sittingSince=Date.now();restKey=null;}hiddenSince=0;};
 document.addEventListener('visibilitychange',sitting);
 function restLine(key){
  if(restKey===null&&Date.now()-sittingSince>=3600000)restKey=key;
  return restKey===key?`<p class="life-rest" role="status">${t('life.rest')}</p>`:'';
 }
 const speech=createCafeSpeech({asset,onChange(){if(ended||!shown||context?.phase!=='cafe')return;const metrics=speech.metrics(),button=content.querySelector('[data-life-cafe-speech]'),status=content.querySelector('.cafe-speech-status');if(button){button.textContent=cafeSpeechLabel({available:metrics.available,phase:metrics.phase,heard:cafeRun.listen?.heard});button.dataset.phase=!metrics.available?'unavailable':metrics.phase;}if(status&&metrics.phase==='error')status.textContent='소리를 재생하지 못했어요. 다시 눌러 주세요.';companion?.update(tutorState());}});
 void speech.prepare();
 // 이야기 장면 디테일(글자 한 자씩·말소리·넘기는 손맛·형광펜, life-story.mjs). 형광펜을 누르면 표현 도움이 그 표현에 맞춰 열린다.
 const story=createStoryDetail({content,isActive:()=>shown&&panel.open&&context?.phase==='story',onNext:()=>turnScene(1),onPrev:()=>turnScene(-1),onMark:index=>{if(!companion?.openGuide)return;play('open');haptic('tap');companion.openGuide({expression:index});},onLine:value=>showLearn(value),reduced:()=>!!home.state?.reduced});
 const summary=()=>getProgress().summary(PACKS,LESSONS);
 // Help style and explanation length come from the account's choice when the host gives one
 // (world-learning-ui.mjs presentation()); the rest of WORLD's own answers stay as they are.
 const preferences=()=>{let values={},chosen={};try{values=getProgress().learningProfileValues?.()||{};}catch{}try{chosen=presentation?.()||{};}catch{}return {...values,...chosen};};
 // 「내 위치」 줄의 항목 수: 호스트가 Strata 지도에서 센 값(world-learning-ui.mjs positionTotal). 아직 못 받으면 TOPIK I 16개(10-21부터).
 const positionCount=()=>{let n=null;try{n=positionTotal?.();}catch{}return Number.isInteger(n)&&n>0?n:16;};
 const photo=(speaker,size='')=>friends[speaker]?`<img class="life-friend ${size}" src="${asset('home/'+friends[speaker].file)}" alt="${friends[speaker].name}" width="384" height="384">`:'';
 const cut=speaker=>friends[speaker]?`<img class="life-friend" src="${asset('tutors/'+friends[speaker].cut+'-기본.webp')}" alt="${friends[speaker].name}" width="480" height="480" decoding="async">`:'';
 // 복습 첫 화면이 열려 있으면 그린 때의 판정 표지(확인 중 · 엔진 · 수 · 목록 · 다음 때) — 판정이 바뀌면 그 화면을 다시 그린다. 진도가 바뀌면
 // 셸이 홈만 새로 그려, 확인 중에 연 복습 화면이 엔진이 서도 「확인 중」으로 남던 것(합친 끝 판 GB1). 새 길 입구가 있는 문서에서만 —
 // 지금 판(입구 없음 · 라이브)은 12/10까지 그대로라, 15초마다 홈을 새로 해도 열린 복습 화면은 다시 그리지 않는다.
 const reviewSign=s=>[s.dueState??'',s.dueCount,(s.dueIds||[]).join(','),s.nextReviewAt??'',new Date().toDateString()].join('|');
 // 다시 그리기는 튜터의 「표현 도움」 · 「연습하기」 창이 열려 있으면 미룬다(다시 그리면 튜터를 새로 세워 그 창이 닫혔다 — 다음 새로 하기에 다시 본다).
 // 허브 · 팩 화면은 확인 중으로 그린 뒤 판정이 엔진으로 서는 때 한 번만 다시 그린다(복습 줄 · 「복습 보기」 단추 — 합친 끝 판 넘친 #6).
 const tutorBusy=()=>{try{const m=companion?.metrics?.();return !!(m?.guideOpen||m?.practice);}catch{return false;}};
 function updateHome(){if(ended)return;try{const value=summary();if(nextPath&&shown&&!rendering&&reviewMark!==reviewSign(value)&&!tutorBusy()){if(screenView==='review'){review({again:true});return;}if(String(reviewMark).startsWith('checking|')&&value.dueState==='engine'){if(screenView==='packs'){packs({again:true});return;}if(String(screenView).startsWith('pack:')){pack(screenView.slice(5),{again:true});return;}}}home.updateLearning?.(value,{snapshot:getProgress().exportSnapshot(),lessons:LESSONS,preparePractice:prepareHomePractice,completePractice:completeTutorPractice,finishDay:finishTutorDay});onSummary(value);}catch{noteHomeFailure();}}
 // 홈 그리기가 던지면(요약 읽기 · 홈 갱신) 홈은 앞 그림 그대로이고 계기에 한 줄 센다 — 다시 세운 직후 summary()가 던져 빈 요약이 다음 refresh까지
 // 남는 일을 셀 수 있게(B 전 묶음 13 ② · A 첫날 관찰 ④). 계기는 새 길에만 있다. 코드만 세는 줄(save의 딸린 줄)이라 엔진 꺼짐 판정에 들지 않는다.
 function noteHomeFailure(){try{nextPath?.note?.('save',{ok:false,code:'LIFE_HOME_UPDATE',dependent:true});}catch{}}
 function completeTutorPractice(questionId,tutorId){if(ended)throw Error('로그인한 계정이 바뀌어 저장하지 못했어요. 다시 시도해 주세요.');return getProgress().recordGuidedPractice({questionId,tutorId});}
 function finishTutorDay(){if(ended)throw Error('로그인한 계정이 바뀌어 저장하지 못했어요. 다시 시도해 주세요.');return getProgress().markDayComplete();}
 function prepareHomePractice(id){
  if(ended)return false;
  try{
   const p=getProgress(),s=p.status();if(['loading','conflict','unreadable'].includes(s.phase)||s.rejected)return false;
   const snapshot=p.exportSnapshot(),record=Object.values(snapshot.reviews).find(r=>r.questionId===id);
   if(!record||record.lapses<=0||record.streak!==0)return false;
   exposedTransfers.set(record.id,Date.now());guideTransfer(record.questionId);
   // 새 길(엔진 판정)은 그 표현 하나만 연다(간격 · 판정을 건너뜀 — 제품 간격표로 고른 복습 판을 만들지 않는다, §19-1 ⑤ M5). 확인 중 · 지금 판이면
   // 지금 판 규칙 그대로(돌아올 때가 안 된 표현의 복습을 만들지 않는다 — 합친 끝 판 B2). 가르는 것은 진도의 판정(요약의 dueState)이다 —
   // 입구(감시)가 엔진이어도 저장소가 아직 얹지 못한 동안 판정은 확인 중이다(처리 판 GA2).
   const run=summary().dueState==='engine'?p.startReview(1,record.id,null,{ids:[record.id]}):record.dueAt<=Date.now()?p.startReview(6,record.id):snapshot.activeReview;
   // Seeing this same transfer before finishing an active review is assistance.
   if(run?.ids.includes(record.id)&&!run.answers[record.id])p.markReviewHelp(record.id);
   return true;
  }catch{return false;}
 }
 function statusLine(){const s=getProgress().status();return `<p class="life-save-status" data-save-phase="${escape(s.phase)}" role="status">${escape(tMessage(s.message))}</p>`;}
 function tutorState(){
  const l=lessonById(context?.lessonId),cafe=context?.phase==='cafe';
  const original=context?.phase==='review'?l?.questions.find(q=>q.review.id===context.reviewQuestion?.id):l?.questions[context?.questionIndex];
  const q=context?.phase==='review'?context.reviewQuestion:original;
  // viewPhase: 문제가 아닌 요약 화면의 튜터 자리(복습 요약 · 복습 결과) — 그 화면에는 지금 문제가 없다.
  const current=!viewPhase&&(cafe?['choose','repair','response'].includes(cafeRun.phase):['questions','review'].includes(context?.phase));
  const requiresHearing=cafe&&current&&cafeRun.listen?.mode==='listen'&&!cafeRun.listen.heard&&!cafeRun.listen.textShown;
  return {scope:place,phase:viewPhase||(cafe?cafeRun.phase:context?.phase),question:current?q:null,questionId:original?.id,answered:cafe?!!cafeRun.choiceId:!!lastFeedback,
   feedback:current&&!cafe?lastFeedback:null,helped,requiresHearing,listening:cafe&&speech.metrics().phase==='playing',compose:cafe&&context.lessonId===CAFE_COMPOSE_ID&&cafeRun.step===0,expressions:context?.phase==='story'?l?.expressions||null:null};
 }
 function tutorHint(){
  speech.pause();if(!context)return;
  if(context.phase==='cafe'){
   const hearing=tutorState().requiresHearing;
   if(hearing)cafeRun={...cafeRun,listen:{...cafeRun.listen,textShown:true}};
   helped=true;helpBy='user';persistCafe();trail.help(currentSlot(),hearing?'text':'hint');renderCafe();return;
  }
  if(!['questions','review'].includes(context.phase))return;
  // Asking after grading cannot revise the recorded first response.
  if(!lastFeedback){helped=true;helpBy='user';if(context.phase==='questions')persistStage();else getProgress().markReviewHelp(context.reviewId);trail.help(currentSlot(),'explanation');}
  const hint=content.querySelector('.life-hint');if(hint)hint.hidden=false;
  content.querySelector('[data-life-help]')?.setAttribute('aria-expanded','true');
  companion?.update({...tutorState(),hinting:true});
 }
 function prepareTutorPractice(id){
  const value=tutorState();if(value.questionId!==id||value.answered)return;
  helped=true;helpBy='user';if(context.phase==='cafe')persistCafe();else if(context.phase==='questions')persistStage();else if(context.phase==='review')getProgress().markReviewHelp(context.reviewId);
  // 복습 화면이면 그 복습 문항이 곧 안내 연습의 원고라 지금 판의 도움으로 충분하다. 레슨 · 카페 문항이면 그 복습 원고를 미리 본 것이다.
  trail.help(currentSlot(),'explanation');if(context.phase!=='review')guideTransfer(id);
 }
 const retryButton=q=>home.mountLifeTutor&&home.tutor?.().tutor?`<button class="life-tutor-retry" data-life-tutor-retry="${escape(q.id)}">${t('life.tutorRetry')}</button>`:'';
 // 다시 그리기(again) 전 초점이 있던 생활 단추 — 판을 다시 열면 닫기 단추로 초점이 옮겨 가 엔터가 화면을 닫았다(넘친 #6). 같은 data-life-* 단추로 되돌린다:
 // 속성 이름 · 값을 들고, 다시 그린 판에서 그 이름의 단추 가운데 값이 같은 것 먼저(레슨 · 팩 목록처럼 이름이 같은 단추가 여럿 — 처리 다시
 // 검수 A2), 없으면 그 이름의 첫 단추. 값은 선택자에 넣지 않고 견준다(따옴표 · 역슬래시를 거르지 않아도 된다).
 const focusedKey=()=>{try{const el=document.activeElement;if(!el||el===document.body||!content.contains?.(el))return null;const attr=[...(el.attributes||[])].find(a=>a.name.startsWith('data-life-')||a.name==='data-view');return attr?{name:attr.name,value:attr.value??''}:null;}catch{return null;}};
 const refocus=key=>{try{const list=[...(content.querySelectorAll?.(`[${key.name}]`)||[])];const target=(key.value?list.find(el=>el.getAttribute?.(key.name)===key.value):null)||list[0];target?.focus({preventScroll:true});}catch{/* 초점은 덤이다 */}};
 function paint(title,html,{type='life-library',focus='.life-heading',eyebrow='LIFE IN KOREA',keepScroll=false,tutorSlot=null,tutorPhase=null,screen=null,keepFocus=null}={}){
  viewPhase=tutorPhase;screenView=screen;
  // 집중 판은 내용 영역이 스크롤된다. 같은 장면을 다시 그릴 때(낱말 고르기 등)만 자리를 지키고, 새 장면은 맨 위에서 시작한다.
  const scroll=keepScroll&&shown?content.scrollTop:0;
  // 그리는 동안(rendering) 멈춘 타자는 배울 말 판을 열지 않는다 — 날던 말도 거둔다.
  rendering=true;flight++;for(const ghost of panel.querySelectorAll?.('.life-ghost')||[])ghost.remove();story.stop();generation++;show(title,html+statusLine(),{type,eyebrow,nav:'play'});
  const tutor=home.mountLifeTutor?.({state:tutorState(),snapshot:getProgress().exportSnapshot(),lessons:LESSONS,practised:[...practised],onHint:tutorHint,onPause:()=>speech.pause(),onPreparePractice:prepareTutorPractice,onPracticeSuccess:id=>completeTutorPractice(id,home.tutor?.().tutor),onPracticeComplete:id=>{practised.add(id);companion?.update({...tutorState(),practiceCompleted:true});}});
  companion=tutor;
  // 이야기 장면에서는 튜터 띠를 사진 위 작은 「표현 도움」 알약으로 접는다(장면이 주인공). 문제·결과 화면은 그대로 띠.
  if(tutorSlot&&tutor?.element){const slot=content.querySelector(tutorSlot);if(slot){tutor.element.dataset.layout='scene';slot.append(tutor.element);}}
  home.attachPanelResource({dispose(){tutor?.dispose();if(companion===tutor)companion=null;if(!rendering){shown=false;flight++;for(const ghost of panel.querySelectorAll?.('.life-ghost')||[])ghost.remove();speech.stop();story.stop();signClip?.pause();signClip=null;generation++;try{void getProgress().flush().catch(()=>{});}catch{}context=null;reviewRun=null;lastFeedback=null;}}});
  rendering=false;shown=true;content.scrollTop=scroll;content.dataset.reduced=String(!!home.state?.reduced);if(focus)content.querySelector(focus)?.focus({preventScroll:true});else if(keepFocus)refocus(keepFocus);updateHome();
  decorate(type,keepScroll);
 }
 // 10-17 움직임(유호님 「시안에 있는 움직임 전부 앱에 넣어 줘」): 라벨 타이핑 · 포스터 잉크 · 인화지 툭 놓기/손가락 따라 기울기 · 지금 팩 바느질 · 숫자 굴림
 // · 고른 답(맞으면 초록이 번지고 틀리면 도리도리) · 판정 띠 스프링 · 참 잘했어요 도장 · 진행 막대 · 결과(큰 글자 쾅 · 인화지 현상 · 펠트 색종이).
 // 이야기·카페 장면은 따로 맡은 움직임이 있어 여기서 건드리지 않는다. 「보상 연출」이 꺼져 있으면 도장·색종이·흔들림은 빼고 결과만.
 const baseOf=el=>{const t=getComputedStyle(el).transform;return t&&t!=='none'?t:'';};
 function decorate(type,again){
  const answered=justChose;justChose=false;
  if(!motionOn()||home.state?.reduced||/^life-(story|cafe)/.test(type))return;
  const reward=getPref('celebrate');
  const result=['life-complete','life-review-complete'].includes(type);
  // 종이 겉(11-23): 글자를 찍는 라벨 타자 · 잉크 번짐 · 단추 광택 · 코랄 바느질은 따라갈 일을 보이지 않아 뺀다(DESIGN 머리 11-23). 숫자 굴림 · 인화지 놓기는 둔다.
  const paper=panel.classList?.contains('is-paper');
  if(!again&&!answered){
   if(!result&&!paper)[...content.querySelectorAll('.life-poster-label,.life-section-label:not(.is-text),.life-pack-label,.life-pack-count')].slice(0,10).forEach((el,i)=>typeLabel(el,{delay:260+i*130}));
   content.querySelectorAll('.life-meter>b,.life-library-note,.life-count').forEach(el=>roll(el,{delay:700}));
   const poster=content.querySelector('.life-poster:not(.life-complete-poster)'),print=poster?.querySelector(':scope>.w-print');
   if(poster){
    if(!paper)ink(poster.querySelector('.life-poster-word'),{delay:480,from:250,duration:1100});
    if(print){const base=baseOf(print);drop(print,{base,delay:520});if(getComputedStyle(print).position==='static')print.style.position='relative';if(!print.querySelector('.w-tilt-glare')){const glare=document.createElement('span');glare.className='w-tilt-glare';print.append(glare);}bindTilt(poster,print,{base});poster.style.touchAction='pan-y';}
   }
   if(!paper){
    content.querySelectorAll('.life-pack-word').forEach((el,i)=>ink(el,{delay:900+i*70}));
    const cta=poster?.querySelector('.felt-button');if(cta){cta.classList.add('w-sheen');if(getComputedStyle(cta).position==='static')cta.style.position='relative';}
    stitch(content.querySelector('.life-pack-card[data-current="true"]'),{delay:1300});
   }
  }
  const meta=content.querySelector('.life-session-meta'),key=meta?.dataset.lifeLessonId||'';
  if(meta){
   const bar=meta.querySelector('.life-progress>i'),cells=[...meta.querySelectorAll('i.is-done')],value=bar?parseFloat(bar.style.width)||0:cells.length;
   if(barMemo.key===key&&value>barMemo.value){
    if(bar)spring(bar,[{width:`${barMemo.value}%`},{width:`${value}%`}],{duration:900,easing:'cubic-bezier(.3,1.25,.4,1)',fill:'none'});
    else cells.slice(Math.max(0,barMemo.value)).forEach(cell=>spring(cell,[{transform:'scaleY(1)',filter:'brightness(1)'},{transform:'scaleY(2.4)',filter:'brightness(1.8)',offset:.4},{transform:'none',filter:'none'}],{duration:620,fill:'none'}));
   }
   barMemo={key,value};
  }
  if(type==='life-question'&&answered&&lastFeedback){
   // 종이 겉에서는 판정 띠가 아래 단추 자리 전체(뒤집힌 짙은 띠)라 띠째 올라온다.
   const chosen=content.querySelector('.life-choice.is-chosen'),band=content.querySelector('.life-feedback'),rise=paper&&band?.parentElement?band.parentElement:band;
   if(lastFeedback.correct){wash(chosen,lastPoint);markIn(chosen,{delay:220});}else{shake(chosen);drawer(chosen?.querySelector('.life-choice-note:not([hidden])'),{delay:160});reveal(content.querySelector('.life-choice.is-correct'),content.querySelector('.life-choice:not(.is-correct):not(.is-chosen)'),{delay:800});}
   spring(rise,[{opacity:0,transform:'translateY(46px)'},{opacity:1,transform:'translateY(-6px)',offset:.62},{transform:'translateY(2px)',offset:.82},{transform:'none'}],{duration:620,delay:120});
   if(lastFeedback.correct&&!lastFeedback.helped&&reward&&band)stamp(band,{size:92,rot:-12,top:-40,right:4,delay:640,shake:content});
  }
  if(result){
   const poster=content.querySelector('.life-complete-poster');
   typeLabel(poster?.querySelector('.life-poster-label'),{delay:200});
   slam(poster?.querySelector('.life-poster-word'),{delay:260,shakeEl:reward?poster:null});
   develop(poster?.querySelector(':scope>.w-print img'),{delay:350});
   [...content.querySelectorAll('.life-section-label:not(.is-text)')].forEach((el,i)=>typeLabel(el,{delay:900+i*220}));
   content.querySelectorAll('.life-result-got strong').forEach(el=>roll(el,{delay:1300}));
   if(reward){const got=content.querySelector('.life-result-got');if(got?.querySelector('.w-led.ok'))stamp(got,{size:70,rot:-10,top:'calc(50% - 35px)',right:10,delay:1700});confetti(panel||content,{x:.5,y:.28,delay:650});}
  }
 }
 // 판정 한 번: 소리 + 진동 + (「친구들의 반응」이 켜져 있으면) 튜터 자세 한 번.
 const judge=correct=>verdict(correct,{react:value=>companion?.react?.(value)});
 // 결과 한 장: 「보상 연출」이 켜져 있으면 200ms 페이드와 완료 소리 한 번, 꺼져 있으면 결과만.
 function celebrate(){
  const result=content.querySelector('.life-result'),on=getPref('celebrate');
  if(result&&on&&!home.state?.reduced)result.classList.add('is-arriving');
  if(on)play('done');haptic('done');
 }
 // 답을 고른 뒤: 아래 판정 띠에 가리지 않게 맞는 표현까지 보이도록 내용 영역만 내린다. 위 진행 막대 밑으로는 올리지 않는다.
 function revealFeedback(){
  const marked=[...content.querySelectorAll('.life-choice.is-correct,.life-choice.is-chosen')],actions=content.querySelector('.life-actions'),target=marked[marked.length-1]||content.querySelector('.life-choices');if(!actions||!target)return;
  const box=target.getBoundingClientRect(),need=box.bottom+10-actions.getBoundingClientRect().top;if(need<=0)return;
  const top=(content.querySelector('.life-session-meta')||content).getBoundingClientRect().bottom;
  content.scrollTop+=Math.max(0,Math.min(need,box.top-top-10));
 }
 // 'unreadable'은 이 기기에 남은 진도·복구 기록을 못 읽은 것이라 기다려도 같다. 계정이면 홈의 복구 단추(이어 갈 기록 고르기)로 보내고, 손님은 고를 곳이 없어 사실만 둔다.
 function ensureReadable(){const s=getProgress().status();if(s.phase!=='unreadable')return true;paint(t('life.checkProgress'),`<p class="panel-description">${escape(tMessage(s.message))}</p>${s.scoped?`<p class="dialog-note">${t('life.checkProgress.note')}</p>`:''}`);return false;}
 const stateOf=id=>{const status=getProgress().lessonState(id).status;return status==='completed'?'completed':status==='started'?'started':'new';};
 const packDone=pack=>pack.lessons.filter(l=>getProgress().lessonState(l.id).status==='completed').length;
 // 허브의 팩 카드: 어두운 카드 + 흰 인화지 + 큰 한 낱말 + 1px 진행선. 시작 전에는 진행선 대신 레슨 수만.
 function packCard(pack,index,current=null){
  const done=packDone(pack),total=pack.lessons.length,started=pack.lessons.some(l=>stateOf(l.id)==='started'),[word,label]=packWords[pack.id]||[pack.title,pack.id.toUpperCase()];
  const state=done===total?'done':done||started?'active':'new',now=pack.id===current;
  // 시작 전 팩도 「0 / 3」 진행선으로(영문 대문자 꼬리표 「03 LESSONS」를 두지 않는다 — 종이 겉 11-23).
  const foot=state==='done'?`<span class="life-pack-done"><i class="w-led ok"></i>${t('life.allDone')}</span>`:meter(done,total);
  // 「지금 할 일」 포스터와 같은 팩은 사진을 두 번 쓰지 않고 「지금」 표시로 잇는다.
  return `<button class="life-pack-card" data-life-pack="${pack.id}" data-state="${state}" data-shape="${packShapes[index%packShapes.length]}"${now?' data-current="true"':''} aria-label="${escape(t(state==='done'?'life.packCard.done':'life.packCard',{title:packTitle(pack),subtitle:packSub(pack),done,total}))}">${now?`<span class="life-pack-now"><i class="w-led ok"></i>${t('life.currentPack')}</span>`:print(pack.id,'life-pack-print')}<span class="life-pack-copy"><small class="life-pack-label">${pad(index+1)}<span class="life-pack-en"> · ${label}</span></small><strong class="life-pack-word" lang="ko">${escape(word)}</strong><span class="life-pack-title">${escape(packTitle(pack))}</span></span><span class="life-pack-foot">${foot}</span></button>`;
 }
 // 「지금 할 일」: 하던 레슨 → 돌아온 복습 → 다음 레슨 순서. 코랄 포스터는 허브에 이것 하나.
 // 종이 겉의 포스터 머리: 영문 모노 라벨(밤 겉 그대로 둔다) 대신 화면 언어 한 줄.
 const kicker=()=>`<span class="life-poster-kicker">${t('life.upNext')}</span>`;
 // 새 길(Atlas 재설계 단계 4-3 — 단계4_계획 §20-8): 셸이 학습 화면의 today()를 넘기면 포스터는 홈의 단추가 지금 열 줄(selected)과 같은 활동이고
 // 홈의 그 줄과 같은 이유 문장을 단다. 레슨 줄은 레슨 포스터(팩 카드의 「지금」은 그 팩에 — 지금 규칙), 복습 줄은 복습 포스터, 그 밖(한글 먼저 ·
 // 짧은 연습)은 같은 꼴의 포스터이고 단추는 홈과 같은 길(data-life-next — education.next())로 연다. 줄이 없는 날은 지금 규칙이되 복습 수 포스터를
 // 세우지 않는다(엔진이 지금 낼 복습이 없다고 한 날 · 상한 날 — §20-3). 지금 판과 생활 단독은 today가 없어 지금 규칙 그대로다.
 let todayMark='';
 const dayNow=()=>{if(typeof today!=='function')return null;try{return today()||null;}catch{return null;}};
 const todaySign=day=>day?[day.state,day.capped?'capped':'',day.selectedKind||'',day.selected?.id||'',day.reason||'',(day.items||[]).map(row=>`${row.kind}:${row.activityId}`).join(',')].join('|'):'';
 const cappedOf=day=>day?.capped&&day.cappedText?day.cappedText:'';
 const whyLine=why=>why?`<span class="life-poster-why">${escape(why)}</span>`:'';
 function lessonPoster(lesson,started,why=''){
  const pack=packById(lesson.packId),packIndex=PACKS.indexOf(pack),index=Math.max(0,pack.lessons.findIndex(l=>l.id===lesson.id)),total=pack.lessons.length;
  return {kind:'lesson',packId:pack.id,html:`<section class="life-poster life-now" aria-label="${t('life.upNext')}">${print(pack.id)}<small class="life-poster-label">${started?'CONTINUE':'UP NEXT'} · PACK ${pad(packIndex+1)}</small>${kicker()}<strong class="life-poster-word" lang="ko">${escape(lesson.title)}</strong><span class="life-poster-sub">${escape(packTitle(pack))} · ${phaseName(lesson.type)}${whyLine(why)}</span>${meter(index,total,`${pad(index+1)} / ${pad(total)}`)}<button class="felt-button" data-life-lesson="${lesson.id}">${t(started?'life.continue':'life.start')} <span aria-hidden="true">→</span></button></section>`};
 }
 // 하던 복습 판(답하지 않은 문항이 남음)이 있는가. 판정을 확인하는 중에는 돌아온 수가 0이어도 하던 판은 이어 할 수 있다 — startReview가 하던 판을
 // 그대로 연다. 그때 허브 포스터는 「이어 하기」로 그 판을 열고(「0개가 돌아왔어요」로 막히지 않는다), 복습 화면에도 이어 하기 단추를 둔다(검수 s3d GD3).
 // 새 길 판정(dueState)이 있을 때만이다 — 꺼진 판의 복습 첫 화면과 허브는 라이브 그대로다(검수 -s3f1 F1).
 const resumableReview=()=>{try{const run=getProgress().exportSnapshot().activeReview;return !!run&&Array.isArray(run.ids)&&run.ids.some(id=>!run.answers?.[id]);}catch{return false;}};
 const resumePoster=(why='')=>({kind:'review',html:`<section class="life-poster life-now" aria-label="${t('life.upNext')}">${print('review')}<small class="life-poster-label">CONTINUE · REVIEW</small>${kicker()}<strong class="life-poster-word">${t('plan.resumeReview')}</strong><span class="life-poster-sub">${whyLine(why)}</span><button class="felt-button" data-life-review-start>${t('life.continue')} <span aria-hidden="true">→</span></button></section>`});
 const reviewPoster=(s,why='')=>!backCount(s)&&!!s.dueState&&resumableReview()?resumePoster(why):({kind:'review',html:`<section class="life-poster life-now" aria-label="${t('life.upNext')}">${print('review')}<small class="life-poster-label">REVIEW · ${pad(backCount(s))}</small>${kicker()}<strong class="life-poster-word">${t('life.backWord')}</strong><span class="life-poster-sub">${t('life.backSub',{n:backCount(s)})}${whyLine(why)}</span><button class="felt-button" data-life-review>${t('life.reviewNow')} <span aria-hidden="true">→</span></button></section>`});
 // 새 길의 그 밖의 줄(한글 먼저 · 짧은 연습): 이름은 홈과 같은 이름표(home.planLabel — 화면 언어), 이유와 걸리는 시간도 홈의 그 줄 그대로다.
 function todayPoster(row){
  const open=row.open,hangul=open.route==='game'&&open.gameId==='hangul';
  // 꼬리표는 그 줄의 일(모든 언어에서 영어 대문자 — UP NEXT · PACK과 같은 관례). 쓰기 · 말하기 줄을 READING으로 쓰지 않는다(검수 s3d GD4).
  const mode=hangul?'HANGUL':({listening:'LISTENING',writing:'WRITING',speaking:'SPEAKING'})[open.modality]||'READING';
  let name='';try{name=home.planLabel?.(open)||'';}catch{name='';}
  const minutes=Number.isFinite(row.minutes)?`<span class="life-poster-count">${escape(t('goal.minutes.n',{n:row.minutes}))}</span>`:'';
  return {kind:'today',html:`<section class="life-poster life-now" aria-label="${t('life.upNext')}">${print(hangul?'hangul':'goals')}<small class="life-poster-label">UP NEXT · ${mode}</small>${kicker()}<strong class="life-poster-word">${escape(name||open.label||row.title||'')}</strong><span class="life-poster-sub">${escape(row.why?.text||'')}</span>${minutes}<button class="felt-button" data-life-next>${t('life.start')} <span aria-hidden="true">→</span></button></section>`};
 }
 function rowPoster(s,day){
  const row=(day.items||[]).find(item=>item.kind===day.selectedKind&&item.open?.id===day.selected?.id);if(!row)return null;
  const why=row.why?.text||'';
  if(row.route==='lesson'){const lesson=lessonById(row.open.lessonId);return lesson?lessonPoster(lesson,!!row.open.resume||stateOf(lesson.id)==='started',why):null;}
  if(row.route==='review')return reviewPoster(s,why);
  return todayPoster(row);
 }
 function restPoster(s,day=null){
  const future=Number.isFinite(s.nextReviewAt)?whenOf(s,s.nextReviewAt):'',capped=cappedOf(day);
  // 새 길의 상한 날(§20-3): 다음 복습 때 대신 상한 문장이다.
  return {kind:'rest',html:`<section class="life-poster life-now" aria-label="${t('life.upNext')}">${print('complete')}<small class="life-poster-label">ALL PACKS · ${s.completed} / ${s.total}</small>${kicker()}<strong class="life-poster-word">${t('life.allPacksWord')}</strong><span class="life-poster-sub">${capped?escape(capped):future?t('life.nextReviewOpens',{date:escape(future)}):t('life.pickPackAgain')}</span><button class="felt-button" data-life-review>${t('life.reviewSchedule')} <span aria-hidden="true">→</span></button></section>`};
 }
 function nowPoster(s){
  const day=dayNow();todayMark=todaySign(day);
  const poster=day?rowPoster(s,day):null;if(poster)return poster;
  const lesson=s.nextLesson;
  if(lesson&&(s.resume||!s.dueCount||day))return lessonPoster(lesson,s.resume||stateOf(lesson.id)==='started');
  if(s.dueCount&&!day)return reviewPoster(s);
  return restPoster(s,day);
 }
 function reviewRow(s){
  const future=Number.isFinite(s.nextReviewAt)?whenOf(s,s.nextReviewAt):'',capped=cappedOf(dayNow()),count=s.dueCount&&!capped;
  // 새 길의 상한 날(§20-3): 수 대신 상한 문장이고 수 칩을 두지 않는다.
  return `<button class="life-row" data-life-review>${print('review','life-row-print')}<span class="life-row-copy"><strong>${t('life.review')}</strong><small>${capped?escape(capped):s.dueCount?t('life.reviewBack',{n:backCount(s)}):t('life.reviewNext',{date:escape(future)})}</small></span>${count?`<span class="life-row-state"><i class="w-led check"></i>${t('life.count',{n:backCount(s)})}</span>`:''}</button>`;
 }
 // 새 길(§20-8): 홈의 세 줄이 바뀌면(판이 자리를 잡음 · 새벽 4시 · 방금 놓친 것이 열림) 보고 있는 허브를 다시 그린다 — 학습 화면이 다시 계획한 뒤
 // 셸이 부른다. 지금 판에는 today가 없어 아무것도 하지 않는다.
 function syncToday(){if(ended||!shown||rendering||screenView!=='packs'||tutorBusy()||typeof today!=='function')return;if(todayMark!==todaySign(dayNow()))packs({again:true});}
 function packs({again=false}={}){if(!ensureReadable())return;place='life';context=null;const s=summary(),now=nowPoster(s),hasReviews=s.dueCount>0||Number.isFinite(s.nextReviewAt);
  const episodes=PACKS.filter(p=>p.lessons.some(l=>l.type==='story')).length;
  // 처음 쓰는 사람에게는 복습 줄·완료 표시처럼 아직 쓸모없는 것을 두지 않는다.
  const rows=[`<button class="life-row" data-life-stories>${print('stories','life-row-print')}<span class="life-row-copy"><strong>${t('life.stories')}</strong><small>${t('life.storiesCount',{n:episodes})}</small></span></button>`];
  // 새 길의 그 밖의 포스터(today — 한글 먼저 · 짧은 연습)일 때도 복습 줄을 둔다(복습으로 가는 길을 잃지 않게, §20-8).
  if((now.kind==='lesson'||now.kind==='today')&&hasReviews)rows.push(reviewRow(s));
  // 내 위치(10-19 결정): TOPIK I 항목 지도와 짧은 진단. 홈이 그 판을 연다(data-view). 다 마친 포스터가 채운 칸 판을 쓰면 나침반으로.
  rows.push(`<button class="life-row" data-view="position">${print(now.kind==='rest'?'goals':'complete','life-row-print')}<span class="life-row-copy"><strong>${t('position.title')}</strong><small>${t('position.row',{total:positionCount()})}</small></span></button>`);
  // 호스트가 더하는 줄(app-shell의 TOPIK II 쓰기 연습 등). 호스트가 없는 화면에는 없다 — 누를 곳이 없는 단추를 두지 않는다.
  if(typeof moreRows==='function'){const extra=moreRows(print);if(extra)rows.push(extra);}
  // 호스트가 생활 팩 위에 두는 줄(10-22 app-shell — TOPIK II를 목표로 저장한 학생의 쓰기 연습). 없으면 「지금 할 일」 바로 아래가 생활 팩이다.
  const lead=typeof leadRows==='function'?leadRows(print):'';
  reviewMark=reviewSign(s);paint(t('life.learn'),`<div class="life-hub life-heading" tabindex="-1">${now.html}${lead?`<section class="life-rows life-lead-rows" aria-label="${t('goal.reason.exam')}"><p class="life-section-label is-text">${t('goal.reason.exam')}</p>${lead}</section>`:''}<section class="life-pack-section" aria-label="${t('life.packsSection')}"><div class="life-section-head"><p class="life-section-label is-text">${t('life.packsSection')}</p><small class="life-library-note">${s.completed?t('life.lessonsDone',{done:s.completed,total:s.total}):t('life.packsAndLessons',{packs:PACKS.length,lessons:LESSONS.length})}</small></div><div class="life-pack-grid">${PACKS.map((p,i)=>packCard(p,i,now.kind==='lesson'?now.packId:null)).join('')}</div></section><section class="life-rows" aria-label="${t('life.more')}"><p class="life-section-label is-text">${t('life.more')}</p>${rows.join('')}</section></div>`,{screen:'packs',...(again?{keepScroll:true,focus:null,keepFocus:focusedKey()}:{})});}
 // 레슨 목록 줄: 번호 → 단계·제목·한 줄 설명 → 상태 LED. 시작 전 레슨은 상태 글 없이, 「지금」 줄만 코랄.
 function lessonRow(l,number,{nowId=null,className='',lead=null,kicker=phaseName(l.type),labels=[t('life.state.done'),t('life.state.doing'),'']}={}){
  const state=stateOf(l.id),now=l.id===nowId,text=state==='completed'?labels[0]:state==='started'?labels[1]:now?t('life.state.now'):labels[2];
  return `<button data-life-lesson="${l.id}" class="life-lesson-card ${className}" data-state="${state}"${now?' data-now':''}>${lead??`<span class="life-step-number">${pad(number)}</span>`}<span><small>${escape(kicker)}</small><strong lang="ko">${escape(l.title)}</strong><span>${escape(lessonGoal(l))}</span></span>${text?`<em>${escape(text)}</em>`:''}</button>`;
 }
 const nowIn=lessons=>(lessons.find(l=>stateOf(l.id)==='started')||lessons.find(l=>stateOf(l.id)!=='completed'))?.id||null;
 function cafeVisitCards(nowId=null){return CAFE_VISITS.map(visit=>{const state=stateOf(visit.id),now=visit.id===nowId,text=state==='completed'?t('life.state.done'):state==='started'?t('life.state.doing'):now?t('life.state.now'):'';return `<button data-life-lesson="${visit.id}" class="life-lesson-card cafe-visit-card" data-state="${state}"${now?' data-now':''}><span class="life-step-number">${pad(visit.number)}</span><span><small>${t('life.visitN',{n:visit.number})}</small><strong>${escape(visit.title)}</strong><span>${escape(visit.description)}</span></span>${text?`<em>${text}</em>`:''}</button>`;}).join('');}
 function stories(){if(!ensureReadable())return;place='life';context=null;
  const episodes=PACKS.map(p=>({pack:p,episode:p.lessons.find(l=>l.type==='story')})).filter(e=>e.episode);
  paint(t('life.stories'),`<div class="life-heading" tabindex="-1"><section class="life-poster life-stories-poster">${print('stories')}<small class="life-poster-label">STORIES · ${pad(episodes.length)}</small><strong class="life-poster-word">${t('life.stories')}</strong><span class="life-poster-sub">${t('life.storiesSub')}</span></section></div><section class="life-list" aria-label="${t('life.stories')}"><p class="life-section-label is-text">${t('life.stories')}</p><div class="life-lesson-list">${episodes.map(({pack,episode})=>lessonRow(episode,0,{className:'life-story-card',lead:print(pack.id,'life-row-print'),kicker:packTitle(pack),labels:[t('life.state.readAgain'),t('life.state.reading'),'']})).join('')}</div></section><section class="life-list" aria-label="${t('life.cafeVisits')}"><div class="life-section-head"><p class="life-section-label is-text">${t('life.cafeVisits')}</p><small class="life-library-note">${t('life.visitsCount',{n:CAFE_VISITS.length})}</small></div><div class="life-lesson-list">${cafeVisitCards()}</div></section>`);}
 function pack(id,{again=false}={}){if(!ensureReadable())return;const value=packById(id);if(!value)return;place=id==='cafe'?'cafe':'life';context=null;
  const p=getProgress(),s=summary(),hasReviews=s.dueCount>0||Number.isFinite(s.nextReviewAt)||s.dueState==='checking'&&Object.keys(p.exportSnapshot().reviews||{}).length>0,activeId=p.exportSnapshot().activeLessonId,nextVisit=CAFE_VISITS.find(v=>v.id===activeId)||CAFE_VISITS.find(v=>p.lessonState(v.id).status==='started')||CAFE_VISITS.find(v=>p.lessonState(v.id).status!=='completed')||CAFE_VISITS[0],visited=CAFE_VISITS.filter(v=>p.lessonState(v.id).status==='completed').length;
  const lessons=value.lessons.filter(l=>id!=='cafe'||!isCafeLesson(l.id)),index=PACKS.findIndex(p=>p.id===id),[word,label]=packWords[id]||[value.title,id.toUpperCase()],done=packDone(value);
  const cafe=id==='cafe'?`<section class="cafe-pack-preview"><img src="${asset('home/cafe-room-v1.webp')}" alt="${t('life.cafeAlt')}" width="1600" height="900"><div><small class="life-section-label is-text">${t('life.visitN',{n:nextVisit.number})}</small><h3>${escape(nextVisit.title)}</h3><p>${escape(nextVisit.description)}</p><button class="felt-button" data-life-lesson="${nextVisit.id}">${t(p.lessonState(nextVisit.id).status==='started'?'life.continue':nextVisit.number===1?'life.cafeEnter':'life.cafeNext')} <span aria-hidden="true">→</span></button></div></section><section class="life-list" aria-label="${t('life.cafeVisits')}"><div class="life-section-head"><p class="life-section-label is-text">${t('life.cafeVisits')}</p><small class="life-library-note">${visited?t('life.visited',{done:visited,total:CAFE_VISITS.length}):t('life.visitsCount',{n:CAFE_VISITS.length})}</small></div><div class="life-lesson-list cafe-visit-list">${cafeVisitCards(nextVisit.id)}</div></section>`:'';
  const heading=id==='cafe'?`<div class="life-heading life-pack-head" tabindex="-1"><div class="life-section-head"><p class="life-section-label is-text">${t('life.lessonsLabel')}</p><small class="life-library-note">${t('life.cafeBefore')}</small></div><p class="life-pack-description">${escape(packSub(value))}</p></div>`
   :`<div class="life-heading life-pack-head" tabindex="-1"><section class="life-poster life-pack-poster">${print(id)}<small class="life-poster-label">PACK ${pad(index+1)} · ${label}</small><strong class="life-poster-word" lang="ko" style="--len:${[...word].length}">${escape(word)}</strong><span class="life-poster-sub life-pack-description">${escape(packTitle(value))} · ${escape(packSub(value))}</span>${meter(done,value.lessons.length)}</section></div>`;
  const nowId=id==='cafe'?null:nowIn(lessons);
  reviewMark=reviewSign(s);paint(packTitle(value),`${cafe}${heading}<div class="life-lesson-list">${lessons.map((l,i)=>lessonRow(l,i+1,{nowId})).join('')}</div><div class="life-library-footer"><button class="quiet-button" data-life-packs>${t('life.toPacks')}</button>${hasReviews?`<button class="quiet-button" data-life-review>${t('life.seeReviews')}</button>`:''}</div>`,{screen:`pack:${id}`,...(again?{keepScroll:true,focus:null,keepFocus:focusedKey()}:{})});}
 function next(){if(!ensureReadable())return;if(onNext)return onNext();const s=summary();if(s.nextLesson)return start(s.nextLesson.id);if(s.dueCount)return review();packs();}
 function start(id){if(!ensureReadable())return;const lesson=lessonById(id);if(!lesson)return;place=lesson.packId==='cafe'?'cafe':'life';
  speech.stop();prepareLearning();
  const p=getProgress();p.summary(PACKS,LESSONS);const previous=p.lessonState(id),state=p.startLesson(lesson,{replay:previous.status==='completed'&&previous.cursor===previous.total});
  context={lessonId:id,phase:state.stage.phase,sceneIndex:state.stage.sceneIndex,questionIndex:state.cursor};reviewRun=null;lastFeedback=null;helped=state.stage.helped===true;helpBy=helped?(state.stage.helpSource==='setting'?'setting':'user'):null;
  cafeRun=null;cafeView='';
  if(isCafeLesson(id)){cafeRun=resumeCafe(state,id);if(!cafeRun.listen)cafeRun={...cafeRun,listen:{mode:preferences().audio!=='off'&&cafeRun.phase==='welcome'&&speech.available()?'listen':'read',heard:false,textShown:false}};if(preferences().audio==='off')cafeRun={...cafeRun,listen:{...cafeRun.listen,mode:'read'}};context.phase='cafe';if(cafeRun.phase==='complete')return finishCafe();persistCafe();return renderCafe();}
  if(state.cursor>=lesson.questions.length)return finish();
  if(state.cursor>0)context.phase='questions';
  renderLesson();
 }
 function cafeStage(value=cafeRun){return {phase:'questions',sceneIndex:value.step,questionIndex:value.step,helped,helpSource:helpBy||undefined,cafe:value};}
 function persistCafe(){getProgress().setStage(context.lessonId,cafeStage());}
 function renderCafe(){
  context.phase='cafe';context.questionIndex=cafeRun.step;
  const q=cafeQuestion(cafeRun.step,context.lessonId),first=q?getProgress().lessonState(context.lessonId).answers[q.id]:null;
  if(!first&&!helped&&preferences().support==='step'&&['choose','repair','response'].includes(cafeRun.phase)){
   helped=true;helpBy='setting';if(cafeRun.listen?.mode==='listen')cafeRun={...cafeRun,listen:{...cafeRun.listen,textShown:true}};persistCafe();
  }
  // 카페 장면 단계가 열렸다(장면 문항 — 근거 없이 보임 · 도움 · 소리만 남는다, life-items.mjs confounded).
  if(q&&!first&&['choose','repair','response'].includes(cafeRun.phase))trail.shown(currentSlot(),engineItem(lessonById(context.lessonId),q),{helped});
  // 같은 단계에서 낱말·자리·도움을 고를 때는 보던 자리를 지킨다.
  const view=`${context.lessonId}:${cafeRun.step}:${['welcome','break'].includes(cafeRun.phase)?cafeRun.phase:'talk'}`,keepScroll=view===cafeView;cafeView=view;
  paint(t('life.packTitle.cafe'),cafeMarkup(cafeRun,{photo,print,helped,firstAnswer:first,retryButton,lessonId:context.lessonId,speechAvailable:speech.available(),speechPhase:speech.metrics().phase}),{type:'life-cafe',focus:'.cafe-focus',eyebrow:'LIFE IN KOREA · CAFE',keepScroll});
 }
 function ensureHeard(){if(cafeRun.listen?.mode==='listen'&&!cafeRun.listen.heard&&!cafeRun.listen.textShown)throw Error('직원 말을 끝까지 듣거나 「글자로 보기」를 눌러 주세요.');}
 function cafeChoose(choiceId){
  ensureHeard();speech.stop();
  const id=context.lessonId,next=chooseCafe(cafeRun,choiceId,id),p=getProgress(),q=cafeQuestion(cafeRun.step,id),correct=choiceId===q.answerId,slot=currentSlot();
  if(!p.lessonState(id).answers[q.id]){const saved=p.recordAnswer({lessonId:id,questionId:q.id,choiceId,correct,helped,helpSource:helpBy||undefined,stage:cafeStage(next),input:cafeRun.listen});
   mirrorAnswer(slot,saved,saved?.answers?.[q.id],q.answerId);}
  else p.setStage(id,cafeStage(next));
  cafeRun=next;renderCafe();judge(correct);
 }
 function cafeSubmit(){
  ensureHeard();const id=context.lessonId,next=submitCafeOrder(cafeRun),p=getProgress(),q=cafeQuestion(0,id),slot=currentSlot();speech.stop();
  if(!p.lessonState(id).answers[q.id]){const saved=p.recordAnswer({lessonId:id,questionId:q.id,choiceId:next.choiceId,correct:next.choiceId===q.answerId,helped,helpSource:helpBy||undefined,order:cafeRun.order,input:cafeRun.listen,stage:cafeStage(next)});
   mirrorAnswer(slot,saved,saved?.answers?.[q.id],q.answerId);}
  else p.setStage(id,cafeStage(next));
  cafeRun=next;renderCafe();judge(next.choiceId===q.answerId);
 }
 // 직원 말 듣기: 보통 빠르기는 멈춤·이어 듣기, 「느리게」는 처음부터 0.75배로.
 async function cafeSpeech({slow=false}={}){
  if(!speech.available()&&!await speech.prepare())throw Error('직원 말 소리를 준비하지 못했어요. 다시 누르거나 「글자로 보기」를 눌러 주세요.');
  const state=speech.metrics();if(!slow&&state.phase==='playing'){speech.pause();return;}
  const id=context.lessonId,step=cafeRun.step,lineId=`${id}-${step+1}`,slot=currentSlot();
  // 거울: 재생 시작 · 끝까지 들음 · 실패(실제 재생기의 결과만). 「느리게」는 도움(다시 듣기)이다.
  if(slow)trail.help(slot,'replay');trail.delivery(slot,'pending');
  try{await speech.play(lineId,()=>{if(ended||!shown||context?.phase!=='cafe'||context.lessonId!==id||cafeRun.step!==step)return;trail.delivery(slot,'completed');try{cafeRun={...cafeRun,listen:{...cafeRun.listen,heard:true}};persistCafe();renderCafe();}catch{speech.stop();}},slow?{rate:.75,restart:true}:{});}
  catch(error){trail.delivery(slot,'failed');throw error;}
 }
 function cafeNext(){
  speech.stop();
  const next=advanceCafe(cafeRun,context.lessonId);helped=false;helpBy=null;
  getProgress().setStage(context.lessonId,cafeStage(next));cafeRun=next;
  if(next.phase==='complete')finishCafe();else renderCafe();
 }
 function finishCafe(){
  const p=getProgress();p.finishLesson(context.lessonId);context.phase='complete';context.questionIndex=3;
  const nextId=CAFE_LESSON_IDS.find(id=>p.lessonState(id).status!=='completed'),nextLesson=nextId?lessonById(nextId):packById('cafe').lessons.find(l=>p.lessonState(l.id).status!=='completed');
  cafeView='';
  paint('카페 방문 결과',cafeCompletionMarkup({photo,print,nextLesson,lessonId:context.lessonId,state:cafeRun,adaptive:!!onNext,answers:p.lessonState(context.lessonId).answers}),{type:'life-cafe-complete',focus:'.cafe-focus',eyebrow:'LIFE IN KOREA · CAFE'});
  celebrate();
  const ticket=generation;p.flush().catch(()=>{if(shown&&ticket===generation)home.toast('카페 기록을 저장하고 있어요. 화면의 진행은 그대로예요.');});
 }
 function persistStage(){const p=getProgress();if(context)p.setStage(context.lessonId,{phase:context.phase,sceneIndex:context.sceneIndex,questionIndex:context.questionIndex,helped,helpSource:helpBy||undefined});}
 // 집중 판 맨 위: 진행 막대(장면 + 문제를 한 줄로) · 팩과 단계 · 「2 / 9」.
 function lessonHeader(l){
  const pack=packById(l.packId),scenes=l.scenes.length,questions=l.questions.length,phase=context.phase;
  const done=phase==='story'?context.sceneIndex+1:phase==='questions'?scenes+Math.min(context.questionIndex+(lastFeedback?1:0),questions):0;
  const count=phase==='questions'?`${Math.min(context.questionIndex+1,questions)} / ${questions}`:phase==='story'?`${Math.min(context.sceneIndex+1,scenes)} / ${scenes}`:'';
  return `<div class="life-session-meta" data-life-session="${escape(getProgress().lessonState(l.id).attemptId)}" data-life-lesson-id="${l.id}" data-life-phase="${phase}" data-life-step="${context.questionIndex}">${scenes?storySteps({scenes,questions,phase,sceneIndex:context.sceneIndex,questionIndex:context.questionIndex,answered:!!lastFeedback}):progressLine(done,scenes+questions)}<span>${escape(packTitle(pack))}&nbsp;· ${phaseName(l.type)}</span><span>${count?`<b class="life-count">${count}</b>`:''}</span></div>`;
 }
 // 배울 말 한 줄의 뜻: 화면 언어가 한국어가 아니면 짧은 내 말 뜻(있을 때) → 쓰임(화면 언어), 한국어 화면이면 쓰임 한 줄.
 const learnKey=korean=>String(korean||'').replace(/[.!?。…]+$/,'').trim();
 const learnLines=(e,cls='life-learn')=>{const lang=currentLang(),gloss=lang==='ko'?'':CHOICE_GLOSS[e.korean]?.[lang]||'',use=lifeExpressionText(e,lang);return `${gloss?`<p class="${cls}-gloss" lang="${lang}">${escape(gloss)}</p>`:''}${use?`<p class="${cls}-use" lang="${lang}">${escape(use)}</p>`:''}`;};
 // 레슨 소개의 「이번에 배울 표현」: 머리는 화면 언어(영문 대문자 모노 꼬리표를 두지 않는다 — 종이 겉 11-23), 표현마다 한국어 · 내 말 뜻 · 쓰임.
 const expressionList=l=>`<section class="life-expression-list" aria-label="${t('life.expressionsNow')}"><p class="life-section-label is-text">${t('life.expressionsNow')}</p>${l.expressions.map((e,i)=>`<article><span class="life-expression-index" aria-hidden="true">${pad(i+1)}</span><div><strong lang="ko">${escape(e.korean)}</strong>${learnLines(e,'life-expression')}</div></article>`).join('')}</section>`;
 // 이야기 장면의 「배울 말」 판: 이 대사에 나온 레슨 표현(누를 수 있는 배울 말 data-life-mark)을 나온 차례로 한 줄씩. 대사가 다 나타난 뒤 연다(showLearn).
 function learnBox(l,lineHtml){
  const order=[];for(const m of String(lineHtml).matchAll(/data-life-mark="(\d+)"/g)){const i=Number(m[1]);if(l.expressions[i]&&!order.includes(i))order.push(i);}
  if(!order.length)return '';
  return `<section class="life-learn" hidden aria-label="${t('life.expressionsNow')}"><p class="life-learn-head">${t('life.expressionsNow')}</p>${order.map(i=>{const e=l.expressions[i];return `<div class="life-learn-row" data-learn-row="${i}"><strong class="life-learn-phrase" lang="ko"><span>${escape(learnKey(e.korean))}</span></strong>${learnLines(e)}</div>`;}).join('')}</section>`;
 }
 // 대사가 다 나타나면(life-story onLine) 배울 말 판을 연다. 움직임이 켜져 있으면 대사 속 배울 말이 판의 제 줄로 날아와 앉으며 붉은 흙빛에서 먹색이 되고,
 // 뜻과 쓰임은 앉은 뒤에 뜬다. 말이 나는 동안 「다음」은 물러나 있다(무엇을 배우는지 보는 틈). 움직임 줄이기면 판만 바로 연다.
 function showLearn({line,animate}={}){
  // 닫는 중(dispose가 shown을 먼저 내린다)에 멈춘 타자는 판을 열지 않는다 — 닫히는 판 위로 말이 날지 않게.
  if(rendering||!shown||context?.phase!=='story')return;
  const box=content.querySelector('.life-learn');if(!box||!box.hidden)return;
  const rows=[...box.querySelectorAll('[data-learn-row]')];
  if(!animate||!line||!rows.length||!motionOn()||home.state?.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches||typeof box.animate!=='function'){box.hidden=false;return;}
  // 뜻 · 쓰임은 판이 보이기 전에 숨겨 둔다(먼저 보였다가 사라지는 깜빡임 없이 말이 앉은 뒤에 한 번 뜬다).
  for(const row of rows)row.classList.add('is-waiting');
  box.hidden=false;
  const ticket=++flight,next=content.querySelector('[data-life-scene-next]');
  keepLearnInView(box,line);
  next?.classList.add('is-holding');next?.setAttribute('aria-disabled','true');
  const release=()=>{if(ticket===flight){next?.classList.remove('is-holding');next?.removeAttribute('aria-disabled');}},safety=setTimeout(release,2400);
  let left=rows.length;
  box.animate([{backgroundColor:'rgba(0,0,0,0)'},{}],{duration:520,easing:'ease-out',fill:'backwards'});
  box.querySelector('.life-learn-head')?.animate([{opacity:0},{opacity:0,offset:.62},{opacity:1}],{duration:1000,easing:'ease-out',fill:'backwards'});
  rows.forEach((row,n)=>{flyPhrase([...line.querySelectorAll(`mark[data-life-mark="${row.dataset.learnRow}"]`)],row.querySelector('.life-learn-phrase>span'),n*90,ticket,()=>{row.classList.remove('is-waiting');if(!--left){clearTimeout(safety);release();}});});
 }
 // 판이 아래 단추 띠에 가리면, 대사가 머리 밑으로 들어가지 않는 만큼만 내용을 내린다.
 function keepLearnInView(box,line){
  const actions=content.querySelector('.life-actions');if(!actions)return;
  const need=box.getBoundingClientRect().bottom+8-actions.getBoundingClientRect().top;if(need<=0)return;
  const meta=content.querySelector('.life-session-meta'),room=line.getBoundingClientRect().top-(meta||content).getBoundingClientRect().bottom-12;
  content.scrollTop+=Math.max(0,Math.min(need,room));
 }
 // 배울 말 하나가 대사 속 자리에서 판의 제 줄로 옮겨 앉는다(한 번, 0.62초). 그동안 대사 속 같은 말은 잠깐 옅어져 두 겹으로 보이지 않는다.
 // 판(#world-panel)이 맨 위 층(dialog)이고 자리 기준이라 유령 글자는 판 안에 판 기준 좌표로 둔다.
 function flyPhrase(src,target,delay,ticket,onLand){
  if(!src.length||!target||typeof target.animate!=='function'){onLand();return;}
  const a=src[0].getClientRects()[0]||src[0].getBoundingClientRect(),b=target.getClientRects()[0]||target.getBoundingClientRect(),host=panel.getBoundingClientRect();
  const fa=parseFloat(getComputedStyle(src[0]).fontSize)||28,fb=parseFloat(getComputedStyle(target).fontSize)||24;
  const ghost=document.createElement('span');ghost.className='life-ghost';ghost.setAttribute('aria-hidden','true');ghost.textContent=target.textContent;
  ghost.style.cssText=`left:${a.left-host.left}px;top:${a.top-host.top}px;font-size:${fa}px;line-height:${a.height}px`;
  target.style.opacity='0';panel.append(ghost);
  for(const mark of src)mark.animate([{opacity:1},{opacity:.5,offset:.16},{opacity:.5,offset:.55},{opacity:1}],{duration:900,delay,easing:'ease-in-out'});
  const dx=b.left-a.left,dy=b.top-a.top,sc=fb/fa,at=k=>1-(1-sc)*k;
  const run=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:0},{transform:`translate(${dx*.04}px,${dy*.16}px) scale(${at(.15)})`,opacity:0,offset:.14},{transform:`translate(${dx*.1}px,${dy*.36}px) scale(${at(.35)})`,opacity:1,offset:.3},{transform:`translate(${dx*.3}px,${dy*.78}px) scale(${at(.7)})`,opacity:1,offset:.55},{transform:`translate(${dx}px,${dy}px) scale(${sc})`,opacity:1}],{duration:620,delay:delay+130,easing:'cubic-bezier(.35,0,.25,1)',fill:'both'});
  const from=getComputedStyle(ghost).color,to=getComputedStyle(target).color;
  ghost.animate([{color:from},{color:from,offset:.62},{color:to}],{duration:620,delay:delay+130,fill:'both'});
  run.finished.catch(()=>{}).then(()=>{target.style.opacity='';ghost.remove();if(ticket===flight&&shown)play('tap');onLand();});
 }
 // 결과 한 장에 들어가는 「배운 표현」: 표현 + 작은 뜻.
 // 돌아올 · 돌아온 표현 목록의 머리는 화면 언어다. 한글은 모노 라벨로 쓰지 않는다(life-ui.css .is-text, 11-09).
 const listHead=()=>currentLang()==='ko'?' is-text':'';
 const learnedList=(expressions,label='LEARNED',kind='',foot='')=>`<section class="life-result-learned" aria-label="${t('life.expressionsLearned')}"><p class="life-section-label${kind}">${label}</p><ul>${expressions.map(e=>`<li><strong lang="ko">${escape(e.korean)}</strong>${e.note?`<small>${e.tone?`<i class="w-led ${e.tone}" aria-hidden="true"></i>`:''}${escape(e.note)}</small>`:''}</li>`).join('')}</ul>${foot?`<p class="life-review-foot">${escape(foot)}</p>`:''}</section>`;
 // 결과의 큰 한 줄: 마지막 낱말과 「끝!」은 한 줄에 붙여 둔다(줄바꿈이 「세 / 마디」처럼 끊기지 않게).
 const doneWord=title=>{const words=String(title).split(' '),tail=words.pop();return `${escape(words.join(' '))}${words.length?' ':''}<span class="life-nowrap">${escape(tail)}, 끝!</span>`;};
 function renderLesson(){
  if(!context)return;const l=lessonById(context.lessonId);if(!l)return;const header=lessonHeader(l);
  if(context.phase==='intro'){
   paint(l.title,`${header}<div class="life-intro"><div class="life-heading life-intro-head" tabindex="-1">${print(l.packId,'life-intro-print')}<div><p class="life-section-label">${phaseLabels[l.type]}</p><p class="life-goal">${escape(lessonGoal(l))}</p></div></div>${expressionList(l)}</div><div class="life-actions"><button class="felt-button" data-life-begin>${t(l.type==='story'?'life.readStory':'life.start')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-pause>${t('life.later')}</button></div>`,{type:'life-lesson'});return;
  }
  if(context.phase==='story'){
   const scene=l.scenes[context.sceneIndex];if(!scene){context.phase='questions';persistStage();renderLesson();return;}
   // 사람 이야기 팩(life-content.mjs PEOPLE_STORY)은 세 사람이 함께 있는 사진 한 장을 두고, 말풍선 꼬리가 말하는 사람을 가리킨다.
   const people=peopleStory(l.packId),person=people?LIFE_PEOPLE[scene.speaker]:null,friend=people?null:friends[scene.speaker],who=friend||person;
   const speaker=who?scene.speaker:'narrator',last=context.sceneIndex+1===l.scenes.length,at=people?.at?.[speaker];
   // 이야기 장소에서 세 친구를 함께 구운 사진. 말하는 친구가 바뀌면 같은 장면의 그 순간 사진으로 바꾼다. 대사는 흰 말풍선. 저절로 넘어가지 않는다.
   if(!people&&hasStoryPhoto(l.packId))for(const one of ['narrator','mongle','kkamong','marine']){const img=new Image();img.src=asset(storyPhotoFile(l.packId,one));}
   const photo=Boolean(people)||hasStoryPhoto(l.packId),signs=photo&&!people?storySigns(l.packId):[];
   // 같은 레슨의 앞 장면 사진(말하는 친구가 바뀌면 0.18초 겹쳐 바꾼다)
   const previousSrc=content.querySelector('.life-session-meta')?.dataset.lifeLessonId===l.id?content.querySelector('.life-story-photo>img')?.src||null:null;
   // 종이 겉: 말하는 사람은 인물 색 네모 + 이름(.life-speaker), 대사는 사진 아래 큰 글(말풍선 카드 없음), 배울 말은 대사가 끝난 뒤 아래 판으로 옮겨 앉는다.
   // 목소리(녹음 + 낱말 시각)가 생기면 .life-speaker 줄 오른쪽에 「다시 듣기」를 두고, 타자 대신 목소리가 지나간 낱말을 채운 뒤 onLine을 부른다(life-story.mjs).
   const line=storyLineMarkup(scene.text,l.expressions);
   paint(l.title,`${header}<div class="life-story-stage" data-speaker="${speaker}">${photo?`<figure class="life-story-photo"><img src="${asset(people?people.file:storyPhotoFile(l.packId,speaker))}" alt="${people?`${person&&speaker!=='me'?`${person.name} 차례 · `:''}${people.alt}`:`${friend?`${friend.name} 차례 · `:''}몽글·까몽·마린이 함께 있는 이야기 장면${signs.length?` · ${escape(signs.map(s=>s.text).join(', '))}`:''}`}" width="768" height="512" decoding="async">${signs.map(s=>`<button type="button" class="life-sign" data-sound="none" data-kind="${s.kind}" data-life-sign="${s.voice}" aria-label="${t('life.signListen',{text:escape(s.text)})}" style="--x:${s.box[0]}%;--y:${s.box[1]}%;--w:${s.box[2]-s.box[0]}%;--h:${s.box[3]-s.box[1]}%">${escape(s.text)}</button>`).join('')}</figure>`:`<div class="life-cast">${Object.keys(friends).map(f=>`<div class="${f===scene.speaker?'is-speaking':''}">${cut(f)}<small>${friends[f].name}</small></div>`).join('')}</div>`}<div class="life-dialogue life-heading" tabindex="-1" data-speaker="${speaker}"${at!=null?` data-at style="--life-at:${at}%"`:''}><small class="life-speaker" data-who="${speaker}">${who?who.name:t('life.narration')}</small><p>${line}</p></div>${learnBox(l,line)}</div>${restLine(`story:${l.id}`)}<div class="life-actions"><button class="felt-button" data-life-scene-next data-sound="none">${t(last?'life.toQuestions':'life.next')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-pause>${t('life.later')}</button></div>`,{type:'life-story',tutorSlot:photo?'.life-story-photo':null});story.enter({who:speaker,previousSrc,first:context.sceneIndex===0,signs});return;
  }
  renderQuestion();
 }
 function renderQuestion(){
  const l=lessonById(context.lessonId),q=l.questions[context.questionIndex];if(!q)return finish();
  const previous=getProgress().lessonState(l.id).answers[q.id];
  if(previous&&!lastFeedback)lastFeedback={correct:previous.correct,choiceId:previous.choiceId,question:q,helped:previous.helped,helpBy:previous.helped?(previous.helpSource==='setting'?'setting':'user'):null};
  // 「한 단계씩 도움받기」: 새 레슨 문제는 도움을 먼저 펼친다. 이 도움은 출처(setting)와 함께 남고 복습 간격은 되돌리지 않는다.
  if(!lastFeedback&&!helped&&preferences().support==='step'){helped=true;helpBy='setting';persistStage();}
  // 거울: 답하지 않은 문항이 보였다(도움이 이미 펼쳐져 있으면 — 설정 · 새로고침 뒤 이어 하기 — 그 도움도).
  if(!previous)trail.shown(currentSlot(),engineItem(l,q),{helped});
  paint(l.title,`${lessonHeader(l)}${questionMarkup(q,lastFeedback,{lesson:l,packId:l.packId,rest:restLine(`question:${l.id}`)})}`,{type:'life-question',focus:'.life-question-title'});
  if(lastFeedback)revealFeedback();
 }
 // 문제: 장면(팩 사진 + 상황) → 묻는 말 → 큰 선택지(56px+, 고르면 흰 바탕). 판정은 아래 흰 알약 위에 붙는 어두운 띠 하나.
 function questionMarkup(q,feedback,{lesson=null,packId=null,origin='',rest=''}={}){
  const lang=currentLang(),noteOf=c=>feedback&&c.id!==q.answerId?lifeChoiceNote(q,c.id,lang):null;
  const choiceButtons=q.choices.map(c=>{const chosen=feedback&&c.id===feedback.choiceId,note=noteOf(c);
   return `<button class="life-choice ${chosen?'is-chosen':''} ${feedback&&c.id===q.answerId?'is-correct':''}" data-life-choice="${c.id}" ${feedback?'disabled':''}><span class="life-choice-copy"><span lang="ko">${escape(c.text)}</span>${note?`<span class="life-choice-note" lang="${lang}" ${chosen?'':'hidden'}>${escape(note)}</span>`:''}</span></button>`;}).join('');
  const chosenNote=feedback&&!feedback.correct?noteOf(q.choices.find(c=>c.id===feedback.choiceId)||{}):null,others=feedback?.correct&&hasString('life.otherNotes')&&q.choices.some(c=>noteOf(c));
  // 해설 속 ‘한국어’ · «한국어»는 답 낱말: 굵게, 밝은 글씨로 세운다(밑줄은 긋지 않는다 — DESIGN 머리 11-23).
  const why=text=>escape(text).replace(/‘([^’]+)’/g,'‘<b class="life-quote">$1</b>’').replace(/«([^»]+)»/g,'«<b class="life-quote">$1</b>»');
  // 「뜻 보기」(10-19 1판): 답한 뒤에만, 눌러서 보기마다의 뜻을 화면 언어로 연다. 한국어 화면과 1판 밖 문제에는 없다.
  const meanings=feedback?lifeChoiceMeanings(q,currentLang()):null;
  const meaningBox=meanings?`<details class="life-meanings"><summary>${t('life.meanings')}</summary><ul aria-label="${t('life.meaningsLabel')}">${meanings.map(row=>`<li data-choice="${row.id}"><span lang="ko">${escape(row.text)}</span><small>${escape(row.meaning)}</small></li>`).join('')}</ul></details>`:'';
  // guided: 설정이 펼쳐 둔 도움과 함께 맞힘 — 기록은 「도움」이지만 다음 복습은 평소대로 하루 뒤라 「조금 뒤」라고 하지 않는다.
  const result=!feedback?'':!feedback.correct?'retry':!feedback.helped?'ok':feedback.helpBy==='setting'?'guided':'assisted';
  const band=feedback?`<div class="life-feedback" role="status" data-result="${result}"><strong>${t(result==='ok'?'life.feedback.ok':result==='guided'?'life.feedback.guided':result==='assisted'?'life.feedback.assisted':'life.feedback.retry')}</strong>${chosenNote?`<span class="life-sr">${escape(chosenNote)}</span>`:''}<details class="life-explanation" ${result==='ok'&&preferences().explanation==='brief'?'':'open'}><summary>${t('life.why')}</summary><p>${why(qText(q,'explanation'))}</p></details>${others?`<button class="quiet-button life-other-notes" data-life-notes>${t('life.otherNotes')}</button>`:''}${result!=='ok'?`<div class="life-feedback-foot"><small>${t(result==='guided'?'life.guidedNext':'life.comesBack')}</small>${retryButton(q)}</div>`:''}</div>`:'';
  const scene=packId?`<div class="life-scene">${print(packId,'life-scene-print')}<p class="life-context">${escape(qText(q,'context')||lesson?.title||'')}</p></div>`:'';
  return `<div class="life-question-layout"><section class="life-question-copy">${scene}<div class="life-question-title" tabindex="-1">${origin?`<small>${escape(origin)}</small>`:''}<h3>${escape(qText(q,'prompt'))}</h3></div><button class="quiet-button life-help" data-life-help aria-expanded="${helped}" ${feedback?'disabled':''}>${t('life.help')}</button><p class="life-hint" ${helped?'':'hidden'}>${escape(qText(q,'explanation'))}</p>${rest}</section><section class="life-answer-area" aria-label="${t('life.chooseAnswer')}"><div class="life-choices">${choiceButtons}</div>${meaningBox}</section></div><div class="life-actions">${band}<button class="felt-button" data-life-question-next ${feedback?'':'disabled'}>${t(feedback?'life.next':'life.pickAnswer')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-pause>${t('life.later')}</button></div>`;
 }
 function choose(choiceId){if(lastFeedback)return;
  const p=getProgress(),l=lessonById(context.lessonId),q=l.questions[context.questionIndex],slot=currentSlot();
  const correct=choiceId===q.answerId,saved=p.recordAnswer({lessonId:l.id,questionId:q.id,choiceId,correct,helped,helpSource:helpBy||undefined});
  // 거울: 제품이 새 첫 답으로 저장했을 때만, 저장된 답 그대로(도움 여부는 제품 기록 — 진도 단계에 남은 도움까지 — 를 따른다).
  mirrorAnswer(slot,saved,saved?.answers?.[q.id],q.answerId);
  lastFeedback={question:q,choiceId,correct,helped,helpBy};justChose=true;renderQuestion();judge(correct);
 }
 // 다음 레슨으로 가는 조용한 링크(맞춤 추천이 있으면 그쪽).
 const nextLink=nextLesson=>`<button class="quiet-button" ${onNext?'data-life-next':nextLesson?`data-life-lesson="${nextLesson.id}"`:'data-life-packs'}>${t(onNext?'life.nextPractice':nextLesson?'life.nextLesson':'life.seePacks')}</button>`;
 // 결과는 다음 일정과 같은 갈래로 나눈다: 혼자 맞힘 · 설정이 펼친 도움과 함께 맞힘(하루 뒤 평소 복습) · 다시 볼 것(틀렸거나 직접 도움을 연 것 — 새 장면 복습).
 function resultGroups(l,answers){
  const rows=l.questions.flatMap(q=>{const a=answers[q.id];return a?[{q,a,expression:expressionOf(l,q)}]:[];});
  return {alone:rows.filter(r=>r.a.correct&&!r.a.helped),guided:rows.filter(r=>r.a.correct&&r.a.helped&&r.a.helpSource==='setting'),again:rows.filter(r=>!r.a.correct||r.a.helped&&r.a.helpSource!=='setting')};
 }
 const resultList=(rows,{group,label,count,note=()=>''})=>`<section class="${group==='again'?'life-result-again':'life-result-learned'}" data-group="${group}" aria-label="${escape(count)}"><p class="life-section-label">${label}</p><p class="life-result-count">${escape(count)}</p><ul>${rows.map(r=>`<li><strong lang="ko">${escape(r.expression.korean)}</strong>${note(r)?`<small>${escape(note(r))}</small>`:''}</li>`).join('')}</ul></section>`;
 function finish(){
  const p=getProgress(),l=lessonById(context.lessonId);p.finishLesson(l.id);const s=summary(),done=p.lessonState(l.id);
  context.phase='complete';
  const pack=packById(l.packId),packState=s.packs.find(x=>x.id===pack.id),complete=packState.completed===packState.total,[word]=packWords[pack.id]||[pack.title];
  const {alone,guided,again}=resultGroups(l,done.answers);
  const lists=[alone.length?resultList(alone,{group:'alone',label:'ON YOUR OWN',count:t('life.result.alone',{n:alone.length})}):'',
   guided.length?resultList(guided,{group:'guided',label:'WITH HELP',count:t('life.result.guided',{n:guided.length}),note:()=>t('life.result.guidedNote')}):'',
   again.length?resultList(again,{group:'again',label:'AGAIN',count:t('life.result.again',{n:again.length}),note:r=>t(r.a.correct?'life.result.helpedOpen':'life.result.otherChoice')}):''].join('');
  // 다시 볼 것이 있으면 조용한 링크는 다음 연습 대신 이 레슨에서 놓친 표현의 새 장면 복습으로 간다.
  const quiet=again.length?`<button class="quiet-button" data-life-review-lesson="${escape(l.id)}" data-life-review-ids="${escape(again.map(r=>r.q.review.id).join(','))}">${t('life.result.againButton')}</button>`:nextLink(s.nextLesson);
  // 결과 한 장: 큰 한 줄 + 이 레슨의 사진 → 혼자 맞힘 / 다시 볼 것 → 얻은 것 → 흰 알약 하나(우리 동네로) + 조용한 링크.
  const packName=currentLang()==='ko'?word:t(`life.pack.${pack.id}`);
  paint(t('life.resultTitle'),`<div class="life-complete life-result life-heading" tabindex="-1"><section class="life-poster life-complete-poster">${print(l.packId)}<small class="life-poster-label">RESULT · ${phaseLabels[l.type]}</small><strong class="life-poster-word" lang="ko">${doneWord(l.title)}</strong><span class="life-poster-sub">${escape(packTitle(pack))} · ${phaseName(l.type)}</span></section>${lists}<section class="life-result-got"><p class="life-section-label">GOT</p><div><i class="w-led ${complete?'ok':'info'}"></i><strong>${complete?t('life.packStamp',{pack:escape(packName)}):t('life.packProgress',{pack:escape(packName),done:packState.completed,total:packState.total})}</strong><small>${t(complete?'life.packFinished':'life.packFill')}</small></div></section></div><div class="life-actions"><button class="felt-button" data-life-home>${t('life.toTown')} <span aria-hidden="true">→</span></button>${quiet}</div>`,{type:'life-complete'});
  celebrate();
  const ticket=generation;p.flush().catch(()=>{if(shown&&ticket===generation)home.toast(t('life.savingProgress'));});
 }
 // 돌아온 표현마다 「언제 · 어디서」 배웠는지 붙인다(정본 대사를 더하지 않고 화면 글로만).
 function reviewOrigin(record,snapshot=getProgress().exportSnapshot()){
  const at=snapshot.lessons[record.lessonId]?.answers?.[record.questionId]?.at??record.lastAt;
  return [ago(at),placeAt(record.packId)].filter(Boolean).join(' · ');
 }
 // again: 판정이 바뀌어 열린 화면을 다시 그린다(자리 · 초점은 그대로).
 function review({again=false}={}){if(!ensureReadable())return;place='life';context=null;lastFeedback=null;helped=false;helpBy=null;reviewRun=null;const s=summary();reviewMark=reviewSign(s);const future=Number.isFinite(s.nextReviewAt)?whenOf(s,s.nextReviewAt):'',snapshot=getProgress().exportSnapshot(),checking=s.dueState==='checking',resume=!s.dueCount&&!!s.dueState&&resumableReview();
  const items=reviewRowsByExpression(s.dueReviews.map(r=>{const l=lessonById(r.lessonId),q=l?.questions.find(x=>x.id===r.questionId);return {korean:expressionOf(l,q).korean,origin:reviewOrigin(r,snapshot)};}));
  const backList=reviewListShape(items);
  // 아직 열린 복습이 없으면 곧 돌아올 표현과 그때를 보인다 — 포스터 한 장만 남은 빈 화면이 「잊을 때쯤 다시」를 가렸다(11-08 프론트 검수).
  // 같은 표현이 레슨 · 이야기에서 따로 잡혀도 한 번만(가장 이른 때), 여섯 개까지.
  const upcoming=[];
  // 새 길: 엔진이 낸 「다음 돌아올 때」의 단위마다 복습 하나(lifeDue upcoming) — 날까지만. 확인 중에는 목록을 그리지 않는다.
  if(!s.dueCount&&s.dueState==='engine'){
   const metKorean=new Set();
   for(const row of s.dueUpcoming||[]){
    const r=snapshot.reviews?.[row.id],l=lessonById(r?.lessonId),q=l?.questions.find(x=>x.id===r.questionId),korean=q?expressionOf(l,q).korean:'';
    if(!korean||metKorean.has(korean))continue;
    metKorean.add(korean);upcoming.push({korean,when:dayOnly(row.at)});
    if(upcoming.length>=6)break;
   }
  }
  else if(!s.dueCount&&!s.dueState){
   const metKorean=new Set();
   for(const r of Object.values(snapshot.reviews||{}).filter(r=>Number.isFinite(r?.dueAt)&&r.dueAt>Date.now()).sort((a,b)=>a.dueAt-b.dueAt||String(a.id).localeCompare(String(b.id)))){
    const l=lessonById(r.lessonId),q=l?.questions.find(x=>x.id===r.questionId),korean=q?expressionOf(l,q).korean:'';
    if(!korean||metKorean.has(korean))continue;
    metKorean.add(korean);upcoming.push({korean,when:dayLabel(r.dueAt)});
    if(upcoming.length>=6)break;
   }
  }
  paint(t('life.reviewTitle'),`<div class="life-review-summary life-heading" tabindex="-1"><section class="life-poster life-review-poster">${print('review')}<small class="life-poster-label">REVIEW${s.dueCount?` · ${pad(backCount(s))}`:''}</small><h3 class="life-poster-word">${s.dueCount?t('life.reviewWordCount',{n:backCount(s)}):t(future||checking?'life.reviewWordNext':'life.reviewWordNone')}</h3><p class="life-poster-sub">${s.dueCount?s.dueCount>s.dueReviews.length?t('life.reviewSubFirst',{n:s.dueReviews.length}):t('life.reviewSubScenes',{n:s.dueCount}):checking?t('life.reviewChecking'):future?t('life.reviewSubOpens',{date:escape(future)}):t('life.reviewSubNone')}</p></section>${items.length?`<section class="life-review-list" aria-label="${t('life.backWord')}"><p class="life-section-label${listHead()}">${t(s.dueCount>s.dueReviews.length?'life.reviewFirstList':'life.backWord')}</p>${backList.origin?`<p class="life-review-origin">${escape(backList.origin)}</p>`:''}<ul>${backList.rows.map(i=>{const note=[i.origin,i.scenes>1?t('life.reviewScenes',{n:i.scenes}):''].filter(Boolean).join(' · ');return `<li><strong lang="ko">${escape(i.korean)}</strong>${note?`<small>${escape(note)}</small>`:''}</li>`;}).join('')}</ul></section>`:''}${upcoming.length?`<section class="life-review-list" data-upcoming aria-label="${t('life.comingBack')}"><p class="life-section-label${listHead()}">${t('life.comingBack')}</p><ul>${upcoming.map(i=>`<li><strong lang="ko">${escape(i.korean)}</strong><small>${escape(i.when)}</small></li>`).join('')}</ul></section>`:''}${restLine('review')}</div><div class="life-actions">${s.dueCount||resume?`<button class="felt-button" data-life-review-start>${t(resume?'life.continue':'life.reviewStart')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-next>${t('life.doNextLesson')}</button>`:`<button class="felt-button" data-life-next>${t('life.doNextLesson')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-home>${t('life.toTown')}</button>`}</div>`,{type:'life-review',tutorPhase:s.dueCount?'reviewDue':checking?null:future?'reviewNext':'reviewEmpty',screen:'review',...(again?{keepScroll:true,focus:null,keepFocus:focusedKey()}:{})});
 }
 // 새 길: 그 복습의 생활 단위가 하루 안에 다시 돌아오는가(엔진의 다음 돌아올 때 — 모르면 아니다, §19-1 ④ M4). 지금 판은 늘 아니다(글 그대로).
 const backSoon=id=>{if(!nextPath)return false;let at=null;try{at=nextPath.nextAt?.(id)??null;}catch{at=null;}return Number.isFinite(at)&&at<=Date.now()+86400000;};
 // soon: 레슨 결과의 「새 장면으로 다시 보기」 — 방금 놓친 표현은 1분 안에 돌아오므로 그 1분을 기다리지 않는다.
 function reviewStart(lessonId=null,requestedIds=null,{soon=false}={}){prepareLearning();const p=getProgress(),ids=Array.isArray(requestedIds)&&requestedIds.length?requestedIds:null;reviewRun=p.startReview(ids?Math.min(6,ids.length):6,ids?.[0]||null,ids,{soon:soon&&!!ids});if(!reviewRun)return review();for(const id of reviewRun.ids)if(exposedTransfers.has(id)&&!reviewRun.answers[id])p.markReviewHelp(id,{seenAt:exposedTransfers.get(id)});lastFeedback=null;helped=false;helpBy=null;renderReview();}
 function renderReview(){
  const run=getProgress().exportSnapshot().activeReview;if(!run)return review();reviewRun=run;
  const index=run.ids.findIndex(id=>!run.answers[id]);
  if(index<0){
   summary();const snapshot=getProgress().exportSnapshot(),items=reviewRowsByExpression(run.ids.map(id=>{const r=snapshot.reviews[id],l=lessonById(r?.lessonId),q=l?.questions.find(x=>x.id===r.questionId),a=run.answers[id],alone=!!(a&&a.correct&&!a.helped);return {korean:expressionOf(l,q).korean,soon:!alone,again:alone&&backSoon(id)};})).map(i=>({korean:i.korean,note:t(i.soon?'life.reviewSoon':i.again?'life.reviewAgainSoon':'life.reviewRemembered'),tone:i.soon||i.again?'check':'ok'})).sort((a,b)=>(a.tone==='ok'?0:1)-(b.tone==='ok'?0:1));
   paint(t('life.reviewResultTitle'),`<div class="life-complete life-result life-heading" tabindex="-1"><section class="life-poster life-complete-poster">${print('review')}<small class="life-poster-label">RESULT · REVIEW</small><strong class="life-poster-word">${t('life.reviewDoneWord')}</strong><h3 class="life-poster-sub">${t('life.reviewMet',{n:items.length||run.ids.length})}</h3></section>${learnedList(items,t('life.reviewedList'),listHead(),items.some(i=>i.tone==='ok')?t('life.reviewSpacing'):'')}</div><div class="life-actions"><button class="felt-button" data-life-home>${t('life.toTown')} <span aria-hidden="true">→</span></button><button class="quiet-button" data-life-next>${t('life.nextLesson')}</button></div>`,{type:'life-review-complete',tutorPhase:'complete'});
   celebrate();return;
  }
  const id=run.ids[index],record=getProgress().exportSnapshot().reviews[id],l=lessonById(record.lessonId),original=l.questions.find(q=>q.id===record.questionId),q=original.review;if(!lastFeedback){
   // 새 길: 앞선 때의 도움 표시는 지금 도움이 아니다 — 보이기 전에 그 표시를 걷고, 표시가 있었는데 지금 도움이 아니면 두 기록부의 앞 칸(그 도움이 붙은
   // 제시)을 놓아 새로 보인다(문서를 연 채 날을 넘겨 이은 판은 같은 run.id라 칸을 다시 써 Atlas에 어제 해설이 붙은 답으로 남았다 — 다시 검수 GA3).
   // 놓기는 걷기 쓰기의 성공이 아니라 「표시 있음 · 지금 도움 아님」으로 가른다 — 걷기가 저장 충돌로 던져도 놓는다(설계 확인 고2). 같은 날이면
   // 그대로이고, 판정이 없으면(지금 판 · 라이브) 표시가 곧 도움이라 놓지 않는다. 지키는 것은 「답이 붙는 제시의 도움 = 제품 helped」다(옛 Trail의
   // assisted는 문항 · 계열의 이력이라 이 잣대가 아니다 — 설계 확인 고1).
   const marked=run.pendingHelp?.[id]===true;try{getProgress().dropStaleHelp(id);}catch{/* 걷기가 던져도 아래가 칸을 놓는다 */}
   // ③ 공개 직후 캐시에 남은 옛 진도 모듈에는 reviewHelped가 없다 — 그때는 옛 뜻(표시가 곧 도움)으로 읽는다.
   const prog=getProgress();helped=typeof prog.reviewHelped==='function'?prog.reviewHelped(id):marked;helpBy=helped?'user':null;if(marked&&!helped)releaseReview(reviewSlot(run.id,id));
   // 지금 도움인 표시면 해설이 펼쳐 보인다 — 그 본 때를 진도에 알린다(표시의 때 = 마지막으로 본 때: 단추를 다시 누르지 않고 다시 열어 본 해설도 —
   // 10:00 해설을 23:55에 다시 열어 보고 00:03에 답하면 도움 받은 답, 설계 검토 D1). 지금 판 · 라이브의 때 없는 표시면 쓰지 않는다.
   if(helped)try{getProgress().markReviewHelp(id);}catch{/* 표시는 그대로 — 답이 그 도움을 싣는다 */}}
  context={lessonId:l.id,phase:'review',questionIndex:index,reviewId:id,reviewQuestion:q};
  // 거울: 답하지 않은 새 상황 복습이 보였다(미리 본 도움이 있으면 그 도움도).
  if(!lastFeedback)trail.shown(reviewSlot(run.id,id),engineItem(l,original,true),{helped});
  // 복습은 「한 단계씩」이어도 먼저 혼자 골라 볼 기회를 준다(도움 단추는 그대로). 직접 연 도움만 간격을 되돌린다.
  paint(t('life.reviewTitle'),`<div class="life-session-meta" data-life-review-id="${escape(id)}" data-life-phase="review" data-life-step="${index}">${progressLine(index+(lastFeedback?1:0),run.ids.length)}<span>${t('life.reviewHeader',{pack:escape(packTitle(packById(record.packId)))})}</span><span><b class="life-count">${index+1} / ${run.ids.length}</b></span></div>${questionMarkup(q,lastFeedback,{packId:record.packId,origin:t('life.reviewOrigin',{origin:reviewOrigin(record)}),rest:restLine(`review:${id}`)})}`,{type:'life-question',focus:'.life-question-title'});
  if(lastFeedback)revealFeedback();
 }
 function chooseReview(id){if(lastFeedback)return;const q=context.reviewQuestion,p=getProgress(),correct=id===q.answerId,slot=reviewSlot(reviewRun.id,context.reviewId);const saved=p.answerReview({id:context.reviewId,runId:reviewRun.id,correct,helped}),stored=p.exportSnapshot().activeReview.answers[context.reviewId];helped=stored.helped;helpBy=helped?'user':null;lastFeedback={question:q,choiceId:id,correct,helped,helpBy};
  mirrorAnswer(slot,saved,{...stored,choiceId:id},q.answerId);
  // Keep this question on screen for feedback before moving the review cursor.
  const record=p.exportSnapshot().reviews[context.reviewId],html=questionMarkup(q,lastFeedback,{packId:record?.packId,origin:record?t('life.reviewOrigin',{origin:reviewOrigin(record)}):'',rest:restLine(`review:${context.reviewId}`)});
  paint(t('life.reviewTitle'),`<div class="life-session-meta" data-life-review-id="${context.reviewId}" data-life-phase="review" data-life-step="${context.questionIndex}">${progressLine(context.questionIndex+1,reviewRun.ids.length)}<span>${t('life.reviewHeader',{pack:escape(record?packTitle(packById(record.packId)):t('life.everydayKorean'))})}</span><span><b class="life-count">${context.questionIndex+1} / ${reviewRun.ids.length}</b></span></div>${html}`,{type:'life-question',focus:'.life-question-title'});
  revealFeedback();judge(correct);
 }
 // 이야기 넘기기: 다음 단추·사진 누르기·밀기·←/→가 모두 여기로 온다. 첫 장면에서 이전은 알림만.
 function turnScene(delta){
  if(context?.phase!=='story')return;
  // 배울 말이 나는 동안(「다음」 is-holding)은 앞으로 넘기지 않는다 — 단추 · → 키 · 사진 누르기 · 밀기가 모두 여기로 온다(11-24 공개 후보 검수). 뒤로는 연다.
  if(delta>0&&content.querySelector('[data-life-scene-next].is-holding'))return;const l=lessonById(context.lessonId),target=context.sceneIndex+delta;
  if(target<0){play('tap');home.toast(t('life.firstScene'));return;}
  play('page');haptic('tap');
  context.sceneIndex=target;if(target>=l.scenes.length)context.phase='questions';persistStage();renderLesson();
 }
 function pause(){if(context?.phase==='cafe')persistCafe();else if(context&&['intro','story','questions'].includes(context.phase))persistStage();home.closePanel();updateHome();home.toast(t('life.saved'));}
 const handlers={
  packs,stories,review,next,home:()=>{home.closePanel();home.goTown?.();updateHome();},pack:el=>pack(el.dataset.lifePack),lesson:el=>start(el.dataset.lifeLesson),
  begin:()=>{context.phase='story';context.sceneIndex=0;persistStage();renderLesson();},
  'scene-next':()=>turnScene(1),
  choice:el=>context.phase==='review'?chooseReview(el.dataset.lifeChoice):choose(el.dataset.lifeChoice),
  notes:el=>revealOtherNotes(content,el,{open:n=>{n.hidden=false;drawer(n,{delay:0});}}),
  'question-next':()=>{if(context.phase==='review'){lastFeedback=null;helped=false;helpBy=null;renderReview();}else{context.questionIndex++;lastFeedback=null;helped=false;helpBy=null;persistStage();renderLesson();}},
  'review-start':()=>reviewStart(),'review-lesson':el=>reviewStart(el.dataset.lifeReviewLesson,(el.dataset.lifeReviewIds||'').split(',').filter(Boolean),{soon:true}),pause,
  'cafe-choice':el=>cafeChoose(el.dataset.lifeCafeChoice),'cafe-next':cafeNext,
  'cafe-word':el=>{const field=el.dataset.lifeCafeWord,value=field==='count'?Number(el.dataset.cafeValue):el.dataset.cafeValue;cafeRun=updateCafeOrder(cafeRun,field,value);persistCafe();renderCafe();play('select');content.querySelector(`[data-life-cafe-word="${field}"][data-cafe-value="${value}"]`)?.focus({preventScroll:true});},
  'cafe-submit':cafeSubmit,'cafe-speech':()=>{void cafeSpeech().catch(error=>home.toast(error.message));},'cafe-slow':()=>{void cafeSpeech({slow:true}).catch(error=>home.toast(error.message));},
  'cafe-mode':el=>{if(cafeRun.phase!=='welcome')return;cafeRun={...cafeRun,listen:{mode:el.dataset.lifeCafeMode,heard:false,textShown:false}};persistCafe();renderCafe();play('select');},
  'cafe-transcript':()=>{cafeRun={...cafeRun,listen:{...cafeRun.listen,textShown:true}};helped=true;helpBy='user';persistCafe();trail.help(currentSlot(),'text');renderCafe();content.querySelector('.cafe-staff>p')?.focus({preventScroll:true});},
  'cafe-seat':el=>{const next=chooseCafeSeat(cafeRun,el.dataset.lifeCafeSeat,context.lessonId);getProgress().setStage(context.lessonId,cafeStage(next));cafeRun=next;renderCafe();play('select');},
  'cafe-help':()=>{helped=true;helpBy='user';persistCafe();trail.help(currentSlot(),'hint');renderCafe();content.querySelector('[data-life-cafe-help]')?.focus({preventScroll:true});},
  help:tutorHint,'tutor-retry':el=>companion?.openPractice(el.dataset.lifeTutorRetry),
  // 이야기 사진 속 이름표·안내판을 누르면 그 낱말을 한 번 읽어 준다
  sign:el=>{const name=el.dataset.lifeSign;if(!/^[a-z-]+$/.test(name||''))return;play('sign');haptic('tap');signClip?.pause();const clip=new Audio(asset('story-voice/'+name+'.mp3'));signClip=clip;clip.play().catch(()=>{if(signClip===clip)signClip=null;});}
 };
 function click(event){const button=event.target.closest('button');if(!button||!panel.open||!shown)return;
  const entry=Object.entries(handlers).find(([key])=>button.hasAttribute('data-life-'+key));if(!entry)return;
  event.preventDefault();event.stopPropagation();try{entry[1](button);}catch(error){home.toast(error.message||t('life.restart'));}
 }
 document.addEventListener('click',click);
 timer=setInterval(updateHome,15000);updateHome();
 // 첫 실행 「한글을 읽을 수 있어요?」의 답: 이 진도 기록(계정이면 계정, 손님이면 이 기기)에 읽고 쓴다.
 function hangulReading(){try{return getProgress().hangulReading();}catch{return null;}}
 async function setHangulReading(answer,options){if(ended)throw Error('로그인한 계정이 바뀌어 저장하지 못했어요. 다시 시도해 주세요.');const p=getProgress(),result=p.setHangulReading(answer,options);updateHome();await p.flush();return result;}
 return {packs,syncToday,stories,review,reviewStart,next,pack,start,cafe:()=>pack('cafe'),summary,refresh:updateHome,hangulReading,setHangulReading,metrics:()=>({shown,lessonId:context?.lessonId||null,phase:context?.phase||null,step:context?.questionIndex??null,cafe:isCafeLesson(context?.lessonId)?cafeRun:null,speech:speech.metrics(),tutor:companion?.metrics()||null,owner:getProgress().owner,progress:getProgress().exportSnapshot(),trail:trail.metrics()}),dispose(){ended=true;trail.dispose();speech.dispose();story.dispose();clearInterval(timer);document.removeEventListener('click',click);document.removeEventListener('visibilitychange',sitting);if(shown)home.closePanel();}};
}
