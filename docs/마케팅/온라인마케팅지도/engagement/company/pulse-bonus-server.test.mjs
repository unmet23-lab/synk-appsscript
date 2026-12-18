import test from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import {requestClock} from './pulse-personas.mjs';
import {pulseMailCompose,PULSE_MAIL_MOMENTS} from './pulse-mail.mjs';
import {BONUS_PLAN,BONUS_LIMITS,bonusMissing} from './public/pulse-app/bonus-plan.mjs';
import {liveBonus,postedBonusAssetIds} from './pulse-bonus.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';
import {png,mp4,fixture,filled} from './pulse-bonus-fixture.mjs';

// 납품 보너스 꾸러미(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 8절 「서버」)를 실제 회사 서버 길로:
// 직원만 세 동작, 상품별 칸, 빈 칸 · 납품 전 · 올린 꾸러미 고치기 409, 꾸러미 전용 파일만, 떨어진 파일 정리, 손님에게는 지금 묶음에 올린 꾸러미만(이름 숨김),
// 묶음이 바뀌면 꾸러미가 서지 않음, 알림 하나, 보관 기한, 3일 메일. 손님 전체 받기는 pulse-delivery-archive-server.test.mjs가 본다.

test('상품별 칸 표: 15초 6초 · 30초 15초 · 60초 본편 도입부 · 기업 선택 · 사진은 짧은 판 없이 4:5 세 장, 해시태그도 채울 칸',()=>{
  assert.equal(BONUS_PLAN.s15.seconds,6);assert.equal(BONUS_PLAN.s30.seconds,15);assert.equal(BONUS_PLAN.s60.main,true);
  assert.equal(BONUS_PLAN.corp.reel,'optional');assert.equal(BONUS_PLAN.photo.reel,'');assert.equal(BONUS_PLAN.photo.feed,true);
  assert.deepEqual(bonusMissing(BONUS_PLAN.s15,null),['reel','thumbnails','captions','hashtags']);
  assert.deepEqual(bonusMissing(BONUS_PLAN.corp,{thumbnails:['a','b','c'],captions:['1','2','3'],hashtags:'#a'}),[]);
  assert.deepEqual(bonusMissing(BONUS_PLAN.s15,{reel:'r',thumbnails:['a','b','c'],captions:['1','2','3'],hashtags:'  '}),['hashtags']);
});

