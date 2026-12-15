import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {urgent,uncertain} from '../tools/solio-mail-urgent.mjs';
const account='1'.repeat(64),base=Date.parse('2026-12-15T23:59:58+09:00');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'urgent-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const state={clock:base,rows:[],sent:[],dir};
  state.run=(extra={})=>urgent({dir,account,now:()=>state.clock,off:()=>false,
    collect:async since=>{state.since=since;return state.rows;},
    send:async text=>{state.sent.push(text);return true;},...extra});
  state.add=(digit,at=state.clock)=>state.rows.push({key:String(digit).repeat(64),at});
  return state;
}
test('no backfill, ten minute overlap, restart at midnight, duplicate thread keys, clock rollback',async t=>{
  const s=fixture(t);
  s.add(1,base-1);
  assert.equal(await s.run(),'OK');s.clock+=300000;
  s.add(2);s.add(2);s.add(3);
  assert.equal(await s.run(),'SENT');assert.equal(s.since,base);
  assert.deepEqual(s.sent,['솔리오 메일 비서\n새로 온 긴급 메일 2건']);
  s.clock+=300000;s.add(4,base+500);
  assert.equal(await s.run(),'SENT');
  assert.equal(await s.run(),'OK');s.clock-=2000;
  assert.equal(await s.run(),'RETRY');s.clock+=86400000*3;
  assert.equal(await s.run(),'OK');assert.equal(s.since,s.clock-86400000);
  assert.equal(s.sent.length,2);assert.equal(uncertain(s.dir,account,s.clock),false);
});
test('pause and incomplete read do not move the cursor, definite failures retry, unknown receipt is never resent',async t=>{
  const s=fixture(t);
  await s.run();s.clock+=5*60000;s.add(2);
  await assert.rejects(s.run({collect:async()=>{throw Error('partial');}}));
  let n=0;
  assert.equal(await s.run({off:()=>++n>2}),'OFF');
  assert.equal(await s.run({send:async()=>false}),'RETRY');
  assert.equal(await s.run({send:async()=>{throw Error('lost reply');}}),'UNKNOWN');
  assert.equal(uncertain(s.dir,account,s.clock),true);assert.equal(await s.run(),'OK');
  s.clock+=300000;s.add(4);assert.equal(await s.run(),'SENT');
  assert.deepEqual(s.sent,['솔리오 메일 비서\n새로 온 긴급 메일 1건']);
  assert.equal(uncertain(s.dir,account,s.clock+86400000),false);
  await assert.rejects(s.run({account:'2'.repeat(64)}));
  fs.writeFileSync(path.join(s.dir,'urgent.json'),'{');
  await assert.rejects(s.run());assert.equal(uncertain(s.dir,account),true);
});
