import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomModel,mainFinal,journalModel,journalNew,journalSpoken,addonPicks,ADDON_FOLDED,ADDON_CATALOG} from './public/pulse-app/room-view.mjs';
import {projectView,sharedGuide,downloadName,dialogContent} from './public/pulse-app/views.mjs';
import {roomView,addonsCard,directionView} from './public/pulse-app/film-views.mjs';
import {resultsDeskView} from './public/pulse-app/desk-view.mjs';

// 195판: 손님 한 명을 의뢰부터 추가 서비스까지 걸어 본 점검에서 나온 손님 방 · 직원 화면의 흠(P1-2 · P1-3 · P2-2~P2-12 · P3-8)을 막는다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const at='2026-12-08T03:00:00.000Z';
const video=(id,label,kind='preview',extra={})=>({id,kind,label,createdAt:at,media:{url:'/pulse/api/media/'+id,mimeType:'video/mp4',fileName:id+'.mp4'},...extra});
const picture=(id,label,extra={})=>({id,kind:'final',label,createdAt:at,media:{url:'/pulse/api/media/'+id,mimeType:'image/png',fileName:id+'.png'},approvedPreviewId:'v1',...extra});
const project=(r={},extra={})=>({id:'p1',title:'오미톡',ownerName:'김하늘',stage:'received',revision:4,versions:[],messages:[],requestFlow:true,studio:{assets:[],scenes:[{id:'s1',revision:1,duration:2,description:'벤치 위 캔',title:'첫 컷',visibility:'customer'}],comments:[],sceneReviews:[],strategy:{revision:1,data:{}},feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:true,maxItems:20,nextNumber:1},request:{status:'confirmed',number:'P-1208-ABCD',submittedAt:at,confirmedAt:at,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s30',...(r.answers||{})},files:[],asks:[],notes:[],rounds:[],...r,...(r.answers?{answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s30',...r.answers}}:{})},...(extra.studio||{})},...Object.fromEntries(Object.entries(extra).filter(([key])=>key!=='studio'))});
const GUIDE='각 매체의 화면 비율에 맞춰 바로 올리실 수 있어요.';
const approved=video('v1','2차 시안','preview',{approvedAt:at});
// 30초 패키지 한 묶음: 공개는 약속한 순서(본편 → 자막 없는 판 → 편집본 → 썸네일)로 올리고, 모든 파일에 같은 사용 안내가 붙는다.
const bundle=()=>[approved,video('f1','30초 본편 9:16','final',{guide:GUIDE,approvedPreviewId:'v1'}),video('f2','30초 본편 자막 없는 판','final',{guide:GUIDE,approvedPreviewId:'v1'}),video('f3','15초 편집본','final',{guide:GUIDE,approvedPreviewId:'v1'}),picture('f4','썸네일',{guide:GUIDE})];
const delivered=(extra={})=>project({approvedAt:at},{stage:'delivered',versions:bundle(),closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:true,files:bundle().slice(1).map(v=>({id:v.id,label:v.label,guide:v.guide}))},...extra});
const state=(p,extra={})=>({mode:'customer',tab:'overview',live:{},versionId:'',project:p,...extra});
const count=(html,needle)=>html.split(needle).length-1;

