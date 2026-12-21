import test from 'node:test';
import assert from 'node:assert/strict';
import { 큰견줌 } from '../../../../../tests/lib/큰견줌.cjs';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, access, symlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Store } from './store.mjs';
import { createMessenger } from '../../../../../tools/company-messenger/server.mjs';
import { backupWorkspace } from './workspace-backup.mjs';
import { MEDIA_READ_WINDOW_MS, mediaReadWindow } from './workspace-media.mjs';

test('workspace backup preserves identities, local attachments, media and Drive registry without original absolute paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'synk-workspace-backup-'));
  const companyDir = join(root, 'company'), messengerDir = join(root, 'messenger');
  let company, messenger;
  try {
    company = new Store(companyDir); messenger = createMessenger({ dataDir: messengerDir, port: 0 });
    const admin = company.createUser({ email: 'backup@example.test', name: '검증', role: 'admin' });
    const mediaName = '51234567-1234-4234-8234-123456789abc.mp4';
    company.put('studioMedia', 'media', { diskName: mediaName });
    const rightsRecord={projectId:'rights-backup-project',revision:1,records:[{targetId:'portfolio',status:'allowed',expiryMode:'date',expiresAt:'2026-10-20',evidence:'SYNTHETIC-ENCRYPTED-RIGHTS-EVIDENCE'}]};
    company.put('clientRights','rights-backup-project',{schema:1,projectId:'rights-backup-project',revision:1,ciphertext:company.encrypt(rightsRecord)});
    const usageRecord={projectId:'rights-backup-project',revision:1,records:[{id:'51234567-1234-4234-8234-123456789abc',targetId:'material:reference:51234567-1234-4234-8234-123456789abc',contextFingerprint:'a'.repeat(64),sourceFingerprint:'b'.repeat(64),status:'reference',label:'합성 원본',actorId:admin.id,actorName:admin.name,recordedAt:'2026-10-13T03:00:00Z'}]};
    company.put('clientMaterialUsage','rights-backup-project',{schema:1,projectId:'rights-backup-project',revision:1,ciphertext:company.encrypt(usageRecord)});
    company.put('clientTaskRechecks',admin.id,{userId:admin.id,entries:{'client:rights-backup-project:rights:portfolio':{date:'2026-10-18',fingerprint:'a'.repeat(64),overdueDates:[]}}});
    await mkdir(join(companyDir, 'studio-media')); await writeFile(join(companyDir, 'studio-media', mediaName), 'video fixture');
    messenger.db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run('m-user', 'backup', '검증', 'owner', 'unused', '2026-09-29');
    messenger.db.prepare('INSERT INTO channels (id,name,description,kind,pair_key,created_at) VALUES (?,?,?,?,?,?)').run('m-channel', '검증', '', 'channel', null, '2026-09-29');
    const attachment = '51234567-1234-4234-8234-123456789abc.bin';
    messenger.db.prepare('INSERT INTO files (id,channel_id,uploader_id,name,size,mime,disk_name,created_at) VALUES (?,?,?,?,?,?,?,?)').run('f1', 'm-channel', 'm-user', 'memo.txt', 7, 'text/plain', attachment, '2026-09-29');
    await writeFile(join(messengerDir, 'uploads', attachment), 'fixture');
    await writeFile(join(messengerDir, 'uploads', 'pending.upload'), 'not included');
    await writeFile(join(messengerDir, 'drive-storage.json'), '{"fixture":true}');
    const links = [{ companyUserId: admin.id, messengerUserId: 'm-user' }];
    await writeFile(join(companyDir, 'workspace-integration.json'), JSON.stringify({ messengerDataDir: messengerDir, identityLinks: links }));
    const target = await backupWorkspace({ destination: join(root, 'backups'), companyDataDir: companyDir });
    assert.equal(await readFile(join(target, 'COMPLETE'), 'utf8'), 'ok\n');
    assert.equal(await readFile(join(target, 'company', 'studio-media', mediaName), 'utf8'), 'video fixture');
    assert.equal(await readFile(join(target, 'messenger', 'uploads', attachment), 'utf8'), 'fixture');
    assert.deepEqual(await readdir(join(target, 'messenger', 'uploads')), [attachment]);
    assert.equal(await readFile(join(target, 'messenger', 'drive-storage.json'), 'utf8'), '{"fixture":true}');
    assert.deepEqual(await readFile(join(target, 'company', 'encryption.key')), await readFile(join(companyDir, 'encryption.key')));
    const manifest = JSON.parse(await readFile(join(target, 'integration-manifest.json'), 'utf8'));
    assert.deepEqual(manifest.identityLinks, links); assert.equal(manifest.mediaCount, 1); assert.equal(manifest.attachmentCount, 1);
    assert.ok(!JSON.stringify(manifest).includes(root));
    const restoredCompany=new Store(join(target,'company'));
    try{assert.deepEqual(restoredCompany.decrypt(restoredCompany.get('clientRights','rights-backup-project').ciphertext),rightsRecord);assert.deepEqual(restoredCompany.decrypt(restoredCompany.get('clientMaterialUsage','rights-backup-project').ciphertext),usageRecord);assert.deepEqual(restoredCompany.get('clientTaskRechecks',admin.id),company.get('clientTaskRechecks',admin.id));}finally{restoredCompany.close();}
    const restored = new DatabaseSync(join(target, 'messenger', 'messenger.sqlite'), { readOnly: true });
    try { assert.equal(restored.prepare('SELECT uploader_id FROM files').get().uploader_id, 'm-user'); } finally { restored.close(); }
  } finally {
    company?.close(); await messenger?.close();
    if (!root.startsWith(join(tmpdir(), 'synk-workspace-backup-'))) throw new Error('Unexpected cleanup location');
    await rm(root, { recursive: true, force: true });
  }
});

