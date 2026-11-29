'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');
const {Worker} = require('node:worker_threads');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {openVault} = require('../src/estimate-store.cjs');
const {createEstimateService} = require('../src/estimate-service.cjs');

const safe = {
  isEncryptionAvailable: () => true,
  encryptString: value => Buffer.from(value),
  decryptString: value => value.toString(),
};
const open = root => openVault({root,owner:'synthetic-member',safe,now:()=>111});
const mailbox = {subject:'synthetic-inbox',label:'fixture@example.test',credential:{}};
function mail(id,at,text,fields={}) {
  return {id,evidenceId:id,at,text,threadId:'topic',subject:'영상 견적',
    originalRef:{folder:'INBOX',uidvalidity:1,uid:at},...fields};
}
function comparable(vault) {
  const data=vault.snapshot({});
  // Approval tokens and original-choice MACs belong to their own vault.
  return data.threads.map(({evidenceId,originalChoices,...thread})=>({
    ...thread,hasEvidence:Boolean(evidenceId),choices:originalChoices?.map(choice=>choice.label),
  }));
}

test('SQLite 쓰기 잠금을 기다리다 로그아웃하면 이미 받은 스캔 페이지와 커서를 저장하지 않는다',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-revoked-writer-'));
  const reader=open(root);
  const id=reader.register({...mailbox,provider:'naver'});
  const dbPath=path.join(root,fs.readdirSync(root)[0],'work.sqlite');
  const flags=new Int32Array(new SharedArrayBuffer(8));
  Atomics.store(flags,0,1);
  const scan=Promise.withResolvers(),done=Promise.withResolvers();
  const service=createEstimateService({
    root,owner:'synthetic-member',safe,isCurrent:()=>Atomics.load(flags,0)===1,readConfig:async()=>({}),
    naver:{scanNaver:job=>{scan.resolve(job);return done.promise;}},
    makeVault(options){
      const store=openVault(options);
      return {...store,commitPages(box,pages){
        // The service has already checked the login. The other writer still owns the SQLite lock.
        Atomics.store(flags,1,1);Atomics.notify(flags,1);
        return store.commitPages(box,pages);
      }};
    },
  });
  let writer;
  t.after(async()=>{
    done.resolve();service.close();reader.close();
    if(writer)await writer.terminate();
    fs.rmSync(root,{recursive:true,force:true});
  });
  await service.opened();
  const job=await scan.promise;
  writer=new Worker(`
    const {workerData,parentPort}=require('node:worker_threads');
    const {DatabaseSync}=require('node:sqlite');
    const {dbPath,flags}=workerData, db=new DatabaseSync(dbPath);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    Atomics.wait(flags,1,0,5000);
    Atomics.store(flags,0,0);
    db.exec('ROLLBACK');
    db.close();
  `,{eval:true,workerData:{dbPath,flags}});
  const exited=once(writer,'exit');
  await once(writer,'message');
  const cursorBefore=reader.boxById(id).cursor;
  await assert.rejects(job.commitPages([{messages:[mail('stale',1,'영상 3편 견적 부탁드립니다.')],
    cursor:{page:1},complete:true}]),{code:'AUTH_CHANGED'});
  await exited;
  assert.equal(reader.snapshot({}).threadCount,0);
  assert.deepEqual(reader.boxById(id).cursor,cursorBefore);
});

test('판정 중 로그아웃하면 최종 COMMIT 전에 메일과 커서를 함께 되돌린다',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-revoked-commit-'));
  let live=true;
  const vault=openVault({root,owner:'synthetic-member',safe,checkWrite(){
    if(!live)throw Object.assign(Error('로그인이 바뀌었습니다.'),{code:'AUTH_CHANGED'});
  }});
  t.after(()=>{vault.close();fs.rmSync(root,{recursive:true,force:true});});
  const box=vault.register({...mailbox,provider:'naver'});
  const cursor={toJSON(){live=false;return {page:1};}};
  assert.throws(()=>vault.commit(box,{messages:[mail('revoked',1,'영상 3편 견적 부탁드립니다.')],cursor,complete:true}),{code:'AUTH_CHANGED'});
  assert.equal(vault.snapshot({}).threadCount,0);
  assert.equal(vault.boxById(box).cursor,undefined);
});