test('P2-2 사용 안내는 묶음 위에 한 번: 파일마다 같은 안내면 한 번만 쓰고, 다른 안내는 그 파일 줄에 남긴다 · 일지도 한 줄만 인용한다',()=>{
  assert.equal(sharedGuide(bundle().slice(1)),GUIDE);
  assert.equal(sharedGuide([{guide:'가'},{guide:'나'}]),'');assert.equal(sharedGuide([{guide:'가'},{}]),'');assert.equal(sharedGuide([]),'');
  for(const tab of ['review','history']){
    const html=projectView(state(delivered(),{tab}));
    const gets=html.slice(html.indexOf('<section class="sx-gets"'),html.indexOf('</section>',html.indexOf('<section class="sx-gets"')));
    assert.equal(count(gets,GUIDE),1,tab+': 납품 칸에는 묶음 위에 한 번');assert.match(gets,/data-deliver-guide>각 매체의/);
    assert.equal(count(html,GUIDE),2,tab+': 그 밖에는 일지의 담당자 인용 한 줄뿐');
  }
  const mixed=delivered({versions:[approved,video('f1','30초 본편','final',{guide:'릴스에 그대로 올리세요.',approvedPreviewId:'v1'}),video('f2','15초 편집본','final',{guide:'쇼츠 첫 화면에 쓰세요.',approvedPreviewId:'v1'})]});
  const html=projectView(state(mixed,{tab:'review'})),gets=html.slice(html.indexOf('<section class="sx-gets"'),html.indexOf('</section>',html.indexOf('<section class="sx-gets"')));
  assert.equal(count(gets,'릴스에 그대로 올리세요.'),1);assert.equal(count(gets,'쇼츠 첫 화면에 쓰세요.'),1);assert.doesNotMatch(html,/data-deliver-guide/,'안내가 다르면 묶음 위 줄은 없고 파일 줄마다 제 안내');
  // 수령 확인 창도 같은 안내를 파일 위에 한 번, 다른 안내는 파일마다.
  const files=bundle().slice(1).map(v=>({id:v.id,label:v.label,guide:v.guide}));
  const dialog=dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files});
  assert.equal(count(dialog,GUIDE),1);assert.equal(count(dialog,'<article>'),4);
  const split=dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files:[{id:'a',label:'본편',guide:'가 안내'},{id:'b',label:'편집본',guide:'나 안내'}]});
  assert.doesNotMatch(split,/data-deliver-guide/);assert.equal(count(split,'가 안내'),1);assert.equal(count(split,'나 안내'),1);
  const j=journalModel(delivered());
  const finals=j.items.filter(item=>item.id.startsWith('v:f'));
  assert.equal(finals.length,4);assert.equal(finals.filter(item=>item.kind==='quote').length,1,'일지에는 묶음의 같은 안내를 한 번만 인용한다');
  assert.equal(count(JSON.stringify(j),GUIDE),1);
});

test('P2-3 본편을 먼저 연다: 지금 묶음에서 처음 올린 영상이 방 · 영상 화면 · 「최종본 보기」의 첫 파일이다',()=>{
  assert.equal(mainFinal(delivered()).id,'f1');
  const html=projectView(state(delivered(),{tab:'review'}));
  assert.match(html,/<video id="review-video"[^>]*src="[^"]*\/pulse\/api\/media\/f1" data-version="f1"/,'편집본이나 썸네일(마지막 파일)로 열지 않는다');
  // 사진 상품은 영상이 없으니 묶음의 첫 장. 예전 묶음의 최종본은 고르지 않는다.
  const photos=delivered({versions:[approved,picture('p1','완성 사진 1'),picture('p2','완성 사진 2')]});assert.equal(mainFinal(photos).id,'p1');
  const again=delivered({versions:[...bundle(),video('v2','3차 시안','preview',{approvedAt:at}),video('g1','새 본편','final',{approvedPreviewId:'v2'}),video('g2','새 편집본','final',{approvedPreviewId:'v2'})]});
  assert.equal(mainFinal(again).id,'g1');
  assert.equal(mainFinal(project()),null);
});

test('P2-4 수령 확인 뒤 「방이 닫혀요」라고 하지 않는다(마감해도 방은 그대로 열린다)',()=>{
  const done=delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',receipt:{confirmedAt:at},files:[]}});
  const room=roomView(roomModel(done));
  assert.doesNotMatch(room,/방이 닫혀요|방이 닫/);assert.match(room,/받으신 파일은 언제든 꺼내 쓰실 수 있도록 따로 보관해 주세요\./);
  const watch=projectView(state(done,{tab:'review'}));assert.doesNotMatch(watch,/방이 닫혀요|방이 닫/);
  for(const name of ['film-views.mjs','views.mjs'])assert.doesNotMatch(read(name),/t\('[^']*방이 닫혀요/,name+': 화면 글에 남지 않는다');
});

