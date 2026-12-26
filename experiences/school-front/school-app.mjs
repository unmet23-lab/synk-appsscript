// 새솔대학교 학교 화면 — 오늘의 하루 → 학생증 → 저녁 캠퍼스 → 자리 · 학교 사람 → 기능.
// 움직임과 짜임은 승인 시안 2판 그대로다. 글 · 추천 · 기록은 host(HOST.md)와 순수 모듈에서 온다.
// 인라인 스타일 속성을 쓰지 않는다(CSP) — 자리 값은 data-st에 두고 paint()가 CSSOM으로 옮긴다.
import {SCHOOL_PEOPLE,PEOPLE_ORDER,MOMENT_NAMES,ASK_QUESTIONS,ASK_BASIS,STATUS_TEXT,selectSchoolSpeech,askSeoha,metPerson,createSaidStore,dayKey,deviceOffset,lay} from './school-people-lines.mjs';
import {ROOMS,DREAMS,LANG_NAMES,PLATE,LIT_PIECES,litSrc,placesFor,roomOf,itemId,sayOf,stampOf,computeCampusLights,beenTo,roomOfRoute,itemOfRoute,firstMeet,personView,doesView} from './school-data.mjs';
import {UI as T4,loadBank,mountTopik4,mountMock,cleanAnswers,bankSummary,createAided,keepDate,STATUSES} from './school-topik4.mjs';
import {connectHost,safeState} from './school-host.mjs';
import {K4,keep4Model,keep4CardHtml,mountKeep4,cannotDownload} from './keep4-view.mjs';
import {loadTopikCalendar} from '../play-common/topik-calendar.mjs';
import {callLabel,createEpoch,createSlot,createSound,createTimeline,failed,redrawOnReturn,reviewStep,splitSentences,wallLine} from './school-flow.mjs';

const q=new URLSearchParams(location.search);
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.min(Math.max(a,b),Math.max(Math.min(a,b),v)),lerp=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*(3-2*t);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const ARROW='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHEV='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const NEXT='<svg class="wh" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const X='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const SND='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="wave" d="M15.5 9a4 4 0 0 1 0 6"/><path class="wave" d="M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="slash" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/></svg>';
const t=(ko,en,mn)=>({ko,en,mn});
const TXT={
 today:t('오늘의 하루','Today','Өнөөдөр'),id:t('내 학생증 · 설정','My ID · settings','Үнэмлэх · тохиргоо'),people:t('학교 사람','Who can help','Сургуулийн хүмүүс'),soundOn:t('소리 켜기','Sound on','Дуу асаах'),soundOff:t('소리 끄기','Sound off','Дуу унтраах'),
 askAria:t('서하에게 묻기','Ask Seoha','Сөхагаас асуух'),places:t('학교 곳곳','Places at school','Сургуулийн газрууд'),todayMark:t('오늘','Today','Өнөөдөр'),been:t('가 본 곳','Visited','Очсон газар'),
 pick:t('오늘은 어디로 가 볼까요?','Where shall we go today?','Өнөөдөр хаашаа явах вэ?'),campusAria:t('기숙사 창밖으로 보이는 저녁 캠퍼스','The campus at dusk from the dorm window','Дотуур байрны цонхоор харагдах оройн кампус'),
 start:t('시작','Start','Эхлэх'),leave:t('나가기','Leave','Гарах'),close:t('닫기','Close','Хаах'),road:t('내 길 · 내 객석','My road','Миний зам'),toSchool:t('학교로','To school','Сургууль руу'),tap:t('학생증을 대 보세요','Tap your ID','Үнэмлэхээ уншуулаарай'),
 go:t('시작하기','Start','Эхлэх'),goSchool:t('학교로 가기','Go to school','Сургууль руу явах'),mom:t('엄마 쪽지가 왔어요','A note from Mom','Ээжээс захидал ирлээ'),momAlt:t('엄마가 손으로 쓴 쪽지','A handwritten note from Mom','Ээжийн гараар бичсэн захидал'),
 who:t('누구한테 물어볼까요?','Who should I ask?','Хэнээс асуух вэ?'),allList:t('전체 목록','All','Бүгд'),allTitle:t('전체 목록','Everything at school','Сургуулийн бүх зүйл'),swipe:t('옆으로 끌어서 만나 봐요','Swipe to meet them','Хажуу тийш гулгуулаарай'),drop:t('놓으면 소인이 찍혀요','Let go to stamp it','Тавихад тамга дарагдана'),
 fixedQ:t('정해 둔 질문','Set questions','Бэлэн асуултууд'),fromRecord:t('내 기록에서','From my record','Миний тэмдэглэлээс'),peek:t('뜻 보기','Show meaning','Утгыг харах'),
 phone:t('휴대폰이나 웹에서 열어요.','Open this on your phone or the web.','Утас эсвэл вэбээс нээнэ үү.'),fail:t('잠시 뒤 다시 열어 주세요.','Please try again in a moment.','Түр хүлээгээд дахин нээнэ үү.'),noHost:t('학교를 불러오지 못했어요. 앱에서 다시 열어 주세요.','Couldn’t load the school. Please open it again from the app.','Сургуулийг ачаалж чадсангүй. Аппаас дахин нээнэ үү.'),
 loading:t('불러오는 중이에요','Loading','Ачаалж байна'),retry:t('다시 불러오기','Try again','Дахин оролдох'),saved:t('적어 뒀어요.','Saved.','Хадгаллаа.'),notSaved:t('저장하지 못했어요.','Couldn’t save.','Хадгалж чадсангүй.'),
 settings:t('언어 · 설정','Settings','Хэл · Тохиргоо'),lang:t('화면 언어','Screen language','Дэлгэцийн хэл'),level:t('말의 눈높이','Reading level','Үгийн түвшин'),dream:t('내 꿈','My dream','Миний мөрөөдөл'),dreamLocked:t('시즌 2에서 다시 고를 수 있어요','You can choose again in Season 2','2-р улиралд дахин сонгох боломжтой'),dreamNote:t('바꿔도 지금까지 한 것은 그대로예요.','Everything you’ve done stays.','Сольсон ч хийсэн бүх зүйл хэвээр үлдэнэ.'),
 peopleOn:t('학교 사람들이 먼저 말 걸기','School people speak first','Хүмүүс эхэлж яриа өдөх'),peopleNote:t('꺼도 기능은 모두 그대로예요.','Everything else stays the same.','Унтраасан ч бусад нь хэвээр.'),muted:t('그만하기로 한 말','Things you asked to stop','Зогсоосон үгс'),mutedNone:t('없어요.','None.','Байхгүй.'),restore:t('다시 켜기','Turn back on','Дахин асаах'),on:t('켜짐','On','Асаалттай'),off:t('꺼짐','Off','Унтраалттай'),sound:t('소리','Sound','Дуу'),
 account:t('계정 · 로그아웃','Account · sign out','Бүртгэл · Гарах'),
 position:t('내 위치','My level','Миний түвшин'),positionNone:t('아직 기록이 적어요. 몇 번 더 해 보면 여기에 보여요.','Not much on record yet. It’ll show here after a few tries.','Одоохондоо тэмдэглэл цөөн. Хэд дахин хийвэл энд харагдана.'),positionForms:t('4급 문형','Level 4 grammar','4-р түвшний дүрэм'),check:t('짧게 확인하기','Short check','Товч шалгах'),
 goal:t('학습 목표 · 시험 정보','Goal · exam','Зорилго · Шалгалт'),goalQ:t('한국어로 무엇을 하고 싶어요?','What do you want to do in Korean?','Солонгос хэлээр юу хийхийг хүсэж байна?'),examDate:t('시험 보는 날','Exam date','Шалгалтын өдөр'),examNote:t('적지 않아도 돼요.','Optional.','Заавал биш.'),useDay:t('이 날로 적기','Use this date','Энэ өдрийг сонгох'),skipDay:t('원래대로','Undo','Буцаах'),
 idCard:t('학생증','Student ID','Оюутны үнэмлэх'),school:t('새솔대학교','Saesol University','Сэсол их сургууль'),idNone:t('학생증은 서울행에서 만들어요.','You make your ID on the road to Seoul.','Үнэмлэхээ Сөүл рүү явах замд хийнэ.'),name:t('이름','Name','Нэр'),change:t('꿈 · 언어 바꾸기','Change dream or language','Мөрөөдөл, хэлээ солих'),
 week:t('이번 주 계획','This week','Энэ долоо хоног'),weekNone:t('이번 주 계획이 아직 없어요. 목표를 적으면 생겨요.','No plan yet. Add a goal to get one.','Төлөвлөгөө алга. Зорилгоо бичвэл гарна.'),
 review:t('다시 보기','Review','Давталт'),reviewNone:t('지금은 다시 볼 말이 없어요.','Nothing to review right now.','Одоогоор давтах үг алга.'),reviewTap:t('뜻을 떠올린 뒤 눌러 보세요.','Think of the meaning, then tap.','Утгыг бодоод дараарай.'),got:t('떠올렸어요','I remembered','Санаанд орсон'),later:t('다음에 다시','Again later','Дараа дахин'),
 reminder:t('알림 받기','Reminders','Сануулга'),reminderQ:t('몇 시에 알려 드릴까요?','What time should I remind you?','Хэдэн цагт сануулах вэ?'),none:t('안 받을래요','No reminders','Авахгүй'),reminderAuto:t('알아서 (보통 저녁 7시)','Auto (usually 7 pm)','Автомат (ихэвчлэн 19:00)'),
 brief:t('이 활동은 SYNK LEVEL 앱에서 열려요.','This opens in the SYNK LEVEL app.','Энэ үйл ажиллагаа SYNK LEVEL апп дээр нээгдэнэ.'),briefInstead:t('지금 여기서는 4급 문형을 풀 수 있어요.','Right now you can practise level 4 grammar here.','Одоо энд 4-р түвшний дүрэм бодож болно.'),
 first:t('먼저 해 볼래요','Try it first','Түрүүлээд үзье'),
};
// 학교 알림 종이의 시각 = WORLD 알림 정책 시각(world-reminders REMINDER_POLICY.hours). 앱 다리(world-school-entry)가 같은 목록 밖 시각을 거절한다.
const REMINDER_SLOTS=[9,12,15,18,20];
const REMINDER_LABELS={9:t('오전 9시','9 am','09:00'),12:t('낮 12시','12 pm','12:00'),15:t('오후 3시','3 pm','15:00'),18:t('저녁 6시','6 pm','18:00'),20:t('저녁 8시','8 pm','20:00')};
const GOALS=[['travel',t('여행','Travel','Аялал')],['people',t('사람들과 어울리기','Getting on with people','Хүмүүстэй нөхөрлөх')],['life',t('한국 생활','Living in Korea','Солонгост амьдрах')],['work',t('일','Work','Ажил')],['culture',t('문화','Culture','Соёл')],['exam',t('시험','Exams','Шалгалт')]];
const LEVEL_NAMES={word:t('낱말','Words','Үг'),easy:t('쉬운 말','Easy','Хялбар'),normal:t('보통','Normal','Энгийн')};
const WEEK=[t('일','Su','Ня'),t('월','Mo','Да'),t('화','Tu','Мя'),t('수','We','Лх'),t('목','Th','Пү'),t('금','Fr','Ба'),t('토','Sa','Бя')];
const ORD=['','첫째','둘째','셋째','넷째','다섯째','여섯째','일곱째','여덟째','아홉째','열째'];
const KOCOUNT=['','하나','둘','셋','넷','다섯','여섯','일곱','여덟','아홉','열'];

let host,S,said,still=false,calm=false;
const WIDE=matchMedia('(min-width:1000px) and (min-height:560px)');
const REDUCE=matchMedia('(prefers-reduced-motion:reduce)');
const tr=o=>S.lang==='ko'||!o?'':o[S.lang]||'';
const ui=o=>o?o[S.lang]||o.ko:'';
const both=o=>S.lang==='ko'?o.ko:`${o.ko} · ${o[S.lang]}`;
// 화면 언어가 무엇이든 한국어로 두는 글 — 읽어 주는 목소리가 바뀌게 lang을 단다.
const kt=o=>`<span lang="ko">${esc(o.ko)}</span>`;
const bothHtml=o=>S.lang==='ko'?kt(o):`${kt(o)} · <span lang="${S.lang}">${esc(o[S.lang])}</span>`;
const small=o=>tr(o)?`<small lang="${S.lang}">${esc(tr(o))}</small>`:'';
const paint=root=>{for(const el of root.querySelectorAll('[data-st]')){el.style.cssText=el.dataset.st;el.removeAttribute('data-st');}return root;};
const put=(el,html)=>{el.innerHTML=html;return paint(el);};
const now=()=>S.now??Date.now();
const today=()=>dayKey(now(),Number.isFinite(S.facts.tzOffset)?S.facts.tzOffset:deviceOffset(now()));
const callName=()=>callLabel(S.student.call);
const nameOf=id=>id==='seoha'?callName():SCHOOL_PEOPLE[id].name;
// 글 한 덩이(세 언어) → 눈높이에 맞는 줄
const lineOf=o=>lay(o,S.lang,S.level);
const sents=s=>splitSentences(s).map(x=>`<span class="st">${esc(x)}</span>`).join(' ');
function lineHtml(line,tag='p',wrap=main=>main){
 const top=line.show==='tr-first'?line.tr:line.text,sub=line.show==='tr-first'?line.text:line.show==='ko'?'':line.tr;
 const subLang=line.show==='tr-first'?'ko':S.lang,topLang=line.show==='tr-first'?S.lang:'ko';
 const main=`<${tag} lang="${topLang}">${sents(top)}</${tag}>`,peek=line.show==='tap'&&sub;
 // wrap = 줄을 감싸는 단추. 「뜻 보기」는 단추 안에 단추가 되지 않게 그 바깥에 둔다.
 return peek?`${wrap(main)}<button type="button" class="peek" aria-expanded="false">${esc(ui(TXT.peek))}</button><small lang="${subLang}" hidden>${esc(sub)}</small>`:wrap(`${main}${sub?`<small lang="${subLang}">${esc(sub)}</small>`:''}`);
}
document.addEventListener('click',event=>{const b=event.target.closest('.peek');if(!b)return;event.stopPropagation();const next=b.nextElementSibling;next.hidden=!next.hidden;b.setAttribute('aria-expanded',String(!next.hidden));},true);

// epoch = 계정 세대, place = 지금 있는 자리. 자리를 떠나거나 다른 것을 열면 앞에서 기다리던 대답은 버린다.
const epoch=createEpoch(),place=createEpoch();
const here=()=>{const a=epoch.token(),b=place.token();return ()=>a()&&b();};

// ── 소리 ── 처음엔 꺼져 있다. 줄을 지나면 작은 틱, 학생증은 삑.
let ac=null;
const sound=createSound({make(){const a=new Audio('assets/snd/amb_campus.mp3');a.loop=true;a.volume=.42;return a;},hidden:()=>document.hidden,onChange:()=>S&&paintSound()});
const actx=()=>{try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();return ac;}catch{return null;}};
function blip(f,dur,gain,type='sine'){if(!S.settings.sound)return;const c=actx();if(!c)return;const g=c.createGain(),o=c.createOscillator();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(0,c.currentTime);g.gain.linearRampToValueAtTime(gain,c.currentTime+.004);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dur);o.connect(g).connect(c.destination);o.start();o.stop(c.currentTime+dur+.02);}
const tick=()=>blip(1500,.035,.05,'triangle'),beep=()=>blip(1760,.16,.14,'square');
const buzz=ms=>{try{navigator.vibrate?.(ms);}catch{}};
function paintSound(){const on=sound.audible();$$('.snd').forEach(b=>{if(!b.firstElementChild)b.innerHTML=SND;b.classList.toggle('off',!on);b.setAttribute('aria-label',ui(on?TXT.soundOff:TXT.soundOn));});}
function setSound(on,save=true){S.settings.sound=on;if(save)host.setSound(on);if(on)actx();sound.set(on);}
document.addEventListener('click',event=>{if(event.target.closest('.snd'))setSound(!sound.audible());});
// 자동재생이 막혀 있었으면 첫 손짓에 튼다(소리 단추는 제 일을 한다).
for(const type of ['click','keydown'])document.addEventListener(type,event=>{if(!event.target.closest?.('.snd'))sound.gesture();},true);

