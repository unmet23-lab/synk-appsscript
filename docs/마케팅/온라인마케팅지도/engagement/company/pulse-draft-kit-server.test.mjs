// 1차안 꾸러미 — 룩 보드와 가편집 소리(12-18 설계 docs/마케팅/PULSE_의뢰흐름_20261104/룩보드_가편집_드라이브_설계_20261218.md)를 실제 회사 서버 길로.
// 꾸러미는 직원만 보는 준비본이고, 대표가 승인한 판에만 굳혀 손님에게 열린다. 손님은 룩 보드와 소리 칸에 따로 의견을 단다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createCompanyApp} from './server.mjs';
import {recordWorkspaceOwner} from './workspace-owner.mjs';
import {applyRequestAction,emptyRequestAnswers} from './pulse-requests.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';
import {localizeCustomerProject,sourceHash} from './pulse-translations.mjs';
import {applyDraftKitAction,kitStaffView,assertKitTranslations} from './pulse-draft-kit.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
// 서버의 형식 검사(studio-media.mjs)를 넘는 가장 작은 소리 파일 둘. 뒤 바이트를 바꿔 내용이 다른 같은 크기 파일을 만든다.
const wav=(tail=0)=>Buffer.concat([Buffer.from('RIFF'),Buffer.from([36,0,0,0]),Buffer.from('WAVEfmt '),Buffer.alloc(24,tail)]);
const mp3=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(29,1)]);
const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(12)]);
const ANSWERS={name:'합성 탄산수',kind:'food',channels:['shorts'],package:'s15',audience:'운동 끝나고 목마른 20대',oneThing:'한 병에 기포가 두 번 터진다',action:'buy',screenText:'두 번 톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{}};
const scene=(extra={})=>({action:'save_scene',title:'컷 1',description:'벤치 위 병',narration:'',screenText:'',duration:3,visibility:'customer',...extra});

async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-draft-kit-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const boss=app.store.createUser({name:'대표',email:'boss@pulse-synthetic.test',role:'admin'});
  recordWorkspaceOwner(app.store,boss,{at:new Date().toISOString(),setBy:'test'});
  const member=app.store.createUser({name:'담당',email:'member@pulse-synthetic.test',role:'member'});
  const tokens={boss:app.store.mint('session',boss.id,{csrfToken:'boss-csrf'},120),member:app.store.mint('session',member.id,{csrfToken:'member-csrf'},120)};
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{let data=null;try{data=JSON.parse(await response.text());}catch{}return {status:response.status,data};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const as=who=>async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+tokens[who],'X-CSRF-Token':who+'-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  const staff={boss:as('boss'),member:as('member')};
  async function order(answers=ANSWERS){
    const draft=(await call('/pulse/api/request/start',{body:{}})).data.draft;
    const sent=await call('/pulse/api/request/submit',{body:{answers},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
    const id=sent.data.projectId;
    app.store.put('clientProjects',id,{...app.store.get('clientProjects',id),ownerId:member.id});
    const read=async(who='boss')=>(await staff[who]('/api/client-projects/'+id+'/studio')).data.project;
    const send=async(body,who='member')=>{const row=await read(who);return staff[who]('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});};
    const act=async(body,{who='member',expected=200}={})=>{const result=await send(body,who);assert.equal(result.status,expected,JSON.stringify(result.data));return result.data?.project;};
    const room=async()=>(await call('/pulse/api/project')).data;
    const customerCall=async body=>{const state=await room();return call('/pulse/api/studio',{body:{revision:state.project.revision,...body},csrf:state.csrf});};
    const customerAct=async body=>{const result=await customerCall(body);assert.equal(result.status,200,JSON.stringify(result.data));return result.data;};
    const upload=async(name,{body=png,type='image/png',who='member',extra={}}={})=>{const row=await read(who);const result=await staff[who](`/api/client-projects/${id}/studio/media`,{raw:body,headers:{'Content-Type':type,'X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision),...extra}});assert.equal(result.status,201,JSON.stringify(result.data));return result.data.project.studio.assets.at(-1).id;};
    const media=assetId=>call('/pulse/api/studio/media/'+assetId);
    // 손님 미디어 응답의 머리 — 내려받기 이름(Content-Disposition)에 직원 파일 이름이 실리지 않는지 본다(아스트라 GB9).
    const mediaHead=async assetId=>{const response=await fetch(base+'/pulse/api/studio/media/'+assetId,{headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin}});await response.arrayBuffer();return {status:response.status,disposition:decodeURIComponent(response.headers.get('content-disposition')||'')};};
    const events=type=>(app.store.get('clientProjects',id).notificationEvents||[]).filter(event=>event.type===type);
    await act({action:'request_confirm'});
    const a=await upload('a.png'),b=await upload('b.png');
    const kst=new Date(Date.now()+9*3600000);kst.setUTCDate(kst.getUTCDate()+10);
    const option=(assetId,name)=>({name,sentence:'기포가 두 번 터져요.',flow:[{at:'0:00',text:'운동이 끝나고'}],why:'소리로 풀려요.',assetId,recommended:name==='두 번'});
    if(answers.package!=='photo'){
      await act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a,'두 번'),option(b,'톡')],modelId:'M11',price:290000,dueDate:kst.toISOString().slice(0,10),revisions:2});
      await customerAct({action:'answer_direction',optionId:(await room()).project.studio.request.directionProposal.options[0].id});
    }
    return {id,read,send,act,room,customerCall,customerAct,upload,media,mediaHead,events,staff:who=>staff[who]};
  }
  return {app,order};
}

test('꾸러미는 직원만 저장하고 직원만 보며, 승인 전에는 손님 보기 · 자산 · 미디어 주소 어디에도 없다',async t=>{
  const f=await fixture(t),o=await f.order();
  const look1=await o.upload('비공개-질감.png'),look2=await o.upload('색감.png'),voice=await o.upload('가편집-최종.wav',{body:wav(),type:'audio/wav'});
  const saved=await o.act({action:'draft_kit_save',look:[{assetId:look1,aspect:'texture',note:'거친 유리 질감'},{assetId:look2,aspect:'color',note:''}],sound:{assetId:voice,note:'목소리와 음악'}});
  assert.equal(saved.studio.draftKit.revision,1);assert.equal(saved.studio.draftKit.look.length,2);assert.equal(saved.studio.draftKit.sound.assetId,voice);
  assert.deepEqual(new Set(saved.studio.draftKit.seen),new Set([look1,look2,voice]),'한 번 넣은 자료를 기억한다');
  assert.equal(o.events('draft_ready').length,0,'꾸러미 저장은 손님 알림을 내지 않는다');
  // 손님은 꾸러미를 쓰지 못하고, 손님 보기 어디에도 없다
  assert.equal((await o.customerCall({action:'draft_kit_save',look:[],sound:null})).status,403);
  const room=await o.room();
  assert.equal('draftKit' in room.project.studio,false);
  for(const id of [look1,look2,voice]){assert.ok(!room.project.studio.assets.some(asset=>asset.id===id));assert.equal((await o.media(id)).status,404);}
  assert.doesNotMatch(JSON.stringify(room),/비공개-질감|가편집-최종/);
  // 직원 보기의 자산에는 내용 지문이 실린다(드라이브 가져오기가 견준다)
  const row=await o.read('member');
  assert.equal(row.studio.assets.find(asset=>asset.id===look1).sha256,createHash('sha256').update(png).digest('hex'));
  assert.equal(row.studio.assets.find(asset=>asset.id===voice).sha256,createHash('sha256').update(wav()).digest('hex'));
});

test('꾸러미 검사: 아홉 장 · 겹친 그림 · 그림 아닌 룩 · 영상 소리 · 문의 사진 · 소식 그림 · 갈래 · 없는 자료',async t=>{
  const f=await fixture(t),o=await f.order();
  const pic=await o.upload('a1.png'),clip=await o.upload('clip.mp4',{body:mp4,type:'video/mp4'}),voice=await o.upload('v.mp3',{body:mp3,type:'audio/mpeg'});
  const progress=await o.upload('소식.png',{extra:{'X-Studio-Purpose':'progress'}}),asked=await o.upload('문의.png');
  {const raw=f.app.store.get('clientProjects',o.id),asset=raw.studio.assets.find(item=>item.id===asked);asset.purpose='message';asset.author='customer';f.app.store.put('clientProjects',o.id,raw);}
  const many=[];for(let i=0;i<9;i+=1)many.push(await o.upload(`m${i}.png`));
  await o.act({action:'draft_kit_save',look:many.map(assetId=>({assetId,aspect:'mood',note:''})),sound:null},{expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:pic,aspect:'mood'},{assetId:pic,aspect:'color'}],sound:null},{expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:voice,aspect:'mood'}],sound:null},{expected:409});
  await o.act({action:'draft_kit_save',look:[],sound:{assetId:clip,note:''}},{expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:progress,aspect:'mood'}],sound:null},{expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:asked,aspect:'mood'}],sound:null},{expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:pic,aspect:'warm'}],sound:null},{expected:400});
  await o.act({action:'draft_kit_save',look:[{assetId:'nope',aspect:'mood'}],sound:null},{expected:404});
  await o.act({action:'draft_kit_save',look:[{assetId:pic,aspect:'mood',extra:1}],sound:null},{expected:400});
  const ok=await o.act({action:'draft_kit_save',look:[{assetId:pic,aspect:'light',note:'창빛'}],sound:{assetId:voice,note:''}});
  assert.equal(ok.studio.draftKit.sound.assetId,voice,'MP3는 소리로 받는다');
});

