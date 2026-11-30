import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from './store.mjs';
import {createClientProjectsService} from './client-projects.mjs';
import {createClientSearchService} from './client-search.mjs';
import {emptyPulseStudio} from './pulse-studio.mjs';

const now='2026-10-12T03:00:00.000Z',status=(fn,expected)=>assert.throws(fn,error=>error.status===expected),word='자막';
async function fixture(t){
  const directory=await mkdtemp(join(tmpdir(),'synk-client-search-')),store=new Store(directory);t.after(async()=>{store.close();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));assert.ok(directory.includes('synk-client-search-'));await rm(directory,{recursive:true,force:true});});
  const users={};for(const [name,role,teamId]of [['owner','member','a'],['reviewer','member','a'],['viewer','viewer','a'],['manager','manager','a'],['peer','member','a'],['other','member','b'],['admin','admin',null]])users[name]=store.createUser({name,email:name+'@client-search.test',role,teamId});
  const projects=createClientProjectsService({store,clock:()=>now}),service=createClientSearchService({store,clientProjects:projects});
  function create(name='owner',title='자막 소개 프로젝트'){return projects.save(users[name],{title,customerName:'자막 고객',summary:'처음 전달한 요청',internalNotes:'자막 메모',reviewerId:name==='owner'?users.reviewer.id:null}).project;}
  const p=create(),id=p.id;
  function seed(){const row=store.get('clientProjects',id),assetId=randomUUID(),sceneId=randomUUID(),conceptId=randomUUID(),previewId=randomUUID(),finalId=randomUUID(),messageId=randomUUID(),reviewId=randomUUID(),referenceId=randomUUID(),duplicateReferenceId=randomUUID();row.receiptId='SYNK-자막-2026';row.intake={receivedAt:now,files:[{id:randomUUID(),kind:'attachment',fileName:'자막 고객원본.pdf'}]};row.versions=[{id:previewId,kind:'preview',label:'자막 첫시안',createdAt:now,approvedAt:now,url:'https://example.test/preview'},{id:finalId,kind:'final',label:'자막 최종본',createdAt:now,approvedPreviewId:previewId,guide:'자막 사용 안내를 확인해 주세요.',media:{id:randomUUID(),fileName:'자막 최종파일.mp4'}}];row.messages=[{id:messageId,author:'customer',visibility:'customer',action:'feedback',text:'자막 색상을 수정해주세요.',at:now,versionId:previewId,seconds:12.5,resolved:false},{id:randomUUID(),author:'staff',visibility:'customer',text:'자막 답변입니다.',at:now},{id:randomUUID(),author:'staff',visibility:'internal',text:'자막 내부 대화',at:now}];row.studio={...emptyPulseStudio(),assets:[{id:assetId,fileName:'자막 제작원본.png',author:'staff',at:now}],references:[{id:referenceId,label:'자막 연결자료',assetId,at:now},{id:duplicateReferenceId,label:'자막 웹참고',url:'https://example.test/reference',at:now},{id:randomUUID(),label:'자막 같은주소',url:'https://example.test/reference',at:now}],concepts:[{id:conceptId,title:'자막 기획이름',assetId,visibility:'internal',revision:1,at:now}],scenes:[{id:sceneId,title:'자막 첫장면',assetId,visibility:'customer',revision:1,at:now}],sceneReviews:[{id:reviewId,sceneId,status:'changes',sceneRevision:1,author:'customer',text:'자막 장면 수정 의견',at:now}],comments:[{id:randomUUID(),targetType:'scene',targetId:sceneId,targetRevision:1,visibility:'customer',text:'자막 장면 댓글',at:now},{id:randomUUID(),targetType:'project',targetId:null,visibility:'customer',text:'자막 프로젝트 의견',at:now}]};store.put('clientProjects',id,row);return {assetId,sceneId,conceptId,previewId,finalId,messageId,reviewId,referenceId,duplicateReferenceId};}
  const search=(input={},name='owner')=>service.search(users[name],{query:word,limit:50,...input}),snapshot=()=>store.db.prepare('SELECT kind,id,body FROM documents ORDER BY kind,id').all();
  return {store,users,projects,service,id,create,seed,search,snapshot};
}

