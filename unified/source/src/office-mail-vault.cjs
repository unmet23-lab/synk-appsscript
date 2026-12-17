'use strict';
const fs=require('./write-guard.cjs').fsp,path=require('node:path');
const {renameSync}=require('./write-guard.cjs').fs;
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const {ID:MEMBER}=require('./site-visits.cjs');
const {goodId}=require('./office-task-store.cjs');
const {fail,providers}=require('./office-mail-http.cjs');
const CURSOR_CHUNK=96*1024;
const cursorPart=(page,n)=>page+'.cursor-'+n+'.enc';
function createMailVault(userData,secrets) {
  const writers=new Map(),recovered=new Set();
  function file(member,id) {
    if(typeof member!=='string'||!MEMBER.test(member)||id!==null&&!goodId(id))throw fail('MAIL_STORAGE');
    return path.join(userData,'OfficeMail',member,id===null?'connections.enc':id+'.enc');
  }
  function secure(){if(!secrets?.available())throw fail('MAIL_STORAGE');}
  function pageFile(root,provider,key,index){
    if(!providers.includes(provider)||!goodId(key)||!Number.isSafeInteger(index)||index<1)throw fail('MAIL_STORAGE');
    return path.join(root+'.pages',provider+'-'+key+'-'+index+'.enc');
  }
  async function readValue(name,member,id,part=null,includeSearchTime=false,cache=null) {
    secure();
    let handle;
    const decode=(bytes,stat)=>{
      const raw=JSON.parse(secrets.decrypt(bytes));
      if(raw.version!==1||raw.member!==member||raw.id!==id||(raw.part??null)!==part||!raw.value||typeof raw.value!=='object')throw fail('MAIL_STORAGE');
      // In the old format the creation of the receipt was also its last modification.
      // Read the date on this handle: a different mailbox may already have replaced the path.
      if(includeSearchTime&&raw.value.plan&&!raw.value.asOf)raw.value.asOf=stat.mtime.toISOString();
      return raw.value;
    };
    try{
      // Connection credentials and date-enriched lookup results never enter the room cache.
      if(cache&&id&&!includeSearchTime)return await cache(fs,name,512*1024,decode);
      handle=await fs.open(name,'r');
      const stat=await handle.stat();
      if(stat.size>512*1024)throw fail('MAIL_STORAGE');
      return decode(await handle.readFile(),stat);
    }catch(e){if(e.code==='ENOENT'&&part===null)return null;throw fail('MAIL_STORAGE');}
    finally{await handle?.close();}
  }
  async function writeValue(name,member,id,value,guard,published,part=null,beforePublish) {
    secure();
    const dir=path.dirname(name),temp=path.join(dir,randomUUID()+'.tmp');
    const encrypted=secrets.encrypt(JSON.stringify({version:1,member,id,...(part?{part}:{}),value}));
    if(encrypted.length>512*1024)throw fail('MAIL_STORAGE');
    try{
      await fs.mkdir(dir,{recursive:true,mode:0o700});
      await fs.writeFile(temp,encrypted,{flag:'wx',mode:0o600,flush:true});
      for(let retry=0;;retry++){
        if(beforePublish)await beforePublish();
        if(!guard())throw fail('MAIL_CHANGED');
        try{renameSync(temp,name);break;}
        catch(e){if(retry>=3||!['EPERM','EBUSY'].includes(e.code))throw e;await delay(20*(retry+1));}
      }
      published?.();
    }catch(e){throw ['MAIL_CHANGED','NOT_ALLOWED'].includes(e.code)?e:fail('MAIL_STORAGE');}
    finally{await fs.rm(temp,{force:true}).catch(()=>{});}
  }
  function serialize(name,work){
    const job=(writers.get(name)||Promise.resolve()).catch(()=>{}).then(work);
    writers.set(name,job);
    return job.finally(()=>{if(writers.get(name)===job)writers.delete(name);});
  }
  function manifest(group){
    const ref=group.pageFiles;
    if(!ref||!goodId(ref.key)||!Number.isSafeInteger(ref.count)||ref.count<1)throw fail('MAIL_STORAGE');
    return ref;
  }
  function cursorCount(header){
    if(!Number.isSafeInteger(header?.bytes)||header.bytes<=CURSOR_CHUNK)throw fail('MAIL_STORAGE');
    return Math.ceil(header.bytes/CURSOR_CHUNK);
  }
  async function pageCursor(page,name,member,id,cache){
    if(!page.packedCursor)return page.cursor;
    const count=cursorCount(page.packedCursor),chunks=[];
    for(let i=1;i<=count;i++){
      const part=cursorPart(name,i);
      const chunk=await readValue(part,member,id,path.basename(part),false,cache);
      if(typeof chunk.data!=='string')throw fail('MAIL_STORAGE');
      const bytes=Buffer.from(chunk.data,'base64');
      if(bytes.length!==Math.min(CURSOR_CHUNK,page.packedCursor.bytes-(i-1)*CURSOR_CHUNK))throw fail('MAIL_STORAGE');
      chunks.push(bytes);
    }
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail('MAIL_STORAGE');}
  }
  async function read(member,id,{includeSearchTime=false,cache=null}={}){
    const root=file(member,id);
    return serialize(root,async()=>{
      const receipt=await readValue(root,member,id,null,includeSearchTime,cache);
      if(!Array.isArray(receipt?.groups))return receipt;
      const groups=receipt.groups.map(g=>({...g}));
      for(const group of groups){
        if(!Object.hasOwn(group,'pageFiles'))continue;
        const {key,count}=manifest(group);
        delete group.pageFiles;group.items=group.items.slice();
        for(let i=1;i<=count;i++){
          const name=pageFile(root,group.provider,key,i);
          const page=await readValue(name,member,id,path.basename(name),false,cache);
          if(!Array.isArray(page.items)||page.items.length>10)throw fail('MAIL_STORAGE');
          group.items.push(...page.items);
          if(i===count){
            const cursor=await pageCursor(page,name,member,id,cache);
            if(cursor!=null)group.cursor=cursor;
          }
        }
      }
      // Keep possible recovery material when the published receipt itself cannot be read.
      // An obsolete cursor can be collected after every referenced page has opened.
      if(id&&receipt.plan&&!receipt.quoteHandoff)await recover(root,receipt).catch(()=>{});
      return {...receipt,groups};
    });
  }
  async function recover(root,receipt){
    if(recovered.has(root))return;
    const dir=root+'.pages';
    const entries=await fs.readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
    const live=new Map();
    for(const group of receipt?.groups||[]){
      if(group.pageFiles){const {key,count}=manifest(group);live.set(group.provider+'-'+key,count);}
    }
    // Only remove application-owned pieces left before the receipt was published.
    for(const name of entries){
      const part=/^(gmail|outlook)-([0-9a-f-]{36})-([1-9][0-9]*)\.enc(\.cursor-[1-9][0-9]*\.enc)?$/i.exec(name);
      const tail=part&&live.get(part[1]+'-'+part[2])||0;
      const orphan=part&&goodId(part[2])&&(Number(part[3])>tail||part[4]&&Number(part[3])!==tail);
      if(orphan||name.endsWith('.tmp')&&goodId(name.slice(0,-4))){
        await fs.rm(path.join(dir,name),{force:true});
      }
    }
    recovered.add(root);
  }
  async function piece(root,member,id,provider,key,index,value,guard,staged){
    const name=pageFile(root,provider,key,index);
    const bytes=value.cursor==null?null:Buffer.from(JSON.stringify(value.cursor),'utf8');
    if(bytes?.length>CURSOR_CHUNK){
      for(let start=0;start<bytes.length;start+=CURSOR_CHUNK){
        const part=cursorPart(name,1+start/CURSOR_CHUNK);
        const data=bytes.subarray(start,start+CURSOR_CHUNK).toString('base64');
        await writeValue(part,member,id,{data},guard,undefined,path.basename(part));
        staged.push(part);
      }
      value={items:value.items,packedCursor:{bytes:bytes.length}};
    }
    await writeValue(name,member,id,value,guard,undefined,path.basename(name));staged.push(name);
  }
  async function discard(files){
    for(const name of files)await fs.rm(name,{force:true}).catch(()=>{});
  }
  async function write(member,id,value,guard,published){
    const root=file(member,id);
    return serialize(root,async()=>{
      if(!id||!value.plan||value.quoteHandoff||!Array.isArray(value.groups))return writeValue(root,member,id,value,guard,published);
      const saved=await readValue(root,member,id);
      if(!saved?.groups?.some(g=>g.pageFiles))await recover(root,saved);
      const groups=[],staged=[];
      try{
        for(const group of value.groups){
          const {items,cursor,...fields}=group;
          const first={...fields,items:items.slice(0,10)};delete first.pageFiles;
          if(items.length>10||cursor!=null){
            const key=randomUUID();let count=0;
            for(let offset=10;;offset+=10){
              const last=offset+10>=items.length;
              const page={items:items.slice(offset,offset+10),...(last&&cursor!=null?{cursor}:{})};
              await piece(root,member,id,group.provider,key,++count,page,guard,staged);
              if(last)break;
            }
            first.pageFiles={key,count};
          }
          groups.push(first);
        }
        await writeValue(root,member,id,{...value,groups},guard,published);
      }catch(e){await discard(staged);throw e;}
    });
  }
  async function appendPage(member,id,provider,expected,next,guard,asOf,beforePublish){
    const root=file(member,id);
    return serialize(root,async()=>{
      const receipt=await readValue(root,member,id);
      const group=receipt?.groups?.find(g=>g.provider===provider);
      if(!group||!receipt.plan||receipt.quoteHandoff||receipt.quoteOutcome)throw fail('MAIL_NOT_FOUND');
      if((group.page??0)!==expected||!group.more)return false;
      if(!Array.isArray(next.items)||next.items.length>10||typeof next.more!=='boolean')throw fail('MAIL_STORAGE');
      const ref=group.pageFiles?manifest(group):{key:id,count:0};
      const count=ref.count+1;
      const page={items:next.items,...(next.more&&next.cursor!=null?{cursor:next.cursor}:{})};
      const staged=[],superseded=[];
      if(ref.count){
        const oldName=pageFile(root,provider,ref.key,ref.count);
        const old=await readValue(oldName,member,id,path.basename(oldName));
        if(old.packedCursor){
          const chunks=cursorCount(old.packedCursor);
          for(let i=1;i<=chunks;i++)superseded.push(cursorPart(oldName,i));
        }
      }
      try{
        await piece(root,member,id,provider,ref.key,count,page,guard,staged);
        group.pageFiles={key:ref.key,count};group.page=expected+1;group.more=next.more;
        delete group.cursor;delete group.code;if(next.code)group.code=next.code;
        if(asOf&&!receipt.asOf)receipt.asOf=asOf;
        await writeValue(root,member,id,receipt,guard,undefined,null,beforePublish);
      }catch(e){await discard(staged);throw e;}
      // Readers hold the same receipt lock. Its old cursor is now unreachable;
      // the original messages in the previous part are still part of the card.
      await discard(superseded);return true;
    });
  }
  return {read,write,appendPage,secure};
}
async function readMailClients(dir=path.join(process.env.LOCALAPPDATA||'','synk','solio-office-dev','office-access')) {
  if(!path.isAbsolute(dir))return {};
  try {
    const file=path.join(dir,'mail-oauth-clients.json');
    if((await fs.stat(file)).size>16384)return {};
    const parsed=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
    const clients={};
    for(const p of providers){
      const row=parsed[p];if(!row||typeof row.clientId!=='string')continue;
      if(p==='gmail'&&/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(row.clientId)&&
        (row.clientSecret==null||typeof row.clientSecret==='string'&&row.clientSecret.length<=512)){
        clients[p]={id:row.clientId,secret:row.clientSecret||''};
      }else if(p==='outlook'&&goodId(row.clientId))clients[p]={id:row.clientId};
    }
    return clients;
  }catch{return {};}
}
/* 읽기 전용 Gmail 앱 설정의 세 상태(자동 답장 발송 해제가 Google 철회를 해도 되는지 가리는 데 쓴다. 3차 P1-1).
   readMailClients는 읽지 못해도 {}를 돌려 「없음」과 구분되지 않으므로, 여기서는 따로 가린다.
   - absent: 파일이 정말 없다(ENOENT), 또는 깨지지 않은 JSON 객체에 gmail이 없거나 gmail.clientId가 비어 있다
   - present: 꼴이 맞는 gmail.clientId가 있다(gmailClientId)
   - unknown: 그 밖 모두(읽기 · 권한 오류, 링크 · 정션 · 보통 파일 아님, 너무 큼, JSON 깨짐, 객체 아님, 꼴이 틀린 clientId) */
