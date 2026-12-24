import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomTab,roomRoute,roomModel,roomStage,ROOM_STAGES} from './public/pulse-app/room-view.mjs';
import {projectView,header,headerCrumb,roomBriefView} from './public/pulse-app/views.mjs';
import {roomView} from './public/pulse-app/film-views.mjs';

// 판 3a 「고객 방 하나로」(2026-11-08, docs/마케팅/PULSE_의뢰흐름_20261104/판3_설계.md 끝 절 「11-08 고침」):
// 머리 하나 · 묻기 하나 · 영상과 납품 한 화면 · 옛 탭 길 닫기 · 알림 대응표 · 옛 투영 호환. 옛 프로젝트 · 체험 · 직원 화면은 옛 시험이 그대로 지킨다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const at='2026-11-08T03:00:00.000Z';
const video=(id,label,kind='preview',extra={})=>({id,kind,label,createdAt:at,media:{url:'/pulse/api/media/'+id,mimeType:'video/mp4',fileName:id+'.mp4'},...extra});
const studioOf=(r,patch={})=>({assets:[],scenes:[{id:'s1',revision:1,duration:2,description:'벤치 위 캔',title:'첫 컷',visibility:'customer'},{id:'s2',revision:1,duration:3,description:'한 모금',title:'둘째 컷',visibility:'customer'}],comments:[],sceneReviews:[],strategy:{revision:1,data:{},request:null,confirmation:null},
  feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:true,maxItems:20,nextNumber:1},
  request:{status:'submitted',number:'P-2026-ABCD',submittedAt:at,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15'},files:[],asks:[],notes:[],rounds:[],...r},...patch});
const roomProject=(r={},extra={},patch={})=>({id:'p1',title:'오미톡',ownerName:'김하늘',stage:'received',revision:4,versions:[],messages:[],requestFlow:true,studio:studioOf(r,patch),...extra});
const state=(p,extra={})=>({mode:'customer',tab:'overview',live:{},versionId:'',project:p,...extra});
const round=(kind='script')=>({round:1,kind,oneLine:'한 캔에 맛이 다섯 번',scenes:[{id:'s1',revision:1},{id:'s2',revision:1}],sentAt:at});
const direction={round:1,status:'open',lead:'두 방향으로 나눴어요.',price:390000,dueDate:'2026-11-17',revisions:2,at,options:[{id:'a',name:'아니, 잠깐',sentence:'한 문장',flow:[{at:'0:00',text:'캔을 딴다'}],recommended:true,assetId:'img-a'},{id:'b',name:'톡',sentence:'둘째 문장',flow:[{at:'0:00',text:'톡'}],assetId:'img-b'}]};
const preview=video('v1','1차 시안');
const approved=video('v1','1차 시안','preview',{approvedAt:at});
const delivered=(extra={})=>roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'delivered',versions:[approved,video('f1','15초 최종본','final',{guide:'릴스에 그대로 올리세요.',approvedPreviewId:'v1'}),video('f2','세로 30초','final',{approvedPreviewId:'v1'})],closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:true,files:[{id:'f1',label:'15초 최종본'},{id:'f2',label:'세로 30초'}]},...extra});

test('roomTab folds stage ids and old tab names into one room screen, and the stages are five',()=>{
  for(const id of ['request','check','make','room','overview','strategy','direction','concepts','storyboard','desk','manage','아무거나'])assert.equal(roomTab(id),'overview',id);
  assert.equal(roomTab('review'),'review');assert.equal(roomTab('history'),'review','video and delivery are one screen');
  for(const id of ['draft','films','pick'])assert.equal(roomTab(id),id);
  assert.equal(roomTab('contact'),'overview','판 3b: asking is the journal, not a screen — an old contact link opens the room');
  assert.deepEqual(ROOM_STAGES.map(stage=>stage.id),['request','check','draft','make','review']);
  assert.equal(ROOM_STAGES.at(-1).name,'영상 · 납품');assert.equal(roomStage('deliver'),'review');assert.equal(roomStage('review'),'review');
});

