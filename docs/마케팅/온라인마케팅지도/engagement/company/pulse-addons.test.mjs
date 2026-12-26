// PULSE 납품 후 마케팅 추가 서비스 요청/관리 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {ADDON_CATALOG,applyAddonAction,addonRequestsView,addonEvents,openAddonRequests,ADDON_LIMITS} from './pulse-addons.mjs';
import {localizeCustomerProject,staffSources} from './pulse-translations.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';

const AT='2026-12-07T01:00:00.000Z';
const customerStamp={author:'customer',authorId:'customer',authorName:'합성 고객',at:AT};
const staffStamp={author:'staff',authorId:'u1',authorName:'합성 담당자',at:AT};
const refuses=(fn,pattern,status=400)=>assert.throws(fn,error=>error.status===status&&pattern.test(error.message));
const run=(studio,input,{staff=false,row={stage:'delivered',versions:[{id:'v1',kind:'final'}]},locale='ko'}={})=>{
  applyAddonAction({studio,row,input,staff,stamp:staff?staffStamp:customerStamp,locale});
  return studio;
};

test('카탈로그 9종 요청 · 중복 방지 · 진행 전 취소 · 직원 상태 갱신 및 고객 보기 투영',()=>{
  assert.equal(ADDON_CATALOG.length,9);
  const studio={};
  // 제작 전 / 시안 없는 프로젝트에서는 409
  refuses(()=>run(studio,{action:'addon_request',addonId:'sales-tracking',note:'',storeUrl:''},{row:{stage:'received',versions:[]}}),/제작이 시작되거나/,409);
  // 잘못된 URL / 잘못된 addonId 거절
  refuses(()=>run(studio,{action:'addon_request',addonId:'nope',note:'',storeUrl:''}),/다시 골라/);
  refuses(()=>run(studio,{action:'addon_request',addonId:'sales-tracking',note:'',storeUrl:'http://example.com'}),/https/);
  // 고객 요청 성공
  run(studio,{action:'addon_request',addonId:'sales-tracking',note:'스마트스토어 링크 부탁드려요',storeUrl:'https://smartstore.naver.com/synth-shop'});
  const item=studio.addons.requests[0];
  assert.equal(item.status,'sent');
  assert.equal(item.amount,0);
  assert.equal(item.storeUrl,'https://smartstore.naver.com/synth-shop');
  // 같은 서비스 중복 요청 409
  refuses(()=>run(studio,{action:'addon_request',addonId:'sales-tracking',note:'',storeUrl:''}),/이미 요청해 둔/,409);
  // 역할 교차 금지
  refuses(()=>run(studio,{action:'addon_update',requestId:item.id,status:'reviewing',staffNote:'확인했어요'}),/담당자 화면에서만/,403);
  refuses(()=>run(studio,{action:'addon_request',addonId:'detail-boost',note:'',storeUrl:''},{staff:true}),/고객 화면에서만/,403);

  // 직원 상태 갱신 + 견적 + 안내 메모 (무료 판매 추적은 0원만 허용 · 메모 500자 허용, GA22/GA23)
  refuses(()=>run(studio,{action:'addon_update',requestId:item.id,status:'quoted',staffNote:'유료 시도',amount:150000},{staff:true}),/0원으로만/);
  const longNote='가'.repeat(450);
  const before=structuredClone(studio);
  run(studio,{action:'addon_update',requestId:item.id,status:'active',staffNote:longNote,amount:0},{staff:true});
  assert.equal(studio.addons.requests[0].status,'active');
  assert.equal(studio.addons.requests[0].staffNote.length,450);
  assert.equal(studio.addons.requests[0].amount,0);
  assert.equal(addonEvents(before,studio).length,1);
  // 진행 중(active)은 고객 직접 취소 불가
  refuses(()=>run(studio,{action:'addon_cancel',requestId:item.id,why:'취소'}),/직접 취소할 수 없어요/,409);
  // r2 GA21: startedAt이 없는 구형 데이터라도 trail에 active 이력이 있으면 고객 취소·역행 불가(409)
  const legacyStudio=structuredClone(studio);
  delete legacyStudio.addons.requests[0].startedAt;
  legacyStudio.addons.requests[0].status='quoted';
  refuses(()=>run(legacyStudio,{action:'addon_cancel',requestId:item.id,why:'구형 취소'}),/직접 취소할 수 없어요/,409);
  refuses(()=>run(legacyStudio,{action:'addon_update',requestId:item.id,status:'reviewing'},{staff:true}),/되돌릴 수 없어요/,409);

  // 고객 보기에서는 updatedBy 내부 필드 제거
  const cView=addonRequestsView(studio,{staff:false});
  const sView=addonRequestsView(studio,{staff:true});
  assert.equal(Object.hasOwn(cView.requests[0],'updatedBy'),false);
  assert.equal(sView.requests[0].updatedBy,'합성 담당자');

  // 두 번째 요청 후 취소 가능
  run(studio,{action:'addon_request',addonId:'detail-boost',note:'상세페이지 상단 보강 문의',storeUrl:''});
  const second=studio.addons.requests[1];
  run(studio,{action:'addon_cancel',requestId:second.id,why:'다음 달에 할게요'});
  assert.equal(studio.addons.requests[1].status,'closed');
  assert.equal(openAddonRequests(studio).length,1);
});

