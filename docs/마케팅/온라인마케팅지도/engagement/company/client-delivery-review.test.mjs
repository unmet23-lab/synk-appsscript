// 수령 확인 뒤 짧은 후기와 공개 동의(12-05). Node 기본 모듈만 쓴다(운영 컨테이너 Linux에서도 돈다).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {normalizeDeliveryReviewInput,customerDeliveryReview,staffDeliveryReview,deliveryReviewStamp} from './client-delivery-review.mjs';
import {pulseAutoReplyFacts} from './pulse-auto-reply.mjs';
import {deliveryReceiptView,dialogContent,projectView} from './public/pulse-app/views.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1cAAAAASUVORK5CYII=','base64');
const wait=ms=>new Promise(done=>setTimeout(done,ms));

async function fixture(t,options={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-delivery-review-'));
  const app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,schedule:false,backgroundJobsEnabled:false,...(options.clock?{clock:options.clock}:{})}),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const users={},tokens={};
  for(const [name,role,teamId]of [['owner','member','a'],['other','member','b']]){users[name]=app.store.createUser({name,email:name+'@review.test',role,teamId});tokens[name]=app.store.mint('session',users[name].id,{csrfToken:'test-csrf'},60);}
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.startsWith(join(tmpdir(),'synk-delivery-review-')));await rm(directory,{recursive:true,force:true});});
  async function request(path,{body,user='owner',customer,headers={},method=body===undefined?'GET':'POST'}={}){
    const response=await fetch(base+path,{method,headers:{...(customer?{Cookie:'synk_pulse_session='+customer.session}:user?{Cookie:'synk_company_session='+tokens[user]}:{}),...(body===undefined?{}:{Origin:app.origin,'X-CSRF-Token':'test-csrf',...(customer?{'X-Pulse-CSRF':customer.csrf}:{}),'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const bytes=Buffer.from(await response.arrayBuffer());return {status:response.status,text:bytes.toString(),data:response.headers.get('content-type')?.startsWith('application/json')&&bytes.length?JSON.parse(bytes):null};
  }
  let row=app.clientProjects.save(users.owner,{title:'합성 후기 검증',customerName:'합성고객실명',internalNotes:'PRIVATE-REVIEW-NOTES',contact:'PRIVATE-REVIEW-CONTACT 010-0000-0000'}).project;
  row=app.clientProjects.addVersion(users.owner,row.id,{revision:row.revision,kind:'preview',label:'승인 시안',url:'https://example.test/approved.mp4'}).project;
  const invite=app.clientProjects.invite(users.owner,row.id,{revision:row.revision}),customer=app.clientProjects.open(invite.invite);
  app.clientProjects.customerAction(customer.session,customer.csrf,{revision:customer.project.revision,action:'approve',versionId:customer.project.versions.at(-1).id});
  const mediaId=randomUUID(),media={id:mediaId,diskName:mediaId+'.png',fileName:'최종 표지.png',mimeType:'image/png',byteSize:png.length,sha256:createHash('sha256').update(png).digest('hex')};
  await mkdir(join(directory,'studio-media'));await writeFile(join(directory,'studio-media',media.diskName),png);
  row=app.clientProjects.project(users.owner,row.id);
  row=app.clientProjects.addVersion(users.owner,row.id,{revision:row.revision,kind:'final',label:'최종 표지',guide:'표지 이미지 사용 안내입니다.'},media).project;
  const id=row.id;
  const project=async(who=customer)=>(await request('/pulse/api/project',{customer:who})).data.project;
  async function staff(){const result=await request('/api/client-projects');assert.equal(result.status,200,result.text);return result.data.projects.find(item=>item.id===id);}
  async function confirm(){const p=await project();return request('/pulse/api/action',{customer,body:{action:'confirm_delivery',revision:p.revision,deliveryKey:p.closeout.deliveryKey,confirmed:true}});}
  async function review(input={},options={}){const p=await project(options.customer||customer);return request('/pulse/api/action',{customer:options.customer||customer,body:{action:'submit_delivery_review',deliveryKey:p.closeout.deliveryKey,expectedReviewUpdatedAt:p.closeout.review?.stamp||p.closeout.review?.updatedAt||'',helpfulPoint:'장면마다 바로 답을 받아서 편했어요.',...input},...options});}
  return {app,users,customer,id,request,project,staff,confirm,review};
}

test('후기 입력 정규화: 허용 칸 · 길이 · 공개 범위 · 브랜드명은 이름 공개일 때만',()=>{
  assert.deepEqual(normalizeDeliveryReviewInput({helpfulPoint:'  좋았어요  '}),{beforeWorry:'',helpfulPoint:'좋았어요',changeAfter:'',consent:'private',displayName:''});
  const bad=(input,message)=>assert.throws(()=>normalizeDeliveryReviewInput(input),error=>error.status===400&&error.message===message,JSON.stringify(input).slice(0,80));
  bad({helpfulPoint:'a',extra:1},'입력 내용을 다시 봐 주세요.');
  bad({helpfulPoint:'   '},'가장 도움이 됐던 점을 적어 주세요.');
  bad({},'가장 도움이 됐던 점을 적어 주세요.');
  bad({helpfulPoint:'a'.repeat(1001)},'가장 도움이 됐던 점은 1000자 안쪽으로 적어 주세요.');
  bad({helpfulPoint:'a',beforeWorry:'a'.repeat(601)},'처음 신경 쓰였던 점은 600자 안쪽으로 적어 주세요.');
  bad({helpfulPoint:'a',beforeWorry:3},'입력 내용을 다시 봐 주세요.');
  bad({helpfulPoint:'a',changeAfter:'a'.repeat(601)},'달라진 점은 600자 안쪽으로 적어 주세요.');
  bad({helpfulPoint:'a',consent:'public'},'공개 범위를 다시 골라 주세요.');
  bad({helpfulPoint:'a',consent:'named',displayName:' '},'공개할 브랜드 이름을 적어 주세요.');
  bad({helpfulPoint:'a',consent:'named',displayName:'a'.repeat(81)},'공개할 브랜드 이름은 80자 안쪽으로 적어 주세요.');
  assert.equal(normalizeDeliveryReviewInput({helpfulPoint:'a',consent:'anonymous',displayName:'남으면 안 되는 이름'}).displayName,'');
  assert.equal(normalizeDeliveryReviewInput({helpfulPoint:'a'.repeat(1000),beforeWorry:'b'.repeat(600),consent:'named',displayName:'c'.repeat(80)}).displayName.length,80);
});

test('수령 확인 전 · 미인증 · CSRF와 Origin · 낡은 묶음과 판은 후기를 남기지 못한다',async t=>{
  const f=await fixture(t);
  assert.equal((await f.project()).closeout.canReview,false);
  const early=await f.review();assert.equal(early.status,409,early.text);assert.equal(early.data.error,'수령 확인을 마친 뒤에 후기를 남길 수 있어요.');
  assert.equal((await f.confirm()).status,200);
  const p=await f.project();assert.equal(p.closeout.canReview,true);assert.equal(p.closeout.review,null);
  assert.equal((await f.request('/pulse/api/action',{body:{action:'submit_delivery_review',revision:p.revision,deliveryKey:p.closeout.deliveryKey,helpfulPoint:'a'}})).status,401);
  assert.equal((await f.review({},{headers:{'X-Pulse-CSRF':'bad'}})).status,403);
  assert.equal((await f.review({},{headers:{Origin:'https://evil.test'}})).status,403);
  assert.equal((await f.review({deliveryKey:'stale-bundle'})).status,409);
  assert.equal((await f.review({expectedReviewUpdatedAt:'2026-01-01T00:00:00.000Z'})).status,409);
  assert.equal((await f.review({expectedReviewUpdatedAt:undefined,revision:p.revision-1})).status,409);
  assert.equal((await f.review({expectedReviewUpdatedAt:undefined,revision:undefined})).status,400,'GA3: 스탬프와 판을 모두 빼면 거절');
  assert.equal((await f.review({internalNotes:'x'})).status,400);
  assert.equal((await f.project()).closeout.review,null,'막힌 요청은 아무것도 남기지 않는다');
});

test('v2 GA3 · GA4 · CA6: 판 없는 덮어쓰기 차단, 추가 최종본 시 이전 공개 동의 자동 철회, closeout.review만 선별 제외',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  // GA3: 비공개 후기 저장 후 expectedReviewUpdatedAt과 revision을 둘 다 뺀 저장은 400으로 막고 비공개를 보존한다.
  assert.equal((await f.review({consent:'private',helpfulPoint:'비공개 유지'})).status,200);
  const noGuard=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:(await f.project()).closeout.deliveryKey,helpfulPoint:'덮어쓰기',consent:'named',displayName:'유출금지'}});
  assert.equal(noGuard.status,400);
  assert.equal((await f.project()).closeout.review.consent,'private');
  // CA6: closeout.review는 빠지지만 strategy 등 다른 칸의 review 정보는 유지된다.
  const factsWithOtherReview=pulseAutoReplyFacts({...(await f.project()),studio:{strategy:{review:{status:'confirmed',note:'설계검토유지'}}}},null);
  assert.match(factsWithOtherReview,/설계검토유지/);
  assert.doesNotMatch(factsWithOtherReview,/비공개 유지/);
  // GA4: 이름 공개 후기를 남긴 뒤 직원이 최종 파일을 하나 더 올리면, 이전 묶음 후기의 공개 동의와 브랜드명이 즉시 비공개로 내려간다.
  assert.equal((await f.review({consent:'named',displayName:'달빛베이커리',helpfulPoint:'좋았어요'})).status,200);
  const curStaff=await f.staff();
  const added=f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:curStaff.revision,kind:'final',label:'추가 최종 파일',guide:'추가 파일 안내',url:'https://example.test/final-2.mp4'});
  assert.ok(added.project.id===f.id);
  const rawStored=f.app.clientProjects.project(f.users.owner,f.id);
  assert.equal(rawStored.deliveryReviews.length,1);
  assert.equal(rawStored.deliveryReviews[0].consent,'private');
  assert.equal(rawStored.deliveryReviews[0].displayName,'');
  assert.doesNotMatch(JSON.stringify(rawStored.deliveryReviews),/달빛베이커리/);
});

test('GA1 · CA1 · GA3: 비공개 후기는 자동 안내 모델 입력에서 빠지고, 직원 마감 뒤에도 후기 저장이 되며, 다른 창 동시 수정만 409로 막는다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const beforeClose=await f.project();
  // CA1: 고객이 후기 창을 열어 둔 채 직원이 프로젝트 마감(revision 증가)을 눌러도 묶음·후기 스탬프가 같으면 저장된다.
  const closed=await f.request('/api/client-projects/'+f.id+'/closeout',{body:{action:'close',revision:(await f.staff()).revision,deliveryKey:beforeClose.closeout.deliveryKey,confirmed:true}});
  assert.equal(closed.status,200,closed.text);
  const afterClose=await f.project();assert.ok(afterClose.revision>beforeClose.revision);
  const savedAfterClose=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:beforeClose.closeout.deliveryKey,expectedReviewUpdatedAt:'',beforeWorry:'비공개-초기걱정-비밀문구',helpfulPoint:'비공개-도움문구-비밀테스트',consent:'private'}});
  assert.equal(savedAfterClose.status,200,savedAfterClose.text);
  // GA1: customerSnapshot과 pulseAutoReplyFacts 어디에도 후기 원문(private 포함)이 들어가지 않는다.
  const snap=f.app.clientProjects.customerSnapshot(f.id);
  assert.equal('review' in (snap.closeout||{}),false,'customerSnapshot.closeout에서 review 제외');
  const factsFromSnap=pulseAutoReplyFacts(snap,null);
  const factsFromCustomer=pulseAutoReplyFacts(await f.project(),null);
  for(const facts of [factsFromSnap,factsFromCustomer]){
    assert.doesNotMatch(facts,/비공개-초기걱정-비밀문구|비공개-도움문구-비밀테스트|"consent"|"helpfulPoint"|"beforeWorry"/);
  }
  // GA3: 다른 창이 낡은 스탬프('')로 named를 덮어쓰려 하면 409로 막고 비공개 후기를 보존한다.
  const staleOverwrite=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:beforeClose.closeout.deliveryKey,expectedReviewUpdatedAt:'',helpfulPoint:'덮어쓰기 시도',consent:'named',displayName:'노출금지브랜드'}});
  assert.equal(staleOverwrite.status,409,staleOverwrite.text);
  assert.equal(staleOverwrite.data.error,'다른 창에서 후기가 바뀌었어요. 다시 열어 확인해 주세요.');
  const current=await f.project();assert.equal(current.closeout.review.consent,'private');assert.equal(current.closeout.review.displayName,'');assert.equal(current.closeout.review.helpfulPoint,'비공개-도움문구-비밀테스트');
});

