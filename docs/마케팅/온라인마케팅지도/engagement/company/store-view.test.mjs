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

test('등록하지 않은 종류는 메모리에 들지 않는다',t=>{const {store}=fixture(t);assert.throws(()=>store.view('posts'),/종류가 아니에요/);});

test('되돌린 거래가 넣고 고친 줄만 되돌리고 나머지 줄은 다시 읽지 않는다',t=>{
  const {store}=fixture(t);for(const id of ['a','b','c'])store.put(KIND,id,{id,n:1});const [a,b]=store.view(KIND);
  const undo=work=>assert.throws(()=>store.transaction(()=>{work();throw new Error('되돌림');}),/되돌림/);
  undo(()=>{store.put(KIND,'b',{id:'b',n:2});store.put(KIND,'b',{id:'b',n:3});store.put(KIND,'d',{id:'d',n:1});store.put(KIND,'d',{id:'d',n:2});assert.equal(store.view(KIND).length,4);});
  same(store);assert.equal(store.viewOne(KIND,'a'),a,'건드리지 않은 줄은 같은 객체다');assert.equal(store.viewOne(KIND,'b'),b);assert.deepEqual(store.view(KIND).map(row=>row.id),['a','b','c']);
  undo(()=>{store.put(KIND,'c',{id:'c',n:9});store.remove(KIND,'a');store.put(KIND,'a',{id:'a',n:5});});same(store);assert.deepEqual(store.view(KIND).map(row=>row.id),['a','b','c']);
  undo(()=>{store.put(KIND,'a',{id:'a',n:7});store.remove(KIND,'없음');});same(store);
});

test('조건으로 지우면 그 줄만 메모리에서 빠지고 나머지는 다시 읽지 않는다',t=>{
  const {store}=fixture(t);for(let n=0;n<6;n++)store.put(KIND,'r'+n,{id:'r'+n,n});const kept=store.viewOne(KIND,'r5');
  assert.equal(store.removeWhere(KIND,"json_extract(body,'$.n')<?",3),3);same(store);assert.equal(store.viewOne(KIND,'r5'),kept);assert.equal(store.removeWhere(KIND,"json_extract(body,'$.n')<?",3),0);
});

test('수집 기록은 고르는 데 쓰는 네 칸만 들고, latestIn은 온전한 최신 줄을 준다',t=>{
  const {store}=fixture(t),at=n=>new Date(Date.UTC(2026,11,1,0,n)).toISOString(),run=(id,channelId,n,status='success')=>({id,channelId,startedAt:at(n),status,message:'긴 글',coverage:{limitations:['가']}});
  for(const row of [run('r3','a',3),run('r1','a',1),run('r9','숨김',9),run('r2','b',2,'running')])store.put('runs',row.id,row);
  store.put('runs','시각 없음',{id:'시각 없음',channelId:'a',status:'queued'});
  assert.deepEqual(store.view('runs')[0],{id:'r3',channelId:'a',startedAt:at(3),status:'success'});assert.throws(()=>{store.view('runs')[0].status='x';},TypeError);
  assert.deepEqual(store.latestIn('runs','channelId',new Set(['a','b']),'startedAt',3),[run('r3','a',3),run('r2','b',2,'running'),run('r1','a',1)]);
  assert.deepEqual(store.latestIn('runs','channelId',['a','b'],'startedAt',9).map(row=>row.id),['r3','r2','r1','시각 없음']);
  store.put('runs','r1',run('r1','a',8));store.remove('runs','r3');assert.deepEqual(store.latestIn('runs','channelId',['a'],'startedAt',1),[run('r1','a',8)]);
  assert.deepEqual(store.latestIn('runs','channelId',[],'startedAt',5),[]);
  assert.deepEqual(store.latestIn('runs','status',['running'],'startedAt',5).map(row=>row.id),['r2']);
});

