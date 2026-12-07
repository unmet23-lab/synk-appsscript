// PULSE 고객 판매 통계 파일 업로드 & 스마트스토어 CSV/TSV 결정론적 파싱 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {parseSalesStatsText} from './pulse-sales-upload.mjs';
import {workspaceMediaNames} from './workspace-media.mjs';
import {applySalesUploadToDraft} from './public/pulse-app/staff-helpers.mjs';
import {resultsDeskView} from './public/pulse-app/desk-view.mjs';
import {resultsBoardView} from './public/pulse-app/results-board-view.mjs';

const PNG=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,31,21,196,137,0,0,0,12,73,68,65,84,8,153,99,248,255,255,63,0,5,254,2,254,167,53,129,132,0,0,0,0,73,69,78,68,174,66,96,130]);

test('parseSalesStatsText는 스마트스토어 CSV/TSV에서 nt_source/nt_medium 행을 매칭하고 엣지 케이스를 안전하게 처리한다',()=>{
  const links={
    store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},
    films:[
      {title:'봄 15초 광고',source:'pulse-1',postedAt:'2026-11-01',places:[{name:'인스타 릴스',medium:'story'},{name:'스토리2',medium:'story2'}]},
      {title:'열 번째 영상',source:'pulse-10',postedAt:'2026-11-05',places:[{name:'인스타 릴스',medium:'reels'},{name:'유튜브 쇼츠',medium:'shorts'}]},
    ],
  };
  const csv='\uFEFF방문 리포트 사용자 정의\nnt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-10,reels,18명,22건,"660,000원"\npulse-10,shorts,12명,15건,"450,000원"\npulse-10,전체,28명,37건,"1,110,000원"\n';
  const parsed=parseSalesStatsText(csv,{links});
  assert.equal(parsed.ok,true);
  assert.equal(parsed.matchedFilm,true);
  assert.equal(parsed.filmSource,'pulse-10','pulse-10이 pulse-1에 오매칭되지 않는다(GA8)');
  assert.deepEqual(parsed.total,{buyers:28,items:37,amount:1110000});
  assert.equal(parsed.channels[0].buyers,18);
  assert.equal(parsed.channels[1].buyers,12);

  // 천 단위 쉼표가 많은 TSV도 탭 구분자로 정상 파싱(GA11/CA4)
  const tsv='nt_source\tnt_medium\t결제고객수\t상품결제건수\t판매금액\npulse-1\tstory2\t1,000\t1,200\t12,000,000\npulse-1\tstory\t500\t600\t6,000,000\npulse-1\t전체\t1,350\t1,800\t18,000,000\n';
  const parsedTsv=parseSalesStatsText(tsv,{links});
  assert.equal(parsedTsv.ok,true);
  assert.equal(parsedTsv.filmSource,'pulse-1');
  assert.equal(parsedTsv.channels[0].buyers,500,'story가 story2에 먼저 매칭되지 않는다(CA5)');
  assert.equal(parsedTsv.channels[1].buyers,1000);
  assert.equal(parsedTsv.total.buyers,1350);
  // F-6: 전체 줄 없이 구매자가 있는 자리가 2곳 이상이면 중복 구매자 총계를 확정할 수 없어 ok:false
  const tsvNoTotal='nt_source\tnt_medium\t결제고객수\t상품결제건수\t판매금액\npulse-1\tstory2\t1,000\t1,200\t12,000,000\npulse-1\tstory\t500\t600\t6,000,000\n';
  assert.equal(parseSalesStatsText(tsvNoTotal,{links}).ok,false,'전체 줄 없는 2채널 중복 구매자 추정 차단(F-6)');

  // 전체 줄만 있고 자리별 줄이 없거나, 일부 자리만 매칭돼 전체 합계와 어긋나면 ok:false(GA10/CA8)
  const totalOnly='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-10,전체,28,37,1110000\n';
  const parsedTotalOnly=parseSalesStatsText(totalOnly,{links});
  assert.equal(parsedTotalOnly.ok,false);
  assert.equal(parsedTotalOnly.total.amount,1110000);
  const partialMissing='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-10,reels,18,22,660000\npulse-10,전체,28,37,1110000\n';
  const parsedPartial=parseSalesStatsText(partialMissing,{links});
  assert.equal(parsedPartial.ok,false,'자리 일부가 빠져 합계가 어긋나면 자동 채우기를 멈춘다(CA8)');
  assert.equal(parsedPartial.total.amount,1110000);

  // 파싱 불가능한 자유 텍스트도 크래시 없이 ok:false 반환
  const unknown=parseSalesStatsText('아무 메모나 적은 텍스트\n숫자 없음',{links});
  assert.equal(unknown.ok,false);
  assert.ok(unknown.reason);
});