test('수령 확인 직후 후기는 기본 비공개로 남고, 직원 초안은 공개하지 말라는 안내만 낸다 — 마감도 막지 않는다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  assert.equal((await f.staff()).closeout.canClose,true,'후기가 없어도 마감할 수 있다');
  const result=await f.review({beforeWorry:'처음이라 걱정했어요.'});assert.equal(result.status,200,result.text);
  const mine=result.data.project.closeout.review;assert.equal(mine.consent,'private');assert.equal(mine.displayName,'');assert.equal(mine.beforeWorry,'처음이라 걱정했어요.');assert.ok(mine.submittedAt);
  assert.deepEqual(Object.keys(mine).sort(),['beforeWorry','changeAfter','consent','displayName','helpfulPoint','stamp','submittedAt','updatedAt']);
  const staff=await f.staff();assert.equal(staff.closeout.review.caseStudyDraft.publishable,false);assert.equal(staff.closeout.review.consentLabel,'비공개(내부 참고용)');
  assert.equal(staff.closeout.review.caseStudyDraft.text,'비공개 후기예요. 내부 참고로만 보고 외부에 공개하지 마세요.');assert.equal(staff.closeout.canClose,true);assert.equal(staff.closeout.status,'ready');
  assert.ok(f.app.clientProjects.project(f.users.owner,f.id).history.some(entry=>entry.action==='고객 후기 남김'&&entry.actor==='customer'));
});

test('익명 공개 동의는 업종 이름만 쓴 초안을 만들고 실명 · 연락처를 싣지 않는다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const result=await f.review({consent:'anonymous',displayName:'버려질 이름',changeAfter:'문의가 늘었어요.'});assert.equal(result.status,200,result.text);assert.equal(result.data.project.closeout.review.displayName,'');
  const draft=(await f.staff()).closeout.review.caseStudyDraft;
  assert.equal(draft.publishable,true);assert.equal(draft.attribution,'고객님');assert.equal(draft.consentLabel,'업종·익명 공개 동의');
  assert.match(draft.text,/^\[고객님 후기 초안\]\n도움이 된 점: 장면마다 바로 답을 받아서 편했어요\.\n달라진 점: 문의가 늘었어요\.\n공개 동의: 업종·익명 공개 동의 \(\d{4}-\d{2}-\d{2}\)\n※ 익명 공개 동의예요\./);
  assert.doesNotMatch(JSON.stringify(draft),/합성고객실명|PRIVATE|010-|버려질 이름|합성 후기 검증/);
  // 업종이 있으면 사람을 가리키지 않는 업종 이름을 붙이고, 본문 안에 고객이 적은 상호·담당자명·승인자명·연락처·주소도 가린다(GA4 · v2 GA2).
  const row={customerName:'주식회사 달빛',title:'달빛 신제품 런칭',contact:'김담당 · owner@moon.test · 010-1234-5678',studio:{request:{answers:{kind:'place',name:'달빛 카페',company:'주식회사 달빛',contactName:'김담당',approverName:'이승인',email:'owner@moon.test',phone:'010-1234-5678',pageUrl:'https://moon.test/item'}}},deliveryReviews:[{deliveryKey:'k',beforeWorry:'주식회사달빛 김담당인데 첫 광고라 걱정했어요.',helpfulPoint:'이승인 팀장님도 만족했고 www.example.test 와 moon.co.kr 안내가 편했어요.',changeAfter:'owner@moon.test / 010-1234-5678 / 070-1111-2222 문의가 늘었어요.',consent:'anonymous',displayName:'',submittedAt:'2026-12-05T00:00:00Z',updatedAt:'2026-12-05T00:00:00Z'}]};
  const view=staffDeliveryReview(row,'k');assert.equal(view.caseStudyDraft.attribution,'매장·공간 고객님');
  assert.doesNotMatch(view.caseStudyDraft.text,/주식회사|달빛|김담당|이승인|010-1234-5678|070-1111-2222|owner@moon\.test|www\.example\.test|moon\.co\.kr/);
  assert.match(view.caseStudyDraft.text,/\[비공개\]/);
  assert.match(view.caseStudyDraft.text,/※ 익명 공개 동의예요\. 게시 전 본문에 상호나 개인정보가 남지 않았는지 한 번 더 확인해 주세요\./);
  assert.equal(staffDeliveryReview({...row,studio:{request:{answers:{kind:'<script>'}}}},'k').caseStudyDraft.attribution,'고객님');
  assert.equal(staffDeliveryReview(row,'other'),null);assert.equal(customerDeliveryReview(row,null),null);
});

test('브랜드명 공개는 이름이 있어야 하고, 이름으로 초안을 만든다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const empty=await f.review({consent:'named',displayName:'  '});assert.equal(empty.status,400);assert.equal(empty.data.error,'공개할 브랜드 이름을 적어 주세요.');
  assert.equal((await f.review({consent:'named'})).status,400);
  const result=await f.review({consent:'named',displayName:'  달빛 베이커리 '});assert.equal(result.status,200,result.text);assert.equal(result.data.project.closeout.review.displayName,'달빛 베이커리');
  const draft=(await f.staff()).closeout.review.caseStudyDraft;assert.equal(draft.publishable,true);assert.equal(draft.attribution,'달빛 베이커리');assert.equal(draft.consentLabel,'브랜드명 공개 동의');
  assert.match(draft.text,/^\[달빛 베이커리 후기 초안\]\n도움이 된 점: /);assert.doesNotMatch(draft.text,/처음 걱정|달라진 점/,'비운 선택 문항은 줄을 만들지 않는다');
});

test('동의를 거두면(이름 공개 → 비공개) 브랜드명이 지워지고 초안이 비공개로 바뀌며 처음 남긴 때는 그대로다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const first=(await f.review({consent:'named',displayName:'달빛 베이커리'})).data.project.closeout.review;
  await wait(15);
  const second=await f.review({consent:'private',displayName:'달빛 베이커리',helpfulPoint:'고친 글'});assert.equal(second.status,200,second.text);
  const mine=second.data.project.closeout.review;assert.equal(mine.consent,'private');assert.equal(mine.displayName,'');assert.equal(mine.helpfulPoint,'고친 글');
  assert.equal(mine.submittedAt,first.submittedAt);assert.ok(Date.parse(mine.updatedAt)>Date.parse(first.updatedAt));
  const stored=f.app.clientProjects.project(f.users.owner,f.id);assert.equal(stored.deliveryReviews.length,1);assert.equal(stored.deliveryReviews[0].displayName,'');assert.doesNotMatch(JSON.stringify(stored.deliveryReviews),/달빛/);
  assert.ok(stored.history.some(entry=>entry.action==='고객 후기 수정'));
  const staff=await f.staff();assert.equal(staff.closeout.review.caseStudyDraft.publishable,false);assert.doesNotMatch(JSON.stringify(staff.closeout.review),/달빛/);
});

test('직원 · 다른 손님은 후기를 남기거나 고칠 수 없고, 고객 응답에는 초안 · 내부 메모가 없다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const p=await f.project(),body={action:'submit_delivery_review',revision:p.revision,deliveryKey:p.closeout.deliveryKey,helpfulPoint:'위조'};
  assert.equal((await f.request('/pulse/api/action',{body})).status,401,'직원 세션으로 손님 길을 부를 수 없다');
  assert.notEqual((await f.request('/api/client-projects/'+f.id+'/closeout',{body})).status,200,'직원 마감 길은 후기를 받지 않는다');
  // 다른 프로젝트의 손님은 수령 확인까지 마친(canReview=true) 상태여도 남의 묶음 열쇠로는 남길 수 없다(CA3).
  let other=f.app.clientProjects.save(f.users.owner,{title:'다른 방',customerName:'다른 손님'}).project;
  other=f.app.clientProjects.addVersion(f.users.owner,other.id,{revision:other.revision,kind:'preview',label:'다른 시안',url:'https://example.test/other.mp4'}).project;
  const otherInvite=f.app.clientProjects.invite(f.users.owner,other.id,{revision:other.revision}),stranger=f.app.clientProjects.open(otherInvite.invite);
  f.app.clientProjects.customerAction(stranger.session,stranger.csrf,{revision:stranger.project.revision,action:'approve',versionId:stranger.project.versions.at(-1).id});
  other=f.app.clientProjects.project(f.users.owner,other.id);
  other=f.app.clientProjects.addVersion(f.users.owner,other.id,{revision:other.revision,kind:'final',label:'다른 최종',guide:'안내',url:'https://example.test/other-final.mp4'}).project;
  const strangerProj=(await f.request('/pulse/api/project',{customer:stranger})).data.project;
  assert.equal((await f.request('/pulse/api/action',{customer:stranger,body:{action:'confirm_delivery',revision:strangerProj.revision,deliveryKey:strangerProj.closeout.deliveryKey,confirmed:true}})).status,200);
  assert.equal((await f.request('/pulse/api/project',{customer:stranger})).data.project.closeout.canReview,true);
  const forged=await f.request('/pulse/api/action',{customer:stranger,body:{action:'submit_delivery_review',expectedReviewUpdatedAt:'',deliveryKey:p.closeout.deliveryKey,helpfulPoint:'위조'}});assert.equal(forged.status,409,forged.text);
  assert.equal((await f.project()).closeout.review,null);
  assert.equal((await f.review({consent:'named',displayName:'달빛'})).status,200);
  const customer=await f.request('/pulse/api/project',{customer:f.customer});
  assert.doesNotMatch(customer.text,/caseStudyDraft|attribution|consentLabel|PRIVATE-REVIEW|internalNotes|summaryText|requestText|remindAfterDays|pendingRequests|lastClosure|nextContactDate|followUpHistory/);
  assert.equal(customer.data.project.closeout.review.displayName,'달빛');
  const staffView=await f.staff();assert.equal(staffView.closeout.review.caseStudyDraft.attribution,'달빛');
  assert.equal((await f.request('/api/client-projects',{user:'other'})).data.projects.some(item=>item.id===f.id),false,'다른 팀 직원에게 후기가 보이지 않는다');
});

test('고객 화면: 수령 확인 뒤 후기 단추와 대화상자는 글을 이스케이프하고 비공개가 기본이다',()=>{
  const closeout={deliveryKey:'k<1>',files:[{id:'f',label:'영상'}],receipt:{confirmedAt:'2026-12-05T00:00:00Z'},canConfirm:false,canReview:true,review:null};
  const p={id:'p',revision:3,stage:'delivered',versions:[{id:'f',guide:'안내'}],messages:[],closeout};
  assert.match(deliveryReceiptView({project:p,mode:'customer'}),/data-action="open-delivery-review">짧은 후기 남기기</);
  assert.doesNotMatch(deliveryReceiptView({project:p,mode:'staff'}),/open-delivery-review/);
  assert.doesNotMatch(deliveryReceiptView({project:{...p,closeout:{...closeout,canReview:false}},mode:'customer'}),/open-delivery-review/);
  assert.match(deliveryReceiptView({project:{...p,closeout:{...closeout,review:{consent:'private'}}},mode:'customer'}),/남긴 후기 보기/);
  const fresh=dialogContent('delivery-review',{justConfirmed:true,deliveryKey:'k"><script>',review:null});
  assert.match(fresh,/수령 확인을 마쳤어요/);assert.match(fresh,/나중에 할게요/);assert.match(fresh,/>후기 남기기</);
  assert.match(fresh,/data-form="delivery-review" data-id="k&quot;&gt;&lt;script&gt;" data-review-stamp=""/);assert.ok(!fresh.includes('<script>'));
  assert.match(fresh,/name="consent" value="private" checked/);assert.doesNotMatch(fresh,/value="(anonymous|named)" checked/);
  assert.match(fresh,/data-review-display-name hidden><span|data-review-display-name hidden>/);assert.match(fresh,/name="helpfulPoint" rows="3" maxlength="1000" required/);
  assert.match(fresh,/name="beforeWorry" rows="3" maxlength="600" ></);assert.match(fresh,/name="displayName" type="text" maxlength="80" value="" >/);
  const edit=dialogContent('delivery-review',{justConfirmed:false,deliveryKey:'k',review:{beforeWorry:'</textarea><img src=x onerror=1>',helpfulPoint:'<b>좋음</b>',changeAfter:'',consent:'named',displayName:'"><svg onload=1>',updatedAt:'2026-12-05T01:00:00Z'}});
  assert.match(edit,/남긴 후기를 고칠까요\?/);assert.match(edit,/>닫기</);assert.match(edit,/후기 저장하기/);
  assert.match(edit,/data-review-stamp="2026-12-05T01:00:00Z"/);
  assert.ok(!edit.includes('<img')&&!edit.includes('<svg')&&!edit.includes('<b>좋음'));assert.match(edit,/&lt;\/textarea&gt;&lt;img/);
  assert.match(edit,/value="named" checked/);assert.match(edit,/data-review-display-name >/);assert.match(edit,/value="&quot;&gt;&lt;svg onload=1&gt;" required/);
});

