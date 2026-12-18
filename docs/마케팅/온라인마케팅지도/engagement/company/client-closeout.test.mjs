import test from 'node:test';
import assert from 'node:assert/strict';
import {buildClientCloseout,clientDeliveryIdentity,clientCloseoutWorkKey,customerClientCloseout,deliveryKeepUntil} from './client-closeout.mjs';
const time='2026-10-08T01:00:00.000Z';
const fixture=()=>({id:'project',title:'합성 납품',stage:'delivered',nextContactDate:'',internalNotes:'PRIVATE-NOTE',versions:[{id:'preview',kind:'preview',label:'승인 시안',approvedAt:time,createdAt:time,url:'https://example.test/preview'},{id:'final',kind:'final',approvedPreviewId:'preview',createdAt:time,label:'최종 영상',guide:'사용 안내',media:{id:'media',diskName:'private.mp4',mimeType:'video/mp4',fileName:'final.mp4'}}],messages:[],deliveryReceipts:[],closureHistory:[]});
function received(row){row.deliveryReceipts.push({id:'receipt',deliveryKey:clientDeliveryIdentity(row).deliveryKey,confirmedAt:time,versionIds:['final'],actor:'customer'});return row;}
function closed(row){received(row);row.closureHistory.push({id:'closure',deliveryKey:clientDeliveryIdentity(row).deliveryKey,receiptId:'receipt',workKey:clientCloseoutWorkKey(row),closedAt:time,summaryText:buildClientCloseout(row).summaryText});return row;}
test('file, guide, preview and media identity changes never inherit receipt',()=>{for(const mutate of [r=>r.versions[1].guide+=' changed',r=>r.versions[1].label+=' changed',r=>r.versions[1].media.id='other',r=>r.versions.push({...r.versions[1],id:'new'}),r=>r.versions.push({id:'preview2',kind:'preview'})]){const row=received(fixture()),key=clientDeliveryIdentity(row).deliveryKey;mutate(row);assert.notEqual(clientDeliveryIdentity(row).deliveryKey,key);assert.equal(buildClientCloseout(row).receipt,null);assert.equal(customerClientCloseout(row).receipt,null);assert.equal(row.deliveryReceipts.length,1);}});
test('KST deadline is inclusive and disabled reminders never become overdue',()=>{const row=fixture();assert.equal(buildClientCloseout(row,{now:'2026-10-10T14:59:59.999Z'}).overdue,false);assert.equal(buildClientCloseout(row,{now:'2026-10-10T15:00:00.000Z'}).overdue,true);row.deliveryReminderDays=0;assert.equal(buildClientCloseout(row).dueDate,'');assert.equal(buildClientCloseout(row).overdue,false);});
test('customer view has only exact receipt fields and omits internal summary, contact, paths and reminders',()=>{const row=closed(fixture());row.nextContactDate='2026-10-15';row.contact='PRIVATE-CONTACT';const c=customerClientCloseout(row);assert.deepEqual(Object.keys(c).sort(),['approvedPreviewId','canConfirm','canReview','deliveredAt','deliveryKey','earlierReceipts','earlierReviews','files','keepUntil','portfolioConsent','receipt','review','status','statusLabel'].sort());assert.equal(c.keepUntil,keepFrom(clientDeliveryIdentity(row).deliveredAt),'보관 기한(12-18): 의뢰서 없이 직원이 만든 프로젝트도 납품한 날(한국 날짜)부터 365일');assert.equal(c.review,null);assert.deepEqual(c.earlierReceipts,[]);assert.doesNotMatch(JSON.stringify(c),/PRIVATE|private.mp4|summaryText|remindAfterDays|nextContactDate/);});
test('new work invalidates closure even when contact is cleared later, preserving historical record',()=>{const row=closed(fixture());assert.equal(buildClientCloseout(row).status,'closed');row.closeoutWorkRevision=1;row.nextContactDate='2026-10-15';assert.equal(buildClientCloseout(row).status,'follow_up');row.closeoutWorkRevision=2;row.nextContactDate='';assert.equal(buildClientCloseout(row).status,'ready');assert.equal(buildClientCloseout(row).closure,null);assert.equal(buildClientCloseout(row).lastClosure.id,'closure');});
test('pending support and workflow changes reopen closure without discarding receipt',()=>{const row=closed(fixture());row.messages.push({id:'question',author:'customer',action:'support',text:'PRIVATE-BODY',resolved:false});assert.equal(buildClientCloseout(row).status,'follow_up');row.messages[0].resolved=true;row.messages[0].resolvedAt=time;assert.equal(buildClientCloseout(row).status,'ready');assert.ok(buildClientCloseout(row).receipt);assert.doesNotMatch(buildClientCloseout(row).summaryText,/PRIVATE-BODY/);assert.equal(row.closureHistory.length,1);});
// 판 3c: 최종본을 더 올려 묶음이 바뀌어도 앞선 수령 확인은 시각만 손님에게 남는다(묶음 열쇠 · 기록 번호 · 받은 판은 내리지 않음).
test('earlier receipts survive a new delivery bundle as times only, one per bundle, newest ten',()=>{const row=received(fixture()),oldKey=clientDeliveryIdentity(row).deliveryKey;row.deliveryReceipts.push({id:'again',deliveryKey:oldKey,confirmedAt:'2026-10-08T02:00:00.000Z',versionIds:['final'],actor:'customer'},{id:'bad',deliveryKey:'x',confirmedAt:'not-a-date'});row.versions.push({...row.versions[1],id:'final2',label:'세로 판'});const c=customerClientCloseout(row);assert.notEqual(c.deliveryKey,oldKey);assert.equal(c.receipt,null);assert.equal(c.canConfirm,true);assert.deepEqual(c.earlierReceipts,[{confirmedAt:'2026-10-08T02:00:00.000Z'}]);assert.doesNotMatch(JSON.stringify(c.earlierReceipts),/again|receipt|final|deliveryKey/);for(let i=0;i<12;i++)row.deliveryReceipts.push({id:'r'+i,deliveryKey:'k'+i,confirmedAt:`2026-10-${String(10+i).padStart(2,'0')}T00:00:00.000Z`});const many=customerClientCloseout(row).earlierReceipts;assert.equal(many.length,10);assert.equal(many.at(-1).confirmedAt,'2026-10-21T00:00:00.000Z');const mixed=received(fixture());mixed.versions.push({...mixed.versions[1],id:'final2',label:'세로 판'});for(let i=0;i<10;i++)mixed.deliveryReceipts.push({id:'m'+i,deliveryKey:'m'+i,confirmedAt:`2026-11-08T18:0${i}:00+09:00`});mixed.deliveryReceipts.push({id:'z',deliveryKey:'z',confirmedAt:'2026-11-08T09:30:00Z'});assert.equal(customerClientCloseout(mixed).earlierReceipts.at(-1).confirmedAt,'2026-11-08T09:30:00Z','sorted by time, not by text, when time zones are written differently (GPT GA1)');assert.equal(customerClientCloseout(mixed).earlierReceipts.length,10);row.deliveryReceipts.push({id:'now',deliveryKey:c.deliveryKey,confirmedAt:time});assert.ok(customerClientCloseout(row).receipt);assert.ok(customerClientCloseout(row).earlierReceipts.every(entry=>Object.keys(entry).join()==='confirmedAt'));});
test('archived and non-delivered projects cannot be closed despite prior receipt',()=>{for(const stage of ['archived','review','producing']){const row=closed(fixture());row.stage=stage;assert.equal(buildClientCloseout(row).canClose,false);assert.equal(customerClientCloseout(row).canConfirm,false);}});

