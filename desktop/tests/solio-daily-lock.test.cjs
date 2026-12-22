'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {writeAtomic,memberBase,memberFile,fsp,renameChecked}=require('../src/solio-member-file.cjs');
const {publish}=require('../src/solio-ops-files.cjs');
const blocked=code=>Object.assign(new Error(code),{code});
function folder(t){
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'solio-lock-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}
test('장부가 잠깐 잠겼을 때만 같은 임시 파일로 재시도한다',async t=>{
  let attempts=0;
  const io=Object.assign(Object.create(fsp),{renameSync(from,to){
    if(++attempts<3)throw blocked(attempts===1?'EPERM':'EBUSY');
    fs.renameSync(from,to);
  }});
  const base=memberBase(io,folder(t),'SolioOps');
  await writeAtomic(io,base,'me','{"a":1}',()=>true,null,true);
  assert.equal(attempts,3);
  assert.equal(fs.readFileSync(memberFile(base.root,'me'),'utf8'),'{"a":1}');
  assert.equal(fs.readdirSync(base.root).length,1);
});
test('재시도 중 계정이 바뀌거나 다른 장부가 들어오면 덮어쓰지 않는다',async t=>{
  for(const change of ['account','contents','temporary']){
    let active=true,attempts=0;
    const base=memberBase(fsp,folder(t),'SolioOps'),file=memberFile(base.root,'me');
    fs.mkdirSync(base.root);fs.writeFileSync(file,'old');
    const io=Object.assign(Object.create(fsp),{renameSync(from,to){
      attempts++;
      if(change==='account')active=false;
      if(change==='contents')fs.writeFileSync(to,'changed');
      if(change==='temporary')fs.appendFileSync(from,'changed');
      throw blocked('EACCES');
    }});
    await assert.rejects(writeAtomic(io,base,'me','next',()=>active,null,true),{code:change==='account'?'AUTH_CHANGED':'STORAGE'});
    assert.equal(attempts,1);
    assert.equal(fs.readFileSync(file,'utf8'),change==='contents'?'changed':'old');
    assert.equal(fs.readdirSync(base.root).length,1);
  }
});
test('영구 잠금은 네 번에서 멈추고 다른 오류는 재시도하지 않는다',async()=>{
  for(const [code,retry,max] of [['EPERM',true,4],['EBUSY',false,1],['ENOSPC',true,1]]){
    let attempts=0;
    await assert.rejects(renameChecked(()=>{},()=>{attempts++;throw blocked(code);},retry),{code});
    assert.equal(attempts,max);
  }
});
test('잠금이 풀리지 않으면 원래 장부와 내보내기 위치를 보존한다',async t=>{
  const dir=folder(t),base=memberBase(fsp,dir,'SolioOps'),file=memberFile(base.root,'me');
  fs.mkdirSync(base.root);fs.writeFileSync(file,'old');
  const rename=fs.renameSync;
  let attempts=0;
  try{
    fs.renameSync=function(from,to){
      if(path.dirname(from)===dir||path.dirname(from)===base.root){attempts++;throw blocked('EBUSY');}
      return rename(from,to);
    };
    await assert.rejects(writeAtomic(fsp,base,'me','next',()=>true,null,true),{code:'EBUSY'});
    assert.equal(fs.readFileSync(file,'utf8'),'old');
    assert.deepEqual(fs.readdirSync(base.root),[path.basename(file)]);
    await assert.rejects(publish(dir,'검토',[{name:'solio.html',bytes:'ok'}],()=>{}),{code:'EBUSY'});
    assert.deepEqual(fs.readdirSync(dir),['SolioOps']);
    assert.equal(attempts,8);
  }finally{fs.renameSync=rename;}
});
test('내보내기 폴더 잠금 뒤 권한을 재확인하고 성공 또는 중단한다',async t=>{
  const dir=folder(t),rename=fs.renameSync;
  const send=guard=>publish(dir,'솔리오 휴대폰 검토',[{name:'solio.html',bytes:'ok'}],guard);
  let attempts=0,changed=false;
  try{
    fs.renameSync=function(from,to){
      if(path.dirname(from)===dir&&++attempts!==2)throw blocked('EPERM');
      return rename(from,to);
    };
    const out=await send(()=>{});
    assert.equal(attempts,2);
    assert.equal(fs.readFileSync(path.join(out,'solio.html'),'utf8'),'ok');
    await assert.rejects(send(()=>{if(attempts===3){changed=true;throw blocked('AUTH_CHANGED');}}),{code:'AUTH_CHANGED'});
    assert.equal(changed,true);
    assert.equal(attempts,3);
    assert.deepEqual(fs.readdirSync(dir),[path.basename(out)]);
  }finally{fs.renameSync=rename;}
});
