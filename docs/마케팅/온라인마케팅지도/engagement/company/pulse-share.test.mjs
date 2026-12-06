// PULSE 읽기 전용 팀원 · 대표님 공유 링크 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';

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
  const shareCookie=openedShare.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.match(shareCookie,/synk_pulse_share=/);
  const shareBody=await openedShare.json();
  const serialized=JSON.stringify(shareBody);
  assert.equal(shareBody.project.title,'합성 브랜드 필름');
  assert.ok(shareBody.project.latestPreview?.mediaUrl);
  assert.doesNotMatch(serialized,/010-9999-8888|secret@test\.com|절대 보이면 안 되는/);

  // 공유 미디어 스트리밍 확인(쿠키 없으면 404, 있으면 200 PNG)
  const noCookieMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl);
  assert.equal(noCookieMedia.status,404);
  const okMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl,{headers:{Cookie:shareCookie}});
  assert.equal(okMedia.status,200);
  assert.equal(okMedia.headers.get('content-type'),'image/png');

  // 프로젝트 초대 해지 -> 공유 링크도 즉시 무효화(404)
  const rowBeforeRevoke=app.store.get('clientProjects',pid);
  const revoked=await staffReq(`/api/client-projects/${pid}/revoke`,{body:{revision:rowBeforeRevoke.revision}});
  assert.equal(revoked.status,200);
  const afterRevoke=await fetch(base+'/pulse/api/shared/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({token:issued.data.token})});
  assert.equal(afterRevoke.status,404);
  const afterMedia=await fetch(base+shareBody.project.latestPreview.mediaUrl,{headers:{Cookie:shareCookie}});
  assert.equal(afterMedia.status,404);
});