// v2-r2 GA1 · GA5: 마감 카드의 후기 복사와 화면 새로고침(clientDeskLoad)이 엇갈려도 새로고침이 끝나고(loading 풀림), 최신 판 8(비공개)이 남고, 클립보드에 쓰지 않는다.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {staffDeliveryReview} from './client-delivery-review.mjs';
const tick=()=>new Promise(done=>setTimeout(done,5));
const reviewAs=(consent,updatedAt)=>staffDeliveryReview({studio:{request:{answers:{kind:'food'}}},deliveryReviews:[{deliveryKey:'bundle',beforeWorry:'',helpfulPoint:'도움',changeAfter:'',consent,displayName:consent==='named'?'달빛':'',submittedAt:'2026-12-03T00:00:00Z',updatedAt}]},'bundle');
function deskFixture(){
  const id='11111111-1111-4111-8111-111111111111';
  const makeProject=(review,revision)=>({id,revision,title:'로컬 후기',ownerId:'owner',teamId:'team',stage:'delivered',versions:[],messages:[],closeout:{deliveryKey:'bundle',files:[{id:'final',label:'최종 영상'}],deliveredAt:'2026-12-01T00:00:00Z',receipt:{confirmedAt:'2026-12-02T00:00:00Z'},remindAfterDays:3,dueDate:'',overdue:false,status:'ready',statusLabel:'마감할 수 있음',pendingRequests:0,nextContactDate:'',canClose:true,canEdit:true,checks:[],closure:null,lastClosure:null,summaryText:'요약',requestText:'요청',review}});
  const payload=project=>({projects:[project],canWrite:true,members:[],reviewers:[],stages:{delivered:'납품'}});
  const v7=makeProject(reviewAs('named','2026-12-04T00:00:00Z'),7),v8=makeProject(reviewAs('private','2026-12-05T02:00:00Z'),8);
  const pending=[],copies=[];
  const element={innerHTML:'',querySelectorAll:()=>[],contains:()=>false,focus(){},scrollIntoView(){}};
  const context=vm.createContext({console,queueMicrotask,URL,URLSearchParams,Date,Intl,structuredClone,escape:value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),location:new URL('http://localhost:64046/?tab=workroom&section=clients'),history:{replaceState(){}},state:{user:{id:'owner',role:'member',teamId:'team'},tab:'workroom'},wr:{view:'clients'},document:{activeElement:null,querySelector:()=>null,querySelectorAll:()=>[],getElementById:key=>key==='client-closeout-'+id?element:null,addEventListener(){}},window:{scrollX:0,scrollY:0,scrollTo(){}},requestAnimationFrame(){},render(){},selectWorkspaceView(){},notify(){},navigator:{clipboard:{async writeText(value){copies.push(value);}}},api(path){return new Promise(resolve=>pending.push({path,resolve}));}});
  for(const name of ['client-projects.js','client-closeout.js'])vm.runInContext(readFileSync(new URL('public/'+name,import.meta.url),'utf8'),context);
  const run=code=>vm.runInContext(code,context);
  context.id=id;context.v7=v7;
  run('clientDesk.userId="owner";clientDesk.id=id;clientDesk.data={projects:[structuredClone(v7)],canWrite:true,members:[],reviewers:[],stages:{delivered:"납품"}};ccloseIdentity()');
  // 기다리는 요청을 응답한다: 새로고침(목록+작업 흐름)은 가장 늦게 보낸 목록 요청, 복사 전 다시 읽기는 가장 먼저 보낸 목록 요청이다.
  const answer=(path,value,last=false)=>{const index=last?pending.findLastIndex(entry=>entry.path===path):pending.findIndex(entry=>entry.path===path);assert.ok(index>=0,'기다리는 요청 '+path);pending.splice(index,1)[0].resolve(value);};
  const answerLoad=()=>{answer('/api/client-projects',payload(v8),true);answer('/api/client-workflow',{items:[],projectGroups:[]});};
  const answerCopy=()=>answer('/api/client-projects',payload(v7));
  return {run,copies,pending,answer,answerLoad,answerCopy,element,payload,makeProject};
}
test('v2-r2 GA1 · GA5: 새로고침 중에는 후기 복사를 시작하지 않고, 새로고침은 정상 종료해 판 8(비공개)을 반영한다',async()=>{
  const f=deskFixture();
  assert.match(f.run('ccloseContents(ccloseProject(id))'),/data-closeout-action="copy-review"/);
  const load=f.run('clientDeskLoad()');
  assert.equal(f.run('clientDesk.loading'),true);
  assert.match(f.run('ccloseContents(ccloseProject(id))'),/data-closeout-action="copy-review"[^>]*disabled/,'새로고침 중에는 복사 단추가 잠긴다');
  const requestBefore=f.run('clientDesk.request');
  assert.equal(await f.run('ccloseCopyReview(id)'),false,'새로고침 중 복사는 바로 거절');
  assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/새로 불러오는 중이라 복사하지 않았어요/,'설계 검토 A-2: 거절 까닭을 남긴다');
  assert.equal(f.run('clientDesk.request'),requestBefore,'복사가 공용 순번을 건드리지 않는다');
  assert.equal(f.pending.filter(entry=>entry.path==='/api/client-projects').length,1,'복사는 서버를 다시 부르지 않았다');
  f.answerLoad();await load;
  assert.equal(f.run('clientDesk.loading'),false,'새로고침이 끝나 loading이 풀린다');
  assert.equal(f.run('ccloseProject(id).revision'),8);
  assert.equal(f.run('ccloseProject(id).closeout.review.consent'),'private');
  assert.equal(f.copies.length,0,'클립보드에 쓰지 않는다');
  assert.notEqual(f.run('ccloseRecord(id).reviewCopying'),true);
});
test('v2-r2 GA1 · GA5: 복사 확인 중 새로고침이 시작되면, 응답 순서와 상관없이 판 7 응답이 판 8을 덮거나 복사되지 않는다',async()=>{
  for(const order of ['load-first','copy-first']){
    const f=deskFixture();
    const copy=f.run('ccloseCopyReview(id)');await tick();
    assert.equal(f.run('ccloseRecord(id).reviewCopying'),true,order);
    const load=f.run('clientDeskLoad()');
    assert.equal(f.run('clientDesk.loading'),true,order);
    assert.equal(f.pending.length,3,order);
    if(order==='load-first'){f.answerLoad();await load;f.answerCopy();}
    else{f.answerCopy();await tick();assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/새로 불러오는 중이라 복사하지 않았어요/,order+': 설계 검토 A-2 안내');f.answerLoad();await load;}
    assert.equal(await copy,false,order+': 복사 중단');
    assert.equal(f.run('clientDesk.loading'),false,order+': 새로고침 정상 종료');
    assert.equal(f.run('ccloseProject(id).revision'),8,order+': 판 8 유지');
    assert.equal(f.run('ccloseProject(id).closeout.review.consent'),'private',order);
    assert.equal(f.copies.length,0,order+': 클립보드 복사 0건');
    assert.equal(f.run('ccloseRecord(id).reviewCopying'),false,order);
    // load-first는 새로고침 뒤 늦은 응답이 안내를 남긴다. copy-first는 위에서 확인했고, 이어진 새로고침이 동의 변경(비공개)을 반영하며 옛 안내를 지운다(CA2).
    if(order==='load-first')assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/새로 불러오는 중이라 복사하지 않았어요/,order+': 설계 검토 A-2 안내');
    assert.doesNotMatch(f.element.innerHTML,/후기 카드 초안을 복사했어요/,order);
  }
});

