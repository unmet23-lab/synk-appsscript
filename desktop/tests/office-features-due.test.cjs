'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {lastSlot,defaultQuota,readQuota,decideWeekly,createFeatureClock}=require('../src/office-features-due.cjs');
const day=86400_000, minute=60_000, slot=+new Date(2026,10,30,9);
const list={weekly:{on:true,day:1,hour:9,since:slot-28*day},rivals:[{pages:[{}]}]};
const quota={weekly:{left:20,reset:slot+day},session:{left:20,reset:slot+5*3600_000}};
const choose=(over={})=>decideWeekly({list,dept:'dept1',state:{},now:slot+minute,tasks:[],quota,...over});
const withJob=(status,reason,extra={},tries=1)=>choose({state:{weekly:{slot,tries,taskId:'job'}},tasks:[{id:'job',status,reason,...extra}]});
test('지난 여러 주는 가장 가까운 한 자리로 합치고 시작과 시각 변경, 시계를 되돌린 경우를 처리한다',()=>{
  assert.equal(lastSlot(list.weekly,slot+2*day),slot);
  assert.equal(lastSlot({...list.weekly,since:slot+1},slot+minute),null);
  assert.equal(lastSlot({...list.weekly,hour:8,since:slot},slot+minute),null);
  assert.equal(lastSlot({...list.weekly,since:slot+1},slot+7*day),slot+7*day);
  assert.equal(choose({state:{lastSlotDone:slot+7*day}}),null);
  assert.deepEqual(choose(),{enqueue:true,slot,tries:1});
  assert.equal(choose({state:{weekly:{state:'failed',slot:slot-7*day,tries:3}}}).slot,slot);
});
test('서머타임 전환일에 실행해도 지난 토요일과 지난주의 시각을 그대로 찾는다',()=>{
  const {execFileSync}=require('node:child_process');
  const script=`
    const {lastSlot}=require(process.argv[1]);
    const schedule={on:true,since:0,hour:2};
    const slot=(day,now)=>new Date(lastSlot({...schedule,day},Date.parse(now))).toISOString();
    console.log(JSON.stringify([slot(6,'2026-03-08T08:00:00Z'),slot(0,'2026-03-08T06:45:00Z'),
      slot(0,'2026-03-08T07:05:00Z'),new Date(lastSlot({...schedule,day:0,hour:1},Date.parse('2026-11-01T06:30:00Z'))).toISOString()]));
  `;
  const modulePath=require.resolve('../src/office-features-due.cjs');
  const slots=JSON.parse(execFileSync(process.execPath,['-e',script,modulePath],{
    env:{...process.env,TZ:'America/New_York'},encoding:'utf8',windowsHide:true,
  }));
  assert.deepEqual(slots,['2026-03-07T07:00:00.000Z','2026-03-01T07:00:00.000Z',
    '2026-03-08T07:00:00.000Z','2026-11-01T05:00:00.000Z']);
});
test('기존 로그인(folders 없는 auto)과 두 창의 실측 일시, 20% 경계만 사용한다',()=>{
  const row={service:'gpt',source:'auto',folder:false,state:'ok',stateAt:slot,live:{weekly:{usedPercent:80},session:{usedPercent:80}}};
  const get=(r,at=slot)=>defaultQuota({rows:r},'codex',at);
  assert.equal(get([row]).weekly.left,20);
  for(const r of [[],[{...row,folder:true}],[{...row,source:'manual'}],[{...row,stateAt:slot-6*3600_000-1}]]){
    assert.equal(choose({quota:get(r)}).weekly.reason,'UNKNOWN');
  }
  for(const [k,reason] of [['weekly','LOW_WEEKLY'],['session','LOW_SESSION']]){
    const q={...quota,[k]:{left:19.9,reset:slot+day}};
    assert.deepEqual(choose({quota:q}).weekly,{slot,state:'deferred',reason,until:slot+day,percent:19.9,tries:0});
  }
  assert.equal(choose({proxy:true}).weekly.reason,'PROXY');
  assert.equal(choose({quota:{reason:'NO_CLI'}}).weekly.reason,'NO_CLI');
});
test('실제 업무 영수증, 재시작, 취소, 로그인 변경, 읽기 실패와 자리당 세 번을 맞춘다',()=>{
  for(const status of ['queued','running'])assert.equal(withJob(status,null),null);
  assert.deepEqual(withJob('completed',null,{featureCounted:true}),{done:slot});
  assert.equal(withJob('completed',null,{featureCounted:false}).weekly.reason,'UNREAD');
  for(const reason of ['RESTART','FEATURE_AI','FEATURE_TIMEOUT','NATIVE','PROVIDER']){
    const next=withJob('interrupted',reason).weekly;
    assert.equal(next.until,slot+31*minute);assert.equal(next.tries,1);
    assert.equal(withJob('failed',reason,{},3).weekly.state,'failed');
  }
  for(const reason of ['WRITE','STORAGE','STORAGE_FULL'])assert.equal(withJob('failed',reason).weekly.state,'failed');
  const cancelled=withJob('interrupted','CANCELLED').weekly;
  assert.equal(cancelled.state,'failed');
  assert.equal(choose({state:{weekly:cancelled}}),null);
  assert.equal(withJob('failed','LIMIT').weekly.reason,'LIMIT');
  const extraUsage=withJob('failed','FEATURE_EXTRA_USAGE').weekly;
  assert.deepEqual(extraUsage,{slot,tries:1,state:'deferred',reason:'FEATURE_EXTRA_USAGE',until:null});
  assert.equal(choose({state:{weekly:extraUsage},now:slot+2*day}),null);
  assert.deepEqual(choose({state:{weekly:extraUsage},now:slot+7*day}),{enqueue:true,slot:slot+7*day,tries:1});
  for(const reason of ['LOGIN','NO_CLI'])assert.equal(withJob('failed',reason).weekly.until,slot+361*minute);
  assert.equal(withJob('paused','AUTH_CHANGED').enqueue,true);
  assert.equal(choose({state:{weekly:{slot,tries:1,taskId:'missing'}}}).weekly.reason,'RESTART');
  assert.equal(choose({tasks:[{departmentId:'dept1',feature:'competitors',status:'paused',trigger:'manual'}]}).enqueue,true);
  assert.equal(choose({tasks:[{status:'queued'}]}),null);
  assert.equal(choose({state:{weekly:{slot,state:'deferred',reason:'PROXY'}}}),null);
});
test('구독 판과 무관하게 사무실 권한이 생긴 지 정확히 5분 뒤와 이후 2분 간격으로 돈다',async()=>{
  let at=slot,can=false,callback,delay,seen=[],active;
  const clock=createFeatureClock({account:()=>({synk_user_id:'member',sessionGeneration:1}),available:async()=>can,
    now:()=>at,tick:async()=>seen.push(at),schedule:(f,ms)=>{callback=f;delay=ms;return active={};},clear:()=>{active=null;}});
  await new Promise(setImmediate);assert.equal(delay,2*minute);
  can=true;await clock.poll();
  for(const ms of [2*minute,2*minute,minute,2*minute]){
    assert.equal(delay,ms);at+=ms;callback();await new Promise(setImmediate);
  }
  assert.deepEqual(seen,[slot+5*minute,slot+7*minute]);
  clock.close();assert.equal(active,null);
});
// 검수 P2-5: 남은 양을 못 읽으면(BOARD_BUSY 등) 부른 쪽을 실패시키지 않고 「모름」({})으로 답해 미루게 한다.
test('구독 남은 양 조회가 던지거나 비면 「모름」으로 답하고 매주 읽기는 UNKNOWN으로 미룬다',async()=>{
  const busy=()=>Object.assign(new Error('board file is busy'),{code:'BOARD_BUSY'});
  for(const fail of [()=>{throw busy();},async()=>{throw busy();},()=>undefined,()=>null,undefined]){
    assert.deepEqual(await readQuota(fail,'claude',slot),{});
  }
  assert.deepEqual(await readQuota(()=>quota,'claude',slot),quota);
  assert.equal(choose({quota:await readQuota(()=>{throw busy();},'claude',slot)}).weekly.reason,'UNKNOWN');
});
