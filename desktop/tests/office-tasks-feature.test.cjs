'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {setTimeout: delay} = require('node:timers/promises');
const {createOfficeTasks} = require('../src/office-tasks.cjs');
const {createTaskStore} = require('../src/office-task-store.cjs');
const {supportsSchema} = require('../src/office-task-runtime.cjs');

const member = {synk_user_id:'member_office_a',sessionGeneration:1};
const REF = '20261123T050000Z-'+'0f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d5e6f';

async function eventually(read, why) {
  const end = Date.now()+4000;
  do { const r = await read(); if (r) return r; await delay(8); } while (Date.now()<end);
  assert.fail(why);
}
const roots=new Set();
test.after(async()=>{for(const r of roots)await fs.rm(r,{recursive:true,force:true}).catch(()=>{});});
async function setup(t, root=null) {
  root ??= await fs.mkdtemp(path.join(os.tmpdir(),'solio-office-feature-'));
  roots.add(root);
  const state = {account:member,cap:2,toolCaps:{claude:2,codex:2}};
  const calls = [], contexts = [];
  const service = createOfficeTasks({
    userData:root,store:createTaskStore(root),current:()=>state.account,authorized:()=>true,
    context:async (a,id,opts)=>{
      contexts.push({id,opts});
      if (opts?.folder===false) return ['plan01','solio'].includes(id)?{ok:true,cwd:'',name:id==='solio'?'솔리오':'기획부',role:'',cap:state.cap,toolCaps:state.toolCaps}:{ok:false,code:'FOLDER'};
      return {ok:true,cwd:path.join(root,'work',id||'office'),name:id||'사무실',role:'',cap:state.cap,toolCaps:state.toolCaps};
    },
    run(spec,hooks){return new Promise((resolve,reject)=>{calls.push({spec,hooks,resolve,reject});});},
  });
  const snap = async ()=>{const r=await service.snapshot(state.account);assert.equal(r.ok,true,JSON.stringify(r));return r.tasks;};
  const row = (id,wanted)=>eventually(async()=>{const j=(await snap()).find(x=>x.id===id);return j?.status===wanted&&j;},'Missing '+id+' '+wanted);
  const call = id=>eventually(()=>calls.find(c=>c.spec.id===id),'Missing call '+id);
  t.after(async()=>{service.close();for(const c of calls)c.resolve({});await service.snapshot(member).catch(()=>{});});
  return {root,state,calls,contexts,service,snap,row,call};
}
const feature = (o={}) => ({id:randomUUID(),feature:'bizplan',departmentId:'plan01',provider:'codex',...o});

test('기능 업무: 폴더 없는 문맥으로 서고, 영수증의 한 문장이 답이 되며, 세션을 남기지 않는다', async t=>{
  const f=await setup(t);
  const job=feature();
  assert.deepEqual(await f.service.submitFeature(member,job),{ok:true,id:job.id});
  const c=await f.call(job.id);
  assert.deepEqual(c.spec,{id:job.id,provider:'codex',feature:'bizplan',kind:'read',alsoProviders:[],trigger:'manual',departmentId:'plan01',member:member.synk_user_id,cwd:''});
  assert.equal(typeof c.hooks.changed,'function');
  assert.ok(f.contexts.every(x=>x.opts?.folder===false));
  c.resolve({summary:'사업계획서에서 고칠 곳 3곳을 찾았습니다.',ref:REF,alert:true});
  const done=await f.row(job.id,'completed');
  assert.equal(done.answer,'사업계획서에서 고칠 곳 3곳을 찾았습니다.');
  assert.equal(done.feature,'bizplan');assert.equal(done.featureRef,REF);assert.equal(done.featureAlert,true);
  assert.equal(done.mailSearch,false);
  const ledger=JSON.parse(await fs.readFile(path.join(f.root,'Office',member.synk_user_id,'tasks.json'),'utf8'));
  const saved=ledger.tasks.find(x=>x.id===job.id);
  assert.equal(saved.cwd,'');assert.equal(saved.sessionId,null);
  for(const action of ['resume','terminal'])assert.equal((await f.service.action(member,job.id,action)).code,'SESSION');
});

