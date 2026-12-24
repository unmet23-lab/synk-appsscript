import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createSocialMarketingService} from './social-marketing.mjs';

test('inbox responses hide post proof and saving cannot create or overwrite it',t=>{
  const f=fixture(t),channel=f.store.get('channels','a');
  f.store.put('channels','a',{...channel,platform:'facebook',externalId:'100'});
  const forged={source:'client'},manual=f.service.saveInbox(f.user,{channelId:'a',text:'문의',metaPostProof:forged}).item;
  const assertHidden=row=>assert.equal(Object.hasOwn(row,'metaPostProof'),false);
  assertHidden(manual);
  assertHidden(f.store.get('socialInbox',manual.id));
  const imported={...manual,id:'collected',source:'api:facebook',sourceAccountId:'100',nativePostId:'100_200',externalId:'200_300'};
  f.store.put('socialInbox',imported.id,imported);
  const edited=f.service.saveInbox(f.user,{revision:1,metaPostProof:forged},imported.id).item;
  assertHidden(edited);
  assertHidden(f.store.get('socialInbox',imported.id));
  const trusted={source:'meta-post-comments',channelId:'a',sourceAccountId:'100',nativePostId:'100_200',externalId:'200_300',parentExternalId:null,connectionVersion:0,observedAt:manual.createdAt};
  f.store.put('socialInbox',imported.id,{...edited,metaPostProof:trusted});
  f.service.inbox(f.user).forEach(assertHidden);
  assertHidden(f.service.saveInbox(f.user,{revision:edited.revision,replyDraft:'새 초안',metaPostProof:forged},imported.id).item);
  assert.deepEqual(f.store.get('socialInbox',imported.id).metaPostProof,trusted);
});

