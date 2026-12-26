'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const {Readable}=require('stream');const {matches,owned,safe,storageIdentity}=require('./backup.cjs'),cipher=require('./cipher.cjs');
test('Vault root-key dependency rejects a missing or changed recovery capsule',async()=>{const {verifyKeyDependency}=require('./backup.cjs'),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),bytes=Buffer.from('ciphertext-fixture'),key='a'.repeat(64),pub='fixture-key';const m={kind:'supabase-vault-root-key-dependency',status:'success',projectRef:'fixture',encryptionKeyId:pub,remoteAccount:'owner@example.test',sourceKeySha256:key,sourceKeyVersion:key,managementPatTransferred:false,encrypted:{bytes:bytes.length,sha256:hash(bytes),md5:crypto.createHash('md5').update(bytes).digest('hex')}};const manifest=Buffer.from(JSON.stringify(m));const data={cipher:bytes,manifest};m.remote=[{driveFileId:'cipher',path:'key.enc',bytes:bytes.length,sha256:hash(bytes)},{driveFileId:'manifest',path:'key.enc.manifest.json',bytes:manifest.length,sha256:hash(manifest)}];let changed=false;const d={auth:{email:m.remoteAccount},meta:async id=>({id,owners:[{emailAddress:m.remoteAccount}],trashed:false,size:data[id].length,sha256Checksum:hash(data[id]),md5Checksum:crypto.createHash('md5').update(data[id]).digest('hex')}),req:async route=>new Response(changed?Buffer.alloc(bytes.length):data[route.split('/')[1].split('?')[0]])};assert.equal((await verifyKeyDependency(d,m,'fixture',pub)).status,'success');await assert.rejects(()=>verifyKeyDependency(d,{...m,remote:[]},'fixture',pub),/DEPENDENCY_INVALID/);changed=true;await assert.rejects(()=>verifyKeyDependency(d,m,'fixture',pub),/BODY_MISMATCH/);});
test('remote body checks every identity field and rejects bad historical receipt',()=>{const m={owners:[{emailAddress:'owner@example.test'}],parents:['parent'],trashed:false,size:'100',md5Checksum:'md5',sha256Checksum:'sha'};const r={encryptedBytes:100,encryptedMd5:'md5',encryptedSha256:'sha'};matches(m,r,'parent','owner@example.test');for(const change of[{trashed:true},{parents:['other']},{size:'99'},{sha256Checksum:'wrong'},{md5Checksum:'bad'},{owners:[{emailAddress:'other'}]}])assert.throws(()=>matches({...m,...change},r,'parent','owner@example.test'));});
test('failure logs never expose upstream messages',()=>{assert.equal(safe(Error('Bearer private_token contents')),'SERVER_BACKUP_FAILED');assert.equal(safe(Error('DRIVE_HTTP_403')),'DRIVE_HTTP_403');});
test('same-size changed Storage content is rejected by ETag and MD5',()=>{const data=Buffer.from('content'),md5=crypto.createHash('md5').update(data).digest('hex'),wanted={etag:'"'+md5+'"',size:data.length},body={bytes:data.length,md5b64:Buffer.from(md5,'hex').toString('base64')};storageIdentity(wanted,'W/"'+md5+'"',body);assert.throws(()=>storageIdentity(wanted,'other',body),/ETAG/);assert.throws(()=>storageIdentity(wanted,md5,{...body,md5b64:Buffer.alloc(16).toString('base64')}),/MD5/);assert.throws(()=>storageIdentity(wanted,md5,{...body,bytes:99}),/SIZE/);});
test('예비 서버 자동 조사 백업은 승인된 역할 매핑과 정확히 일치한다',()=>{const source=fs.readFileSync(path.join(__dirname,'argon-capture.py'),'utf8'),line=source.split(/\r?\n/).find(x=>x.startsWith('EXPECTED_DOCS='));assert.ok(line,'EXPECTED_DOCS line missing');const approved=JSON.parse(fs.readFileSync(path.join(__dirname,'../argon-schedules/configuration/docs.json'),'utf8'));assert.deepEqual(JSON.parse(line.slice('EXPECTED_DOCS='.length)),approved);assert.match(source,/^ROLES=tuple\(EXPECTED_DOCS\)\r?$/m);});
test('argon capture paused roles equal paused.json keys',()=>{const source=fs.readFileSync(path.join(__dirname,'argon-capture.py'),'utf8'),line=source.split(/\r?\n/).find(x=>x.startsWith('PAUSED_ROLES='));assert.ok(line,'PAUSED_ROLES line missing');const paused=JSON.parse(fs.readFileSync(path.join(__dirname,'../argon-schedules/configuration/paused.json'),'utf8'));assert.deepEqual(JSON.parse(line.slice('PAUSED_ROLES='.length)),Object.keys(paused).sort());});
test('server encryption is compatible with existing container and authenticates stream',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-server-fixture-'));try{const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});const pub=publicKey.export({type:'spki',format:'pem'}),body=crypto.randomBytes(65537),file=path.join(dir,'fixture.enc');const proof=await cipher.encryptStream(pub,Readable.from([body]),file,'synthetic.bin');const raw=fs.readFileSync(file),nl=raw.indexOf(10,11),head=JSON.parse(raw.subarray(11,nl));assert.equal(raw.subarray(0,11).toString(),'SYNK-ENC-1\n');const key=crypto.privateDecrypt({key:privateKey,padding:crypto.constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(head.wrappedKey,'base64'));const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(head.iv,'base64'));d.setAuthTag(raw.subarray(-16));assert.ok(Buffer.concat([d.update(raw.subarray(nl+1,-16)),d.final()]).equals(body));assert.equal(proof.sha256,crypto.createHash('sha256').update(body).digest('hex'));}finally{fs.rmSync(dir,{recursive:true,force:true});}});
test('studio media plan carries only well-formed sidecars of the DR archive data backup',()=>{const {mediaPlan}=require('./backup.cjs'),sha='a'.repeat(64),backup='synk-workspace-2026-11-06T18-30-00-000Z';
 const good={backup,bucket:'fixture-bucket',dataDir:'/srv/synk/company',createdAt:'2026-11-06T18:30:41.000Z',objects:[{sha256:sha,bytes:3,object:'company/production/'+backup+'.media-'+sha,generation:'17',md5Hash:'A'.repeat(22)+'==',diskName:'61234567-1234-4234-8234-123456789abc.mp4'}]};
 assert.equal(mediaPlan(null,{bucket:'fixture-bucket'}),null);assert.equal(mediaPlan(good,{bucket:'fixture-bucket'}),good);
 const o=good.objects[0];
 for(const bad of [{...good,bucket:'other'},{...good,dataDir:'/etc'},{...good,dataDir:'/srv/synk/../etc'},{...good,objects:[{...o,object:'company/production/other.media-'+sha}]},{...good,objects:[{...o,generation:'x'}]},{...good,objects:[{...o,diskName:'../x.mp4'}]},{...good,objects:[o,o]},{...good,backup:'../x'}])
  assert.throws(()=>mediaPlan(bad,{bucket:'fixture-bucket'}),/MEDIA_PLAN_INVALID/);
});
test('studio media plan accepts a media bucket object of the same project named by its disk name (studio media cloud, 2026-11-16)',()=>{const {mediaPlan}=require('./backup.cjs'),sha='c'.repeat(64),backup='synk-workspace-2026-11-06T18-30-00-000Z',disk='61234567-1234-4234-8234-123456789abc.mp4';
 const plan={backup,bucket:'synk-company-backups-123456789012',dataDir:'/srv/synk/company',objects:[{sha256:sha,bytes:3,bucket:'synk-company-media-123456789012',object:'studio-media/'+disk,generation:'4242',md5Hash:'A'.repeat(22)+'==',diskName:disk}]};
 assert.equal(mediaPlan(plan,{bucket:plan.bucket}),plan);
 const o=plan.objects[0];assert.equal(mediaPlan({...plan,objects:[{...o,object:'studio-media/'+disk+'~2'}]},{bucket:plan.bucket}).objects[0].object,'studio-media/'+disk+'~2');
 for(const bad of [{...o,bucket:'synk-company-media-111111111111'},{...o,object:'studio-media/71234567-1234-4234-8234-123456789abc.mp4'},{...o,object:'studio-media/../x.mp4'},{...o,bucket:plan.bucket,object:'studio-media/'+disk},{...o,object:'company/production/'+backup+'.media-'+sha}])
  assert.throws(()=>mediaPlan({...plan,objects:[bad]},{bucket:plan.bucket}),/MEDIA_PLAN_INVALID/);
 // a backup bucket outside the project rule never takes media bucket objects
 assert.throws(()=>mediaPlan({...plan,bucket:'fixture-bucket'},{bucket:'fixture-bucket'}),/MEDIA_PLAN_INVALID/);
});
test('a reused media bucket file the PC trashed or emptied is uploaded again; every other source keeps the strict check',()=>{const source=fs.readFileSync(path.join(__dirname,'backup.cjs'),'utf8');
 // the fallback is limited to media bucket source keys and to a trashed or missing (404) Drive file
 assert.match(source,/if\(old&&sourceKey\.startsWith\('gcs\/synk-company-media-'\)\)\{let gone=false;try\{gone=\(await d\.meta\(old\.remoteId\)\)\.trashed===true;\}catch\(e\)\{if\(e\.message!=='DRIVE_HTTP_404'\)throw e;gone=true;\}/);
 assert.match(source,/if\(gone\)\{delete prior\[identity\];atomic\(ledgerfile,prior\);old=undefined;\}\}\n?\s*if\(old\)\{matches\(await d\.meta\(old\.remoteId\),old,dest,d\.auth\.email\);/);
});
test('studio media plan also accepts a bucket without a prefix',()=>{const {mediaPlan}=require('./backup.cjs'),sha='b'.repeat(64),backup='synk-workspace-2026-11-06T18-30-00-000Z';
 const plan={backup,bucket:'b',dataDir:'/srv/synk/company',objects:[{sha256:sha,bytes:1,object:backup+'.media-'+sha,generation:'1',md5Hash:'A'.repeat(22)+'==',diskName:'61234567-1234-4234-8234-123456789abc.mp4'}]};
 assert.equal(mediaPlan(plan,{bucket:'b'}),plan);assert.throws(()=>mediaPlan({...plan,objects:[{...plan.objects[0],object:'x'+backup+'.media-'+sha}]},{bucket:'b'}),/MEDIA_PLAN_INVALID/);
});
test('제2의 나 사진 버킷은 서버 사본에 0건이다 — 목록 SQL · 코드 두 겹, 원본 파일의 Storage 목록은 이 SQL 하나',()=>{const {STORAGE_EXCLUDED,STORAGE_LIST_SQL,storageToBackup}=require('./backup.cjs');
 assert.deepEqual([...STORAGE_EXCLUDED],['me2-intake','me2-media']);
 assert.match(STORAGE_LIST_SQL,/WHERE bucket_id NOT IN \('me2-intake','me2-media'\)/);
 const rows=[{bucket_id:'me2-intake',name:'a/b.jpg'},{bucket_id:'me2-media',name:'a/c.jpg'},{bucket_id:'learner-media',name:'voice/x.webm'},{bucket_id:'personal-media',name:'objects/y'}];
 const kept=storageToBackup(rows);assert.equal(kept.filter(o=>STORAGE_EXCLUDED.includes(o.bucket_id)).length,0);assert.deepEqual(kept.map(o=>o.bucket_id),['learner-media','personal-media']);
 const source=fs.readFileSync(path.join(__dirname,'backup.cjs'),'utf8');assert.equal((source.match(/FROM storage\.objects/g)||[]).length,1,'Storage 목록 SQL은 제외가 든 한 곳뿐이어야 한다');
 assert.equal((source.match(/storageToBackup\(await commandJson/g)||[]).length,2,'전후 목록 모두 제외를 거쳐야 한다');
});
test('금고 제외 표시(2026-11-11 결정 표 ①): 분류된 인물 본문과 인물 바이트를 품은 DR 묶음만 vault:false, 분류 없는 옛 판은 표시 없음',()=>{const {retentionPlan}=require('./backup.cjs'),a='a'.repeat(64),b='b'.repeat(64);
 const none=retentionPlan(undefined);assert.equal(none.classified,false);assert.equal(none.noVault.size,0);assert.equal(none.archiveNoVault,false);
 assert.equal(retentionPlan({classified:false,noVault:[],bytesIncluded:null}).archiveNoVault,false);
 const listed=retentionPlan({classified:true,noVault:[a],bytesIncluded:false});assert.deepEqual([...listed.noVault],[a]);assert.equal(listed.archiveNoVault,false);
 assert.equal(retentionPlan({classified:true,noVault:[a,b],bytesIncluded:true}).archiveNoVault,true);
 assert.equal(retentionPlan({classified:true,noVault:[],bytesIncluded:true}).archiveNoVault,false);
 const legacy=retentionPlan({classified:false,noVault:[a],bytesIncluded:true,legacyDeleted:2});assert.equal(legacy.classified,false);assert.equal(legacy.archiveNoVault,false);assert.equal(legacy.legacyDeleted,2);
 assert.throws(()=>retentionPlan({classified:true,noVault:[a],bytesIncluded:false,legacyDeleted:1}),/MEDIA_RETENTION_INVALID/,'옛 판 묘비가 있는데 분류 완료라고 하면 받지 않는다');
 assert.throws(()=>retentionPlan({classified:false,noVault:[],bytesIncluded:false,legacyDeleted:-1}),/MEDIA_RETENTION_INVALID/);
 for(const bad of [{classified:'yes',noVault:[],bytesIncluded:false},{classified:true,noVault:'all',bytesIncluded:false},{classified:true,noVault:['x'],bytesIncluded:false},{classified:true,noVault:[a,a],bytesIncluded:false},{classified:false,noVault:[a],bytesIncluded:false},{classified:true,noVault:[a],bytesIncluded:'no'}])
  assert.throws(()=>retentionPlan(bad),/MEDIA_RETENTION_INVALID/);
 const source=fs.readFileSync(path.join(__dirname,'backup.cjs'),'utf8');
 assert.match(source,/gcsReceipt:item,\.\.\.\(retention\.archiveNoVault\?\{vault:false\}:\{\}\)/,'DR 묶음 줄이 압축본 안 인물 바이트를 따라 표시돼야 한다');
 assert.match(source,/mediaSha256:o\.sha256,\.\.\.noVault\(o\)/,'영상 본문 줄이 분류를 따라 표시돼야 한다');
 assert.match(source,/kind:'media-retention',classified:retention\.classified/,'영수증에 분류 여부가 남아야 PC가 닫힌 쪽 규칙을 고른다');
});
test('서버 Drive 열쇠는 고정한 좁은 클라이언트이고 범위가 drive.file 하나여야 한다(2026-10-21 서버 열쇠 인계, 조사 · 라디오 노드 판에서 옮김)',async()=>{const {oauth}=require('./backup.cjs'),{assertRestrictedToken}=require('./oauth-policy.cjs');
 const C='narrow-fixture.apps.googleusercontent.com',CLASP='107294490549-fixture.apps.googleusercontent.com',DRIVE='https://www.googleapis.com/auth/drive.file',original=globalThis.fetch;
 const run=async(creds,clientId,info,infoOk=true)=>{const calls=[];globalThis.fetch=async(url,opt)=>{calls.push({url:String(url).split('?')[0],body:opt?.body?String(opt.body):''});if(url==='https://oauth2.googleapis.com/token')return {ok:true,status:200,json:async()=>({access_token:'test_fixture_only',expires_in:3600})};if(String(url).startsWith('https://oauth2.googleapis.com/tokeninfo?'))return {ok:infoOk,status:infoOk?200:400,json:async()=>info};throw Error('UNEXPECTED_URL');};
  try{return {token:await oauth(creds,'owner@example.test',clientId).token(),calls};}catch(e){return {error:e.message,calls};}finally{globalThis.fetch=original;}};
 const key=id=>({client_id:id,client_secret:'test_fixture_only',refresh_token:'test_fixture_only',type:'authorized_user'});
 let r=await run(key(C),C,{aud:C,scope:DRIVE});assert.equal(r.token,'test_fixture_only');assert.deepEqual(r.calls.map(x=>x.url),['https://oauth2.googleapis.com/token','https://oauth2.googleapis.com/tokeninfo']);
 assert.deepEqual([...new URLSearchParams(r.calls[0].body).keys()].sort(),['client_id','client_secret','grant_type','refresh_token'],'토큰 요청에는 열쇠의 세 값만 보낸다');
 r=await run(key(C),C,{issued_to:C,scope:DRIVE});assert.equal(r.token,'test_fixture_only');
 r=await run(key('other-fixture.apps.googleusercontent.com'),C,{aud:C,scope:DRIVE});assert.equal(r.error,'SERVER_OAUTH_CLIENT_MISMATCH');assert.equal(r.calls.length,1,'클라이언트가 다르면 tokeninfo까지 가지 않는다');
 r=await run(key(C),C,{aud:C,scope:DRIVE+' https://www.googleapis.com/auth/drive'});assert.equal(r.error,'SERVER_OAUTH_SCOPE_MISMATCH');
 r=await run(key(C),C,{aud:'other-fixture.apps.googleusercontent.com',scope:DRIVE});assert.equal(r.error,'SERVER_OAUTH_SCOPE_MISMATCH');
 r=await run(key(CLASP),CLASP,{aud:CLASP,scope:DRIVE});assert.equal(r.error,'SERVER_OAUTH_SCOPE_MISMATCH','clasp 클라이언트는 고정해도 받지 않는다');
 r=await run(key(C),C,{},false);assert.equal(r.error,'SERVER_OAUTH_CHECK_FAILED');
 r=await run(key(C),undefined,{});assert.equal(r.token,'test_fixture_only');assert.equal(r.calls.length,1,'고정한 클라이언트가 없으면 검사하지 않는다(설정의 requireRestrictedDrive가 이 경우를 막는다)');
 assert.deepEqual(assertRestrictedToken({aud:C,scope:DRIVE},C),[DRIVE]);for(const [info,id] of [[{aud:C,scope:''},C],[{aud:C,scope:DRIVE},''],[{aud:C,scope:DRIVE+' '+DRIVE},C]])assert.throws(()=>assertRestrictedToken(info,id),/SERVER_OAUTH_SCOPE_MISMATCH/);
});
test('backup.cjs가 여는 Drive 열쇠는 모두 좁은 클라이언트 검사를 거친다 — 11-01 영상 판처럼 이 줄이 빠진 판을 깔면 회사 노드에서 검사가 사라진다',()=>{const source=fs.readFileSync(path.join(__dirname,'backup.cjs'),'utf8');
 const calls=[...source.matchAll(/drive\(oauth\(([^)]*)\)\)/g)].map(m=>m[1]);assert.ok(calls.length>=4,'열쇠를 여는 자리가 줄었으면 이 시험을 다시 본다');for(const c of calls)assert.match(c,/,config\.restrictedClientId$/,c);
 assert.equal(source.split("need(!config.requireRestrictedDrive||config.restrictedClientId,'SERVER_OAUTH_CLIENT_REQUIRED')").length-1,2,'main과 execute 두 입구 모두 막는다');
 assert.match(source,/^const \{assertRestrictedToken\}=require\('\.\/oauth-policy\.cjs'\);$/m);
});
// 수집 서버 상태 사본(2026-12-03, docs/수집서버_24시간_설계.md 6-5): research 회차가 예비 노드 /srv/synk-collect의 cards/ · aliases.json · cases/ · state/만 싣는다.
// collect-capture.py의 ROOT · TOKEN 두 줄만 임시 폴더로 바꾼 사본을 이 PC의 파이썬으로 돌리고, 업로드 대신 받은 tar를 열어 본다.
const collectPython=process.platform==='win32'?'python':'python3';
function collectFixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-collect-capture-')),root=path.join(dir,'srv'),etc=path.join(dir,'etc'),token=path.join(etc,'push.token');fs.mkdirSync(etc);fs.writeFileSync(token,'TOKEN-SECRET');
 // Windows 작업본(core.autocrlf)은 이 파일을 CRLF로 풀어 둔다 — 줄을 찾아 바꾸기 전에 LF로 맞춘다(파이썬은 어느 쪽이든 읽는다)
 const source=fs.readFileSync(path.join(__dirname,'collect-capture.py'),'utf8').replace(/\r\n/g,'\n'),rootLine="\nROOT = '/srv/synk-collect'\n",tokenLine="\nTOKEN = '/etc/synk-collect/push.token'\n";assert.ok(source.includes(rootLine)&&source.includes(tokenLine),'ROOT · TOKEN 줄이 바뀌면 이 시험을 다시 본다');
 const script=path.join(dir,'collect-capture.py'),retoken=t=>fs.writeFileSync(script,source.replace(rootLine,'\nROOT = '+JSON.stringify(root)+'\n').replace(tokenLine,'\nTOKEN = '+JSON.stringify(t)+'\n'));retoken(token);
 const put=(rel,body)=>{const f=path.join(root,...rel.split('/'));fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,body);return f;};
 return {dir,root,token,put,retoken,options:{python:collectPython,script},done:()=>fs.rmSync(dir,{recursive:true,force:true})};}
