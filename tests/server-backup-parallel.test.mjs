import test from 'node:test';
import assert from 'node:assert/strict';
import {healthOf} from '../tools/server-backup/read-status.cjs';
import probes from '../tools/server-backup/probe.cjs';
import engine from '../tools/lib/원격고속엔진.cjs';

import {targets} from '../tools/bench-server-probe.mjs';
test('probe keeps order, timeout, identity and per-node failure without retry',()=>{
  const jobs=targets(5);
  const a={id:'first',ok:true,stdout:'a',exitCode:0},b={...a,id:'second',stdout:'b'};
  const run=results=>probes.probe(jobs,{isAvailable:()=>true,probeSlots(opts){
    assert.equal(opts.timeoutMs,90000);assert.equal(opts.maxOutputBytes,8<<20);
    return {results};
  }});
  assert.deepEqual(run([a,b]),['a','b']);
  assert.deepEqual(run([b,a]),[null,null]);
  assert.deepEqual(run([{...a,timedOut:true},b]),[null,'b']);
  assert.deepEqual(run([]),[null,null]);
  assert.deepEqual(run([a]),['a',null]);
  assert.deepEqual(run([b]),[null,'b']);
  assert.deepEqual(run([a,a]),[null,null]);
  assert.deepEqual(probes.probe(jobs,null),['first','second']);
  const unavailable=()=>{throw Error('unavailable');};
  assert.deepEqual(probes.probe(jobs,{isAvailable:unavailable}),['first','second']);
  const batches=[];
  const results=probes.probe([...jobs,{...jobs[0],id:'third'}],{
    isAvailable:()=>true,probeSlots(opts){
      batches.push(opts.targets.length);
      if(batches.length===1)throw Error('failed after dispatch');
      return {results:[{...b,id:'third'}]};
    }
  });
  assert.deepEqual(batches,[2,1]);
  assert.deepEqual(results,[null,null,'b']);
});

test('a slow peer does not expire the first heartbeat',t=>{
  const now=Date.UTC(2026,11,21);
  let clock=now-11000;
  t.mock.method(Date,'now',()=>clock);
  const jobs=targets(5);
  const read=()=>probes.probeTimed(jobs,{isAvailable:()=>true,probeSlots:()=>{
    clock=now;
    return {elapsedMs:11000,results:jobs.map(({id},i)=>({id,ok:true,stdout:'ok',exitCode:0,elapsedMs:i?11000:1000}))};
  }});
  const rows=read();
  const timer={ActiveState:'active',UnitFileState:'enabled'};
  const node={role:'company'};
  const value={timer,watchTimer:timer,current:{status:'success',completedAt:new Date(now-60000).toISOString(),
    receipt:{remoteVerifiedAt:true}},heartbeat:{event:'SYNK_SERVER_BACKUP_HEALTHY',role:node.role,
    checkedAt:new Date(now-7205000).toISOString()}};
  assert.equal(healthOf(node,value,rows[0].finishedAt),'healthy');
  assert.equal(healthOf(node,value,rows[1].finishedAt),'failed');
  clock=now-1000;
  assert.equal(healthOf(node,value,read()[0].finishedAt),'failed');
});

test('scheduler overruns are bounded by local time and a last unpaired target keeps its own clock',t=>{
  const start=Date.UTC(2026,11,21);
  let clock=start;
  t.mock.method(Date,'now',()=>clock);
  const jobs=targets(5);
  const check=(local,reported)=>{
    clock=start;
    return probes.probeTimed([...jobs,{...jobs[0],id:'third'}],{
      isAvailable:()=>true,probeSlots({targets}){
        clock+=targets.length===2?local:1010;
        return {elapsedMs:targets.length===2?reported:1010,results:targets.map(({id},i)=>({
          id,ok:true,stdout:'ok',exitCode:0,elapsedMs:i?reported:1000
        }))};
      }
    }).map(r=>r.finishedAt-start);
  };
  assert.deepEqual(check(95001,95001),[1001,95001,96011]);
  assert.deepEqual(check(90000,90001),[1000,90000,91010]);
  assert.deepEqual(check(500,90001),[500,500,1510]);
  assert.deepEqual(check(12000,NaN),[12000,12000,13010]);
});

test('Go probe executes local mock commands, keeping the successful peer', {skip:!engine.isAvailable()},t=>{
  const dispatch=t.mock.method(engine,'probeSlots');
  const jobs=targets(50);
  jobs[1].args=['-e','process.exit(1)'];
  assert.deepEqual(probes.probe(jobs),['first',null]);
  assert.equal(dispatch.mock.callCount(),1);
});
