import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientDeliveryService} from './client-delivery.mjs';

// 손님이 고른 상품이 약속한 파일이 빠지면 공개되지 않고(P1-1), 공개 한 번에 손님 알림은 하나다(P2-1).
const input={title:'합성 상품 납품',customerName:'합성 고객',contact:'',summary:'',terms:'',internalNotes:'',nextStep:'시안 확인',dueDate:'2026-10-20',nextContactDate:''};
const throwsStatus=(run,status)=>assert.throws(run,error=>error.status===status);
const metadata=(mimeType='video/mp4')=>{const id=randomUUID(),extension={'video/mp4':'mp4','image/png':'png','text/vtt':'vtt'}[mimeType];return {id,diskName:id+'.'+extension,mimeType,fileName:'합성 파일.'+extension,byteSize:100};};
const revisions=view=>({projectRevision:view.projectRevision,draftRevision:view.draftRevision,approvedPreviewId:view.approvedPreview?.id});

async function fixture(t,pack,previewType='video/mp4'){
  const directory=await mkdtemp(join(tmpdir(),'synk-delivery-package-')),store=new Store(directory);t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const user=store.createUser({name:'owner',email:'owner@delivery-package.test',role:'member',teamId:'team-a'});
  const clock=()=>new Date().toISOString(),clientProjects=createClientProjectsService({store,clock}),service=createClientDeliveryService({store,clientProjects,clock});
  const created=clientProjects.save(user,input).project,stored=store.get('clientProjects',created.id);
  if(pack)store.put('clientProjects',created.id,{...stored,studio:{request:{status:'submitted',answers:{package:pack}}}});
  const id=created.id,invite=clientProjects.invite(user,id,{revision:store.get('clientProjects',id).revision}),session=clientProjects.open(invite.invite);
  let row=clientProjects.project(user,id);clientProjects.addVersion(user,id,{revision:row.revision,kind:'preview',label:'고객 확인 시안'},metadata(previewType));
  row=clientProjects.project(user,id);clientProjects.customerAction(session.session,session.csrf,{revision:row.revision,action:'approve',versionId:row.versions.at(-1).id});
  const act=(action,extra={})=>service.mutate(user,id,{...revisions(service.get(user,id)),action,...extra});
  const upload=(requirementId,label,type='video/mp4')=>service.addUpload(user,id,{...revisions(service.get(user,id)),requirementId,label},metadata(type));
  const confirmAll=()=>{let view=service.get(user,id);for(const item of view.items)if(!item.confirmed)view=act('update_item',{itemId:item.id,confirmed:true});return view;};
  const finals=()=>store.get('clientProjects',id).versions.filter(version=>version.kind==='final');
  const finalEvents=()=>(store.get('clientProjects',id).notificationEvents||[]).filter(event=>event.type==='final_ready');
  return {store,user,id,session,clientProjects,service,act,upload,confirmAll,finals,finalEvents};
}

test('a 30-second order promises six videos: captioned and clean cuts of 30, 15 and 6 seconds',async t=>{
  const f=await fixture(t,'s30'),view=f.service.get(f.user,f.id);
  assert.deepEqual(view.requirements.map(item=>[item.id,item.required]),[['video',true],['video-clean',true],['cut15',true],['cut15-clean',true],['cut6',true],['cut6-clean',true],['subtitle',false],['thumbnail',false]]);
  assert.deepEqual(view.requirements.slice(0,2).map(item=>item.label),['30초 본편(자막 있는 판)','30초 본편(자막 없는 판)']);
});

test('60-second and corporate orders: the series and the agreed set are promised, the photo order is five pictures',async t=>{
  const long=await fixture(t,'s60'),longView=long.service.get(long.user,long.id);
  assert.deepEqual(longView.requirements.map(item=>[item.label,item.required]),[['본편(자막 있는 판)',true],['본편(자막 없는 판)',true],['자막 파일',false],['썸네일',false]]);
  assert.match(longView.requirements[0].note,/세 편을 모두/);
  const corp=await fixture(t,'corp'),corpView=corp.service.get(corp.user,corp.id);
  assert.deepEqual(corpView.requirements.map(item=>[item.label,item.required]),[['최종 영상',true],['자막',false],['썸네일',false]]);
  assert.match(corpView.requirements[0].note,/협의한 구성/);
  assert.equal(corpView.checks.find(check=>check.id==='requirement:video').status,'missing','기업 상품도 최종 영상 없이는 공개되지 않는다');
  const photo=await fixture(t,'photo','image/png'),photoView=photo.service.get(photo.user,photo.id);
  assert.deepEqual(photoView.requirements.map(item=>[item.label,item.required,item.count]),[['완성 사진',true,5]]);
});