test('late matches authenticate earlier nonmatching material and ignore excluded kinds',async t=>{
  const f=await fixture(t);
  const project=f.store.get('clientProjects',f.id);
  project.studio={...emptyPulseStudio(),assets:Array.from({length:540},(_,i)=>({
    id:randomUUID(),fileName:i<532?'서류-'+i:' Ｃａｆｅ́  자료 '+i,at:now
  }))};
  f.store.put('clientProjects',f.id,project);
  const options={query:' CAFÉ ',kinds:['material'],limit:2};
  const first=f.search(options);
  assert.equal(first.total,8);
  assert.equal(first.items.length,2);
  const next={...options,cursor:first.nextCursor};
  const second=f.search(next);
  assert.equal(second.items.length,2);
  assert.ok(!first.items.some(x=>second.items.some(y=>x.id===y.id)));
  project.internalNotes='A different excluded note';
  f.store.put('clientProjects',f.id,project);
  assert.deepEqual(f.search(next),second);
  project.studio.assets[0].fileName='바뀐 다른 서류';
  f.store.put('clientProjects',f.id,project);
  status(()=>f.search(next),409);
});

test('search finds all six saved source types with title priority and no source writes',async t=>{
  const f=await fixture(t);f.seed();const before=f.snapshot(),result=f.search();assert.deepEqual(new Set(result.items.map(item=>item.kind)),new Set(['project','note','message','scene','material','delivery']));assert.equal(result.items[0].kind,'project');assert.equal(result.total,result.items.length);assert.equal(result.projects[0].count,result.total);assert.equal(result.hasMore,false);assert.deepEqual(f.snapshot(),before);assert.ok(result.items.every(item=>item.snippet.includes(word)));assert.ok(result.items.every(item=>Object.keys(item).every(key=>['id','kind','projectId','projectTitle','projectStage','title','href','updatedAt','snippet'].includes(key))));assert.match(result.items.find(item=>item.id.includes(':scene-review:')).snippet,/수정 의견/);assert.match(result.items.find(item=>item.kind==='delivery').snippet,/사용 안내/);
});

test('NFKC and whitespace matching is literal AND within one source and snippets show the nearby match',async t=>{
  const f=await fixture(t),row=f.store.get('clientProjects',f.id);row.internalNotes='앞'.repeat(600)+' ＡＢＣ　영상 자막 필요한 부분 '+'뒤'.repeat(600);row.messages=[{id:randomUUID(),author:'staff',visibility:'customer',text:'코끼리만 여기',at:now},{id:randomUUID(),author:'staff',visibility:'customer',text:'바나나만 여기',at:now}];f.store.put('clientProjects',row.id,row);
  const result=f.search({query:'  abc\t 자막  '});assert.equal(result.query,'abc 자막');assert.equal(result.total,1);assert.match(result.items[0].snippet,/ABC 영상 자막/);assert.ok(result.items[0].snippet.length<=222);assert.ok(result.items[0].snippet.startsWith('…'));assert.equal(f.search({query:'코끼리 바나나'}).total,0);assert.equal(f.search({query:'.*'}).total,0);row.internalNotes='.* 그대로 찾기';f.store.put('clientProjects',row.id,row);assert.equal(f.search({query:'.*'}).total,1);
});

test('current project permissions match the existing workspace for owner reviewer manager viewer and admin',async t=>{
  const f=await fixture(t);f.seed();f.create('other','자막 외부 프로젝트');for(const name of ['owner','reviewer','manager','viewer']){const result=f.search({},name);assert.ok(result.items.length);assert.ok(result.items.every(item=>item.projectId===f.id));assert.doesNotMatch(JSON.stringify(result),/외부 프로젝트/);}assert.equal(f.search({},'peer').total,0);assert.equal(f.search({},'admin').matchingProjectCount,2);
  f.store.put('users',f.users.reviewer.id,{...f.users.reviewer,teamId:'b'});assert.equal(f.search({},'reviewer').total,0);f.store.put('users',f.users.viewer.id,{...f.users.viewer,teamId:'b'});assert.ok(f.search({},'viewer').items.every(item=>item.projectId!==f.id));f.store.put('users',f.users.owner.id,{...f.users.owner,active:false});status(()=>f.search(),401);
});

test('filters retain complete permitted project facet counts before applying the selected project',async t=>{
  const f=await fixture(t);f.seed();const second=f.create('owner','자막 두 번째'),result=f.search({limit:1,kinds:['note'],projectId:second.id});assert.equal(result.total,1);assert.equal(result.items[0].projectId,second.id);assert.equal(result.projects.length,2);assert.equal(result.projects.find(row=>row.id===f.id).count,2);assert.equal(result.projects.find(row=>row.id===second.id).count,1);assert.equal(result.matchingProjectCount,2);
  const noMatches=f.search({query:'절대로없음',projectId:second.id});assert.deepEqual(noMatches.projects,[{id:second.id,title:'자막 두 번째',count:0}]);assert.equal(noMatches.total,0);status(()=>f.search({projectId:randomUUID()}),404);
});

