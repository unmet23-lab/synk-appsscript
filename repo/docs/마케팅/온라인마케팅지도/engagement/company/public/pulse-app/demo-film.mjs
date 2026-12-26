import {mountRequestFlow} from './request-flow.mjs';
import {emptyAnswers} from './request-data.mjs';
import {mountBrief,roomView,mountRoom,draftView,mountDraft,directionView,mountDirection,exampleHead,journalView,journalOverlay,journalSetOpen,journalFocus,journalRelease,JOURNAL_SHEET,briefView,briefSetOpen,briefRelease,briefFocus} from './film-views.mjs';
import {journalModel,directionModel,roomModel,firstReply} from './room-view.mjs';
import {projectView} from './views.mjs';
import {mountReview} from './film-review.mjs';
import {approveAsk,mountDecide} from './slide-decide.mjs';
import {fixedOf,fixedLook} from './fixed-look.mjs';
import {pointFilm,pointStills,stillNotes} from './point-note.mjs';
import {esc,copyOut} from './api.mjs';
import {play} from './motion.mjs';

// 예시 프로젝트(2026-11-05 시사실 판): 서버 없이 도는 둘러보기. 도담중공업 기업 홍보영상 「이 아이를 보냅니다」 한 편이 의뢰서에서 납품까지 어떻게 흘렀는지 보여 준다
// (11-26부터 쓰던 가상 브랜드 반려견 구명조끼 광고를 12-05에 남긴 작품 가운데 하나로 바꿈). 도담중공업은 지어낸 회사로 만든 자체 작품이고, 1차 시안 → 의견 셋 → 2차 시안은 실제 제작(11-08 15:08 판 → 11-09 최종본) 그대로다.
const S='./assets/request/';
const still=name=>`${S}${name}.webp`;
export const DEMO_FILES=[{src:still('file-dodam-cover'),label:'보낼 터빈',size:'836 × 470'},{src:still('file-dodam-hall'),label:'조립 현장',size:'1280 × 640'}];
// 예시 날짜(12-03): 11월에 멈춰 있던 날짜를 늘 오늘 기준으로 센다. 넷째 날(2차 시안 · 문의)이 어제라 모든 일이 지난 일로 보이고,
// 받으실 날은 결제한 둘째 날부터 60초 패키지 21일이다(서버 payment_confirm과 같은 셈).
const kstDay=offset=>{const now=new Date(Date.now()+9*3600000);return new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+offset));};
const isoDay=offset=>kstDay(offset).toISOString().slice(0,10);
const DAY1=-4,PAY_DAY=DAY1+1,DUE_AT=PAY_DAY+21;
// 접수 번호도 서버(pulse-requests requestNumber)처럼 접수한 날의 월일을 담는다. 예시 방은 첫째 날, 예시 의뢰서의 접수증은 오늘이다(12-03 화면 검수 F3).
const demoNumber=offset=>`P-${isoDay(offset).slice(5).replace('-','')}-7F3A`;
const DUE=isoDay(DUE_AT),DUE_SAY=(d=>`${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`)(kstDay(DUE_AT)),DUE_LABEL=`${DUE_SAY} (${'일월화수목금토'[kstDay(DUE_AT).getUTCDay()]})`;
export const DEMO_BRIEF=[['광고할 것','도담중공업 기업 홍보영상, 브랜드나 기업 전체'],['올릴 곳','유튜브와 웹사이트'],['길이와 구성','60초, 브랜드 필름, 또는 30초 시리즈 3편, 129만원, 21일, 수정 3회'],['보는 사람','발전소와 플랜트에 들일 설비를 고르는 담당자'],['남길 것','우리가 만든 기계는 어디서든 잘 돌아가요'],['화면 글자','어디서든, 잘 돌아갑니다\n도담중공업'],['피할 말','경쟁사 이름, 무사고 보장, 부풀린 숫자'],['무엇으로','이야기로 여운을'],['모델','추천해 주세요'],['받고 싶은 날',DUE_LABEL],['최종 확인','의뢰하신 분']];
const ROOM={title:'도담중공업 기업 홍보영상',number:demoNumber(DAY1),manager:'김하늘',brief:DEMO_BRIEF.slice(0,6),files:DEMO_FILES,others:[],answered:[],canEdit:true,asks:[{id:'demo-logo',label:'로고 파일',why:'끝 화면에 그대로 얹어요. AI나 SVG가 가장 좋고, 배경이 없는 PNG도 괜찮아요.'},{id:'demo-facts',label:'내레이션에 쓸 숫자',why:'「삼백 톤」과 「삼 년」을 그대로 말해도 되는지 알려 주세요. 실제와 다르면 맞춰 고쳐요.'}]};
const CUTS=[
  {seconds:3.4,what:'푸른 도면 빛이 비친 기술자의 눈에서 시작해요.',say:'이게 다 크면,',text:'',shot:'sheet-dodam-01'},
  {seconds:5.8,what:'어두운 공장 바닥에 용접 불꽃이 튀어요.',say:'삼백 톤 나갑니다',text:'',shot:'sheet-dodam-02'},
  {seconds:5.6,what:'환한 조립장에 회전체가 누워 있고, 두 사람이 날개를 살펴요.',say:'날개는 한 장씩, 손으로 달아 줬습니다',text:'',shot:'sheet-dodam-04'},
  {seconds:6.4,what:'작업자가 장갑 낀 손으로 터빈 덮개를 한 칸씩 맞춰요.',say:'볼트 하나도, 그냥 넘긴 적 없습니다',text:'',shot:'sheet-dodam-05'},
  {seconds:4.6,what:'다 지은 터빈 곁에서 기술자가 천장을 올려다봐요.',say:'삼 년을, 매일 들여다봤습니다',text:'',shot:'sheet-dodam-06'},
  {seconds:9.8,what:'터빈이 트레일러에 실려 공장 문을 나서요. 짐칸 뒤에는 노란 아기 그림 표지가 붙어 있어요.',say:'다 컸습니다',text:'',shot:'sheet-dodam-07'},
  {seconds:10.6,what:'시험장 조종석에서 레버를 밀어 처음으로 시동을 걸어요. 화면 속 터빈에 불이 들어와요.',say:'이제, 처음으로 깨워 봅니다',text:'',shot:'sheet-dodam-11'},
  {seconds:3,what:'손바닥이 터빈에 닿는 순간 모든 소리가 끊겨요.',say:'',text:'',shot:'sheet-dodam-08'},
  {seconds:7,what:'노을이 드는 열린 문 앞에 터빈이 떠날 채비를 하고 서 있어요.',say:'오늘은, 이 아이를 보냅니다',text:'',shot:'sheet-dodam-09'},
  {seconds:5.1,what:'노을 진 도시 위로 송전탑이 서고, 끝 줄 뒤에 회사 이름이 켜져요.',say:'어디서든, 잘 돌아갑니다',text:'어디서든, 잘 돌아갑니다\n도담중공업',shot:'sheet-dodam-10'},
].map(({shot,...cut})=>({...cut,src:still(shot)}));
const ONE_LINE='우리가 만든 기계는 어디서든 잘 돌아가요';
const DRAFT={round:2,oneLine:ONE_LINE,cuts:CUTS,model:null,ratio:'16:9'};
// 문 앞에서 장면 이미지를 짚을 때 쓰는 컷 표(boardOf와 같은 이름의 컷). round가 example이라 짚은 자리를 이 기기에 적지 않는다(point-note.mjs keepSpot).
const STILLS={...DRAFT,round:'example',persona:true,cuts:CUTS.map((cut,i)=>({...cut,id:`c${i+1}`}))};
const SCRIPT={round:1,oneLine:ONE_LINE,cuts:CUTS.map(({src,...cut})=>cut),model:null,ratio:'16:9'};
// 판 4 B5: 영상 전 확인 1/3은 「방향과 모델」이다(11-07부터 실제 앱). 도담은 특정 카탈로그 모델 없이 작품 자체의 인물(공장을 지켜 온 기술자)로 가므로 모델을 권하지 않고 옷 · 머리 줄도 서지 않는다. A 그림은 완성작의 한 장면, B는 조립장 장면이다.
const DIRECTION_SHOTS={'demo-story':still('w-dodam'),'demo-facts':still('sheet-dodam-04')};
const DIRECTION={round:1,lead:'「어디서든 잘 돌아갑니다」를 두 갈래로 나눴어요. 두 안 모두 공장을 지켜 온 기술자의 시선으로 이야기가 흘러가요.',modelId:'',price:1290000,dueDate:DUE,revisions:3,options:[
  {id:'demo-story',name:'아이를 떠나보내는 마음',sentence:'터빈 한 대를 아이처럼 키워 떠나보내는 날을, 곁을 지킨 한 사람의 눈으로 따라가요.',flow:[{at:'0:00',text:'푸른 도면이 비친 눈과 용접 불꽃에서 시작해요'},{at:'0:25',text:'다 지은 터빈이 트레일러에 실려 공장을 나서요'},{at:'0:49',text:'노을 드는 문 앞에서 「이 아이를 보냅니다」 한마디가 남아요'}],why:'「이야기로 여운을」을 고르셨어요. 크기를 숫자로 늘어놓지 않고, 만든 사람의 마음으로 믿음을 남겨요.',recommended:true},
  {id:'demo-facts',name:'숫자로 보여 주는 규모',sentence:'무게와 날개 수, 시험 시간 같은 숫자를 장면마다 크게 세워 회사의 규모를 보여 줘요.',flow:[{at:'0:00',text:'조립장 전체를 높은 곳에서 내려다보며 시작해요'},{at:'0:20',text:'삼백 톤, 날개 수 같은 숫자가 장면 위에 하나씩 서요'},{at:'0:45',text:'시험장의 첫 시동과 함께 회사 이름이 떠요'}],why:'거래처가 먼저 묻는 숫자를 바로 보여 드려요. 마음에 남는 여운은 덜해요.',recommended:false}]};