test('검수 요청 때 꾸러미를 굳히고, 승인하면 손님 판에 룩 보드와 소리가 열리며 파일 이름은 가려지고, 뒤에 꾸러미를 고쳐도 손님 판은 그대로다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act({action:'payment_confirm'},{who:'boss'});
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  const look1=await o.upload('비공개-질감.png'),voice=await o.upload('비공개-가편집.wav',{body:wav(),type:'audio/wav'});
  await o.act({action:'draft_kit_save',look:[{assetId:look1,aspect:'texture',note:'거친 유리 질감'}],sound:{assetId:voice,note:'목소리와 음악'}});
  const pending=(await o.act({action:'draft_submit',oneLine:'첫 판',note:''})).studio.request.pendingRound;
  assert.equal(pending.kind,'images');assert.equal(pending.look[0].assetId,look1);assert.equal(pending.sound.assetId,voice);assert.equal(pending.kitRevision,1);
  // 대기 중 꾸러미를 고쳐도 승인한 판은 요청 때 모습이다
  const look2=await o.upload('나중.png');
  await o.act({action:'draft_kit_save',look:[{assetId:look2,aspect:'mood',note:'바뀐 결'}],sound:null});
  let room=await o.room();
  assert.equal((await o.media(look1)).status,404,'승인 전에는 대기 판의 그림도 닫혀 있다');assert.equal((await o.media(voice)).status,404);
  await o.act({action:'draft_release',pendingId:pending.id},{who:'boss'});
  room=await o.room();
  const round=room.project.studio.request.rounds[0];
  assert.deepEqual(round.look.map(item=>[item.assetId,item.aspect,item.note]),[[look1,'texture','거친 유리 질감']]);
  assert.equal(round.sound.assetId,voice);assert.equal(round.sound.note,'목소리와 음악');
  assert.equal((await o.media(look1)).status,200);assert.equal((await o.media(voice)).status,200);
  assert.equal((await o.media(look2)).status,404,'보내지 않은 꾸러미 그림은 닫혀 있다');
  assert.equal(room.project.studio.assets.find(asset=>asset.id===look1).fileName,'look.png');
  assert.equal(room.project.studio.assets.find(asset=>asset.id===voice).fileName,'sound.wav');
  assert.doesNotMatch(JSON.stringify(room),/비공개-질감|비공개-가편집/);
  for(const assetId of [look1,voice]){const head=await o.mediaHead(assetId);assert.equal(head.status,200);assert.doesNotMatch(head.disposition,/비공개/,'내려받기 이름에도 직원 파일 이름이 없다');}
  assert.equal('kitRevision' in round,false,'대기 판 번호는 손님 판에 싣지 않는다');
});