function staffFixture(review,{serverReview=review,apiError=null}={}){
  const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
  const makeProject=(rev,version=7)=>({id,revision:version,title:'로컬 후기',ownerId:'owner',teamId:'team',stage:'delivered',versions:[],messages:[],closeout:{deliveryKey:'bundle',files:[{id:'final',label:'최종 영상'}],deliveredAt:'2026-12-01T00:00:00Z',receipt:{confirmedAt:'2026-12-02T00:00:00Z'},remindAfterDays:3,dueDate:'',overdue:false,status:'ready',statusLabel:'마감할 수 있음',pendingRequests:0,nextContactDate:'',canClose:true,canEdit:true,checks:[],closure:null,lastClosure:null,summaryText:'요약',requestText:'요청',review:rev}});
  const project=makeProject(review,7);
  let apiCalls=0,nextServerReview=serverReview,nextApiError=apiError;
  const nodes=new Map(),element={innerHTML:'',querySelectorAll:()=>[],contains:()=>false,focus(){},scrollIntoView(){}};nodes.set('client-closeout-'+id,element);
  const context=vm.createContext({console,queueMicrotask,URL,URLSearchParams,Date,Intl,structuredClone,escape:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),location:new URL('http://localhost:64046/?tab=workroom&section=clients'),history:{replaceState(){}},state:{user:{id:'owner',role:'member',teamId:'team'},tab:'workroom'},wr:{view:'clients'},document:{activeElement:null,querySelector:()=>null,querySelectorAll:()=>[],getElementById:key=>nodes.get(key),addEventListener(){}},window:{scrollX:0,scrollY:0,scrollTo(){}},requestAnimationFrame(){},render(){},selectWorkspaceView(){},notify(){},async api(path){apiCalls++;if(nextApiError)throw nextApiError;if(path==='/api/client-projects')return {projects:[makeProject(nextServerReview,nextServerReview===review?7:8)],canWrite:true,members:[],reviewers:[],stages:{delivered:'납품'}};if(path==='/api/client-workflow')return {items:[],projectGroups:[]};return new Promise(()=>{});}});
  for(const name of ['client-projects.js','client-closeout.js'])vm.runInContext(readFileSync(new URL('public/'+name,import.meta.url),'utf8'),context);
  Object.assign(context,{id,other,project});const run=code=>vm.runInContext(code,context);
  run('clientDesk.userId="owner";clientDesk.id=id;clientDesk.data={projects:[project],canWrite:true,members:[],reviewers:[],stages:{delivered:"납품"}};ccloseIdentity()');
  return {context,run,element,getApiCalls:()=>apiCalls,setServerReview:rev=>{nextServerReview=rev;},setApiError:err=>{nextApiError=err;}};
}
const reviewOf=(consent,extra={})=>{const row={studio:{request:{answers:{kind:'food'}}},deliveryReviews:[{deliveryKey:'bundle',beforeWorry:'<script>걱정</script>',helpfulPoint:'<img src=x onerror=1>도움',changeAfter:'',consent,displayName:consent==='named'?'<b>달빛</b>':'',submittedAt:'2026-12-03T00:00:00Z',updatedAt:'2026-12-04T00:00:00Z',...extra}]};return staffDeliveryReview(row,'bundle');};

test('직원 마감 카드: 비공개는 복사 단추가 없고, 익명 · 이름 공개는 복사 전 서버 최신 동의를 재확인하며 철회 시 복사를 차단한다(GA2)',async()=>{
  const hidden=staffFixture(reviewOf('private')),privateHtml=hidden.run('ccloseContents(project)');
  assert.match(privateHtml,/class="cclose-review"/);assert.match(privateHtml,/비공개\(내부 참고용\)/);assert.match(privateHtml,/외부에 공개하지 마세요/);
  assert.doesNotMatch(privateHtml,/copy-review/);assert.match(privateHtml,/&lt;script&gt;걱정/);assert.ok(!privateHtml.includes('<script>')&&!privateHtml.includes('<img'));
  hidden.context.navigator={clipboard:{async writeText(){throw new Error('must not copy private');}}};assert.equal(await hidden.run('ccloseCopyReview(id)'),false);
  for(const consent of ['anonymous','named']){
    const f=staffFixture(reviewOf(consent)),html=f.run('ccloseContents(project)'),copies=[];
    assert.match(html,/data-closeout-action="copy-review"/,consent);assert.match(html,/후기 카드 초안 복사/);assert.ok(!html.includes('<b>달빛')&&!html.includes('<img'),consent);
    assert.match(html,consent==='named'?/\[&lt;b&gt;달빛&lt;\/b&gt; 후기 초안\]/:/\[음료·식품 고객님 후기 초안\]/);
    f.context.navigator={clipboard:{async writeText(value){copies.push(value);}}};assert.equal(await f.run('ccloseCopyReview(id)'),true);
    assert.ok(f.getApiCalls()>=1,'복사 전 서버 최신 상태 확인');
    assert.equal(copies[0],f.run('project.closeout.review.caseStudyDraft.text'));assert.match(f.element.innerHTML,/후기 카드 초안을 복사했어요/);
    f.context.navigator.clipboard.writeText=async()=>{throw new Error('denied');};assert.equal(await f.run('ccloseCopyReview(id)'),false);assert.match(f.element.innerHTML,/직접 긁어서/);
    let finish;f.context.navigator.clipboard.writeText=()=>new Promise(done=>finish=done);const pending=f.run('ccloseCopyReview(id)');await wait(5);f.run('clientDesk.id=other');finish();assert.equal(await pending,false,'다른 프로젝트로 옮기면 복사 완료를 알리지 않는다');
  }
  // GA2: 직원이 이름 공개 카드를 열어 둔 사이 고객이 비공개로 철회하면, 복사 버튼을 눌러도 클립보드에 쓰지 않고 화면을 비공개로 갱신한다.
  const revoked=staffFixture(reviewOf('named'),{serverReview:reviewOf('private')});
  let copiedRevoked=false;
  revoked.context.navigator={clipboard:{async writeText(){copiedRevoked=true;}}};
  assert.equal(await revoked.run('ccloseCopyReview(id)'),false);
  assert.equal(copiedRevoked,false,'철회된 초안은 클립보드에 쓰지 않는다');
  assert.match(revoked.element.innerHTML,/공개 동의가 바뀌어 복사하지 않았어요/);
  // 설계 검토 A-1: 복사 확인 응답으로 clientDesk.data를 직접 덮지 않고, 정식 새로고침(clientDeskLoad)이 끝난 뒤 화면이 비공개로 바뀐다.
  await wait(5);
  assert.equal(revoked.run('clientDesk.loading'),false);
  assert.equal(revoked.run('ccloseProject(id).closeout.review.consent'),'private');
  assert.doesNotMatch(revoked.run('ccloseContents(ccloseProject(id))'),/copy-review/);
  // 서버 확인 실패 시에도 낡은 캐시 초안을 복사하지 않는다.
  const offline=staffFixture(reviewOf('named'),{apiError:new Error('offline')});
  let copiedOffline=false;
  offline.context.navigator={clipboard:{async writeText(){copiedOffline=true;}}};
  assert.equal(await offline.run('ccloseCopyReview(id)'),false);
  assert.equal(copiedOffline,false);
  assert.match(offline.element.innerHTML,/최신 동의 상태를 확인하지 못해 복사하지 않았어요/);
  // v2 GA1 + CA2: 복사 요청 응답(named)보다 최신 새로고침(private)이 먼저 적용되면, 늦은 named 응답이 상태를 되돌리거나 복사하지 못한다.
  const raced=staffFixture(reviewOf('named'));
  let resolveStale=null,copiedRaced=false;
  raced.context.navigator={clipboard:{async writeText(){copiedRaced=true;}}};
  raced.context.api=()=>new Promise(resolve=>{resolveStale=resolve;});
  const copyPromise=raced.run('ccloseCopyReview(id)');
  await wait(5);
  // 그사이 최신 새로고침이 revision 8 + private 후기로 반영된다(clientDesk.request 증가)
  raced.run('clientDesk.request++;clientDesk.data.projects=[{...project,revision:8,closeout:{...project.closeout,review:'+JSON.stringify(reviewOf('private',{updatedAt:'2026-12-05T02:00:00Z'}))+'}}];clientCloseoutProjectsLoaded();cclosePaint(id);');
  resolveStale({projects:[raced.run('project')],canWrite:true,members:[],reviewers:[],stages:{delivered:'납품'}});
  assert.equal(await copyPromise,false,'늦은 named 응답은 복사 중단');
  assert.equal(copiedRaced,false,'철회된 초안 클립보드 차단');
  assert.equal(raced.run('ccloseProject(id).closeout.review.consent'),'private','최신 private 상태 유지');
  assert.doesNotMatch(raced.element.innerHTML,/후기 카드 초안을 복사했어요/,'CA2: 비공개 전환 시 이전 복사 완료 문구 제거');
  const none=staffFixture(null);assert.doesNotMatch(none.run('ccloseContents(project)'),/cclose-review/);
});