test('signed cursor paging is deterministic without duplicates and stale contents query or account are rejected',async t=>{
  const f=await fixture(t);f.seed();const all=f.search(),seen=[];let cursor=null;do{const page=f.search({limit:2,cursor});seen.push(...page.items.map(item=>item.id));cursor=page.nextCursor;}while(cursor);assert.deepEqual(seen,all.items.map(item=>item.id));assert.equal(new Set(seen).size,all.total);
  const first=f.search({limit:2}),token=first.nextCursor;assert.ok(token);status(()=>f.search({limit:2,cursor:token.slice(0,-3)+'xxx'}),409);status(()=>f.search({query:'고객',limit:2,cursor:token}),409);status(()=>f.search({limit:3,cursor:token}),409);status(()=>f.search({limit:2,cursor:token},'admin'),409);
  const row=f.store.get('clientProjects',f.id);row.messages.splice(0,1);f.store.put('clientProjects',row.id,row);status(()=>f.search({limit:2,cursor:token}),409);
});

test('deleted hidden private dangling and draft source text cannot appear in search or counts',async t=>{
  const f=await fixture(t);f.seed();const row=f.store.get('clientProjects',f.id),secret='비노출표식';row.contact=secret;row.history.push({id:randomUUID(),text:secret,at:now});row.messages.push(...[{visibility:'private'},{visibility:'customer',deleted:true},{visibility:'internal',hidden:true},{visibility:'customer',versionId:randomUUID()}].map(extra=>({id:randomUUID(),text:secret,at:now,...extra})));row.studio.history=[{id:randomUUID(),title:secret,description:secret}];row.studio.feedbackRounds={revision:1,rounds:[],drafts:[{id:randomUUID(),text:secret}]};row.studio.sceneReviews.push({id:randomUUID(),sceneId:randomUUID(),author:'customer',status:'changes',text:secret,at:now});row.studio.comments.push({id:randomUUID(),targetType:'concept',targetId:randomUUID(),visibility:'customer',text:secret,at:now});row.studio.assets.push({id:randomUUID(),hidden:true,fileName:secret});f.store.put('clientProjects',row.id,row);f.store.put('clientDrafts','private',{fields:{text:secret}});f.store.put('clientStartupTemplates','private',{label:secret});
  const before=f.snapshot(),result=f.search({query:secret});assert.equal(result.total,0);assert.deepEqual(result.projects,[]);assert.deepEqual(f.snapshot(),before);
});

test('source links preserve message time and version while material aliases follow actual material IDs',async t=>{
  const f=await fixture(t),ids=f.seed(),result=f.search(),url=item=>new URL(item.href,'https://local.test');assert.equal(url(result.items.find(item=>item.kind==='project')).searchParams.get('record'),'1');const message=result.items.find(item=>item.id.endsWith(':message:'+ids.messageId));assert.equal(url(message).searchParams.get('message'),ids.messageId);assert.equal(url(message).searchParams.get('version'),ids.previewId);assert.equal(url(message).searchParams.get('seconds'),'12.5');assert.equal(url(result.items.find(item=>item.id===f.id+':note:'+f.id)).searchParams.get('note'),'1');
  for(const title of ['자막 연결자료','자막 기획이름','자막 첫장면']){const material=result.items.find(item=>item.kind==='material'&&item.title===title);assert.equal(url(material).searchParams.get('materialId'),'asset:'+ids.assetId);}
  const duplicate=result.items.find(item=>item.title==='자막 같은주소');assert.equal(url(duplicate).searchParams.get('materialId'),'reference:'+ids.duplicateReferenceId);const review=result.items.find(item=>item.id.endsWith(':scene-review:'+ids.reviewId));assert.equal(url(review).searchParams.get('review'),ids.reviewId);assert.equal(url(review).searchParams.get('tab'),'history');assert.equal(url(review).pathname,'/pulse-app/');const delivery=result.items.find(item=>item.kind==='delivery');assert.equal(url(delivery).searchParams.get('version'),ids.finalId);
});

test('deleting a current source removes it immediately and archived originals retain the same existing read access',async t=>{
  const f=await fixture(t),ids=f.seed(),row=f.store.get('clientProjects',f.id);row.studio.references=row.studio.references.filter(item=>item.id!==ids.referenceId);row.studio.history.push({id:ids.referenceId,label:'자막 연결자료'});f.store.put('clientProjects',row.id,row);assert.equal(f.search({query:'연결자료'}).total,0);row.stage='archived';f.store.put('clientProjects',row.id,row);assert.ok(f.search().items.length);assert.ok(f.search().items.every(item=>item.projectStage==='archived'));row.ownerId=f.users.other.id;row.teamId='b';row.reviewerId=null;f.store.put('clientProjects',row.id,row);assert.equal(f.search().total,0);status(()=>f.search({projectId:row.id}),404);
});