// ── 층 · 초점 ──
const campus=$('#campus'),room=$('#room'),people=$('#people'),home=$('#home'),paper=$('#paper');
const isOn=l=>l.classList.contains('on');
function topLayer(){return isOn(paper)?paper:isOn(home)?home:isOn(room)&&(room.classList.contains('over')||!isOn(people))?room:isOn(people)?people:campus;}
function setTop(){const top=topLayer();for(const l of [campus,room,people,home,paper]){const me=l===top;l.inert=!me;if(me)l.removeAttribute('aria-hidden');else l.setAttribute('aria-hidden','true');}said?.flush();t3Top(top);}
let toastT;function toast(text){const el=$('#toast');el.textContent=text;el.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove('on'),2600);}

// ── 사람 말 ── 고르기는 school-people-lines가 한다. 화면에 1초 보인 줄만 말한 것으로 센다.
const speechArgs=(extra={})=>({plan:S.plan,arrival:S.arrival,receipts:said.list(),mutedMoments:S.settings.mutedMoments,peopleEnabled:S.settings.peopleEnabled,lang:S.lang,level:S.level,native:S.native,now:now(),...extra,
 facts:{...S.facts,owner:S.facts.owner??S.owner,expectedOwner:S.owner,seenPlaces:S.seenPlaces,...extra.facts}});
let ackStop=()=>{};
// 그 층의 말이 지금 눈에 보이나: 탭이 보이고, 맨 위 층이고, 들어오는 움직임이 끝났고, 묻기 창에 가리지 않았다.
const shown=layer=>!document.hidden&&topLayer()===layer&&!document.documentElement.classList.contains('pre')&&!(layer===campus&&(campus.classList.contains('hold')||!$('#ask').hidden));
function ack(speech,layer){ackStop();ackStop=()=>{};if(speech.receipt){const owner=S.owner;ackStop=said.ackAfter(speech.receipt,{visible:()=>shown(layer),ownerNow:()=>S.owner===owner?said.owner:''});}}
addEventListener('pagehide',()=>said?.flush());document.addEventListener('visibilitychange',()=>{if(document.hidden)said?.flush();sound.visibility();});
const isMet=id=>metPerson(id,S.arrival,{seenPlaces:S.seenPlaces});
// 말 걸기를 꺼도 만난 사람의 이름과 얼굴은 남는다. 꺼지는 것은 먼저 거는 말뿐이다.
const speaksUp=id=>S.settings.peopleEnabled&&isMet(id);

// ── 줄(레일) ── 좁은 화면은 가로 스크롤 + 끌기, 넓은 화면은 세로 목록. 어느 쪽이든 「지금 몇 번째인가」(소수)를 onF로 알린다.
function Rail(el,{onF,onPick,onTouch}){
 let centers=[],raf=0,last=NaN,alive=true,running=false,cur=0,tgt=0,wideNow=WIDE.matches;
 const items=()=>$$('.ri',el);
 function measure(){
  wideNow=WIDE.matches;const its=items();if(!its.length)return;
  if(wideNow)return;
  const W=el.clientWidth,gap=parseFloat(getComputedStyle(el).columnGap)||0;
  el.style.setProperty('--pl',Math.max(0,W/2-its[0].offsetWidth/2-gap)+'px');el.style.setProperty('--pr',Math.max(0,W/2-its.at(-1).offsetWidth/2-gap)+'px');
  centers=its.map(n=>n.offsetLeft+n.offsetWidth/2);
 }
 function read(){if(wideNow)return cur;const x=el.scrollLeft+el.clientWidth/2;if(!centers.length||x<=centers[0])return 0;for(let i=0;i<centers.length-1;i++)if(x<centers[i+1])return i+(x-centers[i])/(centers[i+1]-centers[i]);return centers.length-1;}
 function loop(){if(!alive||!running)return;if(wideNow){cur+=(tgt-cur)*(calm?1:.13);if(Math.abs(tgt-cur)<.002)cur=tgt;}const v=read();if(v!==last){last=v;onF?.(v);}raf=requestAnimationFrame(loop);}
 function to(i,smooth=true){tgt=i;if(wideNow){if(!smooth||calm)cur=i;items()[i]?.scrollIntoView?.({block:'nearest'});}else el.scrollTo({left:(centers[i]||0)-el.clientWidth/2,behavior:smooth&&!calm?'smooth':'auto'});}
 let down=false,sx=0,sl=0,moved=false,pid=null;
 el.addEventListener('click',e=>{const b=e.target.closest('.ri');if(!b||moved)return;const i=items().indexOf(b);onTouch?.(i);if(e.detail===0||Math.abs(read()-i)<.2)onPick?.(i);else to(i);});
 el.addEventListener('pointerdown',e=>{onTouch?.(-1);moved=false;if(wideNow||e.pointerType!=='mouse'||e.button)return;down=true;sx=e.clientX;sl=el.scrollLeft;pid=e.pointerId;});
 el.addEventListener('pointermove',e=>{if(!down||e.pointerId!==pid)return;const dx=e.clientX-sx;if(Math.abs(dx)>4&&!moved){moved=true;el.classList.add('drag');try{el.setPointerCapture(pid);}catch{}}if(moved)el.scrollLeft=sl-dx;});
 const up=e=>{if(!down||e.pointerId!==pid)return;down=false;if(moved){const i=clamp(Math.round(read()),0,centers.length-1);el.classList.remove('drag');to(i);setTimeout(()=>{moved=false;},60);}};
 el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
 el.addEventListener('wheel',e=>{if(!wideNow&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){el.scrollLeft+=e.deltaY;e.preventDefault();}},{passive:false});
 el.addEventListener('keydown',e=>{const d=['ArrowRight','ArrowDown'].includes(e.key)?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:0;if(!d)return;e.preventDefault();onTouch?.(-1);const its=items(),at=its.indexOf(document.activeElement),i=clamp((at>=0?at:Math.round(read()))+d,0,its.length-1);to(i);its.forEach((n,k)=>{n.tabIndex=k===i?0:-1;});its[i].focus({preventScroll:true});});
 const ro=()=>{const i=clamp(Math.round(wideNow?tgt:read()),0,Math.max(0,items().length-1));measure();cur=tgt=i;to(i,false);last=NaN;};addEventListener('resize',ro);
 return {measure,to,read,nudge(){if(!calm&&!wideNow)items().forEach(n=>n.animate([{transform:'none'},{transform:'translateX(-14px)',offset:.42},{transform:'none'}],{duration:640,easing:'cubic-bezier(.3,.9,.3,1)'}));},
  start(){alive=true;running=true;last=NaN;cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);},stop(){running=false;cancelAnimationFrame(raf);},destroy(){alive=false;cancelAnimationFrame(raf);removeEventListener('resize',ro);}};
}
const riHtml=(o,sub,{now:isNow,dot,stamp}={})=>`<button class="ri${stamp?' ri-s':''}" type="button">${stamp?`<span class="rst" aria-hidden="true"><span class="pf"><img src="${stamp}" alt="" draggable="false"></span></span>`:''}<span class="rt"><b lang="ko">${isNow?(dot?`<span class="tdot"><span class="sr" lang="${S.lang}">${esc(ui(TXT.todayMark))}</span></span>`:`<span class="today" lang="${S.lang}">${esc(ui(TXT.todayMark))}</span>`):''}${esc(o.ko)}</b>${sub?`<small lang="${S.lang}">${esc(sub)}</small>`:''}</span></button>`;