// 결제 차례(판 4 B5): 글 콘티를 승인한 뒤 결제 안내를 기다리는 카드(결제 단계 waiting) — 실제 방과 같은 payCard. 오른쪽에는 승인한 글 콘티가 선다.
// 예시에는 받는 계좌를 그리지 않는다(진짜처럼 보이는 계좌 번호를 두지 않게).
const PAY={status:'',phase:'waiting',guide:'',requestedDay:'',price:'129만원',days:21,revisions:3,number:ROOM.number,photo:false};
const demoBackend=()=>({answers:emptyAnswers(),step:'',save:async()=>{},later:()=>{},
  upload:(slot,file,onProgress)=>new Promise(resolve=>{let p=0;const timer=setInterval(()=>{p+=.2;onProgress(Math.min(1,p));if(p>=1){clearInterval(timer);resolve({id:String(Date.now())});}},140);}),
  submit:async()=>({number:demoNumber(0),at:new Date().toISOString(),link:location.href})});
const SCENES=[['request','의뢰서 쓰기'],['room','저희 차례일 때'],['ask','더 여쭐 때'],['direction','방향 고르기'],['script','글 콘티'],['pay','결제'],['draft','장면 이미지'],['make','제작'],['review','영상 확인'],['history','납품']];
const NOT_REAL='예시라 보내지 않아요. 실제 의뢰에서는 담당자에게 바로 전해져요.';
// 예시 일지(판 3b): 장면마다 그 시점까지 담당자와 나눈 말 · 한 일. 실제 앱과 같은 journalModel로 만든다.
const KST=(day,hm)=>`${isoDay(DAY1+day-1)}T${hm}:00+09:00`;
const EXAMPLE_ORDER=['room','ask','direction','script','pay','draft','make','review','history'];
// 제작 장면(12-18 제작 과정 공유 설계 7절): 장면 이미지를 승인한 날 오후, 1차 시안(같은 날 19:00) 전. 목소리와 음악을 마치고 컷을 만드는 중이다(12-25부터 — 문 안에서 앞 네 컷이 움직인다).
// 소식의 클립은 새 파일 없이 1차 시안 파일에서 5초씩 잘라 건다(주소 끝 #t=시작,끝 — 화면이 그 구간만 되풀이한다). 그림은 앱에 있는 장면 이미지다.
const CLIP=(from,to)=>`/pulse-app/demo-assets/dodam-v1.mp4#t=${from},${to}`;
const MAKE_ASSETS=[{id:'demo-p-weld',mimeType:'video/mp4',media:{url:CLIP(3.6,8.6)}},{id:'demo-p-blade',mimeType:'video/mp4',media:{url:CLIP(9.4,14.4)}},{id:'demo-p-cockpit',mimeType:'image/webp',media:{url:'/pulse-app/assets/request/sheet-dodam-11.webp'}},{id:'demo-p-start',mimeType:'video/mp4',media:{url:CLIP(36,41)}}];
const MAKE_PROGRESS=()=>[
  {id:'demo-n1',at:KST(3,'15:30'),stage:'make',step:'sound',text:'내레이션을 낮고 천천히 녹음했어요. 공장 소리를 깔고 말 사이를 넉넉히 비웠어요. 컷은 이 박자에 맞춰 만들어요.',assets:[]},
  {id:'demo-n2',at:KST(3,'16:40'),stage:'make',step:'cuts',text:'용접 불꽃과 날개 다는 장면을 움직이는 컷으로 만들었어요.',assets:['demo-p-weld','demo-p-blade']},
  {id:'demo-n3',at:KST(3,'17:50'),stage:'make',step:'cuts',text:'터빈 덮개를 맞추는 장면까지 영상으로 나왔어요. 첫 시동 장면은 계기판 불빛을 다시 살피고 있어요.',assets:['demo-p-cockpit','demo-p-start']},
];
function exampleRequest(scene){
  const upto=EXAMPLE_ORDER.indexOf(scene),has=id=>upto>=EXAMPLE_ORDER.indexOf(id);
  // castingLooks: 실제 서버와 같은 표식(옷 · 머리 고르기). 도담은 카탈로그 모델 없이 작품 자체의 인물로 가므로 끈다(방향 화면에 옷 · 머리 줄이 서지 않는다).
  const request={status:'submitted',number:ROOM.number,submittedAt:KST(1,'10:12'),answers:{name:'도담중공업 기업 홍보영상',kind:'brand',channels:['youtube'],package:'s60',contactName:'예시 고객'},files:[],asks:[],rounds:[],castingLooks:false};
  if(scene==='ask')request.asks=ROOM.asks.map(ask=>({...ask,status:'open',at:KST(1,'15:20')}));
  if(has('direction')){
    request.asks=ROOM.asks.map((ask,i)=>({...ask,status:'answered',at:KST(1,'15:20'),answer:i?'둘 다 맞아요. 그대로 써 주세요.':'배경 없는 PNG로 보냈어요.',answeredAt:KST(1,'16:05')}));
    Object.assign(request,{status:'confirmed',confirmedAt:KST(1,'17:40'),confirmedBy:'김하늘'});
    request.directionProposal={...DIRECTION,status:scene==='direction'?'open':'chosen',at:KST(2,'10:10'),by:'김하늘',...(scene==='direction'?{}:{chosenId:'demo-story',answeredAt:KST(2,'11:02')})};
  }
  if(has('script'))request.rounds.push({round:1,kind:'script',oneLine:ONE_LINE,note:'내레이션은 낮고 천천히 읽어요. 공장 소리가 들리게 말 사이를 넉넉히 비워요.',sentAt:KST(2,'16:30'),by:'김하늘',scenes:[],...(has('pay')?{approvedAt:KST(2,'18:05')}:{})});
  if(has('pay'))request.scriptApprovedAt=KST(2,'18:05');
  if(has('draft'))request.payment={status:'confirmed',amount:1290000,requestedAt:KST(2,'18:40'),confirmedAt:KST(2,'19:20'),dueDate:DUE};
  if(has('draft'))request.rounds.push({round:2,kind:'images',oneLine:ONE_LINE,note:'',sentAt:KST(3,'11:20'),by:'김하늘',scenes:[],...(has('make')?{approvedAt:KST(3,'14:10')}:{})});
  if(has('make'))request.approvedAt=KST(3,'14:10');
  if(scene==='make')Object.assign(request,{make:{step:'cuts',at:KST(3,'15:40'),trail:[{step:'cuts',from:'sound',at:KST(3,'15:40')}]},progress:MAKE_PROGRESS()});
  return request;
}
const exampleProject=scene=>({id:'demo-film',title:ROOM.title,ownerName:'김하늘',requestFlow:true,versions:[],messages:[],studio:{request:exampleRequest(scene),assets:scene==='make'?MAKE_ASSETS:[]}});
const exampleJournal=(scene,opts)=>journalView(journalModel(exampleProject(scene)),{owner:'김하늘',...opts});
// 예시 일지 열고 닫기: 앱과 같은 규칙(film-views의 journalOverlay · journalSetOpen · journalFocus). 보내기는 예시라 하지 않는다.
let exampleOpener=null;
function bindExampleJournal(root,say,redraw){
  const box=()=>root.querySelector('[data-journal]');
  const close=()=>{journalSetOpen(root,false);const back=exampleOpener;exampleOpener=null;back?.isConnected&&back.focus({preventScroll:true});};
  root.addEventListener('click',event=>{
    const el=box();if(!el)return;
    const opener=event.target.closest('[data-room-do="journal"]');
    if(opener){if(journalOverlay(el)){if(el.classList.contains('is-open')){close();return;}if(root.querySelector('[data-brief].is-open'))briefSetOpen(root,false);exampleOpener=opener;journalSetOpen(root,true);}else el.scrollIntoView?.({block:'start'});journalFocus(el);return;}
    const act=event.target.closest('[data-journal-do]')?.dataset.journalDo;
    if(act==='close'){close();return;}
    // 다시 그리면 새 일지는 닫힌 채라, 연 시트 · 서랍이었으면 그대로 다시 연다(가림막만 남거나 문서가 잠긴 채 남지 않게).
    // more(이전 말 더 보기) · talk(「말만 보기」 — 운영 조각 4 화면 검수 F1)를 부른 쪽이 상태로 들고 다시 그린다.
    if(act==='more'||act==='talk'){const wasOpen=el.classList.contains('is-open');redraw?.(act);if(wasOpen)journalSetOpen(root,true);box()?.querySelector(`[data-journal-do="${act}"]`)?.focus({preventScroll:true});return;}
    if(event.target.closest('[data-journal-go]')){close();say('예시예요. 실제 프로젝트에서는 그 화면으로 옮겨 가요.');}
  });
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&box()?.classList.contains('is-open')&&!document.querySelector('.sx-round-sheet[open],dialog[open]'))close();});
  root.addEventListener('submit',event=>{if(!event.target.closest?.('[data-journal]')||event.target.dataset?.form==='ask')return;event.preventDefault();event.stopPropagation();say(NOT_REAL);event.target.reset?.();},true);
}
// 예시의 의뢰서 서랍(2판 ①): 앱 머리 듣개(app.mjs)는 예시에 닿지 않으므로 같은 열고 닫기를 여기서 단다(서랍은 화면 안 — 머리 「의뢰서」 · 단계 막대 첫 칸 · 지난 결정 줄의 의뢰서 칩).
// 닫으면 연 단추로 초점이 돌아가고, 나눈 말과 함께 열리지 않는다. 안의 고치기 · 자료 더 보내기는 예시라 보내지 않는다고 말한다.
const exampleBrief=(p=ROOM)=>briefView(p);
let briefBack=null;
// 서랍의 지난 결정이 데려가는 예시 장면.
const BRIEF_SCENE={direction:'direction',script:'script',draft:'script',images:'draft',pay:'pay',make:'make',review:'review',history:'history',check:'room',room:'room'};
function openExampleBrief(root,opener=null,paper=''){
  const journal=root.querySelector('[data-journal].is-open');if(journal){journalSetOpen(root,false);exampleOpener=null;}
  const box=briefSetOpen(root,true);if(!box)return;briefBack=opener||document.activeElement;briefFocus(box,paper);
}
function closeExampleBrief(root){if(!root.querySelector('[data-brief].is-open'))return;briefSetOpen(root,false);const back=briefBack;briefBack=null;if(back?.isConnected)back.focus({preventScroll:true});}
function bindExampleBrief(root,say,go){
  root.addEventListener('click',event=>{
    const opener=event.target.closest('[data-room-do="brief"]');if(opener){event.stopPropagation();if(root.querySelector('[data-brief].is-open'))closeExampleBrief(root);else openExampleBrief(root,opener);return;}
    if(event.target.closest('[data-brief-do="close"]')){closeExampleBrief(root);return;}
    const past=event.target.closest('[data-brief] [data-room-go]');if(past){const to=BRIEF_SCENE[past.dataset.roomGo];closeExampleBrief(root);if(to&&go)go(to,{inside:to==='draft'});else say('예시라 이 화면은 열리지 않아요.');return;}
    const inside=event.target.closest('[data-brief] [data-room-do]');if(!inside)return;
    // 고른 방향 카드를 펴고 접는다(앱 app.mjs의 서랍과 같다).
    if(inside.dataset.roomDo==='fold'){const box=event.target.closest('[data-brief]'),key=inside.getAttribute('aria-controls')||'',card=key&&box?.querySelector('#'+CSS.escape(key));if(card){card.hidden=!card.hidden;box.querySelectorAll(`[data-room-do="fold"][aria-controls="${key}"]`).forEach(chip=>chip.setAttribute('aria-expanded',card.hidden?'false':'true'));}return;}
    if(inside.dataset.roomDo==='edit')say('예시라 고치지 않아요. 실제 의뢰에서는 여기서 의뢰서를 고치실 수 있어요.');
    if(inside.dataset.roomDo==='copy-number')copyOut(inside.dataset.number||'').then(()=>{inside.textContent='복사했어요';},()=>{});
  });
  root.addEventListener('change',event=>{if(event.target.closest?.('[data-brief]')&&event.target.matches('[data-room-file]')){event.target.value='';say('예시라 올리지 않아요. 실제 의뢰에서는 여기서 자료를 더 보내실 수 있어요.');}});
  root.addEventListener('keydown',event=>{if(event.key==='Escape'&&root.querySelector('[data-brief].is-open')&&!document.querySelector('.sx-round-sheet[open],dialog[open]'))closeExampleBrief(root);});
}
// 영상 확인 · 납품은 실제 화면을 그대로 그린다. 자료만 가짜이고 서버로 가지 않는다.
// 판마다 영상이 오기 전에 깔 한 장(poster)은 영상이 멈춰 서는 자리(길이의 84%, views.mjs STILL_AT)와 같은 장면이다 — 두 시안 모두 그 자리가 노을 앞의 터빈이라 본편 표지를 쓴다.
// 다른 장면을 깔면 칸을 열 때마다 두 그림이 겹쳐 바뀐다. 실제 손님은 승인한 장면 이미지에서 고른다(views.mjs filmStill).
const BASE='/pulse-app/demo-assets/';
const AT=KST(4,'14:00');
// 영상 상자의 한 장은 views.mjs가 safeUrl로 원점 기준에 풀므로 영상처럼 절대 경로로 둔다.
const POSTER='/pulse-app/assets/films/dodam-heavy-poster-v1.webp';
// 2차 시안은 완성 광고의 본편과 같은 파일이다(같은 주소를 두 번 받지 않게).
const FINAL='/pulse-app/assets/films/dodam-heavy-v1.mp4';
function exampleState(){
  const v1={id:'demo-v1',kind:'preview',label:'1차 시안',guide:'말과 그림이 맞는지, 끝 장면이 어떤지 중심으로 봐 주세요.',createdAt:KST(3,'19:00'),poster:POSTER,media:{url:BASE+'dodam-v1.mp4',mimeType:'video/mp4',fileName:'도담중공업_1차.mp4'}};
  const v2={id:'demo-v2',kind:'preview',label:'2차 시안',guide:'운전석 장면은 트럭이 앞으로 가게 다시 만들고, 자막은 영상 결에 맞는 명조로 바꾸고, 끝에 회사 로고를 세웠어요.',createdAt:AT,poster:POSTER,media:{url:FINAL,mimeType:'video/mp4',fileName:'도담중공업_2차.mp4'}};
  // 1차 시안에 남긴 의견 셋은 실제 제작 때 받은 말 그대로다(영상 시간 순).
  const asked=[[9.6,'자막이 방송 자막처럼 조금 가벼워 보여요. 영상 분위기에 맞게 바꿔 주실 수 있을까요?'],[32,'운전석 장면에서 트럭이 뒤로 가는 것처럼 보여요. 앞으로 나가는 게 보이면 좋겠어요.'],[59.5,'끝에 회사 로고가 너무 잠깐 지나가요. 로고로 마무리해 주세요.']].map(([seconds,text],i)=>({id:`demo-m${i+1}`,author:'customer',authorName:'예시 고객',action:'feedback',versionId:'demo-v1',seconds,text,resolved:true,at:KST(4,'09:38')}));
  const kinds=[{label:'합의한 범위 안의 수정',scopeNote:'자막 글꼴과 자리 바꾸기',scheduleNote:'2차 시안에 반영'},{label:'제작 오류 정정',scopeNote:'트럭이 앞으로 가는 장면으로 다시 만들기',scheduleNote:'2차 시안에 반영'},{label:'합의한 범위 안의 수정',scopeNote:'끝에 로고를 3초 가까이 세우기',scheduleNote:'2차 시안에 반영'}];
  const scenes=[['눈에 비친 도면',9.4],['한 장씩 다는 날개',16.1],['다 컸습니다',10.1],['처음 깨우는 날',10.6],['이 아이를 보냅니다',15.1]].map(([title,duration],i)=>({id:`demo-s${i}`,title,duration,visibility:'customer'}));
  const talk=[{id:'demo-q1',author:'customer',authorName:'예시 고객',action:'support',text:'다음 달 발전 설비 전시회 전에 받을 수 있을까요?',at:KST(4,'10:02')},{id:'demo-q2',author:'staff',authorName:'김하늘',text:`네, ${DUE_SAY}에 맞춰 드려요. 2차 시안은 오늘 오후에 올려요.`,at:KST(4,'10:30')}];
  return {mode:'customer',demo:false,example:true,tab:'review',versionId:'',compare:false,reviewPanel:'note',error:'',rememberOffer:false,journalAll:false,journalTalk:false,project:{id:'demo-film',title:ROOM.title,ownerName:'김하늘',stage:'review',revision:1,requestFlow:true,versions:[v1,v2],messages:[...asked,...talk],
    closeout:{deliveryKey:'demo',canConfirm:true,files:[{id:'demo-final',label:'61초 본편'}]},
    studio:{scenes,assets:[],comments:[],sceneReviews:[],request:exampleRequest('review'),
      feedbackRounds:{latestVersionId:'demo-v2',latestVersionLabel:'2차 시안',canDraft:true,maxItems:30,nextNumber:2,drafts:[],rounds:[{id:'demo-r1',number:1,versionId:'demo-v1',versionLabel:'1차 시안',representativeName:'예시 고객',submittedAt:KST(4,'09:40'),items:asked.map((m,i)=>({id:`demo-i${i+1}`,messageId:m.id,seconds:m.seconds,text:m.text,resolved:true,classification:kinds[i]}))}]}}}};
}
const asFinal=state=>{const v2=state.project.versions[1];state.project.stage='delivered';state.project.versions=[...state.project.versions.map(v=>({...v,approvedAt:v.id==='demo-v2'?KST(4,'16:00'):undefined})),{id:'demo-final',kind:'final',label:'61초 본편',guide:'유튜브와 웹사이트에 그대로 올릴 수 있는 16:9 파일이에요. 예시에는 본편만 실었고, 실제로는 자막 없는 판도 함께 드려요.',createdAt:KST(4,'18:20'),poster:v2.poster,media:{...v2.media,fileName:'도담중공업_61초.mp4'}}];return state;};

