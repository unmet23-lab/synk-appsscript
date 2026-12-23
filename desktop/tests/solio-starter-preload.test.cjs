'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {EventEmitter}=require('node:events');

test('desktop IPC passes help and care through the shipping bridge and never allows routing or account overrides',async()=>{
  let starter;
  const calls=[];
  const electron={
    contextBridge:{exposeInMainWorld(name,value){if(name==='synkDesktop')starter=value.solioStarter}},
    ipcRenderer:Object.assign(new EventEmitter(),{async invoke(name,value){
      if(name==='synk:auth-key')return;
      calls.push([name,structuredClone(value)]);return {ok:true};
    }})
  };
  vm.runInNewContext(readFileSync(require.resolve('../src/preload.cjs'),'utf8'),{
    require(name){assert.equal(name,'electron');return electron}
  });
  const context={stamp:'f'.repeat(64),version:1},orderRef='a'.repeat(64);
  const extra={token:'ignored',account:'ignored',endpoint:'ignored',amount:1,confirm:true};
  const help={...context,action:'help',question:'환불 신청'};
  const care={...context,action:'care',orderRef};
  const consult={...context,action:'consult'};
  assert((await starter.run({...help,...extra})).ok);
  assert((await starter.run({...care,...extra})).ok);
  assert((await starter.run({...consult,...extra,url:'https://example.net'})).ok);
  for(const v of [{...help,question:42},{...help,question:'q'.repeat(401)},{...care,orderRef:'invalid'},{...care,version:-1}])
    assert.equal((await starter.run(v)).code,'VALUE');
  const answer={...context,action:'feedback',orderRef,consent:true,reason:'error',rating:2,day:7,used:true};
  for(const bad of [{day:1},{used:'yes'},{reason:'unknown'},{rating:0},{rating:'5'},{consent:false},{orderRef:'stale'}])
    assert.equal((await starter.run({...answer,...bad})).code,'VALUE');
  assert((await starter.run({...answer,...extra})).ok);
  assert.deepEqual(calls.pop(),['synk:solio-starter-run',answer]);
  assert.deepEqual(calls,[['synk:solio-starter-run',help],['synk:solio-starter-run',care],['synk:solio-starter-run',consult]]);
});
