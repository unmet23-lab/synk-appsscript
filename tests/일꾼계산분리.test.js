'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {같은가,이득,허용,유효,명령,재검산,사전일치,응답판정,갱신}=require('../tools/일꾼컷표검산.js');
const {자막규격,자막칸,글꼴값}=require('../tools/lib/자막띠.cjs');
const {지문계산,판정}=require('../tools/lib/영상동등계산.cjs');
const key='a'.repeat(64);
const result={돌림:3576,죽음수:0,죽음:[],지문:key};
const vm={ms:3000,cpu:280,result};
const pc={ms:11000,cpu:10500,result};
const 쌍=[{pc,vm},{pc,vm},{pc,vm}];
const data={판:'b'.repeat(40),입력:key,key,time:1,쌍};

test('컷표 검산은 세 번 모두 전수 판정과 시간, PC CPU 개선을 확인해야 한다',()=>{
  assert.equal(이득(쌍),true);
  assert.equal(이득([쌍[0],{pc,vm:{...vm,ms:9349,cpu:8924}},쌍[2]]),true);
  for (const diff of [{ms:9350},{cpu:8925},{ms:10999},{cpu:10999},{ms:-10},{cpu:0},{cpu:NaN},{result:null}])
    assert.equal(이득([쌍[0],{pc,vm:{...vm,...diff}},쌍[2]]),false);
  for (const diff of [{돌림:3575},{지문:'c'.repeat(64)},{죽음수:1},{죽음:[[1]]}])
    assert.equal(같은가(result,{...result,...diff}),false);
  assert.equal(이득(쌍.slice(0,2)),false);
  assert.equal(유효(data,key,2),true);
  for (const [k,t] of [[key,0],[key,86400001],['changed',2]]) assert.equal(유효(data,k,t),false);
});

test('만료 후 같은 원문과 실측 세 쌍을 다시 확인하기 전까지 PC 판정을 쓴다',()=>{
  const day=86400000, start=data.time+day;
  const pair={pc:{...pc,ms:9200},vm:{...vm,ms:3200}};
  assert.equal(갱신(data,{pc,vm:null},key,start),data);
  let d=data;
  for (let i=0;i<3;i++) {
    d=갱신(d,pair,key,start+i);
    assert.equal(유효(d,key,start+i),i===2);
    if (i<2) assert.equal(d.후보.length,i+1);
  }
  assert.equal(d.후보,undefined);
  assert.deepEqual(d.쌍.map(p=>[p.pc.ms,p.vm.ms,p.time]),[0,1,2].map(i=>[9200,3200,start+i]));
  assert.equal(유효(d,key,d.time+day),false);
  const once=갱신(data,pair,key,start);
  assert.equal(갱신(once,pair,key,start+day).후보.length,1);
  assert.equal(갱신(once,pair,key,start).후보.length,1);
  const fake={...once,후보:[once.후보[0],once.후보[0]]};
  assert.throws(()=>갱신(fake,pair,key,start+1),/중복/);
});

test('재측정 중 차이나 실패, 이전 근거 변조, 절감 미달로는 원격 승격하지 않는다',()=>{
  const now=86400001;
  const bad={...result,지문:'b'.repeat(64)};
  assert.throws(()=>갱신(data,{pc,vm},key,now-1));
  assert.throws(()=>갱신(data,{pc,vm},'changed',now));
  assert.throws(()=>갱신({...data,쌍:[]},{pc,vm},key,now));
  assert.throws(()=>갱신(data,{pc,vm:{...vm,result:bad}},key,now));
  assert.throws(()=>갱신(data,{pc:{...pc,result:bad},vm:{...vm,result:bad}},key,now));
  assert.throws(()=>갱신(data,{pc:null,vm:null},key,now));
  const once=갱신(data,{pc,vm},key,now);
  for(const delta of [{ms:9350},{cpu:8925},{cpu:0},{ms:NaN}])
    assert.equal(갱신(once,{pc,vm:{...vm,...delta}},key,now+1),null);
});

test('만료 때는 PC 실측을 돌려주고 경합이나 등록 변경 때 한 번만 PC에서 검사한다',()=>{
  const {검산경로}=require('../tools/일꾼컷표검산.js');
  const pair={pc:{...pc,result:{...result,side:'pc'}},vm};
  const 응답={status:0,stderr:'',stdout:JSON.stringify(pair)};
  const 기록=[];
  let 해제=0,단독=0,함께=0;
  const 옵션={pc:()=>++단독,vm:()=>assert.fail(),조회:()=>data,쓰기:x=>기록.push(x),현재:()=>key,
    잠금:모두=>{assert.equal(모두,true);return {풀기:()=>해제++};},비교:()=>{함께++;return 응답;}};
  assert.equal(검산경로(옵션).side,'pc');
  assert.equal(기록[0].후보.length,1);
  assert.equal(검산경로({...옵션,잠금:()=>null}),1);
  for(const change of [{time:2},{key:'new'}]){
    let 호출=0;
    검산경로({...옵션,조회:()=>호출++?{...data,...change}:data});
  }
  assert.deepEqual([해제,단독,함께,기록.length],[3,3,1,1]);
  for(const change of [{status:1},{stdout:'{'},{stderr:'실패'},{stdout:JSON.stringify({...pair,vm:{...vm,result:null}})}]){
    assert.throws(()=>검산경로({...옵션,비교:()=>({...응답,...change})}));
  }
  assert.deepEqual(기록.slice(1),[null,null,null,null]);
  assert.deepEqual([해제,단독],[7,3]);
});