// ── 문이 있는 방(12-25) ── 예시도 실제 방과 같은 자료 틀(room-view.mjs roomModel)로 그린다. 예시라 비어 있는 것(의뢰서 줄, 받은 자료, 방향 그림, 컷)만 여기서 채운다.
// 제작 장면의 컷: 실제 제작처럼 컷마다 가벼운 파일 하나다(1차 시안에서 그 컷 자리만 잘라 위아래 검은 띠를 걷었다). 앞 네 컷은 보여 드렸고 다섯째를 만드는 중이다.
const CUT_AT=['15:40','15:40','16:40','17:50'];
const boardOf=scene=>({cuts:CUTS.map((cut,i)=>{const at=scene==='make'?CUT_AT[i]||'':'',state=scene!=='make'?'':at?'shown':i===CUT_AT.length?'making':'wait';return {id:`c${i+1}`,src:cut.src,sec:cut.seconds,what:cut.what,state,at:at?KST(3,at):'',clip:at?`${BASE}dodam-cut-0${i+1}.mp4`:''};})});
// 선물은 여기서 보이지 않는다: 미리 알리지 않는 것이 선물의 원칙이다(설계 4절).
function exampleRoom(scene,project,visit='',stills=null){
  const p=roomModel(project),chosen=p.direction?.chosen,rounds=project.studio.feedbackRounds;
  return {...p,brief:ROOM.brief,files:ROOM.files,others:[],canEdit:true,projectId:`example:${scene}${visit}`,
    ...(chosen?{direction:{...p.direction,chosen:{...chosen,src:(DIRECTION_SHOTS[chosen.id]||'').replace(/^\.\//,'/pulse-app/')}}}:{}),...(scene==='pay'?{pay:PAY}:{}),
    ...(['draft','make','review','history'].includes(scene)?{board:boardOf(scene)}:{}),...(scene==='draft'?{draft:{...STILLS,feedbackAt:project.studio.request.rounds.at(-1).feedbackAt||''},marks:stillNotes(STILLS,stills).length}:{}),...(scene==='review'?{marks:rounds.drafts[0]?.items.length||0,fixed:fixedOf(project)?.items.length||0}:{}),...(p.film?{film:{...p.film,trim:.0593}}:{}), // 본편은 위아래 검은 띠(1080 가운데 64줄씩)가 영상 안에 있다
    ...(scene==='room'?{reply:firstReply(project,'check',Date.parse(KST(1,'10:20')))}:{})};
}

// 짚거나 적은 의견은 이 화면에만 담는다. 서버의 초안과 같은 꼴이라 짚는 방(point-note.mjs)과 의견 칸이 그대로 쓴다.
let noted=0;
function keepNote(rounds,action,{itemId='',text='',seconds=null}){
  const draft=rounds.drafts[0]||{id:'demo-d1',current:true,versionId:rounds.latestVersionId,versionLabel:rounds.latestVersionLabel,items:[]},old=draft.items.find(item=>item.id===itemId);
  const items=action==='remove_feedback_draft_item'?draft.items.filter(item=>item!==old):old?draft.items.map(item=>item===old?{...old,text}:item):[...draft.items,{id:`example:n${++noted}`,seconds,text}];
  rounds.drafts=items.length?[{...draft,items:items.sort((a,b)=>(a.seconds??1e9)-(b.seconds??1e9))}]:[];
}
// 보낸 뒤의 방(「의견을 반영하고 있어요」)도 진짜와 같은 규칙이 정하게, 서버가 하던 일을 이 화면 안에서 한다: 모은 의견이 한 묶음이 된다. 장면 이미지는 그 판에 받은 때가 적힌다.
function takeNotes(project){
  const rounds=project.studio.feedbackRounds,draft=rounds.drafts[0],at=KST(4,'15:00');rounds.drafts=[];if(!draft)return;
  const items=draft.items.map(item=>({...item,messageId:`${item.id}:m`,resolved:false}));
  rounds.rounds.push({id:`demo-r${rounds.nextNumber}`,number:rounds.nextNumber++,versionId:draft.versionId,versionLabel:draft.versionLabel,representativeName:'예시 고객',submittedAt:at,items});
  project.messages.push(...items.map(item=>({id:item.messageId,author:'customer',authorName:'예시 고객',action:'feedback',versionId:draft.versionId,seconds:item.seconds,text:item.text,resolved:false,at,workflow:{status:'new'}})));
}
const takeStills=(project,count)=>Object.assign(project.studio.request.rounds.at(-1),{feedbackAt:KST(3,'13:00'),changes:count});

// 둘러보기. 시안은 extra로 첫 화면 · 내부 확인 같은 장면을 앞에 더한다. 손님 예시에는 내부 화면을 싣지 않는다.
// 예시 「방향 고르기」 장면의 자료와 화면(시험이 실제 예시 그대로를 보게 한 자리에서 만든다 — 모델 고르기 칩 없이 기술자 장면 스틸이 선다).
const exampleDirectionInfo=()=>{const info=directionModel({title:ROOM.title,studio:{request:exampleRequest('direction')}});info.options=info.options.map(o=>({...o,src:DIRECTION_SHOTS[o.id]||''}));return info;};
export function exampleDirection(){
  const info=exampleDirectionInfo();
  return {info,html:directionView({...ROOM,state:'direction',stage:'draft',hasRound:false,direction:info},{bar:true})};
}
export function mountFilmDemo(host,{internal=false,start='',onLeave,extra=[]}={}){
  const scenes=[...extra.map(item=>[item.id,item.label]),...SCENES],nav=document.createElement('nav');nav.className='sx-demo-nav';nav.setAttribute('aria-label','예시 둘러보기');
  nav.innerHTML=`<span class="sx-small">${internal?'시안':'예시'}, 가상 브랜드로 만든 자체 작품</span>${scenes.map(([id,label])=>`<button type="button" class="sx-small" data-scene="${esc(id)}">${esc(label)}</button>`).join('')}${onLeave?'<button type="button" class="sx-small sx-link" data-proto-leave>나가기</button>':''}`;
  document.body.append(nav);
  // 예시라 실제로 보내지 않는 단추는 그 자리에서 그렇게 말한다.
  let noteTimer=0;
  const say=text=>{let box=document.querySelector('.sx-demo-note');if(!box){box=document.createElement('p');box.className='sx-demo-note sx-small';box.setAttribute('role','status');document.body.append(box);}box.textContent=text;box.hidden=false;play(box,[{opacity:0},{opacity:1}],{duration:220});clearTimeout(noteTimer);noteTimer=setTimeout(()=>{box.hidden=true;},3600);};
  let handle=null,state=exampleState(),nextPanel='',scene='',visits=0;
  let stills=null,marked=[]; // 짚거나 적고 아직 보내지 않은 것(장면 이미지, 영상). 문 앞과 안쪽 화면이 함께 쓰고, 다른 장면을 보고 와도 남아 있다.
  function clear(){handle?.unmount?.();handle=null;const next=host.cloneNode(false);host.replaceWith(next);host=next;document.documentElement.classList.remove('view-dr','has-journal-open','has-brief-open');journalRelease();briefRelease();exampleOpener=null;briefBack=null;return next;}
  // 실제 화면을 그리고, 앱이 하던 일(시안 고르기 · 의견 넣기 · 나란히 보기)을 여기서 가짜로 한다.
  function drawProject(root,tab){
    state.tab=tab;
    const old=root.querySelector('#review-video'),kept=old?{node:old,t:old.dataset.holding?0:old.currentTime,playing:!old.paused}:null;
    handle?.unmount?.();
    const briefOpen=!!root.querySelector('[data-brief].is-open');
    root.innerHTML=projectView(state)+exampleBrief();if(briefOpen)briefSetOpen(root,true);
    // 영상 확인과 납품은 의뢰 흐름 손님과 같은 화면 하나다(판 3). 납품은 최종본이 고른 채로 열린다.
    {
      const fresh=root.querySelector('#review-video');
      if(kept&&fresh&&kept.node.dataset.version===fresh.dataset.version){fresh.replaceWith(kept.node);if(kept.playing)kept.node.play().catch(()=>{});}
      else if(kept&&fresh&&kept.t){fresh.addEventListener('loadedmetadata',()=>{fresh.currentTime=Math.min(kept.t,fresh.duration||kept.t);if(kept.playing)fresh.play().catch(()=>{});},{once:true});}
      const versions=state.project.versions,current=state.versionId||versions.filter(v=>v.kind==='final').at(-1)?.id||versions.filter(v=>v.kind==='preview').at(-1)?.id,prior=current==='demo-v2'?{id:'demo-v1',src:BASE+'dodam-v1.mp4'}:null;
      handle=mountReview(root,{previous:prior});
    }
    mountRoom(root,{animate:false,onGo:to=>{if(to==='request')openExampleBrief(root);else if(to==='check')go('room');else if(to==='room')go(scene,{back:true});else if(to==='draft')go('draft',{inside:true});else if(to==='review')go(state.project.stage==='delivered'?'history':'review');},onContact:()=>say(NOT_REAL),onPaper:()=>say('예시 자료예요.')});
  }
  function bindProject(root){
    root.addEventListener('click',event=>{
      const button=event.target.closest('[data-action]');if(!button)return;
      event.stopPropagation();
      const action=button.dataset.action,id=button.dataset.id,rounds=state.project.studio.feedbackRounds;
      if(action==='version-pick'){state.versionId=id;state.compare=false;drawProject(root,'review');}
      if(action==='compare'){state.compare=!state.compare;drawProject(root,'review');}
      if(action==='review-panel'){state.reviewPanel=button.dataset.panel;drawProject(root,'review');if(state.reviewPanel==='ask')root.querySelector('.review-form textarea')?.focus({preventScroll:true});}
      if(action==='latest-version'){state.versionId='';drawProject(root,'review');}
      if(action==='seek'){
        // 그 의견이 달린 판으로 옮긴 뒤 그 순간에 선다(지난 판 의견을 지금 판 위에 잘못 보이지 않게).
        const at=Number(button.dataset.seconds)||0,want=button.dataset.version,now=state.versionId||state.project.versions.filter(v=>v.kind==='preview').at(-1)?.id;
        if(want&&want!==now){state.versionId=want;state.compare=false;drawProject(root,'review');const video=root.querySelector('#review-video');video?.addEventListener('loadedmetadata',()=>{video.currentTime=at;},{once:true});}
        else{const video=root.querySelector('#review-video');if(video){video.currentTime=at;video.pause();}}
      }
      if(action==='round-remove-item'&&rounds.drafts[0]){keepNote(rounds,'remove_feedback_draft_item',{itemId:id});drawProject(root,'review');}
      if(action==='open-round-submit'){const box=root.querySelector('.round-submit');if(box){box.open=true;box.querySelector('[name=representativeName]')?.focus({preventScroll:true});}}
      if(action==='approve')go('history');
      if(action==='confirm-delivery'||action==='tab')say(NOT_REAL);
      if(action==='refresh')say('예시 자료예요.');
    });
    root.addEventListener('submit',event=>{
      const form=event.target;if(!form.dataset?.form)return;
      event.preventDefault();event.stopPropagation();
      const rounds=state.project.studio.feedbackRounds;
      if(form.dataset.form==='round-draft'){
        const text=form.elements.text.value.trim();if(!text)return;
        keepNote(rounds,'save_feedback_draft',{itemId:form.dataset.itemId,text,seconds:form.elements.seconds.value===''?null:Number(form.elements.seconds.value)});
        drawProject(root,'review');return;
      }
      if(form.dataset.form==='round-submit'){takeNotes(state.project);say(NOT_REAL);drawProject(root,'review');return;}
      say(NOT_REAL);form.reset?.();
    });
  }
  // 장면 이미지와 영상이 도착한 날, 완성본을 받는 날(12-25): 실제 방처럼 문 앞에서 시작한다. 문을 열면 첫 상영이고, 화면을 눌러 고칠 곳을 짚는 것과 고친 곳 보기도 진짜 그대로다. 짚은 것은 이 화면에만 남는다.
  // 답은 예시 안의 다음 장면으로 잇는다. 장면을 새로 열면 문도 다시 닫혀 있다.
  function drawArrival(root,id,back=false){
    if(!back)state=id==='draft'?{project:exampleProject('draft')}:id==='history'?asFinal(exampleState()):exampleState();const visit=`:${back?visits:++visits}`,rounds=state.project.studio.feedbackRounds;let all=false,talk=false,left=false,fresh=false,word='';if(id==='review')rounds.drafts=marked;
    const journal=()=>journalView(journalModel(state.project),{owner:ROOM.manager,place:'drawer',here:{tab:'overview'},all,talk,pin:true});
    const leave=(show,to)=>{left=true;to();show.close({quiet:true});};
    const touched=()=>{fresh=true;},desk={s:state,say,touched,accept:()=>{},current:()=>true,projectStamp:()=>visit,studioAction:async(action,values)=>{keepNote(rounds,action,values);return {};},mutate:async()=>{takeNotes(state.project);touched();word=NOT_REAL;return true;}};
    const point=(show,at,to)=>id==='draft'?pointStills(show,{model:STILLS,state:()=>stills,keep:next=>{stills=next;touched();},send:async()=>{takeStills(state.project,stillNotes(STILLS,stills).length);stills=null;touched();word=NOT_REAL;return true;},rest:null},{to}):pointFilm(show,desk,{at:at??(show.state==='pause'?show.film?.currentTime:null),to});
    const onDoor=(what,{show,first,at=null}={})=>{
      if(what==='closed'){if((first||fresh)&&!left){fresh=false;draw(false);}if(word){say(word);word='';}return;}
      if(what==='make'){go('make');return;}
      if(what==='screen'){leave(show,()=>go(id,{inside:true}));return true;} // 영상이 열리지 않은 때의 「영상 화면으로 가기」
      if(what==='fixed')return !!show&&fixedLook(show,{fixed:fixedOf(state.project),cells:show.spec.cells||[],onMore:seconds=>onDoor('notes',{show,at:seconds}),onWhole:()=>show.replay()});
      if(what==='notes'||what==='send'){if(!point(show,at,what==='send'?'send':''))leave(show,()=>go(id,{inside:true}));return true;}
      if(what==='approve')show.panel(approveAsk('data-example-approve'),box=>{mountDecide(box);box.querySelector('[data-example-approve]').addEventListener('click',()=>leave(show,()=>go('history')));});
    };
    function draw(animate=true){
      const p=exampleRoom(id,state.project,visit,stills);root.innerHTML=roomView(p,{journal:journal()})+exampleBrief(p);root.querySelector('.sx-room').classList.add('is-example');mountBrief(root);
      mountRoom(root,{animate,onDoor,onSave:()=>say('예시라 저장되지 않아요. 실제로 맡기면 이 단추 하나로 완성본이 저장돼요.'),onGo:to=>{if(to==='request')openExampleBrief(root);else if(to==='review'&&id!=='draft')go(id,{inside:true});else if(to==='draft')go('draft',{inside:true});else if(to==='check')go('room');},onContact:()=>say(NOT_REAL),onPaper:name=>openExampleBrief(root,null,name)});
    }
    bindExampleJournal(root,say,act=>{if(act==='talk')talk=!talk;else all=!all;const old=root.querySelector('[data-journal]'),box=document.createElement('div');box.innerHTML=journal();old?.replaceWith(...[...box.children].filter(node=>node.matches('[data-journal]')));});
    bindExampleBrief(root,say,go);root.addEventListener('submit',event=>event.stopPropagation());
    draw();
  }
  // inside: 문을 지나 안쪽 화면을 연다. back: 안쪽 화면에서 문 앞으로 돌아온다(문은 열어 둔 채다).
  function go(id,{inside=false,back=false}={}){
    const again=scene===id&&(inside||back);if(scene==='review')marked=state.project.studio.feedbackRounds.drafts; // again: 같은 장면 안에서 오가는 길이라 자료도 그대로 쓴다
    scene=id;const root=clear();window.scrollTo(0,0);if(root.parentElement)root.parentElement.scrollTop=0;
    nav.querySelectorAll('[data-scene]').forEach(button=>{const on=button.dataset.scene===id;button.classList.toggle('is-on',on);if(on){button.setAttribute('aria-current','true');if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft=button.offsetLeft-(nav.clientWidth-button.offsetWidth)/2;}else button.removeAttribute('aria-current');});
    const custom=extra.find(item=>item.id===id);if(custom){custom.render(root,go);return;}
    if(id==='request'){handle=mountRequestFlow(root,{backend:demoBackend(),onRoom:()=>go('room'),onExit:()=>go('room')});return;}
    if(id==='direction'){
      const info=exampleDirectionInfo();
      // 2판 ②: 방 틀 그대로(화면 안 머리 · 의뢰서 서랍). 판은 예시 밖으로 가는 뒤로 가기와 겹치지 않게 기록을 넣지 않는다(history:false).
      root.innerHTML=directionView({...ROOM,state:'direction',stage:'draft',hasRound:false,direction:info},{bar:true})+exampleBrief();root.querySelector('.sx-room')?.classList.add('is-example');bindExampleBrief(root,say,go);
      root.addEventListener('submit',event=>{const kind=event.target.dataset?.form;if(kind!=='direction-pick'&&kind!=='direction-neither')return;event.preventDefault();event.stopPropagation();if(kind==='direction-pick')go('script');else say(NOT_REAL);});
      handle=mountDirection(root,info,{ui:{},history:false});
      mountRoom(root,{animate:false,onGo:to=>{if(to==='request')openExampleBrief(root);else if(to==='check'||to==='room')go('room');},onContact:()=>say(NOT_REAL),onPaper:()=>say('예시 자료예요.')});return;
    }
    if(['room','ask','pay','make'].includes(id)){
      const p=exampleRoom(id,exampleProject(id)),stateName=p.state;
      let all=false,talk=false;const draw=()=>{root.innerHTML=roomView(p,{journal:exampleJournal(id,{place:'drawer',here:{tab:'overview'},all,talk,pin:stateName!=='ask'})})+exampleBrief(p);root.querySelector('.sx-room').classList.add('is-example');mountBrief(root);};draw();
      bindExampleJournal(root,say,act=>{if(act==='talk')talk=!talk;else all=!all;const old=root.querySelector('[data-journal]'),box=document.createElement('div');box.innerHTML=exampleJournal(id,{place:'drawer',here:{tab:'overview'},all,talk,pin:stateName!=='ask'});old?.replaceWith(...[...box.children].filter(node=>node.matches('[data-journal]')));});
      bindExampleBrief(root,say,go);
      root.addEventListener('submit',event=>event.stopPropagation());
      mountRoom(root,{onGo:to=>{if(to==='request')openExampleBrief(root);else if(to==='check'||to==='room')go('room');else if(to==='draft'){if(id==='make')go('draft',{inside:true});else go('script');}else if(to==='review')go('review');},onEdit:()=>go('request'),onForm:()=>go('room'),onContact:()=>say(NOT_REAL),onPaper:name=>openExampleBrief(root,null,name),onFiles:()=>say('예시라 올리지 않아요. 실제 의뢰에서는 여기서 자료를 더 보내실 수 있어요.')});return;
    }
    if(!inside&&['draft','review','history'].includes(id)){drawArrival(root,id,again);return;}
    // 글 콘티 · 장면 이미지도 다른 장면과 같은 머리(이름 · 단계 · 묻기)를 단다 — 손님 앱의 「← 현황」은 머리가 대신한다.
    const draftHead=exampleHead({...ROOM,stage:'draft',hasRound:true},{tab:'draft'});let headGo=to=>{if(to==='check'||to==='room')go('room');};
    // 2판 ③: 1차안도 방 틀이라 나눈 말은 서랍(머리 「나눈 말」), 지난 결정 줄의 방향 · 결제는 예시 방 자료에서.
    const draftRoom=scene=>({manager:ROOM.manager,direction:{chosen:{name:'아이를 떠나보내는 마음',src:DIRECTION_SHOTS['demo-story']}},payStatus:scene==='draft'?'confirmed':''});
    const sideJournal=(scene,all=false,talk=false)=>exampleJournal(scene,{place:'drawer',here:{tab:'draft'},all,talk}),bindDraftJournal=(root,scene)=>{let all=false,talk=false;bindExampleJournal(root,say,act=>{if(act==='talk')talk=!talk;else all=!all;const old=root.querySelector('[data-journal]'),box=document.createElement('div');box.innerHTML=sideJournal(scene,all,talk);old?.replaceWith(...[...box.children].filter(node=>node.matches('[data-journal]')));});};
    if(id==='script'||id==='draft'){bindExampleBrief(root,say,go);const plain=headGo;headGo=to=>{if(to==='request')openExampleBrief(root);else if(to==='room'&&id==='draft')go('draft',{back:true});else plain(to);};}
    if(id==='script'){root.innerHTML=draftView(SCRIPT,{head:draftHead,journal:sideJournal('script'),room:draftRoom('script')})+exampleBrief();bindDraftJournal(root,'script');mountRoom(root,{animate:false,onGo:headGo,onContact:()=>say(NOT_REAL)});handle=mountDraft(root,SCRIPT,{onBack:()=>go('room'),onApprove:()=>go('pay'),onSend:()=>go('room'),onRecast:()=>go('direction')});return;}
    if(id==='draft'){root.innerHTML=draftView(DRAFT,{head:draftHead,journal:sideJournal('draft'),room:draftRoom('draft')})+exampleBrief();bindDraftJournal(root,'draft');mountRoom(root,{animate:false,onGo:headGo,onContact:()=>say(NOT_REAL)});handle=mountDraft(root,DRAFT,{...(stills?{state:stills}:{}),onChange:next=>{stills=next;},onBack:()=>go('draft',{back:true}),onApprove:()=>go('make'),onSend:()=>{if(!again)state={project:exampleProject('draft')};takeStills(state.project,stillNotes(DRAFT,stills).length);stills=null;go('draft',{back:true});say(NOT_REAL);}});return;}
    if(id==='review'){state={...exampleState(),...(again?{project:state.project}:{})};state.project.studio.feedbackRounds.drafts=marked;if(nextPanel){state.reviewPanel=nextPanel;nextPanel='';}bindProject(root);bindExampleBrief(root,say,go);bindExampleJournal(root,say,act=>{if(act==='talk')state.journalTalk=!state.journalTalk;else state.journalAll=!state.journalAll;drawProject(root,'review');});drawProject(root,'review');return;}
    if(id==='history'){state=asFinal(exampleState());bindProject(root);bindExampleBrief(root,say,go);bindExampleJournal(root,say,act=>{if(act==='talk')state.journalTalk=!state.journalTalk;else state.journalAll=!state.journalAll;drawProject(root,'history');});drawProject(root,'history');}
  }
  nav.addEventListener('click',event=>{if(event.target.dataset?.protoLeave!==undefined){onLeave?.();return;}const id=event.target.dataset?.scene;if(id)go(id);});
  // 장면 꼬리(#room)는 첫 로드든 주소줄에 직접 친 것이든 읽은 뒤 그 장면을 열기 전에 지운다 — 옮겨 다녀도 주소가 낡은 장면을 가리키지 않고, 의뢰서의 뒤로 가기 덫 칸도 꼬리 없는 같은 주소로 쌓인다.
  const tailed=!internal&&!start&&/[?&]demo=film(?:&|$)/.test(location.search),untail=()=>{if(tailed&&location.hash)history.replaceState(history.state,'',location.pathname+location.search);};
  addEventListener('hashchange',()=>{const id=location.hash.slice(1);if(!scenes.some(item=>item[0]===id))return;untail();go(id);});
  // 장면은 기록에 남기지 않으므로 예시 안의 뒤로 가기는 늘 예시 밖으로 간다. 의뢰서 장면이 쌓은 덫 칸 · 친 꼬리 칸처럼 같은 문서 안의 칸에 내려앉으면 한 번 더 물러나 그 칸을 함께 지나간다(첫 뒤로 가기가 헛돌지 않게).
  // 의뢰서 장면에서는 의뢰서가 뒤로 가기를 맡는다(앞 질문으로). 꼬리가 있는 칸은 방금 친 주소라 지나가지 않는다.
  if(!internal)addEventListener('popstate',()=>{if(scene!=='request'&&!location.hash)history.back();});
  // 창 폭이 바뀌어 시트 · 서랍이 흐름 안 자리가 되면 연 상태를 푼다(앱 app.mjs와 같은 규칙 — 가림막 · 잠금이 남지 않게).
  globalThis.matchMedia?.(JOURNAL_SHEET)?.addEventListener?.('change',()=>{const box=host.querySelector('[data-journal]');if(box?.classList.contains('is-open')&&!journalOverlay(box)){exampleOpener=null;journalSetOpen(host,false);}});
  const first=start||location.hash.slice(1);
  untail();
  go(scenes.some(item=>item[0]===first)?first:scenes[0][0]);
}