function fixture(t){const directory=mkdtempSync(join(tmpdir(),'synk-social-marketing-')),store=new Store(directory);t.after(()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});const user=store.createUser({email:'owner@example.test',name:'담당자',role:'member',teamId:'a'}),other=store.createUser({email:'other@example.test',name:'다른 담당자',role:'member',teamId:'b'}),admin=store.createUser({email:'admin@example.test',name:'관리자',role:'admin'});store.put('channels','a',{id:'a',platform:'instagram',displayName:'합성 IG',handle:'test',ownerIds:[user.id],teamId:'a',active:true});store.put('channels','b',{id:'b',platform:'youtube',displayName:'합성 YT',ownerIds:[other.id],teamId:'b',active:true});const performance={list:()=>({entries:[],metricDefinitions:[]})};const service=createSocialMarketingService({store,performance,clock:()=> '2026-10-13T00:00:00.000Z'});return {store,user,other,admin,service,performance};}
test('account metadata persists without changing account ownership or OAuth',t=>{const f=fixture(t);f.store.setSecret('channel:a',{secret:'private'});f.service.saveAccount(f.user,'a',{brand:'SYNK LAB',language:'en',timeZone:'America/New_York'});assert.equal(f.store.get('channels','a').brandId,'SYNK LAB');assert.deepEqual(f.store.get('channels','a').ownerIds,[f.user.id]);assert.deepEqual(f.store.secret('channel:a'),{secret:'private'});assert.throws(()=>f.service.saveAccount(f.other,'a',{brand:'bad'}),{status:403});assert.throws(()=>f.service.saveAccount(f.user,'a',{timeZone:'invalid'}));assert.doesNotMatch(JSON.stringify(f.service.accounts(f.user)),/private|합성 YT/);});
test('campaigns follow live channel permission, reject stale edits and invalid spans',t=>{const f=fixture(t),c=f.service.saveCampaign(f.user,{name:'테스트 캠페인',channelIds:['a'],startAt:'2026-10-13',endAt:'2026-11-01'}).campaign;assert.equal(f.service.workspace(f.other,{posts:[],jobs:[]}).campaigns.length,0);assert.throws(()=>f.service.saveCampaign(f.user,{name:'stale'},c.id),{status:409});assert.throws(()=>f.service.saveCampaign(f.user,{name:'bad',startAt:'2027-01-01',endAt:'2026-01-01'}));f.store.put('channels','a',{...f.store.get('channels','a'),ownerIds:[]});assert.throws(()=>f.service.readCampaign(f.user,c.id),{status:403});});
test('manual inbox keeps provenance, reply draft is never sent, assignment requires live access',t=>{const f=fixture(t),item=f.service.saveInbox(f.user,{channelId:'a',kind:'comment',text:'원문 문의',author:'테스트',replyDraft:'답변 초안'}).item;assert.equal(item.source,'manual');assert.equal(item.outboundSent,false);assert.throws(()=>f.service.saveInbox(f.user,{revision:1,assigneeId:f.other.id},item.id),{status:400});assert.throws(()=>f.service.saveInbox(f.other,{revision:1,text:'override'},item.id),{status:403});assert.throws(()=>f.service.saveInbox(f.user,{revision:1,url:'javascript:alert(1)'},item.id));const next=f.service.saveInbox(f.user,{revision:1,status:'resolved'},item.id).item;assert.equal(next.revision,2);assert.equal(next.replyDraft,'답변 초안');assert.equal(f.service.workspace(f.other,{posts:[],jobs:[]}).inbox.length,0);});
test('private media references cannot escape current owner permissions',t=>{const f=fixture(t);f.store.put('socialMedia','file',{id:'file',ownerId:f.user.id,teamId:'a',mimeType:'image/png',fileName:'test.png',diskName:'private.png',byteSize:20,sha256:'a'.repeat(64)});assert.equal(f.service.assets(f.other).length,0);assert.throws(()=>f.service.validatePostInput(f.other,{media:[{assetId:'file'}]}),{status:403});const input=f.service.validatePostInput(f.user,{media:[{assetId:'file',url:'https://evil.test/a',sha256:'forged'}]});assert.equal(input.media[0].url,'/api/social/media/file');assert.equal(input.media[0].sha256,'a'.repeat(64));assert.doesNotMatch(JSON.stringify(f.service.assets(f.user)),/diskName|private\.png/);});
test('unapproved client media is omitted from assets and workspace but still blocked for posting',t=>{
  const {store,user}=fixture(t),clientProjects=createClientProjectsService({store});
  const service=createSocialMarketingService({store,clientProjects});
  const pending={id:'pending',ownerId:user.id,fileName:'pending.png',mimeType:'image/png',byteSize:8};
  store.put('socialMedia',pending.id,pending);
  store.put('socialMedia','ready',{...pending,id:'ready',fileName:'ready.png'});
  store.put('clientProjects','client',{id:'client',ownerId:user.id,stage:'review',versions:[
    {id:'preview',kind:'preview',media:pending}
  ]});

  assert.deepEqual(service.assets(user).map(asset=>asset.id),['ready']);
  assert.deepEqual(service.workspace(user,{posts:[],jobs:[]}).assets.map(asset=>asset.id),['ready']);
  assert.throws(()=>service.validatePostInput(user,{media:[{assetId:pending.id}]}),{status:409});
});

test('client assets skip a project archived since listing and propagate server errors',t=>{
  const {store,user}=fixture(t);
  const listed={id:'client',ownerId:user.id,stage:'delivered',versions:[
    {id:'preview',kind:'preview',approvedAt:'2026-10-12T00:00:00Z'},
    {id:'final',kind:'final',approvedPreviewId:'preview',media:{id:'final-media'}}
  ]};
  store.put('clientProjects',listed.id,{...listed,stage:'archived'});
  const clientProjects={workspace:()=>({projects:[listed]}),project:(_,id)=>store.get('clientProjects',id)};
  const service=createSocialMarketingService({store,clientProjects});
  assert.deepEqual(service.assets(user),[]);

  const failure=Object.assign(new Error('project read failed'),{status:500});
  clientProjects.project=()=>{throw failure;};
  assert.throws(()=>service.assets(user),error=>error===failure);
});

