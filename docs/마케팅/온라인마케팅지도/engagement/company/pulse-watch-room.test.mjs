import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyAnswers} from './public/pulse-app/request-data.mjs';
import {roomModel,reviewPhase} from './public/pulse-app/room-view.mjs';
import {projectView} from './public/pulse-app/views.mjs';
import {roomView,roomRail} from './public/pulse-app/film-views.mjs';
import {FINISHED_FILMS} from './public/pulse-app/films-view.mjs';
import {roomReviewPhase,customerRoomFacts} from './pulse-room-facts.mjs';
import {buildCustomerPreviewApproval} from './client-preview-approval.mjs';
import {setLocale} from './public/pulse-app/i18n.mjs';
import {feedbackRoundsView} from './pulse-feedback-rounds.mjs';

// 영상 확인 방(12-04 하늘, views.mjs watchRoom — 설계 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md 「방」):
// 방 첫 화면 · 영상 확인 방 · 서버 자동 안내(pulse-room-facts.mjs)가 같은 차례를 말하고, 영상 위에는 아무것도 얹지 않으며,
// 보낸 의견 묶음 머리가 지금 시안에 들어갔는지를 한 번만 말한다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
const at='2026-11-12T03:00:00.000Z';
const clip=(id,label,kind='preview',extra={})=>({id,kind,label,createdAt:at,media:{url:'/pulse/api/media/'+id,mimeType:'video/mp4',fileName:id+'.mp4'},...extra});
const rounds=(extra={})=>({drafts:[],rounds:[],latestVersionId:'',latestVersionLabel:'',canDraft:true,maxItems:20,nextNumber:1,...extra});
function project({versions=[clip('v1','1차 시안')],messages=[],feedback={},extra={}}={}){
  return {id:'p1',title:'오미톡',ownerName:'김하늘',stage:'review',revision:4,versions,messages,requestFlow:true,...extra,
    studio:{assets:[],scenes:[],comments:[],sceneReviews:[],strategy:{revision:1,data:{castingSelection:{modelId:'F02'}},request:null,confirmation:null},
      feedbackRounds:rounds({latestVersionId:versions.filter(v=>v.kind==='preview').at(-1)?.id||'',...feedback}),
      request:{status:'confirmed',number:'P-1112-ABCD',submittedAt:at,confirmedAt:at,approvedAt:at,approvedRound:1,paymentFlow:true,paymentGuide:true,payment:{status:'confirmed',confirmedAt:at},answers:{...emptyAnswers(),name:'오미톡',kind:'food',channels:['shorts'],package:'s15',models:['F02'],contactName:'김합성'},files:[],asks:[],notes:[],rounds:[{round:1,kind:'images',oneLine:'한 줄',scenes:[],sentAt:at,approvedAt:at}]}}};
}
const state=(p,extra={})=>({mode:'customer',tab:'review',live:{},versionId:'',project:p,...extra});
const note=(versionId,extra={})=>({id:'m-'+versionId,author:'customer',action:'feedback',versionId,resolved:false,text:'로고를 크게',createdAt:at,...extra});
const round=(versionId,resolved=false)=>({id:'r1',number:1,versionId,versionLabel:versionId==='v1'?'1차 시안':'2차 시안',representativeName:'김합성',submittedAt:at,items:[{id:'x1',text:'로고를 크게',seconds:2,resolved}]});
const two=[clip('v1','1차 시안'),clip('v2','2차 시안')];
const head=html=>({turn:{'is-you':'you','':'us','is-done':'done'}[html.match(/<p class="sx-kicker sx-turn"><i class="([^"]*)"/)?.[1]],title:html.match(/<h1 class="sx-display" data-room-title[^>]*>([^<]*)<\/h1>/)?.[1],text:html.match(/<p class="sx-body sx-room-lead" data-room-in[^>]*>([^<]*)<\/p>/)?.[1]});
// 단계: 처음 받은 시안(open) · 의견을 보낸 시안(revising) · 고친 시안에 의견이 들어갔는지 보는 중(checking) · 다 보고 손님 차례(checked) · 승인(approved).
const CASES={
  open:[project(),'open'],
  revising:[project({messages:[note('v1')],feedback:{rounds:[round('v1')]}}),'revising'],
  checking:[project({versions:two,messages:[note('v1')],feedback:{rounds:[round('v1')]}}),'checking'],
  checked:[project({versions:two,messages:[note('v1',{workflow:{status:'waiting_customer',resultVersionId:'v2'}})],feedback:{rounds:[round('v1')]}}),'open'],
  approved:[project({versions:[clip('v1','1차 시안','preview',{approvedAt:at})]}),'approved'],
};

test('제작을 승인한 뒤 고친 판이 오면 방 첫 화면이 새 판을 알리고 그 판으로 가는 단추를 두며, 받은 시안은 그대로 볼 수 있다',async()=>{
  const later='2026-11-13T03:00:00.000Z',scene={id:'s1',revision:2,title:'고친 컷',description:'밝은 하늘',duration:2,assetId:'c1'};
  const again=(kind,options={},extra={})=>{const p=project(options);p.studio.request.rounds.push({round:2,kind,oneLine:'한 줄',scenes:[scene],sentAt:later,...extra});p.studio.request.make={step:'cuts',at,trail:[]};p.studio.assets=[{id:'c1',mimeType:'image/png',url:'/pulse/api/studio/media/c1'}];return p;};
  const rail=p=>Object.fromEntries([...roomRail(roomModel(p)).matchAll(/<button type="button" class="sx-step[^"]*"([^>]*)data-room-go="([^"]+)"/g)].map(([,attrs,id])=>[id,attrs.includes('disabled')?'locked':attrs.includes('aria-current')?'now':'open']));
  for(const [name,versions,review] of [['시안 전',[],'locked'],['시안 뒤',[clip('v1','1차 시안')],'open']]){
    const p=again('images',{versions,extra:{stage:versions.length?'review':'producing'}}),html=projectView(state(p,{tab:'overview'}));
    assert.deepEqual(head(html),{turn:'you',title:'고친 장면 이미지가 도착했어요',text:'제작을 시작한 뒤에 고친 판이에요. 컷마다 보고 괜찮으면 다시 확인해 주세요. 확인해 주시면 이 판대로 이어서 만들어요.'},name);
    assert.match(html,/data-room-go="draft"[^>]*><span>장면 이미지 보기/,name);assert.match(html,/studio\/media\/c1/,name+': 무대에 새 판의 그림');
    assert.doesNotMatch(html,/영상 전 확인 <b/,name+': 처음 확인의 차례 번호를 다시 세지 않는다');assert.doesNotMatch(html,/data-make-pick/,name+': 다시 확인하는 동안 제작 띠는 없다');
    assert.deepEqual(rail(p),{request:'open',check:'open',draft:'now',make:'locked',review},name);
    // 판을 여는 화면의 안내도 같은 말을 한다.
    const draft=projectView(state(p,{tab:'draft'}));assert.match(draft,/data-draft-lede>제작을 시작한 뒤에 고친 판이에요/,name);assert.match(draft,/data-draft-do="approve"/,name);assert.doesNotMatch(draft,/장면 이미지 확인 <b/,name);
  }
  // 시안 뒤 고친 판을 다시 확인하면 새 시안이 올 때까지 「만들고 있어요」다: 앞 시안을 첫 화면에 걸지 않고 단계 막대에서만 연다. 새 시안이 오면 다시 영상 확인이다.
  const remade=(...versions)=>{const p=again('images',{versions,extra:{stage:'review'}},{approvedAt:later});p.studio.request.approvedRound=2;p.studio.request.approvedAt=later;return p;};
  const making=remade(clip('v1','1차 시안')),first=projectView(state(making,{tab:'overview'}));
  assert.equal(head(first).title,'확인하신 컷으로 만들고 있어요');assert.equal(head(first).turn,'us');assert.doesNotMatch(first,/media\/v1/);assert.match(first,/data-make-pick/);
  assert.deepEqual(rail(making),{request:'open',check:'open',draft:'open',make:'now',review:'open'});assert.match(first,/data-room-go="review">받은 시안 보기<svg class="sx-arw"/,'아래 그림의 제목이 아니라 누르는 글로 읽히게 화살표를 둔다');
  // 앞 시안을 열어도 첫 화면과 같은 차례를 말하고, 고치기 전 판이라고 하며, 승인 단추와 의견 칸을 두지 않는다. 모아 둔 초안은 보관된 채 보인다.
  const watch=(p,turn)=>{p.studio.feedbackRounds.canDraft=feedbackRoundsView(p.studio,p).canDraft;const html=projectView(state(p,{tab:'review'}));assert.match(html,/media\/v1/);assert.deepEqual(head(html),{turn,title:'1차 시안',text:'고치기 전 시안이에요. 고친 판대로 만든 새 시안이 오면 여기에서 보실 수 있어요.'});const first=head(projectView(state(p,{tab:'overview'})));assert.match(html,new RegExp(`data-room-in><p class="sx-small">지금</p><h2>${first.title}</h2>`));assert.doesNotMatch(html,/data-action="approve"|data-form="round-draft"|open-round-submit|최신 시안 보기|시안 승인을 마쳤어요|의견 칸에/);return html;};
  assert.match(watch(making,'us'),/<button type="button" class="sx-go" data-room-go="room"><span>내 광고 방으로</);watch(remade(clip('v1','1차 시안','preview',{approvedAt:at})),'us');watch(again('images',{versions:[clip('v1','1차 시안')],extra:{stage:'review'}},{feedbackAt:later,changes:1}),'us');
  assert.match(watch(again('images',{versions:[clip('v1','1차 시안')],extra:{stage:'review'}}),'you'),/data-room-go="draft"><span>장면 이미지 보기/);
  assert.match(watch(again('script',{versions:[clip('v1','1차 시안')],extra:{stage:'review'}}),'you'),/data-room-go="draft"><span>글 콘티 보기/);
  const fresh=remade(clip('v1','1차 시안'),{...clip('v2','2차 시안'),createdAt:'2026-11-13T05:00:00.000Z'});assert.equal(roomModel(fresh).state,'review');assert.match(projectView(state(fresh,{tab:'review'})),/data-action="approve"/);assert.doesNotMatch(projectView(state(fresh,{tab:'overview'})),/받은 시안 보기/);assert.match(projectView(state(fresh,{tab:'overview'})),/media\/v2/);
  // 앞서 납품한 완성본을 다시 열면 그것은 시안이 아니다: 「고치기 전 시안」이라고 하지 않는다.
  const shipped=again('images',{versions:[clip('v1','1차 시안','preview',{approvedAt:at}),clip('f1','완성본','final',{approvedPreviewId:'v1',guide:'안내'}),clip('v2','2차 시안')],extra:{stage:'review'}});
  assert.deepEqual([roomModel(shipped).state,buildCustomerPreviewApproval(shipped).status],['images','superseded']);assert.equal(head(projectView(state(shipped,{tab:'review',versionId:'f1'}))).text,'지금 보고 계신 판은 수정 전이에요.');
  // 받은 시안은 그동안에도 열린다. 글 콘티를 고친 판, 그 판을 확인한 뒤(장면 이미지를 고치는 중), 의견을 보낸 뒤.
  assert.match(projectView(state(again('images'),{tab:'review'})),/media\/v1/);
  assert.equal(head(projectView(state(again('script'),{tab:'overview'}))).title,'고친 글 콘티가 도착했어요');
  // 오른쪽 작은 칸도 같은 말을 한다: 고친 글 콘티가 「도착」이고 앞서 확인한 장면 이미지는 「다음」, 글을 확인한 뒤에는 「고치는 중」이다.
  const folds=p=>Object.fromEntries([...projectView(state(p,{tab:'overview'})).matchAll(/<small>(글 콘티|장면 이미지)<\/small><span>([^<]*)</g)].map(([,key,value])=>[key,value]));
  assert.deepEqual(folds(again('script')),{'글 콘티':'도착','장면 이미지':'다음'});assert.deepEqual(folds(again('script',{},{approvedAt:later})),{'글 콘티':'확인함','장면 이미지':'고치는 중'});assert.equal(folds(again('images'))['장면 이미지'],'도착');
  assert.deepEqual([head(projectView(state(again('script',{},{approvedAt:later}),{tab:'overview'}))).title,roomModel(again('script',{},{approvedAt:later})).state],['장면 이미지를 고치고 있어요','prepare-images']);
  assert.equal(head(projectView(state(again('images',{},{feedbackAt:later,changes:1}),{tab:'overview'}))).title,'의견을 반영하고 있어요');
  // 고친 글 콘티를 확인하기 전에 장면 이미지가 곧바로 온 방: 앞서 확인한 글 콘티가 있어도 「확인함」이라고 하지 않는다.
  const skipped=feedback=>{const p=again('images',{},{round:4});p.studio.request.approvedRound=2;p.studio.request.rounds=[{round:1,kind:'script',oneLine:'한 줄',scenes:[],sentAt:at,approvedAt:at},{round:2,kind:'images',oneLine:'한 줄',scenes:[],sentAt:at,approvedAt:at},{round:3,kind:'script',oneLine:'한 줄',scenes:[],sentAt:later,...feedback},p.studio.request.rounds.at(-1)];return p;};
  assert.deepEqual([folds(skipped({feedbackAt:later,changes:1})),folds(skipped({}))],[{'글 콘티':'의견 보냄','장면 이미지':'도착'},{'글 콘티':'장면 이미지와 함께','장면 이미지':'도착'}]);
  // 받은 시안을 여는 동안 단계 막대는 지금 단계까지 켜져 있고, 휴대폰의 단계 이름은 켜진 칸과 같다. 그냥 볼 때는 전과 같다.
  const bar=(p,tab)=>{const html=roomRail(roomModel(p),{tab});return [Object.fromEntries([...html.matchAll(/class="sx-step ?(is-now|is-done|)"[^>]*data-room-go="([^"]+)"/g)].map(([,mark,id])=>[id,mark])),html.match(/sx-head-stage" aria-hidden="true">([^<]*)/)[1]];};
  const waiting=again('images',{versions:[clip('v1','1차 시안')],extra:{stage:'review'}});
  assert.deepEqual(bar(waiting,'review'),[{request:'is-done',check:'is-done',draft:'is-done',make:'',review:'is-now'},'영상 · 납품']);assert.deepEqual(bar(making,'review'),[{request:'is-done',check:'is-done',draft:'is-done',make:'is-done',review:'is-now'},'영상 · 납품']);
  assert.deepEqual(bar(waiting,'overview'),[{request:'is-done',check:'is-done',draft:'is-now',make:'',review:''},'영상 전 확인']);assert.equal(bar(waiting,'films')[1],'영상 전 확인');
  // 결제를 마친 방의 인플루언서 광고 입구는 다시 확인하는 동안에도 그대로다.
  const people={projectId:'p1',on:true,entries:[],requests:[]};
  assert.match(projectView(state(again('images'),{tab:'overview',people})),/data-room-go="people"/);
  // 영어 방도 원문이 새지 않는다.
  await setLocale('en');try{const en=projectView(state(again('images'),{tab:'overview'}));assert.match(en,/Your revised still images are here/);assert.doesNotMatch(head(en).text,/[가-힣]/);}finally{await setLocale('ko');}
});

test('the room first screen, the watch room and the server auto reply say the same turn at every review phase',()=>{
  for(const [name,[p,phase]] of Object.entries(CASES)){
    assert.equal(reviewPhase(p),phase,name);
    assert.equal(roomReviewPhase(p),phase,name+': the server reads the same phase');
    const facts=customerRoomFacts(p),room=head(roomView(roomModel(p))),watch=head(projectView(state(p)));
    assert.deepEqual(room,{turn:facts.turn,title:facts.title,text:facts.text},name+': the room first screen says what the server tells the auto reply');
    assert.equal(watch.turn,facts.turn,name+': the watch room has the same turn');
  }
  // 손님 보기에는 서버가 정한 승인 판정(previewApproval)이 실린다 — 화면도 서버도 그것을 따른다.
  const live=project({versions:two,extra:{previewApproval:{versionId:'v2',canApprove:false,status:'team_review',reason:'보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 승인할 수 있어요.',waitingFor:'team'}}});
  assert.equal(reviewPhase(live),'checking');assert.equal(roomReviewPhase(live),'checking');
  assert.equal(head(projectView(state(live))).turn,'us');assert.doesNotMatch(projectView(state(live)),/data-action="approve"/);
  // 의견을 고치는 동안과 승인한 뒤에는 승인 단추가 없다. 손님 차례일 때만 한 개, 메일이 인용하는 글 그대로다.
  for(const [name,[p]] of Object.entries(CASES)){
    const html=projectView(state(p)),count=html.split('data-action="approve"').length-1;
    assert.equal(count,['open','checked'].includes(name)?1:0,name);
    if(count)assert.match(html,/<button type="button" class="sx-go is-solid" data-action="approve" data-id="v\d"><span>이 시안 최종 승인<\/span><\/button>/,name);
  }
});

test('nothing is laid over the film: the box holds the film and one play mark for the eye, and the clock reads 0:00 until play',()=>{
  const html=projectView(state(CASES.open[0]));
  assert.match(html,/^<div class="sx-room sx-watch" data-room-a data-mode="customer" data-tab="review" data-state="watch" data-ratio="9:16" data-shape="tall">/);
  const box=html.match(/<div class="sx-watch-film" data-film-box>([\s\S]*?)<\/div>/)?.[1]??'';
  assert.equal(box.replace(/^<video id="review-video" [^>]*><\/video>/,''),'<button type="button" class="sx-watch-play" data-film-toggle tabindex="-1" aria-hidden="true"><i></i></button>','no title, tag, note or button over the film besides the mark — the working play button is in the bar');
  assert.match(html,/<button type="button" class="sx-watch-go" data-film-toggle aria-label="재생">/);assert.match(html,/<span class="sx-no" data-tc>0:00<\/span>/);assert.match(html,/data-live-clock>0:00</);
  // 다시 그려도 서 있는 한 장은 끝 컷이고 재생은 처음부터다(film-review.mjs).
  assert.ok(read('film-review.mjs').includes("const room=host.matches('.sx-watch'),shownAt=()=>room&&video.dataset.holding?0:video.currentTime||0;"));
  // 영상 위 겉(머리 그늘 · 영상 위 글)은 하늘 방의 스타일에 없다.
  const css=read('film.css'),watch=css.slice(css.indexOf('.sx-watch'));
  assert.doesNotMatch(watch,/\.sx-watch-film[^{]*::(?:before|after)\{[^}]*content:'[^']+'/,'no words drawn over the film from the style sheet');
});

test('the sent notes say once, on the round head, whether they are in the version on screen',()=>{
  const sent=p=>projectView(state(p)).match(/<h2 class="sx-sent-head">[\s\S]*?<\/h2>/)?.[0];
  assert.equal(sent(CASES.revising[0]),'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>반영하고 있어요</i></h2>','notes on the version on screen are being worked on');
  assert.equal(sent(CASES.checking[0]),'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>','a new version came, and the team checks the notes are in it');
  assert.equal(sent(CASES.checked[0]),'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i class="is-done">반영했어요</i></h2>','checked: the notes are in the new version');
  assert.equal(sent(project({feedback:{rounds:[round('v1',true)]}})),'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i class="is-done">반영했어요</i></h2>','closed notes are in');
  assert.match(projectView(state(CASES.checked[0])),/<article class="sx-note-row is-done" data-note-at="2" data-message-id="" data-feedback-round-id="r1" data-feedback-item-id="x1" tabindex="-1"><button type="button" class="sx-no" data-action="seek" data-version="v1" data-seconds="2">0:02<\/button>/,'a note keeps its moment on the version it was written on');
});

test('only the last sent round is being checked: an earlier round that was already in a version stays done',()=>{
  // 1차 의견(v1)은 v2에 들어갔고, 2차 의견(v2)을 보낸 뒤 v3가 와서 제작팀이 확인하는 중이다(12-05 카본 검수 A2).
  const three=[...two,clip('v3','3차 시안')],second={...round('v2'),id:'r2',number:2,items:[{id:'x2',text:'끝을 짧게',seconds:5,resolved:false}]};
  const p=project({versions:three,messages:[note('v1'),note('v2')],feedback:{rounds:[round('v1'),second]}}),html=projectView(state(p));
  assert.equal(reviewPhase(p),'checking');
  assert.deepEqual(html.match(/<h2 class="sx-sent-head">[\s\S]*?<\/h2>/g),[
    '<h2 class="sx-sent-head"><b>2차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>',
    '<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i class="is-done">반영했어요</i></h2>']);
});

test('more notes after sending stay where they were: the fold opens while drafts exist and the sent rounds stay on top',()=>{
  // 보낸 뒤 「의견 더 남기기」로 초안을 적으면 승인 판정이 draft_pending이 된다. 칸이 접히거나 보낸 의견 위로 옮겨 가지 않는다(12-05 카본 검수 A1).
  const waiting=projectView(state(CASES.revising[0]));
  assert.match(waiting,/<details class="sx-say-more"><summary>의견 더 남기기<\/summary>/,'nothing drafted yet: folded');
  const draft={id:'d1',current:true,versionId:'v1',versionLabel:'1차 시안',items:[{id:'i1',text:'하나 더',seconds:3}]};
  const p=project({messages:[note('v1')],feedback:{rounds:[round('v1')],drafts:[draft]}}),html=projectView(state(p));
  assert.match(html,/<details class="sx-say-more" open><summary>의견 더 남기기<\/summary>/,'drafting: open after every redraw');
  assert.ok(html.indexOf('sx-notes-sent')<html.indexOf('sx-say-more'),'the sent rounds stay above the drafting place');
  assert.match(html,/<article class="sx-note-row is-draft" data-note-at="3">/);
  // 아직 보낸 적 없는 시안의 초안은 접지 않는다.
  const fresh=projectView(state(project({feedback:{drafts:[draft]}})));
  assert.doesNotMatch(fresh,/sx-say-more/);assert.match(fresh,/<article class="sx-note-row is-draft" data-note-at="3">/);
});

test('drafting more notes does not change whose turn it is: the team is still revising or checking on every screen',()=>{
  // 고친 시안(v2)이 와서 제작팀이 확인하는 중에, 또는 1차 의견을 보내고 고치는 중에 손님이 초안을 더 적는다.
  // 승인은 초안부터 막지만(draft_pending) 차례 · 제목 · 보낸 의견의 머리는 그대로다(12-05 검수 F1).
  const draft=(versionId,versionLabel)=>({id:'d1',current:true,versionId,versionLabel,items:[{id:'i1',text:'하나 더',seconds:3}]});
  const checking=project({versions:two,messages:[note('v1')],feedback:{rounds:[round('v1')],drafts:[draft('v2','2차 시안')]}});
  const revising=project({messages:[note('v1')],feedback:{rounds:[round('v1')],drafts:[draft('v1','1차 시안')]}});
  for(const [p,phase] of [[checking,'checking'],[revising,'revising']]){
    assert.equal(reviewPhase(p),phase);assert.equal(roomReviewPhase(p),phase,phase+': the server reads the same phase');
    const facts=customerRoomFacts(p),room=head(roomView(roomModel(p))),html=projectView(state(p)),watch=head(html);
    assert.deepEqual(room,{turn:facts.turn,title:facts.title,text:facts.text},phase);
    assert.equal(facts.turn,'us',phase);assert.equal(watch.turn,'us',phase);
    assert.doesNotMatch(html,/data-action="approve"/,phase+': the draft still blocks approval');
    assert.match(html,/data-action="open-round-submit"/,phase+': sending the draft is the button under the panel');
  }
  const html=projectView(state(checking));
  assert.equal(html.match(/<h2 class="sx-sent-head">[\s\S]*?<\/h2>/)?.[0],'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>');
  assert.equal(head(html).text,'보낸 의견이 이번 수정본에 잘 들어갔는지 제작팀이 보고 있어요. 끝나면 승인할 수 있어요.');
  assert.equal(head(projectView(state(revising))).title,'의견을 반영하고 있어요');
  // 손님 보기에는 서버가 정한 판정이 실린다 — 초안을 빼고 본 판정(underlying)도 함께 온다.
  const approval=buildCustomerPreviewApproval(checking);
  assert.deepEqual([approval.status,approval.canApprove,approval.waitingFor,approval.underlying],['draft_pending',false,'customer','team_review']);
  const live={...checking,previewApproval:approval};
  assert.equal(reviewPhase(live),'checking');assert.equal(roomReviewPhase(live),'checking');assert.equal(head(projectView(state(live))).turn,'us');
  assert.equal(projectView(state(live)).match(/<h2 class="sx-sent-head">[\s\S]*?<\/h2>/)?.[0],'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>');
  // 다 확인한 뒤(손님 차례)에 적는 초안은 그대로 손님 차례다. 초안이 없으면 밑 판정을 싣지 않는다.
  const checked=project({versions:two,messages:[note('v1',{workflow:{status:'waiting_customer',resultVersionId:'v2'}})],feedback:{rounds:[round('v1')],drafts:[draft('v2','2차 시안')]}});
  assert.equal(buildCustomerPreviewApproval(checked).underlying,'ready');assert.equal(reviewPhase(checked),'open');assert.equal(head(projectView(state(checked))).turn,'you');
  assert.equal('underlying' in buildCustomerPreviewApproval(CASES.checking[0]),false);
});

test('sending newer notes while the team still checks the earlier ones keeps that earlier round checking',()=>{
  // 12-05 검수: 고친 시안(v2)을 제작팀이 아직 확인하는 중(team_review)에 손님이 v2에 의견을 더 보내면 판정은 feedback_pending이 된다.
  // 그래도 1차 의견은 아직 확인하는 중이다 — 서버 판정의 checking이 그 묶음 머리를 「확인하고 있어요」로 둔다.
  const second={id:'r2',number:2,versionId:'v2',versionLabel:'2차 시안',representativeName:'김합성',submittedAt:at,items:[{id:'x2',text:'자막을 크게',seconds:4,resolved:false}]};
  const heads=html=>html.match(/<h2 class="sx-sent-head">[\s\S]*?<\/h2>/g);
  const p=project({versions:two,messages:[note('v1'),note('v2')],feedback:{rounds:[round('v1'),second]}});
  const approval=buildCustomerPreviewApproval(p);
  assert.deepEqual([approval.status,approval.checking],['feedback_pending',true]);
  for(const view of [p,{...p,previewApproval:approval}])assert.deepEqual(heads(projectView(state(view))),[
    '<h2 class="sx-sent-head"><b>2차 의견</b><span>김합성</span><i>반영하고 있어요</i></h2>',
    '<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>']);
  assert.equal(head(projectView(state(p))).turn,'us');assert.equal(reviewPhase(p),'revising');assert.equal(roomReviewPhase(p),'revising');
  // 초안을 더 적어도 같다.
  const drafting=project({versions:two,messages:[note('v1'),note('v2')],feedback:{rounds:[round('v1'),second],drafts:[{id:'d1',current:true,versionId:'v2',versionLabel:'2차 시안',items:[{id:'i1',text:'하나 더',seconds:3}]}]}});
  assert.deepEqual([buildCustomerPreviewApproval(drafting).status,buildCustomerPreviewApproval(drafting).underlying,buildCustomerPreviewApproval(drafting).checking],['draft_pending','feedback_pending',true]);
  assert.equal(heads(projectView(state(drafting)))[1],'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i>확인하고 있어요</i></h2>');
  // 제작팀이 1차 의견을 v2에서 확인했으면(waiting_customer) checking이 없고 1차 묶음은 「반영했어요」다.
  const confirmed=project({versions:two,messages:[note('v1',{workflow:{status:'waiting_customer',resultVersionId:'v2'}}),note('v2')],feedback:{rounds:[round('v1'),second]}});
  assert.equal('checking' in buildCustomerPreviewApproval(confirmed),false);
  assert.equal(heads(projectView(state(confirmed)))[1],'<h2 class="sx-sent-head"><b>1차 의견</b><span>김합성</span><i class="is-done">반영했어요</i></h2>');
});

test('the turn belongs to the project, not to the tab: an earlier or approved version says the same turn as the room',()=>{
  // 고치는 중이거나 확인하는 중에 지난 시안 탭을 눌러도 저희 차례다(12-05 검수 F2-4).
  const revising=project({versions:two,messages:[note('v2')],feedback:{rounds:[{...round('v2'),versionLabel:'2차 시안'}]}});
  assert.equal(reviewPhase(revising),'revising');
  assert.equal(head(projectView(state(revising,{versionId:'v1'}))).turn,'us','revising, looking back at the first version');
  assert.equal(head(projectView(state(CASES.checking[0],{versionId:'v1'}))).turn,'us','checking, looking back at the first version');
  assert.equal(head(projectView(state(CASES.checked[0],{versionId:'v1'}))).turn,'you','the customer\'s turn stays the customer\'s');
  // 받으신 뒤에는 시안 탭이든 최종본 탭이든 마쳤어요다.
  const done=project({versions:[clip('v1','1차 시안','preview',{approvedAt:at}),clip('f1','최종본','final',{approvedPreviewId:'v1'})],extra:{stage:'delivered',closeout:{receipt:{confirmedAt:at}}}});
  for(const versionId of ['v1','f1'])assert.equal(head(projectView(state(done,{versionId}))).turn,'done',versionId);
});

test('a note box opened at the still frame plays from the start, but a jump to a note plays from there',()=>{
  // 서 있는 한 장(끝 컷)에서 의견 칸을 누르면 그 자리를 적어 두고, 재생할 때 그 자리 그대로면 처음부터 튼다. 의견 줄의 시각으로 옮겼으면 거기서 튼다(12-05 검수 F2-5).
  const src=read('film-review.mjs');
  assert.ok(src.includes("if(room&&video?.dataset.holding)video.dataset.again=String(video.currentTime);"));
  assert.ok(src.includes("play(){if(video.dataset.again){const held=Number(video.dataset.again);delete video.dataset.again;if(Math.abs(video.currentTime-held)<.05)video.currentTime=0;}"));
});

test('the customer films page is a room: the poster plays, the glass panel lists only the kept works, and the journal is the same drawer',()=>{
  const html=projectView(state(CASES.open[0],{tab:'films'})),kept=FINISHED_FILMS.filter(film=>film?.full?.src);
  assert.match(html,/^<div class="sx-shell sx-room sx-films" data-room-a data-mode="customer" data-tab="films" data-state="films">/);
  assert.match(html,/<h1 class="sx-display" data-room-title>SYNK가 끝까지 만든 작품이에요<\/h1>/);
  assert.equal((html.match(/class="sx-film-row/g)||[]).length,kept.length);assert.ok(kept.length<=5,'only the kept works (12-15 수상작 두 편 · 아이돌 데뷔 필름 두 편 · 시스루)');
  assert.match(html,new RegExp(`<button type="button" class="sx-room-play" data-film-play data-film-open="${kept[0].id}"`));
  assert.match(html,new RegExp(`<button type="button" class="sx-film-row is-on" data-film-open="${kept[0].id}">`));
  assert.match(html,/<section class="sx-room-side-foot"><button type="button" class="sx-go" data-room-go="room"><span>내 광고 방으로<\/span><\/button><\/section>/);
  assert.match(html,/id="room-journal" data-journal data-place="drawer"/);
});

test('while notes are collected the foot stays one send button, the hint sits under the drafts, and the team guide stays folded after sending',()=>{
  // 12-05 검수: 초안이 생기면 붙박이 줄이 안내 글과 단추 두 줄로 높아져 휴대폰에서 바로 위 의견 칸을 덮었다. 안내 글은 초안 목록 바로 아래로 옮긴다.
  const draft={id:'d1',current:true,versionId:'v1',versionLabel:'1차 시안',items:[{id:'i1',text:'하나 더',seconds:3}]};
  const guided=[clip('v1','1차 시안','preview',{guide:'첫 장의 빛을 봐 주세요.'})];
  const fresh=projectView(state(project({versions:guided,feedback:{drafts:[draft]}})));
  const foot=fresh.match(/<section class="sx-room-side-foot"[^>]*>([\s\S]*?)<\/section>/)?.[1]||'';
  assert.equal(foot,'<button type="button" class="sx-go is-solid" data-action="open-round-submit"><span>의견 1개 보내기</span></button>','the foot is the send button alone');
  assert.match(fresh,/<article class="sx-note-row is-draft" data-note-at="3">[\s\S]*?<\/article><\/div><p class="sx-small sx-notes-hold">보내기 전까지는 저희에게 보이지 않아요\.<\/p>/);
  assert.equal((fresh.match(/보내기 전까지는 저희에게 보이지 않아요/g)||[]).length,1,'said once');
  assert.match(fresh,/<figure class="sx-room-say" data-room-in><blockquote class="sx-body">첫 장의 빛을 봐 주세요\.<\/blockquote>/,'before sending, the team guide is shown');
  // 의견을 보낸 뒤 더 적는 동안(승인 판정 draft_pending, 밑 판정 feedback_pending)에도 담당자 안내 글은 접힌 그대로다.
  const sent=projectView(state(project({versions:guided,messages:[note('v1')],feedback:{rounds:[round('v1')],drafts:[draft]}})));
  assert.match(sent,/data-action="open-round-submit"/);assert.doesNotMatch(sent,/sx-room-say/);
  // 지난 시안 탭은 그 판의 안내 글을 그대로 보인다. 접는 것은 최신 시안이 의견을 반영하는 동안의 그 시안 안내뿐이다.
  const guides=[clip('v1','1차 시안','preview',{guide:'첫 장의 빛을 봐 주세요.'}),clip('v2','2차 시안','preview',{guide:'빛을 고쳤어요.'})];
  const revising=project({versions:guides,messages:[note('v2')],feedback:{rounds:[round('v2')]}});
  assert.doesNotMatch(projectView(state(revising)),/sx-room-say/,'the latest guide folds while the notes are being applied');
  assert.match(projectView(state(revising,{versionId:'v1'})),/<figure class="sx-room-say" data-room-in><blockquote class="sx-body">첫 장의 빛을 봐 주세요\.<\/blockquote>/,'an earlier version keeps its own guide');
  const css=read('film.css');
  assert.ok(css.includes('.sx-watch .sx-notes-hold{margin:0;color:var(--sx-dim)}'));
  assert.match(css,/ {2}\.sx-watch \.sx-notes:not\(\.sx-notes-sent\)\{order:-2\}\r?\n {2}\.sx-watch \.sx-notes-hold\{order:-2\}\r?\n/,'on a phone the hint follows the drafts right under the note box');
});

test('the sky room paints its own error box, done pill, picked card hover and draft times over the old rules loaded after it',()=>{
  // 12-05 검수: 옛 규칙(film-legacy.css)은 film.css 뒤에 실려 같은 특이성이면 이긴다. 하늘 규칙은 한 칸 더 좁힌다.
  const css=read('film.css'),sky=':is(.sx-room:is([data-room-a],.sx-mk,.sx-ppl),.sx-mm,.sx-brief)';
  assert.ok(css.includes(sky+' div.sx-alert{gap:4px;padding:12px 16px;border:0;border-radius:14px;background:var(--sky-fill);color:var(--sky-warn);font-size:15px;line-height:1.5}'),'the error box is glass, not the old beige');
  assert.ok(css.includes(sky+' div.sx-alert .sx-link{color:#fff}'),'the reload link stays readable');
  assert.ok(css.includes('.sx-room[data-room-a] .sx-turn i.is-done{background:var(--sky-ok);box-shadow:none}'),'done is mint');
  assert.ok(css.includes('.sx-room[data-room-a] .sx-turn:has(>i.is-done){color:var(--sky-navy)}'));
  assert.ok(css.includes('.sx-room[data-dp] .sx-dp-card-go.is-solid[aria-pressed=true]:hover{background:var(--sky-fill-hover)}'),'the picked card keeps its glass on hover');
  assert.ok(css.indexOf('.sx-dp-card-go.is-solid[aria-pressed=true]:hover')>css.indexOf('.sx-go.is-solid:not(.is-gap):hover{background:#F2F6FB}'),'after the room-wide solid hover of the same weight');
  assert.ok(css.includes('.sx-watch .sx-note-row:is(.is-draft,.is-near)>.sx-no{font-weight:800;color:#fff}'));
  // 가로로 눕힌 휴대폰: 4쪽 그림 한 쌍도 창 높이로 셈한 폭(높이 390이면 0px) 대신 쪽 폭을 쓴다.
  // 3판(12-05, v4 FA1): 같은 묶음에서 그림을 정사각으로 자르고 이름표 옆 여백을 줄여, 844x390에서도 이름표가 한 줄로 서고 쪽 번호 위에서 끝난다.
  assert.match(css,/and \(max-height:520px\)\{[^@]*? {2}\.sx-works\{width:100%\}\r?\n {2}\.sx-pair\{width:min\(100%,640px\)\}\r?\n[^@}]*?\*\/\r?\n {2}\.sx-p:has\(\.sx-pair\) \.sx-side\{padding-top:20px\}\r?\n {2}\.sx-pair\{gap:10px\}\r?\n {2}\.sx-pair figure\{aspect-ratio:1\/1;border-radius:18px\}\r?\n {2}\.sx-pair figcaption\{padding:40px 8px 10px\}\r?\n\}/);
  // 폭 820 아래로 눕힌 작은 휴대폰은 정사각 두 장을 창 높이에 맞춰 왼쪽에 두고, 오른쪽 쪽 번호 자리(200px)를 비운다.
  assert.ok(css.includes('@media (max-width:820px) and (min-aspect-ratio:10001/10000) and (max-height:520px){\r\n  .sx-pair{width:min(100% - 200px,calc((100vh - 150px)*2 + 10px));width:min(100% - 200px,calc((100dvh - 150px)*2 + 10px))}')||css.includes('@media (max-width:820px) and (min-aspect-ratio:10001/10000) and (max-height:520px){\n  .sx-pair{width:min(100% - 200px,calc((100vh - 150px)*2 + 10px));width:min(100% - 200px,calc((100dvh - 150px)*2 + 10px))}'));
});

test('odd screens keep their room: a 21:9 scene stage, the bar beside a tall film, and the more menu over the send sheet',()=>{
  // 12-05 검수: 휴대폰 장면 이미지 방의 21:9 무대는 9/21로 높이를 셈한다(16:9 셈이면 빈 칸이 남는다). 세로 영상 옆 조작 판은 정사각형에 가까운 넓은 창에서도
  // 찌그러지지 않고, 의견 보내기 판(50)을 연 채 연 「더 보기」 목록은 판 뒤로 숨지 않는다.
  const css=read('film.css');
  assert.match(css,/@media \(max-width:820px\),\(max-aspect-ratio:1\/1\)\{[^@]*? {2}\.sx-room\.sx-draft\[data-room-a\]\[data-ratio="21:9"\]:has\(\.sx-cut-view\) \.sx-room-stage\.sx-cut-stage\{height:min\(46vh,calc\(\(100vw - 40px\)\*\.4286 \+ var\(--cap\)\)\)\}/);
  assert.doesNotMatch(css,/\[data-ratio="21:9"\]\):has\(\.sx-cut-view\)/,'21:9 no longer rides the 16:9 stage height');
  assert.match(css,/@container \(min-width:560px\)\{[^@]*? {2}\.sx-watch\[data-shape=tall\] \.sx-watch-set:not\(:has\(>\.compare-grid\)\)>\.sx-watch-bar\{flex:0 1 310px;width:auto;min-width:290px\}/);
  assert.match(css,/@container \(min-width:560px\)\{[^@]*? {2}\.sx-watch\[data-shape=tall\] \.sx-watch-set:not\(:has\(>\.compare-grid\)\) \.sx-watch-film\{width:min\(calc\(100cqw - 308px\),calc\(100cqh\*var\(--r,\.5625\)\)\)\}/,'the film leaves the bar its width');
  assert.ok(css.includes(':is(html.sx.has-room-head:not(.is-staff) .app-header,.sx-room-bar.is-head):has(.sx-more:not([hidden])){z-index:52}'),'the open more menu stands over the send sheet');
  assert.ok(css.includes('.sx-watch .sx-round-sheet[open]{position:fixed;z-index:50;'),'the sheet it has to clear');
});

test('the old square-corner reset leaves the sky room alone',()=>{
  const legacy=read('slate-legacy.css');
  assert.ok(legacy.includes(':where(html:not(.has-room-head)) #main :where(*):not(.face,.dot,.led-dot,input[type=radio]),:where(html:not(.has-room-head)) #app-dialog :where(*):not(.face,input[type=radio]),:where(html:not(.has-room-head)) .app-header :where(*){border-radius:0!important}'));
  assert.ok(legacy.includes(':where(html:not(.has-room-head)) #main img,:where(html:not(.has-room-head)) #main video{border-radius:0!important}'));
  assert.doesNotMatch(legacy,/(?:^|[\n}])#main :where\(\*\)/,'no unscoped reset is left');
});
