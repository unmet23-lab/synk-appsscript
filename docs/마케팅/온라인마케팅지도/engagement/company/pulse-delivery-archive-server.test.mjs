import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustomerDeliveryArchiveService,createClientDeliveryArchiveService} from './client-delivery-archive.mjs';
import {ensureLocalMedia} from './studio-media-cloud.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';
import {mp4,fixture,zipEntries,filled} from './pulse-bonus-fixture.mjs';

// 손님에게 약속하는 보관 날짜를 시험이 따로 계산한다: 납품한 때의 한국 날짜 + 365일.
const keepFrom=iso=>new Date(Date.parse(new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,10)+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);
const TICKET='0123456789abcdef0123456789abcdef';
// 받기 하나를 끝까지 읽거나(끝) 읽다 만 채 둔다. 칸이 돌아오는지는 같은 프로젝트로 다시 받아 본다.
const drain=async stream=>{const chunks=[];for await(const chunk of stream)chunks.push(chunk);return Buffer.concat(chunks);};
const settle=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// 끊긴 스트림의 close만 기다린다(events.once는 error가 먼저 오면 거절한다).
const closedOf=stream=>new Promise(resolve=>stream.once('close',resolve));
// 단계마다 시험 쪽 제한 시간 — 서비스 시계가 다시 고장 나도 시험이 멈추지 않고 그 단계에서 실패한다(3회차 아스트라).
const limit=(promise,ms,label)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+': '+ms+'ms 안에 끝나지 않았다')),ms);})]).finally(()=>clearTimeout(timer));};

// 손님 전체 받기(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 3절 · 8절 「서버」)를 실제 회사 서버 길로:
// 요약(원본 이름 없음 · 지금 묶음만), ZIP 항목과 안내 글, 지문 · 출처 · CSRF, 동시 받기(같은 프로젝트 1 · 손님 전체 2 · 직원과 따로),
// 받는 도중 꾸러미를 거두면 끊기고 손님 글로 판이 올라도 끊기지 않음, 영어 손님의 폴더 이름, 숨긴 최종본 409, 너무 큰 묶음 413, 결제 전 보관 날짜 없음.

