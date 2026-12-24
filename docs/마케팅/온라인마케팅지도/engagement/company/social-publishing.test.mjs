import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createSocialPublishingService} from './social-publishing.mjs';
import {createSocialMarketingService} from './social-marketing.mjs';

async function fixture(t,providerOptions={}){
  const directory=await mkdtemp(join(tmpdir(),'synk-social-publish-')),store=new Store(directory),users={};
  for(const [id,role,teamId] of [['admin','admin',null],['manager','manager','a'],['writer','member','a'],['viewer','viewer','a'],['other','manager','b']])users[id]=store.createUser({email:id+'@social.test',name:id,role,teamId});
  for(const id of ['a','b'])store.put('teams',id,{id,active:true});
  store.put('channels','yt',{id:'yt',displayName:'합성 유튜브',platform:'youtube',active:true,teamId:'a',ownerIds:[users.writer.id],connectionVersion:1});
  store.put('channels','ig',{id:'ig',platform:'instagram',active:true,teamId:'a',ownerIds:[users.writer.id],connectionVersion:1});
  let time='2026-10-13T00:00:00.000Z',sends=[],outcomes=[];
  const provider={capability:()=>({mode:'automatic',canPublish:true,formats:['post','video','reel'],maxTextLength:5000,maxMediaCount:10}),publish:async args=>{sends.push(args);return {status:'published',url:args.channel.id==='yt'?'https://www.youtube.com/watch?v=abcdefghijk':'https://www.instagram.com/p/ABCDE/',publishedAt:time};},status:async()=>({status:'unknown',message:'아직 확인 중'}),...providerOptions};
  const service=createSocialPublishingService({store,clock:()=>time,provider,onPublished:async value=>{outcomes.push(value);return {performanceEntryId:'performance-'+value.job.id};}});
  t.after(async()=>{await service.close();store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});
  const input=(extra={})=>({title:'합성 듣기 콘텐츠',body:'확정된 교육 원고',purpose:'짧은 지시 듣기',language:'ko',brandId:'synk',category:'기초',campaignId:'launch',topikArea:'TOPIK I 듣기',variants:[{channelId:'yt',text:'첫 게시문',format:'video'}],...extra});
  const create=(extra={})=>service.savePost(users.writer,input(extra)).post;
  const approve=post=>service.action(users.manager,post.id,{revision:post.revision,action:'approve'}).post;
  const schedule=(post,extra={})=>service.action(users.manager,post.id,{revision:post.revision,action:'schedule',scheduledAt:time,timezone:'Asia/Seoul',...extra}).jobs;
  return {directory,store,users,service,provider,input,create,approve,schedule,sends,outcomes,setTime:value=>time=value,now:()=>time};
}

test('YouTube 제목·설명 언어·영상 언어·카테고리 옵션은 언어 코드·숫자 ID로만 받는다(2026-10-21)',async t=>{
  const f=await fixture(t),yt=options=>({variants:[{channelId:'yt',format:'shorts',text:'문구',options:{privacy:'public',madeForKids:false,...options}}]});
  const post=f.create(yt({language:'ko',audioLanguage:'en',categoryId:'22'}));
  assert.deepEqual([post.variants[0].options.language,post.variants[0].options.audioLanguage,post.variants[0].options.categoryId],['ko','en','22']);
  assert.equal(f.create(yt({categoryId:27})).variants[0].options.categoryId,'27','숫자로 와도 글자 ID로 둔다');
  for(const bad of [{language:'Korean'},{audioLanguage:'ko_KR'},{categoryId:'abc'},{categoryId:'0'}])assert.throws(()=>f.create(yt(bad)),{status:400},JSON.stringify(bad));
  // 글자 수만 맞고 하위 태그 종류·순서가 틀린 꼴(숫자 두 자리 지역 · 지역 중복 · 지역 뒤 문자 체계)도 막는다(10-23 GPT 검수).
  for(const bad of ['ko-12','en-US-US','ko-KR-Hans'])for(const key of ['language','audioLanguage'])assert.throws(()=>f.create(yt({[key]:bad})),{status:400},key+' '+bad);
  for(const good of ['en-US','zh-Hant','zh-Hans-CN','es-419','sr-Latn'])assert.equal(f.create(yt({language:good})).variants[0].options.language,good,good);
});

const cells=(count,start=1,ko='한')=>Object.fromEntries(Array.from({length:count},(_,i)=>[String(i+start),{ko,mn:'Хан'}]));
const birthdayTable=()=>({months:cells(12),lastDigits:cells(10,0,'지우')});

test('생일표와 참여 유형은 승인 내용이며 발행 당시 값이 두 조회 경로에 남는다',async t=>{
  const f=await fixture(t);
  const save=(p,patch)=>f.service.savePost(f.users.writer,{revision:p.revision,...patch},p.id).post;
  const legacy=f.approve(f.create());
  for(const key of ['koreanNamePost','birthdayKoreanNameTable'])assert.equal(Object.hasOwn(legacy,key),false);
  const flagged=save(legacy,{koreanNamePost:false});
  assert.equal(flagged.contentVersion,legacy.contentVersion+1);
  assert.equal(flagged.approval,null);
  const [disabled]=f.schedule(f.approve(flagged));
  assert.equal(disabled.contentSummary.koreanNamePost,false);
  assert.equal(disabled.handoff.koreanNamePost,false);
  assert.equal(Object.hasOwn(disabled.handoff,'birthdayKoreanNameTable'),false);
  const table=birthdayTable();
  let post=f.approve(f.create({koreanNamePost:true,birthdayKoreanNameTable:table}));
  const [job]=f.schedule(post);
  await f.service.tick();
  assert.equal(f.store.get('socialPublishJobs',job.id).status,'published');
  table.months[1].ko='김';
  job.contentSummary.birthdayKoreanNameTable.months[1].ko='최';
  assert.equal(job.handoff.birthdayKoreanNameTable.months[1].ko,'한');
  const unchanged=save(post,{});
  assert.deepEqual(unchanged.approval,post.approval);
  assert.deepEqual(unchanged.birthdayKoreanNameTable,birthdayTable());
  assert.equal(unchanged.koreanNamePost,true);
  assert.throws(()=>save(unchanged,{birthdayKoreanNameTable:null}),{status:400});
  assert.throws(()=>save(unchanged,{nameRequestPost:true}),{status:400});
  post=save(unchanged,{birthdayKoreanNameTable:table});
  assert.equal(post.approval,null);
  assert.equal(post.contentVersion,unchanged.contentVersion+1);
  assert.deepEqual(post.birthdayKoreanNameTable,table);
  const off=save(f.approve(post),{koreanNamePost:false});
  assert.equal(off.approval,null);
  assert.equal(off.contentVersion,post.contentVersion+1);
  assert.equal(off.koreanNamePost,false);
  assert.equal(Object.hasOwn(off,'birthdayKoreanNameTable'),false);
  const view=f.service.get(f.users.writer,post.id).jobs[0];
  for(const item of [view.contentSummary,view.handoff,f.store.get('socialPublishJobs',job.id).snapshot.post]){
    assert.equal(item.koreanNamePost,true);
    assert.deepEqual(item.birthdayKoreanNameTable,birthdayTable());
  }
  const days={days:cells(31),months:cells(12)};
  days.days[31]={ko:'수아'};
  const full=save(off,{koreanNamePost:true,birthdayKoreanNameTable:days});
  assert.deepEqual(Object.keys(full.birthdayKoreanNameTable),['months','days']);
  assert.equal(Object.hasOwn(save(full,{koreanNamePost:false,birthdayKoreanNameTable:null}),'birthdayKoreanNameTable'),false);
});

test('생일표의 키, 표기, 참여 유형 조합을 저장 전에 검사한다',async t=>{
  const f=await fixture(t),table=birthdayTable();
  for(const bad of [null,undefined,1,'false',{}])assert.throws(()=>f.create({koreanNamePost:bad}),{status:400});
  for(const bad of [null,undefined,[],new Date(),Object.create(table),{}, {months:cells(12)},
    {...table,months:cells(11)}, {...table,months:{...cells(11,2),'01':{ko:'김'}}},
    {...table,lastDigits:{...cells(9),'00':{ko:'김'}}}, {...table,days:cells(31)},
    {months:cells(12),days:cells(30)}, {months:cells(12),days:{...cells(30,2),'01':{ko:'김'}}},
    {...table,extra:1}, {...table,lastDigits:cells(11,0)},
    ...[null,[],Object.create({ko:'김'}),{ko:'가나다'},{ko:'A'},{ko:1},{ko:'김',mn:'Kim'},{ko:'김',mn:null},
      {ko:'김',mn:'а'.repeat(17)},{ko:'한',other:true}].map(cell=>({...table,months:{...table.months,1:cell}}))
  ])assert.throws(()=>f.create({koreanNamePost:true,birthdayKoreanNameTable:bad}),{status:400});
  assert.throws(()=>f.create({koreanNamePost:true}),{status:400});
  for(const flags of [{},{koreanNamePost:false},{nameRequestPost:true},{dateRequestPost:true}])
    assert.throws(()=>f.create({...flags,birthdayKoreanNameTable:table}),{
      status:400,message:'생일 이름표는 생일 한국 이름 게시물(koreanNamePost: true)에만 저장할 수 있어요.'
    });
  assert.throws(()=>f.create({nameRequestPost:true,dateRequestPost:true}),{status:400});
  for(const key of ['dateRequestPost','nameRequestPost'])
    assert.throws(()=>f.create({[key]:true,koreanNamePost:true,birthdayKoreanNameTable:table}),{status:400});
});

