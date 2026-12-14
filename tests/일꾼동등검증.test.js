'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { 위임, 입력지문, 판독 } = require('../tools/lib/일꾼동등검증.cjs');
const { sourceDigest } = require('../tools/lib/시험동등기록.cjs');
const { 환경시험, 보고서판정 } = require('../tools/관련시험.js');
const worker = require('../tools/일꾼시험.js');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'worker-compare-'));
  t.after(() => fs.rmSync(root,{ recursive:true, force:true, maxRetries:3 }));
  fs.mkdirSync(path.join(root,'tests'));
  fs.mkdirSync(path.join(root,'tools/lib'),{recursive:true});
  const reporter = 'tools/lib/시험동등기록.cjs';
  fs.copyFileSync(path.resolve(__dirname,'..',reporter),path.join(root,reporter));
  const files = Array.from({length:9}, (_,i) => 'tests/p'+i+'.test.js');
  for (const f of files) fs.writeFileSync(path.join(root,f),"require('node:test')('같은 이름',()=>{});\n");
  const [win, ...portable] = files;
  fs.appendFileSync(path.join(root,portable.at(-1)),' '.repeat(512*1024));
  fs.appendFileSync(path.join(root,win),'// win32');
  const patch = { 머리:'1',기준:'2',보낼:[],지울:[],건너뜀:[] };
  const stamp = 입력지문(patch);
  const proof = (which, mark = 'a') => {
    const n = which.length;
    return { status:0, stderr:'SYNK_INPUT1 '+stamp+'\n',
      stdout:'TAP version 13\n'+which.map((x,i) => 'ok '+(i+1)+' - 같은 이름\n').join('')+
        '1..'+n+'\n# tests '+n+'\n# suites 0\n# pass '+n+'\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n'+
        (which.includes(win)?'':'# SYNK_EQ1 v26.1.0 '+n+' '+sourceDigest(root,which)+' '+mark.repeat(64)+'\n') };
  };
  const calls = [];
  const opts = { env:{}, platform:'win32', 실행기:'worker', 저장소:path.join(root,'proofs'), 수집:()=>patch, 환경찾기:환경시험,
    돌림:(_,args) => {
      const remote = args[0] === 'worker';
      const list = args.filter(x=>x.startsWith('tests/'));
      calls.push(remote?'remote':list.includes(win)?'pc':'ref');
      if (remote) assert.deepEqual(args.slice(1,4),['--작업본','--원격전용','--동등기록']);
      assert.deepEqual(list,list.includes(win)?[win]:portable);
      return proof(list);
    } };
  return { root,files,portable,win,patch,opts,calls,proof,run:(o={})=>위임(root,files,{ ...opts,...o }) };
}

test('혼합 시험은 양쪽을 대조한 다음부터 서버와 PC 전용 검사를 매번 실행하고 최종 TAP에 중복 없이 합친다', t=>{
  const {run,calls,opts} = fixture(t);
  const a = run(), b=run();
  assert.equal(a.기준재사용,false);
  assert.equal(b.기준재사용,true);
  assert.deepEqual(calls,['remote','ref','pc','remote','pc']);
  for (const r of [a,b]) {
    assert.equal(r.status,0);
    assert.equal(판독(r).ok,true);
    assert.equal(보고서판정(r.stdout).요약.시험,9);
    assert.match(r.stdout,/ok 9 - 같은 이름\n1\.\.9\n/);
  }
  const file=path.join(opts.저장소,fs.readdirSync(opts.저장소)[0]);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/같은 이름|tests\//);
  fs.writeFileSync(file,'{');
  assert.equal(run().기준재사용,false);
  assert.equal(run({env:{CI:'1'}}).기준재사용,false);
});

test('누락, 다른 시험, 내용 변경, 오염된 기준을 원격 성공으로 처리하지 않는다', t=>{
  const {run,opts,proof,portable,patch,root} = fixture(t);
  const changed = (_,args) => args[0]==='worker'?proof(portable,'b'):opts.돌림(_,args);
  assert.equal(run({돌림:changed}).status,1);
  assert.equal(fs.existsSync(opts.저장소),false);
  assert.equal(run({수집:()=>({...patch,지울:['x']})}).status,1);
  assert.equal(fs.existsSync(opts.저장소),false);
  assert.equal(run().status,0);
  assert.equal(run({돌림:changed}).status,1);
  assert.equal(run({돌림:()=>proof(portable.slice(1))}),null);
  const r=proof(portable);
  for (const stdout of [r.stdout.slice(0,-1),r.stdout.replace('ok 3','ok 4'),r.stdout.replace('1..8','1..9'),r.stdout.replace('skipped 0','skipped 1')]) {
    assert.equal(run({돌림:()=>({...r,stdout})}),null);
  }
  assert.equal(run({돌림:()=>({...r,stdout:r.stdout.replace(sourceDigest(root,portable),'a'.repeat(64))})}).status,1);
});