test('손님 전체 받기: 요약은 원본 이름 없이, ZIP에 지금 묶음 최종 파일 · 꾸러미 · 캡션 글 · 보관 기한, 지문 · 출처 · CSRF',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver();await o.act({action:'bonus_post'});
  // 요약은 손님 프로젝트 보기에 같은 기록 순간으로 실린다 — 화면에 쓰는 칸만(3회차 설계 검토 B). 따로 받는 GET은 없다.
  const room=await o.room(),view=room.project.deliveryArchive;
  assert.deepEqual(Object.keys(view).sort(),['bonus','counts','fingerprint','totalBytes']);assert.deepEqual(view.counts,{files:5,finals:1});assert.equal(view.bonus,true);assert.match(view.fingerprint,/^[a-f0-9]{64}$/);
  const service=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects}),summary={data:service.prepare(o.token())};
  assert.equal(summary.data.fingerprint,view.fingerprint,'손님 보기의 지문은 받기 서비스의 지금 지문');assert.deepEqual(summary.data.counts,{files:5,finals:1,bonus:4,links:1});
  assert.doesNotMatch(JSON.stringify(view)+JSON.stringify(summary.data),/직원|원본|originalFileName/);
  assert.equal((await o.call('/pulse/api/delivery-archive')).status,405,'요약 GET은 없다');
  const {csrf}=room,post=(form,headers={})=>o.call('/pulse/api/delivery-archive',{form:{ticket:TICKET,...form},headers});
  // 출처 · CSRF · 지문 · 받기 표.
  assert.equal((await post({fingerprint:summary.data.fingerprint,csrf:'wrong'})).status,403);
  assert.equal((await post({fingerprint:summary.data.fingerprint,csrf},{Origin:'https://evil.test'})).status,403);
  assert.equal((await post({fingerprint:summary.data.fingerprint,csrf},{Origin:'null','Sec-Fetch-Site':'cross-site'})).status,403);
  for(const ticket of ['','짧음','A'.repeat(32)])assert.equal((await post({fingerprint:summary.data.fingerprint,csrf,ticket})).status,400,'받기 표 '+ticket);
  assert.equal((await o.call('/pulse/api/delivery-archive',{form:{fingerprint:summary.data.fingerprint,csrf}})).status,400,'받기 표 없음');
  const wrong=await post({fingerprint:'a'.repeat(64),csrf});assert.equal(wrong.status,409);assert.equal(wrong.headers.get('x-frame-options'),'SAMEORIGIN');assert.equal(typeof wrong.data.error,'string');
  assert.ok(!(wrong.headers.getSetCookie?.()||[]).some(line=>line.startsWith('pulse_archive_')),'거절한 받기에는 받기 표 쿠키가 없다');
  // 받는 도중이 아니어도, 수령 확인으로 프로젝트 판이 올라도 지문은 그대로다.
  const before=await o.room();
  const receipt=await o.call('/pulse/api/action',{body:{action:'confirm_delivery',revision:before.project.revision,deliveryKey:before.project.closeout.deliveryKey,confirmed:true},csrf:before.csrf});assert.equal(receipt.status,200,receipt.text);
  // 수령 확인 응답(화면이 프로젝트를 통째로 바꾼다)에도 받기 요약이 실린다 — 누르는 순간 단추가 사라지지 않고, 지문도 그대로다(3회차 설계 검토).
  assert.equal(receipt.data.project.deliveryArchive?.fingerprint,summary.data.fingerprint,'수령 확인 응답');assert.equal((await o.room()).project.deliveryArchive.fingerprint,summary.data.fingerprint,'수령 확인은 지문을 바꾸지 않는다');
  const zip=await post({fingerprint:summary.data.fingerprint,csrf},{Origin:'null','Sec-Fetch-Site':'same-origin'});
  assert.equal(zip.status,200,zip.text);assert.equal(zip.headers.get('content-type'),'application/zip');assert.equal(Number(zip.headers.get('content-length')),zip.raw.length);
  // 받기 표 쿠키: ZIP 헤더와 함께 · 화면이 읽을 수 있게 HttpOnly 없이 · 손님 앱 경로에만 · 5분(구현 검수 GA1).
  const ticketCookie=(zip.headers.getSetCookie?.()||[]).find(line=>line.startsWith('pulse_archive_'));
  assert.equal(ticketCookie,`pulse_archive_${TICKET}=1; Path=/pulse-app/; SameSite=Strict; Max-Age=300`);
  // 보관 날짜는 시험이 따로 계산한 날(납품한 한국 날짜 + 365일)과 같다(GB6).
  const keep=keepFrom(clientDeliveryIdentity(o.row()).deliveredAt);assert.equal(summary.data.keepUntil,keep);
  // 화면이 그리는 보관 날짜와 ZIP 안내 글의 날짜는 같은 순간에서 온다(3회차 아스트라 P1 · 설계 검토 B).
  assert.equal(room.project.closeout.keepUntil,summary.data.keepUntil);
  // 앱 안 브라우저에서는 이 묶음이 받아지지 않아 파일을 하나씩 받는다(12-23): 본편과 꾸러미 모두 손님에게 보이는 이름의 첨부로 내려온다.
  const finalId=o.row().versions.findLast(version=>version.kind==='final'&&version.media).media.id,single=await o.call(`/pulse/api/media/${finalId}?download=1`),bonusFile=await o.call(`/pulse/api/studio/media/${input.thumbnails[0]}?download=1`);
  const savedAs=response=>decodeURIComponent(/^attachment; filename="synk-pulse-[a-f0-9]{8}\.\w+"; filename\*=UTF-8''(.+)$/.exec(response.headers.get('content-disposition'))?.[1]||'');
  assert.equal(single.status,200);assert.equal(savedAs(single),'오미톡 오미자 스파클링_15초 본편.mp4');assert.equal(bonusFile.status,200);assert.equal(savedAs(bonusFile),'bonus-thumbnail-1.png');
  assert.equal((await o.call(`/pulse/api/media/${finalId}`)).headers.get('content-disposition'),'inline','화면에 띄우는 주소는 그대로');
  const entries=zipEntries(zip.raw),names=[...entries.keys()];
  assert.ok(names.some(name=>/^최종 파일\/오미톡 오미자 스파클링_15초 본편\.mp4$/.test(name)),names.join(','));
  for(const name of ['보너스/bonus-reel.mp4','보너스/bonus-thumbnail-1.png','보너스/bonus-thumbnail-2.png','보너스/bonus-thumbnail-3.png','보너스/캡션과 해시태그.txt','납품 안내.txt','외부 링크.txt'])assert.ok(names.includes(name),name);
  assert.doesNotMatch(names.join('\n'),/직원|원본/);
  const notes=entries.get('납품 안내.txt').toString('utf8');assert.ok(notes.includes(`최종 파일은 ${keep}까지 보관해요`),notes);assert.match(notes,/보관 기한 약속에는 들지 않아요/);assert.doesNotMatch(notes,/직원|원본/);
  assert.match(entries.get('보너스/캡션과 해시태그.txt').toString('utf8'),/세 번째 캡션[\s\S]*#오미톡 #스파클링/);
  const links=entries.get('외부 링크.txt').toString('utf8');assert.match(links,/final\.srt/);assert.doesNotMatch(links,/preview/);
  // 끝까지 받은 뒤에는 같은 프로젝트의 칸이 돌아와 다시 받을 수 있다(구현 검수 CB4).
  assert.equal((await post({fingerprint:summary.data.fingerprint,csrf})).status,200,'끝난 받기는 칸을 돌려준다');
  // 꾸러미를 거두면 요약에서 빠지고 앞 지문은 409.
  await o.act({action:'bonus_withdraw'});
  const after={data:service.prepare(o.token())},shownAfter=(await o.room()).project.deliveryArchive;assert.equal(after.data.bonus,false);assert.deepEqual(after.data.counts,{files:1,finals:1,bonus:0,links:1});
  assert.equal(shownAfter.bonus,false);assert.equal(shownAfter.fingerprint,after.data.fingerprint,'거둔 뒤 손님 보기도 새 지문');
  assert.equal((await post({fingerprint:summary.data.fingerprint,csrf})).status,409);
});