test('new drafts canonicalize omitted performance formats and preserve explicit package detail on edits',async t=>{
  const f=await fixture(t);
  for(const [channelId,format,expected] of [['yt','video','youtube-video'],['yt','shorts','youtube-shorts'],['ig','reel','instagram-reels'],['ig','image','image']]){
    const post=f.create({variants:[{channelId,format,text:'확정 문구'}]});
    assert.equal(post.variants[0].publicationFormat,expected);
  }
  const specific=f.create({source:{packageId:'package'},variants:[{channelId:'yt',format:'video',publicationFormat:'youtube-shorts',text:'패키지 상세 분류'}]});
  const edited=f.service.savePost(f.users.writer,{revision:specific.revision,body:'본문만 수정'},specific.id).post;
  assert.equal(edited.variants[0].publicationFormat,'youtube-shorts');
});
test('fixed DM validity constrains scheduling, rescheduling and delayed execution',async t=>{
  const f=await fixture(t),start=Date.now()+60000,end=start+120000;
  f.setTime(new Date(start).toISOString());f.store.put('channels','ig',{...f.store.get('channels','ig'),externalId:'100001'});
  const dm={account_id:'100001',title:'기간 자료',keyword:'자료',message:'승인한 기간 안내',duration_mode:'fixed',ends_at:new Date(end).toISOString(),
    resource:{kind:'url',url:'https://synk.im/builds/manual/',folder_id:'fixture_campaign_folder',library_root:'fixture_library_root'}};
  const post=f.approve(f.create({variants:[{channelId:'ig',text:'자료 안내',format:'post',dm}]}));
  assert.throws(()=>f.schedule(post,{scheduledAt:new Date(end).toISOString()}),/DM.*만료/);
  const [job]=f.schedule(post);
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{action:'reschedule',scheduledAt:new Date(end).toISOString()}),/DM.*만료/);
  assert.throws(()=>f.service.rescheduleApply(f.users.manager,{changes:[{jobId:job.id,from:job.scheduledAt,to:new Date(end).toISOString(),updatedAt:job.updatedAt}]}),/DM.*만료/);
  f.setTime(new Date(end+1).toISOString());await f.service.tick();
  assert.equal(f.sends.length,0);assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed');
  assert.equal(f.store.get('socialPublishJobs',job.id).errorCode,'DM_MATERIAL_EXPIRED');
  assert.match(f.store.get('socialPublishJobs',job.id).message,/제공 기간이 끝났어요/);
});

test('bulk imports and source rules use canonical performance formats when inputs omit them',async t=>{
  const f=await fixture(t),rows=[f.input(),f.input({variants:[{channelId:'ig',format:'reel',text:'릴스 원문'}]})];
  const imported=f.service.bulkImport(f.users.writer,{rows,importKey:'canonical-formats'});
  assert.deepEqual(imported.posts.map(post=>post.variants[0].publicationFormat),['youtube-video','instagram-reels']);
  const rule=f.service.saveRule(f.users.manager,{title:'확정본',sourceId:'studio',scope:'all',channelIds:['yt','ig'],enabled:true,delayMinutes:0}).rule;
  const result=f.service.ingestSource(f.users.manager,{confirmed:true,sourceId:'studio',eventId:'canonical-source',ruleId:rule.id,post:{title:'확정본',body:'본문',variants:[{channelId:'yt',format:'shorts'},{channelId:'ig',format:'reel'}]}});
  const post=f.service.get(f.users.manager,result.results[0].postId).post;
  assert.deepEqual(post.variants.map(variant=>variant.publicationFormat),['youtube-shorts','instagram-reels']);
  assert.equal(post.status,'draft');assert.equal(f.store.all('socialPublishJobs').length,0);
});

test('approval is required across API paths, immutable snapshots persist and repeated scheduling publishes once',async t=>{
  const f=await fixture(t),draft=f.create();assert.throws(()=>f.schedule(draft),{status:409});
  assert.throws(()=>f.service.action(f.users.writer,draft.id,{revision:1,action:'approve'}),{status:403});
  const approved=f.approve(draft),jobs=f.schedule(approved);assert.equal(f.schedule(approved)[0].id,jobs[0].id);
  const mirror=new Store(f.directory);try{assert.equal(mirror.get('socialPublishJobs',jobs[0].id).snapshot.variant.text,'첫 게시문');}finally{mirror.close();}
  await f.service.tick();await f.service.tick();assert.equal(f.sends.length,1);assert.equal(f.outcomes.length,1);const job=f.service.get(f.users.manager,draft.id).jobs[0];assert.equal(job.status,'published');assert.equal(job.publicVerifiedAt,null);assert.ok(job.performanceEntryId);assert.equal(job.snapshot,undefined);
});

test('post edits invalidate approval and cancel pending jobs while preserving prior published snapshots',async t=>{
  const f=await fixture(t),post=f.approve(f.create()),[job]=f.schedule(post,{scheduledAt:'2026-10-14T00:00:00Z'});
  const changed=f.service.savePost(f.users.writer,{revision:post.revision,body:'새 근거',variants:[{channelId:'yt',text:'새 문구',format:'video'}]},post.id).post;
  assert.equal(changed.status,'draft');assert.equal(changed.approval,null);assert.equal(changed.contentVersion,2);assert.equal(f.store.get('socialPublishJobs',job.id).status,'cancelled');assert.equal(f.store.get('socialPublishJobs',job.id).snapshot.variant.text,'첫 게시문');
  assert.throws(()=>f.service.savePost(f.users.writer,{revision:post.revision,title:'오래된 수정'},post.id),{status:409});
});

test('current permissions and connection identity are enforced at execution and after approval',async t=>{
  const f=await fixture(t),post=f.approve(f.create()),[job]=f.schedule(post);
  assert.equal(f.service.workspace(f.users.other).posts.length,0);assert.throws(()=>f.service.get(f.users.other,post.id),{status:404});assert.throws(()=>f.service.savePost(f.users.viewer,f.input()),{status:403});
  f.store.put('users',f.users.manager.id,{...f.users.manager,role:'viewer'});await f.service.tick();assert.equal(f.sends.length,0);assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed');
  f.store.put('users',f.users.manager.id,f.users.manager);f.store.put('channels','yt',{...f.store.get('channels','yt'),connectionVersion:2});
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{action:'reschedule',scheduledAt:f.now()}),{status:409});
});

const socialProfile=duties=>({version:1,memberships:[{company:'LAB',role:'teacher'}],duties});
function setSocialDuties(f,user,duties){return f.store.put('users',user.id,{...f.store.get('users',user.id),workspaceProfile:socialProfile(duties)});}

test('revoking social access blocks an admin handoff of a reservation made by that publisher',async t=>{
  const f=await fixture(t);setSocialDuties(f,f.users.manager,['social']);
  const post=f.approve(f.create()),[job]=f.schedule(post);
  assert.equal(f.service.handoff(f.users.admin,job.id).job.id,job.id);
  setSocialDuties(f,f.users.manager,[]);
  assert.throws(()=>f.service.handoff(f.users.admin,job.id),{status:403});
  assert.equal(f.sends.length,0);
});

test('revoking social access after scheduling prevents the real publishing service tick from sending',async t=>{
  const f=await fixture(t);setSocialDuties(f,f.users.manager,['social']);
  const post=f.approve(f.create()),[job]=f.schedule(post);setSocialDuties(f,f.users.manager,[]);
  await f.service.tick();
  assert.equal(f.sends.length,0);assert.equal(f.outcomes.length,0);
  const saved=f.store.get('socialPublishJobs',job.id);assert.equal(saved.status,'failed');assert.equal(saved.errorCode,'PERMISSION_OR_VERSION_CHANGED');
  assert.equal(saved.attempts,0);assert.equal(saved.definitiveFailure,true);
});

