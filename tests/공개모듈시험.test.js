'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {계획,시험경로,가져오기,명령} = require('../tools/lib/공개모듈시험.cjs');
const {위임,판독} = require('../tools/lib/일꾼동등검증.cjs');
const {개발자동시험} = require('../tools/일꾼시험.js');
const project=path.resolve(__dirname,'..');
const reporter='tools/lib/시험동등기록.cjs';
const sha1=v=>createHash('sha1').update(v).digest('hex');

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'synk-modules-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}));
  const blobs=new Map();
  const put=(name,text)=>{
    fs.mkdirSync(path.dirname(path.join(root,name)),{recursive:true});
    fs.writeFileSync(path.join(root,name),text.replace(/\n/g,'\r\n'));
    blobs.set(name,sha1('blob '+Buffer.byteLength(text)+'\0'+text));
  };
  const list=Array.from({length:25},(_,i)=>'experiences/sample/'+i+'.test.mjs');
  const dep='experiences/sample/lib.mjs';
  put(dep,'export const value = 92173;\n');
  for (const f of list) put(f,"import test from 'node:test';import {value} from './lib.mjs';test('ok',()=>{});\n");
  put('tests/pc.test.js',"require('node:test')('pc',()=>{}); // win32");
  fs.mkdirSync(path.join(root,'tools/lib'),{recursive:true});
  fs.copyFileSync(path.join(project,reporter),path.join(root,reporter));
  return {root,put,dep,list,blobs,build:files=>계획(root,files,()=>blobs)};
}

test('공개 모듈만 서버 Git에서 재구성한다. 자료와 변경 중인 본문은 보내지 않는다',t=>{
  const {root,dep,list,put,build}=fixture(t);
  const before=build(list);
  assert.equal(before.list.length,list.length+1);
  assert.equal(before.stamp,before.현재());
  const script=명령(before,Buffer.from('stub'));
  assert.doesNotMatch(script,/92173|import test|PRIVATE_INPUT/);
  assert.match(script,/cat-file/);
  assert.match(script,/flock -n/);
  assert.match(script,/mktemp/);
  const dynamic=list[2], env=list[3], ext=list[4];
  put(dynamic,"await import('./lib.mjs')");
  put(env,'const p = process.env.KEY');
  put(ext,"import {readFile} from 'node:fs'");
  fs.writeFileSync(path.join(root,list[0]),'PRIVATE_INPUT');
  const after=build(list);
  assert.deepEqual(after.tests,list.filter(p=>![list[0],env,ext,dynamic].includes(p)));
  assert.equal(before.현재(),null);
  fs.writeFileSync(path.join(root,dep),'export const value=0;\n');
  assert.equal(after.현재(),null);
  assert.equal(build(list),null);
});

test('경로 이탈, 외부 효과, 참조가 불확실한 시험은 PC에서 실행한다',()=>{
  for(const p of ['../tests/a.test.mjs','tools/../abc.test.mjs','tools//evil.test.mjs','tools/_aux/../../bad.test.mjs',
    'tools/test;id.test.mjs','desktop/node_modules/test.test.mjs','docs/no.test.mjs','tests/.tmp/a.test.mjs','tests/a.test.js'])
    assert.equal(시험경로(p),false,p);
  for(const src of ["import 'pg'","export * from 'node:child_process'","import('../../a.mjs')","export * from '../../../a.mjs'",
    "import z from './db.json'","const m=import.meta.url",'fetch("test")','globalThis.process','const z=pr\\u006fcess'])
    assert.throws(()=>가져오기('experiences/x/a.test.mjs',src),undefined,src);
  const root=project, paths=Array(30).fill('tools/a.test.mjs');
  for(const env of [{SYNK_PUBLIC_TESTS:'off'},{NODE_OPTIONS:'--import=x'},{NODE_PATH:'x'},{SYNK_READ_TRACE_DIR:'a'},
                    {SYNK_LOAD_GUARD:'off'},{SYNK_일꾼:'끔'},{NODE_TEST_CONTEXT:'child'}])
    assert.equal(개발자동시험(root,paths,{platform:'win32',env,환경찾기:()=>assert.fail('선별 금지')}),null);
});