test('고객 화면 실제 실행(CA2 · GA3 · CA3): 수령 확인 뒤 후기 자동 열기 · 동의 토글 · 다른 창 초안 격리 · CSS 형제 선택자',async()=>{
  const appSrc=readFileSync(new URL('public/pulse-app/app.mjs',import.meta.url),'utf8');
  const cssSrc=readFileSync(new URL('public/pulse-app/film.css',import.meta.url),'utf8');
  // CA3: .sx-receipt는 문단이고 후기 단추는 형제이므로 형제 선택자(.sx-receipt+.sx-review-open)를 쓴다.
  assert.match(cssSrc,/\.sx-receipt\+\.sx-review-open\{/);
  assert.doesNotMatch(cssSrc,/\.sx-receipt \.sx-review-open/);
  // CA2: app.mjs의 draftKey · syncReviewName · openDeliveryReview · afterReceipt를 실제 실행한다.
  const slice=(start,end)=>{const a=appSrc.indexOf(start),b=appSrc.indexOf(end,a);assert.ok(a>=0&&b>a,start);return appSrc.slice(a,b);};
  const snippet=[
    slice('const identity=()=>','const latestPreview='),
    slice('function syncReviewName(','function closeDialog('),
    slice('async function mutate(','function studioAction('),
    '({draftKey,syncReviewName,openDeliveryReview,afterReceipt,mutate});',
  ].join('\n');
  const opened=[],drafts=new Map(),notices=[];
  let closed=0,activeForm=null,rendered=0;
  const ctx={
    s:{mode:'customer',user:null,project:{id:'p1',revision:5,closeout:{deliveryKey:'dk1',canReview:false,review:null}},workflow:[]},
    drafts,busy:false,loading:false,epoch:1,
    editable:()=>true,projectStamp:()=>({epoch:1,id:'p1',user:null}),current:()=>true,setBusy(){},clearDraft(){},
    accept:result=>{if(result?.project)ctx.s.project=result.project;},
    t:x=>x,notice:m=>notices.push(m),render:()=>{rendered++;},showMutationError(){},connectionExpired(){},loadProject(){},
    dialog:{querySelector:sel=>sel==='form[data-form="delivery-review"]'?activeForm:null},
    openDialog:(type,item)=>{opened.push({type,item});},
    closeDialog:()=>{closed++;},
  };
  const api=vm.runInNewContext(snippet,ctx);
  // 1) mutate 실제 실행: confirm_delivery 응답(canReview=true, review=null)을 accept한 뒤 afterReceipt가 delivery-review를 자동으로 연다.
  const ok=await api.mutate(async()=>({project:{id:'p1',revision:6,closeout:{deliveryKey:'dk1',canReview:true,review:null}}}),{message:'수령 확인을 남겼어요.',after:api.afterReceipt});
  assert.equal(ok,true);assert.equal(opened.length,1);assert.equal(opened[0].type,'delivery-review');assert.equal(opened[0].item.justConfirmed,true);assert.equal(closed,0);assert.equal(rendered,1);
  // 2) 이미 후기가 있으면 afterReceipt는 창을 닫는다.
  ctx.s.project.closeout.review={consent:'private',updatedAt:'2026-12-05T01:00:00Z'};
  api.afterReceipt();
  assert.equal(opened.length,1);assert.equal(closed,1);
  // 3) GA3: 첫 창 미저장 초안(stamp='')은 다른 창에서 저장된 review(stamp='T1')로 다시 열 때 지워지고 복원 키도 다르다.
  const oldForm={dataset:{form:'delivery-review',id:'dk1',reviewStamp:''}};
  const newForm={dataset:{form:'delivery-review',id:'dk1',reviewStamp:'2026-12-05T01:00:00Z'}};
  assert.notEqual(api.draftKey(oldForm),api.draftKey(newForm));
  drafts.set(api.draftKey(oldForm),{values:{consent:'named',displayName:'옛브랜드'},revision:1});
  api.openDeliveryReview(false);
  assert.equal(drafts.has(api.draftKey(oldForm)),false,'이전 스탬프의 미저장 초안 제거');
  assert.equal(opened.at(-1).item.review.consent,'private');
  // 4) syncReviewName: named 선택 시에만 브랜드명 칸을 보이고 required=true로 만든다.
  const nameInput={required:false},box={hidden:true,querySelector:()=>nameInput};
  let checkedConsent='private';
  const mockForm={querySelector:sel=>sel==='[data-review-display-name]'?box:sel==='input[name="consent"]:checked'?{value:checkedConsent}:null};
  api.syncReviewName(mockForm);assert.equal(box.hidden,true);assert.equal(nameInput.required,false);
  checkedConsent='named';api.syncReviewName(mockForm);assert.equal(box.hidden,false);assert.equal(nameInput.required,true);
  checkedConsent='anonymous';api.syncReviewName(mockForm);assert.equal(box.hidden,true);assert.equal(nameInput.required,false);
  // v2 GA5: 의뢰서 없이 만든 프로젝트의 고객 납품 화면(deliveryRoom)에도 수령 확인 뒤 후기 단추가 나온다.
  const legacyProject={id:'p-legacy',revision:3,title:'직접 만든 프로젝트',stage:'delivered',versions:[{id:'f1',kind:'final',label:'최종본',url:'https://example.test/f.mp4',guide:'안내',createdAt:'2026-12-05T00:00:00Z'}],messages:[],closeout:{deliveryKey:'dk-legacy',files:[{id:'f1',label:'최종본'}],receipt:{confirmedAt:'2026-12-05T00:00:00Z'},canConfirm:false,canReview:true,review:null}};
  const legacyHtml=projectView({project:legacyProject,mode:'customer',tab:'history',live:{notifications:[]},demo:false});
  assert.match(legacyHtml,/data-action="open-delivery-review">짧은 후기 남기기</,'의뢰서 없는 프로젝트 납품 탭에도 후기 단추 표시');
  const legacyEditHtml=projectView({project:{...legacyProject,closeout:{...legacyProject.closeout,review:{consent:'private'}}},mode:'customer',tab:'history',live:{notifications:[]},demo:false});
  assert.match(legacyEditHtml,/data-action="open-delivery-review">남긴 후기 보기</);
});

test('v2-r2 GA2 · GA4 · GA6: www. 도메인 전자우편은 통째로 가리고, 등록 주소의 경로 낱말은 남기며, brand.co 같은 짧은 끝 이름도 가린다',()=>{
  const anonymous=(answers,helpfulPoint)=>staffDeliveryReview({studio:{request:{answers:{kind:'food',...answers}}},deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'anonymous',displayName:'',submittedAt:'2026-12-05T00:00:00Z',updatedAt:'2026-12-05T00:00:00Z'}]},'k').caseStudyDraft.text;
  // GA2: 의뢰서에 없는 전자우편이라도 www. 도메인 앞부분까지 함께 가린다.
  const mail=anonymous({},'ella.kim@www.example.test 로 연락받았어요. mailto:ella.kim@www.example.test 도 같아요.');
  assert.doesNotMatch(mail,/ella\.kim|ella|@|example/);assert.match(mail,/도움이 된 점: \[비공개\] 로 연락받았어요\. \[비공개\] 도 같아요\./);
  const query=anonymous({},'https://www.example.test/p?mail=a@b.com 에서 봤어요.');
  assert.match(query,/도움이 된 점: \[비공개\] 에서 봤어요\./);assert.doesNotMatch(query,/example|mail=|a@b/);
  // GA4: 등록 주소 경로(/ai)가 본문의 평범한 낱말 AI를 가리지 않는다. 호스트 이름은 가린다.
  const path=anonymous({pageUrl:'https://brand.test/ai'},'AI로 만든 영상이 좋았어요. brand.test 에도 올렸어요.');
  assert.match(path,/도움이 된 점: AI로 만든 영상이 좋았어요\. \[비공개\] 에도 올렸어요\./);
  assert.match(anonymous({pageUrl:'https://www.brand.test/shop'},'shop 메뉴와 brand.test 안내가 좋았어요.'),/도움이 된 점: shop 메뉴와 \[비공개\] 안내가 좋았어요\./);
  // GA6: 물음표가 붙은 등록 주소에서도 호스트 이름(brand.co)을 뽑아 가린다. 본문 주소 규칙도 .co를 안다.
  assert.match(anonymous({pageUrl:'https://brand.co?from=pulse'},'brand.co에 올렸어요.'),/도움이 된 점: \[비공개\]에 올렸어요\./);
  assert.match(anonymous({},'shop.studio 와 our.co 에 올렸어요.'),/도움이 된 점: \[비공개\] 와 \[비공개\] 에 올렸어요\./);
  // 결합 구분자 없는 빗금은 나누지 않고, 띄어진 빗금은 나눈다.
  assert.match(anonymous({contactName:'김담당 / 박실장'},'김담당과 박실장이 도와줬어요. 1/2 분량이었어요.'),/도움이 된 점: \[비공개\]과 \[비공개\]이 도와줬어요\. 1\/2 분량이었어요\./);
});

test('v2-r2 GA3 · GA7: 후속 시안은 기존 후기 동의를 건드리지 않고, 묶음이 바뀌어도 이미 남긴 후기는 그 묶음 수정 시각으로 고칠 수 있다',async t=>{
  // GA3: 이름 공개 후기 뒤 후속 시안을 올려도 동의 · 브랜드명 · 수정 시각이 그대로다. 그 뒤에도 원래 묶음 후기를 철회할 수 있다.
  {
    const f=await fixture(t);assert.equal((await f.confirm()).status,200);
    const key1=(await f.project()).closeout.deliveryKey;
    assert.equal((await f.review({consent:'named',displayName:'달빛베이커리',helpfulPoint:'좋았어요'})).status,200);
    const before=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews[0];
    const staffRow=await f.staff();
    f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'preview',label:'후속 시안',url:'https://example.test/follow-up.mp4'});
    const after=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews;
    assert.equal(after.length,1);assert.equal(after[0].consent,'named');assert.equal(after[0].displayName,'달빛베이커리');assert.equal(after[0].updatedAt,before.updatedAt);
    assert.notEqual((await f.project()).closeout.deliveryKey,key1,'후속 시안으로 묶음 열쇠가 바뀐다');
    const revoke=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:key1,expectedReviewUpdatedAt:deliveryReviewStamp(before),helpfulPoint:'좋았어요',consent:'private'}});
    assert.equal(revoke.status,200,revoke.text);
    const revoked=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews;
    assert.equal(revoked.length,1);assert.equal(revoked[0].deliveryKey,key1);assert.equal(revoked[0].consent,'private');assert.equal(revoked[0].displayName,'');
  }
  // GA7: 최종 파일 추가로 key2가 되고 고객이 key2를 수령 확인한 뒤에도 key1 후기를 key1 수정 시각으로 고친다(key2를 덮지 않음).
  {
    const f=await fixture(t);assert.equal((await f.confirm()).status,200);
    const key1=(await f.project()).closeout.deliveryKey;
    assert.equal((await f.review({consent:'anonymous',helpfulPoint:'첫 묶음 후기'})).status,200);
    const staffRow=await f.staff();
    f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'final',label:'추가 최종 파일',guide:'추가 파일 안내',url:'https://example.test/final-2.mp4'});
    const key2=(await f.project()).closeout.deliveryKey;assert.notEqual(key2,key1);
    const send=body=>f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',helpfulPoint:'바꾼 후기',...body}});
    // 아직 수령 확인하지 않은 key2와 없는 묶음 열쇠의 새 후기는 여전히 409다.
    assert.equal((await send({deliveryKey:key2,expectedReviewUpdatedAt:'',consent:'private'})).status,409);
    assert.equal((await send({deliveryKey:'no-such-bundle',expectedReviewUpdatedAt:'',consent:'private'})).status,409);
    assert.equal((await f.confirm()).status,200);
    assert.equal((await f.review({consent:'private',helpfulPoint:'둘째 묶음 후기'})).status,200);
    assert.equal((await send({deliveryKey:'no-such-bundle',expectedReviewUpdatedAt:'',consent:'private'})).status,409);
    const stored=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews,old=stored.find(entry=>entry.deliveryKey===key1),second=stored.find(entry=>entry.deliveryKey===key2);
    assert.equal(old.consent,'private','새 최종본으로 이전 묶음 공개 동의는 먼저 내려가 있다');
    // 낡은 수정 시각은 409, 현재 수정 시각은 200.
    assert.equal((await send({deliveryKey:key1,expectedReviewUpdatedAt:'1999-01-01T00:00:00.000Z',consent:'named',displayName:'달빛'})).status,409);
    const changed=await send({deliveryKey:key1,expectedReviewUpdatedAt:deliveryReviewStamp(old),consent:'named',displayName:'달빛'});
    assert.equal(changed.status,200,changed.text);
    const now=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews;
    assert.equal(now.length,2);
    const nowOld=now.find(entry=>entry.deliveryKey===key1),nowSecond=now.find(entry=>entry.deliveryKey===key2);
    assert.equal(nowOld.id,old.id);assert.equal(nowOld.consent,'named');assert.equal(nowOld.displayName,'달빛');assert.equal(nowOld.helpfulPoint,'바꾼 후기');assert.equal(nowOld.submittedAt,old.submittedAt);
    assert.deepEqual(nowSecond,second,'지금 묶음 후기는 그대로다');
    assert.equal((await f.project()).closeout.review.helpfulPoint,'둘째 묶음 후기','고객 화면은 지금 묶음 후기를 보여 준다');
  }
});

test('설계 검토 B-1 · B-2 · B-3 · B-4: 계정 주소 · 자체 도메인 · 결합 연락처 · SNS 계정 · 국제 전화를 가리고, 평범한 낱말과 문장 마침표는 남긴다',()=>{
  const anonymous=(row,answers,helpfulPoint)=>staffDeliveryReview({...row,studio:{request:{answers:{kind:'food',...answers}}},deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'anonymous',displayName:'',submittedAt:'2026-12-05T00:00:00Z',updatedAt:'2026-12-05T00:00:00Z'}]},'k').caseStudyDraft.text.split('\n')[1];
  // B-1: SNS · 스토어 계정 경로와 자체 도메인 첫 라벨은 가리고, 일반 사이트 경로(/ai)는 쪼개지 않는다.
  assert.equal(anonymous({},{pageUrl:'https://instagram.com/moonlight_bakery'},'moonlight_bakery 계정을 보고 연락했어요.'),'도움이 된 점: [비공개] 계정을 보고 연락했어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.instagram.com/@moonlight_bakery/'},'moonlight_bakery 계정이요.'),'도움이 된 점: [비공개] 계정이요.');
  assert.equal(anonymous({},{pageUrl:'https://smartstore.naver.com/moonlight'},'moonlight 스토어 문의가 늘었어요.'),'도움이 된 점: [비공개] 스토어 문의가 늘었어요.');
  assert.equal(anonymous({},{pageUrl:'https://moonlightbakery.co.kr'},'moonlightbakery 사이트에 AI 영상을 걸었어요.'),'도움이 된 점: [비공개] 사이트에 AI 영상을 걸었어요.');
  assert.equal(anonymous({},{pageUrl:'https://brand.test/ai'},'AI 영상과 brand 이야기가 좋았어요.'),'도움이 된 점: AI 영상과 brand 이야기가 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://instagram.com/reels/abc123'},'reels 형식이 좋았어요.'),'도움이 된 점: reels 형식이 좋았어요.','예약 경로는 계정으로 보지 않는다');
  // B-2: 이름과 연락처가 한 칸에 붙어 있어도 이름만 뽑아 가린다. 제목은 일반 공백으로 쪼개지 않는다.
  for(const contact of ['홍길동 010-1234-5678','홍길동/hong@brand.kr','홍길동(마케팅팀)'])assert.equal(anonymous({contact},{},'홍길동 님이 끝까지 챙겨 줬어요.'),'도움이 된 점: [비공개] 님이 끝까지 챙겨 줬어요.',contact);
  assert.equal(anonymous({contact:'홍길동 팀장'},{},'팀장 홍길동 님 덕분이에요.'),'도움이 된 점: 팀장 [비공개] 님 덕분이에요.','직책 낱말만 따로 가리지 않는다');
  assert.equal(anonymous({title:'AI 제품 소개 영상'},{},'AI 제품 영상이 좋았어요.'),'도움이 된 점: AI 제품 영상이 좋았어요.');
  // B-3: 본문의 SNS 계정과 +82 (0) 국제 전화 표기.
  assert.equal(anonymous({},{},'@moonlight_bakery 로 DM 주시거나 +82 (0)10-1234-5678 로 전화 주세요.'),'도움이 된 점: [비공개] 로 DM 주시거나 [비공개] 로 전화 주세요.');
  // B-4: 영문 토큰은 낱말 경계로만, 문장 마침표(great.So)는 남기고, 주소 뒤 한글 조사는 보존한다.
  assert.equal(anonymous({},{email:'info@brand.kr'},'information 정리가 좋았고 info 님도 친절했어요.'),'도움이 된 점: information 정리가 좋았고 [비공개] 님도 친절했어요.');
  assert.equal(anonymous({},{},'It was great.So we booked again.'),'도움이 된 점: It was great.So we booked again.');
  assert.equal(anonymous({},{},'https://brand.co에서 봤어요.'),'도움이 된 점: [비공개]에서 봤어요.');
  assert.equal(anonymous({},{},'brand.co에서도 봤어요.'),'도움이 된 점: [비공개]에서도 봤어요.');
});

