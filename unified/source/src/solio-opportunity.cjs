'use strict';
// Two independent generations. A bad file is never a blank board or permission to overwrite
// its sibling. Re-read the canon version under the same lock as the original editor.
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const fs=require('./write-guard.cjs').fsp;
const C=require('./solio-design-common.cjs');
const {readCanonFile}=require('./solio-canon.cjs');
const {detail,makeFeed}=require('./solio-opportunity-feed.cjs');
const M=require('./solio-opportunity-model.cjs');
const {check}=M;
const LIMIT=2400000;
const digest=o=>C.sha256Hex(JSON.stringify(o));
function validateBoard(doc,owner){
  M.exact(doc,['body','digest']);
  const b=doc.body;
  M.exact(b,['schema','owner','seq','items']);
  check(b.schema===1&&b.owner===owner&&Number.isSafeInteger(b.seq)&&b.seq>0&&b.seq<1e12);
  check(doc.digest===digest(b));
  check(Array.isArray(b.items)&&b.items.length<=30);
  const ids=new Set();
  for(const item of b.items){
    M.exact(item,['id','updated','profile','form']);
    check(typeof item.id==='string'&&/^[a-f0-9]{32}$/.test(item.id)&&!ids.has(item.id));
    ids.add(item.id);
    check(typeof item.updated==='string'&&new Date(item.updated).toISOString()===item.updated);
    M.exact(item.profile,['brand','product','industry','price','target','difference']);
    for(const value of Object.values(item.profile))check(typeof value==='string'&&value.length<=2000&&value===C.clean(value,1000));
    M.validateForm(item.form);
    C.assertNoSecret(item.profile);
  }
  return b;
}
async function slot(file,root,owner){
  await C.assertNotSymlink(file,{checkParentsUpTo:root});
  let fh;
  try{fh=await fs.open(file,'r')}
  catch(err){if(err.code==='ENOENT')return {file,hash:'absent'};throw err}
  try{
    const stat=await fh.stat();
    check(stat.isFile()&&stat.size<=LIMIT,'CORRUPT');
    const buf=Buffer.alloc(stat.size+1);
    let bytes=0;
    while(bytes<buf.length){
      const {bytesRead}=await fh.read(buf,bytes,buf.length-bytes,null);
      if(!bytesRead)break;
      bytes+=bytesRead;
    }
    check(bytes===stat.size,'CORRUPT');
    const raw=buf.subarray(0,bytes),hash=C.sha256Hex(raw);
    try{
      const board=validateBoard(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),owner);
      return {file,hash,board};
    }catch{return {file,hash,broken:true}}
  }finally{await fh.close()}
}
async function load(dir,root,owner){
  const slots=await Promise.all(['a','b'].map(k=>slot(path.join(dir,'opportunities-'+k+'.json'),root,owner)));
  const rev=digest(slots.map(s=>s.hash));
  const valid=slots.filter(s=>s.board).sort((a,b)=>b.board.seq-a.board.seq);
  const latest=valid[0],seq=latest?.board.seq||0;
  const broken=slots.some(s=>s.broken);
  check(!broken||latest,'CORRUPT');
  check(valid.length<2||valid[1].board.seq+1===seq,'CORRUPT');
  return {rev,seq,items:latest?.board.items||[],recovery:broken||(valid.length===1&&seq>1),
    next:slots.find(s=>s!==latest).file};
}
function createWork({userData,openExternal,reader,now=Date.now,chooseFile,chooseFolder}){
  const transfer=require('./solio-transfer.cjs').createTransfer({chooseFile,chooseFolder,now});
  const find=makeFeed({reader,now});
  return async function run({input,who,snap,stable,verify}){
    const cmd=input;
    check(snap.expectedVersion>0&&userData,'NOT_READY');
    const root=path.resolve(userData,'SolioCanon'),dir=C.memberRoot(root,who.subjectHash);
    const profile=M.business(snap.canon);
    C.assertNoSecret(profile);
    const ensure=async()=>{
      check(stable(),'ACCOUNT_CHANGED');
      const current=await readCanonFile(userData,who.id);
      check(stable(),'ACCOUNT_CHANGED');
      check(current&&current.version===snap.expectedVersion&&digest(M.business(current))===digest(profile),'VERSION_CONFLICT');
    };
    if(cmd.op==='find'){
      const result=await find(profile,cmd.keywords);
      await ensure();
      return result;
    }
    if(cmd.op==='open'){
      await ensure();
      check(stable(),'ACCOUNT_CHANGED');
      await openExternal(detail(cmd.sourceId));
      return {};
    }
    // Picker delays must not block the editor or extend the authorization window.
    const location=await transfer.choose(cmd.op,stable);
    if(location)await verify();
    return C.withFileLock(path.join(dir,'.canon.lock'),async()=>{
      await ensure();
      const current=await load(dir,root,who.subjectHash);
      check(stable(),'ACCOUNT_CHANGED');
      const describe=b=>({rev:b.rev,recovery:b.recovery,...M.summary(b.items,profile,C.kstDay(now()))});
      if(cmd.op==='list')return describe(current);
      if(cmd.rev!==undefined)check(cmd.rev===current.rev,'STALE');
      const items=current.items;
      if(['backup','inspect','import'].includes(cmd.op)){
        check(!current.recovery,'RECOVERY');
        const owner=who.subjectHash;
        const bind=digest([C.sessionStampOf(who),snap.expectedVersion,profile,current.rev]);
        const options={location,owner,bind,stable,password:cmd.passphrase};
        if(cmd.op==='backup')return transfer.backup({...options,items});
        check(!items.length,'FULL');
        if(cmd.op==='inspect')return transfer.inspect({...options,validate:data=>{
          const body={schema:1,owner,seq:1,items:data};
          validateBoard({body,digest:digest(body)},owner);
        }});
        items.push(...transfer.consume(cmd.token,bind));
      }else if(cmd.op==='remove'){
        check(!current.recovery,'RECOVERY');
        const pos=items.findIndex(i=>i.id===cmd.id);
        check(pos>=0,'STALE');
        items.splice(pos,1);
      }else if(cmd.op==='restore')check(current.recovery,'STALE');
      else{
        check(!current.recovery,'RECOVERY');
        const old=items.find(i=>i.id===cmd.id);
        check(!cmd.id||old,'STALE');
        const fixed=old?.profile||profile;
        if(cmd.op==='preview')return M.analysis(fixed,cmd.form);
        check(cmd.op==='save');
        check(old||items.length<30,'FULL');
        if(old)items.splice(items.indexOf(old),1);
        items.unshift({id:cmd.id||randomBytes(16).toString('hex'),profile:fixed,
          form:cmd.form,updated:new Date(now()).toISOString()});
      }
      const body={schema:1,owner:who.subjectHash,seq:current.seq+1,items};
      const document={body,digest:digest(body)};
      validateBoard(document,who.subjectHash);
      check(Buffer.byteLength(JSON.stringify(document,null,2))+1<=LIMIT,'FULL');
      await C.writeJson(current.next,document,root,{checkpoint:stable});
      const after=await load(dir,root,who.subjectHash);
      check(!after.recovery&&after.seq===body.seq,'CORRUPT');
      return describe(after);
    },{rootBoundary:root});
  };
}
module.exports={createWork};