test('revoking social access also blocks approved media download through a retained handoff',async t=>{
  const f=await fixture(t);setSocialDuties(f,f.users.manager,['social']);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlS8AAAAASUVORK5CYII=','base64');
  const sha256=createHash('sha256').update(bytes).digest('hex'),diskName=randomUUID()+'.png';
  await mkdir(join(f.directory,'studio-media'));await writeFile(join(f.directory,'studio-media',diskName),bytes);
  f.store.put('socialMedia','approved-file',{id:'approved-file',ownerId:f.users.writer.id,teamId:'a',mimeType:'image/png',fileName:'approved.png',diskName,byteSize:bytes.length,sha256});
  const ref={id:'approved-file',assetId:'approved-file',url:'/api/social/media/approved-file',type:'image',mimeType:'image/png',sha256};
  const post=f.approve(f.create({variants:[{channelId:'ig',text:'승인 이미지',format:'post',media:[ref]}]})),[job]=f.schedule(post);
  const context=f.service.handoff(f.users.admin,job.id),marketing=createSocialMarketingService({store:f.store,clock:f.now});
  assert.deepEqual((await marketing.downloadHandoff(f.users.admin,ref,context)).bytes,bytes);
  setSocialDuties(f,f.users.manager,[]);
  await assert.rejects(marketing.downloadHandoff(f.users.admin,ref,context),{status:403});
  assert.equal(f.sends.length,0);
});

test('legacy managers, assigned social managers and administrators retain publishing and handoff',async t=>{
  for(const kind of ['legacy-manager','assigned-manager','admin'])await t.test(kind,async t=>{
    const f=await fixture(t),actor=kind==='admin'?f.users.admin:f.users.manager;
    if(kind!=='legacy-manager')setSocialDuties(f,actor,kind==='admin'?[]:['social']);
    const draft=f.create(),post=f.service.action(actor,draft.id,{revision:draft.revision,action:'approve'}).post;
    const [job]=f.service.action(actor,post.id,{revision:post.revision,action:'schedule',scheduledAt:f.now()}).jobs;
    assert.equal(f.service.handoff(f.users.admin,job.id).job.id,job.id);
    await f.service.tick();assert.equal(f.sends.length,1);assert.equal(f.store.get('socialPublishJobs',job.id).status,'published');
  });
});

test('global pause is visible and a missed reservation requires an explicit user decision',async t=>{
  const f=await fixture(t),post=f.approve(f.create()),[job]=f.schedule(post);
  f.service.saveSettings(f.users.admin,{scope:'global',paused:true});await f.service.tick();assert.equal(f.sends.length,0);assert.equal(f.service.get(f.users.writer,post.id).jobs[0].paused,true);
  f.setTime('2026-10-13T02:00:00.000Z');f.service.saveSettings(f.users.admin,{scope:'global',paused:false});await f.service.tick();assert.equal(f.store.get('socialPublishJobs',job.id).status,'missed');assert.equal(f.sends.length,0);
  await f.service.jobAction(f.users.manager,job.id,{action:'publish_now'});await f.service.tick();assert.equal(f.sends.length,1);
});

test('an unknown request is never automatically resent, restart reconciles instead',async t=>{
  const f=await fixture(t,{publish:async()=>{throw new Error('PRIVATE_TRANSPORT_VALUE');},status:async()=>({status:'published',url:'https://youtu.be/abcdefghijk',publishedAt:'2026-10-13T00:01:00Z'})}),post=f.approve(f.create()),[job]=f.schedule(post);
  await f.service.tick();let row=f.store.get('socialPublishJobs',job.id);assert.equal(row.status,'unknown');assert.doesNotMatch(JSON.stringify(row),/PRIVATE_TRANSPORT_VALUE/);
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{action:'retry'}),{status:409});
  f.setTime('2026-10-13T00:06:00Z');const restarted=createSocialPublishingService({store:f.store,clock:f.now,provider:f.provider});await restarted.tick();assert.equal(f.store.get('socialPublishJobs',job.id).status,'published');assert.equal(f.store.get('socialPublishJobs',job.id).attempts,1);await restarted.close();
});

test('expired in-flight lease after crash is polled without repeating the submission',async t=>{
  let polls=0;const f=await fixture(t,{status:async()=>{polls++;return {status:'processing',providerId:'remote-1'};}}),post=f.approve(f.create()),[job]=f.schedule(post);
  f.store.put('socialPublishJobs',job.id,{...f.store.get('socialPublishJobs',job.id),status:'publishing',attempts:1,leaseUntil:'2026-10-12T23:59:59Z'});await f.service.tick();assert.equal(polls,1);assert.equal(f.sends.length,0);assert.equal(f.store.get('socialPublishJobs',job.id).status,'processing');
});

test('independent channel jobs retain partial success and unsupported providers remain manual',async t=>{
  const f=await fixture(t,{capability:c=>({mode:c.id==='ig'?'manual':'automatic',canPublish:c.id!=='ig',reason:c.id==='ig'?'SNS 앱에서 음악 선택':''})});const post=f.approve(f.create({variants:[{channelId:'yt',text:'유튜브',format:'video'},{channelId:'ig',text:'릴스',format:'reel'}]}));f.schedule(post);await f.service.tick();const jobs=f.service.get(f.users.manager,post.id).jobs;assert.deepEqual(jobs.map(j=>j.status),['published','manual']);assert.equal(f.sends.length,1);
  const manual=jobs[1];await assert.rejects(f.service.jobAction(f.users.manager,manual.id,{action:'manual_complete',publicationUrl:'https://example.com/not-a-post',publishedAt:f.now()}),{status:400});await assert.rejects(f.service.jobAction(f.users.manager,manual.id,{action:'manual_complete',publicationUrl:'https://youtu.be/abcdefghijk',publishedAt:f.now()}),{status:400});
  const complete=await f.service.jobAction(f.users.manager,manual.id,{action:'manual_complete',publicationUrl:'https://www.instagram.com/p/ABCDE/',publishedAt:f.now()});assert.equal(complete.job.status,'published');assert.equal(complete.job.publicVerifiedAt,null);
});

test('weekly slots use local timezone, protect fixed appointments and reject stale bulk changes atomically',async t=>{
  const f=await fixture(t);f.service.saveSlots(f.users.manager,{channelId:'yt',category:'기초',timezone:'Asia/Seoul',slots:[{weekday:2,time:'09:05'},{weekday:2,time:'09:10'}]});
  const first=f.approve(f.create()),[a]=f.schedule(first,{mode:'queue'});assert.equal(a.scheduledAt,'2026-10-13T00:05:00.000Z');
  const second=f.approve(f.create()),[b]=f.schedule(second,{mode:'queue'});assert.equal(b.scheduledAt,'2026-10-13T00:10:00.000Z');
  const third=f.approve(f.create()),[c]=f.schedule(third,{scheduledAt:'2026-10-14T00:00:00Z'}),preview=f.service.reschedulePreview(f.users.manager,{jobIds:[a.id,c.id],shiftMinutes:60});assert.equal(preview.changes[1].excluded,true);
  const stale=clone(preview.changes);stale[0].updatedAt='2000-01-01T00:00:00Z';assert.throws(()=>f.service.rescheduleApply(f.users.manager,{changes:stale}),{status:409});assert.equal(f.store.get('socialPublishJobs',a.id).scheduledAt,a.scheduledAt);
  f.service.rescheduleApply(f.users.manager,preview);assert.equal(f.store.get('socialPublishJobs',c.id).scheduledAt,c.scheduledAt);assert.equal(f.store.get('socialPublishJobs',a.id).scheduledAt,'2026-10-13T01:05:00.000Z');
});
const clone=value=>JSON.parse(JSON.stringify(value));

test('DST spring gap is skipped instead of scheduling a different local hour',async t=>{
  const f=await fixture(t);f.setTime('2026-03-08T06:00:00Z');f.service.saveSlots(f.users.manager,{channelId:'yt',timezone:'America/New_York',slots:[{weekday:0,time:'02:30'}]});const post=f.approve(f.create()),[job]=f.schedule(post,{mode:'queue'});assert.equal(job.scheduledAt,'2026-03-15T06:30:00.000Z');
});

test('bulk preview reports row errors, import is idempotent, and invalid requests never create posts',async t=>{
  const f=await fixture(t),rows=[f.input(),f.input({title:''})],preview=f.service.bulkPreview(f.users.writer,{rows});assert.equal(preview.rows[0].valid,true);assert.equal(preview.rows[1].valid,false);assert.throws(()=>f.service.bulkImport(f.users.writer,{rows}),{status:400});assert.equal(f.store.all('socialPosts').length,0);
  const input={rows:[f.input(),f.input({title:'둘째'})],importKey:'same-batch'},first=f.service.bulkImport(f.users.writer,input),second=f.service.bulkImport(f.users.writer,input);assert.equal(first.posts.length,2);assert.equal(second.existing,true);assert.equal(f.store.all('socialPosts').length,2);
  assert.throws(()=>f.service.bulkImport(f.users.writer,{...input,rows:[f.input({title:'변경'})]}),{status:409});
});