test('v2-r3 GA2 · GA3 · GA4 · GA5 · GA6 · GA7: 한글 주소 통째 가리기, 도메인 뒤 조사, 유튜브 경로, 등록 도메인 라벨, 상호 · 제목 칸은 쪼개지 않기',()=>{
  const anonymous=(row,answers,helpfulPoint)=>staffDeliveryReview({...row,studio:{request:{answers:{kind:'food',...answers}}},deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'anonymous',displayName:'',submittedAt:'2026-12-05T00:00:00Z',updatedAt:'2026-12-05T00:00:00Z'}]},'k').caseStudyDraft.text.split('\n')[1];
  // GA2: 한글 도메인 · 한글 계정 경로는 통째로, 영문 주소 뒤 한글 조사만 남긴다.
  assert.equal(anonymous({},{},'https://달빛베이커리.kr 에서 봤어요.'),'도움이 된 점: [비공개] 에서 봤어요.');
  assert.equal(anonymous({},{},'https://달빛베이커리.kr'),'도움이 된 점: [비공개]');
  assert.equal(anonymous({},{},'https://www.youtube.com/@달빛베이커리 채널을 봤어요.'),'도움이 된 점: [비공개] 채널을 봤어요.');
  assert.doesNotMatch(anonymous({},{},'https://www.youtube.com/@달빛베이커리'),/달빛|베이커리/);
  assert.equal(anonymous({},{},'https://brand.co에서 봤어요'),'도움이 된 점: [비공개]에서 봤어요');
  assert.equal(anonymous({},{},'https://brand.test/p?mail=a@b.com 끝'),'도움이 된 점: [비공개] 끝');
  // GA3: 두 글자 끝 이름 뒤에 한글 조사가 붙으면 도메인이고, 띄어 쓴 영어 낱말이 오면 문장 경계다.
  assert.equal(anonymous({},{},'dalbitbakery.Ai에도 올렸어요.'),'도움이 된 점: [비공개]에도 올렸어요.');
  assert.equal(anonymous({},{},'It was great.So we loved it'),'도움이 된 점: It was great.So we loved it');
  // GA4 · GA7: 유튜브는 @계정과 /c · /user · /channel 다음 칸만 계정이다.
  assert.equal(anonymous({},{pageUrl:'https://www.youtube.com/c/dalbitbakery'},'dalbitbakery 채널이 좋아요.'),'도움이 된 점: [비공개] 채널이 좋아요.');
  assert.equal(anonymous({},{pageUrl:'https://www.youtube.com/playlist?list=PL0123456789'},'playlist 정리가 좋았어요.'),'도움이 된 점: playlist 정리가 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.youtube.com/live/abc123'},'live 방송에도 썼어요.'),'도움이 된 점: live 방송에도 썼어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.youtube.com/shorts/abc123'},'shorts 버전도 좋았어요.'),'도움이 된 점: shorts 버전도 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.instagram.com/explore/tags/bakery'},'explore 화면에서 봤어요.'),'도움이 된 점: explore 화면에서 봤어요.');
  // GA6: 하위 도메인이 아니라 등록 도메인 라벨만 쓴다.
  assert.equal(anonymous({},{pageUrl:'https://maps.google.com/maps?q=Seoul'},'Google maps 안내가 좋았어요.'),'도움이 된 점: Google maps 안내가 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://shop.moonlightbakery.com'},'moonlightbakery 매장 문의가 늘었어요.'),'도움이 된 점: [비공개] 매장 문의가 늘었어요.');
  assert.equal(anonymous({},{pageUrl:'https://moonlightbakery.co.kr'},'moonlightbakery 사이트요.'),'도움이 된 점: [비공개] 사이트요.');
  // GA5: answers.name(프로젝트 제목)과 customerName(상호)은 공백으로 쪼개지 않고, 연락처 칸의 이름은 계속 가린다.
  assert.equal(anonymous({customerName:'달빛 베이커리'},{name:'AI 제품 소개 영상'},'AI 제품 영상이 좋았어요.'),'도움이 된 점: AI 제품 영상이 좋았어요.');
  assert.equal(anonymous({customerName:'달빛 베이커리'},{name:'AI 제품 소개 영상'},'달빛 베이커리 사장님이 만족했어요.'),'도움이 된 점: [비공개] 사장님이 만족했어요.');
  for(const contact of ['홍길동 010-1234-5678','홍길동/hong@brand.kr','홍길동(마케팅팀)'])assert.equal(anonymous({contact,customerName:'달빛 베이커리'},{name:'AI 제품 소개 영상'},'홍길동 님이 챙겨 줬어요.'),'도움이 된 점: [비공개] 님이 챙겨 줬어요.',contact);
});

test('v2-r3 GA8: 새 최종본 뒤에도 고객 화면에서 이전 묶음 후기를 골라 고치고, 자동 안내 입력에는 이전 후기가 빠진다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const key1=(await f.project()).closeout.deliveryKey;
  assert.equal((await f.review({consent:'anonymous',helpfulPoint:'이전묶음-비밀-후기문구'})).status,200);
  const staffRow=await f.staff();
  f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'final',label:'추가 최종 파일',guide:'추가 파일 안내',url:'https://example.test/final-2.mp4'});
  // 수령 확인 전에도 이전 후기 단추가 보인다.
  let p=await f.project();const key2=p.closeout.deliveryKey;assert.notEqual(key2,key1);
  assert.equal(p.closeout.canReview,false);
  assert.equal(p.closeout.earlierReviews.length,1);
  assert.match(deliveryReceiptView({project:p,mode:'customer'}),/data-action="open-delivery-review">이전 납품 후기 보기</);
  assert.doesNotMatch(deliveryReceiptView({project:p,mode:'staff'}),/open-delivery-review/);
  assert.equal((await f.confirm()).status,200);
  p=await f.project();
  const [earlier]=p.closeout.earlierReviews;
  assert.deepEqual(Object.keys(earlier).sort(),['beforeWorry','changeAfter','consent','deliveryKey','displayName','helpfulPoint','stamp','submittedAt','updatedAt']);
  assert.equal(earlier.deliveryKey,key1);assert.equal(earlier.consent,'private','새 최종본으로 이전 후기는 비공개로 내려가 있다');
  assert.equal(earlier.helpfulPoint,'이전묶음-비밀-후기문구');
  // 고객 화면 실제 실행: app.mjs의 openDeliveryReview · 제출 갈래와 views.mjs의 대화상자를 돌린다.
  const appSrc=readFileSync(new URL('public/pulse-app/app.mjs',import.meta.url),'utf8');
  const slice=(start,end)=>{const a=appSrc.indexOf(start),b=appSrc.indexOf(end,a);assert.ok(a>=0&&b>a,start);return appSrc.slice(a,b);};
  assert.match(appSrc,/action==='review-target'\)\{[^}]*openDeliveryReview\(false,button\.dataset\.reviewTarget/);
  const snippet=[
    slice('const identity=()=>','const latestPreview='),
    slice('function syncReviewName(','function closeDialog('),
    'async function submitReview(type,form,values){',slice("  if(type==='delivery-review'){","\n  if(type==='strategy'){"),'}',
    '({openDeliveryReview,submitReview});',
  ].join('\n');
  const opened=[],sent=[],notices=[];let closed=0;
  const ctx={
    s:{mode:'customer',user:null,project:p},drafts:new Map(),
    t:x=>x,notice:m=>notices.push(m),
    dialog:{querySelector:()=>null},
    openDialog:(type,item)=>{opened.push({type,item});},
    closeDialog:()=>{closed++;},
    options:()=>({}),
    request:async(path,{body})=>{sent.push(body);const r=await f.request(path,{customer:f.customer,body});if(r.status!==200)throw Object.assign(new Error(r.data?.error||r.text),{status:r.status});return r.data;},
    mutate:async(run,{after})=>{const result=await run();if(result?.project)ctx.s.project=result.project;after?.();return true;},
  };
  const api=vm.runInNewContext(snippet,ctx);
  assert.equal(api.openDeliveryReview(false),true);
  let item=opened.at(-1).item;
  assert.equal(item.deliveryKey,key2,'수령 확인을 마친 지금 묶음이 기본 대상');
  let html=dialogContent('delivery-review',item);
  assert.match(html,/class="sx-review-earlier"/);assert.match(html,/이전 납품 후기/);assert.match(html,/지금은 비공개예요/);
  assert.match(html,new RegExp('data-action="review-target" data-review-target="'+key1+'">이 후기 수정<'));
  assert.doesNotMatch(html,/이전 납품 후기를 고치는 중이에요/);
  assert.equal(api.openDeliveryReview(false,key1),true);
  item=opened.at(-1).item;
  assert.equal(item.deliveryKey,key1);assert.equal(item.review.helpfulPoint,'이전묶음-비밀-후기문구');
  html=dialogContent('delivery-review',item);
  assert.match(html,/이전 납품 후기를 고치는 중이에요/);
  assert.match(html,new RegExp('data-review-target="'+key2+'">현재 납품 후기로 돌아가기<'));
  assert.match(html,new RegExp('data-form="delivery-review" data-id="'+key1+'" data-review-stamp="'+earlier.stamp+'"'));
  assert.match(html,/이전묶음-비밀-후기문구/);
  const form={dataset:{form:'delivery-review',id:key1,reviewStamp:earlier.stamp},elements:{}};
  await api.submitReview('delivery-review',form,{beforeWorry:'',helpfulPoint:'고친-이전-후기',changeAfter:'',consent:'named',displayName:'달빛'});
  assert.deepEqual(notices,[]);assert.equal(closed,1);
  assert.equal(sent.length,1);assert.equal(sent[0].deliveryKey,key1);assert.equal(sent[0].expectedReviewUpdatedAt,earlier.stamp);
  const stored=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews.find(entry=>entry.deliveryKey===key1);
  assert.equal(stored.helpfulPoint,'고친-이전-후기');assert.equal(stored.consent,'named');assert.equal(stored.displayName,'달빛');
  assert.equal(ctx.s.project.closeout.earlierReviews[0].consent,'named','응답이 고객 화면에 반영된다');
  // 낡은 스탬프의 이전 후기 창은 제출하지 않는다.
  await api.submitReview('delivery-review',form,{helpfulPoint:'덮어쓰기',consent:'private'});
  assert.deepEqual(notices,['다른 창에서 후기가 바뀌었어요. 다시 열어 확인해 주세요.']);assert.equal(sent.length,1);
  // 자동 안내 모델 입력(customerSnapshot · pulseAutoReplyFacts)에는 이전 후기도 지금 후기도 들어가지 않는다.
  const snap=f.app.clientProjects.customerSnapshot(f.id);
  assert.equal('earlierReviews' in (snap.closeout||{}),false);assert.equal('review' in (snap.closeout||{}),false);
  for(const facts of [pulseAutoReplyFacts(snap,null),pulseAutoReplyFacts(await f.project(),null)])assert.doesNotMatch(facts,/고친-이전-후기|이전묶음-비밀-후기문구|earlierReviews|"helpfulPoint"|달빛/);
});

