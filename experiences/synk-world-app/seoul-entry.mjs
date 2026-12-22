// 서울행 앱 쪽(설계 experiences/seoul-arrival/설계.md 3 · 5 · 6절). 새 학생 판별 · 전체 화면 틀 · 부모 통로 · 손님 사본 옮기기 · 1화 잇기.
// 판별이 실패하거나 틀을 못 불러오면 조용히 물러나 지금의 입장 관문으로 넘긴다 — 서울행이 앱 입구를 막으면 안 된다.
import {readArrival} from './seoul-record.mjs';
import {내길이름} from '../drama/s1/진도기록.mjs';
import {watchEpisode,EPISODE} from './seoul-watch.mjs';
import {logResults} from './drama-lines.mjs';
import {currentLang,hasChosenLang,setLang,suggestedLang,onLang,t as worldText} from '../brand-opening/world-lang.mjs';
import {openLangPicker} from '../brand-opening/lang-picker.mjs';

// 스위치: 참이면 새 학생에게 저절로 연다. 거짓이면 ?seoul=1과 이 기기에서 시작한 손님만 열린다 — 로그인한 채 시작한 학생은 우리 동네의 「내 길」 문으로 돌아온다(설계 11절 공개 순서).
// 설정값(features)은 계정 묶음 안 operating-mode가 걸러 묶음을 다시 만들어야 해서, 이 파일의 상수로 둔다. 켜는 것도 공개 한 번이다.
// 11-06 켬(유호님 「synk.im 서울행 스위치 켜기」 — 끈 채 공개한 라이브 ?seoul=1을 보신 뒤). 12-08부터 켠 판은 주소로 들어오는 누구나 매번 첫 장면부터다(seoulDecision). PC 앱 창은 그대로다.
export const SEOUL_AUTO=true;
const autoOn=()=>SEOUL_AUTO||(['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(location.search).get('seoulAuto')==='1');
export const GUEST_ARRIVAL_KEY='synk.world.arrival.v1:guest';
// 링크로 새로 연 판이 새 학생증을 받을 때 앞 기록 대신 쓰는 빈 학생 칸(seoul-record.mjs readArrival의 기본값 그대로라 칸이 늘어도 따라간다)
const EMPTY_ARRIVAL=(({version,updatedAt,...empty})=>empty)(readArrival({version:1}));
// 새 판이 앞 기록을 바꿔 쓰는 때: 학생증이 나왔거나(card) 서울행을 마쳤다(left)
const REPLACE_AT=new Set(['card','left']);
// brand-opening/opening.mjs의 SEEN과 같은 글자다(시험이 대조한다). 이 탭에서 오프닝을 본 적 있으면 오프닝이 건너뛴다.
const OPENING_SEEN='synk.brand-opening.v1.seen';
const FRAME_WAIT_MS=15000;
const EP2='s1e02',EP3='s1e03',EP4='s1e04',EP5='s1e05',EP6='s1e06',EP7='s1e07',EP8='s1e08',LATER_EPS=Object.freeze([EP3,EP4,EP5,EP6,EP7,EP8]);
// 앱 쪽 글(화면 언어). world-strings.mjs에 넣으면 드라마 시범판 학습 묶음까지 다시 만들어야 해서 여기 둔다. 틀 안 글은 seoul-arrival/strings.mjs.
const TEXT={
 road:{ko:'내 길',en:'My road',mn:'Миний зам'},
 // 5화 합격 뒤 「내 길」의 이름(진도 기록 모듈 내길이름, 그룹 합류 설계 3-7). 아이돌 문은 그룹 활동 일정, 배우 문은 촬영 일정, 8화를 마친 뒤는 내 일정이다.
 roadIdol:{ko:'그룹 활동 일정',en:'Group schedule',mn:'Хамтлагийн хуваарь'},
 roadActor:{ko:'촬영 일정',en:'Shooting schedule',mn:'Зураг авалтын хуваарь'},
 roadMine:{ko:'내 일정',en:'My schedule',mn:'Миний хуваарь'},
 // 「내 객석」을 「내 팬」으로 부른다(유호님 11-23 「객석이라기보다 내 팬이라고 적는게 더 좋을것같아」).
 toCrowd:{ko:'내 팬 보기',en:'See my fans',mn:'Фэнүүдээ харах'},
 trialEnd:{ko:'체험은 여기까지예요',en:'This is where the trial ends',mn:'Туршилтын хэсэг үүгээр дууслаа'},
 trialMore:{ko:'더 많은 이야기는 2027년 2월에 열려요. 사전예약하면 가장 먼저 알려 드려요.',en:'More episodes open in February 2027. Pre-register and we’ll tell you first.',mn:'Дараагийн ангиуд 2027 оны 2‑р сард гарна. Урьдчилан бүртгүүлбэл танд хамгийн түрүүнд мэдэгдэнэ.'},
 reserve:{ko:'사전예약하기',en:'Pre-register',mn:'Урьдчилан бүртгүүлэх'},
 dramaTitle:{ko:'1화 · 개강 첫날',en:'Episode 1 · First day of class',mn:'1-р анги · Хичээлийн эхний өдөр'},
 // 2화 창의 이름. 내 길의 2화 칸(seoul-arrival/strings.mjs)과 같은 말이다.
 dramaTitle2:{ko:'2화 · 동아리 박람회',en:'Episode 2 · Club fair',mn:'2‑р анги · Клубийн үзэсгэлэн'},
 // 3화 창의 이름(장 261217-LIFE-seoul-drama-ep3-play). 내 길의 3화 칸과 같은 말이다.
 dramaTitle3:{ko:'3화 · 첫 당번',en:'Episode 3 · First shift',mn:'3‑р анги · Анхны ээлж'},
 // 4화와 5화 창의 이름(장 261219-LIFE-seoul-drama-ep4-5-play). 내 길의 4화와 5화 칸과 같은 말이다.
 dramaTitle4:{ko:'4화 · 아픈 날',en:'Episode 4 · A sick day',mn:'4‑р анги · Өвдсөн өдөр'},
 dramaTitle5:{ko:'5화 · 봄 축제',en:'Episode 5 · Spring festival',mn:'5‑р анги · Хаврын фестиваль'},
 // 6화부터 8화 창의 이름(장 261220-LIFE-seoul-drama-ep6-8-play). 내 길의 그 화 칸과 같은 말이다.
 dramaTitle6:{ko:'6화 · 여름 MT',en:'Episode 6 · Summer retreat',mn:'6‑р анги · Зуны аялал'},
 dramaTitle7:{ko:'7화 · 가을',en:'Episode 7 · Autumn',mn:'7‑р анги · Намар'},
 dramaTitle8:{ko:'8화 · 가을 축제',en:'Episode 8 · Autumn festival',mn:'8‑р анги · Намрын фестиваль'},
 // 2화 칸에서 연 로그인 판의 첫 줄과 돌아가는 단추(app-shell signInForEp2)
 ep2Lead:{ko:'로그인하면 2화가 이어져요',en:'Sign in to go on to Ep. 2',mn:'Нэвтэрвэл 2‑р анги үргэлжилнэ'},
 ep2Back:{ko:'내 길로',en:'To my road',mn:'Зам руугаа'},
 // 2화를 연 뒤에 1화를 끝낸 손님이 보는 글(장 261215-LIFE-seoul-drama-ep2-play 「로그인하고 돌아온 학생」). 스위치가 닫혀 있으면 위 trialMore 그대로다.
 trialMoreEp2:{ko:'로그인하면 2화가 이어져요. 사전예약하면 새 이야기가 열릴 때 가장 먼저 알려 드려요.',en:'Sign in to go on to Episode 2. Pre-register and we’ll tell you first when new episodes open.',mn:'Нэвтэрвэл 2‑р анги үргэлжилнэ. Урьдчилан бүртгүүлбэл шинэ анги нээгдэхэд танд хамгийн түрүүнд мэдэгдэнэ.'},
 moveTitle:{ko:'학생증 저장',en:'Save student ID',mn:'Оюутны үнэмлэх хадгалах'},
 moveLead:{ko:'이 기기에서 만든 학생증이 있어요. 이 계정에 저장할까요?',en:'There’s a student ID made on this device. Save it to this account?',mn:'Энэ төхөөрөмж дээр хийсэн оюутны үнэмлэх байна. Энэ бүртгэлд хадгалах уу?'},
 moveBody:{ko:'내가 만든 학생증이 아니면 「아니요」를 눌러 주세요.',en:'If you didn’t make this one, choose “No.”',mn:'Хэрэв өөрөө хийгээгүй бол «Үгүй»-г дараарай.'},
 moveYes:{ko:'저장하고 이어 가기',en:'Save and continue',mn:'Хадгалаад үргэлжлүүлэх'},
 moveNo:{ko:'아니요, 저장 안 할게요',en:'No, don’t save it',mn:'Үгүй, хадгалахгүй'},
 // 계정에 학생증이 이미 있고 이 기기에서 1화만 마친 때. 옮기는 것은 1화를 마친 사실 하나다.
 moveEp1Title:{ko:'1화 저장',en:'Save Episode 1',mn:'1‑р анги хадгалах'},
 moveEp1Lead:{ko:'이 기기에서 1화를 마쳤어요. 이 계정에 저장할까요?',en:'You finished Episode 1 on this device. Save it to this account?',mn:'Та энэ төхөөрөмж дээр 1‑р ангийг дуусгасан байна. Энэ бүртгэлд хадгалах уу?'},
 moveEp1Body:{ko:'학생증은 계정에 있던 것을 그대로 써요.',en:'Your student ID stays the one already in this account.',mn:'Оюутны үнэмлэх энэ бүртгэлд байсан хэвээрээ үлдэнэ.'},
 dreamIdol:{ko:'아이돌의 꿈',en:'An idol’s dream',mn:'Айдолын мөрөөдөл'},
 dreamActor:{ko:'배우의 꿈',en:'An actor’s dream',mn:'Жүжигчний мөрөөдөл'},
 failed:{ko:'잠시 뒤 다시 열어 주세요.',en:'Please try again in a moment.',mn:'Түр хүлээгээд дахин нээнэ үү.'},
 unsaved:{ko:'이번 이야기는 계정에 저장하지 못했어요.',en:'We couldn’t save this story to your account.',mn:'Энэ түүхийг бүртгэлдээ хадгалж чадсангүй.'},
};
export const seoulText=(key,lang=currentLang())=>TEXT[key]?.[lang]??TEXT[key]?.ko??key;
const t=key=>seoulText(key);
// 「내 길」 문의 이름 글 열쇠. 셈은 진도 기록 모듈이 하고 여기서는 모듈이 낸 이름을 글 열쇠로만 바꾼다. 기록이 없거나 못 읽으면 「내 길」이다.
const ROAD_KEYS={'내 길':'road','그룹 활동 일정':'roadIdol','촬영 일정':'roadActor','내 일정':'roadMine'};
export function roadKey(arrival){try{return ROAD_KEYS[내길이름(arrival||{})]||'road';}catch{return 'road';}}
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 손님 1화 끝의 사전예약 주소(11-23 유호님 「링크같은거 넣어서 등록하기 편하게」). 사전예약 쪽이 from · lang을 읽는다(experiences/synk-reserve).
export function reserveUrl(lang){return `https://synk.im/reserve/?${new URLSearchParams({from:'world-ep1',lang:['ko','en','mn'].includes(lang)?lang:'en'})}`;}

// 주소의 바로가기는 그 길 그대로 간다(bypass — 손님 사본이 있어도 서울행 · 저장 묻기로 가로채지 않는다). ?seoul=1은 스위치와 상관없이 연다.
// ?keep4=1(학교 홈의 「내 4급」, 내 4급 장 만들 것 8)과 그 탭 표시(keep4Pending — 로그인을 거쳐 쿼리 없이 돌아온 판)도 서울행을 건너뛴다.
export function seoulMode({search='',feature=false,dramaPending=false,keep4Pending=false}={}){
 const q=new URLSearchParams(search);
 if(q.get('seoul')==='1')return 'force';
 if(q.get('school')==='1'||q.get('keep4')==='1'||keep4Pending===true||dramaPending||q.get('drama')==='1'||q.get('me2')==='1'||q.get('cafe')==='1'||q.get('wardrobe')==='1'||q.has('exam')||q.has('tutor')||q.get('opening')==='off')return 'bypass';
 return feature?'auto':null;
}
// 학생증이 나온 기록인가(card, left), 1화를 마친 기록인가(장면 줄은 {id,at}이고 옛 줄은 글자 id일 수 있다).
const hasCard=a=>a?.stage==='card'||a?.stage==='left';
const sawEp1=a=>Array.isArray(a?.scenes)&&a.scenes.some(s=>(typeof s==='string'?s:s?.id)==='s1e01.wrap');
// 로그인하고 돌아온 학생의 물음 표(장 261215-LIFE-seoul-drama-ep2-play). 서울행 기록이 아니라 학생증이 있는지로 가른다 — 꿈만 고르고 멈춘 계정에도
// 서울행 기록은 있어, 그것으로 가르면 손님의 학생증과 1화가 묻지 않고 지워진다. null이면 묻지 않고, ep1이면 1화를 마친 사실만 옮긴다.
export function moveAsk({owner='guest',arrival=null,guest=null}={}){
 if(owner==='guest'||!guest)return null;
 if(!arrival||(!hasCard(arrival)&&hasCard(guest)))return {ep1:false};
 return hasCard(arrival)&&!sawEp1(arrival)&&sawEp1(guest)?{ep1:true}:null;
}
// 무엇을 할지 — 순수 함수(시험이 표로 본다). at: 'title'(틀의 시작 화면) | 'road'(내 길). fresh: 빈 학생으로 연다. keep: 이번 판을 저장하지 않는다. reset: 이번 판이 새 학생증을 받을 때 앞 기록을 비우고 쓴다(그 전에는 앞 기록이 그대로다).
// mode는 seoulMode의 값이거나, 저장 묻기에 답한 뒤 run이 다시 판별할 때의 'resume'(이어 가는 판)이다. toEp2: 2화 칸에서 로그인하고 돌아온 탭(ep2Mark)이다.
export function seoulDecision({mode=null,owner='guest',arrival=null,guest=null,tutor=false,blocked=false,native=false,toEp2=false}={}){
 if(native||blocked||mode==='bypass')return {run:false};
 // 손님으로 하던 것이 이 기기에 남아 있으면 주소로 들어와도 먼저 묻는다(moveAsk). 손님으로 하다 로그인하고 돌아온 판(로그인은 쿼리 없이 /world/로 돌아온다)이
 // 새 판으로 계정 기록을 만들면 다음 판별이 손님 사본을 지워 학생증을 잃는다. 답한 뒤의 다시 판별은 'resume'이다.
 const ask=moveAsk({owner,arrival,guest});
 if(ask)return ask.ep1?{run:true,ask:true,ep1:true}:{run:true,ask:true};
 // 2화 칸에서 로그인하고 돌아온 판: 계정에 1화 마침이 있으면 첫 장면 대신 저장된 내 길이다. 서울행을 끝낸 학생증(left)도, 튜터를 고른 계정도 같다.
 if(toEp2&&owner!=='guest'&&sawEp1(arrival))return {run:true,at:hasCard(arrival)?'road':'title'};
 // 주소로 그냥 들어오면(auto) 누구나 매번 첫 장면부터다(12-08 유호님 「매번 링크 들어갈때마다 처음 하는 장면으로 바뀌어야」). 이어 가지 않는다.
 // 손님은 이번 판이 새 학생증을 받을 때 이 기기 사본을 새로 쓴다. 계정은 서울행을 끝냈거나 학생증을 받고 튜터까지 고른 학생이면 이번 판을 저장하지 않아
 // 학생증 · 내 팬 · 학교 기록이 그대로 남고, 끝내지 않은 기록은 이번 판이 학생증을 받을 때 새로 쓰며, 기록이 없으면 처음처럼 쓴다.
 // 튜터만 고르고 학생증이 없는 계정은 지킬 학생증이 없으니 처음 온 학생처럼 저장한다. 그래서 저장하지 않는 판은 모두 학생증이 있는 계정의 것이다.
 if(mode==='auto'){
  const own=owner==='guest'?guest:arrival;
  // 2화를 연 기록(진도 칸 team이나 epOpen이 있다, 그룹 합류 설계 4절)은 손님이든 계정이든 이번 판이 덮지 않는다. 덮으면 학생증과 함께
  // 1화 마침, 팀, 꿈 문, 방 메시지, 오디션 기록이 한꺼번에 비워진다. 부스와 꿈 바꾸기는 그 기록대로 잠긴 채 보인다(틀에 held로 싣는다).
  const moved=!!own&&((typeof own.team==='string'&&own.team.length>0)||(!!own.epOpen&&typeof own.epOpen==='object'&&Object.keys(own.epOpen).length>0));
  if(moved||(owner!=='guest'&&(own?.stage==='left'||(tutor&&hasCard(own)))))return {run:true,at:'title',fresh:true,keep:true};
  return own?{run:true,at:'title',fresh:true,reset:true}:{run:true,at:'title',fresh:true};
 }
 const own=owner==='guest'?guest:arrival;
 if(own){
  // ?seoul=1이 처음부터 다시 보여 주는 것은 끝낸 기록뿐이다. 가는 중이면 이어 간다 — 1화 앞 로그인으로 다시 불린 ?seoul=1이 내 길 대신 타이틀로 돌려보내면 안 된다.
  if(own.stage==='left')return mode==='force'?{run:true,at:'title',replay:true}:{run:false};
  return {run:true,at:own.stage==='card'?'road':'title'};
 }
 // resume(저장 묻기에 답한 뒤): 옮긴 학생증으로 이어 가고, 옮기지 않았으면 처음부터다. 튜터를 고른 학생은 서울행 없이 관문으로 간다.
 if(!mode||(mode==='resume'&&tutor))return {run:false};
 return {run:true,at:'title',fresh:true};
}

// 「내 사진으로」(설계 5절 「사진」 · 제2의 나 사진 시범): 얼굴 고르기 레일 맨 앞 칸에 보일 것 — 순수 함수(시험이 표로 본다).
// 초대받아 status가 ok인 학생, 또는 사진관이 쉬어도 동의했고 만든(만드는) 사진이 있는 학생만 켠다. 주소는 5분짜리 서명 주소라 기록에 넣지 않는다.
// 답을 못 받았거나 서버 오류면 null(모름)이다 — 틀은 보이던 사진을 그대로 둔다. {on:false}는 초대 안 됨처럼 정해진 답에만 쓴다.
// url은 학생이 고른 기준 사진이다. 새 사진이 나와 고르는 중(choose)이어도 앞서 고른 사진이 있으면 그것을 계속 보인다.
const PHOTO_STATES=new Set(['none','uploading','developing','choose','ready','redo','refused']);
export function photoView(out){
 if(!out||typeof out!=='object'||out.status==='error')return null;
 const ok=out.status==='ok',paused=out.status==='off'&&!!out.consent?.given;
 if(!ok&&!paused)return {on:false};
 const me=out.me&&typeof out.me==='object'?out.me:{};
 const state=PHOTO_STATES.has(me.state)?me.state:'none';
 const url=typeof me.chosen_url==='string'&&/^https:\/\//.test(me.chosen_url)?me.chosen_url:null;
 if(paused&&!url&&!['developing','uploading','choose'].includes(state))return {on:false};
 return {on:true,state,url,paused};
}

export function createSeoulEntry({dramaPending,restored,client,life,home,worldUrl,launchGame,show,close,selectLanguage,tutorStatus,native,frontOn=()=>false,schoolOn=()=>false,me2=null,lineStore=()=>window.localStorage,openKeep4=null,keep4Pending=()=>false,ep2=null}){
 const owner=()=>client().snapshot?.accountId||'guest';
 const pending4=()=>{try{return keep4Pending()===true;}catch{return false;}};
 const mode=()=>seoulMode({search:location.search,feature:autoOn(),dramaPending:dramaPending(),keep4Pending:pending4()});
 // resumed: 저장 묻기에 답했다 — 이 뒤의 판별은 링크로 새로 들어온 판이 아니라 로그인하고 돌아와 이어 가는 판이다(seoulDecision 'resume')
 let session=null,decision=null,moveAnswer=null,resumed=false;
 // 2화(장 261215-LIFE-seoul-drama-ep2-play). 셸이 ep2로 주는 것: open(학생에게 여나), season1(저장 통로 season1-host.mjs), guest(손님의 1화 마침 season1-store.mjs),
 // mark(2화 칸에서 로그인한 탭의 표시), login(로그인 판), choose(기록 고르기 창), closed(내 길이 닫힌 뒤). 셸이 주지 않으면 아래는 모두 지금 길 그대로다.
 const ep2On=()=>{try{return ep2?.open?.()===true;}catch{return false;}};
 // 3화(장 261217-LIFE-seoul-drama-ep3-play)도 같은 ep2가 준다. open에 화 이름을 넘기면 그 화의 스위치다. 3화의 칸과 창은 2화의 것과 같은 길을 쓴다.
 const ep3On=()=>{try{return ep2On()&&ep2.open(EP3)===true;}catch{return false;}};
 // 4화와 5화(장 261219-LIFE-seoul-drama-ep4-5-play)도 같다. epOn은 화 이름으로 그 화의 스위치를 본다
 const epOn=ep=>{if(ep===EP2)return ep2On();if(!LATER_EPS.includes(ep))return false;try{return ep2On()&&ep2.open(ep)===true;}catch{return false;}};
 const marked=()=>{try{return ep2On()&&ep2.mark?.pending?.()===true;}catch{return false;}};
 const unmark=()=>{try{ep2?.mark?.clear?.();}catch{}};
 function readGuest(){try{return readArrival(JSON.parse(localStorage.getItem(GUEST_ARRIVAL_KEY)||'null'));}catch{return null;}}
 // 1화 마침을 얹은 손님 사본. 새 학생증이 앞 학생증을 대신해도 1화를 마친 사실은 남는다(계정의 arrival()과 같은 규칙). 저장은 늘 readGuest의 값 위에 고친다.
 function guestWithEp1(){const raw=readGuest();try{return raw&&ep2?.guest?ep2.guest.merge(raw):raw;}catch{return raw;}}
 function writeGuest(value){try{localStorage.setItem(GUEST_ARRIVAL_KEY,JSON.stringify(value));}catch{/* 사생활 창: 지금 값으로 이야기는 이어 간다 */}}
 function keepGuestEp1(){try{if(ep2?.guest?.done())ep2.guest.mark();}catch{}}
 function dropGuest(){try{localStorage.removeItem(GUEST_ARRIVAL_KEY);}catch{}try{ep2?.guest?.clear();}catch{}}
 const accountArrival=()=>{try{return life.progress?.arrival?.()??null;}catch{return null;}};
 const mine=who=>who==='guest'?(ep2On()?guestWithEp1():readGuest()):accountArrival();
 // 새로 여는 판에 싣는 앞 기록(held). 못 읽으면 싣지 않는다(틀을 여는 일은 막지 않는다)
 const heldOf=who=>{try{return mine(who)||null;}catch{return null;}};
 const roadName=()=>{try{return roadKey(mine(owner()));}catch{return 'road';}};
 const hasLocalTutor=()=>{try{for(let i=0;i<localStorage.length;i++)if(localStorage.key(i)?.startsWith('synk.world.tutor.v1:'))return true;}catch{}return false;};
 const languageReady=()=>hasChosenLang()||suggestedLang()==='ko';
 // 서울행을 살펴볼 까닭이 있는가(없으면 입구 길은 지금 코드 그대로다).
 function active(){const m=mode();return m!=='bypass'&&(!!m||!!readGuest()||marked());}

 /* ── 판별 ── 복원 → 생활 기록 → 표 */
 async function decide(){
  const first=await restored;
  const who=owner(),generation=client().generation;
  if(native())return {run:false};
  // 저장된 로그인을 서버 · 네트워크 오류로 못 되살렸으면 손님으로 보지 않고 물러난다 — 기존 학생이 서울행에 들어가지 않고 지금의 복구 창을 본다
  if(first?.failed&&!client().snapshot)return {run:false};
  await life.ensure();
  if(who!==owner()||generation!==client().generation)return {run:false};
  // 계정인데 계정 진도를 못 열어 이 기기 기록으로 섰으면 튜터를 읽을 수 없다 — 물러나 관문의 복구 창에 맡긴다(app-shell prepareWorldTutor와 같은 조건)
  if(who!=='guest'&&!life.progress?.status?.()?.scoped)return {run:false};
  let blocked=false;try{blocked=!!tutorStatus(who)?.blocked;}catch{blocked=true;}
  const guest=guestWithEp1(),arrival=who==='guest'?null:accountArrival();
  // 물을 것이 없으면 계정이 이기고, 이 기기 손님 사본은 다음 사람에게 남기지 않는다. 물을 것이 있으면(moveAsk) 답할 때까지 둔다.
  if(who!=='guest'&&guest&&!moveAsk({owner:who,arrival,guest}))dropGuest();
  let tutor=false;try{tutor=!!home.tutor?.()?.tutor||!!life.progress?.selectedTutor?.();}catch{}
  const m=mode();
  return {...seoulDecision({mode:resumed&&m==='auto'?'resume':m,owner:who,arrival,guest,tutor,blocked,native:false,toEp2:marked()}),owner:who,blocked};
 }
 const decided=()=>decision||(decision=decide().catch(error=>{console.warn('Seoul entry skipped',error);return {run:false};}));

 /* ── 틀 ── 타이틀 아래에 비모달로 미리 받아 두고, 타이틀이 닫히면 같은 틀을 모달로 올린다(다시 받지 않는다) */
 function mountFrame(){
  if(session?.dialog)return session;
  const dialog=document.createElement('dialog');dialog.id='seoul-layer';dialog.className='seoul-layer';
  const frame=document.createElement('iframe');frame.title=worldText('app.name');frame.setAttribute('allow','autoplay; fullscreen');frame.className='seoul-frame';frame.src=worldUrl('seoul-arrival/');
  dialog.append(frame);document.body.append(dialog);
  // 저장된 내 길로 옮겨 갈 때는 앞 틀을 막 치웠다 — 새 틀이 올라올 때까지 같은 어두운 바탕으로 덮어 뒤의 동네가 번쩍이지 않게 한다.
  if(moving){dialog.classList.add('is-moving');dialog.showModal();}else{dialog.inert=true;dialog.classList.add('is-waiting');dialog.show();}
  const s=session||{};Object.assign(s,{dialog,frame,api:null,closing:false,tapped:false,begun:false,owner:owner(),pending:{},keep:false,reset:false,replay:false,raised:false,gone:false});session=s;
  try{ep2?.season1?.begin();}catch{}
  s.ready=new Promise(res=>{s.markReady=res;});
  dialog.addEventListener('cancel',event=>event.preventDefault());
  // 안드로이드 뒤로 가기 등으로 닫히면 다시 올린다. 페이지를 떠나면 저장된 자리에서 이어진다.
  dialog.addEventListener('close',()=>{if(!s.closing&&dialog.isConnected)try{dialog.showModal();}catch{}});
  installHost();
  return s;
 }
 function flushPending(){
  // 새 학생증을 받기 전에 끝난 reset 판은 쓰지 않는다 — 앞 기록이 그대로 남는다(save)
  const s=session;if(!s||s.owner==='guest'||!Object.keys(s.pending||{}).length||owner()!==s.owner||(s.reset&&!REPLACE_AT.has(s.pending.stage)))return;
  let saved=false;try{saved=!!life.progress?.setArrival?.(s.reset?{...EMPTY_ARRIVAL,...s.pending}:s.pending);}catch{}
  if(saved){s.pending={};s.reset=false;}else home.toast?.(t('unsaved'));
 }
 function dropFrame(){
  if(!session)return;const s=session;session=null;s.closing=true;
  try{s.dialog?.close();}catch{}s.dialog?.remove();
  if(window.SYNKSeoulHost===host)delete window.SYNKSeoulHost;
 }
 function reveal(d){d.inert=false;d.classList.remove('is-waiting','is-moving');}
 function raise(){const d=session?.dialog;if(!d)return;session.raised=true;reveal(d);try{if(d.open)d.close();d.showModal();}catch{/* 이미 모달 */}}
 const insets=()=>{const probe=document.createElement('div');probe.style.cssText='position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';document.body.append(probe);const c=getComputedStyle(probe),out={sat:parseFloat(c.paddingTop)||0,sab:parseFloat(c.paddingBottom)||0};probe.remove();return out;};
 onLang(code=>{try{session?.api?.setLang(code);}catch{}if(session?.frame)session.frame.title=worldText('app.name',undefined,code);const door=document.querySelector('#my-road-button');if(door)door.textContent=seoulText(roadName(),code);const band=document.querySelector('#panel-content>.seoul-cta');if(band){band.remove();showBand(code);}});

 /* ── 부모 통로 ── 틀(같은 출처)이 부른다. 저장은 그때의 주인에게만 쓴다. 다시 보기 중에는 틀이 부르지 않는다(app.mjs save · state.replayOf) */
 function save(patch){
  const s=session;if(!s||s.gone||!patch||typeof patch!=='object'||Array.isArray(patch))return;
  const who=owner();if(who!==s.owner)return;
  // 틀에서 온 값은 다른 창의 객체라 이 창의 검사(프로토타입 비교)를 못 지난다 — 글자로 옮겨 받는다
  const now=JSON.parse(JSON.stringify(patch));
  // 저장하지 않는 판의 값도 저장 통로는 모아 둔다: 갈린 기록을 고른 쪽에 학생증이 없으면 1화 마침과 함께 이 값을 적는다(season1-host settle).
  try{ep2?.season1?.gather(now);}catch{}
  // keep: 링크로 새로 연 판이 끝낸 계정 기록(학생증 · 내 팬 · 학교)을 건드리지 않는다(seoulDecision)
  if(s.keep)return;
  const merged={...s.pending,...now};
  // reset: 링크로 새로 연 판은 새 학생증이 나올 때까지 앞 기록을 그대로 두고 이번 판의 값을 모아 둔다. 학생증이 나오면 앞 기록을 비우고 한 번에 쓴다 —
  // 앞 판의 이름 · 얼굴 · 학생증 · 장면이 이번 판과 섞이지 않고, 중간에 떠나도 앞 학생증(손님에게는 서버에 없는 유일한 원본)이 남는다
  if(s.reset&&!REPLACE_AT.has(merged.stage)){s.pending=merged;return;}
  // 손님: 앞 사본이나 새 사본에 1화 마침이 있으면 따로 적어 둔다(keepGuestEp1). 새 학생증이 앞 사본을 비워도 그 사실은 남는다.
  if(who==='guest'){keepGuestEp1();const value=readArrival({...(s.reset?{}:(readGuest()||{})),...merged,version:1,updatedAt:Date.now()});if(value){writeGuest(value);s.reset=false;}s.pending={};keepGuestEp1();return;}
  try{if(!life.progress?.setArrival?.(s.reset?{...EMPTY_ARRIVAL,...merged}:merged)){s.pending=merged;return;}s.reset=false;s.pending={};}catch{s.pending=merged;/* 끊김 · 불러오는 중 · 기록을 다시 세우는 중: 다음 저장이 함께 쓴다. 충돌은 관문의 복구 창이 맡는다 */}
 }
 // 손님도 로그인 없이 1화를 끝까지 한다(11-23 유호님 「1화까지는 열어두는거」). 받아쓰기(talk · 외부 AI 비용)는 계정만 부르고,
 // 손님 판은 녹음을 들어 보고 스스로 확인하는 길로 간다(app-shell mountDramaHost guest). 저장은 이 기기의 손님 사본이다.
 function prepareEpisode(){return {status:'ok'};}
 // 1화를 끝낸 판의 줄 결과(팬설계 13-2 「통로」): 닫을 때 1화가 이 기기에 적은 줄 기록(drama-lines.mjs — 1화의 새 엔진 코치가 받은 보임 · 시도,
 // 12-05 새 엔진 한 길)을 읽어 {line, result, kind}만 틀에 넘긴다. 연 때와 읽을 때의 주인이 같아야 하고, 손님은 부르지 않는다.
 // 못 읽으면(기록 없음 · 예외 · 주인 바뀜) 빈 배열이고 객석은 1차 그대로다.
 const lastWrap=who=>{let at=-Infinity;for(const s of mine(who)?.scenes||[])if(s?.id===`${EPISODE}.wrap`&&Number.isFinite(s.at))at=Math.max(at,s.at);return at;};
 async function readLines(who,since,until){
  if(who==='guest'||owner()!==who)return [];
  try{return logResults(lineStore(),who,{since,until}).map(({line,result,kind})=>kind?{line,result,kind}:{line,result});}catch{return [];}
 }
 async function openEpisode({onScene=()=>{},ep=EPISODE}={}){
  if(ep===EP2||LATER_EPS.includes(ep))return openStory(ep);
  const panel=document.querySelector('#world-panel'),who=owner();
  // 판의 경계는 완주 시각이다(같은 패널에서 「처음부터 다시」를 하면 판이 바뀐다). 앞 완주는 기록의 마지막 1화 완주부터 센다.
  const wraps=[lastWrap(who)];
  return new Promise(resolve=>{
   let lines=null,watcher=null,finished=false;
   const done=()=>{
    if(finished)return;finished=true;panel.removeEventListener('close',onClose);watcher?.dispose();document.querySelector('.seoul-cta')?.remove();
    if(!lines){resolve({status:'closed'});return;}
    const read=lines;readLines(who,wraps.at(-2),wraps.at(-1)).then(results=>resolve({status:'wrap',lines:read,results}),()=>resolve({status:'wrap',lines:read,results:[]}));
   };
   // 패널 내용만 바뀔 때는 닫히지 않는다(불러오는 중 → 게임). 다음 틱에도 닫혀 있으면 끝.
   const onClose=()=>setTimeout(()=>{if(!panel.open)done();},0);
   panel.addEventListener('close',onClose);
   Promise.resolve(launchGame('drama',{seoul:true})).then(()=>{
    const frame=document.querySelector('#panel-content .game-frame');
    if(!panel.open){done();return;}
    if(!frame)return;   // 로그인 · 오류 판: 닫히면 내 길로
    // 1화를 마친 사실은 틀이 아니라 부모 창이 적는다(저장하지 않는 판, 손님, 기록이 갈린 때도). 틀의 저장보다 먼저 알린다.
    watcher=watchEpisode(frame,{onScene,onWrap(read){lines=read;wraps.push(Date.now());try{ep2?.season1?.ep1Done();}catch{}try{onScene({id:`${EPISODE}.wrap`,lines:read.n});}catch{}showBand();}});
   }).catch(()=>{if(!panel.open)done();});
  });
 }
 // 2화부터 5화(로그인한 계정만): 장면과 저장은 재생기와 저장 통로가 하고, 여기서는 패널이 닫히기를 기다렸다가 끝까지 한 판이면 객석에 앉힐 수만 틀에 넘긴다.
 // 1화 화면을 엿보는 watchEpisode와 끝 띠는 쓰지 않는다. 기다리는 사이 앞 틀이 치워졌으면(저장된 내 길로 옮겨 감) 새 틀의 객석을 켜지 않는다.
 // 객석 수는 그 화를 끝낸 판의 것만 받는다(다른 화를 마친 판의 수가 이 화의 객석에 앉지 않게).
 function openStory(ep){
  const panel=document.querySelector('#world-panel'),from=session;
  if(!epOn(ep)||!panel)return Promise.resolve({status:'closed'});
  return new Promise(resolve=>{
   let finished=false;
   const done=()=>{
    if(finished)return;finished=true;panel.removeEventListener('close',onClose);
    let lines=null;try{lines=session===from?ep2.season1.lines(ep):null;}catch{}
    resolve(lines?{status:'wrap',ep,lines}:{status:'closed'});
   };
   const onClose=()=>setTimeout(()=>{if(!panel.open)done();},0),left=()=>{if(!panel.open)done();};
   panel.addEventListener('close',onClose);
   Promise.resolve(launchGame('drama',{seoul:true,ep})).then(left,left);
  });
 }
 // 오늘 기록 아래 띠. 시범판 단추를 가리지 않게 틀 높이를 그만큼 줄인다.
 // 손님에게는 체험 끝 안내와 사전예약 단추를 함께 둔다(11-23 유호님 「1화가 마치면 체험은 여기까지 … 궁금하면 이쪽에 등록해달라고」). 사전예약은 새 탭이라 이야기는 이 탭에서 이어진다.
 function showBand(lang=currentLang()){
  const content=document.querySelector('#panel-content');if(!content||content.querySelector('.seoul-cta'))return;
  const say=key=>escape(seoulText(key,lang)),guest=!client().snapshot;
  const band=document.createElement('div');band.className=guest?'seoul-cta is-trial':'seoul-cta';
  band.innerHTML=guest
   ?`<div class="seoul-trial" lang="${escape(lang)}"><strong>${say('trialEnd')}</strong><span>${say(ep2On()?'trialMoreEp2':'trialMore')}</span></div><div class="seoul-cta-row"><a class="felt-button" href="${escape(reserveUrl(lang))}" target="_blank" rel="noopener">${say('reserve')}<span aria-hidden="true">↗</span></a><button type="button" class="plain-button">${say('toCrowd')}</button></div>`
   :`<button type="button" class="felt-button">${say('toCrowd')}</button>`;
  band.querySelector('button').addEventListener('click',()=>{try{session?.api?.wake();}catch{}close();});
  content.append(band);
 }
 // 내 사진: 틀이 묻고 연다. 손님 · 다른 주인 · 시범 밖이면 서버에 묻지 않고 끈다. 요청이 실패하면 null(모름 — 틀이 앞 상태를 둔다).
 const photoOwner=()=>{const s=session,who=owner();return s&&who!=='guest'&&who===s.owner&&me2?who:null;};
 async function photo(){
  const who=photoOwner();if(!who)return {on:false};
  let out;try{out=await me2.status();}catch{return null;}
  return photoOwner()===who?photoView(out):null;
 }
 // 서울행 틀은 모달 <dialog>다. 사진 판(#world-panel)은 닫힌 채에서 showModal로 열려야 틀 위 맨 윗겹에 선다 —
 // 이미 열려 있거나 닫히는 중(0.16초)이면 틀 아래에 깔리므로 먼저 바로 닫는다. 판이 닫히면 새 상태를 틀에 돌려준다.
 async function openPhoto(){
  const who=photoOwner();if(!who)return {on:false};
  const panel=document.querySelector('#world-panel');
  if(panel?.open){close();if(panel.open)panel.close();}
  try{await me2.open();}catch{}
  if(panel?.open)await new Promise(res=>{const onClose=()=>setTimeout(()=>{if(!panel.open){panel.removeEventListener('close',onClose);res();}},0);panel.addEventListener('close',onClose);});
  return photo();
 }
 let finish=()=>{};
 // 학교를 열 수 없는 계정: 셸이 넘기는 막힘(지금은 튜터 상태의 blocked). 읽지 못하면 막힌 것으로 본다(decide와 같은 규칙).
 function keep4Ready(){
  if(typeof openKeep4!=='function')return false;
  try{return !tutorStatus(owner())?.blocked;}catch{return false;}
 }
 function openKeep4Now(){
  if(!keep4Ready())return false;
  try{if(openKeep4()===false)return false;}catch{return false;}
  finish();
  return true;
 }
 // 내 길의 2화 칸(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」). 틀은 따로 셈하지 않는다: 내 길을 그릴 때마다 cell을 묻고, 누르면 할 일만 부른다.
 // 고르기 창과 로그인 판(#world-panel)도 사진 판처럼 닫힌 채에서 열려야 틀 위에 선다(openPhoto).
 const overFrame=()=>{const panel=document.querySelector('#world-panel');if(panel?.open){close();if(panel.open)panel.close();}};
 // 다시 보기(?seoul=1로 다시 여는 끝낸 기록)도 틀이 저장하지 않으므로 저장하지 않는 판이다.
 // 한 번 읽은 학생의 기록을 다시 읽는 몇 초 동안에는 직전 값을 그대로 낸다(내 4급 keep4-host와 같은 규칙) — 창을 오갈 때마다 단추가 사라졌다 돌아오지 않게.
 // 그 사이에 누르면 여는 길이 기록을 기다린다(app-shell launchGame의 recheck, 저장된 내 길은 follow). 직전 값은 화마다 따로 둔다.
 const lastCell={};
 function cellOf(ep){
  let value=null;try{value=ep2.season1.cell({keep:!!(session?.keep||session?.replay),ep,road:true});}catch{return null;}
  const last=lastCell[ep];
  if(value?.state==='wait'&&value.reason==='불러오는중')return last?.session===session&&last.owner===owner()?last.value:value;
  lastCell[ep]={session,owner:owner(),value};return value;
 }
 // 고르기 창을 띄웠으면 참. 다른 창에서 이미 골라 고를 것이 없으면 거짓이고, 틀이 다시 불러온다.
 const chooseOver=()=>{overFrame();return ep2.choose()===true;};
 const ep2Bridge=Object.freeze({
  cell:()=>cellOf(EP2),
  saved:()=>savedRoad(),
  login(){overFrame();ep2.login();},
  choose:chooseOver,
  recheck:()=>ep2.season1.recheck(),
 });
 // 내 길의 3화 칸(장 261217-LIFE-seoul-drama-ep3-play 「누가 언제 3화를 여나」). 2화 칸과 같은 일을 하되 3화의 값을 낸다. 손님에게는 3화의 단추가 없어 로그인이 없다.
 // 2화 칸과 이름을 나눠 두어, 3화를 모르는 옛 다리에서는 틀이 3화 칸을 지금 모양 그대로 그린다.
 const ep3Bridge=Object.freeze({
  cell:()=>cellOf(EP3),
  saved:()=>savedRoad(),
  choose:chooseOver,
  recheck:()=>ep2.season1.recheck({ep:EP3}),
 });
 // 내 길의 4화와 5화 칸(장 261219-LIFE-seoul-drama-ep4-5-play 「누가 언제 여나」). 3화 칸과 같은 일을 그 화의 값으로 한다. 손님에게는 단추가 없어 로그인이 없다.
 const laterBridge=ep=>Object.freeze({cell:()=>cellOf(ep),saved:()=>savedRoad(),choose:chooseOver,recheck:()=>ep2.season1.recheck({ep})});
 const ep4Bridge=laterBridge(EP4),ep5Bridge=laterBridge(EP5),ep6Bridge=laterBridge(EP6),ep7Bridge=laterBridge(EP7),ep8Bridge=laterBridge(EP8);
 const host=Object.freeze({
  ready(api){const s=session;if(!s)return;s.api=api;try{api.setLang(currentLang());}catch{}s.markReady?.(api);},
  reduced:()=>!!home.state?.reduced,insets,save,prepareEpisode,openEpisode,
  // 첫날 끝 · 맞춤 앞면(world-front-entry.mjs)이 켜졌나 — 켜졌으면 내 길 끝 단추가 「오늘 마무리하기」다.
  front:()=>{try{return !!frontOn();}catch{return false;}},
  // 서울행이 끝나면 새솔대학교(world-school-entry.mjs)가 홈인가 — 참이면 1화 끝 내 길의 끝 단추가 「학교로 가기」다.
  school:()=>{try{return !!schoolOn();}catch{return false;}},
  photo,openPhoto,
  leave(){finish();},
  // 내 길 목표 칸 아래 「내 4급」 줄(내 4급 장 만들 것 6). 셸이 openKeep4를 주고 학교를 열 수 있는 계정일 때만 함수가 있다 — 없으면 틀이 줄을 숨긴다.
  // 누르면 서울행을 마친 것으로 적지 않고(stage:'left'를 쓰지 않는다) 모은 값만 저장한 뒤 틀을 닫고, 셸이 바로가기 ?keep4=1과 같은 길로 학교 홈의 「내 4급」을 연다.
  get keep4(){return keep4Ready()?openKeep4Now:undefined;},
  // 지금 저장된 기록으로 본 내 길의 이름. 틀이 받은 앞 기록(held)은 여는 때의 것이라, 같은 판에서 합격하면 낡는다.
  roadName:()=>{try{return 내길이름(mine(owner())||{});}catch{return null;}},
  // 2화를 학생에게 열었을 때만 이름이 있다 — 없으면 틀은 지금 모양 그대로 그린다.
  get ep2(){return ep2On()?ep2Bridge:undefined;},
  // 3화를 학생에게 열었을 때만 이름이 있다 — 없으면 틀은 3화 칸을 지금 모양(곧 열려요) 그대로 그린다.
  get ep3(){return ep3On()?ep3Bridge:undefined;},
  // 4화와 5화도 그 화를 학생에게 열었을 때만 이름이 있다 — 없으면 틀은 그 칸을 지금 모양(곧 열려요) 그대로 그린다.
  get ep4(){return epOn(EP4)?ep4Bridge:undefined;},
  get ep5(){return epOn(EP5)?ep5Bridge:undefined;},
  get ep6(){return epOn(EP6)?ep6Bridge:undefined;},
  get ep7(){return epOn(EP7)?ep7Bridge:undefined;},
  get ep8(){return epOn(EP8)?ep8Bridge:undefined;},
 });
 function installHost(){window.SYNKSeoulHost=host;}

 /* ── 타이틀 ── 타이틀을 누른 바로 그 순간(opening.mjs onTap, 동기). 참이면 타이틀이 꽃가루 없이 바로 닫힌다 */
 // beforeTitle은 오프닝을 띄우기 바로 전에 불린다. 돌려주는 값: 이 탭에서 이미 본 오프닝을 다시 보이게 했는가 —
 // 참이면 앱 셸이 그 표시로 먼저 물러난 출시 안내 띠를 다시 붙인다(app-shell reviveLaunchNotice).
 function beforeTitle(){
  if(!active()||native())return false;
  // 'back': 2화 칸에서 로그인하고 돌아온 탭. 저장된 내 길로 바로 가므로 이미 본 오프닝은 다시 보이지 않고 틀만 미리 받는다.
  const m=marked()?'back':mode(),guest=readGuest();
  let rearmed=false;
  // 주소로 그냥 들어오면 누구나 첫 장면부터다(seoulDecision). 이 탭에서 이미 본 오프닝도 처음처럼 다시 보인다.
  if(m==='auto'){try{rearmed=sessionStorage.getItem(OPENING_SEEN)==='1';sessionStorage.removeItem(OPENING_SEEN);}catch{}}
  // 스위치를 끈 판: 돌아온 학생 · 끝낸 손님에게 틀을 괜히 받지 않는다(저장 묻기 뒤 필요해지면 run이 그때 받는다)
  else if(m!=='force'&&m!=='back'&&(guest?guest.stage==='left':hasLocalTutor()))return false;
  mountFrame();
  void decided().then(d=>{note(d);if(!d.run&&session&&!session.begun&&!session.tapped)dropFrame();});
  return rearmed;
 }
 function tap(){
  const s=session;if(!s?.api)return false;
  try{s.api.unlock();}catch{}
  s.tapped=true;
  const d=s.decision;
  if(d?.run&&d.fresh&&languageReady()){
   if(!hasChosenLang()){setLang('ko');try{selectLanguage?.('ko');}catch{}}
   reveal(s.dialog);s.keep=!!d.keep;s.reset=!!d.reset;
   try{s.api.start({at:'title',handoff:true,held:heldOf(d.owner||owner())});s.begun=true;s.api.begin();}catch{s.begun=false;s.dialog.inert=true;s.dialog.classList.add('is-waiting');return false;}
   return true;
  }
  return false;
 }
 // 판별이 먼저 끝나면 탭에서 쓸 수 있게 적어 둔다
 function note(d){if(session){session.decision=d;if(d.owner)session.owner=d.owner;}return d;}

 /* ── 손님 사본 옮기기: 저절로 옮기지 않고 한 번 묻는다 ── ep1이면 계정에 학생증이 이미 있어 1화를 마친 사실만 묻는다(moveAsk) */
 function askMove(guest,{ep1=false}={}){
  const D=guest.dream==='actor'?t('dreamActor'):t('dreamIdol');
  const say=ep1?{title:t('moveEp1Title'),lead:t('moveEp1Lead'),label:'EP.01',what:t('dramaTitle'),body:t('moveEp1Body')}:{title:t('moveTitle'),lead:t('moveLead'),label:'ID',what:[guest.name,D].filter(Boolean).join(' · '),body:t('moveBody')};
  return new Promise(resolve=>{
   moveAnswer=value=>{moveAnswer=null;panel.removeEventListener('close',closed);close();resolve(value);};
   const panel=document.querySelector('#world-panel'),closed=()=>setTimeout(()=>{if(moveAnswer&&!panel.open){moveAnswer=null;panel.removeEventListener('close',closed);resolve('later');}},0);
   show(say.title,`<div class="ws-signin"><p class="ws-lead">${escape(say.lead)}</p><div class="world-notice" data-tone="ok" data-label="${say.label}"><strong>${escape(say.what)}</strong><span>${escape(say.body)}</span></div><div class="world-actions"><button class="felt-button" data-world="seoul-move" data-choice="yes">${escape(t('moveYes'))}</button><button class="plain-button" data-world="seoul-move" data-choice="no">${escape(t('moveNo'))}</button></div></div>`,'world-seoul-move');
   panel.addEventListener('close',closed);
  });
 }
 // 손님의 것을 계정에 적는다. arrival이 null이면 1화를 마친 사실만이다. 계정의 보낼 목록에 실제로 적힌 것을 확인했을 때만 참이다(season1-host moveGuest) —
 // 생활 기록의 보통 저장은 기기 저장이 실패해도 값을 돌려준다. 셸이 저장 통로를 주지 않으면 지금 길 그대로 서울행 기록만 적는다.
 function moveGuest(arrival){
  const at=Date.now();
  if(ep2?.season1)return ep2.season1.moveGuest({arrival:arrival&&{...arrival,updatedAt:at}})?.ok===true;
  return !!arrival&&!!life.progress?.setArrival?.({...arrival,updatedAt:at});
 }

 /* ── 언어: 고른 언어가 없고 기기가 한국어가 아니면 지금의 언어 판을 먼저 ── */
 async function language(){
  if(hasChosenLang())return;
  const suggested=suggestedLang();
  if(suggested==='ko'){setLang('ko');try{selectLanguage?.('ko');}catch{}return;}
  await new Promise(resolve=>{let settled=false;const end=()=>{if(!settled){settled=true;resolve();}};
   try{openLangPicker({home,onChoose:lang=>{try{selectLanguage?.(lang);}catch{}},then:()=>{try{session?.api?.unlock();}catch{}end();},onClose:end});}catch{end();}});
  if(!hasChosenLang())setLang(suggested||'en');
 }

 /* ── 돌리기 ── 끝나면 돌아온다. 그 뒤는 앱 셸이 관문으로 넘긴다 */
 async function run(){
  let d=note(await decided());decision=null;
  if(d.ask){
   const guest=readGuest();
   const answer=guest?await askMove(guest,{ep1:!!d.ep1}):'no';
   if(answer==='later'){dropFrame();return 'later';}
   if(answer==='yes'&&guest){
    // 계정에 실제로 저장됐을 때만 기기 사본을 지운다. 막히면(쓰기 막힘 · 아직 준비 전 · 그새 계정이 바뀜) 유일한 원본을 남기고 다음에 다시 묻는다.
    let saved=false;try{saved=owner()===d.owner&&moveGuest(d.ep1?null:guest);}catch{}
    if(!saved){home.toast?.(t('failed'));dropFrame();return 'later';}
   }
   if(answer==='no'&&guest)unmark();   // 저장하지 않겠다고 했으면 2화 칸에서 남긴 표시도 거둔다
   dropGuest();resumed=true;
   d=note(await decided());decision=null;
  }
  // 계정으로 들어왔는데 내 길로 갈 일이 없으면 2화 칸에서 남긴 표시도 여기서 끝난다. 기록이 막혔거나 못 읽었으면(주인 없음) 다음을 위해 둔다.
  if(!d.run){if(d.owner&&d.owner!=='guest'&&!d.blocked)unmark();dropFrame();return 'skipped';}
  if(!session?.dialog)mountFrame();
  session.owner=d.owner;note(d);
  if(!session.begun)await language();
  const api=await Promise.race([session.ready,new Promise(res=>setTimeout(()=>res(null),FRAME_WAIT_MS))]);
  if(!api){dropFrame();return 'failed';}
  raise();
  if(!session.begun){
   // 처음 온 학생이 타이틀을 눌렀으면 그 누름으로 깨운 소리로 바로 잇는다. 이어 오는 학생은 틀의 시작 화면(한 번 누름 · 정문부터)이나 내 길로.
   const auto=d.at==='title'&&d.fresh&&session.tapped;
   // 새로 여는 판(fresh)은 앞 기록을 틀에 싣지 않는다. 링크로 다시 들어온 학생도 처음 온 학생과 같은 첫 장면을 본다.
   session.keep=!!d.keep;session.reset=!!d.reset;session.replay=!!d.replay;
   // 새로 여는 판에도 앞 기록의 진도(held)는 싣는다. 지원서를 낸 학생의 부스와 5화 합격 뒤 꿈 바꾸기가 그 기록대로 잠겨 보인다(저장은 keep이 막는다).
   api.start({at:d.at,arrival:d.fresh?null:mine(d.owner),...(d.fresh?{held:heldOf(d.owner)}:{}),replay:!!d.replay,handoff:auto});
   if(auto){session.begun=true;api.begin();}
  }
  // 2화 칸에서 로그인한 표시는 계정으로 한 번 들어오면 지운다(손님으로 돌아왔으면 30분 동안 둔다)
  if(d.owner!=='guest')unmark();
  await new Promise(res=>{finish=res;});
  finish=()=>{};
  flushPending();
  dropFrame();
  syncDoor();
  await follow();closed();
  return 'done';
 }
 // 우리 동네의 「내 길」 문. 서울행 기록이 있는 학생에게만 보인다
 function syncDoor(){
  const has=!!mine(owner());let door=document.querySelector('#my-road-button');
  if(!door&&has){const bar=document.querySelector('.world-topbar'),settings=document.querySelector('#settings-open');if(!bar)return;door=document.createElement('button');door.className='road-door';door.id='my-road-button';door.dataset.homeHost='road';bar.insertBefore(door,settings);}
  if(door){door.textContent=t(roadName());door.hidden=!has;}
 }
 // opts.part==='mom': 학교 오늘의 하루 「엄마 쪽지가 왔어요」 — 틀이 내 길을 열며 엄마 쪽지를 바로 띄운다(「나중에」로 미룬 학생도).
 async function openRoad(opts={}){
  if(session?.dialog)return;
  const arrival=mine(owner());if(!arrival)return;
  mountFrame();session.owner=owner();
  const api=await Promise.race([session.ready,new Promise(res=>setTimeout(()=>res(null),FRAME_WAIT_MS))]);
  if(!api){dropFrame();home.toast?.(t('failed'));return;}
  // 학생증 전에 멈춘 학생(로그인한 채 시작하고 스위치가 꺼져 문으로 돌아온 경우)은 내 길이 아니라 틀의 시작 화면으로
  raise();api.start({at:['card','left'].includes(arrival.stage)?'road':'title',arrival,...(opts?.part?{part:opts.part}:{})});
  await new Promise(res=>{finish=res;});
  finish=()=>{};flushPending();dropFrame();syncDoor();
 }
 /* ── 저장된 내 길로 옮겨 가기 ── 저장하지 않는 판의 「저장된 내 길에서 이어 보기」와, 갈린 기록을 고른 뒤가 같은 길을 쓴다.
    부르는 쪽이 바로 열면 앞 틀이 아직 남아 있어 아무 일도 일어나지 않고, 앱 셸은 서울행이 끝난 줄 알고 입장 관문을 함께 연다. 그래서 savedRoad는 떠 있는 틀을
    끝내기만 하고, 그 틀을 돌리던 run()과 showRoad()가 앞 틀을 치운 다음 이어서 연다. 관문은 그것까지 닫힌 뒤 한 번만 열린다. */
 let nextRoad=false,moving=false;
 function savedRoad(){
  const s=session;
  if(!s?.dialog){void showRoad();return true;}
  if(!s.raised)return false;   // 아직 올라오지 않은 틀은 끝낼 것이 없다(이미 저장된 내 길로 가는 중이거나 타이틀 아래에서 받는 중)
  // 앞 틀이 모아 둔 쓰기는 버린다 — 고른 기록 위에 옛 값을 다시 쓰지 않게. 서울행을 마친 것(stage:'left')으로 적지도 않는다.
  s.gone=true;s.pending={};nextRoad=true;finish();
  return true;
 }
 async function follow(){
  while(nextRoad){
   nextRoad=false;moving=true;
   try{await life.ensure?.();await openRoad();}catch(error){console.warn('Saved road skipped',error);dropFrame();}finally{moving=false;}
  }
 }
 // 내 길이 다 닫혔다: 그사이 다시 세운 기록으로 홈과 학교를 그리라고 셸에 알린다(app-shell redrawLife).
 function closed(){if(!session?.dialog)try{ep2?.closed?.();}catch{}}
 // 우리 동네와 학교의 「내 길」
 async function showRoad(opts){await openRoad(opts);await follow();closed();}
 // 기록의 상태가 바뀌었다(불러옴, 갈림, 다시 세움): 떠 있는 틀에 2화 칸을 다시 그리라고 알린다. 틀이 칸 값을 다시 묻고, 같으면 그대로 둔다.
 function refreshRoad(){if(!ep2On()||!session?.raised||session.gone)return;try{session.api?.refresh?.();}catch{}}
 // 서울행 중 주인이 바뀌면(다른 탭 로그인 · PC 창 연결) 다시 불러 판별부터 한다. 저장은 걸음마다 되어 있다.
 // 서울행 밖이면 「내 길」 문만 새 주인에게 맞춘다(새 계정의 생활 기록이 아직이면 숨고, 관문의 onEnter가 다시 맞춘다).
 function onIdentity(){const s=session;if(s?.raised&&s.owner!==owner())location.reload();else if(!s)syncDoor();}
 return Object.freeze({active,beforeTitle,tap,run,openRoad:showRoad,savedRoad,refreshRoad,syncDoor,onIdentity,arrival:who=>mine(who),moveChoice:value=>moveAnswer?.(value==='yes'?'yes':'no'),get open(){return !!session?.dialog;}});
}
