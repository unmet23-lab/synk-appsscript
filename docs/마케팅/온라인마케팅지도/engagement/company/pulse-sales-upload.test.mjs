// PULSE 고객 판매 통계 파일 업로드 & 스마트스토어 CSV/TSV 결정론적 파싱 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {parseSalesStatsText} from './pulse-sales-upload.mjs';
import {workspaceMediaNames} from './workspace-media.mjs';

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
  const tsv='nt_source\tnt_medium\t결제고객수\t상품결제건수\t판매금액\npulse-1\tstory2\t1,000\t1,200\t12,000,000\npulse-1\tstory\t500\t600\t6,000,000\n';
  const parsedTsv=parseSalesStatsText(tsv,{links});
  assert.equal(parsedTsv.ok,true);
  assert.equal(parsedTsv.filmSource,'pulse-1');
  assert.equal(parsedTsv.channels[0].buyers,500,'story가 story2에 먼저 매칭되지 않는다(CA5)');
  assert.equal(parsedTsv.channels[1].buyers,1000);
  // 전체 줄이 없으면 자리별 최댓값(최소 구매자 하한) 사용(GA9)
  assert.equal(parsedTsv.total.buyers,1000);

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
  const extraLines=Array.from({length:35},(_,i)=>`row-${i},0,0,0`).join('\n');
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

  const marked=await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upCsv.data.upload.id,status:'applied'});
  assert.equal(marked.status,200);
  assert.equal(marked.data.upload.status,'applied');

  // 6) 처리 완료된 이미지 1건 + pending 19건 채운 뒤 추가 업로드 시 처리 완료된 오래된 이미지가 정리되고, pending 20건이 차면 409(GA5/CA3)
  await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:upImg.data.upload.id,status:'dismissed'});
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

  // r2 GA6 (CP949/EUC-KR CSV 원본 바이트 보존 + EUC-KR 한글 헤더 정상 파싱) + final GA13 (3개 숫자 열 필수)
  // "결제고객수,상품결제건수,판매금액\n10,12,50000" in CP949/EUC-KR bytes
  const cp949Bytes=Buffer.from([0xb0,0xe1,0xc1,0xa6,0xb0,0xed,0xb0,0xb4,0xbc,0xf6,0x2c,0xbb,0xf3,0xc7,0xb0,0xb0,0xe1,0xc1,0xa6,0xb0,0xc7,0xbc,0xf6,0x2c,0xc6,0xc7,0xb8,0xc5,0xb1,0xdd,0xbe,0xd7,0x0a,0x31,0x30,0x2c,0x31,0x32,0x2c,0x35,0x30,0x30,0x30,0x30,0x0a]);
  const firstPending=(await staffReq(`/api/client-projects/${pid}/marketing`)).data.uploads[0];
  await staffReq(`/api/client-projects/${pid}/marketing/upload-status`,{uploadId:firstPending.id,status:'applied',expectedStatus:firstPending.status});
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
});