test('v2-r4 GA2 · GA3 · GA4 · GA5 · GA6 · GA8 · GA9 · GA7: 직접 접수 고객 이름, 쉼표 뒤 이름, @계정, 나라 · 호스팅 도메인, 복합 조사, 쿼리 값, .Ai 도메인, 영어 동의 문구',()=>{
  const draft=(row,helpfulPoint)=>staffDeliveryReview({...row,deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'anonymous',displayName:'',submittedAt:'2026-12-05T00:00:00Z',updatedAt:'2026-12-05T00:00:00Z'}]},'k').caseStudyDraft.text.split('\n')[1];
  const anonymous=(row,answers,helpfulPoint)=>draft({...row,studio:{request:{answers:{kind:'food',...answers}}}},helpfulPoint);
  // GA2: 의뢰서 없는 직접 접수 · 가져오기 프로젝트의 customerName은 사람 이름일 수 있어 직책 앞 이름까지 가린다.
  assert.equal(draft({customerName:'김유리 대표'},'김유리 님이 끝까지 챙겨 줬어요.'),'도움이 된 점: [비공개] 님이 끝까지 챙겨 줬어요.');
  assert.equal(draft({customerName:'김유리 대표'},'대표님 덕분이에요.'),'도움이 된 점: 대표님 덕분이에요.','직책 낱말만 따로 가리지 않는다');
  // 의뢰서가 있어도 customerName이 직책으로 끝나면 이름을 가리고, 상호 · 제목 칸은 여전히 쪼개지 않는다(v2-r3 GA5 유지).
  assert.equal(anonymous({customerName:'김유리 대표'},{name:'AI 제품 소개 영상'},'김유리 님과 AI 제품 영상을 만들었어요.'),'도움이 된 점: [비공개] 님과 AI 제품 영상을 만들었어요.');
  assert.equal(anonymous({customerName:'달빛 베이커리'},{name:'AI 제품 소개 영상'},'AI 제품 영상과 베이커리 이야기가 좋았어요.'),'도움이 된 점: AI 제품 영상과 베이커리 이야기가 좋았어요.');
  // GA3: 연락처의 주소는 쉼표 앞에서 끊어 쉼표 뒤 이름을 살려 가린다.
  assert.equal(anonymous({contact:'https://brand.test/contact,김유리'},{},'김유리 님이 답해 줬어요.'),'도움이 된 점: [비공개] 님이 답해 줬어요.');
  // GA4: 명시적인 @계정은 예약 경로 이름과 겹쳐도 가린다. @ 없는 예약 경로는 그대로 계정으로 보지 않는다.
  assert.equal(anonymous({},{pageUrl:'https://www.tiktok.com/@clips'},'clips 계정 영상이 좋았어요.'),'도움이 된 점: [비공개] 계정 영상이 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.instagram.com/reels/abc123'},'reels 형식이 좋았어요.'),'도움이 된 점: reels 형식이 좋았어요.');
  assert.equal(anonymous({},{pageUrl:'https://www.youtube.com/live/abc123'},'live 방송에도 썼어요.'),'도움이 된 점: live 방송에도 썼어요.');
  // GA5: 나라별 2단계 접미사와 공용 호스팅 하위 도메인의 상호 라벨을 가린다. maps.google.com은 계속 남긴다.
  for(const pageUrl of ['https://dalbitbakery.com.br','https://dalbitbakery.github.io/'])assert.equal(anonymous({},{pageUrl},'dalbitbakery 페이지가 좋아요.'),'도움이 된 점: [비공개] 페이지가 좋아요.',pageUrl);
  assert.equal(anonymous({},{pageUrl:'https://maps.google.com/maps?q=Seoul'},'Google maps 안내가 좋았어요.'),'도움이 된 점: Google maps 안내가 좋았어요.');
  // GA6 · GA8: 영문 주소 뒤 복합 조사는 남기고, 쿼리 값의 한글(?customer=이랑)은 통째로 가린다.
  assert.equal(anonymous({},{},'https://brand.co에서만 결제가 돼요.'),'도움이 된 점: [비공개]에서만 결제가 돼요.');
  assert.equal(anonymous({},{},'https://brand.co으로도 들어와요.'),'도움이 된 점: [비공개]으로도 들어와요.');
  assert.equal(anonymous({},{},'https://brand.test/search?customer=이랑'),'도움이 된 점: [비공개]');
  assert.equal(anonymous({},{},'https://brand.test/search?customer=이랑 에서 봤어요.'),'도움이 된 점: [비공개] 에서 봤어요.');
  assert.equal(anonymous({},{},'https://달빛베이커리.kr'),'도움이 된 점: [비공개]');
  assert.equal(anonymous({},{},'https://www.youtube.com/@달빛베이커리'),'도움이 된 점: [비공개]');
  // GA9: .Ai 같은 두 글자 끝 이름은 영어 문장 안에서도 도메인이다. 실제 문장 경계(great.So)는 남긴다.
  assert.equal(anonymous({},{},'We used dalbitbakery.Ai for bookings.'),'도움이 된 점: We used [비공개] for bookings.');
  assert.equal(anonymous({},{},'dalbitbakery.Ai에도 올렸어요.'),'도움이 된 점: [비공개]에도 올렸어요.');
  assert.equal(anonymous({},{},'It was great.So we loved it'),'도움이 된 점: It was great.So we loved it');
  // GA7: 지금의 공개 동의 상태는 '동의함'으로 옮긴다(이미 공개됐다는 뜻의 Shared가 아니다).
  const en=readFileSync(new URL('public/pulse-app/i18n/en.mjs',import.meta.url),'utf8');
  assert.match(en,/"업종과 익명으로 공개 동의 중이에요":"Approved for anonymous publishing, showing only your industry"/);
  assert.match(en,/"브랜드 이름으로 공개 동의 중이에요":"Approved for sharing with your brand name"/);
  assert.doesNotMatch(en,/"(?:업종과 익명으로|브랜드 이름으로) 공개 동의 중이에요":"Shared/);
});

// 고객 화면 실제 실행 도구: app.mjs의 openDeliveryReview · 제출 갈래를 돌린다(v2-r3 GA8 시험과 같은 조각).
function customerReviewApp(f,project){
  const appSrc=readFileSync(new URL('public/pulse-app/app.mjs',import.meta.url),'utf8');
  const slice=(start,end)=>{const a=appSrc.indexOf(start),b=appSrc.indexOf(end,a);assert.ok(a>=0&&b>a,start);return appSrc.slice(a,b);};
  const snippet=[slice('const identity=()=>','const latestPreview='),slice('function syncReviewName(','function closeDialog('),'async function submitReview(type,form,values){',slice("  if(type==='delivery-review'){","\n  if(type==='strategy'){"),'}','({openDeliveryReview,submitReview});'].join('\n');
  const opened=[],sent=[],notices=[];
  const ctx={s:{mode:'customer',user:null,project},drafts:new Map(),t:x=>x,notice:m=>notices.push(m),dialog:{querySelector:()=>null},openDialog:(type,item)=>{opened.push({type,item});},closeDialog(){},options:()=>({}),
    request:async(path,{body})=>{sent.push(body);const r=await f.request(path,{customer:f.customer,body});if(r.status!==200)throw Object.assign(new Error(r.data?.error||r.text),{status:r.status});return r.data;},
    mutate:async(run,{after})=>{const result=await run();if(result?.project)ctx.s.project=result.project;after?.();return true;}};
  return {...vm.runInNewContext(snippet,ctx),opened,sent,notices,ctx};
}
const countMatches=(html,re)=>(html.match(re)||[]).length;

test('v2-r4 GA10: 이전 후기가 10건을 넘어도 모두 내려가 고칠 수 있다',async t=>{
  const f=await fixture(t);
  const keys=[];
  for(let i=0;i<12;i++){
    assert.equal((await f.confirm()).status,200,'confirm '+i);
    keys.push((await f.project()).closeout.deliveryKey);
    assert.equal((await f.review({consent:'private',helpfulPoint:'후기 '+i})).status,200,'review '+i);
    const staffRow=await f.staff();
    f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'final',label:'추가 최종 '+i,guide:'안내',url:`https://example.test/final-${i}.mp4`});
  }
  const p=await f.project();
  assert.equal(p.closeout.earlierReviews.length,12,'10건에서 자르지 않는다');
  assert.deepEqual(new Set(p.closeout.earlierReviews.map(entry=>entry.deliveryKey)),new Set(keys));
  const oldest=p.closeout.earlierReviews.find(entry=>entry.deliveryKey===keys[0]);
  assert.equal(oldest.helpfulPoint,'후기 0','가장 오래된(11번째 이후) 후기도 들어 있다');
  const changed=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:keys[0],expectedReviewUpdatedAt:oldest.stamp,helpfulPoint:'고친 첫 후기',consent:'anonymous'}});
  assert.equal(changed.status,200,changed.text);
  assert.equal(f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews.find(entry=>entry.deliveryKey===keys[0]).helpfulPoint,'고친 첫 후기');
  assert.equal(changed.data.project.closeout.earlierReviews.length,12);
});

test('v2-r4 GA10: 후속 시안으로 묶음이 없어지고 시안 검토 중이어도 고객 화면에 이전 후기 단추가 한 번 보이고 고칠 수 있다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const key1=(await f.project()).closeout.deliveryKey;
  assert.equal((await f.review({consent:'named',displayName:'달빛',helpfulPoint:'첫 묶음 후기'})).status,200);
  // 납품 화면(묶음 있음)에서는 단추가 한 곳에만 있다.
  let p=await f.project();
  const button=/data-action="open-delivery-review"/g;
  for(const tab of ['history','review'])assert.ok(countMatches(projectView({project:p,mode:'customer',tab,live:{notifications:[]},demo:false}),button)<=1,'납품 화면 '+tab+': 중복 없음');
  assert.equal(countMatches(projectView({project:p,mode:'customer',tab:'history',live:{notifications:[]},demo:false}),button),1);
  const staffRow=await f.staff();
  f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'preview',label:'후속 시안',url:'https://example.test/follow-up.mp4'});
  p=await f.project();
  assert.equal(p.closeout.deliveryKey,null,'후속 시안으로 지금 묶음이 없다');
  assert.equal(p.stage,'review','후속 시안 검토 중');
  assert.equal(p.closeout.earlierReviews.length,1);assert.equal(p.closeout.earlierReviews[0].deliveryKey,key1);
  const label=/data-action="open-delivery-review">이전 납품 후기 보기</;
  assert.match(deliveryReceiptView({project:p,mode:'customer'}),label);
  assert.equal(deliveryReceiptView({project:p,mode:'staff'}),'');
  for(const [name,view] of [
    ['옛 흐름 납품 화면',{project:p,mode:'customer',tab:'history',live:{notifications:[]},demo:false}],
    ['옛 흐름 시안 화면',{project:p,mode:'customer',tab:'review',live:{notifications:[]},demo:false}],
    ['의뢰 흐름 고객 방 · 최종본',{project:{...p,requestFlow:true},mode:'customer',tab:'review',live:{notifications:[]},demo:false}],
    ['의뢰 흐름 고객 방 · 후속 시안',{project:{...p,requestFlow:true},versionId:p.versions.at(-1).id,mode:'customer',tab:'review',live:{notifications:[]},demo:false}],
  ]){const html=projectView(view);assert.match(html,label,name);assert.equal(countMatches(html,button),1,name+': 한 번만');}
  // 단추를 누르면 이전 후기 창이 열리고 고쳐 낼 수 있다.
  const app=customerReviewApp(f,p);
  assert.equal(app.openDeliveryReview(false),true);
  const item=app.opened.at(-1).item;assert.equal(item.deliveryKey,key1);assert.equal(item.review.helpfulPoint,'첫 묶음 후기');
  const html=dialogContent('delivery-review',item);
  assert.match(html,/이전 납품 후기를 고치는 중이에요/);
  await app.submitReview('delivery-review',{dataset:{form:'delivery-review',id:key1,reviewStamp:item.review.stamp},elements:{}},{beforeWorry:'',helpfulPoint:'후속 시안 중 고친 후기',changeAfter:'',consent:'private',displayName:''});
  assert.deepEqual(app.notices,[]);assert.equal(app.sent.length,1);assert.equal(app.sent[0].deliveryKey,key1);
  const stored=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews.find(entry=>entry.deliveryKey===key1);
  assert.equal(stored.helpfulPoint,'후속 시안 중 고친 후기');assert.equal(stored.consent,'private');assert.equal(stored.displayName,'');
  assert.equal(app.ctx.s.project.closeout.earlierReviews[0].helpfulPoint,'후속 시안 중 고친 후기');
});
// r112 GA1: 같은 밀리초에 이름 공개 → 비공개 철회가 겹쳐도 철회 전 표시로 다시 보낸 이름 공개는 409로 막고 비공개를 지킨다.
test('r112 GA1: 같은 밀리초 저장 · 철회 뒤 철회 전 표시로 보낸 재전송은 409, 비공개 보존',async t=>{
  let frozen=null;
  const f=await fixture(t,{clock:()=>frozen||new Date().toISOString()});
  assert.equal((await f.confirm()).status,200);
  frozen='2026-12-05T03:00:00.000Z';
  assert.equal((await f.review({consent:'named',displayName:'달빛',helpfulPoint:'좋았어요'})).status,200);
  const beforeRevoke=(await f.project()).closeout.review;
  assert.equal(beforeRevoke.updatedAt,frozen);assert.match(beforeRevoke.stamp,/#1$/);
  assert.equal((await f.review({consent:'private',helpfulPoint:'좋았어요'})).status,200);
  const afterRevoke=(await f.project()).closeout.review;
  assert.equal(afterRevoke.updatedAt,beforeRevoke.updatedAt,'같은 밀리초에 저장됐다');
  assert.notEqual(afterRevoke.stamp,beforeRevoke.stamp,'버전이 올라 표시가 달라진다');
  const stale=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:(await f.project()).closeout.deliveryKey,expectedReviewUpdatedAt:beforeRevoke.stamp,helpfulPoint:'좋았어요',consent:'named',displayName:'달빛'}});
  assert.equal(stale.status,409,stale.text);
  assert.equal(stale.data.error,'다른 창에서 후기가 바뀌었어요. 다시 열어 확인해 주세요.');
  // 옛 updatedAt만 보내는 낡은 화면도 막힌다.
  const legacy=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:(await f.project()).closeout.deliveryKey,expectedReviewUpdatedAt:beforeRevoke.updatedAt,helpfulPoint:'좋았어요',consent:'named',displayName:'달빛'}});
  assert.equal(legacy.status,409,legacy.text);
  const now=(await f.project()).closeout.review;assert.equal(now.consent,'private');assert.equal(now.displayName,'');
  assert.equal((await f.staff()).closeout.review.stamp,now.stamp,'직원 마감 카드도 같은 표시를 받는다');
  assert.equal(deliveryReviewStamp(null),'');assert.equal(deliveryReviewStamp({updatedAt:'x'}),'x');assert.equal(deliveryReviewStamp({updatedAt:'x',version:3}),'x#3');assert.equal(deliveryReviewStamp({updatedAt:'x',version:-1}),'x');
});