test('손님 전체 받기: 같은 프로젝트 하나 · 손님 전체 둘(직원 받기와 따로), 받는 도중 꾸러미를 거두면 끊긴다, 결제 확인 전 의뢰는 보관 날짜 없음',async t=>{
  const f=await fixture(t),a=await f.order(),b=await f.order(),c=await f.order({},{});
  for(const o of [a,b,c]){const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver({bytes:mp4(300*1024)});await o.act({action:'bonus_post'});}
  const service=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects});
  const staffService=createClientDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects});
  const fp=o=>service.prepare(o.token()).fingerprint;
  const first=await service.download(a.token(),{fingerprint:fp(a)});
  await assert.rejects(service.download(a.token(),{fingerprint:fp(a)}),error=>error.status===429,'같은 프로젝트는 하나');
  const second=await service.download(b.token(),{fingerprint:fp(b)});
  await assert.rejects(service.download(c.token(),{fingerprint:fp(c)}),error=>error.status===429,'손님 전체 둘');
  const admin=f.app.store.all('users').find(user=>user.role==='admin'),staffPrepared=await staffService.prepare(admin,c.id);
  const staffDownload=await staffService.download(admin,c.id,{fingerprint:staffPrepared.fingerprint});staffDownload.stream.destroy();
  const secondClosed=closedOf(second.stream);second.stream.destroy();await secondClosed;await settle(20);
  // 끊은 받기는 칸을 돌려준다 — 같은 프로젝트(b)도, 셋째 손님(c)도 다시 받는다(구현 검수 CB4).
  const againB=await service.download(b.token(),{fingerprint:fp(b)});assert.ok((await drain(againB.stream)).length>0);await settle(20);
  // 받는 도중 거두기: 첫 조각을 읽은 뒤 꾸러미를 거두면 다음 항목에서 끊긴다.
  const reader=first.stream[Symbol.asyncIterator]();await reader.next();
  await a.act({action:'bonus_withdraw'});
  await assert.rejects((async()=>{for(;;){const {done}=await reader.next();if(done)break;}})(),error=>error.status===409);
  await settle(20);
  // 409로 끊긴 받기도 칸을 돌려준다.
  const againA=await service.download(a.token(),{fingerprint:fp(a)});assert.ok((await drain(againA.stream)).length>0);await settle(20);
  const third=await service.download(c.token(),{fingerprint:fp(c)});assert.ok((await drain(third.stream)).length>0);
  // 결제가 확인되지 않은 의뢰는 보관 날짜를 약속하지 않는다.
  const unpaid=await f.order();await unpaid.deliver({confirmed:false});
  assert.equal((await unpaid.room()).project.closeout.keepUntil,undefined);
  const unpaidSummary={data:service.prepare(unpaid.token())};assert.equal((await unpaid.room()).project.deliveryArchive?.counts.finals,1,'결제 전 방에도 단추가 선다');
  assert.equal(unpaidSummary.data.counts.finals,1,'정상 요약이다(2회차 Fable CC2)');assert.equal(unpaidSummary.data.keepUntil,undefined);
});