async function closedFixture(t) {
  const prefix='synk-workspace-backup-path-',root=await mkdtemp(join(tmpdir(),prefix)),companyDir=join(root,'company'),messengerDir=join(root,'messenger');
  t.after(async()=>{const actual=resolve(root);assert.ok(actual.startsWith(resolve(tmpdir())+sep)&&actual.split(sep).at(-1).startsWith(prefix));await rm(actual,{recursive:true,force:true});});
  const company=new Store(companyDir),messenger=createMessenger({dataDir:messengerDir,port:0});company.close();await messenger.close();
  await writeFile(join(companyDir,'workspace-integration.json'),JSON.stringify({messengerDataDir:messengerDir,identityLinks:[]}));
  return {root,companyDir,messengerDir};
}

test('workspace backup refuses data-directory destinations including resolved directory links before writing a backup',async t=>{
  const f=await closedFixture(t),link=join(f.root,'linked-company');await symlink(f.companyDir,link,'junction');
  const before=await readFile(join(f.companyDir,'company.sqlite'));
  for(const destination of [f.companyDir,join(f.companyDir,'backups'),f.messengerDir,join(link,'backups')])await assert.rejects(backupWorkspace({destination,companyDataDir:f.companyDir}),/운영 데이터 폴더 밖/);
  큰견줌(await readFile(join(f.companyDir,'company.sqlite')),before);await assert.rejects(access(join(f.companyDir,'backups')),{code:'ENOENT'});
});

test('invalid original key fails before any backup output and is never regenerated',async t=>{
  const f=await closedFixture(t),destination=join(f.root,'backups'),key=join(f.companyDir,'encryption.key');await writeFile(key,'synthetic-invalid-key');
  await assert.rejects(backupWorkspace({destination,companyDataDir:f.companyDir}),/원래 회사 암호화 키/);
  assert.equal(await readFile(key,'utf8'),'synthetic-invalid-key');await assert.rejects(access(destination),{code:'ENOENT'});
});

