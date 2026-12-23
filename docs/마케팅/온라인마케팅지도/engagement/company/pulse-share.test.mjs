// PULSE 읽기 전용 팀원 · 대표님 공유 링크 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {withTranslation} from './pulse-translations.mjs';

const PNG=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,12,73,68,65,84,8,153,99,248,255,255,63,0,5,254,2,254,167,53,129,132,0,0,0,0,73,69,78,68,174,66,96,130]);

test('공유 링크는 최종본과 공개 성과만 보여 주고 연락처·내부 메모는 노출하지 않으며 초대 해지 시 즉시 무효화된다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-share-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const staffToken=app.store.mint('session',admin.id,{csrfToken:'csrf-admin'},120);
  const staffReq=(path,{method,body}={})=>fetch(base+path,{
    method:method||(body===undefined?'GET':'POST'),
    headers:{Cookie:'synk_company_session='+staffToken,Origin:app.origin,'X-CSRF-Token':'csrf-admin',...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),
  }).then(async r=>({status:r.status,data:await r.json()}));

  const created=app.clientProjects.save(admin,{title:'합성 브랜드 필름',customerName:'비밀 고객명',contact:'010-9999-8888 secret@test.com',internalNotes:'절대 보이면 안 되는 내부 메모',stage:'producing',ownerId:admin.id});
  const pid=created.project.id;
  // 시안 업로드
  const up=await fetch(base+`/api/client-projects/${pid}/media`,{
    method:'POST',
    headers:{Cookie:'synk_company_session='+staffToken,Origin:app.origin,'X-CSRF-Token':'csrf-admin','Content-Type':'image/png','X-File-Name':'preview.png','X-Version-Label':encodeURIComponent('1차 시안'),'X-Version-Kind':'preview','X-Version-Guide':encodeURIComponent('확인 부탁드려요'),'X-Project-Revision':String(created.project.revision)},
    body:PNG,
  });
  assert.equal(up.status,201);

  // 초대 생성 후 고객이 공유 링크 발급
  const rowAfterUp=app.store.get('clientProjects',pid);
  const inv=app.clientProjects.invite(admin,pid,{revision:rowAfterUp.revision});
  const openCustomer=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv.invite})});
  assert.equal(openCustomer.status,200);
  const cCookie=openCustomer.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const cData=await openCustomer.json();

  const issued=await fetch(base+'/pulse/api/share',{method:'POST',headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'application/json'},body:'{}'}).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(issued.status,201);
  assert.equal(issued.data.active,true);
  assert.match(issued.data.url,/#share=/);

  // 공개 읽기 전용 열기(세션 없이!)
  const openedShare=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})});
  assert.equal(openedShare.status,200);
  const rawSetCookie=openedShare.headers.getSetCookie().join('\n');
  assert.match(rawSetCookie,new RegExp(`Path=/pulse/api/shared/media/${pid}`),'프로젝트별 쿠키 Path 격리(GA12)');
  const shareCookie=openedShare.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.match(shareCookie,/synk_pulse_share=/);
  const shareBody=await openedShare.json();
  const serialized=JSON.stringify(shareBody);
  assert.equal(shareBody.project.title,'합성 브랜드 필름');
  assert.ok(shareBody.project.latestPreview?.mediaUrl);
  assert.match(shareBody.project.latestPreview.mediaUrl,new RegExp(`/pulse/api/shared/media/${pid}/`));
  assert.doesNotMatch(serialized,/010-9999-8888|secret@test\.com|절대 보이면 안 되는/);

  // 공유 미디어 스트리밍 확인(쿠키 없으면 404, 있으면 200 PNG)
  const noCookieMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl);
  assert.equal(noCookieMedia.status,404);
  const okMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl,{headers:{Cookie:shareCookie}});
  assert.equal(okMedia.status,200);
  assert.equal(okMedia.headers.get('content-type'),'image/png');
  // 앱 안 브라우저의 「파일 받기」(12-23): 정확히 ?download=1만 받고, 같은 파일을 「작품_판」 이름의 첨부로 내린다. 쿠키 없이는 여전히 닫혀 있다.
  assert.equal(okMedia.headers.get('content-disposition'),'inline');
  const savedMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl+'?download=1',{headers:{Cookie:shareCookie}});assert.equal(savedMedia.status,200);
  assert.match(savedMedia.headers.get('content-disposition'),/^attachment; filename="synk-pulse-[a-f0-9]{8}\.png"; filename\*=UTF-8''/);assert.match(shareBody.project.latestPreview.fileName,/^합성 브랜드 필름_.+\.png$/);assert.equal(decodeURIComponent(savedMedia.headers.get('content-disposition').split("UTF-8''")[1]),shareBody.project.latestPreview.fileName,'받은 파일 이름은 화면에 보이는 이름과 같다');
  assert.deepEqual(Buffer.from(await savedMedia.arrayBuffer()),Buffer.from(await okMedia.arrayBuffer()));
  for(const query of ['?download=2','?v=1','?download=1&v=1'])assert.equal((await fetch(base+shareBody.project.latestPreview.mediaUrl+query,{headers:{Cookie:shareCookie}})).status,400,query);
  assert.equal((await fetch(base+shareBody.project.latestPreview.mediaUrl+'?download=1')).status,404);

  // 링크 전용 최종본(externalUrl) + 영어 의뢰 프로젝트(locale:'en')의 제목·패키지·담당자 영문 표시 이름·안내 번역이 일관되게 내려온다(GA13/GA14/AC1/AC2)
  await staffReq('/api/pulse/ops-settings',{body:{revision:0,features:{projectLocales:['ko','en']}}});
  const rowApprove=app.store.get('clientProjects',pid);
  const prevId=rowApprove.versions[0].id;
  let trEn=withTranslation({},{key:'project:title',source:'합성 브랜드 필름',max:160,text:'Synthetic Brand Film',status:'reviewed',locale:'en'});
  trEn=withTranslation(trEn,{key:'version:11111111-1111-4111-8111-111111111111:guide',source:'세로형 최종본 안내',max:3000,text:'Vertical final usage guide',status:'reviewed',locale:'en'});
  app.store.put('clientProjects',pid,{
    ...rowApprove,
    stage:'delivered',
    versions:[
      {...rowApprove.versions[0],approvedAt:'2026-12-07T01:00:00Z'},
      {id:'11111111-1111-4111-8111-111111111111',kind:'final',label:'최종 납품본',url:'https://cdn.example.test/final.mp4',guide:'세로형 최종본 안내',approvedPreviewId:prevId,createdAt:'2026-12-07T02:00:00Z'},
    ],
    studio:{
      ...rowApprove.studio,
      request:{...(rowApprove.studio?.request||{}),answers:{...(rowApprove.studio?.request?.answers||{}),contactLocale:'en',package:'s30'}},
      translations:trEn,
    },
  });
  const openedFinal=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})}).then(r=>r.json());
  assert.equal(openedFinal.project.locale,'en','영어 프로젝트의 locale이 en으로 내려온다(AC2)');
  assert.equal(openedFinal.project.title,'Synthetic Brand Film','영어 프로젝트 공유 제목이 번역문으로 내려온다(AC1)');
  assert.equal(openedFinal.project.titleKo,'합성 브랜드 필름','영어 프로젝트에서도 한국어 원문 제목이 보존된다(r2 GA7)');
  assert.equal(openedFinal.project.packageLabel,'30s + 15s & 6s cutdowns','영어 프로젝트 패키지 라벨이 영문으로 내려온다(AC1)');
  assert.equal(openedFinal.project.ownerName,'Your producer','영문 표시 이름이 없는 담당자는 영문 기본 이름으로 내려온다(AC1)');
  assert.equal(openedFinal.project.finals.length,1);
  assert.equal(openedFinal.project.latestPreview,null,'링크 최종본이 있으면 이전 시안으로 떨어지지 않는다');
  assert.equal(openedFinal.project.finals[0].externalUrl,'https://cdn.example.test/final.mp4');
  assert.equal(openedFinal.project.finals[0].guide,'Vertical final usage guide','영어 프로젝트의 버전 guide가 번역문으로 내려온다(AC2)');
  assert.equal(openedFinal.project.finals[0].guideEn,'Vertical final usage guide');
  assert.equal(openedFinal.project.finals[0].guideKo,'세로형 최종본 안내','영어 프로젝트에서도 버전 한국어 원문 안내가 보존된다(r2 GA7)');

  // r2 GA9: 두 번째 납품 묶음이 등록되면 공유 화면은 최신 납품 묶음만 노출하고 이전 납품 최종본은 제외한다
  const rowV2=app.store.get('clientProjects',pid);
  const prev2Id='22222222-2222-4222-8222-222222222222';
  const final2Id='33333333-3333-4333-8333-333333333333';
  app.store.put('clientProjects',pid,{
    ...rowV2,
    versions:[
      ...rowV2.versions,
      {id:prev2Id,kind:'preview',label:'2차 시안',url:'https://cdn.example.test/p2.mp4',approvedAt:'2026-12-07T03:00:00Z',createdAt:'2026-12-07T02:30:00Z'},
      {id:final2Id,kind:'final',label:'2차 최종본',url:'https://cdn.example.test/final-v2.mp4',guide:'최신 납품',approvedPreviewId:prev2Id,createdAt:'2026-12-07T04:00:00Z'},
    ],
  });
  const openedV2=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})}).then(r=>r.json());
  assert.equal(openedV2.project.finals.length,1,'최신 납품 묶음 1건만 공유한다(r2 GA9)');
  assert.equal(openedV2.project.finals[0].id,final2Id);

  // r2 GA8: 같은 measuredAt.to일 때 uploadedAt이 더 최신인 메모를 반환한다(runId 알파벳 순이 아님)
  await staffReq('/api/pulse/ops-settings',{body:{revision:1,features:{marketing:true}}});
  app.store.put('pulseMarketingIndex',pid,{projectId:pid,heads:[
    {kind:'memo',runId:'z-old',title:'구 메모',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},uploadedAt:'2026-12-01T00:00:00Z'},
    {kind:'memo',runId:'a-new',title:'신 메모',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},uploadedAt:'2026-12-03T00:00:00Z'},
  ]});
  app.store.put('pulseMarketingReports',`${pid}:memo:z-old`,{projectId:pid,kind:'memo',runId:'z-old',report:{kind:'memo',runId:'z-old',title:'구 메모',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},headline:'예전 메모',body:['옛'],nextActions:[]}});
  app.store.put('pulseMarketingReports',`${pid}:memo:a-new`,{projectId:pid,kind:'memo',runId:'a-new',report:{kind:'memo',runId:'a-new',title:'신 메모',measuredAt:{from:'2026-11-01T00:00:00Z',to:'2026-11-30T14:59:59Z'},headline:'최신 메모',body:['새'],nextActions:[]}});
  const openedNewest=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})}).then(r=>r.json());
  assert.equal(openedNewest.project.memo.headline,'최신 메모','같은 측정 종료일이면 uploadedAt 최신 메모 우선(GA8)');

  // 공유로 받는 자막도 「작품_판」 이름으로 내려가고 직원이 붙인 원래 이름은 나가지 않는다(12-16). 영어 프로젝트라 작품 이름은 번역문이다.
  const subtitle=Buffer.from('1\n00:00:00,000 --> 00:00:02,800\n공유 자막\n'),subtitleId='44444444-4444-4444-8444-444444444444',rowSubtitle=app.store.get('clientProjects',pid);
  await writeFile(join(directory,'server','studio-media',subtitleId+'.srt'),subtitle);
  app.store.put('clientProjects',pid,{...rowSubtitle,versions:rowSubtitle.versions.map(v=>v.id===final2Id?{...v,media:{id:subtitleId,diskName:subtitleId+'.srt',mimeType:'application/x-subrip',fileName:'final_v3.srt',byteSize:subtitle.length}}:v)});
  const subtitleFile=await fetch(base+`/pulse/api/shared/media/${pid}/${final2Id}`,{headers:{Cookie:shareCookie}});
  assert.equal(subtitleFile.status,200);assert.deepEqual(Buffer.from(await subtitleFile.arrayBuffer()),subtitle);
  assert.equal(decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(subtitleFile.headers.get('content-disposition'))?.[1]||''),'Synthetic Brand Film_2차 최종본.srt');
  const shared=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})}).then(r=>r.text());
  assert.doesNotMatch(shared,/final_v3/,'공유 화면이 받는 자료에도 직원이 붙인 이름이 없다');assert.ok(JSON.parse(shared).project.finals.some(v=>v.fileName==='Synthetic Brand Film_2차 최종본.srt'));

  // 프로젝트 초대 해지 -> 현재 공유 대상인 활성 최종본 미디어와 공유 열기 모두 즉시 무효화(404, GC1)
  const rowActiveFile=app.store.get('clientProjects',pid);
  app.store.put('clientProjects',pid,{...rowActiveFile,versions:rowActiveFile.versions.map(v=>v.id===final2Id?{...v,media:rowApprove.versions[0].media}:v)});
  const activeShare=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})}).then(r=>r.json());
  const activeFinalUrl=activeShare.project.finals[0]?.mediaUrl;
  assert.ok(activeFinalUrl);
  assert.equal((await fetch(base+activeFinalUrl,{headers:{Cookie:shareCookie}})).status,200,'초대 해지 전 활성 최종본 미디어 200 허용');
  const rowBeforeRevoke=app.store.get('clientProjects',pid);
  const revoked=await staffReq(`/api/client-projects/${pid}/revoke`,{body:{revision:rowBeforeRevoke.revision}});
  assert.equal(revoked.status,200);
  const afterRevoke=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})});
  assert.equal(afterRevoke.status,404);
  const afterActiveMedia=await fetch(base+activeFinalUrl,{headers:{Cookie:shareCookie}});
  assert.equal(afterActiveMedia.status,404,'초대 해지 시 활성 공유 최종본 미디어도 즉시 404 차단(GC1)');
  const afterMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl,{headers:{Cookie:shareCookie}});
  assert.equal(afterMedia.status,404);
});