// ══ 첫 화면 · 저녁 캠퍼스 ══
const stage=$('#cstage'),cview=$('#cview');
const Y=y=>(y+PLATE.ext)/PLATE.h,PX=x=>x/PLATE.w;
let cRail=null,cFocus=0,lit={},cBase={},spots=[],PLACES=[],geo={l:0,t:0,w:1,h:1},heroSpeech=null,todayRoom=null;
function layoutCampus(){
 const W=cview.clientWidth,H=cview.clientHeight,w=Math.max(W,H*PLATE.w/PLATE.h),h=w*PLATE.h/PLATE.w;
 geo={l:(W-w)/2,t:clamp(H/2-.6*h,H-h,0),w,h,W,H};
 stage.style.cssText+=`;left:${geo.l}px;top:${geo.t}px;width:${w}px;height:${h}px`;
}
function buildCampus(){
 if(intro.cancel())endIntro();
 PLACES=placesFor(S);todayRoom=roomOfRoute(S.plan?.selected);
 cFocus=Math.max(0,PLACES.findIndex(p=>p.id===(todayRoom||'library')));
 const lights=computeCampusLights({arrival:S.arrival,progress:S.progress,seenPlaces:S.seenPlaces,dream:S.dream});
 $$('.lit,.spot',stage).forEach(n=>n.remove());lit={};cBase={};spots=[];
 $('#cplate').alt=ui(TXT.campusAria);campus.setAttribute('aria-label',ui(TXT.school));
 for(const k of Object.keys(LIT_PIECES)){const im=document.createElement('img'),p=LIT_PIECES[k];im.className='lit';im.src=litSrc(k,S.dream);im.alt='';im.style.cssText=`left:${p.x*100}%;top:${p.y*100}%;width:${p.w*100}%;height:${p.h*100}%`;stage.append(im);lit[k]=im;cBase[k]=0;}
 PLACES.forEach((p,i)=>{
  const r=roomOf(p.id,S.dream),b=document.createElement('button');b.type='button';b.className='spot';b.style.cssText=`left:${PX(p.x)*100}%;top:${Y(p.y)*100}%`;b.innerHTML='<i></i>';
  b.setAttribute('aria-label',`${both(r.name)} — ${ui(p.does)}${beenTo(p.id,S)?` · ${ui(TXT.been)}`:''}${p.id===todayRoom?` · ${ui(TXT.todayMark)}`:''}`);
  b.addEventListener('click',()=>{if(cFocus===i)enterRoom(p.id);else cRail.to(i);});stage.append(b);spots.push(b);
  cBase[p.lit]=Math.max(cBase[p.lit],lights[p.id]?1:p.id===todayRoom?.42:0);
 });
 const r=$('#crail');r.setAttribute('aria-label',ui(TXT.places));
 put(r,PLACES.map(p=>riHtml(roomOf(p.id,S.dream).name,ui(p.does),{now:p.id===todayRoom})).join(''));
 if(!cRail){cRail=Rail(r,{onF:campusF,onPick:i=>enterRoom(PLACES[i].id)});}
 put($('#c-home'),`${CHEV}<span lang="ko">${esc(TXT.today.ko)}${small(TXT.today)}</span>`);
 put($('#c-me'),`<span><b lang="ko">${esc(S.student.name)}</b><small>${esc(ui(TXT.id))}</small></span>${S.student.face?`<img src="${esc(S.student.face)}" alt="">`:''}`);$('#c-me').setAttribute('aria-label',ui(TXT.id));
 const faces=PEOPLE_ORDER.filter(isMet).filter(id=>id!=='seoha').slice(0,3);
 put($('#c-people'),`<span class="faces">${faces.map(id=>`<img src="${personView(id,S.dream).face}" alt="">`).join('')}</span><span lang="ko">${esc(TXT.people.ko)}${small(TXT.people)}</span>`);
 layoutCampus();
}
// 첫 화면 한 줄: 사람 말이 있으면 얼굴 + 줄, 없으면 이유 한 줄(기능 글)만.
function renderHero(){
 const sp=heroSpeech=selectSchoolSpeech(speechArgs({surface:'campus'})),hero=$('#hero');
 const speaks=sp.status==='ready'&&sp.line;
 // 서하가 먼저 말하지 않아도(말 걸기를 껐거나 할 말이 없어도) 만난 뒤에는 물어볼 수 있다.
 const asker=speaks?sp.speaker:isMet('seoha')?'seoha':null;
 const reason=sp.reason?{...(S.plan?.reasonUi||{}),ko:sp.reason}:TXT.pick;
 // 이유가 이미 화면 언어 글이면(reasonUi[lang]이 reason과 같으면) 한 번만, 그 언어의 lang으로 보인다 — 같은 줄이 두 번 나오지 않게.
 const sameUi=S.lang!=='ko'&&!!sp.reason&&reason[S.lang]===sp.reason;
 const line=speaks?sp.line:sameUi?{show:'tr-first',tr:sp.reason,text:''}:lineOf({ko:reason.ko,en:reason.en||'',mn:reason.mn||''});
 put(hero,`${asker?`<button class="who" id="askopen" type="button" aria-label="${esc(asker==='seoha'?ui(TXT.askAria):ui(nameOf(asker)))}"><img src="${personView(asker,S.dream).face}" alt="">${speaks?kt(nameOf(asker)):`<span>${esc(ui(TXT.askAria))}</span>`}${NEXT}</button>`:''}<div class="hero-line">${lineHtml(line,'span',main=>`<h1><button type="button" id="herogo">${main}</button></h1>`)}</div>${sp.answers?`<div class="hero-a">${sp.answers.map((a,i)=>`<button type="button" data-a="${i}" lang="ko">${esc(a.ko)}${small(a)}</button>`).join('')}</div>`:''}`);
 $('#askopen')?.addEventListener('click',()=>asker==='seoha'?openAsk():enterRoom(SCHOOL_PEOPLE[asker].room));
 $('#herogo').addEventListener('click',goToday);
 $$('.hero-a button',hero).forEach(b=>b.addEventListener('click',()=>{host.answerExam(+b.dataset.a);if(sp.receipt){ackStop();said.add(sp.receipt);said.flush();}renderHero();}));
 if(topLayer()===campus)ack(sp,campus);
}
function goToday(){const sel=S.plan?.selected;if(!sel||!todayRoom){enterRoom(PLACES[cFocus].id);return;}const i=itemOfRoute(sel,S.dream);enterRoom(todayRoom,i>=0?i:null);}
function campusF(f){
 const n=PLACES.length;if(!n)return;
 const a=clamp(Math.floor(f),0,n-1),b=clamp(a+1,0,n-1),k=sm(clamp(f-a,0,1));
 const px=geo.l+lerp(PX(PLACES[a].x),PX(PLACES[b].x),k)*geo.w,dx=clamp((geo.W/2-px)*.05,-10,10);
 stage.style.transform=`translate3d(${dx.toFixed(1)}px,0,0) scale(1.04)`;
 const lead={};PLACES.forEach((p,i)=>{lead[p.lit]=Math.max(lead[p.lit]||0,clamp(1-Math.abs(i-f)*1.5,0,1));});
 for(const key of Object.keys(lit)){const o=Math.max(cBase[key]||0,lead[key]||0),el=lit[key];if(el._o!==o){el._o=o;el.style.opacity=o.toFixed(3);}}
 const near=clamp(Math.round(f),0,n-1);if(near!==cFocus){cFocus=near;tick();syncCampus();}
}
function syncCampus(){
 $$('.ri',$('#crail')).forEach((b,i)=>{b.classList.toggle('on',i===cFocus);b.tabIndex=i===cFocus?0:-1;if(i===cFocus)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
 spots.forEach((s,i)=>{s.classList.toggle('on',i===cFocus);s.tabIndex=-1;});
 const r=roomOf(PLACES[cFocus].id,S.dream);put($('#cgo'),`<b lang="ko">${esc(r.go.ko)}</b>${small(r.name)}${ARROW}`);
}
const campusUi=()=>[$('#hero'),$('.c-foot',campus),$('.c-top',campus)];
let played=false;
const intro=createTimeline();
/** 들어오는 움직임을 도중에 그만두면 그 자리에서 다 들어온 모양으로 둔다. */
function endIntro(){campus.classList.remove('hold');campusUi().forEach(el=>{el.style.opacity=1;});if(isOn(campus))cRail?.start();}
function showCampus(){campus.classList.add('on');layoutCampus();cRail.measure();cRail.to(cFocus,false);syncCampus();cRail.start();campusF(cFocus);}
async function playCampus(){
 const mine=epoch.token(),first=!calm&&!played;
 showCampus();setTop();
 // 들어오는 움직임 동안은 hold — 대사가 눈에 보인 뒤부터 1초를 센다.
 if(first){played=true;campus.classList.add('hold');}
 renderHero();
 if(!first)return;
 const playing=intro.start(),live=()=>mine()&&playing(),anim=(el,frames,opts)=>intro.play(el.animate(frames,opts));
 const saved={...cBase},focus=cFocus,onKeys=Object.keys(cBase).filter(k=>saved[k]===1),rest=Object.keys(cBase).filter(k=>saved[k]>0&&saved[k]<1);
 Object.keys(cBase).forEach(k=>{cBase[k]=0;lit[k]._o=null;lit[k].style.opacity=0;});campusUi().forEach(el=>{el.style.opacity=0;});cRail.stop();
 anim(stage,[{transform:'scale(1.09)'},{transform:'scale(1.04)'}],{duration:2200,easing:'cubic-bezier(.16,.7,.2,1)'});
 onKeys.forEach((k,i)=>intro.after(140+i*220,()=>anim(lit[k],[{opacity:0},{opacity:.9,offset:.14},{opacity:.2,offset:.24},{opacity:1}],{duration:560,fill:'forwards'})));
 await wait(700+onKeys.length*160);if(!live())return;
 rest.forEach(k=>anim(lit[k],[{opacity:0},{opacity:1}],{duration:800,easing:'ease-in-out',fill:'forwards'}));
 const [hero,foot,top]=campusUi(),rise=(el,ms,y)=>anim(el,[{opacity:0,transform:`translateY(${y}px)`},{opacity:1,transform:'none'}],{duration:ms,easing:'cubic-bezier(.22,.7,.2,1)'});
 hero.style.opacity=1;rise(hero,560,8);top.style.opacity=1;rise(top,420,0);
 await wait(380);if(!live())return;foot.style.opacity=1;rise(foot,480,12);
 await wait(320);if(!live())return;
 Object.assign(cBase,saved);Object.values(lit).forEach(el=>{el._o=null;el.getAnimations().forEach(a=>a.cancel());});cRail.start();campusF(focus);campus.classList.remove('hold');
 intro.end();setTimeout(()=>{if(mine()&&topLayer()===campus)cRail.nudge();},500);
}
function hideCampusUi(on){campus.classList.toggle('hold',on);campusUi().forEach(el=>{el.style.transition='opacity .2s';el.style.opacity=on?0:1;});}

// ══ 서하에게 묻기 ══
let askBack=null;
function openAsk(first='today'){
 const box=$('#ask');if(!box.hidden||enterRoom.busy)return;askBack=document.activeElement;
 const qs=[...ASK_QUESTIONS,ASK_BASIS];box.setAttribute('aria-label',ui(TXT.askAria));
 put(box,`<div class="ask-top"><img src="${personView('seoha').face}" alt=""><b lang="ko">${esc(callName().ko)}</b><span class="ask-kind">${esc(ui(TXT.fixedQ))}</span><button class="p-x" id="askx" type="button" aria-label="${esc(ui(TXT.close))}">${X}</button></div><div class="ask-q">${qs.map(o=>`<button type="button" data-q="${o.id}" aria-pressed="false"><b lang="ko">${esc(o.ko)}</b>${small(o)}</button>`).join('')}</div><div class="ask-a" id="aska" aria-live="polite"></div>`);
 $('#askx').addEventListener('click',closeAsk);$$('.ask-q button',box).forEach(b=>b.addEventListener('click',()=>askPick(b.dataset.q)));
 box.hidden=false;$('#askbg').hidden=false;for(const el of [cview,$('.pane',campus)])el.inert=true;
 askPick(first);
 if(!calm)box.animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:320,easing:'cubic-bezier(.22,.7,.2,1)'});
 box.focus({preventScroll:true});
}
function askPick(id){
 const box=$('#ask'),out=$('#aska');$$('.ask-q button',box).forEach(b=>{const on=b.dataset.q===id;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
 const a=askSeoha(id,{plan:S.plan,position:S.position,speech:heroSpeech,lang:S.lang,level:S.level,native:S.native,facts:S.facts});
 const say=o=>`<p class="a-ko" lang="ko">${esc(o.ko)}</p>${tr(o)&&tr(o)!==o.ko?`<p class="a-en" lang="${S.lang}">${esc(tr(o))}</p>`:''}`;
 if(a.kind==='facts'){
  put(out,`<p class="a-src">${esc(ui(TXT.fromRecord))}</p><ul class="a-facts">${a.facts.map(f=>`<li><b lang="ko">‘${esc(f.name)}’</b><span>${esc(ui(f.text))}</span></li>`).join('')}</ul><button class="a-more" id="askpos" type="button" lang="ko">${esc(a.more.ko)}${small(a.more)}</button>`);
  $('#askpos').addEventListener('click',()=>{closeAsk();openPaper('position');});return;
 }
 if(a.kind==='mute'){
  put(out,`${say(a.line)}<p class="a-note" lang="ko">${esc(a.note.ko)}${small(a.note)}</p>`);
  if(a.moment&&!S.settings.mutedMoments.includes(a.moment)){S.settings.mutedMoments=[...S.settings.mutedMoments,a.moment];host.setMuted(S.settings.mutedMoments);ackStop();const was=heroSpeech;renderHero();if(heroSpeech.status!=='ready')heroSpeech={...was,moment:null,basis:null};}
  return;
 }
 put(out,`${say(a.line)}${a.action?`<button class="p-go" id="askgo" type="button"><b lang="ko">${esc(roomOf(todayRoom,S.dream)?.go.ko||TXT.start.ko)}</b>${small(roomOf(todayRoom,S.dream)?.name||TXT.start)}${ARROW}</button>`:''}`);
 $('#askgo')?.addEventListener('click',()=>{closeAsk();goToday();});
}
function closeAsk(){const box=$('#ask');if(box.hidden)return;box.hidden=true;$('#askbg').hidden=true;for(const el of [cview,$('.pane',campus)])el.inert=false;(askBack?.isConnected?askBack:$('#askopen')||$('#herogo'))?.focus?.({preventScroll:true});}

// ══ 자리 ══
let cur=null,rRail=null,rFocus=0,engaged=false,engage=0,rRaf=0,rBack=null,camF=0,rVoice=false;
const rv=()=>$('.rview',room);
const footH=()=>{if(WIDE.matches)return 0;const f=$('.r-foot',room);return f?f.offsetHeight*.72:0;};
function wideCam(r){const W=rv().clientWidth,H=rv().clientHeight,s=Math.max(W/r.w,H/r.h);return {s,x:clamp(W/2-r.fx*s,W-r.w*s,0),y:clamp(H*.4-r.fy*s,Math.min(0,H-r.h*s-footH()),0)};}
function camFor(r,it){const W=rv().clientWidth,H=rv().clientHeight,s=Math.max(W/r.w,H/r.h)*(it.z||1.12);return {s,x:clamp(W/2-(it.cx??it.x)*s,W-r.w*s,0),y:clamp(H*(it.ty??.38)-it.y*s,Math.min(0,H-r.h*s-footH()),0)};}
function roomF(f){
 if(!cur)return;camF=f;
 const n=cur.items.length,a=clamp(Math.floor(f),0,n-1),b=clamp(a+1,0,n-1),k=sm(clamp(f-a,0,1)),A=camFor(cur,cur.items[a]),B=camFor(cur,cur.items[b]),w=wideCam(cur);
 const cam={s:lerp(w.s,lerp(A.s,B.s,k),engage),x:lerp(w.x,lerp(A.x,B.x,k),engage),y:lerp(w.y,lerp(A.y,B.y,k),engage)};
 $('.rstage',room).style.transform=`translate3d(${cam.x.toFixed(2)}px,${cam.y.toFixed(2)}px,0) scale(${cam.s.toFixed(4)})`;
 const beam=$('.beam',room),ia=cur.items[a],ib=cur.items[b];
 beam.style.setProperty('--bx',(cam.x+lerp(ia.x,ib.x,k)*cam.s).toFixed(1)+'px');beam.style.setProperty('--by',(cam.y+lerp(ia.y,ib.y,k)*cam.s).toFixed(1)+'px');beam.style.setProperty('--br',(lerp(ia.r||200,ib.r||200,k)*cam.s).toFixed(1)+'px');beam.style.opacity=engage.toFixed(3);
 const near=clamp(Math.round(f),0,n-1);if(near!==rFocus){rFocus=near;tick();syncRoom(true);}
}
function setSay(line,swap){const box=$('.say',room);if(!box)return;const draw=()=>{put($('.say-t',box),lineHtml(line));box.classList.remove('swap');};clearTimeout(setSay.t);if(!swap||calm){draw();return;}box.classList.add('swap');setSay.t=setTimeout(draw,150);}
const itemLine=it=>lineOf(rVoice?it.say:it.name);
function syncRoom(say){
 $$('.ri',room).forEach((b,i)=>{b.classList.toggle('on',i===rFocus);b.tabIndex=i===rFocus?0:-1;if(i===rFocus)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
 const it=cur.items[rFocus],fm=firstMeet(it,S.arrival),start=$('.start',room);
 start.setAttribute('aria-label',`${both(it.name)} — ${ui(fm?fm.action:TXT.start)}`);$('.start small',room).textContent=ui(fm?fm.action:TXT.start);
 const meet=$('.meet',room);meet.hidden=!fm||!engaged;if(fm)meet.textContent=ui(fm.text);
 if(say)setSay(itemLine(it),true);
}
function engageNow(){if(engaged)return;engaged=true;syncRoom(true);if(calm){engage=1;roomF(camF);return;}const t0=performance.now(),from=engage,mine=cur;(function step(at){if(cur!==mine)return;const k=clamp((at-t0)/760,0,1);engage=lerp(from,1,k*k*(3-2*k));roomF(camF);if(k<1)rRaf=requestAnimationFrame(step);})(t0);}
function openRoom(id,{i=null,onBack,same=false}={}){
 const r=roomOf(id,S.dream);if(!r)return;
 if(!same)place.bump();
 clearTimeout(openRoom.t);cancelAnimationFrame(rRaf);ackStop();
 const firstVisit=!S.seenPlaces.includes(id);
 if(firstVisit){S.seenPlaces=[...S.seenPlaces,id];host.markSeen(id);const p=PLACES.find(x=>x.id===id);if(p)cBase[p.lit]=1;}
 const todayItem=todayRoom===id?itemOfRoute(S.plan?.selected,S.dream):-1;
 cur=r;rFocus=i!=null?clamp(i,0,r.items.length-1):todayItem>=0?todayItem:Math.min(1,r.items.length-1);engaged=i!=null;engage=engaged?1:0;rBack=onBack;
 const who=r.who,voice=speaksUp(who);rVoice=voice;
 const sp=selectSchoolSpeech(speechArgs({surface:'room',npcId:who,facts:{room:id,firstVisit}}));
 const first=sp.status==='ready'?sp.line:lineOf(voice?r.hello:r.place);
 room.setAttribute('aria-label',both(r.name));
 put(room,`<div class="view rview"><div class="rstage" data-st="width:${r.w}px;height:${r.h}px"><img src="${r.photo}" alt="${esc(ui(r.name))}">${r.items.map(it=>`<button class="hit" type="button" tabindex="-1" data-st="left:${it.x-it.r*.8}px;top:${it.y-it.r*.8}px;width:${it.r*1.6}px;height:${it.r*1.6}px" aria-label="${esc(both(it.name))}"></button>`).join('')}</div><div class="beam"></div></div>
  <div class="pane"><header class="r-top"><button class="r-back" type="button" aria-label="${esc(`${both(r.name)} — ${ui(TXT.leave)}`)}">${CHEV}<b lang="ko">${esc(r.name.ko)}</b>${small(r.name)}</button></header>
  <div class="r-foot"><div class="say" aria-live="polite">${voice?`<img src="${personView(who,S.dream).face}" alt="">`:''}<div>${voice?`<span class="nm" lang="ko">${esc(nameOf(who).ko)}</span>`:''}<div class="say-t">${lineHtml(first)}</div><p class="meet" hidden></p></div><button class="start" type="button"><i>${ARROW}</i><small></small></button></div>
  <div class="rail" id="rrail" role="group" aria-label="${esc(both(r.name))}">${r.items.map((it,k)=>riHtml(it.name,tr(it.name),{now:k===todayItem,dot:true,stamp:stampOf(it)})).join('')}</div></div></div>`);
 room.style.setProperty('--pc',SCHOOL_PEOPLE[who].color);room.classList.add('on');
 rRail?.destroy();rRail=Rail($('#rrail'),{onF:roomF,onPick:i=>startItem(i),onTouch:()=>engageNow()});
 rRail.measure();rRail.to(rFocus,false);
 $('.r-back',room).addEventListener('click',leaveRoom);$('.start',room).addEventListener('click',()=>startItem(rFocus));
 $$('.hit',room).forEach((b,k)=>b.addEventListener('click',()=>{engageNow();if(k===rFocus)startItem(k);else rRail.to(k);}));
 camF=rFocus;syncRoom(false);
 if(i!=null)setSay(itemLine(r.items[rFocus]),false);
 else if(calm){engaged=false;engage=0;}
 rRail.start();roomF(rFocus);
 if(!calm&&i==null)openRoom.t=setTimeout(()=>{if(cur===r&&!engaged&&topLayer()===room){const keep=first;engageNow();setSay(keep,false);setTimeout(()=>{if(cur===r)rRail.nudge();},820);}},1100);
 setTop();room.focus({preventScroll:true});if(i==null)ack(sp,room);
}
addEventListener('resize',()=>{if(S&&isOn(campus)){layoutCampus();campusF(cRail.read());}if(cur)roomF(camF);});
// 줄에서 고른 그 물건을 연다 — 사진이 아직 따라오는 중이어도 앞 물건을 열지 않는다.
function startItem(i=rFocus){const it=cur?.items[i];if(!it)return;if(i!==rFocus)rRail?.to(i);openItem(cur.id,it);}
function leaveRoom(){
 if(!cur||leaveRoom.busy)return;leaveRoom.busy=true;place.bump();const back=rBack,mine=epoch.token();clearTimeout(openRoom.t);cancelAnimationFrame(rRaf);rRail?.stop();ackStop();
 const finish=()=>{room.classList.remove('on');cur=null;leaveRoom.busy=false;room.innerHTML='';};
 if(calm){finish();back?.();setTop();return;}
 const v=$('#veil');v.animate([{opacity:0},{opacity:1}],{duration:200,fill:'forwards',easing:'ease-in'}).finished.then(()=>{if(!mine())return;finish();back?.();setTop();v.getAnimations().forEach(a=>a.cancel());v.animate([{opacity:1},{opacity:0}],{duration:360,easing:'ease-out'});}).catch(()=>{});
}
function backToCampus(){
 place.bump();
 const at=cFocus;buildCampus();cFocus=clamp(at,0,PLACES.length-1);showCampus();hideCampusUi(false);stage.getAnimations().forEach(a=>a.cancel());
 if(!calm)stage.animate([{transform:'scale(1.22)'},{transform:'scale(1.04)'}],{duration:560,easing:'cubic-bezier(.22,.7,.2,1)'});
 setTop();renderHero();$('#crail .ri.on')?.focus({preventScroll:true});
}
async function enterRoom(id,i=null){
 if(enterRoom.busy)return;enterRoom.busy=true;ackStop();const mine=epoch.token();
 const at=PLACES.findIndex(x=>x.id===id);if(at>=0){cFocus=at;}
 const p=PLACES[cFocus];
 if(calm){await reading;if(!mine())return;cRail.stop();openRoom(id,{i,onBack:backToCampus});enterRoom.busy=false;return;}
 cRail.stop();hideCampusUi(true);campus.inert=true;
 const bx=geo.l+PX(p.x)*geo.w,by=geo.t+Y(p.y)*geo.h,ox=geo.l+geo.w/2,oy=geo.t+.62*geo.h,zs=2.5;
 const a=stage.animate([{transform:stage.style.transform},{transform:`translate3d(${(geo.W/2-ox-zs*(bx-ox)).toFixed(1)}px,${(geo.H*.46-oy-zs*(by-oy)).toFixed(1)}px,0) scale(${zs})`}],{duration:580,easing:'cubic-bezier(.6,.02,.8,.3)',fill:'forwards'});
 const v=$('#veil');v.animate([{opacity:0},{opacity:0,offset:.5},{opacity:1}],{duration:560,fill:'forwards'});
 try{await a.finished;}catch{/* 화면이 바뀌어 그만둠 */}
 // 움직이는 동안 새 기록을 읽기 시작했으면 다 읽고 본다. 그 사이 주인이 바뀌었으면 들어가지 않는다(앞사람의 「가 본 곳」이 남지 않게).
 await reading;
 if(!mine())return;
 openRoom(id,{i,onBack:backToCampus});a.cancel();v.getAnimations().forEach(x=>x.cancel());v.animate([{opacity:1},{opacity:0}],{duration:420,easing:'ease-out'});
 enterRoom.busy=false;
}

// ── 물건 열기 ── 학교 안에서 여는 것(panel)과 host가 여는 것. 열 데가 없으면 막힌 단추 대신 안내판을 연다.
const OWN=new Set(['topik4','keep4','mock','settings']);
// 그 물건이 오늘 추천 자리(「오늘」 표시)인가.
function isTodayItem(roomId,it){
 const sel=S.plan?.selected;if(!sel||roomOfRoute(sel)!==roomId)return false;
 const r=roomOf(roomId,S.dream),idx=r?r.items.findIndex(x=>itemId(x)===itemId(it)):-1;
 return idx>=0&&itemOfRoute(sel,S.dream)===idx;
}
async function openItem(roomId,it,{planTried=false}={}){
 const key=itemId(it);if(!S.visited.includes(key)){S.visited=[...S.visited,key];host.markVisited(key);}
 if(S.native&&it.phoneOnly){toast(ui(TXT.phone));return;}
 // 「오늘」 표시 물건은 앱의 오늘 추천을 먼저 연다. 여는 곳이 없을 때(unavailable)만 학교 종이 · 물건 길로 넘어가고, 사라진 추천(stale)이면 아무것도 대신 열지 않는다.
 if(!planTried&&isTodayItem(roomId,it)){
  const sel=S.plan.selected;place.bump();
  const mine=here(),r=await openOver({kind:'plan',token:sel.token||sel.id,selected:sel});
  if(!mine()||trouble(r)||!r.unavailable||r.stale)return;
 }
 if(it.panel&&OWN.has(it.panel)){openPaper(it.panel,{section:it.route.section});return;}
 place.bump();
 const mine=here(),r=await openOver({...it.route,room:roomId,item:key});
 if(!mine())return;
 if(trouble(r))return;
 if(r.unavailable){if(it.panel)openPaper(it.panel);else openPaper('brief',{item:it,room:roomId});}
}
// 못 연 까닭을 한 줄로 알린다. 알렸으면 true. unavailable(여는 곳 없음)은 부른 쪽이 다른 길을 낸다.
function trouble(r){if(r.phoneOnly){toast(ui(TXT.phone));return true;}if(r.error){toast(ui(TXT.fail));return true;}return false;}
// 앱은 학교 위에 제 화면(서울행, 오늘 추천, 연습, 「준비 중」 안내 등)을 연다. 학교 틀은 그 밑에 그대로 살아 있으니, 열기 전에 오늘의 하루 입체판의 목소리와 마이크를 거둔다.
// 그림은 앱 화면이 학교 틀을 덮는 동안 입체판이 스스로 쉬고, 걷히면 다시 돈다(today.mjs의 covered).
async function openOver(req){try{t3?.pause();}catch{}return host.open(req);}
async function startToday(){
 const sel=S.plan?.selected;if(!sel){openDoor();return;}
 place.bump();
 const mine=here(),r=await openOver({kind:'plan',token:sel.token||sel.id,selected:sel});
 // stale = 고른 추천이 그사이 계획에서 사라졌다 — 옛 추천의 자리 물건을 열지 않고 새로 읽은 오늘의 하루에 머문다.
 if(!mine()||trouble(r)||!r.unavailable||r.stale)return;
 const id=roomOfRoute(sel),i=itemOfRoute(sel,S.dream);
 if(id&&i>=0)openItem(id,roomOf(id,S.dream).items[i],{planTried:true});else openDoor();
}

// ══ 종이(자리 안에서 열리는 화면) ══
let panel=null;
async function openPaper(id,opts={},{keepScroll=false}={}){
 place.bump();
 const again=isOn(paper),had=again&&$('#ppbody').contains(document.activeElement);
 if(panel){panel.ctl?.destroy?.();}
 const back=again?panel?.focus:document.activeElement;
 panel={id,opts,ctl:null,focus:back};
 // 같은 종이를 다시 그릴 때는 보던 자리를 지킨다.
 const body=$('#ppbody'),at=keepScroll&&again?body.scrollTop:0;body.className=`pp-body pp-${id}`;body.scrollTop=0;
 put($('#ppback'),CHEV);$('#ppback').setAttribute('aria-label',ui(TXT.close));
 paper.classList.add('on');setTop();
 if(!again&&!calm)paper.animate([{transform:'translateY(24px)',opacity:0},{transform:'none',opacity:1}],{duration:280,easing:'cubic-bezier(.22,.7,.2,1)'});
 const mine=panel;
 if(['topik4','keep4','mock','position'].includes(id)){
  title(id==='keep4'?K4.title:id==='mock'?T4.mock:id==='position'?TXT.position:T4.title);
  if(id==='keep4'){mountKeep(opts);}else{
   put(body,`<p class="pp-wait">${esc(ui(TXT.loading))}</p>`);
   try{const bank=await loadBank();if(panel!==mine)return;PANELS[id](body,bank,opts);}
   catch{if(panel!==mine)return;put(body,`<p class="pp-wait">${esc(ui(TXT.fail))}</p><button type="button" class="ink" id="ppretry"><b>${esc(ui(TXT.retry))}</b></button>`);$('#ppretry').addEventListener('click',()=>openPaper(id,opts));}
  }
 }else PANELS[id]?.(body,opts);
 if(panel!==mine)return;
 if(at)body.scrollTop=at;
 if(!again||(had&&panel===mine&&!$('#ppbody').contains(document.activeElement)))paper.focus({preventScroll:true});
}
const title=o=>{put($('#pptitle'),`<span lang="ko">${esc(o.ko)}</span>${small(o)}`);};
const titleText=(text,lang)=>{put($('#pptitle'),`<span lang="${lang||S.lang}">${esc(text)}</span>`);};
function closePaper(){
 if(!isOn(paper))return;if(panel?.ctl?.back?.())return;
 place.bump();
 let focus=panel?.focus;panel?.ctl?.destroy?.();panel=null;paper.classList.remove('on');$('#ppbody').innerHTML='';setTop();
 if(topLayer()===campus)renderHero();
 // 종이가 열린 사이 홈을 다시 그렸으면(기록이나 시험 달력이 새로 옴) 종이를 연 「내 4급」 단추는 새로 그린 같은 단추로 돌아간다.
 // 「4급 따기」로 들어와 발표일을 적은 뒤처럼 같은 단추가 없어졌으면 그 칸의 첫 단추로 간다.
 if(focus&&!focus.isConnected&&focus.dataset?.k4)focus=$(`[data-k4="${focus.dataset.k4}"]`,home)||$('[data-k4]',home);
 (focus?.isConnected&&!focus.closest('[inert]')?focus:$('.start',room)||$('#herogo'))?.focus?.({preventScroll:true});
}
$('#ppback').addEventListener('click',closePaper);
let aidedSeen=createAided();
const t4ctx=(bank,extra={})=>{const mine=epoch.token();return {bank,aided:aidedSeen,lang:S.lang,dream:S.dream,answers:()=>S.topik4.answers,now,today,audioBase:host.audioBase,toast,onTitle:(text,lang)=>titleText(text,lang),
 // 남긴 것만 기록에 더한다. 못 남긴 답을 화면에서만 푼 것으로 세지 않고, 주인이 바뀐 뒤에는 남기지 않는다.
 async record(row){
  if(!mine())return false;
  const r=await host.recordTopik4(row);
  if(failed(r))return false;
  if(mine()){S.topik4.answers=[...S.topik4.answers.filter(x=>!(x.itemId===row.itemId&&x.at===row.at)),row];S.progress={...S.progress,topik4:(Number(S.progress.topik4)||0)+1};}
  return true;
 },...extra};};
// 주인마다 하나인 저장 줄의 열쇠 — 4급 지키기를 닫았다 열어도 같은 줄에 선다.
const keepScopes=new Map();
const keepScope=owner=>{if(!keepScopes.has(owner))keepScopes.set(owner,{});return keepScopes.get(owner);};
// 내 4급 자세히(keep4-view.mjs): 홈 칸과 같은 keep4Model을 읽는다. 저장 뒤에는 host.state()를 다시 읽어 칸과 자세히가 같은 값을 말한다.
let k4cal=null;const k4calReady=loadTopikCalendar().then(c=>{k4cal=c;return c;},()=>null);
function mountKeep(opts={}){const mine=epoch.token();panel.ctl=mountKeep4($('#ppbody'),{lang:S.lang,keep4:()=>S.keep4,calendar:()=>k4cal,dueCount:()=>S.facts.dueCount||0,host,today:()=>S.keep4?.today||today(),toast,canDownload:!cannotDownload(),focusGet4:opts.get4===true,
 examDate:()=>S.goal?.examDate||null,onTitle:()=>title(K4.title),onReload:async()=>{if(!mine())return;reload();await reading;},onPractice:()=>openPaper('topik4'),onMock:()=>openPaper('mock'),onWeek:()=>openPaper('week'),onReview:()=>openPaper('review'),
 // 앱 안 실전 모의(HOST.md 「앱 안 실전 모의」): 시트는 호스트(월드 틀)가 띄운다. fullMock 값은 그 길을 아는 호스트만 싣고, 없으면 「내 4급」이 웹 줄을 낸다.
 fullMock:()=>S.fullMock,onFullMock:async(from,canNew)=>{if(!mine())return;const r=await openOver({kind:'fullMock',from,canNew:canNew===true});if(mine()&&(r?.unavailable||r?.error))toast(ui(TXT.fail));}});}
const saveNote=r=>{if(failed(r))toast(ui(TXT.notSaved));else toast(ui(TXT.saved));};
const choice=(on,attrs,o,extra='')=>`<button type="button" class="opt${on?' on':''}" aria-pressed="${on}" ${attrs}>${extra}<b data-t="${esc(typeof o==='string'?o:ui(o))}">${esc(typeof o==='string'?o:ui(o))}</b></button>`;
const PANELS={
 topik4(body,bank,opts){panel.ctl=mountTopik4(body,t4ctx(bank,{section:opts.section,formId:opts.formId}));},
 mock(body,bank){panel.ctl=mountMock(body,t4ctx(bank,{onTitle:()=>title(T4.mock),onForm:formId=>openPaper('topik4',{formId})}));},
 position(body,bank){
  title(TXT.position);const sum=bankSummary(bank,cleanAnswers(S.topik4.answers,bank));
  put(body,`<div class="slim">${S.position.length?`<ul class="rows">${S.position.map(r=>`<li><b lang="ko">‘${esc(r.name)}’</b><span>${esc(STATUS_TEXT[r.status]?ui(STATUS_TEXT[r.status]):'')}</span></li>`).join('')}</ul>`:`<p class="k-why">${esc(ui(TXT.positionNone))}</p>`}
   <h2>${esc(ui(TXT.positionForms))}</h2><dl class="t4-sum">${STATUSES.map(s=>`<div class="s-${s.id}${sum[s.id]?'':' nil'}"><dt>${esc(ui(s.name))}</dt><dd>${sum[s.id]}</dd></div>`).join('')}</dl><div class="q-next"><button type="button" class="ink" id="pcheck"><b>${esc(ui(TXT.check))}</b>${ARROW}</button><button type="button" class="line-btn" id="pforms">${esc(ui(T4.title))}</button></div></div>`);
  $('#pcheck').addEventListener('click',async()=>{const mine=here(),r=await host.open({kind:'diagnostic'});if(!mine()||trouble(r))return;if(r.unavailable)openPaper('mock');});$('#pforms').addEventListener('click',()=>openPaper('topik4'));
 },
 settings(body){
  title(TXT.settings);
  put(body,`<div class="slim sets"><section><h2>${bothHtml(TXT.lang)}</h2><div class="opts">${Object.entries(LANG_NAMES).map(([k,n])=>choice(S.lang===k,`data-set="lang" data-v="${k}" lang="${k}"`,n)).join('')}</div></section>
   <section><h2>${esc(ui(TXT.dream))}</h2><div class="opts dreams">${['idol','actor'].map(k=>choice(S.dream===k,`data-set="dream" data-v="${k}"`,DREAMS[k],`<img src="${roomOf('stage',k).photo}" alt="">`)).join('')}</div><p class="note">${esc(ui(S.arrival?.dreamLocked?TXT.dreamLocked:TXT.dreamNote))}</p></section>
   <section><h2>${esc(ui(TXT.peopleOn))}</h2><div class="opts">${choice(S.settings.peopleEnabled,'data-set="people" data-v="on"',TXT.on)}${choice(!S.settings.peopleEnabled,'data-set="people" data-v="off"',TXT.off)}</div><p class="note">${esc(ui(TXT.peopleNote))}</p></section>
   <section><h2>${esc(ui(TXT.muted))}</h2>${S.settings.mutedMoments.length?`<ul class="rows">${S.settings.mutedMoments.map(m=>`<li><b>${esc(ui(MOMENT_NAMES[m])||m)}</b><button type="button" class="link" data-set="restore" data-v="${esc(m)}">${esc(ui(TXT.restore))}</button></li>`).join('')}</ul>`:`<p class="note">${esc(ui(TXT.mutedNone))}</p>`}</section>
   <section><h2>${esc(ui(TXT.level))}</h2><div class="opts">${Object.keys(LEVEL_NAMES).map(k=>choice(S.level===k,`data-set="level" data-v="${k}"`,LEVEL_NAMES[k])).join('')}</div></section>
   <section><h2>${esc(ui(TXT.sound))}</h2><div class="opts">${choice(S.settings.sound,'data-set="sound" data-v="on"',TXT.on)}${choice(!S.settings.sound,'data-set="sound" data-v="off"',TXT.off)}</div></section>
   <section class="ends"><button type="button" class="line-btn" data-set="id">${esc(ui(TXT.idCard))}</button>${host.kind==='dev'?'':`<button type="button" class="line-btn" data-set="account">${esc(ui(TXT.account))}</button>`}</section></div>`);
  $$('[data-set]',body).forEach(b=>b.addEventListener('click',async()=>{
   const {set,v}=b.dataset;let r={ok:true};
   if(set==='lang'){S.lang=v;r=await host.setLang(v);}
   else if(set==='dream'){r=await host.setDream(v);if(r?.locked){toast(ui(TXT.dreamLocked));return;}S.dream=v;S.arrival={...S.arrival,dream:v};}
   else if(set==='people'){S.settings.peopleEnabled=v==='on';r=await host.setPeopleEnabled(v==='on');}
   else if(set==='level'){S.level=v;r=await host.setLevel(v);}
   else if(set==='sound'){setSound(v==='on');}
   else if(set==='restore'){S.settings.mutedMoments=S.settings.mutedMoments.filter(m=>m!==v);r=await host.setMuted(S.settings.mutedMoments);}
   else if(set==='id'){openPaper('id');return;}
   else if(set==='account'){const o=await host.open({kind:'settings'});if(o.unavailable||o.error)toast(ui(TXT.fail));return;}
   if(failed(r))toast(ui(TXT.notSaved));
   refresh();$(`[data-set="${set}"][data-v="${CSS.escape(v)}"]`,body)?.focus({preventScroll:true});
  }));
 },
 goal(body){
  title(TXT.goal);
  const known=S.goal.examDate?null:S.goal.known;
  put(body,`<div class="slim sets"><section><h2>${esc(ui(TXT.goalQ))}</h2><div class="opts wrap">${GOALS.map(([k,o])=>choice(S.goal.goal===k,`data-goal="${k}"`,o)).join('')}</div></section><label class="field"><span>${esc(ui(TXT.examDate))}</span><input type="date" id="gdate" min="${esc(today())}" value="${esc(S.goal.examDate||'')}"><small>${esc(ui(TXT.examNote))}</small></label>${known?`<div class="field" id="gknown"><span>${esc(keepDate(known.day,S.lang))}</span><small>${esc(known.say)}</small><div class="k-acts"><button type="button" class="line-btn" data-known="use"><b>${esc(ui(TXT.useDay))}</b></button><button type="button" class="link" data-known="skip">${esc(ui(TXT.skipDay))}</button></div></div>`:''}</div>`);
  const settled=()=>{S.goal={...S.goal,known:null};$('#gknown')?.remove();}; // 날을 적으셨거나 쓰지 않으시겠다고 하셨으면 다른 앱의 날은 거둔다
  // 바뀐 칸만 보낸다 — 목표만 눌렀는데 화면에 남은 옛 날짜를 계정에 다시 쓰지 않게.
  // 틀의 답을 받은 뒤에만 화면을 바꾼다. 앱의 학습 목표 창을 열었으면(opened) 아직 저장한 것이 아니니 토스트도 고른 표시도 두지 않는다 — 창이 닫히면 returned()가 다시 그린다.
  // 저장하지 못하면 undo로 화면 칸을 마지막으로 저장된 값에 되돌린다. 날짜 칸에 못 적은 날짜가 남아 저장된 것처럼 보이지 않게.
  const save=async(patch,mark,undo)=>{const mine=here(),r=await host.saveGoal(patch);if(r?.opened)return;if(failed(r)){if(mine())undo?.();saveNote(r);return;}
   S.goal={...S.goal,...patch};S.facts={...S.facts,examDate:S.goal.examDate||null};if('examDate' in patch)settled();if(mine())mark?.();saveNote(r);};
  $$('[data-goal]',body).forEach(b=>b.addEventListener('click',()=>save({goal:b.dataset.goal},()=>$$('[data-goal]',body).forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on));}))));
  $('#gdate').addEventListener('change',e=>save({examDate:e.target.value||null},null,()=>{e.target.value=S.goal.examDate||'';}));
  $('[data-known="use"]',body)?.addEventListener('click',()=>save({examDate:known.day},()=>{$('#gdate').value=known.day;$('#gdate').focus();}));
  $('[data-known="skip"]',body)?.addEventListener('click',()=>{void host.skipDay?.();settled();$('#gdate').focus();});
 },
 id(body){
  title(TXT.idCard);
  put(body,`<div class="slim"><div class="bigid"><header lang="ko">${esc(TXT.school.ko)}<small lang="en">Saesol University</small></header>${S.student.face?`<img src="${esc(S.student.face)}" alt="">`:''}<dl><div><dt>${esc(ui(TXT.name))}</dt><dd lang="ko">${esc(S.student.name)}${S.student.nameUi&&S.student.nameUi!==S.student.name?`<small lang="${S.lang}">${esc(S.student.nameUi)}</small>`:''}</dd></div><div><dt>${esc(ui(TXT.dream))}</dt><dd>${esc(ui(DREAMS[S.dream]))}</dd></div></dl><u></u></div>${S.student.name?'':`<p class="note">${esc(ui(TXT.idNone))}</p>`}<div class="q-next"><button type="button" class="line-btn" id="idset">${esc(ui(TXT.change))}</button></div></div>`);
  $('#idset').addEventListener('click',()=>openPaper('settings'));
 },
 week(body){
  title(TXT.week);
  put(body,`<div class="slim">${S.week.length?`<ul class="rows go">${S.week.map((w,i)=>`<li><button type="button" data-w="${i}"><b lang="ko">${w.today?`<i class="tdot"></i><span class="sr" lang="${S.lang}">${esc(ui(TXT.todayMark))}</span>`:''}${esc(w.name?.ko||'')}</b>${small(w.name)}${ARROW}</button></li>`).join('')}</ul>`:`<p class="k-why">${esc(ui(TXT.weekNone))}</p><div class="q-next"><button type="button" class="ink" id="wgoal"><b>${esc(ui(TXT.goal))}</b>${ARROW}</button></div>`}</div>`);
  $('#wgoal')?.addEventListener('click',()=>openPaper('goal'));
  // 이번 주 계획의 「시험처럼 풀기」는 앱의 자기 급수 모의고사가 먼저다(없을 때만 학교 4급 모의고사 종이). 도서관 물건의 4급 모의고사는 그대로 학교 안에서 연다.
  $$('[data-w]',body).forEach(b=>b.addEventListener('click',async()=>{const w=S.week[+b.dataset.w];if(!w)return;const mine=here(),own=OWN.has(w.panel)&&w.panel!=='mock';if(w.panel&&(own||PANELS[w.panel])){if(!own){const r=await host.open(w.route);if(!mine()||trouble(r)||!r.unavailable)return;}openPaper(w.panel,{section:w.route?.section});return;}const r=await host.open(w.route);if(mine()&&!trouble(r)&&r.unavailable)toast(ui(TXT.fail));}));
 },
 review(body){
  title(TXT.review);let i=0,busy=false;
  const draw=()=>{const w=S.due[i];
   if(!w){put(body,`<div class="slim"><p class="k-why">${esc(ui(TXT.reviewNone))}</p><div class="q-next"><button type="button" class="line-btn" id="rforms">${esc(ui(T4.title))}</button></div></div>`);$('#rforms').addEventListener('click',()=>openPaper('topik4'));return;}
   put(body,`<div class="slim rev"><p class="note">${esc(ui(TXT.reviewTap))}</p><button type="button" class="rev-card" aria-expanded="false"><b lang="ko">${esc(w.ko)}</b><span hidden lang="${S.lang==='ko'?'en':S.lang}">${esc(S.lang==='ko'?w.en:w[S.lang]||w.en||'')}</span></button><div class="q-next"><button type="button" class="ink" data-r="got"><b>${esc(ui(TXT.got))}</b></button><button type="button" class="line-btn" data-r="later">${esc(ui(TXT.later))}</button></div></div>`);
   const card=$('.rev-card',body);card.addEventListener('click',()=>{const s=$('span',card);s.hidden=!s.hidden;card.setAttribute('aria-expanded',String(!s.hidden));});
   $$('[data-r]',body).forEach(b=>b.addEventListener('click',async()=>{
    if(busy)return;
    if(b.dataset.r==='got'){
     // 남긴 것이 확인된 뒤에만 다음 장으로 간다. 그 사이 기록을 새로 읽었거나 종이를 떠났으면 화면 값은 건드리지 않는다.
     busy=true;const state=S,mine=epoch.token(),sheet=panel,bad=failed(await host.reviewDone(w.ko));busy=false;
     if(!mine())return;
     if(bad){toast(ui(TXT.fail));return;}
     if(S!==state)return;
     S.facts={...S.facts,dueCount:Math.max(0,(S.facts.dueCount||0)-1)};
     if(panel!==sheet){S.due=S.due.filter(x=>x!==w);return;}
    }
    const next=reviewStep(S.due,i,b.dataset.r);S.due=next.due;i=next.i;if(next.close){closePaper();return;}draw();$('.rev-card',body)?.focus({preventScroll:true});}));};
  draw();
 },
 // 선택지는 WORLD 알림 정책(world-reminders REMINDER_POLICY.hours)과 같다: 알아서(최근 공부 시간대 · 없으면 저녁 7시) · 오전 9시 · 낮 12시 · 오후 3시 · 저녁 6시 · 저녁 8시 · 안 받음.
 // 조용한 시간(21시~9시)은 고를 수 없다.
 reminder(body){
  title(TXT.reminder);const label=h=>REMINDER_LABELS[h];
  const cur=S.reminder?.hour===null?'auto':S.reminder?.hour,key=b=>b.dataset.h==='auto'?'auto':+b.dataset.h;
  put(body,`<div class="slim sets"><section><h2>${esc(ui(TXT.reminderQ))}</h2><div class="opts wrap">${choice(cur==='auto','data-h="auto"',TXT.reminderAuto)}${REMINDER_SLOTS.map(h=>choice(cur===h,`data-h="${h}"`,label(h))).join('')}${choice(cur===0,'data-h="0"',TXT.none)}</div></section></div>`);
  $$('[data-h]',body).forEach(b=>b.addEventListener('click',async()=>{S.reminder={hour:key(b)};$$('[data-h]',body).forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on));});saveNote(await host.saveReminder(S.reminder));}));
 },
 brief(body,{item:it,room:id}){
  const r=roomOf(id,S.dream),say=sayOf(it,isMet(r.who));title(it.name);
  put(body,`<div class="slim brief"><img src="${r.photo}" alt=""><p class="k-why" lang="ko">${esc(say.ko)}</p>${small(say)}<p class="note">${esc(ui(TXT.brief))}<br>${esc(ui(TXT.briefInstead))}</p><div class="q-next"><button type="button" class="ink" id="bforms"><b>${esc(ui(T4.title))}</b>${ARROW}</button></div></div>`);
  $('#bforms').addEventListener('click',()=>openPaper('topik4'));
 },
};
// 언어 · 꿈 · 사람 말이 바뀌면 뒤의 화면까지 바로 다시 그린다.
function refresh({paper:how='redraw'}={}){
 document.documentElement.lang=S.lang;document.title=S.lang==='ko'?TXT.school.ko:`${TXT.school.ko} · ${TXT.school[S.lang]}`;
 const at=cFocus;buildCampus();cFocus=clamp(at,0,PLACES.length-1);cRail.measure();cRail.to(cFocus,false);syncCampus();campusF(cFocus);renderHero();renderHome();paintSound();
 if(wall){const k=wall.key();wall.destroy();wall=null;people.classList.remove('on');openPeople({at:k,onBack:pBack,quiet:true});}
 if(cur){const id=cur.id,i=rFocus,back=rBack,over=room.classList.contains('over');openRoom(id,{i,onBack:back,same:true});room.classList.toggle('over',over);}
 // 기록만 새로 읽은 때는 풀던 문제와 적던 날짜를 건드리지 않고, 새 기록을 보여 줄 종이만 다시 그린다.
 if(panel&&(how==='redraw'||redrawOnReturn(panel.id)))openPaper(panel.id,panel.opts,{keepScroll:true});
 else if(panel?.id==='keep4')panel.ctl?.sync?.();
 setTop();
}