test('one table sends every customer notification to its place in the room (D10)',()=>{
  const drafted=roomProject({status:'confirmed',rounds:[round()]}),done=delivered();
  const rows=[
    [{tab:'overview'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'direction'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'strategy'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'strategy',target:'kickoff'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'strategy',target:'deliverables'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'storyboard',commentId:'c',sceneId:'s1'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'concepts',commentId:'c'},roomProject(),{tab:'overview',versionId:''}],
    [{tab:'draft'},drafted,{tab:'draft',versionId:''}],
    [{tab:'draft'},roomProject(),{tab:'overview',versionId:''}],
    // 의견 분류는 messageId도 함께 오지만 의견 칸(그 판)으로 — feedbackRoundId가 먼저다.
    [{tab:'review',feedbackRoundId:'r1',feedbackItemId:'i1',messageId:'m1',versionId:'v1'},done,{tab:'review',versionId:'v1'}],
    [{tab:'review',target:'approval',versionId:'v1'},done,{tab:'review',versionId:'v1'}],
    [{tab:'review',versionId:'v1'},done,{tab:'review',versionId:'v1'}],
    // 판 3b: 대화는 화면을 옮기지 않고 지금 화면 일지의 그 줄로.
    [{tab:'review',messageId:'staff-reply'},roomProject(),{tab:'',versionId:'',journal:'m:staff-reply'}],
    [{tab:'review',commentId:'project-reply'},roomProject(),{tab:'',versionId:'',journal:'c:project-reply'}],
    // 파일을 짚은 알림은 기본으로 여는 본편(f1)이 아니라 그 파일로 간다(195 재검수 GF2).
    [{tab:'history',versionId:'f2'},done,{tab:'review',versionId:'f2',focus:'delivery'}],
    [{tab:'history'},done,{tab:'review',versionId:'f1',focus:'delivery'}],
    [{tab:'desk'},roomProject(),{tab:'overview',versionId:''}],
    [{},roomProject(),{tab:'overview',versionId:''}],
  ];
  for(const [item,p,want] of rows)assert.deepEqual(roomRoute(item,p),want,JSON.stringify(item));
  const app=read('app.mjs');
  assert.match(app,/const routed=roomCustomer\(\)\?roomRoute\(item,s\.project\):null;/);
  assert.match(app,/\|\|routed\?\.focus==='delivery'&&main\.querySelector\('#review-delivery'\);/);
  assert.match(app,/else if\(routed\)window\.scrollTo\?\.\(0,0\);else main\.querySelector\('\[data-stage-content\]'\)/,'the room has no stage content to fall back on');
});

const ROOM_TABS={
  check:state(roomProject()),
  ask:state(roomProject({asks:[{id:'a',label:'로고 파일',why:'끝 화면에 얹어요',status:'open'}]})),
  direction:state(roomProject({status:'confirmed',directionProposal:direction})),
  model:state(roomProject({status:'confirmed',modelProposal:{modelId:'M06',status:'open',note:'잘 어울려요'}})),
  script:state(roomProject({status:'confirmed',rounds:[round()]}),{tab:'draft'}),
  images:state(roomProject({status:'confirmed',rounds:[round('images')]}),{tab:'draft'}),
  review:state(roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'review',versions:[preview]}),{tab:'review'}),
  deliver:state(delivered(),{tab:'history'}),
  contact:state(roomProject(),{tab:'contact'}),
  films:state(roomProject(),{tab:'films'}),
};