test('손님 전체 받기: 다시 납품하면 앞 묶음 파일과 그 묶음에 올린 꾸러미는 빠지고, 받는 도중 손님이 글을 남겨도 끊기지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  // 앞 판과 고친 판은 길이가 같고 내용만 다르다 — 이름이 아니라 내용으로 고친 판을 받는지 본다(2회차 아스트라).
  const before=mp4(4096).fill(1,32),after=mp4(4096).fill(2,32);
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver({bytes:before,link:false});await o.act({action:'bonus_post'});
  await o.deliver({bytes:after,label:'고친 15초 본편',link:false});
  const summary=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects}).prepare(o.token());assert.equal((await o.room()).project.deliveryArchive.fingerprint,summary.fingerprint,'손님 보기의 지문 = 지금 묶음의 지문');
  assert.deepEqual(summary.counts,{files:1,finals:1,bonus:0,links:0},'앞 묶음 최종본과 앞 묶음에 올린 꾸러미는 담지 않는다');assert.equal(summary.bonus,false);
  const service=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects});
  const started=await service.download(o.token(),{fingerprint:service.prepare(o.token()).fingerprint});
  const chunks=[],reader=started.stream[Symbol.asyncIterator]();chunks.push((await reader.next()).value);
  // 받는 도중 손님이 문의를 남겨 프로젝트 판이 올라도, 담을 내용이 그대로면 끝까지 나간다(지문 · 확인 도장은 내용만 본다).
  const room=await o.room();
  const asked=await o.call('/pulse/api/action',{body:{action:'support',revision:room.project.revision,text:'세로 화면에 써도 되나요?'},csrf:room.csrf});assert.equal(asked.status,200,asked.text);
  assert.ok(o.row().revision>room.project.revision);
  for(;;){const {done,value}=await reader.next();if(done)break;chunks.push(value);}
  const zip=Buffer.concat(chunks);assert.equal(zip.length,started.contentLength);
  const unpacked=zipEntries(zip),names=[...unpacked.keys()];
  assert.ok(names.some(name=>/^최종 파일\/.*고친 15초 본편\.mp4$/.test(name)),names.join(','));
  const finals=names.filter(name=>name.startsWith('최종 파일/'));assert.equal(finals.length,1);assert.ok(unpacked.get(finals[0]).equals(after),'고친 판의 내용');
  assert.ok(!names.some(name=>/^최종 파일\/.*_15초 본편\.mp4$/.test(name)),'앞 묶음 최종본');assert.ok(!names.some(name=>name.startsWith('보너스/')),'앞 묶음 꾸러미');
});