test('latestIn은 저장한 열쇠의 줄을 주고, 숫자 시각과 빈 시각은 글자 시각보다 뒤에 둔다',t=>{
  const {store}=fixture(t);store.put('runs','ra',{id:'rb',channelId:'A',startedAt:'2026-12-01'});store.put('runs','rb',{id:'rb',channelId:'B',startedAt:'2026-12-02'});
  assert.equal(store.latestIn('runs','channelId',['A'],'startedAt',1)[0].startedAt,'2026-12-01');
  for(const [id,startedAt] of [['없음',undefined],['영',0],['오',5],['하나','2026-12-01'],['글자','2026-12-01'],['빈칸',null]])store.put('runs',id,{id,channelId:'C',startedAt});
  const sql=store.db.prepare("SELECT id FROM documents WHERE kind='runs' AND json_extract(body,'$.channelId')='C' ORDER BY json_extract(body,'$.startedAt') DESC").all().map(row=>row.id);
  assert.deepEqual(store.latestIn('runs','channelId',['C'],'startedAt',9).map(row=>row.id),sql);assert.deepEqual(sql,['글자','하나','오','영','빈칸','없음']);
});

test('latestIn은 고른 뒤 다른 연결이 바꾼 줄을 옛 조건으로 주지 않는다',t=>{
  const {directory,store}=fixture(t),other=new DatabaseSync(join(directory,'company.sqlite'));
  for(const n of [1,2,3])store.put('runs','r'+n,{id:'r'+n,channelId:'A',startedAt:'2026-12-0'+n});
  const between=sql=>{let done=false;store.get=(kind,id)=>{if(!done){done=true;other.exec(sql);}return Store.prototype.get.call(store,kind,id);};};
  between("UPDATE documents SET body=json_set(body,'$.channelId','B') WHERE kind='runs' AND id='r3'");
  assert.deepEqual(store.latestIn('runs','channelId',['A'],'startedAt',2).map(row=>row.id),['r2','r1']);
  between("DELETE FROM documents WHERE kind='runs' AND id='r2'");
  assert.deepEqual(store.latestIn('runs','channelId',['A'],'startedAt',2).map(row=>row.id),['r1']);
  other.close();
});

test('latestIn은 고를 때마다 다른 연결이 지워도 남은 줄에서 개수를 채운다',t=>{
  const {directory,store}=fixture(t),other=new DatabaseSync(join(directory,'company.sqlite'));
  for(const n of [1,2,3,4,5])store.put('runs','r'+n,{id:'r'+n,channelId:'A',startedAt:'2026-12-0'+n});
  const gone=['r1','r2','r5'];let reads=0;
  store.get=(kind,id)=>{if(reads++%2===0&&gone.length)other.exec(`DELETE FROM documents WHERE kind='runs' AND id='${gone.shift()}'`);return Store.prototype.get.call(store,kind,id);};
  const left=store.latestIn('runs','channelId',['A'],'startedAt',2).map(row=>row.id);
  assert.deepEqual(left,store.db.prepare("SELECT id FROM documents WHERE kind='runs' ORDER BY json_extract(body,'$.startedAt') DESC LIMIT 2").all().map(row=>row.id));assert.equal(left.length,2);
  other.close();
});

test('viewKeys는 본문의 id가 아니라 저장한 열쇠를 준다',t=>{
  const {store}=fixture(t);store.put('runs','ra',{id:'rb',status:'queued'});store.put('runs','rb',{id:'rb',status:'success'});
  assert.deepEqual(store.viewKeys('runs',row=>row.status==='queued'),['ra']);
});

test('removeViewed는 고른 줄 가운데 조건에도 맞는 줄만 지운다',t=>{
  const {store}=fixture(t);for(let n=0;n<5;n++)store.put(KIND,'r'+n,{id:'r'+n,n});const kept=store.viewOne(KIND,'r0');
  assert.equal(store.removeViewed(KIND,row=>row.n>=2,"json_extract(body,'$.n')<?",4),2);assert.deepEqual(store.view(KIND).map(row=>row.id),['r0','r1','r4']);same(store);
  assert.equal(store.viewOne(KIND,'r0'),kept);assert.equal(store.removeViewed(KIND,()=>false,'1=1'),0);assert.equal(store.view(KIND).length,3);
});