test('상품 이름이 바뀌어도 전에 받은 요청은 직원 보기와 일감에 지금 이름으로 나오고 저장된 기록은 그대로다',()=>{
  const old={id:'b89dfc3c-b61a-43d7-954e-c74f66ee0b46',addonId:'ai-compliance-kit',name:'바뀌기 전 상품 이름',status:'sent',note:'',storeUrl:'',amount:0,at:AT};
  const gone={...old,id:'6f1d2a7e-3c4b-4a5d-8e6f-7a8b9c0d1e2f',addonId:'retired-service',name:'목록에서 빠진 상품'};
  const studio={addons:{requests:[old,gone]}},shown=[ADDON_CATALOG.find(item=>item.id==='ai-compliance-kit').name,'목록에서 빠진 상품'];
  for(const staff of [true,false])assert.deepEqual(addonRequestsView(studio,{staff}).requests.map(item=>item.name),shown);
  assert.deepEqual(openAddonRequests(studio).map(item=>item.name),shown);
  assert.deepEqual(studio.addons.requests.map(item=>item.name),['바뀌기 전 상품 이름','목록에서 빠진 상품']);
});

test('영어 프로젝트 추가 서비스 staffNote 번역 및 서버 API 엔드투엔드 흐름',async t=>{
  const studio={};
  run(studio,{action:'addon_request',addonId:'monthly-hooks',note:'Monthly hooks please',storeUrl:''},{locale:'en'});
  const id=studio.addons.requests[0].id;
  // 영어 프로젝트인데 staffNote 번역 없이 보내면 409
  refuses(()=>run(studio,{action:'addon_update',requestId:id,status:'quoted',staffNote:'월 39만원으로 진행 가능해요.',amount:390000},{staff:true,locale:'en'}),/영어 프로젝트/,409);
  run(studio,{action:'addon_update',requestId:id,status:'quoted',staffNote:'월 39만원으로 진행 가능해요.',amount:390000,translation:{staffNote:'Available at KRW 390,000/month.'}},{staff:true,locale:'en'});
  assert.equal(staffSources(studio).has(`addon:${id}:staffNote`),true);
  const localized=localizeCustomerProject({studio:addonRequestsView(studio)?{addons:addonRequestsView(studio)}:{}},{map:studio.translations,locale:'en',text:v=>v,producer:'Producer'});
  assert.equal(localized.studio.addons.requests[0].staffNote,'Available at KRW 390,000/month.');

  // 실제 서버 HTTP 테스트
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-addons-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const staffToken=app.store.mint('session',admin.id,{csrfToken:'csrf-1'},120);
  const staffReq=async(path,body)=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+staffToken,Origin:app.origin,'X-CSRF-Token':'csrf-1',...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}).then(async r=>({status:r.status,data:await r.json()}));

  const created=app.clientProjects.save(admin,{title:'합성 영상 광고',customerName:'합성 가게',stage:'producing',ownerId:admin.id});
  const pid=created.project.id;
  const inv=app.clientProjects.invite(admin,pid,{revision:created.project.revision});
  const opened=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv.invite})});
  assert.equal(opened.status,200);
  const cCookie=opened.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const cData=await opened.json();
  const cRes=await fetch(base+'/pulse/api/studio',{method:'POST',headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'application/json'},body:JSON.stringify({action:'addon_request',revision:cData.project.revision,addonId:'sales-tracking',note:'부탁드려요',storeUrl:'https://smartstore.naver.com/test'})});
  assert.equal(cRes.status,200);
  const cAfter=await cRes.json();
  assert.equal(cAfter.project.studio.addons.requests.length,1);
  const reqId=cAfter.project.studio.addons.requests[0].id;

  // 진행 중인 추가 서비스 요청이 있는 프로젝트는 보관 409 차단(GA21)
  assert.throws(()=>app.clientProjects.save(admin,{title:'합성 영상 광고',customerName:'합성 가게',stage:'archived',ownerId:admin.id,revision:cAfter.project.revision},pid),error=>error.status===409&&/추가 서비스/.test(error.message));

  const sUpdate=await staffReq(`/api/client-projects/${pid}/studio`,{action:'addon_update',revision:cAfter.project.revision,requestId:reqId,status:'done',staffNote:'세팅 완료했어요.',amount:0});
  assert.equal(sUpdate.status,200);
  assert.equal(sUpdate.data.project.studio.addons.requests[0].status,'done');
  assert.equal(ADDON_LIMITS.open,4);

  // r2 GA4 & FE GB6: 유료 추가 서비스 금액 비우기(amount:null) 및 900자대 영어 staffNote 번역 재저장 확인
  const pEn=app.clientProjects.save(admin,{title:'영어 추가 서비스',customerName:'글로벌 샵',stage:'producing',ownerId:admin.id}).project;
  const enRow=app.store.get('clientProjects',pEn.id);
  app.store.put('clientProjects',pEn.id,{...enRow,studio:{...emptyPulseStudio(),...(enRow.studio||{}),request:{schemaVersion:1,number:'P-EN-1',status:'confirmed',answers:{contactLocale:'en'}}}});
  app.store.put('pulseFeatureSettings','main',{publicLocales:['ko','en'],projectLocales:['ko','en']});
  const enInv=app.clientProjects.invite(admin,pEn.id,{revision:enRow.revision});
  const enOpen=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:enInv.invite})});
  assert.equal(enOpen.status,200);
  const enCookie=enOpen.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const enData=await enOpen.json();
  const enReq=await fetch(base+'/pulse/api/studio',{method:'POST',headers:{Cookie:enCookie,Origin:app.origin,'X-Pulse-Csrf':enData.csrf,'Content-Type':'application/json'},body:JSON.stringify({action:'addon_request',revision:enData.project.revision,addonId:'detail-boost',note:'Hero banner'})}).then(r=>r.json());
  const enReqId=enReq.project.studio.addons.requests[0].id;
  const longEn='English hero copy note. '.repeat(38).trim(); // > 800 chars, <= 1000 chars
  const q1=await staffReq(`/api/client-projects/${pEn.id}/studio`,{action:'addon_update',revision:enReq.project.revision,requestId:enReqId,status:'quoted',amount:150000,staffNote:'상단 전환 보강 안내입니다.',translation:{staffNote:longEn}});
  assert.equal(q1.status,200);
  assert.equal(q1.data.project.studio.addons.requests[0].amount,150000);
  // 금액 비우기(null)
  const q2=await staffReq(`/api/client-projects/${pEn.id}/studio`,{action:'addon_update',revision:q1.data.project.revision,requestId:enReqId,status:'reviewing',amount:null,staffNote:'상단 전환 보강 안내입니다.',translation:{staffNote:longEn}});
  assert.equal(q2.status,200);
  assert.equal(q2.data.project.studio.addons.requests[0].amount,null,'amount:null로 기존 금액을 비울 수 있다(GB6)');
  // 데스크 save_translation 경로로 800자 초과(<=1000자) 영어 번역 재저장 성공(r2 GA4)
  const trEdit=await staffReq(`/api/client-projects/${pEn.id}/studio`,{action:'save_translation',revision:q2.data.project.revision,key:`addon:${enReqId}:staffNote`,text:longEn+'!'});
  assert.equal(trEdit.status,200,'900자대 영어 추가 서비스 안내를 번역 편집으로 다시 저장할 수 있다(r2 GA4)');
});