test('source formatting preserves facts and labels overflow rather than silently clipping',t=>{const f=fixture(t),text='가'.repeat(2300),result=f.service.variants(f.user,{body:text,channelIds:['a']});assert.equal(result.generated,false);assert.equal(result.variants[0].text,text);assert.equal(result.variants[0].needsEdit,true);assert.throws(()=>f.service.variants(f.other,{body:'문구',channelIds:['a']}),{status:403});});
test('campaign metrics preserve zero and missing observations and compare matched samples only',t=>{const f=fixture(t);const cp={hours:24,status:'recorded',metrics:{views:0,likes:null},metricProvenance:{views:{source:'manual',unit:'views',timing:'on-time',measurementWindowMissed:false}},observedAt:'2026-10-12T00:00:00Z'};f.performance.list=()=>({entries:[{id:'measure',channelId:'a',url:'https://www.instagram.com/p/test/',checkpoints:[cp]}],metricDefinitions:[{id:'views'}]});const data={posts:[{id:'post',title:'테스트',purpose:'교육'}],jobs:[{id:'job',postId:'post',channelId:'a',status:'published',publicationUrl:'https://www.instagram.com/p/test/',publishedAt:'2026-10-11T00:00:00Z',updatedAt:'2026-10-11T00:00:00Z',snapshot:{post:{title:'테스트',purpose:'교육'},variant:{format:'image'}}}]};const report=f.service.insights(f.user,data);assert.equal(report.records[0].checkpoints[0].metrics.views,0);assert.equal(report.records[0].checkpoints[0].metrics.likes,null);assert.equal(report.recommendations[0].sampleCount,1);assert.equal(report.recommendations[0].status,'insufficient');assert.deepEqual(report.recommendations[0].timeSlots,[]);assert.equal(report.weekly.published,1);});
test('notification read receipts are per user and state change creates a new event',t=>{const f=fixture(t),social={jobs:[{id:'job',channelId:'a',status:'unknown',updatedAt:'2026-10-13T00:00:00Z'}]};const note=f.service.notifications(f.user,social)[0];f.service.readNotifications(f.user,social,note.id);assert.equal(f.service.notifications(f.user,social)[0].unread,false);assert.equal(f.service.notifications(f.admin,social)[0].unread,true);social.jobs[0].status='published';assert.notEqual(f.service.notifications(f.user,social)[0].id,note.id);assert.equal(f.service.notifications(f.user,social)[0].unread,true);f.store.put('users',f.user.id,{...f.user,active:false});assert.throws(()=>f.service.notifications(f.user,social),{status:401});});

test('a published post stays in notifications for a week while one that needs attention stays until it is resolved',t=>{
  const f=fixture(t),social={jobs:[{id:'old',channelId:'a',status:'published',publishedAt:'2026-10-01T00:00:00Z',updatedAt:'2026-10-01T00:00:00Z'},{id:'recent',channelId:'a',status:'published',publishedAt:'2026-10-12T00:00:00Z',updatedAt:'2026-10-12T00:00:00Z'},{id:'stuck',channelId:'a',status:'unknown',updatedAt:'2026-09-01T00:00:00Z'}]};
  assert.deepEqual(f.service.notifications(f.user,social).map(n=>n.id.split(':')[2]).sort(),['recent','stuck']);
});

test('insights meet their performance record across address forms and never build the full comparison list',t=>{const f=fixture(t);
  const cp={hours:24,status:'recorded',metrics:{views:10},metricProvenance:{views:{source:'official',unit:'count',timing:'on-time'}}};
  const entries=[{id:'e1',channelId:'a',url:'https://www.instagram.com/p/ABC123/',publishedAt:'2026-10-12T00:00:00Z',checkpoints:[cp]}];
  const service=createSocialMarketingService({store:f.store,clock:()=>'2026-10-13T00:00:00.000Z',performance:{observations:()=>({entries,metricDefinitions:[]}),list:()=>{throw new Error('the comparison list is not needed');}}});
  const social={jobs:[{id:'reel',channelId:'a',status:'published',publishedAt:'2026-10-12T00:00:00Z',publicationUrl:'https://www.instagram.com/reel/ABC123/?igsh=xyz'}]};
  const record=service.insights(f.user,social).records[0];assert.equal(record.entryId,'e1');assert.equal(record.checkpoints.length,1);
});

test('an account classification saved from a stale screen is refused instead of overwriting the newer one',t=>{const f=fixture(t);
  const first=f.service.saveAccount(f.user,'a',{brandId:'LAB',revision:0}).account;assert.equal(first.metaRevision,1);
  assert.throws(()=>f.service.saveAccount(f.user,'a',{brandId:'PULSE',revision:0}),{status:409});assert.equal(f.store.get('channels','a').brandId,'LAB');
  assert.equal(f.service.saveAccount(f.user,'a',{category:'교육'}).account.metaRevision,2,'a screen that sends no revision still saves');
});