test('고객 CSV · 캡처 업로드 후 직원 마케팅 조회 · 원본 내려받기 · 백업 포함 · 스위치 제어가 연동된다',async t=>{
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

  // 초대 열고 고객 세션 획득 (마케팅 스위치 꺼짐 -> 404)
  const rowNow=app.store.get('clientProjects',pid);
  const inv=app.clientProjects.invite(admin,pid,{revision:rowNow.revision});
  const openRes=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv.invite})});
  assert.equal(openRes.status,200);
  const cCookie=openRes.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const cData=await openRes.json();
  assert.equal(cData.features.marketing,false);
  const offUp=await fetch(base+'/pulse/api/sales-uploads',{headers:{Cookie:cCookie}});
  assert.equal(offUp.status,404);

  // 마케팅 스위치 켜면 리포트 0건이어도 전용 링크/납품이 있으면 features.salesUpload === true(r2 CA6 / FE GA7)
  const featOn=await staffReq('/api/pulse/ops-settings',{revision:0,features:{marketing:true}});
  assert.equal(featOn.status,200);
  const projAfterOn=await fetch(base+'/pulse/api/project',{headers:{Cookie:cCookie}}).then(r=>r.json());
  assert.equal(projAfterOn.features.salesUpload,true,'리포트 0건이어도 판매 통계 업로드 입구가 열린다');

  // 1) CSV 업로드 (40줄 원본 유지 확인, GA6)
  const extraLines=Array.from({length:35},(_,i)=>`row-${i},ig,0,0,0`).join('\n');
  const csvBody=`nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,14,16,480000\n${extraLines}\n`;
  const upCsv=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':encodeURIComponent('스마트스토어_11월.csv')},
    body:csvBody,
  }).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(upCsv.status,201);
  assert.equal(upCsv.data.upload.parsedSummary.buyers,14);

  // 2) PNG 캡처 업로드 및 백업 파일 목록 포함 확인(GA3)
  const upImg=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'image/png','X-File-Name':encodeURIComponent('통계캡처.png')},
    body:PNG,
  }).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(upImg.status,201);
  assert.equal(upImg.data.upload.kind,'image');
  const backedUpNames=workspaceMediaNames(app.store.db);
  const storedDoc=app.store.get('pulseSalesUploads',pid);
  const imgDiskName=storedDoc.items.find(i=>i.kind==='image').diskName;
  assert.ok(backedUpNames.includes(imgDiskName),'통계 캡처 이미지가 workspaceMediaNames 백업 대상에 포함된다(GA3)');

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

  // 5) 직원 마케팅 목록 & 이미지·CSV 원본 서빙 & 상태 반영
  const mk=await staffReq(`/api/client-projects/${pid}/marketing`);
  assert.equal(mk.status,200);
  assert.equal(mk.data.uploads.length,2);
  const imgEntry=mk.data.uploads.find(u=>u.kind==='image');
  assert.ok(imgEntry.mediaUrl);
  const imgFetch=await fetch(base+imgEntry.mediaUrl,{headers:{Cookie:'synk_company_session='+staffToken}});
  assert.equal(imgFetch.status,200);
  assert.equal(imgFetch.headers.get('content-type'),'image/png');

  const csvEntry=mk.data.uploads.find(u=>u.kind==='csv');
  assert.ok(csvEntry.mediaUrl,'CSV 원본 다운로드 URL 제공(GA6)');
  const csvFetch=await fetch(base+csvEntry.mediaUrl,{headers:{Cookie:'synk_company_session='+staffToken}});
  assert.equal(csvFetch.status,200);
  const csvRawDownloaded=await csvFetch.text();
  assert.match(csvRawDownloaded,/row-34/,'31줄 이상 원본 CSV 전체 보존');

  // S-1: expectedStatus 누락 시 400 거절 & GA7/A7/CA3: CSV applied 시 expectedLinksTag 누락 시 400 거절
  const noExpected=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upCsv.data.upload.id,status:'applied'});
  assert.equal(noExpected.status,400,'expectedStatus 누락 우회 차단(S-1)');
  const noTag=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upCsv.data.upload.id,status:'applied',expectedStatus:'pending'});
  assert.equal(noTag.status,400,'CSV applied 시 expectedLinksTag 누락 차단(A7/CA3/GA20)');
  const marked=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upCsv.data.upload.id,status:'applied',expectedStatus:'pending',expectedLinksTag:csvEntry.linksTag});
  assert.equal(marked.status,200);
  assert.equal(marked.data.upload.status,'applied');

  // 6) 처리 완료된 이미지 1건 + pending 19건 채운 뒤 추가 업로드 시 처리 완료된 오래된 이미지가 정리되고, pending 20건이 차면 409(GA5/CA3)
  await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upImg.data.upload.id,status:'dismissed',expectedStatus:'pending'});
  for(let k=0;k<18;k++){
    const r=await fetch(base+'/pulse/api/sales-upload',{
      method:'POST',
      headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':`batch-${k}.csv`},
      body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,1,1,10000\n',
    });
    assert.equal(r.status,201);
  }
  // 이제 총 20건(applied 1 + dismissed 1 + pending 18). 2개 더 올리면 dismissed/applied 2건이 순서대로 정리되고 pending 20건이 된다.
  for(let k=0;k<2;k++){
    const r=await fetch(base+'/pulse/api/sales-upload',{
      method:'POST',
      headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':`fill-${k}.csv`},
      body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,2,2,20000\n',
    });
    assert.equal(r.status,201);
  }
  const afterEvictNames=workspaceMediaNames(app.store.db);
  assert.equal(afterEvictNames.includes(imgDiskName),false,'정리된 이미지 기록이 목록에서 빠진다');
  assert.ok(app.store.get('studioMediaTrash',imgDiskName),'정리된 캡처는 즉시 삭제 대신 24시간 지연 삭제(studioMediaTrash)로 들어가 진행 중 백업을 깨뜨리지 않는다(r2 GA2)');
  // pending 20건이 가득 찬 상태에서 21번째 업로드는 409 거절
  const over20=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':'over.csv'},
    body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,3,3,30000\n',
  });
  assert.equal(over20.status,409);

  // r2 GA3 (NBSP 숫자) & GA7 (다른 영상의 medium이 영상 source와 우연히 겹칠 때 혼입 차단)
  const nbspTsv='nt_source\tnt_medium\t결제고객수\t상품결제건수\t판매금액\nwinter\tshorts\t5\t5\t12\u00A0000\n';
  const parsedMulti=parseSalesStatsText(nbspTsv,{links:{films:[
    {title:'겨울 영상',source:'winter',places:[{name:'쇼츠',medium:'shorts'}]},
    {title:'쇼츠 영상',source:'shorts',places:[{name:'쇼츠',medium:'shorts'}]},
  ]}});
  assert.equal(parsedMulti.ok,true);
  assert.equal(parsedMulti.byFilm.winter?.total?.amount,12000,'U+00A0 NBSP 천 단위 구분자를 정상 파싱한다(r2 GA3)');
  assert.equal(parsedMulti.byFilm.shorts,undefined,'winter 영상의 shorts 매체가 shorts 영상으로 오매칭되지 않는다(r2 GA7)');

  // r2 GA6 (CP949/EUC-KR CSV 원본 바이트 보존 + EUC-KR 한글 헤더 정상 파싱) + final GA13 + 설계 검토 M-5
  // "nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-synth,ig,10,12,50000\n" in CP949/EUC-KR bytes
  const cp949Bytes=Buffer.concat([
    Buffer.from('nt_source,nt_medium,','ascii'),
    Buffer.from([0xb0,0xe1,0xc1,0xa6,0xb0,0xed,0xb0,0xb4,0xbc,0xf6,0x2c,0xbb,0xf3,0xc7,0xb0,0xb0,0xe1,0xc1,0xa6,0xb0,0xc7,0xbc,0xf6,0x2c,0xc6,0xc7,0xb8,0xc5,0xb1,0xdd,0xbe,0xd7,0x0a]),
    Buffer.from('pulse-synth,ig,10,12,50000\n','ascii'),
  ]);
  const firstPending=(await staffReq(`/api/client-projects/${pid}/marketing`)).data.uploads[0];
  await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:firstPending.id,status:'applied',expectedStatus:firstPending.status,expectedLinksTag:firstPending.linksTag});
  // 이미 적용된 파일에 옛 상태(pending)로 다시 보내면 409 충돌(GA19)
  const staleStatus=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:firstPending.id,status:'dismissed',expectedStatus:'pending'});
  assert.equal(staleStatus.status,409,'동시 상태 변경 충돌 차단(GA19)');
  const upCp949=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'text/csv','X-File-Name':'cp949.csv'},
    body:cp949Bytes,
  }).then(async r=>({status:r.status,data:await r.json()}));
  assert.equal(upCp949.status,201);
  assert.equal(upCp949.data.upload.parsedSummary?.buyers,10,'CP949 한글 헤더도 정상 파싱한다');
  const mkCp949=await staffReq(`/api/client-projects/${pid}/marketing`);
  const cpEntry=mkCp949.data.uploads.find(u=>u.id===upCp949.data.upload.id);
  const cpDown=Buffer.from(await (await fetch(base+cpEntry.mediaUrl,{headers:{Cookie:'synk_company_session='+staffToken}})).arrayBuffer());
  assert.deepEqual(cpDown,cp949Bytes,'CP949 원본 바이트가 손상 없이 그대로 내려받아진다(r2 GA6)');

  // final GA8/GA9/GA10/GA11/GA13/A3 회귀 검증
  // GA9: 채널 열이 nt_source보다 왼쪽에 있어도 nt_source 우선
  const colOrderCsv='채널,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\ng,f,reels,5,6,30000\n';
  const pOrder=parseSalesStatsText(colOrderCsv,{links:{films:[{title:'영상F',source:'f',places:[{name:'릴스',medium:'reels'}]},{title:'영상G',source:'g',places:[{name:'릴스',medium:'reels'}]}]}});
  assert.equal(pOrder.ok,true);
  assert.equal(pOrder.filmSource,'f','패턴 우선순위가 열 순서보다 우선한다(GA9)');
  // GA8: 다른 영상의 nt_source만 든 파일은 ok:false
  const wrongSrcCsv='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nother-film,reels,4,7,1000\n';
  assert.equal(parseSalesStatsText(wrongSrcCsv,{links:{films:[{title:'영상F',source:'f',places:[{name:'릴스',medium:'reels'}]}]}}).ok,false,'미등록 nt_source 파일 차단(GA8)');
  // GA10: 같은 영상·매체가 날짜별 두 줄이면 자동 채우기 중단
  const multiDayCsv='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nf,reels,1,1,1000\nf,reels,2,2,2000\n';
  assert.equal(parseSalesStatsText(multiDayCsv,{links:{films:[{title:'영상F',source:'f',places:[{name:'릴스',medium:'reels'}]}]}}).ok,false,'날짜별 중복 매체 행 차단(GA10)');
  // GA11: 전체 행 금액(50000)과 매체 행 합(10000) 불일치 차단
  const mismatchTotalCsv='nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nf,전체,5,5,50000\nf,reels,1,1,10000\n';
  assert.equal(parseSalesStatsText(mismatchTotalCsv,{links:{films:[{title:'영상F',source:'f',places:[{name:'릴스',medium:'reels'}]}]}}).ok,false,'전체 행과 매체 합 불일치 차단(GA11)');
  // GA13: 상품결제건수 열 누락 시 자동 채우기 중단
  const missingItemsCsv='nt_source,nt_medium,결제고객수,판매금액\nf,reels,3,60000\n';
  assert.equal(parseSalesStatsText(missingItemsCsv,{links:{films:[{title:'영상F',source:'f',places:[{name:'릴스',medium:'reels'}]}]}}).ok,false,'필수 숫자 열 누락 차단(GA13)');
  // A3: 요약(합계) 행과 세부 채널이 같이 있을 때 2배 합산 방지
  const summaryCsv='매체,결제고객수,상품결제건수,판매금액\n합계,10,12,100000\n릴스,6,7,60000\n쇼츠,4,5,40000\n';
  const pSummary=parseSalesStatsText(summaryCsv,{links:null});
  assert.equal(pSummary.ok,true);
  assert.equal(pSummary.total.amount,100000,'합계 행과 채널 행 이중 합산 방지(A3)');

  // S-7: PNG 확장에 JPEG 바이트 교차 업로드 차단(415)
  const JPEG_HEAD=Buffer.from([0xff,0xd8,0xff,0xe0,0x00,0x10,0x4a,0x46,0x49,0x46,0x00,0x01,0x01,0x00,0x00,0x01,0x00,0x01,0x00,0x00,0xff,0xd9]);
  const mismatchImg=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:cCookie,Origin:app.origin,'X-Pulse-Csrf':cData.csrf,'Content-Type':'image/png','X-File-Name':'wrong.png'},
    body:JPEG_HEAD,
  });
  assert.equal(mismatchImg.status,415,'확장자와 실제 매직 바이트 불일치 차단(S-7)');

  // S-5: applied 확정 시점의 파싱 초안 스냅샷 보존(이후 링크 변경에도 적용된 초안 유지)
  assert.equal(marked.data.upload.parsedSummary?.buyers,14,'S-5 applied 시점 파싱 초안 스냅샷 보존');

  // S-3: 디스크에서 삭제된 이미지 미디어 조회 시 500 대신 404 반환
  const {unlink}=await import('node:fs/promises');
  const p2=app.clientProjects.save(admin,{title:'삭제 이미지 확인',customerName:'테스트 사장님',stage:'producing',ownerId:admin.id}).project;
  await staffReq(`/api/client-projects/${p2.id}/marketing/links`,{
    base:null,store:{name:'테스트 스토어',url:'https://smartstore.naver.com/test2'},
    films:[{title:'테스트 영상',source:'pulse-test2',postedAt:'2026-11-01',places:[{name:'릴스',medium:'ig'}]}],
  });
  const inv2=app.clientProjects.invite(admin,p2.id,{revision:app.store.get('clientProjects',p2.id).revision});
  const open2=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv2.invite})});
  const c2Cookie=open2.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const c2Data=await open2.json();
  const up2=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:c2Cookie,Origin:app.origin,'X-Pulse-Csrf':c2Data.csrf,'Content-Type':'image/png','X-File-Name':'gone.png'},
    body:PNG,
  }).then(r=>r.json());
  const goneDisk=app.store.get('pulseSalesUploads',p2.id).items[0].diskName;
  await unlink(join(directory,'server','studio-media',goneDisk));
  const goneRes=await fetch(base+`/api/client-projects/${p2.id}/marketing/upload-media/${up2.upload.id}`,{headers:{Cookie:'synk_company_session='+staffToken}});
  assert.equal(goneRes.status,404,'디스크 원본 누락 시 404 반환(S-3)');

  // S-4 & GA11: 손상된 업로드 문서는 직원 목록에서 409 노출하되, 무관한 형제 항목이 상태 없는 구형이어도 정상 원본 다운로드는 허용
  const up2Ok=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:c2Cookie,Origin:app.origin,'X-Pulse-Csrf':c2Data.csrf,'Content-Type':'text/csv','X-File-Name':'good.csv'},
    body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\npulse-test2,ig,2,2,20000\n',
  }).then(r=>r.json());
  const cur2Doc=app.store.get('pulseSalesUploads',p2.id);
  app.store.put('pulseSalesUploads',p2.id,{projectId:p2.id,items:[...cur2Doc.items,{id:'00000000-0000-4000-8000-000000000099',kind:'csv',fileName:'legacy.csv'}]});
  const dlGood=await fetch(base+`/api/client-projects/${p2.id}/marketing/upload-media/${up2Ok.upload.id}`,{headers:{Cookie:'synk_company_session='+staffToken}});
  assert.equal(dlGood.status,200,'무관한 형제 항목 상태 누락 시에도 정상 원본 다운로드 허용(GA11)');
  app.store.put('pulseSalesUploads',p2.id,{projectId:p2.id,items:[null]});
  const corruptMk=await staffReq(`/api/client-projects/${p2.id}/marketing`);
  assert.equal(corruptMk.status,409,'손상된 업로드 문서 직원 조회 시 409 노출(S-4)');
  // GA11/A8: items 배열에 문자열 원소가 섞인 손상 문서가 있어도 GET /api/client-projects 전체가 malformed JSON으로 터지지 않는다
  app.store.put('pulseSalesUploads',p2.id,{projectId:p2.id,items:['bad-string-entry',{id:'00000000-0000-4000-8000-000000000098',kind:'csv',status:'pending'}]});
  const listWithCorrupt=await staffReq('/api/client-projects');
  assert.equal(listWithCorrupt.status,200,'비객체 문자열 원소가 섞여도 프로젝트 목록 집계 정상 동작(GA11/A8)');
  assert.equal(listWithCorrupt.data.projects.find(p=>p.id===p2.id).pendingSalesUploads,1);

  // r2 GA7 & GA20/CA7/A5: 같은 source가 다른 영상 제목으로 바뀌면 동적 재파싱이 기존 CSV를 새 영상에 적용하지 않고, 링크 변경 후 옛 linksTag로 applied 시도 시 409 차단
  const p3=app.clientProjects.save(admin,{title:'제목 바뀜 검증',customerName:'검증 가게',stage:'producing',ownerId:admin.id}).project;
  const l1=await staffReq(`/api/client-projects/${p3.id}/marketing/links`,{
    base:null,store:{name:'검증 스토어',url:'https://smartstore.naver.com/verify3'},
    films:[{title:'영상 A',source:'f-same',postedAt:'2026-11-01',places:[{name:'릴스',medium:'ig'}]}],
  });
  const inv3=app.clientProjects.invite(admin,p3.id,{revision:app.store.get('clientProjects',p3.id).revision});
  const open3=await fetch(base+'/pulse/api/open',{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json'},body:JSON.stringify({invite:inv3.invite})});
  const c3Cookie=open3.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const c3Data=await open3.json();
  const up3=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:c3Cookie,Origin:app.origin,'X-Pulse-Csrf':c3Data.csrf,'Content-Type':'text/csv','X-File-Name':'film-a.csv'},
    body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nf-same,ig,2,2,20000\n',
  }).then(r=>r.json());
  const mk3Before=await staffReq(`/api/client-projects/${p3.id}/marketing`);
  const oldTag=mk3Before.data.uploads[0].linksTag;
  // 같은 source(f-same)의 제목을 영상 B로 변경
  const l2=await staffReq(`/api/client-projects/${p3.id}/marketing/links`,{
    base:l1.data.links.revision,store:{name:'검증 스토어',url:'https://smartstore.naver.com/verify3'},
    films:[{title:'영상 B',source:'f-same',postedAt:'2026-11-01',places:[{name:'릴스',medium:'ig'}]}],
  });
  assert.equal(l2.status,200);
  const mk3After=await staffReq(`/api/client-projects/${p3.id}/marketing`);
  assert.equal(mk3After.data.uploads[0].parsedDraft.ok,false,'같은 source가 다른 영상 제목으로 바뀌면 동적 재파싱 차단(GA20/CA7/A5)');
  const staleApplied=await staffReq(`/api/client-projects/${p3.id}/marketing/upload-status`,{uploadId:up3.upload.id,status:'applied',expectedStatus:'pending',expectedLinksTag:oldTag});
  assert.equal(staleApplied.status,409,'링크 변경 뒤 옛 linksTag로 반영 완료 시도 차단(GA7)');
});