// ══ 판화 우표 ══ 톱니 가장자리 · 소인 · 문 두 짝
const TILT=[-3,2,-1.5,3,-2];
const PERF=(()=>{const W=52,H=62,R=2.3,N=7,M=8;let c='';for(let i=0;i<=N;i++){const x=(W/N)*i;c+=`<circle cx='${x}' cy='0' r='${R}'/><circle cx='${x}' cy='${H}' r='${R}'/>`;}for(let i=1;i<M;i++){const y=(H/M)*i;c+=`<circle cx='0' cy='${y}' r='${R}'/><circle cx='${W}' cy='${y}' r='${R}'/>`;}return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' preserveAspectRatio='none'><defs><mask id='m'><rect width='${W}' height='${H}' fill='white'/><g fill='black'>${c}</g></mask></defs><rect width='${W}' height='${H}' mask='url(#m)'/></svg>`)}")`;})();
document.documentElement.style.setProperty('--perf',PERF);
const pmSvg=()=>{const [,m,d]=today().split('-');return `<g class="pm-g"><circle cx="30" cy="30" r="24"/><path d="M6 21c8-4 12 4 20 0s12 4 28 0"/><path d="M6 39c8-4 12 4 20 0s12 4 28 0"/></g><text x="30" y="34" text-anchor="middle">${+m}.${+d}</text>`;};
const lab=ko=>({'1화 영상 보기':'1화<br>영상 보기','생활 다섯 묶음':'생활<br>다섯 묶음','시험처럼 풀기':'시험처럼<br>풀기','카페에서 말하기':'카페에서<br>말하기','한글 처음부터':'한글<br>처음부터','내 길 · 내 객석':'내 길 ·<br>내 객석','내 위치 · 짧은 진단':'내 위치','학습 목표 · 시험 정보':'학습 목표','학생증 · 내 모습':'학생증'}[ko]||esc(ko));
const stampHtml=(d,k)=>`<button type="button" data-k="${k}" data-key="${d.key}" aria-label="${esc(both(d.name))}" data-st="--t:${TILT[k%5]}deg"><span class="th"><span class="pf"><img src="${d.stamp}" alt="" draggable="false"><span class="bk">${esc(S.lang==='ko'?d.name.ko:tr(d.name))}</span></span>${S.visited.includes(d.item?itemId(d.item):d.key)?`<svg class="pm on" viewBox="0 0 60 60" aria-hidden="true">${pmSvg()}</svg>`:''}</span><b lang="ko">${lab(d.name.ko)}</b></button>`;
function dealStamps(box){if(calm)return;$$('.th',box).forEach((th,i)=>{const a=parseFloat(th.parentElement.style.getPropertyValue('--t'))||0;th.animate([{opacity:0,transform:`translateY(-26px) rotate(${a-14}deg) scale(1.5)`},{opacity:1,offset:.45,transform:`translateY(0) rotate(${a+1}deg) scale(.96)`},{opacity:1,transform:`rotate(${a}deg) scale(1)`}],{duration:300,delay:90+i*55,easing:'cubic-bezier(.3,.7,.3,1)',fill:'backwards'});});}
function bits(el,{n=7,c='#FFD48A',r=34,x=26,y=26}={}){for(let i=0;i<n;i++){const e=document.createElement('i');e.className='bit';e.style.cssText=`left:${x}px;top:${y}px;background:${c}`;el.append(e);const a=Math.PI*2*i/n+Math.random()*.5,R=r*(.7+Math.random()*.5);e.animate([{transform:'translate(-50%,-50%) scale(1)',opacity:1},{transform:`translate(calc(-50% + ${Math.cos(a)*R}px),calc(-50% + ${Math.sin(a)*R}px)) scale(.2)`,opacity:0}],{duration:420,easing:'cubic-bezier(.2,.7,.3,1)'}).finished.then(()=>e.remove());}}
async function postmark(b){
 const th=$('.th',b),pm=document.createElementNS('http://www.w3.org/2000/svg','svg');pm.setAttribute('viewBox','0 0 60 60');pm.setAttribute('class','pm');pm.innerHTML=pmSvg();$$('.pm',th).forEach(x=>x.remove());th.append(pm);
 const base='translate(var(--dx,0px),var(--dy,0px))',k=parseFloat(th.style.getPropertyValue('--s'))||1,r0=th.style.getPropertyValue('--r')||'var(--t)';
 const lift=th.animate([{transform:`${base} rotate(${r0}) scale(${k})`},{transform:`${base} rotate(0deg) scale(${(k*1.16).toFixed(3)}) translateY(-5px)`}],{duration:110,easing:'cubic-bezier(.2,.8,.3,1)',fill:'forwards'});
 await lift.finished;
 pm.animate([{opacity:0,transform:'scale(2.4) rotate(-26deg)'},{opacity:1,transform:'scale(1) rotate(-10deg)'}],{duration:120,easing:'cubic-bezier(.7,0,.9,.4)',fill:'both'});
 const press=th.animate([{transform:`${base} rotate(0deg) scale(${(k*1.16).toFixed(3)}) translateY(-5px)`},{transform:`${base} rotate(-1deg) scale(${(k*.9).toFixed(3)})`}],{duration:110,easing:'cubic-bezier(.6,0,.9,.5)',fill:'forwards'});lift.cancel();
 await press.finished;
 th.animate([{transform:`${base} rotate(-1deg) scale(${(k*.9).toFixed(3)})`},{transform:`${base} rotate(-1deg) scale(${(k*1.04).toFixed(3)})`,offset:.5},{transform:`${base} rotate(${r0}) scale(${k})`}],{duration:260,easing:'cubic-bezier(.3,.7,.3,1)'});press.cancel();
 blip(150,.09,.22,'square');buzz(12);bits(th,{c:'#1B2440',n:8,r:38,x:26,y:30});pm.classList.add('on');await wait(300);
}
const doorSlot=createSlot(),pressSlot=createSlot();
function clearDoors(){doorSlot.cancel();const d=$('#doors');d.hidden=true;[...d.children].forEach(x=>x.getAnimations().forEach(a=>a.cancel()));d.children[2].innerHTML='';}
/** 소인을 찍는 동안 화면을 닫았다 — 예약된 이동을 버린다. */
function cancelPress(){if(!pressSlot.cancel())return;clearDoors();pressBusy=false;clearTimeout(pressT);}
function doors(color,cb,art){
 if(calm){cb();return;}const d=$('#doors'),mine=doorSlot.start();d.hidden=false;d.style.setProperty('--dc',color||'#fff');const [l,r,big]=d.children,e='cubic-bezier(.7,0,.2,1)';put(big,art?`<span><img src="${art}" alt=""></span>`:'');
 if(art)big.animate([{opacity:0,transform:'translate(-50%,-50%) scale(.5) rotate(-10deg)'},{opacity:1,offset:.7,transform:'translate(-50%,-50%) scale(1.06) rotate(2deg)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],{duration:300,delay:90,easing:'cubic-bezier(.3,.7,.3,1)',fill:'both'});
 l.animate([{transform:'translateX(-101%)'},{transform:'none'}],{duration:230,easing:e,fill:'forwards'});
 r.animate([{transform:'translateX(101%)'},{transform:'none'}],{duration:230,easing:e,fill:'forwards'}).finished.then(()=>wait(art?190:0)).then(()=>{if(!mine())return;cb();
  if(art)big.animate([{opacity:1,transform:'translate(-50%,-50%) scale(1)'},{opacity:0,transform:'translate(-50%,-50%) scale(1.5)'}],{duration:220,easing:'ease-in',fill:'forwards'});
  const lo=l.animate([{transform:'none'},{transform:'translateX(-101%)'}],{duration:300,easing:e,fill:'forwards'});r.animate([{transform:'none'},{transform:'translateX(101%)'}],{duration:300,easing:e,fill:'forwards'});
  lo.finished.then(()=>{if(mine())clearDoors();}).catch(()=>{});}).catch(()=>{});
}
let pressBusy=false,pressT;
function pressStamp(b,color,go,after){
 if(pressBusy)return;
 const key=b.dataset.key;if(calm){go();after?.();return;}
 const mine=pressSlot.start();pressBusy=true;clearTimeout(pressT);pressT=setTimeout(()=>{pressBusy=false;},2600);tick();
 postmark(b).catch(()=>{}).then(()=>{if(!mine())return;doors(color,()=>{if(!mine())return;pressSlot.cancel();pressBusy=false;clearTimeout(pressT);go();after?.();},$('.th img',b)?.getAttribute('src'));});
}
// 우표 줄 손맛(용수철): 훑으면 물결, 손끝 쪽으로 기울고, 위로 끌어 놓으면 소인, 꾹 누르면 뒤집혀 뜻
let rowCtl=null;
function stampRow(box,act){
 rowCtl?.destroy();rowCtl=null;if(calm)return;
 const bs=$$('button',box);if(!bs.length)return;
 const KEYS=['x','y','s','r','rx','ry','h'],K=340,C=21;
 const D=bs.map((b,i)=>({b,i,th:$('.th',b),pf:$('.pf',b),t:TILT[i%5],x:0,y:0,s:1,r:TILT[i%5],rx:0,ry:0,h:0,vx:0,vy:0,vs:0,vr:0,vrx:0,vry:0,vh:0,to:{}}));
 let alive=true,awake=false,last=0,down=false,pid=null,fx=0,fy=0,vfx=0,vfy=0,lt=0,sx=0,sy=0,moved=false,near=-1,carry=null,flipped=null,holdT=0,cx=[],cy=0,cw=58,top=0,t0=0,waveAt=0,waves=3,waveT=0,touched=false,pin=null;
 const measure=()=>{const rs=bs.map(b=>b.getBoundingClientRect());cx=rs.map(r=>r.left+r.width/2);top=rs[0].top;cy=top+31;cw=rs.length>1?rs[1].left-rs[0].left:58;};
 const rest=o=>{o.to={x:0,y:0,s:1,r:o.t,rx:0,ry:0,h:0};};
 function targets(at){
  D.forEach(rest);
  if(pin){D[pin.i].to={x:pin.x,y:pin.y,s:1.42,r:0,rx:0,ry:0,h:1};return;}
  if(down&&carry!=null){D[carry].to={x:fx-cx[carry],y:fy-cy-34,s:1.42,r:clamp(vfx*.012,-14,14),ry:clamp(vfx*.05,-30,30),rx:clamp(-vfy*.05,-30,30),h:1};return;}
  if(down){D.forEach((o,i)=>{const d=(fx-cx[i])/cw,g=Math.exp(-d*d/.55),dy=clamp((fy-cy)/62,-1.2,1.2);o.to={x:clamp(d,-1,1)*-3*g,y:-17*g,s:1+.2*g,r:o.t*(1-g),ry:clamp(d,-1,1)*30*g,rx:-dy*22*g,h:g};});return;}
  if(waveAt){const p=(at-waveAt)/950;if(p>=1){waveAt=0;return;}const pos=-.6+p*(D.length+.2);D.forEach((o,i)=>{const g=Math.exp(-((i-pos)*(i-pos))/.5);o.to={...o.to,y:-8*g,s:1+.07*g,r:o.t*(1-g*.8),h:g*.45};});}
 }
 function render(o){const tf=`translate3d(${o.x.toFixed(2)}px,${o.y.toFixed(2)}px,0) perspective(260px) rotateX(${o.rx.toFixed(2)}deg) rotateY(${o.ry.toFixed(2)}deg) rotate(${o.r.toFixed(2)}deg) scale(${o.s.toFixed(3)})`;if(tf===o.tf)return;o.tf=tf;const st=o.th.style;st.transform=tf;st.setProperty('--h',o.h.toFixed(3));st.setProperty('--dx',o.x.toFixed(1)+'px');st.setProperty('--dy',o.y.toFixed(1)+'px');st.setProperty('--s',o.s.toFixed(3));st.setProperty('--r',o.r.toFixed(2)+'deg');o.pf.style.setProperty('--mx',(50+o.ry*1.6).toFixed(1)+'%');o.pf.style.setProperty('--my',(42-o.rx*1.6).toFixed(1)+'%');}
 function frame(at){if(!alive)return;const dt=Math.min(.034,(at-last)/1000||.016);last=at;targets(at);let busy=down||!!waveAt||!!pin;
  for(let n=0;n<2;n++)for(const o of D)for(const k of KEYS){const v='v'+k;o[v]+=((o.to[k]-o[k])*K-o[v]*C)*dt/2;o[k]+=o[v]*dt/2;}
  for(const o of D){render(o);if(!busy)busy=KEYS.some(k=>Math.abs(o.to[k]-o[k])>.02||Math.abs(o['v'+k])>.05);}
  if(busy)requestAnimationFrame(frame);else awake=false;}
 const wake=()=>{if(!awake&&alive){awake=true;last=performance.now();requestAnimationFrame(frame);}};
 const setNear=i=>{if(i===near)return;near=i;if(i>=0){blip(760+i*130,.05,.06,'triangle');buzz(4);}};
 async function flip(o,on){const a=o.pf.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(90deg)'}],{duration:100,easing:'ease-in',fill:'forwards'});await a.finished.catch(()=>{});o.pf.classList.toggle('back',on);a.cancel();o.pf.animate([{transform:'rotateY(-90deg)'},{transform:'rotateY(0deg)'}],{duration:130,easing:'ease-out'});}
 const nearest=x=>{let b=0,bd=1e9;cx.forEach((c,i)=>{const d=Math.abs(c-x);if(d<bd){bd=d;b=i;}});return bd<cw*.75?b:-1;};
 const hint=on=>{const h=$('#phint');if(!h)return;put(h,`${esc(TXT.drop.ko)}${small(TXT.drop)}`);h.getAnimations().forEach(a=>a.cancel());h.style.opacity=on?1:0;};
 function onDown(e){if(e.button||down)return;measure();down=true;pid=e.pointerId;moved=false;touched=true;waveAt=0;clearTimeout(waveT);fx=sx=e.clientX;fy=sy=e.clientY;vfx=vfy=0;lt=t0=performance.now();carry=null;try{box.setPointerCapture(pid);}catch{}setNear(nearest(fx));wake();clearTimeout(holdT);holdT=setTimeout(()=>{if(down&&!moved&&near>=0){flipped=near;flip(D[near],true);}},380);}
 function onMove(e){if(!down||e.pointerId!==pid)return;const at=performance.now(),dt=Math.max(1,at-lt);vfx=vfx*.6+((e.clientX-fx)/dt*1000)*.4;vfy=vfy*.6+((e.clientY-fy)/dt*1000)*.4;lt=at;fx=e.clientX;fy=e.clientY;
  if(Math.hypot(fx-sx,fy-sy)>8){moved=true;clearTimeout(holdT);if(flipped!=null){flip(D[flipped],false);flipped=null;}}
  if(carry==null){if(fy<top-26&&near>=0){carry=near;D[carry].th.style.zIndex=5;hint(true);}else setNear(nearest(fx));}else if(fy>top+6){D[carry].th.style.zIndex='';carry=null;hint(false);setNear(nearest(fx));}wake();}
 function onUp(e){if(!down||e.pointerId!==pid)return;down=false;clearTimeout(holdT);try{box.releasePointerCapture(pid);}catch{}
  if(flipped!=null){flip(D[flipped],false);flipped=null;near=-1;box._handled=performance.now();wake();return;}
  if(carry!=null){hint(false);const o=D[carry];if(e.type!=='pointercancel'&&fy<top-16){pin={i:carry,x:o.x,y:o.y};carry=null;near=-1;wake();box._handled=performance.now();act(o.b,()=>{pin=null;o.th.style.zIndex='';wake();});return;}o.th.style.zIndex='';carry=null;near=-1;wake();return;}
  const tap=!moved&&e.type!=='pointercancel'&&performance.now()-t0<420,i=near;near=-1;wake();box._handled=performance.now();if(tap&&i>=0)act(D[i].b);}
 const cm=e=>e.preventDefault();
 box.addEventListener('pointerdown',onDown);box.addEventListener('pointermove',onMove);box.addEventListener('pointerup',onUp);box.addEventListener('pointercancel',onUp);box.addEventListener('contextmenu',cm);
 function invite(){if(!alive||touched||waves<=0)return;if(box.closest('.moving')){waveT=setTimeout(invite,1200);return;}waves--;waveAt=performance.now();wake();waveT=setTimeout(invite,6500);}
 waveT=setTimeout(invite,1700);D.forEach(render);
 rowCtl={held:()=>down,destroy(){if(carry!=null||pin)hint(false);alive=false;clearTimeout(waveT);clearTimeout(holdT);box.removeEventListener('pointerdown',onDown);box.removeEventListener('pointermove',onMove);box.removeEventListener('pointerup',onUp);box.removeEventListener('pointercancel',onUp);box.removeEventListener('contextmenu',cm);}};
}

// ══ 학교 사람 벽 ══ 끌면 다음 사람이 커튼처럼 열린다(캐스팅북 wallMount). 아직 안 만난 사람은 사람 없는 자리로 보인다.
let wall=null,pBack=null;
function openPeople({at=null,onBack,quiet=false}={}){
 if(wall||enterRoom.busy)return;
 if(!quiet)place.bump();
 ackStop();pBack=onBack||(()=>{cRail.start();hideCampusUi(false);renderHero();});people.classList.add('on');cRail?.stop();
 const M=[...PEOPLE_ORDER.filter(isMet),...PEOPLE_ORDER.filter(id=>!isMet(id))].map(id=>{
  const p=personView(id,S.dream),r=roomOf(p.room,S.dream),list=p.does.map(d=>doesView(d,S.dream));
  if(isMet(id)){const sp=selectSchoolSpeech(speechArgs({surface:'people',npcId:id,facts:{room:p.room}}));return {id,met:true,color:SCHOOL_PEOPLE[id].color,photo:p.photo,name:SCHOOL_PEOPLE[id].name,head:nameOf(id),role:SCHOOL_PEOPLE[id].role,line:wallLine(S.settings.peopleEnabled,p.line,r.place),fact:sp.status==='ready'?sp.line:null,list,room:p.room,r};}
  return {id,met:false,color:'#FFFFFF',photo:r.photo,name:r.name,head:r.name,role:null,line:r.place,fact:null,list,room:p.room,r};
 }),N=M.length,startAt=at?Math.max(0,M.findIndex(x=>x.id===at)):0;
 people.setAttribute('aria-label',ui(TXT.people));
 put(people,`<div class="wall" id="wall" tabindex="0" role="group" aria-label="${esc(ui(TXT.swipe))}">${M.map(m=>`<div class="wp${m.met?'':' place'}"><div class="wp-in"><img src="${m.photo}" alt="" draggable="false"><span class="wp-dim"></span></div></div>`).join('')}</div>
  <div class="p-top"><p lang="ko">${esc(TXT.who.ko)}${small(TXT.who)}</p><button class="p-all" type="button" lang="ko">${esc(TXT.allList.ko)}${small(TXT.allList)}</button><button class="p-x" type="button" aria-label="${esc(ui(TXT.close))}">${X}</button></div>
  <div class="p-hud" id="phud"><div class="p-who"><b id="pnm" lang="ko"></b><span id="prole" lang="ko"></span><em id="pnum"></em><i id="proleUi"></i></div><p class="vh" id="plive" aria-live="polite"></p><div class="p-line" id="pline" lang="ko"></div><div class="p-en" id="pen"></div><div class="p-fact" id="pfact"></div><div class="p-does icons stamp" id="pdoes"></div><button class="p-go" id="pgo" type="button"></button></div>
  <div class="p-list" id="plist" hidden role="dialog" aria-label="${esc(ui(TXT.allTitle))}"><div class="pl-top"><p lang="ko">${esc(TXT.allTitle.ko)}${small(TXT.allTitle)}</p><button class="p-x" id="plx" type="button" aria-label="${esc(ui(TXT.close))}">${X}</button></div><div class="pl-body">${M.map((m,i)=>`<section data-st="--pc:${m.color}"><h2 lang="ko">${esc(m.head.ko)}<small lang="${S.lang}">${esc(m.role?ui(m.role):tr(m.r.name))}</small></h2>${m.list.map((d,k)=>`<button type="button" data-do="${i}.${k}"><img class="pl-th" src="${d.stamp}" alt="" draggable="false"><b lang="ko">${esc(d.name.ko)}</b>${small(d.name)}${ARROW}</button>`).join('')}</section>`).join('')}</div></div>
  <div class="p-hint" id="phint" lang="ko">${esc(TXT.swipe.ko)}${small(TXT.swipe)}</div>`);
 const el=$('#wall'),hud=$('#phud'),Ps=$$('.wp',el).map(box=>({box,inner:box.firstElementChild}));
 let vw=0,W=0,table=[],step=180,last=NaN,f=startAt,target=startAt,vel=0,focused=-1,raf=0,alive=true;
 const wAt=d0=>{const d=Math.abs(d0),i=Math.min(Math.floor(d),table.length-1),j=Math.min(i+1,table.length-1);return table[i]+(table[j]-table[i])*Math.min(d-i,1);};
 function layout(x){
  if(x===last)return;last=x;const ws=Ps.map((_,i)=>wAt(i-x));let fixed=0,free=0;
  for(let i=0;i<N;i++){const nk=Math.max(0,1-Math.abs(i-x));fixed+=ws[i]*nk;free+=ws[i]*(1-nk);}
  const fillK=free<.5?1:(vw-fixed)/free;let left=free<.5?(vw-fixed)/2:0;
  for(let i=0;i<N;i++){const d=Math.abs(i-x),nk=Math.max(0,1-d),w=ws[i]*(nk+(1-nk)*fillK),p=Ps[i],px=Math.round(left),pw=Math.round(left+w)-px;
   if(p.px!==px){p.px=px;p.box.style.transform=`translate3d(${px}px,0,0)`;}
   if(p.pw!==pw){p.pw=pw;p.box.style.width=pw+'px';p.box.style.visibility=pw?'':'hidden';}
   const iw=Math.max(W,pw),side=i>x?1:i<x?-1:0,mc=-iw/2,me=side>0?-pw/2:side<0?pw/2-iw:mc,ml=Math.round(me+(mc-me)*nk);
   if(p.iw!==iw||p.ml!==ml){p.iw=iw;p.ml=ml;p.inner.style.width=iw+'px';p.inner.style.marginLeft=ml+'px';}
   const dim=Math.min(.56,d*.5);if(p.dv!==dim){p.dv=dim;p.box.style.setProperty('--d',dim.toFixed(3));}left+=w;}
 }
 function measure(){vw=people.clientWidth;const narrow=vw<=760;W=narrow?vw-40:Math.min(people.clientHeight*9/16,vw*.5);el.style.setProperty('--w0',W+'px');table=narrow?[W,20,0]:[W,W*.46,W*.28,W*.14,0];step=narrow?Math.max(120,vw*.34):Math.max(150,W*.36);last=NaN;layout(f);hud.style.width=(narrow?vw:W)+'px';hud.dataset.narrow=narrow?'1':'';}
 function placeHud(i){const p=Ps[i],d=Math.abs(i-f);hud.style.transform=hud.dataset.narrow?'none':`translate3d(${(p.px+(p.pw-W)/2).toFixed(1)}px,0,0)`;const o=Math.max(0,1-d*4);if(hud.oo!==o){hud.oo=o;hud.style.opacity=o.toFixed(3);hud.classList.toggle('moving',o<.5);}}
 function doTask(d){
  if(d.go==='home'){closePeople();goHome();return;}
  if(d.go==='hangul'){host.open(d.route).then(r=>{if(r.unavailable||r.error)toast(ui(TXT.fail));});return;}
  toRoom(d.room,d.index);
 }
 function text(i){
  const m=M[i];hud.style.setProperty('--pc',m.color);$('#pnm').textContent=m.name.ko;$('#prole').textContent=m.role?m.role.ko:'';$('#pnum').textContent=`${i+1} / ${N}`;$('#proleUi').textContent=m.met?tr(m.role)?`${tr(m.name)} · ${tr(m.role)}`:'':tr(m.name);
  $('#plive').textContent=`${both(m.name)} — ${i+1} / ${N}. ${m.line.ko.replace(/\n/g,' ')} ${tr(m.line)}`;
  let wk=0;const line=$('#pline');line.classList.remove('flow');put(line,m.line.ko.split('\n').map(l=>l.split(' ').map(w=>`<span data-st="animation-delay:${(wk++)*55}ms">${esc(w)}</span>`).join(' ')).join('<br>'));line.classList.add('flow');
  $('#pen').textContent=tr(m.line);put($('#pfact'),m.fact?lineHtml(m.fact):'');
  const box=$('#pdoes');put(box,m.list.map(stampHtml).join(''));dealStamps(box);
  const act=(b,after)=>{const d=m.list[+b.dataset.k];pressStamp(b,m.color,()=>doTask(d),after);};
  stampRow(box,act);$$('button',box).forEach(b=>b.addEventListener('click',e=>{if(e.detail!==0&&!calm&&performance.now()-(box._handled||0)<700)return;act(b);}));
  put($('#pgo'),`<b lang="ko">${esc(m.r.go.ko)}</b>${small(m.r.name)}${ARROW}`);$('#pgo').onclick=()=>toRoom(m.room,null);
 }
 function toRoom(id,i){cancelPress();alive=false;cancelAnimationFrame(raf);room.classList.add('over');
  openRoom(id,{i,onBack:()=>{room.classList.remove('over');if(!wall)return;const key=M[focused]?.id;wall.destroy();wall=null;openPeople({at:key,onBack:pBack,quiet:true});}});
  if(!calm)$('#veil').animate([{opacity:1},{opacity:0}],{duration:360,easing:'ease-out'});}
 let dragging=false,sx=0,sf=0,moved=false,lx=0,lt=0,pid=null;
 el.addEventListener('pointerdown',e=>{if(e.button||dragging||rowCtl?.held())return;dragging=true;moved=false;sx=lx=e.clientX;sf=target;lt=performance.now();vel=0;pid=e.pointerId;try{el.setPointerCapture(pid);}catch{}});
 el.addEventListener('pointermove',e=>{if(!dragging||e.pointerId!==pid)return;const dx=e.clientX-sx;if(Math.abs(dx)>5){moved=true;el.classList.add('drag');}if(!moved)return;target=clamp(sf-dx/step,-.4,N-.6);const at2=performance.now(),dt=at2-lt;if(dt>0){vel=vel*.6+(-(e.clientX-lx)/step/(dt/1000))*.4;lx=e.clientX;lt=at2;}});
 const up=e=>{if(!dragging||e.pointerId!==pid)return;dragging=false;el.classList.remove('drag');if(e.type==='pointercancel'){target=clamp(Math.round(target),0,N-1);return;}if(!moved){const i=Ps.findIndex(p=>p.pw&&p.px<=e.clientX&&e.clientX<p.px+p.pw);if(i>=0&&i!==Math.round(f))target=i;return;}const held=performance.now()-lt>90;target=clamp(Math.round(target+(held?0:clamp(vel*.18,-3,3))),0,N-1);};
 el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',e=>{if(dragging)up({type:'pointercancel',pointerId:e.pointerId});});
 el.addEventListener('wheel',e=>{e.preventDefault();if(rowCtl?.held())return;const at2=performance.now();if(at2-(el._w||0)<280)return;const v=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;if(Math.abs(v)<6)return;el._w=at2;target=clamp(Math.round(target)+Math.sign(v),0,N-1);},{passive:false});
 el.addEventListener('keydown',e=>{if(rowCtl?.held())return;const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d)return;e.preventDefault();target=clamp(Math.round(target)+d,0,N-1);});
 const onR=()=>measure();addEventListener('resize',onR);
 function loop(){if(!alive)return;f+=(target-f)*(calm?1:dragging?.3:.1);if(Math.abs(target-f)<.002)f=target;layout(f);const near=clamp(Math.round(f),0,N-1);if(near!==focused){if(focused>=0)tick();focused=near;text(near);}placeHud(near);raf=requestAnimationFrame(loop);}
 measure();loop();
 $('.p-top .p-x',people).addEventListener('click',closePeople);
 const list=$('#plist'),allBtn=$('.p-all',people),showList=on=>{list.hidden=!on;for(const n of [el,hud,$('.p-top',people)])n.inert=on;(on?$('#plx'):allBtn).focus({preventScroll:true});};
 allBtn.addEventListener('click',()=>showList(true));$('#plx').addEventListener('click',()=>showList(false));
 $$('[data-do]',list).forEach(b=>b.addEventListener('click',()=>{const [i,k]=b.dataset.do.split('.');doTask(M[i].list[k]);}));
 wall={key:()=>M[clamp(Math.round(f),0,N-1)].id,listOpen:()=>!list.hidden,closeList:()=>showList(false),destroy(){cancelPress();rowCtl?.destroy();rowCtl=null;alive=false;cancelAnimationFrame(raf);removeEventListener('resize',onR);}};
 if(!calm&&!quiet){people.animate([{opacity:0},{opacity:1}],{duration:320,easing:'ease-out'});const hint=$('#phint');setTimeout(()=>{if(!alive||moved||dragging)return;hint.animate([{opacity:0},{opacity:1,offset:.14},{opacity:1,offset:.8},{opacity:0}],{duration:2600});target=startAt+.13;setTimeout(()=>{if(!moved&&!dragging&&Math.abs(target-startAt-.13)<.01)target=startAt;},360);},900);}
 setTop();el.focus({preventScroll:true});
}
function closePeople(){if(!wall)return;place.bump();wall.destroy();wall=null;const b=pBack;people.classList.remove('on');people.innerHTML='';b?.();setTop();$('#c-people').focus({preventScroll:true});}

// ══ 오늘의 하루 ══
let doorBusy=false;
// 오늘의 하루 입체판(today3d, 2026-12-05): 오늘의 문장이 구워져 있고 이 기기가 입체 장면을 그릴 수 있으면 종이 책상 대신 저녁 서울 거리에 그 문장을 세운다.
// 모듈과 구운 문장 목록은 처음에 한 번 받는다. 못 받거나 장면을 못 세우면 종이 책상 그대로다.
let t3=null,t3Off=false,T3=null,t3Small=[];
// 글자가 다 들지 않을 만큼 낮은 책상(작은 휴대폰의 주소창 있는 브라우저 등)에서는 종이 책상으로 내리고 그 크기를 기억한다. 책상이 그보다 커지면(돌리기 등) 다시 세운다
// 세로와 가로에서 따로 내려갈 수 있어 내린 크기를 모두 기억한다(돌릴 때마다 사진이 잠깐 비치지 않게)
const t3Tight=()=>{const k=$('#desk');return !!k&&t3Small.some(z=>k.clientWidth<=z.w+24&&k.clientHeight<=z.h+24);};
let t3Grow=0;addEventListener('resize',()=>{if(!t3Small.length||t3Grow)return;t3Grow=requestAnimationFrame(()=>{t3Grow=0;if(!t3&&isOn(home)&&topLayer()===home&&!t3Tight())renderHome();});});
const t3Load=import('./today3d/today.mjs').then(async m=>({m,loaded:await m.loadToday()})).catch(()=>null);
// 오늘의 문장이 아직 없고(레슨이 열리기 전이고 다시 볼 말도 없음) 오늘 추천이 첫 레슨 「첫 인사 세 마디」인 학생에게는 그 레슨의 첫 인사를 세운다.
// 12-06 라이브 확인: WORLD가 새 학생에게 오늘의 문장을 비워 넘겨 입체판이 서지 않고 종이 책상만 보였다. 다른 일을 추천받은 학생(4급 읽기 따위)에게는
// 그 일과 맞지 않는 첫 인사가 날마다 서게 되므로 세우지 않는다. 뜻은 WORLD 생활 한국어(life-content-lang.mjs)의 것 그대로다
const T3_FIRST=Object.freeze({before:'',mark:'안녕하세요.',after:'',en:'Hello. (a polite greeting)',mn:'Сайн байна уу? (эелдэг мэндчилгээ)'}),T3_FIRST_LESSON='greetings-expressions';
const t3Line=d=>d?.line?.mark?d.line:S.plan?.selected?.lessonId===T3_FIRST_LESSON?T3_FIRST:null;
function t3Pack(d){try{const l=t3Line(d);if(t3Off||!T3?.loaded||!l||!T3.m.canDraw3d()||t3Tight())return null;return T3.m.todayPack(T3.loaded,l.mark);}catch{return null;}}
function t3Drop(){if(!t3)return;const c=t3;t3=null;try{c.destroy();}catch{}}
// 층이 바뀔 때(setTop): 오늘의 하루가 다시 맨 위가 되면 입체판 그림을 깨운다. 덮일 때 목소리와 마이크는 입체판이 스스로 거둔다.
// setTop은 이 줄보다 위에 있어 처음 그릴 때 t3를 아직 못 볼 수 있으니 try로 감싼다
function t3Top(top){try{if(t3&&top===home&&isOn(home))t3.wake();}catch{}}
// 입체판의 쉬는 자막: 서하가 하는 말(없으면 오늘 추천의 까닭). 작은 줄은 늘 큰 줄의 뜻이다(다른 언어 화면의 번역, 없으면 입체판의 안내).
// 오늘 문장의 뜻은 큰 줄이 비어 「오늘의 문장이에요」가 설 때만 그 밑에 둔다. 서하 말 밑에 다른 문장의 뜻을 두면 그 말의 뜻으로 읽힌다.
function t3Idle(sp,d){
 const other=S.lang!=='ko',gloss=other?String(t3Line(d)?.[S.lang]||''):'';
 if(sp.status==='ready'&&sp.line?.text){const l=sp.line,tr_=other&&l.show!=='ko'?String(l.tr||''):'';return {big:String(l.text),small:tr_,smallLang:S.lang};}
 const why=S.plan?.reasonUi,ko=String(why?.ko||sp.reason||'');
 return ko?{big:ko,small:other?String(why?.[S.lang]||''):'',smallLang:S.lang}:{big:'',small:gloss,smallLang:S.lang};
}
function renderHome(){
 const d=S.day,sp=selectSchoolSpeech(speechArgs({surface:'home'})),sel=S.plan?.selected,selName=sel?(sel.title||String(sel.label||'').split(' · ')[0]):'',selUi=sel&&typeof sel.titleUi==='object'?sel.titleUi:{};
 const ord=d?.term?(ORD[d.term]?`개강 ${ORD[d.term]} 날,`:`개강 ${d.term}일째,`):'';
 const head={ko:sel?`오늘은 ${selName}`:'오늘은 가고 싶은 데부터',en:`${d?.term?`Day ${d.term} of term — `:''}${sel?`today, ${selUi.en||selName}`:'start wherever you like'}`,mn:`${d?.term?`Хичээлийн ${d.term} дахь өдөр — `:''}${sel?`өнөөдөр ${selUi.mn||selName}`:'хүссэн газраасаа эхэл'}`};
 const due=S.facts.dueCount,parts=[...S.week.filter(w=>w.today&&!(due>0&&w.panel==='review')).map(w=>w.name),...(due>0?[{ko:`다시 볼 말 ${KOCOUNT[due]||`${due}개`}`,en:`${due} word${due>1?'s':''} to review`,mn:`Давтах ${due} үг`}]:[])];
 home.setAttribute('aria-label',ui(TXT.today));
 // 내 4급 붙박이 칸(장 만들 것 1): 장면 물건이 아닌 첫 장면 맨 위 한 장. 학교 다리가 keep4를 넘기지 않으면(맞춤 앞면 다리) 두지 않는다.
 const k4=S.keep4?keep4CardHtml(keep4Model({keep4:S.keep4,calendar:k4cal,dueCount:due||0,examDate:S.goal?.examDate||null}),S.lang,{dueCount:due||0}):'';
 const top=`${k4}<div class="d-top"><button class="snd off" type="button"></button><button class="road" id="road" type="button"><b lang="ko">${esc(TXT.road.ko)}</b>${small(TXT.road)}</button></div>`,cal=`${d?.week?.length?`<button class="cal" id="cal" type="button" aria-label="${esc(ui(TXT.week))}">${d.week.map(w=>`<span class="${w.today?'now':''}"><small>${esc(ui(WEEK[w.day]))}</small><b>${esc(w.date)}</b>${w.today?'<svg viewBox="0 0 46 46" aria-hidden="true"><path d="M24 3 C36 2 44 11 43 23 C42 35 33 43 22 43 C10 43 3 34 3 23 C3 11 12 3 27 3"/></svg>':''}</span>`).join('')}</button>`:''}`,title=`<h1 class="tt" lang="ko">${ord?`<i>${esc(ord)}</i><br>`:''}${esc(head.ko)}</h1>${tr(head)?`<p class="tt-en" lang="${S.lang}">${esc(tr(head))}</p>`:''}`,mom=`${d?.mom?`<button class="mom" id="mom" type="button"><img src="assets/v2/mom-note.webp" alt="${esc(ui(TXT.momAlt))}"><em lang="ko">${esc(TXT.mom.ko)}${small(TXT.mom)}</em></button>`:''}`,sum=`${parts.length?`<p class="sum"><b lang="ko">${parts.map(p=>esc(p.ko)).join(', ')}</b>${S.lang==='ko'?'':`<small lang="${S.lang}">${parts.map(p=>esc(p[S.lang]||p.ko)).join(', ')}</small>`}</p>`:''}`,goBtn=`<button class="go" type="button" id="go"><b lang="ko">${esc((sel?TXT.go:TXT.goSchool).ko)}</b> ${small(sel?TXT.go:TXT.goSchool)}</button>`;
 // 오늘의 문장이 구워져 있으면 종이 책상 대신 입체판을 세운다(today3d). 위 · 머리 · 발은 같은 단추를 그 자리에 그린다.
 const pack=t3Pack(d),desk=$('#desk');
 if(pack){
  if(!t3||t3.pack.id!==pack.id){t3Drop();desk.innerHTML='';desk.classList.add('d3');t3=T3.m.mountToday3d(desk,{pack,name:callName(),lang:S.lang,face:personView('seoha').face,effects:()=>!!S.settings.sound,reduced:calm,
   visible:()=>isOn(home)&&topLayer()===home,onFail:(why,sz)=>{if(why==='small'&&sz)t3Small.push(sz);else t3Off=true;t3Drop();if(isOn(home))renderHome();}});}
  put(t3.slot.top,top);put(t3.slot.head,cal+title);put(t3.slot.note,mom);put(t3.slot.foot,sum+goBtn);
  t3.fill({lang:S.lang,name:callName(),face:personView('seoha').face,idle:t3Idle(sp,d)});
 }else{
  t3Drop();desk.classList.remove('d3');
  put(desk,`${top}
  <div class="d-in"><div class="d-a">${cal}
  ${title}
  ${d?.line?`<div class="line"><p lang="ko">${esc(d.line.before)}<mark>${esc(d.line.mark)}<svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><path d="M1 5 C24 2 52 7 99 3" vector-effect="non-scaling-stroke"/></svg></mark>${esc(d.line.after)}</p>${small(d.line)}</div>`:''}</div>
  <div class="d-b"><div class="notes">${sp.status==='ready'?`<div class="memo"><p class="who2" lang="ko"><img src="${personView('seoha').face}" alt="">${esc(callName().ko)}</p><div class="m-t">${lineHtml(sp.line)}</div></div>`:sp.reason?`<div class="memo"><p class="m-plain" lang="${S.plan?.reasonUi?.[S.lang]?S.lang:'ko'}">${esc(S.plan?.reasonUi?.[S.lang]||sp.reason)}</p></div>`:'<div class="memo"></div>'}${mom}</div>
  ${sum}
  ${goBtn}</div></div>`);
 }
 // 학생증 이름: 긴 이름은 글자를 줄여 카드 안에 다 넣고, 그래도 넘치면 말줄임표로 끝낸다.
 const nameLen=[...String(S.student.name||'')].length;
 put($('#idc'),`${S.student.face?`<img src="${esc(S.student.face)}" alt="" draggable="false">`:''}<strong lang="ko" class="${nameLen>5?'longer':nameLen>4?'long':''}">${esc(S.student.name)}</strong><u></u>`);
 put($('#dsay'),`<b lang="ko">${esc(TXT.toSchool.ko)}</b><small lang="ko">${esc(TXT.tap.ko)}${tr(TXT.tap)?`<i lang="${S.lang}">${esc(tr(TXT.tap))}</i>`:''}</small>`);$('#door').setAttribute('aria-label',`${both(TXT.toSchool)} — ${ui(TXT.tap)}`);
 const roadItem=roomOf('stage',S.dream).items.find(it=>it.route.kind==='road');
 const road=async part=>{place.bump();const mine=here(),r=await openOver({kind:'road',part});if(!mine()||trouble(r)||!r.unavailable)return;openPaper('brief',{item:part==='mom'?{name:TXT.mom,say:TXT.momAlt}:roadItem,room:'stage'});};
 home.querySelectorAll('[data-k4]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.k4==='get4'){void host.keep4Get4();openPaper('keep4',{get4:true});return;}if(b.dataset.k4==='recover'){void host.keep4Recover();return;}openPaper('keep4');}));
 $('#go').addEventListener('click',startToday);$('#road').addEventListener('click',()=>road('road'));$('#cal')?.addEventListener('click',()=>openPaper('week'));$('#mom')?.addEventListener('click',()=>road('mom'));
 $('#desk').onclick=null;homeSpeech=sp;if(isOn(home)&&topLayer()===home)ack(sp,home);paintSound();
}
let homeSpeech=null;
function resetDoor(){const id=$('#idc');$('#door').classList.remove('tag','near');id.getAnimations().forEach(a=>a.cancel());id.style.transform='';id.style.transition='';$('#dsay').style.opacity='';doorBusy=false;}
function goHome(){
 if(enterRoom.busy)return;place.bump();home.classList.add('on');const sheet=$('.sheet',home);resetDoor();
 setTop();renderHome();sheet.getAnimations().forEach(a=>a.cancel());sheet.style.transform='none';if(!calm)sheet.animate([{transform:'translateY(-102%)'},{transform:'none'}],{duration:520,easing:'cubic-bezier(.3,.9,.3,1)'});$('#go').focus({preventScroll:true});
}
const tagX=()=>{const dr=$('#door').getBoundingClientRect(),rd=$('.led',home).getBoundingClientRect(),id=$('#idc');return rd.left-dr.left+14-id.offsetWidth*.86/2-(id.offsetLeft+id.offsetWidth/2);};
async function openDoor(){
 if(doorBusy)return;doorBusy=true;place.bump();ackStop();t3?.pause();const mine=epoch.token();
 const door=$('#door'),id=$('#idc'),sheet=$('.sheet',home),done=()=>{home.classList.remove('on');};
 if(calm){done();await playCampus();if(!mine())return;$('#crail .ri.on')?.focus({preventScroll:true});return;}
 $('#dsay').style.opacity=0;
 await id.animate([{transform:id.style.transform||'rotate(-5deg)'},{transform:`translateX(${tagX()}px) rotate(0deg) scale(.86)`}],{duration:260,easing:'cubic-bezier(.3,.9,.3,1)',fill:'forwards'}).finished.catch(()=>{});
 if(!mine())return;
 door.classList.add('tag');beep();await wait(180);if(!mine())return;
 const first=!played;showCampus();campusUi().forEach(el=>{el.style.opacity=0;});if(first){Object.values(lit).forEach(el=>{el.style.opacity=0;});cRail.stop();}
 await sheet.animate([{transform:'translateY(0)'},{transform:'translateY(-103%)'}],{duration:first?660:300,easing:'cubic-bezier(.7,.02,.28,1)',fill:'forwards'}).finished.catch(()=>{});
 if(!mine())return;
 done();sheet.getAnimations().forEach(a=>a.cancel());sheet.style.transform='translateY(-103%)';setTop();campusUi().forEach(el=>{el.style.opacity='';});
 if(first){await playCampus();if(!mine())return;}else{renderHero();campusUi().forEach(el=>el.animate([{opacity:0},{opacity:1}],{duration:300,easing:'ease-out'}));}
 $('#crail .ri.on')?.focus({preventScroll:true});
}
function wireHome(){
 const door=$('#door'),id=$('#idc');let d=false,sx=0,x=0,pid=null,mv=false;
 id.addEventListener('pointerdown',e=>{if(doorBusy||e.button)return;id.getAnimations().forEach(a=>a.cancel());d=true;mv=false;sx=e.clientX;x=0;pid=e.pointerId;try{id.setPointerCapture(pid);}catch{}id.style.transition='none';});
 id.addEventListener('pointermove',e=>{if(!d||e.pointerId!==pid)return;x=Math.max(0,e.clientX-sx);if(x>4)mv=true;const m=tagX(),k=clamp(x/m,0,1);id.style.transform=`translateX(${Math.min(x,m)}px) rotate(${lerp(-5,0,k).toFixed(2)}deg) scale(${lerp(1,.86,k).toFixed(3)})`;door.classList.toggle('near',k>.72);$('#dsay').style.opacity=1-k;});
 const up=e=>{if(!d||e.pointerId!==pid)return;d=false;door.classList.remove('near');if(e.type!=='pointercancel'&&(x>=tagX()*.72||!mv)){openDoor();return;}id.style.transition='transform .42s cubic-bezier(.3,1.35,.45,1)';id.style.transform='';$('#dsay').style.opacity='';};
 id.addEventListener('pointerup',up);id.addEventListener('pointercancel',up);
 door.addEventListener('click',e=>{if(!id.contains(e.target))openDoor();});
 door.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDoor();}});
 if(!calm)setInterval(()=>{if(doorBusy||d||topLayer()!==home)return;id.animate([{transform:'rotate(-5deg)'},{transform:'translateX(12px) rotate(-3deg)',offset:.4},{transform:'rotate(-5deg)'}],{duration:760,easing:'cubic-bezier(.3,.9,.3,1)'});},5200);
}

// ══ 시작 ══
function adopt(state){
 const owner=S?.owner;S=safeState(state);
 if(!said||owner!==S.owner){said?.flush();let storage=host.storage;try{storage=storage||window.localStorage;}catch{storage=null;}said=createSaidStore(storage,S.owner,{now,tzOffset:S.facts.tzOffset});}
 still=q.get('still')==='1'||S.reduced;calm=still||REDUCE.matches;document.documentElement.classList.toggle('calm',calm);document.documentElement.lang=S.lang;
}
// 기록을 다시 읽는다. 겹쳐 부르면 마지막 것만 화면에 쓴다. reading은 지금 읽는 일(없으면 이미 끝난 약속)이다.
let reading=Promise.resolve(),readN=0;
function reload(){
 const n=++readN;
 return reading=(async()=>{
  const state=await host.state();if(n!==readN)return;
  const before=S.owner;
  if(before!==state.owner)leaveOwner();
  adopt(state);
  if(before!==state.owner){closeAsk();setTop();}
  refresh({paper:'return'});sound.set(S.settings.sound);
  if(before!==state.owner)$('#go')?.focus({preventScroll:true});
 })().catch(()=>toast(ui(TXT.fail)));
}
/** 주인이 바뀐다: 앞사람의 예약된 일과 열린 화면을 모두 거둔다. */
function leaveOwner(){
 epoch.bump();place.bump();intro.cancel();ackStop();ackStop=()=>{};cancelPress();clearDoors();t3Drop();clearTimeout(openRoom.t);cancelAnimationFrame(rRaf);
 enterRoom.busy=leaveRoom.busy=false;aidedSeen=createAided();
 panel?.ctl?.destroy?.();panel=null;paper.classList.remove('on');$('#ppbody').innerHTML='';
 wall?.destroy();wall=null;people.classList.remove('on');people.innerHTML='';
 rRail?.destroy();rRail=null;cur=null;room.classList.remove('on','over');room.innerHTML='';
 for(const el of [stage,$('#veil'),$('.sheet',home),...campusUi()])el.getAnimations().forEach(a=>a.cancel());
 hideCampusUi(false);cRail?.stop();
 home.classList.add('on');$('.sheet',home).style.transform='none';resetDoor();
}
const api={
 /** host가 새 state를 보낸다. 주인이 바뀌면 앞사람의 말한 기록과 예약된 이동을 물려받지 않는다. */
 show:()=>reload(),
 /** 활동을 마치고 돌아왔다 — 기록을 다시 읽고 첫 화면 한 줄과, 기록을 보여 주는 열린 종이를 새로 그린다. */
 returned:()=>reload(),
 setLang(lang){if(['ko','en','mn'].includes(lang)){S.lang=lang;refresh();}},
 setSound(on){setSound(on===true,false);},
 /** 학교가 열린 채 내 길의 「내 4급」 줄로 왔다 — 기록을 다시 읽고 자세히를 연다. */
 openKeep4:()=>reload().then(()=>openPaper('keep4')),
 /** 앱 안 실전 모의 결과의 다음 단추(읽기 · 듣기): 기록을 다시 읽고 4급 문제를 그 영역 거름을 켠 채 연다. */
 openTopik4:section=>reload().then(()=>openPaper('topik4',['reading','listening'].includes(section)?{section}:{})),
};
function noHost(){
 const l=(navigator.language||'').slice(0,2).toLowerCase(),lang=TXT.noHost[l]?l:'ko',root=document.documentElement;
 root.classList.remove('pre');root.lang=lang;document.title=TXT.school[lang];
 $('#school').innerHTML=`<p class="nohost">${esc(TXT.noHost[lang])}</p>`;
}
async function boot(){
 host=await connectHost();
 if(!host){noHost();return;}
 adopt(await host.state());
 // 입체판 모듈과 구운 문장 목록도 글꼴과 같이 1.5초까지 기다린다. 늦게 오면 종이 책상으로 먼저 열고, 온 뒤에 오늘의 하루를 다시 그린다.
 const t3Ready=t3Load.then(r=>{T3=r;return r;});
 await Promise.race([Promise.all([...['600 16px "SUIT Variable"','500 14px "Inter Tight"'].map((f,i)=>document.fonts.load(f,i?'Saesol':'오늘은 학교')),t3Ready]),wait(1500)]).catch(()=>{});
 const t3Early=!!T3;
 buildCampus();renderHome();wireHome();paintSound();
 if(!t3Early)t3Ready.then(r=>{if(r&&isOn(home)&&topLayer()===home&&!doorBusy)renderHome();});
 $('#cgo').addEventListener('click',()=>enterRoom(PLACES[cFocus].id));$('#c-home').addEventListener('click',goHome);$('#c-people').addEventListener('click',()=>openPeople());$('#askbg').addEventListener('click',closeAsk);$('#c-me').addEventListener('click',()=>openPaper('settings'));
 addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(isOn(paper)){closePaper();return;}if(isOn(home))return;if(!$('#ask').hidden){closeAsk();return;}if(topLayer()===room){leaveRoom();return;}if(wall){if(wall.listOpen())wall.closeList();else closePeople();}});
 const view=q.get('view')||'home',num=q.get('i');
 campus.classList.add('on');cRail.measure();
 if(view==='home'){home.classList.add('on');showCampus();setTop();ack(homeSpeech,home);}
 else{showCampus();setTop();renderHero();played=true;}
 if(view==='room')openRoom(roomOf(q.get('room'),S.dream)?q.get('room'):'library',{i:/^\d+$/.test(num||'')?+num:null,onBack:backToCampus});
 if(view==='library')openRoom('library',{onBack:backToCampus});
 if(view==='people')openPeople({at:q.get('p')});
 if(['topik4','keep4','mock','settings','position','goal','id','week','review','reminder'].includes(view))openPaper(view,{formId:q.get('f')||undefined});
 // 바로가기(/world/?keep4=1)와 내 길의 「내 4급」 줄: 셸이 keep4.open을 실어 보내면 첫 장면 위에 자세히를 연다.
 else if(S.keep4?.open)openPaper('keep4');
 // 시험 달력이 스냅숏보다 늦게 오면: 자세히가 위에 떠 있어도 아래 깔린 홈 칸을 다시 그리고(닫았을 때 자세히와 같은 회차를 말하게),
 // 열린 자세히는 적던 날짜와 초점을 지키며 다시 그린다.
 k4calReady.then(()=>{if(isOn(home)&&!doorBusy)renderHome();if(panel?.id==='keep4')panel.ctl?.sync?.();});
 document.documentElement.classList.remove('pre');sound.set(S.settings.sound);
 if(view==='campus'&&q.get('ask')!=null)openAsk();
 host.ready(api);
}
// 시작하다 깨져도 빈 화면(pre)으로 남기지 않고 다시 열라는 안내를 보이고, 앱에 알려 다른 길로 넘어가게 한다.
boot().catch(error=>{console.error(error);noHost();host?.fail?.();});
