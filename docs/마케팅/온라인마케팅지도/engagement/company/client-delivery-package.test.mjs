import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientDeliveryService} from './client-delivery.mjs';
import {customerFileName} from './pulse-translations.mjs';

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
  if(pack)store.put('clientProjects',created.id,{...stored,studio:{request:{status:'confirmed',answers:{package:pack},payment:{status:'confirmed'}}}});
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
  assert.deepEqual(longView.requirements.map(item=>[item.id,item.label,item.required]),[['video','본편(자막 있는 판)',true],['video-clean','본편(자막 없는 판)',true],['series2','시리즈 2편(자막 있는 판)',true],['series2-clean','시리즈 2편(자막 없는 판)',true],['series3','시리즈 3편(자막 있는 판)',true],['series3-clean','시리즈 3편(자막 없는 판)',true],['subtitle','자막 파일',false],['thumbnail','썸네일',false]]);
  for(const item of longView.requirements.filter(item=>item.id.startsWith('series')))assert.match(item.note,/60초 한 편이면 .*시리즈 칸 넷을 모두 빼/);
  const corp=await fixture(t,'corp'),corpView=corp.service.get(corp.user,corp.id);
  assert.deepEqual(corpView.requirements.map(item=>[item.label,item.required]),[['최종 영상',true],['자막',false],['썸네일',false]]);
  assert.match(corpView.requirements[0].note,/협의한 구성/);
  assert.equal(corpView.checks.find(check=>check.id==='requirement:video').status,'missing','기업 상품도 최종 영상 없이는 공개되지 않는다');
  const photo=await fixture(t,'photo','image/png'),photoView=photo.service.get(photo.user,photo.id);
  assert.deepEqual(photoView.requirements.map(item=>[item.label,item.required,item.count]),[['완성 사진',true,5]]);
});

