// PULSE 사장님 미니 CRM 및 브랜드 킷 테스트(2026-12-07).
// 프로젝트별 독립 CRM 키(project:<id>)로 담당자 이관·상태 변경·동명 상호·90일 정리 시
// 정보 섞임과 메모 유실을 원천 차단한다(2026-12-07 유호님 승인).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {PULSE_SALES_INDEX,PULSE_MARKETING_REPORTS} from './pulse-marketing.mjs';
import {PULSE_CLIENT_CRM_REV_KIND,crmRevKeyOf} from './pulse-crm.mjs';

test('CRM은 프로젝트별 독립 키와 팀 ACL을 지키며 결제·성과·브랜드 킷·리마인드·이관·90일 정리를 안전하게 처리한다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-crm-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const owner=app.store.createUser({name:'담당자',email:'owner@synth.test',role:'member',teamId:'team-a'});
  const outsider=app.store.createUser({name:'타팀',email:'out@synth.test',role:'member',teamId:'team-b'});
  const viewer=app.store.createUser({name:'뷰어',email:'view@synth.test',role:'viewer',teamId:'team-a'});
  const tok=u=>app.store.mint('session',u.id,{csrfToken:'csrf-'+u.id},120);
  const call=(u,tVal,path,body)=>fetch(base+path,{
    method:body===undefined?'GET':'POST',
    headers:{Cookie:'synk_company_session='+tVal,Origin:app.origin,'X-CSRF-Token':'csrf-'+u.id,...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),
  }).then(async r=>({status:r.status,data:await r.json()}));

  const p1=app.clientProjects.save(admin,{title:'봄 신메뉴 15초',customerName:'합성 로스터리',stage:'producing',ownerId:owner.id}).project;
  const p2=app.clientProjects.save(admin,{title:'여름 빙수 30초',customerName:'합성 로스터리',stage:'producing',ownerId:owner.id}).project;

  // 결제 확정 금액과 판매 결과 색인 주입 (GA11: 의뢰서에 실제 전화번호를 넣어 빈 문자열 덮어쓰기 회귀를 검증)
  const row1=app.store.get('clientProjects',p1.id);
  app.store.put('clientProjects',p1.id,{...row1,studio:{...row1.studio,request:{schemaVersion:1,number:'P-2026-001',status:'confirmed',answers:{company:'합성 로스터리',phone:'010-9999-1111',avoid:['최고급'],screenText:'매일 로스팅'},payment:{status:'confirmed',amount:290000}}}});
  const row2=app.store.get('clientProjects',p2.id);
  app.store.put('clientProjects',p2.id,{...row2,studio:{...row2.studio,request:{schemaVersion:1,number:'P-2026-002',status:'confirmed',answers:{company:'합성 로스터리',package:'s30'},payment:{status:'confirmed',amount:590000}}}});
  app.store.put(PULSE_SALES_INDEX,p1.id,{projectId:p1.id,heads:[
    {kind:'sales',runId:'2026-10-spring',title:'10월 결과',measuredAt:{from:'2026-10-01T00:00:00Z',to:'2026-10-31T14:59:59Z'},summaryLine:'최소 12명',uploadedAt:'2026-11-01T00:00:00Z'},
    {kind:'sales',runId:'2026-11-spring',title:'11월 결과',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},summaryLine:'최소 42명',uploadedAt:'2026-12-01T00:00:00Z'},
  ]});
  app.store.put(PULSE_MARKETING_REPORTS,`${p1.id}:sales:2026-10-spring`,{projectId:p1.id,kind:'sales',runId:'2026-10-spring',report:{kind:'sales',total:{buyers:12,items:15,amount:300000}}});
  app.store.put(PULSE_MARKETING_REPORTS,`${p1.id}:sales:2026-11-spring`,{projectId:p1.id,kind:'sales',runId:'2026-11-spring',report:{kind:'sales',total:{buyers:42,items:50,amount:1200000}}});

  // 담당자 조회 -> 각 프로젝트마다 독립 CRM 키(project:<id>)로 분리되고, 복수 리포트 최소 구매자는 최댓값 하한(42명) 유지
  const listed=await call(owner,tok(owner),'/api/pulse/crm');
  assert.equal(listed.status,200);
  assert.equal(listed.data.clients.length,2,'프로젝트마다 독립 CRM 카드로 관리한다');
  const client=listed.data.clients.find(c=>c.projects[0].id===p1.id);
  const client2=listed.data.clients.find(c=>c.projects[0].id===p2.id);
  assert.equal(client.clientKey,`project:${p1.id}`);
  assert.notEqual(client.clientKey,client2.clientKey);
  assert.equal(client.stats.projectCount,1);
  assert.equal(client.stats.totalPaidAmount,290000);
  assert.equal(client.stats.totalMinBuyers,42,'기간·영상 간 중복 구매자 과대 계상을 막기 위해 최댓값 하한(42명) 사용');
  assert.equal(client.phone,'010-9999-1111','초기 조회는 의뢰서 전화번호를 보여 준다');
  assert.equal(client.canEdit,true);

  // 타팀 직원은 열람 불가(0건) 및 수정 403
  const outList=await call(outsider,tok(outsider),'/api/pulse/crm');
  assert.equal(outList.data.clients.length,0);
  const outSave=await call(outsider,tok(outsider),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:0,staffNote:'몰래 쓰기'});
  assert.equal(outSave.status,403);

  // 뷰어는 저장 403
  const viewSave=await call(viewer,tok(viewer),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:0,staffNote:'뷰어 쓰기'});
  assert.equal(viewSave.status,403);

  // 담당자 브랜드 킷 + 다음 제안 리마인드 저장
  const saved=await call(owner,tok(owner),'/api/pulse/crm/save',{
    clientKey:client.clientKey,
    revision:client.revision,
    phone:'',
    storeUrl:'http://legacy-shop.example.com/synth',
    brandKit:{tone:'따뜻하고 담백한 아침 톤',avoidWords:'',mustInclude:'국산 원두',logoNote:'흰색 로고 우상단',visualNote:'자연광 선호'},
    nextFollowUp:{date:'2026-12-20',note:'연말 선물세트 훅 변형 제안'},
    staffNote:'사장님 카톡 답장 빠름',
  });
  assert.equal(saved.status,200);
  assert.equal(saved.data.client.revision,1);
  assert.equal(saved.data.client.phone,'','빈 문자열로 지운 연락처가 의뢰서 값으로 되돌아가지 않는다');
  const reloadedAfterClear=(await call(owner,tok(owner),'/api/pulse/crm')).data.clients.find(c=>c.clientKey===client.clientKey);
  assert.equal(reloadedAfterClear?.phone,'','재조회에서도 지운 연락처가 의뢰서 값으로 되돌아가지 않는다');
  assert.equal(saved.data.client.brandKit.avoidWords,'','빈 문자열로 지운 금지어가 의뢰서 값으로 되돌아가지 않는다');
  assert.equal(saved.data.client.storeUrl,'http://legacy-shop.example.com/synth','기존 http 가게 링크도 저장된다');
  assert.equal(saved.data.client.nextFollowUp.date,'2026-12-20');
  assert.equal(saved.data.client.staffNote,'사장님 카톡 답장 빠름');

  // 낡은 revision으로 다시 저장하면 409 충돌
  const stale=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:0,staffNote:'덮어쓰기 시도'});
  assert.equal(stale.status,409);

  // nextFollowUp 중 메모만 보내도 기존 날짜 유지
  const partialFollow=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:1,nextFollowUp:{note:'메모만 수정'}});
  assert.equal(partialFollow.status,200);
  assert.equal(partialFollow.data.client.nextFollowUp.date,'2026-12-20');
  assert.equal(partialFollow.data.client.nextFollowUp.note,'메모만 수정');

  // 담당자 이관 시 대상 담당자에게 같은 상호 프로젝트가 이미 있어도 두 CRM이 모두 100% 독립 보존된다(유실·병합 충돌 원천 차단)
  const pOutSame=app.clientProjects.save(admin,{title:'타팀 동명 상호',customerName:'합성 로스터리',stage:'producing',ownerId:outsider.id}).project;
  const outSameKey=`project:${pOutSame.id}`;
  const outOwnSave=await call(outsider,tok(outsider),'/api/pulse/crm/save',{clientKey:outSameKey,revision:0,email:'b@synth.test',staffNote:'B팀 전용 메모'});
  assert.equal(outOwnSave.status,200);
  const row1Cur=app.store.get('clientProjects',p1.id);
  app.clientProjects.save(admin,{title:'봄 신메뉴 15초',customerName:'합성 로스터리',stage:'producing',ownerId:outsider.id,revision:row1Cur.revision},p1.id);
  const outAfterTransfer=await call(outsider,tok(outsider),'/api/pulse/crm');
  const transferred=outAfterTransfer.data.clients.find(c=>c.clientKey===client.clientKey);
  const originalOut=outAfterTransfer.data.clients.find(c=>c.clientKey===outSameKey);
  assert.equal(transferred?.staffNote,'사장님 카톡 답장 빠름','이관 후에도 기존 CRM 메모·일정이 그대로 유지된다');
  assert.equal(transferred?.nextFollowUp?.date,'2026-12-20');
  assert.equal(originalOut?.staffNote,'B팀 전용 메모','대상 담당자의 기존 동명 상호 CRM도 섞이지 않고 보존된다');

  // 의뢰서 상태가 draft -> confirmed로 바뀌어도 CRM 키와 판 번호·메모가 그대로 유지된다
  const pDraft=app.clientProjects.save(admin,{title:'초안 전환 테스트',customerName:'꽃집',stage:'received',ownerId:owner.id}).project;
  const dRow=app.store.get('clientProjects',pDraft.id);
  app.store.put('clientProjects',pDraft.id,{...dRow,studio:{...dRow.studio,request:{schemaVersion:1,number:'P-2026-501',status:'draft',answers:{company:'꽃집',phone:'010-1111-2222'}}}});
  const draftKey=`project:${pDraft.id}`;
  assert.equal((await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:draftKey,revision:0,staffNote:'초안 단계 메모'})).status,200);
  const dRow2=app.store.get('clientProjects',pDraft.id);
  app.store.put('clientProjects',pDraft.id,{...dRow2,studio:{...dRow2.studio,request:{...dRow2.studio.request,status:'confirmed'}}});
  const afterConfirm=(await call(owner,tok(owner),'/api/pulse/crm')).data.clients.find(c=>c.clientKey===draftKey);
  assert.equal(afterConfirm?.staffNote,'초안 단계 메모','draft -> confirmed 전환 시에도 CRM 키·메모 유지');
  assert.equal(afterConfirm?.revision,1);

  // 90일 정리(retireRequest) 시 해당 프로젝트 CRM 삭제 및 타 프로젝트 영향 없음 + 감사 기록은 불투명 UUID
  const pRetire=app.clientProjects.save(admin,{title:'미결제 의뢰',customerName:'사라질 가게',stage:'received',ownerId:owner.id}).project;
  const rRow=app.store.get('clientProjects',pRetire.id);
  app.store.put('clientProjects',pRetire.id,{...rRow,studio:{...rRow.studio,request:{schemaVersion:1,number:'P-2026-777',status:'draft',answers:{company:'사라질 가게',phone:'010-7777-8888',email:'gone@synth.test'}}}});
  const retireKey=`project:${pRetire.id}`;
  const noRevCrm=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireKey,staffNote:'판 번호 없음'});
  assert.equal(noRevCrm.status,400);
  const savedRetire=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireKey,revision:0,phone:'010-7777-8888',email:'gone@synth.test',nextFollowUp:{date:'2026-12-30',note:'연락'},staffNote:'잠깐 메모'});
  assert.equal(savedRetire.status,200);
  assert.equal(Object.hasOwn(app.store.get('pulseClientCrm',retireKey),'phone'),false,'고치지 않은 의뢰서 연락처는 CRM에 복제하지 않는다');
  const crmAudit=app.store.all('audit').filter(a=>a?.action==='pulse-crm-saved').at(-1);
  assert.match(String(crmAudit?.subject||''),/^crm:[0-9a-f-]{36}$/i,'감사 기록 주체가 불투명 UUID(crm:<uuid>)로 기록된다');
  app.clientProjects.retireRequest(pRetire.id,{request:{schemaVersion:1,number:'P-2026-777',status:'retired'}});
  assert.equal(app.store.get('pulseClientCrm',retireKey),null,'90일 정리 후 해당 프로젝트 CRM 사본 삭제');
  // GA10: 정리 직후 해당 키의 단조 판 바닥(pulseClientCrmRev)이 삭제 전 판(1)보다 커지고, 다른 프로젝트 CRM과 판 번호는 그대로 유지된다.
  const revFloor=app.store.get(PULSE_CLIENT_CRM_REV_KIND,crmRevKeyOf(retireKey));
  assert.ok(Number.isSafeInteger(revFloor?.revision)&&revFloor.revision>1,'90일 정리 후 pulseClientCrmRev 바닥 판 번호가 삭제 전 판(1)보다 증가한다');
  const untouchedDraft=app.store.get('pulseClientCrm',draftKey);
  assert.equal(untouchedDraft?.staffNote,'초안 단계 메모','90일 정리 후에도 다른 프로젝트의 CRM 문서는 그대로 보존된다');
  assert.equal(untouchedDraft?.revision,1,'90일 정리 후에도 다른 프로젝트의 CRM 판 번호는 그대로 유지된다');
  assert.equal((await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireKey,revision:1,staffNote:'정리 후 저장'})).status,403);

  // GA8/CA4: 보관(archived) 프로젝트는 관리자 목록에서도 canEdit:false이고, 저장 시 보관 해제 안내(409)를 반환한다.
  const pArch=app.clientProjects.save(admin,{title:'보관된 의뢰',customerName:'보관 상점',stage:'archived',ownerId:owner.id}).project;
  const archKey=`project:${pArch.id}`;
  const adminList=await call(admin,tok(admin),'/api/pulse/crm');
  const archClient=adminList.data.clients.find(c=>c.clientKey===archKey);
  assert.equal(archClient?.canEdit,false,'보관 프로젝트는 관리자 목록에서도 canEdit:false로 표시된다');
  const archSave=await call(admin,tok(admin),'/api/pulse/crm/save',{clientKey:archKey,revision:0,staffNote:'보관 중 메모 시도'});
  assert.equal(archSave.status,409,'보관 프로젝트 CRM 저장 시 403 대신 409(보관 해제 필요)를 반환한다');

  // 동명이인 개인 고객 두 명도 서로 다른 프로젝트 키로 완전 격리
  const pInd1=app.clientProjects.save(admin,{title:'개인 의뢰 1',customerName:'김민수',stage:'producing',ownerId:owner.id}).project;
  const pInd2=app.clientProjects.save(admin,{title:'개인 의뢰 2',customerName:'김민수',stage:'producing',ownerId:owner.id}).project;
  const indClients=(await call(owner,tok(owner),'/api/pulse/crm')).data.clients.filter(c=>c.name==='김민수');
  assert.equal(indClients.length,2);
  assert.notEqual(indClients[0].clientKey,indClients[1].clientKey);
  assert.equal(indClients[0].clientKey.includes('김민수'),false,'clientKey에 실명이 포함되지 않는다');

  // ship-be GA1/GA2/GA3/CA4 + r2 GA2/GA5/GA8/GA9: 수동 접수 연락처(괄호 지역번호 포함)·담당자 정정 이메일·금액 없는 크몽 선결제·연락처 변경 시 판 하한 독립 증가·긴 win 자동 톤 잘림
  const pManual=app.clientProjects.save(admin,{title:'수동 접수 건',customerName:'수동상점',contact:'박사장 · (02) 1234-5678 · manual@synth.test',stage:'producing',ownerId:owner.id}).project;
  const mRow=app.store.get('clientProjects',pManual.id);
  const longWin='가'.repeat(230)+'\n둘째 줄';
  app.store.put('clientProjects',pManual.id,{...mRow,studio:{...mRow.studio,request:{schemaVersion:1,number:'P-2026-990',status:'confirmed',answers:{company:'수동상점',email:'old@synth.test',win:longWin},contact:{email:'fixed@synth.test',basedOn:'old@synth.test'},payment:{status:'confirmed',channel:'kmong',prepaid:true,kmongOrderNo:'KM-9901'}}}});
  const mClient=(await call(owner,tok(owner),'/api/pulse/crm')).data.clients.find(c=>c.clientKey===`project:${pManual.id}`);
  assert.equal(mClient?.email,'fixed@synth.test','GA2: 담당자가 request_contact로 정정한 이메일이 우선 보인다');
  assert.equal(mClient?.phone,'(02) 1234-5678','r2 GA2/GA8: 괄호 지역번호가 포함된 수동 접수 전화번호가 온전히 반영된다');
  assert.equal(mClient?.stats?.unpricedPaidCount,1,'GA3: 금액 없는 크몽 선결제는 unpricedPaidCount로 별도 표기된다');
  assert.equal(mClient?.projects?.[0]?.paidUnpriced,true);
  assert.equal(mClient?.projects?.[0]?.paidLabel,'금액 없음','r2 GA9: 금액 없는 크몽 선결제는 paidLabel 금액 없음으로 표시된다');
  assert.ok([...mClient.brandKit.tone].length<=200&&!mClient.brandKit.tone.includes('\n'),'CA4: 긴 win 자동 톤은 200자·줄바꿈 제거로 저장 가능하다');
  // 프로젝트 연락처가 바뀌면 CRM 판 하한이 올라가 expectedSourceTag를 생략한 낡은 판 번호 저장도 독립적으로 409로 막는다(GA1/r2 GA5)
  const mCur=app.store.get('clientProjects',pManual.id);
  app.clientProjects.save(admin,{title:'수동 접수 건',customerName:'수동상점',contact:'박사장 · 010-4444-5555 · manual@synth.test',stage:'producing',ownerId:owner.id,revision:mCur.revision},pManual.id);
  const staleRevOnly=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:mClient.clientKey,revision:mClient.revision,nextFollowUp:{date:'2026-12-25',note:'후속'}});
  assert.equal(staleRevOnly.status,409,'r2 GA5: expectedSourceTag 생략 시에도 판 하한 갱신으로 409 차단된다');
  const staleAfterContact=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:mClient.clientKey,revision:mClient.revision,expectedSourceTag:mClient.sourceTag,email:'fixed@synth.test',nextFollowUp:{date:'2026-12-25',note:'후속'}});
  assert.equal(staleAfterContact.status,409,'GA1: 프로젝트 연락처 변경 뒤 낡은 CRM 판 번호/원본 태그 저장은 409로 차단된다');

  // r3 GA3/GA5 & 설계 검토 필수 #4·#5: 국제번호(+44, (+82), 공백 둘, (0)10, 5묶음, +없는 국가번호) 온전 추출 및 과장 번호 이름 유입 차단
  const intlCases=[
    ['Alex · +44 7700 900123 · manual@synth.test','+44 7700 900123','Alex'],
    ['김대표 · (+82) 10-1234-5678 · k@synth.test','(+82) 10-1234-5678','김대표'],
    ['박대표 · +82  10-1234-5678 · p@synth.test','+82  10-1234-5678','박대표'],
    ['최대표 · +82 (0)10-1234-5678 · c@synth.test','+82 (0)10-1234-5678','최대표'],
    ['Jean · +33 6 12 34 56 78 · j@synth.test','+33 6 12 34 56 78','Jean'],
    ['윤대표 · 82-10-1234-5678 · y@synth.test','82-10-1234-5678','윤대표'],
    ['오대표 · +82 10-1234-5678901234 · o@synth.test','','오대표'],
    ['Alex (UTC+09) · +1 415-555-2671 · manual@synth.test','+1 415-555-2671','Alex UTC+09'],
    ['Alex · (+82) · 010-1234-5678 · manual@synth.test','010-1234-5678','Alex'],
  ];
  for(const [contact,expectedPhone,expectedName] of intlCases){
    const pIntl=app.clientProjects.save(admin,{title:`국제번호 ${expectedName}`,customerName:'국제상점',contact,stage:'producing',ownerId:owner.id}).project;
    const item=(await call(owner,tok(owner),'/api/pulse/crm')).data.clients.find(c=>c.clientKey===`project:${pIntl.id}`);
    assert.equal(item?.phone,expectedPhone,`국제번호 추출 정확성: ${contact}`);
    assert.equal(item?.contactName,expectedName,`전화번호 잔여 숫자가 담당자 이름에 섞이지 않는다: ${contact}`);
  }
});
