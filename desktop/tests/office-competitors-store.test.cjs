'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createFeatureStore,createOfficeFeatures}=require('../src/office-features.cjs');
const feature=require('../src/office-feature-competitors.cjs');
const {repository}=require('../src/office-competitors-store.cjs');
const {createPageFetcher}=require('../src/office-page-fetch.cjs');

async function setup(t,io=fs){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'solio-rivals-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=createFeatureStore(root,io), ctx={store,member:'member_office_a',dept:{id:'dept1',name:'마케팅부'},
    current:()=>true,taskRows:async()=>[],confirmations:new Map(),quota:async()=>({}),now:Date.now};
  const folder=store.dir(ctx.member,'competitors',ctx.dept.id);
  const act=(action,args={})=>feature.act({...ctx,action,args});
  const add=async(n=1)=>act('page-add',{url:'https://shop.example/feed/'+n,name:'가게 '+n,kind:'posts'});
  const snap=()=>feature.snapshot(ctx);
  const spec={member:ctx.member,departmentId:ctx.dept.id,id:randomUUID(),provider:'codex',trigger:'manual'};
  const rss=(title='공지합니다',key='first')=>({status:'ok',http:200,finalUrl:'https://shop.example/feed',contentType:'application/rss+xml',
    text:'<rss version="2.0"><channel><item><title>'+title+'</title><guid>'+key+'</guid><link>https://shop.example/post/'+key+'</link></item></channel></rss>'});
  const run=(read,h={},more={})=>feature.run({...spec,id:randomUUID()},{signal:new AbortController().signal,checkpoint:async()=>true,current:ctx.current,...h},
    {store,now:Date.now,fetcher:{newRun:()=>({read})},turn:()=>assert.fail('structured feed must bypass the model'),...more});
  return {root,ctx,folder,act,add,snap,spec,run,rss};
}

test('동시 목록 변경과 최근 12회 보관, Windows 파일 이름, 첫 읽기와 새 글 경보',async t=>{
  const f=await setup(t);await f.add();
  let release,started;
  const waiting=new Promise(r=>started=r);
  const running=f.run(async()=>{started();await new Promise(r=>release=r);return f.rss();});
  await waiting;await f.add(2);release();
  const first=await running;
  assert.equal(first.counted,true);assert.equal(first.alert,false);
  let snapshot=await f.snap();
  assert.equal(snapshot.list.rivals.length,2);
  assert.equal(snapshot.read.pages.length,1);
  assert.equal(snapshot.read.usage.aiPages,0);
  const next=await f.run(async()=>f.rss('둘째 공지','second'));
  assert.equal(next.alert,true);
  assert.deepEqual((await f.snap()).state.unseen,[next.ref]);
  await f.act('seen');assert.deepEqual((await f.snap()).state.unseen,[]);
  for(let n=0;n<12;n++)await f.run(async()=>f.rss('둘째 공지','second'));
  const names=await fs.readdir(path.join(f.folder,'reads'));
  assert.equal(names.length,12);assert.ok(names.every(n=>!n.includes(':')));
  snapshot=await f.snap();
  assert.ok(snapshot.read,'same-second retention must include the latest receipt');
});

test('깨진 목록은 보존하고 깨진 state만 복구한다. 모르는 칸은 편집을 견딘다',async t=>{
  const f=await setup(t);await f.add();
  const file=path.join(f.folder,'list.json'), list=JSON.parse(await fs.readFile(file));
  list.extra='future';list.rivals[0].extra=3;await fs.writeFile(file,JSON.stringify(list));
  await f.act('owner-rename',{owner:list.rivals[0].id,name:'새 이름'});
  assert.equal((await f.snap()).list.extra,'future');assert.equal((await f.snap()).list.rivals[0].extra,3);
  await fs.writeFile(path.join(f.folder,'state.json'),'{');
  assert.deepEqual((await f.snap()).state.pages,{});
  await fs.writeFile(file,'{');
  assert.equal((await f.snap()).broken,true);
  await assert.rejects(f.add(2),{code:'BROKEN'});assert.equal(await fs.readFile(file,'utf8'),'{');
});

test('두 번 확인한 기록 지우기는 대기 및 진행 중 거절하고 목록은 보존한다',async t=>{
  const f=await setup(t);await f.add();await f.run(async()=>f.rss());
  const first=await f.act('clear');
  assert.ok(first.confirm);assert.equal((await f.snap()).reads.length,1);
  for(const status of ['queued','running']){
    f.ctx.taskRows=async()=>[{departmentId:'dept1',feature:'competitors',status}];
    await assert.rejects(f.act('clear',{confirm:first.confirm}),{code:'BUSY'});
  }
  f.ctx.taskRows=async()=>[];
  await assert.rejects(f.act('clear',{confirm:'wrong'}),{code:'VALUE'});
  await f.act('clear',{confirm:first.confirm});
  const snapshot=await f.snap();
  assert.equal(snapshot.read,null);assert.equal(snapshot.list.rivals.length,1);
});

