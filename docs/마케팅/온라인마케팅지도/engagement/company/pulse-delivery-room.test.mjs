import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomModel,mainFinal,journalModel,journalNew,journalSpoken,addonPicks,ADDON_FOLDED,ADDON_CATALOG} from './public/pulse-app/room-view.mjs';
import {projectView,sharedGuide,downloadName,dialogContent} from './public/pulse-app/views.mjs';
import {roomView,addonsCard,directionView} from './public/pulse-app/film-views.mjs';
import {resultsDeskView} from './public/pulse-app/desk-view.mjs';
import {promisesBundle} from './client-delivery.mjs';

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

// 195 검수 GB4: 새 시안이 올라왔는데 그 시안의 최종본이 아직 없으면 앞 납품의 마지막 파일을 지금 최종본으로 열지 않는다.
test('GB4 새 시안의 최종본이 아직 없으면 앞 납품 파일로 열지 않고 새 시안을 열며, 승인했으면 최종 파일을 준비한다고 말한다',()=>{
  const waiting=delivered({stage:'review',closeout:null,versions:[...bundle(),video('v2','3차 시안','preview')]});
  assert.equal(mainFinal(waiting),null,'앞 묶음의 썸네일을 지금 최종본으로 고르지 않는다');
  const html=projectView(state(waiting,{tab:'review'}));
  assert.match(html,/<video id="review-video"[^>]*data-version="v2"/,'최신 시안을 연다');
  assert.doesNotMatch(html,/완성본을 받으세요/);
  // 새 시안을 승인했지만 그 최종본이 아직 없으면 「최종본이 도착했어요」나 앞 묶음의 「최종본 보기」가 아니다.
  const made=delivered({stage:'producing',closeout:null,versions:[...bundle(),video('v2','3차 시안','preview',{approvedAt:at})]});
  assert.equal(mainFinal(made),null);
  const madeHtml=projectView(state(made,{tab:'review'}));
  assert.match(madeHtml,/data-version="v2"/);assert.match(madeHtml,/최종 파일을 준비하고 있어요\. 올라오면 알려 드려요\./);
  assert.doesNotMatch(madeHtml,/최종본이 도착했어요/);assert.doesNotMatch(madeHtml,/class="sx-go is-solid" data-action="version-pick" data-id="f\d"|최종본 보기/,'앞 묶음 파일로 가는 「최종본 보기」 단추를 두지 않는다');
  // 방의 첫 화면도 같은 차례다: 앞 납품 파일을 받으라고 하지 않고 새 시안을 보여 주며, 승인했으면 최종 파일을 준비한다고 말한다.
  for(const [p,title] of [[waiting,'영상이 도착했어요'],[made,'시안 승인을 마쳤어요']]){
    const model=roomModel(p),room=roomView(model,{bar:false});
    assert.equal(model.state,'review');assert.equal(model.film.src,'/pulse/api/media/v2','무대에는 새 시안');
    assert.ok(room.includes(title),title);assert.doesNotMatch(room,/완성본을 받으세요|파일 받기/);
  }
  // 시안 없이 최종본만 올린 옛 프로젝트는 그대로 마지막 최종본을 연다.
  assert.equal(mainFinal(project({},{versions:[video('o1','옛 최종본','final'),video('o2','옛 최종본 2','final')]})).id,'o2');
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
  const done=(pkg,finals=['최종본'],clean=false)=>roomView({...roomModel(delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',receipt:{confirmedAt:at},files:[]}})),pkg,finals,clean});
  for(const pkg of ['s15','s30','s60']){const html=done(pkg,['최종본'],true);assert.match(html,/자막 없는 판은 상세페이지에 넣거나 다시 편집할 때 쓰실 수 있어요\./,pkg);assert.doesNotMatch(html,/있다면/,pkg);}
  // 195 검수 GC6: 이번 납품에 자막 없는 판이 실제로 없으면(clean 아님) 영상 상품이라도 그 말을 하지 않는다.
  for(const pkg of ['s15','s30','s60','corp','']){const html=done(pkg);assert.match(html,/릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\./,pkg);assert.doesNotMatch(html,/자막 없는 판은|있다면/,pkg||'옛 방');}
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

// 195 검수 GB6 · GB7: 사용 안내를 한 번만 쓰는 단위는 납품 묶음이다. 묶음 표시가 없는 옛 기록은 그 앞의 시안으로 묶는다(currentFinals와 같은 규칙).
test('GB6 일지는 서로 다른 시안의 같은 안내를 하나로 합치지 않는다(묶음 표시가 없는 옛 기록도 시안 자리로 가른다)',()=>{
  const old=project({},{stage:'delivered',versions:[video('v1','1차 시안','preview',{approvedAt:at}),video('f1','본편','final',{guide:GUIDE}),video('v2','2차 시안','preview',{approvedAt:at}),video('f2','새 본편','final',{guide:GUIDE})]});
  const items=journalModel(old).items.filter(item=>item.id==='v:f1'||item.id==='v:f2');
  assert.deepEqual(items.map(item=>[item.id,item.kind]),[['v:f1','quote'],['v:f2','quote']],'두 번째 납품의 안내 인용이 사라지지 않는다');
  // 같은 시안의 옛 기록 두 파일은 지금처럼 한 번만 인용한다.
  const same=project({},{stage:'delivered',versions:[video('v1','1차 시안','preview',{approvedAt:at}),video('f1','본편','final',{guide:GUIDE}),video('f2','편집본','final',{guide:GUIDE})]});
  assert.deepEqual(journalModel(same).items.filter(item=>item.id.startsWith('v:f')).map(item=>item.kind),['quote','event']);
});

test('GB7 납품 칸과 기록은 묶음마다 같은 안내를 한 번만 쓴다(앞 묶음의 다른 안내가 섞여도)',()=>{
  const A='앞 묶음 안내예요.',B='새 묶음 안내예요.';
  const versions=[approved,video('f0','앞 본편','final',{guide:A,approvedPreviewId:'v1'}),video('v2','3차 시안','preview',{approvedAt:at}),video('g1','새 본편','final',{guide:B,approvedPreviewId:'v2'}),video('g2','새 자막 없는 판','final',{guide:B,approvedPreviewId:'v2'}),video('g3','새 편집본','final',{guide:B,approvedPreviewId:'v2'})];
  const p=delivered({versions,closeout:{deliveryKey:'k2',approvedPreviewId:'v2',canConfirm:true,files:versions.slice(3).map(v=>({id:v.id,label:v.label,guide:v.guide}))}});
  const html=projectView(state(p,{tab:'review'})),gets=html.slice(html.indexOf('<section class="sx-gets"'),html.indexOf('</section>',html.indexOf('<section class="sx-gets"')));
  assert.equal(count(gets,B),1,'새 묶음의 같은 안내는 한 번');assert.equal(count(gets,A),1,'앞 묶음의 안내도 한 번');
  assert.ok(gets.indexOf(A)<gets.indexOf('앞 본편')&&gets.indexOf(B)<gets.indexOf('새 본편'),'안내는 제 묶음 파일 위에');
  // 직원 화면의 납품 기록(historyView)도 같다.
  const staff=projectView({mode:'staff',tab:'history',live:{},versionId:'',project:p,canEdit:true});
  const files=staff.slice(staff.indexOf('history-files'),staff.indexOf('history-records'));
  assert.equal(count(files,B),1);assert.equal(count(files,A),1);
});

// 다시 납품한 뒤: 손님이 앞 파일을 새 파일로 알고 받지 않게 새 묶음을 맨 위에 두고 앞 묶음은 접는다. 판 고르기에는 같은 이름이 두 번 서지 않는다.
test('두 번째 납품: 새 파일이 맨 위에 있고 앞 파일은 접혀 있으며, 앞 파일을 열면 수정 전이라고 말하고 최종본으로 데려간다',()=>{
  const twice=delivered({versions:[...bundle(),video('v2','3차 시안','preview',{approvedAt:at}),video('g1','30초 본편 9:16','final',{guide:'새 안내예요.',approvedPreviewId:'v2'}),video('g2','30초 본편 자막 없는 판','final',{guide:'새 안내예요.',approvedPreviewId:'v2'})],closeout:{deliveryKey:'k2',approvedPreviewId:'v2',canConfirm:true,files:[]}});
  const part=(html,from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)));
  const html=projectView(state(twice,{tab:'review'})),gets=part(html,'<section class="sx-gets"','</section>'),old=part(gets,'<details','</details>'),now=gets.slice(0,gets.indexOf('<details'));
  assert.match(now,/media\/g1"[^>]* data-get>/);assert.match(now,/media\/g2"[^>]* data-get>/);assert.doesNotMatch(now,/media\/f\d/,'맨 위에는 새 묶음만');assert.equal(count(now,'새 안내예요.'),1);
  assert.match(old,/^<details class="sx-pay-more sx-gets-old" data-gets-old><summary[^>]*>이전 파일 4개<\/summary>/);assert.match(old,/media\/f1"/);assert.doesNotMatch(old,/data-get[> ]/,'앞 파일을 받아도 수령 확인 단추가 켜지지 않는다');assert.equal(count(old,GUIDE),1);
  const picks=source=>[...part(source,'<div class="sx-vers"','</div>').matchAll(/data-id="([^"]+)"/g)].map(hit=>hit[1]);
  assert.deepEqual(picks(html),['v1','v2','g1','g2'],'같은 이름이 두 번 서지 않는다');assert.match(html,/data-state="receive"/);assert.match(html,/data-action="confirm-delivery"/);
  // 「나눈 말」에서 앞 파일을 열었을 때: 완성본을 받으라고도, 수령을 확인하라고도 하지 않는다.
  const back=projectView(state(twice,{tab:'review',versionId:'f1'})),backGets=part(back,'<section class="sx-gets"','</section>');
  assert.match(back,/지금 보고 계신 판은 수정 전이에요\./);assert.doesNotMatch(back,/완성본을 받으세요|data-action="confirm-delivery"/);assert.match(back,/data-state="watch"/);
  assert.match(back,/data-action="version-pick" data-id="g1"><span>최종본 보기/);assert.deepEqual(picks(back),['v1','f1','v2','g1','g2']);assert.match(backGets,/<details class="sx-pay-more sx-gets-old" data-gets-old open>/);
  // 고친 시안을 보는 중이라 새 최종본이 아직 없으면 앞 파일을 열어도 최신 시안으로 데려가고, 그 파일은 받을 수 있게 펼쳐 둔다.
  const waiting=delivered({stage:'review',closeout:null,versions:[...bundle(),video('v2','3차 시안','preview')]}),oldOpen=projectView(state(waiting,{tab:'review',versionId:'f1'}));
  assert.match(oldOpen,/지금 보고 계신 판은 수정 전이에요\./);assert.match(oldOpen,/data-action="latest-version"/);assert.doesNotMatch(oldOpen,/data-gets-old/);assert.match(part(oldOpen,'<section class="sx-gets"','</section>'),/media\/f1"/);
  assert.deepEqual(picks(projectView(state(waiting,{tab:'review'}))),['v1','v2']);
  // 한 번만 납품한 방은 지금과 같다: 접힌 줄이 없고 모든 최종본이 판 고르기에 있다.
  const once=projectView(state(delivered(),{tab:'review'}));assert.doesNotMatch(once,/data-gets-old/);assert.deepEqual(picks(once),['v1','f1','f2','f3','f4']);
  // 사진 상품의 방 첫 화면도 새 시안을 먼저 건다(영상이 없으면 roomPreview가 고른다).
  const photo=extra=>project({approvedAt:at,answers:{package:'photo',name:'오미톡'}},{stage:'review',versions:[{...picture('p1','1차 사진'),kind:'preview',approvedPreviewId:undefined,approvedAt:at},picture('q1','완성 사진',{approvedPreviewId:'p1'}),...extra]});
  const first=html=>html.match(/<img class="sx-q-fill" src="(?:http:\/\/localhost)?([^"]+)"/)?.[1];
  assert.equal(first(projectView(state(photo([{...picture('p2','2차 사진'),kind:'preview',approvedPreviewId:undefined}])))),'/pulse/api/media/p2');
  assert.equal(first(projectView(state(photo([])))),'/pulse/api/media/q1');
});

test('GA5 직원 올리기 양식: 약속한 파일이 여럿인 상품은 승인한 시안마다 「납품」으로 먼저 보내고, 그 뒤 더 드릴 파일과 다른 상품은 지금처럼 바로 올린다',()=>{
  const form=(pkg,versions=[approved])=>{const p=project({approvedAt:at,answers:{package:pkg}},{versions}),html=projectView({mode:'staff',tab:'review',live:{},versionId:'',project:p,canEdit:true,showVersion:true});const from=html.indexOf('id="version-form"');assert.ok(from>0);return html.slice(from,html.indexOf('</form>',from));};
  const closed=html=>/<option value="final" disabled>/.test(html),link=/href="\/\?tab=workroom&amp;section=clients&amp;project=p1&amp;delivery=1"/;
  for(const pkg of ['s15','s30','s60','photo']){
    const html=form(pkg);assert.ok(closed(html),pkg);assert.match(html,link,pkg);assert.match(html,/작업실 고객 관리의 「납품」에서 모두 담아 한 번에 보내요/,pkg);
    const later=form(pkg,bundle());assert.ok(!closed(later),pkg+': 그 시안의 납품 뒤에는 더 줄 파일을 바로 올린다');assert.match(later,/<option value="final">최종 납품 파일<\/option>/);assert.doesNotMatch(later,link);
    const again=form(pkg,[...bundle(),video('v2','3차 시안','preview',{approvedAt:at})]);assert.ok(closed(again),pkg+': 고친 시안을 다시 승인하면 그 시안의 납품부터 보낸다');assert.match(again,link,pkg);
  }
  for(const pkg of ['corp','']){const html=form(pkg);assert.ok(!closed(html),pkg);assert.doesNotMatch(html,link);}
  // 화면의 목록과 서버가 막는 상품이 어긋나지 않는다.
  for(const pkg of ['s15','s30','s60','corp','photo',''])assert.equal(closed(form(pkg)),promisesBundle({studio:{request:{answers:{package:pkg}}}}),pkg||'상품 없음');
});

test('손님 방의 마감: 영상이 온 방은 하지 않고 지나온 단계를 「다음」이라고 하지 않고, 작품 소개의 두 답은 나란한 단추로 떨어져 선다',()=>{
  const folds=p=>{const html=roomView(roomModel(p),{bar:false}),from=html.indexOf('class="sx-folds"');return from<0?'':html.slice(from,html.indexOf('</div>',from));};
  // 글 콘티와 장면 이미지 없이 바로 시안을 올린 방: 아직 만드는 중이면 「다음」이 맞고, 시안 · 최종본이 온 뒤에는 그 칸이 없다.
  const making=project({status:'confirmed',rounds:[]},{stage:'received'}),review=project({status:'confirmed',rounds:[],approvedAt:at},{stage:'review',versions:[video('v1','1차 시안')]});
  assert.match(folds(making),/<small>글 콘티<\/small><span>(?:다음|쓰는 중)<\/span>/);
  for(const [name,p] of [['시안',review],['납품',delivered()]]){assert.match(folds(p),/<small>의뢰서<\/small>/,name);assert.doesNotMatch(folds(p),/<span>다음<\/span>/,name);}
  assert.match(read('film.css'),/\.sx-done-portfolio \.sx-done-next\{display:flex;flex-wrap:wrap;gap:4px 20px\}/);
});