// r112 GA2: 새 최종본은 아직 전환되지 않은 이전 묶음 후기만 비공개로 내린다. 고객이 이전 묶음 후기에 다시 준 동의는 그다음 최종본이 지우지 않는다.
test('r112 GA2: 이전 묶음 후기에 다시 준 동의는 다음 최종본 업로드 뒤에도 남는다',async t=>{
  const addFinal=async(f,label)=>{const staffRow=await f.staff();f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind:'final',label,guide:label+' 안내',url:'https://example.test/'+encodeURIComponent(label)+'.mp4'});return (await f.project()).closeout.deliveryKey;};
  const stored=(f,key)=>f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews.find(entry=>entry.deliveryKey===key);
  const reconsent=async(f,key)=>{const earlier=(await f.project()).closeout.earlierReviews.find(entry=>entry.deliveryKey===key);const r=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:key,expectedReviewUpdatedAt:earlier.stamp,helpfulPoint:'다시 동의한 후기',consent:'named',displayName:'달빛'}});assert.equal(r.status,200,r.text);};
  for(const first of ['named','private']){
    const f=await fixture(t);assert.equal((await f.confirm()).status,200);
    const keyA=(await f.project()).closeout.deliveryKey;
    assert.equal((await f.review(first==='named'?{consent:'named',displayName:'처음브랜드',helpfulPoint:'첫 후기'}:{consent:'private',helpfulPoint:'첫 후기'})).status,200,first);
    const keyB=await addFinal(f,'둘째 최종');assert.notEqual(keyB,keyA);
    assert.equal(stored(f,keyA).consent,'private',first+': B 업로드로 A는 비공개');
    assert.equal(stored(f,keyA).supersededAt,undefined,first+': 전환 표시(supersededAt)는 더 이상 남기지 않는다(r112-r2 GA5)');
    await reconsent(f,keyA);
    assert.equal(stored(f,keyA).consent,'named',first);
    // B도 수령 확인 뒤 이름 공개 후기를 남긴다.
    assert.equal((await f.confirm()).status,200);
    assert.equal((await f.review({consent:'named',displayName:'둘째브랜드',helpfulPoint:'둘째 후기'})).status,200,first);
    const before=stored(f,keyA);
    const keyC=await addFinal(f,'셋째 최종');assert.notEqual(keyC,keyB);
    const a=stored(f,keyA),b=stored(f,keyB);
    assert.equal(a.consent,'named',first+': 이미 이전 묶음이던 A의 재동의는 유지');assert.equal(a.displayName,'달빛',first);
    assert.equal(a.updatedAt,before.updatedAt,first+': A는 건드리지 않는다');assert.equal(a.version,before.version,first);
    assert.equal(b.consent,'private',first+': B는 C 업로드로 비공개');assert.equal(b.displayName,'',first);assert.equal(b.supersededAt,undefined,first);
  }
});

// r112 GA3: 브랜드명 공개 초안은 브랜드명을 쓰되, 본문에 적힌 담당자 개인 전자우편 · 전화번호는 가리고 확인 문구를 붙인다.
test('r112 GA3: 브랜드명 공개 초안은 개인 전자우편 · 전화번호를 가리고 확인 문구를 붙인다',()=>{
  const row={customerName:'달빛베이커리',studio:{request:{answers:{kind:'food'}}},deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint:'달빛베이커리 김유리예요. yuri@example.test나 (02) 1234-5678, 010-1234-5678로 연락 주세요.',changeAfter:'',consent:'named',displayName:'달빛베이커리',submittedAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'}]};
  const text=staffDeliveryReview(row,'k').caseStudyDraft.text;
  assert.doesNotMatch(text,/yuri@example\.test|1234-5678|010-/);
  assert.match(text,/\[달빛베이커리 후기 초안\]/);assert.match(text,/도움이 된 점: 달빛베이커리 김유리예요\. \[비공개\]나 \[비공개\], \[비공개\]로 연락 주세요\./);
  assert.match(text,/※ 브랜드명 공개 동의예요\. 게시 전 본문에 담당자 실명·연락처 같은 개인정보가 남지 않았는지 한 번 더 확인해 주세요\./);
  assert.doesNotMatch(text,/※ 익명 공개 동의예요/);
});

// r112 GA4: 괄호 지역번호도 가리고, 문장 전체를 감싼 바깥 괄호는 남긴다.
test('r112 GA4: 익명 초안에서 (02) · (031) 괄호 지역번호를 가리고 바깥 괄호 짝을 지킨다',()=>{
  const draft=helpfulPoint=>staffDeliveryReview({deliveryReviews:[{deliveryKey:'k',helpfulPoint,consent:'anonymous',updatedAt:'2026-12-05T00:00:00.000Z'}]},'k').caseStudyDraft.text.split('\n')[1];
  assert.equal(draft('대표번호 (02) 1234-5678로 걸었어요.'),'도움이 된 점: 대표번호 [비공개]로 걸었어요.');
  assert.equal(draft('지점 (031) 123-4567도 있어요.'),'도움이 된 점: 지점 [비공개]도 있어요.');
  assert.equal(draft('붙여 쓴 (02)1234-5678과 02) 1234-5678도요.'),'도움이 된 점: 붙여 쓴 [비공개]과 [비공개]도요.');
  assert.equal(draft('연락처를 남겼어요(02-1234-5678).'),'도움이 된 점: 연락처를 남겼어요([비공개]).');
});

// r112 CA1: 의뢰서 없는 프로젝트의 자리표시 이름(고객 확인 필요)은 가림 낱말로 쓰지 않는다.
test('r112 CA1: 자리표시 고객 이름은 본문의 고객 · 확인 · 필요를 가리지 않는다',()=>{
  const sentence='확인 과정이 빨라서 고객 반응이 필요 이상으로 좋았어요.';
  const text=staffDeliveryReview({customerName:'고객 확인 필요',deliveryReviews:[{deliveryKey:'k',helpfulPoint:sentence,consent:'anonymous',updatedAt:'2026-12-05T00:00:00.000Z'}]},'k').caseStudyDraft.text;
  assert.match(text,new RegExp('도움이 된 점: '+sentence.replace('.','\\.')));
  assert.doesNotMatch(text,/\[비공개\]/);
  // 진짜 이름은 여전히 가린다.
  const named=staffDeliveryReview({customerName:'김유리 대표',deliveryReviews:[{deliveryKey:'k',helpfulPoint:'김유리 대표님이 좋아했어요.',consent:'anonymous',updatedAt:'2026-12-05T00:00:00.000Z'}]},'k').caseStudyDraft.text;
  assert.doesNotMatch(named,/김유리/);
});

// r112 CA2: 직원이 마감한 뒤 고객이 후기를 남겨도 마감 상태는 그대로다.
test('r112 CA2: 직원 마감 뒤 고객 후기 저장이 마감 상태를 풀지 않는다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const p=await f.project();
  const closed=await f.request('/api/client-projects/'+f.id+'/closeout',{body:{action:'close',revision:(await f.staff()).revision,deliveryKey:p.closeout.deliveryKey,confirmed:true}});
  assert.equal(closed.status,200,closed.text);
  assert.equal((await f.staff()).closeout.status,'closed');
  assert.equal((await f.review({consent:'anonymous',helpfulPoint:'마감 뒤 남긴 후기'})).status,200);
  assert.equal((await f.review({consent:'named',displayName:'달빛',helpfulPoint:'마감 뒤 고친 후기'})).status,200);
  const staffView=await f.staff();
  assert.equal(staffView.closeout.status,'closed','후기 저장 뒤에도 마감 유지');
  assert.equal(staffView.closeout.review.consent,'named');
});

// r112 GA5: 실제 수령 확인 제출 갈래가 afterReceipt로 이어진다(후기 자동 열기).
test('r112 GA5: confirm-delivery 제출은 after: afterReceipt로 이어진다',async()=>{
  const appSrc=readFileSync(new URL('public/pulse-app/app.mjs',import.meta.url),'utf8');
  const slice=(start,end)=>{const a=appSrc.indexOf(start),b=appSrc.indexOf(end,a);assert.ok(a>=0&&b>a,start);return appSrc.slice(a,b);};
  const snippet=[
    slice('function afterReceipt(','\n'),
    'async function submitReview(type,form,values){',slice("  if(type==='confirm-delivery'){","\n  if(type==='delivery-review'){"),'}',
    '({afterReceipt,submitReview});',
  ].join('\n');
  const calls=[],sent=[];
  const ctx={s:{mode:'customer',project:{revision:4,closeout:{canConfirm:true,deliveryKey:'bundle',canReview:true,review:null}}},drafts:new Map(),draftKey:()=>'k',t:x=>x,notice(){},closeDialog(){},openDeliveryReview(){},options:()=>({}),
    request:async(path,{body})=>{sent.push({path,body});return {project:null};},
    mutate:async(run,opts)=>{calls.push(opts);await run();return true;}};
  const api=vm.runInNewContext(snippet,ctx);
  await api.submitReview('confirm-delivery',{dataset:{id:'bundle',revision:'4'}},{confirmed:'yes'});
  assert.equal(calls.length,1);assert.equal(calls[0].after,api.afterReceipt,'실제 제출 경로가 afterReceipt를 넘긴다');
  assert.deepEqual(JSON.parse(JSON.stringify(sent)),[{path:'/pulse/api/action',body:{action:'confirm_delivery',confirmed:true,revision:4,deliveryKey:'bundle'}}]);
});

