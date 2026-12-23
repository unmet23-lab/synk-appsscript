// Run only with Docker --network none, the accepted company image, a read-only
// restored snapshot, and a SEPARATE writable rehearsal volume owned by UID1000.
// This never authenticates a user, sends a message, or enables background jobs.
import {DatabaseSync} from 'node:sqlite';
import {createDecipheriv, createHash} from 'node:crypto';
import {readFile, readdir, lstat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {request} from 'node:http';

const code=value=>Object.assign(new Error(value),{safeCode:value});
const check=(condition,value)=>{if(!condition)throw code(value);};
const sha=raw=>createHash('sha256').update(raw).digest('hex');
const stable=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?String(v):v);
const quote=name=>'"'+name.replaceAll('"','""')+'"';
async function fingerprints(directory){
  const rows=[];
  async function visit(path,prefix=''){
    for(const entry of await readdir(path,{withFileTypes:true})){
      const name=prefix+entry.name,target=join(path,entry.name),info=await lstat(target);
      check(!info.isSymbolicLink(),'SNAPSHOT_LINK');
      if(info.isDirectory())await visit(target,name+'/');
      else{check(info.isFile(),'SNAPSHOT_SPECIAL_FILE');rows.push([name,sha(await readFile(target))]);}
    }
  }
  await visit(directory);return rows.sort(([a],[b])=>a.localeCompare(b));
}
function openReadonly(path){const url=pathToFileURL(path);url.search='mode=ro&immutable=1';return new DatabaseSync(url.href,{readOnly:true});}
function databaseDigest(db){
  check(db.prepare('PRAGMA integrity_check').all().every(row=>row.integrity_check==='ok'),'DATABASE_INTEGRITY');
  check(db.prepare('PRAGMA foreign_key_check').all().length===0,'DATABASE_FOREIGN_KEY');
  const schema=db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name').all(),total=createHash('sha256').update(stable(schema));
  // Row by row: the whole company database as one array and one JSON string passes the heap and the string limit (706MB on 2026-12-23).
  for(const {name} of schema.filter(row=>row.type==='table')){
    const statement=db.prepare('SELECT * FROM '+quote(name));statement.setReadBigInts(true);
    const rows=[];for(const row of statement.iterate())rows.push(sha(stable(row)));
    total.update(stable([name,rows.length])+rows.sort().join(''));
  }
  return total.digest('hex');
}
function decrypt(key,value){
  check(typeof value==='string','CREDENTIAL_FORMAT');
  const raw=Buffer.from(value,'base64');check(raw.length>=29,'CREDENTIAL_FORMAT');
  const cipher=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));cipher.setAuthTag(raw.subarray(12,28));
  return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)),cipher.final()]).toString('utf8'));
}
function credentialCheck(db,key){
  let count=0;
  for(const {name} of db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all()){
    if(db.prepare('PRAGMA table_info('+quote(name)+')').all().some(row=>row.name==='ciphertext')){
      for(const row of db.prepare('SELECT ciphertext FROM '+quote(name)+' WHERE ciphertext IS NOT NULL').all()){
        decrypt(key,row.ciphertext);count++;
      }
    }
  }
  for(const row of db.prepare('SELECT body FROM documents').iterate()){
    const body=JSON.parse(row.body);
    if(typeof body?.ciphertext==='string'){decrypt(key,body.ciphertext);count++;}
  }
  return count;
}
const get=(port,host,path)=>new Promise((done,reject)=>{
  const req=request({host:'127.0.0.1',port,path,headers:{host},timeout:5000},response=>{
    let body='';response.setEncoding('utf8');response.on('data',part=>{body+=part;if(body.length>2*1024*1024)req.destroy(code('RESPONSE_TOO_LARGE'));});
    response.on('end',()=>done({status:response.statusCode,location:response.headers.location,body}));
  });req.on('error',reject);req.on('timeout',()=>req.destroy(code('LOCAL_REQUEST_TIMEOUT')));req.end();
});