test('P2-6 손님 차례에 할 일 카드(되묻기 · 결제 안내)가 있으면 무대가 그 뒤로 간다. 다른 때는 무대가 먼저다',()=>{
  const order=html=>html.indexOf('data-room-stage')<html.indexOf('class="sx-room-side"')?'stage-first':'task-first';
  const ask=project({asks:[{id:'a1',label:'로고 파일',why:'끝 화면에 얹어요',status:'open',at,slot:'logo'}]});
  assert.equal(order(roomView(roomModel(ask))),'task-first');
  const pay=project({payment:{status:'requested',amount:390000,requestedAt:at},rounds:[{round:1,kind:'script',oneLine:'한 문장',scenes:[{id:'s1',revision:1}],sentAt:at,approvedAt:at}],scriptApprovedAt:at});
  assert.equal(roomModel(pay).state,'pay');assert.equal(order(roomView(roomModel(pay))),'task-first');
  assert.equal(order(roomView(roomModel(project({rounds:[{round:1,kind:'script',oneLine:'한 문장',scenes:[{id:'s1',revision:1}],sentAt:at}]})))),'stage-first','글 콘티를 보는 차례는 그림이 먼저');
  assert.equal(order(roomView(roomModel(project({status:'submitted',confirmedAt:''})))),'stage-first','저희 차례는 그대로');
});

test('P1-2 되묻기 답 칸은 물은 자료 칸을 달고, 앱은 답 파일을 그 칸으로 올린다',()=>{
  const p=project({asks:[{id:'a1',label:'로고 파일',status:'open',at,slot:'logo'},{id:'a2',label:'출시일이 확정인가요?',status:'open',at}]});
  const html=projectView(state(p))+roomView(roomModel(p));
  assert.match(html,/data-form="ask" data-id="a1" data-slot="logo"/);
  assert.match(html,/data-form="ask" data-id="a2">/,'칸을 모르는 물음은 칸 없이(기타로) 올린다');
  assert.doesNotMatch(html,/data-id="a2" data-slot/);
  assert.match(read('app.mjs'),/requestFileUpload\(file,form\.dataset\.slot\|\|'etc'\)/);
});