function fakeBackup(before){const calls=[];return {calls,backup:async(sourceKey,version,reader,validate,extra)=>{calls.push({sourceKey,version,extra});if(before)before(calls.length);const parts=[];for await(const b of await reader())parts.push(b);const body=Buffer.concat(parts);calls.at(-1).body=body;if(validate)await validate({bytes:body.length,sha256:crypto.createHash('sha256').update(body).digest('hex')});return {sourceKey,version};}};}
function tarMembers(body,dir){const file=path.join(dir,'out.tar');fs.writeFileSync(file,body);const r=require('child_process').spawnSync(collectPython,['-I','-c','import json,sys,tarfile\nwith tarfile.open(sys.argv[1]) as t:print(json.dumps({m.name:t.extractfile(m).read().decode("utf8") for m in t.getmembers()}))',file],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);}
const checks=status=>status.sourceChecks.map(({checkedAt,...rest})=>rest);
test('수집 서버 사본은 cards/ · aliases.json · cases/ · state/만 싣고 push.token · raw/ · 링크 · 하위 폴더는 넣지 않는다',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 f.put('aliases.json','{"alias":1}');f.put('cards/contest.json','{"card":1}');f.put('cases/contest.jsonl','{"case":1}\n');f.put('state/lane-gpt.json','{"lane":"gpt"}');
 for(const rel of['raw/2026-12-03/r.json','inbox/i.json','judge/j.json','exports/contest/report.json','outbox/o.json','cards/.writing.json','cards/next.json.tmp','cards/sub/deep.json'])f.put(rel,'RAW-MARKER');
 fs.linkSync(f.token,path.join(f.root,'state','leak.json'));
 let linked=false;try{fs.symlinkSync(f.token,path.join(f.root,'cards','link.json'));linked=true;}catch(e){if(!['EPERM','EACCES'].includes(e.code))throw e;}
 const status={sourceChecks:[]},{backup,calls}=fakeBackup(),row=await collectStep(backup,status,f.options);
 assert.equal(calls.length,1);assert.equal(calls[0].sourceKey,'collect/state');assert.match(calls[0].version,/^[0-9a-f]{64}$/);assert.deepEqual(row,{sourceKey:'collect/state',version:calls[0].version});
 const members=tarMembers(calls[0].body,f.dir);
 assert.deepEqual(Object.keys(members).sort(),['RESTORE.json','manifest.json','snapshot/aliases.json','snapshot/cards/contest.json','snapshot/cases/contest.jsonl','snapshot/state/lane-gpt.json']);
 for(const[name,body]of Object.entries(members))assert.doesNotMatch(body,/TOKEN-SECRET|RAW-MARKER/,name);
 const manifest=JSON.parse(members['manifest.json']);assert.equal(manifest.sourceFingerprint,calls[0].version);assert.deepEqual(manifest.missing,[]);assert.equal(manifest.fileCount,4);
 assert.deepEqual(manifest.skipped,[...(linked?[{path:'cards/link.json',why:'LINK'}]:[]),{path:'cards/sub/',why:'NESTED_FOLDER'},{path:'state/leak.json',why:'MULTIPLE_LINKS'}]);
 assert.equal(calls[0].extra.fileCount,4);assert.equal(calls[0].extra.format,'tar');
 assert.deepEqual(checks(status),[{kind:'collect',result:'있음',present:true,fileCount:4,sourceBytes:manifest.sourceBytes,missing:[],skipped:linked?3:2}]);
 // The token file itself (one link) placed under state/ is recognised by its identity and skipped without being read.
 f.retoken(path.join(f.root,'state','lane-gpt.json'));const again=fakeBackup();await collectStep(again.backup,{sourceChecks:[]},f.options);
 const second=tarMembers(again.calls[0].body,f.dir);assert.equal(second['snapshot/state/lane-gpt.json'],undefined);assert.ok(JSON.parse(second['manifest.json']).skipped.some(x=>x.path==='state/lane-gpt.json'&&x.why==='PUSH_TOKEN'));
}finally{f.done();}});
test('수집 서버가 아직 없으면 실패가 아니라 「없음」으로 적고 올리지 않으며, 넷 가운데 하나라도 있으면 싣는다',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 const {backup,calls}=fakeBackup(),none={sourceChecks:[]};assert.equal(await collectStep(backup,none,f.options),null);assert.equal(calls.length,0);
 assert.deepEqual(checks(none),[{kind:'collect',result:'없음',present:false,missing:['aliases.json','cards/','cases/','state/']}]);
 fs.mkdirSync(path.join(f.root,'raw'),{recursive:true});const bare={sourceChecks:[]};assert.equal(await collectStep(backup,bare,f.options),null);assert.equal(calls.length,0);assert.equal(bare.sourceChecks[0].result,'없음');
 f.put('cards/one.json','{}');const some={sourceChecks:[]};await collectStep(backup,some,f.options);assert.equal(calls.length,1);
 assert.deepEqual(checks(some).map(({kind,result,missing,fileCount})=>({kind,result,missing,fileCount})),[{kind:'collect',result:'있음',missing:['aliases.json','cases/','state/'],fileCount:1}]);
}finally{f.done();}});
test('수집 서버 사본: 확인과 담기 사이에 바뀌면 처음부터 다시 하고 세 번째에도 바뀌면 멈춘다. 다른 실패는 다시 하지 않고 코드로 멈춘다',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 const card=f.put('cards/contest.json','{"v":0}');
 const once=fakeBackup(n=>{if(n===1)fs.writeFileSync(card,'{"v":1}');}),status={sourceChecks:[]};await collectStep(once.backup,status,f.options);
 assert.equal(once.calls.length,2);assert.notEqual(once.calls[0].version,once.calls[1].version);assert.equal(tarMembers(once.calls[1].body,f.dir)['snapshot/cards/contest.json'],'{"v":1}');assert.equal(status.sourceChecks.length,1);
 const always=fakeBackup(n=>fs.writeFileSync(card,JSON.stringify({v:n+1})));await assert.rejects(collectStep(always.backup,{sourceChecks:[]},f.options),/^Error: COLLECT_SOURCE_CHANGED$/);assert.equal(always.calls.length,3);
 const wrong={calls:0,backup:async(k,v,reader,validate)=>{wrong.calls++;for await(const b of await reader())void b;await validate({bytes:1,sha256:'0'.repeat(64)});}};
 await assert.rejects(collectStep(wrong.backup,{sourceChecks:[]},f.options),/^Error: COLLECT_CAPTURE_MISMATCH$/);assert.equal(wrong.calls,1);
 fs.rmSync(path.join(f.root,'cards'),{recursive:true});fs.writeFileSync(path.join(f.root,'cards'),'x');const stop=fakeBackup();
 await assert.rejects(collectStep(stop.backup,{sourceChecks:[]},f.options),/^Error: COLLECT_SOURCE_NOT_DIRECTORY$/);assert.equal(stop.calls.length,0);
}finally{f.done();}});
// 실제 backup()은 같은 sourceKey · 버전의 사본이 장부에 있으면 다시 뜨지 않고 그 사본을 쓴다. 이 흉내도 버전이 같으면 담기를 건너뛴다.
test('수집 서버 사본의 버전은 파일 · 누락 · 건너뜀을 모두 담아, 같은 버전의 사본을 다시 쓸 때도 상태 기록과 tar의 manifest가 맞는다(GPT collect-server-backend GD7)',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 const kept=new Map(),fresh=fakeBackup(),backup=async(sourceKey,version,reader,validate,extra)=>{if(kept.has(version))return {sourceKey,version,reused:true};const row=await fresh.backup(sourceKey,version,reader,validate,extra);kept.set(version,JSON.parse(tarMembers(fresh.calls.at(-1).body,f.dir)['manifest.json']));return row;};
 const run=async()=>{const status={sourceChecks:[]},row=await collectStep(backup,status,f.options),m=kept.get(row.version),[check]=status.sourceChecks;assert.deepEqual(m.missing,check.missing);assert.equal(m.skipped.length,check.skipped);assert.equal(m.fileCount,check.fileCount);return row;};
 f.put('cards/one.json','{}');const first=await run();
 fs.mkdirSync(path.join(f.root,'cases'));const second=await run();assert.notEqual(second.version,first.version,'파일이 그대로여도 빈 cases/가 생기면 새 사본');
 fs.mkdirSync(path.join(f.root,'cards','sub'));const third=await run();assert.notEqual(third.version,second.version,'새로 건너뛴 것이 생겨도 새 사본');
 const same=await run();assert.equal(same.version,third.version);assert.equal(same.reused,true,'바뀐 것이 없으면 그 사본을 그대로 쓴다');assert.equal(fresh.calls.length,3);
}finally{f.done();}});
test('수집 서버 사본: 담을 보통 파일이 열리지 않으면 그 파일을 뺀 채 성공하지 않고 COLLECT_FILE_UNREADABLE로 멈춘다(GPT collect-server-backend GD8)',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 f.put('cards/contest.json','{"card":1}');f.put('cards/other.json','{"card":2}');
 // 두 번 읽어도 같은 곳에서 I/O 오류가 나게 os.open만 바꿔 끼운다(Linux는 폴더 기준 이름, 이 PC는 전체 경로로 연다)
 const script=f.options.script,source=fs.readFileSync(script,'utf8'),main="\nif __name__ == '__main__':\n";assert.ok(source.includes(main),'main 줄이 바뀌면 이 시험을 다시 본다');
 fs.writeFileSync(script,source.replace(main,"\nimport errno\n_real_open = os.open\ndef _broken_open(target, flags, *args, **kwargs):\n    if str(target).endswith('contest.json'):\n        raise OSError(errno.EIO, 'I/O error')\n    return _real_open(target, flags, *args, **kwargs)\nos.open = _broken_open\n"+main));
 const {backup,calls}=fakeBackup(),status={sourceChecks:[]};
 await assert.rejects(collectStep(backup,status,f.options),/^Error: COLLECT_FILE_UNREADABLE$/);assert.equal(calls.length,0);assert.deepEqual(status.sourceChecks,[]);
}finally{f.done();}});
// 확인(inspect) 자체가 COLLECT_SOURCE_CHANGED로 끝나는 경우(파이썬의 두 번 읽기 대조가 안쪽 다섯 번 안에 맞지 않음)를 흉내 낸다: 셈 파일에 남은 수만큼 inspect가 그 코드로 끝난다.
function flakyInspect(f){const script=f.options.script,source=fs.readFileSync(script,'utf8'),main="\nif __name__ == '__main__':\n",count=path.join(f.dir,'inspect-changes');assert.ok(source.includes(main),'main 줄이 바뀌면 이 시험을 다시 본다');
 fs.writeFileSync(script,source.replace(main,"\n_real_collect = collect\ndef collect():\n    if sys.argv[1:2] == ['inspect']:\n        with open("+JSON.stringify(count)+") as counter:\n            left = int(counter.read() or 0)\n        if left > 0:\n            with open("+JSON.stringify(count)+", 'w') as counter:\n                counter.write(str(left - 1))\n            raise RuntimeError('COLLECT_SOURCE_CHANGED')\n    return _real_collect()\n"+main));
 const set=n=>fs.writeFileSync(count,String(n));set(0);return {set,left:()=>Number(fs.readFileSync(count,'utf8'))};}