test('backup CLI sanitizes malformed private integration configuration without printing its value or source path',async t=>{
  const f=await closedFixture(t),privateValue='SYNTHETIC_PRIVATE_CONFIG_MUST_NOT_PRINT';await writeFile(join(f.companyDir,'workspace-integration.json'),'{"private":"'+privateValue+'" invalid');
  let failure;try{await promisify(execFile)(process.execPath,['--no-warnings',fileURLToPath(new URL('./workspace-backup.mjs',import.meta.url)),join(f.root,'backups')],{env:{...process.env,SYNK_COMPANY_DATA:f.companyDir}});}catch(error){failure=error;}
  assert.equal(failure?.code,2);assert.match(failure.stderr,/WORKSPACE_BACKUP_FAILED/);assert.equal(failure.stdout,'');assert.equal(failure.stderr.includes(privateValue),false);assert.equal(failure.stderr.includes(f.root),false);await assert.rejects(access(join(f.root,'backups')),{code:'ENOENT'});
});

async function mediaFixture(t) {
  const f=await closedFixture(t),company=new Store(f.companyDir);
  const first='61234567-1234-4234-8234-123456789abc.mp4',second='71234567-1234-4234-8234-123456789abc.png',twin='81234567-1234-4234-8234-123456789abc.mp4';
  try{company.put('studioMedia','one',{diskName:first});company.put('studioMedia','two',{diskName:second});company.put('socialMedia','three',{diskName:twin});}finally{company.close();}
  await mkdir(join(f.companyDir,'studio-media'));
  await writeFile(join(f.companyDir,'studio-media',first),'synthetic video body');await writeFile(join(f.companyDir,'studio-media',second),'synthetic image body');
  await writeFile(join(f.companyDir,'studio-media',twin),'synthetic video body');await writeFile(join(f.companyDir,'studio-media','unreferenced.mp4'),'never listed');
  const sha=value=>createHash('sha256').update(value).digest('hex');
  return {...f,names:[first,second,twin],expected:new Map([[first,sha('synthetic video body')],[second,sha('synthetic image body')],[twin,sha('synthetic video body')]])};
}

// Read window (PULSE roster images, 2026-11-23): a delete path may remove a file a day after it left the list, so every
// backup, a direct run included, must finish its live reads within MEDIA_READ_WINDOW_MS of starting or fail without COMPLETE.
test('a backup that runs past the read window fails before COMPLETE, in every media mode and at the end too', async t => {
  const f=await mediaFixture(t),start=Date.parse('2026-11-23T00:00:00.000Z');
  // Clock that stays at the start for the first `inside` calls, then jumps to the end of the window.
  const clock=inside=>{let calls=0;return ()=>++calls<=inside?start:start+MEDIA_READ_WINDOW_MS;};
  // 1: before the first media read · 4: after the three reads, before the list time · 5: after the list time, right before COMPLETE.
  const runs=[['copy',1],['both',1],['manifest',1],['copy',4],['manifest',4],['copy',5],['manifest',5]];
  for(const [mode,inside] of runs){
    const destination=join(f.root,'late-'+mode+'-'+inside);
    await assert.rejects(backupWorkspace({destination,companyDataDir:f.companyDir,media:mode,now:clock(inside)}),error=>error.code==='MEDIA_READ_WINDOW',mode+' '+inside);
    for(const name of await readdir(destination))await assert.rejects(access(join(destination,name,'COMPLETE')),{code:'ENOENT'});
  }
  // One millisecond inside the window at every check: the run completes.
  const target=await backupWorkspace({destination:join(f.root,'inside'),companyDataDir:f.companyDir,media:'manifest',now:(()=>{let calls=0;return ()=>start+(calls++?MEDIA_READ_WINDOW_MS-1:0);})()});
  assert.equal(await readFile(join(target,'COMPLETE'),'utf8'),'ok\n');
});

test('the read window fails on a broken clock, and a wall clock set back does not stretch it past the steady clock', () => {
  assert.throws(mediaReadWindow((()=>{let calls=0;return ()=>calls++?Number.NaN:0;})()),{code:'MEDIA_READ_WINDOW'});
  assert.doesNotThrow(mediaReadWindow((()=>{let calls=0;return ()=>calls++?-3600000:0;})()));
  const back=(()=>{let calls=0;return ()=>calls++?-2*86400000:0;})(),steady=(()=>{let calls=0;return ()=>calls++?MEDIA_READ_WINDOW_MS:0;})();
  assert.throws(mediaReadWindow(back,steady),{code:'MEDIA_READ_WINDOW'},'wall clock two days back, six real hours gone');
  assert.equal(MEDIA_READ_WINDOW_MS,6*3600000);
});