test('P2-7 끝맺음 안내: 영상 상품은 약속한 자막 없는 판을 「있다면」 없이 말하고, 약속이 없는 상품은 그 말을 하지 않는다',()=>{
  const done=(pkg,finals=['최종본'])=>roomView({...roomModel(delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',receipt:{confirmedAt:at},files:[]}})),pkg,finals});
  for(const pkg of ['s15','s30','s60']){const html=done(pkg);assert.match(html,/자막 없는 판은 상세페이지에 넣거나 다시 편집할 때 쓰실 수 있어요\./,pkg);assert.doesNotMatch(html,/있다면/,pkg);}
  for(const pkg of ['corp','']){const html=done(pkg);assert.match(html,/릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\./,pkg);assert.doesNotMatch(html,/자막 없는 판은|있다면/,pkg||'옛 방');}
});

test('P2-9 방향 고르기의 모델 띠: 이어 붙인 복제본은 화면 읽기에서 감추고 가운데 한 벌만 읽힌다',()=>{
  const option=(id,name,extra={})=>({id,name,sentence:`${name} 한 문장`,flow:[{at:'0:00',text:'처음'}],why:'왜',assetId:'img-'+id,recommended:false,...extra});
  const p=project({directionProposal:{round:1,status:'open',lead:'두 방향으로 나눴어요.',options:[option('a','아니, 잠깐',{recommended:true}),option('b','톡')],modelId:'M07',price:390000,dueDate:'2026-12-17',revisions:2},answers:{modelChoice:'ask',package:'s15'}},{studio:{assets:[{id:'img-a',mimeType:'image/jpeg',fileName:'a.jpg',url:'/pulse/api/studio/media/img-a'},{id:'img-b',mimeType:'image/jpeg',fileName:'b.jpg',url:'/pulse/api/studio/media/img-b'}]}});
  const html=directionView(roomModel(p),{});
  const strips=html.match(/<button type="button" class="sx-hall-strip[^>]*>/g)||[];assert.ok(strips.length>=3,'띠가 그려진다');
  const read=strips.filter(tag=>!/aria-hidden="true"/.test(tag));
  assert.equal(strips.length,read.length*3,'세 벌을 잇대어 두고');assert.equal(new Set(read.map(tag=>tag.match(/data-hall-id="([^"]+)"/)[1])).size,read.length,'읽히는 한 벌에는 모델마다 한 칸');
  assert.ok(strips.every(tag=>/tabindex="-1"/.test(tag)),'Tab도 띠 칸에 멈추지 않는다');
});

test('P2-10 머리 「나눈 말」 숫자는 담당자가 쓴 말(대화 · 인용 · 작업 소식)과 열린 되묻기만 센다',()=>{
  const j={items:[{who:'staff',kind:'talk',t:10},{who:'staff',kind:'event',t:11},{who:'auto',kind:'talk',t:12},{who:'me',kind:'talk',t:13},{who:'staff',kind:'quote',t:14},{who:'staff',kind:'progress',t:15},{who:'staff',kind:'talk',t:1}],pinned:{asks:[{t:16},{t:2}]}};
  assert.equal(journalNew(j,5),4,'담당자 대화 · 인용 · 작업 소식 + 열린 되묻기 하나');
  assert.equal(journalNew(j,NaN),0);
  assert.equal(journalSpoken({who:'auto',kind:'talk'}),false,'자동 안내는 세지 않는다');assert.equal(journalSpoken({who:'staff',kind:'event'}),false,'「최종본이 도착했어요」 같은 기록 줄도');
  // 실제 방: 최종본 네 파일 · 결제 확인 · 자동 안내는 숫자를 올리지 않는다.
  const p=delivered({messages:[{id:'m1',author:'staff',automated:true,text:'최종본이 도착했어요.',at},{id:'m2',author:'staff',authorName:'김하늘',text:'파일 확인 부탁드려요.',at}]});
  const room=journalModel(p);
  assert.equal(journalNew(room,Date.parse(at)-1),2,'담당자의 말 한 줄과 묶음 안내 인용 한 줄');
});

test('P2-11 내려받는 파일 이름의 화면 비율은 「9x16」으로 적는다',()=>{
  assert.equal(downloadName({title:'달빛 보리 수분 크림 50ml'},{label:'30초 본편 9:16',media:{fileName:'a.mp4',mimeType:'video/mp4'}}),'달빛 보리 수분 크림 50ml_30초 본편 9x16.mp4');
  assert.equal(downloadName({title:'오미톡'},{label:'가로 16 ： 9',media:{mimeType:'video/mp4'}}),'오미톡_가로 16x9.mp4');
  assert.equal(downloadName({title:'오미톡'},{label:'썸네일: 첫 장',media:{fileName:'t.PNG'}}),'오미톡_썸네일 첫 장.png','숫자 사이가 아닌 「:」는 여전히 빈칸');
});

test('P2-12 직원 화면의 받은 자료 그림은 칸 안에 통째로 담는다(로고를 자르지 않는다)',()=>{
  const css=read('slate-screens.css');
  assert.match(css,/\.desk \.contact img\{object-fit:contain\}/);
  assert.ok(css.indexOf('.desk .contact img{object-fit:contain}')>css.indexOf('.contact img{'),'공통 칸 규칙 뒤에 선다');
});

test('P3-8 추가 서비스는 판매 추적과 맞는 두 가지만 펼치고 나머지와 법령 · 심의 상품은 접는다',()=>{
  assert.deepEqual(addonPicks({kind:'food'}),['sales-tracking','detail-boost','goods-print-kit']);
  assert.deepEqual(addonPicks({kind:'place'}),['sales-tracking','influencer-spread','cs-sticker-pack']);
  assert.deepEqual(addonPicks({kind:'food',targetMarket:['KR','JP']}),['sales-tracking','global-localization-pack','detail-boost'],'해외로 내보내는 의뢰는 다국어 팩');
  assert.deepEqual(addonPicks({}),['sales-tracking','detail-boost','influencer-spread']);
  for(const kind of ['food','beauty','fashion','living','app','place','brand','없는 업종']){const picks=addonPicks({kind});assert.ok(picks.length<=3&&picks[0]==='sales-tracking',kind);assert.ok(picks.every(id=>ADDON_CATALOG.some(item=>item.id===id)),kind);assert.ok(!picks.some(id=>ADDON_FOLDED.includes(id)),kind);}
  const base=roomModel(delivered());assert.deepEqual(base.addonPicks,['sales-tracking','detail-boost','goods-print-kit']);
  const card=addonsCard(base);
  const [open,folded=' ']=card.split('data-addon-more');
  for(const id of base.addonPicks)assert.match(open,new RegExp(`data-addon="${id}"`),id+' 펼침');
  assert.match(card,new RegExp(`다른 추가 서비스 ${ADDON_CATALOG.length-3}가지 더 보기`));
  assert.match(folded,/data-addon="ai-compliance-kit"/,'법령 · 심의 상품은 접힌 쪽');assert.doesNotMatch(open,/data-addon="ai-compliance-kit"/);
  assert.match(card,/<details class="sx-pay-more" data-addon-more>/,'처음에는 닫혀 있다');
  // 이미 요청한 적이 있는 서비스는 접지 않는다 · 접힌 서비스의 요청 칸을 연 동안에는 접힌 칸도 열려 있다.
  const asked=addonsCard({...base,addons:[{id:'r1',addonId:'cs-sticker-pack',name:'스티커',status:'sent',at,trail:[]}]});
  assert.match(asked.split('data-addon-more')[0],/cs-sticker-pack/);assert.match(asked,new RegExp(`다른 추가 서비스 ${ADDON_CATALOG.length-4}가지 더 보기`));
  assert.match(addonsCard(base,{openAddon:'ai-compliance-kit'}),/data-addon-more open>/);
  // 고르는 목록을 모르는 옛 방 모델은 모두 펼친다.
  const legacy=addonsCard({...base,addonPicks:undefined});assert.doesNotMatch(legacy,/data-addon-more/);
  for(const item of ADDON_CATALOG)assert.match(legacy,new RegExp(`data-addon="${item.id}"`));
});

test('P1-3 숫자 볼 날: 진행 중인 판매 추적에는 손님 방에 그날이 보이고, 직원 칸은 판매 추적 · 월간 점검에만 날짜 칸을 둔다',()=>{
  const base=roomModel(delivered());
  const req=(addonId,status,checkDate)=>({id:'r-'+addonId,addonId,name:addonId,status,at,amount:0,trail:[],...(checkDate?{checkDate}:{})});
  const card=addonsCard({...base,addons:[req('sales-tracking','active','2027-01-07')]});
  assert.match(card,/data-addon-check><b>다음에 판매 숫자 볼 날<\/b> 1월 7일/);
  assert.doesNotMatch(addonsCard({...base,addons:[req('sales-tracking','done','2027-01-07')]}),/data-addon-check/,'끝난 추가 서비스에는 없다');
  assert.doesNotMatch(addonsCard({...base,addons:[req('sales-tracking','active','')]}),/data-addon-check/);
  const desk=resultsDeskView({status:'loading',project:{title:'합성 프로젝트'},steps:[],addons:[req('sales-tracking','active','2027-01-07'),req('monthly-hooks','reviewing'),req('detail-boost','reviewing')]});
  const form=id=>desk.split('data-addon-card="').find(part=>part.startsWith(id))||'';
  assert.match(form('r-sales-tracking'),/<input type="date" name="checkDate" value="2027-01-07">/);assert.match(form('r-sales-tracking'),/data-addon-check>다음에 숫자 볼 날 2027-01-07/);
  assert.match(form('r-monthly-hooks'),/<input type="date" name="checkDate" value="">/);
  assert.doesNotMatch(form('r-detail-boost'),/name="checkDate"/);
  assert.match(read('app.mjs'),/\.\.\.\(checkDate\?\{checkDate\}:\{\}\)/,'비운 칸은 보내지 않아(서버가 한 달 뒤로 잡는다)');
});
