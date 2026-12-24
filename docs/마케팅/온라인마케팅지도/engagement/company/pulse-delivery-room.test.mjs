import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomModel,roomState,mainFinal,journalModel,journalNew,journalSpoken,addonPicks,ADDON_FOLDED,ADDON_CATALOG} from './public/pulse-app/room-view.mjs';
import {projectView,guideParts,downloadName,dialogContent} from './public/pulse-app/views.mjs';
import {roomView,addonsCard,directionView} from './public/pulse-app/film-views.mjs';
import {resultsDeskView} from './public/pulse-app/desk-view.mjs';
import {promisesBundle} from './client-delivery.mjs';
import {customerFileName,withTranslation} from './pulse-translations.mjs';
import {roomStateOf} from './pulse-room-facts.mjs';
import {pulseMailCompose} from './pulse-mail.mjs';
import {setLocale} from './public/pulse-app/i18n.mjs';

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

// 줄 끝에서 갈라지지 않게 묶은 조각(12-24)은 걷어 내고 글만 견준다.
const whole=html=>html.replace(/<span class="sx-nw">([^<]*)<\/span>/g,'$1').replaceAll('\u00a0· ',' · ');

test('P2-2 사용 안내는 묶음 위에 한 번: 파일마다 같은 안내면 한 번만 쓰고, 다른 안내는 그 파일 줄에 남긴다 · 일지도 한 줄만 인용한다',()=>{
  const parts=list=>guideParts(list).map(({guide,files})=>[guide,files.length]);
  assert.deepEqual(parts(bundle().slice(1)),[[GUIDE,4]]);assert.deepEqual(parts([{guide:'가'},{guide:'나'}]),[['',2]]);assert.deepEqual(parts([{guide:'가'},{}]),[['',2]]);assert.deepEqual(parts([{guide:'가'}]),[['가',1]]);assert.deepEqual(parts([]),[]);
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
  // 본편을 링크로 주고 자막 없는 판을 파일로 올렸어도 방이 여는 것은 본편이다. 본편 칸을 뒤에 올려도 같다(알림 짝은 client-notifications.mjs).
  const link={id:'l1',kind:'final',label:'15초 본편',createdAt:at,url:'https://example.test/main',requirementId:'video',approvedPreviewId:'v1'},clean=video('l2','15초 본편 자막 없는 판','final',{requirementId:'video-clean',approvedPreviewId:'v1'});
  for(const versions of [[approved,link,clean],[approved,clean,link]])assert.equal(mainFinal(delivered({versions})).id,'l1');
  assert.equal(mainFinal(delivered({versions:[approved,link,clean,video('l3','15초 본편','final',{requirementId:'video',approvedPreviewId:'v1'})]})).id,'l3','본편 칸에 파일도 있으면 바로 재생되는 파일');
  // 본편이 링크라 방에서 틀 수 없으면 함께 준 영상을 걸고, 누르면 그 영상을 그대로 연다. 본편이 파일이면 판을 적지 않는다(영상 화면이 본편부터 연다).
  const roomLinked=projectView(state(delivered({versions:[approved,link,clean]})));
  assert.match(roomLinked,/class="sx-room-play" data-room-go="review" data-version="l2"/);
  assert.match(projectView(state(delivered())),/class="sx-room-play" data-room-go="review"><span/);
  assert.match(read('film-views.mjs'),/onGo\?\.\(go\.dataset\.roomGo,\{versionId:go\.dataset\.version\|\|''\}\)/);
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
  // 둘 가운데 하나가 통째로 사라져도 차례가 맞는 것으로 읽지 않는다(195 재검수 GD5).
  const order=html=>{const stage=html.indexOf('data-room-stage'),side=html.indexOf('class="sx-room-side"');assert.ok(stage>=0,'무대가 있다');assert.ok(side>=0,'할 일 판이 있다');return stage<side?'stage-first':'task-first';};
  const ask=project({asks:[{id:'a1',label:'로고 파일',why:'끝 화면에 얹어요',status:'open',at,slot:'logo'}]});
  assert.equal(order(roomView(roomModel(ask))),'task-first');assert.match(roomView(roomModel(ask)),/data-form="ask" data-id="a1"/,'되묻기 카드가 실제로 있다');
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
  // 방의 판정(roomModel)을 덮어쓰지 않고 실제 파일 줄로 본다 — 자막 없는 판은 납품 준비가 최종본에 남긴 종류(-clean)로만 안다.
  const final=(id,requirementId,preview='v1')=>video(id,'최종본','final',{approvedPreviewId:preview,requirementId}),first=[approved,final('f1','video'),final('f2','video-clean')];
  const done=(pkg,versions=[approved,final('f1','video')])=>{const row=delivered({versions,closeout:{deliveryKey:'k1',approvedPreviewId:versions.findLast(v=>v.kind==='preview').id,receipt:{confirmedAt:at},files:[]}});row.studio.request.answers={...row.studio.request.answers,package:pkg};return roomView(roomModel(row));};
  for(const pkg of ['s15','s30','s60']){const html=done(pkg,first);assert.match(html,/자막 없는 판은 상세페이지에 넣거나 다시 편집할 때 쓰실 수 있어요\./,pkg);assert.doesNotMatch(html,/있다면/,pkg);}
  // 195 검수 GC6: 이번 납품에 자막 없는 판이 실제로 없으면(clean 아님) 영상 상품이라도 그 말을 하지 않는다.
  for(const pkg of ['s15','s30','s60','corp','']){const html=done(pkg);assert.match(html,/릴스와 쇼츠, 유튜브, 상세페이지에 바로 올려 보세요\./,pkg);assert.doesNotMatch(html,/자막 없는 판은|있다면/,pkg||'옛 방');}
  // 앞 납품에 있던 자막 없는 판은 이번 납품의 것이 아니다.
  const second=[...first,video('v2','3차 시안','preview',{approvedAt:at}),final('f3','video','v2')];assert.equal(roomModel(delivered({versions:second})).clean,false);assert.doesNotMatch(done('s15',second),/자막 없는 판은/);
});