test('default copy backup keeps the old layout with no media list', async t => {
  const f=await mediaFixture(t),target=await backupWorkspace({destination:join(f.root,'backups'),companyDataDir:f.companyDir});
  assert.deepEqual((await readdir(join(target,'company','studio-media'))).sort(),[...f.names].sort());
  await assert.rejects(access(join(target,'media-manifest.json')),{code:'ENOENT'});
  const manifest=JSON.parse(await readFile(join(target,'integration-manifest.json'),'utf8'));
  assert.equal(manifest.mediaCount,3);assert.equal('mediaManifest' in manifest,false);assert.equal('mediaBytesIncluded' in manifest,false);
});

test('both and manifest backups list every referenced media file by sha256; manifest keeps no media bytes', async t => {
  const f=await mediaFixture(t);
  for(const mode of ['both','manifest']){
    const target=await backupWorkspace({destination:join(f.root,'backups-'+mode),companyDataDir:f.companyDir,media:mode});
    const list=JSON.parse(await readFile(join(target,'media-manifest.json'),'utf8')),manifest=JSON.parse(await readFile(join(target,'integration-manifest.json'),'utf8'));
    assert.equal(list.schema,'synk-workspace-media/v1');assert.equal(list.bytesIncluded,mode==='both');assert.equal(list.createdAt,manifest.createdAt);
    assert.deepEqual(list.files.map(file=>file.diskName).sort(),[...f.names].sort());
    for(const file of list.files){assert.equal(file.sha256,f.expected.get(file.diskName));assert.equal(file.bytes,20);}
    assert.equal(manifest.mediaCount,3);assert.equal(manifest.mediaManifest,'media-manifest.json');assert.equal(manifest.mediaBytesIncluded,mode==='both');
    if(mode==='both')assert.deepEqual((await readdir(join(target,'company','studio-media'))).sort(),[...f.names].sort());
    else await assert.rejects(access(join(target,'company','studio-media')),{code:'ENOENT'});
    const note=await readFile(join(target,'RESTORE.txt'),'utf8');assert.match(note,mode==='manifest'?/backup-media\.py hydrate/:/company\/studio-media에 있고/);
    assert.equal(await readFile(join(target,'COMPLETE'),'utf8'),'ok\n');
  }
});

test('a referenced media file missing from the live folder still fails the backup in every mode', async t => {
  const f=await mediaFixture(t);await rm(join(f.companyDir,'studio-media',f.names[1]));
  for(const media of ['copy','both','manifest'])await assert.rejects(backupWorkspace({destination:join(f.root,'missing-'+media),companyDataDir:f.companyDir,media}),{code:'ENOENT'});
  await assert.rejects(backupWorkspace({destination:join(f.root,'bad'),companyDataDir:f.companyDir,media:'bytes'}),/영상 백업 방식/);
});

test('backup CLI accepts only --media=both or --media=manifest after the folder', async t => {
  const f=await mediaFixture(t),cli=fileURLToPath(new URL('./workspace-backup.mjs',import.meta.url)),run=args=>promisify(execFile)(process.execPath,['--no-warnings',cli,...args],{env:{...process.env,SYNK_COMPANY_DATA:f.companyDir}});
  const out=await run([join(f.root,'cli'),'--media=manifest']),target=out.stdout.trim();
  assert.equal(JSON.parse(await readFile(join(target,'media-manifest.json'),'utf8')).bytesIncluded,false);
  for(const args of [[join(f.root,'cli2'),'--media=copy'],[join(f.root,'cli3'),'--media'],[join(f.root,'cli4'),'--media=manifest','extra']]){
    let failure;try{await run(args);}catch(error){failure=error;}
    assert.equal(failure?.code,2);assert.match(failure.stderr,/WORKSPACE_BACKUP_FAILED/);
  }
});