test('꾸러미: 직원만 세 동작, 빈 칸 · 납품 전 · 올린 꾸러미 고치기는 409, 올리면 손님에게 이름을 숨긴 채 서고 알림 하나',async t=>{
  const f=await fixture(t),o=await f.order();
  // 손님은 꾸러미 동작을 부를 수 없다.
  const state=await o.room();
  const denied=await o.call('/pulse/api/studio',{body:{revision:state.project.revision,action:'bonus_save',captions:['x']},csrf:state.csrf});assert.equal(denied.status,403);
  // CSRF 거절과 가르기: 직원 전용 거절 글이고, 같은 csrf로 손님 동작(문의)은 된다(2회차 Fable CB3).
  assert.equal(denied.data.error,'담당자 화면에서만 할 수 있어요.');
  const askRoom=await o.room(),asked=await o.call('/pulse/api/action',{body:{action:'support',revision:askRoom.project.revision,text:'꾸러미는 언제 오나요?'},csrf:askRoom.csrf});assert.equal(asked.status,200,asked.text);
  // 꾸러미 전용이 아닌 파일은 붙이지 못한다.
  const plain=await o.file('그냥 그림.png',{purpose:''});
  await o.act({action:'bonus_save',thumbnails:[plain.id]},404);
  // 썸네일 칸에 MP4는 안 된다.
  const video=await o.file('짧은 판.mp4',{bytes:mp4(),type:'video/mp4'});
  await o.act({action:'bonus_save',thumbnails:[video.id]},415);
  const input=await filled(o);
  // 빈 칸이면 올리지 못한다.
  await o.act({action:'bonus_save',captions:['하나만']});
  assert.match((await o.act({action:'bonus_post'},409)).data.error,/캡션 세 안/);
  await o.act({action:'bonus_save',...input});
  // 납품 전에는 올리지 못한다.
  assert.match((await o.act({action:'bonus_post'},409)).data.error,/납품 파일/);
  await o.deliver();
  let staffBonus=(await o.refresh()).studio.bonus;assert.equal(staffBonus.state,'draft');assert.equal(staffBonus.delivered,true);assert.deepEqual(staffBonus.missing,[]);
  // 손님은 다 채운 초안을 올리거나 올린 꾸러미를 거두지 못한다(4회차 아스트라 GB1).
  const asCustomer=async action=>{const r=await o.room();return o.call('/pulse/api/studio',{body:{revision:r.project.revision,action},csrf:r.csrf});};
  assert.equal((await asCustomer('bonus_post')).status,403);assert.equal((await o.refresh()).studio.bonus.state,'draft','손님 올리기는 남지 않는다');
  // 초안 꾸러미와 그 파일은 손님에게 보이지 않는다.
  let room=await o.room();assert.equal(room.project.studio.bonus,undefined);
  assert.equal((await o.call('/pulse/api/studio/media/'+input.thumbnails[0])).status,404);
  await o.act({action:'bonus_post'});
  room=await o.room();const bonus=room.project.studio.bonus;
  assert.equal(bonus.state,'posted');assert.equal(bonus.plan.seconds,6);assert.deepEqual(bonus.captions,input.captions);assert.equal(bonus.hashtags,'#오미톡 #스파클링');
  assert.equal(bonus.reel.fileName,'bonus-reel.mp4');assert.deepEqual(bonus.thumbnails.map(m=>m.fileName),['bonus-thumbnail-1.png','bonus-thumbnail-2.png','bonus-thumbnail-3.png']);
  assert.doesNotMatch(JSON.stringify(room.project.studio),/직원 썸네일 원본|직원 릴스 원본|updatedBy|postedBy|postedFor/);
  assert.equal((await o.call(bonus.thumbnails[0].url)).status,200);
  assert.equal((await asCustomer('bonus_withdraw')).status,403);assert.equal((await o.room()).project.studio.bonus.state,'posted','손님 거두기는 남지 않는다');
  // 손님 보관 기한(결제 확인한 프로젝트): 납품한 날(한국 날짜)부터 365일 — 시험이 따로 계산한 날과 같다(구현 검수 GB6).
  assert.equal(room.project.closeout.keepUntil,keepFrom(clientDeliveryIdentity(o.row()).deliveredAt));
  assert.equal(requestClock(f.app.store,o.row(),new Date().toISOString()),null,'결제 확인한 납품 프로젝트는 90일 시계에 들지 않는다');
  // 알림 하나(앱 안 · 기기), 메일 순간은 아니다.
  const live=(await o.call('/pulse/api/live')).data;
  assert.equal(live.notifications.filter(item=>item.type==='bonus_posted').length,1);assert.equal(live.notifications.find(item=>item.type==='bonus_posted').title,'보너스 꾸러미가 올라왔어요');
  assert.ok(!PULSE_MAIL_MOMENTS.includes('bonus_posted'));
  // 올린 꾸러미는 고칠 수 없고, 거두면 손님에게서 빠지고 알림도 빠진다.
  await o.act({action:'bonus_save',captions:['고친 캡션','둘','셋']},409);
  await o.act({action:'bonus_withdraw'});
  room=await o.room();assert.equal(room.project.studio.bonus,undefined);
  assert.equal((await o.call(bonus.thumbnails[0].url)).status,404);
  assert.equal((await o.call('/pulse/api/live')).data.notifications.filter(item=>item.type==='bonus_posted').length,0);
  // 판 번호가 빠진 옛 알림 기록도 서 있는 꾸러미가 없으면 빠진다(4회차 카본 C2).
  {const row=o.row();f.app.store.put('clientProjects',row.id,{...row,notificationEvents:row.notificationEvents.map(event=>{if(event.type!=='bonus_posted')return event;const {bonusRevision,...rest}=event;return rest;})});}
  assert.equal((await o.call('/pulse/api/live')).data.notifications.filter(item=>item.type==='bonus_posted').length,0,'판 번호 없는 옛 알림');
  // 거둔 뒤 고쳐 다시 올리면 새 알림 하나.
  await o.act({action:'bonus_save',captions:['고친 캡션','둘','셋']});await o.act({action:'bonus_post'});
  assert.equal((await o.call('/pulse/api/live')).data.notifications.filter(item=>item.type==='bonus_posted').length,1);
});