test('a promised file that is missing keeps the delivery from being published',async t=>{
  const f=await fixture(t,'s15');
  let view=f.act('use_approved',{requirementId:'video',label:'15초 본편'});view=f.confirmAll();
  const clean=view.checks.find(check=>check.id==='requirement:video-clean');
  assert.equal(clean.status,'missing');assert.equal(clean.text,'꼭 주는 파일을 담아 주세요.');assert.equal(view.canPublish,false);
  throwsStatus(()=>f.act('publish',{confirmed:true}),409);
  assert.equal(f.finals().length,0);assert.notEqual(f.store.get('clientProjects',f.id).stage,'delivered');
  f.upload('video-clean','15초 본편 자막 없는 판');view=f.confirmAll();
  assert.equal(view.checks.find(check=>check.id==='requirement:video-clean').status,'ready');assert.equal(view.canPublish,true);
});

test('a photo order needs all five photos before it can be published',async t=>{
  const f=await fixture(t,'photo','image/png');let view=f.service.get(f.user,f.id);
  assert.deepEqual(view.requirements.map(item=>[item.id,item.kind,item.required,item.count]),[['photos','image',true,5]]);
  for(let i=1;i<=4;i++)f.upload('photos',`완성 사진 ${i}`,'image/png');view=f.confirmAll();
  const photos=view.checks.find(check=>check.id==='requirement:photos');
  assert.equal(photos.status,'missing');assert.equal(photos.text,'5개 가운데 4개를 담았어요. 나머지도 담아 주세요.');assert.equal(view.canPublish,false);
  throwsStatus(()=>f.act('publish',{confirmed:true}),409);
  f.upload('photos','완성 사진 5','image/png');view=f.confirmAll();
  assert.equal(view.checks.find(check=>check.id==='requirement:photos').status,'ready');assert.equal(view.canPublish,true);
  f.act('publish',{confirmed:true});assert.equal(f.finals().length,5);assert.equal(f.finalEvents().length,1);
});

test('one publish of many files writes once, keeps the promised order and tells the customer once',async t=>{
  const f=await fixture(t,'s30');
  // 편집본과 자막 파일을 먼저 담아도 공개는 약속한 순서(30초 본편부터)로 올린다.
  f.upload('subtitle','한국어 자막','text/vtt');
  for(const [id,label] of [['cut6-clean','6초 편집본 자막 없는 판'],['cut6','6초 편집본'],['cut15-clean','15초 편집본 자막 없는 판'],['cut15','15초 편집본'],['video-clean','30초 본편 자막 없는 판']])f.upload(id,label);
  f.act('use_approved',{requirementId:'video',label:'30초 본편'});
  const ready=f.confirmAll(),before=ready.projectRevision;assert.equal(ready.canPublish,true);
  const done=f.act('publish',{confirmed:true});
  assert.equal(done.status,'delivered');assert.equal(done.projectRevision,before+1);assert.equal(done.deliveredVersionIds.length,7);
  assert.deepEqual(f.finals().map(version=>version.label),['30초 본편','30초 본편 자막 없는 판','15초 편집본','15초 편집본 자막 없는 판','6초 편집본','6초 편집본 자막 없는 판','한국어 자막']);
  const events=f.finalEvents();assert.equal(events.length,1);assert.equal(events[0].versionId,f.finals()[0].id);assert.deepEqual(events[0].audiences,['customer']);
  assert.equal(f.clientProjects.read(f.session.session).project.versions.filter(version=>version.kind==='final').length,7);
  throwsStatus(()=>f.act('publish',{confirmed:true}),409);assert.equal(f.finalEvents().length,1);
});

test('a project without a chosen product keeps the old three file kinds',async t=>{
  const f=await fixture(t,null),view=f.service.get(f.user,f.id);
  assert.deepEqual(view.requirements.map(item=>[item.id,item.required]),[['video',true],['subtitle',false],['thumbnail',false]]);
});
