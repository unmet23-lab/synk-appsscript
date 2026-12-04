// 도서관의 「4급 문형 연습」과 「4급 지키기」 — 앞은 순수 로직, 뒤는 화면(mountTopik4 · mountKeep4 · mountMock).
// 문항은 data/topik4-bank.json(tools/build-school-topik4.mjs가 만든다). 새 선택기나 복습 간격을 만들지 않는다:
// 여기서는 학생이 고른 문형을 풀고, 틀리면 같은 문형의 다른 문항과 그 문형을 말하게 될 꿈 장면을 보여 줄 뿐이다.
import {dayKey} from './school-people-lines.mjs';

const t=(ko,en,mn)=>Object.freeze({ko,en,mn});
export const BANK_URL='data/topik4-bank.json';
export const SOURCE_TEXT=t('문형: 국립국어원 「국제 통용 한국어 표준 교육과정 적용 연구(4단계)」(2017) · 공공누리 제1유형. 문제 유형: 국립국제교육원 TOPIK 시험 안내. 문제는 직접 만들었고 실제 기출이 아니에요.',
 'Grammar: National Institute of Korean Language, 「국제 통용 한국어 표준 교육과정 적용 연구(4단계)」 (2017), KOGL Type 1. Question types: NIIED TOPIK test guide. The questions are our own, not past papers.',
 'Дүрэм: Солонгосын үндэсний хэлний хүрээлэн, 「국제 통용 한국어 표준 교육과정 적용 연구(4단계)」 (2017), KOGL 1-р төрөл. Асуултын хэлбэр: NIIED-ийн TOPIK шалгалтын заавар. Асуултуудыг бид өөрсдөө бэлтгэсэн, бодит шалгалтынх биш.');
export const CATEGORIES=Object.freeze([
 {id:'조사',count:13,name:t('조사','Particles','Туслах үг')},{id:'연결어미',count:17,name:t('연결어미','Connecting endings','Холбох нөхцөл')},
 {id:'종결어미',count:11,name:t('종결어미','Sentence endings','Төгсгөх нөхцөл')},{id:'표현',count:26,name:t('표현','Expressions','Хэллэг')},
]);
export const STATUSES=Object.freeze([
 {id:'unseen',name:t('아직 안 봄','Not seen yet','Үзээгүй')},{id:'again',name:t('한 번 더 볼 것','One more look','Дахин үзэх')},{id:'solo',name:t('혼자 풂','Solved on my own','Өөрөө бодсон')},
]);

// ── 순수 로직 ──
/** 답 기록 한 줄: {itemId, choice, at, aided, day}. aided = 해설이나 장면을 먼저 보고 낸 답. 화면이 host로 넘기고 host가 간직한다. */
export function cleanAnswers(rows,bank){
 const known=new Map(bank.items.map(item=>[item.id,item]));
 return (Array.isArray(rows)?rows:[]).filter(row=>row&&known.has(row.itemId)&&Number.isInteger(row.choice)&&row.choice>=0&&row.choice<known.get(row.itemId).choices.length&&Number.isFinite(row.at))
  .map(row=>({itemId:row.itemId,choice:row.choice,at:row.at,aided:row.aided===true,day:/^\d{4}-\d{2}-\d{2}$/.test(row.day||'')?row.day:dayKey(row.at,0)})).sort((a,b)=>a.at-b.at);
}
/** 그 답을 혼자 낸 것으로 셀 수 있나: 도움 없이 냈고, 같은 날 같은 문항을 이미 푼 것이 아니다(해설을 본 뒤다). */
export function countsAlone(answers,row){
 return !row.aided&&!answers.some(prior=>prior!==row&&prior.itemId===row.itemId&&prior.day===row.day&&prior.at<row.at);
}
export function formStatus(form,answers,bank){
 const items=new Map(bank.items.filter(item=>form.itemIds.includes(item.id)).map(item=>[item.id,item]));
 const mine=answers.filter(row=>items.has(row.itemId));
 if(!mine.length)return 'unseen';
 const alone=mine.filter(row=>countsAlone(answers,row)),last=alone.at(-1);
 return last&&last.choice===items.get(last.itemId).answer?'solo':'again';
}
export function bankSummary(bank,answers){
 const out={total:bank.forms.length,unseen:0,again:0,solo:0};
 for(const form of bank.forms)out[formStatus(form,answers,bank)]++;
 return out;
}
/** filter: {category, status, section, dream} — 비우면 전부 */
export function filterForms(bank,answers,{category='',status='',section='',dream=false}={}){
 const has=new Set(bank.items.filter(item=>item.section===section).map(item=>item.grammarId));
 return bank.forms.filter(form=>(!category||form.category===category)&&(!status||formStatus(form,answers,bank)===status)&&(!dream||!!form.dream)
  &&(!section||has.has(form.id)));
}
/** 문형을 열었을 때 낼 문항: 아직 안 본 것 → 본 지 오래된 것. avoid는 방금 푼 문항, section은 고른 영역(그 영역 문항이 있으면 그 안에서). */
export function pickItem(form,answers,bank,{avoid=null,section=''}={}){
 const lastAt=id=>Math.max(0,...answers.filter(row=>row.itemId===id).map(row=>row.at));
 const inSection=section?form.itemIds.filter(id=>bank.items.find(item=>item.id===id)?.section===section):[],mine=inSection.length?inSection:form.itemIds;
 const ids=mine.filter(id=>id!==avoid),order=[...(ids.length?ids:mine)].sort((a,b)=>lastAt(a)-lastAt(b)||form.itemIds.indexOf(a)-form.itemIds.indexOf(b));
 return bank.items.find(item=>item.id===order[0])||null;
}
/** 다음 문형: 고른 거르기 안에서만 차례로 돈다(혼자 푼 것은 뒤로). 그 안에 다른 문형이 없으면 null. */
export function nextFormIn(bank,answers,filter,formId){
 const shown=new Set(filterForms(bank,answers,filter).map(form=>form.id)),at=bank.forms.findIndex(form=>form.id===formId);
 // 방금 풀어서 거르기에서 빠진 문형이어도 그 자리 다음부터 잇는다.
 const order=[...bank.forms.slice(at+1),...bank.forms.slice(0,Math.max(at,0))].filter(form=>form.id!==formId&&shown.has(form.id));
 return order.find(form=>formStatus(form,answers,bank)!=='solo')||order[0]||null;
}
/** 틀린 뒤: 같은 문형의 다른 문항과, 있으면 그 문형을 말하게 될 시즌 1 꿈 장면. 장면을 먼저 본 답은 혼자 푼 것으로 세지 않는다. */
export function nextAfterWrong(bank,itemId,{dream='idol'}={}){
 const item=bank.items.find(row=>row.id===itemId),form=item&&bank.forms.find(row=>row.id===item.grammarId);
 if(!form)return null;
 return {formId:form.id,itemId:form.itemIds.find(id=>id!==itemId)||null,scene:dreamScene(bank,form,dream)};
}
export function dreamScene(bank,form,dream='idol'){
 if(!form?.dream)return null;
 const scene=bank.scenes.find(row=>row.id===form.dream.scene),side=dream==='actor'?'actor':'idol';
 return scene?{id:scene.id,episode:scene.episode,title:scene.title,context:scene[side],line:form.dream[side]}:null;
}
/** 시험처럼 풀기: 날마다 다른 열 문항(같은 날은 같은 판). 점수 · 급수로 바꾸지 않는다. */
export function mockSet(bank,seed,count=10){
 let h=2166136261;for(const ch of String(seed)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
 const next=()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return (h>>>0)/4294967296;};
 const pool=[...bank.items],out=[],forms=new Set();
 while(out.length<count&&pool.length){const item=pool.splice(Math.floor(next()*pool.length),1)[0];if(!forms.has(item.grammarId)){forms.add(item.grammarId);out.push(item);}}
 return out;
}

