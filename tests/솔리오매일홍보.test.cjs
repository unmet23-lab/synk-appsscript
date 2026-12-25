'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {merge,articles,publicRequests,social,site}=require('../tools/솔리오마케팅/공개확인.cjs');
const {run}=require('../tools/솔리오마케팅/매일.cjs');
const now=new Date('2026-12-21T00:00Z'),date='2026-12-21';
const tistory='https://throneandliberty.tistory.com/40',key='m-aaaa-test';
const url=site+'?from='+key+'#solio-trial';
const rss=u=>'<rss><item><link>'+tistory+'</link><description>&lt;a href=&quot;'+u+'&quot;&gt;</description><pubDate>Sun, 20 Dec 2026 13:30:01 +0900</pubDate></item></rss>';
const sample=articles(rss(url),now)[0];
const temp=t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'marketing-week-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};
test('untagged articles, duplicates, channel collision and manual data',()=>{
  assert.equal(sample.key,key);
  for(const u of [site,url.replace('synk.im','synk.im.example.org'),url+'&another=1']){
    const p=articles(rss(u),now);
    assert.equal(p.length,1);assert.equal(merge([],[],p).posts.length,0);
  }
  assert.equal(articles(rss(url),new Date('2026-12-19')).length,0);
  const owned=merge([],[sample],[sample]).posts;
  assert.equal(owned.length,1);
  assert.deepEqual(merge(owned,[sample],[sample]).posts,owned);
  const dup={...sample,url:tistory+'1'};
  assert.equal(merge(owned,[sample],[dup]).posts.length,0);
  assert.equal(merge(owned,[sample],[{...sample,key:'m-another'}]).posts.length,0);
  assert.equal(merge([{...owned[0],채널:'X'}],[],[sample]).posts.length,0);
});
test('only use confirmed official social receipts and open public project clues',t=>{
  const file=path.join(temp(t),'sns.json');
  const row={계정:'shift-x',상태:'게시됨',게시관측시각:now.toISOString(),체험주소:url,주소:'https://x.com/synkshift/status/1234567890',게시물ID:'1234567890',링크확인:true};
  fs.writeFileSync(file,JSON.stringify({판:[{...row,상태:'예약됨'},{...row,링크확인:false},{...row,게시물ID:'wrong'},{...row,계정:'other'},row]}));
  assert.equal(social(file,now).length,1);
  const html='<div class="status-mark recruiting-mark">모집 중</div><a class="project-link" href="https://project.wishket.com/project/160234/"><p>문의 관리 시스템 개발</p></a>등록일자 2026.12.18.';
  assert.equal(publicRequests(html,now).length,1);
  assert.equal(publicRequests(html.replace('모집 중','마감'),now).length,0);
  assert.equal(publicRequests(html.replace('12.18','10.18'),now).length,0);
});
test('live-style collector preserves evidence through retry and outages and distinguishes dates',async t=>{
  const root=temp(t);
  const sources=async()=>({fresh:[sample],requests:[],missing:[]});
  const args={root,now,sources,search:async()=>[],read:async({campaign})=>{
    assert.deepEqual(campaign.keys,[key]);
    return {asOf:date+' 08:30',pages:[],게시반응:[{게시키:key,날짜:'2026-12-20',방문:'2',체험:'1'}]};
  }};
  const get=name=>fs.readFileSync(path.join(root,date,name),'utf8').replace(/^\ufeff/,'');
  assert.equal((await run(args)).posted,1);
  const plans=JSON.parse(get('채널별기획.json'));
  assert.equal(new Set(plans.map(p=>p.key)).size,plans.length);
  assert.equal(new Set(plans.map(p=>p.industry)).size,5);
  assert.match(get('점검.txt'),/방문 2회  체험 1회/);
  assert.equal((await run(args)).posted,1);
  const counters=get('게시반응.csv');
  await run({...args,read:async()=>{throw Error('offline')},sources:async()=>({fresh:[],requests:[],missing:['티스토리']})});
  assert.equal(get('게시반응.csv'),counters);
  assert.equal(JSON.parse(get('공개기록.json')).length,1);
  assert.match(get('아침 한 장.txt'),/수집 미완료/);
});
test('owner statistics keep zero distinct from missing, no external host or arbitrary code',()=>{
  const {step,parse}=require('../tools/솔리오마케팅/조회수.cjs');
  assert.throws(()=>step(['1; throw Error()']));
  assert.throws(()=>parse('SOLIO_VIEWS [["23",0]]',['24']));
  assert.match(step(['28']),/누적 조회수/);
  assert.doesNotMatch(step(['28']),/\.click\(|\.fill\(/);
  assert.deepEqual([...parse('SOLIO_VIEWS [["28",0]]',['28','27'])],[['28',0]]);
});
test('a search turned away for asking too fast waits and asks once more, other failures stay failures',async t=>{
  const {feed}=require('../tools/솔리오마케팅/매일.cjs');
  const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;});
  const ask=async(...answers)=>{
    const waits=[];let asked=0;
    globalThis.fetch=async()=>{const status=answers[asked++];return new Response('<rss><channel></channel></rss>',{status});};
    const result=await feed('케이크 예약',date,async ms=>{waits.push(ms);}).then(rows=>rows.length,e=>e.message);
    return {result,asked,waited:waits.length};
  };
  assert.deepEqual(await ask(200),{result:0,asked:1,waited:0});
  assert.deepEqual(await ask(429,200),{result:0,asked:2,waited:1});
  assert.deepEqual(await ask(429,429,200),{result:'공개 글 조회',asked:2,waited:1});
  assert.deepEqual(await ask(503,200),{result:'공개 글 조회',asked:1,waited:0});
});
test('one statistics tab reads every cumulative count, and a login page reads nothing',async t=>{
  const {step}=require('../tools/솔리오마케팅/조회수.cjs');
  const base='https://throneandliberty.tistory.com/',old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;delete globalThis.location;});
  // 27은 다른 글의 자료, 26은 값이 빈 자료, 25는 받지 못한 글이다. 하나도 0으로 적지 않는다.
  const data={28:{permalink:base+'28',count:0},27:{permalink:base+'99',count:5},26:{permalink:base+'26',count:null},24:{permalink:base+'24',count:1204}};
  const asked=[],opened=[],closed=[],lines=[];
  globalThis.fetch=async route=>{
    const id=new URL(route,base).searchParams.get('entryId');asked.push(id);
    if(!data[id])throw Error('offline');
    return {json:async()=>({data:data[id]})};
  };
  const run=new (async()=>{}).constructor('openTab','closeTab','console',step(['28','27','26','25','24']));
  const go=()=>run(async url=>{opened.push(url);return {evaluate:(read,arg)=>read(arg)};},async page=>{closed.push(page);},{log:line=>lines.push(line)});
  globalThis.location={href:base+'manage/statistics/entry/28'};
  await go();
  assert.deepEqual(lines,['SOLIO_VIEWS [["28",0],["24",1204]]']);
  assert.deepEqual(opened,[base+'manage/statistics/entry/28']);
  globalThis.location={href:'https://accounts.kakao.com/login'};
  await go();
  assert.equal(lines[1],'SOLIO_STOP');
  assert.equal(asked.length,5);
  assert.equal(closed.length,2);
});
test('a busy PC gets one more try for the missing articles only, a login page gets none',async t=>{
  const home=temp(t),dir=path.join(home,'aside','tistory-twoblogs-20261119');
  fs.mkdirSync(dir,{recursive:true});
  // 정해 둔 답을 차례로 돌려주는 가짜 도구. 받은 글 번호를 opened.txt에 적는다.
  fs.writeFileSync(path.join(dir,'mcpd.cjs'),`
    const fs=require('node:fs'),path=require('node:path');
    const at=name=>path.join(process.argv[2],name),beside=name=>path.join(__dirname,name);
    const plan=JSON.parse(fs.readFileSync(beside('plan.json'),'utf8'));
    fs.mkdirSync(at('inbox'));fs.mkdirSync(at('outbox'));fs.writeFileSync(at('mcpd.ready'),'');
    setInterval(()=>{
      if(fs.existsSync(at('inbox/quit')))process.exit(0);
      for(const f of fs.readdirSync(at('inbox')).filter(f=>f.endsWith('.js'))){
        const ids=JSON.parse(fs.readFileSync(at('inbox/'+f),'utf8').match(/const ids=(.*);/)[1]);
        fs.unlinkSync(at('inbox/'+f));
        fs.appendFileSync(beside('opened.txt'),ids.join('+')+' ');
        fs.writeFileSync(at('outbox/tmp'),plan.shift());
        fs.renameSync(at('outbox/tmp'),at('outbox/'+f.replace('.js','.txt')));
      }
    },20);`);
  const old={HOME:process.env.HOME,USERPROFILE:process.env.USERPROFILE};
  t.after(()=>{for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;});
  process.env.HOME=process.env.USERPROFILE=home;
  const {readViews}=require('../tools/솔리오마케팅/조회수.cjs');
  const page=n=>'https://throneandliberty.tistory.com/'+n;
  const posts=[41,42].map(n=>({url:page(n),date:'2026-12-'+(n-20)}));
  const off='Error: Aside Browser profile for account u0 is not connected to the daemon.';
  for(const [plan,views,opened,why,links=[1,1]] of [
    [['Error: Timed out after 120000ms','SOLIO_VIEWS [["42",7],["41",0]]'],[[42,7],[41,0]],'42+41 42+41 '],
    [['SOLIO_VIEWS [["42",7]]','SOLIO_VIEWS []'],[[42,7]],'42+41 41 ','일부 글의 자료가 오지 않음'],
    [['SOLIO_VIEWS [["42",7],["41",0]]'],[[42,7],[41,0]],'42+41 '],
    [['SOLIO_STOP'],[],'42+41 ','티스토리 로그인 화면으로 넘어감'],
    [[off,'SOLIO_VIEWS [["42",7],["41",0]]'],[[42,7],[41,0]],'42+41 42+41 '],
    [[off,off],[],'42+41 42+41 ','Aside 브라우저 연결 끊김'],
    // 다시 여는 사이 연결이 끊겨도 앞에서 읽은 글은 남긴다.
    [['SOLIO_VIEWS [["42",7]]'],[[42,7]],'42+41 ','Aside 브라우저 연결 끊김',[1,0]],
  ]){
    fs.writeFileSync(path.join(dir,'plan.json'),JSON.stringify(plan));
    fs.writeFileSync(path.join(dir,'opened.txt'),'');
    let said='';
    const ready=async ms=>{assert.ok(ms>0&&ms<=240000);if(!links.shift())throw Error('Aside 브라우저 연결 끊김');return 'u0:test';};
    assert.deepEqual(await readViews(posts,{ready,say:x=>{said=x;}}),views.map(([n,count])=>({url:page(n),views:count})).sort((a,b)=>b.url.localeCompare(a.url)));
    assert.equal(fs.readFileSync(path.join(dir,'opened.txt'),'utf8'),opened);
    if(why)assert.equal(said,why);
  }
  // 처음부터 붙어 있지 않으면 도구를 띄우지 않는다.
  fs.writeFileSync(path.join(dir,'opened.txt'),'');
  await assert.rejects(readViews(posts,{ready:async()=>{throw Error('Aside 브라우저 연결 끊김');}}),/연결 끊김/);
  assert.equal(fs.readFileSync(path.join(dir,'opened.txt'),'utf8'),'');
});
test('the outer limit leaves room for the report after the slowest view count',()=>{
  const ps1=fs.readFileSync(path.join(__dirname,'..','tools','솔리오마케팅','매일등록.ps1'),'utf8');
  const outer=Number(/-LimitSeconds (\d+)/.exec(ps1)[1]),task=Number(/-ExecutionTimeLimit \(New-TimeSpan -Minutes (\d+)\)/.exec(ps1)[1]);
  assert.ok(outer*1000>=require('../tools/솔리오마케팅/조회수.cjs').limitMs+180000);
  assert.ok(task*60>outer);
  // 08:50 점검이 이 결과를 읽는다.
  assert.ok(outer<=15*60);
});
test('the morning note says why the view counts are missing',async t=>{
  const views=require('../tools/솔리오마케팅/조회수.cjs'),{collect}=require('../tools/솔리오마케팅/공개확인.cjs');
  const old=views.readViews;t.after(()=>{views.readViews=old;});
  const root=temp(t),request=async u=>u.endsWith('/rss')?rss(url)+'</rss>':'<a class="project-link">';
  const missing=async read=>{views.readViews=read;return (await collect(root,now,request)).missing;};
  assert.deepEqual(await missing(async()=>[{url:tistory,views:0}]),[]);
  assert.deepEqual(await missing(async()=>{throw Error('Aside 브라우저 연결 끊김');}),['글별 조회수(Aside 브라우저 연결 끊김)']);
  assert.deepEqual(await missing(async(rows,{say})=>{say('티스토리 로그인 화면으로 넘어감');return [];}),['글별 조회수(티스토리 로그인 화면으로 넘어감)']);
  assert.deepEqual(await missing(async()=>{throw Error('EPERM: operation not permitted');}),['글별 조회수(조회 도구 오류)']);
});
test('no views changes the next title, never infer a visit or a lead',()=>{
  const {calendar}=require('../tools/솔리오마케팅/편성.cjs');
  const fresh=[10,11,12].map(id=>({...sample,url:tistory+id,key:'',date:'2026-12-18'}));
  const live={fresh,missing:[],views:fresh.map(p=>({url:p.url,views:0}))};
  const result=calendar({root:tempForRead(),date,live,owned:[]});
  assert.equal(result.posts.length,0);
  assert.match(result.summarize([]).plan[0].angle,/검색 질문/);
  live.views.pop();
  assert.doesNotMatch(calendar({root:tempForRead(),date,live,owned:[]}).summarize([]).plan[0].angle,/검색 질문/);
  function tempForRead(){return path.join(os.tmpdir(),'solio-test-'+require('crypto').randomUUID());}
});
test('Monday replans one Tistory slot from archived counters alone, never transfers credit to X',async t=>{
  const root=temp(t);
  const {materials}=require('../tools/솔리오마케팅/편성.cjs');
  const {keyFor}=require('../desktop/src/solio-marketing-week.cjs');
  const day=n=>new Date(+now+n*86400000).toISOString().slice(0,10);
  for(let i=8;i<12;i++){
    const folder=path.join(root,day(-i+8));
    fs.mkdirSync(folder,{recursive:true});
    const key=keyFor(day(-i),'티스토리',materials[i%2]);
    const p={...sample,date:day(-i),url:tistory+i,key};
    fs.writeFileSync(path.join(folder,'공개기록.json'),JSON.stringify([p]));
    const rows=Array.from({length:7},(_,j)=>[key,day(-i+j+1),3,i%2?0:1].join(','));
    fs.writeFileSync(path.join(folder,'게시반응.csv'),['게시키,날짜,방문,체험',...rows].join('\n'));
  }
  await run({root,now,sources:async()=>({fresh:[],requests:[],missing:[]}),
    search:async()=>[],read:async()=>({asOf:date,pages:[],게시반응:[]})});
  const one=fs.readFileSync(path.join(root,'아침 한 장.txt'),'utf8');
  assert.match(one,/티스토리  .*한 번 더/);
  assert.match(one,/X  비교 자료가 부족/);
  const plan=JSON.parse(fs.readFileSync(path.join(root,date,'채널별기획.json'),'utf8').replace(/^\ufeff/,''));
  const added=plan.filter(p=>p.angle.startsWith('결과'));
  assert.deepEqual(added.map(p=>p.industry),[materials[0].industry]);
});
test('preserve partial observations, manual evidence and earlier open calls when retrying',async t=>{
  const root=temp(t),dir=path.join(root,date),second={...sample,url:tistory+'4',key:'m-abcdef'};
  const live={fresh:[sample,second],requests:[{url:'https://example.org/',request:true,day:date,issue:'견적'}],
    views:[{url:tistory,views:7}],missing:['글별 조회수']};
  const args={root,now,sources:async()=>live,search:async()=>[],read:async()=>({asOf:date,pages:[],게시반응:[]})};
  await run(args);
  const get=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8').replace(/^\ufeff/,''));
  assert.deepEqual(get('조회기록'),live.views);
  fs.appendFileSync(path.join(root,'입력','마케팅근거.csv'),[date,'조회','티스토리',key,'누적','7',tistory].join(',')+'\n');
  live.views=[{url:second.url,views:11}];live.missing.push('공개 의뢰');live.requests=[];
  await run(args);
  assert.equal(get('조회기록').length,2);
  assert.match(fs.readFileSync(path.join(dir,'점검.txt'),'utf8'),/누적 조회 7회/);
  assert.equal(get('공개자료').length,1);
});
test('only terminate our own helper after waiting for a graceful exit',async()=>{
  const {stopHelper}=require('../tools/솔리오마케팅/조회수.cjs');
  const calls=[],child={kill:signal=>calls.push(signal)};
  await stopHelper(child,()=>true);
  assert.deepEqual(calls,[]);
  await stopHelper(child,()=>calls.length>0,async()=>{});
  assert.deepEqual(calls,['SIGKILL']);
});