// 금고 제외(2026-11-11 결정 표 ①, 판 4 설계 11-2): 목록 백업은 인물 문서가 가진 본문의 sha256을 media-retention.json에 적는다.
test('listed backups name the persona-owned bodies for the vault filter; copy backups write no retention file', async t => {
  const f=await mediaFixture(t),company=new Store(f.companyDir);
  const photo='91234567-1234-4234-8234-123456789abc.jpg',face='a1234567-1234-4234-8234-123456789abc.png',shared='b1234567-1234-4234-8234-123456789abc.mp4';
  try{
    company.put('pulsePersonaSources','s1',{id:'s1',personaId:'p1',diskName:photo});
    company.put('pulsePersonaSources','s0',{id:'s0',personaId:'p0',diskName:null,deletedAt:'2026-11-11T00:00:00.000Z'});
    company.put('pulsePersonaRevisions','r1',{id:'r1',personaId:'p1',assets:[{id:'a1',diskName:face},{id:'a2',diskName:shared}]});
  }finally{company.close();}
  await writeFile(join(f.companyDir,'studio-media',photo),'synthetic persona photo');await writeFile(join(f.companyDir,'studio-media',face),'synthetic persona face');
  // 인물 판의 영상이 작업실 영상과 같은 바이트면(내용 기준) 그 본문도 금고에 넣지 않는다.
  await writeFile(join(f.companyDir,'studio-media',shared),'synthetic video body');
  const sha=value=>createHash('sha256').update(value).digest('hex');
  for(const mode of ['both','manifest']){
    const target=await backupWorkspace({destination:join(f.root,'retention-'+mode),companyDataDir:f.companyDir,media:mode});
    const raw=await readFile(join(target,'media-manifest.json')),list=JSON.parse(raw),retention=JSON.parse(await readFile(join(target,'media-retention.json'),'utf8')),manifest=JSON.parse(await readFile(join(target,'integration-manifest.json'),'utf8'));
    assert.equal(retention.schema,'synk-workspace-media-retention/v1');assert.equal(retention.createdAt,list.createdAt);assert.equal(retention.manifestSha256,sha(raw));
    assert.deepEqual(retention.noVault,[sha('synthetic persona photo'),sha('synthetic persona face'),sha('synthetic video body')].sort());
    assert.ok(retention.noVault.every(hash=>list.files.some(file=>file.sha256===hash)));
    assert.equal(manifest.mediaRetention,'media-retention.json');assert.equal(manifest.mediaCount,list.files.length);assert.equal(list.files.length,6);
    assert.match(await readFile(join(target,'RESTORE.txt'),'utf8'),/media-retention\.json은 금고 사본을 고를 때만/);
  }
  const copy=await backupWorkspace({destination:join(f.root,'retention-copy'),companyDataDir:f.companyDir});
  await assert.rejects(access(join(copy,'media-retention.json')),{code:'ENOENT'});
  assert.equal('mediaRetention' in JSON.parse(await readFile(join(copy,'integration-manifest.json'),'utf8')),false);
});

// 11-11 GPT GA1: 지운 인물의 묘비 해시(deletion.noVault)와 같은 바이트의 작업실 파일도 금고 제외 — 목록 안의 본문만 싣는다.
test('a deleted persona keeps its bodies out of the vault through same-byte project files', async t => {
  const f=await mediaFixture(t),company=new Store(f.companyDir);
  const sha=value=>createHash('sha256').update(value).digest('hex');
  try{company.put('pulsePersonas','gone',{id:'gone',status:'deleted',deletedAt:'2026-11-11T00:00:00.000Z',deletion:{reason:'origin_retired',noVault:[sha('synthetic image body'),'f'.repeat(64),'not-a-hash']},pendingUnlink:[]});
    company.put('pulsePersonaSources','s-gone',{id:'s-gone',personaId:'gone',diskName:null,deletedAt:'2026-11-11T00:00:00.000Z'});}finally{company.close();}
  const target=await backupWorkspace({destination:join(f.root,'retention-gone'),companyDataDir:f.companyDir,media:'manifest'});
  const list=JSON.parse(await readFile(join(target,'media-manifest.json'),'utf8')),retention=JSON.parse(await readFile(join(target,'media-retention.json'),'utf8'));
  assert.deepEqual(retention.noVault,[sha('synthetic image body')],'묘비 해시와 같은 작업실 본문 — 목록에 없는 해시는 싣지 않는다');
  assert.equal(retention.legacyDeleted,0,'해시 기록이 있는 묘비는 옛 판 묘비가 아니다');
  assert.ok(retention.noVault.every(hash=>list.files.some(file=>file.sha256===hash)));
});