test('repeat schedules preserve immutable approval and stop at count and expiry bounds',async t=>{
  const f=await fixture(t),post=f.approve(f.create({recurrence:{intervalDays:1,maxOccurrences:2,until:'2026-10-15T00:00:00Z'}}));f.schedule(post);await f.service.tick();let jobs=f.service.get(f.users.manager,post.id).jobs;assert.equal(jobs.length,2);assert.equal(jobs[1].occurrence,2);f.setTime('2026-10-14T00:00:00Z');await f.service.tick();jobs=f.service.get(f.users.manager,post.id).jobs;assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.status==='published'));
});

test('source rules produce reviewable drafts, deduplicate source events and preserve delay suggestions',async t=>{
  const f=await fixture(t);f.service.saveRule(f.users.manager,{title:'확정본 배포',sourceId:'studio',channelIds:['yt','ig'],scope:'new',delayMinutes:120,enabled:true});
  const input={sourceId:'studio',eventId:'final-v1',confirmed:true,post:{title:'완성본',body:'확정 문구'}},first=f.service.ingestSource(f.users.manager,input),again=f.service.ingestSource(f.users.manager,input);assert.equal(first.results.length,1);assert.equal(again.results[0].existing,true);assert.equal(f.store.all('socialPosts').length,1);assert.equal(f.store.all('socialPosts')[0].status,'draft');assert.equal(f.store.all('socialPublishJobs').length,0);assert.equal(f.store.all('socialSourceReceipts')[0].suggestedAt,'2026-10-13T02:00:00.000Z');
});

test('publication success survives failed performance linkage and retries only that linkage',async t=>{
  const f=await fixture(t);let links=0;const svc=createSocialPublishingService({store:f.store,clock:f.now,provider:f.provider,onPublished:async()=>{if(++links===1)throw new Error('private');return {performanceEntryId:'entry'};}}),post=f.approve(f.create());f.schedule(post);await svc.tick();assert.equal(f.store.all('socialPublishJobs')[0].status,'published');assert.ok(f.store.all('socialPublishJobs')[0].outcomeError);f.setTime(new Date(Date.parse(f.now())+120000).toISOString());await svc.tick();assert.equal(f.sends.length,1);assert.equal(links,2);assert.equal(f.store.all('socialPublishJobs')[0].performanceEntryId,'entry');await svc.close();
});

test('second worker cannot duplicate a claimed job and pause during media preparation blocks send',async t=>{
  const f=await fixture(t);let release,entered;const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);let svc,external=0;svc=createSocialPublishingService({store:f.store,clock:f.now,provider:{...f.provider,publish:async args=>{entered();await gate;svc.assertExecution(args);external++;return {status:'published'};}}});const post=f.approve(f.create());f.schedule(post);const executing=svc.tick();await ready;const other=createSocialPublishingService({store:f.store,clock:f.now,provider:f.provider});await other.tick();assert.equal(f.sends.length,0);f.service.saveSettings(f.users.admin,{scope:'global',paused:true});release();await executing;assert.equal(external,0);assert.equal(f.store.all('socialPublishJobs')[0].status,'unknown');await svc.close();await other.close();
});

test('malformed dates, duplicate targets, unsafe URLs and excessive text reject without writes',async t=>{
  const f=await fixture(t);for(const extra of [{expiresAt:'2026-02-30T00:00:00Z'},{media:[{url:'javascript:alert(1)',type:'image'}]},{variants:[{channelId:'yt'},{channelId:'yt'}]},{title:'x'.repeat(301)}])assert.throws(()=>f.create(extra),{status:400});assert.equal(f.store.all('socialPosts').length,0);
  const post=f.create({media:[{assetId:'asset',id:'asset',url:'/api/social/media/asset',mimeType:'video/mp4',byteSize:1000,duration:10,sha256:'hash'}],variants:[{channelId:'yt',format:'video',options:{privacy:'unlisted',madeForKids:false}}]});assert.equal(post.media[0].assetId,'asset');assert.equal(post.variants[0].options.madeForKids,false);assert.equal(post.variants[0].media[0].type,'video');
});

test('accepted remote failures cannot be rescheduled as a new submission; definitive rejections can',async t=>{
  let attempts=0;const f=await fixture(t,{publish:async()=>{attempts++;return {status:'failed',message:'원격 처리 실패',retryable:false,definitive:false};}}),post=f.approve(f.create()),[job]=f.schedule(post);await f.service.tick();
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{action:'reschedule',scheduledAt:f.now()}),{status:409});assert.equal(attempts,1);
  f.store.put('socialPublishJobs',job.id,{...f.store.get('socialPublishJobs',job.id),definitiveFailure:true,retryable:true});await f.service.jobAction(f.users.manager,job.id,{action:'retry'});await f.service.tick();assert.equal(attempts,2);assert.equal(f.store.get('socialPublishJobs',job.id).attempts,2);
});

test('unknown reconciliation cannot overwrite a manual confirmation completed during the request',async t=>{
  let release;const gate=new Promise(resolve=>release=resolve);const f=await fixture(t,{publish:async()=>({status:'unknown'}),status:async()=>{await gate;return {status:'processing'};}}),post=f.approve(f.create()),[job]=f.schedule(post);await f.service.tick();
  const pending=f.service.jobAction(f.users.manager,job.id,{action:'reconcile'});await f.service.jobAction(f.users.manager,job.id,{action:'manual_complete',publicationUrl:'https://youtu.be/abcdefghijk',publishedAt:f.now()});release();await pending;assert.equal(f.store.get('socialPublishJobs',job.id).status,'published');assert.equal(f.store.get('socialPublishJobs',job.id).publicationUrl,'https://www.youtube.com/watch?v=abcdefghijk');
});

test('source authorization is rechecked for approval, schedule and immediately before provider send',async t=>{
  const f=await fixture(t);let allowed=true,calls=0;const service=createSocialPublishingService({store:f.store,clock:f.now,provider:f.provider,validateSource(user,post){calls++;assert.equal(post.source.clientProjectId,'client-project');if(!allowed)throw Object.assign(new Error('원본 접근 권한이 변경됐습니다.'),{status:403});}});
  const draft=service.savePost(f.users.writer,f.input({source:{clientProjectId:'client-project',clientVersionId:'version',clientApprovalId:'approval'}})).post;
  allowed=false;assert.throws(()=>service.action(f.users.manager,draft.id,{revision:draft.revision,action:'approve'}),{status:403});
  allowed=true;const post=service.action(f.users.manager,draft.id,{revision:draft.revision,action:'approve'}).post;
  allowed=false;assert.throws(()=>service.action(f.users.manager,post.id,{revision:post.revision,action:'schedule',scheduledAt:f.now()}),{status:403});
  allowed=true;const [job]=service.action(f.users.manager,post.id,{revision:post.revision,action:'schedule',scheduledAt:f.now()}).jobs;allowed=false;await service.tick();assert.equal(f.sends.length,0);assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed');assert.ok(calls>=5);await service.close();
});


test('provider preflight blocks automatic approval but preserves explicit manual finishing and unknown options fail visibly',async t=>{
  const f=await fixture(t,{preflight:()=>({valid:false,errors:[{code:'MEDIA_UNSUPPORTED',message:'WebM은 MP4로 변환해 주세요.'}],warnings:[]})});
  assert.throws(()=>f.create({variants:[{channelId:'yt',text:'원고',format:'video',options:{music:'licensed-track'}}]}),{status:400});
  const draft=f.create();assert.equal(draft.validation.valid,false);assert.match(draft.validation.errors[0],/WebM/);assert.throws(()=>f.approve(draft),{status:400});
  const manual=f.create({variants:[{channelId:'yt',text:'수동 원고',format:'video',options:{notifyOnly:true}}]});
  assert.equal(manual.validation.valid,true);assert.match(manual.validation.warnings[0],/WebM/);f.schedule(f.approve(manual));await f.service.tick();assert.equal(f.sends.length,0);assert.equal(f.service.get(f.users.manager,manual.id).jobs[0].status,'manual');
});

