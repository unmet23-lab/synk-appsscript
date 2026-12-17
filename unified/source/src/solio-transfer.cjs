'use strict';
// Only the native picker supplies paths. No external call, token, password storage,
// plaintext temporary file, or in-place replacement of a customer file.
const path=require('node:path');
const fs=require('./write-guard.cjs').fsp;
const {randomBytes,createCipheriv,createDecipheriv,scrypt}=require('node:crypto');
const derive=require('node:util').promisify(scrypt);
const C=require('./solio-design-common.cjs');
const {check}=require('./solio-opportunity-model.cjs');
const magic=Buffer.from('SOLIO-W1');
const max=2400000,header=magic.length+16+12,tag=16;
const keyFor=(password,salt)=>derive(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
const aad=owner=>Buffer.from('SOLIO-W1/work/'+owner);
async function seal(owner,items,password){
  const salt=randomBytes(16),nonce=randomBytes(12),key=await keyFor(password,salt);
  try{
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(aad(owner));
    const raw=Buffer.from(JSON.stringify(items));
    try{
      check(raw.length<=max,'FULL');
      return Buffer.concat([magic,salt,nonce,cipher.update(raw),cipher.final(),cipher.getAuthTag()]);
    }finally{raw.fill(0)}
  }finally{key.fill(0)}
}
async function unseal(owner,file,password){
  check(path.extname(file).toLowerCase()==='.solio','FILE');
  await C.assertNotSymlink(file);
  const before=await fs.lstat(file);
  check(before.isFile()&&before.size>header+tag&&before.size<=max+header+tag,'FILE');
  const fd=await fs.open(file,'r');
  const buf=Buffer.alloc(before.size+1);
  try{
    const st=await fd.stat();
    check(st.isFile()&&st.size===before.size&&st.ino===before.ino&&st.dev===before.dev,'FILE');
    let pos=0;
    while(pos<buf.length){
      const {bytesRead}=await fd.read(buf,pos,buf.length-pos,null);
      if(!bytesRead)break;
      pos+=bytesRead;
    }
    check(pos===st.size&&buf.subarray(0,magic.length).equals(magic),'FILE');
  }finally{await fd.close()}
  const key=await keyFor(password,buf.subarray(magic.length,header-12));
  try{
    const dec=createDecipheriv('aes-256-gcm',key,buf.subarray(header-12,header));
    dec.setAAD(aad(owner));
    dec.setAuthTag(buf.subarray(before.size-tag,before.size));
    const raw=dec.update(buf.subarray(header,before.size-tag));
    try{
      dec.final();
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    }finally{raw.fill(0)}
  }finally{key.fill(0)}
}
function createTransfer({chooseFile,chooseFolder,now}){
  let preview,timer;
  function clear(){clearTimeout(timer);preview=undefined}
  async function choose(op,stable){
    if(op!=='inspect'&&op!=='backup')return null;
    clear();
    const location=await (op==='inspect'?chooseFile():chooseFolder());
    check(stable(),'ACCOUNT_CHANGED');
    check(location,'ABORTED');
    check(typeof location==='string'&&path.isAbsolute(location),'FILE');
    return location;
  }
  async function backup({location,password,items,owner,stable}){
    check(items.length,'EMPTY');
    const contents=await seal(owner,items,password);
    const filename='Solio-'+randomBytes(10).toString('hex')+'.solio';
    await C.assertNotSymlink(location);
    check(stable(),'ACCOUNT_CHANGED');
    const target=path.join(location,filename);
    const fd=await fs.open(target,'wx',0o600);
    let created;
    try{
      try{
        created=await fd.stat({bigint:true});
        check(stable(),'ACCOUNT_CHANGED');
        await fd.writeFile(contents);
        await fd.sync();
      }finally{await fd.close()}
    }catch(err){
      // Never unlink a file replaced while a removable device was unavailable.
      try{
        const item=await fs.lstat(target,{bigint:true});
        if(created?.ino&&item.isFile()&&item.dev===created.dev&&item.ino===created.ino&&item.birthtimeNs===created.birthtimeNs)
          await fs.unlink(target);
      }catch{/* Keep the original failure. */}
      throw err;
    }
    return {filename,count:items.length};
  }
  async function inspect({location,password,owner,bind,stable,validate}){
    let items;
    try{
      items=await unseal(owner,location,password);
      validate(items);
      check(items.length>0);
    }catch{throw C.fail('FILE')}
    check(stable(),'ACCOUNT_CHANGED');
    const token=randomBytes(32).toString('hex');
    clear();
    preview={items,bind,token,expires:now()+120000};
    timer=setTimeout(clear,120000);timer.unref();
    return {count:items.length,brand:items[0].profile.brand,token};
  }
  function consume(token,bind){
    check(preview&&preview.token===token&&preview.bind===bind&&now()<preview.expires,'STALE');
    const items=preview.items;
    clear();
    return items;
  }
  return {choose,backup,inspect,consume};
}
module.exports={createTransfer};