test('손님 칸 의견: 있는 칸만, 칸마다 한 번, 고칠 곳은 글 필수, 칸만 보내도 되고, 일감과 고칠 곳 수에 들어간다',async t=>{
  const f=await fixture(t),o=await f.order();
  await o.act({action:'payment_confirm'},{who:'boss'});
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  const look1=await o.upload('l.png');
  await o.act({action:'draft_kit_save',look:[{assetId:look1,aspect:'color',note:''}],sound:null});
  await o.act({action:'send_draft',oneLine:'첫 판',note:''},{who:'boss'});
  const bad=async(items,status)=>assert.equal((await o.customerCall({action:'submit_draft_review',round:1,items})).status,status,JSON.stringify(items));
  await bad([{part:'sound',status:'confirmed'}],404);
  await bad([{part:'look',status:'changes',text:''}],400);
  await bad([{part:'look',status:'confirmed'},{part:'look',status:'confirmed'}],409);
  await bad([{part:'board',status:'confirmed'}],400);
  await o.customerAct({action:'submit_draft_review',round:1,items:[{part:'look',status:'changes',text:'색이 더 따뜻했으면'}]});
  const row=await o.read();
  const round=row.studio.request.rounds[0];
  assert.deepEqual(round.parts,[{part:'look',status:'changes',text:'색이 더 따뜻했으면'}]);assert.equal(round.changes,1);assert.ok(round.feedbackAt);
  const stored=f.app.store.get('clientProjects',o.id).studio.sceneReviews||[];
  assert.ok(!stored.some(review=>Object.hasOwn(review,'part')||JSON.stringify(review).includes('색이 더 따뜻했으면')),'칸 의견은 컷 의견 기록에 섞이지 않는다');
  const work=(await o.staff('member')('/api/client-workflow')).data;
  const task=work.items.find(item=>item.kind==='client_request'&&item.projectId===o.id);
  assert.equal(task?.status,'revise',JSON.stringify(task));assert.match(task.text,/룩 보드: 색이 더 따뜻했으면/,'칸 의견만 보내도 일감의 고칠 말에 실린다');
});

