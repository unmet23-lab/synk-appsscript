import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {Store} from './store.mjs';

const KIND='socialInbox';
function fixture(t){const directory=mkdtempSync(join(tmpdir(),'synk-store-view-')),store=new Store(directory);t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});return {directory,store};}
const same=(store,kind=KIND)=>assert.deepEqual(store.view(kind),store.all(kind));

test('메모리 보기는 넣기 · 고치기 · 지우기 · 다시 넣기 뒤에도 all과 같은 줄을 같은 차례로 준다',t=>{
  const {store}=fixture(t);assert.deepEqual(store.view(KIND),[]);
  for(const id of ['a','b','c','d'])store.put(KIND,id,{id,n:1,nested:{list:[1]}});same(store);
  store.put(KIND,'b',{id:'b',n:2});same(store);store.remove(KIND,'a');same(store);store.put(KIND,'a',{id:'a',n:3});same(store);
  assert.deepEqual(store.view(KIND).map(row=>row.id),['b','c','d','a']);
  store.remove(KIND,'d');store.put(KIND,'e',{id:'e'});same(store);
  assert.equal(store.removeWhere(KIND,"json_extract(body,'$.n')=?",3),1);same(store);
  store.put('socialReplyAttempts','x',{id:'x'});same(store,'socialReplyAttempts');same(store);
});

test('메모리 보기의 줄은 다시 읽지 않고, 받은 쪽이나 넣은 쪽이 고쳐도 바뀌지 않는다',t=>{
  const {store}=fixture(t),body={id:'a',nested:{list:[1]}};store.view(KIND);store.put(KIND,'a',body);body.nested.list.push(2);
  const [row]=store.view(KIND);assert.deepEqual(row,{id:'a',nested:{list:[1]}});assert.equal(store.view(KIND)[0],row);
  assert.throws(()=>{row.id='b';},TypeError);assert.throws(()=>{row.nested.list.push(9);},TypeError);
  const rows=store.view(KIND);rows.length=0;assert.equal(store.view(KIND).length,1);
  store.put(KIND,'a',{...row,id:'a',extra:true});assert.equal(store.view(KIND)[0].extra,true);assert.equal(row.extra,undefined);
});

test('되돌린 거래의 변경은 메모리 보기에 남지 않는다',t=>{
  const {store}=fixture(t);store.put(KIND,'a',{id:'a',n:1});store.view(KIND);
  const undo=work=>assert.throws(()=>store.transaction(()=>{work();throw new Error('되돌림');}),/되돌림/);
  undo(()=>{store.put(KIND,'a',{id:'a',n:2});store.put(KIND,'b',{id:'b'});assert.equal(store.view(KIND).length,2);});
  assert.deepEqual(store.view(KIND),[{id:'a',n:1}]);
  undo(()=>{store.remove(KIND,'a');assert.deepEqual(store.view(KIND),[]);});same(store);assert.equal(store.view(KIND).length,1);
  undo(()=>{store.removeWhere(KIND,'1=1');assert.deepEqual(store.view(KIND),[]);});same(store);assert.equal(store.view(KIND).length,1);
  store.transaction(()=>{store.put(KIND,'c',{id:'c'});});same(store);assert.equal(store.view(KIND).length,2);
});

test('거래 안에서 처음 읽은 메모리 보기도 되돌리면 버린다',t=>{
  const {store}=fixture(t);store.put(KIND,'a',{id:'a'});
  assert.throws(()=>store.transaction(()=>{store.put(KIND,'b',{id:'b'});assert.equal(store.view(KIND).length,2);throw new Error('되돌림');}),/되돌림/);
  same(store);assert.equal(store.view(KIND).length,1);
});

test('다른 연결이 DB를 바꾸면 메모리 보기를 새로 읽는다',t=>{
  const {directory,store}=fixture(t);store.put(KIND,'a',{id:'a',n:1});store.view(KIND);
  const other=new DatabaseSync(join(directory,'company.sqlite'));
  try{other.prepare("UPDATE documents SET body=json_set(body,'$.n',7) WHERE kind=? AND id='a'").run(KIND);}finally{other.close();}
  assert.equal(store.view(KIND)[0].n,7);same(store);
});

test('등록하지 않은 종류는 메모리에 들지 않는다',t=>{const {store}=fixture(t);assert.throws(()=>store.view('runs'),/종류가 아니에요/);});