// r112 GB1: 영어 익명 공개 문구는 "업종만 보이고 익명으로 공개"를 분명히 한다.
test('r112 GB1: 영어 익명 공개 동의 문구가 업종만 드러나는 익명 공개임을 분명히 말한다',()=>{
  const en=readFileSync(new URL('public/pulse-app/i18n/en.mjs',import.meta.url),'utf8');
  assert.match(en,/"업종과 익명으로만 소개에 써도 돼요":"You may publish it anonymously, showing only my industry",/);
  assert.match(en,/"업종과 익명으로 공개 동의 중이에요":"Approved for anonymous publishing, showing only your industry",/);
  assert.doesNotMatch(en,/industry only\)/,'r112-r2 GA6: 공개 대상 제한으로 읽히는 옛 표현을 쓰지 않는다');
  assert.doesNotMatch(en,/with my industry only|with your industry"/);
});

// r112-r2 공용 도구: 최종본 올리기 · 저장된 후기 찾기 · 이전 후기 다시 동의.
const r2AddVersion=async(f,kind,label)=>{const staffRow=await f.staff();f.app.clientProjects.addVersion(f.users.owner,f.id,{revision:staffRow.revision,kind,label,...(kind==='final'?{guide:label+' 안내'}:{}),url:'https://example.test/'+encodeURIComponent(label)+'.mp4'});return f.project();};
const r2Stored=(f,key)=>f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews.find(entry=>entry.deliveryKey===key);
const r2Reconsent=async(f,key,displayName='달빛')=>{const earlier=(await f.project()).closeout.earlierReviews.find(entry=>entry.deliveryKey===key);assert.ok(earlier,'이전 후기가 보인다');const r=await f.request('/pulse/api/action',{customer:f.customer,body:{action:'submit_delivery_review',deliveryKey:key,expectedReviewUpdatedAt:earlier.stamp,helpfulPoint:'다시 동의한 후기',consent:'named',displayName}});assert.equal(r.status,200,r.text);};

// r112-r2 GA1: A 납품 뒤 후속 시안(미납품) 중에 고객이 A 후기를 이름 공개로 다시 저장해도, B 최종본이 올라오면 바로 직전 묶음인 A는 비공개로 내려간다.
test('r112-r2 GA1: 후속 시안 중 다시 저장한 직전 묶음 후기도 다음 최종본 업로드에 비공개로 내려간다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const keyA=(await f.project()).closeout.deliveryKey;
  assert.equal((await f.review({consent:'named',displayName:'처음브랜드',helpfulPoint:'A 후기'})).status,200);
  let p=await r2AddVersion(f,'preview','후속 시안');
  assert.equal(p.closeout.deliveryKey,null,'후속 시안 검토 중이라 지금 묶음이 없다');
  assert.equal(r2Stored(f,keyA).consent,'named','후속 시안은 A 동의를 건드리지 않는다');
  await r2Reconsent(f,keyA,'달빛');
  assert.equal(r2Stored(f,keyA).consent,'named');assert.equal(r2Stored(f,keyA).displayName,'달빛');
  assert.equal(r2Stored(f,keyA).supersededAt,undefined,'전환 표시를 남기지 않는다');
  p=await f.project();
  f.app.clientProjects.customerAction(f.customer.session,f.customer.csrf,{revision:p.revision,action:'approve',versionId:p.versions.at(-1).id});
  const before=r2Stored(f,keyA);
  p=await r2AddVersion(f,'final','B 최종');
  const keyB=p.closeout.deliveryKey;assert.ok(keyB);assert.notEqual(keyB,keyA);
  const a=r2Stored(f,keyA);
  assert.equal(a.consent,'private','B 업로드로 바로 직전 묶음 A는 비공개');assert.equal(a.displayName,'','브랜드 이름을 비운다');
  assert.equal(a.version,before.version+1,'버전이 올라 낡은 창의 재전송을 막는다');
  assert.equal(a.helpfulPoint,'다시 동의한 후기','후기 글은 그대로 남는다');
});

// r112-r2 GA5: 전환 표시(supersededAt)가 없는 저장 레코드에서 A · B가 납품되고 A에 이름 공개 재동의가 있으면, C 최종본은 B만 내리고 A는 그대로 둔다.
test('r112-r2 GA5: supersededAt 없는 레코드에서 C 최종본은 바로 직전 B만 내리고 다시 동의한 A는 지킨다',async t=>{
  const f=await fixture(t);assert.equal((await f.confirm()).status,200);
  const keyA=(await f.project()).closeout.deliveryKey;
  assert.equal((await f.review({consent:'named',displayName:'처음브랜드',helpfulPoint:'A 후기'})).status,200);
  const keyB=(await r2AddVersion(f,'final','B 최종')).closeout.deliveryKey;assert.notEqual(keyB,keyA);
  assert.equal(r2Stored(f,keyA).consent,'private','B 업로드로 A는 비공개');
  await r2Reconsent(f,keyA,'달빛');
  assert.equal((await f.confirm()).status,200);
  assert.equal((await f.review({consent:'named',displayName:'둘째브랜드',helpfulPoint:'B 후기'})).status,200);
  const reviews=f.app.clientProjects.project(f.users.owner,f.id).deliveryReviews;
  assert.equal(reviews.length,2);
  assert.ok(reviews.every(entry=>!Object.hasOwn(entry,'supersededAt')),'저장 레코드에 supersededAt 필드가 아예 없다');
  const beforeA=r2Stored(f,keyA);
  const keyC=(await r2AddVersion(f,'final','C 최종')).closeout.deliveryKey;assert.notEqual(keyC,keyB);
  const a=r2Stored(f,keyA),b=r2Stored(f,keyB);
  assert.equal(a.consent,'named','A의 다시 준 동의는 유지');assert.equal(a.displayName,'달빛');
  assert.equal(a.updatedAt,beforeA.updatedAt,'A는 건드리지 않는다');assert.equal(a.version,beforeA.version);
  assert.equal(b.consent,'private','B만 C 업로드로 비공개');assert.equal(b.displayName,'');
});

// r112-r2 GA3: 브랜드명 공개 초안은 브랜드 웹 주소 안의 숫자를 대표번호로 잘못 가리지 않고, 전자우편 · 전화번호만 가린다.
test('r112-r2 GA3: 브랜드명 공개 초안은 숫자 웹 주소를 남기고 전자우편 · 전화번호만 가린다',()=>{
  const helpfulPoint='https://15881234.example.test 와 15881234.example.test 에서 보세요. yuri@example.test, 1588-1234, (02) 1234-5678로 연락 주세요.';
  const row={customerName:'달빛베이커리',deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'named',displayName:'달빛베이커리',submittedAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'}]};
  const line=staffDeliveryReview(row,'k').caseStudyDraft.text.split('\n').find(text=>text.startsWith('도움이 된 점: '));
  assert.equal(line,'도움이 된 점: https://15881234.example.test 와 15881234.example.test 에서 보세요. [비공개], [비공개], [비공개]로 연락 주세요.');
  assert.doesNotMatch(line,/yuri@|1588-1234|1234-5678/);
});

// r112-r3 GA1: 브랜드 주소의 호스트는 남기되, 주소 경로 · 쿼리에 든 전화번호는 가린다.
test('r112-r3 GA1: 브랜드명 공개 초안은 숫자 호스트를 남기고 주소 경로 · 쿼리 속 전화번호를 가린다',()=>{
  const helpfulPoint='https://15881234.example.test 와 15881234.example.test, https://example.test/contact/010-1234-5678 와 https://15881234.example.test/call?tel=010-1234-5678 에서 보세요. yuri@example.test, (02) 1234-5678로 연락 주세요.';
  const row={customerName:'달빛베이커리',deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'named',displayName:'달빛베이커리',submittedAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'}]};
  const draft=staffDeliveryReview(row,'k').caseStudyDraft.text;
  const line=draft.split('\n').find(text=>text.startsWith('도움이 된 점: '));
  assert.equal(line,'도움이 된 점: https://15881234.example.test 와 15881234.example.test, https://example.test/contact/[비공개] 와 https://15881234.example.test/call?tel=[비공개] 에서 보세요. [비공개], [비공개]로 연락 주세요.');
  assert.ok(line.includes('https://15881234.example.test 와 15881234.example.test,'),'숫자 호스트는 보존');
  assert.ok(line.includes('https://example.test/contact/[비공개]'));
  assert.ok(line.includes('https://15881234.example.test/call?tel=[비공개]'));
  assert.doesNotMatch(draft,/010-1234-5678|yuri@example\.test|\(02\) 1234-5678/);
});

// r112-r4 GA1: 주소 경로 · 쿼리의 상품 · 주문 번호는 대표번호나 전화번호 조각으로 깨지지 않고, 개인 전화번호만 가린다.
test('r112-r4 GA1: 브랜드명 공개 초안은 주소 속 상품 · 주문 번호를 남기고 경로 · 쿼리의 개인 전화번호만 가린다',()=>{
  const helpfulPoint='https://example.test/catalog?productId=15881234 와 https://example.test/orders/202601012345678 와 https://example.test/orders/010123456789 를 보시고, https://example.test/contact/010-1234-5678 와 https://15881234.example.test/call?tel=010-1234-5678 로 문의하세요. 대표번호 1588-1234, 15881234로도 받아요.';
  const row={customerName:'달빛베이커리',deliveryReviews:[{deliveryKey:'k',beforeWorry:'',helpfulPoint,changeAfter:'',consent:'named',displayName:'달빛베이커리',submittedAt:'2026-12-05T00:00:00.000Z',updatedAt:'2026-12-05T00:00:00.000Z'}]};
  const draft=staffDeliveryReview(row,'k').caseStudyDraft.text;
  const line=draft.split('\n').find(text=>text.startsWith('도움이 된 점: '));
  assert.equal(line,'도움이 된 점: https://example.test/catalog?productId=15881234 와 https://example.test/orders/202601012345678 와 https://example.test/orders/010123456789 를 보시고, https://example.test/contact/[비공개] 와 https://15881234.example.test/call?tel=[비공개] 로 문의하세요. 대표번호 [비공개], [비공개]로도 받아요.');
  assert.ok(line.includes('https://example.test/catalog?productId=15881234 '),'상품 번호 주소는 보존');
  assert.ok(line.includes('https://example.test/orders/202601012345678 '),'긴 주문 번호 주소는 보존');
  assert.ok(line.includes('https://example.test/orders/010123456789 '),'010으로 시작하는 12자리 주문 번호도 보존');
  assert.ok(line.includes('https://example.test/contact/[비공개]'));
  assert.ok(line.includes('https://15881234.example.test/call?tel=[비공개]'));
  assert.doesNotMatch(draft,/010-1234-5678|1588-1234/);
});

// r112-r2 GA2 · r112-r3 GA2/GA3: 이전 납품 후기 안내 문구가 실제 동작(바로 직전 후기만 자동 비공개, 비공개로 바뀐 뒤 다시 동의한 후기는 유지)과 같다.
test('r112-r2 GA2: 이전 납품 후기 안내 문구가 바로 직전 후기만 자동 비공개되는 동작과 맞다',()=>{
  const ko='새 최종본이 올라오면 바로 직전 납품 후기는 저절로 비공개로 바뀌어요. 그렇게 비공개로 바뀐 뒤 여기서 다시 공개 동의하신 후기는 다음 최종본이 올라와도 유지되며, 언제든 직접 바꿀 수 있어요.';
  const views=readFileSync(new URL('public/pulse-app/views.mjs',import.meta.url),'utf8');
  const en=readFileSync(new URL('public/pulse-app/i18n/en.mjs',import.meta.url),'utf8');
  assert.ok(views.includes(`t('${ko}')`),'views.mjs가 새 안내 문구를 쓴다');
  assert.ok(!views.includes('이전 납품 후기는 저절로 비공개로 바뀌어요'),'옛 문구가 남지 않는다');
  assert.ok(en.includes(`"${ko}":"When a new final file arrives, the review from the immediately preceding delivery switches to private automatically. Once a delivery has been replaced by a newer final file and switched to private, any consent you give it again here stays as you set it even when newer final files arrive, and you can change it anytime.",`));
  assert.ok(!en.includes('이전 납품 후기는 저절로 비공개로 바뀌어요'),'옛 키를 지웠다');
  assert.ok(!views.includes('그 뒤 여기서 다시 공개 동의하신 이전 후기는'),'r112-r2 문구가 views에 남지 않는다');
  assert.ok(!en.includes('그 뒤 여기서 다시 공개 동의하신 이전 후기는'),'r112-r2 옛 키를 지웠다');
  assert.ok(!en.includes('Earlier reviews you re-approve here'),'r112-r2 옛 번역을 지웠다');
});
