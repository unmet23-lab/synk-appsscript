'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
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

test('깊이와 주기: 옛 목록은 2단계와 매주 주기로 읽히고, 잘못된 값은 거절하며 깨진 값은 BROKEN이다',async t=>{
  const f=await setup(t);await f.add();
  const listPath=path.join(f.folder,'list.json');
  const legacy=JSON.parse(await fs.readFile(listPath));
  delete legacy.schedule;
  await fs.writeFile(listPath,JSON.stringify(legacy));
  const s=await f.snap();
  assert.equal(s.level,2);assert.deepEqual(s.schedule,{on:false,intervalDays:7,hour:9,since:0});
  assert.deepEqual(s.levels.map(x=>[x.level,x.name]),[[1,'빠른 확인'],[2,'표준 비교'],[3,'심층 분석']]);
  for(const x of s.levels)assert.doesNotMatch(x.name+x.description,/[·—]/);
  assert.equal('level' in s.list||'schedule' in s.list,false,'읽기만으로 목록을 바꾸지 않는다');
  for(const level of [1,2,3]){await f.act('level',{level});assert.equal((await f.snap()).level,level);}
  for(const [action,args] of [['level',{level:4}],['level',{level:'1'}],['level',{}],['level',{level:1,on:true}],['schedule',{on:true,intervalDays:0,hour:9}],['schedule',{on:true,intervalDays:31,hour:9}],
    ['schedule',{on:true,intervalDays:3.5,hour:9}],['schedule',{on:true,intervalDays:3,hour:24}],['schedule',{on:1,intervalDays:3,hour:9}],['schedule',{on:true,intervalDays:3,hour:9,day:7}],['schedule',{on:true,intervalDays:3,hour:9,since:1}]])
    await assert.rejects(f.act(action,args),{code:'VALUE'},JSON.stringify(args));
  const file=path.join(f.folder,'list.json'),good=JSON.parse(await fs.readFile(file));
  for(const bad of [{level:9},{schedule:null},{schedule:{on:true,intervalDays:99,hour:9,since:1}}]){
    await fs.writeFile(file,JSON.stringify({...good,...bad}));
    assert.equal((await f.snap()).broken,true,JSON.stringify(bad));
  }
});
test('주기와 매주 설정은 서로 맞추고, 같은 값을 다시 저장하면 시작일을 옮기지 않는다',async t=>{
  const f=await setup(t);await f.add();
  f.ctx.quota=async()=>({weekly:{left:90},session:{left:90}});
  let at=+new Date(2026,11,4,8);f.ctx.now=()=>at;
  await f.act('schedule',{on:true,intervalDays:3,hour:9});
  let s=await f.snap();
  assert.deepEqual(s.schedule,{on:true,intervalDays:3,hour:9,since:at});
  assert.deepEqual(s.list.weekly,{on:true,day:1,hour:9,since:at});
  const first=at;at+=60_000;
  await f.act('schedule',{on:true,intervalDays:3,hour:9});
  assert.equal((await f.snap()).schedule.since,first);
  await f.act('weekly',{on:true,day:1,hour:9});
  assert.deepEqual((await f.snap()).schedule,{on:true,intervalDays:7,hour:9,since:at});
  await f.act('schedule',{on:true,intervalDays:7,hour:10,day:5});
  s=await f.snap();assert.equal(s.list.weekly.day,5);assert.equal(s.list.weekly.hour,10);
  await f.act('schedule',{on:false,intervalDays:14,hour:10});
  s=await f.snap();assert.equal(s.list.weekly.on,false);assert.deepEqual([s.schedule.on,s.schedule.intervalDays],[false,14]);
  f.ctx.quota=async()=>({});
  assert.deepEqual(await f.act('schedule',{on:true,intervalDays:3,hour:9}),{ok:true,warning:'UNKNOWN'});
});
test('3일 주기는 사흘 뒤 한 번 예약되고, 예약된 읽기가 그 자리를 마친다. 기록을 지워도 다시 읽지 않는다',async t=>{
  const f=await setup(t);await f.add();
  f.ctx.quota=async()=>({weekly:{left:90},session:{left:90}});
  let at=+new Date(2026,11,4,8);f.ctx.now=()=>at;
  await f.act('schedule',{on:true,intervalDays:3,hour:9});
  const jobs=[];const due=()=>feature.due({...f.ctx,env:{},submitFeature:async(p,o)=>{jobs.push(o);return {ok:true};}});
  await due();assert.equal(jobs.length,0);
  at=+new Date(2026,11,4,9,1);await due();assert.equal(jobs[0].slot,+new Date(2026,11,4,9));
  await f.run(async()=>f.rss(),{},{now:f.ctx.now});
  assert.equal((await f.snap()).state.lastSlotDone,+new Date(2026,11,4,9));
  at=+new Date(2026,11,6,9,1);await due();assert.equal(jobs.length,1);
  at=+new Date(2026,11,7,9,1);await due();
  assert.equal(jobs.length,2);assert.equal(jobs[1].slot,+new Date(2026,11,7,9));
  const done=await feature.run({...f.spec,id:jobs[1].id,trigger:'weekly',slot:jobs[1].slot},{signal:new AbortController().signal,checkpoint:async()=>true,current:()=>true},
    {store:f.ctx.store,now:f.ctx.now,fetcher:{newRun:()=>({read:async()=>f.rss()})},turn:()=>assert.fail()});
  assert.equal(done.counted,true);
  const {confirm}=await f.act('clear');await f.act('clear',{confirm});
  await due();assert.equal(jobs.length,2,'지운 뒤에도 마친 자리는 다시 읽지 않는다');
  at=+new Date(2026,11,10,9,1);await due();assert.equal(jobs.length,3);
  await f.act('schedule',{on:false,intervalDays:3,hour:9});
  await assert.rejects(feature.run({...f.spec,trigger:'weekly',slot:jobs[2].slot},{signal:new AbortController().signal,checkpoint:async()=>true,current:()=>true},{store:f.ctx.store,now:f.ctx.now}),{code:'CANCELLED'});
});