test('드라이브 더하기: 뺀 그림과 바꾼 소리를 되돌리지 않고, 같은 이름으로 고친 그림은 그 장만 갈아 끼우며 갈래와 설명은 그대로다',async t=>{
  const f=await fixture(t),o=await f.order();
  const a=await o.upload('질감 유리.png'),b=await o.upload('조명.png'),v1=await o.upload('가편집.wav',{body:wav(1),type:'audio/wav'}),v2=await o.upload('다른 소리.wav',{body:wav(2),type:'audio/wav'});
  let kit=(await o.act({action:'draft_kit_add',look:[{assetId:a,aspect:'texture',note:'유리'},{assetId:b,aspect:'light',note:''}],sound:{assetId:v1,note:'첫 소리'}})).studio.draftKit;
  assert.deepEqual(kit.look.map(item=>item.assetId),[a,b]);assert.equal(kit.sound.assetId,v1);
  // 직원이 b를 빼고 소리를 v2로 바꾼다
  await o.act({action:'draft_kit_save',look:[{id:kit.look[0].id,assetId:a,aspect:'texture',note:'유리'}],sound:{assetId:v2,note:'바꾼 소리'}});
  // 다음 회차 가져오기가 같은 드라이브 파일을 다시 보낸다 → 아무것도 바뀌지 않는다
  const before=(await o.read()).studio.draftKit.revision;
  kit=(await o.act({action:'draft_kit_add',look:[{assetId:a,aspect:'texture',note:'유리'},{assetId:b,aspect:'light',note:''}],sound:{assetId:v1,note:'첫 소리'}})).studio.draftKit;
  assert.equal(kit.revision,before,'바뀐 것이 없으면 판 번호도 그대로');
  assert.deepEqual(kit.look.map(item=>item.assetId),[a]);assert.equal(kit.sound.assetId,v2);assert.equal(kit.sound.note,'바꾼 소리');
  // 같은 이름으로 고친 그림: 그 장의 그림만 갈아 끼우고 갈래 · 설명은 그대로
  const a2=await o.upload('질감 유리.png',{body:Buffer.concat([png,Buffer.from([0])])});
  kit=(await o.act({action:'draft_kit_add',look:[{assetId:a2,aspect:'mood',note:'',replaces:a}]})).studio.draftKit;
  assert.deepEqual(kit.look.map(item=>[item.assetId,item.aspect,item.note]),[[a2,'texture','유리']]);
  // 새 그림은 끝에 더하고 여덟 장에서 멈춘다
  const fresh=[];for(let i=0;i<9;i+=1)fresh.push(await o.upload(`새${i}.png`,{body:Buffer.concat([png,Buffer.from([i+10])])}));
  kit=(await o.act({action:'draft_kit_add',look:fresh.map(assetId=>({assetId,aspect:'mood',note:''}))})).studio.draftKit;
  assert.equal(kit.look.length,8);
});

