import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectView,mediaView} from './public/pulse-app/views.mjs';
import {customerClientCloseout} from './client-closeout.mjs';
import {stampMoment} from './public/pulse-app/film-review.mjs';

const originalLocation=globalThis.location;
before(()=>{globalThis.location={origin:'https://pulse.example.test'};});
after(()=>{if(originalLocation===undefined)delete globalThis.location;else globalThis.location=originalLocation;});

const video=(id,label)=>({id,label,kind:'preview',media:{url:'/pulse-app/demo-assets/preview-v2.mp4',mimeType:'video/mp4'}});
function state(overrides={}){
  return {mode:'customer',tab:'review',versionId:'latest',project:{id:'mobile-review',title:'휴대폰 검토',stage:'review',versions:[video('old','이전 시안'),video('latest','최신 시안')],messages:[],studio:{preferences:{},references:[],concepts:[],scenes:[],comments:[],feedbackRounds:{drafts:[],rounds:[],latestVersionId:'latest',latestVersionLabel:'최신 시안',canDraft:true,maxItems:20,nextNumber:1}}},...overrides};
}

test('a long discussion never pushes the video note or the approval away: it waits in its own folded panel',()=>{
  const s=state();s.project.messages=Array.from({length:20},(_,i)=>({id:`comment-${i}`,author:'staff',authorName:'제작자',text:`기존 의견 ${i}`,versionId:'latest'}));
  const html=projectView(s),player=html.indexOf('id="review-video"'),note=html.indexOf('data-form="round-draft"'),ask=html.indexOf('data-panel="ask" hidden'),approval=html.indexOf('id="review-approval"');
  assert.ok(player>=0&&player<note&&note<ask&&ask<approval);
  assert.equal((html.match(/class="sx-thread-row"/g)||[]).length,20);
  // 승인 칸은 스크롤되는 칸 밖에 있다(휴대폰은 화면 아래에 붙는다).
  assert.ok(html.indexOf('</aside>')>approval);
  const lastPanel=html.lastIndexOf('class="sx-panel"',approval),between=html.slice(lastPanel,approval);
  assert.ok(lastPanel>=0);assert.equal((between.match(/<div/g)||[]).length+1,(between.match(/<\/div>/g)||[]).length,'every panel is closed before the approval');
});

test('the latest unapproved video takes a note at the moment on screen, with approval as its own action',()=>{
  const html=projectView(state());
  // 쓰기 시작하면 app.mjs가 지금 시간을 넣는다(form[data-form="round-draft"] textarea[name="text"]). 시간 칸은 비어 있어야 그렇게 된다.
  assert.match(html,/<form class="sx-say" data-form="round-draft" data-id="new:latest" data-item-id="" data-draft-id="" data-version-id="latest"><input type="hidden" name="seconds" value="">/);
  assert.match(html,/<textarea name="text"[^>]*placeholder="이 순간에 남길 의견"/);
  assert.match(html,/data-live-clock/);
  assert.match(html,/data-action="approve" data-id="latest"[^>]*><span>이 시안 최종 승인/);
});