test('새 목록은 3일 주기가 꺼져 있고, 읽을 수 없는 공지는 기준과 예약을 소모하지 않는다', async t => {
  const f = await setup(t);
  const at = day => new Date(2026, 11, day, 9).getTime();
  const jobs = [];
  let now = at(4) - 1;
  f.ctx.now = () => now;
  f.ctx.quota = () => ({weekly:{left:100}, session:{left:100}});
  const due = () => feature.due({...f.ctx, env:{}, submitFeature:async (_, job) => {
    jobs.push(job);
    return {ok:true};
  }});
  await f.add();
  const {schedule} = await f.snap();
  assert.deepEqual(schedule, {on:false, intervalDays:3, hour:9, since:0});
  await due();
  assert.equal(jobs.length, 0);
  await f.act('schedule', {on:true, intervalDays:schedule.intervalDays, hour:schedule.hour});
  now = at(4);
  const first = await f.run(() => f.rss(), {}, {now:f.ctx.now});
  now = at(7) - 1;
  await due();
  assert.equal(jobs.length, 0);
  now++;
  await due();
  assert.deepEqual(jobs.map(j => j.slot), [at(7)]);
  const empty = {...f.rss(), text:'<rss><channel><item><title>식별자가 없는 공지</title></item></channel></rss>'};
  const job = jobs[0];
  const bad = await feature.run({...f.spec, ...job}, {signal:new AbortController().signal, checkpoint:async () => true},
    {store:f.ctx.store, now:f.ctx.now, fetcher:{newRun:() => ({read:() => empty})}});
  assert.equal(bad.counted, false);
  const saved = await f.snap();
  assert.equal(saved.state.lastSlotDone, at(4));
  assert.equal(saved.read.retryPlanned, true);
  assert.equal(Object.values(saved.state.pages)[0].lastGood.readId, first.ref);
  const recovered = await f.run(() => f.rss('새 공지', 'second'), {}, {now:f.ctx.now});
  assert.equal(recovered.alert, true);
  assert.equal((await f.snap()).read.changes[0].baseline, first.ref);
});