test('꾸러미: 떨어진 꾸러미 전용 파일은 정리되고, 납품 묶음이 바뀌면 올린 꾸러미가 손님에게 서지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});
  const swap=await o.file('새 썸네일.png');
  // 실제 저장 이름으로 보고, 지우기 전에 있었는지부터 확인한다(구현 검수 GB5 · CB2).
  const diskOf=value=>join(f.app.store.directory,'studio-media',o.row().studio.assets.find(asset=>asset.id===value).diskName);
  const dropped=diskOf(input.thumbnails[0]),kept=diskOf(input.thumbnails[1]);
  assert.ok((await stat(dropped)).isFile());
  await o.act({action:'bonus_save',thumbnails:[swap.id,input.thumbnails[1],input.thumbnails[2]]});
  const assets=o.row().studio.assets.map(asset=>asset.id);
  assert.ok(!assets.includes(input.thumbnails[0]),'떨어진 꾸러미 전용 파일은 기록에서 빠진다');
  await assert.rejects(stat(dropped),error=>error.code==='ENOENT','떨어진 파일은 디스크에서도 지운다');
  assert.ok((await stat(kept)).isFile(),'붙어 있는 파일은 남는다');
  await o.deliver();await o.act({action:'bonus_post'});
  const before=(await o.room()).project.studio.bonus;assert.equal(before.state,'posted');assert.equal((await o.call(before.reel.url)).status,200);
  // 다른 시안을 승인해 다시 납품하면 묶음 열쇠가 바뀐다 — 앞 묶음에 올린 꾸러미는 서지 않는다.
  await o.deliver({label:'고친 15초 본편'});
  const room=await o.room();assert.equal(room.project.studio.bonus,undefined);
  // 거두지 않은 채(posted · stale) 남아도 앞 묶음 꾸러미 파일은 예전 주소로 열리지 않는다(4회차 아스트라 GB2).
  for(const media of [before.reel,...before.thumbnails])assert.equal((await o.call(media.url)).status,404,media.fileName);
  assert.equal((await o.call('/pulse/api/live')).data.notifications.filter(item=>item.type==='bonus_posted').length,0);
  const staffBonus=(await o.refresh()).studio.bonus;assert.equal(staffBonus.state,'posted');assert.equal(staffBonus.stale,true);
});