test('one head: the name leads back to the room, the number and five steps sit in the app header, and screens draw no step line (D1)',()=>{
  for(const [name,s] of Object.entries(ROOM_TABS)){
    const html=projectView(s),head=headerCrumb(s),actions=header({...s,desktopApp:false});
    assert.doesNotMatch(html,/class="sx-steps|sx-room-project|sx-dp-rail|sx-dr-back|sx-dr-left-foot|sx-room-bar/,name+': no second head or step line inside the screen');
    // 2판 ①(11-24): 접수 번호는 머리를 떠나 의뢰서 서랍 맨 위와 결제 카드로 갔다(pulse-room-a.test.mjs).
    assert.match(head,/^<button type="button" class="sx-head-title" data-room-go="room" title="내 광고 방으로"><b class="crumb-title">오미톡<\/b><\/button><i class="sx-head-break" aria-hidden="true"><\/i><nav class="sx-steps sx-head-steps"/,name);
    assert.doesNotMatch(head,/crumb-no|P-2026-ABCD/,name);
    assert.equal(head.split('class="sx-step ').length-1,5,name);assert.equal((head.match(/aria-current="page"/g)||[]).length<=1,true,name);
    assert.equal(actions.split('data-room-do="journal"').length-1,1,name+': one way to ask — the journal');assert.match(actions,/data-action="notifications"/,name+': notifications stay apart from asking');
  }
  assert.match(headerCrumb(ROOM_TABS.contact),/class="sx-step is-now" aria-current="page"\s+data-room-go="check"/,'판 3b: an old contact tab is the room, so its stage is the page');
  assert.match(header({...ROOM_TABS.contact,desktopApp:false}),/class="sx-head-ask sx-head-icon" data-room-do="journal" aria-controls="room-journal" data-journal-count><svg class="sx-head-glyph"[^>]*>[\s\S]*?<\/svg><span>나눈 말<\/span>/);
  assert.match(headerCrumb(ROOM_TABS.deliver),/class="sx-step is-now" aria-current="page"\s+data-room-go="review">영상 · 납품</);
  // 옛 프로젝트 머리는 그대로: 단계 낱말 · 전달일, 묻기 단추 없음.
  const old={mode:'customer',tab:'overview',live:{},project:{id:'old',title:'옛',stage:'review',versions:[],messages:[],studio:{scenes:[],concepts:[],references:[],assets:[],comments:[],sceneReviews:[]}}};
  assert.match(headerCrumb(old),/crumb-stage/);assert.doesNotMatch(header(old),/sx-head-ask/);assert.doesNotMatch(headerCrumb(old),/sx-head-steps/);
  const app=read('app.mjs');
  assert.match(app,/document\.documentElement\.classList\.toggle\('has-room-head',roomCustomer\(\)\)/,'the head look follows every render, so it never outlives the project');
  assert.match(app,/document\.querySelector\('\.app-header'\)\?\.addEventListener\('click',event=>\{if\(!roomCustomer\(\)\)return;/,'the head sits outside main, so it has its own listener');
  assert.match(app,/previousFocus=remote&&\(main\.contains\(document\.activeElement\)\|\|headBox\?\.contains\(document\.activeElement\)\|\|briefHost\?\.contains\(document\.activeElement\)\)/,'live refresh keeps keyboard focus in the head (Fable N2) and in the brief drawer (2판 ①)');
  const legacyCss=read('film-legacy.css'),css=read('film.css');
  assert.match(legacyCss,/html\.view-dr:not\(\.has-room-head\) \.app-header>\.header-crumb/,'the example head inside the screen keeps its name and steps');assert.match(legacyCss,/html\.has-room-head \.sx-dr-left,\.sx-dr:has\(>\.sx-room-bar\.is-head\) \.sx-dr-left\{padding-top:12px\}/,'no 56px gap under the in-flow phone head (Fable N4), in the example too');
  assert.match(css,/\.sx-head-steps \.sx-steps-run\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\);/,'the five steps share one line in their own width, so they never reach the glass panel (Fable N3)');
});

test('one place to ask: the journal on every screen with its own support form and the whole thread (D6 → 판 3b)',()=>{
  const p=roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'review',versions:[preview],messages:[{id:'q1',author:'customer',authorName:'나',action:'support',text:'언제 와요?',at},{id:'a1',author:'staff',authorName:'김하늘',text:'내일 보내 드려요',at},{id:'f1',author:'customer',authorName:'나',action:'feedback',versionId:'v1',seconds:2,text:'더 크게',at}]},{comments:[{id:'c1',targetType:'project',targetId:null,text:'프로젝트 답변이에요',author:'staff',authorName:'김하늘',at}]});
  const contact=projectView(state(p,{tab:'overview',journalAll:true})),journal=contact.slice(contact.indexOf('data-journal '));
  assert.equal(contact.split('data-form="support"').length-1,1);assert.doesNotMatch(contact,/data-form="feedback"/,'typing a question never pins a video version');
  assert.match(journal,/언제 와요\?/);assert.match(journal,/내일 보내 드려요/);assert.match(journal,/프로젝트 답변이에요/);assert.doesNotMatch(journal,/더 크게/,'video notes stay on the video');
  assert.match(journal,/<li class="sx-j-row is-talk" data-who="staff" data-journal-id="m:a1"/,'a reply notification finds its line');
  assert.match(projectView(state(p,{tab:'overview',error:'그사이 답이 왔어요',conflict:true})),/role="alert"[\s\S]*data-action="refresh"/,'a stale send can be refreshed right there (Fable N5)');
  const review=projectView(state(p,{tab:'review',reviewPanel:'ask'}));
  assert.doesNotMatch(review,/data-panel="ask"|id="review-feedback"/,'the video screen has no second ask box');
  assert.match(review,/<div class="sx-watch-notes">/,'a leftover ask panel state never hides the notes (Fable N8)');
  assert.match(review,/data-journal [^>]*data-place="drawer"|data-place="drawer"[^>]*data-journal/,'asking opens the drawer from the head — the notes stay where they are');
  assert.equal(review.split('data-form="support"').length-1,1,'the video screen keeps one ask box — in the journal');
  const app=read('app.mjs');
  // 운영 조각 8-B: 글이나 사진 하나는 있어야 보내고, 사진은 id로 함께 간다(사진이 없으면 전처럼 글만).
  // 사진을 맞추는 동안 화면이 다시 그려질 수 있어, 기다린 뒤에는 지금 서 있는 양식에서 글을 읽는다(12-24).
  assert.match(app,/if\(type==='support'\)\{\s*const owner=identity\(\),attach=!!form\.querySelector\('\[data-say-photos\]'\);for\(let seen;seen!==sayPicking;\)\{seen=sayPicking;await seen;\}if\(busy\|\|loading\|\|identity\(\)!==owner\)return;/);
  assert.match(app,/const box=form\.isConnected\?form:main\.querySelector\('form\[data-form="support"\]'\)\|\|form,text=String\(box\.elements\.text\?\.value\?\?values\.text\?\?''\)\.trim\(\),items=attach\?sayItems\(\)\.slice\(\):\[\];\s*if\(!text&&!items\.length\)\{/);
  assert.match(app,/return await projectAction\('support',\{text,\.\.\.\(items\.length\?\{photos:items\.map\(item=>item\.id\)\}:\{\}\)\}\)/);
  assert.match(app,/if\(stage==='journal'\|\|stage==='contact'\)\{openJournal\(\);return;\}/,'any old ask path opens the journal where you are');
  assert.doesNotMatch(app,/s\.tab='review';s\.reviewPanel='ask'/,'asking no longer borrows the video screen');
});

test('video and delivery are one screen: one player, the final first, files and the receipt in the pillar (D5 · D7 · D8)',()=>{
  for(const tab of ['history','review']){
    const html=projectView(state(delivered(),{tab}));
    assert.match(html,/^<div class="sx-room sx-watch" data-room-a data-mode="customer" data-tab="review" data-state="receive"/,tab);assert.match(html,/<video id="review-video" playsinline preload="metadata" src="[^"]*\/pulse\/api\/media\/f1" data-version="f1"/,tab+': the main film (the first video of the bundle) first, not the last file (195판 P2-3)');
    assert.doesNotMatch(html,/data-final|\scontrols[\s>=]/,tab+': no second player');assert.equal(html.split('data-film-toggle aria-label="재생"').length-1,1,'one play button — the mark on the film is for the eye only');assert.match(html,/<button type="button" class="sx-watch-play" data-film-toggle tabindex="-1" aria-hidden="true">/);assert.equal(html.split('data-review-full').length-1,1);
    assert.match(html,/<section class="sx-gets" id="review-delivery" tabindex="-1" aria-label="납품">/);assert.doesNotMatch(html,/sx-watch-notes|id="review-approval"/,tab+': no notes or approval on a final');
    assert.equal(html.split('>파일 받기<').length-1,2,'one row per final');assert.match(html,/<p class="sx-small sx-deliver-guide">릴스에 그대로 올리세요\.<\/p>/,'the guide is open before the receipt button');
    assert.match(html,/<h1 class="sx-display" data-room-title>완성본을 받으세요<\/h1>/);assert.ok(html.indexOf('<b>15초 최종본</b>')>0&&html.indexOf('<b>15초 최종본</b>')<html.indexOf('<b>세로 30초</b>'),'files in the same order as the version picker');
    assert.match(html,/data-action="confirm-delivery"/);
  }
  const picked=projectView(state(delivered(),{tab:'review',versionId:'f2'}));assert.match(picked,/<video id="review-video"[^>]*src="[^"]*\/pulse\/api\/media\/f2" data-version="f2"/,'a picked file opens as it is');
  const looking=projectView(state(delivered(),{tab:'review',versionId:'v1'}));
  assert.match(looking,/최종본이 도착했어요[\s\S]*data-action="version-pick" data-id="f1"><span>최종본 보기/);assert.doesNotMatch(looking,/>파일 받기</,'the approved preview is not offered as the deliverable');
  const waiting=projectView(state(roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'review',versions:[approved]}),{tab:'review'}));
  assert.match(waiting,/시안 승인을 마쳤어요[\s\S]*최종 파일을 준비하고 있어요/);assert.doesNotMatch(waiting,/>파일 받기</,'D7a');
  const open=projectView(state(roomProject({status:'confirmed',rounds:[round('images')]},{stage:'review',versions:[preview]}),{tab:'review'}));
  // 판 4: 고객 방에서는 승인 전 시안을 내려받지 않는다(파일은 최종본 납품에서만 — 결제 · 승인 전에 원본이 나가지 않게).
  assert.doesNotMatch(open,/>파일 받기</,'before approval a preview is not handed out');assert.match(open,/data-action="approve" data-id="v1"/);
  const got=projectView(state(delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:false,receipt:{confirmedAt:at},files:[]}}),{tab:'history'}));
  assert.match(got,/<b>수령 확인 완료<\/b>/);assert.doesNotMatch(got,/data-action="confirm-delivery"/);
  const early=projectView(state(delivered({stage:'review',closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:false,files:[]}}),{tab:'history'}));
  assert.doesNotMatch(early,/data-action="confirm-delivery"/,'the receipt waits for the server (D7b)');
  const specs=projectView(state(delivered({}),{tab:'history'}));assert.doesNotMatch(specs,/data-paper="deliverables"/);
  const review=read('film-review.mjs');
  assert.match(review,/video\.addEventListener\('click',\(\)=>\{if\(document\.fullscreenElement!==video\)toggle\(\);\},\{signal\}\);/,'Fable N1');
  assert.match(review,/if\(!video\|\|keysAreBusy\(\)\|\|withModifier\(event\)\|\|document\.fullscreenElement===video\)return;/,'Fable N1');
});