test('실제 Node가 기록한 하위 폴더 시험을 PC와 대조하고 혼합 목록의 PC 전용 시험은 남긴다',t=>{
  const {root,list,build}=fixture(t);
  const env={...process.env};
  delete env.NODE_TEST_CONTEXT;
  const probe=files=>spawnSync(process.execPath,['--test','--test-concurrency=2','--test-reporter=./'+reporter,...files],{cwd:root,env,windowsHide:true,encoding:'utf8'});
  const sample=probe(list.slice(0,2));
  assert.equal(판독(sample).proof?.count,2,sample.stderr);
  const plan=build(list);
  const tests=[...list,'tests/pc.test.js'];
  const tap=n=>'TAP version 13\n'+Array.from({length:n},(_,i)=>'ok '+(i+1)+' - ok\n').join('')+
    '1..'+n+'\n# tests '+n+'\n# suites 0\n# pass '+n+'\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n';
  const src=require('../tools/lib/시험동등기록.cjs').sourceDigest(root,list);
  const proof=tap(25)+'# SYNK_EQ1 v26.0.0 25 '+src+' '+'f'.repeat(64)+'\n';
  const result={status:0,stderr:'SYNK_INPUT1 '+plan.stamp+'\n',stdout:proof};
  const calls=[];
  const run=(overrides={})=>위임(root,tests,{env:{},platform:'win32',저장소:path.join(root,'cache'),수집:()=>assert.fail('작업본 수집 금지'),
    환경찾기:(_,a)=>a.filter(p=>p.startsWith('tests/')),
    공개계획:()=>({...plan,실행:()=>{calls.push('remote');return result;},...overrides}),
    돌림:(_,args)=>{
      if(args.includes('tests/pc.test.js')){calls.push('pc');return {status:0,stdout:tap(1)};}
      calls.push('ref');return result;
    }});
  assert.equal(판독(run()).t.시험,26);
  assert.equal(run().기준재사용,true);
  assert.deepEqual(calls,['remote','ref','pc','remote','pc']);
  assert.equal(run({실행:()=>({status:2})}),null);
  for(const bad of [{실행:()=>({status:1})},{실행:()=>({status:0,stdout:'일부만'})},
    {실행:()=>({...result,stderr:''})},{현재:()=>null}]) assert.equal(run(bad).status,1);
});

test('예약 회차는 계산만 떼고 기존 검수와 로그인, 기록, 최종 출력은 PC에 둔다',()=>{
  const {scheduledRoute}=require('../tools/클로드예약/실행.js');
  for (const id of ['synk-beginner-collect','synk-path-refresh','synk-monday-trend-scan-2','synk-friday-judgment','synk-daily-lab-versions']) {
    const task={id,concurrencyGroup:'general'};
    const r=scheduledRoute(task,'로그인하고 검수 후 마감',{env:{}});
    assert.equal(r.remote,false);
    assert.match(r.guide,/공개 저장소 안의 입력만/);
    assert.match(r.guide,/읽기 전용/);
    assert.match(r.guide,/최종 품질 확인은 PC/);
    assert.match(r.guide,/일꾼시험.js --자동/);
    assert.equal(scheduledRoute(task,'',{env:{SYNK_LOAD_GUARD:'off'}}).guide,'');
  }
  assert.doesNotMatch(scheduledRoute({id:'synk-daily-publish'},'게시',{env:{}}).guide,/공개 저장소 안의 입력만/);
});

