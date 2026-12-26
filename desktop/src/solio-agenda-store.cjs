'use strict';
const path=require('node:path');
const {fail,sha256,sameKey,fsp,memberBase,memberFile,readMemberJson,writeAtomic}=require('./solio-member-file.cjs');
const ROOT='SolioChief', LIMIT=6*1024*1024;
const tag=kind=>'solio-agenda-v1-'+kind;
const names=['events','grant','moon'].map(k=>path.basename(memberFile('',tag(k))));
const owned=name=>names.some(n=>name===n||name.startsWith('.'+n+'.')&&/^[0-9a-f-]{36}\.tmp$/i.test(name.slice(n.length+2)));
function createAgendaStorage(userData,safeStorage){
  const bases=new Map();
  function cryptoReady(){
    return !!safeStorage?.isEncryptionAvailable?.()&&safeStorage.getSelectedStorageBackend?.()!=='basic_text';
  }
  async function location(id,comp){
    if(!['personal','company'].includes(comp)||!id)throw fail('VALUE');
    const rel=path.join(ROOT,'m-'+sha256(id).slice(0,16),comp);
    if(!bases.has(rel))bases.set(rel,memberBase(fsp,userData,rel));
    const base=bases.get(rel);
    // mkdir(recursive) 전에 상위 폴더까지 확인해 다른 회원의 링크를 따라가지 않는다.
    let real=base.expected(),dir=base.root;
    for(let i=0;i<3;i++){
      const st=await fsp.lstat(dir).catch(e=>{if(e.code!=='ENOENT')throw fail('STORAGE');return null;});
      if(st&&(st.isSymbolicLink()||!st.isDirectory()||!sameKey(real,await fsp.realpath(dir))))throw fail('STORAGE');
      real=path.dirname(real);dir=path.dirname(dir);
    }
    return base;
  }
  async function read(id,comp,kind='events'){
    const base=await location(id,comp);
    const file=await readMemberJson(fsp,base,tag(kind),LIMIT);
    if(!file)return null;
    try{
      if(file.v!==1||!cryptoReady()||typeof file.data!=='string')throw fail('STORAGE');
      const clear=JSON.parse(safeStorage.decryptString(Buffer.from(file.data,'base64')));
      if(clear.owner!==sha256(id)||clear.comp!==comp||clear.kind!==kind)throw fail('STORAGE');
      return clear.value;
    }catch{throw fail('STORAGE');}
  }
  async function write(id,comp,value,guard,kind='events'){
    if(!cryptoReady())throw fail('STORAGE');
    const base=await location(id,comp);
    const clear=JSON.stringify({owner:sha256(id),comp,kind,value});
    const envelope=JSON.stringify({v:1,data:safeStorage.encryptString(clear).toString('base64')});
    if(Buffer.byteLength(envelope)>LIMIT)throw fail('FULL');
    await writeAtomic(fsp,base,tag(kind),envelope,guard);
  }
  return {read,write};
}
module.exports={createAgendaStorage,owned};