test('글 콘티 판에 컷 그림을 룩 보드로 넣으면 막고, 사진 상품은 소리를 싣지 않으며, 의뢰서 프로젝트의 옛 가편집과 비교 예시는 손님에게 열지 않는다',async t=>{
  const f=await fixture(t),o=await f.order();
  const c=await o.upload('c.png');await o.act(scene({assetId:c}));
  await o.act({action:'draft_kit_save',look:[{assetId:c,aspect:'mood',note:''}],sound:null});
  await o.act({action:'draft_submit',oneLine:'첫 판',note:'',kind:'script'},{expected:409});
  await o.act({action:'send_draft',oneLine:'첫 판',note:'',kind:'script'},{who:'boss',expected:409});
  // 같은 그림을 다시 올려 자료 번호만 다른 것도 컷 그림이다(아스트라 GB1)
  const again=await o.upload('c-다시.png');assert.notEqual(again,c,'자료 번호는 달라야 바이트로 견주는 길을 본다');
  await o.act({action:'draft_kit_save',look:[{assetId:again,aspect:'mood',note:''}],sound:null});
  await o.act({action:'draft_submit',oneLine:'첫 판',note:'',kind:'script'},{expected:409});
  await o.act({action:'send_draft',oneLine:'첫 판',note:'',kind:'script'},{who:'boss',expected:409});
  await o.act({action:'draft_kit_save',look:[{assetId:c,aspect:'mood',note:''}],sound:null});
  // 장면 이미지 판(결제 뒤)이면 컷 그림이 룩 보드에 있어도 된다 — 이미 그 판에 그림이 실린다
  await o.act({action:'payment_confirm'},{who:'boss'});
  await o.act({action:'draft_submit',oneLine:'첫 판',note:''});
  await o.act({action:'draft_return',pendingId:(await o.read()).studio.request.pendingRound.id,note:'다시'},{who:'boss'});
  const other=await o.upload('결.png',{body:Buffer.concat([png,Buffer.from([7])])});
  await o.act({action:'draft_kit_save',look:[{assetId:other,aspect:'mood',note:''}],sound:null});
  await o.act({action:'draft_submit',oneLine:'첫 판',note:'',kind:'script'});
  // 요청한 뒤 대기 판의 룩 보드 그림을 컷에 붙이면 대표 승인이 막는다(아스트라 GB2)
  await o.act(scene({title:'컷 2',assetId:other}));
  const late=await o.send({action:'draft_release',pendingId:(await o.read()).studio.request.pendingRound.id},'boss');
  assert.equal(late.status,409,JSON.stringify(late.data));assert.match(late.data.error,/컷 그림/);
  // 옛 가편집 · 비교 예시를 손님에게 보이기로 저장하는 길은 막혀 있다
  const voice=await o.upload('v.wav',{body:wav(),type:'audio/wav'});
  await o.act({action:'preview_save_animatic',audioAssetId:voice,visibility:'customer'},{expected:409});
  await o.act({action:'preview_save_sample',title:'예시',assetId:other,visibility:'customer'},{expected:409});
  assert.equal((await o.media(other)).status,404);
  // 옛 판이 이미 손님에게 보이기로 저장해 둔 가편집 · 비교 예시도 의뢰서 프로젝트에서는 손님 보기와 미디어 주소 어디에도 나오지 않는다
  const old=await o.upload('옛-비교.png');
  {const raw=f.app.store.get('clientProjects',o.id);raw.studio.previews={samples:[{id:'old-sample',revision:1,title:'옛 예시',referenceId:null,assetId:old,aspects:{},description:'',visibility:'customer'}],sampleHistory:[],sampleChoices:[],animatic:{audioAssetId:voice,testClipAssetId:null,testClipStart:0,testClipDuration:3,note:'',testNote:'',visibility:'customer',revision:1},animaticHistory:[],confirmations:[]};f.app.store.put('clientProjects',o.id,raw);}
  const oldRoom=JSON.stringify(await o.room());
  assert.ok(!oldRoom.includes(voice)&&!oldRoom.includes(old)&&!oldRoom.includes('old-sample'),'옛 가편집 · 예시는 손님 보기에 없다');
  assert.equal((await o.media(voice)).status,404);assert.equal((await o.media(old)).status,404);
  // 사진 상품: 꾸러미에 소리를 넣지 못한다
  const p=await f.order({...ANSWERS,package:'photo',email:'photo@pulse-synthetic.test'});
  const v=await p.upload('v.wav',{body:wav(),type:'audio/wav'});
  await p.act({action:'draft_kit_save',look:[],sound:{assetId:v,note:''}},{expected:409});
});