test('취소와 계정 변경이 확정 직전에 일어나면 읽은 파일을 쓰지 않는다',async t=>{
  const f=await setup(t);await f.add();
  const controller=new AbortController();
  await assert.rejects(f.run(async()=>{controller.abort();return f.rss();},{signal:controller.signal,checkpoint:async()=>!controller.signal.aborted}));
  assert.equal((await f.snap()).read,null);
  const repo=repository(f.ctx.store,f.ctx.member,f.ctx.dept.id,()=>false);
  await assert.rejects(repo.saveList({}),{code:'AUTH_CHANGED'});
  assert.equal((await f.snap()).list.rivals.length,1);
});

test('확정 뒤 업무 취소나 앱 재시작 시 원본에서 결과와 안 본 알림을 복구한다',async t=>{
  let stop=false;
  const io={...fs,renameSync(src,dest){
    if(stop&&path.basename(dest)==='state.json')throw Object.assign(new Error('interrupted'),{code:'EBUSY'});
    require('node:fs').renameSync(src,dest);
  }};
  const f=await setup(t,io);await f.add();await f.run(async()=>f.rss());
  stop=true;await assert.rejects(f.run(async()=>f.rss('새 공지','next')));
  stop=false;
  const reopened={...f.ctx,store:createFeatureStore(f.root)};
  const restored=await feature.snapshot(reopened);
  assert.equal(restored.read.changes.length,1);assert.deepEqual(restored.state.unseen,[restored.read.id]);
  assert.equal(restored.read.pages[0].baseline,restored.reads[1]);
});

test('권한이 없는 계정은 IPC에서 목록 읽기와 추가가 모두 거절된다',async t=>{
  const f=await setup(t);const service=createOfficeFeatures({userData:f.root,authorized:async()=>false,departments:async()=>[f.ctx.dept]});
  const a={synk_user_id:f.ctx.member},input={feature:'competitors',departmentId:f.ctx.dept.id};
  assert.equal((await service.snapshot(a,input)).code,'NOT_ALLOWED');
  assert.equal((await service.act(a,{...input,action:'page-add',args:{url:'https://shop.example/'}})).code,'NOT_ALLOWED');
  await assert.rejects(fs.stat(f.folder),{code:'ENOENT'});
});

const busyBoard=()=>Object.assign(new Error('board file is busy'),{code:'BOARD_BUSY'});
const html=(url,text)=>({status:'ok',http:200,finalUrl:url,contentType:'text/html',text});

// 검수 P1-1: robots.txt를 못 읽으면 영구 사유 robots로 적혀 counted가 참이 되고 매주 자리를 썼다.
test('robots.txt를 이름 풀기 실패로 못 읽은 읽기는 한때의 실패라 읽은 것으로 세지 않고 기준도 쓰지 않는다',async t=>{
  const f=await setup(t);await f.add();await f.add(2);
  const fetcher=createPageFetcher({env:{},gapMs:0,resolver:async()=>{
    throw Object.assign(new Error('getaddrinfo ENOTFOUND shop.example'),{code:'ENOTFOUND'});
  }});
  const receipt=await f.run(null,{},{fetcher});
  assert.equal(receipt.counted,false);
  const {read,state}=await f.snap();
  assert.deepEqual(read.pages.map(p=>p.status),['error','error']);
  assert.equal(read.summary,'이번에는 페이지를 읽지 못했습니다. 30분 뒤에 다시 읽습니다.');
  assert.deepEqual(state.pages,{});
});

// 검수 P1-2: 피드가 한 번 실패해 AI 길로 떨어지거나 피드로 돌아올 때 열쇠가 달라 거짓 새 글이 떴다.
test('피드와 AI 길을 오갈 때는 알리지 않고 기준만 다시 잡으며, 같은 길 안의 새 글은 그대로 알린다',async t=>{
  const f=await setup(t);await f.add();
  const pageUrl='https://shop.example/feed/1', feedUrl='https://shop.example/rss';
  const titles=['첫째 공지를 알립니다','둘째 공지를 알립니다','셋째 공지를 알립니다'];
  let feedOk=true, shown=1;
  const read=async url=>{
    const visible=titles.slice(0,shown).map((title,i)=>[i+1,title]);
    if(url===feedUrl)return feedOk?{status:'ok',http:200,finalUrl:url,contentType:'application/rss+xml',
      text:'<rss version="2.0"><channel>'+visible.reverse().map(([n,title])=>'<item><title>'+title+'</title><guid>g'+n+'</guid></item>').join('')+'</channel></rss>'}:
      {status:'error',http:503,finalUrl:url};
    return html(pageUrl,'<link rel="alternate" type="application/rss+xml" href="/rss"><p>공지 게시판</p>'+
      visible.map(([n,title])=>'<p><a href="/post/'+n+'">'+title+'</a></p>').join(''));
  };
  const ai={turn:async()=>({price:'',shipping:'',posts:[1,2,3]})};
  const round=async(feed,count)=>{
    feedOk=feed;shown=count;
    const receipt=await f.run(read,{},feed?{}:ai);
    const latest=(await f.snap()).read;
    return {alert:receipt.alert,source:latest.pages[0].fields.posts?.source,
      changes:latest.changes.map(c=>[c.count,c.items.map(p=>p.title)])};
  };
  assert.deepEqual(await round(true,1),{alert:false,source:'feed',changes:[]});
  assert.deepEqual(await round(false,1),{alert:false,source:'ai',changes:[]});
  assert.deepEqual(await round(false,2),{alert:true,source:'ai',changes:[[1,[titles[1]]]]});
  assert.deepEqual(await round(true,2),{alert:false,source:'feed',changes:[]});
  assert.deepEqual(await round(true,3),{alert:true,source:'feed',changes:[[1,[titles[2]]]]});
});