test('인증 정보가 있는 등록값과 수집 근거는 도구, 진행 소식, 저장 파일로 넘어가지 않는다', async t => {
  const f = await setup(t);
  const key = 'ghp_' + 'Synthetic'.repeat(4);
  const assignment = JSON.stringify({password:'syntheticSample'});
  const secretUrl = 'https://shop.example/news?%61ccess_token=privateFixtureCredential';
  const privateValues = [key, secretUrl, 'privateFixtureCredential', 'syntheticSample'];
  const assertPublic = value => {
    for (const secret of privateValues) assert.ok(!JSON.stringify(value).includes(secret));
  };
  for (const args of [{url:secretUrl}, ...[key, '피드 주소(https://user:pw@shop.example/rss)',
    "안내 https://shop.example/search?q=men's&token=abc123", '안내 https://shop.example/search?q=<help>&token=abc123'].map(label => ({url:'https://shop.example/news',label}))]) {
    await assert.rejects(f.act('page-add', args), {code:'SECRET_DETECTED'});
  }
  for (const suffix of ['?sid=' + '0123456789abcdef'.repeat(2),
    '?key=' + Buffer.from(Array.from({length:48}, (_, i) => i)).toString('base64url'),
    '/oauth/callback?code=sample', '/signin-oidc?code=sample&state=fixture',
    '/Api/Member/Oauth2ClientCallback/kakao/?state=fixture&code=sample',
    '/member?passwd=%3CgreenSky7', '/account#access_token=fixture',
    '/catalog;jsessionid=fixture/item', '/news?PHPSESSID=fixture', '/shop?auth_token=fixture',
    '/feed?X-Amz-Security-Token=fixture', '/public?X-Goog-Signature=fixture',
    '/login?returnUrl=%2Fmypage%3Faccess_token%3Dabc123', '/go?next=/mypage?token=abc123',
    '/member/kakao_login?code=fixture', '/reset?code=fixture', '/member/%63allback?code=fixture',
    '/account#access_token=fixture&next=/catalog?sort=new', '/signin?returnTo=%2Faccount%3Fsessionid%3Dfixture',
    '/app#view?access_token=fixture', '/app#callback?code=abc&state=xyz', '/app#!view?token=example',
    '/search?q="men"&token=abc123', '/search?q=a<b&access_token=abc123', '/app#account/callback?code=fixture',
    '/signin?returnTo=account%3Fsessionid%3Dfixture']) {
    await assert.rejects(f.act('page-add', {url:'https://shop.example' + suffix}), {code:'SECRET_DETECTED'});
  }
  assert.deepEqual((await f.snap()).list.rivals, []);
  await f.add();
  await assert.rejects(f.act('response-submit', {confirm:true, text:'Bearer ' + key}), {code:'SECRET_DETECTED'});
  let calls = 0;
  const hooks = {progress: assertPublic};
  const tools = {turn: () => { calls++; throw Error('unexpected model call'); }};
  for (const result of [
    f.rss('노출된 키 ' + key), f.rss(assignment), f.rss('글 안내', secretUrl),
    f.rss('새 소식', 'https://shop.example/password-reset/verify?code=privateFixtureCredential'),
    f.rss('Cookie: lang=""; PHPSESSID=privateFixtureCredential'),
    f.rss('Cookie: reconnect="sample%3Bsession"'), f.rss('[접속](https://member:fixture@shop.example/account)'),
    {...f.rss(), contentType:'text/html', text:'<p>공지 내용 ' + key + '</p><a href="/post/1">이번 주 공지 내용입니다</a>'},
    {...f.rss(), contentType:'text/html', text:'<p>' + assignment + '</p><a href="/post/1">이번 주 공지 내용입니다</a>'},
    {...f.rss(), status:'error', finalUrl:secretUrl}
  ]) {
    assert.equal((await f.run(() => result, hooks, tools)).counted, false);
    const snap = await f.snap();
    assert.deepEqual(snap.read.changes, []);
    assert.equal(snap.read.pages[0].reason, 'SECRET_DETECTED');
    assert.equal(snap.read.usage.aiPages, 0);
    assert.deepEqual(snap.state.pages, {});
    assertPublic(snap);
  }
  assert.equal(calls, 0);
  const notice = '공지 주소 https://shop.example/notice?token=';
  assert.equal((await f.run(() => f.rss(notice))).counted, true);
  assert.equal((await f.snap()).read.pages[0].fields.posts.items[0].title, notice);
  const emptyCookie = 'Set-Cookie: locale=""';
  const mixed = f.rss(emptyCookie, 'public-post');
  mixed.text = mixed.text.replace('</channel>', '<item><title>' + key + '</title><guid>another-post</guid></item></channel>');
  assert.equal((await f.run(() => mixed)).counted, true);
  const partial = await f.snap();
  assertPublic(partial);
  assert.equal(partial.read.pages[0].partialComparison, true);
  assert.deepEqual(partial.read.pages[0].fields.posts.items, [{key:'public-post',title:emptyCookie}]);
  assert.equal((await f.run(() => f.rss('지금은 볼 수 있는 제목', 'another-post'))).alert, true);
  for (const query of ['code=shop_board1&key=sale&sid=store1',
    'returnTo=%2Fcallback&code=shop_board1', 'code=507f1f77bcf86cd799439011', 'code=shop_board1#/archive?state=published']) {
    const publicUrl = 'https://shop.example/board?' + query;
    await f.act('page-add', {url:publicUrl});
    assert.equal((await f.snap()).list.rivals.at(-1).pages[0].url, publicUrl);
  }
  for (const path of ['/support/social-login/board.html?code=shop_board1', '/catalog;code=shop_board1;state=published']) {
    await f.act('page-add', {owner:'own', url:'https://shop.example' + path, label:"안내 'https://shop.example/board?token='"});
  }
});