test('영어 프로젝트: 칸 설명은 그 언어 번역이 있어야 보내고, 한국어 설명을 고치면 번역이 낡아 막히며, 손님은 굳힌 영어를 보고 tr은 떨어진다',()=>{
  const studio=emptyPulseStudio();
  studio.request={schemaVersion:1,number:'P-1',status:'confirmed',confirmedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyRequestAnswers(),modelChoice:'none',contactLocale:'en'},directionProposal:{round:1,status:'chosen',options:[]},files:[],asks:[],notes:[],rounds:[]};
  studio.assets=[{id:'img1',mimeType:'image/png',fileName:'a.png',byteSize:10,author:'staff'},{id:'snd1',mimeType:'audio/wav',fileName:'v.wav',byteSize:10,author:'staff'}];
  const tr=(source,text)=>({sourceHash:sourceHash(source),sourceLocale:'ko',targetLocale:'en',text,status:'reviewed'});
  studio.scenes=[{id:'s1',title:'첫 컷',description:'병',narration:'',screenText:'',visibility:'customer',revision:1,duration:3}];
  studio.translations={'scene:s1:title':tr('첫 컷','First cut'),'scene:s1:description':tr('병','Bottle')};
  const row={id:'p1',studio,messages:[],versions:[],title:'합성',summary:'',terms:'',nextStep:''};
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  const save=input=>applyDraftKitAction({studio,input:{action:'draft_kit_save',...input},staff:true,stamp,locale:'en'});
  save({look:[{assetId:'img1',aspect:'color',note:'따뜻한 색'}],sound:{assetId:'snd1',note:''}});
  assert.equal(kitStaffView(studio,'en').look[0].trMissing,true,'번역이 없으면 직원 보기가 알린다');
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장',translation:{oneLine:'One line'}},staff:true,stamp,locale:'en'}),err=>err.status===409);
  save({look:[{id:studio.draftKit.look[0].id,assetId:'img1',aspect:'color',note:'따뜻한 색',translation:{note:'Warm colors'}}],sound:{assetId:'snd1',note:''}});
  assert.equal(studio.draftKit.look[0].tr.source,sourceHash('따뜻한 색'));
  // 한국어만 고치고 번역 글은 그대로 → 낡은 번역
  save({look:[{id:studio.draftKit.look[0].id,assetId:'img1',aspect:'color',note:'차가운 색',translation:{note:'Warm colors'}}],sound:{assetId:'snd1',note:''}});
  assert.equal(kitStaffView(studio,'en').look[0].trMissing,true);
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장',translation:{oneLine:'One line'}},staff:true,stamp,locale:'en'}),err=>err.status===409);
  save({look:[{id:studio.draftKit.look[0].id,assetId:'img1',aspect:'color',note:'차가운 색',translation:{note:'Cool colors'}}],sound:{assetId:'snd1',note:''}});
  applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장',translation:{oneLine:'One line'}},staff:true,stamp,locale:'en'});
  applyRequestAction({studio,row,input:{action:'draft_release',pendingId:studio.pendingDraft.id},staff:true,reviewer:true,stamp:{...stamp,authorName:'대표'},locale:'en'});
  const view=localizeCustomerProject({studio:{request:studio.request,scenes:[]}},{map:studio.translations||{},locale:'en',text:v=>v,producer:'P'});
  assert.equal(view.studio.request.rounds[0].look[0].note,'Cool colors');assert.equal('tr' in view.studio.request.rounds[0].look[0],false);
  const ko=localizeCustomerProject({studio:{request:studio.request,scenes:[]}},{map:studio.translations||{},locale:'ko',text:v=>v,producer:'P'});
  assert.equal(ko.studio.request.rounds[0].look[0].note,'차가운 색');assert.equal('tr' in ko.studio.request.rounds[0].look[0],false);
  // 한국어로 요청한 대기 판이 영어로 바뀐 뒤에는 번역 없이 승인하지 못한다
  save({look:[{assetId:'img1',aspect:'color',note:'새 설명'}],sound:null});
  applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'둘째 판'},staff:true,stamp,locale:'ko'});
  for(const snap of studio.pendingDraft.scenes)snap.tr={locale:'en',title:'First cut',description:'Bottle'};
  assert.throws(()=>applyRequestAction({studio,row,input:{action:'draft_release',pendingId:studio.pendingDraft.id},staff:true,reviewer:true,stamp,locale:'en'}),err=>err.status===409&&/룩 보드나 가편집/.test(err.message),'장면 번역이 있어도 꾸러미 번역이 없으면 막는다');
  assert.throws(()=>assertKitTranslations(studio.pendingDraft,'en'),/룩 보드나 가편집/);
});

test('사진 상품으로 바뀐 뒤 승인하면 대기 판의 소리는 손님 판에 실리지 않는다',()=>{
  const studio=emptyPulseStudio();
  studio.request={schemaVersion:1,number:'P-1',status:'confirmed',confirmedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyRequestAnswers(),modelChoice:'none',package:'s15'},directionProposal:{round:1,status:'chosen',options:[]},files:[],asks:[],notes:[],rounds:[]};
  studio.assets=[{id:'img1',mimeType:'image/png',fileName:'a.png',byteSize:10,author:'staff'},{id:'snd1',mimeType:'audio/wav',fileName:'v.wav',byteSize:10,author:'staff'}];
  studio.scenes=[{id:'s1',title:'첫 컷',description:'병',narration:'',screenText:'',visibility:'customer',revision:1,duration:3}];
  const row={id:'p1',studio,messages:[],versions:[],title:'합성',summary:'',terms:'',nextStep:''};
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  applyDraftKitAction({studio,input:{action:'draft_kit_save',look:[{assetId:'img1',aspect:'mood',note:''}],sound:{assetId:'snd1',note:''}},staff:true,stamp});
  applyRequestAction({studio,row,input:{action:'draft_submit',oneLine:'한 문장'},staff:true,stamp});
  assert.equal(studio.pendingDraft.sound.assetId,'snd1');
  studio.request.answers.package='photo';
  applyRequestAction({studio,row,input:{action:'draft_release',pendingId:studio.pendingDraft.id},staff:true,reviewer:true,stamp,locale:'ko'});
  assert.equal(studio.request.rounds[0].sound,undefined);assert.equal(studio.request.rounds[0].look.length,1);
});

