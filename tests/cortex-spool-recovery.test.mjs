import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { main, withBusyRetry, recoverBeforeDrain, recoverableTrace } from '../tools/원장드레인.mjs';
import capture from '../tools/lib/고유학습포집.js';
import spooler from '../tools/lib/원장스풀러.js';

const trace = { schema: 'synk-learning-capture/v1', recordKind: 'decision_trace', source: 'locale_check_verdict',
  businessUnit: 'CORE_OPS', seed: 'local-recovery-proof', trace_id: capture.deterministicUuid('trace:local-recovery-proof'),
  taskSignature: 'fluency.locale_check_verdict', executionLayer: 'L2_SYSTEM2_LLM', provider: 'internal-review-capture',
  stateSnapshot: {}, candidateActions: ['ok','no'], chosenAction: { verdict: 'ok' } };
const line = JSON.stringify(trace) + '\n';
const digest = text => createHash('sha256').update(text).digest('hex');
const busy = { ok: false, sent: 1, reason: 'SPOOL_BUSY' };

test('잠금 충돌만 대기 후 재시도하고 완료한 전송 건수는 합친다', async () => {
  const waits = [], results = [busy, {...busy, sent:0}, {ok:true, sent:2}];
  const out = await withBusyRetry(() => results.shift(), { pause: ms => waits.push(ms) });
  assert.equal(out.sent, 3);
  assert.equal(out.busyRetries, 2);
  assert.equal(out.ok,true);
  assert.deepEqual(waits,[250,1000]);
});
test('응답 오류나 남은 요청은 재실행하지 않는다. 잠금 대기도 유한하다', async () => {
  for (const r of [{ok:false, reason:'timeout'}, {...busy, retained:1}, {...busy, deferred:1}, {ok:true}]) {
    assert.equal(await withBusyRetry(() => r, {pause:()=>assert.fail()}),r);
  }
  const r = await withBusyRetry(() => busy, {pause:()=>{}});
  assert.equal(r.ok,false);
  assert.equal(r.busyRetries,2);
  assert.equal(r.sent,3);
  let at=0;
  assert.equal(await withBusyRetry(()=>{at=35000;return busy;},{time:()=>at, pause:()=>assert.fail()}),busy);
});
function fixture(t) {
  const spoolDir = fs.mkdtempSync(path.join(os.tmpdir(),'cortex-append-'));
  const nowMs = Date.now();
  t.after(()=>fs.rmSync(spoolDir,{force:true,recursive:true}));
  for (const key of ['SYNK_AGENT_LOOP_V1','SYNK_TIER4_TRACE_V1','SYNK_CORTEX_NATIVE']) {
    const old=process.env[key];
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
    process.env[key]=key==='SYNK_CORTEX_NATIVE'?'off':'on';
  }
  function put({data=line, fileHash=digest(data), pid=2147483646, age=600000, name, mtime=age}={}) {
    const file=path.join(spoolDir,name??`.spool-tmp-${pid}-append-v1-${nowMs-age}-${fileHash}-${crypto.randomUUID()}`);
    fs.writeFileSync(file,data);
    fs.utimesSync(file,(nowMs-mtime)/1000,(nowMs-mtime)/1000);
    return file;
  }
  const recover = () => spooler.recoverAppends({spoolDir,validRecord:recoverableTrace,nowMs});
  const list = () => fs.readdirSync(spoolDir).filter(x=>x.endsWith('.jsonl'));
  return {spoolDir,put,recover,list,nowMs};
}

test('쓰기 중 끊긴 사내 판정만 원본 그대로 한 번 복구하며 동시에 실행해도 중복이 없다',async t=>{
  const {put,recover,spoolDir,list}=fixture(t);
  const old=put();
  const a=await Promise.all([recover(),recover()]);
  assert.equal(a[0].restored+a[1].restored,1);
  assert.equal(fs.existsSync(old),false);
  assert.equal(list().length,1);
  assert.equal(fs.readFileSync(path.join(spoolDir,list()[0]),'utf8'),line);
  assert.deepEqual(await recover(),{restored:0,incomplete:0});
});
test('구판, 덜 쓴 줄, 다른 RPC, 보류, 실행 중이거나 최근 기록, 만료된 자료는 승격하지 않는다',async t=>{
  const {put,recover,list}=fixture(t);
  const files=[put({name:'.spool-tmp-42000-'+crypto.randomUUID()}),put({pid:process.pid}),put({age:20000}),put({mtime:1000}),
    put({data:line.trimEnd()}),put({data:line+line}),put({fileHash:'0'.repeat(64)}),put({age:15*86400000}),
    ...[{rpcName:'system_ingest_internal_trace',rpcArgs:{}},{_spoolHold:1},{seed:''},{source:'under_14_unconsented'},{recordKind:'taste_human_diff'}]
      .map(extra=>put({data:JSON.stringify({...trace,...extra})+'\n'}))];
  const r=await recover();
  assert.equal(r.restored,0);
  assert.equal(r.incomplete,9);
  assert.ok(files.every(f=>fs.existsSync(f)));
  assert.deepEqual(list(),[]);
});
test('포집 정지 중에는 새 임시 파일도 그대로 남는다',async t=>{
  const {put,recover,list}=fixture(t);
  const file=put();
  process.env.SYNK_TIER4_TRACE_V1='off';
  assert.deepEqual(await recover(),{restored:0,incomplete:0});
  assert.ok(fs.existsSync(file));
  assert.deepEqual(list(),[]);
});