test('설계 검토(2026-12-07) Fail-Closed 한계 잣대 픽스처 검증(T-1~T-2, H-1~H-4, R-1~R-3, F-1~F-6, M-1~M-6)',()=>{
  const filmLinks={films:[{title:'봄 영상',source:'spring',places:[{name:'인스타',medium:'ig'},{name:'유튜브',medium:'yt'}]}]};

  // T-1: 따옴표 없는 천 단위 쉼표로 칸 수 초과 시 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30,000\n',{links:filmLinks}).ok,false,'T-1 칸 수 초과 차단');
  // T-2: 셀 중간 따옴표 및 닫히지 않은 따옴표 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n55" TV,ig,1,1,100\n',{links:null}).ok,false,'T-2 셀 중간 따옴표 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n"spring,ig,1,1,100\n',{links:filmLinks}).ok,false,'T-2 미닫힘 따옴표 차단');

  // H-1: 단가·평균·취소·+14일 열 오인 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,평균판매금액,결제고객수,상품결제건수,판매금액\nspring,ig,10000,2,3,30000\n',{links:filmLinks}).total?.amount,30000,'H-1 평균판매금액 대신 판매금액 선택');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수(+14일),상품결제건수,판매금액\nspring,ig,2,3,30000\n',{links:filmLinks}).ok,false,'H-1 +14일 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,취소상품결제건수,판매금액\nspring,ig,2,1,30000\n',{links:filmLinks}).ok,false,'H-1 취소 열 차단');
  // H-2: 기간 비교 등 같은 의미 열 중복 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,판매금액\nspring,ig,2,3,30000,20000\n',{links:filmLinks}).ok,false,'H-2 중복 실적 열 차단');
  // H-3: 일자·기기·nt_detail·세부 차원 열 존재 시 차단
  assert.equal(parseSalesStatsText('일자,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-12-01,spring,ig,2,3,30000\n',{links:filmLinks}).ok,false,'H-3 일자 열 차단');
  assert.equal(parseSalesStatsText('nt_source,사용자정의 세부,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\n',{links:filmLinks}).ok,false,'H-3 nt_detail 세부 열 차단');
  // H-4: 유입경로 + 사용자정의매체 조합 정상 분리
  const h4=parseSalesStatsText('유입경로,사용자정의매체,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\n',{links:filmLinks});
  assert.equal(h4.ok,true,'H-4 유입경로·사용자정의매체 정상 분리');
  assert.equal(h4.total.amount,30000);

  // R-1: 일부 숫자 누락·대시·음수·소수 행 침묵 무시 금지
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\nspring,yt,1,1,\n',{links:filmLinks}).ok,false,'R-1 부분 누락 행 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\nspring,yt,1,1,-\n',{links:filmLinks}).ok,false,'R-1 대시(-) 행 차단');
  assert.equal(parseSalesStatsText('매체,결제고객수,상품결제건수,판매금액\n인스타,2,3,30000\n환불,-1,-1,-10000\n',{links:null}).ok,false,'R-1 음수 환불 행 차단');
  // R-2: 임의 공백·잘못된 쉼표·중간 단위 거부
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,1 2,3,30000\n',{links:filmLinks}).ok,false,'R-2 임의 공백 숫자 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3명5,30000\n',{links:filmLinks}).ok,false,'R-2 중간 단위 숫자 차단');
  // R-3: 구분 열 없이 2줄 이상이면 요약 행 판별 불가로 차단
  assert.equal(parseSalesStatsText('구분,결제고객수,상품결제건수,판매금액\n네이버,1,1,100\n합계,1,1,100\n',{links:null}).ok,false,'R-3 구분 열 없는 다중 행 차단');

  // F-1: medium이 다른 행을 place.name으로 교차 매칭 금지
  const f1Links={films:[{title:'교차',source:'spring',places:[{name:'insta',medium:'ig'},{name:'reels',medium:'insta'}]}]};
  const f1Res=parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,insta,2,2,20000\n',{links:f1Links});
  assert.equal(f1Res.ok,true);
  assert.equal(f1Res.channels[0].amount,0,'F-1 ig 자리가 insta medium 행을 뺏지 않음');
  assert.equal(f1Res.channels[1].amount,20000,'F-1 insta 자리에 정확히 배분');
  // F-2: 병합 셀(빈 source + 양수 실적) 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\n,yt,1,1,10000\n',{links:filmLinks}).ok,false,'F-2 빈 source 병합 셀 차단');
  // F-3: 다중 영상 CSV는 최상위 ok:false(실패 은폐 방지), byFilm에는 각 영상별 결과 유지
  const multiLinks={films:[
    {title:'영상A',source:'fa',places:[{name:'릴스',medium:'ig'}]},
    {title:'영상B',source:'fb',places:[{name:'쇼츠',medium:'yt'}]},
  ]};
  const f3Res=parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nfa,ig,2,2,20000\nfb,전체,5,5,50000\nfb,yt,1,1,10000\n',{links:multiLinks});
  assert.equal(f3Res.ok,false,'F-3 다중 영상 파일에서 B 실패가 최상위 ok:true에 가려지지 않음');
  assert.equal(f3Res.byFilm.fa?.ok,true,'F-3 정상 영상 A는 byFilm으로 개별 채우기 가능');
  assert.equal(f3Res.byFilm.fb?.ok,false,'F-3 불일치 영상 B는 byFilm에서 실패 표시');
  // F-4: nt_source=film_2가 film으로 잘려 혼입되지 않음
  const f4Links={films:[{title:'원본',source:'film',places:[{name:'릴스',medium:'ig'}]}]};
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\n"https://smartstore.naver.com/a?nt_source=film_2&nt_medium=ig",2,2,20000\n',{links:f4Links}).ok,false,'F-4 nt_source 밑줄 잘림 혼입 차단');
  // F-5: 중복/빈 medium 자리 설정 차단
  const f5Links={films:[{title:'중복',source:'spring',places:[{name:'릴스1',medium:'ig'},{name:'릴스2',medium:'ig'}]}]};
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,2,20000\n',{links:f5Links}).ok,false,'F-5 중복 medium 자리 설정 차단');

  // M-1: source가 truthy여도 medium이 합계이면 요약 행 감지, 근사 요약어 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nspring,ig,2,3,30000\nspring,yt,1,1,10000\nspring,합계,3,4,40000\n',{links:null}).total?.amount,40000,'M-1 medium=합계 이중 합산 방지');
  assert.equal(parseSalesStatsText('매체,결제고객수,상품결제건수,판매금액\n릴스,2,2,20000\n총 합계,2,2,20000\n',{links:null}).ok,false,'M-1 근사 요약어 차단');
  // M-2: 요약 행 2줄 이상 차단
  assert.equal(parseSalesStatsText('매체,결제고객수,상품결제건수,판매금액\n전체,3,4,40000\n합계,3,4,40000\n',{links:null}).ok,false,'M-2 복수 요약 행 차단');
  // M-3: 일반 경로 계층 소계 + 세부 매체 공존 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액\na,,3,5,100\na,ig,2,3,60\na,yt,1,2,40\n',{links:null}).ok,false,'M-3 계층 소계 이중 합산 차단');
  // M-4: 일반 경로 중복 키 행 차단
  assert.equal(parseSalesStatsText('매체,결제고객수,상품결제건수,판매금액\n인스타,1,1,10000\n인스타,2,2,20000\n',{links:null}).ok,false,'M-4 일반 경로 중복 키 차단');
  // M-5: 등록 영상이 있는데 source 열 없는 매장 전체 CSV 차단
  assert.equal(parseSalesStatsText('결제고객수,상품결제건수,판매금액\n10,12,50000\n',{links:filmLinks}).ok,false,'M-5 등록 영상 프로젝트에 source 없는 매장 전체 CSV 차단');
  // M-6: 일반 경로 13개 이상 채널 잘림 방지 차단
  const manyRows=Array.from({length:13},(_,i)=>`ch-${i},0,1,1000`).join('\n');
  assert.equal(parseSalesStatsText(`매체,결제고객수,상품결제건수,판매금액\n${manyRows}\n`,{links:null}).ok,false,'M-6 12개 초과 채널 잘림 차단');

  // r2 & r3 회귀 검증
  // GA2/GA18: 설명이 붙은 전용 소스 열이 일반 채널 열보다 우선
  const ga2=parseSalesStatsText('사용자정의 소스(nt_source),채널,nt_medium,buyers,items,amount\nf,g,ig,2,3,30000\n',{links:{films:[{title:'F',source:'f',places:[{name:'릴스',medium:'ig'}]},{title:'G',source:'g',places:[{name:'릴스',medium:'ig'}]}]}});
  assert.equal(ga2.ok,true);
  assert.equal(ga2.filmSource,'f','GA2 설명 포함 nt_source가 채널 열보다 우선');
  // GA3/GA17/A5/A8: 구매자당·방문당·클릭당 결제금액은 단가 열로 전면 제외
  const ga3Ok=parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,방문당 결제금액\nspring,ig,3,3,30000,10000\n',{links:filmLinks});
  assert.equal(ga3Ok.ok,true);
  assert.equal(ga3Ok.total.amount,30000,'GA17 방문당 결제금액 공존 시 판매금액 정상 채택');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,방문당 결제금액\nspring,ig,3,3,10000\n',{links:filmLinks}).ok,false,'GA17 방문당 결제금액 단독 거절');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,클릭당 결제금액\nspring,ig,3,3,10000\n',{links:filmLinks}).ok,false,'A5 클릭당 결제금액 단독 거절');
  // GA4: 일반 경로에서 다른 소스의 소계(a,total)와 다른 소스(b,ig) 혼재 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\na,total,1,1,10000\nb,ig,1,1,10000\n',{links:null}).ok,false,'GA4 이종 소스 소계 오인 차단');
  // GA5 & GA18 & A6: 등록 매체명이 summary일 때 별도 전체 합계 줄이 있으면 정상, 단독 summary 줄은 모호해 차단
  const ga5Links={films:[{title:'요약매체',source:'spring',places:[{name:'요약',medium:'summary'},{name:'인스타',medium:'ig'}]}]};
  const ga5=parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nspring,summary,1,1,10000\nspring,ig,1,1,10000\nspring,전체,2,2,20000\n',{links:ga5Links});
  assert.equal(ga5.ok,true);
  assert.equal(ga5.total.amount,20000,'GA5 등록 매체 summary + 전체 합계 정상 계상');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nspring,summary,1,1,10000\n',{links:ga5Links}).ok,false,'GA18/A6 단독 summary 행 모호성 차단');
  // GA6 & GA19: 영상 구분 없는 매체 전용 CSV 및 일반 채널+nt_medium CSV는 대상 확인 경로 유지
  const ga6=parseSalesStatsText('nt_medium,buyers,items,amount\nig,1,1,10000\n',{links:filmLinks});
  assert.equal(ga6.ok,true,'GA6 매체 전용 CSV는 확인 후 채우기 허용');
  assert.equal(ga6.matchedFilm,false);
  assert.equal(ga6.hasExplicitSource,false);
  const ga19=parseSalesStatsText('채널,nt_medium,buyers,items,amount\n네이버쇼핑,ig,1,1,10000\n',{links:filmLinks});
  assert.equal(ga19.ok,true,'GA19 일반 채널+nt_medium CSV는 확인 후 채우기 허용');
  assert.equal(ga19.hasExplicitSource,false);
  // r3 GA6: URL nt_medium과 별도 매체 열 충돌 차단
  assert.equal(parseSalesStatsText('유입경로,nt_medium,buyers,items,amount\n"https://smartstore.naver.com/a?nt_source=spring&nt_medium=ig",yt,1,1,1000\n',{links:filmLinks}).ok,false,'r3 GA6 URL 매체와 매체 열 충돌 차단');
  // r3 GA7/GA15/GA22: nt_source=all은 명시적 영상 식별자로 취급해 타 영상(spring) 혼입 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nall,ig,1,1,4100\n',{links:filmLinks}).ok,false,'r3 GA7 nt_source=all 타 영상 혼입 차단');
  // r3 GA9: 등록 영상 프로젝트에서 nt_medium=total 요약 단독 줄 차단
  assert.equal(parseSalesStatsText('nt_medium,buyers,items,amount\ntotal,3,5,50000\n',{links:filmLinks}).ok,false,'r3 GA9 요약 단독 줄 매체 오인 차단');
  // GA12: 등록 매체 0건 매칭 시 0원 전체 행만 있어도 거절
  assert.equal(parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nspring,total,0,0,0\n',{links:filmLinks}).ok,false,'GA12 매칭 0건 0원 전체 행 거절');
  // GA14: 무관한 행 '네이버 > 쇼핑 > 전체'가 정상 등록 영상 행을 망가뜨리지 않음
  const ga14=parseSalesStatsText('유입경로,buyers,items,amount\n네이버 > 쇼핑 > 전체,1,1,5000\nspring / ig,2,2,20000\n',{links:filmLinks});
  assert.equal(ga14.ok,true,'r3 GA14 무관한 행의 변형 요약어가 등록 영상 파싱을 깨뜨리지 않음');
  assert.equal(ga14.total.amount,20000);
  // GA19/CA4/GA23/A9: 분리 열 및 단일 결합 열 모두 매체 명시 빈 숫자 행 거절
  assert.equal(parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nspring,ig,1,1,1000\nspring,yt,,,\n',{links:filmLinks}).ok,false,'GA19 매체 명시 빈 숫자 행 거절');
  assert.equal(parseSalesStatsText('유입경로,buyers,items,amount\nspring / ig,1,1,1000\nspring / yt,,,\n',{links:filmLinks}).ok,false,'CA4/GA23/A9 결합 열 빈 숫자 행 거절');
  // A1: 별도 매체 열이 있을 때 무관한 3단 경로 행이 등록 영상 파싱을 깨뜨리지 않음
  const a1=parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\n네이버 > 쇼핑 > 통합검색,,1,1,10000\nspring,ig,2,3,30000\n',{links:filmLinks});
  assert.equal(a1.ok,true,'A1 무관한 3단 경로 행 허용');
  assert.equal(a1.total.amount,30000);
  // r3 A3: 일반 경로에서 all,ig 매체별 소계 혼재 차단
  assert.equal(parseSalesStatsText('채널,매체,buyers,items,amount\nall,total,2,2,20000\nall,ig,1,1,10000\n',{links:null}).ok,false,'r3 A3 매체별 소계 혼재 차단');

  // r4 실제 오류 수정 회귀 검증(GA9, A5/CA4, A6/A10, GA13/GA18/A14, GA5/GA6, GA8)
  // GA9: '해당 기간 결제금액'은 정상 금액 열로 허용
  const ga9=parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,해당 기간 결제금액\nspring,ig,2,3,30000\n',{links:filmLinks});
  assert.equal(ga9.ok,true,'GA9 해당 기간 결제금액 정상 허용');
  assert.equal(ga9.total.amount,30000);
  // A5/CA4: 단일 열 CSV의 안내·꼬리말('집계일: ...', '* 취소/환불 제외')은 건너뛰어 정상 파싱
  const a5=parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / ig,2,2,20000\n집계일: 2026-12-07,,,\n* 취소/환불 제외,,,\n',{links:filmLinks});
  assert.equal(a5.ok,true,'A5/CA4 단일 열 꼬리말 문구 정상 건너뛰기');
  assert.equal(a5.total.amount,20000);
  // A6/A10: 도메인·경로에 total이 들어간 전용 URL도 변형 요약어로 오탐하지 않음
  const a6=parseSalesStatsText('유입경로,nt_medium,결제고객수,상품결제건수,판매금액\n"https://smartstore.naver.com/totalshop/products/1?nt_source=spring&nt_medium=ig",ig,2,2,20000\n',{links:filmLinks});
  assert.equal(a6.ok,true,'A6/A10 URL 경로의 total 문자열 오탐 방지');
  // GA13/GA18/A14: total이 등록 매체여도 소스 없는 nt_medium=total 단독 줄은 요약 행으로 거부
  const totalMedLinks={films:[{title:'토탈매체',source:'spring',places:[{name:'토탈',medium:'total'}]}]};
  assert.equal(parseSalesStatsText('nt_medium,buyers,items,amount\ntotal,3,5,50000\n',{links:totalMedLinks}).ok,false,'GA13/A14 소스 없는 total 단독 줄 차단');
  // GA5/A4: 단일 결합 열 'f / ig'는 명시적 소스 ['f']로 기록해 타 영상(B) 혼입 차단
  const ga5Pre=parseSalesStatsText('유입경로,buyers,items,amount\nf / ig,1,1,8500\n',{links:null});
  assert.equal(ga5Pre.ok,true);
  assert.deepEqual(ga5Pre.explicitSources,['f'],'GA5 단일 결합 열 명시적 소스 기록');
  // GA6: 영상 전용 주소 행 + 일반 채널 행이 섞인 사전 업로드 CSV는 mixedSources 표시
  const ga6Mix=parseSalesStatsText('유입경로,buyers,items,amount\n"https://smartstore.naver.com/a?nt_source=f&nt_medium=ig",1,1,1000\n네이버,1,1,9000\n전체,2,2,10000\n',{links:null});
  assert.equal(ga6Mix.mixedSources,true,'GA6 혼합 소스 파일은 mixedSources 표시');
  // GA8/GA14: 등록 소스의 분해 실패 빈 수치 행('spring / yt / detail,,,')은 건너뛰지 않고 차단
  assert.equal(parseSalesStatsText('유입경로,buyers,items,amount\nspring / ig,1,1,1000\nspring / yt / detail,,,\n',{links:filmLinks}).ok,false,'GA8/GA14 등록 소스 3단 경로 빈 수치 행 차단');

  // 최종 검증 회귀 보강(GA2, GA3, GA6, GA7)
  // GA2: total과 ig가 모두 등록 매체일 때 nt_medium=total,ig 조합을 합계로 오인하지 않고 모호성 차단
  const totalAndIgLinks={films:[{title:'토탈+인스타',source:'spring',places:[{name:'토탈',medium:'total'},{name:'인스타',medium:'ig'}]}]};
  assert.equal(parseSalesStatsText('nt_medium,buyers,items,amount\ntotal,1,1,10000\nig,1,1,10000\n',{links:totalAndIgLinks}).ok,false,'GA2 등록 매체 total+ig 일반 경로 모호성 차단');
  // GA3: 영상 등록 전 사전 업로드에서도 같은 파일 소스로 시작하는 빈 수치 행('spring / yt,,,')은 꼬리말이 아닌 오류로 차단
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / ig,2,2,20000\nspring / yt,,,\n',{links:null}).ok,false,'GA3 사전 업로드 동일 소스 빈 수치 행 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / yt,,,\nspring / ig,2,2,20000\n',{links:null}).ok,false,'GA3 빈 수치 행이 위에 있어도 동일 소스 차단');
  // GA6: '상담당 결제금액'은 단위당 열로 차단하고, '해당 기간 결제금액'만 정상 허용
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,상담당 결제금액\nspring,ig,2,2,10000\n',{links:filmLinks}).ok,false,'GA6 상담당 결제금액 단가 열 차단');
  // GA7: '소계 nt_source=spring'은 URL 밖 요약어('소계')를 잡아 차단하고, 파라미터 없는 정상 URL 도메인 내 total은 허용
  assert.equal(parseSalesStatsText('유입경로,nt_medium,buyers,items,amount\n소계 nt_source=spring,ig,2,2,20000\n',{links:filmLinks}).ok,false,'GA7 파라미터 옆 요약어(소계) 차단');
  const plainTotalUrl=parseSalesStatsText('채널,nt_medium,buyers,items,amount\nhttps://totalshop.example/products/1,ig,2,2,20000\n',{links:filmLinks});
  assert.equal(plainTotalUrl.ok,true,'GA7 파라미터 없는 정상 URL 도메인 total 허용');

  // v3 회귀 보강(GA3, GA4, GA5, GA6, GA8)
  // GA3/r5 GA10: 3열 모두 같은 구체 기간('해당분기')이면 허용하고, 일부 열만 구체 기간('해당분기'·'해당일')이거나 '해당분기'+'해당월' 공존 시 차단
  const quarterOnly=parseSalesStatsText('nt_source,nt_medium,결제고객수(해당분기),상품결제건수(해당분기),결제금액(해당분기)\nspring,ig,2,3,30000\n',{links:filmLinks});
  assert.equal(quarterOnly.ok,true,'v3 GA3 3열 모두 해당분기 표기 허용');
  assert.equal(quarterOnly.total.amount,30000);
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,결제금액(해당분기)\nspring,ig,2,3,30000\n',{links:filmLinks}).ok,false,'r5 GA10 일부 열만 구체 기간(해당분기) 표기 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,결제금액(해당분기),결제금액(해당월)\nspring,ig,2,3,30000,10000\n',{links:filmLinks}).ok,false,'v3 GA3 해당분기+해당월 복수 금액 열 차단');
  // GA4: 단일 유입경로 열에서 파라미터 없는 URL 뒤 설명어('https://shop.example/products/1 소계') 차단
  assert.equal(parseSalesStatsText('유입경로,buyers,items,amount\nhttps://shop.example/products/1 소계,1,1,10000\n',{links:null}).ok,false,'v3 GA4 단일 열 URL 뒤 소계 설명어 차단');
  // GA5: 사전 업로드에서 설명 꼬리말('집계 매체: ig,,,')의 매체명 일치는 꼬리말로 건너뛰어 정상 통과
  const ga5Footer=parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / ig,2,2,20000\n집계 매체: ig,,,\n',{links:null});
  assert.equal(ga5Footer.ok,true,'v3 GA5 꼬리말 집계 매체: ig 정상 건너뛰기');
  assert.equal(ga5Footer.total.amount,20000);
  // GA6: '#nt_source=totalshop&nt_medium=ig' 해시 접두 파라미터 제거로 total 오탐 방지
  const totalShopLinks={films:[{title:'토탈샵',source:'totalshop',places:[{name:'인스타',medium:'ig'}]}]};
  const ga6Hash=parseSalesStatsText('유입경로,buyers,items,amount\n#nt_source=totalshop&nt_medium=ig,2,2,20000\n',{links:totalShopLinks});
  assert.equal(ga6Hash.ok,true,'v3 GA6 #nt_source=totalshop 해시 파라미터 정상 매칭');
  assert.equal(ga6Hash.total.amount,20000);
  // GA8: 사전 업로드에서 nt_source=all 뒤 'all / yt,,,' 빈 수치 행 차단
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nnt_source=all&nt_medium=ig,2,2,20000\nall / yt,,,\n',{links:null}).ok,false,'v3 GA8 명시적 all 소스의 빈 수치 행 차단');

  // v4 회귀 보강(GA1, GA2, GA7, GA10)
  // GA1: '결제금액(해당상품 1개 기준)' 단가 열 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,결제금액(해당상품 1개 기준)\nspring,ig,2,3,10000\n',{links:filmLinks}).ok,false,'v4 GA1 해당상품 1개 기준 단가 열 차단');
  // GA2 & GA7: 등록 전 'winter / ig,,,' 빈 실적 행 차단 + 등록 전/후 모두 '집계 매체: ig,,,' 콜론 꼬리말 통과
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / ig,2,2,20000\nwinter / ig,,,\n',{links:null}).ok,false,'v4 GA2 등록 전 타 영상 채널 빈 수치 행 차단');
  const ga7AfterLinks=parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nspring / ig,2,2,20000\n집계 매체: ig,,,\n',{links:filmLinks});
  assert.equal(ga7AfterLinks.ok,true,'v4 GA7 spring/ig 등록 후에도 콜론 꼬리말 집계 매체: ig 정상 건너뛰기');
  assert.equal(ga7AfterLinks.total.amount,20000);
  // GA10: 다른 영상 매체명이 total일 때도 spring URL 뒤 ' total' 설명어 차단
  const otherTotalLinks={films:[
    {title:'봄 영상',source:'spring',places:[{name:'릴스',medium:'ig'}]},
    {title:'겨울 영상',source:'winter',places:[{name:'토탈',medium:'total'}]},
  ]};
  assert.equal(parseSalesStatsText('유입경로,buyers,items,amount\nhttps://shop.example/p?nt_source=spring&nt_medium=ig total,1,1,10000\n',{links:otherTotalLinks}).ok,false,'v4 GA10 URL 뒤 total 설명어는 타 영상 total 매체 등록과 무관하게 차단');
});