let app;
try{
  check(process.getuid?.()===1000,'UID1000_REQUIRED');
  check(process.env.SYNK_DR_NETWORK_ISOLATED==='1','ISOLATED_CONTAINER_REQUIRED');
  const snapshot=resolve(process.argv[2]||'/snapshot'),data=resolve(process.argv[3]||'/data');
  check(snapshot!==data&&!data.startsWith(snapshot+'/')&&!snapshot.startsWith(data+'/'),'SEPARATE_COPY_REQUIRED');
  const sourceBefore=await fingerprints(snapshot),key=await readFile(join(snapshot,'company/encryption.key'));
  check(key.length===32&&key.equals(await readFile(join(data,'encryption.key'))),'ORIGINAL_KEY_MISMATCH');
  let decrypted=0;
  for(const [source,target] of [['company/company.sqlite','company.sqlite'],['messenger/messenger.sqlite','messenger/messenger.sqlite']]){
    const left=openReadonly(join(snapshot,source)),right=openReadonly(join(data,target));
    try{check(databaseDigest(left)===databaseDigest(right),'LOGICAL_DATABASE_MISMATCH');if(source.startsWith('company/'))decrypted=credentialCheck(right,key);}finally{left.close();right.close();}
  }
  const manifest=JSON.parse(await readFile(join(snapshot,'integration-manifest.json'),'utf8'));
  const integration=JSON.parse(await readFile(join(data,'workspace-integration.json'),'utf8'));
  check(stable(manifest.identityLinks)===stable(integration.identityLinks),'IDENTITY_LINK_MISMATCH');
  const {workspaceMediaNames}=await import('/workspace/docs/마케팅/온라인마케팅지도/engagement/company/workspace-media.mjs');
  const a=openReadonly(join(data,'company.sqlite')),b=openReadonly(join(data,'messenger/messenger.sqlite'));
  let media=[],attachments=[];
  try{media=workspaceMediaNames(a);attachments=b.prepare("SELECT disk_name FROM files WHERE storage_provider='local'").all().map(row=>row.disk_name);}finally{a.close();b.close();}
  check(media.length===manifest.mediaCount&&attachments.length===manifest.attachmentCount,'ATTACHMENT_COUNTS_MISMATCH');
  for(const name of media){check(/^[0-9a-f-]{36}\.(mp4|webm|png|jpg|mp3|wav|srt|vtt|intake)$/i.test(name),'MEDIA_NAME_INVALID');check(sha(await readFile(join(snapshot,'company/studio-media',name)))===sha(await readFile(join(data,'studio-media',name))),'MEDIA_BYTES_MISMATCH');}
  for(const name of attachments){check(/^[0-9a-f-]{36}\.bin$/i.test(name),'ATTACHMENT_NAME_INVALID');check(sha(await readFile(join(snapshot,'messenger/uploads',name)))===sha(await readFile(join(data,'messenger/uploads',name))),'ATTACHMENT_BYTES_MISMATCH');}
  if(existsSync(join(snapshot,'messenger/drive-storage.json')))check(sha(await readFile(join(snapshot,'messenger/drive-storage.json')))===sha(await readFile(join(data,'messenger/drive-storage.json'))),'DRIVE_REGISTRY_MISMATCH');
  check(!existsSync(join(data,'PREPARATION_INCOMPLETE')),'USE_ACCEPTED_DISPOSABLE_COPY_ONLY');
  for(const setting of ['SYNK_COMPANY_BACKGROUND_JOBS_ENABLED','SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED','SYNK_COMPANY_WEB_PUSH_ENABLED','SYNK_COMPUTER_AI_ENABLED','SYNK_COMPUTER_AI_CUSTOMER_ENABLED'])process.env[setting]='0';
  let blockedExternalAttempts=0;
  globalThis.fetch=async()=>{blockedExternalAttempts++;throw code('EXTERNAL_REQUEST_BLOCKED');};
  const {createCompanyApp}=await import('/workspace/docs/마케팅/온라인마케팅지도/engagement/company/server.mjs');
  app=createCompanyApp({dataDir:data,messengerDataDir:join(data,'messenger'),host:'127.0.0.1',port:0,
    origin:'https://workspace.synk.im',production:true,requireExistingData:true,schedule:false,
    workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,teachingConfig:null});
  const address=await app.start();
  const health=await get(address.port,'workspace.synk.im','/api/health');
  const status=JSON.parse(health.body);check(health.status===200&&status.ok===true&&status.ready===true,'RESTORED_HEALTH_FAILED');
  for(const path of ['/','/messenger/','/pulse-app/'])check((await get(address.port,'workspace.synk.im',path)).status===200,'RESTORED_PUBLIC_PAGE_FAILED');
  // /pulse/ became a 302 to the PULSE customer app on 10-20; older releases still answer 200.
  const lounge=await get(address.port,'workspace.synk.im','/pulse/');check(lounge.status===200||lounge.status===302&&lounge.location==='/pulse-app/','RESTORED_PUBLIC_PAGE_FAILED');
  check((await get(address.port,'workspace.synk.im','/pulse/api/project')).status===401,'RESTORED_CUSTOMER_AUTH_GUARD_FAILED');
  await app.stop();app=null;
  check(blockedExternalAttempts===0,'UNEXPECTED_EXTERNAL_ATTEMPT');
  check(stable(await fingerprints(snapshot))===stable(sourceBefore),'SOURCE_SNAPSHOT_CHANGED');
  console.log(JSON.stringify({status:'isolated-restore-startup-passed',uid:1000,databaseLogicalCopiesMatch:true,
    originalKeyPreserved:true,credentialRecordsDecrypted:decrypted,identityLinksPreserved:true,
    referencedFilesVerified:media.length+attachments.length,driveRegistryPreserved:true,sourceSnapshotUnchanged:true,
    healthReady:true,publicPages:4,customerUnauthenticatedStatus:401,externalRequestAttempts:0,
    schedule:false,productionTraffic:false,realUserLoginTest:false}));
}catch(error){
  console.log(JSON.stringify({status:'rejected',code:error.safeCode||'ISOLATED_REHEARSAL_FAILED'}));process.exitCode=2;
}finally{if(app)await app.stop().catch(()=>{});}