test('시드로 재확인할 수 없는 임시 파일은 수동 확인 대상으로 남긴다', () => {
  for (const changes of [{seed:'changed'},{source:'unknown'},{seed:digest(trace.seed)},{trace_id:null}]) {
    assert.equal(recoverableTrace({...trace,...changes}), false);
  }
});

test('복구와 전송 직후에 실제 저장 잠금이 걸려도 잠금만 재시도하고 한 번 보낸다',async t=>{
  const {spoolDir,put,recover,list,nowMs} = fixture(t);
  const file = path.join(spoolDir,'.storage.lock');
  const block = () => {
    fs.writeFileSync(file,String(process.pid),{flag:'wx'});
    setTimeout(()=>fs.rmSync(file,{force:true}),450);
  };
  put();
  block();
  assert.equal((await recover()).restored,1);
  let sent=0;
  const result=await withBusyRetry(()=>spooler.drainSpoolSegments({spoolDir,nowMs,transport:async ()=>{
    sent++;
    block();
    return {ok:true};
  }}));
  assert.equal(result.ok,true);
  assert.equal(result.sent,1);
  assert.equal(sent,1);
  assert.deepEqual(list(),[]);
});
test('실제 드레인 잠금 충돌은 풀린 뒤 다시 시도하고 마지막 실패에도 집계가 있다',async t=>{
  const {spoolDir,nowMs}=fixture(t);
  const file=path.join(spoolDir,'.drain.lock');
  fs.writeFileSync(file,String(process.pid));
  const result=await withBusyRetry(()=>spooler.drainSpoolSegments({spoolDir,nowMs,transport:async()=>assert.fail()}),
    {pause:async()=>fs.unlinkSync(file)});
  assert.equal(result.busyRetries,1);
  assert.equal(result.ok,true);
  const failed=await withBusyRetry(()=>{throw Object.assign(Error(),{code:'SPOOL_BUSY'});},{pause:()=>{}});
  assert.equal(failed.deferred,0);
  assert.equal(failed.retained,0);
});
test('불완전한 기록은 파일명 끝과 사유만 남기며 본문과 전체 경로를 노출하지 않는다',async t=>{
  const {put,recover} = fixture(t);
  const file=put({data:'private text'});
  const r=await recover();
  assert.equal(r.manualReview,1);
  assert.deepEqual(r.issues,[{id:file.slice(-12),reason:'SPOOL_CORRUPT_SEGMENT'}]);
  assert.ok(!JSON.stringify(r).includes('private text') && fs.existsSync(file));
});

test('자격이 없을 때는 임시 파일을 보존하며 전송 대기와 별도로 파일 수를 보고한다',async t=>{
  const {spoolDir,put,list}=fixture(t);
  const file=put();
  let row;
  assert.equal(await main(['--json','--스풀',spoolDir],{homeDir:spoolDir,env:{},log:s=>{row=JSON.parse(s);},fetchImpl:()=>assert.fail()}),0);
  assert.equal(row.reason,'no_credentials');
  assert.equal(row.pending,0);
  assert.equal(row.pendingAppends,1);
  assert.ok(fs.existsSync(file));
  assert.deepEqual(list(),[]);
});

test('앞의 여러 기록이 잠금 재시도를 써도 다음 기록의 복구와 전송 정산 모두 각자 기회를 얻는다',async t=>{
  const {spoolDir,put,recover,list,nowMs}=fixture(t);
  for (let i=0;i<3;i++) {
    const seed='separate-'+i;
    put({data:JSON.stringify({...trace,seed,trace_id:capture.deterministicUuid('trace:'+seed)})+'\n'});
  }
  const busy=()=>{throw Object.assign(new Error('busy'),{code:'SPOOL_BUSY'});};
  const real=fs.lstatSync;
  let lockedUntil=0, recoveryLocks=0;
  t.mock.method(fs,'lstatSync',function(file,...args) {
    if (String(file)===path.join(spoolDir,'.storage.lock') && performance.now()<lockedUntil) busy();
    return real.call(this,file,...args);
  });
  const result=await spooler.recoverAppends({spoolDir,nowMs,validRecord:record=>{
    recoveryLocks++;
    lockedUntil=performance.now()+465;
    return recoverableTrace(record);
  }});
  assert.equal(recoveryLocks,3);
  assert.equal(result.restored,3);
  const sent=[];
  const out=await withBusyRetry(()=>spooler.drainSpoolSegments({spoolDir,nowMs,transport:async record=>{
    sent.push(record.seed);
    lockedUntil=performance.now()+465;
    return {ok:true};
  }}));
  assert.equal(out.ok,true);
  assert.deepEqual(sent.sort(),['separate-0','separate-1','separate-2']);
  assert.deepEqual(list(),[]);
});