test('shortcuts cannot imply that an older or approved preview accepts new feedback or approval',()=>{
  const older=state({versionId:'old'}),approved=state();approved.project.versions.at(-1).approvedAt='2026-10-12T03:00:00Z';
  // 승인한 뒤에는 서버가 canDraft를 끄고, 화면은 그 값을 따른다.
  if(approved.project.studio?.feedbackRounds)approved.project.studio.feedbackRounds.canDraft=false;
  assert.doesNotMatch(projectView(approved),/data-form="round-draft" data-id="new:/,'an approved preview takes no new note once the server closes it');
  assert.doesNotMatch(projectView(older),/data-form="round-draft" data-id="new:/,'an older preview takes no new note');
  // 옛 시안에서는 승인 단추가 눌리지 않고, 승인한 시안에는 승인 단추가 없다.
  assert.match(projectView(older),/data-action="approve" data-id="latest" disabled/);
  assert.doesNotMatch(projectView(approved),/data-action="approve"/);
});

test('pending feedback still blocks final approval while allowing the customer to inspect its reason',()=>{
  const s=state();s.project.messages=[{id:'pending',author:'customer',action:'feedback',authorName:'고객',text:'문구 변경',versionId:'latest',resolved:false}];
  const html=projectView(s);
  assert.match(html,/data-action="approve" data-id="latest" disabled/);
  assert.match(html,/수정본이 오면 그때 승인해 주세요/);
});

test('a draft tied to an old preview remains blocked after the mobile rearrangement',()=>{
  const html=projectView(state({versionId:'old',feedbackDraftVersion:'old',feedbackDraftAction:'feedback'}));
  assert.match(html,/이 글은 이전 시안을 보며 쓴 의견이에요/);
  assert.match(html,/data-action="move-feedback-draft"/);
  assert.match(html,/<div class="sx-panel" data-panel="ask" >/,'the blocked text is on screen, not folded away');
  assert.match(html,/<button type="submit" class="sx-go" data-mutate disabled><span>문의 보내기/);
});

test('staff review has neither customer quick action and retains the reply form',()=>{
  const html=projectView(state({mode:'staff',canEdit:true,user:{id:'owner'}}));
  assert.doesNotMatch(html,/data-focus-comment="true"|data-action="review-approval"/);
  assert.match(html,/>답변 보내기</);
});

test('image previews cannot show a video time-capture shortcut',()=>{
  const s=state();s.project.versions.at(-1).media={url:'/pulse-app/demo-assets/scene-1.png',mimeType:'image/png'};
  const html=projectView(s);assert.doesNotMatch(html,/data-film-toggle|data-line|<video/);assert.match(html,/data-action="approve" data-id="latest"/);
});

test('mobile playback keeps native controls, inline playback and metadata-only preload',()=>{
  const html=mediaView(video('latest','휴대폰에서 확인'));
  assert.match(html,/controls playsinline preload="metadata"/);
  assert.doesNotMatch(html,/autoplay/);
});

function approvedState(overrides={}){
  const s=state(overrides);
  s.project.versions.at(-1).approvedAt='2026-10-12T03:00:00Z';
  s.project.nextStep='장면마다 그림과 문구를 보고 확인하거나 의견을 남겨 주세요.';
  s.project.studio.strategy={revision:2,data:{primaryPromise:'하나의 메시지',evidence1:'확인한 근거',desiredAction:'문의'},confirmation:{strategyRevision:2,current:true}};
  s.project.studio.scenes=[{id:'scene',title:'승인한 장면',revision:1,duration:5}];
  return s;
}
// 다음 할 일: 고객은 현황의 지금 할 일 덩이, 직원은 옛 안내 칸이다.
const nextBanner=s=>projectView(s.mode==='staff'?s:{...s,tab:'overview'}).match(s.mode==='staff'?/<section class="next-decision">([\s\S]*?)<\/section>/:/<section class="sx-next-block">([\s\S]*?)<\/section>/)?.[1]||'';

test('latest preview approval advances customer and staff guidance from storyboard to final preparation',()=>{
  const customer=nextBanner(approvedState()),staff=nextBanner(approvedState({mode:'staff',canEdit:true})),viewer=nextBanner(approvedState({mode:'staff',canEdit:false}));
  assert.match(customer,/시안 승인을 마쳤어요/);
  assert.match(customer,/최종 파일을 준비하고 있어요/);
  assert.match(customer,/data-tab="review"[^>]*><span>승인한 시안 보기/);
  assert.match(staff,/승인한 시안으로 납품을 준비해요/);
  assert.match(staff,/최종 파일과 사용 안내를 올리고/);
  assert.match(staff,/data-tab="review"[^>]*>최종 납품 준비/);
  assert.match(viewer,/최종 파일을 준비하고 있어요/);
  assert.match(viewer,/data-tab="review"[^>]*>승인한 시안 보기/);
  assert.doesNotMatch(viewer,/최종 파일과 사용 안내를 올리고|최종 납품 준비/);
  for(const banner of [customer,staff,viewer])assert.doesNotMatch(banner,/광고의 흐름을 먼저 맞춰요|장면마다 그림과 문구|data-tab="storyboard"/);
});

test('an older final never completes the latest approved preview or hides a new unapproved preview',()=>{
  const s=approvedState();
  s.project.versions.splice(1,0,{id:'old-final',kind:'final',approvedPreviewId:'old',label:'이전 납품'});
  s.project.stage='delivered';
  assert.match(nextBanner(s),/최종 파일을 준비하고 있어요/);
  assert.doesNotMatch(nextBanner(s),/완성된 파일이 도착했어요/);
  s.project.versions.at(-1).approvedAt=null;
  assert.match(nextBanner(s),/새 시안이 도착했어요/);
  assert.doesNotMatch(nextBanner(s),/완성된 파일이 도착했어요|시안 승인을 마쳤어요/);
});

test('final delivery guidance requires the file linked to the latest approved preview',()=>{
  const s=approvedState();
  s.project.versions.push({id:'current-final',kind:'final',approvedPreviewId:'latest',label:'현재 납품'});
  s.project.stage='delivered';
  const banner=nextBanner(s);
  assert.match(banner,/완성된 파일이 도착했어요/);
  assert.match(banner,/data-tab="history"[^>]*><span>최종 파일 보기/);
  assert.doesNotMatch(banner,/최종 파일을 준비하고 있어요|광고의 흐름을 먼저 맞춰요/);
});

test('current customer receipt changes the next banner to a record link without claiming internal project closure',()=>{
  const s=approvedState();s.project.stage='delivered';
  s.project.versions.push({id:'current-final',kind:'final',approvedPreviewId:'latest',label:'현재 납품'});
  s.project.closeout=customerClientCloseout(s.project);
  assert.match(nextBanner(s),/완성된 파일이 도착했어요/);
  s.project.deliveryReceipts=[{id:'receipt',deliveryKey:s.project.closeout.deliveryKey,confirmedAt:'2026-10-12T04:00:00Z'}];
  s.project.closeout=customerClientCloseout(s.project);
  assert.equal(s.project.closeout.canConfirm,false);
  assert.equal(s.project.closeout.closure,undefined,'the customer projection does not expose internal closure');
  const banner=nextBanner(s);
  assert.match(banner,/수령 확인을 마쳤어요/);
  assert.match(banner,/data-tab="history"[^>]*><span>파일·기록 보기/);
  assert.doesNotMatch(banner,/최종 파일과 사용 안내를 확인해 주세요|프로젝트 마감|프로젝트 완료/);
});

test('a new final bundle or preview cannot inherit the old receipt banner',()=>{
  const s=approvedState();s.project.stage='delivered';
  s.project.versions.push({id:'current-final',kind:'final',approvedPreviewId:'latest',label:'현재 납품'});
  s.project.closeout=customerClientCloseout(s.project);
  const oldKey=s.project.closeout.deliveryKey;
  s.project.deliveryReceipts=[{id:'receipt',deliveryKey:oldKey,confirmedAt:'2026-10-12T04:00:00Z'}];
  s.project.closeout=customerClientCloseout(s.project);assert.match(nextBanner(s),/수령 확인을 마쳤어요/);
  s.project.versions.push({id:'additional-final',kind:'final',approvedPreviewId:'latest',label:'추가 납품'});
  s.project.closeout=customerClientCloseout(s.project);
  assert.notEqual(s.project.closeout.deliveryKey,oldKey);assert.equal(s.project.closeout.receipt,null);
  assert.match(nextBanner(s),/완성된 파일이 도착했어요/);assert.doesNotMatch(nextBanner(s),/수령 확인을 마쳤어요/);
  s.project.versions.push(video('new-preview','새 검토 시안'));
  s.project.closeout=customerClientCloseout(s.project);
  assert.match(nextBanner(s),/새 시안이 도착했어요/);assert.doesNotMatch(nextBanner(s),/수령 확인을 마쳤어요|완성된 파일이 도착했어요/);
});

test('strategy reconfirmation and kickoff readiness retain priority after preview approval',()=>{
  const s=approvedState(),strategy=s.project.studio.strategy;
  strategy.revision=3;strategy.request={strategyRevision:3,current:true};
  assert.match(nextBanner(s),/제작 설계 확인을 부탁드려요/);
  s.project.versions.at(-1).approvedAt=null;
  assert.match(nextBanner(s),/제작 설계 확인을 부탁드려요/);
  s.project.versions.at(-1).approvedAt='2026-10-12T03:00:00Z';
  strategy.confirmation={strategyRevision:3,current:true};
  s.project.kickoff={enabled:true,status:'waiting'};
  assert.match(nextBanner(s),/제작 전에 준비할 자료가 있어요/);
});

// 의견 칸을 누르면 그 순간의 시간을 넣는다. 의견 초안(app.mjs)과 체험의 의견 칸(film-review.mjs)이 stampMoment 하나를 쓴다.
function noteBox({itemId='',type='hidden',value='',text=''}={}){
  const seconds={type,value,sent:0,dispatchEvent(event){assert.equal(event.type,'input');this.sent++;}};
  return {seconds,value:text,form:{dataset:{itemId},elements:{seconds}}};
}
const film=(currentTime,readyState=4)=>({currentTime,readyState,paused:false,pause(){this.paused=true;}});

test('a note on the very first frame keeps 0:00; only a film that has not loaded leaves the time open',()=>{
  const first=noteBox(),start=film(0);assert.equal(stampMoment(first,start),true);assert.equal(first.seconds.value,'0');assert.equal(first.seconds.sent,1);assert.equal(start.paused,true);
  const later=noteBox();stampMoment(later,film(7.26));assert.equal(later.seconds.value,'7.3');
  const unloaded=noteBox();assert.equal(stampMoment(unloaded,film(0,0)),false);assert.equal(unloaded.seconds.value,'');
  const photo=noteBox();assert.equal(stampMoment(photo,null),false);assert.equal(photo.seconds.value,'','a photo has no moment');
});

test('coming back to an empty box takes the moment on screen now; a written note and a chosen time stay put',()=>{
  const video=film(0),box=noteBox();stampMoment(box,video);assert.equal(box.seconds.value,'0');
  video.currentTime=8;stampMoment(box,video);assert.equal(box.seconds.value,'8','눌렀다가 쓰지 않고 더 본 뒤 다시 누르면 지금 장면이다');
  box.value='자막이 늦어요';video.currentTime=12;stampMoment(box,video);assert.equal(box.seconds.value,'8','쓰던 의견의 시간은 바꾸지 않는다');
  const typed=noteBox({type:'number',value:'5'});stampMoment(typed,film(9));assert.equal(typed.seconds.value,'5','직접 적은 시간은 그대로다');
});

test('a note on the whole film stays on the whole film when it is edited or written before the film loads',()=>{
  for(const at of [0,8])for(const text of ['전체적으로 밝게 해 주세요','']){
    const whole=noteBox({itemId:'n1',text}),playing=film(at);assert.equal(stampMoment(whole,playing),false);
    assert.equal(whole.seconds.value,'');assert.equal(whole.seconds.sent,0);assert.equal(playing.paused,false);
  }
  const saved=noteBox({itemId:'n1',value:'3',text:'자막'});stampMoment(saved,film(8));assert.equal(saved.seconds.value,'3');
  const early=noteBox({text:'먼저 쓴 글'});stampMoment(early,film(8));assert.equal(early.seconds.value,'','영상을 읽기 전에 쓴 글은 「전체」로 남는다');
});

test('the draft box and the demo box both stamp through the one rule',()=>{
  const app=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8').split(/\r?\n/).filter(line=>line.startsWith("document.addEventListener('focusin',")&&line.includes('data-form="round-draft"'));
  assert.equal(app.length,1);
  const seen=[],video=film(3),area={matches:selector=>selector==='form[data-form="round-draft"] textarea[name="text"]'};let focus=null;
  new Function('document','stampMoment',app[0])({addEventListener:(type,run)=>{assert.equal(type,'focusin');focus=run;},querySelector:selector=>selector==='#review-video'?video:null},(...args)=>seen.push(args));
  focus({target:area});focus({target:{matches:()=>false}});assert.deepEqual(seen,[[area,video]]);
  const review=readFileSync(new URL('./public/pulse-app/film-review.mjs',import.meta.url),'utf8');
  assert.match(review,/host\.addEventListener\('focusin',event=>\{\s*if\(event\.target\?\.matches\?\.\('form\[data-form="feedback"\] textarea\[name="text"\]'\)\)stampMoment\(event\.target,video\);\s*\},\{signal\}\);/);
});

test('남긴 의견은 저장 뒤 칸에 되살아나지 않는다: 다시 그리며 나온 change는 받지 않고, 새로 친 글은 지킨다',async()=>{
  const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
  const src=readFileSync(new URL('./public/pulse-app/app.mjs',import.meta.url),'utf8');
  const drafts=new Map(),form={dataset:{form:'round-draft',itemId:''},elements:[],closest:()=>null},scope={querySelectorAll:()=>[form]};
  const ctx={drafts,draftKey:()=>'round',addProductionDraftReset:()=>{},s:{mode:'customer'}};
  runInNewContext(src.slice(src.indexOf('function remember(event)'),src.indexOf('function clearDraft('))+src.match(/function clearDraft[^\n]+/)[0],ctx);
  const field=(name,type)=>({name,type,value:'',closest:q=>q==='form[data-form]'?form:null});
  const text=field('text','textarea'),rest=[['kind','select-one','must'],['day','date','2027-01-04'],['seconds','number','8'],['choice','radio','a']].map(([name,type,value])=>({node:field(name,type),value}));form.elements=[text,...rest.map(row=>row.node)];
  const say=(type,target,value)=>{if(value!==undefined)target.value=value;ctx.remember({type,target});};
  // 남기는 사이 칸에서 초점이 빠져도(change) 같은 글이면 초안 번호가 오르지 않아, 저장 뒤 그대로 비워진다
  say('input',text,'자막을 키워 주세요');const sent=drafts.get('round').revision;
  say('change',text);assert.equal(drafts.get('round').revision,sent);
  ctx.clearDraft('round',sent);assert.equal(drafts.size,0);
  // 비운 뒤 다시 그리며 나온 change는 버리고, 새 칸은 빈 채로 남는다
  say('change',text);assert.equal(drafts.size,0);
  text.value='';ctx.restore(scope);assert.equal(text.value,'');
  // 남기는 사이 이어서 친 글은 새 초안이라 비우지 않는다
  say('input',text,'하나');const first=drafts.get('round').revision;say('input',text,'하나 더');ctx.clearDraft('round',first);
  assert.equal(drafts.get('round').values.text,'하나 더');
  // 고르는 칸, 날짜, 숫자, 파일과 체크는 지금처럼 change만으로도 기억한다
  for(const {node,value} of rest){drafts.clear();say('change',node,value);assert.equal(drafts.get('round').values[node.name],value,node.type);}
  const file={...field('files','file'),files:[{name:'a.jpg'}]};form.elements=[file];drafts.clear();ctx.remember({type:'change',target:file});assert.equal(drafts.get('round').values.files[0].name,'a.jpg');
  const tick={...field('ok','checkbox'),value:'yes',checked:true};form.elements=[tick];drafts.clear();ctx.remember({type:'change',target:tick});assert.equal(drafts.get('round').values.ok[0],'yes');
});