test('원격, 대조, PC 중 한 곳만 실패해도 성공하지 않으며 PC 결과가 잘려도 차단한다',t=>{
  const {run,opts,win}=fixture(t);
  for (const mode of ['remote','ref','pc','cut']) {
    const r=run({돌림:(f,args)=>{
      const v=opts.돌림(f,args);
      if (mode==='cut' && args.includes(win)) return {status:0,stdout:'ok 1'};
      if (mode===(args[0]==='worker'?'remote':args.includes(win)?'pc':'ref'))
        return {status:1,stdout:v.stdout.replace('ok 1','not ok 1').replace('# fail 0','# fail 1')};
      return v;
    }});
    assert.equal(r.status,1);
    assert.match(r.stdout,/not ok/);
  }
  assert.equal(fs.existsSync(opts.저장소),false);
});

test('실제 Node의 하위 시험과 중복 이름이 바뀌면 지문이 바뀐다',t=>{
  const {root,portable}=fixture(t);
  const probe=title=>{
    fs.writeFileSync(path.join(root,portable[0]),"const test=require('node:test');test('부모',async t=>{await t.test('"+title+"',()=>{});await t.test('자식',()=>{})})");
    const r=spawnSync(process.execPath,['--test','--test-reporter=./tools/lib/시험동등기록.cjs',portable[0]],{cwd:root,encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined}});
    assert.equal(r.status,0,r.stderr);
    const a=판독(r);
    assert.equal(a.proof.count,3);
    assert.equal(a.proof.source,sourceDigest(root,[portable[0]]));
    return a.proof.results;
  };
  assert.notEqual(probe('자식'),probe('다른 자식'));
});

test('미전송 입력은 전송 전에 중단하고 기존 해제 스위치를 지킨다',async t=>{
  const {root,portable,patch}=fixture(t);
  for (const item of [{폴백:'금지된 경로'}, {...patch,건너뜀:[{path:'skip'}]}]) {
    const result=await worker.작업본실행({root,시험:portable,동등:true,원격전용:true},
      {수집:()=>item,까닭확인:()=>null,알림:()=>{},서버:{주소얻기:()=>assert.fail('접속 금지')},돌림:()=>assert.fail('전송 금지')});
    assert.equal(result,2);
  }
  for (const env of [{SYNK_LOAD_GUARD:'off'},{SYNK_일꾼:'끔'},{NODE_TEST_CONTEXT:'child'}]) {
    assert.equal(worker.개발자동시험(path.resolve(__dirname,'..'),Array(24).fill('tests/원격GPT워커.test.js'),
      {platform:'win32',env,환경찾기:()=>assert.fail('위임 금지')}),null);
  }
});

test('공유 모듈은 묶음에서 한 번만 읽고 다음 호출에서 Windows 조건의 변경을 감지한다',t=>{
  const {root,files}=fixture(t);
  for(const f of files) fs.writeFileSync(path.join(root,f),"require('../shared.js')");
  const shared=path.join(root,'shared.js');
  fs.writeFileSync(shared,"module.exports=1");
  const read=fs.readFileSync;
  let reads=0;
  t.mock.method(fs,'readFileSync',function(p,...a){ if(p===shared) reads++; return read(p,...a); });
  assert.deepEqual(환경시험(root,files),[]);
  assert.equal(reads,1);
  fs.writeFileSync(shared,'process.platform');
  assert.deepEqual(환경시험(root,files),files);
  assert.equal(reads,2);
});