// 설계 검토 A-1 · v2-r4 GA1: 후기 복사는 clientDesk.data · request를 통째로 바꾸지 않고, clientDeskLoad를 부르지 않으며, 화면 판(revision)도 올리지 않는다.
// 판을 올린 뒤 미저장 초안을 되살리면 다른 직원의 판 8 저장을 409 없이 덮기 때문이다. 후기 내용이 바뀌었으면 마감 카드의 후기만 제자리에서 바꾼다.
test('설계 검토 A-1 · v2-r4 GA1: 후기 복사는 새로고침을 부르지 않고 판 7을 지키며, 바뀐 후기만 제자리에서 반영한다',async()=>{
  const f=deskFixture();
  f.run('globalThis.loads=[];clientDeskLoad=options=>{loads.push(options);}');
  const dataBefore=f.run('clientDesk.data'),requestBefore=f.run('clientDesk.request');
  const v8=f.makeProject(reviewAs('named','2026-12-05T03:00:00Z'),8);v8.closeout.nextContactDate='2026-12-20';v8.nextContactDate='2026-12-20';v8.title='직원 B 제목';
  const copy=f.run('ccloseCopyReview(id)');await tick();
  f.answer('/api/client-projects',f.payload(v8));
  assert.equal(await copy,true,'여전히 공개 가능하면 복사한다');
  assert.deepEqual(f.copies,[v8.closeout.review.caseStudyDraft.text],'서버 최신 초안을 복사');
  assert.equal(f.run('clientDesk.data'),dataBefore,'clientDesk.data를 통째로 바꾸지 않는다');
  assert.equal(f.run('ccloseProject(id).revision'),7,'화면 판을 올리지 않는다(다른 양식 409 보호 유지)');
  assert.equal(f.run('ccloseProject(id).title'),'로컬 후기','제목 같은 다른 칸은 건드리지 않는다');
  assert.equal(f.run('ccloseProject(id).nextContactDate'),undefined,'다음 연락 칸도 건드리지 않는다');
  assert.equal(f.run('ccloseProject(id).closeout.nextContactDate'),'');
  assert.equal(f.run('ccloseProject(id).closeout.review.updatedAt'),'2026-12-05T03:00:00Z','바뀐 후기만 제자리에서 반영한다');
  assert.equal(f.run('clientDesk.request'),requestBefore,'공용 요청 순번을 건드리지 않는다');
  assert.equal(f.run('loads.length'),0,'clientDeskLoad를 부르지 않는다');
  assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/후기 카드 초안을 복사했어요/);
  // 판 8이 비공개로 바뀌었으면 복사하지 않고, 마감 카드만 비공개 상태로 바로 바꾼다(판 7 유지, 새로고침 없음).
  const revoked=f.run('ccloseCopyReview(id)');await tick();
  f.answer('/api/client-projects',f.payload(f.makeProject(reviewAs('private','2026-12-05T04:00:00Z'),8)));
  assert.equal(await revoked,false);assert.equal(f.copies.length,1);
  assert.equal(f.run('clientDesk.data'),dataBefore);assert.equal(f.run('ccloseProject(id).revision'),7);
  assert.equal(f.run('ccloseProject(id).closeout.review.consent'),'private');
  assert.equal(f.run('loads.length'),0);assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/공개 동의가 바뀌어 복사하지 않았어요/);
  assert.match(f.element.innerHTML,/비공개 후기예요/);assert.doesNotMatch(f.element.innerHTML,/data-closeout-action="copy-review"/,'낡은 복사 단추가 사라진다');
  assert.match(f.element.innerHTML,/공개 동의가 바뀌어 복사하지 않았어요/);
  // 서버 응답이 화면보다 오래된 판이면 복사하지 않고 안내만 남긴다.
  const g=deskFixture();
  const stale=g.run('ccloseCopyReview(id)');await tick();
  g.answer('/api/client-projects',g.payload(g.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),6)));
  assert.equal(await stale,false);assert.equal(g.copies.length,0);
  assert.match(g.run('ccloseRecord(id).reviewCopyMessage'),/최신 상태를 확인하는 중이에요/);
  assert.equal(g.run('ccloseRecord(id).reviewCopying'),false);
  // 납품 묶음이 바뀌었으면 복사하지 않고 낡은 복사 단추만 치운다(판 7 유지, 새로고침 없음).
  const h=deskFixture();h.run('globalThis.loads=[];clientDeskLoad=options=>{loads.push(options);}');
  const moved=h.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),8);moved.closeout.deliveryKey='bundle-2';
  const other=h.run('ccloseCopyReview(id)');await tick();
  h.answer('/api/client-projects',h.payload(moved));
  assert.equal(await other,false);assert.equal(h.copies.length,0);
  assert.equal(h.run('ccloseProject(id).revision'),7);assert.equal(h.run('ccloseProject(id).closeout.deliveryKey'),'bundle');assert.equal(h.run('ccloseProject(id).closeout.review'),null);
  assert.equal(h.run('loads.length'),0);
  assert.match(h.run('ccloseRecord(id).reviewCopyMessage'),/납품 파일이 바뀌어 복사하지 않았어요/);
  assert.doesNotMatch(h.element.innerHTML,/data-closeout-action="copy-review"/);
});