/**
 * 이 세션에서 도움을 본 문형. 틀려서 해설을 봤거나 꿈 장면을 본 문형은 그날 다시 열어도 「도움 보고 푼 답」이다.
 * 날이 바뀌면 새로 푼다. 화면을 닫았다 열어도 이어지게 화면(ctx.aided)이 간직한다.
 */
export function createAided(){
 const seen=new Set();
 return {mark(formId,day){seen.add(`${day}:${formId}`);},has:(formId,day)=>seen.has(`${day}:${formId}`)};
}
/** 답 여럿을 차례로 남긴다. 하나라도 못 남겼으면 false(끝까지 시도한다). */
export async function recordInOrder(rows,record){
 let ok=true;
 for(const row of rows){let saved;try{saved=await record(row);}catch{saved=false;}if(saved===false)ok=false;}
 return ok;
}

// ── 4급 지키기 ── 성적은 발표일부터 2년 동안 유효하다(마지막 날은 2년 뒤 같은 날의 하루 앞). 발표일 한 줄에서 만료일 · 권하는 때 · 지금 구간을 센다.
const parse=key=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(key||'');if(!m)return null;const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3]));return d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===m[2]-1&&d.getUTCDate()===+m[3]?d:null;};
const iso=date=>date.toISOString().slice(0,10);
const shiftMonths=(date,months)=>{const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+months+1,0)).getUTCDate();return new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+months,Math.min(date.getUTCDate(),last)));};
const shiftDays=(date,days)=>new Date(date.getTime()+days*86400000);
// 2년 뒤 같은 날이 없으면(2월 29일 발표) 그달 마지막 날까지 유효하다.
const lastValidDay=from=>{const same=shiftMonths(from,24);return same.getUTCDate()===from.getUTCDate()?shiftDays(same,-1):same;};
export const KEEP_PHASES=Object.freeze({
 usual:{name:t('평소','Everyday','Энгийн үе'),when:t('만료 여섯 달 전까지','Until six months before it expires','Дуусахаас зургаан сарын өмнө хүртэл'),amount:t('하루 10분','10 minutes a day','Өдөрт 10 минут'),
  todo:t('잊을 때가 된 문형과 낱말만 짧게 다시 봐요.','Short looks at the grammar and words you’re about to forget.','Мартаж болзошгүй дүрэм, үгээ товч давтана.')},
 check:{name:t('점검','Check-up','Шалгах үе'),when:t('만료 여섯 달 전부터','From six months before it expires','Дуусахаас зургаан сарын өмнөөс'),amount:t('한 달에 한 번 35분','35 minutes, once a month','Сард нэг удаа 35 минут'),
  todo:t('처음 보는 문제로 듣기 15개, 읽기 15개, 쓰기 한 문제를 풀어요.','Solve 15 listening, 15 reading and one writing question you haven’t seen.','Үзээгүй асуултаар сонсгол 15, уншлага 15, бичих 1 бодно.')},
 prepare:{name:t('시험 준비','Test prep','Шалгалтын бэлтгэл'),when:t('시험 8주 전부터','From 8 weeks before the test','Шалгалтаас 8 долоо хоногийн өмнөөс'),amount:t('한 주에 60~90분','60–90 minutes a week','Долоо хоногт 60–90 минут'),
  todo:t('한 번 더 볼 문형을 채우고, 53번과 54번을 한 주에 한 편씩 써요.','Work through the grammar to look at again, and write one answer a week for 53 or 54.','Дахин үзэх дүрмээ нөхөж, 53, 54-ийг долоо хоногт нэг бичнэ.')},
 expired:{name:t('기간이 끝남','Expired','Хугацаа дууссан'),when:t('발표일부터 2년이 지남','More than two years since the result','Дүн гарснаас хойш 2 жил өнгөрсөн'),amount:t('다음 시험을 정해요','Choose your next test','Дараагийн шалгалтаа сонгоно'),
  todo:t('TOPIK 누리집에서 다음 시험 날짜를 보고, 8주 전부터 준비해요.','Check the next test date on the TOPIK site and start 8 weeks ahead.','TOPIK сайтаас дараагийн шалгалтын өдрийг харж, 8 долоо хоногийн өмнөөс бэлдэнэ.')},
});
/** 날짜 칸의 지금 값: 비었나 · 아직 덜 적었나 · 저장해도 되나. 덜 적은 연도(0002년 …)는 저장하지 않는다. */
export function keepInput(value,today,{partial=false}={}){
 if(partial)return 'partial';
 if(!value)return 'empty';
 if(value<KEEP_MIN)return 'partial';
 const k=computeKeepLevel4(value,today);
 return k.ok?'ok':k.error;
}
export const KEEP_MIN='2010-01-01';
/** announcedDate · today: 'YYYY-MM-DD'. 예상 급수나 합격 가능성은 계산하지 않는다. */
export function computeKeepLevel4(announcedDate,today){
 const from=parse(announcedDate),now=parse(today);
 if(!from||!now)return {ok:false,error:'date'};
 if(from>now)return {ok:false,error:'future'};
 const expires=lastValidDay(from),exam=shiftMonths(expires,-2),register=shiftMonths(exam,-2),prepare=shiftDays(exam,-56),check=shiftMonths(expires,-6);
 const daysLeft=Math.round((expires-now)/86400000);
 const phase=daysLeft<0?'expired':now>=prepare?'prepare':now>=check?'check':'usual';
 return {ok:true,announced:iso(from),expires:iso(expires),daysLeft,recommendedExam:iso(exam),registerBy:iso(register),prepareFrom:iso(prepare),checkFrom:iso(check),phase,
  // 권하는 시험 때나 접수 때가 이미 지났으면 화면이 「가장 가까운 시험」으로 말을 바꾼다.
  examPassed:now>exam,registerPassed:now>register};
}
export function keepDate(key,lang='ko'){
 const d=parse(key);if(!d)return '';
 const y=d.getUTCFullYear(),m=d.getUTCMonth()+1,day=d.getUTCDate();
 return lang==='en'?`${day} ${['January','February','March','April','May','June','July','August','September','October','November','December'][m-1]} ${y}`:lang==='mn'?`${y} оны ${m}-р сарын ${day}`:`${y}년 ${m}월 ${day}일`;
}

