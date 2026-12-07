// PULSE 사장님 미니 CRM 및 브랜드 킷 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {PULSE_SALES_INDEX,PULSE_MARKETING_REPORTS} from './pulse-marketing.mjs';

test('CRM은 팀 ACL을 지키며 프로젝트 결제 · 판매 성과를 합산하고 브랜드 킷 · 리마인드를 저장한다',async t=>{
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

  // 결제 확정 금액과 판매 결과 색인 주입
  const row1=app.store.get('clientProjects',p1.id);
  app.store.put('clientProjects',p1.id,{...row1,studio:{...row1.studio,request:{schemaVersion:1,number:'P-2026-001',status:'confirmed',answers:{company:'합성 로스터리',avoid:['최고급'],screenText:'매일 로스팅'},payment:{status:'confirmed',amount:290000}}}});
  const row2=app.store.get('clientProjects',p2.id);
  app.store.put('clientProjects',p2.id,{...row2,studio:{...row2.studio,request:{schemaVersion:1,number:'P-2026-002',status:'confirmed',answers:{company:'합성 로스터리',package:'s30'},payment:{status:'confirmed',amount:590000}}}});
  app.store.put(PULSE_SALES_INDEX,p1.id,{projectId:p1.id,heads:[{kind:'sales',runId:'2026-11-spring',title:'11월 결과',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},summaryLine:'최소 42명',uploadedAt:'2026-12-01T00:00:00Z'}]});
  app.store.put(PULSE_MARKETING_REPORTS,`${p1.id}:sales:2026-11-spring`,{projectId:p1.id,kind:'sales',runId:'2026-11-spring',report:{kind:'sales',total:{buyers:42,items:50,amount:1200000}}});

  // 담당자 조회 -> 1개 고객으로 합쳐지고 총 결제액 88만원, 누적 최소 구매자 42명
  const listed=await call(owner,tok(owner),'/api/pulse/crm');
  assert.equal(listed.status,200);
  assert.equal(listed.data.clients.length,1);
  const client=listed.data.clients[0];
  assert.equal(client.stats.projectCount,2);
  assert.equal(client.stats.totalPaidAmount,880000);
  assert.equal(client.stats.totalMinBuyers,42);
  assert.equal(client.canEdit,true);

  // 타팀 직원은 열람 불가(0건) 및 수정 403
  const outList=await call(outsider,tok(outsider),'/api/pulse/crm');
  assert.equal(outList.data.clients.length,0);
  const outSave=await call(outsider,tok(outsider),'/api/pulse/crm/save',{clientKey:client.clientKey,staffNote:'몰래 쓰기'});
  assert.equal(outSave.status,403);

  // 뷰어는 저장 403
  const viewSave=await call(viewer,tok(viewer),'/api/pulse/crm/save',{clientKey:client.clientKey,staffNote:'뷰어 쓰기'});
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
  assert.equal(saved.data.client.phone,'','빈 문자열로 지운 연락처가 의뢰서 값으로 되돌아가지 않는다(GA17/CA2)');
  assert.equal(saved.data.client.brandKit.avoidWords,'','빈 문자열로 지운 금지어가 의뢰서 값으로 되돌아가지 않는다');
  assert.equal(saved.data.client.storeUrl,'http://legacy-shop.example.com/synth','기존 http 가게 링크도 저장된다(GA18)');
  assert.equal(saved.data.client.brandKit.tone,'따뜻하고 담백한 아침 톤');
  assert.equal(saved.data.client.nextFollowUp.date,'2026-12-20');
  assert.equal(saved.data.client.staffNote,'사장님 카톡 답장 빠름');

  // 낡은 revision으로 다시 저장하면 409 충돌(GA16)
  const stale=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:0,staffNote:'덮어쓰기 시도'});
  assert.equal(stale.status,409);

  // 타팀에 같은 회사명('합성 로스터리') 프로젝트가 있어도 CRM 문서가 완전히 격리된다(GA1/CA1)
  const pOut=app.clientProjects.save(admin,{title:'타팀 프로젝트',customerName:'합성 로스터리',stage:'producing',ownerId:outsider.id}).project;
  const outRow=app.store.get('clientProjects',pOut.id);
  app.store.put('clientProjects',pOut.id,{...outRow,studio:{...outRow.studio,request:{schemaVersion:1,number:'P-2026-099',status:'confirmed',answers:{company:'합성 로스터리',phone:'010-2222-3333'}}}});
  const outSameName=await call(outsider,tok(outsider),'/api/pulse/crm');
  assert.equal(outSameName.status,200);
  assert.equal(outSameName.data.clients.length,1);
  assert.notEqual(outSameName.data.clients[0].clientKey,client.clientKey);
  assert.equal(outSameName.data.clients[0].staffNote,'','A팀 내부 메모가 B팀에 노출되지 않는다');
  assert.equal(outSameName.data.clients[0].phone,'010-2222-3333');
  const outWriteOwn=await call(outsider,tok(outsider),'/api/pulse/crm/save',{clientKey:outSameName.data.clients[0].clientKey,revision:0,staffNote:'B팀 메모'});
  assert.equal(outWriteOwn.status,200);
  const ownerAfter=await call(owner,tok(owner),'/api/pulse/crm');
  assert.equal(ownerAfter.data.clients[0].staffNote,'사장님 카톡 답장 빠름','B팀 저장이 A팀 메모를 덮지 않는다');

  // 여러 리포트(프로젝트별 · 월별) 사이는 중복 구매자 식별이 불가하므로 "최소 구매자" 하한은 최댓값(42명)으로 유지한다(GA17)
  app.store.put(PULSE_SALES_INDEX,p2.id,{projectId:p2.id,heads:[
    {kind:'sales',runId:'2026-10-spring',title:'10월',measuredAt:{from:'2026-10-01T00:00:00Z',to:'2026-10-31T14:59:59Z'},summaryLine:'8명',uploadedAt:'2026-11-01T00:00:00Z'},
    {kind:'sales',runId:'2026-11-spring',title:'10~11월 누적',measuredAt:{from:'2026-10-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},summaryLine:'12명',uploadedAt:'2026-12-01T00:00:00Z'},
  ]});
  app.store.put(PULSE_MARKETING_REPORTS,`${p2.id}:sales:2026-10-spring`,{projectId:p2.id,kind:'sales',runId:'2026-10-spring',report:{kind:'sales',film:{source:'spring'},measuredAt:{from:'2026-10-01T00:00:00Z',to:'2026-10-31T14:59:59Z'},total:{buyers:8,items:10,amount:200000}}});
  app.store.put(PULSE_MARKETING_REPORTS,`${p2.id}:sales:2026-11-spring`,{projectId:p2.id,kind:'sales',runId:'2026-11-spring',report:{kind:'sales',film:{source:'spring'},measuredAt:{from:'2026-10-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},total:{buyers:12,items:15,amount:300000}}});
  const afterOverlap=await call(owner,tok(owner),'/api/pulse/crm');
  assert.equal(afterOverlap.data.clients[0].stats.totalMinBuyers,42,'기간·영상 간 중복 구매자 과대 계상을 막기 위해 최댓값 하한(42명)을 사용한다(GA17)');
  // nextFollowUp 중 메모만 보내도 기존 날짜가 지워지지 않는다(GA15)
  const partialFollow=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:client.clientKey,revision:afterOverlap.data.clients[0].revision,nextFollowUp:{note:'메모만 수정'}});
  assert.equal(partialFollow.status,200);
  assert.equal(partialFollow.data.client.nextFollowUp.date,'2026-12-20','부분 수정 시 기존 다음 제안 날짜 유지(GA15)');
  assert.equal(partialFollow.data.client.nextFollowUp.note,'메모만 수정');

  // 90일 정리(retireRequest) 시 단독 프로젝트의 CRM 사본 연락처도 함께 지워지고, 새 의뢰가 함께 있어도 리마인드만 저장한 경우 옛 연락처가 CRM에 복제되지 않는다(GA2/CA3)
  const pRetire=app.clientProjects.save(admin,{title:'미결제 의뢰',customerName:'사라질 가게',stage:'received',ownerId:owner.id}).project;
  const rRow=app.store.get('clientProjects',pRetire.id);
  app.store.put('clientProjects',pRetire.id,{...rRow,studio:{...rRow.studio,request:{schemaVersion:1,number:'P-2026-777',status:'draft',answers:{company:'사라질 가게',phone:'010-7777-8888',email:'gone@synth.test'}}}});
  const beforeRetire=await call(owner,tok(owner),'/api/pulse/crm');
  const retireClient=beforeRetire.data.clients.find(c=>c.company==='사라질 가게');
  assert.ok(retireClient);
  // 판 번호 누락 시 400 거절(CA11)
  const noRevCrm=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireClient.clientKey,staffNote:'판 번호 없음'});
  assert.equal(noRevCrm.status,400);
  // 리마인드만 바꾸면서 의뢰서 연락처를 그대로 보낸 경우 -> CRM 문서에 연락처 사본을 복제하지 않는다
  const savedRetire=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireClient.clientKey,revision:0,phone:'010-7777-8888',email:'gone@synth.test',nextFollowUp:{date:'2026-12-30',note:'연락'},staffNote:'잠깐 메모'});
  assert.equal(savedRetire.status,200);
  assert.equal(Object.hasOwn(app.store.get('pulseClientCrm',retireClient.clientKey),'phone'),false,'고치지 않은 의뢰서 연락처는 CRM에 복제하지 않는다(CA3)');
  app.clientProjects.retireRequest(pRetire.id,{request:{schemaVersion:1,number:'P-2026-777',status:'retired'}});
  assert.equal(app.store.get('pulseClientCrm',retireClient.clientKey),null,'90일 정리 후 단독 고객 CRM 사본 삭제');

  // 팀 없는 관리자 프로젝트의 담당자를 다른 관리자로 바꿔도 CRM 키와 메모가 유지된다(CA1)
  const admin2=app.store.createUser({name:'관리자2',email:'admin2@synth.test',role:'admin',teamId:null});
  const pAdmin=app.clientProjects.save(admin,{title:'관리자 단독 건',customerName:'단독 브랜드',stage:'producing',ownerId:admin.id}).project;
  const adminCrm1=await call(admin,tok(admin),'/api/pulse/crm');
  const solo=adminCrm1.data.clients.find(c=>c.company==='단독 브랜드');
  assert.ok(solo);
  assert.equal((await call(admin,tok(admin),'/api/pulse/crm/save',{clientKey:solo.clientKey,revision:0,staffNote:'유지될 메모'})).status,200);
  const pAdminRow=app.store.get('clientProjects',pAdmin.id);
  app.clientProjects.save(admin,{title:'관리자 단독 건',customerName:'단독 브랜드',stage:'producing',ownerId:admin2.id,revision:pAdminRow.revision},pAdmin.id);
  const adminCrm2=await call(admin2,tok(admin2),'/api/pulse/crm');
  const soloAfter=adminCrm2.data.clients.find(c=>c.company==='단독 브랜드');
  assert.equal(soloAfter?.staffNote,'유지될 메모','관리자 담당자 변경 뒤에도 CRM 메모 유지(CA1)');

  // 같은 팀 일반 직원끼리 동명 고객사를 맡아도 서로의 CRM 문서를 읽거나 덮어쓰지 못한다(r2 GA13)
  const peer=app.store.createUser({name:'같은팀동료',email:'peer@synth.test',role:'member',teamId:'team-a'});
  const pPeer=app.clientProjects.save(admin,{title:'동료 프로젝트',customerName:'합성 로스터리',stage:'producing',ownerId:peer.id}).project;
  const peerRow=app.store.get('clientProjects',pPeer.id);
  app.store.put('clientProjects',pPeer.id,{...peerRow,studio:{...peerRow.studio,request:{schemaVersion:1,number:'P-2026-105',status:'confirmed',answers:{company:'합성 로스터리',phone:'010-5555-6666',pageUrl:'http://shop.example.com/'+'x'.repeat(350)}}}});
  const peerList=await call(peer,tok(peer),'/api/pulse/crm');
  assert.equal(peerList.status,200);
  assert.equal(peerList.data.clients.length,1);
  assert.notEqual(peerList.data.clients[0].clientKey,client.clientKey,'같은 팀 일반 직원도 담당자별 CRM 키로 격리(GA13)');
  assert.equal(peerList.data.clients[0].staffNote,'','동료의 내부 메모 노출 없음');
  // 300자 초과 HTTP 주소가 의뢰서에 들어 있어도 리마인드 저장이 성공한다(r2 GA11)
  const peerSave=await call(peer,tok(peer),'/api/pulse/crm/save',{
    clientKey:peerList.data.clients[0].clientKey,
    revision:0,
    storeUrl:peerList.data.clients[0].storeUrl,
    nextFollowUp:{date:'2026-12-28',note:'300자 초과 주소 고객 리마인드'},
  });
  assert.equal(peerSave.status,200,'300자 초과 HTTP 주소도 리마인드 저장 성공(GA11)');
  // 프로젝트 담당자를 타팀으로 옮겨도 단일 프로젝트 고객 CRM 메모가 이관된다(r2 GA1)
  const pMove=app.clientProjects.save(admin,{title:'이관 전용 프로젝트',customerName:'이관 전용 가게',stage:'producing',ownerId:peer.id}).project;
  const moveList=await call(peer,tok(peer),'/api/pulse/crm');
  const moveClient=moveList.data.clients.find(c=>c.company==='이관 전용 가게');
  assert.ok(moveClient);
  assert.equal((await call(peer,tok(peer),'/api/pulse/crm/save',{clientKey:moveClient.clientKey,revision:0,nextFollowUp:{date:'2026-12-28',note:'타팀 이관 유지 리마인드'}})).status,200);
  const peerMovedRow=app.store.get('clientProjects',pMove.id);
  app.clientProjects.save(admin,{title:'이관 전용 프로젝트',customerName:'이관 전용 가게',stage:'producing',ownerId:outsider.id,revision:peerMovedRow.revision},pMove.id);
  const outAfterMove=await call(outsider,tok(outsider),'/api/pulse/crm');
  assert.equal(outAfterMove.data.clients.some(c=>c.company==='이관 전용 가게'&&c.nextFollowUp?.note==='타팀 이관 유지 리마인드'),true,'다른 팀 담당자 이관 시 CRM 일정 유지(GA1)');

  // r2 GA14/A3: 회사명 없는 동명이인 개인 고객 두 명은 같은 담당자라도 서로 다른 CRM 키로 격리된다
  const pInd1=app.clientProjects.save(admin,{title:'개인 의뢰 1',customerName:'김민수',stage:'producing',ownerId:owner.id}).project;
  const pInd2=app.clientProjects.save(admin,{title:'개인 의뢰 2',customerName:'김민수',stage:'producing',ownerId:owner.id}).project;
  const indList=await call(owner,tok(owner),'/api/pulse/crm');
  const indClients=indList.data.clients.filter(c=>c.name==='김민수');
  assert.equal(indClients.length,2,'동명이인 개인 고객 2명이 서로 다른 CRM 키로 격리된다(GA14/A3)');
  assert.notEqual(indClients[0].clientKey,indClients[1].clientKey);
  assert.equal(indClients[0].clientKey.includes('김민수'),false,'개인 고객 clientKey에 실명이 포함되지 않는다');
  // r2 GA15 & r3 A4: 미검증 공개 초안(draft)은 프로젝트별로 격리되고, 확정 회사 프로젝트는 90일 정리 후 같은 키 재등장 시 단조 증가 판 하한(409) 유지
  const pReborn=app.clientProjects.save(admin,{title:'재의뢰',customerName:'사라질 가게',stage:'received',ownerId:owner.id}).project;
  const rebornRow=app.store.get('clientProjects',pReborn.id);
  app.store.put('clientProjects',pReborn.id,{...rebornRow,studio:{...rebornRow.studio,request:{schemaVersion:1,number:'P-2026-778',status:'draft',answers:{company:'사라질 가게',email:'new@synth.test'}}}});
  const rebornList=await call(owner,tok(owner),'/api/pulse/crm');
  const rebornClient=rebornList.data.clients.find(c=>c.company==='사라질 가게');
  assert.notEqual(rebornClient.clientKey,retireClient.clientKey,'미검증 공개 초안은 서로 다른 프로젝트 키로 격리된다(A4)');
  const staleOldKey=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:retireClient.clientKey,revision:0,email:'old@synth.test'});
  assert.equal(staleOldKey.status,403,'정리된 초안의 옛 키 저장 차단');
  // 확정 회사 키의 90일 정리 후 같은 회사 키 재등장 시 단조 증가 판 번호 유지(GA15)
  const pConfRetire=app.clientProjects.save(admin,{title:'확정 정리 테스트',customerName:'단조회사',stage:'received',ownerId:owner.id}).project;
  const crRow=app.store.get('clientProjects',pConfRetire.id);
  app.store.put('clientProjects',pConfRetire.id,{...crRow,studio:{...crRow.studio,request:{schemaVersion:1,number:'P-2026-779',status:'confirmed',answers:{company:'단조회사',email:'first@synth.test'}}}});
  app.clientProjects.retireRequest(pConfRetire.id,{request:{schemaVersion:1,number:'P-2026-779',status:'retired'}});
  const pConfNew=app.clientProjects.save(admin,{title:'확정 재의뢰',customerName:'단조회사',stage:'received',ownerId:owner.id}).project;
  const cnRow=app.store.get('clientProjects',pConfNew.id);
  app.store.put('clientProjects',pConfNew.id,{...cnRow,studio:{...cnRow.studio,request:{schemaVersion:1,number:'P-2026-780',status:'confirmed',answers:{company:'단조회사',email:'second@synth.test'}}}});
  const confList=await call(owner,tok(owner),'/api/pulse/crm');
  const confClient=confList.data.clients.find(c=>c.company==='단조회사');
  assert.ok(confClient.revision>=1,'90일 정리 후 같은 회사 키 재등장 시 단조 증가 판 번호 유지(GA15)');
  const staleAfterRetire=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:confClient.clientKey,revision:0,email:'old@synth.test'});
  assert.equal(staleAfterRetire.status,409,'정리 전 열어 둔 판 0 화면으로 새 고객 이메일 덮어쓰기 차단(GA15)');
  // r3 GA1: 기존 키(owner:<id>::고객명)에 저장된 단독 개인 고객 CRM 문서도 유실 없이 읽히고 90일 정리 시 함께 삭제된다
  const pLegacy=app.clientProjects.save(admin,{title:'구키 고객',customerName:'옛단독고객',stage:'received',ownerId:owner.id}).project;
  const legacyKey=`owner:${owner.id}::옛단독고객`;
  app.store.put('pulseClientCrm',legacyKey,{clientKey:legacyKey,revision:4,email:'legacy@synth.test',staffNote:'구키 메모',updatedAt:'2026-12-01T00:00:00Z'});
  const legList=await call(owner,tok(owner),'/api/pulse/crm');
  const legClient=legList.data.clients.find(c=>c.name==='옛단독고객');
  assert.equal(legClient?.email,'legacy@synth.test','구키 단독 CRM 이메일 유지(GA1)');
  assert.equal(legClient?.revision,4,'구키 단독 CRM 판 번호 유지(GA1)');
  app.clientProjects.retireRequest(pLegacy.id,{request:{schemaVersion:1,number:'P-2026-781',status:'retired'}});
  assert.equal(app.store.get('pulseClientCrm',legacyKey),null,'90일 정리 시 구키 단독 CRM 문서도 함께 삭제(GA1)');
  // r2 GA16/CA6: CRM 감사 기록 주체는 고객명과 무관한 불투명 UUID(crm:<uuid>)로 남는다
  const auditSave=await call(owner,tok(owner),'/api/pulse/crm/save',{clientKey:confClient.clientKey,revision:confClient.revision,staffNote:'감사 테스트'});
  assert.equal(auditSave.status,200);
  const crmAudit=app.store.all('audit').filter(a=>a?.action==='pulse-crm-saved').at(-1);
  assert.match(String(crmAudit?.subject||''),/^crm:[0-9a-f-]{36}$/i,'감사 기록 주체가 불투명 UUID(crm:<uuid>)로 기록된다(GA16/CA6)');
});