test('기능 업무: 한 부서에 하나씩, 모르는 기능과 폴더 없는 부서는 받지 않는다', async t=>{
  const f=await setup(t);
  const first=feature();
  await f.service.submitFeature(member,first);
  assert.equal((await f.service.submitFeature(member,feature())).code,'BUSY');
  assert.equal((await f.service.submitFeature(member,feature({feature:'nope'}))).code,'VALUE');
  assert.equal((await f.service.submitFeature(member,feature({departmentId:'nodept'}))).code,'FOLDER');
  assert.equal((await f.service.submitFeature(member,feature({provider:'gemini'}))).code,'VALUE');
  assert.deepEqual(await f.service.submitFeature(member,first),{ok:true,id:first.id},'같은 번호는 한 번만 선다');
});

test('기능 업무: 공모전 조사관, 자동 답장, 브랜딩, 홈페이지 제작도 업무 줄에 선다', async t=>{
  const f=await setup(t);
  for(const [name,kind,prompt] of [
    ['contests','read','우리 사업에 맞는 공모전을 고릅니다'],
    ['auto-reply','read','답장 초안을 씁니다'],
    ['branding','generate','브랜드 시안을 만듭니다'],
    ['homepage','generate','홈페이지 초안을 만듭니다'],
  ]){
    const job=feature({feature:name,kind});
    assert.deepEqual(await f.service.submitFeature(member,job),{ok:true,id:job.id});
    const c=await f.call(job.id);
    assert.equal(c.spec.feature,name);
    assert.equal((await f.snap()).find(x=>x.id===job.id).prompt,prompt);
    c.resolve({summary:'끝',ref:REF});
    await f.row(job.id,'completed');
  }
});

test('기능 업무는 수용 인원을 같이 따르고, 실패 코드는 REASONS 안의 것만 쓴다', async t=>{
  const f=await setup(t);
  f.state.cap=1;
  const ordinary={id:randomUUID(),provider:'claude',prompt:'평소 일'};
  await f.service.submit(member,ordinary);
  const o=await f.call(ordinary.id);
  const job=feature();
  await f.service.submitFeature(member,job);
  await delay(60);
  assert.equal(f.calls.some(c=>c.spec.id===job.id),false,'앞 일이 끝나기 전에는 시작하지 않는다');
  o.resolve({answer:'끝'});
  const c=await f.call(job.id);
  c.reject(Object.assign(new Error('x'),{code:'FEATURE_AI'}));
  assert.equal((await f.row(job.id,'failed')).reason,'PROVIDER');
  const second=feature();
  await f.service.submitFeature(member,second);
  (await f.call(second.id)).reject(Object.assign(new Error('x'),{code:'LIMIT'}));
  assert.equal((await f.row(second.id,'failed')).reason,'LIMIT');
  const third=feature();
  await f.service.submitFeature(member,third);
  (await f.call(third.id)).resolve({summary:''});
  assert.equal((await f.row(third.id,'failed')).reason,'NO_ANSWER');
});

test('다시 켜면 기다리던 기능 줄도 interrupted이고, 끝난 기능 줄은 여섯만 남는다', async t=>{
  const f=await setup(t);
  for(let i=0;i<7;i++){
    const job=feature();
    await f.service.submitFeature(member,job);
    (await f.call(job.id)).resolve({summary:'끝 '+i,ref:REF});
    await f.row(job.id,'completed');
  }
  assert.equal((await f.snap()).filter(x=>x.feature).length,6);
  f.state.cap=0;
  const waiting=feature();
  await f.service.submitFeature(member,waiting);
  f.service.close();
  const g=await setup(t,f.root);
  const after=(await g.snap()).find(x=>x.id===waiting.id);
  assert.equal(after.status,'interrupted');assert.equal(after.reason,'RESTART');
});

test('Claude 무인 실행 판: 2.1.323부터', () => {
  assert.equal(supportsSchema('2.1.323 (Claude Code)'),true);
  assert.equal(supportsSchema('2.2.0'),true);
  assert.equal(supportsSchema('2.1.322'),false);
  assert.equal(supportsSchema('nope'),false);
});