// v2-r3 GA1 · v2-r4 GA1: 화면은 판 7(브랜드명 공개), 서버는 판 8(익명 공개)이고 클립보드 쓰기가 거절되면, 새로고침 없이 마감 카드를 판 8 익명 초안으로 바로 바꾸고 그 초안을 직접 복사하라고 안내한다.
test('v2-r3 GA1 · v2-r4 GA1: 서버 초안이 바뀐 채 자동 복사가 실패하면 판 7을 지킨 채 카드만 최신 익명 초안으로 바꾼다',async()=>{
  const f=deskFixture();
  f.run('globalThis.loads=[];clientDeskLoad=options=>{loads.push(options);};navigator.clipboard.writeText=async()=>{throw new Error("denied");}');
  f.run('cclosePaint(id)');
  assert.match(f.element.innerHTML,/\[달빛 후기 초안\]/,'처음에는 판 7 브랜드명 초안이 보인다');
  const v8=f.makeProject(reviewAs('anonymous','2026-12-05T05:00:00Z'),8);
  assert.notEqual(v8.closeout.review.caseStudyDraft.text,f.run('ccloseProject(id).closeout.review.caseStudyDraft.text'),'판 8 초안은 판 7과 다르다');
  const copy=f.run('ccloseCopyReview(id)');await tick();
  f.answer('/api/client-projects',f.payload(v8));
  assert.equal(await copy,false);
  const message=f.run('ccloseRecord(id).reviewCopyMessage');
  assert.doesNotMatch(message,/위 초안을 직접 긁어서 복사해 주세요/,'낡은 판 7 초안을 긁으라고 하지 않는다');
  assert.match(message,/방금 바뀐 위 초안을 확인한 뒤 직접 복사해 주세요/);
  assert.equal(f.run('loads.length'),0,'clientDeskLoad를 부르지 않는다');
  assert.equal(f.run('ccloseProject(id).revision'),7,'판 7 유지(409 보호)');
  assert.equal(f.run('ccloseProject(id).closeout.review.consent'),'anonymous');
  assert.match(f.element.innerHTML,/음료·식품 고객님 후기 초안/,'카드가 판 8 익명 초안으로 바로 바뀐다');
  assert.doesNotMatch(f.element.innerHTML,/\[달빛 후기 초안\]/,'판 7 브랜드명 초안은 화면에서 사라진다');
  assert.match(f.element.innerHTML,/방금 바뀐 위 초안을 확인한 뒤 직접 복사해 주세요/);
  assert.equal(f.run('ccloseRecord(id).reviewCopying'),false);
  // 화면 초안이 서버 최신 초안과 같으면 기존 직접 복사 안내를 보여 준다.
  const same=f.run('ccloseCopyReview(id)');await tick();f.answer('/api/client-projects',f.payload(v8));
  assert.equal(await same,false);
  assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),/위 초안을 직접 긁어서 복사해 주세요/);
  assert.equal(f.run('loads.length'),0);assert.equal(f.run('ccloseProject(id).revision'),7);
});