// 판 3c: 첫 프레임이 서기 전 검은 상자 대신 그 판의 장면 이미지 한 장 — 마지막 장면 이미지 판에서 멈춰 서는 자리(84%)의 컷, 예시는 판의 poster, 그림이 없거나 다른 곳 주소면 없음.
test('the video box lays the still from the last picture round under the hold point until a frame stands (판 3c)',()=>{
  const scene=(id,duration,url)=>({id,revision:1,duration,description:id,title:id,visibility:'customer',...(url?{media:{url}}:{})});
  const project=(scenes,kind='images',extra={})=>roomProject({status:'confirmed',rounds:[round(kind)]},{stage:'review',versions:[{...preview,...extra}]},{scenes});
  const stillOf=p=>projectView(state(p,{tab:'review'})).match(/<img class="sx-watch-still" src="([^"]*)" alt="" decoding="async" data-film-still>/)?.[1]||'';
  const html=projectView(state(project([scene('s1',2,'/pulse/api/media/img-1'),scene('s2',3,'/pulse/api/media/img-2')]),{tab:'review'}));
  assert.match(html,/<div class="sx-watch-film" data-film-box><video id="review-video"[^>]*><\/video><img class="sx-watch-still" src="[^"]*\/pulse\/api\/media\/img-2"/,'84% of 5s falls in the second cut, right after the video so it covers it');
  assert.match(stillOf(project([scene('s1',2,'/pulse/api/media/img-1'),scene('s2',3,'')])),/\/pulse\/api\/media\/img-1$/,'a cut without a picture falls back to the last pictured cut');
  assert.equal(stillOf(project([scene('s1',2,'/pulse/api/media/img-1'),scene('s2',3,'/pulse/api/media/img-2')],'script')),'','a script round has no pictures');
  assert.match(stillOf(project([scene('s1',2),scene('s2',3)],'images',{poster:'/pulse-app/assets/request/sheet-vest-11.webp'})),/\/pulse-app\/assets\/request\/sheet-vest-11\.webp$/,'the example version carries its own still');
  assert.equal(stillOf(project([scene('s1',2),scene('s2',3)],'images',{poster:'https://elsewhere.test/a.webp'})),'','no still from another site');
  const review=read('film-review.mjs');
  assert.match(review,/const framed=\(\)=>\{if\(video&&box&&video\.readyState>=2&&!video\.seeking\)box\.classList\.add\('has-frame'\);\};/);
  assert.match(read('film-legacy.css'),/\.sx-dr-box\.has-frame \.sx-dr-still\{opacity:0;visibility:hidden;/);
  assert.match(read('film.css'),/\.sx-watch-film\.has-frame>\.sx-watch-still\{opacity:0;visibility:hidden;/);
});
test('old tab roads close: strategy is the room, and changes, preparation and specs sit below it without links to absent screens (D9)',()=>{
  const p=roomProject({status:'confirmed'},{changes:{enabled:true,status:'changed',changes:[]},kickoff:{enabled:true,status:'waiting'}},{deliverables:{revision:2,request:{deliverableRevision:2},confirmation:null,items:[],history:[]}});
  const html=projectView(state(p,{tab:'strategy'})),brief=roomBriefView(state(p,{tab:'strategy'}));
  assert.match(html,/^<div class="sx-room" data-state="prepare" data-room-a>/);assert.doesNotMatch(html+brief,/data-form="strategy"/);
  // 2판 ①: 준비 칸은 의뢰서 서랍(main 밖 #room-brief) 안에 있고, 방의 안내 단추가 서랍의 그 칸으로 데려간다.
  for(const key of ['changes','kickoff','deliverables']){assert.match(html,new RegExp(`data-room-do="paper" data-paper="${key}"`),key);assert.match(brief,new RegExp(`<div data-paper-for="${key}">`),key);assert.doesNotMatch(html,new RegExp(`data-paper-for="${key}"`),key);}
  assert.doesNotMatch(html+brief,/data-action="(changes-strategy|kickoff-reference|kickoff-strategy|tab)"/,'nothing leads to a screen this customer does not have');
  assert.match(brief,/자료 더 보내기」로, 링크는 「담당자에게 묻기」로/,'Fable N6');assert.match(brief,/class="section-gap panel-card deliverables-panel"/);
  const withSpecs=delivered();withSpecs.studio.deliverables={revision:2,items:[],history:[]};
  const specs=projectView(state(withSpecs,{tab:'history'}));
  assert.match(specs,/data-room-do="paper" data-paper="deliverables">납품 규격 보기/);
  const app=read('app.mjs');
  assert.match(app,/if\(action==='changes-strategy'\)\{if\(busy\|\|loading\)return;if\(roomCustomer\(\)\)\{showRoomPaper\('changes'\);return;\}/);
  assert.match(app,/onPaper:showRoomPaper/);
});

test('old projections (before 1b, before the mail step) draw every room tab with no error or empty words (D21)',()=>{
  const before1b=r=>roomProject({status:'confirmed',modelProposal:{modelId:'M06',status:'open'},...r});
  const projections={
    'model before 1b':before1b(),
    'script before 1b':before1b({modelProposal:{modelId:'M06',status:'accepted'},rounds:[round()]}),
    'direction before mail':roomProject({status:'confirmed',directionProposal:{...direction,at:undefined}}),
    'chosen before mail':roomProject({status:'confirmed',directionProposal:{...direction,status:'chosen',chosenId:'b',answer:''}}),
    'review before mail':roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'review',versions:[preview]}),
    'delivered without closeout':delivered({closeout:undefined}),
    'delivered without receipt':delivered({closeout:{deliveryKey:'k1',files:[]}}),
  };
  for(const [name,p] of Object.entries(projections))for(const tab of ['overview','draft','pick','review','history','contact','films','strategy','direction']){
    let html='';assert.doesNotThrow(()=>{html=projectView(state(p,{tab}));},`${name} · ${tab}`);
    assert.doesNotMatch(html,/undefined|NaN|>null</,`${name} · ${tab}`);
    assert.equal(headerCrumb(state(p,{tab})).split('class="sx-step ').length-1,5,`${name} · ${tab}`);
  }
});

