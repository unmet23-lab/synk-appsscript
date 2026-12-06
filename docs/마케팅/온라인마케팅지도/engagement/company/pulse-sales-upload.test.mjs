// PULSE 고객 판매 통계 파일 업로드 & 스마트스토어 CSV/TSV 결정론적 파싱 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {parseSalesStatsText} from './pulse-sales-upload.mjs';

const PNG=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,12,73,68,65,84,8,153,99,248,255,255,63,0,5,254,2,254,167,53,129,132,0,0,0,0,73,69,78,68,174,66,96,130]);

test('parseSalesStatsText는 스마트스토어 CSV/TSV에서 nt_source/nt_medium 행을 매칭해 초안을 만든다',()=>{
  const links={
    store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},
    films:[{
      title:'봄 15초 광고',
      source:'pulse-spring',
      postedAt:'2026-11-01',
      places:[{name:'인스타 릴스',medium:'reels'},{name:'유튜브 쇼츠',medium:'shorts'}],
    }],
  };
  const csv='\uFEFF방문 리포트 사용자 정의\nnt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-spring,reels,18명,22건,"660,000원"\npulse-spring,shorts,12명,15건,"450,000원"\npulse-spring,전체,28명,37건,"1,110,000원"\n';
  const parsed=parseSalesStatsText(csv,{links});
  assert.equal(parsed.ok,true);
  assert.equal(parsed.matchedFilm,true);
  assert.equal(parsed.filmSource,'pulse-spring');
  assert.deepEqual(parsed.total,{buyers:28,items:37,amount:1110000});
  assert.equal(parsed.channels[0].buyers,18);
  assert.equal(parsed.channels[1].buyers,12);

  // 파싱 불가능한 자유 텍스트도 크래시 없이 ok:false 반환
  const unknown=parseSalesStatsText('아무 메모나 적은 텍스트\n숫자 없음',{links});
  assert.equal(unknown.ok,false);
  assert.ok(unknown.reason);
});

test('고객 CSV · 캡처 업로드 후 직원 마케팅 조회 · 받은편지함 · 상태 변경이 연동된다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-sales-up-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const staffToken=app.store.mint('session',admin.id,{csrfToken:'csrf-admin'},120);
  const staffReq=(path,body)=>fetch(base+path,{
    method:body===undefined?'GET':'POST',
    headers:{Cookie:'synk_company_session='+staffToken,Origin:app.origin,'X-CSRF-Token':'csrf-admin',...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),
  }).then(async r=>({status:r.status,data:await r.json()}));

  const created=app.clientProjects.save(admin,{title:'합성 스토어 영상',customerName:'합성 사장님',stage:'producing',ownerId:admin.id});
  const pid=created.project.id;
  // 전용 주소 저장
  const linksSaved=await staffReq(`/api/client-projects/${pid}/marketing/links`,{
    base:null,
    store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},
    films:[{title:'합성 영상',source:'pulse-synth',postedAt:'2026-11-01',places:[{name:'인스타 프로필',medium:'ig'}]}],
  });
  assert.equal(linksSaved.status,200);

  // 초대 열고 고객 세션 획득
  const rowNow=app.store.get('clientProjects',pid);
  const inv=app.clientProjects.invite(admin,pid,{revision:rowNow.revision});
  const openRes=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv.invite})});
  assert.equal(openRes.status,200);
  const cCookie=openRes.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const cData=await openRes.json();

  // 1) CSV 업로드
  const csvBody='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,14,16,480000\n';
  const upCsv=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':encodeURIComponent('스마트스토어_11월.csv')},
    body:csvBody,
  }).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(upCsv.status,201);
  assert.equal(upCsv.data.upload.parsedSummary.buyers,14);

  // 2) PNG 캡처 업로드
  const upImg=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'image/png','X-File-Name':encodeURIComponent('통계캡처.png')},
    body:PNG,
  }).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(upImg.status,201);
  assert.equal(upImg.data.upload.kind,'image');

  // 3) 위조된 PNG 헤더 차단(415)
  const fakeImg=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'image/png','X-File-Name':'fake.png'},
    body:Buffer.from('not-a-png'),
  });
  assert.equal(fakeImg.status,415);

  // 4) 직원 프로젝트 목록에 pendingSalesUploads: 2 표시
  const projList=await staffReq('/api/client-projects');
  assert.equal(projList.data.projects.find(p=>p.id===pid).pendingSalesUploads,2);

  // 5) 직원 마케팅 목록 & 이미지 서빙 & 상태 반영
  const mk=await staffReq(`/api/client-projects/${pid}/marketing`);
  assert.equal(mk.status,200);
  assert.equal(mk.data.uploads.length,2);
  const imgEntry=mk.data.uploads.find(u=>u.kind==='image');
  assert.ok(imgEntry.mediaUrl);
  const imgFetch=await fetch(base+imgEntry.mediaUrl,{headers:{Cookie:'synk_company_session='+staffToken}});
  assert.equal(imgFetch.status,200);
  assert.equal(imgFetch.headers.get('content-type'),'image/png');

  const marked=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upCsv.data.upload.id,status:'applied'});
  assert.equal(marked.status,200);
  assert.equal(marked.data.upload.status,'applied');
});