test('손님 전체 받기: 영어 손님은 영어 폴더 · 안내 글 · ZIP 이름, 숨긴 최종본은 409, 너무 큰 묶음은 413, 납품 전은 409',async t=>{
  const f=await fixture(t);
  f.app.store.put('pulseFeatureSettings','main',{publicLocales:['ko','en'],projectLocales:['ko','en']});
  const o=await f.order({contactLocale:'en'});
  assert.equal((await o.room()).project.deliveryArchive,undefined,'납품 전에는 손님 보기에 받기 칸이 없다');
  // 납품 전 받기는 409(4회차 아스트라 GC3) — 서비스가 고장 나 500을 내면 여기서 걸린다.
  const early=await o.room(),pre=await o.call('/pulse/api/delivery-archive',{form:{fingerprint:'a'.repeat(64),csrf:early.csrf,ticket:TICKET}});
  assert.equal(pre.status,409,pre.text);assert.match(pre.data.error,/아직 받을 최종 파일이 없어요/);
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver();await o.act({action:'bonus_post'});
  const summary={data:(await o.room()).project.deliveryArchive};assert.match(summary.data?.fingerprint||'',/^[a-f0-9]{64}$/);
  const {csrf}=await o.room();
  const zip=await o.call('/pulse/api/delivery-archive',{form:{fingerprint:summary.data.fingerprint,csrf,ticket:TICKET}});assert.equal(zip.status,200,zip.text);
  assert.match(decodeURIComponent(zip.headers.get('content-disposition')||''),/-final-delivery\.zip$/,'영어 ZIP 이름');
  const entries=zipEntries(zip.raw),names=[...entries.keys()];
  assert.ok(names.some(name=>/^final files\/.+\.mp4$/.test(name)),names.join(','));
  for(const name of ['bonus/bonus-reel.mp4','bonus/bonus-thumbnail-1.png','bonus/captions and hashtags.txt','delivery notes.txt','external links.txt'])assert.ok(names.includes(name),name);
  assert.ok(!names.some(name=>/[가-힣]/.test(name.split('/')[0])),'폴더 이름은 영어');
  const notes=entries.get('delivery notes.txt').toString('utf8');assert.match(notes,/We keep the final files until \d{4}-\d{2}-\d{2}/);
  // 하나면 단수, 여럿이면 복수(4회차 Fable CA1).
  assert.match(notes,/^1 final file\r?$/m);assert.match(notes,/^4 bonus pack files\r?$/m);
  // 숨긴 최종본이 섞인 묶음은 한 번에 받지 않는다(하나씩 받기는 손님 화면의 지금 길).
  const row=o.row(),final=row.versions.find(version=>version.kind==='final'&&version.media);
  f.app.store.put('clientProjects',row.id,{...row,versions:row.versions.map(version=>version.id===final.id?{...version,hidden:true}:version)});
  assert.equal((await o.room()).project.deliveryArchive,undefined,'숨긴 최종본이 섞이면 단추가 없다');
  const hidden=await o.call('/pulse/api/delivery-archive',{form:{fingerprint:summary.data.fingerprint,csrf,ticket:TICKET}});assert.equal(hidden.status,409);assert.match(hidden.data.error,/하나씩 받아 주세요/);
  // 2GB를 넘는 묶음은 413(화면은 「파일이 많아 하나씩 받아 주세요」 한 줄).
  f.app.store.put('clientProjects',row.id,{...row,versions:row.versions.map(version=>version.id===final.id?{...version,media:{...version.media,byteSize:3*1024**3}}:version)});
  assert.deepEqual((await o.room()).project.deliveryArchive,{many:true},'손님 보기에는 「하나씩 받아 주세요」 한 줄만');
  const big=await o.call('/pulse/api/delivery-archive',{form:{fingerprint:summary.data.fingerprint,csrf,ticket:TICKET}});assert.equal(big.status,413);assert.match(big.data.error,/한 번에 묶지 못해요/);
});

// 손님 보기와 ZIP은 같은 조건으로 꾸러미를 담는다(3회차 설계 검토): 올린 때를 읽을 수 없는 꾸러미는 손님 화면에 없고 ZIP에도 없다.
test('손님 전체 받기: 올린 때를 읽을 수 없는 꾸러미는 손님 보기처럼 ZIP에도 담지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver({link:false});await o.act({action:'bonus_post'});
  assert.equal((await o.room()).project.deliveryArchive.bonus,true,'올린 꾸러미는 담는다');
  const fileIds=[input.reel,...input.thumbnails];assert.equal((await o.call('/pulse/api/studio/media/'+input.thumbnails[0])).status,200,'올린 꾸러미 파일은 열린다');
  for(const postedAt of [12345,'때 아님']){
    const row=o.row();f.app.store.put('clientProjects',row.id,{...row,studio:{...row.studio,bonus:{...row.studio.bonus,postedAt}}});
    const room=await o.room(),view=room.project.deliveryArchive;
    assert.equal(room.project.studio.bonus,undefined,'손님 화면에 꾸러미가 없다: '+postedAt);assert.equal(view.bonus,false,'요약에도 없다: '+postedAt);
    const zip=await o.call('/pulse/api/delivery-archive',{form:{fingerprint:view.fingerprint,csrf:room.csrf,ticket:TICKET}});assert.equal(zip.status,200,zip.text);
    assert.ok(![...zipEntries(zip.raw).keys()].some(name=>name.startsWith('보너스/')),'ZIP에도 없다: '+postedAt);
    // 보기에서 빠진 꾸러미의 파일은 손님 자산 목록과 주소에서도 빠지고 알림도 서지 않는다(4회차 아스트라 GC1).
    assert.ok(!(room.project.studio.assets||[]).some(asset=>fileIds.includes(asset.id)),'자산 목록: '+postedAt);
    for(const id of fileIds)assert.equal((await o.call('/pulse/api/studio/media/'+id)).status,404,'주소: '+postedAt);
    assert.equal((await o.call('/pulse/api/live')).data.notifications.filter(item=>item.type==='bonus_posted').length,0,'알림: '+postedAt);
  }
});