// 11-11: 인물은 두고 판 파일 하나만 뺀(remove_asset) 본문의 해시(인물 문서 removedNoVault)와 같은 바이트의 작업실 파일도 금고 제외.
test('a draft file removed from a living persona keeps its bytes out of the vault', async t => {
  const f=await mediaFixture(t),company=new Store(f.companyDir);
  const sha=value=>createHash('sha256').update(value).digest('hex');
  try{company.put('pulsePersonas','alive',{id:'alive',status:'reference_making',removedNoVault:[sha('synthetic image body'),'e'.repeat(64),'not-a-hash']});}finally{company.close();}
  const target=await backupWorkspace({destination:join(f.root,'retention-removed'),companyDataDir:f.companyDir,media:'manifest'});
  const retention=JSON.parse(await readFile(join(target,'media-retention.json'),'utf8'));
  assert.deepEqual(retention.noVault,[sha('synthetic image body')],'뺀 판 파일과 같은 작업실 본문 — 목록에 없는 해시는 싣지 않는다');
  assert.equal(retention.legacyDeleted,0,'살아 있는 인물은 옛 판 묘비로 세지 않는다');
});

test('listed backups without persona documents write an empty vault filter', async t => {
  const f=await mediaFixture(t),target=await backupWorkspace({destination:join(f.root,'retention-none'),companyDataDir:f.companyDir,media:'manifest'});
  const retention=JSON.parse(await readFile(join(target,'media-retention.json'),'utf8'));
  assert.deepEqual(retention.noVault,[]);assert.equal(retention.schema,'synk-workspace-media-retention/v1');assert.equal(retention.legacyDeleted,0);
});

test('a persona deleted before the retention rule (no hash record) is counted so the Drive copy reports the split as incomplete', async t => {
  const f=await mediaFixture(t),company=new Store(f.companyDir);
  try{company.put('pulsePersonas','old',{id:'old',status:'deleted',deletedAt:'2026-11-11T00:00:00.000Z',deletion:{confirmedAt:'2026-11-11T00:00:00.000Z'}});
    company.put('pulsePersonas','stuck',{id:'stuck',status:'deleting',pendingUnlink:[]});
    company.put('pulsePersonas','new',{id:'new',status:'deleted',deletedAt:'2026-11-12T00:00:00.000Z',deletion:{noVault:[]}});
    company.put('pulsePersonas','live',{id:'live',status:'ready'});}finally{company.close();}
  const target=await backupWorkspace({destination:join(f.root,'retention-legacy'),companyDataDir:f.companyDir,media:'both'});
  assert.equal(JSON.parse(await readFile(join(target,'media-retention.json'),'utf8')).legacyDeleted,2);
});