// v2-r4 GA1: 직원 A가 판 7에서 제목을 고치는 사이 직원 B가 판 8로 제목을 저장했고(후기는 그대로), A의 클립보드 쓰기가 실패해도 새로고침으로 판을 8로 올리지 않는다.
test('v2-r4 GA1: 제목 초안이 있는 채 판 8 + 클립보드 실패여도 판 7과 초안을 지키고 clientDeskLoad를 부르지 않는다',async()=>{
  for(const clipboard of ['fail','ok']){
    const f=deskFixture();
    f.run('globalThis.loads=[];clientDeskLoad=options=>{loads.push(options);};clientDesk.drafts[id+":project:"]={title:"직원 A가 고치던 제목"}');
    if(clipboard==='fail')f.run('navigator.clipboard.writeText=async()=>{throw new Error("denied");}');
    const v8=f.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),8);v8.title='직원 B 제목';
    assert.equal(v8.closeout.review.caseStudyDraft.text,f.run('ccloseProject(id).closeout.review.caseStudyDraft.text'),clipboard+': 후기 초안은 그대로다');
    const copy=f.run('ccloseCopyReview(id)');await tick();
    f.answer('/api/client-projects',f.payload(v8));
    assert.equal(await copy,clipboard==='ok',clipboard);
    assert.equal(f.run('loads.length'),0,clipboard+': clientDeskLoad 0회');
    assert.equal(f.run('ccloseProject(id).revision'),7,clipboard+': 판 7 유지 — 직원 A의 저장은 서버에서 409로 막힌다');
    assert.equal(f.run('ccloseProject(id).title'),'로컬 후기',clipboard);
    assert.equal(f.run('clientDesk.drafts[id+":project:"].title'),'직원 A가 고치던 제목',clipboard+': 초안은 지우지 않는다');
    assert.equal(f.run('ccloseProject(id).closeout.review.updatedAt'),'2026-12-04T00:00:00Z',clipboard+': 후기가 그대로면 바꾸지 않는다');
    assert.match(f.run('ccloseRecord(id).reviewCopyMessage'),clipboard==='fail'?/위 초안을 직접 긁어서 복사해 주세요/:/후기 카드 초안을 복사했어요/,clipboard);
    assert.equal(f.run('ccloseRecord(id).reviewCopying'),false,clipboard);
  }
});
// r112 GB2: 후기 복사의 목록 요청이 403으로 늦게 실패하기 전에 마감 저장(공용 순번 증가)이 먼저 끝났으면, 늦은 403은 프로젝트를 치우지 않는다.
test('r112 GB2: 마감 저장이 먼저 끝난 뒤 늦게 온 복사 확인 403은 ccloseRevoke를 부르지 않는다',async()=>{
  const f=deskFixture();
  f.run('globalThis.waiting=[];api=(path,body)=>new Promise((resolve,reject)=>waiting.push({path,body,resolve,reject}));clientDesk.drafts[id+":project:"]={title:"고치던 제목"}');
  const take=path=>f.run('(()=>{const i=waiting.findIndex(entry=>entry.path==='+JSON.stringify(path)+');if(i<0)throw new Error("기다리는 요청 없음 "+'+JSON.stringify(path)+');return waiting.splice(i,1)[0];})()');
  const copy=f.run('ccloseCopyReview(id)');await tick();
  assert.equal(f.run('ccloseRecord(id).reviewCopying'),true);
  const copyRequest=take('/api/client-projects');
  const requestBefore=f.run('clientDesk.request');
  const save=f.run('ccloseMutate(id,"set_reminder",{remindAfterDays:5})');await tick();
  assert.ok(f.run('clientDesk.request')>requestBefore,'마감 저장이 공용 순번을 올린다');
  const saved=f.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),8);saved.closeout.remindAfterDays=5;
  take('/api/client-projects/'+f.run('id')+'/closeout').resolve({project:saved});
  assert.equal(await save,true,'마감 저장 성공');
  copyRequest.reject(Object.assign(new Error('이 프로젝트를 볼 권한이 없어졌어요.'),{status:403}));
  assert.equal(await copy,false);
  assert.ok(f.run('ccloseProject(id)'),'프로젝트가 화면에 남는다');
  assert.equal(f.run('ccloseProject(id).revision'),8,'저장 결과(판 8)가 유지된다');
  assert.equal(f.run('clientDesk.id'),f.run('id'),'선택이 풀리지 않는다');
  assert.equal(f.run('clientDesk.drafts[id+":project:"]?.title'),'고치던 제목','초안이 지워지지 않는다');
  assert.equal(f.run('ccloseRecord(id).reviewCopying'),false);
  assert.match(f.element.innerHTML,/data-closeout-action="copy-review"/,'후기 카드 초안이 그대로 보인다');
  assert.equal(f.run('ccloseRecord(id).reviewCopyMessage'),'새로 불러오는 중이라 복사하지 않았어요. 잠시 뒤 다시 눌러 주세요.','r112-r2 GA4: 늦은 403에도 복사 중단 안내를 남긴다');
  assert.match(f.element.innerHTML,/새로 불러오는 중이라 복사하지 않았어요/);
  assert.equal(f.copies.length,0);
  // 순번이 그대로면(settled) 403은 지금처럼 권한 회수로 처리한다.
  const g=deskFixture();
  g.run('globalThis.waiting=[];api=(path,body)=>new Promise((resolve,reject)=>waiting.push({path,body,resolve,reject}))');
  const revoked=g.run('ccloseCopyReview(id)');await tick();
  g.run('waiting.shift().reject(Object.assign(new Error("권한 없음"),{status:403}))');
  assert.equal(await revoked,false);
  assert.equal(g.run('ccloseProject(id)'),undefined,'settled 상태의 403은 프로젝트를 치운다');
});
// r112-r2 GA4: 마감 저장이 먼저 끝난 뒤 복사 확인이 500으로 늦게 실패해도 권한은 그대로 두고, 복사 중 표시를 끄며 복사 중단 안내를 보여 준다.
test('r112-r2 GA4: 마감 저장이 먼저 끝난 뒤 늦게 온 복사 확인 500은 권한을 유지하고 복사 중단 안내를 보인다',async()=>{
  const f=deskFixture();
  f.run('globalThis.waiting=[];globalThis.revokes=[];api=(path,body)=>new Promise((resolve,reject)=>waiting.push({path,body,resolve,reject}));const realRevoke=ccloseRevoke;ccloseRevoke=(...args)=>{revokes.push(args);return realRevoke(...args);}');
  const take=path=>f.run('(()=>{const i=waiting.findIndex(entry=>entry.path==='+JSON.stringify(path)+');if(i<0)throw new Error("기다리는 요청 없음 "+'+JSON.stringify(path)+');return waiting.splice(i,1)[0];})()');
  const copy=f.run('ccloseCopyReview(id)');await tick();
  assert.equal(f.run('ccloseRecord(id).reviewCopying'),true);
  const copyRequest=take('/api/client-projects');
  const save=f.run('ccloseMutate(id,"set_reminder",{remindAfterDays:5})');await tick();
  const saved=f.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),8);saved.closeout.remindAfterDays=5;
  take('/api/client-projects/'+f.run('id')+'/closeout').resolve({project:saved});
  assert.equal(await save,true,'마감 저장 성공');
  copyRequest.reject(Object.assign(new Error('서버 오류'),{status:500}));
  assert.equal(await copy,false);
  assert.equal(f.run('revokes.length'),0,'권한 회수를 부르지 않는다');
  assert.ok(f.run('ccloseProject(id)'),'프로젝트가 화면에 남는다');
  assert.equal(f.run('ccloseProject(id).revision'),8);
  assert.equal(f.run('ccloseRecord(id).reviewCopying'),false,'복사 중 표시가 꺼진다');
  assert.equal(f.run('ccloseRecord(id).reviewCopyMessage'),'새로 불러오는 중이라 복사하지 않았어요. 잠시 뒤 다시 눌러 주세요.');
  assert.match(f.element.innerHTML,/새로 불러오는 중이라 복사하지 않았어요/,'안내가 화면에 보인다');
  assert.equal(f.copies.length,0);
});