test('수집 서버 사본: 확인(inspect)이 COLLECT_SOURCE_CHANGED로 끝나도 담기의 바뀜과 같은 세 번 안에서 확인부터 다시 하고, 다 쓰면 그 코드로 멈춘다(GPT collect-server-backend b GE5)',async()=>{const {collectStep}=require('./backup.cjs'),f=collectFixture();try{
 const card=f.put('cards/contest.json','{"v":0}'),inspect=flakyInspect(f);
 // 확인이 한 번 바뀌고 다음 확인에서 가라앉으면 사본을 뜬다
 inspect.set(1);const once=fakeBackup(),status={sourceChecks:[]};await collectStep(once.backup,status,f.options);
 assert.equal(inspect.left(),0);assert.equal(once.calls.length,1);assert.equal(status.sourceChecks.length,1);
 // 계속 바뀌면 세 번만 확인하고 멈춘다
 inspect.set(9);const always=fakeBackup();await assert.rejects(collectStep(always.backup,{sourceChecks:[]},f.options),/^Error: COLLECT_SOURCE_CHANGED$/);
 assert.equal(inspect.left(),6,'three inspections, no more');assert.equal(always.calls.length,0);
 // 확인의 바뀜과 담기의 바뀜은 세 번을 나눠 쓴다: 확인 두 번 + 담기 한 번이 바뀌면 네 번째로 가지 않고 멈춘다
 inspect.set(2);const shared=fakeBackup(n=>{if(n===1)fs.writeFileSync(card,'{"v":1}');});
 await assert.rejects(collectStep(shared.backup,{sourceChecks:[]},f.options),/^Error: COLLECT_SOURCE_CHANGED$/);assert.equal(shared.calls.length,1);assert.equal(inspect.left(),0);
}finally{f.done();}});
test('수집 서버 사본: 담기 프로세스를 띄우지 못해도(spawn의 error 이벤트) 백업 프로세스가 죽지 않고 COLLECT_CAPTURE_FAILED로 멈춰, 실패 상태와 영수증을 남기는 길로 간다(GPT collect-server-backend b GE6)',async()=>{
 const f=collectFixture(),cp=require('node:child_process'),real=cp.spawn,key=require.resolve('./backup.cjs'),kept=require.cache[key];
 // 확인(spawnSync)은 그대로 두고 담기(spawn)만 없는 실행 파일을 띄우게 한 backup.cjs 사본을 따로 읽는다. 자원 부족(EAGAIN)과 같은 길(error 이벤트 뒤 close)로 끝난다.
 let isolated;cp.spawn=(command,args,options)=>real(args.includes('capture')?path.join(f.dir,'no-such-python'):command,args,options);delete require.cache[key];
 try{isolated=require('./backup.cjs');}finally{cp.spawn=real;require.cache[key]=kept;}
 try{
  f.put('cards/contest.json','{"card":1}');const {backup,calls}=fakeBackup(),status={sourceChecks:[]};
  await assert.rejects(isolated.collectStep(backup,status,f.options),/^Error: COLLECT_CAPTURE_FAILED$/);
  assert.equal(calls.length,1);assert.deepEqual(status.sourceChecks,[]);
 }finally{f.done();}});
