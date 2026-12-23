import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {shiftDate} from '../analytics.mjs';
import {today} from './store.mjs';

// 성과와 관리 화면의 응답은 짧게 끊어 만든다. 만드는 사이 다른 요청이 지나가고, 로그인이나 권한이 바뀌면 옛 권한으로 만든 것을 보내지 않는다.
async function fixture(t,posts=200){
  const directory=await mkdtemp(join(tmpdir(),'synk-report-slices-')),app=createCompanyApp({dataDir:directory,port:0,allowTestHost:true,schedule:false});
  const address=await app.start(),base=`http://127.0.0.1:${address.port}`,store=app.store;
  t.after(async()=>{await app.stop();await rm(directory,{recursive:true,force:true});});
  const admin=store.createUser({name:'관리자',email:'admin@synthetic.test',role:'admin'}),member=store.createUser({name:'직원',email:'member@synthetic.test',role:'member',teamId:'a'}),other=store.createUser({name:'다른 직원',email:'other@synthetic.test',role:'member',teamId:'b'});
  const cookie=user=>'synk_company_session='+store.mint('session',user.id,{csrfToken:'synthetic'},10),cookies=new Map([admin,member,other].map(user=>[user.id,cookie(user)]));
  const channel={id:'own',platform:'youtube',ownerIds:[member.id],teamId:'a',displayName:'own',active:true},date=today();
  store.transaction(()=>{
    store.put('channels','own',channel);
    for(let n=0;n<posts;n++){
      const publishedDate=shiftDate(date,-(n%40));store.put('posts','own:p'+n,{id:'own:p'+n,channelId:'own',title:'글 '+n,publishedDate,publishedAt:publishedDate+'T00:00:00.000Z'});
      for(let day=0;day<=n%40;day++){const at=shiftDate(date,-day);store.put('snapshots','own:p'+n+':'+at,{id:'own:p'+n+':'+at,postId:'own:p'+n,date:at,checkedAt:at+'T01:00:00.000Z',views:100+n-day,ownership:{ownerIds:[member.id],teamId:'a',known:true}});}
    }
  });
  const get=async(path,user)=>{const response=await fetch(base+path,{headers:{Cookie:cookies.get(user.id)}});return {status:response.status,type:response.headers.get('content-type'),text:await response.text()};};
  // 권한을 정하고 하루 숫자를 읽는 순간, 곧 응답을 만들기 시작한 뒤에 한 번만 일을 끼워 넣는다.
  const during=work=>{const view=store.view.bind(store);let done=false;store.view=kind=>{if(kind==='snapshots'&&!done){done=true;work();}return view(kind);};};
  return {app,store,admin,member,other,channel,date,get,during};
}
const whole=date=>`/api/analytics?start=${shiftDate(date,-29)}&end=${date}&growth=1&history=1`;

test('성과를 만드는 사이 다른 요청이 먼저 답을 받는다',async t=>{
  const f=await fixture(t,2000),order=[];let light;const started=new Promise(resolve=>f.during(()=>{light=f.get('/api/collection-progress',f.member).then(row=>{order.push('가벼운 요청');return row;});resolve();}));
  const report=f.get(whole(f.date),f.member).then(row=>{order.push('성과');return row;});await started;
  assert.equal((await light).status,200);const made=await report;assert.equal(made.status,200);assert.deepEqual(order,['가벼운 요청','성과']);
  const data=JSON.parse(made.text);assert.equal(data.byPost.length,2000);assert.equal(data.growth.asOf,f.date);assert.equal(data.history.end,f.date);assert.equal(data.groups[0].postCount,2000);assert.equal('groupSteps' in data,false);
  assert.equal((await f.get(whole(f.date),f.member)).text,made.text,'다시 만들어도 같은 글자다');
});

test('만드는 사이 새로 들어온 바깥 성과는 이번 응답의 합계와 목록 어디에도 넣지 않는다',async t=>{
  const f=await fixture(t,2000),at=f.date+'T01:00:00.000Z',row={id:'outside',channelId:'own',accountId:'a',platform:'youtube',kind:'account-lifetime',sourceType:'creator-screen',sourceHost:'studio.youtube.com',observedAt:at,observedDate:f.date,recordedAt:at,period:null,post:null,metrics:{views:7},labels:{},sourceLabels:{}};
  f.during(()=>setImmediate(()=>f.store.put('externalMetricObservations',row.id,row)));
  const first=JSON.parse((await f.get(whole(f.date),f.member)).text);assert.ok(f.store.get('externalMetricObservations','outside'),'셈을 마치기 전에 들어왔다');assert.deepEqual(first.externalObservations.channels,[]);
  const next=JSON.parse((await f.get(whole(f.date),f.member)).text);assert.equal(next.externalObservations.channels[0].observations[0].id,'outside');
});