test('the example (?demo=film) takes the customer road: one review screen for both scenes, one player, the same head (D11)',()=>{
  const demo=read('demo-film.mjs');
  assert.doesNotMatch(demo,/mountFinal/);assert.match(demo,/handle=mountReview\(root,\{previous:prior\}\);/);
  assert.match(demo,/onContact:\(\)=>say\(NOT_REAL\)/);assert.match(demo,/go\(state\.project\.stage==='delivered'\?'history':'review'\)/);
  assert.match(read('views.mjs'),/\$\{s\.example\?exampleHead\(roomInfo\(s\),\{tab:s\.tab\}\):''\}/);
  const room=roomView({...roomModel(roomProject()),title:'霜の肌理',number:'P-1104-7F3A'});
  assert.match(room,/<header class="sx-room-bar is-head"><a class="sx-logo"[^>]*>[\s\S]*<div class="header-crumb"><button type="button" class="sx-head-title" data-room-go="room"/);
});

test('photo orders say photo words while we prepare and make (판 2 Fable FA2)',()=>{
  const photo=r=>roomModel(roomProject({status:'confirmed',answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'photo'},...r}));
  const prepare=roomView(photo({}));assert.match(prepare,/첫 장을 만들고 있어요/);assert.doesNotMatch(prepare,/글 콘티/);
  const make=roomView(photo({approvedAt:at}));assert.match(make,/확인하신 첫 장대로 만들고 있어요/);assert.doesNotMatch(make,/목소리와 음악/);
});