test('영어 프로젝트의 드라이브 더하기: 같은 이름 그림 · 새 소리는 직원이 적은 설명과 번역을 지키고, 새 설명이 오면 번역을 뗀다. 낡은 번역은 「맞아요」 확인으로 푼다',()=>{
  const studio=emptyPulseStudio();
  studio.request={schemaVersion:1,number:'P-1',status:'confirmed',confirmedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyRequestAnswers(),modelChoice:'none',contactLocale:'en'},files:[],asks:[],notes:[],rounds:[]};
  studio.assets=['img1','img2','img3'].map(id=>({id,mimeType:'image/png',fileName:'질감.png',byteSize:10,author:'staff'})).concat(['snd1','snd2','snd3'].map(id=>({id,mimeType:'audio/wav',fileName:id+'.wav',byteSize:10,author:'staff'})));
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  const run=input=>applyDraftKitAction({studio,input,staff:true,stamp,locale:'en'});
  run({action:'draft_kit_save',look:[{assetId:'img1',aspect:'texture',note:'따뜻한 색',translation:{note:'Warm colors'}}],sound:{assetId:'snd1',note:'목소리',translation:{note:'Voice'}}});
  const fresh=()=>kitStaffView(studio,'en');
  assert.equal(fresh().look[0].trMissing,undefined);assert.equal(fresh().sound.trMissing,undefined);
  // 같은 이름으로 고친 그림, 설명 없는 새 소리: 그림 · 소리만 바뀌고 설명과 번역은 그대로(Claude 구현 검수 CB1)
  run({action:'draft_kit_add',look:[{assetId:'img2',aspect:'mood',note:'',replaces:'img1'}],sound:{assetId:'snd2',note:''}});
  assert.deepEqual([studio.draftKit.look[0].assetId,studio.draftKit.look[0].note,studio.draftKit.look[0].tr.note],['img2','따뜻한 색','Warm colors']);
  assert.deepEqual([studio.draftKit.sound.assetId,studio.draftKit.sound.note,studio.draftKit.sound.tr.note],['snd2','목소리','Voice']);
  assert.equal(fresh().look[0].trMissing,undefined);assert.equal(fresh().sound.trMissing,undefined);
  // 갈아 끼우는 그림과 새 소리 파일은 새 설명이 와도 직원이 적은 설명과 번역을 지킨다(구현 검수 GA2 · GA6 · GA9, Fable 설계 검토 1218c)
  run({action:'draft_kit_add',look:[{assetId:'img3',aspect:'mood',note:'차가운 유리',replaces:'img2'}],sound:{assetId:'snd3',note:'새 목소리'}});
  assert.deepEqual([studio.draftKit.look[0].assetId,studio.draftKit.look[0].note,studio.draftKit.look[0].tr.note],['img3','따뜻한 색','Warm colors']);assert.equal(fresh().look[0].trMissing,undefined);
  assert.deepEqual([studio.draftKit.sound.assetId,studio.draftKit.sound.note,studio.draftKit.sound.tr.note],['snd3','목소리','Voice']);assert.equal(fresh().sound.trMissing,undefined);
  // 한국어만 고친 낡은 번역: 같은 글로 다시 저장해도 낡은 채이고, 「맞아요」에 표시하면 지금 설명의 번역이 된다(CB3)
  const id=studio.draftKit.look[0].id;
  run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'차가운 유리',translation:{note:'Cold glass'}}],sound:null});
  run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'차가운 유리 질감',translation:{note:'Cold glass'}}],sound:null});
  assert.equal(fresh().look[0].trMissing,true);
  run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'차가운 유리 질감',translation:{note:'Cold glass'}}],sound:null});
  assert.equal(fresh().look[0].trMissing,true,'확인 없이 같은 글로 다시 저장하면 낡은 채다');
  run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'차가운 유리 질감',translation:{note:'Cold glass',confirm:true}}],sound:null});
  assert.equal(fresh().look[0].trMissing,undefined,'「맞아요」로 확인하면 풀린다');
  assert.throws(()=>run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'차가운 유리 질감',translation:{note:'Cold glass',confirm:'yes'}}],sound:null}),err=>err.status===400);
  // id 없이 한국어만 바꿔 같은 영어로 저장해도 낡은 번역이다 — 같은 자료의 앞 장을 앞 판으로 본다(구현 검수 GB4)
  run({action:'draft_kit_save',look:[{assetId:'img3',aspect:'mood',note:'따뜻한 나무 질감',translation:{note:'Cold glass'}}],sound:null});
  assert.equal(studio.draftKit.look[0].id,id,'같은 자료의 장은 id를 잇는다');assert.equal(fresh().look[0].trMissing,true);
  // 빈 id나 다른 장의 id를 붙여 와도 옛 번역 글은 낡은 채다 — 장 id로 찾은 장과 같은 자료의 장 모두와 견준다(구현 검수 GA9 · CA7)
  const both=(a,b)=>run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:a,translation:{note:'Cold glass',confirm:true}},{...(b?{id:b}:{}),assetId:'img1',aspect:'color',note:'따뜻한 색',translation:{note:'Warm colors',confirm:true}}],sound:null});
  both('차가운 유리 질감');const other=studio.draftKit.look[1].id;
  assert.deepEqual(fresh().look.map(item=>item.trMissing),[undefined,undefined]);
  run({action:'draft_kit_save',look:[{id:'',assetId:'img3',aspect:'mood',note:'푸른 유리',translation:{note:'Cold glass'}},{id:other,assetId:'img1',aspect:'color',note:'따뜻한 색',translation:{note:'Warm colors'}}],sound:null});
  assert.equal(studio.draftKit.look[0].id,id,'빈 id는 같은 자료의 장으로 잇는다');assert.deepEqual(fresh().look.map(item=>item.trMissing),[true,undefined]);
  both('차가운 유리 질감',other);
  run({action:'draft_kit_save',look:[{id:other,assetId:'img3',aspect:'mood',note:'새 유리',translation:{note:'Cold glass'}},{id,assetId:'img1',aspect:'color',note:'따뜻한 색',translation:{note:'Warm colors'}}],sound:null});
  assert.deepEqual(fresh().look.map(item=>item.trMissing),[true,undefined],'다른 장의 id를 붙여도 옛 영어는 새 설명의 번역이 아니다');
  // 같은 장 id를 두 장에 주면 막는다
  assert.throws(()=>run({action:'draft_kit_save',look:[{id,assetId:'img3',aspect:'mood',note:'가',translation:{note:'A'}},{id,assetId:'img1',aspect:'color',note:'나',translation:{note:'B'}}],sound:null}),err=>err.status===400);
});