test('만드는 사이 바깥 관측이 새 글과 숫자를 더해도 이번 응답은 시작할 때 그대로다',async t=>{
  const f=await fixture(t,2000),before=await f.get(whole(f.date),f.member),at=f.date+'T02:00:00.000Z',id='own:late',observation={id:'late',channelId:'own',accountId:'a',platform:'youtube',kind:'post-lifetime',sourceType:'creator-screen',sourceHost:'studio.youtube.com',observedAt:at,observedDate:f.date,recordedAt:at,period:null,post:{externalId:'late',title:'늦은 글',publishedAt:f.date+'T00:00:00.000Z'},metrics:{views:777777},labels:{},identityVerified:true,projection:{state:'projected',postId:id}};
  // record가 post-lifetime 관측을 저장할 때처럼 글, 그날의 숫자, 관측을 한 거래로 넣는다.
  f.during(()=>setImmediate(()=>f.store.transaction(()=>{
    f.store.put('posts',id,{id,channelId:'own',externalId:'late',title:'늦은 글',publishedDate:f.date,publishedAt:f.date+'T00:00:00.000Z',source:'external:creator-screen'});
    f.store.put('snapshots',id+':'+f.date,{id:id+':'+f.date,postId:id,date:f.date,checkedAt:at,views:777777,source:'external:creator-screen',ownership:{ownerIds:[f.member.id],teamId:'a',known:true}});
    f.store.put('externalMetricObservations','late',observation);
  })));
  const first=await f.get(whole(f.date),f.member);assert.ok(f.store.get('posts',id),'셈을 마치기 전에 들어왔다');assert.equal(first.text,before.text);
  const old=JSON.parse(first.text),next=JSON.parse((await f.get(whole(f.date),f.member)).text);
  assert.equal(next.groups[0].postCount,old.groups[0].postCount+1);assert.equal(next.byPost.length,old.byPost.length+1);assert.equal(next.groups[0].metrics.views.latest,old.groups[0].metrics.views.latest+777777);assert.equal(next.externalObservations.channels[0].observations[0].id,'late');
});

test('담당자별 성과도 담당자로 거르는 셈부터 나눠 한다',async t=>{
  const f=await fixture(t,2000),path=whole(f.date)+'&ownerId='+f.member.id,leaders=`/api/day?date=${f.date}&leaders=1&mode=total&ownerId=`,all=JSON.parse((await f.get(whole(f.date),f.admin)).text);
  // 다른 요청이 처음 지나갈 때까지 담당 기록을 몇 줄이나 보았는지 센다.
  const view=f.store.view.bind(f.store);let seen=0,total=0,atFirstPause=null;
  f.store.view=kind=>{const rows=view(kind);if(kind!=='snapshots'||total)return rows;total=rows.length;setImmediate(()=>{atFirstPause=seen;});return rows.map(row=>Object.defineProperty({...row},'ownership',{enumerable:true,get(){seen++;return row.ownership;}}));};
  const made=await f.get(path,f.admin);assert.equal(made.status,200);const data=JSON.parse(made.text);
  assert.equal(data.scope.ownerId,f.member.id);assert.deepEqual(data.groups[0].metrics,all.memberGroups.find(row=>row.id===f.member.id).metrics,'그 직원의 크루별 숫자와 같다');
  assert.ok(total>30000);assert.ok(atFirstPause<total,`처음 쉬기 전에 ${atFirstPause}/${total}줄`);
  assert.equal(JSON.parse((await f.get(whole(f.date)+'&ownerId='+f.other.id,f.admin)).text).byPost.length,0);
  // 순위도 같은 자료를 같은 방식으로 거른다.
  seen=total=0;atFirstPause=null;const ranked=JSON.parse((await f.get(leaders+f.member.id,f.admin)).text);assert.ok(ranked.items.length);assert.ok(atFirstPause<total,`순위는 처음 쉬기 전에 ${atFirstPause}/${total}줄`);
  assert.deepEqual(JSON.parse((await f.get(leaders+f.other.id,f.admin)).text).items,[]);
});