// ── 화면 글 ──
export const UI=Object.freeze({
 title:t('4급 문형 연습','Level 4 grammar','4-р түвшний дүрэм'),sub:t('국립국어원 등급 목록의 4급 문형 67개','The 67 level 4 patterns on the National Institute of Korean Language list','Үндэсний хэлний хүрээлэнгийн жагсаалтын 4-р түвшний 67 дүрэм'),
 keep:t('4급 지키기','Keep level 4','4-р түвшнээ хадгалах'),all:t('전체','All','Бүгд'),anyStatus:t('모든 상태','Any status','Бүх төлөв'),inDream:t('꿈 장면','Dream scenes','Мөрөөдлийн хэсэг'),
 axisKind:t('분류','Type','Төрөл'),axisStatus:t('상태','Status','Төлөв'),axisSection:t('영역','Section','Хэсэг'),
 listening:t('듣기 문제','Listening','Сонсгол'),reading:t('읽기 문제','Reading','Уншлага'),anySection:t('읽기 · 듣기','Reading · listening','Уншлага · сонсгол'),
 start:label=>t(`‘${label}’ 이어서 풀기`,`Continue with ‘${label}’`,`«${label}» үргэлжлүүлэх`),startFirst:label=>t(`‘${label}’부터 풀기`,`Start with ‘${label}’`,`«${label}»-ээс эхлэх`),empty:t('여기에 맞는 문형이 없어요.','No patterns here.','Тохирох дүрэм алга.'),showAll:t('전체 보기','Show all','Бүгдийг харах'),
 back:t('문형 목록','Pattern list','Дүрмийн жагсаалт'),play:t('대화 듣기','Play the dialogue','Яриа сонсох'),script:t('글로 보기','Read it instead','Бичвэрээр харах'),
 right:t('맞았어요','That’s right','Зөв'),wrong:t('이게 아니에요','Not this one','Энэ биш'),answer:t('정답','Answer','Зөв хариулт'),mine:t('내가 고른 것','My choice','Миний сонголт'),
 again:t('같은 문형, 다른 문제','Same pattern, another question','Ижил дүрэм, өөр асуулт'),scene:t('이 문형을 말하는 장면','The scene where you say this','Энэ дүрмийг хэлдэг хэсэг'),
 sceneNote:t('장면을 보고 푼 답은 혼자 푼 것으로 세지 않아요.','Answers after seeing the scene don’t count as solved on your own.','Хэсгийг үзсэний дараах хариулт өөрөө бодсонд тооцогдохгүй.'),
 next:t('다음 문형','Next pattern','Дараагийн дүрэм'),more:t('한 문제 더','One more question','Дахин нэг асуулт'),notes:t('보기마다 왜 그런지','About each choice','Сонголт бүрийн тайлбар'),
 sceneAt:episode=>t(`${episode}화에서 만나는 장면`,`A scene from episode ${episode}`,`${episode}-р ангийн хэсэг`),youSay:t('내가 할 말','What you’ll say','Миний хэлэх үг'),
 announced:t('성적 발표일','Result date','Дүн гарсан өдөр'),announcedHelp:t('성적표에 적힌 발표일을 적어 주세요. 증명서 파일은 받지 않아요.','Enter the result date on your certificate. We don’t ask for the file.','Гэрчилгээн дээрх дүн гарсан өдрөө бичнэ үү. Файл авахгүй.'),
 expires:t('쓸 수 있는 마지막 날','Valid until','Хүчинтэй хугацаа'),left:t('남은 날','Days left','Үлдсэн хоног'),exam:t('시험을 다시 보기 좋은 때','A good time to retake it','Дахин өгөхөд тохиромжтой үе'),register:t('접수 챙길 때','Watch for registration','Бүртгэлээ анхаарах үе'),
 now:t('지금은','Right now','Одоо'),days:n=>t(`${n}일`,`${n} days`,`${n} хоног`),around:d=>({ko:`${d.ko} 무렵`,en:`Around ${d.en}`,mn:`${d.mn} орчим`}),
 passed:t('이때가 지났어요. 가장 가까운 시험을 TOPIK 누리집에서 확인해요.','This has passed. Check the TOPIK site for the nearest test.','Энэ үе өнгөрсөн. Хамгийн ойрын шалгалтыг TOPIK сайтаас шалгаарай.'),
 badDate:t('날짜를 다시 적어 주세요.','Please check the date.','Өдрөө дахин бичнэ үү.'),futureDate:t('아직 오지 않은 날이에요. 발표된 날짜를 적어 주세요.','That date hasn’t come yet. Enter the date the result came out.','Ирээгүй өдөр байна. Дүн гарсан өдрийг бичнэ үү.'),
 keepWhy:t('TOPIK 성적은 발표일부터 2년 동안 쓸 수 있어요. 언제 다시 준비하면 좋은지 알려 드려요.','TOPIK results are valid for two years from the result date. Here’s when to start preparing again.','TOPIK-ийн дүн гарсан өдрөөс хойш 2 жил хүчинтэй. Хэзээ дахин бэлдэхийг хэлж өгье.'),
 keepSource:t('시험 날짜와 접수 기간은 해마다 달라요. 국립국제교육원 TOPIK 누리집(topik.go.kr)에서 확인해 주세요.','Test and registration dates change every year. Check NIIED’s TOPIK site (topik.go.kr).','Шалгалт, бүртгэлийн өдөр жил бүр өөр. NIIED-ийн TOPIK сайтаас (topik.go.kr) шалгаарай.'),
 save:t('저장','Save','Хадгалах'),saved:t('적어 뒀어요.','Saved.','Хадгаллаа.'),clear:t('날짜 지우기','Clear the date','Өдрийг арилгах'),cleared:t('지웠어요.','Cleared.','Арилгалаа.'),needDate:t('날짜를 먼저 적어 주세요.','Please enter a date first.','Эхлээд өдрөө бичнэ үү.'),toPractice:t('문형 풀러 가기','Practise patterns','Дүрэм бодох'),noSave:t('저장하지 못했어요. 이 화면에서는 계속 할 수 있어요.','Couldn’t save. You can keep going here.','Хадгалж чадсангүй. Энд үргэлжлүүлж болно.'),
 mock:t('시험처럼 풀기','Timed practice','Шалгалт шиг бодох'),mockLead:t('열 문제, 15분. 점수는 안 매겨요.','Ten questions, 15 minutes. No scores.','Арван асуулт, 15 минут. Оноо тавихгүй.'),mockGo:t('시작하기','Start','Эхлэх'),mockNext:t('다음 문제','Next','Дараагийн'),mockEnd:t('다 풀었어요','Finish','Дууслаа'),
 mockDone:t('풀이를 하나씩 볼 수 있어요.','You can look at each answer.','Хариулт бүрийг харж болно.'),mockAgain:t('다시 보면 좋은 문형','Patterns to look at again','Дахин үзвэл зүгээр дүрэм'),mockQuestion:t('질문','Question','Асуулт'),mockSkip:t('고르지 않음','Not answered','Сонгоогүй'),timeUp:t('시간이 됐어요.','Time’s up.','Хугацаа дууслаа.'),
 number:n=>t(`${n}번`,`No. ${n}`,`№ ${n}`),audioFail:t('소리를 틀지 못했어요. 글로 볼 수 있어요.','Couldn’t play the sound. You can read it.','Дуу тоглуулж чадсангүй. Бичвэрээр харж болно.'),
});
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let bankPromise=null;
export function loadBank(url=BANK_URL){
 bankPromise||=fetch(url).then(response=>{if(!response.ok)throw new Error(`bank ${response.status}`);return response.json();}).catch(error=>{bankPromise=null;throw error;});
 return bankPromise;
}
const CHECK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const ARROW='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
// 지문: 빈칸 자리와 「 」 안의 물은 말을 또렷하게
const passageHtml=text=>esc(text).replace(/\(\s{2,}\)/g,'<span class="gap" role="img" aria-label="빈칸"></span>').replace(/「([^」]+)」/g,'<em class="asked">$1</em>');

