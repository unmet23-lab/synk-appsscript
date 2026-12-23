// 납품 보너스 꾸러미와 손님 전체 받기의 화면 쪽 약속(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 2-5 · 3절 「화면」 · 4절 · 8절 「화면」).
// ① 손님 납품 칸: 맨 위 전체 받기 줄(요약을 받았고 지금 묶음에 파일이 있을 때만 · 413이면 한 줄 · 체험과 링크만 준 납품은 없음), 꾸러미 칸(상품별 이름 · 복사 단추 · 실습 줄),
//    보관 기한 문장(수령 확인 뒤에도). ② 끝맺음 카드: 꾸러미가 있으면 실습 줄 없음, 보관 날짜. ③ 직원 데스크: 꾸러미 칸(상태 · 찬 정도 · 단추)과 「저희가 올린 그림」에서 빠짐.
// ④ 담당자 할 일 줄의 조건(pulse-bonus.mjs bonusTodo). ⑤ 셸과 파일 목록. 서버 쪽은 pulse-bonus-server.test.mjs와 pulse-delivery-archive-server.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const {roomModel,deskModel,deskBonus,keepDay}=await import('./public/pulse-app/room-view.mjs');
const {projectView}=await import('./public/pulse-app/views.mjs');
const {roomView}=await import('./public/pulse-app/film-views.mjs');
const {deskView}=await import('./public/pulse-app/desk-view.mjs');
const {bonusTodo}=await import('./pulse-bonus.mjs');
const {clientDeliveryIdentity}=await import('./client-closeout.mjs');
const {saveUrl}=await import('./public/pulse-app/api.mjs');
const {shareView}=await import('./public/pulse-app/share-view.mjs');
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');

const at='2026-12-18T03:00:00.000Z';
const A=n=>`aaaaaaaa-0000-4000-8000-${String(n).padStart(12,'0')}`;
const video=(id,label,kind='preview',extra={})=>({id,kind,label,createdAt:at,media:{url:'/pulse/api/media/'+id,mimeType:'video/mp4',fileName:id+'.mp4'},...extra});
const approved=video('v1','1차 시안','preview',{approvedAt:at});
const media=(n,type='image/png',name='')=>({id:A(n),fileName:name||(type==='video/mp4'?'bonus-reel.mp4':`bonus-thumbnail-${n}.png`),mimeType:type,byteSize:64,url:'/pulse/api/studio/media/'+A(n)});
const PLAN={s15:{reel:'required',seconds:6,main:false,thumbnails:3,captions:3,feed:false},s60:{reel:'required',seconds:0,main:true,thumbnails:3,captions:3,feed:false},photo:{reel:'',seconds:0,main:false,thumbnails:3,captions:3,feed:true}};
const customerBonus=(pkg='s15')=>({state:'posted',postedAt:at,plan:PLAN[pkg],reel:PLAN[pkg].reel?media(9,'video/mp4'):null,thumbnails:[media(1),media(2),media(3)],captions:['첫 캡션 <b>','둘째 캡션','셋째 캡션'],hashtags:'#오미톡 #스파클링'});
const closeout=(extra={})=>({deliveryKey:'k1',approvedPreviewId:'v1',canConfirm:true,receipt:null,files:[],keepUntil:'2027-12-18',...extra});
const project=({pkg='s15',bonus=customerBonus(pkg),finals=[video('f1','15초 최종본','final',{guide:'릴스에 그대로 올리세요.',approvedPreviewId:'v1'})],close=closeout(),request={}}={})=>({id:'p1',title:'오미톡',ownerName:'김하늘',stage:'delivered',revision:6,versions:[approved,...finals],messages:[],requestFlow:true,closeout:close,
  studio:{assets:[],scenes:[],comments:[],sceneReviews:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:false,maxItems:20,nextNumber:1},...(bonus?{bonus}:{}),
    request:{status:'confirmed',number:'P-2026-ABCD',submittedAt:at,approvedAt:at,answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:pkg==='photo'?['store']:['shorts'],package:pkg},files:[],asks:[],notes:[],rounds:[{round:1,kind:'images',oneLine:'한 캔',scenes:[],sentAt:at,approvedAt:at}],...request}}});
const state=(p,extra={})=>({mode:'customer',tab:'history',live:{},versionId:'',project:p,...extra});
// 손님 프로젝트 보기에 실려 오는 받기 요약(서버 pulse-studio.mjs customerState, 3회차 설계 검토 B)과 그것을 실은 프로젝트.
const view=(extra={})=>({fingerprint:'f'.repeat(64),counts:{files:5,finals:1},totalBytes:3*1048576,bonus:true,...extra});
const shown=(p,sum=view())=>({...p,deliveryArchive:sum});
const gets=html=>html.match(/<section class="sx-gets"[\s\S]*?<\/section>/)?.[0]||'';

test('보관 기한 날짜는 해까지 쓰고, 방 모델은 날짜와 꾸러미가 섰는지를 싣는다',()=>{
  assert.equal(keepDay('2027-12-18'),'2027년 12월 18일');assert.equal(keepDay(''),'');assert.equal(keepDay('2027-13-01'),'');assert.equal(keepDay('어제'),'');
  for(const bad of ['2027-02-29','2027-12-00','2027-04-31','0099-01-01'])assert.equal(keepDay(bad),'',bad+'(달력에 없는 날 — 구현 검수 GB4)');assert.equal(keepDay('2028-02-29'),'2028년 2월 29일');
  const m=roomModel(project());assert.equal(m.keepDay,'2027년 12월 18일');assert.equal(m.bonus,true);
  const none=roomModel(project({bonus:null,close:closeout({keepUntil:undefined})}));assert.equal(none.keepDay,'');assert.equal(none.bonus,false);
});

