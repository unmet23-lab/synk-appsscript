'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createFeatureStore,createOfficeFeatures}=require('../src/office-features.cjs');
const feature=require('../src/office-feature-competitors.cjs');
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
  const run=(read,h={},more={},taskId=randomUUID())=>feature.run({...spec,id:taskId},{signal:new AbortController().signal,checkpoint:async()=>true,current:ctx.current,...h},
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
  const kept=[], fixed=Date.now()+60_000;
  for(let n=0;n<13;n++){
    const id='22222222-aaaa-4aaa-8aaa-'+String(13-n).padStart(12,'0');
    const receipt=await f.run(async()=>f.rss('둘째 공지','second'),{},{now:()=>fixed},id);
    kept.unshift(receipt.ref);
  }
  kept.length=12;
  const names=await fs.readdir(path.join(f.folder,'reads'));
  assert.equal(names.length,12);assert.ok(names.every(n=>!n.includes(':')));
  snapshot=await f.snap();
  assert.deepEqual(snapshot.reads,kept);
  assert.equal(snapshot.read.id,kept[0]);
  assert.deepEqual(names.sort(),kept.map(ref=>ref+'.json').sort());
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

test('기록 삭제 도중 앱이 닫혀도 목록을 보존하고 완료한 주를 다시 읽지 않는다',async t=>{
  let interrupted=false;
  const io={...fs,async rm(file,options){
    if(interrupted && path.basename(file)==='state.json')throw Object.assign(new Error(),{code:'EBUSY'});
    return fs.rm(file,options);
  }};
  const f=await setup(t,io), slot=+new Date(2026,10,30,9);
  let at=slot-60_000;
  f.ctx.now=()=>at;f.ctx.env={};
  f.ctx.quota=async()=>({weekly:{left:80},session:{left:80}});
  const submitted=[];
  f.ctx.submitFeature=async(_,task)=>{submitted.push(task.slot);return {ok:true};};
  await f.add();await f.act('weekly',{on:true,day:1,hour:9});
  const before=(await f.snap()).list;
  at=slot;
  await f.run(async()=>f.rss(),{},{now:f.ctx.now});
  assert.equal((await f.snap()).state.lastSlotDone,slot);
  const confirm=(await f.act('clear')).confirm;
  interrupted=true;
  await assert.rejects(f.act('clear',{confirm}),{code:'EBUSY'});
  interrupted=false;
  const reopened={...f.ctx,store:createFeatureStore(f.root)};
  await feature.due(reopened);
  const after=await feature.snapshot(reopened);
  assert.deepEqual(after.list,{...before,weekly:{...before.weekly,since:slot+1}});
  assert.equal(after.read,null);assert.deepEqual(after.state.pages,{});
  await assert.rejects(fs.stat(path.join(f.folder,'state.json')),{code:'ENOENT'});
  await assert.rejects(fs.stat(path.join(f.folder,'pending.json')),{code:'ENOENT'});
  assert.deepEqual(submitted,[]);
  at=+new Date(2026,11,7,9);
  const second=(await f.act('clear')).confirm;await f.act('clear',{confirm:second});
  await feature.due(reopened);
  assert.deepEqual(submitted,[at],'아직 읽지 않은 새 자리는 기록 삭제 뒤에도 유효하다');
});

test('취소와 계정 변경이 확정 직전에 일어나면 읽은 파일을 쓰지 않는다',async t=>{
  let beforeRename=null;
  const io={...fs,async open(file,...options){
    const handle=await fs.open(file,...options);
    if(!beforeRename || !path.basename(file).startsWith('.pending.json.'))return handle;
    return {
      writeFile:(...args)=>handle.writeFile(...args),sync:()=>handle.sync(),
      close:async()=>{await handle.close();beforeRename();beforeRename=null;},
    };
  }};
  const f=await setup(t,io);await f.add();
  const good=await f.run(async()=>f.rss());
  const before=await fs.readFile(path.join(f.folder,'state.json'),'utf8');
  for(const reason of ['CANCELLED','AUTH_CHANGED']){
    const controller=new AbortController();let same=true,read=false;
    beforeRename=()=>{if(reason==='CANCELLED')controller.abort();else same=false;};
    await assert.rejects(f.run(async()=>{read=true;return f.rss('새 글','second');},
      {signal:controller.signal,current:()=>same,checkpoint:async()=>same&&!controller.signal.aborted}),{code:reason});
    assert.equal(read,true);assert.equal(beforeRename,null);
    assert.deepEqual(await fs.readdir(path.join(f.folder,'reads')),[good.ref+'.json']);
    assert.equal(await fs.readFile(path.join(f.folder,'state.json'),'utf8'),before);
    assert.deepEqual((await fs.readdir(f.folder)).sort(),['list.json','reads','state.json']);
  }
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

test('AI 한도를 만나면 확인한 구조 가격을 보존하고 남은 페이지를 요청하지 않는다',async t=>{
  const f=await setup(t);
  const url='https://shop.example/item/price';
  await f.act('page-add',{url,kind:'product'});
  await f.add(2);
  const seen=[];
  const markup='<script type="application/ld+json">'+JSON.stringify({'@type':'Product',offers:{price:29000,priceCurrency:'KRW'}})+'</script><p>판매가 29,000원</p>';
  await assert.rejects(f.run(async requested=>{seen.push(requested);return html(requested,markup);},{},{
    turn:async()=>{throw Object.assign(new Error('LIMIT'),{code:'LIMIT'});}
  }),{code:'LIMIT'});
  assert.deepEqual(seen,[url]);
  const {read}=await f.snap();
  assert.equal(read.reason,'LIMIT');assert.equal(read.pages[0].fields.price.value,29000);
  assert.equal(read.pages[1].status,'no_answer');assert.equal(read.usage.aiPages,1);
});

const busyBoard=()=>Object.assign(new Error('board file is busy'),{code:'BOARD_BUSY'});
const html=(url,text)=>({status:'ok',http:200,finalUrl:url,contentType:'text/html',text});

test('Claude 추가 사용량이 켜지면 수동 읽기의 다음 페이지와 이번 주 자동 실행을 멈추고 수동으로 재개한다',async t=>{
  const f=await setup(t);
  const slot=+new Date(2026,10,30,9);
  f.ctx.now=()=>slot-60_000;
  await f.act('page-add',{url:'https://shop.example/delivery',kind:'shipping'});
  await f.add(2);
  await f.act('weekly',{on:true,day:1,hour:9});
  f.ctx.now=()=>slot+60_000;
  let requests=0, submissions=0;
  const read=async url=>{requests++;return html(url,'<p>배송비 3,000원</p>');};
  await assert.rejects(f.run(read,{},{now:f.ctx.now,turn:async()=>{
    throw Object.assign(new Error('추가 사용량 켜짐'),{code:'FEATURE_EXTRA_USAGE'});
  }}),{code:'FEATURE_EXTRA_USAGE'});
  assert.equal(requests,1);
  const stopped=await f.snap();
  assert.equal(stopped.read.reason,'FEATURE_EXTRA_USAGE');assert.match(stopped.read.summary,/추가 사용량을 끈 뒤/);
  assert.equal(stopped.read.pages[1].status,'no_answer');
  assert.deepEqual(stopped.state.weekly,{slot,tries:0,state:'deferred',reason:'FEATURE_EXTRA_USAGE',until:null});
  await feature.due({...f.ctx,env:{},submitFeature:async()=>{submissions++;return {ok:true};}});
  assert.equal(submissions,0);
  await f.run(read,{},{now:f.ctx.now,turn:async()=>({price:'',shipping:'배송비 3,000원',posts:[]})});
  const after=await f.snap();
  assert.equal(after.read.pages[0].fields.shipping.fee,3000);
  assert.equal(after.state.lastSlotDone,slot);assert.equal(after.state.weekly,undefined);
});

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
  assert.equal(read.summary,'이번에는 페이지를 읽지 못했습니다. 지금 읽기를 눌러 다시 읽을 수 있습니다.');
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

test('값이 없는 AI 답과 AI 실패는 마지막 좋은 값과 주간 자리를 쓰지 않고 30분 뒤 새 업무로 재시도한다',async t=>{
  const f=await setup(t);
  const slot=+new Date(2026,10,30,9), delay=30*60_000;
  let at=slot-60_000;
  f.ctx.now=()=>at;
  f.ctx.env={};
  f.ctx.quota=async()=>({weekly:{left:80},session:{left:80}});
  await f.act('page-add',{url:'https://shop.example/guide',name:'가게',kind:'shipping'});
  const good=await f.run(async url=>html(url,'<p>배송비 3,000원</p>'),{},
    {now:f.ctx.now,turn:async()=>({price:'',shipping:'배송비 3,000원',posts:[]})});
  assert.equal(good.counted,true);
  const baseline=(await f.snap()).state.pages;
  await f.act('weekly',{on:true,day:1,hour:9});
  const read=async url=>html(url,'<p>매장 안내 페이지입니다</p>');
  const jobs=[];
  f.ctx.submitFeature=async(_provider,task)=>{jobs.push(task);return {ok:true};};
  const taskRows=[];
  f.ctx.taskRows=async()=>taskRows;
  at=slot;
  for(const [i,turn] of [async()=>({price:'',shipping:'',posts:[]}),async()=>{throw Object.assign(new Error('FEATURE_AI'),{code:'FEATURE_AI'});}].entries()){
    await feature.due(f.ctx);
    assert.equal(jobs.length,i+1);
    Object.assign(f.spec,{slot:jobs[i].slot,trigger:'weekly'});
    const result=await f.run(read,{},{now:f.ctx.now,turn});
    assert.equal(result.counted,false);
    taskRows.push({id:jobs[i].id,status:'completed',featureCounted:result.counted});
    await feature.due(f.ctx);
    const {state,read:receipt}=await f.snap();
    assert.equal(receipt.pages[0].status,'no_answer');
    assert.deepEqual(state.pages,baseline);
    assert.equal(state.lastSlotDone,0);
    assert.deepEqual([state.weekly.slot,state.weekly.tries,state.weekly.until],[slot,i+1,at+delay]);
    at+=delay-1;await feature.due(f.ctx);assert.equal(jobs.length,i+1);
    at+=1;
  }
  await feature.due(f.ctx);assert.equal(jobs.length,3);
  assert.equal(new Set(jobs.map(j=>j.id)).size,3);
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

test('Claude 추가 사용량으로 미룬 뒤 수동 복구에서 실제 확인한 설정과 새 실패 이유로 예약을 다시 판단한다',async t=>{
  const {featureRun}=require('../src/office-task-runtime.cjs');
  const {line}=await import('../src/office-competitors-model.mjs');
  const at=+new Date(2026,10,30,9,1), slot=at-60_000;
  for(const outcome of ['FEATURE_TIMEOUT','LOGIN','LIMIT','empty','beforeCheck','beforeModel']){
    const f=await setup(t),cwd=path.join(f.root,'worker');
    await fs.mkdir(cwd);
    f.ctx.now=()=>slot-60_000;
    f.ctx.quota=async()=>({weekly:{left:90},session:{left:90}});
    await f.act('page-add',{url:'https://shop.example/delivery',kind:'shipping'});
    await f.act('weekly',{on:true,day:1,hour:9});f.ctx.now=()=>at;
    let retry=false,checks=0,modelCalls=0;
    const fail=code=>Object.assign(new Error(code),{code});
    const hooks={signal:new AbortController().signal,checkpoint:async()=>true,current:()=>true};
    const run=id=>{
      const spec={...f.spec,id,feature:'competitors',provider:'claude'};
      let accounts=0;
      return featureRun({spec,file:'fixture',env:{},cwd,hooks,run:tools=>feature.run(spec,hooks,{
        ...tools,now:f.ctx.now,store:f.ctx.store,fetcher:{newRun:()=>({read:url=>html(url,'<p>배송비 3,000원</p>')})}
      })},{
        exec:async()=>({stdout:'2.1.323 (Claude Code)'}),
        claudeAccount:async({onProcessTag})=>{
          accounts++;onProcessTag?.('process');
          if(retry&&outcome==='beforeModel'&&accounts===2)return 'other-account';
          return 'fixture-account';
        },
        claudeSchemaTurn:async({verifyAccount})=>{
          if(!retry)throw fail('FEATURE_EXTRA_USAGE');
          if(outcome==='beforeCheck')throw fail('FEATURE_FENCE');
          checks++;
          await verifyAccount();
          modelCalls++;
          if(outcome==='empty')return {price:'',shipping:'',posts:[]};
          throw fail(outcome);
        }
      });
    };
    await assert.rejects(run(randomUUID()),{code:'FEATURE_EXTRA_USAGE'});
    assert.equal((await f.snap()).state.weekly.reason,'FEATURE_EXTRA_USAGE');
    retry=true;
    const id=randomUUID();
    const expected={beforeCheck:'FEATURE_FENCE',beforeModel:'LOGIN',LOGIN:'LOGIN',LIMIT:'LIMIT'}[outcome];
    if(expected)await assert.rejects(run(id),{code:expected});else assert.equal((await run(id)).counted,false);
    const next=await f.snap();
    const proven=outcome!=='beforeCheck'&&outcome!=='beforeModel';
    assert.equal(checks,outcome==='beforeCheck'?0:1);
    assert.equal(modelCalls,proven?1:0);
    if(!proven){
      assert.equal(next.state.weekly.reason,'FEATURE_EXTRA_USAGE');
      continue;
    }
    assert.notEqual(next.state.weekly.reason,'FEATURE_EXTRA_USAGE',outcome);
    assert.doesNotMatch(line(next).text,/추가 사용량/,outcome);
    if(outcome==='LOGIN')assert.match(line(next).text,/로그인/);
    if(outcome==='LIMIT')assert.match(line(next).text,/구독 한도/);
    f.ctx.taskRows=async()=>[{id,status:expected?'failed':'completed',reason:expected||null,featureCounted:false}];
    await feature.due({...f.ctx,env:{},submitFeature:()=>assert.fail('대기 중인 회차가 중복 제출됨')});
    const after=await f.snap();
    assert.equal(after.state.weekly.reason,expected||'UNREAD');
    assert.equal(after.state.weekly.until,at+(expected==='LOGIN'?6*60:30)*60_000);
  }
});