// 멈춤 시계와 받는 중 재검사(12-18 구현 검수 GA2 · GA3 · GB7 · CA4): 시계를 짧게(limits) 하고, 버킷 준비를 바꿔 끼운 같은 서비스로 본다.
test('손님 전체 받기: 준비가 멈추거나 손님이 떠나면 408로 칸을 돌려주고, 받는 도중에는 같은 파일 안에서도 · 연결이 밀린 동안에도 거두기를 잡는다, 멈춘 연결은 408',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver({bytes:mp4(640*1024),link:false});await o.act({action:'bonus_post'});
  let hold=true;const hung=()=>new Promise(()=>{});
  // 따로 도는 재검사(watchMs)만 짧고 조각마다 다시 보기(guardMs)는 사실상 끈 서비스 — ①, ④, ⑤가 쓴다.
  const service=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:800,guardMs:60000,watchMs:20},ensureMedia:(...args)=>hold?hung():ensureLocalMedia(...args)});
  const fp=()=>service.prepare(o.token()).fingerprint;
  // ① 버킷 준비가 멈추면 자리를 잡은 때부터 idleMs 뒤 408 — 헤더를 쓰기 전이라 손님은 오류 글을 받고, 칸은 돌아온다.
  const began=Date.now();await assert.rejects(limit(service.download(o.token(),{fingerprint:fp()}),3000,'① 멈춘 준비'),error=>error.status===408);assert.ok(Date.now()-began<3000);
  // ② 손님이 준비 중에 떠나면(signal) 일반 시간 초과(10초)를 기다리지 않고 그만둔다. 버킷 받기가 늦게 실패해도 처리되지 않은 거부를 남기지 않고,
  //    칸은 버킷을 기다리지 않고 돌아온다(2회차 아스트라).
  let slowHold=true,entered=null;const late=[];
  const slow=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:10000,guardMs:60000,watchMs:60000},ensureMedia:(...args)=>slowHold?new Promise((_,reject)=>{late.push(reject);entered?.();}):ensureLocalMedia(...args)});
  const unhandled=[],onUnhandled=reason=>unhandled.push(reason);process.on('unhandledRejection',onUnhandled);t.after(()=>process.off('unhandledRejection',onUnhandled));
  const inside=new Promise(resolve=>{entered=resolve;}),stop=new AbortController(),leaving=slow.download(o.token(),{fingerprint:fp(),signal:stop.signal});
  await limit(inside,3000,'② 준비 진입');const leftAt=Date.now();stop.abort();await assert.rejects(limit(leaving,2000,'② 떠남'),error=>error.status===408);assert.ok(Date.now()-leftAt<1000,'떠난 손님을 일반 시간 초과까지 붙잡지 않는다');
  //    멈춘 버킷 약속이 아직 끝나지 않은 채로 같은 프로젝트를 다시 받는다 — 칸이 버킷을 기다리지 않고 돌아왔는지(3회차 Fable).
  slowHold=false;assert.ok((await limit((async()=>drain((await slow.download(o.token(),{fingerprint:fp()})).stream))(),5000,'② 다시 받기')).length>0,'떠난 받기의 칸은 버킷을 기다리지 않고 돌아온다');
  assert.ok(late.length>0,'버킷 약속은 아직 끝나지 않았다');
  for(const reject of late)reject(Object.assign(new Error('늦은 버킷 실패'),{code:'ENOTFOUND'}));await settle(50);assert.deepEqual(unhandled,[]);await settle(20);
  hold=false;
  // ②-1 받는 도중 손님이 문의를 남겨 판만 오르면, 조각마다 · 따로 도는 재검사가 여러 번 돌아도 끊지 않고 끝까지 보낸다(3회차 Fable).
  const steady=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:5000,guardMs:0,watchMs:20}});
  let started=await steady.download(o.token(),{fingerprint:fp()}),reader=started.stream[Symbol.asyncIterator]();const kept=[(await reader.next()).value,(await reader.next()).value,(await reader.next()).value];
  const asking=await o.room(),asked=await o.call('/pulse/api/action',{body:{action:'support',revision:asking.project.revision,text:'세로 화면에 써도 되나요?'},csrf:asking.csrf});assert.equal(asked.status,200,asked.text);
  await settle(100);assert.equal(started.stream.destroyed,false,'판만 오른 동안 따로 도는 재검사가 끊지 않는다');
  await limit((async()=>{for(;;){const {done,value}=await reader.next();if(done)break;kept.push(value);}})(),5000,'②-1 끝까지');assert.equal(Buffer.concat(kept).length,started.contentLength);
  // ③ 같은 파일(640KB 최종본)을 보내는 도중 거두면, 조각마다 다시 보기가 그 파일이 끝나기 전에 409로 끊는다 — 따로 도는 재검사는 꺼 둔 서비스로 잰다.
  const chunked=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:5000,guardMs:0,watchMs:60000}});
  // 바이트 스트림에서는 ZIP 머리와 이름, 파일 본문이 합쳐지거나 나뉠 수 있다.
  // 첫 항목의 머리에서 이름 길이를 읽고 본문을 128KiB 이상 받은 시점에 거둔다.
  started=await chunked.download(o.token(),{fingerprint:fp()});reader=started.stream[Symbol.asyncIterator]();
  const prefix=[];let received=0;
  async function readThrough(size){
    while(received<size){
      const {done,value}=await reader.next();
      assert.ok(!done&&value.length>0,'첫 납품 파일을 읽는 도중에 ZIP이 끝났다');
      prefix.push(value);received+=value.length;
    }
  }
  await readThrough(30);
  const head=Buffer.concat(prefix,30);
  assert.equal(head.readUInt32LE(0),0x04034b50,'첫 항목의 ZIP 머리');
  const nameEnd=30+head.readUInt16LE(26),bodyStart=nameEnd+head.readUInt16LE(28);
  await readThrough(bodyStart+128*1024);
  assert.match(Buffer.concat(prefix,nameEnd).toString('utf8',30),/\.mp4$/,'첫 항목은 640KB 최종본');
  let body=received-bodyStart;
  assert.ok(body>=128*1024&&body<640*1024,'최종본 본문을 읽는 도중: '+body);
  await o.act({action:'bonus_withdraw'});
  await assert.rejects(limit((async()=>{for(;;){const {done,value}=await reader.next();if(done)break;body+=value.length;}})(),5000,'③ 거둔 뒤'),error=>error.status===409);
  assert.ok(body<640*1024,'최종본 본문이 다 나가기 전에 끊는다: '+body);
  await settle(30);await o.act({action:'bonus_save',captions:input.captions});await o.act({action:'bonus_post'});
  // ④ 손님 쪽 연결이 밀려 읽지 않는 동안 거둬도, 따로 도는 재검사가 스트림을 끊는다(조각마다 다시 보기는 꺼 두고, 멈춤 시계는 넉넉한 서비스 —
  //    거두기 왕복이 느려도 ⑤의 멈춤 시계가 먼저 끊지 않게, 3회차 Fable).
  const watching=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:5000,guardMs:60000,watchMs:20}});
  started=await watching.download(o.token(),{fingerprint:fp()});reader=started.stream[Symbol.asyncIterator]();await reader.next();
  const closed=closedOf(started.stream);await o.act({action:'bonus_withdraw'});await limit(closed,3000,'④ 밀린 연결');
  assert.equal(started.stream.destroyed,true);assert.equal(started.stream.errored?.status,409);
  await settle(30);await o.act({action:'bonus_save',captions:input.captions});await o.act({action:'bonus_post'});
  // ⑤ 아무것도 바뀌지 않았는데 손님이 idleMs 넘게 읽지 않으면 408로 끊고, 칸을 돌려줘 다시 받는다.
  started=await service.download(o.token(),{fingerprint:fp()});reader=started.stream[Symbol.asyncIterator]();await reader.next();
  await limit(closedOf(started.stream),3000,'⑤ 읽지 않는 연결');assert.equal(started.stream.errored?.status,408);await settle(30);
  //    다시 받기는 칸이 돌아왔는지만 본다 — 끝까지 읽기는 ②-1이 넉넉한 시계로 본다(전체 시험 부하에서 짧은 멈춤 시계가 흔들리지 않게).
  const again=await limit(service.download(o.token(),{fingerprint:fp()}),3000,'⑤ 다시 받기');assert.ok(again.contentLength>0);const ended=closedOf(again.stream);again.stream.destroy();await ended;
});

