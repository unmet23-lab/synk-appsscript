import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {MAKE_STEPS,customerRoomFacts} from './pulse-room-facts.mjs';
import {progressFacts} from './pulse-auto-reply.mjs';

// 제작 과정 공유(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/제작과정_공유_설계_20261218.md 10절)를 실제 회사 서버 길로:
// 세부 단계 바꾸기(make_step)의 권한 · 상태 · 순서 확인, 모르는 값은 첫 칸으로 보기, 앞으로 넘어갈 때만 손님 알림(칸마다 마지막 것만, 되돌린 뒤 앞 칸은 숨김),
// 자동 안내 사실은 제작 중에만, 작업 소식의 세부 단계 표시, 소식 클립(MP4 · WebM · 20MB · 프로젝트당 12개 · 소식 전용만 붙임 · 이름 숨김 · 거두면 404).
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const mp4=Buffer.concat([Buffer.from([0,0,0,0x18]),Buffer.from('ftypmp42'),Buffer.alloc(12)]);
const webm=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.from([0x9f,0x42,0x86,0x81,0x01]),Buffer.from('webm'),Buffer.alloc(16)]);
const ANSWERS={name:'합성 제작 단계 시험',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 캔에 맛이 다섯 번 바뀐다',action:'buy',screenText:'다섯 가지 맛, 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-make-steps-'));let offset=0;
  let frozen=null;const clock=()=>frozen??new Date(Date.now()+offset).toISOString();
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3,clock};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const admin=app.store.createUser({name:'관리자 비공개이름',email:'founder@pulse-synthetic.test',role:'admin'});
  const token=app.store.mint('session',admin.id,{csrfToken:'staff-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{const raw=await response.text();let data=null;try{data=JSON.parse(raw);}catch{}return {status:response.status,data,raw,headers:response.headers};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const staff=async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body)),...(raw instanceof ReadableStream?{duplex:'half'}:{})}));
  // 의뢰 하나: 접수 → 확인. make:true면 장면 이미지 승인(request.approvedAt)까지 둔 것으로 기록을 옮겨 제작 중으로 만든다.
  async function order({make=true,answers={}}={}){
    jar.clear();
    const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
    const sent=await call('/pulse/api/request/submit',{body:{answers:{...ANSWERS,...answers}},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
    const id=sent.data.projectId;let row=null;
    const refresh=async()=>{row=(await staff('/api/client-projects/'+id+'/studio')).data.project;return row;};
    const act=async(body,expected=200)=>{await refresh();const result=await staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,expected,JSON.stringify(result.data));if(expected===200)row=result.data.project;return result;};
    const patch=edit=>{const stored=app.store.get('clientProjects',id);app.store.put('clientProjects',id,{...stored,revision:stored.revision+1,studio:{...stored.studio,request:edit(stored.studio.request)}});};
    await act({action:'request_confirm'});
    if(make){patch(request=>({...request,approvedAt:clock()}));await refresh();}
    const room=async()=>(await call('/pulse/api/project')).data;
    const customerCall=async body=>{const state=await room();return call('/pulse/api/studio',{body:{revision:state.project.revision,...body},csrf:state.csrf});};
    const upload=async(name,{bytes=png,type='image/png',purpose='progress'}={})=>{await refresh();return staff(`/api/client-projects/${id}/studio/media`,{raw:bytes,headers:{'Content-Type':type,'X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision),...(purpose!==null?{'X-Studio-Purpose':purpose}:{})}});};
    const asset=async(name,options={})=>{const result=await upload(name,options);assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset.id;};
    // 단계 바꾸기는 본 때(since)를 늘 보낸다 — 도우미는 지금 기록의 때를 싣는다(다른 분의 변경을 흉내 낼 때는 act로 직접 보낸다).
    const step=async(to,from,expected=200)=>{await refresh();return act({action:'make_step',step:to,from,since:row.studio.request.make?.at||''},expected);};
    return {id,get row(){return row;},refresh,act,patch,room,customerCall,upload,asset,step,
      make:()=>row.studio.request.make,progress:()=>row.studio.request.progress,
      media:(assetId,query='')=>call('/pulse/api/studio/media/'+assetId+query),live:async()=>(await call('/pulse/api/live')).data};
  }
  return {app,call,staff,order,advance:ms=>{offset+=ms;},freeze:value=>{frozen=value;}};
}

test('세부 단계 · 바꾸기는 직원만, 제작 중에만, 지금 칸(from)을 맞춰야 하고 같은 칸 · 모르는 칸은 막는다',async t=>{
  const f=await fixture(t);
  const early=await f.order({make:false});
  assert.equal(early.row.studio.request.makeSteps,true,'직원 보기의 서버 능력 표시');
  const before=await early.step('cuts','sound',409);assert.match(before.data.error,/제작 중인 프로젝트에서만/);
  const o=await f.order();
  assert.equal(o.make(),undefined,'처음에는 기록이 없다(손님 화면은 첫 칸으로 본다)');
  assert.equal((await o.customerCall({action:'make_step',step:'cuts',from:'sound'})).status,403,'손님은 못 바꾼다');
  await o.step('nope','sound',400);
  await o.step('cuts','',409);
  const stale=await o.step('cuts','check',409);assert.match(stale.data.error,/다른 분이 그사이/);
  const same=await o.step('sound','sound',409);assert.match(same.data.error,/지금 단계예요/);
  await o.act({action:'make_step',step:'cuts',from:'sound',since:'',extra:1},400);
  const bare=await o.act({action:'make_step',step:'cuts',from:'sound'},400);assert.match(bare.data.error,/새로 불러온 뒤/,'since가 없으면 막는다');
  // 앞으로 둘, 건너뛰기, 되돌리기: 기록에는 지금 칸과 걸어온 자국(어디서 어디로)이 남는다.
  await o.step('cuts','sound');
  assert.equal(o.make().step,'cuts');assert.ok(Date.parse(o.make().at));
  await o.step('words','cuts');
  await o.step('check','words');
  assert.deepEqual(o.make().trail.map(item=>[item.from,item.step]),[['sound','cuts'],['cuts','words'],['words','check']]);
  assert.ok(Object.keys(o.make()).every(key=>['at','back','step','trail'].includes(key)),'기록에는 지금 칸 · 때 · 자국 · 되돌린 때만');
  for(const [id,when] of Object.entries(o.make().back||{}))assert.ok(['sound','cuts','words','check','polish','final'].includes(id)&&Number.isFinite(Date.parse(when)),'되돌린 때는 칸 id와 때뿐');
  for(const item of o.make().trail)assert.deepEqual(Object.keys(item).sort(),['at','from','step'],'자국 줄에는 누가 바꿨는지 싣지 않는다');
  // 손님 보기에도 같은 기록이 간다(띠가 그린다).
  const room=await o.room();
  assert.equal(room.project.studio.request.make.step,'check');
  assert.equal(room.project.studio.request.makeSteps,undefined,'능력 표시는 직원 보기에만');
  assert.doesNotMatch(JSON.stringify(room.project.studio.request.make),/관리자 비공개이름|founder@/,'손님 보기의 단계 기록에 직원 이름이 없다');
  // 모르는 값이 저장돼 있으면(옛 판 · 손으로 고친 기록) 첫 칸으로 보고, from도 첫 칸이어야 한다.
  o.patch(request=>({...request,make:{step:'bogus',at:'2026-12-18T00:00:00.000Z',trail:[{step:'bogus',from:'x',at:'nope'}]}}));
  await o.step('cuts','bogus',409);
  await o.step('cuts','sound');
  assert.deepEqual(o.make().trail.map(item=>[item.from,item.step]),[['sound','cuts']],'모르는 칸 · 망가진 자국은 버린다');
  o.patch(request=>({...request,make:{...request.make,trail:[...request.make.trail,{step:'cuts',from:'bogus',at:'2026-12-18T00:00:00.000Z'},{step:'cuts',from:'sound',at:'2026-12-18T00:00:01.000Z',by:'내부 기록'}]}}));
  // 다음 단계 변경 전에도 손님 · 직원 보기는 아는 칸만 내린다(구현 검수 1218h GC1).
  {const seen=(await o.room()).project.studio.request.make;assert.doesNotMatch(JSON.stringify(seen),/내부 기록|bogus/,'손님 보기에 덧붙은 칸 · 모르는 칸이 없다');
   for(const item of seen.trail)assert.deepEqual(Object.keys(item).sort(),['at','from','step']);
   assert.doesNotMatch(JSON.stringify((await o.refresh()).studio.request.make),/내부 기록/,'직원 보기도 같다');}
  await o.step('words','cuts');await o.step('cuts','words');
  for(const item of o.make().trail)assert.deepEqual(Object.keys(item).sort(),['at','from','step'],'옛 자국의 덧붙은 칸도 버린다');
  assert.ok(!o.make().trail.some(item=>item.from==='bogus'),'모르는 from의 자국은 버린다');
  o.patch(request=>({...request,make:{...request.make,trail:[...request.make.trail,{step:'words',from:'words',at:'2026-12-18T00:00:02.000Z'}]}}));
  await o.step('words','cuts');await o.step('cuts','words');
  assert.ok(!o.make().trail.some(item=>item.from===item.step),'제자리 자국은 버린다');
  // since(고를 때 본 기록의 때): 다른 분이 넘겼다가 같은 칸으로 돌아온 뒤의 되돌리기는 칸이 같아도 막는다(설계 검수 GA1).
  const mine=o.make().at;
  await o.step('words','cuts');await o.step('cuts','words');
  assert.equal(o.make().step,'cuts');
  const aba=await o.act({action:'make_step',step:'sound',from:'cuts',since:mine},409);assert.match(aba.data.error,/다른 분이 그사이/);
  // 시계가 멈춰 같은 밀리초에 두 번 바뀌어도 바꾼 때는 앞 기록보다 뒤다 — since가 앞뒤를 가른다(구현 검수 2회차 카본 C2).
  f.freeze(o.make().at);const frozenMine=o.make().at;
  await o.step('words','cuts');await o.step('cuts','words');
  const times=o.make().trail.slice(-3).map(item=>Date.parse(item.at));
  assert.ok(times[1]>times[0]&&times[2]>times[1],'멈춘 시계에서도 기록의 때가 늘 뒤로 간다');
  const aba2=await o.act({action:'make_step',step:'sound',from:'cuts',since:frozenMine},409);assert.match(aba2.data.error,/다른 분이 그사이/);
  f.freeze(null);
  assert.equal(o.make().step,'cuts','남의 마지막 선택이 남는다');
  await o.act({action:'make_step',step:'sound',from:'cuts',since:o.make().at});
  assert.equal(o.make().step,'sound','본 때가 맞으면 바뀐다');
  // 사진 상품은 칸 넷(영상의 대사와 자막은 없다).
  const photo=await f.order({answers:{package:'photo'}});
  await photo.act({action:'make_step',step:'check',from:'shots',since:'2026-01-01T00:00:00.000Z'},409);
  await photo.act({action:'make_step',step:'check',from:'shots',since:''});
  await photo.act({action:'make_step',step:'shots',from:'check',since:photo.make().at});
  assert.equal(photo.make().step,'shots','기록이 없을 때 본 때는 빈 글');
  await photo.step('words','shots',400);
  await photo.step('check','shots');
  assert.equal(photo.make().step,'check');
});

test('세부 단계 · 앞으로 넘어갈 때만 손님 알림, 칸마다 마지막 하나만 보이고 되돌린 뒤 앞 칸 알림은 숨는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const notes=async()=>(await o.live()).notifications.filter(item=>item.type==='make_step');
  const events=()=>(f.app.store.get('clientProjects',o.id).notificationEvents||[]).filter(item=>item.type==='make_step');
  await o.step('cuts','sound');
  let list=await notes();
  assert.equal(list.length,1);assert.equal(list[0].makeStep,'cuts');assert.equal(list[0].title,'제작이 다음 단계로 넘어갔어요');
  const cutsId=list[0].id;
  await o.step('check','cuts');
  list=await notes();
  assert.deepEqual(list.map(item=>item.makeStep).sort(),['check','cuts']);
  const checkId=list.find(item=>item.makeStep==='check').id;
  assert.equal(events().length,2);
  // 되돌리기는 알리지 않는다(새 사건이 없다 — 기기 알림이 다시 나가지 않는다). 지금 칸보다 앞(뒤 칸)의 알림은 숨는다.
  await o.step('cuts','check');
  list=await notes();
  assert.deepEqual(list.map(item=>item.makeStep),['cuts'],'되돌린 뒤에는 지금 칸까지의 알림만');
  assert.equal(list[0].id,cutsId,'되돌린 뒤의 컷 알림은 처음 그 알림');
  assert.equal(events().length,2,'되돌리기는 알림 사건을 만들지 않는다');
  // 다시 앞으로: 새 사건이 생기고, 같은 칸의 알림은 마지막 하나만.
  await o.step('check','cuts');
  list=await notes();
  assert.deepEqual(list.map(item=>item.makeStep).sort(),['check','cuts']);
  assert.equal(list.filter(item=>item.makeStep==='check').length,1,'같은 칸은 마지막 알림 하나');
  assert.equal(events().length,3);
  assert.notEqual(list.find(item=>item.makeStep==='check').id,checkId,'다시 넘어간 내부 검수는 새 알림');
  // 되돌린 뒤 목록에서 더 먼 칸으로 바로 건너뛰면, 그사이 거치지 않은 칸의 옛 알림은 다시 나오지 않는다(설계 검수 GA6).
  const g=await f.order(),gNotes=async()=>(await g.live()).notifications.filter(item=>item.type==='make_step').map(item=>item.makeStep).sort();
  await g.step('cuts','sound');
  await g.step('sound','cuts');
  assert.deepEqual(await gNotes(),[]);
  await g.step('check','sound');
  assert.deepEqual(await gNotes(),['check'],'되돌려 취소한 컷 만들기 알림은 숨은 채로');
  await g.step('cuts','check');await g.step('words','cuts');
  assert.deepEqual(await gNotes(),['words'],'되돌린 칸 다음의 새 알림만');
  // 알림을 낸 줄이 자국 40줄 밖으로 밀려도, 그 뒤의 되돌림이 남아 있으면 숨은 채로(구현 검수 2회차 B4).
  const h=await f.order(),hNotes=async()=>(await h.live()).notifications.filter(item=>item.type==='make_step').map(item=>item.makeStep).sort();
  await h.step('cuts','sound');await h.step('sound','cuts');await h.step('check','sound');
  for(let i=0;i<19;i++){await h.step('words','check');await h.step('check','words');}
  assert.equal(h.make().trail.length,40);assert.ok(!h.make().trail.some(item=>item.step==='cuts'),'첫 컷 만들기 줄은 밀려났다');
  assert.ok(!(await hNotes()).includes('cuts'),'밀려난 줄의 취소된 알림이 다시 나오지 않는다');
  // 한 번 더 되돌려 첫 되돌림(cuts → sound) 줄까지 밀려나도, 칸마다 남긴 되돌린 때(back)로 취소를 가린다(구현 검수 3회차 GA2).
  await h.step('words','check');
  assert.ok(!h.make().trail.some(item=>item.step==='sound'),'첫 되돌림 줄도 밀려났다');
  assert.ok(Date.parse(h.make().back?.cuts)>0,'칸마다 되돌린 때가 남는다');
  assert.ok(!(await hNotes()).includes('cuts'),'첫 되돌림 줄이 밀려나도 취소된 알림은 숨은 채로');
});

test('세부 단계 · 자동 안내 사실은 제작 중에만 지금 칸을 싣는다(모르는 값은 첫 칸)',()=>{
  const project=(request,extra={})=>({stage:'active',versions:[],studio:{request:{status:'confirmed',answers:{package:'s15'},rounds:[],...request}},...extra});
  assert.equal(customerRoomFacts(project({})).makeStep,null,'제작 전');
  const first=customerRoomFacts(project({approvedAt:'2026-12-18T01:00:00.000Z'})).makeStep;
  assert.deepEqual(first,{id:'sound',name:MAKE_STEPS.film[0].name,text:MAKE_STEPS.film[0].text,order:1,count:6});
  assert.equal(customerRoomFacts(project({approvedAt:'2026-12-18T01:00:00.000Z',make:{step:'bogus'}})).makeStep.id,'sound');
  assert.deepEqual(customerRoomFacts(project({approvedAt:'2026-12-18T01:00:00.000Z',make:{step:'polish'}})).makeStep.order,5);
  assert.equal(customerRoomFacts(project({approvedAt:'2026-12-18T01:00:00.000Z',make:{step:'polish'}},{versions:[{id:'v1',kind:'preview',createdAt:'2026-12-18T02:00:00.000Z'}]})).makeStep,null,'시안이 오면 제작 중이 아니다');
  const photo=customerRoomFacts(project({answers:{package:'photo'},approvedAt:'2026-12-18T01:00:00.000Z',make:{step:'final'}})).makeStep;
  assert.equal(photo.count,4);assert.equal(photo.order,4);
});

test('작업 소식 · 세부 단계는 제작 소식에만, 손님 보기에는 아는 칸만 싣는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const save=(body,expected=200)=>o.act({action:'progress_save',...body},expected);
  const bad=await save({text:'단계 없이',step:'cuts'},400);assert.match(bad.data.error,/제작 소식에만/);
  await save({text:'확인 단계',stage:'check',step:'cuts'},400);
  await save({text:'모르는 칸',stage:'make',step:'nope'},400);
  await save({text:'사진 칸',stage:'make',step:'shots'},400,'영상 상품에 사진 칸은 없다');
  await save({text:'컷 소식',stage:'make',step:'cuts'});
  const [item]=o.progress();assert.equal(item.step,'cuts');
  await o.act({action:'progress_post',id:item.id});
  let shown=(await o.room()).project.studio.request.progress;
  assert.equal(shown[0].step,'cuts');
  // 세부 단계 없이 고친 초안은 칸이 빠진다.
  await save({text:'두 번째',stage:'make',step:'check'});
  const second=o.progress().at(-1).id;
  await save({id:second,text:'두 번째 고침',stage:'make'});
  assert.equal(o.progress().at(-1).step,undefined);
  // 저장된 칸이 망가졌으면 손님 보기에서 뺀다.
  const stored=f.app.store.get('clientProjects',o.id);
  f.app.store.put('clientProjects',o.id,{...stored,revision:stored.revision+1,studio:{...stored.studio,progress:stored.studio.progress.map(entry=>entry.id===item.id?{...entry,step:'bogus'}:entry)}});
  shown=(await o.room()).project.studio.request.progress;
  assert.equal(shown[0].step,undefined);
});

test('합친 공개 규칙 · 소식으로만 열린 직원 그림은 손님 참고자료로 붙잡지 못하고, 보낸 판 꾸러미 그림은 소식을 거둬도 열린다',async t=>{
  // 구현 검수 1218h GC2: 새 바탕(1차안 꾸러미)과 합치며 손으로 푼 visibleAssetIds — news 칸은 올린 소식만 가르고, 보낸 판 꾸러미는 news와 상관없이 연다.
  const f=await fixture(t),o=await f.order();
  const newsPic=await o.asset('소식만-그림.png',{purpose:null}),kitPic=await o.asset('꾸러미-그림.png',{purpose:null});
  await o.act({action:'progress_save',text:'두 그림',stage:'make',step:'cuts',assets:[newsPic,kitPic]});
  const news=o.progress().at(-1).id;await o.act({action:'progress_post',id:news});
  assert.equal((await o.media(newsPic)).status,200,'올린 소식의 그림은 열린다');
  const held=await o.customerCall({action:'save_reference',label:'소식 그림',preference:'like',assetId:newsPic});
  assert.equal(held.status,409,JSON.stringify(held.data));
  o.patch(request=>({...request,rounds:[...(request.rounds||[]),{round:1,kind:'film',at:new Date().toISOString(),look:[{assetId:kitPic}]}]}));
  const kept=await o.customerCall({action:'save_reference',label:'룩 보드 그림',preference:'like',assetId:kitPic});
  assert.equal(kept.status,200,JSON.stringify(kept.data));
  await o.act({action:'progress_withdraw',id:news});
  assert.equal((await o.media(newsPic)).status,404,'소식으로만 열린 그림은 거두면 닫힌다');
  assert.equal((await o.media(kitPic)).status,200,'보낸 판 꾸러미 그림은 소식을 거둬도 열린다');
});

test('작업 소식 클립 · MP4 · WebM만, 20MB까지, 프로젝트당 12개, 소식 전용만 붙이고 이름을 숨기며 거두면 손님에게 404',async t=>{
  const f=await fixture(t),o=await f.order();
  const voice=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WAVE'),Buffer.alloc(32)]);
  const audio=await o.upload('voice.wav',{bytes:voice,type:'audio/wav'});assert.equal(audio.status,415);assert.match(audio.data.error,/MP4 · WebM/);
  const big=await o.upload('big.mp4',{bytes:Buffer.concat([mp4,Buffer.alloc(20*1024*1024)]),type:'video/mp4'});
  assert.equal(big.status,413);assert.match(big.data.error,/20MB/);
  const clip=await o.asset('비공개-클립이름.mp4',{bytes:mp4,type:'video/mp4'});
  // 소식 전용이 아닌 영상(일반 올리기)은 소식에 붙지 않는다.
  const plain=await o.asset('일반영상.mp4',{bytes:mp4,type:'video/mp4',purpose:null});
  await o.act({action:'progress_save',text:'일반 영상',stage:'make',step:'cuts',assets:[plain]},404);
  await o.act({action:'progress_save',text:'컷 클립',stage:'make',step:'cuts',assets:[clip]});
  const news=o.progress().at(-1).id;
  assert.equal((await o.media(clip)).status,404,'초안 클립은 손님에게 404');
  await o.act({action:'progress_post',id:news});
  const room=await o.room(),shown=room.project.studio.assets.find(asset=>asset.id===clip);
  assert.ok(shown);assert.equal(shown.fileName,'progress.mp4');assert.equal(shown.mimeType,'video/mp4');
  assert.doesNotMatch((await f.call('/pulse/api/project')).raw,/비공개-클립이름/);
  assert.equal((await o.media(clip)).status,200);
  await o.act({action:'progress_withdraw',id:news});
  assert.equal((await o.media(clip)).status,404,'거두면 손님에게 404');
  assert.ok(!f.app.store.get('clientProjects',o.id).studio.assets.some(asset=>asset.id===clip),'거둔 소식의 클립은 자산 기록에서도 빠진다(Fable CA8)');
  // 같은 클립을 올린 소식과 다른 초안에 함께 붙였다가 올린 소식을 거두면, 파일은 초안 몫으로 남아도 손님 접근은 닫힌다(설계 검수 GA10).
  const shared=await o.asset('함께-클립.mp4',{bytes:mp4,type:'video/mp4'});
  await o.act({action:'progress_save',text:'공개할 소식',stage:'make',step:'cuts',assets:[shared]});
  const sharedNews=o.progress().at(-1).id;
  await o.act({action:'progress_post',id:sharedNews});
  await o.act({action:'progress_save',text:'같은 클립을 붙인 초안',stage:'make',step:'check',assets:[shared]});
  assert.equal((await o.media(shared)).status,200);
  await o.act({action:'progress_withdraw',id:sharedNews});
  assert.equal((await o.media(shared)).status,404,'거두면 초안이 같은 파일을 붙들고 있어도 손님에게 404');
  assert.ok(f.app.store.get('clientProjects',o.id).studio.assets.some(asset=>asset.id===shared),'초안이 붙든 파일은 남는다');
  assert.equal((await f.staff(`/api/client-projects/${o.id}/studio/media/${shared}`)).status,200,'직원은 초안 클립을 그대로 본다');
  // 클립은 프로젝트당 12개(지운 클립은 세지 않는다 — 초안이 붙든 위의 클립 하나는 센다).
  for(let i=0;i<11;i++)await o.asset(`c${i}.mp4`,{bytes:mp4,type:'video/mp4'});
  const over=await o.upload('c12.mp4',{bytes:mp4,type:'video/mp4'});assert.equal(over.status,409);assert.match(over.data.error,/12개/);
  assert.equal((await o.upload('p.png')).status,201,'그림은 클립 상한과 상관없다');
});

test('작업 소식 클립 · WebM도 같은 길, 손님은 소식 자료를 참고자료로 붙잡지 못하고, 붙일 때도 12개를 넘지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  // WebM: 이름은 progress.webm으로 가리고 형식은 그대로(구현 검수 B7).
  const film=await o.asset('비공개-웹엠.webm',{bytes:webm,type:'video/webm'});
  await o.act({action:'progress_save',text:'웹엠 클립',stage:'make',step:'cuts',assets:[film]});
  const news=o.progress().at(-1).id;
  assert.equal((await o.media(film)).status,404,'초안 WebM은 손님에게 404');
  await o.act({action:'progress_post',id:news});
  const shown=(await o.room()).project.studio.assets.find(asset=>asset.id===film);
  assert.equal(shown?.fileName,'progress.webm');assert.equal(shown?.mimeType,'video/webm');
  const opened=await o.media(film);assert.equal(opened.status,200);
  assert.equal(opened.headers.get('content-disposition'),'inline','미디어 응답 머리에 원래 파일 이름이 없다');
  // 앱 안 브라우저의 「파일 받기」(?download=1, 12-23)는 첨부로 내려오고, 거기에도 손님에게 보이는 이름만 실린다.
  const saved1=await o.media(film,'?download=1');assert.equal(saved1.status,200);
  assert.equal(saved1.headers.get('content-disposition'),`attachment; filename="synk-pulse-${film.replace(/-/g,'').slice(0,8)}.webm"; filename*=UTF-8''progress.webm`);
  for(const query of ['?download=0','?v=1'])assert.equal((await o.media(film,query)).headers.get('content-disposition'),'inline',query);
  // 손님이 소식 클립을 참고자료로 저장하려 하면 막는다(구현 검수 B2 · B3).
  const staffRef=await o.act({action:'save_reference',label:'직원 참고',preference:'neutral',assetId:film},409);assert.match(staffRef.data.error,/소식 전용 파일은 참고자료로/);
  const saved=await o.customerCall({action:'save_reference',label:'참고',preference:'neutral',assetId:film});
  assert.equal(saved.status,409,JSON.stringify(saved.data));assert.match(saved.data.error,/참고자료로 저장할 수 없어요/);
  // 이 판 전에 저장된 손님 참고자료가 있어도 공개 근거가 되지 않는다 — 소식을 거두면 손님에게 404, 이름도 내리지 않는다.
  const stored=f.app.store.get('clientProjects',o.id),stamp=new Date().toISOString();
  f.app.store.put('clientProjects',o.id,{...stored,revision:stored.revision+1,studio:{...stored.studio,references:[...(stored.studio.references||[]),{id:globalThis.crypto.randomUUID(),label:'옛 참고',url:null,assetId:film,preference:'neutral',reason:'',author:'customer',authorId:'',authorName:'손님',at:stamp,updatedAt:stamp}]}});
  await o.act({action:'progress_withdraw',id:news});
  assert.equal((await o.media(film)).status,404,'손님 참고자료가 가리켜도 거둔 소식 클립은 404');
  assert.doesNotMatch((await f.call('/pulse/api/project')).raw,/비공개-웹엠/);
  // 붙일 때 상한(구현 검수 B5): 클립 11개를 초안에 붙인 뒤 미첨부 클립 하나가 한 시간을 넘기면 새 클립은 올라가지만, 둘을 함께 붙여 12개를 넘기지는 못한다.
  // 소식 전용이 아닌 직원 그림을 소식에 붙였다가 거둬도, 손님 참고자료가 가리킨다고 다시 열리지 않는다 — 소식 기록이 30개로 밀려 사라진 뒤도 같다(2회차 C1).
  const plainPic=await o.asset('비공개-일반그림.png',{purpose:null});
  await o.act({action:'progress_save',text:'일반 그림 소식',stage:'make',step:'cuts',assets:[plainPic]});
  const plainNews=o.progress().at(-1).id;await o.act({action:'progress_post',id:plainNews});
  const ref2=f.app.store.get('clientProjects',o.id),at2=new Date().toISOString();
  f.app.store.put('clientProjects',o.id,{...ref2,revision:ref2.revision+1,studio:{...ref2.studio,references:[...(ref2.studio.references||[]),{id:globalThis.crypto.randomUUID(),label:'옛 참고 2',url:null,assetId:plainPic,preference:'like',reason:'',author:'customer',authorId:'',authorName:'손님',at:at2,updatedAt:at2}]}});
  await o.act({action:'progress_withdraw',id:plainNews});
  {const stored=f.app.store.get('clientProjects',o.id);f.app.store.put('clientProjects',o.id,{...stored,revision:stored.revision+1,studio:{...stored.studio,progress:stored.studio.progress.filter(item=>item.id!==plainNews)}});}
  assert.equal((await o.media(plainPic)).status,404,'거둔 소식 기록이 사라져도 손님 참고자료로는 열리지 않는다');
  assert.doesNotMatch((await f.call('/pulse/api/project')).raw,/비공개-일반그림/);
  // 장면 · 콘셉트로 따로 보낸 그림은 소식 초안에 붙어 있어도 손님이 참고자료로 저장한다 — 초안이 있다는 것도 드러나지 않는다(2회차 Claude C1).
  const shownPic=await o.asset('보낸-콘셉트.png',{purpose:null});
  await o.act({action:'save_concept',title:'보낸 콘셉트',description:'',tagline:'',assetId:shownPic,visibility:'customer'});
  await o.act({action:'progress_save',text:'콘셉트 그림을 다시 쓰는 초안',stage:'make',step:'cuts',assets:[shownPic]});
  const kept=await o.customerCall({action:'save_reference',label:'좋은 색',preference:'like',assetId:shownPic});
  assert.equal(kept.status,200,JSON.stringify(kept.data));assert.equal((await o.media(shownPic)).status,200);
  // 손님이 저장한 참고자료의 그림을 직원이 다른 직원 그림으로 바꾸면 그 그림은 손님에게 열린다 — 손님이 이유만 고쳐도 그대로(구현 검수 3회차 GA1).
  const swapPic=await o.asset('바꿔-넣은-그림.png',{purpose:null});
  const linkRef=await o.customerCall({action:'save_reference',label:'손님 링크',preference:'like',url:'https://example.test/look'});assert.equal(linkRef.status,200,JSON.stringify(linkRef.data));
  const refId=linkRef.data.project.studio.references.find(ref=>ref.label==='손님 링크').id;
  assert.equal((await o.media(swapPic)).status,404,'바꾸기 전에는 열리지 않는다');
  await o.act({action:'save_reference',id:refId,label:'손님 링크',preference:'like',url:'https://example.test/look',assetId:swapPic});
  assert.equal((await o.media(swapPic)).status,200,'직원이 바꿔 넣은 그림은 손님에게 열린다');
  const reason=await o.customerCall({action:'save_reference',id:refId,label:'손님 링크',preference:'avoid',url:'https://example.test/look',assetId:swapPic,reason:'색이 너무 밝다'});
  assert.equal(reason.status,200,JSON.stringify(reason.data));assert.equal((await o.media(swapPic)).status,200,'손님이 이유만 고쳐도 열린 채로');
  const q=await f.order(),clips=[];
  for(let i=0;i<11;i++)clips.push(await q.asset(`q${i}.mp4`,{bytes:mp4,type:'video/mp4'}));
  for(const part of [clips.slice(0,4),clips.slice(4,8),clips.slice(8)])await q.act({action:'progress_save',text:'클립 초안',stage:'make',step:'cuts',assets:part});
  const late=await q.asset('late.mp4',{bytes:mp4,type:'video/mp4'});
  f.advance(65*60*1000);
  const fresh=await q.asset('fresh.mp4',{bytes:mp4,type:'video/mp4'});
  const both=await q.act({action:'progress_save',text:'둘을 함께',stage:'make',step:'check',assets:[late,fresh]},409);
  assert.match(both.data.error,/12개/);
  const lateOnly=await q.act({action:'progress_save',text:'늦은 것만',stage:'make',step:'check',assets:[late]},409);
  assert.match(lateOnly.data.error,/12개/,'한 시간이 안 된 미첨부 클립도 함께 센다');
  await q.act({action:'progress_save',text:'하나만',stage:'make',step:'check',assets:[fresh]});
});

test('자동 안내 사실 · 소식에 붙은 자료를 그림과 클립으로 나눠 센다',()=>{
  const assets=[{id:'a',mimeType:'image/png'},{id:'b',mimeType:'video/mp4'},{id:'c',mimeType:'video/webm'}];
  const r={progress:[{id:'n1',at:'2026-12-18T01:00:00.000Z',stage:'make',step:'cuts',text:'클립 하나',assets:['b']},{id:'n2',at:'2026-12-18T02:00:00.000Z',stage:'make',step:'check',text:'그림과 클립',assets:['a','c']},{id:'n3',at:'2026-12-18T03:00:00.000Z',stage:'make',text:'글만',assets:[]}]};
  assert.deepEqual(progressFacts(r,false,assets).map(item=>[item.그림,item.클립]),[[undefined,'1개'],['1장','1개'],[undefined,undefined]]);
  const gone={progress:[{id:'n4',at:'2026-12-18T04:00:00.000Z',stage:'make',text:'지워진 자료',assets:['gone']}]};
  assert.deepEqual(progressFacts(gone,false,[]).map(item=>[item.그림,item.클립]),[[undefined,undefined]],'손님 보기에 없는 자산은 세지 않는다');
});

test('작업 소식 클립 · 길이 머리 없이 나눠 들어와도 받은 양으로 20MB에서 끊는다',async t=>{
  // 길이 머리 없이 나눠 들어오는 클립도 받은 양으로 20MB에서 끊는다 — 정확히 20MB는 받고, 1바이트라도 넘으면 413이고 남는 것이 없다(구현 검수 1218h GC3).
  const f=await fixture(t),s=await f.order(),limit=20*1024*1024;
  const stream=size=>{let left=size;return new ReadableStream({pull(controller){if(left<=0){controller.close();return;}const n=Math.min(left,1<<20),chunk=Buffer.alloc(n);if(left===size)mp4.copy(chunk);left-=n;controller.enqueue(chunk);}});};
  const over=await s.upload('over.mp4',{bytes:stream(limit+1),type:'video/mp4'});
  assert.equal(over.status,413,JSON.stringify(over.data));assert.match(over.data.error,/20MB/);
  assert.equal((await s.refresh()).studio.assets.length,0,'넘친 클립은 남지 않는다');
  const exact=await s.upload('exact.mp4',{bytes:stream(limit),type:'video/mp4'});
  assert.equal(exact.status,201,JSON.stringify(exact.data));assert.equal(exact.data.asset.byteSize,limit);
});