// 검수 P1-3: 자동 종류를 읽을 때마다 다시 정해, 판정이 흔들리면 마지막 좋은 값과 본 글 기준이 날아갔다.
test('자동 종류는 첫 읽기에서 정해 다음 읽기에 그대로 쓰고, 손님이 종류를 바꿀 때만 다시 정한다',async t=>{
  const f=await setup(t);
  await f.act('page-add',{url:'https://shop.example/item/1',name:'가게'});
  const product=price=>'<script type="application/ld+json">'+JSON.stringify({'@type':'Product',offers:{price,priceCurrency:'KRW'}})+
    '</script><p>판매가 '+price.toLocaleString('en-US')+'원</p>';
  let text=product(29000);
  const read=async url=>url.endsWith('/rss')?{status:'error',http:503,finalUrl:url}:html('https://shop.example/item/1',text);
  const ai={turn:async()=>({price:'',shipping:'',posts:[]})};
  await f.run(read,{},ai);
  let {state,list}=await f.snap();
  const owner=list.rivals[0].id, id=list.rivals[0].pages[0].id;
  assert.equal(list.rivals[0].pages[0].kind,'auto');
  assert.equal(state.pages[id].kind,'product');
  // 가게가 머리에 블로그 피드 고리를 달면 자동 판정은 「새 글」로 흔들린다. 정한 종류로 읽어 값 바뀜을 알린다.
  text='<link rel="alternate" type="application/rss+xml" href="/rss">'+product(27000);
  assert.equal((await f.run(read,{},ai)).alert,true);
  let latest;
  ({state,read:latest}=await f.snap());
  assert.deepEqual(latest.changes.map(c=>[c.field,c.was,c.now]),[['price',29000,27000]]);
  assert.equal(latest.pages[0].key,'shop.example/item/1|product');
  assert.equal(state.pages[id].kind,'product');
  // 손님이 종류를 고르면 새 기준에서 그 종류로 읽는다.
  await f.act('page-edit',{owner,page:id,kind:'posts'});
  await f.run(read,{},ai);
  ({read:latest}=await f.snap());
  assert.equal(latest.pages[0].kind,'posts');
  assert.equal(latest.pages[0].key,'shop.example/item/1|posts');
});

// 검수 P2-4: 답은 정상인데 값이 없는 페이지가 한때의 실패로 세져 매주 「이번에는 읽지 못했습니다」를 되풀이했다.
test('AI가 답했지만 값이 없는 페이지는 읽은 것으로 세고, AI 호출이 실패한 페이지는 다시 읽게 둔다',async t=>{
  const f=await setup(t);
  await f.act('page-add',{url:'https://shop.example/guide',name:'가게',kind:'shipping'});
  const read=async url=>html(url,'<p>매장 안내 페이지입니다</p>');
  const answered=await f.run(read,{},{turn:async()=>({price:'',shipping:'',posts:[]})});
  assert.equal(answered.counted,true);
  assert.equal((await f.snap()).read.pages[0].status,'no_answer');
  const failed=await f.run(read,{},{turn:async()=>{throw Object.assign(new Error('FEATURE_AI'),{code:'FEATURE_AI'});}});
  assert.equal(failed.counted,false);
  assert.equal((await f.snap()).read.pages[0].status,'no_answer');
});

// 검수 P2-5: 구독 판이 잠깐 바쁠 때(BOARD_BUSY) 남은 양 조회가 던져 켜기 응답과 매주 판단이 실패했다.
test('구독 판을 잠깐 못 읽어도 매주 읽기 켜기와 예약 판단은 「모름」으로 미룬다',async t=>{
  const f=await setup(t);await f.add();
  const at=+new Date(2026,10,30,8);
  f.ctx.quota=()=>{throw busyBoard();};
  f.ctx.now=()=>at;
  assert.deepEqual(await f.act('weekly',{on:true,day:1,hour:9}),{ok:true,warning:'UNKNOWN'});
  f.ctx.now=()=>at+7*86400_000;
  f.ctx.quota=async()=>{throw busyBoard();};
  await feature.due(f.ctx);
  const {list,state}=await f.snap();
  assert.equal(list.weekly.on,true);
  assert.deepEqual([state.weekly.state,state.weekly.reason],['deferred','UNKNOWN']);
});
