import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {merge,summary} from '../tools/solio-mail-history.mjs';
import {run} from '../tools/solio-scheduled-mail.mjs';
import {canonical} from '../tools/solio-mail-relay.mjs';
import {accept,profile,put} from '../tools/solio-mail-state.mjs';
import progress from '../desktop/src/office-mail-progress.cjs';
import outbox from '../desktop/src/office-mail-outbox.cjs';
const mail='f'.repeat(64),secret='2'.repeat(64);
const at=Date.parse('2026-12-16T09:00:00+09:00'),day=86400000;
const task=(id='ace0123456789',done=false,kind='직접 처리')=>({date:new Date(at-8*day).toISOString(),
  kind,source:{sourceId:id,provider:'gmail'},done,due:'2026-12-17',subject:'PRIVATE_TEST'});
function fixture(t){
  const dir=mkdtempSync(path.join(tmpdir(),'mail-history-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  put(path.join(dir,'device.json'),{secret,mail});
  let old;
  const submit=(time,work,classifications=[],on=true)=>{
    const raw=outbox.packet(secret,mail,{work,classifications,on},time,old);
    const wire=canonical(raw);
    assert.doesNotMatch(wire,/private_test|ace0123456789|직접 처리|답장 필요|example/i);
    accept(dir,JSON.parse(wire),time);
    old=raw;
    return profile(dir,mail,time);
  };
  return {dir,submit};
}
test('8일 전 마감 업무와 7일 초과 오프라인 상태를 보존한다. 완료 및 다시 열기만 상태를 바꾼다',t=>{
  const {dir,submit}=fixture(t);
  const msg=task(),p=submit(at,[msg]);
  const a=merge(p,null,[],[],at);
  assert.deepEqual([a.counts.carriedDirect,a.counts.due,a.counts.added],[1,1,0]);
  const b=merge(profile(dir,mail,at+8*day),a.history,[],[],at+8*day);
  assert.equal(b.counts.overdue,1);
  const c=merge(submit(at+9*day,[task(undefined,true)]),b.history,[task('abba')],[],at+9*day);
  assert.deepEqual([c.counts.open,c.counts.added,c.counts.completed],[1,1,1]);
  const d=merge(submit(at+10*day,[msg]),c.history,[],[],at+10*day);
  assert.equal(d.counts.reopened,1);
  assert.equal(d.counts.open,2);
  assert.doesNotMatch(JSON.stringify(d.history),/ace0123456789|PRIVATE_TEST|직접 처리/);
  assert.doesNotMatch(summary(d.counts),/ace0123456789|PRIVATE_TEST|직접 처리에/);
  const e=merge(submit(at+11*day,[],[],false),d.history,[],[],at+11*day);
  assert.equal(e.counts.open,0);
  assert.equal(e.counts.since,0);
});
test('correction or restoration replaces exactly one source. A new message survives',t=>{
  const {submit}=fixture(t);
  const m=task(),rule=value=>[{provider:'gmail',key:progress.reference(m),value}];
  const first=merge(submit(at,[m]),null,[m],[],at);
  const second=merge(submit(at+day,[],rule('note')),first.history,[task('b')],[],at+day);
  assert.deepEqual([second.counts.open,second.counts.reclassified,second.counts.completed,second.counts.added],[1,1,0,1]);
  const third=merge(submit(at+2*day,[m],rule('auto')),second.history,[m],[],at+2*day);
  assert.equal(third.counts.reclassified,1);assert.equal(third.counts.added,0);assert.equal(third.counts.open,2);
});
test('확인된 접수 뒤에만 기준 갱신. 불명인 전송은 재시도하지 않는다',async()=>{
  let slot={key:'2026-12-15 17',state:'sent',history:{at:at-day}};
  const totals={read:0,threads:0,urgent:0,reply:0,direct:0,choice:0,waiting:0,pending:0,history:{at}};
  const opts={cfg:{id:'1',bot:'1:dummy'},off:()=>false,now:()=>at,read:()=>slot,write:x=>slot=x,
    collect:async(_cfg,_at,{previous})=>{assert.equal(previous.at,at-day);return totals;}};
  assert.equal(await run({...opts,fetch:async()=>Response.json({ok:false},{status:429})}),'RETRY');
  assert.equal(slot.history.at,at-day);
  const prior=slot;
  await assert.rejects(run({...opts,fetch:async()=>{throw Error('unknown');}}));
  assert.equal(slot.history.at,at-day);
  assert.equal(await run(opts),'UNKNOWN');
  slot=prior;
  assert.equal(await run({...opts,fetch:async()=>Response.json({ok:true,result:{chat:{id:1,type:'private'}}})}),'SENT');
  assert.equal(slot.history.at,at);
});
test('v2 rejects altered metadata at both boundaries and old signed generations',t=>{
  const {dir}=fixture(t);
  const first=outbox.packet(secret,mail,{on:true,work:[task()]},at);
  const bad=structuredClone(first);
  bad.jobs[0][3]='subject';
  assert.throws(()=>canonical(bad));
  assert.throws(()=>accept(dir,bad,at));
  bad.jobs[0][3]='2027-01-01';
  assert.throws(()=>accept(dir,bad,at));
  accept(dir,first,at);
  const clear=outbox.packet(secret,mail,null,at,first);
  const relink=outbox.packet(secret,mail,{on:true,work:[]},at,clear);
  assert.notEqual(first.epoch,relink.epoch);
  accept(dir,relink,at);
  assert.throws(()=>accept(dir,first,at));
});
test('7일 뒤에도 원문별 교정과 완료를 기억하며 PC 연결을 끄면 이월하지 않는다',t=>{
  const {dir,submit}=fixture(t);
  const m=task(),key=progress.reference(m);
  submit(at,[task('b',true)],[{provider:'gmail',key,value:'note'}]);
  const p=profile(dir,mail,at+9*day);
  assert.equal(p.correction(key),3);
  assert.equal(p.completed(task('b')),true);
  assert.equal(p.at,0);
  const off=submit(at+10*day,[],[],false);
  const a=merge(off,null,[m],[],at+10*day);
  assert.equal(merge(off,a.history,[],[],at+11*day).counts.open,0);
});
test('이전 완료를 복원만 하면 중복 완료로 세지 않고 다시 열기를 구분한다',t=>{
  const {submit}=fixture(t);
  const m=task(undefined,true);
  const rule=value=>[{provider:'gmail',key:progress.reference(m),value}];
  const a=merge(submit(at,[m]),null,[],[],at);
  const b=merge(submit(at+day,[],rule('note')),a.history,[],[],at+day);
  const p=submit(at+2*day,[m],rule('auto'));
  const c=merge(p,b.history,[],[],at+2*day);
  assert.equal(c.counts.completed,0);
  assert.equal(c.counts.open,0);
  const open=merge(submit(at+3*day,[task()],rule('auto')),b.history,[],[],at+3*day);
  assert.equal(open.counts.reopened,1);
});
test('후속 연락이 끝나면 오래된 PC 정보만으로 되살리지 않는다',t=>{
  const {submit}=fixture(t);
  const m=task('d1',false,'후속 연락'),p=submit(at,[m]);
  const a=merge(p,null,[m],[],at);
  const b=merge(p,a.history,[],[{row:m.source,kind:m.kind}],at+day);
  assert.equal(b.counts.open,0);
  const c=merge(p,b.history,[],[],at+2*day);
  assert.equal(c.counts.open,0);
});