test('상품 가격을 구조 자료로 확인하고 배송 문구에 인증 정보가 있으면 안전한 가격만 비교한다', async t => {
  const f = await setup(t), url = 'https://shop.example/p';
  await f.act('page-add', {url, kind:'product'});
  const product = price => html(url, '<script type="application/ld+json">' +
    JSON.stringify({'@type':'Product',offers:{price, priceCurrency:'KRW'}}) +
    '</script><p>판매가 ' + price + '원</p><p>배송 안내 access_token=sampleCredential</p>');
  let turns = 0;
  const read = price => f.run(() => product(price), {}, {turn:() => { turns++; }});
  await read(10000);
  const latest = await read(9000);
  const {read:result} = await f.snap();
  assert.equal(turns, 0);
  assert.equal(latest.counted, true);
  assert.deepEqual(result.changes.map(c => [c.field,c.was,c.now]), [['price',10000,9000]]);
  assert.equal(result.pages[0].reason, 'SECRET_DETECTED');
  assert.equal(result.pages[0].fields.shipping, undefined);
  assert.ok(!JSON.stringify(result).includes('sampleCredential'));
});

test('예전에 등록한 인증 주소는 읽지 않고도 공개 주소로 고칠 수 있다', async t => {
  const f = await setup(t);
  await f.add();
  const file = path.join(f.folder, 'list.json'), list = JSON.parse(await fs.readFile(file));
  const shop = list.rivals[0], page = shop.pages[0];
  page.url += '?access_token=oldFixture';
  await fs.writeFile(file, JSON.stringify(list));
  let requests = 0;
  await f.run(() => { requests++; return f.rss(); });
  const {read} = await f.snap();
  assert.equal(requests, 0);
  assert.equal(read.pages[0].reason, 'SECRET_DETECTED');
  assert.ok(!JSON.stringify(read).includes('oldFixture'));
  await f.act('page-edit', {owner:shop.id, page:page.id, url:'https://shop.example/feed'});
  assert.ok(!(await fs.readFile(file, 'utf8')).includes('oldFixture'));
  assert.equal((await f.run(() => f.rss())).counted, true);
});