test('동시 실측은 서버 준비 불가와 검사 실패, 시간 초과 및 잘린 출력을 구별한다',async()=>{
  const {한쌍}=require('../tools/일꾼컷표검산.js');
  const run=(오류=null,글=JSON.stringify(vm),경고='')=>한쌍(data.판,key,(cmd,args,옵션,완료)=>{
    assert.equal(옵션.windowsHide,true);
    if(args.includes('--원격')) 완료(오류,글,경고);
    else 완료(null,JSON.stringify(pc),'');
  });
  const ready=await run();
  assert.deepEqual(ready.pc.result,result);
  assert.deepEqual(ready.vm.result,result);
  const busy=await run({code:78});
  assert.equal(busy.vm,null);
  assert.deepEqual(busy.pc.result,result);
  for (const error of [{code:1},{code:null,signal:'SIGTERM',killed:true},{code:78,killed:true}])
    await assert.rejects(run(error));
  await assert.rejects(run(null,'{'));
  await assert.rejects(run(null,JSON.stringify(vm),'실패'));
});

test('검산은 두 자리까지 공유하고 갱신은 한 자리만 잡았을 때 즉시 반납한다',t=>{
  const {자리}=require('../tools/일꾼컷표검산.js');
  const fs=require('node:fs'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cut-lock-'));
  const ledger=path.join(dir,'new','cut.json');
  const locks=[];
  t.after(()=>{
    for(const lock of locks) lock.풀기();
    fs.rmSync(dir,{recursive:true,force:true});
  });
  function take(all) {
    const lock=자리(all,ledger);
    assert.ok(lock);
    locks.push(lock);
    return lock;
  }
  const a=take(false),b=take(false);
  assert.equal(자리(false,ledger),null);
  a.풀기();
  assert.equal(자리(true,ledger),null);
  take(false).풀기();
  b.풀기();
  const exclusive=take(true);
  assert.equal(자리(true,ledger),null);
  assert.equal(자리(false,ledger),null);
  exclusive.풀기();
  take(true);
});

test('개발용 PC 외에서는 실행하지 않고 서버에는 공개 커밋과 고정 목록만 넘긴다',()=>{
  const env={LOCALAPPDATA:'local'};
  assert.ok(허용(env,'win32'));
  for (const off of [{CI:'1'},{SYNK_READ_TRACE_DIR:'x'},{SYNK_일꾼:'끔'},{SYNK_LOAD_GUARD:' OFF '},{SYNK_CONCEPT_PACK_DIR:'x'},{SYNK_TEXT_CG_FILE:'x'}])
    assert.ok(!허용({...env,...off},'win32'));
  assert.ok(!허용(env,'linux'));
  assert.throws(()=>명령('HEAD',key));
  assert.throws(()=>명령(data.판,'abc'));
  const s=명령(data.판,key);
  assert.match(s,/flock -n/);
  assert.ok(s.indexOf('SYNK_CUT_STARTED')>s.indexOf('sha256sum'));
  const packs='B급 감동 멜로 뮤직 비주얼 스릴러 스펙터클 코믹 홍보'.split(' ').map(n=>n+'.json');
  assert.ok(사전일치(packs));
  assert.ok(!사전일치([...packs,'글.json']));
  assert.ok(!사전일치(packs.slice(1)));
  assert.match(s,/git -C ~\/repo archive/);
  const 목록 = s.split('\n').filter(line=>line.startsWith('git -C ') || line.startsWith('test "$(sha256sum '));
  assert.equal(목록.length,2);
  const 연속성 = require('node:fs').readdirSync(require('node:path').join(__dirname,'../tools/lib/cut_continuity'))
    .filter(n=>n.endsWith('.py')).map(n=>'tools/lib/cut_continuity/'+n);
  assert.ok(연속성.includes('tools/lib/cut_continuity/__init__.py'));
  for (const row of 목록) for (const file of ['tools/컨셉주전.py',...연속성])
    assert.ok(row.split(' ').includes(file),file);
  assert.ok(s.indexOf('sha256sum')<s.indexOf('python3'));
  assert.doesNotMatch(s,/git pull|npm install|\.mp4/);
});

test('준비 실패와 계산 도중 시간 초과, SSH 단절, 출력 손상을 구별한다',()=>{
  const r={status:0,stderr:'SYNK_CUT_STARTED\n',stdout:JSON.stringify(result)};
  assert.deepEqual(응답판정(r),result);
  assert.equal(응답판정({...r,stderr:'',status:78}),null);
  for (const code of ['ENOENT','ETIMEDOUT']) {
    const error=Object.assign(new Error(code),{code});
    assert.equal(응답판정({status:null,stderr:code==='ENOENT'?null:'',error}),null);
    assert.throws(()=>응답판정({...r,status:null,error}));
  }
  assert.throws(()=>응답판정({...r,stderr:'',status:79}),/원문 지문 불일치/);
  for(const diff of [{status:124},{status:255},{status:78},{stderr:''},{stdout:'truncated'},{error:new Error('timeout')}])
    assert.throws(()=>응답판정({...r,...diff}));
});

test('원격 실행 때 매번 새로 계산하고 미등록이나 준비 불가 때만 PC로 돌아간다',()=>{
  let 정지=0,서버=0,여기=0;
  const opts={pc:()=>++여기,vm:()=>{서버++;return vm;},현재:()=>key,중지:()=>정지++};
  assert.equal(재검산(null,opts),1);
  assert.equal(재검산(data,{...opts,vm:()=>null}),2);
  assert.equal(재검산(data,opts),result);
  assert.equal(재검산(data,opts),result);
  assert.equal(서버,2);
  assert.equal(정지,0);
  for(const delta of [{현재:()=>''},{vm:()=>({...vm,result:{...result,돌림:3100}})},{vm:()=>{throw new Error('실패');}}])
    assert.throws(()=>재검산(data,{...opts,...delta}));
  assert.equal(정지,3);
  assert.equal(여기,2);
  for(const delta of [{ms:11000},{cpu:10500}]) 재검산(data,{...opts,vm:()=>({...vm,...delta})});
  assert.equal(정지,5);
});

test('기본 글꼴이 첫 선택이면 PC에 남기고 명시한 글꼴 다음의 예비 이름은 구분한다',async()=>{
  const {로컬글꼴필요}=await import('../tools/일꾼판본렌더.mjs');
  for(const font of ['sans-serif','system-ui, SUIT','Arial','Segoe UI Emoji','monospace','ui-serif']) assert.ok(로컬글꼴필요({font}));
  assert.equal(로컬글꼴필요({font:'SUIT, sans-serif'}),false);
});

test('자막은 Windows에서 그린 크기와 줄 간격을 그대로 유지한다',()=>{
  const spec=자막규격({폭:540,높이:100,크기:70,글꼴:'sans-serif',배경:'#182434',색:'#ffffff',줄:['영상 확인 0','영상 확인 1']});
  assert.equal(글꼴값('sans-serif'),'sans-serif');
  for (const 글꼴 of ['Malgun Gothic, sans-serif','"Malgun Gothic"'])
    assert.throws(()=>자막규격({...spec,글꼴}));
  assert.equal(글꼴값('inherit'),'"inherit"');
  assert.equal(글꼴값('210 OmniGothic'),'"210 OmniGothic"');
  assert.equal(글꼴값('Gulim 2'),'"Gulim 2"');
  const {상자,그림}=자막칸(spec,1);
  assert.equal(상자.height,100);
  assert.equal(그림.top,-100);
  assert.equal(그림.width,540);
  assert.throws(()=>자막칸(spec,2));
  for(const x of [{폭:1.2},{높이:40},{줄:[]},{줄:['A\nB']},{줄:Array(160).fill('a')},{글꼴:'url(file)'},{배경:'transparent'}])
    assert.throws(()=>자막규격({...spec,...x}));
});

test('원시 프레임과 시각의 차이를 0부터 센다. 누락과 음성 변화도 검사한다',()=>{
  const probe={streams:[{codec_type:'video',nb_frames:'3'},{codec_type:'audio'}],format:{duration:'3'}};
  const line=(n,i=0)=>i+', '+n+', '+n+', 1, 42, '+key;
  const rows=[line(0),line(1),line(2),line(0,1)];
  const read=arr=>지문계산(probe,arr.join('\n'));
  const ref=read(rows);
  const x=판정(ref,read([rows[0],line(4),rows[2].replace(key,'0'.repeat(64)),rows[3]]));
  assert.equal(x.첫차이프레임,1);
  assert.equal(x.다른프레임수,2);
  assert.deepEqual(x.차이,['화면']);
  assert.deepEqual(판정(ref,read([...rows.slice(0,3),line(4,1)])).차이,['소리']);
  assert.throws(()=>read(rows.slice(1)));
  assert.throws(()=>read(rows.slice(0,3)));
  assert.throws(()=>read([...rows,'unexpected']));
});