test('관리 화면을 만드는 사이 초대를 수락해도 직원 목록과 초대 목록은 같은 때의 것이다',async t=>{
  const f=await fixture(t,2000),path=`/api/admin-workspace?start=${shiftDate(f.date,-29)}&end=${f.date}`;let accepted=false;
  const invite={id:'invite',email:'new@synthetic.test',name:'새 직원',role:'member',teamId:'a',status:'pending',createdAt:f.date+'T00:00:00.000Z',createdBy:f.admin.id,expiresAt:shiftDate(f.date,3)+'T00:00:00.000Z'};f.store.put('workspaceInvites',invite.id,invite);
  const before=JSON.parse((await f.get(path,f.admin)).text);assert.equal(before.invitations.length,1);
  f.during(()=>setImmediate(()=>{accepted=true;f.store.put('workspaceInvites',invite.id,{...invite,status:'accepted',userId:f.member.id,acceptedAt:f.date+'T03:00:00.000Z'});}));
  const during=JSON.parse((await f.get(path,f.admin)).text);assert.ok(accepted);const after=JSON.parse((await f.get(path,f.admin)).text),of=data=>[data.invitations[0].status,data.members.find(row=>row.id===f.member.id).invitation?.id];
  assert.deepEqual(of(during),of(before));assert.notDeepEqual(of(after),of(before));assert.equal(of(after)[1],'invite');
});

test('다시 켤 때 멈춘 수집 기록은 저장한 열쇠의 줄만 고친다',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-report-slices-')),options={dataDir:directory,port:0,allowTestHost:true,schedule:false};t.after(()=>rm(directory,{recursive:true,force:true}));
  const first=createCompanyApp(options);await first.start();
  first.store.put('runs','ra',{id:'rb',channelId:'a',startedAt:'2026-12-01T00:00:00.000Z',status:'queued'});first.store.put('runs','rb',{id:'rb',channelId:'b',startedAt:'2026-12-01T00:00:00.000Z',status:'success'});first.store.put('runs','rc',{id:'없는 번호',channelId:'c',startedAt:'2026-12-01T00:00:00.000Z',status:'running'});await first.stop();
  const again=createCompanyApp(options);let kept,count;
  try{await again.start();kept=['ra','rb','rc'].map(id=>again.store.get('runs',id));count=again.store.count('runs');}finally{await again.stop();}
  assert.deepEqual(kept.map(run=>[run.channelId,run.status]),[['a','interrupted'],['b','success'],['c','interrupted']]);assert.equal(count,3);
});

test('만드는 사이 서버를 끄면 남은 셈을 버리고 끝낸다',async t=>{
  const f=await fixture(t,2000);let stopping;f.during(()=>setImmediate(()=>{stopping=f.app.stop();}));
  const row=await f.get(whole(f.date),f.member);assert.equal(row.status,503);assert.match(row.text,/종료 중/);await stopping;
});

test('만드는 사이 로그아웃하면 결과를 보내지 않는다',async t=>{
  for(const path of [date=>whole(date),()=>'/api/export.csv']){
    const f=await fixture(t);f.during(()=>f.store.revokeUser(f.member.id));
    const row=await f.get(path(f.date),f.member);assert.equal(row.status,401);assert.doesNotMatch(row.text,/글 1/);
  }
});

test('만드는 사이 담당 채널이 바뀌면 지금 권한으로 다시 만든다',async t=>{
  for(const path of [date=>whole(date),()=>'/api/export.csv']){
    const f=await fixture(t);f.during(()=>f.store.put('channels','own',{...f.channel,ownerIds:[f.other.id],teamId:'b'}));
    const row=await f.get(path(f.date),f.member);assert.equal(row.status,200);assert.doesNotMatch(row.text,/글 1/);
  }
});

test('관리 화면은 크루별 셈만 나눠 만들고 성과 화면의 크루별 숫자와 같다',async t=>{
  const f=await fixture(t),start=shiftDate(f.date,-29),report=JSON.parse((await f.get(whole(f.date),f.admin)).text),admin=await f.get(`/api/admin-workspace?start=${start}&end=${f.date}`,f.admin);
  assert.equal(admin.status,200);const data=JSON.parse(admin.text),row=data.members.find(member=>member.id===f.member.id),expected=report.memberGroups.find(group=>group.id===f.member.id);
  assert.equal(row.performance.observedChannelCount,1);assert.deepEqual(row.performance.metrics.views,expected.metrics.views);assert.equal(data.definitions.memberGroupsBasis,report.memberGroupsBasis);
  assert.equal((await f.get('/api/admin-workspace',f.member)).status,403);assert.equal((await f.get('/api/admin-workspace?start=2999-01-01',f.admin)).status,400);
});

test('내보내기는 CSV 그대로 보낸다',async t=>{
  const f=await fixture(t),row=await f.get('/api/export.csv',f.member);assert.equal(row.status,200);assert.match(row.type,/^text\/csv/);assert.match(row.text,/글 1 \|/);assert.match(row.text,/"집계 시작일"/);
});