test('영상은 전체 프레임과 음성을 비교하되 기준과 후보는 쓰지 않는다',t=>{
  const {root}=fixture(t);
  const {대조,묶음대조}=require('../tools/일꾼영상대조.js');
  function make(name,color,freq){
    const p=path.join(root,name+'.mp4');
    const r=spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c='+color+':s=64x96:r=8:d=1','-f','lavfi','-i','sine=frequency='+freq+':sample_rate=48000:duration=1','-c:v','mpeg4','-threads:v','1','-c:a','aac',p],{encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    return p;
  }
  if (['ffmpeg','ffprobe'].some(cmd=>spawnSync(cmd,['-version']).error?.code==='ENOENT')) return t.skip('미디어 도구 없음');
  const ref=make('ref','blue',400), other=path.join(root,'candidate.mp4');
  const original=fs.readFileSync(ref);
  fs.copyFileSync(ref,other);
  assert.deepEqual(대조(ref,other),{일치:true,차이:[],기준프레임:8,후보프레임:8});
  const frame=make('frame','red',400), audio=make('audio','blue',800);
  const 기준판정=[other,frame,audio].map(p=>대조(ref,p));
  assert.ok(기준판정[1].차이.includes('화면'));
  assert.ok(기준판정[2].차이.includes('소리'));
  assert.deepEqual(묶음대조(ref,[other,frame,audio]),{일치:false,후보:기준판정});
  assert.throws(()=>묶음대조(ref,[]));
  assert.throws(()=>묶음대조(ref,[frame,ref]));
  assert.throws(()=>묶음대조(ref,[other,other]));
  const cli=(...files)=>spawnSync(process.execPath,[require.resolve('../tools/일꾼영상대조.js'),'--묶음',ref,...files],{encoding:'utf8'});
  assert.equal(cli(other).status,0);
  const mixed=cli(other,frame,audio);
  assert.equal(mixed.status,1);
  assert.deepEqual(JSON.parse(mixed.stdout),{일치:false,후보:기준판정});
  const audioFirst=path.join(root,'audio-first.mp4'), copy=path.join(root,'copy.mp4');
  const remux=spawnSync('ffmpeg',['-v','error','-i',ref,'-map','0:a:0','-map','0:v:0','-c','copy',audioFirst],{encoding:'utf8'});
  assert.equal(remux.status,0,remux.stderr);
  fs.copyFileSync(audioFirst,copy);
  assert.equal(대조(audioFirst,copy).일치,true);
  assert.throws(()=>대조(ref,ref));
  assert.deepEqual(fs.readFileSync(ref),original);
  assert.deepEqual(fs.readFileSync(other),original);
  fs.writeFileSync(other,original.subarray(0,50));
  assert.throws(()=>대조(ref,other));
  assert.equal(cli(frame,other).status,2);
  // 마지막 파일을 처리한 뒤 다시 확인할 때 첫 후보의 변경도 놓치지 않는다.
  const stat=fs.lstatSync;
  let count=0;
  t.mock.method(fs,'lstatSync',function(file,...rest){
    if (file===audio && ++count===2) fs.appendFileSync(audio,'!');
    return stat(file,...rest);
  });
  assert.throws(()=>묶음대조(ref,[audio,frame]),/대조 중 파일 변경/);
});

test('전송과 실행을 합쳐 PC보다 느렸던 목록은 반복 위임하지 않는다',t=>{
  const {run,calls}=fixture(t);
  const clock=[0,40000,40000,50000];
  assert.equal(run({시각:()=>clock.shift()}).status,0);
  assert.equal(run(),null);
  assert.deepEqual(calls,['remote','ref','pc']);
});

test('실제 실행 파일과 시험 등록 도우미의 경로를 구분한다',t=>{
  const {root,portable}=fixture(t);
  const f=portable[0];
  fs.writeFileSync(path.join(root,f),"require('./helper.js')");
  fs.writeFileSync(path.join(root,'tests/helper.js'),"require('node:test')('도우미',()=>{})");
  const r=spawnSync(process.execPath,['--test','--test-reporter=./tools/lib/시험동등기록.cjs',f],
    {cwd:root,encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined}});
  assert.equal(r.status,0,r.stderr);
  assert.equal(판독(r).proof.source,sourceDigest(root,[f]));
});

test('동등기록 경로를 실제 작업본 명령에 연결하고 입력 지문과 명령 길이를 확인한다',async t=>{
  const {root,portable,patch}=fixture(t);
  const seen=[];
  const status=await worker.작업본실행({root,시험:portable,동등:true,원격전용:true,env:{}},{
    수집:()=>({...patch,기준:'a'.repeat(40)}),까닭확인:()=>null,알림:x=>seen.push(x),
    서버:{주소얻기:async()=>true,ssh인자:()=>[]},
    돌림:(cmd,args)=>{
      assert.equal(cmd,'ssh');
      assert.match(args.at(-1),/--test-reporter=\.\/tools\/lib\/시험동등기록\.cjs/);
      assert.ok(Buffer.byteLength(args.at(-1))<8000);
      return {status:0};
    }
  });
  assert.equal(status,0);
  assert.equal(seen[0],'SYNK_INPUT1 '+입력지문({...patch,기준:'a'.repeat(40)}));
});

test('전송 후 입력을 잃으면 실패 TAP을 남기고 작은 혼합 묶음은 PC에서 돌린다',t=>{
  const {run,portable,root}=fixture(t);
  const r=run({수집:()=>{throw Error('unavailable')}});
  assert.equal(r.status,1);
  assert.match(r.stdout,/not ok/);
  fs.writeFileSync(path.join(root,portable.at(-1)),'');
  assert.equal(run({돌림:()=>assert.fail('작은 묶음')}),null);
});

test('PC 쪽에서 실패한 TODO 시험은 원래 판정과 번호를 유지한다',t=>{
  const {run,win,opts}=fixture(t);
  const r=run({돌림:(cmd,args)=>{
    const p=opts.돌림(cmd,args);
    if(args.includes(win)) p.stdout=p.stdout.replace('ok 1 - 같은 이름','not ok 1 - 같은 이름 # TODO')
      .replace('# pass 1','# pass 0').replace('# todo 0','# todo 1');
    return p;
  }});
  assert.equal(r.status,0);
  assert.match(r.stdout,/not ok 9 - 같은 이름 # TODO/);
  assert.equal(보고서판정(r.stdout).요약.할일,1);
});