// r112 GB3: 복사 확인 중 납품 묶음이 바뀌어 후기가 비워져도 안내 문구가 마감 카드에 보인다.
test('r112 GB3: 납품 묶음이 바뀌어 후기가 비면 안내를 role="status"로 그린다',async()=>{
  const f=deskFixture();
  const moved=f.makeProject(reviewAs('named','2026-12-04T00:00:00Z'),8);moved.closeout.deliveryKey='bundle-2';
  const copy=f.run('ccloseCopyReview(id)');await tick();
  f.answer('/api/client-projects',f.payload(moved));
  assert.equal(await copy,false);
  assert.equal(f.run('ccloseProject(id).closeout.review'),null);
  assert.match(f.element.innerHTML,/<p class="cclose-note" role="status">납품 파일이 바뀌어 복사하지 않았어요\. 화면을 새로 불러와 주세요\.<\/p>/);
  assert.doesNotMatch(f.element.innerHTML,/data-closeout-action="copy-review"/);
});

// 손님에게 약속하는 보관 날짜를 시험이 따로 계산한다: 납품한 때의 한국 날짜 + 365일.
const keepFrom=iso=>new Date(Date.parse(new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,10)+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);
test('보관 기한(12-18 구현 검수 GA8 · CA2): 한국 날짜로 넘어가는 경계 · 윤년 · 결제 확인 전 의뢰',()=>{
  assert.equal(deliveryKeepUntil({},'2026-12-17T14:59:59.000Z'),'2027-12-17','한국 12월 17일 23:59');
  assert.equal(deliveryKeepUntil({},'2026-12-17T15:00:00.000Z'),'2027-12-18','한국 12월 18일 0시');
  assert.equal(deliveryKeepUntil({},'2027-02-28T15:00:00.000Z'),'2028-02-29','한국 2027-03-01 + 365일은 윤년 2월 29일');
  for(const iso of ['2026-12-17T14:59:59.000Z','2026-12-17T15:00:00.000Z','2027-02-28T15:00:00.000Z'])assert.equal(deliveryKeepUntil({},iso),keepFrom(iso));
  assert.equal(deliveryKeepUntil({studio:{request:{payment:{status:'requested'}}}},'2026-12-17T15:00:00.000Z'),'','결제 확인 전 의뢰는 약속하지 않는다');
  assert.equal(deliveryKeepUntil({},'어제'),'');
});