test('수집 서버 사본은 research 역할의 예비 서버 자동 조사 다음 · 백업 장치 자체 앞 한 곳에서만 돌고, 정해진 넷 밖의 이름을 열지 않으며 push.token은 stat으로만 본다',()=>{const source=fs.readFileSync(path.join(__dirname,'backup.cjs'),'utf8'),py=fs.readFileSync(path.join(__dirname,'collect-capture.py'),'utf8');
 const at=x=>source.indexOf(x),research=at("}else if(config.role==='research'){"),argon=at("status.sourceChecks.push({kind:'argon'"),step=at('await collectStep(backup,status);'),radio=at("}else if(config.role==='radio'){"),self=at("path.join(__dirname,'self-capture.py'),'inspect'");
 assert.ok(research>0&&research<argon&&argon<step&&step<radio&&radio<self,'research: 예비 서버 자동 조사 → 수집 서버 → 백업 장치 자체');assert.equal(source.split('await collectStep(').length-1,1);
 assert.match(py,/^DIRS = \('cards', 'cases', 'state'\)$/m);assert.match(py,/^FILES = \('aliases\.json',\)$/m);assert.doesNotMatch(py,/['"](raw|inbox|judge|exports|outbox)['"]/);
 assert.deepEqual(py.split(/\r?\n/).filter(x=>/\bTOKEN\b/.test(x)).map(x=>x.trim()),["TOKEN = '/etc/synk-collect/push.token'",'s = os.stat(TOKEN)  # stat only — the token is never opened']);
});
for(const file of ['argon-capture.test.py','evening-db.test.py'])test('예비 서버 자동 조사 복구 사본과 저녁 사본의 Python 단위 시험('+file+')이 이 Node 시험과 함께 돌고 모두 통과한다(교차 검수 CA1)',()=>{
 const r=require('child_process').spawnSync(collectPython,['-X','utf8','-B',path.join(__dirname,file)],{encoding:'utf8',timeout:300000});
 assert.equal(r.error,undefined,String(r.error));assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stderr,/^OK/m);
});
