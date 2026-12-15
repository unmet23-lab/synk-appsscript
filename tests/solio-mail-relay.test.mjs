import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import outbox from '../desktop/src/office-mail-outbox.cjs';
import {canonical,relay} from '../tools/solio-mail-relay.mjs';
import {accept,lookup,put} from '../tools/solio-mail-state.mjs';

test('relay accepts only the signed field shape, including for nested entries',()=>{
  const p=outbox.packet('1'.repeat(64),'2'.repeat(64),null,50);
  assert.deepEqual(JSON.parse(canonical(p)),p);
  for(const extras of [{address:'example'},{done:['opaque']},{high:[[p.tag]]},{at:'1'},{seq:0},{signature:null}]){
    assert.throws(()=>canonical({...p,...extras}));
  }
});
test('lost ack retries as known, unchanged stays local, reopening sends empty completion set',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const secret='a'.repeat(64),mail='b'.repeat(64),at=Date.now();
  const file=path.join(dir,'out'),receipt=path.join(dir,'receipt');
  put(path.join(dir,'device.json'),{mail,secret});
  const task={kind:'직접 처리',done:true,date:new Date(at).toISOString(),source:{provider:'gmail',sourceId:'abc12'}};
  const state={on:true,work:[task]};
  const first=outbox.packet(secret,mail,state,at);
  put(file,first);
  const received=[];
  const send=async data=>{
    const code=accept(dir,JSON.parse(data),at);received.push(code);
    if(received.length===1)throw Error('offline');
    return code;
  };
  await assert.rejects(relay(file,receipt,send),/offline/);
  assert.equal(fs.existsSync(receipt),false);
  assert.equal(await relay(file,receipt,send),'SYNCED');
  assert.equal(await relay(file,receipt,send),'CURRENT');
  assert.equal(lookup(dir,mail,at).completed(task),true);
  task.done=false;
  put(file,outbox.packet(secret,mail,state,at,first));
  assert.equal(await relay(file,receipt,send),'SYNCED');
  assert.equal(lookup(dir,mail,at).completed(task),false);
  assert.deepEqual(received,['UPDATED','KNOWN','UPDATED']);
  put(file,first);
  await assert.rejects(relay(file,receipt,send));
  assert.equal(lookup(dir,mail,at).completed(task),false);
});