async function readGmailClientState(dir=path.join(process.env.LOCALAPPDATA||'','synk','solio-office-dev','office-access')) {
  if(typeof dir!=='string'||!path.isAbsolute(dir))return {status:'unknown'};
  const file=path.join(dir,'mail-oauth-clients.json');
  let st;
  try{st=await fs.lstat(file);}catch(e){return e?.code==='ENOENT'?{status:'absent'}:{status:'unknown'};}
  if(st.isSymbolicLink()||!st.isFile()||st.size>16384)return {status:'unknown'};
  let parsed;
  try{
    // 읽을 때도 링크를 따라가지 않는다(lstat 뒤에 바뀐 경우)
    const real=await fs.realpath(file);
    if(path.resolve(real).toLowerCase()!==path.resolve(await fs.realpath(dir),'mail-oauth-clients.json').toLowerCase())return {status:'unknown'};
    parsed=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
  }catch{return {status:'unknown'};}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {status:'unknown'};
  const g=parsed.gmail;
  if(g==null)return {status:'absent'};
  if(typeof g!=='object'||Array.isArray(g))return {status:'unknown'};
  if(g.clientId==null||g.clientId==='')return {status:'absent'};
  if(typeof g.clientId!=='string'||!/^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(g.clientId))return {status:'unknown'};
  return {status:'present',gmailClientId:g.clientId};
}
module.exports={createMailVault,readMailClients,readGmailClientState};