test('source rule selection is exact, returns safe delay receipts and rolls back drafts with a failed receipt',async t=>{
  const f=await fixture(t),rule=title=>f.service.saveRule(f.users.manager,{title,sourceId:'studio',scope:'all',channelIds:['yt'],enabled:true,delayMinutes:30}).rule;
  const one=rule('첫 규칙'),two=rule('두 번째 규칙');
  const input={confirmed:true,sourceId:'studio',eventId:'event',ruleId:one.id,post:{title:'확정 원본',body:'공통 본문',variants:[{channelId:'yt',text:'유튜브 전용 문구',format:'video',publicationFormat:'youtube-video'}]}};
  const result=f.service.ingestSource(f.users.manager,input);assert.equal(result.results.length,1);assert.equal(result.results[0].ruleId,one.id);assert.equal(result.results[0].suggestedAt,'2026-10-13T00:30:00.000Z');
  const post=f.service.get(f.users.manager,result.results[0].postId).post;assert.equal(post.variants[0].text,'유튜브 전용 문구');assert.equal(post.variants[0].publicationFormat,'youtube-video');assert.equal(post.status,'draft');
  assert.equal(f.service.ingestSource(f.users.manager,input).results[0].existing,true);
  assert.equal(f.service.workspace(f.users.other).sourceReceipts.length,0);assert.equal(f.service.workspace(f.users.manager).sourceReceipts.length,1);assert.equal(f.service.workspace(f.users.manager).sourceReceipts[0].eventId,undefined);
  assert.throws(()=>f.service.ingestSource(f.users.manager,{...input,ruleId:'missing'}),{status:404});
  assert.throws(()=>f.service.ingestSource(f.users.other,input),{status:404});
  const before=f.store.all('socialPosts').length,put=f.store.put.bind(f.store);f.store.put=(kind,...args)=>{if(kind==='socialSourceReceipts')throw new Error('synthetic receipt failure');return put(kind,...args);};
  try{assert.throws(()=>f.service.ingestSource(f.users.manager,{...input,eventId:'rollback',ruleId:two.id}),/synthetic receipt failure/);}finally{f.store.put=put;}
  assert.equal(f.store.all('socialPosts').length,before);assert.equal(f.store.all('socialSourceReceipts').length,1);
});

test('public verification requires current manager, exact completed URL, explicit confirmation and fresh state',async t=>{
  const f=await fixture(t),post=f.approve(f.create()),[scheduled]=f.schedule(post);
  await assert.rejects(f.service.jobAction(f.users.manager,scheduled.id,{action:'confirm_public',confirmed:true,publicationUrl:'https://www.youtube.com/watch?v=abcdefghijk',updatedAt:scheduled.updatedAt}),{status:409});
  await f.service.tick();let job=f.service.get(f.users.manager,post.id).jobs[0];
  const input={action:'confirm_public',confirmed:true,publicationUrl:job.publicationUrl,updatedAt:job.updatedAt};
  await assert.rejects(f.service.jobAction(f.users.writer,job.id,input),{status:403});
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{...input,confirmed:false}),{status:409});
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{...input,publicationUrl:'https://www.youtube.com/watch?v=zzzzzzzzzzz'}),{status:409});
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{...input,updatedAt:'2026-10-12T00:00:00Z'}),{status:409});
  f.setTime('2026-10-13T01:00:00Z');job=(await f.service.jobAction(f.users.manager,job.id,input)).job;
  assert.equal(job.publicVerifiedAt,'2026-10-13T01:00:00.000Z');assert.equal(job.publicVerifiedById,f.users.manager.id);assert.equal(job.publicVerificationSource,'human-confirmed');assert.equal(f.sends.length,1);
});

test('historical jobs remain private after the editable post moves to a different team channel',async t=>{
  const f=await fixture(t),post=f.approve(f.create());f.schedule(post);await f.service.tick();
  f.store.put('channels','private-b',{id:'private-b',platform:'instagram',active:true,teamId:'b',ownerIds:[]});
  const changed=f.service.savePost(f.users.admin,{revision:post.revision,title:'새 팀 원고',variants:[{channelId:'private-b',text:'새 원고',format:'post'}]},post.id).post;
  const social=f.service.workspace(f.users.other);assert.equal(social.posts.length,1);assert.equal(social.jobs.length,0);assert.equal(f.service.get(f.users.other,changed.id).jobs.length,0);
  const old=f.store.all('socialPublishJobs')[0];await assert.rejects(f.service.jobAction(f.users.other,old.id,{action:'confirm_public',confirmed:true,publicationUrl:old.publicationUrl,updatedAt:old.updatedAt}),{status:403});
  const job=f.service.workspace(f.users.admin).jobs[0];assert.equal(job.contentSummary.title,'합성 듣기 콘텐츠');assert.equal(job.contentSummary.format,'video');assert.equal(job.snapshot,undefined);assert.equal(job.contentSummary.body,undefined);assert.equal(job.contentSummary.source,undefined);
});

test('rate-limit retry guidance is retained without automatically resubmitting a failure',async t=>{
  const f=await fixture(t,{publish:async()=>({status:'failed',retryable:true,definitive:true,errorCode:'RATE_LIMIT',nextRetryAt:'2026-10-13T01:00:00Z'})}),post=f.approve(f.create());f.schedule(post);await f.service.tick();
  const job=f.service.get(f.users.manager,post.id).jobs[0];assert.equal(job.status,'failed');assert.equal(job.nextRetryAt,'2026-10-13T01:00:00.000Z');assert.equal(job.nextAttemptAt,null);
});


test('manual handoff exposes only immutable approved copy, media and account profile',async t=>{
  const f=await fixture(t),url='https://www.youtube.com/@approved-profile';f.store.put('channels','yt',{...f.store.get('channels','yt'),canonicalUrl:url});
  const ref={id:'asset',assetId:'asset',url:'/api/social/media/asset',type:'video',mimeType:'video/mp4',sha256:'a'.repeat(64),alt:'내부 미디어 메모'},post=f.approve(f.create({variants:[{channelId:'yt',title:'승인 제목',text:'승인한 게시 문구',format:'video',media:[ref],options:{hashtags:'#한국어 #듣기',firstComment:'첫 댓글'}}]})),[job]=f.schedule(post);
  f.service.savePost(f.users.writer,{revision:post.revision,title:'다음 원고',variants:[{channelId:'yt',text:'변경한 문구',format:'video'}]},post.id);
  f.store.put('channels','yt',{...f.store.get('channels','yt'),canonicalUrl:'https://www.youtube.com/@changed-profile'});
  const view=f.service.get(f.users.manager,post.id).jobs[0];assert.equal(view.handoff.title,'승인 제목');assert.equal(view.handoff.text,'승인한 게시 문구');assert.equal(view.handoff.hashtags,'#한국어 #듣기');assert.equal(view.handoff.profileUrl,url);assert.equal(view.handoff.contentVersion,post.contentVersion);
  assert.deepEqual(Object.keys(view.handoff.media[0]),['id','assetId','url','type','mimeType','sha256']);assert.equal(view.handoff.media[0].alt,undefined);assert.equal(view.handoff.source,undefined);assert.equal(view.snapshot,undefined);
  const context=f.service.handoff(f.users.manager,job.id);assert.equal(context.post.title,'합성 듣기 콘텐츠');assert.equal(context.variant.text,'승인한 게시 문구');assert.equal(context.channel.id,'yt');
  assert.throws(()=>f.service.handoff(f.users.writer,job.id),{status:403});assert.throws(()=>f.service.handoff(f.users.other,job.id),{status:404});
  f.store.put('users',f.users.manager.id,{...f.users.manager,role:'viewer'});assert.throws(()=>f.service.handoff(f.users.admin,job.id),{status:403});
});

test('legacy jobs without an approved snapshot ask for a new save and approval rather than using current draft files',async t=>{
  const f=await fixture(t),post=f.approve(f.create()),[job]=f.schedule(post),saved=f.store.get('socialPublishJobs',job.id);delete saved.snapshot;f.store.put('socialPublishJobs',job.id,saved);
  assert.equal(f.service.get(f.users.manager,post.id).jobs[0].handoff,null);assert.throws(()=>f.service.handoff(f.users.manager,job.id),/다시 저장/);
});

