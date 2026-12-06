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
    storeUrl:'https://smartstore.naver.com/synth-roastery',
    brandKit:{tone:'따뜻하고 담백한 아침 톤',avoidWords:'과장 문구 금지',mustInclude:'국산 원두',logoNote:'흰색 로고 우상단',visualNote:'자연광 선호'},
    nextFollowUp:{date:'2026-12-20',note:'연말 선물세트 훅 변형 제안'},
    staffNote:'사장님 카톡 답장 빠름',
  });
  assert.equal(saved.status,200);
  assert.equal(saved.data.client.brandKit.tone,'따뜻하고 담백한 아침 톤');
  assert.equal(saved.data.client.nextFollowUp.date,'2026-12-20');
  assert.equal(saved.data.client.staffNote,'사장님 카톡 답장 빠름');
});