test('꾸러미: 사진은 짧은 판 없이, 기업은 짧은 판을 비워도 올리고, 구성 없는 상품은 꾸러미가 없다',async t=>{
  const f=await fixture(t);
  const photo=await f.order({package:'photo',channels:['store']});
  const refused=await photo.upload('릴스.mp4',{bytes:mp4(),type:'video/mp4'});assert.equal(refused.status,415);
  const p=await filled(photo,{reel:false});await photo.act({action:'bonus_save',...p});await photo.deliver();await photo.act({action:'bonus_post'});
  const photoRoom=(await photo.room()).project.studio.bonus;assert.equal(photoRoom.plan.feed,true);assert.equal(photoRoom.reel,null);
  // 짧은 판을 넣은 초안을 저장한 뒤 구성을 사진으로 잠그면, 올려도 짧은 판은 손님에게 서지 않는다(카본 B2).
  const locked=await f.order();const l=await filled(locked);await locked.act({action:'bonus_save',...l});
  const lockedRow=locked.row();f.app.store.put('clientProjects',lockedRow.id,{...lockedRow,revision:lockedRow.revision+1,studio:{...lockedRow.studio,request:{...lockedRow.studio.request,answers:{...lockedRow.studio.request.answers,package:'photo'}}}});
  // 잠근 뒤 캡션만 고쳐 저장해도 숨은 짧은 판은 기록과 디스크에 그대로 남는다(2회차 아스트라 P1) — 빈 글자로 보내야 뗀다.
  const reelDisk=join(f.app.store.directory,'studio-media',locked.row().studio.assets.find(asset=>asset.id===l.reel).diskName);
  await locked.act({action:'bonus_save',captions:['고친 캡션 하나','고친 캡션 둘','고친 캡션 셋']});
  assert.equal(locked.row().studio.bonus.reel,l.reel);assert.ok(locked.row().studio.assets.some(asset=>asset.id===l.reel));assert.ok((await stat(reelDisk)).isFile());
  await locked.deliver();await locked.act({action:'bonus_post'});
  assert.equal(locked.row().studio.bonus.reel,'','올린 꾸러미에는 숨은 짧은 판을 싣지 않는다');
  // 올리면서 뗀 짧은 판은 그 자리에서 정리한다 — 올린 꾸러미는 저장이 막혀 있어 다른 때가 없다(3회차 Fable).
  assert.ok(!locked.row().studio.assets.some(asset=>asset.id===l.reel),'뗀 짧은 판의 기록을 뺀다');await assert.rejects(stat(reelDisk),error=>error.code==='ENOENT','뗀 짧은 판은 디스크에서도 지운다');
  // 거둘 때도 한 시간 넘게 붙지 않은 파일을 정리하고, 거둔 꾸러미가 붙들고 있는 파일은 남긴다.
  const stray=await locked.file('남은 그림.png'),strayDisk=join(f.app.store.directory,'studio-media',locked.row().studio.assets.find(asset=>asset.id===stray.id).diskName);
  f.advance(3601000);await locked.act({action:'bonus_withdraw'});
  assert.ok(!locked.row().studio.assets.some(asset=>asset.id===stray.id));await assert.rejects(stat(strayDisk),error=>error.code==='ENOENT');
  assert.ok(locked.row().studio.bonus.thumbnails.every(id=>locked.row().studio.assets.some(asset=>asset.id===id)),'거둔 꾸러미의 파일은 남긴다');
  await locked.act({action:'bonus_save',captions:l.captions});await locked.act({action:'bonus_post'});
  const lockedRoom=(await locked.room()).project.studio.bonus;assert.equal(lockedRoom.reel,null);assert.equal(lockedRoom.plan.feed,true);
  assert.equal((await locked.call('/pulse/api/studio/media/'+l.reel)).status,404,'뗀 짧은 판은 손님 미디어로도 열리지 않는다');
  const corp=await f.order({package:'corp'});
  const c=await filled(corp,{reel:false});await corp.act({action:'bonus_save',...c});await corp.deliver();await corp.act({action:'bonus_post'});
  assert.equal((await corp.room()).project.studio.bonus.plan.reel,'optional');
  // 의뢰서 없이 직원이 만든 옛 프로젝트: 꾸러미 칸이 없고, 꾸러미 전용 파일도 받지 않는다.
  const admin=f.app.store.all('users').find(user=>user.role==='admin');
  const old=f.app.clientProjects.save(admin,{title:'옛 프로젝트',customerName:'합성 고객'}).project;
  const oldStudio=(await f.staff('/api/client-projects/'+old.id+'/studio')).data.project;
  assert.equal(oldStudio.studio?.bonus,undefined);
  const oldUpload=await f.staff(`/api/client-projects/${old.id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':'a.png','X-Project-Revision':String(oldStudio.revision),'X-Studio-Purpose':'bonus'}});
  assert.equal(oldUpload.status,409,oldUpload.text);
});

test('3일 메일은 팔지 않는다: 후속편 · 재주문 없이 첫 반응, 받은 칸만 말하는 꾸러미 줄, 실습 주소',()=>{
  const sender={phone:'02-0000-0000',address:'서울시 합성구 시험로 1'};
  const plain=pulseMailCompose({id:'p',studio:{request:{answers:{name:'오미톡',package:'s15'}}}},'followup_3d','ko',null,sender).body;
  assert.doesNotMatch(plain,/후속편|재주문|모델 그대로|이어 만들/);assert.match(plain,/첫 반응/);assert.match(plain,/synk\.im\/shift\/ai-one-task/);
  assert.doesNotMatch(plain,/보너스 꾸러미|넣어 드린 캡션/,'꾸러미가 없는 방은 드린 적 없는 캡션을 말하지 않는다');
  // 지금 묶음에 올린 꾸러미: 짧은 판이 있으면 함께, 없으면(기업) 빼고 말한다.
  // 올린 꾸러미는 늘 썸네일 세 장을 채운 꼴이다(올리기 검사) — 실제로 받는 칸으로 만든다(4회차 아스트라 GB4).
  const THUMBS=['0f8b0c3e-2222-4222-8222-222222222222','0f8b0c3e-3333-4333-8333-333333333333','0f8b0c3e-4444-4444-8444-444444444444'];
  const at='2026-12-18T05:00:00.000Z',preview={id:'pv',kind:'preview',label:'시안',approvedAt:at,createdAt:at},final={id:'f1',kind:'final',label:'본편',url:'https://example.test/f',createdAt:at,approvedPreviewId:'pv'};
  const row=(reel,postedFor)=>({id:'p',versions:[preview,final],studio:{request:{answers:{name:'오미톡',package:'corp'}},bonus:{state:'posted',reel,thumbnails:THUMBS,captions:['a','b','c'],hashtags:'#a',revision:1,postedAt:at,postedFor}}});
  const key=(()=>{let k='';const probe=row('',null);return import('./client-closeout.mjs').then(m=>m.clientDeliveryIdentity(probe).deliveryKey);})();
  return key.then(deliveryKey=>{
    const withReel=pulseMailCompose(row('0f8b0c3e-1111-4111-8111-111111111111',deliveryKey),'followup_3d','ko',null,sender).body;
    assert.match(withReel,/보너스 꾸러미\(짧은 판, 캡션, 썸네일\)/);assert.match(withReel,/넣어 드린 캡션을 내 말투로/);
    const noReel=pulseMailCompose(row('',deliveryKey),'followup_3d','ko',null,sender).body;
    assert.match(noReel,/보너스 꾸러미\(캡션, 썸네일\)/);assert.doesNotMatch(noReel,/짧은 판/);
    for(const body of [plain,withReel,noReel])assert.doesNotMatch(body,/후속 편집팩|부담 없는 구성|재주문|안전결제|이어 만들고 싶으시면/,'14일 메일의 판매 문장이 섞이지 않는다(GC3)');
    const stale=pulseMailCompose(row('',`${'0'.repeat(64)}`),'followup_3d','ko',null,sender).body;
    assert.doesNotMatch(stale,/보너스 꾸러미/,'묶음이 바뀐 꾸러미는 말하지 않는다');
    const english=pulseMailCompose(row('',deliveryKey),'followup_3d','en',null,sender).body;
    assert.match(english,/bonus pack in your room too \(captions, thumbnails\)/);assert.match(english,/first reacted/);
  });
});

// 손님에게 약속하는 보관 날짜를 시험이 따로 계산한다: 납품한 때의 한국 날짜 + 365일.
const keepFrom=iso=>new Date(Date.parse(new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,10)+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);

test('꾸러미 파일 상한과 정리(구현 검수 CB3 · GB1 · GB2 · GB3 · GB8): 12개까지, 한 시간 지난 떨어진 파일은 세지 않고 다음 저장이 지우며 다시 붙이지 못한다, 앞 판 요청은 409',async t=>{
  const f=await fixture(t),o=await f.order();f.freeze();
  const orphan=await o.file('안 붙인 그림.png');
  const orphanDisk=join(f.app.store.directory,'studio-media',o.row().studio.assets.find(asset=>asset.id===orphan.id).diskName);
  assert.ok((await stat(orphanDisk)).isFile());
  // 한 시간 안: 11개를 더 올리면 12개이고 13번째는 409. 안내는 한 시간 뒤의 저장이 정리한다고 말한다.
  const fresh=[];for(let i=0;i<11;i+=1)fresh.push((await o.file(`그림 ${i}.png`)).id);
  const over=await o.upload('넘침.png');assert.equal(over.status,409,over.text);assert.match(over.data.error,/한 시간이 지난 뒤 꾸러미를 저장하면 정리돼요/);
  // 한 시간 안의 저장은 붙지 않은 파일을 지우지 않는다(다른 직원이 올리는 중일 수 있다).
  await o.act({action:'bonus_save',thumbnails:fresh.slice(0,3)});
  assert.ok(o.row().studio.assets.some(asset=>asset.id===orphan.id));
  // 한 시간의 경계는 상수를 따라가지 않고 시험이 따로 정한다(2회차 아스트라): 올린 뒤 59분 50초에는 남고 상한도 그대로다.
  assert.equal(BONUS_LIMITS.graceMs,3600000);
  f.advance(3590000);
  await o.act({action:'bonus_save',captions:['하나']});
  assert.ok(o.row().studio.assets.some(asset=>asset.id===orphan.id),'59분 50초에는 지우지 않는다');
  assert.equal((await o.upload('아직 넘침.png')).status,409,'59분 50초에는 상한에서 빠지지 않는다');
  assert.equal((await o.refresh()).studio.bonus.used,12,'직원 보기의 사용 수도 같다');
  f.advance(10000);
  // 올린 지 정확히 한 시간이 되면(경계 3,600,000ms — 4회차 아스트라 GB5) 붙지 않은 파일은 상한에서 빠진다 — 그 파일을 다시 붙이면 상한을 넘겨 남으니 막는다.
  const newer=await o.file('새로 올린 그림.png');
  // 직원 보기의 사용 수는 올리기 검사와 같은 셈이다 — 붙은 셋과 방금 올린 하나(2회차 아스트라).
  assert.equal((await o.refresh()).studio.bonus.used,4);
  assert.match((await o.act({action:'bonus_save',thumbnails:[orphan.id]},409)).data.error,/다시 올려 주세요/);
  // 다음 저장이 한 시간 지난 떨어진 파일을 지우고, 붙은 파일과 방금 올린 파일은 남긴다.
  await o.act({action:'bonus_save',captions:['하나','둘','셋']});
  const ids=new Set(o.row().studio.assets.map(asset=>asset.id));
  assert.ok(!ids.has(orphan.id));for(const value of fresh.slice(3))assert.ok(!ids.has(value),value);
  for(const value of [...fresh.slice(0,3),newer.id])assert.ok(ids.has(value),value);
  await assert.rejects(stat(orphanDisk),error=>error.code==='ENOENT');
  // 앞 판(revision)으로 보낸 저장은 409이고 내용은 그대로다(올리기 · 거두기의 앞 판은 아래 따로 본다).
  const old=(await o.refresh()).revision;
  await o.act({action:'bonus_save',captions:['새 하나','새 둘','새 셋']});
  const stale=await f.staff('/api/client-projects/'+o.id+'/studio',{body:{revision:old,action:'bonus_save',captions:['옛 캡션']}});assert.equal(stale.status,409,stale.text);
  assert.deepEqual(o.row().studio.bonus.captions,['새 하나','새 둘','새 셋']);assert.equal(o.row().studio.bonus.state,'draft');
  // 동작 이름은 글자만 받는다(배열을 거두기로 읽지 않는다).
  const odd=await f.staff('/api/client-projects/'+o.id+'/studio',{body:{revision:(await o.refresh()).revision,action:['bonus_withdraw']}});assert.equal(odd.status,400,odd.text);
});

test('꾸러미 파일은 꾸러미 칸에만(구현 검수 GC1): 참고 자료 · 기획 카드에 붙이지 못하고, 다른 길로 걸려도 손님에게 원본 이름을 내리지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);
  await o.act({action:'save_reference',label:'참고',assetId:input.thumbnails[0],preference:'like',reason:''},404);
  await o.act({action:'save_concept',title:'콘셉트',description:'',assetId:input.thumbnails[0],visibility:'internal'},404);
  // 손으로 넣은 기록이 꾸러미 파일을 손님 참고 자료로 가리키더라도(위 막기로 이제 생기지 않는다), 손님 제작 보기의 파일 이름은 형식만 남는다.
  const row=o.row();
  f.app.store.put('clientProjects',row.id,{...row,revision:row.revision+1,studio:{...row.studio,references:[...row.studio.references,{id:crypto.randomUUID(),label:'옛 참고',url:null,assetId:input.thumbnails[0],preference:'like',reason:'',author:'staff',authorName:'담당',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}]}});
  const room=await o.room(),text=JSON.stringify(room.project.studio);
  assert.doesNotMatch(text,/직원 썸네일 원본/);
  assert.ok(room.project.studio.references.some(item=>item.media?.fileName==='bonus.png'),JSON.stringify(room.project.studio.references));
  // 다른 칸이 가리키는 꾸러미 파일은 떼어 저장해도, 한 시간이 지나 다시 저장해도 기록과 디스크에 남는다 — 정리의 유일한 안전장치(3회차 Fable).
  const kept=input.thumbnails[0],keptDisk=join(f.app.store.directory,'studio-media',o.row().studio.assets.find(asset=>asset.id===kept).diskName);
  await o.act({action:'bonus_save',thumbnails:[kept]});await o.act({action:'bonus_save',thumbnails:input.thumbnails.slice(1)});
  f.advance(3601000);await o.act({action:'bonus_save',captions:input.captions});
  assert.ok(o.row().studio.assets.some(asset=>asset.id===kept),'다른 칸이 가리키는 파일의 기록은 남긴다');assert.ok((await stat(keptDisk)).isFile(),'디스크 파일도 남긴다');
});

test('꾸러미 올리기 · 거두기의 앞 판 요청(2회차 아스트라): 올릴 수 있는 초안과 거둘 수 있는 꾸러미에서 앞 판만 409, 지금 판은 된다',async t=>{
  const f=await fixture(t),o=await f.order();
  const input=await filled(o);await o.act({action:'bonus_save',...input});await o.deliver();
  const send=(revision,action)=>f.staff('/api/client-projects/'+o.id+'/studio',{body:{revision,action}});
  // 올릴 수 있는 완성 초안: 그사이 다른 저장으로 판이 오르면 앞 판의 올리기는 409이고 초안 그대로다.
  const draftOld=(await o.refresh()).revision;await o.act({action:'bonus_save',captions:input.captions});
  const postOld=await send(draftOld,'bonus_post');assert.equal(postOld.status,409,postOld.text);assert.equal(o.row().studio.bonus.state,'draft');
  const posted=await send((await o.refresh()).revision,'bonus_post');assert.equal(posted.status,200,posted.text);assert.equal(o.row().studio.bonus.state,'posted');
  // 거둘 수 있는 꾸러미: 손님이 문의를 남겨 판이 오르면 앞 판의 거두기는 409이고 올린 그대로다.
  const postedOld=(await o.refresh()).revision,room=await o.room();
  const asked=await o.call('/pulse/api/action',{body:{action:'support',revision:room.project.revision,text:'캡션을 그대로 써도 되나요?'},csrf:room.csrf});assert.equal(asked.status,200,asked.text);
  const withdrawOld=await send(postedOld,'bonus_withdraw');assert.equal(withdrawOld.status,409,withdrawOld.text);assert.equal(o.row().studio.bonus.state,'posted');
  const withdrawn=await send((await o.refresh()).revision,'bonus_withdraw');assert.equal(withdrawn.status,200,withdrawn.text);assert.equal(o.row().studio.bonus.state,'withdrawn');
});
// 손님에게 서는 꾸러미의 조건은 한곳(liveBonus)이고 파일 공개(postedBonusAssetIds)도 그 조건을 따른다(4회차 아스트라 GC1 · Fable CC1).
test('꾸러미가 서는 조건은 한곳: 꾸러미 없는 상품 · 읽을 수 없는 올린 때 · 다른 묶음이면 꾸러미도 파일도 서지 않는다',()=>{
  const at='2026-12-18T05:00:00.000Z',preview={id:'pv',kind:'preview',label:'시안',approvedAt:at,createdAt:at},final={id:'f1',kind:'final',label:'본편',url:'https://example.test/f',createdAt:at,approvedPreviewId:'pv'};
  const ids=['0f8b0c3e-1111-4111-8111-111111111111','0f8b0c3e-2222-4222-8222-222222222222','0f8b0c3e-3333-4333-8333-333333333333','0f8b0c3e-4444-4444-8444-444444444444'];
  const row=(pkg,bonus={})=>({id:'p',versions:[preview,final],studio:{request:{answers:{name:'오미톡',package:pkg}},bonus:{state:'posted',reel:ids[0],thumbnails:ids.slice(1),captions:['a','b','c'],hashtags:'#a',revision:1,postedAt:at,...bonus}}});
  const key=clientDeliveryIdentity(row('s15')).deliveryKey,ok=row('s15',{postedFor:key});
  assert.ok(liveBonus(ok.studio,ok));assert.deepEqual(postedBonusAssetIds(ok.studio,ok),ids);
  for(const [why,r] of [['꾸러미 없는 상품',row('none',{postedFor:key})],['숫자 올린 때',row('s15',{postedFor:key,postedAt:12345})],['글자 올린 때',row('s15',{postedFor:key,postedAt:'때 아님'})],['다른 묶음',row('s15',{postedFor:'x'})]]){
    assert.equal(liveBonus(r.studio,r),null,why);assert.deepEqual(postedBonusAssetIds(r.studio,r),[],why);
  }
});