test('a tick acts on the current job, so a reservation cancelled or moved while an earlier one publishes stays cancelled or moved',async t=>{
  const f=await fixture(t),review=new Set();let release,entered,firstPost;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  const service=createSocialPublishingService({store:f.store,clock:()=>f.now(),provider:{...f.provider,publish:async args=>{if(args.job.postId===firstPost){entered();await gate;}f.sends.push(args);return {status:'published',url:'https://www.youtube.com/watch?v=abcdefghijk',publishedAt:f.now()};}},
    validateReview:({post})=>{if(review.has(post.id))throw Object.assign(new Error('고객 검토가 끝나야 발행해요.'),{code:'SOCIAL_REVIEW_REQUIRED'});},onPublished:async()=>({})});
  t.after(()=>service.close());
  const make=(title,extra={})=>{const post=service.savePost(f.users.writer,f.input({title,...extra})).post;return service.action(f.users.manager,post.id,{revision:post.revision,action:'approve'}).post;};
  const plan=(post,at)=>service.action(f.users.manager,post.id,{revision:post.revision,action:'schedule',scheduledAt:at,timezone:'Asia/Seoul'}).jobs[0];
  const p1=make('발행 중 멈춤');firstPost=p1.id;plan(p1,'2026-10-13T00:00:00Z');
  const p2=make('검토 대기 뒤 취소');review.add(p2.id);const j2=plan(p2,'2026-10-13T00:00:01Z');
  const p3=make('수동 마무리 뒤 취소',{variants:[{channelId:'yt',text:'수동 원고',format:'video',options:{notifyOnly:true}}]});const j3=plan(p3,'2026-10-13T00:00:02Z');
  const p4=make('검토 대기 뒤 이동');review.add(p4.id);const j4=plan(p4,'2026-10-13T00:00:03Z');
  f.setTime('2026-10-13T00:00:05.000Z');const ticking=service.tick();await ready;f.setTime('2026-10-13T00:00:06.000Z');
  await service.jobAction(f.users.manager,j2.id,{action:'cancel',reason:'담당자가 취소'});await service.jobAction(f.users.manager,j3.id,{action:'cancel',reason:'담당자가 취소'});await service.jobAction(f.users.manager,j4.id,{action:'reschedule',scheduledAt:'2026-10-13T01:00:00Z'});
  review.clear();f.setTime('2026-10-13T00:00:07.000Z');release();await ticking;
  const job=id=>f.store.get('socialPublishJobs',id);assert.equal(job(j2.id).status,'cancelled');assert.equal(job(j3.id).status,'cancelled');assert.equal(job(j4.id).status,'scheduled');assert.equal(job(j4.id).scheduledAt,'2026-10-13T01:00:00.000Z');
  assert.deepEqual(f.sends.map(s=>s.job.postId),[p1.id],'only the first reservation reached the provider');
});

test('a failure that may have posted part of the content blocks edits and post cancels until the job itself is settled',async t=>{
  const f=await fixture(t,{publish:async()=>({status:'failed',definitive:false,retryable:false,errorCode:'PUBLISH_FAILED',message:'일부만 게시됐는지 확인해 주세요.'})});
  const post=f.approve(f.create()),[job]=f.schedule(post),current=()=>f.service.get(f.users.manager,post.id).post;await f.service.tick();
  assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed');assert.equal(f.store.get('socialPublishJobs',job.id).definitiveFailure,false);
  assert.throws(()=>f.service.savePost(f.users.writer,{revision:current().revision,body:'고친 원고'},post.id),{status:409});
  assert.throws(()=>f.service.action(f.users.manager,post.id,{revision:current().revision,action:'cancel'}),{status:409});
  assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed','the job still asks for a check');
  await f.service.jobAction(f.users.manager,job.id,{action:'cancel',reason:'SNS에서 확인해 보니 올라가지 않았어요'});assert.equal(f.store.get('socialPublishJobs',job.id).status,'cancelled');
  await assert.rejects(f.service.jobAction(f.users.manager,job.id,{action:'reschedule',scheduledAt:'2026-10-13T01:00:00Z'}),{status:409},'an uncertain attempt is never sent again from the same job');
  assert.doesNotThrow(()=>f.service.savePost(f.users.writer,{revision:current().revision,body:'고친 원고'},post.id));
});

test('a version whose attempt definitely sent nothing can be rescheduled after the post was cancelled',async t=>{
  const f=await fixture(t,{publish:async()=>({status:'failed',definitive:true,retryable:true,errorCode:'PROVIDER_REJECTED',message:'계정이 요청을 거절했어요.'})});
  const post=f.approve(f.create()),[job]=f.schedule(post),current=()=>f.service.get(f.users.manager,post.id).post;await f.service.tick();
  assert.equal(f.store.get('socialPublishJobs',job.id).definitiveFailure,true);
  f.approve(f.service.action(f.users.manager,post.id,{revision:current().revision,action:'cancel'}).post);assert.equal(f.store.get('socialPublishJobs',job.id).status,'cancelled');
  const moved=await f.service.jobAction(f.users.manager,job.id,{action:'reschedule',scheduledAt:'2026-10-13T01:00:00Z'});
  assert.equal(moved.job.status,'scheduled');assert.equal(f.store.get('socialPublishJobs',job.id).scheduledAt,'2026-10-13T01:00:00.000Z');
});

test('the scheduler backlog never turns a slot into a missed one, while a slot that passed before the scheduler ran still is',async t=>{
  let f;f=await fixture(t,{publish:async()=>{f.setTime(new Date(Date.parse(f.now())+15000).toISOString());return {status:'published',url:'https://www.youtube.com/watch?v=abcdefghijk',publishedAt:f.now()};}});
  const outage=f.approve(f.create({title:'멈춘 동안 지난 예약'}));f.schedule(outage);
  f.setTime('2026-10-13T00:10:00.000Z');const posts=[];for(let i=0;i<30;i++)posts.push(f.approve(f.create({title:'같은 시각 '+i})));for(const post of posts)f.schedule(post,{scheduledAt:'2026-10-13T00:10:00.000Z'});
  await f.service.tick();await f.service.tick();await f.service.tick();
  const jobs=f.store.all('socialPublishJobs');assert.equal(jobs.find(j=>j.postId===outage.id).status,'missed');
  assert.deepEqual(jobs.filter(j=>j.postId!==outage.id).map(j=>j.status).filter(s=>s!=='published'),[],'30 jobs due together all publish even though publishing them takes 7.5 minutes');
});

test('a reservation that waited for a required review publishes when the review ends, unless the server restarted in between',async t=>{
  const f=await fixture(t),review=new Set();
  const make=()=>{const service=createSocialPublishingService({store:f.store,clock:()=>f.now(),provider:f.provider,validateReview:({post})=>{if(review.has(post.id))throw Object.assign(new Error('고객 검토가 끝나야 발행해요.'),{code:'SOCIAL_REVIEW_REQUIRED'});},onPublished:async()=>({})});t.after(()=>service.close());return service;};
  const first=make(),post=title=>{const p=first.savePost(f.users.writer,f.input({title})).post;return first.action(f.users.manager,p.id,{revision:p.revision,action:'approve'}).post;};
  const plan=p=>first.action(f.users.manager,p.id,{revision:p.revision,action:'schedule',scheduledAt:'2026-10-13T00:00:00Z',timezone:'Asia/Seoul'}).jobs[0];
  const late=post('검토가 늦게 끝남');review.add(late.id);const lateJob=plan(late);const restarted=post('검토가 끝난 뒤 재시작');review.add(restarted.id);const restartedJob=plan(restarted);
  await first.tick();f.setTime('2026-10-13T00:20:00.000Z');await first.tick();assert.equal(f.store.get('socialPublishJobs',lateJob.id).reviewWaiting,true);
  review.delete(late.id);f.setTime('2026-10-13T00:20:15.000Z');await first.tick();assert.equal(f.store.get('socialPublishJobs',lateJob.id).status,'published');
  review.delete(restarted.id);await first.close();const second=make();f.setTime('2026-10-13T00:40:00.000Z');await second.tick();
  assert.equal(f.store.get('socialPublishJobs',restartedJob.id).status,'missed','after a restart a late slot still needs a person');
});

test('result checks back off from 5 minutes to an hour while the provider keeps a job pending',async t=>{
  const f=await fixture(t,{publish:async()=>({status:'submitted',providerId:'remote-1',message:'접수했어요.'}),status:async()=>({status:'processing',message:'처리 중이에요.'})});
  const post=f.approve(f.create()),[job]=f.schedule(post);await f.service.tick();let row=f.store.get('socialPublishJobs',job.id);const gaps=[(Date.parse(row.nextAttemptAt)-Date.parse(f.now()))/60000];
  for(let i=0;i<6;i++){f.setTime(row.nextAttemptAt);await f.service.tick();row=f.store.get('socialPublishJobs',job.id);assert.equal(row.status,'processing');gaps.push((Date.parse(row.nextAttemptAt)-Date.parse(f.now()))/60000);}
  assert.deepEqual(gaps,[5,5,10,20,40,60,60]);
});

test('a provider can ask for the next result check sooner, within 15 seconds to 5 minutes, without growing the back-off',async t=>{
  const hints=[30000,1000,9999999,undefined];let i=0;
  const f=await fixture(t,{publish:async()=>({status:'processing',providerId:'container-1',message:'컨테이너를 만드는 중이에요.',checkAfterMs:hints[i++]}),status:async()=>({status:'processing',message:'처리 중이에요.',checkAfterMs:hints[i++]})});
  const post=f.approve(f.create()),[job]=f.schedule(post);await f.service.tick();let row=f.store.get('socialPublishJobs',job.id);const gaps=[(Date.parse(row.nextAttemptAt)-Date.parse(f.now()))/1000];
  for(let k=0;k<3;k++){f.setTime(row.nextAttemptAt);await f.service.tick();row=f.store.get('socialPublishJobs',job.id);gaps.push((Date.parse(row.nextAttemptAt)-Date.parse(f.now()))/1000);}
  assert.deepEqual(gaps,[30,15,300,300],'hints are clamped; without a hint the back-off starts again at 5 minutes');
});