test('the asset list reads client projects a few times, not once per file, and keeps the approval rule',t=>{
  const {store,user}=fixture(t),clientProjects=createClientProjectsService({store}),service=createSocialMarketingService({store,clientProjects});
  const file=id=>({id,ownerId:user.id,fileName:id+'.png',mimeType:'image/png',byteSize:8,createdAt:'2026-10-12T00:00:00Z'});
  for(let n=0;n<200;n++)store.put('socialMedia','own-'+n,file('own-'+n));
  for(const id of ['approved','replaced','waiting'])store.put('socialMedia',id,file(id));
  const project=(id,media,preview)=>store.put('clientProjects',id,{id,ownerId:user.id,title:id,stage:'review',updatedAt:'2026-10-12T00:00:00Z',versions:[{id:id+'-p',kind:'preview',label:'시안',...preview},{id:id+'-f',kind:'final',label:'최종',approvedPreviewId:id+'-p',media:file(media)}]});
  project('one','approved',{approvedAt:'2026-10-12T00:00:00Z'});project('two','waiting',{});
  project('three','replaced',{approvedAt:'2026-10-12T00:00:00Z'});const three=store.get('clientProjects','three');store.put('clientProjects','three',{...three,versions:[...three.versions,{id:'newer',kind:'preview',label:'새 시안'}]});
  const all=store.all.bind(store);let reads=0;t.mock.method(store,'all',kind=>{if(kind==='clientProjects')reads++;return all(kind);});
  const ids=service.assets(user).map(row=>row.id);assert.ok(reads<=20,'client project reads '+reads);
  assert.equal(ids.length,201);assert.ok(ids.includes('approved'));assert.ok(!ids.includes('waiting'));assert.ok(!ids.includes('replaced'));
  // 답글함을 짓느라 쉬는 사이에 승인이 옮겨 가도 목록에는 한 시점의 승인만 담긴다.
  project('two','waiting',{});for(let n=0;n<40;n++)store.put('socialInbox','row-'+n,{id:'row-'+n,channelId:'a',kind:'comment',status:'open',text:'문의',source:'manual',createdAt:'2026-10-12T00:00:00Z',updatedAt:'2026-10-12T00:00:00Z',revision:1});
  const steps=service.workspaceSteps(user,{posts:[],jobs:[]});let step=steps.next(),pauses=0,now='one';
  while(!step.done){pauses++;const next=now==='one'?'two':'one';project(next,next==='one'?'approved':'waiting',{approvedAt:'2026-10-12T00:00:00Z'});project(now,now==='one'?'approved':'waiting',{});now=next;step=steps.next();}
  assert.ok(pauses>=3);assert.equal(step.value.assets.filter(row=>['approved','waiting'].includes(row.id)).length,1);
});

test('표지 그림도 첨부처럼 올린 사람의 권한과 저장된 파일 정보로 확인한다(2026-12-25)',t=>{
  const f=fixture(t);f.store.put('socialMedia','cover',{id:'cover',ownerId:f.user.id,teamId:'a',mimeType:'image/jpeg',fileName:'표지.jpg',diskName:'private.jpg',byteSize:20,width:1080,height:1920,sha256:'a'.repeat(64)});
  const post=()=>({variants:[{channelId:'a',cover:{assetId:'cover',url:'https://evil.test/a',sha256:'forged'}}]});
  assert.throws(()=>f.service.validatePostInput(f.other,post()),{status:403});assert.throws(()=>f.service.validatePostInput(f.user,{variants:[{channelId:'a',cover:{assetId:'missing'}}]}),{status:404});
  for(const cover of ['cover',['cover']])assert.throws(()=>f.service.validatePostInput(f.user,{variants:[{channelId:'a',cover}]}),{status:400});
  const {cover}=f.service.validatePostInput(f.user,post()).variants[0];assert.deepEqual([cover.id,cover.url,cover.sha256,cover.mimeType,cover.width,cover.height,cover.byteSize],['cover','/api/social/media/cover','a'.repeat(64),'image/jpeg',1080,1920,20]);
  assert.equal(Object.hasOwn(f.service.validatePostInput(f.user,{variants:[{channelId:'a',media:[]}]}).variants[0],'cover'),false);
});