test('신규 브랜드 운영 5종(굿즈 인쇄 · CS 스티커 · 광고 표시 가이드 · 다국어 해외몰 · 운영 룰북) 요청 · 견적 · 카탈로그 일치',async()=>{
  const NEW_IDS=['goods-print-kit','cs-sticker-pack','ai-compliance-kit','global-localization-pack','brand-rulebook-tuning'];
  const {ADDON_CATALOG:uiCatalog,ADDON_LIMITS:uiLimits}=await import('./public/pulse-app/room-view.mjs');
  const {ADDON_META}=await import('./public/pulse-app/staff-helpers.mjs');
  assert.deepEqual(uiCatalog.map(item=>item.id),ADDON_CATALOG.map(item=>item.id),'서버와 고객 화면 카탈로그 ID 순서가 같다');
  assert.deepEqual(Object.keys(ADDON_META),ADDON_CATALOG.map(item=>item.id),'서버와 직원 화면 메타 키가 같다');
  assert.deepEqual(uiLimits,{requests:ADDON_LIMITS.requests,open:ADDON_LIMITS.open},'서버와 고객 화면 한도 상수가 같다(CA1)');
  for(const id of NEW_IDS){
    const studio={};
    run(studio,{action:'addon_request',addonId:id,note:`${id} 신청`,storeUrl:''});
    const req=studio.addons.requests[0];
    assert.equal(req.addonId,id);
    assert.equal(req.status,'sent');
    assert.equal(req.amount,null);
    run(studio,{action:'addon_update',requestId:req.id,status:'quoted',amount:250000,staffNote:'시안과 일정 안내드렸어요.'},{staff:true});
    assert.equal(studio.addons.requests[0].status,'quoted');
    assert.equal(studio.addons.requests[0].amount,250000);
  }
  // CA1: 한 스튜디오에서 4건 동시 요청은 허용하고 5번째 동시 요청은 409로 막는다
  const shared={};
  for(const id of NEW_IDS.slice(0,4))run(shared,{action:'addon_request',addonId:id,note:'',storeUrl:''});
  assert.equal(openAddonRequests(shared).length,4);
  assert.throws(()=>run(shared,{action:'addon_request',addonId:NEW_IDS[4],note:'',storeUrl:''}),err=>err.status===409);
  // GPT GA1·GA3·CA2: 카탈로그 밖 저장 요청도 직원·고객 보기 모두 집계·노출되고 직원이 닫으면 상태·closed·trail까지 남는다
  const legacyStudio={addons:{schemaVersion:1,requests:[{id:'22222222-2222-4222-8222-222222222222',addonId:'future-removed-addon',name:'미래 서비스',status:'sent',note:'',storeUrl:'',amount:null,staffNote:'',at:AT,updatedAt:AT,updatedBy:'담당자',closed:null,trail:[{kind:'sent',at:AT,by:'customer'}]}]}};
  assert.equal(openAddonRequests(legacyStudio).length,1,'닫기 전 카탈로그 밖 열린 요청이 1건 집계된다');
  const legacyClient=addonRequestsView(legacyStudio,{staff:false});
  assert.equal(legacyClient.requests.length,1,'고객 보기에도 집계 일치용으로 전달되며 updatedBy는 빠진다(GA3)');
  assert.equal(Object.hasOwn(legacyClient.requests[0],'updatedBy'),false);
  assert.equal(addonRequestsView(legacyStudio,{staff:true}).requests.length,1,'직원 보기에서는 미지 ID도 노출되어 닫기·관리가 가능하다');
  run(legacyStudio,{action:'addon_update',requestId:'22222222-2222-4222-8222-222222222222',status:'closed',staffNote:'정리 완료'},{staff:true});
  assert.equal(legacyStudio.addons.requests[0].status,'closed');
  assert.equal(legacyStudio.addons.requests[0].closed?.why,'정리 완료');
  assert.equal(legacyStudio.addons.requests[0].trail.at(-1)?.kind,'closed');
  assert.equal(openAddonRequests(legacyStudio).length,0);
});