for(const legacy of [false,true]) {
  test((legacy?'옛 금고 마이그레이션':'첫 금고 생성')+'의 커밋 권한이 없어지면 스키마와 열쇠도 되돌린다',async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-revoked-schema-'));
    const owner='synthetic-member', dir=path.join(root,createHash('sha256').update(owner).digest('hex'));
    fs.mkdirSync(dir);
    const db=new DatabaseSync(path.join(dir,'work.sqlite'));
    if(legacy){
      db.exec('CREATE TABLE staging(box TEXT NOT NULL,id TEXT NOT NULL,group_id TEXT NOT NULL,v BLOB NOT NULL,PRIMARY KEY(box,id))');
      db.prepare('INSERT INTO staging VALUES(?,?,?,?)').run('old-box','old-id','old-group',Buffer.from([1,2,3]));
    }
    const schema=()=>db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all();
    const before=schema();
    let attempts=0;
    const service=createEstimateService({root,owner,safe,isCurrent:()=>true,readConfig:async()=>({}),
      commitWrite(){attempts++;throw Object.assign(Error('로그인이 바뀌었습니다.'),{code:'AUTH_CHANGED'});}});
    t.after(()=>{service.close();db.close();fs.rmSync(root,{recursive:true,force:true});});
    assert.equal((await service.snapshot()).code,'AUTH_CHANGED');
    assert.equal(attempts,1);
    assert.deepEqual(schema(),before);
    if(legacy)assert.deepEqual(Array.from(db.prepare('SELECT v FROM staging').get().v),[1,2,3]);
    const reopened=open(root);
    reopened.close();
    assert.equal(db.prepare("SELECT count(*) AS n FROM vault WHERE k='key'").get().n,1);
    assert.ok(db.prepare('PRAGMA table_info(staging)').all().some(column=>column.name==='generation'));
    if(legacy)assert.equal(db.prepare('SELECT generation FROM staging').get().generation,0);
  });
}

test('여러 페이지를 함께 저장하다 실패하면 첫 페이지와 커서도 되돌린다', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-checkpoint-'));
  const vault=open(root);
  t.after(()=>{vault.close();fs.rmSync(root,{recursive:true,force:true});});
  const id=vault.register({...mailbox,provider:'naver'});
  const original={step:1};
  vault.commit(id,{messages:[mail('a',1,'제품 영상 1편 견적 부탁드립니다.')],cursor:original,complete:true});
  const before=vault.snapshot({}).threads;
  const cyclic={};cyclic.self=cyclic;
  const second={messages:[mail('b',2,'제품 영상 2편 견적 부탁드립니다.')],cursor:{step:2}};
  assert.throws(()=>vault.commitPages(id,[second,{cursor:cyclic}]));
  assert.deepEqual(vault.boxById(id).cursor,original);
  assert.deepEqual(vault.snapshot({}).threads,before);
  vault.commitPages(id,[second,{messages:[mail('c',3,'제품 영상 3편 견적 부탁드립니다.')],cursor:{step:3},complete:true}]);
  assert.equal(vault.snapshot({}).threads[0].quoteRequest.quantity,3);
});

for(const provider of ['naver','outlook']) {
  test(provider+' 대화의 이어진 판정이 매 페이지 원본을 다시 읽은 결과와 같다',t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'estimate-pages-'));
    const hotRoot=path.join(root,'hot'), coldRoot=path.join(root,'cold');
    const hot=open(hotRoot);
    let cold=open(coldRoot);
    t.after(()=>{hot.close();cold.close();fs.rmSync(root,{recursive:true,force:true});});
    const id=hot.register({...mailbox,provider});
    cold.register({...mailbox,provider});
    const page=(messages,extra={})=>{
      const part={messages,cursor:{},complete:true,...extra};
      hot.commit(id,part);
      cold.close();
      cold=open(coldRoot);
      cold.commit(id,part);
      assert.deepEqual(comparable(hot),comparable(cold));
    };
    const ask=mail('ask',1,'제품 영상 3편 견적 부탁드립니다.');
    page([ask,mail('draft',2,'작성하는 중',{draft:true})]);
    assert.equal(hot.snapshot({}).threads[0].status,'draft');
    const receipt=mail('receipt',3,'확인했습니다.',{outgoing:true});
    page([receipt]);
    page([mail('receipt-review',4,'확인했습니다.\n김지훈 드림',{outgoing:true})]);
    // A failed transaction must also undo the in-memory classification of the unsaved reply.
    const cyclic={};cyclic.self=cyclic;
    assert.throws(()=>hot.commit(id,{messages:[mail('rollback',5,'견적서를 보냈습니다.',{outgoing:true})],cursor:cyclic}));
    page([mail('follow',6,'희망 납품일도 확인 부탁드립니다.')]);
    page([mail('backfill',2,'견적서를 보냈습니다.',{outgoing:true})]);
    page([{...receipt,text:'제품 영상 2편 견적 부탁드립니다.',outgoing:false}]);
    page([],{removed:['follow']});
    const parallel=mail('parallel',7,'새 영상 2편 견적 부탁드립니다.');
    const second=open(hotRoot);
    try {second.commit(id,{messages:[parallel],cursor:{},complete:true});} finally {second.close();}
    cold.commit(id,{messages:[parallel],cursor:{},complete:true});
    page([mail('sent',8,'견적서를 보냈습니다.',{outgoing:true})]);
    page([mail('tied-in',9,'새 영상 4편 견적 부탁드립니다.'),mail('tied-sent',9,'확인했습니다.',{
      outgoing:true,originalRef:{folder:'Sent',uidvalidity:1,uid:9},
    })]);
    page([mail('later',10,'감사합니다.')]);
    page([ask],{reset:true,complete:false});
    page([parallel]);
    const visible=hot.snapshot({}).threads[0];
    assert.equal(visible.quoteRequest.quantity,2);
    visible.quoteRequest.scope='edited returned view';
    assert.deepEqual(comparable(hot),comparable(cold));
  });
}