/**
 * 문형 연습 화면. box 안에 그리고 {destroy, back}를 돌려준다.
 * ctx: {bank, lang, dream, answers(), record(row) → Promise<boolean>, now(), today(), section, formId, aided(createAided), audioBase, onTitle(text, lang), toast(text)}
 */
export function mountTopik4(box,ctx){
 const T=x=>x[ctx.lang]||x.ko,bank=ctx.bank;
 const filter={category:'',status:'',section:ctx.section||'',dream:false};
 let view='list',form=null,item=null,audio=null,alive=true,lastFocus=null;
 const help=ctx.aided||createAided();
 const answers=()=>cleanAnswers(ctx.answers(),bank);
 const stopAudio=()=>{try{audio?.pause();}catch{}audio=null;};
 const meaning=f=>f.meaning?` <small lang="ko">${esc(f.meaning)}</small>`:'';
 const showScript=on=>{const s=box.querySelector('#qscript');if(!s)return;s.hidden=!on;box.querySelector('[data-act="script"]')?.setAttribute('aria-expanded',String(on));};
 function list(){
  view='list';stopAudio();ctx.onTitle(T(UI.title));
  const rows=answers(),sum=bankSummary(bank,rows),shown=filterForms(bank,rows,filter);
  const tab=(on,act,value,label,n)=>`<button type="button" class="tab${on?' on':''}" aria-pressed="${on}" data-act="${act}" data-v="${esc(value)}">${esc(label)}${n==null?'':`<i>${n}</i>`}</button>`;
  const first=shown.find(f=>formStatus(f,rows,bank)==='again')||shown.find(f=>formStatus(f,rows,bank)==='unseen')||shown[0];
  const axis=(label,tabs)=>`<div class="t4-axis" role="group" aria-label="${esc(T(label))}"><span aria-hidden="true">${esc(T(label))}</span><div class="tabs">${tabs}</div></div>`;
  box.innerHTML=`<div class="t4"><header class="t4-head"><p class="t4-sub">${esc(T(UI.sub))}</p><dl class="t4-sum">${STATUSES.map(s=>`<div class="s-${s.id}"><dt>${esc(T(s.name))}</dt><dd>${sum[s.id]}</dd></div>`).join('')}</dl></header>
   <nav class="t4-filter" aria-label="${esc(T(UI.title))}">${axis(UI.axisKind,tab(!filter.category,'cat','',T(UI.all),bank.forms.length)+CATEGORIES.map(c=>tab(filter.category===c.id,'cat',c.id,T(c.name),c.count)).join(''))}
   ${axis(UI.axisStatus,tab(!filter.status&&!filter.dream,'status','',T(UI.anyStatus))+STATUSES.map(s=>tab(filter.status===s.id,'status',s.id,T(s.name))).join('')+tab(filter.dream,'dream','1',T(UI.inDream)))}
   ${axis(UI.axisSection,tab(!filter.section,'section','',T(UI.anySection))+tab(filter.section==='reading','section','reading',T(UI.reading))+tab(filter.section==='listening','section','listening',T(UI.listening)))}</nav>
   ${first?`<button type="button" class="ink t4-go" data-act="open" data-v="${first.id}"><b>${esc(T((rows.length?UI.start:UI.startFirst)(first.label)))}</b>${ARROW}</button>`:''}
   ${CATEGORIES.map(c=>{const mine=shown.filter(f=>f.category===c.id);return mine.length?`<section class="t4-group"><h3>${esc(T(c.name))}<small>${mine.length}</small></h3><ul>${mine.map(f=>{const st=formStatus(f,rows,bank);return `<li><button type="button" class="form s-${st}" data-act="open" data-v="${f.id}"><i class="mark" aria-hidden="true"></i><span><b lang="ko">${esc(f.label)}</b>${meaning(f)}</span><em${st==='unseen'?' class="sr"':''}>${esc(T(STATUSES.find(s=>s.id===st).name))}</em></button></li>`;}).join('')}</ul></section>`:'';}).join('')||`<p class="t4-empty">${esc(T(UI.empty))} <button type="button" class="link" data-act="reset">${esc(T(UI.showAll))}</button></p>`}
   <p class="src">${esc(T(SOURCE_TEXT))}</p></div>`;
 }
 function open(formId,{itemId=null}={}){
  form=bank.forms.find(f=>f.id===formId);if(!form){list();return;}
  item=itemId?bank.items.find(row=>row.id===itemId):pickItem(form,answers(),bank,{section:filter.section});quiz();
 }
 const scriptHtml=it=>`<dl class="q-script" lang="ko">${it.script.map(line=>`<div><dt>${esc(line.speaker)}</dt><dd>${esc(line.text)}</dd></div>`).join('')}</dl>`;
 function quiz(){
  view='quiz';stopAudio();ctx.onTitle(form.label,'ko');
  const no=form.itemIds.indexOf(item.id)+1,listening=item.section==='listening',cat=CATEGORIES.find(c=>c.id===form.category);
  box.innerHTML=`<div class="q"><header class="q-head"><button type="button" class="link" data-act="list">${esc(T(UI.back))}</button><p><b lang="ko">${esc(form.label)}</b>${meaning(form)}<span>${esc(T(cat.name))}</span></p><em class="mono">${no}/${form.itemIds.length}</em></header>
   <div class="q-body">${listening?`<div class="q-audio"><button type="button" class="ink round" data-act="play" aria-label="${esc(T(UI.play))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></button><span>${esc(T(UI.play))}</span><button type="button" class="link" data-act="script" aria-expanded="false" aria-controls="qscript">${esc(T(UI.script))}</button></div><div class="q-text" id="qscript" hidden>${scriptHtml(item)}</div>`:`<p class="q-text passage" lang="ko">${passageHtml(item.passage)}</p>`}
   <p class="q-ask" lang="ko">${esc(item.question)}</p>
   <ol class="q-choices" lang="ko">${item.choices.map((choice,i)=>`<li><button type="button" data-act="choose" data-v="${i}"><i class="mono">${i+1}</i><span>${esc(choice)}</span></button></li>`).join('')}</ol></div>
   <div class="q-after" id="qafter" aria-live="polite"></div></div>`;
  box.scrollTop=0;box.querySelector('.q-choices button')?.focus({preventScroll:true});
 }
 async function choose(i){
  if(box.querySelector('.q-choices').dataset.done)return;
  box.querySelector('.q-choices').dataset.done='1';stopAudio();
  const right=i===item.answer,day=ctx.today(),row={itemId:item.id,choice:i,at:ctx.now(),aided:help.has(form.id,day),day};
  if(!right)help.mark(form.id,day);
  box.querySelectorAll('.q-choices button').forEach((b,k)=>{b.setAttribute('aria-disabled','true');const ok=k===item.answer,mine=k===i;if(ok)b.classList.add('ok');if(mine&&!ok)b.classList.add('no');
   if(ok||mine)b.insertAdjacentHTML('beforeend',`<em lang="${ctx.lang}">${ok?CHECK:CROSS}${esc(T(ok?UI.answer:UI.mine))}</em>`);b.insertAdjacentHTML('afterend',`<p class="q-note" lang="ko">${esc(item.choiceNotes[k])}</p>`);});
  showScript(true);
  after(right);
  const saved=await Promise.resolve(ctx.record(row)).catch(()=>false);
  if(alive&&saved===false)ctx.toast(T(UI.noSave));
 }
 function after(right){
  const wrong=!right?nextAfterWrong(bank,item.id,{dream:ctx.dream}):null,scene=dreamScene(bank,form,ctx.dream);
  const box2=box.querySelector('#qafter');
  box2.innerHTML=`<p class="q-verdict ${right?'ok':'no'}">${right?CHECK:CROSS}<b>${esc(T(right?UI.right:UI.wrong))}</b></p><p class="q-explain" lang="${item.explanation[ctx.lang]?ctx.lang:'ko'}">${esc(item.explanation[ctx.lang]||item.explanation.ko)}</p>
   <div class="q-next">${wrong?.itemId?`<button type="button" class="ink" data-act="second" data-v="${wrong.itemId}"><b>${esc(T(UI.again))}</b>${ARROW}</button>`:''}${scene?`<button type="button" class="line-btn" data-act="scene">${esc(T(UI.scene))}</button>`:''}${right?`<button type="button" class="ink" data-act="nextform"><b>${esc(T(UI.next))}</b>${ARROW}</button>`:''}<button type="button" class="line-btn" data-act="${right?'more':'nextform'}">${esc(T(right?UI.more:UI.next))}</button></div><div id="qscene"></div>`;
  box2.scrollIntoView?.({block:'nearest',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
 }
 function showScene(){
  const scene=dreamScene(bank,form,ctx.dream),slot=box.querySelector('#qscene');if(!scene||!slot||slot.firstChild)return;
  help.mark(form.id,ctx.today());
  slot.innerHTML=`<figure class="scene"><img src="assets/v2/${ctx.dream==='actor'?'r-script':'r-rehearsal'}.webp" alt=""><figcaption><p class="mono-k">${esc(T(UI.sceneAt(scene.episode)))}</p><h3>${esc(T(scene.title))}</h3><p>${esc(T(scene.context))}</p><blockquote lang="ko"><small lang="${ctx.lang}">${esc(T(UI.youSay))}</small>${esc(scene.line.ko)}</blockquote>${ctx.lang==='ko'?'':`<p class="tr" lang="${ctx.lang}">${esc(T(scene.line))}</p>`}<p class="src">${esc(T(UI.sceneNote))}</p></figcaption></figure>`;
  slot.scrollIntoView?.({block:'nearest'});
 }
 function nextForm(){
  const rows=answers(),next=nextFormIn(bank,rows,filter,form.id);
  if(next)open(next.id);else backToList();
 }
 function play(){
  stopAudio();const a=audio=new Audio(`${ctx.audioBase}${item.id}.mp3`);
  const fail=()=>{if(!alive||audio!==a)return;showScript(true);ctx.toast(T(UI.audioFail));};
  a.addEventListener('error',fail);a.play().catch(fail);
 }
 const backToList=()=>{list();const back=(form&&box.querySelector(`.form[data-v="${form.id}"]`))||(lastFocus&&box.querySelector(`.form[data-v="${lastFocus}"]`))||box.querySelector('.tab');back?.focus();};
 const onClick=event=>{
  const b=event.target.closest('button[data-act]');if(!b||!box.contains(b))return;
  const v=b.dataset.v;
  switch(b.dataset.act){
   case 'cat':filter.category=v;list();break;
   case 'status':filter.status=v;filter.dream=false;list();break;
   case 'dream':filter.dream=!filter.dream;filter.status='';list();break;
   case 'section':filter.section=v;list();break;
   case 'reset':Object.assign(filter,{category:'',status:'',section:'',dream:false});list();box.querySelector('.tab')?.focus({preventScroll:true});return;
   case 'open':lastFocus=v;open(v);return;
   case 'list':backToList();return;
   case 'choose':choose(+v);return;
   case 'second':open(form.id,{itemId:v});return;
   case 'more':open(form.id,{itemId:pickItem(form,answers(),bank,{avoid:item.id,section:filter.section})?.id});return;
   case 'nextform':nextForm();return;
   case 'scene':showScene();return;
   case 'play':play();return;
   case 'script':showScript(box.querySelector('#qscript').hidden);return;
  }
  box.querySelector(`button[data-act="${b.dataset.act}"][data-v="${CSS.escape(v||'')}"]`)?.focus({preventScroll:true});
 };
 const onKey=event=>{if(view==='quiz'&&/^[1-4]$/.test(event.key)&&!event.ctrlKey&&!event.metaKey&&!event.altKey)box.querySelectorAll('.q-choices button')[+event.key-1]?.click();};
 box.addEventListener('click',onClick);box.addEventListener('keydown',onKey);
 if(ctx.formId)open(ctx.formId);else list();
 return {back(){if(view==='quiz'){backToList();return true;}return false;},destroy(){alive=false;stopAudio();box.removeEventListener('click',onClick);box.removeEventListener('keydown',onKey);box.innerHTML='';}};
}

// 저장 줄은 화면이 아니라 주인(scope)마다 하나다. 닫았다 다시 열어도 앞 저장이 먼저 끝나고, 새로 연 화면은 저장 중인 날짜를 이어받는다.
const keepLines=new WeakMap();
function keepLine(scope,announced){
 let line=keepLines.get(scope);
 if(!line)keepLines.set(scope,line={saved:'',asked:null,n:0,queue:Promise.resolve()});
 if(line.asked===null)line.saved=announced;
 return line;
}
/** 4급 지키기. ctx: {lang, scope(주인마다 같은 객체) | host, announced(), save(dateOrNull) → Promise<boolean>, today(), onPractice(), onTitle(), toast()} */
export function mountKeep4(box,ctx){
 const T=x=>x[ctx.lang]||x.ko,line=keepLine(ctx.scope||ctx.host||ctx,ctx.announced()||''),first=line.asked??line.saved;let alive=true;
 ctx.onTitle(T(UI.keep));
 const error=kind=>`<p class="k-err" role="alert">${esc(T(kind==='future'?UI.futureDate:UI.badDate))}</p>`;
 function result(value){
  if(!value)return '';
  const k=computeKeepLevel4(value,ctx.today());
  if(!k.ok)return error(k.error);
  const p=KEEP_PHASES[k.phase],around=d=>T(UI.around({ko:keepDate(d,'ko'),en:keepDate(d,'en'),mn:keepDate(d,'mn')}));
  return `<div class="k-now"><p class="k-big"><small>${esc(T(UI.left))}</small><b>${k.daysLeft<0?0:k.daysLeft}</b><span>${esc(T(UI.days('')).trim())}</span></p><dl><div><dt>${esc(T(UI.expires))}</dt><dd>${esc(keepDate(k.expires,ctx.lang))}</dd></div>
   <div><dt>${esc(T(UI.exam))}</dt><dd>${k.examPassed?esc(T(UI.passed)):esc(around(k.recommendedExam))}</dd></div>${k.examPassed?'':`<div><dt>${esc(T(UI.register))}</dt><dd>${k.registerPassed?esc(T(UI.passed)):esc(around(k.registerBy))}</dd></div>`}</dl></div>
   <section class="k-phase"><p class="k-label">${esc(T(UI.now))}</p><h3>${esc(T(p.name))}<em>${esc(T(p.amount))}</em></h3><p>${esc(T(p.todo))}</p>
   <button type="button" class="ink" data-act="practice"><b>${esc(T(UI.toPractice))}</b>${ARROW}</button></section>
   <ol class="k-line">${['usual','check','prepare'].map(id=>`<li class="${id===k.phase?'on':''}"${id===k.phase?' aria-current="step"':''}><b>${esc(T(KEEP_PHASES[id].name))}</b><span>${esc(T(KEEP_PHASES[id].when))}</span><em>${esc(T(KEEP_PHASES[id].amount))}</em></li>`).join('')}</ol>`;
 }
 // 날짜 칸은 한 번만 그린다. 적는 동안에는 아래 결과(#kresult)만 바뀌어 커서가 튀지 않는다.
 box.innerHTML=`<div class="k4"><p class="k-why">${esc(T(UI.keepWhy))}</p><label class="field"><span>${esc(T(UI.announced))}</span><input type="date" id="kdate" min="${KEEP_MIN}" max="${esc(ctx.today())}" value="${esc(first)}"><small>${esc(T(UI.announcedHelp))}</small></label><div class="k-acts"><button type="button" class="line-btn" data-act="save">${esc(T(UI.save))}</button><button type="button" class="link" data-act="clear">${esc(T(UI.clear))}</button></div><div id="kresult" aria-live="polite">${result(first)}</div><p class="src">${esc(T(UI.keepSource))}</p></div>`;
 const input=box.querySelector('#kdate'),out=box.querySelector('#kresult'),clear=box.querySelector('[data-act="clear"]');
 const state=()=>keepInput(input.value,ctx.today(),{partial:input.validity?.badInput===true});
 const paint=html=>{if(out.innerHTML!==html)out.innerHTML=html;};
 const sync=()=>{clear.hidden=!input.value&&!(line.asked??line.saved);};
 sync();
 function preview(){const st=state();paint(st==='ok'?result(input.value):st==='future'?error('future'):'');sync();}
 /** 칸을 떠나거나 저장을 눌렀을 때만 남긴다. 덜 적은 날짜와 오지 않은 날은 남기지 않는다. */
 async function commit(say=false){
  const st=state(),next=input.value;
  if(st!=='ok'&&st!=='empty'){paint(error(st==='future'?'future':'date'));return;}
  paint(result(next));
  if(next===(line.asked??line.saved)){if(say&&line.asked===null)ctx.toast(T(next?UI.saved:UI.needDate));return;}
  line.asked=next;
  // 저장은 누른 차례대로 — 앞 저장이 늦게 끝나 뒤의 값을 덮지 않게 한다.
  const mine=++line.n,job=line.queue=line.queue.then(()=>ctx.save(next||null)).catch(()=>false),ok=await job;
  if(ok!==false)line.saved=next;
  if(line.n===mine)line.asked=null;
  if(!alive)return;
  sync();ctx.toast(T(ok===false?UI.noSave:next?UI.saved:UI.cleared));
 }
 const onInput=event=>{if(event.target===input)preview();};
 const onBlur=event=>{if(event.target===input&&input.value!==(line.asked??line.saved))commit();else if(event.target===input&&state()==='partial')commit();};
 const onClick=event=>{const b=event.target.closest('button[data-act]');if(!b)return;if(b.dataset.act==='save')commit(true);if(b.dataset.act==='clear'){input.value='';commit();input.focus();}if(b.dataset.act==='practice')ctx.onPractice();};
 box.addEventListener('input',onInput);box.addEventListener('change',onInput);box.addEventListener('focusout',onBlur);box.addEventListener('click',onClick);
 return {back:()=>false,destroy(){
  const left=state()==='ok'&&input.value!==(line.asked??line.saved);
  box.removeEventListener('input',onInput);box.removeEventListener('change',onInput);box.removeEventListener('focusout',onBlur);box.removeEventListener('click',onClick);
  if(left)commit();alive=false;box.innerHTML='';}};
}

/** 시험처럼 풀기(열 문제 · 15분 · 점수 없음). ctx는 mountTopik4와 같고 onForm(formId)이 더 있다. */
export function mountMock(box,ctx){
 const T=x=>x[ctx.lang]||x.ko,bank=ctx.bank,items=mockSet(bank,ctx.today());
 const help=ctx.aided||createAided(),picks=new Map();let at=0,ends=0,timer=0,alive=true,audio=null;
 const stopAudio=()=>{try{audio?.pause();}catch{}audio=null;};
 const showScript=on=>{const s=box.querySelector('#qscript');if(!s)return;s.hidden=!on;box.querySelector('[data-act="script"]')?.setAttribute('aria-expanded',String(on));};
 ctx.onTitle(T(UI.mock));
 // 문제가 바뀌면 초점도 새 문제 머리로 — 눌린 단추가 사라져도 글쇠와 화면 낭독이 이어진다.
 const focusTop=()=>box.querySelector('[data-focus]')?.focus({preventScroll:true});
 const clock=()=>{const left=Math.max(0,Math.ceil((ends-Date.now())/1000));const el=box.querySelector('#mclock');if(el)el.textContent=`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;if(!left&&ends)finish(true);};
 const intro=()=>{box.innerHTML=`<div class="m-intro"><p class="k-why">${esc(T(UI.mockLead))}</p><button type="button" class="ink" data-act="go"><b>${esc(T(UI.mockGo))}</b>${ARROW}</button><p class="src">${esc(T(SOURCE_TEXT))}</p></div>`;};
 function show(){
  stopAudio();const it=items[at],listening=it.section==='listening',last=at===items.length-1;
  box.innerHTML=`<div class="q mock"><header class="q-head"><p tabindex="-1" data-focus><b>${esc(T(UI.number(at+1)))}</b><span>${at+1}/${items.length}</span></p><em class="mono" id="mclock"></em></header><div class="q-body">
   ${listening?`<div class="q-audio"><button type="button" class="ink round" data-act="play" aria-label="${esc(T(UI.play))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></button><span>${esc(T(UI.play))}</span><button type="button" class="link" data-act="script" aria-expanded="false" aria-controls="qscript">${esc(T(UI.script))}</button></div><div class="q-text" id="qscript" hidden><dl class="q-script" lang="ko">${it.script.map(line=>`<div><dt>${esc(line.speaker)}</dt><dd>${esc(line.text)}</dd></div>`).join('')}</dl></div>`:`<p class="q-text passage" lang="ko">${passageHtml(it.passage)}</p>`}
   <p class="q-ask" lang="ko">${esc(it.question)}</p><ol class="q-choices" lang="ko">${it.choices.map((c,i)=>`<li><button type="button" data-act="pick" data-v="${i}" aria-pressed="${picks.get(it.id)===i}" class="${picks.get(it.id)===i?'sel':''}"><i class="mono">${i+1}</i><span>${esc(c)}</span></button></li>`).join('')}</ol></div>
   <div class="q-next"><button type="button" class="ink" data-act="next"><b>${esc(T(last?UI.mockEnd:UI.mockNext))}</b>${ARROW}</button></div></div>`;
  box.scrollTop=0;clock();focusTop();
 }
 function finish(timeUp=false){
  if(!ends)return;ends=0;clearInterval(timer);stopAudio();
  const day=ctx.today(),at0=ctx.now(),rows=items.filter(it=>picks.has(it.id)).map((it,n)=>({itemId:it.id,choice:picks.get(it.id),at:at0+n,aided:help.has(it.grammarId,day),day}));

  recordInOrder(rows,ctx.record).then(ok=>{if(alive&&!ok)ctx.toast(T(UI.noSave));});
  const again=items.filter(it=>picks.get(it.id)!==it.answer).map(it=>bank.forms.find(f=>f.id===it.grammarId));
  box.innerHTML=`<div class="m-done"><p class="k-why" tabindex="-1" data-focus>${timeUp?`${esc(T(UI.timeUp))} `:''}${esc(T(UI.mockDone))}</p>${again.length?`<section class="t4-group"><h3>${esc(T(UI.mockAgain))}</h3><ul>${again.map(f=>`<li><button type="button" class="form s-again" data-act="form" data-v="${f.id}"><i class="mark" aria-hidden="true"></i><span><b lang="ko">${esc(f.label)}</b></span></button></li>`).join('')}</ul></section>`:''}
   ${items.map((it,i)=>`<details class="m-row" data-i="${i}"><summary><b>${esc(T(UI.number(i+1)))}</b><span lang="ko">${esc(bank.forms.find(f=>f.id===it.grammarId).label)}</span></summary><p class="q-text" lang="ko">${it.passage?passageHtml(it.passage):it.script.map(l=>`${esc(l.speaker)}: ${esc(l.text)}`).join('<br>')}</p><p><small>${esc(T(UI.mockQuestion))}</small> <span lang="ko">${esc(it.question)}</span></p><p><small>${esc(T(UI.mine))}</small> ${picks.has(it.id)?`<span lang="ko">${esc(it.choices[picks.get(it.id)])}</span>`:`<span lang="${ctx.lang}">${esc(T(UI.mockSkip))}</span>`}</p><p><small>${esc(T(UI.answer))}</small> <b lang="ko">${esc(it.choices[it.answer])}</b></p><p class="q-explain" lang="${it.explanation[ctx.lang]?ctx.lang:'ko'}">${esc(it.explanation[ctx.lang]||it.explanation.ko)}</p></details>`).join('')}</div>`;
  box.scrollTop=0;focusTop();
 }
 const onClick=event=>{
  const b=event.target.closest('button[data-act]');if(!b)return;const it=items[at];
  switch(b.dataset.act){
   case 'go':ends=Date.now()+15*60000;timer=setInterval(()=>alive&&ends&&clock(),500);show();break;
   case 'pick':picks.set(it.id,+b.dataset.v);box.querySelectorAll('.q-choices button').forEach((x,i)=>{x.classList.toggle('sel',i===+b.dataset.v);x.setAttribute('aria-pressed',String(i===+b.dataset.v));});break;
   case 'next':if(at===items.length-1)finish();else{at++;show();}break;
   case 'form':ctx.onForm(b.dataset.v);break;
   case 'script':showScript(box.querySelector('#qscript').hidden);break;
   case 'play':{stopAudio();const a=audio=new Audio(`${ctx.audioBase}${it.id}.mp3`);const fail=()=>{if(!alive||audio!==a)return;showScript(true);ctx.toast(T(UI.audioFail));};a.addEventListener('error',fail);a.play().catch(fail);break;}
  }
 };
 // 틀렸거나 안 고른 문제의 풀이를 실제로 펼쳤을 때만 그 문형은 오늘 「도움 보고 푼 답」이 된다(toggle은 위로 번지지 않아 내려올 때 듣는다).
 const onToggle=event=>{const row=event.target;if(!row.matches?.('.m-row')||!row.open)return;const it=items[+row.dataset.i];if(picks.get(it.id)!==it.answer)help.mark(it.grammarId,ctx.today());};
 box.addEventListener('click',onClick);box.addEventListener('toggle',onToggle,true);intro();
 return {back:()=>false,destroy(){alive=false;clearInterval(timer);stopAudio();box.removeEventListener('click',onClick);box.removeEventListener('toggle',onToggle,true);box.innerHTML='';}};
}