test('손님 납품 칸: 꾸러미 칸 — 상품별 이름, 손님 파일 이름으로 받기, 캡션마다 복사, 실습 줄, 칸은 파일 목록 아래 · 묻기 줄 위',()=>{
  const html=gets(projectView(state(project())));
  // 꾸러미 칸만 잘라 낸다 — 실습 줄 다음의 닫는 div까지(4회차 Fable CB2: 대체값으로 칸 밖 글까지 보지 않게).
  const block=html.match(/<div class="sx-bonus"[\s\S]*?<p class="sx-small sx-bonus-practice">[\s\S]*?<\/p>\s*<\/div>/)?.[0];
  assert.ok(block,'꾸러미 칸을 잘라 낸다');assert.doesNotMatch(block,/sx-deliver-links|sx-deliver-foot/,'칸 밖 글은 섞이지 않는다');
  assert.match(block,/<b>보너스 꾸러미<\/b><span class="sx-small">받자마자 올리실 수 있게 함께 드려요<\/span>/);
  assert.match(block,/<b>첫 3초를 바꾼 6초 릴스<\/b>[\s\S]*?download="bonus-reel\.mp4"/);
  assert.match(block,/>썸네일 3장<\/p>/);assert.match(block,/>캡션 3개<\/p>/);assert.equal((block.match(/download="bonus-thumbnail-\d\.png"/g)||[]).length,3);
  assert.equal((block.match(/data-room-do="bonus-copy"/g)||[]).length,3);assert.match(block,/data-index="0"[\s\S]*data-index="2"/);
  assert.match(block,/첫 캡션 &lt;b&gt;<span class="sx-bonus-tags">#오미톡 #스파클링<\/span>/,'캡션은 이스케이프하고 해시태그를 함께 보인다');
  assert.match(block,/href="https:\/\/synk\.im\/shift\/ai-one-task\/\?role=shop&task=adCopy" target="_blank" rel="noopener noreferrer">무료 1분 광고 문구 실습 열기/);
  assert.ok(html.indexOf('sx-deliver-foot')<html.indexOf('class="sx-bonus"')&&html.indexOf('class="sx-bonus"')<html.indexOf('sx-deliver-links'),'파일 목록 · 보관 문장 → 꾸러미 → 묻기 줄');
  // 60초는 본편 도입부, 사진은 짧은 판 없이 피드 사진.
  assert.match(gets(projectView(state(project({pkg:'s60'})))),/<b>첫 3초를 바꾼 본편<\/b>/);
  const photo=gets(projectView(state(project({pkg:'photo'})))).split('class="sx-bonus"')[1]||'';assert.ok(photo,'사진 상품 꾸러미 칸');
  assert.match(photo,/>피드용 4:5 사진 3장<\/p>/);assert.doesNotMatch(photo,/bonus-reel|릴스|짧은 판/);assert.match(photo,/sx-bonus-thumbs is-feed/);
  // 꾸러미가 없으면 칸이 없고, 체험 화면에는 그리지 않는다.
  assert.doesNotMatch(gets(projectView(state(project({bonus:null})))),/sx-bonus/);
  // 체험: 납품 칸이 그려지지 않아도 통과하지 않게 그린 화면 전체에서 본다(4회차 Fable CB1).
  const demoHtml=projectView(state(project(),{demo:true,demoGuide:{title:'',description:'',tab:'review'}}));assert.ok(demoHtml.length>200,'체험 화면을 그린다');
  assert.doesNotMatch(demoHtml,/sx-bonus/);
});

test('손님 납품 칸: 보관 기한 문장은 날짜가 있으면 수령 확인 뒤에도 서고, 없으면 지금 문장(수령 확인 뒤 빠짐)',()=>{
  const keep=/이 파일은 2027년 12월 18일까지 보관해요\. 그 뒤에는 정리될 수 있으니 받아서 따로 저장해 두세요\. 다른 형식이나 길이가 필요하면/;
  assert.match(gets(projectView(state(project()))),keep);
  assert.match(gets(projectView(state(project({close:closeout({canConfirm:false,receipt:{confirmedAt:at}})})))),keep,'수령 확인 뒤에도');
  const plain=gets(projectView(state(project({close:closeout({keepUntil:undefined})}))));
  assert.match(plain,/파일은 이 방이 열려 있는 동안 다시 받으실 수 있어요\./);assert.doesNotMatch(plain,/까지 보관해요/);
  assert.doesNotMatch(gets(projectView(state(project({close:closeout({keepUntil:undefined,canConfirm:false,receipt:{confirmedAt:at}})})))),/이 방이 열려 있는 동안|까지 보관해요/);
});

test('손님 납품 칸: 전체 받기 줄 — 프로젝트 보기에 요약이 실리고 지금 묶음에 파일이 있을 때만, 413이면 한 줄, 체험 · 링크만 준 납품에는 없음',()=>{
  const p=project(),fp='f'.repeat(64);
  assert.doesNotMatch(gets(projectView(state(p))),/data-room-do="delivery-archive"/,'요약이 실리지 않은 보기에는 그리지 않는다');
  const html=gets(projectView(state(shown(p))));
  // 단추에는 그려질 때의 지문을, 줄에는 묶음 열쇠를 싣는다 — 누를 때 그려진 값으로 보낸다(app.mjs downloadDeliveryArchive).
  assert.match(html,new RegExp(`<p class="sx-get-all" data-get-all="k1"><button type="button" class="sx-go" data-room-do="delivery-archive" data-fingerprint="${fp}"><span>전체 받기</span></button><span class="sx-small">파일 5개 · 3\\.0 MB · ZIP · 보너스 포함</span></p>`));
  assert.ok(html.indexOf('data-get-all')<html.indexOf('15초 최종본'),'파일 목록 위');
  assert.doesNotMatch(html,/data-room-do="delivery-archive"[^>]*\sdata-get[\s>=]/,'단추 자체에는 받음 표시(data-get)를 걸지 않는다 — 받기가 시작된 뒤 app.mjs가 단다');
  assert.match(gets(projectView(state(shown(p),{deliveryArchive:{projectId:p.id,deliveryKey:'k1',busy:true}}))),/disabled aria-busy="true"><span>묶는 중이에요/);
  assert.doesNotMatch(gets(projectView(state(shown(p),{deliveryArchive:{projectId:'p2',deliveryKey:'k1',busy:true}}))),/aria-busy/,'다른 방의 받는 중 표시는 쓰지 않는다');
  assert.match(gets(projectView(state(shown(p,view({bonus:false,totalBytes:2048,counts:{files:1,finals:1}}))))),/파일 1개 · 2 KB · ZIP<\/span>/);
  assert.match(gets(projectView(state(shown(p,{many:true})))),/<p class="sx-small sx-get-all-note" data-get-all-note>파일이 많아 하나씩 받아 주세요\.<\/p>/);
  for(const sum of [view({fingerprint:'xyz'}),view({counts:{files:4,finals:0}}),{}])assert.doesNotMatch(gets(projectView(state(shown(p,sum)))),/data-get-all/);
  assert.doesNotMatch(gets(projectView(state(shown({...p,closeout:{...p.closeout,deliveryKey:undefined}})))),/data-get-all/,'묶음 열쇠가 없으면');
  const demoRoom=projectView(state(shown(p),{demo:true,demoGuide:{title:'',description:'',tab:'review'}}));assert.ok(demoRoom.length>200,'체험 화면을 그린다');
  assert.doesNotMatch(demoRoom,/data-get-all/,'체험(그린 화면 전체 — 4회차 Fable CB1)');
  // 링크로만 준 납품: 요약이 최종 파일을 세어 와도(있을 수 없지만) 지금 묶음에 파일 주소가 없으면 그리지 않는다 — 실제로 그려 본다(2회차 Fable CB2).
  const {media,...linkFinal}=video('f1','15초 최종본','final',{guide:'릴스에 그대로 올리세요.',approvedPreviewId:'v1',url:'https://example.test/final'});
  const linkOnly=project({finals:[linkFinal]}),linkHtml=gets(projectView(state(shown(linkOnly))));
  assert.match(linkHtml,/<a class="sx-go" href="https:\/\/example\.test\/final" target="_blank" rel="noopener noreferrer" data-get><span>자료 열기<\/span><\/a>/,'링크만 준 납품도 납품 칸과 자료 링크는 그린다(3회차 아스트라)');
  assert.doesNotMatch(linkHtml,/data-get-all/,'링크만 준 납품');
});

// 12-23 카카오톡 같은 앱 안 브라우저: 링크의 download 표시를 따르지 않아 파일을 받는 대신 그 자리에서 재생했다. 받기 주소에만 첨부 표시를 붙이고, 되지 않는 묶음 단추 자리에는 되는 길을 말한다.
test('앱 안 브라우저: 받기 링크에만 첨부 표시를 붙이고 묶음 단추 자리에 되는 길을 말한다 — 다른 브라우저와 PC 앱의 주소는 그대로다',()=>{
  const p=project(),inApp={embedded:true},links=html=>[...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*\sdownload="/g)].map(hit=>hit[1]);
  const html=gets(projectView(state(shown(p),inApp))),plain=gets(projectView(state(shown(p))));
  assert.equal(links(html).length,5,'본편 하나, 짧은 판 하나, 썸네일 셋');for(const href of links(html))assert.match(href,/^http:\/\/localhost\/pulse\/api\/(?:studio\/)?media\/[\w-]+\?download=1$/);
  assert.deepEqual(links(plain),links(html).map(href=>href.replace('?download=1','')),'이미 나간 PC 앱은 물음 꼬리가 붙은 파일 주소를 내려받지 않는다');
  for(const [,src] of html.matchAll(/<(?:img|video)[^>]*\ssrc="([^"]+)"/g))assert.doesNotMatch(src,/download=1/,'화면에 띄우는 주소는 그대로');
  assert.doesNotMatch(html,/data-room-do="delivery-archive"/);assert.match(html,/<p class="sx-small sx-get-all-note" data-get-all-note>[^<]*ZIP[^<]*받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어[^<]*<\/p>/);assert.doesNotMatch(plain,/data-get-all-note/);
  // 받을 파일이 하나뿐이거나 묶음 요약이 없으면 묶음 이야기는 빼고, 파일이 안 받아질 때의 다른 길만 말한다(앱마다 실제 휴대폰으로 확인하지 못했다, 최종 검수). 받을 파일이 없는 링크 납품과 다른 브라우저에는 없다.
  const hint='앱 안에서 파일을 받기 어려울 때는 받으신 링크를 Safari나 Chrome, 컴퓨터에서 열어 주세요.',note=page=>page.match(/data-get-all-note>([^<]*)</)?.[1];
  for(const sum of [view({bonus:false,counts:{files:1,finals:1}}),view({fingerprint:'xyz'}),null]){const one=gets(projectView(state(shown(p,sum),inApp)));assert.equal(note(one),hint);assert.doesNotMatch(one,/ZIP|data-room-do="delivery-archive"/);assert.equal(note(gets(projectView(state(shown(p,sum))))),undefined);}
  assert.equal(note(gets(projectView(state(shown(p,{many:true}),inApp)))),`파일이 많아 하나씩 받아 주세요. ${hint}`);
  const {media:_file,...linkFinal}=video('f1','15초 최종본','final',{approvedPreviewId:'v1',url:'https://example.test/final'});assert.equal(note(gets(projectView(state(shown(project({finals:[linkFinal]})),inApp)))),undefined);
  // 의뢰서 없이 연 옛 프로젝트의 시안 받기와 최종 파일, 공유 화면도 같은 규칙이다.
  const old=project({bonus:null});old.requestFlow=false;delete old.studio.request;const review={...old,stage:'review',closeout:null,versions:[video('v1','1차 시안')]};
  assert.match(projectView(state(old,inApp)),/media\/f1\?download=1" download="/);assert.match(projectView(state(old)),/media\/f1" download="/);
  assert.match(projectView(state(review,{tab:'review',...inApp})),/media\/v1\?download=1" download="/);assert.match(projectView(state(review,{tab:'review'})),/media\/v1" download="/);
  const shared=extra=>shareView({status:'ready',data:{project:{title:'오미톡',finals:[{id:'f1',label:'본편',mediaUrl:'/pulse/api/shared/media/p1/f1',mimeType:'video/mp4',fileName:'오미톡_본편.mp4'}]}},...extra});
  assert.match(shared(inApp),/shared\/media\/p1\/f1\?download=1" download="/);assert.match(shared(inApp),/<video[^>]*src="[^"]*\/f1"/);assert.match(shared({}),/shared\/media\/p1\/f1" download="/);
  assert.equal(note(shared(inApp)),hint,'공유 화면에도 다른 길을 말한다');assert.equal(note(shared({})),undefined);assert.equal(note(shareView({status:'ready',data:{project:{title:'오미톡',finals:[{id:'f1',label:'본편',externalUrl:'https://example.test/final'}]}},...inApp})),undefined,'링크만 있는 공유');
  // 이 서비스가 내는 파일이 아닌 주소(예시의 정적 파일, 공개 미디어)는 건드리지 않는다.
  for(const href of ['','http://localhost/pulse-app/assets/a.mp4','https://cdn.synk.im/a.mp4','http://localhost/pulse/api/media/f1?v=2'])assert.equal(saveUrl(href,true),href);
});

// 12-19 리허설: 꾸러미를 올려도 방 첫 화면에 한 글자도 없어 손님이 납품 화면을 끝까지 내려야 알았다.
test('방 첫 화면: 올라온 꾸러미가 있으면 실제로 든 것만 한 줄로 알리고, 초안 · 거둔 꾸러미는 알리지 않는다',()=>{
  const room=(p,options={})=>roomView(roomModel(p),{bar:false,...options}),card=html=>html.match(/<section class="sx-bonus-card"[\s\S]*?<\/section>/)?.[0]||'',inside=html=>card(html).match(/<p class="sx-small">([^<]*)<\/p>/)?.[1];
  const first=room(project());assert.match(card(first),/보너스 꾸러미도 도착했어요[\s\S]*data-room-do="bonus"><span>꾸러미 보기<\/span>/);
  assert.equal(inside(first),'첫 3초를 바꾼 6초 릴스, 썸네일 3장, 캡션 3개');
  if(first.includes('data-addons'))assert.ok(first.indexOf('sx-bonus-card')<first.indexOf('data-addons'),'추가 서비스 권유보다 앞');
  const received=closeout({canConfirm:false,receipt:{confirmedAt:at}});assert.ok(card(room(project({close:received}))),'완성본을 받은 뒤에도');
  assert.equal(inside(room(project({pkg:'s60'}))),'첫 3초를 바꾼 본편, 썸네일 3장, 캡션 3개');
  assert.equal(inside(room(project({pkg:'photo'}))),'피드용 4:5 사진 3장, 캡션 3개');
  // 기업은 짧은 판이 없을 수 있고, 정리된 그림은 세지 않는다.
  assert.equal(inside(room(project({bonus:{...customerBonus(),reel:null,thumbnails:[media(1),{id:A(2)},null]}}))),'썸네일 1장, 캡션 3개');
  // 납품 화면의 꾸러미 칸도 첫 화면과 같은 수를 말한다.
  const partly=gets(projectView(state(project({bonus:{...customerBonus(),reel:null,thumbnails:[media(1),{id:A(2)},null]}}))));assert.match(partly,/>썸네일 1장<\/p>/);assert.equal((partly.match(/download="bonus-thumbnail-/g)||[]).length,1);
  for(const bonus of [null,{...customerBonus(),state:'draft'},{...customerBonus(),state:'withdrawn'},{...customerBonus(),reel:null,thumbnails:[],captions:['']}])assert.equal(card(room(project({bonus}))),'',bonus?.state||'없음');
  const app=read('./public/pulse-app/app.mjs');assert.match(app,/what==='bonus'\)\{goRoom\('review'\);const box=main\.querySelector\('\[data-bonus\]'\)/);
});

test('끝맺음 카드: 꾸러미가 선 방은 실습 줄을 그리지 않고, 마지막 줄은 보관 날짜를 쓴다',()=>{
  const done=p=>roomView(roomModel(p),{bar:false});
  const received=closeout({canConfirm:false,receipt:{confirmedAt:at}});
  const withBonus=done(project({close:received}));
  assert.match(withBonus,/class="sx-done"/,'끝맺음 카드가 선다');
  assert.doesNotMatch(withBonus,/data-done-practice/);
  assert.match(withBonus,/<p class="sx-small" data-done-keep>받으신 파일은 2027년 12월 18일까지 이 방에 보관해요\. 따로 저장해 두시면 언제든 쓰실 수 있어요\.<\/p>/);
  const plain=done(project({bonus:null,close:closeout({canConfirm:false,receipt:{confirmedAt:at},keepUntil:undefined})}));
  assert.match(plain,/data-done-practice/);assert.match(plain,/받으신 파일은 언제든 꺼내 쓰실 수 있도록 따로 보관해 주세요\./);
});

test('직원 데스크 꾸러미 칸: 서버가 칸을 실었을 때만, 상태 · 찬 정도 · 단추(채우기 · 올리기 · 거두기), 꾸러미 파일은 「저희가 올린 그림」에 섞지 않음',()=>{
  const staffMedia=(n,type='image/png')=>({...media(n,type,`직원 원본 ${n}`),url:`/api/client-projects/p1/studio/media/${A(n)}`,purpose:'bonus'});
  const staffBonus=(extra={})=>({state:'draft',plan:PLAN.s15,reel:staffMedia(9,'video/mp4'),thumbnails:[staffMedia(1),staffMedia(2),staffMedia(3)],captions:['하나','둘','셋'],hashtags:'#a',missing:[],used:4,delivered:true,revision:2,updatedAt:at,...extra});
  const desk=bonus=>{const p=project({bonus});p.studio.assets=[{...staffMedia(1),author:'staff'},{id:A(7),fileName:'직원 그림.png',mimeType:'image/png',url:'/api/client-projects/p1/studio/media/'+A(7),author:'staff'}];const model=deskModel(p);return {model,html:deskView({...model,queue:[],canEdit:true},{bar:false}).match(/<section class="desk-bonus"[\s\S]*?<\/section>/)?.[0]||''};};
  const ready=desk(staffBonus());
  assert.deepEqual(ready.model.staffFiles.map(file=>file.label),['직원 그림.png'],'꾸러미 전용 파일은 「저희가 올린 그림」에서 빠진다');
  {const p=project({bonus:staffBonus()});p.studio.assets=[{...staffMedia(9,'video/mp4'),author:'staff'},{id:A(8),fileName:'최종 마스터.mp4',mimeType:'video/mp4',url:'/api/client-projects/p1/studio/media/'+A(8),author:'staff'}];assert.deepEqual(deskModel(p).attachments.map(file=>file.label),['최종 마스터.mp4'],'꾸러미 짧은 판은 「내려받는 자료」에도 섞지 않는다');}
  assert.match(ready.html,/초안 · 손님에게 안 보여요/);assert.match(ready.html,/짧은 판 있음 · 썸네일 3\/3 · 캡션 3\/3 · 해시태그 있음/);
  assert.match(ready.html,/data-action="desk-bonus-edit"[\s\S]*data-action="desk-bonus-post"/);assert.doesNotMatch(ready.html,/desk-bonus-withdraw/);
  const early=desk(staffBonus({delivered:false})).html;assert.doesNotMatch(early,/desk-bonus-post/);assert.match(early,/납품 파일을 손님에게 올린 뒤에 꾸러미를 올릴 수 있어요/);
  const partial=desk(staffBonus({captions:['하나'],missing:['captions']})).html;assert.doesNotMatch(partial,/desk-bonus-post/);assert.match(partial,/캡션 1\/3/);assert.match(partial,/빈 칸을 채우면/);
  const none=desk({state:'none',plan:PLAN.s15,reel:null,thumbnails:[],captions:[],hashtags:'',missing:['reel','thumbnails','captions','hashtags'],used:0,delivered:true}).html;
  assert.match(none,/아직 없음/);assert.match(none,/짧은 판 없음 · 썸네일 0\/3 · 캡션 0\/3 · 해시태그 없음/);assert.match(none,/desk-bonus-edit/);assert.doesNotMatch(none,/desk-bonus-post|desk-bonus-withdraw/);
  const posted=desk(staffBonus({state:'posted',postedAt:at})).html;assert.match(posted,/손님에게 올림 · /);assert.match(posted,/desk-bonus-withdraw/);assert.doesNotMatch(posted,/desk-bonus-edit|desk-bonus-post/);
  const stale=desk(staffBonus({state:'posted',postedAt:at,stale:true})).html;assert.match(stale,/납품이 바뀌어 지금은 손님에게 안 보여요/);assert.match(stale,/거둔 뒤 새 납품에 맞게 고쳐 다시 올려 주세요/);
  const photo=desk({...staffBonus({plan:PLAN.photo,reel:null})}).html;assert.match(photo,/피드 사진 3\/3/);assert.doesNotMatch(photo,/짧은 판/);
  assert.equal(deskModel(project({bonus:null})).bonus,null);assert.doesNotMatch(deskView({...deskModel(project({bonus:null})),queue:[],canEdit:true},{bar:false}),/desk-bonus/,'칸이 없는 서버 · 상품');
  assert.equal(deskBonus({state:'이상한 값'}),null);
  const viewOnly=deskView({...desk(staffBonus()).model,queue:[],canEdit:false},{bar:false}).match(/<section class="desk-bonus"[\s\S]*?<\/section>/)[0];assert.doesNotMatch(viewOnly,/data-action/,'보기 전용');
});

test('담당자 할 일 「보너스 꾸러미 채우기」: 꾸러미가 있는 상품 · 지금 납품 묶음 · 보관 · 마감 전 · 없거나 초안이거나 묶음이 바뀐 채 올라간 꾸러미일 때만',()=>{
  const row=(bonus,extra={})=>({...project({bonus:null}),...extra,studio:{...project({bonus:null}).studio,...(bonus?{bonus}:{}),...(extra.studio||{})}});
  const key=clientDeliveryIdentity(row(null)).deliveryKey;assert.ok(key);
  assert.equal(bonusTodo(row(null)).state,'none');
  assert.equal(bonusTodo(row({state:'draft',revision:1,updatedAt:at,thumbnails:[],captions:[]})).state,'draft');
  assert.equal(bonusTodo(row({state:'posted',revision:1,postedAt:at,postedFor:'0'.repeat(64),thumbnails:[],captions:[]})).state,'stale');
  assert.equal(bonusTodo(row({state:'posted',revision:1,postedAt:at,postedFor:key,thumbnails:[],captions:[]})),null,'지금 묶음에 올렸으면 없음');
  assert.equal(bonusTodo(row({state:'withdrawn',revision:1,thumbnails:[],captions:[]})),null,'일부러 거둔 꾸러미');
  assert.equal(bonusTodo(row({state:'withdrawn',revision:1,postedAt:at,postedFor:key,thumbnails:[],captions:[]})),null,'지금 묶음에서 일부러 거둔 꾸러미');
  // 묶음이 바뀌어 거둔 꾸러미는 고치기 전까지 할 일이 남는다(구현 검수 CB1).
  assert.equal(bonusTodo(row({state:'withdrawn',revision:1,postedAt:at,postedFor:'0'.repeat(64),thumbnails:[],captions:[]})).state,'redo');
  // 할 일 안내는 상품 칸대로 말한다(GA6): 사진은 피드 사진, 기업은 짧은 판을 넣을 때만.
  const pkg=name=>{const value=row(null);value.studio={...value.studio,request:{...value.studio.request,answers:{...value.studio.request.answers,package:name}}};return value;};
  assert.deepEqual(bonusTodo(pkg('photo')).plan,{reel:'',feed:true});assert.deepEqual(bonusTodo(pkg('corp')).plan,{reel:'optional',feed:false});assert.deepEqual(bonusTodo(row(null)).plan,{reel:'required',feed:false});
  const workflow=read('./client-workflow.mjs');
  assert.match(workflow,/\$\{bonus\.plan\.reel==='required'\?'짧은 판, ':''\}캡션 세 안과 해시태그, \$\{bonus\.plan\.feed\?'피드 사진':'썸네일'\} 세 장을 채워 납품 파일 옆에 올려 주세요\.\$\{bonus\.plan\.reel==='optional'\?' 짧은 판은 넣을 때만 붙여요\.':''\}/);
  assert.match(workflow,/bonus\.state==='redo'\?'납품 파일이 바뀌어 거둔 꾸러미예요\. 새 납품에 맞게 고쳐 다시 올려 주세요\.'/);
  assert.equal(bonusTodo(row(null,{stage:'archived'})),null,'보관한 방');
  assert.equal(bonusTodo(row(null,{closeout:{status:'closed'}})),null,'마감한 방');
  assert.equal(bonusTodo(row(null,{versions:[approved]})),null,'납품 전');
  const old={...row(null)};old.studio={...old.studio};delete old.studio.request;assert.equal(bonusTodo(old),null,'구성 없는 옛 방');
  assert.match(read('./client-workflow.mjs'),/kind:'client_bonus',group:'next'[\s\S]*?appHref:pulseStaffHref\(row\.id,'desk'\)/);
});

test('셸 · 파일 목록: 꾸러미 칸 표가 손님 앱 셸과 정적 허용 목록에 있고, 화면은 그 표를 함께 쓴다',()=>{
  const sw=read('./public/pulse-app/sw.js');
  assert.match(sw,/const CACHE = 'synk-pulse-shell-v110-photo-ready-20261223';/);assert.match(sw,/FILES\.push\(BASE\+'bonus-plan\.mjs'\);/);
  assert.match(read('./server.mjs'),/'entry-code\.mjs','bonus-plan\.mjs','staff-admin-view\.mjs'/);
  assert.match(read('./public/pulse-app/views.mjs'),/import \{BONUS_PRACTICE_URL\} from '\.\/bonus-plan\.mjs';/);
  const app=read('./public/pulse-app/app.mjs');
  assert.match(app,/if\(what==='delivery-archive'\)\{downloadDeliveryArchive\(\{fingerprint:roomBtn\.dataset\.fingerprint\|\|'',deliveryKey:roomBtn\.closest\('\[data-get-all\]'\)\?\.dataset\.getAll\|\|''\}\);return;\}/);
  assert.match(app,/form\.action='\/pulse\/api\/delivery-archive'/);assert.match(app,/markGot\(a\.deliveryKey\)/);
  assert.match(app,/if\(result\.status===409\|\|result\.status===413\)refreshAfterArchive\(projectId\);/);assert.doesNotMatch(app,/void loadProject\(projectId\)/,'409 뒤 다시 받기는 실시간 갱신 길로(4회차 GA2 · GA3)');
  assert.doesNotMatch(app,/,2500\);/,'받기 시작을 시간으로 어림하지 않는다(구현 검수 GA1)');
  // 요약은 따로 받지 않는다 — 손님 프로젝트 보기에 같은 순간으로 실려 온다(3회차 설계 검토 B).
  assert.doesNotMatch(app,/request\('\/pulse\/api\/delivery-archive'\)|(?<!down)loadDeliveryArchive\(|archiveKey/);
  // 꾸러미 칸 저장은 업로드 다시 쓰기(bonusUpload, 아래 실행 시험)를 거친다.
  assert.match(app,/const up=bonusUpload;/);
  assert.match(app,/uploadStaffMedia\(file,\{purpose:'bonus'\}\)/);assert.match(app,/studioAction\('bonus_post'\)/);assert.match(app,/studioAction\('bonus_withdraw'\)/);
  assert.match(read('./public/pulse-app/film-review.mjs'),/GOT\.has\('archive:'\+row\.dataset\.getAll\)/);
});

// 전체 받기 화면 흐름(12-18 구현 검수 GA1 · GA4 · CA1): app.mjs의 downloadDeliveryArchive 원문을 가짜 문서 · 시계 · 쿠키에서 그대로 돌린다.
test('전체 받기: 서버의 받기 표 쿠키가 올 때만 수령 표시 · 알림, 늦은 오류는 표시 없이 알리고, 방을 옮긴 뒤의 결과는 지금 방에 걸지 않는다, 상한이 지나면 조용히 푼다',async()=>{
  const vm=await import('node:vm'),app=read('./public/pulse-app/app.mjs');
  // 기다림 상한은 앱의 실제 상수를 읽어 쓴다(2회차 아스트라) — 150초에서 바뀌면 이 시험이 먼저 알린다.
  const WAIT=Number(app.match(/const DELIVERY_ARCHIVE_WAIT_MS=(\d+);/)[1]);assert.equal(WAIT,150000);
  const start=app.indexOf('function downloadDeliveryArchive('),end=/\n\}\r?\n/g;end.lastIndex=start;const source=app.slice(start,end.exec(app).index+2);
  function harness(){
    const calls={markGot:[],notice:[],expired:0,reload:0,render:0},intervals=new Map(),cookies=new Map(),nodes=[];let clock=1000,nextId=1,hidden=false;
    const node=tag=>{const value={tag,listeners:{},children:[],dataset:{},contentDocument:null,setAttribute(){},addEventListener(type,fn){this.listeners[type]=fn;},remove(){this.removed=true;},append(child){this.children.push(child);},submit(){this.submitted=true;}};nodes.push(value);return value;};
    const document={get cookie(){return [...cookies].map(([k,v])=>k+'='+v).join('; ');},set cookie(line){const [pair,...rest]=line.split(';'),[k,v]=pair.split('=');if(/max-age=0/i.test(rest.join(';')))cookies.delete(k.trim());else cookies.set(k.trim(),v);},createElement:node,body:{append(){}}};
    const s={project:{id:'p1',closeout:{deliveryKey:'dk'},deliveryArchive:{fingerprint:'f'.repeat(64),counts:{files:1,finals:1},totalBytes:1,bonus:false}},deliveryArchive:null,mode:'customer',csrf:'c'};
    const ctx=vm.createContext({s,document,crypto:globalThis.crypto,DELIVERY_ARCHIVE_WAIT_MS:WAIT,Date:{now:()=>clock},
      setInterval:fn=>{const id=nextId++;intervals.set(id,fn);return id;},clearInterval:id=>intervals.delete(id),setTimeout:()=>0,
      render(){calls.render+=1;},canApplyRemote:()=>!hidden,connectionExpired(){calls.expired+=1;},notice(text){calls.notice.push(text);},errorText:text=>text,t:text=>text,
      refreshAfterArchive(id){calls.reload+=1;calls.reloaded=id;},markGot(key){calls.markGot.push(key);}});
    // press: 화면이 누른 단추처럼 그려진 지문 · 묶음 열쇠로 부른다(4회차 GA4 — 받기 함수는 다른 값으로 채우지 않는다).
    vm.runInContext("var epoch=0,busy=false,loading=false,demo=false,filmDemo=false,archiveRedraw=false;\nfunction press(){return downloadDeliveryArchive({fingerprint:s.project.deliveryArchive?.fingerprint||'',deliveryKey:s.project.closeout?.deliveryKey||''});}\n"+source,ctx);
    const frame=()=>nodes.find(item=>item.tag==='iframe'),form=()=>nodes.find(item=>item.tag==='form');
    const fields=()=>Object.fromEntries(form().children.map(input=>[input.name,input.value]));
    return {ctx,s,hide:value=>{hidden=value;},redraw:()=>vm.runInContext('archiveRedraw',ctx),get a(){return s.deliveryArchive??{};},forms:()=>nodes.filter(item=>item.tag==='form'),calls,cookies,frame,form,fields,tick:()=>{for(const fn of [...intervals.values()])fn();},advance:ms=>{clock+=ms;},intervals,
      fail:(error,status)=>{frame().contentDocument={URL:'http://localhost/pulse/api/delivery-archive',body:{textContent:JSON.stringify({error,status})}};frame().listeners.load();},
      page:doc=>{frame().contentDocument=doc;frame().listeners.load();}};
  }
  // ① 쿠키가 오기 전에는 몇 초가 지나도 표시하지 않고, 받기 표 쿠키가 오면 한 번만 표시 · 알림을 단다.
  let h=harness();vm.runInContext('press()',h.ctx);
  assert.equal(h.a.busy,true);assert.equal(h.form().submitted,true);
  const sent=h.fields();assert.deepEqual(Object.keys(sent).sort(),['csrf','fingerprint','ticket']);assert.match(sent.ticket,/^[a-f0-9]{32}$/);
  h.advance(5000);h.tick();assert.deepEqual(h.calls.markGot,[]);assert.equal(h.a.busy,true,'2.5초가 지나도 성공으로 치지 않는다');
  h.cookies.set('pulse_archive_'+sent.ticket,'1');h.tick();
  assert.deepEqual(h.calls.markGot,['dk']);assert.deepEqual(h.calls.notice,['내려받기를 시작했어요. 브라우저 다운로드 목록에서 확인해 주세요.']);assert.equal(h.a.busy,false);
  assert.equal(h.cookies.has('pulse_archive_'+sent.ticket),false,'본 쿠키는 지운다');assert.equal(h.intervals.size,0);
  // ② 몇 초 뒤에 온 오류: 표시 없이 오류만 알리고 프로젝트(같은 순간의 요약이 실린)를 다시 받는다. 그 뒤 쿠키가 와도(있을 수 없지만) 다시 표시하지 않는다.
  h=harness();vm.runInContext('press()',h.ctx);h.advance(8000);h.tick();
  h.fail('받는 사이 파일이 바뀌었어요. 다시 눌러 주세요.',409);
  assert.deepEqual(h.calls.markGot,[]);assert.deepEqual(h.calls.notice,['받는 사이 파일이 바뀌었어요. 다시 눌러 주세요.']);assert.equal(h.calls.reload,1);assert.equal(h.calls.reloaded,'p1');assert.equal(h.a.busy,false);
  h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();assert.deepEqual(h.calls.markGot,[]);
  // ③ 다른 방으로 옮긴 뒤(epoch · 프로젝트가 바뀜): 늦은 401 · 오류는 지금 방의 연결을 끊거나 알리지 않는다.
  h=harness();vm.runInContext('press()',h.ctx);vm.runInContext('epoch++',h.ctx);h.s.project={id:'p2'};h.s.deliveryArchive=null;
  h.fail('고객 화면을 다시 열어 주세요.',401);assert.equal(h.calls.expired,0);assert.deepEqual(h.calls.notice,[]);assert.equal(h.calls.reload,0);
  //    옮긴 뒤 받기가 시작되면 수령 표시는 그 묶음 열쇠에만 달고(방과 무관), 알림은 지금 방에 띄우지 않는다.
  h=harness();vm.runInContext('press()',h.ctx);vm.runInContext('epoch++',h.ctx);h.s.project={id:'p2'};
  h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();assert.deepEqual(h.calls.markGot,['dk']);assert.deepEqual(h.calls.notice,[]);
  //    같은 방에서 401이면 연결을 다시 열게 한다.
  h=harness();vm.runInContext('press()',h.ctx);h.fail('고객 화면을 다시 열어 주세요.',401);assert.equal(h.calls.expired,1);
  // ⑤ 처음 빈 쪽의 load는 넘기고, JSON이 아닌 쪽(중간 서버 오류)이나 읽을 수 없는 쪽(연결 끊김)은 표시 없이 연결 안내(카본 A1).
  h=harness();vm.runInContext('press()',h.ctx);h.page({URL:'about:blank',body:{textContent:''}});assert.equal(h.a.busy,true);assert.deepEqual(h.calls.notice,[]);
  h.page({URL:'http://localhost/pulse/api/delivery-archive',body:{textContent:'<html>502 Bad Gateway</html>'}});
  assert.deepEqual(h.calls.notice,['인터넷 연결을 확인한 뒤 다시 불러와 주세요.']);assert.deepEqual(h.calls.markGot,[]);assert.equal(h.a.busy,false);
  h=harness();vm.runInContext('press()',h.ctx);h.page(null);assert.deepEqual(h.calls.notice,['인터넷 연결을 확인한 뒤 다시 불러와 주세요.']);assert.deepEqual(h.calls.markGot,[]);
  //    받기가 시작된 뒤(표 쿠키가 있음) 오는 load는 실패로 보지 않는다.
  h=harness();vm.runInContext('press()',h.ctx);h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.page(null);assert.deepEqual(h.calls.notice,[]);h.tick();assert.deepEqual(h.calls.markGot,['dk']);
  // ④ 상한(150초) 직전까지는 기다리고, 지나도 신호가 없으면 표시 없이 단추만 푼다.
  h=harness();vm.runInContext('press()',h.ctx);h.advance(149999);h.tick();assert.equal(h.a.busy,true,'149.999초에는 아직 기다린다');assert.equal(h.intervals.size,1);
  h.advance(2);h.tick();
  assert.equal(h.a.busy,false);assert.deepEqual(h.calls.markGot,[]);assert.deepEqual(h.calls.notice,[]);assert.equal(h.intervals.size,0);
  // ⑥ 예시 방(?demo=film)에서는 받기 양식을 만들거나 보내지 않는다(2회차 Fable CA3 · 3회차 아스트라).
  h=harness();vm.runInContext('filmDemo=true;press()',h.ctx);assert.equal(h.form(),undefined);assert.equal(h.frame(),undefined);assert.equal(h.a.busy,undefined);
  // ⑦ 누른 단추에 그려진 지문 · 묶음 열쇠로 보낸다 — 그리기가 미뤄진 동안 새 프로젝트가 와도 「그려진 묶음 = 보낸 지문」이다(3회차 설계 검토 B).
  h=harness();vm.runInContext(`downloadDeliveryArchive({fingerprint:'${'b'.repeat(64)}',deliveryKey:'drawn'})`,h.ctx);
  assert.equal(h.fields().fingerprint,'b'.repeat(64));h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();assert.deepEqual(h.calls.markGot,['drawn']);
  //    지문이 없거나 모양이 틀리면 보내지 않고, 받는 중에는 두 번 보내지 않는다.
  h=harness();h.s.project.deliveryArchive=undefined;vm.runInContext('press()',h.ctx);assert.equal(h.form(),undefined);
  h=harness();vm.runInContext(`downloadDeliveryArchive({fingerprint:'zz',deliveryKey:'dk'})`,h.ctx);assert.equal(h.form(),undefined,'열쇠가 있어도 지문 모양이 틀리면(5회차 아스트라 GA2)');
  h=harness();vm.runInContext(`downloadDeliveryArchive({fingerprint:'${'g'.repeat(64)}',deliveryKey:'dk'})`,h.ctx);assert.equal(h.form(),undefined,'16진수가 아닌 64자');
  h=harness();vm.runInContext('press();press()',h.ctx);assert.equal(h.forms().length,1);
  //    그려진 지문 없이 묶음 열쇠만 오면(또는 아무것도 없으면) 지금 프로젝트의 지문으로 채우지 않는다(4회차 아스트라 GA4).
  h=harness();vm.runInContext("downloadDeliveryArchive({fingerprint:'',deliveryKey:'old'})",h.ctx);assert.equal(h.form(),undefined);
  h=harness();vm.runInContext('downloadDeliveryArchive()',h.ctx);assert.equal(h.form(),undefined);
  // ⑧ 탭이 숨은 동안 받기가 끝나면 지금 그리지 않고 돌아올 때 그린다고 표시한다 — 「묶는 중」 단추가 남지 않게(4회차 아스트라 GA1).
  h=harness();vm.runInContext('press()',h.ctx);const drawn=h.calls.render;h.hide(true);
  h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();
  assert.equal(h.a.busy,false);assert.equal(h.calls.render,drawn,'숨은 동안 그리지 않는다');assert.equal(h.redraw(),true,'돌아올 때 그린다');assert.deepEqual(h.calls.markGot,['dk']);
  h=harness();vm.runInContext('press()',h.ctx);h.hide(true);h.fail('잠시 뒤 다시 받아 주세요.',429);assert.equal(h.a.busy,false);assert.equal(h.redraw(),true,'오류로 끝나도');
  //    보이는 채 끝나면 바로 그리고 표시는 남기지 않는다. 다른 방으로 옮긴 뒤 끝나면 그 방을 다시 그리지 않는다.
  h=harness();vm.runInContext('press()',h.ctx);const before=h.calls.render;h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();assert.equal(h.calls.render,before+1);assert.equal(h.redraw(),false);
  h=harness();vm.runInContext('press()',h.ctx);vm.runInContext('epoch++',h.ctx);h.s.project={id:'p2'};h.hide(true);h.cookies.set('pulse_archive_'+h.fields().ticket,'1');h.tick();assert.equal(h.redraw(),false);
});

// 409 · 413 뒤 다시 받기와 돌아올 때 그리기(4회차 아스트라 GA1 · GA2 · GA3): app.mjs의 refreshAfterArchive · scheduleApply 원문을 가짜 요청 · 시계로 돌린다.
test('전체 받기 뒤 다시 받기: 실시간 갱신 길로 싣고 옛 응답은 버리며, 숨은 동안 끝난 받기는 돌아올 때 한 번 그린다',async()=>{
  const vm=await import('node:vm'),app=read('./public/pulse-app/app.mjs');
  const start=app.indexOf('function refreshAfterArchive('),end=/\n\}\r?\n/g;end.lastIndex=start;const refresh=app.slice(start,end.exec(app).index+2);
  const schedule=app.match(/function scheduleApply\(\)\{[^\n]*\}/)[0];
  function harness(project={id:'p1',revision:10}){
    const calls={applied:0,live:0,render:0,fetched:0},reply={value:null,fail:false};
    const ctx=vm.createContext({s:{project,live:{pending:false}},calls,reply,
      projectStamp:()=>({epoch:vm.runInContext('epoch',ctx)}),current:stamp=>stamp.epoch===vm.runInContext('epoch',ctx),
      request:()=>reply.fail?Promise.reject(new Error('끊김')):Promise.resolve(reply.value),renderLive(){calls.live+=1;},applyRemote(){calls.applied+=1;},
      render(){calls.render+=1;},fetchRemote(){calls.fetched+=1;},canApplyRemote:()=>true,clearTimeout(){},setTimeout:fn=>{fn();return 1;}});
    vm.runInContext('var epoch=0,pendingRemote=null,archiveRedraw=false,applyTimer;\n'+refresh+'\n'+schedule,ctx);
    const run=async value=>{reply.value=value;vm.runInContext("refreshAfterArchive('p1')",ctx);await new Promise(done=>setImmediate(done));};
    return {ctx,calls,reply,run,pending:()=>vm.runInContext('pendingRemote',ctx)};
  }
  const at=(id,revision)=>({project:{id,revision}});
  // 같거나 새 판이면 기다리는 판으로 두고 실시간 갱신처럼 싣는다(지금 그릴 수 없으면 applyRemote가 미루고 scheduleApply가 싣는다).
  let h=harness();await h.run(at('p1',11));assert.equal(h.pending().result.project.revision,11);assert.equal(h.calls.applied,1);assert.equal(h.ctx.s.live.pending,true);
  // 실시간 갱신이 이미 실은 판보다 옛 응답이면 버린다(GA3).
  h=harness({id:'p1',revision:11});await h.run(at('p1',10));assert.equal(h.pending(),null);assert.equal(h.calls.applied,0);
  // 기다리는 판보다 옛 응답이면 기다리는 판을 덮지 않는다.
  h=harness({id:'p1',revision:9});vm.runInContext("pendingRemote={result:{project:{id:'p1',revision:11}}}",h.ctx);await h.run(at('p1',10));assert.equal(h.pending().result.project.revision,11);assert.equal(h.calls.applied,0);
  // 다른 프로젝트 응답 · 그사이 옮긴 방 · 끊긴 요청은 아무것도 싣지 않는다.
  h=harness();await h.run(at('p9',12));assert.equal(h.pending(),null);
  h=harness();h.reply.value=at('p1',12);vm.runInContext("refreshAfterArchive('p1');epoch++",h.ctx);await new Promise(done=>setImmediate(done));assert.equal(h.pending(),null);
  h=harness();h.reply.fail=true;vm.runInContext("refreshAfterArchive('p1')",h.ctx);await new Promise(done=>setImmediate(done));assert.equal(h.pending(),null);assert.equal(h.calls.applied,0);
  // 돌아올 때(scheduleApply): 숨은 동안 끝난 받기가 있으면 한 번 그리고 표시를 지운 뒤, 늘 하던 대로 기다리는 판을 싣거나 새 판을 묻는다.
  h=harness();vm.runInContext('archiveRedraw=true;scheduleApply()',h.ctx);assert.equal(h.calls.render,1);assert.equal(vm.runInContext('archiveRedraw',h.ctx),false);assert.equal(h.calls.fetched,1);
  vm.runInContext('scheduleApply()',h.ctx);assert.equal(h.calls.render,1,'표시가 없으면 다시 그리지 않는다');
  // 반대 순서(5회차 아스트라 GA1 · GA3): 다시 받기가 먼저 둔 새 판을 뒤늦은 실시간 갱신의 옛 응답이 덮지 않는다 — fetchRemote 원문을 돌린다.
  const fetchLine=app.match(/async function fetchRemote\(\)\{[^\n]*\}/)[0];
  const live=async({pending=null,current=9,reply=10}={})=>{
    const calls={applied:0};
    const ctx=vm.createContext({s:{mode:'customer',project:{id:'p1',revision:current},live:{}},calls,
      projectStamp:()=>({epoch:0}),current:()=>true,projectRevision:snapshot=>snapshot.projectRevision,request:()=>Promise.resolve({project:{id:'p1',revision:reply}}),
      renderLive(){},applyRemote(){calls.applied+=1;},connectionExpired(){},scheduleApply(){},staffPath:path=>path});
    vm.runInContext('var liveSnapshot={projectRevision:12},demo=false,busy=false,loading=false,autoFetching=false,autoAgain=false,pendingRemote='+JSON.stringify(pending)+';\n'+fetchLine,ctx);
    await vm.runInContext('fetchRemote()',ctx);return {pending:vm.runInContext('pendingRemote',ctx),calls};
  };
  let got=await live({pending:{result:{project:{id:'p1',revision:11}}}});assert.equal(got.pending.result.project.revision,11,'기다리는 11판을 10판이 덮지 않는다');assert.equal(got.calls.applied,0);
  got=await live();assert.equal(got.pending.result.project.revision,10,'기다리는 판이 없으면 늘 하던 대로 싣는다');assert.equal(got.calls.applied,1);
  got=await live({pending:{result:{project:{id:'p1',revision:10}}},reply:11});assert.equal(got.pending.result.project.revision,11,'더 새 판은 기다리는 판을 바꾼다');
});

// 수령 표시(4회차 아스트라 GB3): film-review.mjs의 실제 markGot이 같은 묶음 열쇠의 받기 줄이 있는 방에만 표시를 단다.
test('전체 받기 수령 표시: 같은 묶음 열쇠의 방에만 달고 다른 묶음 방에는 달지 않는다',async()=>{
  const {markGot}=await import('./public/pulse-app/film-review.mjs');
  const host=key=>({dataset:{},querySelectorAll:selector=>selector==='[data-get-all]'?[{dataset:{getAll:key}}]:[]});
  const mine=host('dk'),other=host('older'),plain={dataset:{},querySelectorAll:()=>[]};
  const saved=globalThis.document;globalThis.document={querySelectorAll:selector=>selector==='.sx-watch'?[mine,other,plain]:[]};
  try{markGot('dk');markGot('');}finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved;}
  assert.equal(mine.dataset.got,'');assert.equal('got' in other.dataset,false,'다른 묶음 방');assert.equal('got' in plain.dataset,false,'받기 줄 없는 방');
});

// 같은 File을 30분 안에 다시 저장할 때만 앞서 올린 파일을 다시 쓴다(GA7 · 2회차 아스트라) — app.mjs의 bonusUpload 원문을 가짜 시계와 업로드로 돌린다(3회차 아스트라).
test('꾸러미 업로드 다시 쓰기: 같은 File · 30분 안에서만 앞서 올린 파일을 쓰고, 30분이 되면 · 다른 File이면 · 실패한 업로드 뒤에는 다시 올린다',async()=>{
  const vm=await import('node:vm'),app=read('./public/pulse-app/app.mjs');
  const REUSE=Number(app.match(/const BONUS_UPLOAD_REUSE_MS=(\d+);/)[1]),grace=Number(read('./public/pulse-app/bonus-plan.mjs').match(/graceMs:(\d+)/)[1]);
  assert.equal(REUSE,1800000);assert.ok(REUSE<=grace/2,REUSE+' / '+grace);
  const line=app.match(/async function bonusUpload\(file\)\{[^\n]*\}/)[0];
  let clock=1000,n=0,broken=false;const sent=[];
  const ctx=vm.createContext({bonusUploads:new WeakMap(),BONUS_UPLOAD_REUSE_MS:REUSE,Date:{now:()=>clock},uploadStaffMedia:async(file,options)=>{sent.push(options);if(broken)throw new Error('업로드 실패');n+=1;return 'id'+n;}});
  vm.runInContext(line,ctx);const up=file=>vm.runInContext('bonusUpload',ctx)(file);
  const a={name:'a.png'},twin={name:'a.png'},b={name:'b.png'};
  assert.equal(await up(a),'id1');clock+=REUSE-1;assert.equal(await up(a),'id1','30분 직전에는 다시 올리지 않는다');assert.equal(n,1);
  clock+=1;assert.equal(await up(a),'id2','30분이 되면 새로 올린다');assert.equal(await up(twin),'id3','이름이 같은 다른 File은 다시 올린다');
  broken=true;await assert.rejects(up(b));broken=false;assert.equal(await up(b),'id4','실패한 업로드는 기록하지 않는다');
  assert.ok(sent.every(options=>options.purpose==='bonus'));
});

test('공유 화면은 여러 파일이 함께 쓰는 안내를 위에 한 번만 올리고, 다른 안내와 파일 하나의 안내는 그 파일에 둔다',()=>{
  const file=(id,guide)=>({id,label:'파일 '+id,mediaUrl:'/pulse/api/shared/media/p1/'+id,mimeType:'video/mp4',fileName:id+'.mp4',guide});
  const shared=finals=>shareView({status:'ready',data:{project:{title:'합성 결과물',finals}}}),count=(html,word)=>html.split(word).length-1;
  const same=shared([file('f1','함께 쓰는 안내'),file('f2','함께 쓰는 안내')]);assert.equal(count(same,'함께 쓰는 안내'),1);assert.ok(same.indexOf('sx-share-guide')<same.indexOf('파일 f1'),'안내가 파일보다 먼저 온다');
  const mixed=shared([file('f1','함께 쓰는 안내'),file('f2','함께 쓰는 안내'),file('f3','자막만의 안내')]);assert.equal(count(mixed,'함께 쓰는 안내'),1);assert.equal(count(mixed,'자막만의 안내'),1);assert.equal(count(mixed,'<article class="sx-share-media">'),3);
  const one=shared([file('f1','파일 하나의 안내')]);assert.equal(count(one,'파일 하나의 안내'),1);assert.ok(!one.includes('sx-share-guide'));
});