// 작업실 영상 클라우드(2026-11-16 설계 3판): 장부가 verified인 영상은 라이브 파일을 읽지 않고 media-cloud.json에 적는다.
test('verified cloud media are listed in media-cloud.json without reading the live file; both is lowered to manifest; copy keeps the other bodies',async t=>{
  const f=await closedFixture(t),company=new Store(f.companyDir);
  const evicted='91234567-1234-4234-8234-123456789abc.mp4',local='a1234567-1234-4234-8234-123456789abc.png',bytes=Buffer.from('cloud body'),sha=createHash('sha256').update(bytes).digest('hex');
  try{
    company.put('studioMedia','e',{diskName:evicted});company.put('studioMedia','l',{diskName:local});
    company.put('studioMediaCloud',evicted,{diskName:evicted,state:'verified',bucket:'synk-company-media-931078180935',object:'studio-media/'+evicted,generation:'1777',bytes:bytes.length,sha256:sha,md5:createHash('md5').update(bytes).digest('base64')});
  }finally{company.close();}
  await mkdir(join(f.companyDir,'studio-media'),{recursive:true});await writeFile(join(f.companyDir,'studio-media',local),'local body');
  // the evicted body is not on disk at all: a backup that read it would fail
  for(const media of ['manifest','both']){
    const target=await backupWorkspace({destination:join(f.root,'backups-'+media),companyDataDir:f.companyDir,media});
    const list=JSON.parse(await readFile(join(target,'media-manifest.json'),'utf8')),cloud=JSON.parse(await readFile(join(target,'media-cloud.json'),'utf8')),integration=JSON.parse(await readFile(join(target,'integration-manifest.json'),'utf8'));
    assert.equal(list.bytesIncluded,false,media);assert.deepEqual(list.files.map(x=>x.diskName).sort(),[evicted,local].sort());
    assert.equal(list.files.find(x=>x.diskName===evicted).sha256,sha);
    assert.deepEqual(cloud.files,[{diskName:evicted,sha256:sha,bytes:bytes.length,bucket:'synk-company-media-931078180935',object:'studio-media/'+evicted,generation:'1777',md5:createHash('md5').update(bytes).digest('base64')}]);
    assert.equal(cloud.manifestSha256,createHash('sha256').update(await readFile(join(target,'media-manifest.json'))).digest('hex'));
    assert.equal(integration.mediaCloud,'media-cloud.json');assert.equal(integration.mediaBytesIncluded,false);assert.equal(integration.mediaModeLowered,media==='both'?true:undefined);
    await assert.rejects(access(join(target,'company','studio-media',evicted)),{code:'ENOENT'});
    if(media==='both')await assert.rejects(access(join(target,'company','studio-media',local)),{code:'ENOENT'});
    assert.match(await readFile(join(target,'RESTORE.txt'),'utf8'),/미디어 버킷/);
  }
  const copied=await backupWorkspace({destination:join(f.root,'backups-copy'),companyDataDir:f.companyDir});
  assert.equal(await readFile(join(copied,'company','studio-media',local),'utf8'),'local body');
  await assert.rejects(access(join(copied,'company','studio-media',evicted)),{code:'ENOENT'});await assert.rejects(access(join(copied,'media-manifest.json')),{code:'ENOENT'});
  assert.equal(JSON.parse(await readFile(join(copied,'media-cloud.json'),'utf8')).files[0].diskName,evicted);
});

test('with no verified ledger row a listed backup writes no media-cloud.json and names none, exactly as before',async t=>{
  const f=await closedFixture(t),company=new Store(f.companyDir),name='c1234567-1234-4234-8234-123456789abc.png';
  try{company.put('studioMedia','p',{diskName:name});company.put('studioMediaCloud',name,{diskName:name,state:'conflict'});}finally{company.close();}
  await mkdir(join(f.companyDir,'studio-media'),{recursive:true});await writeFile(join(f.companyDir,'studio-media',name),'local body');
  for(const media of ['manifest','both','copy']){
    const target=await backupWorkspace({destination:join(f.root,'plain-'+media),companyDataDir:f.companyDir,media});
    await assert.rejects(access(join(target,'media-cloud.json')),{code:'ENOENT'},media);
    const integration=JSON.parse(await readFile(join(target,'integration-manifest.json'),'utf8'));
    assert.equal(Object.hasOwn(integration,'mediaCloud'),false,media);assert.equal(Object.hasOwn(integration,'mediaModeLowered'),false,media);
    if(media!=='copy')assert.equal(integration.mediaBytesIncluded,media==='both');
    assert.doesNotMatch(await readFile(join(target,'RESTORE.txt'),'utf8'),/미디어 버킷/);
  }
});

test('a ledger row with a bucket or object outside the rule stops the backup before writing COMPLETE',async t=>{
  const f=await closedFixture(t),company=new Store(f.companyDir),name='b1234567-1234-4234-8234-123456789abc.mp4';
  try{company.put('studioMedia','x',{diskName:name});company.put('studioMediaCloud',name,{diskName:name,state:'verified',bucket:'other-bucket',object:'studio-media/'+name,generation:'1',bytes:1,sha256:'0'.repeat(64),md5:'x'});}finally{company.close();}
  await assert.rejects(backupWorkspace({destination:join(f.root,'backups'),companyDataDir:f.companyDir,media:'manifest'}),/클라우드 장부/);
});