test('카본 B 12-17 시안 없이 최종본만 올린 옛 방: 매체별 안내와 자막 없는 판은 실제로 받은 파일로 본다',()=>{
  // 시안이 없는 방은 지금 묶음(currentFinals)이 비어도 화면에 걸린 최종본(shownFinals)이 받은 파일이다. 받은 16:9 가로 대신 받지 않은 9:16 세로를 안내하지 않는다.
  const old=versions=>{const row=delivered({versions,closeout:{receipt:{confirmedAt:at},files:[]}});row.studio.request.answers={...row.studio.request.answers,package:'s15'};return row;};
  const model=roomModel(old([video('f1','최종본 16:9 가로','final',{requirementId:'video'})]));
  assert.deepEqual(model.finals,['최종본 16:9 가로']);assert.equal(model.clean,false);
  const html=roomView(model);assert.match(whole(html),/유튜브: 16:9 가로 파일을 올리고/);assert.doesNotMatch(html,/9:16 세로/);
  assert.equal(roomModel(old([video('f1','최종본 9:16','final',{requirementId:'video'}),video('f2','자막 없는 판','final',{requirementId:'video-clean'})])).clean,true);
  // 시안이 있는 방은 그대로 지금 묶음만 본다(앞 납품의 자막 없는 판은 이번 것이 아니다).
  const second=delivered({versions:[approved,video('f1','최종본','final',{approvedPreviewId:'v1',requirementId:'video-clean'}),video('v2','3차 시안','preview',{approvedAt:at}),video('f3','최종본 16:9','final',{approvedPreviewId:'v2',requirementId:'video'})]});
  assert.deepEqual(roomModel(second).finals,['최종본 16:9']);assert.equal(roomModel(second).clean,false);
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

test('서버가 싣는 자막 이름은 화면의 이름과 같고 영어 방에서는 번역한 이름을 쓴다',()=>{
  const row={title:'달빛 보리 수분 크림 50ml'},subtitle={id:'v-sub',label:'한국어 자막 9:16',media:{fileName:'final_진짜최종_v3.srt',mimeType:'application/x-subrip'}};
  assert.equal(customerFileName(row,subtitle),'달빛 보리 수분 크림 50ml_한국어 자막 9x16.srt');
  for(const version of [subtitle,{...subtitle,label:'썸네일: 첫 장',media:{fileName:'t.PNG',mimeType:'image/png'}},{...subtitle,label:'본편',media:{mimeType:'video/mp4'}},{...subtitle,label:'가'.repeat(130),media:{fileName:'a.vtt'}}])assert.equal(customerFileName(row,version),downloadName(row,version));
  // 작품 이름이 아주 길어도 판 이름은 남는다. 본편과 자막 없는 판을 이름으로 구별할 수 있어야 한다.
  const long={title:'가나다라마바사아자차'.repeat(16)},names=['30초 본편(자막 있는 판) 9:16','30초 본편(자막 없는 판) 9:16'].map(label=>customerFileName(long,{...subtitle,label}));
  assert.notEqual(names[0],names[1]);for(const name of names){assert.match(name,/_30초 본편\(자막 (있는|없는) 판\) 9x16\.srt$/);assert.ok(name.length<=124,name);}
  for(const label of ['30초 본편(자막 있는 판) 9:16','나'.repeat(120),'본편'])assert.equal(customerFileName(long,{...subtitle,label}),downloadName(long,{...subtitle,label}));
  const translations=withTranslation(withTranslation({},{key:'project:title',source:row.title,max:160,text:'Moonlight Barley Cream 50ml',locale:'en'}),{key:'version:v-sub:label',source:subtitle.label,max:120,text:'Korean subtitles 9:16',locale:'en'}),english={...row,studio:{translations}};
  assert.equal(customerFileName(english,subtitle,'en'),'Moonlight Barley Cream 50ml_Korean subtitles 9x16.srt');
  assert.equal(customerFileName(english,subtitle,'en'),downloadName({title:'Moonlight Barley Cream 50ml'},{...subtitle,label:'Korean subtitles 9:16'}));
  assert.equal(customerFileName(english,{...subtitle,label:'새로 고친 자막'},'en'),'Moonlight Barley Cream 50ml_새로 고친 자막.srt','원문이 바뀌어 낡은 번역은 쓰지 않는다');
  const cut=customerFileName({title:'가'.repeat(39)+'😀'},{...subtitle,label:'나'.repeat(79)+'😀 자막'});assert.equal(cut,'가'.repeat(39)+'_'+'나'.repeat(79)+'.srt');assert.doesNotThrow(()=>encodeURIComponent(cut),'긴 이름을 자르다 이모지가 반으로 갈려도 머리글에 실을 수 있다');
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
  assert.match(card,/data-addon-check><b>다음 판매 결과 확인일<\/b> 1월 7일/);
  assert.doesNotMatch(addonsCard({...base,addons:[req('sales-tracking','done','2027-01-07')]}),/data-addon-check/,'끝난 추가 서비스에는 없다');
  assert.doesNotMatch(addonsCard({...base,addons:[req('sales-tracking','active','')]}),/data-addon-check/);
  const desk=resultsDeskView({status:'loading',project:{title:'합성 프로젝트'},steps:[],addons:[req('sales-tracking','active','2027-01-07'),req('monthly-hooks','reviewing'),req('detail-boost','reviewing')]});
  const form=id=>desk.split('data-addon-card="').find(part=>part.startsWith(id))||'';
  assert.match(form('r-sales-tracking'),/<input type="date" name="checkDate" value="2027-01-07">/);assert.match(form('r-sales-tracking'),/data-addon-check>다음에 숫자 볼 날 2027-01-07/);
  assert.match(form('r-monthly-hooks'),/<input type="date" name="checkDate" value="">/);
  assert.match(form('r-detail-boost'),/name="staffNote"/,'상세페이지 보강 카드가 실제로 있다');assert.doesNotMatch(form('r-detail-boost'),/name="checkDate"/);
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

// 12-19 리허설: 수령 확인은 손님의 다음 할 일이라 파일과 보관 안내 바로 아래, 꾸러미 · 공유 · 추가 서비스보다 앞에 한 번만 선다.
test('수령 확인 단추와 안내 글은 파일과 보관 안내 바로 다음에 있고, 확인한 뒤에는 판 아래 기록만 남는다',()=>{
  const p=delivered({closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:true,files:[]}}),html=projectView(state(p,{tab:'review'})),at=text=>{const i=html.indexOf(text);assert.ok(i>0,text);return i;};
  assert.equal(count(html,'data-action="confirm-delivery"'),1);assert.equal(count(html,'받아 보신 뒤 눌러 주세요. 확인한 시각을 담당자가 볼 수 있어요.'),1);
  assert.ok(html.includes(' data-get>'),'파일 받기 단추');
  const order=[html.lastIndexOf(' data-get>'),at('sx-deliver-foot'),at('받아 보신 뒤 눌러 주세요.'),at('data-action="confirm-delivery"'),at('sx-deliver-links'),at('sx-share-card')];
  assert.deepEqual(order,[...order].sort((a,b)=>a-b));if(html.includes('data-addons'))assert.ok(at('sx-share-card')<at('data-addons'));
  assert.doesNotMatch(html,/class="sx-room-side-foot"/,'확인 전에는 판 아래 빈 줄을 두지 않는다');
  const got=projectView(state({...p,closeout:{...p.closeout,canConfirm:false,receipt:{confirmedAt:'2026-12-19T03:00:00.000Z'}}},{tab:'review'}));
  assert.doesNotMatch(got,/confirm-delivery|받아 보신 뒤 눌러 주세요/);assert.match(got,/<section class="sx-room-side-foot"[^>]*><p class="sx-small sx-receipt"><b>수령 확인 완료<\/b>/);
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
  assert.match(back,/data-action="version-pick" data-id="g1"><span>최종본 보기/);assert.deepEqual(picks(back),['v1','v2','g1','g2'],'앞 파일을 열어도 같은 이름의 단추가 두 개 서지 않는다(재검수 GC6)');assert.match(backGets,/<details class="sx-pay-more sx-gets-old" data-gets-old open>/);
  // 고친 시안을 보는 중이라 새 최종본이 아직 없으면 앞 파일을 열어도 최신 시안으로 데려가고, 그 파일은 「이전 파일」로 펼쳐 둔다. 지금 납품인 것처럼 맨 위에 두거나 수령 확인을 켜지 않는다(재검수 GC5).
  const waiting=delivered({stage:'review',closeout:null,versions:[...bundle(),video('v2','3차 시안','preview')]}),oldOpen=projectView(state(waiting,{tab:'review',versionId:'f1'}));
  assert.match(oldOpen,/지금 보고 계신 판은 수정 전이에요\./);assert.match(oldOpen,/data-action="latest-version"/);
  const oldGets=part(oldOpen,'<section class="sx-gets"','</section>');assert.match(oldGets,/<details class="sx-pay-more sx-gets-old" data-gets-old open><summary[^>]*>이전 파일 4개<\/summary>/);assert.match(oldGets.slice(oldGets.indexOf('<details')),/media\/f1"/);assert.doesNotMatch(oldGets.slice(0,oldGets.indexOf('<details')),/media\//);assert.doesNotMatch(oldGets,/data-get[> ]/);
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
  for(const pkg of ['corp','']){const html=form(pkg);assert.match(html,/<option value="final">최종 납품 파일<\/option>/,pkg||'상품 없음');assert.ok(!closed(html),pkg);assert.doesNotMatch(html,link);}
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

// 195 재검수 GC2: 방 첫 화면은 지금 것부터 건다. 앞 납품이나 앞 시안의 재생되는 파일이 링크로만 준 새 것을 밀어내지 않는다.
test('재검수 GC2 · GC3: 다시 납품한 본편이 링크뿐이거나 새 시안이 링크뿐이어도 방 첫 화면은 새 것을 걸고, 사진을 두 번 납품해도 이번 다섯 장만 건다',()=>{
  const link=(id,label,kind,extra={})=>({id,kind,label,createdAt:at,url:'https://example.test/'+id,...extra}),stage=html=>html.slice(html.indexOf('data-room-stage'),html.indexOf('class="sx-room-side"'));
  const twice=delivered({versions:[...bundle(),video('v2','3차 시안','preview',{approvedAt:at}),link('g1','고친 본편','final',{requirementId:'video',approvedPreviewId:'v2',guide:'새 안내예요.'})],closeout:{deliveryKey:'k2',approvedPreviewId:'v2',canConfirm:true,files:[]}});
  const again=stage(projectView(state(twice)));assert.match(again,/data-version="g1">고친 본편/);assert.match(again,/https:\/\/example\.test\/g1/);assert.doesNotMatch(again,/media\/f\d/,'앞 납품의 영상이 아니다');
  // 본편 칸을 뒤에 저장한 묶음도 자막 없는 판이나 편집본이 아니라 본편을 건다. 시안 없이 최종본만 올린 옛 프로젝트는 가장 최근에 올린 영상이다.
  const mixed=delivered({versions:[approved,video('c1','클린','final',{requirementId:'video-clean',approvedPreviewId:'v1'}),video('m1','본편','final',{requirementId:'video',approvedPreviewId:'v1'}),video('e1','편집본','final',{requirementId:'cut15',approvedPreviewId:'v1'})]});assert.match(stage(projectView(state(mixed))),/media\/m1/);
  const bareFinals=project({approvedAt:at},{stage:'delivered',versions:[video('o1','첫 납품','final'),video('o2','고친 납품','final'),link('o3','사용 안내','final')]});assert.match(stage(projectView(state(bareFinals))),/media\/o2/);
  // 확인 차례도 같다: 앞 시안이 파일이고 새 시안이 링크여도 새 시안을 건다.
  const review=project({approvedAt:at},{stage:'review',versions:[video('v1','1차 시안'),link('v2','2차 시안','preview')]}),shown=stage(projectView(state(review)));
  assert.match(shown,/data-version="v2">2차 시안/);assert.doesNotMatch(shown,/media\/v1/);
  // 지금 묶음에 열 것이 하나도 없을 때만 앞의 것을 최근 순으로 건다.
  const bare=delivered({versions:[...bundle(),video('v2','3차 시안','preview',{approvedAt:at}),{id:'g1',kind:'final',label:'비어 있는 줄',createdAt:at,approvedPreviewId:'v2'}]});assert.match(stage(projectView(state(bare))),/media\/f3/);
  // 사진 상품: 앞 납품 다섯 장과 이번 다섯 장이 함께 걸려 열 장이 완성 사진으로 보이지 않는다.
  const five=(name,preview)=>Array.from({length:5},(_,i)=>picture(`${name}${i+1}`,`완성 사진 ${i+1}`,{approvedPreviewId:preview})),shot=id=>({...picture(id,id+' 시안'),kind:'preview',approvedPreviewId:undefined,approvedAt:at});
  const photos=project({approvedAt:at,answers:{package:'photo',name:'오미톡'}},{stage:'delivered',versions:[shot('p1'),...five('a','p1'),shot('p2'),...five('b','p2')],closeout:{deliveryKey:'k2',approvedPreviewId:'p2',canConfirm:true,files:[]}}),wall=stage(projectView(state(photos)));
  assert.match(wall,/완성 사진 5장/);assert.equal([...wall.matchAll(/media\/b\d/g)].length,5);assert.doesNotMatch(wall,/media\/a\d/);
  // 시안 없이 최종본만 올린 옛 프로젝트는 올린 사진을 모두 건다.
  const old=project({approvedAt:at,answers:{package:'photo',name:'오미톡'}},{stage:'delivered',versions:five('a',undefined)});assert.match(stage(projectView(state(old))),/완성 사진 5장/);
});

// 195 재검수 GB2: 받으신 뒤의 매체별 안내도 이번 납품에 자막 없는 판이 실제로 있는지로 말한다. 파일 이름에 그 말이 없어도, 거꾸로 「제외」라고 적혀 있어도 맞게 말한다.
test('재검수 GB2: 받으신 뒤 매체별 안내는 자막 없는 판을 실제로 드렸을 때만 말한다',()=>{
  const file=(id,label,requirementId)=>video(id,label,'final',{approvedPreviewId:'v1',requirementId});
  const done=files=>roomView(roomModel(delivered({versions:[approved,...files],closeout:{deliveryKey:'k1',approvedPreviewId:'v1',receipt:{confirmedAt:at},files:[]}})));
  assert.match(done([file('f1','본편 9:16','video'),file('f2','편집용 9:16','video-clean')]),/자막 없는 판을 넣고/);
  for(const label of ['본편 9:16 (클린본 제외)','본편 9:16 (클린본 미제공)']){const none=done([file('f1',label,'video')]);assert.match(whole(none),/9:16 세로 파일을 그대로/);assert.doesNotMatch(none,/자막 없는 판을 넣고|자막 없는 판은/,label);}
  // 비율을 모르는 이름은 한 문장으로 말하고, 그 문장도 같은 기준이다.
  assert.match(done([file('f1','본편','video'),file('f2','편집용','video-clean')]),/자막 없는 판은 상세페이지에 넣거나/);assert.doesNotMatch(done([file('f1','본편 클린본 미제공','video')]),/자막 없는 판을 넣고|자막 없는 판은/);
});

// ── 195 핵심 검수 ──
const twiceDelivered=(extra={})=>{const day=hour=>`2026-12-${hour}T03:00:00.000Z`,dated=(list,when)=>list.map(v=>({...v,createdAt:day(when)}));return delivered({versions:[...dated(bundle(),'08'),...dated([video('v2','3차 시안','preview',{approvedAt:day(10)})],'09'),...dated([video('g1','30초 본편 9:16','final',{guide:'새 안내예요.',approvedPreviewId:'v2'}),video('g2','30초 본편 자막 없는 판','final',{guide:'새 안내예요.',approvedPreviewId:'v2'})],'10')],closeout:{deliveryKey:'k2',approvedPreviewId:'v2',canConfirm:true,files:[]},...extra});};
const part=(html,from,to)=>{const start=html.indexOf(from);return start<0?'':html.slice(start,html.indexOf(to,start));};

test('핵심 검수 GB2: 옛 프로젝트의 납품 방도 다시 납품하면 새 파일만 위에 두고 앞 파일은 접으며, 오른쪽에는 새 본편을 건다',()=>{
  const old=p=>({...p,requestFlow:false,studio:{...p.studio,request:undefined}}),room=p=>projectView(state(old(p),{tab:'history'}));
  const html=room(twiceDelivered()),folded=part(html,'<details','</details>'),now=html.slice(0,html.indexOf('<details'));
  assert.match(html,/data-state="deliver"/);assert.match(html,/<h1 class="sx-display">완성본을 받으세요<\/h1>/);
  assert.match(now,/media\/g1"/);assert.match(now,/media\/g2"/);assert.doesNotMatch(now,/media\/f\d/,'맨 위에는 새 묶음만');
  assert.match(folded,/^<details class="sx-pay-more sx-gets-old" data-gets-old><summary[^>]*>이전 파일 4개<\/summary>/);for(const id of ['f1','f2','f3','f4'])assert.match(folded,new RegExp(`media/${id}"`));
  assert.doesNotMatch(folded,/is-solid/,'앞 파일의 단추는 새 파일의 단추보다 앞서 보이지 않는다');assert.equal(count(now,'is-solid download'),2);
  assert.match(html,/<video class="sx-q-fill" src="[^"]*\/media\/g1"/);assert.equal(count(html,'새 안내예요.'),1,'같은 안내는 한 번');
  // 고친 시안의 최종본을 기다리는 동안: 받으시라고 하지 않고, 앞 파일은 펼쳐 둔다.
  const waiting=room(delivered({stage:'review',closeout:null,versions:[...bundle(),video('v2','3차 시안','preview')]}));
  assert.match(waiting,/최종 파일이 준비되면 여기에 올라와요/);assert.match(waiting,/<details class="sx-pay-more sx-gets-old" data-gets-old open>/);assert.doesNotMatch(waiting,/data-final/);
  // 한 번만 납품한 방은 접힌 줄이 없다.
  const once=room(delivered());assert.doesNotMatch(once,/data-gets-old/);assert.match(once,/media\/f1"/);
});

test('핵심 검수 GB3: 사진 상품의 방에서 누르는 「사진 보기」는 걸려 있는 그 사진을 연다(링크로 준 파일이 먼저 있어도)',()=>{
  const link={id:'l1',kind:'final',label:'원본 폴더',createdAt:at,url:'https://example.test/folder',approvedPreviewId:'v1'},first={...picture('v1','1차 사진'),kind:'preview',approvedPreviewId:undefined,approvedAt:at};
  const room=finals=>projectView(state(project({approvedAt:at,answers:{package:'photo',name:'오미톡'}},{stage:'delivered',versions:[first,...finals],closeout:{deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:true,files:[]}})));
  const play=html=>html.match(/<button type="button" class="sx-room-play"[^>]*>/)?.[0];
  assert.equal(play(room([link,picture('p1','완성 사진 1')])),'<button type="button" class="sx-room-play" data-room-go="review" data-version="p1">');
  const many=room([link,picture('p1','완성 사진 1'),picture('p2','완성 사진 2')]);assert.equal(play(many),'<button type="button" class="sx-room-play" data-room-go="review" data-version="p1">');assert.match(many,/완성 사진 2장/);
});

test('핵심 검수 GB4: 「나눈 말」의 「지금 화면」은 지금 보는 파일과 같은 묶음의 줄에만 붙고, 다른 납품의 줄은 「열기」다',()=>{
  const rows=versionId=>Object.fromEntries([...projectView(state(twiceDelivered(),{tab:'review',versionId,journalAll:true})).matchAll(/<li class="sx-j-row[^>]*data-journal-id="v:([a-z]\d)"[^>]*>([\s\S]*?)<\/li>/g)].map(([,id,body])=>[id,/sx-j-here/.test(body)?'지금 화면':/data-journal-go="review" data-version="[^"]+"/.test(body)?'열기':'']));
  const old={f1:'열기',f2:'열기',f3:'열기',f4:'열기'},here={f1:'지금 화면',f2:'지금 화면',f3:'지금 화면',f4:'지금 화면'};
  assert.deepEqual(rows(''),{v1:'열기',...old,v2:'열기',g1:'지금 화면',g2:'지금 화면'});
  // 앞 묶음의 파일 하나를 열어 본 때(다시 검수 카본 A1): 그 파일만 「지금 화면」이고, 판 고르기에 없는 같은 묶음의 다른 파일과 새 최종본은 「열기」로 연다.
  assert.deepEqual(rows('f1'),{v1:'열기',...old,f1:'지금 화면',v2:'열기',g1:'열기',g2:'열기'},'앞 파일을 보는 동안 같은 묶음의 다른 파일과 새 최종본으로 갈 길이 있다');
  assert.deepEqual(rows('f3'),{v1:'열기',...old,f3:'지금 화면',v2:'열기',g1:'열기',g2:'열기'});
  assert.deepEqual(rows('g2'),{v1:'열기',...old,v2:'열기',g1:'지금 화면',g2:'지금 화면'},'지금 묶음은 판 고르기에 함께 서니 그 묶음 전부가 지금 화면');
});

test('핵심 검수 GB7 · GB8: 펼친 추가 서비스는 방이 고른 차례로 서고, 안내가 같은 파일만 모아 그 글을 한 번 쓴다',()=>{
  const order=card=>[...card.split('data-addon-more')[0].matchAll(/data-addon="([^"]+)"/g)].map(hit=>hit[1]),abroad=roomModel(delivered({studio:{request:{...delivered().studio.request,answers:{...delivered().studio.request.answers,targetMarket:['US']}}}}));
  assert.deepEqual(abroad.addonPicks,['sales-tracking','global-localization-pack','detail-boost']);assert.deepEqual(order(addonsCard(abroad)),abroad.addonPicks,'해외로 내보내는 의뢰의 다국어 팩이 둘째 칸에 선다');
  const asked=addonsCard({...abroad,addons:[{id:'r1',addonId:'cs-sticker-pack',name:'스티커',status:'sent',at,trail:[]}]}).split('data-addon-more')[0];assert.deepEqual(order(asked),abroad.addonPicks);assert.ok(asked.indexOf(ADDON_CATALOG.find(item=>item.id==='cs-sticker-pack').name)>asked.lastIndexOf('data-addon="detail-boost"'),'요청한 서비스는 그 뒤에');
  // 본편 두 판은 같은 안내, 썸네일만 다른 안내: 같은 글을 두 번 쓰지 않고 다른 글도 빠지지 않는다.
  const versions=[approved,video('f1','본편','final',{guide:GUIDE,approvedPreviewId:'v1'}),picture('f2','썸네일',{guide:'첫 화면에 쓰세요.'}),video('f3','자막 없는 판','final',{guide:GUIDE,approvedPreviewId:'v1'})],mixed=delivered({versions});
  assert.deepEqual(guideParts(versions.slice(1)).map(({guide,files})=>[guide,files.map(v=>v.id)]),[[GUIDE,['f1','f3']],['',['f2']]]);
  const files=versions.slice(1).map(v=>({id:v.id,label:v.label,guide:v.guide}));
  for(const [name,html] of [['납품 칸',part(projectView(state(mixed,{tab:'review'})),'<section class="sx-gets"','</section>')],['수령 확인 창',dialogContent('delivery-confirm',{deliveryKey:'k1',revision:9,files})]]){assert.equal(count(html,GUIDE),1,name);assert.equal(count(html,'첫 화면에 쓰세요.'),1,name);assert.equal(count(html,'data-deliver-guide'),1,name);}
});

test('핵심 검수 GB9: 최종본이 있으면 단계 이름이 아니라 지금 시안의 최종본이 왔는지로 방의 차례를 정하고, 손님 방과 서버의 판정이 같다',()=>{
  const made={approvedAt:at,rounds:[{round:1,kind:'script',oneLine:'한 문장',scenes:[],sentAt:at,approvedAt:at},{round:2,kind:'images',oneLine:'한 문장',scenes:[],sentAt:at,approvedAt:at}]},fresh=video('v2','3차 시안','preview');
  for(const [name,stage,versions,want] of [
    ['납품','delivered',bundle(),'deliver'],['최종본이 왔는데 단계 이름이 늦은 때','producing',bundle(),'deliver'],
    ['단계 이름은 납품인데 새 시안이 온 때','delivered',[...bundle(),fresh],'review'],['그 시안을 승인한 때','delivered',[...bundle(),{...fresh,approvedAt:at}],'review'],
    ['최종본 기록이 없는 옛 납품','delivered',[],'deliver'],
  ]){const p=project(made,{stage,versions});assert.deepEqual([roomState(p),roomStateOf(p),roomModel(p).state],[want,want,want],name);}
  // 방에 걸리는 그림도 같은 판정이다.
  const stage=html=>part(html,'data-room-stage','class="sx-room-side"');
  assert.match(stage(projectView(state(project(made,{stage:'producing',versions:bundle()})))),/media\/f1/);assert.match(stage(projectView(state(project(made,{stage:'delivered',versions:[...bundle(),fresh]})))),/media\/v2/);

  // 새 시안을 링크로만 주어 방이 그 링크를 걸 때도 같다: 단계 이름이 납품이어도 앞 납품의 본편 영상을 다시 걸지 않는다(views.mjs 방 그림).
  const linked=stage(projectView(state(project(made,{stage:'delivered',versions:[...bundle(),{id:'v2',kind:'preview',label:'3차 시안',createdAt:at,url:'https://example.test/v2'}]}))));
  assert.match(linked,/data-version="v2"/);assert.doesNotMatch(linked,/media\/f1/);
});

test('핵심 검수 GA3: 본편 칸에 그림만 담겼으면 묶음의 다른 영상을, 링크로만 준 본편은 그 그림보다 먼저 본편으로 연다',()=>{
  const still=picture('p1','본편 칸 그림',{requirementId:'video'}),cut=video('c1','15초 편집본','final',{approvedPreviewId:'v1',requirementId:'cutdown'}),link={id:'l1',kind:'final',label:'30초 본편 원본',createdAt:at,url:'https://example.test/main',requirementId:'video',approvedPreviewId:'v1'};
  assert.equal(mainFinal(delivered({versions:[approved,still,cut]})).id,'c1');
  assert.equal(mainFinal(delivered({versions:[approved,still,link,cut]})).id,'l1');
});

test('방에서 본편이나 최신 시안을 열면 그 판을 적어 두지 않는다: 뒤에 새 시안이 오면 단계 줄이 새 시안을 연다',()=>{
  assert.match(read('app.mjs'),/if\(versionId\)s\.versionId=versionId===\(mainFinal\(s\.project\)\|\|latestPreview\(\)\)\?\.id\?'':versionId;/);
  // 적어 둔 판이 없으면 영상 화면은 늘 지금 것(지금 납품의 본편, 없으면 최신 시안)을 연다.
  const shown=p=>projectView(state(p,{tab:'review'})).match(/<video id="review-video"[^>]*data-version="([^"]+)"/)?.[1];
  assert.equal(shown(delivered({stage:'review',closeout:null,versions:[approved]})),'v1');assert.equal(shown(delivered({stage:'review',closeout:null,versions:[approved,video('v2','3차 시안','preview')]})),'v2');assert.equal(shown(twiceDelivered()),'g1');
});

test('납품 메일이 누르라고 하는 단추는 방에 실제로 있는 단추다(한국어와 영어)',async()=>{
  const row={...delivered(),studio:{...delivered().studio,request:{...delivered().studio.request,answers:{...delivered().studio.request.answers,contactName:'김손님',email:'client@example.com'}}}};
  const button=()=>projectView(state(delivered(),{tab:'review'})).match(/data-action="confirm-delivery"><span>([^<]+)<\/span>/)?.[1],next=(moment,loc)=>pulseMailCompose(row,moment,loc,{versionId:'f1'}).body.split('\n').find(line=>/^(?:다음 할 일|Next)/.test(line));
  assert.equal(button(),'파일과 안내 확인했어요');for(const moment of ['final_ready','receipt_nudge'])assert.ok(next(moment,'ko').includes(`「${button()}」`),moment+': '+next(moment,'ko'));
  try{await setLocale('en');const label=button();assert.doesNotMatch(label,/[가-힣]/);for(const moment of ['final_ready','receipt_nudge'])assert.ok(next(moment,'en').includes(`“${label}”`),moment+': '+next(moment,'en'));}finally{await setLocale('ko');}
});