// 칸의 이름으로 담은 완성본은 손님이 받는 파일 이름까지 그 이름을 따른다(12-19 리허설). 담은 뒤 고친 이름도 그대로 따른다.
test('the final and the file the client downloads carry the slot name, and a later rename is kept',async t=>{
  for(const renamed of ['','인스타 본편']){
    const f=await fixture(t,'s15'),slot=f.service.get(f.user,f.id).requirements[0];assert.equal(slot.label,'15초 본편(자막 있는 판)');
    const view=f.act('use_approved',{requirementId:slot.id,label:slot.label});assert.equal(view.items[0].label,slot.label);
    if(renamed)f.act('update_item',{itemId:view.items[0].id,label:renamed});
    const clean=f.upload('video-clean','15초 본편 자막 없는 판');f.act('update_item',{itemId:clean.items.find(entry=>entry.requirementId==='video-clean').id,label:'상세페이지용 15초'});
    f.confirmAll();f.act('publish',{confirmed:true});
    const row=f.store.get('clientProjects',f.id),name=renamed||'15초 본편(자막 있는 판)';assert.deepEqual(f.finals().map(version=>version.label),[name,'상세페이지용 15초']);
    assert.deepEqual(f.finals().map(version=>customerFileName(row,version)),[`합성 상품 납품_${name}.mp4`,'합성 상품 납품_상세페이지용 15초.mp4']);
  }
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

// 195 검수 GA7: 최종본 알림은 묶음의 첫 영상을 가리킨다. 담당자가 종류 순서를 자막, 영상으로 저장해 자막이 먼저 올라가도 알림은 영상으로 연다.
test('the final_ready notice opens the first video even when the saved kinds put subtitles first',async t=>{
  const f=await fixture(t,null);
  f.act('save_requirements',{requirements:[{id:'subtitle',kind:'subtitle',label:'자막',required:false,note:''},{id:'video',kind:'video',label:'최종 영상',required:true,note:''},{id:'thumbnail',kind:'image',label:'썸네일',required:false,note:''}]});
  f.upload('subtitle','한국어 자막','text/vtt');f.act('use_approved',{requirementId:'video',label:'최종 영상'});f.confirmAll();
  f.act('publish',{confirmed:true});
  const finals=f.finals();assert.deepEqual(finals.map(version=>version.label),['한국어 자막','최종 영상'],'공개는 저장한 종류 순서대로');
  const events=f.finalEvents();assert.equal(events.length,1);assert.equal(events[0].versionId,finals[1].id,'자막이 아니라 영상으로 연다');
});

test('a main film handed over as a link is still the file the notice opens, not the clean cut uploaded after it',async t=>{
  const f=await fixture(t,'s15');
  f.act('add_link',{requirementId:'video',label:'15초 본편',url:'https://example.test/main'});f.upload('video-clean','15초 본편 자막 없는 판');f.confirmAll();f.act('publish',{confirmed:true});
  const finals=f.finals();assert.deepEqual(finals.map(version=>[version.requirementId,!!version.media]),[['video',false],['video-clean',true]],'본편은 링크, 자막 없는 판은 올린 파일');
  const events=f.finalEvents();assert.equal(events.length,1);assert.equal(events[0].versionId,finals[0].id);
  // 본편 칸에 링크와 파일이 함께 있으면 바로 재생되는 파일로 연다.
  const both=await fixture(t,'s15');both.act('add_link',{requirementId:'video',label:'15초 본편 링크',url:'https://example.test/main'});both.upload('video','15초 본편');both.upload('video-clean','15초 본편 자막 없는 판');both.confirmAll();both.act('publish',{confirmed:true});
  assert.equal(both.finalEvents()[0].versionId,both.finals().find(version=>version.requirementId==='video'&&version.media).id);
});

// 195 검수 GA4: 손님이 고른 상품이 약속한 파일은 종류 저장으로 빼거나, 꼭 주지 않음으로 바꾸거나, 다른 형식으로 바꾸거나, 약속한 수보다 줄일 수 없다.
const kinds=list=>list.map(({id,kind,label,required,note,count})=>({id,kind,label,required,note,...(count!==undefined?{count}:{})}));
test('saving the file kinds cannot drop, loosen or shrink what the chosen product promised',async t=>{
  const photo=await fixture(t,'photo','image/png'),photoKinds=photo.service.get(photo.user,photo.id).requirements;
  // 409가 아니라 400: 작업실 납품 화면은 409를 「그사이 바뀐 게 있어」로 바꿔 보여, 왜 막혔는지 담당자가 못 본다.
  assert.throws(()=>photo.act('save_requirements',{requirements:kinds(photoKinds).map(item=>({...item,count:1}))}),error=>error.status===400&&/약속한 파일은 빼거나 줄일 수 없어요/.test(error.message));
  assert.equal(photo.service.get(photo.user,photo.id).requirements[0].count,5,'다섯 장 약속이 그대로다');
  // 늘리거나 이름 · 메모를 바꾸는 것은 된다.
  assert.equal(photo.act('save_requirements',{requirements:kinds(photoKinds).map(item=>({...item,count:6,note:'여섯 장'}))}).requirements[0].count,6);
  const film=await fixture(t,'s30'),list=film.service.get(film.user,film.id).requirements;
  throwsStatus(()=>film.act('save_requirements',{requirements:kinds(list.filter(item=>item.id!=='cut6-clean'))}),400);
  throwsStatus(()=>film.act('save_requirements',{requirements:kinds(list).map(item=>item.id==='video-clean'?{...item,required:false}:item)}),400);
  throwsStatus(()=>film.act('save_requirements',{requirements:kinds(list).map(item=>item.id==='cut15'?{...item,kind:'image'}:item)}),400);
  assert.deepEqual(film.service.get(film.user,film.id).requirements,list,'거절한 저장은 아무것도 바꾸지 않는다');
  // 약속에 없는 종류(자막 파일 · 썸네일)는 지금처럼 빼거나 바꿀 수 있다.
  const saved=film.act('save_requirements',{requirements:kinds(list.filter(item=>item.id!=='thumbnail')).map(item=>item.id==='subtitle'?{...item,required:true}:item)});
  assert.deepEqual(saved.requirements.map(item=>[item.id,item.required]),[['video',true],['video-clean',true],['cut15',true],['cut15-clean',true],['cut6',true],['cut6-clean',true],['subtitle',true]]);
});

test('an older draft saved before the product promise keeps working, but what it already promises stays',async t=>{
  const f=await fixture(t,'s15'),view=f.service.get(f.user,f.id);
  // 상품 약속 전에 만든 초안: 옛 세 종류(최종 영상 · 자막 · 썸네일)만 있다.
  f.store.put('clientDeliveryDrafts',`${f.id}:${view.approvedPreview.id}`,{schema:1,projectId:f.id,approvedPreviewId:view.approvedPreview.id,draftRevision:3,requirements:[{id:'video',kind:'video',label:'최종 영상',required:true,note:''},{id:'subtitle',kind:'subtitle',label:'자막',required:false,note:''},{id:'thumbnail',kind:'image',label:'썸네일',required:false,note:''}],items:[],guide:null,guideEdited:false,deliveredVersionIds:[]});
  const old=f.service.get(f.user,f.id).requirements;
  assert.deepEqual(f.act('save_requirements',{requirements:kinds(old).map(item=>item.id==='subtitle'?{...item,label:'한국어 자막'}:item)}).requirements.map(item=>item.label),['최종 영상','한국어 자막','썸네일'],'자막 없는 판을 아직 안 담은 옛 초안도 저장된다');
  throwsStatus(()=>f.act('save_requirements',{requirements:kinds(f.service.get(f.user,f.id).requirements).map(item=>item.id==='video'?{...item,required:false}:item)}),400);
});

// 195 검수 GC6: 공개한 최종본마다 어느 약속 파일인지(requirementId)를 남긴다. 납품 메일과 방 화면은 이것으로 자막 없는 판을 실제로 줬는지 본다.
test('each published final remembers which promised file it is',async t=>{
  const f=await fixture(t,'s15');
  f.act('use_approved',{requirementId:'video',label:'15초 본편'});f.upload('video-clean','15초 본편 클린');f.confirmAll();
  f.act('publish',{confirmed:true});
  assert.deepEqual(f.finals().map(version=>version.requirementId),['video','video-clean']);
  assert.deepEqual(f.clientProjects.read(f.session.session).project.versions.filter(version=>version.kind==='final').map(version=>version.requirementId),['video','video-clean'],'손님 보기에도 실린다');
  // 다른 꼴의 종류 이름은 받지 않는다.
  throwsStatus(()=>f.clientProjects.addFinals(f.user,f.id,{revision:f.store.get('clientProjects',f.id).revision,files:[{label:'추가 파일',url:'https://example.com/extra',guide:'안내',requirementId:'../Video',media:null}]}),400);
});

// 195 검수 GA3: 60초 상품은 한 편이거나 시리즈 세 편이고, 어느 쪽인지 적힌 기록이 없다. 세 편을 모두 꼭 주는 파일로 두고, 한 편이면 담당자가 시리즈 칸을 빼서 정한다.
test('a 60-second series cannot go out with only the first film, and a single film is a decision staff make on purpose',async t=>{
  const series=await fixture(t,'s60');
  series.act('use_approved',{requirementId:'video',label:'1편'});series.upload('video-clean','1편 자막 없는 판');
  let view=series.confirmAll();
  assert.equal(view.checks.find(check=>check.id==='requirement:series2').status,'missing');assert.equal(view.canPublish,false,'첫 편 두 판만으로는 공개되지 않는다');
  throwsStatus(()=>series.act('publish',{confirmed:true}),409);assert.equal(series.finals().length,0);
  for(const [id,label] of [['series3-clean','3편 자막 없는 판'],['series2','2편'],['series2-clean','2편 자막 없는 판']])series.upload(id,label);
  assert.equal(series.confirmAll().canPublish,false,'세 편 가운데 한 파일이 빠져도 막는다');
  series.upload('series3','3편');view=series.confirmAll();assert.equal(view.canPublish,true);series.act('publish',{confirmed:true});
  assert.deepEqual(series.finals().map(version=>version.requirementId),['video','video-clean','series2','series2-clean','series3','series3-clean'],'편 순서대로 올라간다');
  // 시리즈 칸은 넷을 모두 두거나 모두 뺀다. 몇 칸만 빼거나 꼭 주지 않음으로 바꾸면 세 편 가운데 하나가 조용히 빠진다.
  const single=await fixture(t,'s60'),list=single.service.get(single.user,single.id).requirements,save=rows=>single.act('save_requirements',{requirements:kinds(rows)});
  assert.throws(()=>save(list.filter(item=>item.id!=='series3-clean')),error=>error.status===400&&/시리즈 칸을 모두 두고/.test(error.message));
  throwsStatus(()=>save(list.map(item=>item.id.startsWith('series')?{...item,required:false}:item)),400);
  throwsStatus(()=>save(list.filter(item=>item.id!=='video-clean'&&!item.id.startsWith('series'))),400);
  assert.deepEqual(single.service.get(single.user,single.id).requirements,list);
  save(list.filter(item=>!item.id.startsWith('series')));
  single.act('use_approved',{requirementId:'video',label:'60초 본편'});assert.equal(single.confirmAll().canPublish,false,'자막 없는 판은 한 편이어도 약속이다');
  single.upload('video-clean','60초 본편 자막 없는 판');assert.equal(single.confirmAll().canPublish,true);
  single.act('publish',{confirmed:true});assert.deepEqual(single.finals().map(version=>version.requirementId),['video','video-clean']);
});

// 195 검수 GA5: 약속한 파일이 여럿인 상품에 최종본 한 파일만 바로 올리면, 손님에게 「최종본이 왔어요」가 가고 그 시안의 납품 준비가 잠겨 나머지를 담지 못한다. 고친 시안을 다시 승인한 뒤의 납품도 같다.
test('a product that promises several files is delivered as one checked bundle for every approved preview',async t=>{
  const direct=(f,label,type='video/mp4')=>f.clientProjects.addVersion(f.user,f.id,{revision:f.store.get('clientProjects',f.id).revision,kind:'final',label,guide:'사용 안내'},metadata(type));
  for(const [pack,type] of [['s15','video/mp4'],['s30','video/mp4'],['s60','video/mp4'],['photo','image/png']]){
    const f=await fixture(t,pack,type),before=f.store.get('clientProjects',f.id);
    assert.throws(()=>direct(f,'한 파일만',type),error=>error.status===409&&/「납품」에서 모두 담아/.test(error.message),pack);
    assert.deepEqual(f.store.get('clientProjects',f.id),before,pack+': 아무것도 저장되지 않고 손님 알림도 없다');
    assert.equal(f.service.get(f.user,f.id).canEdit,true,pack+': 납품 준비는 그대로 열려 있다');
  }
  // 약속한 파일을 「납품」으로 한 번에 보낸 뒤에는 더 줄 파일을 바로 올릴 수 있다. 시안은 언제나 바로 올린다.
  const f=await fixture(t,'s15'),deliver=label=>{f.act('use_approved',{requirementId:'video',label});f.upload('video-clean',label+' 클린');f.confirmAll();f.act('publish',{confirmed:true});};
  deliver('15초 본편');direct(f,'매장 화면용 16:9');assert.deepEqual(f.finals().map(version=>version.label),['15초 본편','15초 본편 클린','매장 화면용 16:9']);
  f.clientProjects.addVersion(f.user,f.id,{revision:f.store.get('clientProjects',f.id).revision,kind:'preview',label:'고친 시안'},metadata());assert.equal(f.store.get('clientProjects',f.id).stage,'review');
  // 고친 시안을 다시 승인하면 그 납품도 모두 담아 한 번에 보낸다. 앞 시안의 최종본이 있다고 한 파일만 나가지 않는다.
  const row=f.clientProjects.project(f.user,f.id),sent=f.finalEvents().length;f.clientProjects.customerAction(f.session.session,f.session.csrf,{revision:row.revision,action:'approve',versionId:row.versions.at(-1).id});
  assert.throws(()=>direct(f,'고친 본편만'),error=>error.status===409&&/「납품」에서 모두 담아/.test(error.message));
  assert.equal(f.finalEvents().length,sent,'손님 알림도 없다');assert.equal(f.service.get(f.user,f.id).canEdit,true,'고친 시안의 납품 준비가 열려 있다');
  deliver('고친 15초 본편');direct(f,'고친 매장 화면용 16:9');assert.deepEqual(f.finals().slice(3).map(version=>version.label),['고친 15초 본편','고친 15초 본편 클린','고친 매장 화면용 16:9']);
  // 구성을 협의하는 기업 상품과 상품이 없는 프로젝트는 지금처럼 바로 올린다.
  for(const pack of ['corp',null]){const one=await fixture(t,pack);direct(one,'최종 영상');assert.equal(one.finals().length,1,String(pack));assert.equal(one.store.get('clientProjects',one.id).stage,'delivered');}
});

// 195 재검수 GA2: 승인한 시안 하나나 링크 하나를 자막 있는 판과 없는 판에 함께 담으면 한 판만 주고 두 판을 준 것으로 남는다.
test('one file or one link cannot stand for two promised files',async t=>{
  const check=(view,id)=>view.checks.find(item=>item.id===id);
  const f=await fixture(t,'s15');
  f.act('use_approved',{requirementId:'video',label:'15초 본편'});f.act('use_approved',{requirementId:'video-clean',label:'15초 본편 자막 없는 판'});
  let view=f.confirmAll();const wrong=view.items.find(item=>item.requirementId==='video-clean');
  assert.equal(check(view,'requirement:video').status,'ready','앞 종류가 그 파일을 갖는다');
  assert.equal(check(view,'requirement:video-clean').status,'missing');assert.match(check(view,'requirement:video-clean').text,/이미 담은 것과 같은 파일이에요/);
  assert.equal(view.canPublish,false);throwsStatus(()=>f.act('publish',{confirmed:true}),409);assert.equal(f.finals().length,0);
  // 자막 없는 판을 따로 담아도 잘못 담은 줄이 남아 있으면 손님이 같은 영상을 두 이름으로 받는다. 빼야 보일 수 있다.
  f.upload('video-clean','15초 본편 클린');view=f.confirmAll();
  assert.equal(check(view,'requirement:video-clean').status,'ready');assert.equal(check(view,'item:'+wrong.id).status,'missing');assert.equal(view.canPublish,false);
  f.act('remove_item',{itemId:wrong.id});view=f.confirmAll();assert.equal(view.canPublish,true);f.act('publish',{confirmed:true});
  assert.deepEqual(f.finals().map(version=>version.label),['15초 본편','15초 본편 클린']);
  // 링크도 같다. 다른 주소면 된다.
  const link=await fixture(t,'s15');
  link.act('add_link',{requirementId:'video',label:'본편',url:'https://example.test/main'});link.act('add_link',{requirementId:'video-clean',label:'클린',url:'https://example.test/main'});
  view=link.confirmAll();assert.equal(check(view,'requirement:video-clean').status,'missing');assert.equal(view.canPublish,false);
  link.act('remove_item',{itemId:view.items.find(item=>item.requirementId==='video-clean').id});link.act('add_link',{requirementId:'video-clean',label:'클린',url:'https://example.test/clean'});
  assert.equal(link.confirmAll().canPublish,true);
  // 꼭 주지 않는 종류에 같은 링크(자료를 모은 폴더 등)를 함께 적는 것은 막지 않는다.
  const folder=await fixture(t,null);folder.act('add_link',{requirementId:'video',label:'최종 영상',url:'https://example.test/folder'});folder.act('add_link',{requirementId:'subtitle',label:'자막',url:'https://example.test/folder'});
  assert.equal(folder.confirmAll().canPublish,true);
});

// 195 재검수 GA3: 시리즈 칸 넷을 모두 뺀 뒤(한 편으로 정함) 한 칸만 되살리면 나머지 세 칸이 빠진 채 공개될 수 있다.
test('bringing a series back means all four series files, not one of them',async t=>{
  const f=await fixture(t,'s60'),list=f.service.get(f.user,f.id).requirements,single=list.filter(item=>!item.id.startsWith('series')),save=rows=>f.act('save_requirements',{requirements:kinds(rows)});
  save(single);
  for(const back of [['series2'],['series2','series2-clean'],['series2','series2-clean','series3']])assert.throws(()=>save(list.filter(item=>!item.id.startsWith('series')||back.includes(item.id))),error=>error.status===400&&/시리즈 칸을 모두 두고/.test(error.message),back.join());
  throwsStatus(()=>save(list.map(item=>item.id==='series3-clean'?{...item,required:false}:item)),400);
  assert.deepEqual(f.service.get(f.user,f.id).requirements,single,'거절한 저장은 아무것도 바꾸지 않는다');
  assert.equal(save(list).requirements.filter(item=>item.id.startsWith('series')).length,4,'넷을 함께 되살리는 것은 된다');
  assert.equal(save(single).requirements.some(item=>item.id.startsWith('series')),false,'다시 모두 빼는 것도 된다');
});

// 195 재검수 GA4: 이 규칙이 생기기 전에 약속한 칸을 꼭 주지 않음으로 저장해 둔 초안도 상관없는 변경은 저장된다. 지금 지키는 약속은 그대로 막는다.
test('a draft with an already loosened promise still saves unrelated changes',async t=>{
  const loosened=async(pack,ids)=>{
    const f=await fixture(t,pack),view=f.service.get(f.user,f.id),requirements=kinds(view.requirements).map(item=>ids.includes(item.id)?{...item,required:false}:item);
    f.store.put('clientDeliveryDrafts',`${f.id}:${view.approvedPreview.id}`,{schema:1,projectId:f.id,approvedPreviewId:view.approvedPreview.id,draftRevision:3,requirements,items:[],guide:null,guideEdited:false,deliveredVersionIds:[]});
    return {f,requirements,save:rows=>f.act('save_requirements',{requirements:rows}).requirements};
  };
  const film=await loosened('s15',['video-clean']),rename=rows=>rows.map(item=>item.id==='subtitle'?{...item,label:'한국어 자막'}:item);
  assert.equal(film.save(rename(film.requirements)).find(item=>item.id==='subtitle').label,'한국어 자막');
  throwsStatus(()=>film.save(film.requirements.map(item=>item.id==='video'?{...item,required:false}:item)),400);
  assert.equal(film.save(film.requirements.map(item=>({...item,required:item.id.startsWith('video')}))).find(item=>item.id==='video-clean').required,true,'약속대로 되돌리는 것은 된다');
  throwsStatus(()=>film.save(film.requirements),400);
  const series=await loosened('s60',['series3','series3-clean']);
  assert.equal(series.save(rename(series.requirements)).find(item=>item.id==='subtitle').label,'한국어 자막','시리즈 칸을 건드리지 않은 저장');
  throwsStatus(()=>series.save(series.requirements.map(item=>item.id==='series2'?{...item,required:false}:item)),400);
});

// 195 재검수 GA5: 꼭 주는 수를 모두 더한 값이 담을 수 있는 40개를 넘으면 그 목록은 끝내 채울 수 없다.
test('promised counts cannot add up to more files than one delivery can hold',async t=>{
  const f=await fixture(t,'photo','image/png'),photos={...kinds(f.service.get(f.user,f.id).requirements)[0],count:30},detail=extra=>({id:'detail',kind:'image',label:'상세 사진',required:true,note:'',count:11,...extra});
  assert.throws(()=>f.act('save_requirements',{requirements:[photos,detail()]}),error=>error.status===400&&/모두 더해 40개까지/.test(error.message));
  assert.equal(f.service.get(f.user,f.id).requirements[0].count,5);
  assert.equal(f.act('save_requirements',{requirements:[photos,detail({required:false})]}).requirements.length,2,'꼭 주지 않는 종류는 더하지 않는다');
  assert.equal(f.act('save_requirements',{requirements:[photos,detail({count:10})]}).requirements[1].count,10,'딱 40개까지');
});

// 195 셋째 검수 GA1: 약속보다 적게 저장해 둔 초안에서 남은 수를 더 줄이지 못한다. 앞뒤 목록의 모든 짝을 돌려, 막히는 저장은 보장하던 수가 줄어드는 저장과 정확히 같은지 본다.
test('a save is refused exactly when it lowers what the draft already guaranteed',async t=>{
  const f=await fixture(t,'photo','image/png'),view=f.service.get(f.user,f.id),photos=kinds(view.requirements)[0],key=`${f.id}:${view.approvedPreview.id}`,other={id:'detail',kind:'image',label:'상세 사진',required:false,note:''};
  // 칸이 없음, 다른 형식, 꼭 주지 않음(5장), 꼭 줌 1장부터 6장까지. 괄호 안은 약속 다섯 장 가운데 보장하는 수다.
  const states=[[null,0],[{...photos,kind:'video'},0],[{...photos,required:false,count:5},0],...[1,2,3,4,5,6].map(count=>[{...photos,count},Math.min(count,5)])];let refused=0;
  for(const [before,had] of states)for(const [next,keeps] of states){
    const list=item=>item?[item,other]:[other];
    f.store.put('clientDeliveryDrafts',key,{schema:1,projectId:f.id,approvedPreviewId:view.approvedPreview.id,draftRevision:3,requirements:list(before),items:[],guide:null,guideEdited:false,deliveredVersionIds:[]});
    const save=()=>f.act('save_requirements',{requirements:list(next).map(item=>({...item,note:'메모만 고침'}))}),name=JSON.stringify([before&&[before.kind,before.required,before.count],next&&[next.kind,next.required,next.count]]);
    if(keeps<had){refused++;assert.throws(save,error=>error.status===400&&/빼거나 줄일 수 없어요/.test(error.message),name);}
    else assert.equal(save().requirements.at(-1).note,'메모만 고침',name);
  }
  assert.equal(refused,states.flatMap(([,had])=>states.filter(([,keeps])=>keeps<had)).length);assert.ok(refused>20);
});

// 195 핵심 검수 GA1: 결제 문은 확정한 의뢰만이 아니라 접수했거나 되묻는 중인 의뢰에도 선다. 결제를 확인하기 전에는 시안도 최종본도 나가지 않고, 크몽 선결제처럼 먼저 확인된 결제는 그대로 지난다.
test('no preview or final goes out before the payment of a sent request is confirmed',async t=>{
  const f=await fixture(t,'corp'),stored=()=>f.store.get('clientProjects',f.id),put=request=>{const row=stored();f.store.put('clientProjects',f.id,{...row,studio:{...row.studio,request:{...row.studio.request,...request}}});};
  const send=kind=>f.clientProjects.addVersion(f.user,f.id,{revision:stored().revision,kind,label:'새 파일',...(kind==='final'?{guide:'안내'}:{})},metadata()).project;
  // 납품 준비를 다 해 둔 뒤 환불한 때도 같다.
  f.act('use_approved',{requirementId:'video',label:'최종 영상'});assert.equal(f.confirmAll().canPublish,true);
  for(const status of ['submitted','asking','confirmed'])for(const payment of [undefined,{status:'requested'},{status:'cancelled'}]){
    put({status,payment});const before=stored(),name=[status,payment?.status||'결제 기록 없음'].join(' · '),refused=error=>error.status===409&&(status==='confirmed'?/^결제를 확인한 뒤에 시안을/:/^의뢰서와 결제를 확인한 뒤에 시안을/).test(error.message);
    for(const kind of ['preview','final'])assert.throws(()=>send(kind),refused,name+' · '+kind);
    assert.throws(()=>f.act('publish',{confirmed:true}),refused,name+' · 납품');
    assert.deepEqual(stored(),before,name+': 아무것도 저장되지 않는다');
  }
  assert.equal(f.finalEvents().length,0,'손님 알림도 없다');
  for(const status of ['submitted','asking','confirmed']){put({status,payment:{status:'confirmed'}});assert.equal(send('preview').versions.at(-1).kind,'preview',status);}
  // 손님이 아직 쓰는 중인 프로젝트와 의뢰서가 없는 프로젝트는 지금처럼 올린다.
  put({status:'writing',payment:undefined});assert.equal(send('preview').versions.at(-1).label,'새 파일');
  const plain=await fixture(t,null);assert.equal(plain.clientProjects.addVersion(plain.user,plain.id,{revision:plain.store.get('clientProjects',plain.id).revision,kind:'preview',label:'둘째 시안'},metadata()).project.versions.length,2);
});

// 195 핵심 검수 GA2: 승인한 시안을 그대로 본편으로 담으면 시안과 최종본이 같은 파일을 쓴다. 손님이 받는 이름은 최종본의 이름이다.
test('an approved preview delivered as the final downloads under the final name',async t=>{
  const f=await fixture(t,'s15'),name=id=>f.clientProjects.customerMedia(f.session.session,id).fileName,preview=f.store.get('clientProjects',f.id).versions[0];
  assert.equal(name(preview.media.id),'합성 상품 납품_고객 확인 시안.mp4');
  f.act('use_approved',{requirementId:'video',label:'15초 본편'});f.upload('video-clean','15초 본편 자막 없는 판');f.confirmAll();f.act('publish',{confirmed:true});
  assert.equal(f.finals()[0].media.id,preview.media.id,'같은 파일이다');
  assert.deepEqual(f.finals().map(version=>name(version.media.id)),['합성 상품 납품_15초 본편.mp4','합성 상품 납품_15초 본편 자막 없는 판.mp4']);
  // 화면이 보여 주는 이름과 받는 이름이 같다.
  const shown=f.clientProjects.read(f.session.session).project.versions.filter(version=>version.kind==='final').map(version=>version.media.fileName);assert.deepEqual(shown,f.finals().map(version=>name(version.media.id)));
});

// 195 핵심 검수 GA3: 본편 칸에 그림만 담고 영상을 다른 칸에 담은 묶음은 그림이 아니라 영상으로 연다.
test('the notice opens the film when only a picture sits in the main file kind',async t=>{
  const f=await fixture(t,null,'image/png');
  f.act('save_requirements',{requirements:[{id:'video',kind:'image',label:'대표 그림',required:true,note:''},{id:'film',kind:'video',label:'영상',required:true,note:''}]});
  f.act('use_approved',{requirementId:'video',label:'대표 그림'});f.upload('film','매장 영상');f.confirmAll();f.act('publish',{confirmed:true});
  const finals=f.finals();assert.deepEqual(finals.map(version=>[version.requirementId,version.media.mimeType]),[['video','image/png'],['film','video/mp4']]);
  assert.deepEqual(f.finalEvents().map(event=>event.versionId),[finals[1].id]);
});