test('로그인 주소로 가는 인증 리디렉션은 login으로, 다른 인증 리디렉션은 SECRET_DETECTED로 화면까지 전한다', async t => {
  const f = await setup(t);
  for (const n of [1, 2, 3, 4]) await f.add(n);
  const server = http.createServer((req, res) => {
    if (req.url === '/feed/1') return res.writeHead(302, {Location:'/login?token=fixture-sample-login-abc'}).end();
    if (req.url === '/feed/4') return res.writeHead(302, {Location:'/login'}).end();
    if (req.url === '/feed/2') return res.writeHead(302, {Location:'/private?refresh_token=fixture-sample-refresh-abc'}).end();
    if (req.url === '/feed/3') return res.writeHead(200, {'Content-Type':'application/rss+xml'}).end(f.rss().text);
    res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const request = (target, opts, receive) => http.request({...opts, host:target.hostname, port:server.address().port,
    path:target.pathname + target.search, headers:{...opts.headers, Host:target.hostname}, family:4,
    lookup(host, _options, cb) { opts.lookup(host, {all:true}, err => err ? cb(err) : cb(null, '127.0.0.1', 4)); }}, receive);
  const fetcher = createPageFetcher({env:{}, gapMs:0, request, resolver:async () => [{address:'8.8.8.8', family:4}]});
  const receipt = await f.run(null, {}, {fetcher});
  // login is a lasting result, so one temporary secret redirect out of two readable pages still counts.
  assert.equal(receipt.counted, true);
  const {read, state} = await f.snap();
  assert.deepEqual(read.pages.map(p => [p.status, p.reason]),
    [['login', 'SECRET_DETECTED'], ['error', 'SECRET_DETECTED'], ['ok', undefined], ['login', undefined]]);
  assert.equal(read.pages[0].finalUrl, 'https://shop.example/feed/1');
  assert.equal(read.pages[3].finalUrl, 'https://shop.example/feed/4');
  // A generated page UUID may legitimately contain the hex substring "abc".
  for (const result of [read, state]) assert.doesNotMatch(JSON.stringify(result), /fixture-sample-|[?&](?:refresh_)?token=/i);
  assert.equal(Object.keys(state.pages).length, 1);
});

// A withheld title was never shown, so its post is not pre-recorded in seenPosts. One feed or two, the result is the same.
test('비공개 제목 공지 B는 피드가 1곳이든 2곳이든 seenPosts에 넣지 않고, 제목이 공개되면 똑같이 새 글로 알린다', async t => {
  for (const count of [1, 2]) {
    const f = await setup(t);
    for (let n = 1; n <= count; n++) await f.add(n);
    const feed = items => url => ({status:'ok', http:200, finalUrl:url, contentType:'application/rss+xml',
      text:'<rss version="2.0"><channel>' + (url.endsWith('/1') ? items : [['다른 가게 공지', 'other']]).map(([title, key]) =>
        '<item><title>' + title + '</title><guid>' + key + '</guid></item>').join('') + '</channel></rss>'});
    assert.equal((await f.run(feed([['첫 공지', 'post-a']]))).counted, true);
    const {state:before} = await f.snap();
    const id = Object.keys(before.pages).find(k => before.pages[k].seenPosts.includes('post-a'));
    const hidden = await f.run(feed([['token = privateFixture123', 'post-b']]));
    assert.equal(hidden.counted, count === 2);
    assert.equal(hidden.alert, false);
    const {read, state} = await f.snap();
    assert.equal(read.pages[0].status, 'no_answer');
    assert.equal(read.pages[0].reason, 'SECRET_DETECTED');
    assert.deepEqual(state.pages[id], before.pages[id]);
    assert.ok(!state.pages[id].seenPosts.includes('post-b'));
    const saved = await fs.readFile(path.join(f.folder, 'state.json'), 'utf8');
    assert.ok(!saved.includes('privateFixture123'));
    assert.ok(!saved.includes('feedKey'));
    const shown = await f.run(feed([['이제 공개된 제목', 'post-b'], ['첫 공지', 'post-a']]));
    assert.equal(shown.counted, true);
    assert.equal(shown.alert, true, count + '곳');
    assert.deepEqual((await f.snap()).read.changes.map(c => c.page), [read.pages[0].page]);
  }
});

// Switching feeds, cache-busting and personal queries on the RSS link neither pollute nor reset the baseline.
test('RSS가 바뀌거나 링크에 캐시 방지·이메일 쿼리가 붙어도 기준이 오염되거나 초기화되지 않고, 이메일과 feedKey를 저장하지 않는다', async t => {
  const f = await setup(t);
  await f.add(1);
  const pageUrl = 'https://shop.example/feed/1';
  let target = '/feed-a';
  const feeds = {
    '/feed-a': [['첫 공지', 'post-a']],
    '/feed-b': [['token = privateFixture123', 'local-42']],
  };
  const read = async url => {
    if (url === pageUrl) return html(pageUrl, '<link rel="alternate" type="application/rss+xml" href="' + target + '"><p>공지 게시판</p>');
    const items = feeds[new URL(url).pathname];
    assert.ok(items, url);
    return {status:'ok', http:200, finalUrl:url, contentType:'application/rss+xml',
      text:'<rss version="2.0"><channel>' + items.map(([title, key]) => '<item><title>' + title + '</title><guid>' + key +
        '</guid></item>').join('') + '</channel></rss>'};
  };
  assert.equal((await f.run(read)).counted, true);
  const {state:before} = await f.snap();
  const [id] = Object.keys(before.pages);
  assert.equal(before.pages[id].lastGood.fields.posts.source, 'feed');
  target = '/feed-b';
  const hidden = await f.run(read);
  assert.equal(hidden.counted, false);
  assert.equal(hidden.alert, false);
  const {state:mid} = await f.snap();
  assert.deepEqual(mid.pages[id], before.pages[id]);
  assert.ok(!mid.pages[id].seenPosts.includes('local-42'));
  feeds['/feed-a'] = [['공개된 새 공지', 'local-42'], ['첫 공지', 'post-a']];
  target = '/feed-a';
  const shown = await f.run(read);
  assert.equal(shown.counted, true);
  assert.equal(shown.alert, true);
  // Each read adds a fresh cache-busting value and an e-mail query. Only real new posts are reported.
  for (const [round, items, alert] of [[1, [['첫 공지', 'post-a']], false], [2, [['또 새 공지', 'post-c'], ['첫 공지', 'post-a']], true],
    [3, [['또 새 공지', 'post-c'], ['첫 공지', 'post-a']], false], [4, [['셋째 새 공지', 'post-d'], ['또 새 공지', 'post-c']], true]]) {
    target = '/feed-a?_=' + round + '&email=reader%40example.invalid';
    feeds['/feed-a'] = items;
    const result = await f.run(read);
    assert.equal(result.counted, true, 'round ' + round);
    assert.equal(result.alert, alert, 'round ' + round);
  }
  const saved = await fs.readFile(path.join(f.folder, 'state.json'), 'utf8');
  for (const value of ['reader@example.invalid', 'reader%40example.invalid', 'feedKey', 'privateFixture123'])
    assert.ok(!saved.includes(value), value);
});

test('단계마다 정해진 모델로 부르고 Claude는 별칭이 아닌 정식 이름을 쓴다',async t=>{
  const want={1:{claude:{model:'claude-haiku-5-5'},codex:{model:'gpt-6-luna',effort:'low'}},2:{claude:{model:'old'},codex:{model:'old',effort:'medium'}},3:{claude:{model:'claude-opus-5-6'},codex:{model:'gpt-6.3-astra',effort:'high'}}};
  for(const level of [undefined,1,2,3])for(const provider of ['claude','codex']){
    const f=await setup(t);
    await f.act('page-add',{url:'https://shop.example/delivery',kind:'shipping'});
    if(level)await f.act('level',{level});
    let seen;
    await feature.run({...f.spec,provider},{signal:new AbortController().signal,checkpoint:async()=>true,current:()=>true},{store:f.ctx.store,model:{model:'old',allow:()=>true},
      fetcher:{newRun:()=>({read:url=>html(url,'<p>배송비 3,000원</p>')})},turn:async(p,s,o)=>{seen=o;return {price:'',shipping:'배송비 3,000원',posts:[]};}});
    const {signal,onUsage,allow,timeoutMs,...model}=seen;
    assert.deepEqual(model,want[level||2][provider],level+provider);
    assert.equal(timeoutMs,level===3?180_000:90_000);assert.equal(allow(),true,'추가 사용량 확인은 그대로 남는다');
  }
});
test('심층 분석에서는 대응 초안에 근거를 함께 적게 한다',async t=>{
  const f=await setup(t);await f.add();
  const list=(await f.snap()).list,rival=list.rivals[0];
  const read={pages:[],changes:[{owner:rival.id,page:rival.pages[0].id,field:'price',was:100,now:90}]};
  assert.doesNotMatch(feature.responseText(list,read,0),/근거/);
  assert.match(feature.responseText({...list,level:3},read,0),/근거를 함께/);
});

test('REM-B1 P1-6: 금요일 8시에 요일 없이 7일로 저장하면 그날 9시부터, 요일을 정하면 그 요일에 읽는다',async t=>{
  const f=await setup(t);await f.add();
  f.ctx.quota=async()=>({weekly:{left:90},session:{left:90}});
  let at=+new Date(2026,11,4,8);f.ctx.now=()=>at;
  const jobs=[],due=()=>feature.due({...f.ctx,env:{},submitFeature:async(p,o)=>{jobs.push(o.slot);return {ok:true};}});
  await f.act('schedule',{on:true,intervalDays:7,hour:9});
  assert.equal((await f.snap()).schedule.mode,'interval');
  await due();at=+new Date(2026,11,4,9,1);await due();
  assert.deepEqual(jobs,[+new Date(2026,11,4,9)]);
  await f.act('schedule',{on:true,intervalDays:7,hour:9,day:1});
  const s=await f.snap();
  assert.equal(s.schedule.mode,undefined);assert.equal(s.list.weekly.day,1);
  await due();assert.equal(jobs.length,1);
  at=+new Date(2026,11,7,9,1);await due();
  assert.equal(jobs[1],+new Date(2026,11,7,9));
  // 매주에서 요일 없는 7일로 다시 바꾸면 새로 센다
  await f.act('schedule',{on:true,intervalDays:7,hour:9});
  assert.deepEqual([(await f.snap()).schedule.mode,(await f.snap()).schedule.since],['interval',at]);
  await f.act('weekly',{on:true,day:1,hour:9});
  assert.equal((await f.snap()).schedule.mode,undefined);
});
test('REM-B1 P1-7: 3일 주기에서 기록을 지워도 시작일은 그대로이고 다음 읽기는 12월 7일 9시다',async t=>{
  const f=await setup(t);await f.add();
  f.ctx.quota=async()=>({weekly:{left:90},session:{left:90}});
  let at=+new Date(2026,11,1,8);f.ctx.now=()=>at;
  const jobs=[],due=()=>feature.due({...f.ctx,env:{},submitFeature:async(p,o)=>{jobs.push(o.slot);return {ok:true};}});
  await f.act('schedule',{on:true,intervalDays:3,hour:9});
  const since=at;
  at=+new Date(2026,11,5,10);
  const {confirm}=await f.act('clear');await f.act('clear',{confirm});
  const s=await f.snap();
  assert.equal(s.schedule.since,since);assert.equal(s.list.weekly.since,since);assert.equal(s.list.clearedThrough,at);
  await due();at=+new Date(2026,11,7,8,59);await due();assert.deepEqual(jobs,[]);
  at=+new Date(2026,11,7,9);await due();assert.deepEqual(jobs,[at]);
  const file=path.join(f.folder,'list.json'),good=JSON.parse(await fs.readFile(file));
  await fs.writeFile(file,JSON.stringify({...good,clearedThrough:'x'}));
  assert.equal((await f.snap()).broken,true);
});
test('REM-B1 P1-8: 단계는 정해진 칸만 덮고 받은 나머지 옵션을 남기며, 업무 줄은 2단계에 가벼운 모델을 넘기지 않는다',async t=>{
  const allow=()=>true,base={model:'mine',effort:'low',allow,maxTokens:7};
  assert.deepEqual(feature.turnOptions({level:2},'claude',base),{timeoutMs:90_000,...base});
  assert.deepEqual(feature.turnOptions({level:2},'codex',{allow}),{effort:'medium',timeoutMs:90_000,allow});
  assert.deepEqual(feature.turnOptions({level:1},'claude',base),{...base,model:'claude-haiku-5-5',timeoutMs:90_000});
  assert.deepEqual(feature.turnOptions({level:3},'codex',base),{...base,model:'gpt-6.3-astra',effort:'high',timeoutMs:180_000});
  const f=await setup(t);await f.act('page-add',{url:'https://shop.example/delivery',kind:'shipping'});
  let seen;
  const office=createOfficeFeatures({userData:f.root,departments:async()=>[f.ctx.dept],fetcher:{newRun:()=>({read:url=>html(url,'<p>배송비 3,000원</p>')})}});
  await office.run({...f.spec,feature:'competitors',provider:'claude'},{signal:new AbortController().signal,checkpoint:async()=>true,current:()=>true},
    {turn:async(p,s,o)=>{seen=o;return {price:'',shipping:'배송비 3,000원',posts:[]};}});
  assert.ok(seen);assert.equal(seen.model,undefined);
});

test('REM-R2-B1 P2-6: 요일을 쓰지 않는 주기는 요일이 바뀌어도 시작한 날이 그대로다',()=>{
  const S=require('../src/office-competitors-store.cjs'),set=(list,day,at,extra={})=>S.updateList(list,'schedule',{on:true,intervalDays:3,hour:9,day,...extra},at);
  const list=set(S.emptyList(),1,1000);
  assert.equal(set(list,5,2000).schedule.since,1000);
  assert.equal(set(list,null,3000).schedule.since,1000);
  assert.equal(set(list,5,4000,{intervalDays:7}).schedule.since,4000);
  assert.equal(set(list,6,5000,{intervalDays:7}).schedule.since,5000,'a weekly schedule does use its weekday');
});