test('드라이브 더하기: 설명이 빈 장과 소리만 새 설명을 받고, 설명이 있는 장과 소리는 그대로다(구현 검수 GA2, Fable 설계 검토 1218c)',()=>{
  const studio=emptyPulseStudio();
  studio.request={schemaVersion:1,number:'P-1',status:'confirmed',confirmedAt:'2026-12-18T00:00:00.000Z',answers:{...emptyRequestAnswers(),modelChoice:'none',contactLocale:'ko'},files:[],asks:[],notes:[],rounds:[]};
  studio.assets=['a1','a2','b1','b2'].map(id=>({id,mimeType:'image/png',fileName:id+'.png',byteSize:10,author:'staff'}));
  const stamp={author:'staff',authorId:'u1',authorName:'담당자',at:'2026-12-18T01:00:00.000Z'};
  const run=input=>applyDraftKitAction({studio,input,staff:true,stamp,locale:'ko'});
  run({action:'draft_kit_save',look:[{assetId:'a1',aspect:'texture',note:''},{assetId:'b1',aspect:'color',note:'직원 설명'}],sound:null});
  run({action:'draft_kit_add',look:[{assetId:'a2',aspect:'mood',note:'드라이브 설명',replaces:'a1'},{assetId:'b2',aspect:'mood',note:'옛 설명 파일',replaces:'b1'}]});
  assert.deepEqual(studio.draftKit.look.map(item=>[item.assetId,item.aspect,item.note]),[['a2','texture','드라이브 설명'],['b2','color','직원 설명']]);
  studio.assets.push(...['s1','s2','s3'].map(id=>({id,mimeType:'audio/wav',fileName:id+'.wav',byteSize:10,author:'staff'})));
  const look=()=>studio.draftKit.look.map(({id,assetId,aspect,note})=>({id,assetId,aspect,note}));
  run({action:'draft_kit_add',look:[],sound:{assetId:'s1',note:'드라이브 소리'}});
  assert.equal(studio.draftKit.sound.note,'드라이브 소리','소리가 없었으면 설명 파일의 설명을 받는다');
  run({action:'draft_kit_save',look:look(),sound:{assetId:'s1',note:''}});
  run({action:'draft_kit_add',look:[],sound:{assetId:'s2',note:'새 설명'}});
  assert.equal(studio.draftKit.sound.note,'새 설명','설명이 빈 소리는 새 설명을 받는다');
  run({action:'draft_kit_save',look:look(),sound:{assetId:'s2',note:'직원 소리 설명'}});
  run({action:'draft_kit_add',look:[],sound:{assetId:'s3',note:'옛 설명 파일'}});
  assert.deepEqual([studio.draftKit.sound.assetId,studio.draftKit.sound.note],['s3','직원 소리 설명'],'설명이 있는 소리는 새 파일이 와도 직원 설명을 지킨다');
});