test('argon 3a: the example draft scenes keep the head, the ask hint only while a preview is open, the wide-tablet films road, the delivery words',()=>{
  const demo=read('demo-film.mjs');
  // 2판 ①: 예시 1차안 화면도 머리의 「의뢰서」가 열 서랍을 함께 그린다. 2판 ③: 나눈 말은 서랍, 지난 결정 줄은 예시 방 자료(draftRoom)에서.
  assert.match(demo,/root\.innerHTML=draftView\(SCRIPT,\{head:draftHead,journal:sideJournal\('script'\),room:draftRoom\('script'\)\}\)\+exampleBrief\(\);bindDraftJournal\(root,'script'\);mountRoom\(root,/);assert.match(demo,/root\.innerHTML=draftView\(DRAFT,\{head:draftHead,journal:sideJournal\('draft'\),room:draftRoom\('draft'\)\}\)\+exampleBrief\(\);bindDraftJournal\(root,'draft'\);mountRoom\(root,/);
  assert.match(demo,/const sideJournal=\(scene,all=false,talk=false\)=>exampleJournal\(scene,\{place:'drawer',here:\{tab:'draft'\},all,talk\}\)/);assert.doesNotMatch(demo,/classList\.add\('view-dr'\);handle=mountDraft/,'the first draft is no longer a dark-room screen');
  assert.match(read('film-views.mjs'),/const host=root\.querySelector\('\.sx-room,\.sx-shell,\.sx-draft'\)/);
  // 판 3b: 영상 의견 안내는 영상 화면 일지의 묻기 칸 아래 한 줄(D4), 승인 뒤 · 최종본에는 없다.
  const open=projectView(state(roomProject({status:'confirmed',rounds:[round('images')]},{stage:'review',versions:[preview]}),{tab:'review'}));
  assert.match(open,/<p class="sx-j-hint" data-when="typing">영상에서 고칠 곳은/);
  for(const p of [roomProject({status:'confirmed',approvedAt:at,rounds:[round('images')]},{stage:'review',versions:[approved]}),delivered()])assert.doesNotMatch(projectView(state(p,{tab:'review'})),/영상에서 고칠 곳은/,'no notes can be left after approval');
  // 12-04 하늘: 좁은 PC 화면의 머리는 지금 단계 이름만 보인다(긴 영어 이름이 서로 겹치지 않게 — 막대와 화면 읽기는 그대로).
  assert.match(read('film.css'),/@media \(min-width:821px\) and \(max-width:1023\.98px\) and \(min-aspect-ratio:10001\/10000\)\{\r?\n  \.sx-head-steps \.sx-step:not\(\.is-now\)\{color:transparent;/);
  const done=projectView(state(delivered(),{tab:'history'}));
  assert.match(done,/파일은 이 방이 열려 있는 동안 다시 받으실 수 있어요\. 다른 형식이나 길이가 필요하면 담당자에게 알려 주세요\.<\/p>\s*<div class="sx-get-ok"[^>]*>[\s\S]*?data-action="confirm-delivery"><span>파일과 안내 확인했어요<\/span><\/button><\/div><\/div>\s*<p class="sx-deliver-links"><button type="button" class="sx-quiet" data-room-do="journal">담당자에게 묻기<\/button><\/p>/);
  const got=projectView(state(delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:false,receipt:{confirmedAt:at},files:[]}}),{tab:'history'}));
  assert.match(got,/<p class="sx-body sx-room-lead" data-room-in>받으신 파일은 언제든 꺼내 쓰실 수 있도록 따로 보관해 주세요\.<\/p>/);assert.doesNotMatch(got,/방이 닫혀요/,'closing the project does not close the room (195판 P2-4)');assert.match(got,/<p class="sx-small sx-deliver-foot">다른 형식이나 길이가/);
  // Fable 최종 P3: 지운 예시 머리 상수를 옛 납품 화면이 부르지 않는다(예시가 옛 길로 가면 화면이 비던 지뢰).
  assert.doesNotMatch(read('views.mjs'),/EXAMPLE_LOGO/);
  assert.ok(read('film.css').includes(':is(html.sx.has-room-head:not(.is-staff) .app-header,.sx-room-bar.is-head)::before{content:none}'),'the app head and the example head share one rule, and neither draws a shade box over the sky');
  // 12-05 검수: 크게 본 장면의 Esc는 위에 열린 확인 창 · 서랍 · 「더 보기」를 먼저 닫게 둔다(방향 판의 Esc 차례와 같은 막음).
  const views=read('film-views.mjs'),guard=/if\(document\.querySelector\('dialog\[open\],\.sx-round-sheet\[open\],\[data-journal\]\.is-open,\[data-brief\]\.is-open,\.sx-more:not\(\[hidden\]\)'\)\)return;/.source;
  assert.match(views,new RegExp(String.raw`if\(event\.key==='Escape'&&host\.dataset\.zoom==='true'\)\{`+guard+String.raw`event\.stopPropagation\(\);zoom\(false\);return;\}`),'the zoomed scene lets an open dialog, drawer or more menu take Esc first');
  assert.match(views,new RegExp(guard+String.raw`\r?\n {4}event\.stopPropagation\(\);closeSheet\(\);`),'the direction sheet keeps the same order');
  assert.match(read('film-legacy.css'),/html\.has-room-head \.sx-draft:not\(\[data-ratio="16:9"\]\) \.sx-dr-films,\.sx-draft:not\(\[data-ratio="16:9"\]\):has\(>\.sx-room-bar\.is-head\) \.sx-dr-films\{height:calc\(40vh - 50px\)/,'16:9 orders keep the picture height (Fable -c FA1)');
});