test('개별 파일의 재시도보다 오래 걸린 잠금도 전송 전에 다시 확인한다',async t=>{
  const {spoolDir,put,list}=fixture(t);
  put();
  const file=path.join(spoolDir,'.storage.lock');
  fs.writeFileSync(file,String(process.pid),{flag:'wx'});
  // 최대 재시도 이후에 풀리는 저장 잠금을 재현한다. 실제 잠금 대기 시간에 의존하지 않는다.
  const pause=global.setTimeout;
  let attempts=0;
  t.mock.method(global,'setTimeout',function(cb,ms,...args) {
    if ((ms===250 || ms===1000) && ++attempts===3) fs.unlinkSync(file);
    return pause(cb,ms,...args);
  });
  const r=await recoverBeforeDrain(spoolDir);
  assert.equal(r.busyRetries,1);
  assert.equal(r.restored,1);
  assert.equal(r.incomplete,0);
  assert.equal(list().length,1);
});

const testConfig = {
  SYNK_SUPABASE_URL:'https://example-test-ref.supabase.co',
  SYNK_SUPABASE_SERVICE_ROLE_KEY:'synthetic-test-only',
  SYNK_SUPABASE_ALLOWED_REFS:'example-test-ref',
  SYNK_CORTEX_NATIVE:'off'
};

test('복구 잠금이 풀리지 않으면 전송 전 종료하고 잠금을 손상으로 세지 않는다',async t=>{
  const {spoolDir,put,list}=fixture(t);
  const file=put();
  const lock=path.join(spoolDir,'.storage.lock');
  fs.writeFileSync(lock,String(process.pid));
  const outputs=[];
  let calls=0;
  const args=['--스풀',spoolDir,'--json'];
  const opts={homeDir:spoolDir,env:testConfig,log:s=>outputs.push(JSON.parse(s)),fetchImpl:async()=>{
    calls++;
    return new Response('true',{status:200});
  }};
  assert.equal(await main(args,opts),1);
  assert.equal(outputs.length,1);
  assert.equal(outputs[0].reason,'SPOOL_BUSY');
  assert.equal(outputs[0].stage,'recovery');
  assert.equal(outputs[0].recovery.incomplete,0);
  assert.equal(outputs[0].pendingAppends,1);
  assert.equal(calls,0);
  assert.ok(fs.existsSync(file));
  fs.unlinkSync(lock);
  assert.equal(await main(args,opts),0);
  assert.equal(calls,1);
  assert.equal(outputs[1].sent,1);
  assert.deepEqual(list(),[]);
});

test('네이티브 전송 뒤 정산 잠금과 전송 전 잠금을 구분할 수 없으면 같은 회차에 재전송하지 않는다',async()=>{
  let calls=0;
  const result=await withBusyRetry(async()=>{
    calls++;
    const r={ok:false,reason:'SPOOL_BUSY',retained:0};
    Object.defineProperty(r,'engine',{value:'rust'});
    return r;
  },{pause:()=>assert.fail()});
  assert.equal(result.ok,false);
  assert.equal(calls,1);
});
test('일부 임시 파일만 수동 확인 대상이어도 정상 복구한 기록은 보낸다',async t=>{
  const {spoolDir,put}=fixture(t);
  const bad=put({data:'invalid'});
  put();
  let row;
  assert.equal(await main(['--스풀',spoolDir,'--json'],{homeDir:spoolDir,env:testConfig,
    log:s=>{row=JSON.parse(s);},fetchImpl:async()=>new Response('true',{status:200})}),0);
  assert.equal(row.sent,1);
  assert.equal(row.recovery.manualReview,1);
  assert.ok(fs.existsSync(bad));
});

test('일반 조각만 있어도 저장 잠금이 풀린 뒤 전송을 시작한다',async t=>{
  const {spoolDir,put,recover}=fixture(t);
  put();
  await recover();
  const lock=path.join(spoolDir,'.storage.lock');
  fs.writeFileSync(lock,String(process.pid));
  setTimeout(()=>fs.unlinkSync(lock),450);
  const result=await recoverBeforeDrain(spoolDir);
  assert.equal(result.incomplete,0);
  assert.equal(fs.existsSync(lock),false);
});