test('the scheduler and a post view read only the jobs they need, never the whole job table',async t=>{
  const f=await fixture(t);for(let i=0;i<5;i++)f.schedule(f.approve(f.create({title:'지난 글 '+i})));await f.service.tick();
  const post=f.approve(f.create({title:'다음 글'})),[job]=f.schedule(post,{scheduledAt:'2026-10-13T01:00:00Z'});
  const original=f.store.all.bind(f.store);let full=0;f.store.all=kind=>{if(kind==='socialPublishJobs')full++;return original(kind);};
  try{f.setTime('2026-10-13T01:00:00.000Z');await f.service.tick();assert.equal(f.store.get('socialPublishJobs',job.id).status,'published');assert.equal(f.service.get(f.users.manager,post.id).jobs.length,1);
    assert.equal(f.service.action(f.users.manager,post.id,{revision:f.service.get(f.users.manager,post.id).post.revision,action:'cancel'}).jobs.length,1);}
  finally{f.store.all=original;}assert.equal(full,0,'no full read of the job table');
});

test('a failed performance link is retried at growing intervals instead of every tick',async t=>{
  const f=await fixture(t);let calls=0,fail=true;
  const service=createSocialPublishingService({store:f.store,clock:()=>f.now(),provider:f.provider,onPublished:async()=>{calls++;if(fail)throw Error('성과 저장소 잠김');return {performanceEntryId:'entry-1'};}});t.after(()=>service.close());
  const post=service.savePost(f.users.writer,f.input()).post,approved=service.action(f.users.manager,post.id,{revision:post.revision,action:'approve'}).post,[job]=service.action(f.users.manager,approved.id,{revision:approved.revision,action:'schedule',scheduledAt:f.now(),timezone:'Asia/Seoul'}).jobs;
  await service.tick();assert.equal(calls,1);let row=f.store.get('socialPublishJobs',job.id);assert.equal(row.outcomeAttempts,1);assert.equal(row.outcomeRetryAt,'2026-10-13T00:02:00.000Z');
  await service.tick();await service.tick();assert.equal(calls,1,'no retry before the interval');
  f.setTime('2026-10-13T00:02:00.000Z');await service.tick();assert.equal(calls,2);row=f.store.get('socialPublishJobs',job.id);assert.equal(row.outcomeRetryAt,'2026-10-13T00:06:00.000Z');
  fail=false;await service.jobAction(f.users.manager,job.id,{action:'reconcile'});assert.equal(calls,3,'a person can retry at once');row=f.store.get('socialPublishJobs',job.id);assert.equal(row.outcomeError,null);assert.equal(row.outcomeRetryAt,null);assert.equal(row.performanceEntryId,'entry-1');
});

test('scheduling the same version at the same time again only repeats a scheduled job; a failed one must be handled on the job',async t=>{
  let mode='fail';const f=await fixture(t,{publish:async()=>mode==='fail'?{status:'failed',definitive:true,retryable:true,errorCode:'PROVIDER_REJECTED',message:'거절됐어요.'}:{status:'published',url:'https://www.youtube.com/watch?v=abcdefghijk',publishedAt:f.now()}});
  const post=f.approve(f.create()),[job]=f.schedule(post,{scheduledAt:'2026-10-13T01:00:00Z'}),current=()=>f.service.get(f.users.manager,post.id).post;
  assert.equal(f.schedule(current(),{scheduledAt:'2026-10-13T01:00:00Z'})[0].id,job.id,'a double click on schedule is harmless');
  f.setTime('2026-10-13T01:00:00.000Z');await f.service.tick();assert.equal(f.store.get('socialPublishJobs',job.id).status,'failed');
  assert.throws(()=>f.schedule(current(),{scheduledAt:'2026-10-13T01:00:00Z'}),{status:409});
});

test('a daily repeat keeps the same local time across a daylight-saving change',async t=>{
  const f=await fixture(t);f.setTime('2026-03-07T14:00:00.000Z');
  const post=f.approve(f.create({recurrence:{intervalDays:1,maxOccurrences:3}}));f.schedule(post,{scheduledAt:'2026-03-07T14:00:00Z',timezone:'America/New_York'});await f.service.tick();
  const next=f.store.all('socialPublishJobs').find(j=>j.postId===post.id&&j.occurrence===2);assert.equal(next.scheduledAt,'2026-03-08T13:00:00.000Z','09:00 in New York on both days');
  const seoul=f.approve(f.create({title:'서울',recurrence:{intervalDays:1,maxOccurrences:3}}));f.setTime('2026-03-08T00:00:00.000Z');f.schedule(seoul,{scheduledAt:'2026-03-08T00:00:00Z',timezone:'Asia/Seoul'});await f.service.tick();
  assert.equal(f.store.all('socialPublishJobs').find(j=>j.postId===seoul.id&&j.occurrence===2).scheduledAt,'2026-03-09T00:00:00.000Z');
});

test('a slot that comes due while a long scheduler pass runs is published by the next pass, not marked missed',async t=>{
  let f,late=null;f=await fixture(t,{publish:async()=>{if(!late){const p=f.approve(f.create({title:'바퀴 도중 잡은 예약'}));[late]=f.schedule(p,{scheduledAt:new Date(Date.parse(f.now())+60000).toISOString()});}f.setTime(new Date(Date.parse(f.now())+400000).toISOString());return {status:'published',url:'https://www.youtube.com/watch?v=abcdefghijk',publishedAt:f.now()};}});
  const slow=f.approve(f.create({title:'오래 걸리는 게시'}));f.schedule(slow,{scheduledAt:'2026-10-13T00:00:00.000Z'});f.setTime('2026-10-13T00:00:00.000Z');
  await f.service.tick();assert.ok(late);assert.equal(f.store.get('socialPublishJobs',late.id).status,'scheduled');
  await f.service.tick();assert.equal(f.store.get('socialPublishJobs',late.id).status,'published','a 400 s pass is the scheduler itself, not an outage');
});

test('dateRequestPost is optional, versioned and frozen in both public job views',async t=>{
  const f=await fixture(t);
  const legacy=f.create({title:'일반 게시물'});
  assert.equal(Object.hasOwn(legacy,'dateRequestPost'),false);
  for(const bad of ['true',null]){
    assert.throws(()=>f.create({dateRequestPost:bad}),{status:400});
    assert.throws(()=>f.service.savePost(f.users.writer,{revision:legacy.revision,dateRequestPost:bad},legacy.id),{status:400});
  }
  for(const value of [true,false]){
    const post=f.approve(f.create({title:'날짜 '+value,dateRequestPost:value}));
    const [job]=f.schedule(post);
    assert.equal(f.store.get('socialPublishJobs',job.id).snapshot.post.dateRequestPost,value);
    const before=f.service.get(f.users.manager,post.id);
    assert.equal(before.post.dateRequestPost,value);
    const flipped=f.service.savePost(f.users.writer,{revision:post.revision,dateRequestPost:!value},post.id).post;
    assert.equal(flipped.approval,null);
    assert.equal(flipped.contentVersion,post.contentVersion+1);
    const saved=f.service.savePost(f.users.writer,{revision:flipped.revision,title:'수정'},post.id).post;
    assert.equal(saved.dateRequestPost,!value);
    const view=f.service.get(f.users.manager,post.id).jobs.find(item=>item.id===job.id);
    assert.equal(view.contentSummary.dateRequestPost,value);
    assert.equal(view.handoff.dateRequestPost,value);
  }
});