test('under는 앞 번호가 같은 줄만 id 순으로 읽는다',t=>{
  const {store}=fixture(t);for(const id of ['가:2','가:1','가나:1','가','나:1','가;x'])store.put('hypeObservations',id,{id});store.put('posts','가:3',{id:'가:3'});
  assert.deepEqual(store.under('hypeObservations','가').map(row=>row.id),['가:1','가:2']);assert.deepEqual(store.under('hypeObservations','없음'),[]);
});

test('sweepWhere는 정한 줄 수만큼 훑으며 조건에 맞는 줄만 지우고 끝까지 가면 null을 준다',t=>{
  const {store}=fixture(t);for(let n=0;n<7;n++)store.put('hypeObservations','h'+n,{id:'h'+n,old:n%2===0});store.put('posts','h0',{id:'h0',old:true});
  const steps=[];for(let after='';after!==null;){const step=store.sweepWhere('hypeObservations',after,3,"json_extract(body,'$.old')=?",1);steps.push([step.removed,step.after]);after=step.after;}
  assert.deepEqual(steps,[[2,'h2'],[1,'h5'],[1,null]]);assert.deepEqual(store.all('hypeObservations').map(row=>row.id),['h1','h3','h5']);assert.equal(store.count('posts'),1);
  assert.deepEqual(store.sweepWhere('없는종류','',3,'1=1'),{removed:0,after:null});
  const version=store.dataVersion();assert.equal(store.removeWhere('hypeObservations',"json_extract(body,'$.old')=?",1),0);assert.equal(store.dataVersion(),version,'지운 줄이 없으면 자료가 바뀐 것으로 세지 않는다');
});

test('게시 링크 확인은 지난 결과 이력을 뺀 줄만 들고, 이력은 get과 all에 그대로 남는다',t=>{
  const {store}=fixture(t),LINK='publicationLinkChecks',row=(id,n)=>({id,status:'reachable',revision:n,history:Array.from({length:n},(_,i)=>({revision:i+1}))}),slim=({history,...rest})=>rest;
  store.put(LINK,'a',row('a',2));assert.deepEqual(store.view(LINK),[slim(row('a',2))]);
  store.put(LINK,'a',row('a',3));store.put(LINK,'b',row('b',1));assert.deepEqual(store.view(LINK),[slim(row('a',3)),slim(row('b',1))]);
  assert.equal(store.get(LINK,'a').history.length,3);assert.deepEqual(store.all(LINK),[row('a',3),row('b',1)]);
  assert.throws(()=>store.transaction(()=>{store.put(LINK,'a',row('a',4));assert.equal(store.viewOne(LINK,'a').revision,4);throw new Error('되돌림');}),/되돌림/);
  assert.equal(store.viewOne(LINK,'a').revision,3);assert.equal('history' in store.viewOne(LINK,'a'),false);
});

test('viewOne은 view의 한 줄이고, 없는 줄은 null이다',t=>{
  const {store}=fixture(t);store.put(KIND,'a',{id:'a'});assert.equal(store.viewOne(KIND,'a'),store.view(KIND)[0]);
  assert.equal(store.viewOne(KIND,'없음'),null);assert.equal(store.viewOne(KIND,null),null);store.remove(KIND,'a');assert.equal(store.viewOne(KIND,'a'),null);
  assert.throws(()=>store.viewOne('posts','a'),/종류가 아니에요/);
});

test('viewMany는 한 시점의 줄들을 준다. 읽는 사이 다른 연결이 고쳐도 앞뒤가 섞이지 않는다',t=>{
  const {directory,store}=fixture(t);for(const id of ['a','b','c'])store.put(KIND,id,{id,n:1});
  const other=new DatabaseSync(join(directory,'company.sqlite'));
  const ids=function*(){yield 'a';other.exec(`UPDATE documents SET body=json_set(body,'$.n',2) WHERE kind='${KIND}'`);yield 'b';yield 'b';yield '없음';yield null;};
  const found=store.viewMany(KIND,ids());other.close();assert.deepEqual([...found.keys()],['a','b']);assert.deepEqual([...found.values()].map(row=>row.n),[1,1]);
  assert.deepEqual([...store.viewMany(KIND,['a','b']).values()].map(row=>row.n),[2,2]);
  assert.throws(()=>store.viewMany('posts',['a']),/종류가 아니에요/);
});