test('기능 업무의 갈래와 「다른 회사 심사위원」: 줄에 남고 사양으로 건너가며, 모르는 갈래는 받지 않는다(사업계획서 설계 14.7)', async t=>{
  const f=await setup(t);
  assert.deepEqual(await f.service.submitFeature(member,feature({kind:'judge'})),{ok:false,code:'VALUE'});
  assert.deepEqual(await f.service.submitFeature(member,feature({others:'yes'})),{ok:false,code:'VALUE'});
  const job=feature({provider:'claude',kind:'score',others:true});
  assert.deepEqual(await f.service.submitFeature(member,job),{ok:true,id:job.id});
  const c=await f.call(job.id);
  assert.equal(c.spec.kind,'score');
  assert.deepEqual(c.spec.alsoProviders,['codex'],'Claude 업무 줄의 다른 회사는 Codex');
  const row=(await f.snap()).find(x=>x.id===job.id);
  assert.equal(row.featureKind,'score');
  assert.equal(row.others,true);
  c.resolve({summary:'심사했습니다.'});
  await f.row(job.id,'completed');
  const plain=feature({provider:'codex'});
  await f.service.submitFeature(member,plain);
  const c2=await f.call(plain.id);
  assert.equal(c2.spec.kind,'read','갈래를 주지 않으면 읽기');
  assert.deepEqual(c2.spec.alsoProviders,[],'켜지 않으면 다른 회사로 보내지 않는다');
  c2.resolve({});
});

test('수집 업무의 문맥, 거둔 대기 행, 도는 행과 터미널 보존, 끝난 행의 읽기 결과',async t=>{
  const f=await setup(t);
  const collect=feature({feature:'oss',departmentId:'solio',trigger:'collect'});
  f.state.cap=0;
  assert.equal((await f.service.submitFeature(member,collect)).ok,true);
  assert.deepEqual(await f.service.cancelQueued(member,collect.id),{ok:true,cancelled:true});
  assert.deepEqual(await f.service.cancelQueued(member,collect.id),{ok:true,cancelled:false});
  assert.equal((await f.row(collect.id,'interrupted')).reason,'CANCELLED');
  f.state.cap=1;
  const job={...collect,id:randomUUID()};
  await f.service.submitFeature(member,job);
  const c=await f.call(job.id);
  assert.equal(c.spec.trigger,'collect');
  assert.ok(f.contexts.every(x=>x.opts?.folder===false&&x.opts.feature==='oss'));
  assert.equal((await f.service.cancelQueued(member,job.id)).cancelled,false);
  await c.hooks.terminal(()=>true);
  await f.row(job.id,'terminal');
  assert.equal((await f.service.cancelQueued(member,job.id)).cancelled,false);
  assert.equal(c.hooks.signal.aborted,false);
  c.resolve({summary:'이번에 읽지 못함',counted:false,missed:'COLLECT',alert:true,ref:REF});
  const done=await f.row(job.id,'completed');
  assert.deepEqual([done.answer,done.reason,done.featureAlert,done.featureRef],['이번에 읽지 못함',null,true,REF]);
  for(const task of [done,(await f.service.featureRows(member)).tasks.find(x=>x.id===job.id),
      (await createTaskStore(f.root).read(member.synk_user_id)).find(x=>x.id===job.id)]){
    assert.deepEqual([task.trigger,task.featureCounted,task.featureCode],['collect',false,'COLLECT']);
  }
});

test('실제 부서는 collect를 수동으로 처리하고 성공과 실패 코드를 업무 상태와 따로 저장한다',async t=>{
  const f=await setup(t);
  for(const name of ['contests','oss','competitors','bizplan']){
    const job=feature({feature:name,trigger:'collect'});
    assert.equal((await f.service.submitFeature(member,job)).ok,true);
    const c=await f.call(job.id);
    assert.equal(c.spec.trigger,'manual');
    c.resolve({summary:'한 줄',counted:true,missed:null});
    const done=await f.row(job.id,'completed');
    assert.equal(done.answer,'한 줄');
    if(name!=='bizplan')assert.deepEqual([done.featureCounted,done.featureCode,done.trigger],[true,null,'manual']);
  }
  const data=await createTaskStore(f.root).read(member.synk_user_id);
  data[0].status='paused';
  data[0].answer='';
  delete data[0].answerFile;
  data[0].id=randomUUID();
  await createTaskStore(f.root).write(member.synk_user_id,data);
  assert.equal((await f.service.submitFeature(member,feature({feature:'contests',trigger:'collect'}))).code,'BUSY');
});