test('nameRequestPost optional boolean persists cleanly, flows to jobView contentSummary/handoff, preserves existing value when omitted, rejects non-boolean including null and preserves legacy approval hash when unset',async t=>{
  const f=await fixture(t);
  // Legacy post without nameRequestPost keeps exact legacy approval hash (without nameRequestPost key)
  const legacy=f.approve(f.create({title:'일반 게시물'}));
  assert.equal('nameRequestPost' in legacy,false);
  const expectedLegacyHash=createHash('sha256').update(JSON.stringify({title:legacy.title,body:legacy.body,brandId:legacy.brandId,category:legacy.category,campaignId:legacy.campaignId,language:legacy.language,purpose:legacy.purpose,topikArea:legacy.topikArea,source:legacy.source,media:legacy.media,variants:legacy.variants,expiresAt:legacy.expiresAt,recurrence:legacy.recurrence})).digest('hex');
  assert.equal(legacy.approval.hash,expectedLegacyHash,'unset nameRequestPost preserves exact legacy approval hash');
  // Explicit boolean true & false
  const named=f.approve(f.create({title:'손글씨 이름 릴스',nameRequestPost:true}));
  assert.equal(named.nameRequestPost,true);
  const [job]=f.schedule(named);
  const view=f.service.get(f.users.manager,named.id);
  assert.equal(view.post.nameRequestPost,true);
  assert.equal(view.jobs[0].contentSummary.nameRequestPost,true);
  assert.equal(view.jobs[0].handoff.nameRequestPost,true);
  assert.equal(f.store.get('socialPublishJobs',job.id).snapshot.post.nameRequestPost,true);
  // Omitting nameRequestPost on update preserves the existing boolean without wiping it
  const preserved=f.service.savePost(f.users.writer,{revision:named.revision,title:'손글씨 이름 릴스(수정)'},named.id).post;
  assert.equal(preserved.nameRequestPost,true);
  // GB4: flipping ONLY nameRequestPost on an already-approved post invalidates approval and bumps contentVersion
  const approvedAgain=f.approve(preserved);
  assert.ok(approvedAgain.approval);
  const flipped=f.service.savePost(f.users.writer,{revision:approvedAgain.revision,nameRequestPost:false},named.id).post;
  assert.equal(flipped.nameRequestPost,false);assert.equal(flipped.approval,null);assert.equal(flipped.contentVersion,approvedAgain.contentVersion+1);
  // GA1: non-boolean input (including null) is strictly rejected with 400 on both create and update
  for(const bad of [null,'true','false',1,0,{}]){
    assert.throws(()=>f.create({nameRequestPost:bad}),{status:400},'create: '+JSON.stringify(bad));
    assert.throws(()=>f.service.savePost(f.users.writer,{revision:flipped.revision,nameRequestPost:bad},named.id),{status:400},'update: '+JSON.stringify(bad));
  }
});

// 릴스 표지 그림(2026-12-25): 승인 지문이 판 전체를 먹으므로, 표지가 없는 판의 모양은 한 글자도 달라지면 안 된다.
const reelPost=(extra={})=>({variants:[{channelId:'ig',text:'릴스 문구',format:'reel',media:[{id:'film',assetId:'film',url:'/api/social/media/film',type:'video',mimeType:'video/mp4',sha256:'a'.repeat(64)}],...extra}]});
const coverRef={assetId:'cover',id:'cover',url:'/api/social/media/cover',type:'image',mimeType:'image/jpeg',sha256:'b'.repeat(64),width:1080,height:1920,byteSize:300000};

test('표지 그림은 보낸 판에만 남고, 없는 판의 저장 모양과 승인은 예전 그대로다',async t=>{
  const f=await fixture(t),plain=f.approve(f.create(reelPost()));
  assert.deepEqual(Object.keys(plain.variants[0]),['channelId','title','text','format','publicationFormat','media','options','dm','copyVariants']);
  assert.equal(f.create(reelPost({cover:null})).variants[0].cover,undefined,'빈 값은 없는 것과 같다');
  const kept=f.service.savePost(f.users.writer,{revision:plain.revision,variants:plain.variants},plain.id).post;assert.equal(kept.approval.hash,plain.approval.hash);assert.equal(kept.contentVersion,plain.contentVersion);
  const post=f.approve(f.create(reelPost({cover:coverRef})));assert.equal(post.variants[0].cover.sha256,coverRef.sha256);assert.deepEqual(post.variants[0].media.map(m=>m.id),['film'],'표지는 첨부 수에 들지 않는다');
  f.schedule(post);await f.service.tick();assert.deepEqual(f.sends[0].variant.cover,post.variants[0].cover);
  const {cover:_,...without}=post.variants[0],edited=f.service.savePost(f.users.writer,{revision:f.service.get(f.users.writer,post.id).post.revision,variants:[without]},post.id).post;
  assert.equal(edited.approval,null,'표지를 빼는 것도 승인 내용이 바뀌는 일이다');assert.equal(edited.contentVersion,post.contentVersion+1);
});

test('표지 그림은 올려 둔 사진 한 장만 받고, 함께 보내지 못하는 연결이면 미리 알린다',async t=>{
  const f=await fixture(t);
  for(const cover of ['cover.jpg',[coverRef],{},{url:'https://example.com/cover.jpg'},{...coverRef,assetId:''},{...coverRef,type:'video'},{...coverRef,type:undefined,mimeType:'video/mp4'}])assert.throws(()=>f.create(reelPost({cover})),{status:400},JSON.stringify(cover));
  assert.ok(f.create(reelPost({cover:coverRef})).validation.warnings.some(w=>/표지 그림을 함께 보내지 못해요/.test(w)));
  const ready=await fixture(t,{capability:()=>({mode:'automatic',canPublish:true,formats:['reel'],coverMediaTypes:['image/jpeg']})});
  assert.deepEqual(ready.create(reelPost({cover:coverRef})).validation.warnings,[]);
});

test('표지를 빼고 나간 게시물은 작업에 남고, 표지까지 나간 게시물에는 아무 말도 붙지 않는다',async t=>{
  for(const dropped of [true,false]){
    const f=await fixture(t,{publish:async()=>({status:'published',url:'https://www.instagram.com/p/ABCDE/',publishedAt:'2026-10-13T00:00:00.000Z',...(dropped?{coverDropped:true}:{})})});
    const [job]=f.schedule(f.approve(f.create(reelPost({cover:coverRef}))));await f.service.tick();const saved=f.store.get('socialPublishJobs',job.id);
    assert.equal(saved.status,'published');assert.equal(saved.coverDropped,dropped?true:undefined);assert.equal(saved.message,dropped?'Instagram이 표지 그림을 받지 않아 영상 속 장면이 표지로 나갔어요.':null);
  }
});

test('표지를 뺀 사실은 결과를 기다리는 동안에도 남고, 게시되지 않고 끝나면 지워져 다음 시도에 옮지 않는다',async t=>{
  let answer={status:'processing',coverDropped:true};
  const f=await fixture(t,{publish:async()=>answer,status:async()=>{if(!answer)throw Error('lost');return answer;}}),saved=id=>f.store.get('socialPublishJobs',id),act=(id,input)=>f.service.jobAction(f.users.manager,id,input);
  const run=async()=>{answer={status:'processing',coverDropped:true};const [job]=f.schedule(f.approve(f.create(reelPost({cover:coverRef}))));await f.service.tick();assert.deepEqual([saved(job.id).status,saved(job.id).coverDropped],['processing',true]);return job.id;};
  const lost=await run();answer=null;await act(lost,{action:'reconcile'});assert.deepEqual([saved(lost).status,saved(lost).coverDropped],['unknown',true]);
  await act(lost,{action:'manual_complete',publicationUrl:'https://www.instagram.com/p/ABCDE/',publishedAt:'2026-10-13T00:00:00.000Z'});
  assert.equal(saved(lost).coverDropped,true);assert.match(saved(lost).message,/영상 속 장면이 표지로 나갔어요/);
  const failed=await run();answer={status:'failed',definitive:true,retryable:true,coverDropped:true};await act(failed,{action:'reconcile'});
  assert.equal(saved(failed).status,'failed');assert.equal(Object.hasOwn(saved(failed),'coverDropped'),false);
});

test('SNS 앱에서 마무리하는 예약은 승인한 표지 그림도 파일로 내준다',async t=>{
  const f=await fixture(t),post=f.approve(f.create(reelPost({cover:coverRef,options:{notifyOnly:true}}))),[job]=f.schedule(post),{media}=f.service.get(f.users.manager,post.id).jobs[0].handoff;
  assert.deepEqual(media.map(m=>[m.id,m.role]),[['film',undefined],['cover','cover']]);assert.deepEqual(Object.keys(media[0]),['id','assetId','url','type','mimeType','sha256']);
  const actor=f.store.get('users',f.users.manager.id),bytes=Buffer.concat([Buffer.from([255,216,255,224]),Buffer.from('cover-file')]),sha256=createHash('sha256').update(bytes).digest('hex'),id=randomUUID(),diskName=id+'.jpg';
  await mkdir(join(f.directory,'studio-media'),{recursive:true});await writeFile(join(f.directory,'studio-media',diskName),bytes);
  f.store.put('socialMedia','cover',{id:'cover',ownerId:f.users.writer.id,teamId:'a',diskName,fileName:'표지.jpg',mimeType:'image/jpeg',byteSize:bytes.length,sha256});
  const live=f.store.get('socialPublishJobs',job.id);live.snapshot.variant.cover={...live.snapshot.variant.cover,sha256};live.snapshot.variant.media=[];live.snapshot.post.variants[0]=live.snapshot.variant;f.store.put('socialPublishJobs',job.id,live);
  const marketing=createSocialMarketingService({store:f.store}),context=f.service.handoff(actor,job.id),file=await marketing.downloadHandoff(actor,context.variant.cover,context);
  assert.deepEqual(file.bytes,bytes);await assert.rejects(marketing.downloadHandoff(actor,{...context.variant.cover,sha256:'c'.repeat(64)},context),{status:409});
});