test('CommonJS 시험은 확정된 공개 의존성만 보낸다. 서버 준비 중의 경로 충돌과 패키지 변경은 거절한다', t=>{
  const {root,put,build}=fixture(t);
  const files=['tests/a.test.js','desktop/check/b.test.cjs','packages/x/c.test.mjs'];
  put('atlas/trail.js',"module.exports=6;\n");
  put('atlas/part.js',"module.exports=require('./trail');\n");
  put(files[0],"const a=require('../atlas/part');require('node:test')('x',()=>{});\n");
  put(files[1],"const b=require('../../atlas/part.js');\n");
  put(files[2],"import c from '../../atlas/part.js';\n");
  const plan=build(files);
  assert.deepEqual(plan.tests,files);
  assert.equal(plan.list.length,5);
  assert.equal(plan.현재(),plan.stamp);
  assert.doesNotMatch(명령(plan,Buffer.from('stub')),/module\.exports=6|module\.exports=require/);
  const shadow=path.join(root,'atlas/trail');
  fs.writeFileSync(shadow,'module.exports=0;');
  assert.equal(plan.현재(),null);
  assert.equal(build(files),null);
  fs.unlinkSync(shadow);
  fs.writeFileSync(path.join(root,'atlas/package.json'),'{"type":"module"}');
  assert.equal(plan.현재(),null);
  assert.equal(build(files),null);
  fs.unlinkSync(path.join(root,'atlas/package.json'));
  fs.writeFileSync(path.join(root,'atlas/trail.js'),'module.exports=7;');
  assert.equal(plan.현재(),null);
  assert.equal(build(files),null);
});

test('CommonJS에서 런타임 경로, 외부 도구, 동적 require는 위임하지 않는다',t=>{
  const {put,build}=fixture(t);
  const input='tests/check.test.cjs';
  for (const text of ['require(name)',"module.require('node:fs')",'const f=require;f(x)',
    "require('node:child_process')","require('node:fs')","require('node:os')","require('./thing.json')",
    'require.resolve("./dep")','__dirname','__filename','process.env','globalThis.process',
    'require("./dep" + suffix)','import("./thing.mjs")','new Function("return 3")','require("fs", 0)']) {
    put(input,text);
    assert.equal(build([input]),null,text);
  }
  put(input,"const {test}=require('node:test'); module.exports=()=>42;");
  assert.deepEqual(build([input]).tests,[input]);
});

test('큰 묶음은 서버에서 더 기다리되 Windows 전용 파일은 제외하고 호출자가 정한 한도를 지킨다',()=>{
  const {일꾼으로}=require('../tools/관련시험.js');
  const run=(n,limit,large=600000)=>{
    let got;
    const files=Array.from({length:n},(_,i)=>'tests/'+i+'.test.js');
    const r=일꾼으로({root:project,시험:[...files,'tests/synk-id-provision-guard.test.cjs'],새파일:[],한도ms:limit,
      일꾼:{한도ms:300000,대형한도ms:large,실행:args=>{got=args;return {되돌림:'no server'};}}});
    assert.equal(r.되돌림,'no server');
    assert.deepEqual(got.시험,files);
    assert.deepEqual(got.이PC전용,['tests/synk-id-provision-guard.test.cjs']);
    return got.한도ms;
  };
  assert.equal(run(49,900000),300000);
  assert.equal(run(50,900000),600000);
  assert.equal(run(50,900000,300000),300000);
  assert.equal(run(50,82000),82000);
});

test('커밋 시험과 개발 시험은 새 임시 폴더에 그룹 쓰기 권한을 더하지 않는다',()=>{
  const w=require('../tools/일꾼시험.js');
  const sh=fs.readFileSync(path.join(project,'tools/일꾼/시험.sh'),'utf8');
  const dev=w.작업본원격명령({작업:'safe',기준:'d'.repeat(40)});
  assert.match(sh,/umask go-w \|\| finish 210\r?\nenv "SYNK_새파일=/);
  assert.match(dev,/umask go-w \|\| exit 205\r?\nCI=1 timeout /);
  for (const n of [49,50]) {
    let job;
    w.실행({작업:'test',머리:'a'.repeat(40),시험:Array.from({length:n},(_,i)=>'tests/'+i+'.test.js'),
      새파일:[],한도ms:600000,주소:'test',ssh인자:()=>[],
      돌림:(cmd,args,opts)=>{job=opts.input;return {status:255,stdout:'',stderr:''};}});
    assert.ok(job.includes('\nLIMIT='+(n===49?300:600)+'\n'));
    assert.ok(job.includes('umask go-w || finish 210'));
  }
});