test('invalid input and unavailable source fail rather than reporting an empty successful search',async t=>{
  const f=await fixture(t),before=f.snapshot();for(const input of [{query:''},{query:'가'},{query:'x'.repeat(161)},{query:'ab\u0000'},{query:12},{query:'가나',regex:true},{query:'가나',kinds:[]},{query:'가나',kinds:['private']},{query:'가나',kinds:['note','note']},{query:'가나',limit:51},{query:'가나',projectId:'bad'},{query:'가나',cursor:{}}])status(()=>f.service.search(f.users.owner,input),400);assert.deepEqual(f.snapshot(),before);const source=f.projects.searchSources;f.projects.searchSources=()=>{throw Object.assign(new Error('source unavailable'),{status:503});};status(()=>f.search(),503);f.projects.searchSources=source;
});

test('lightweight sources retain exactly the existing workspace ACL without derived work or private collections',async t=>{
  const f=await fixture(t);f.seed();f.create('other');for(const user of Object.values(f.users)){assert.deepEqual(f.projects.searchSources(user).map(row=>row.id).sort(),f.projects.workspace(user).projects.map(row=>row.id).sort());}
  const row=f.store.get('clientProjects',f.id);row.studio.feedbackRounds={drafts:[{text:'PRIVATE-DRAFT'}]};row.studio.history=[{text:'PRIVATE-HISTORY'}];f.store.put('clientProjects',row.id,row);const source=f.projects.searchSources(f.users.owner)[0];assert.ok(!Object.hasOwn(source,'schedule'));assert.ok(!Object.hasOwn(source,'inviteHash'));assert.ok(!Object.hasOwn(source,'contact'));assert.doesNotMatch(JSON.stringify(source),/PRIVATE-DRAFT|PRIVATE-HISTORY/);f.projects.workspace=()=>{throw new Error('Derived workspace should not run');};assert.ok(f.search().total);
});

test('500 material metadata rows remain paginated and large project sets have explicit bounded facets',async t=>{
  const f=await fixture(t),row=f.store.get('clientProjects',f.id);row.studio={...emptyPulseStudio(),assets:Array.from({length:500},(_,index)=>({id:randomUUID(),fileName:'자막 자료 '+index+'.png',author:'staff',at:now}))};f.store.put('clientProjects',row.id,row);const before=f.snapshot(),start=performance.now(),result=f.search({kinds:['material'],limit:20}),durationMs=performance.now()-start;assert.equal(result.total,500);assert.equal(result.items.length,20);assert.equal(result.hasMore,true);assert.deepEqual(f.snapshot(),before);assert.ok(JSON.stringify(result).length<18000);t.diagnostic(JSON.stringify({scenario:'one project with 500 saved material records',durationMs:Math.round(durationMs*100)/100,resultBytes:Buffer.byteLength(JSON.stringify(result))}));
  const addProjects=(start,count)=>f.store.transaction(()=>{for(let index=start;index<start+count;index++){const id=randomUUID();f.store.put('clientProjects',id,{...row,id,title:'자막 프로젝트 '+index,studio:emptyPulseStudio()});}});
  addProjects(0,29);const mediumBefore=f.snapshot(),mediumStart=performance.now(),medium=f.search({limit:20}),mediumMs=performance.now()-mediumStart;assert.equal(medium.items.length,20);assert.equal(medium.matchingProjectCount,30);assert.equal(medium.projects.length,30);assert.equal(medium.projectsTruncated,false);assert.deepEqual(f.snapshot(),mediumBefore);t.diagnostic(JSON.stringify({scenario:'30 saved projects plus 500 material records',durationMs:Math.round(mediumMs*100)/100,resultBytes:Buffer.byteLength(JSON.stringify(medium))}));
  addProjects(29,470);const manyBefore=f.snapshot(),manyStart=performance.now(),many=f.search({limit:20}),manyMs=performance.now()-manyStart;assert.equal(many.items.length,20);assert.equal(many.matchingProjectCount,500);assert.equal(many.projects.length,200);assert.equal(many.projectsTruncated,true);assert.ok(JSON.stringify(many).length<60000);assert.deepEqual(f.snapshot(),manyBefore);t.diagnostic(JSON.stringify({scenario:'500 saved projects plus 500 material records',durationMs:Math.round(manyMs*100)/100,resultBytes:Buffer.byteLength(JSON.stringify(many))}));
});