test('GA4/GA5/GA9/CA2: 삭제 영상 강등 차단, mixedSources 직렬화·화면 차단, nt_medium 변경 차단, 게시일 불일치 시 버튼 숨김',async t=>{
  // GA5 & CA2: applySalesUploadToDraft는 mixedSources:true, filmPostedAt 불일치(null↔값), nt_medium 변경(ig→fb)을 모두 차단한다.
  const film={title:'봄 영상',source:'spring',postedAt:'2026-12-01',places:[{name:'릴스',medium:'ig'}]};
  const draft={from:'2026-12-01',to:'2026-12-07',names:['릴스'],rows:[['0','0','0']],total:['0','0','0']};
  const mixParsed=parseSalesStatsText('유입경로,buyers,items,amount\n"https://smartstore.naver.com/a?nt_source=spring&nt_medium=ig",1,1,1000\n네이버,1,1,9000\n전체,2,2,10000\n',{links:null});
  assert.equal(mixParsed.mixedSources,true);
  assert.equal(applySalesUploadToDraft(draft,{kind:'csv',parsedDraft:mixParsed},film),null,'CA2 mixedSources:true 초안은 표에 채우지 않는다');

  const noPostedDraft=parseSalesStatsText('nt_source,nt_medium,buyers,items,amount\nspring,ig,2,3,30000\n',{
    links:{films:[{title:'봄 영상',source:'spring',places:[{name:'릴스',medium:'ig'}]}]},
  });
  assert.equal(noPostedDraft.ok,true);
  assert.equal(noPostedDraft.filmPostedAt,null);
  assert.equal(applySalesUploadToDraft(draft,{kind:'csv',parsedDraft:noPostedDraft},film),null,'CA2 filmPostedAt null↔값 불일치 차단');

  // GA5: 같은 영상의 자리 이름('릴스')은 유지하되 nt_medium이 ig→fb로 바뀐 경우 적용 차단
  const renamedMedFilm={title:'봄 영상',source:'spring',postedAt:null,places:[{name:'릴스',medium:'fb'}]};
  assert.equal(applySalesUploadToDraft(draft,{kind:'csv',parsedDraft:noPostedDraft},renamedMedFilm),null,'GA5 nt_medium 변경(ig→fb) 시 자리 이름 일치만으로 오배정 차단');

  // v3 GA1/GA10: 지난 회차 표(릴스·유튜브) 상태에서 film.places 순서를 유튜브·릴스로 바꿔도 릴스 매출 30,000원이 릴스 행에 정확히 배정된다
  const twoRowDraft={from:'2026-12-01',to:'2026-12-07',names:['릴스','유튜브'],rows:[['0','0','0'],['0','0','0']],total:['0','0','0']};
  const reorderedFilm={title:'봄 영상',source:'spring',postedAt:null,places:[{name:'유튜브',medium:'yt'},{name:'릴스',medium:'ig'}]};
  const reorderedApplied=applySalesUploadToDraft(twoRowDraft,{kind:'csv',parsedDraft:noPostedDraft},reorderedFilm);
  assert.ok(reorderedApplied,'v3 GA1 자리 순서 변경 후에도 이름 기준 매체 대조로 정상 배정');
  assert.deepEqual(reorderedApplied.rows,[['2','3','30000'],['0','0','0']],'v3 GA1 릴스 매출이 유튜브 행이 아닌 릴스 행에 채워진다');

  // v4 GA3: 표시명만 '릴스'→'인스타'로 바꾼 경우(매체 ig 유일 일치) 지난 표와 확정 CSV의 '릴스' 행에 정상 채움
  const renamedDisplayFilm={title:'봄 영상',source:'spring',postedAt:null,places:[{name:'인스타',medium:'ig'}]};
  const renamedDisplayApplied=applySalesUploadToDraft(draft,{kind:'csv',parsedDraft:noPostedDraft},renamedDisplayFilm);
  assert.ok(renamedDisplayApplied,'v4 GA3 자리 표시명만 변경된 경우 유일 매체로 안전 연결');
  assert.deepEqual(renamedDisplayApplied.rows,[['2','3','30000']]);

  // v4 GA6: 지난 표에 '유튜브' 행(15,000원)이 있는데 현재 영상에서 '유튜브'가 삭제돼 '릴스'만 남으면 적용 중단(0원 덮어쓰기 방지)
  const withYtRevenue={from:'2026-12-01',to:'2026-12-07',names:['릴스','유튜브'],rows:[['0','0','0'],['1','1','15000']],total:['1','1','15000']};
  const onlyReelsFilm={title:'봄 영상',source:'spring',postedAt:null,places:[{name:'릴스',medium:'ig'}]};
  assert.equal(applySalesUploadToDraft(withYtRevenue,{kind:'csv',parsedDraft:noPostedDraft},onlyReelsFilm),null,'v4 GA6 삭제된 자리 행을 0원으로 덮어쓰지 않고 적용 중단');

  // v4 GA9: 현재 자리가 릴스(fb)·유튜브(ig)로 매체 교차 변경된 경우 확정 CSV의 릴스(ig) 매출이 유튜브 행으로 흘러들지 않는다
  const swappedMedFilm={title:'봄 영상',source:'spring',postedAt:null,places:[{name:'릴스',medium:'fb'},{name:'유튜브',medium:'ig'}]};
  assert.equal(applySalesUploadToDraft(twoRowDraft,{kind:'csv',parsedDraft:noPostedDraft},swappedMedFilm),null,'v4 GA9 릴스(fb)·유튜브(ig) 매체 교차 변경 시 릴스 매출이 유튜브로 오배정되지 않는다');

  // GA9: 결과 화면(desk-view)과 통합 결과판(results-board-view) 모두 게시일 변경 시 자동 채우기 버튼을 숨기고 원본 다운로드 경로만 둔다.
  const uploadSnap={id:'up-1',kind:'csv',fileName:'sales.csv',at:'2026-12-07T00:00:00Z',status:'applied',mediaUrl:'/api/client-projects/p1/marketing/upload-media/up-1',parsedDraft:noPostedDraft,parsedSummary:{buyers:2,items:3,amount:30000}};
  const deskHtml=resultsDeskView({
    canEdit:true,
    links:{store:{name:'스토어',url:'https://smartstore.naver.com/a'},films:[film]},
    film:0,
    draft,
    runs:[],
    uploads:[uploadSnap],
    reports:[],
    month:'2026-12',
    today:'2026-12-07',
  });
  assert.equal(deskHtml.includes('data-rd-do="apply-upload"'),false,'GA9 결과 화면에서 게시일 불일치 시 표 채우기 버튼 숨김');
  assert.equal(deskHtml.includes('원본 파일 받기'),true,'GA9 결과 화면에서 원본 파일 받기 경로 유지');

  const boardUpload={...uploadSnap,status:'pending'};
  const boardHtml=resultsBoardView({
    filter:'all',
    sel:'p1:spring',
    draft,
    data:{
      month:'2026-12',
      current:'2026-12',
      today:'2026-12-07',
      months:[{month:'2026-12',todo:1,total:1}],
      items:[{projectId:'p1',source:'spring',filmIndex:0,status:'numbers',title:'봄 프로젝트',customerName:'합성',filmTitle:'봄 영상'}],
      projects:{p1:{id:'p1',canEdit:true,links:{store:{name:'스토어',url:'https://smartstore.naver.com/a'},films:[film]},reports:[],uploads:[boardUpload]}},
    },
  });
  assert.equal(boardHtml.includes('data-rb-do="apply-upload"'),false,'GA9 통합 결과판에서 게시일 불일치 시 표 채우기 버튼 숨김');
  assert.equal(boardHtml.includes('원본 파일 받기'),true,'GA9 통합 결과판에서도 원본 파일 받기 경로 유지');

  // GA4 & CA2 서버 통합 검증:
  // 1) mixedSources:true 사전 업로드가 직원 조회 응답(parsedDraft.mixedSources)에 보존된다.
  // 2) 채널,nt_medium 업로드 당시 spring 영상에 매칭된 뒤 spring이 삭제되고 winter(ig)만 남아도 일반 초안으로 강등되지 않는다.
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-up-ga4-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const staffTok=app.store.mint('session',admin.id,{csrfToken:'csrf-ga4'},120);
  await fetch(base+'/api/pulse/ops-settings',{method:'POST',headers:{Cookie:'synk_company_session='+staffTok,Origin:app.origin,'X-CSRF-Token':'csrf-ga4','Content-Type':'application/json'},body:JSON.stringify({revision:0,features:{marketing:true}})});
  const project=app.clientProjects.save(admin,{title:'GA4 프로젝트',customerName:'합성',stage:'producing',ownerId:admin.id}).project;
  app.store.put('clientProjects',project.id,{...app.store.get('clientProjects',project.id),stage:'delivered'});
  const inv=app.clientProjects.invite(admin,project.id,{revision:project.revision});
  const entered=await fetch(base+'/pulse/api/open',{method:'POST',headers:{'Content-Type':'application/json',Origin:app.origin},body:JSON.stringify({invite:inv.invite})});
  assert.equal(entered.status,200);
  const custCookie=entered.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const custCsrf=(await entered.json()).csrf;

  // 1) 영상 등록 전 mixedSources CSV 업로드 → 직원 목록 응답에 mixedSources:true 보존(CA2)
  const mixRes=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:custCookie,Origin:app.origin,'X-Pulse-CSRF':custCsrf,'Content-Type':'text/csv; charset=utf-8','X-File-Name':encodeURIComponent('mix.csv')},
    body:'유입경로,buyers,items,amount\n"https://smartstore.naver.com/a?nt_source=spring&nt_medium=ig",1,1,1000\n네이버,1,1,9000\n전체,2,2,10000\n',
  });
  assert.equal(mixRes.status,201);
  const listBefore=await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  assert.equal(listBefore.uploads[0].parsedDraft?.mixedSources,true,'CA2 서버 직렬화 응답에 parsedDraft.mixedSources:true가 보존된다');

  // 2) spring 영상 등록 후 명시적 nt_source 업로드 → spring 삭제 후 winter(ig)만 남겨도 일반 초안으로 강등 차단(GA4)
  app.store.put('pulseSalesLinks',project.id,{
    store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},
    films:[{title:'봄 영상',source:'spring',postedAt:'2026-11-01',places:[{name:'릴스',medium:'ig'}]}],
    updatedAt:'2026-12-01T00:00:00Z',
  });
  const springRes=await fetch(base+'/pulse/api/sales-upload',{
    method:'POST',
    headers:{Cookie:custCookie,Origin:app.origin,'X-Pulse-CSRF':custCsrf,'Content-Type':'text/csv; charset=utf-8','X-File-Name':encodeURIComponent('spring.csv')},
    body:'nt_source,nt_medium,결제고객수,상품결제건수,결제금액\nspring,ig,2,3,30000\n',
  });
  assert.equal(springRes.status,201);
  app.store.put('pulseSalesLinks',project.id,{
    store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},
    films:[{title:'겨울 영상',source:'winter',postedAt:'2026-12-01',places:[{name:'릴스',medium:'ig'}]}],
    updatedAt:'2026-12-07T00:00:00Z',
  });
  const listAfter=await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  const springUpload=listAfter.uploads.find(u=>u.fileName==='spring.csv');
  assert.equal(springUpload.parsedDraft?.ok,false,'GA4 기존 매칭 영상 삭제 후 다른 영상(winter)에 채워질 일반 초안으로 강등되지 않는다');
  assert.equal(springUpload.parsedDraft?.hasExplicitSource,true);
  assert.deepEqual(springUpload.parsedDraft?.explicitSources,['spring']);
  const winterFilm={title:'겨울 영상',source:'winter',postedAt:'2026-12-01',places:[{name:'릴스',medium:'ig'}]};
  assert.equal(applySalesUploadToDraft(draft,springUpload,winterFilm),null,'GA4 삭제된 spring 파일은 winter 표에 채울 수 없다');

  // v3 GA9: uploadMatchedSources가 없던 구형 항목도 spring 삭제 후 applied → dismissed → applied 토글을 거쳐도 winter로 강등되지 않는다
  const storedDoc=app.store.get('pulseSalesUploads',project.id);
  const legacyItems=storedDoc.items.map(it=>it.fileName==='spring.csv'?(()=>{const {uploadMatchedSources:_drop,...rest}=it;return rest;})():it);
  app.store.put('pulseSalesUploads',project.id,{...storedDoc,items:legacyItems});
  const liveTagAfter=springUpload.linksTag;
  const setSt=(status,expectedStatus)=>fetch(base+`/api/client-projects/${project.id}/marketing/upload-status`,{
    method:'POST',
    headers:{Cookie:'synk_company_session='+staffTok,Origin:app.origin,'X-CSRF-Token':'csrf-ga4','Content-Type':'application/json'},
    body:JSON.stringify({uploadId:springUpload.id,status,expectedStatus,...(status==='applied'?{expectedLinksTag:liveTagAfter}:{})}),
  }).then(async r=>({status:r.status,data:await r.json()}));
  const st1=await setSt('applied','pending');
  assert.equal(st1.status,200);
  assert.equal(st1.data.upload.parsedDraft?.ok,false,'v3 GA9 구형 항목 1차 applied 시 차단');
  const st2=await setSt('dismissed','applied');
  assert.equal(st2.status,200);
  const st3=await setSt('applied','dismissed');
  assert.equal(st3.status,200);
  assert.equal(st3.data.upload.parsedDraft?.ok,false,'v3 GA9 applied→dismissed→applied 재토글 후에도 일반 초안 강등 차단');

  // v3 GA2/GA7/GA11 & v4 GA5: 같은 링크로 계산한 실제 구버전(v2/v3) 태그를 넣어 링크 변경 없이도 v4 파서가 자동 재파싱하는지 검증
  const staleDoc=app.store.get('pulseSalesUploads',project.id);
  const liveWinterLinks=app.store.get('pulseSalesLinks',project.id);
  const realV2Tag=createHash('sha256').update(`v2:${JSON.stringify(liveWinterLinks)}`,'utf8').digest('hex').slice(0,16);
  app.store.put('pulseSalesUploadRaw',`${project.id}:00000000-0000-4000-8000-000000000099`,{
    projectId:project.id,id:'00000000-0000-4000-8000-000000000099',fileName:'old-v2.csv',mimeType:'text/csv',encoding:'utf-8',
    text:'nt_source,nt_medium,결제고객수,상품결제건수,상담당 결제금액\nwinter,ig,2,2,10000\n',
  });
  app.store.put('pulseSalesUploads',project.id,{
    ...staleDoc,
    items:[{
      id:'00000000-0000-4000-8000-000000000099',kind:'csv',fileName:'old-v2.csv',mimeType:'text/csv',byteSize:80,at:'2026-12-07T00:00:00Z',
      status:'pending',linksTag:realV2Tag,parsedDraft:{ok:true,matchedFilm:true,filmSource:'winter',total:{buyers:2,items:2,amount:10000},channels:[{name:'릴스',medium:'ig',buyers:2,items:2,amount:10000}]},
      parsedSummary:{buyers:2,items:2,amount:10000},
    },...staleDoc.items],
  });
  const listV4=await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  const oldV2=listV4.uploads.find(u=>u.fileName==='old-v2.csv');
  assert.equal(oldV2?.parsedDraft?.ok,false,'v3 GA2/v4 GA5 실제 v2 링크 태그 캐시도 PARSER_VERSION=v4에서 자동 재파싱되어 차단된다');

  // v4 GA4: 구형 항목(uploadMatchedSources 없음)이 최초 미매칭 일반 CSV였으면 spring 등록→applied→spring 삭제→dismissed 뒤에도 일반 초안 유지
  const legacyGenId='00000000-0000-4000-8000-000000000088';
  app.store.put('pulseSalesUploadRaw',`${project.id}:${legacyGenId}`,{
    projectId:project.id,id:legacyGenId,fileName:'legacy-gen.csv',mimeType:'text/csv',encoding:'utf-8',
    text:'채널,nt_medium,결제고객수,상품결제건수,결제금액\nspring,ig,2,2,20000\n',
  });
  const curDoc2=app.store.get('pulseSalesUploads',project.id);
  app.store.put('pulseSalesUploads',project.id,{
    ...curDoc2,
    items:[{
      id:legacyGenId,kind:'csv',fileName:'legacy-gen.csv',mimeType:'text/csv',byteSize:70,at:'2026-12-07T00:00:00Z',
      status:'pending',linksTag:'old-pre-link-tag',parsedDraft:{ok:true,matchedFilm:false,hasExplicitSource:false,explicitSources:[],total:{buyers:2,items:2,amount:20000},channels:[{name:'spring / ig',medium:'ig',buyers:2,items:2,amount:20000}]},
      parsedSummary:{buyers:2,items:2,amount:20000},
    },...curDoc2.items],
  });
  const springLinks={store:{name:'합성 스토어',url:'https://smartstore.naver.com/synth'},films:[{title:'봄 영상',source:'spring',postedAt:'2026-11-01',places:[{name:'릴스',medium:'ig'}]}],updatedAt:'2026-12-08T00:00:00Z'};
  app.store.put('pulseSalesLinks',project.id,springLinks);
  const tagSpring=(await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json())).uploads.find(u=>u.id===legacyGenId).linksTag;
  const g1=await fetch(base+`/api/client-projects/${project.id}/marketing/upload-status`,{method:'POST',headers:{Cookie:'synk_company_session='+staffTok,Origin:app.origin,'X-CSRF-Token':'csrf-ga4','Content-Type':'application/json'},body:JSON.stringify({uploadId:legacyGenId,status:'applied',expectedStatus:'pending',expectedLinksTag:tagSpring})});
  assert.equal(g1.status,200);
  app.store.put('pulseSalesLinks',project.id,liveWinterLinks);
  const g2=await fetch(base+`/api/client-projects/${project.id}/marketing/upload-status`,{method:'POST',headers:{Cookie:'synk_company_session='+staffTok,Origin:app.origin,'X-CSRF-Token':'csrf-ga4','Content-Type':'application/json'},body:JSON.stringify({uploadId:legacyGenId,status:'dismissed',expectedStatus:'applied'})});
  assert.equal(g2.status,200);
  const genAfter=(await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json())).uploads.find(u=>u.id===legacyGenId);
  assert.equal(genAfter?.parsedDraft?.ok,true,'v4 GA4 최초 미매칭 구형 일반 CSV는 빈 uploadMatchedSources가 보존되어 spring 삭제 후에도 일반 초안 유지');

  // ship-be GB1/GB3/GB4/GB5/GB6/GB7/GB8 회귀 검증
  // GB3: 일반 채널 열에 영상 source와 우연히 같은 이름(youtube)이 와도 명시적 nt_source가 아니면 matchedFilm:false
  const ytLinks={films:[{title:'유튜브 편',source:'youtube',places:[{name:'유튜브',medium:'yt'}]}]};
  const gb3=parseSalesStatsText('채널,nt_medium,결제고객수,상품결제건수,판매금액\nyoutube,yt,2,2,20000\n',{links:ytLinks});
  assert.equal(gb3.matchedFilm,false,'GB3 일반 채널명이 우연히 source와 같아도 matchedFilm:true로 자동 확정하지 않는다');
  // GB4/r2 A1·GA1·GA12/r3 A3·GA7: 화이트리스트 수식어 제거 + 정확 일치로 VIP·PC·신규·회원·모바일 등 부분집단 열 구조적 차단
  assert.equal(parseSalesStatsText('nt_source,nt_medium,신규 구매고객수,신규 구매건수,판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'GB4 신규 부분집단 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,회원 구매고객수,회원 구매건수,판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r2 GA12 회원 부분집단 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,VIP 구매고객수,VIP 구매건수,판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r3 GA7 VIP 부분집단 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,PC 구매고객수,PC 구매건수,판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r3 A3 PC 부분집단 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,VIP 판매금액\nspring,ig,2,3,50000,10000\n',{links:springLinks}).total?.amount,50000,'설계 검토: 전체 판매금액이 명확하면 친척 열(VIP 판매금액)은 무시하고 판매금액을 채택한다');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액 합계\nspring,ig,2,3,50000\n',{links:springLinks}).total?.amount,50000,'설계 검토: 허용 접미어(합계)가 붙은 정상 헤더 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,결제금액（원）\nspring,ig,2,3,50000\n',{links:springLinks}).total?.amount,50000,'설계 검토: 전각 괄호 단위 표기(NFKC) 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액(₩)\nspring,ig,2,3,50000\n',{links:springLinks}).total?.amount,50000,'r4 GA2: 판매금액(₩) 원화 기호 단위 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수(₩),판매금액\nspring,ig,2,50000,50000\n',{links:springLinks}).ok,false,'r5 GA6: 건수 열에 원화 기호(₩) 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,해당기간 취소금액\nspring,ig,2,3,50000,10000\n',{links:springLinks}).total?.amount,50000,'r4 GA3: 보조 취소 지표(해당기간 취소금액) 공존 시 판매금액 정상 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,해당기간 취소금액(원)\nspring,ig,2,3,50000,10000\n',{links:springLinks}).total?.amount,50000,'r5 GA8: 단위 포함 보조 취소 지표(해당기간 취소금액(원)) 정상 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,판매금액,일별 취소금액\nspring,ig,2,3,50000,10000\n',{links:springLinks}).total?.amount,50000,'r5 GA4: 보조 취소 지표(일별 취소금액) 정상 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,해당연도 구매고객수,해당년도 구매건수,해당연도 판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).total?.amount,50000,'r5 GA5: 해당연도·해당년도 동일 연간 표기 정상 허용');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,해당일 구매고객수,해당일 구매건수,해당월 판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r4 GA5: 해당일·해당월 혼합 기간 실적 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,해당일 구매고객수,해당일 구매건수,판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r5 GA10: 해당일·무표기 혼합 기간 실적 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,누적 결제금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'설계 검토: 누적 결제금액 차단');
  assert.equal(parseSalesStatsText('채널별 판매금액,결제고객수,상품결제건수,판매금액\nspring,2,3,50000\n',{links:springLinks}).ok,false,'설계 검토: 친척 열(채널별 판매금액)이 소스 열로 오인되지 않는다');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,모바일 결제고객수,모바일 상품결제건수,모바일 판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r2 A1/GA1 모바일 한정 실적 열 차단');
  assert.equal(parseSalesStatsText('nt_source,nt_medium,결제고객수,상품결제건수,모바일 판매금액\nspring,ig,2,3,50000\n',{links:springLinks}).ok,false,'r2 A1/GA1 혼합 모바일 판매금액 차단');
  // GB5/r2 A2·GA13/r3 A1·GA1·GA4·GA8/r4 GA6·GA8/r5 GA11·GA12: 닫힌 세계 검사로 일·주·월·반기·일별·집계기간·해당기간·미등록 차원 열 전면 차단
  assert.equal(parseSalesStatsText('집계기간,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-10,spring,ig,2,2,20000\n2026-11,spring,ig,3,3,30000\n',{links:springLinks}).ok,false,'GB5 집계기간 다기간 차원 열 차단');
  assert.equal(parseSalesStatsText('해당기간,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-10,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r3 A1/GA1 비실적 해당기간 차원 열 차단');
  assert.equal(parseSalesStatsText('해당월,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-10,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r3 A1 비실적 해당월 차원 열 차단');
  assert.equal(parseSalesStatsText('반기,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026 상반기,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r4 GA6 독립 반기 차원 열 차단');
  assert.equal(parseSalesStatsText('일별,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-12-01,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r4 GA8 독립 일별 차원 열 차단');
  assert.equal(parseSalesStatsText('주,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-W48,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r5 GA11 독립 주 차원 열 차단');
  assert.equal(parseSalesStatsText('일,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-12-01,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r5 GA12 독립 일 차원 열 차단');
  assert.equal(parseSalesStatsText('월,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-10,spring,ig,2,2,20000\n2026-11,spring,ig,3,3,30000\n',{links:springLinks}).ok,false,'r2 A2/GA13 단독 월 차원 열 차단');
  assert.equal(parseSalesStatsText('년월,nt_source,nt_medium,결제고객수,상품결제건수,판매금액\n2026-10,spring,ig,2,2,20000\n',{links:springLinks}).ok,false,'r2 A2 년월 차원 열 차단');
  // GB6/r2 GA4·GA14/r3 A2·GA2·GA9/r4 GA4/r5 GA1·GA2·GA3·GA9: 브릿지 리다이렉트·복귀 주소·스킴 없는 URL·해시 라우트 정확 처리
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/?nt_source=spring&nt_source=winter&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,false,'GB6 중복 nt_source 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/?nt_source=spring&nt%5Fsource=winter&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,false,'r2 GA14 퍼센트 인코딩 키 중복 충돌 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/item=123?nt_source=winter&nt_source=spring&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,false,'r3 GA2 경로 등호 뒤 첫 nt_source 삼킴 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/item=123?nt_source=winter&nt%5Fsource=spring&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,false,'r3 GA9 경로 등호 뒤 인코딩 키 충돌 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/item?return_to=/list?nt_source=winter&nt_source=spring&nt_medium=ig,2,2,20000\n',{links:springLinks}).total?.amount,20000,'r4 GA4 복귀 주소(return_to) 내부의 nt_source를 최상위 충돌로 오탐하지 않는다');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/item?return_to=https%3A%2F%2Fshop.example%2Flist%3Fnt_source%3Dspring%26nt_medium%3Dig,2,2,50000\n',{links:springLinks}).ok,false,'r5 GA1/GA9 일반 쇼핑몰 return_to 절대 URL을 영상 실적으로 오인하지 않는다');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://l.instagram.com/?u=https://smartstore.naver.com/shop?nt_source=spring&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,true,'r3 A2 중첩 브릿지 URL nt_source 정상 추출');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://l.instagram.com/?u=https://smartstore.naver.com/shop?nt_source=winter&nt_source=spring&nt_medium=ig,2,2,50000\n',{links:{films:[...springLinks.films,{title:'겨울',source:'winter',places:[{name:'릴스',medium:'ig'}]}]}}).ok,false,'r5 GA2 브릿지 URL 내부 winter와 최상위 spring 충돌 차단');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nshop.example/item?nt_source=spring&nt_medium=ig,2,2,50000\n',{links:springLinks}).total?.amount,50000,'r5 GA3 스킴 없는 도메인 URL nt_source 정상 추출');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/#/item?nt_source=spring&nt_medium=ig,2,2,50000\n',{links:springLinks}).total?.amount,50000,'r5 GA3 해시 라우트 URL nt_source 정상 추출');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nnt_source=spring?total&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,false,'설계 검토: nt_source 값이 ?로 끊기면 조용히 잘리지 않고 거부');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\nhttps://shop.example/?nt_source=spring&nt_source=spring&nt_medium=ig,2,2,20000\n',{links:springLinks}).ok,true,'r2 GA4 동일 값 중복 nt_source 허용');
  assert.equal(parseSalesStatsText('유입경로,결제고객수,상품결제건수,판매금액\n"nt_source=spring,winter&nt_medium=ig",2,2,20000\n',{links:springLinks}).ok,false,'GB6 쉼표 혼재 nt_source 차단');
  // GB7: 전용 주소 없는 프로젝트에서 첫 등장 채널 구분 행('인스타그램 / 릴스,,,') 빈 수치 차단
  assert.equal(parseSalesStatsText('채널,결제고객수,상품결제건수,판매금액\n검색,2,2,20000\n인스타그램 / 릴스,,,\n',{links:null}).ok,false,'GB7 빈 수치 채널 행 차단');
  // GB1: 두 자리 매체 교차 스왑(인스타 ig↔유튜브 yt) 시 기존 CSV 재파싱 차단
  const swapProj=app.clientProjects.save(admin,{title:'스왑 테스트',customerName:'합성',stage:'producing',ownerId:admin.id}).project;
  app.store.put('clientProjects',swapProj.id,{...app.store.get('clientProjects',swapProj.id),stage:'delivered'});
  const swapTok=app.clientProjects.invite(admin,swapProj.id,{revision:app.store.get('clientProjects',swapProj.id).revision}).invite;
  const swapOpen=await fetch(base+'/pulse/api/open',{method:'POST',headers:{'Content-Type':'application/json',Origin:app.origin},body:JSON.stringify({invite:swapTok})});
  assert.equal(swapOpen.status,200);
  const swapCookie=swapOpen.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const swapCsrf=(await swapOpen.json()).csrf;
  app.store.put('pulseSalesLinks',swapProj.id,{store:{name:'합성',url:'https://smartstore.naver.com/swap'},films:[{title:'스왑 영상',source:'swap1',postedAt:'2026-12-01',places:[{name:'인스타그램',medium:'ig'},{name:'유튜브',medium:'yt'}]}],updatedAt:'2026-12-01T00:00:00Z'});
  const swapUp=await fetch(base+'/pulse/api/sales-upload',{method:'POST',headers:{Cookie:swapCookie,Origin:app.origin,'X-Pulse-CSRF':swapCsrf,'Content-Type':'text/csv; charset=utf-8','X-File-Name':'swap.csv'},body:'nt_source,nt_medium,결제고객수,상품결제건수,판매금액\nswap1,ig,2,2,20000\nswap1,yt,3,3,30000\nswap1,전체,5,5,50000\n'});
  assert.equal(swapUp.status,201);
  app.store.put('pulseSalesLinks',swapProj.id,{store:{name:'합성',url:'https://smartstore.naver.com/swap'},films:[{title:'스왑 영상',source:'swap1',postedAt:'2026-12-01',places:[{name:'인스타그램',medium:'yt'},{name:'유튜브',medium:'ig'}]}],updatedAt:'2026-12-02T00:00:00Z'});
  const swapList=await fetch(base+`/api/client-projects/${swapProj.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  assert.equal(swapList.uploads[0]?.parsedDraft?.ok,false,'GB1 두 자리 매체 교차 스왑 시 기존 CSV 자동 채우기 차단');
  // r2 GA11: 구형 uploadFilmTitles만 있는 항목도 parsedDraft.channels의 자리 매핑을 복원해 교차 스왑을 차단한다
  const swapDoc=app.store.get('pulseSalesUploads',swapProj.id);
  const origSwapItem=swapDoc.items[0];
  app.store.put('pulseSalesUploads',swapProj.id,{...swapDoc,items:[{...origSwapItem,uploadFilms:undefined,uploadFilmTitles:{swap1:'스왑 영상'},parsedDraft:{ok:true,matchedFilm:true,filmSource:'swap1',filmTitle:'스왑 영상',filmPostedAt:'2026-12-01',total:{buyers:5,items:5,amount:50000},channels:[{name:'인스타그램',medium:'ig',buyers:2,items:2,amount:20000},{name:'유튜브',medium:'yt',buyers:3,items:3,amount:30000}]}}]});
  const legacySwapList=await fetch(base+`/api/client-projects/${swapProj.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  assert.equal(legacySwapList.uploads[0]?.parsedDraft?.ok,false,'r2 GA11 구형 uploadFilmTitles 항목도 자리 매체 교차 스왑 차단');
  // GB8/CB2: 링크 변경 후 원본 CSV 문서 누락 시 옛 초안으로 통과시키지 않고 fail-closed
  const swapId=swapList.uploads[0].id;
  app.store.remove('pulseSalesUploadRaw',`${swapProj.id}:${swapId}`);
  const missingRawList=await fetch(base+`/api/client-projects/${swapProj.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json());
  assert.equal(missingRawList.uploads[0]?.parsedDraft?.ok,false,'GB8/CB2 링크 변경 뒤 원본 CSV 누락 시 fail-closed');
  // GA4 레거시 보존: 과거 파서가 matchedFilm:true로 묶어 둔 채널,nt_medium 구형 항목도 spring 삭제 후 일반 초안으로 강등 차단
  const legacyMatchId='00000000-0000-4000-8000-000000000077';
  app.store.put('pulseSalesUploadRaw',`${project.id}:${legacyMatchId}`,{
    projectId:project.id,id:legacyMatchId,fileName:'legacy-spring.csv',mimeType:'text/csv',encoding:'utf-8',
    text:'채널,nt_medium,결제고객수,상품결제건수,결제금액\nspring,ig,2,2,20000\n',
  });
  const docNow=app.store.get('pulseSalesUploads',project.id);
  app.store.put('pulseSalesUploads',project.id,{
    ...docNow,
    items:[{
      id:legacyMatchId,kind:'csv',fileName:'legacy-spring.csv',mimeType:'text/csv',byteSize:70,at:'2026-12-07T00:00:00Z',
      status:'pending',linksTag:'old-spring-tag',
      parsedDraft:{ok:true,matchedFilm:true,filmSource:'spring',filmTitle:'봄 영상',total:{buyers:2,items:2,amount:20000},channels:[{name:'릴스',medium:'ig',buyers:2,items:2,amount:20000}]},
      parsedSummary:{buyers:2,items:2,amount:20000},
    },...docNow.items],
  });
  const legacyBlocked=(await fetch(base+`/api/client-projects/${project.id}/marketing`,{headers:{Cookie:'synk_company_session='+staffTok}}).then(r=>r.json())).uploads.find(u=>u.id===legacyMatchId);
  assert.equal(legacyBlocked?.parsedDraft?.ok,false,'GA4 레거시 matchedFilm 구형 항목도 원 영상 삭제 후 일반 초안 강등 차단');
});