// 파일 손잡이가 멈출 때(3회차 아스트라): 준비 중 상태 조회가 멈춰 닫기도 그 조회를 기다리는 손잡이(실제 파일 손잡이와 같은 꼴)여도
// 408과 칸 반환은 닫기를 기다리지 않는다. 준비가 오래 걸린 뒤 첫 파일의 상태 조회가 또 늦으면, 첫 조각까지는 준비 기한의 남은 시간만 준다.
test('손님 전체 받기: 멈춘 파일 손잡이는 408과 칸 반환을 막지 않고, 첫 조각까지는 자리를 잡은 때부터 idleMs 안이다',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver({link:false});await o.act({action:'bonus_post'});
  const {open}=await import('node:fs/promises');
  let release=null;const gate=new Promise(resolve=>{release=resolve;});
  // ① 첫 손잡이만 상태 조회가 멈추고, 닫기도 그 조회가 끝나야 끝난다.
  let hangs=1;
  const stuck=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:300,guardMs:60000,watchMs:60000},
    openFile:async(...args)=>{const real=await open(...args);if(hangs<=0)return real;hangs-=1;return {stat:(...rest)=>gate.then(()=>real.stat(...rest)),read:(...rest)=>real.read(...rest),close:()=>gate.then(()=>real.close())};}});
  const fp=()=>stuck.prepare(o.token()).fingerprint,began=Date.now();
  await assert.rejects(limit(stuck.download(o.token(),{fingerprint:fp()}),2000,'① 멈춘 손잡이'),error=>error.status===408);assert.ok(Date.now()-began<2000);
  assert.ok((await limit((async()=>drain((await stuck.download(o.token(),{fingerprint:fp()})).stream))(),5000,'① 다시 받기')).length>0,'칸은 닫기를 기다리지 않고 돌아온다');
  release();await settle(30);
  // ② 준비(첫 버킷 받기)가 1.4초 걸린 뒤 첫 파일의 두 번째 상태 조회(ZIP을 쓰기 직전)가 1초 늦으면, idleMs 2초 안에 첫 조각이 나가지 못하니 408이다.
  //    스트림을 만든 때부터 2초를 새로 주면 첫 조각이 2.4초에 나가 끝까지 받아진다.
  let slowFirst=true,statCalls=0,wrapped=false;
  const late=createCustomerDeliveryArchiveService({store:f.app.store,clientProjects:f.app.clientProjects,limits:{idleMs:2000,guardMs:60000,watchMs:60000},
    ensureMedia:async(...args)=>{if(slowFirst){slowFirst=false;await settle(1400);}return ensureLocalMedia(...args);},
    openFile:async(...args)=>{const real=await open(...args);if(wrapped)return real;wrapped=true;return {stat:(...rest)=>++statCalls===2?settle(1000).then(()=>real.stat(...rest)):real.stat(...rest),read:(...rest)=>real.read(...rest),close:()=>real.close()};}});
  const started=await limit(late.download(o.token(),{fingerprint:late.prepare(o.token()).fingerprint}),5000,'② 준비');
  await assert.rejects(limit(drain(started.stream),5000,'② 첫 조각'),error=>error.status===408);assert.equal(statCalls,2);
  await settle(30);assert.ok((await limit((async()=>drain((await late.download(o.token(),{fingerprint:late.prepare(o.token()).fingerprint})).stream))(),5000,'② 다시 받기')).length>0);
});
