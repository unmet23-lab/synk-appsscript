'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const publisher = require('../tools/lib/sns-publisher.js');
const { createRegistration, registerPublication, recordAndRegister, invokeTalk } = require('../tools/lib/sns-dm-registration.js');
const dirs = [];
afterEach(() => {
  for (const directory of dirs.splice(0)) {
    assert(path.resolve(directory).startsWith(path.resolve(publisher.REPO_ROOT, 'tmp') + path.sep));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
const done = { ok: true, state: 'registered', routing_code: 'D0123', catchup_verified: true };
test('approved DM opening mode accepts existing text/resource choices and rejects any other mode before handoff',()=>{
  const f=fixture();
  const normalize=require('../tools/lib/sns-dm.js').normalizeDm;
  const value=JSON.parse(fs.readFileSync(path.join(f.dir,'01-test-instagram','원고.json'),'utf8')).dm;
  assert.equal(normalize({...value,opening_mode:'resource'}).opening_mode,'resource');
  assert.equal(normalize({...value,opening_mode:'text'}).opening_mode,'text');
  assert.throws(()=>normalize({...value,opening_mode:'unknown'}),/첫 메시지/);
});
function engine() {
  let status = null, stage = null;
  const handoff = { publication_hash: 'a'.repeat(64), post_url: 'https://www.instagram.com/p/Fixture/', campaign: { account_id: '100001', resource: { url: 'https://synk.im/builds/manual/' } } };
  const calls = [];
  const options = {
    readHandoff: () => structuredClone(handoff), invoke: async input => { calls.push(input); return done; },
    loadStatus: () => status, saveStatus: value => { status = structuredClone(value); },
    journalStage: () => stage, clock: () => '2026-10-20T01:00:00.000Z',
  };
  return { options, handoff, calls, run: () => createRegistration(options).run(), status: () => status, stage: value => { stage = value; } };
}
function fixture() {
  const base = path.join(publisher.REPO_ROOT, 'tmp');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'sns-dm-auto-test-')); dirs.push(dir);
  const folder = path.join(dir, '01-test-instagram'); fs.mkdirSync(folder);
  const accounts = path.join(dir, 'accounts.json'), plan = path.join(dir, 'plan.json');
  const raw = { id: '01-test-instagram', platform: 'instagram', title: '확정 게시물', caption: '승인된 본문',
    dm: { account_id: '100001', title: '확정 자료', keyword: '자료', message: '승인된 자료입니다.', duration_mode: 'evergreen', ends_at: null,
      opening_mode: 'resource', resource: { kind: 'url', url: 'https://synk.im/builds/manual/', folder_id: 'fixture_post_folder', library_root: 'fixture_library_root' } } };
  fs.writeFileSync(accounts, JSON.stringify({ accounts: { 'test-instagram': { platform: 'instagram', handle: '@fixture', publisher: 'direct-after-connection', connection: 'fixture' } } }));
  fs.writeFileSync(path.join(folder, '원고.json'), JSON.stringify(raw));
  fs.writeFileSync(path.join(folder, 'upload-1.png'), 'synthetic image bytes');
  publisher.buildPlan({ root: dir, accountsFile: accounts, outputFile: plan });
  const approve = () => publisher.approvePlan(plan, ['01-test-instagram'], '게시·자료·문구 승인', { readCredentialImpl: () => null });
  const stateRoot = path.join(dir, 'private');
  return { dir, folder, plan, approve, stateRoot, item: '01-test-instagram', url: 'https://www.instagram.com/reel/Fixture/' };
}

test('approved browser receipt continues through registration, and replay does not register or publish again', async () => {
  const f = fixture(); f.approve(); let calls = 0;
  const options = { stateRoot: f.stateRoot, invoke: async input => { calls++; assert.equal(input.apply, true); return done; } };
  const first = await recordAndRegister(f.plan, f.item, f.url, '실제 게시 URL 확인', options);
  assert.equal(first.recorded, true); assert.equal(first.state, 'browser-published'); assert.equal(first.dm.state, 'registered');
  const receiptBefore = fs.readFileSync(first.resultFile, 'utf8');
  const second = await recordAndRegister(f.plan, f.item, f.url, '같은 게시 확인', options);
  assert.equal(second.dm.reused, true); assert.equal(calls, 1);
  assert.equal(fs.readFileSync(first.resultFile, 'utf8'), receiptBefore);
  assert.equal(fs.readdirSync(f.stateRoot).filter(name => name.endsWith('.lock')).length, 0);
});
test('unapproved, modified media, changed DM source or a different actual post never reaches registration', async t => {
  for (const kind of ['unapproved', 'media', 'dm', 'post']) await t.test(kind, async () => {
    const f = fixture(); if (kind !== 'unapproved') f.approve();
    if (kind === 'media') fs.appendFileSync(path.join(f.folder, 'upload-1.png'), 'changed');
    if (kind === 'dm') { const p = JSON.parse(fs.readFileSync(f.plan)); p.items[0].dm.resource.url = 'https://synk.im/changed/'; fs.writeFileSync(f.plan, JSON.stringify(p)); }
    if (kind === 'post') publisher.recordInstagramPublication(f.plan, f.item, 'https://www.instagram.com/p/Other/', '이전 게시 확인');
    let calls = 0;
    await assert.rejects(recordAndRegister(f.plan, f.item, f.url, '확인', { stateRoot: f.stateRoot, invoke: async () => { calls++; return done; } }));
    assert.equal(calls, 0);
  });
});
test('registration failure preserves successful publication and does not leak provider failure content', async () => {
  const f = fixture(); f.approve();
  const result = await recordAndRegister(f.plan, f.item, f.url, '확인', { stateRoot: f.stateRoot, invoke: async () => { throw Error('access_token=PRIVATE'); } });
  assert.equal(result.recorded, true); assert.equal(result.dm.state, 'retry_later'); assert.equal(result.dm.reason, 'talk_unconfirmed');
  assert.equal(JSON.parse(fs.readFileSync(result.resultFile)).items[f.item].state, 'browser-published');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|access_token/);
  for (const file of fs.readdirSync(f.stateRoot)) assert.doesNotMatch(fs.readFileSync(path.join(f.stateRoot, file), 'utf8'), /PRIVATE|access_token/);
});
test('lost outcome is handed back to the Talk CLI, which settles it from the folder; only a safe reason code is kept', async () => {
  const f = engine(); f.options.invoke = async input => { f.calls.push(input); if (f.calls.length === 1) throw Error('disconnect token=PRIVATE'); return { ok: false, state: 'retry_later', reason: 'upload_recheck_wait', note: 'PRIVATE' }; };
  assert.deepEqual(await f.run(), { ok: false, state: 'retry_later', reason: 'talk_unconfirmed', automatic_retry: false });
  assert.deepEqual(await f.run(), { ok: false, state: 'retry_later', reason: 'upload_recheck_wait', automatic_retry: false });
  assert.deepEqual(f.status(), { fingerprint: f.status().fingerprint, state: 'retry_later', reason: 'upload_recheck_wait', updatedAt: '2026-10-20T01:00:00.000Z' });
  assert.deepEqual(f.calls, [{ apply: true }, { apply: true }]);
});
test('lost completion resumes through the same CLI and completes existing catch-up', async () => {
  const f = engine(); f.options.invoke = async input => { f.calls.push(input); throw Error('timeout'); };
  await f.run();
  f.options.invoke = async input => { f.calls.push(input); return done; };
  assert.equal((await f.run()).state, 'registered');
  assert.deepEqual(f.calls, [{ apply: true }, { apply: true }]);
});
test('a person-only conflict keeps its reason, and an unsafe reason is dropped', async () => {
  const f = engine(); f.options.invoke = async () => ({ ok: false, state: 'needs_reconciliation', reason: 'manifest_conflict' });
  assert.equal((await f.run()).reason, 'manifest_conflict'); assert.equal(f.status().reason, 'manifest_conflict');
  const g = engine(); g.options.invoke = async () => ({ ok: false, state: 'weird_state', reason: 'Bearer PRIVATE' });
  assert.deepEqual(await g.run(), { ok: false, state: 'needs_reconciliation', automatic_retry: false }); assert.equal(g.status().reason, undefined);
});
test('known pending catch-up, sync or retry resumes through the same CLI and only complete catch-up is success', async t => {
  for (const state of ['awaiting_sync', 'pending_catchup', 'retry_later']) await t.test(state, async () => {
    const f = engine(); f.options.invoke = async input => { f.calls.push(input); return f.calls.length === 1 ? { ok: false, state } : done; };
    assert.equal((await f.run()).state, state); assert.equal((await f.run()).state, 'registered');
    assert.deepEqual(f.calls, [{ apply: true }, { apply: true }]);
  });
});
test('ambiguous success without catch-up confirmation is not a completed registration', async () => {
  const f = engine(); f.options.invoke = async () => ({ ok: true, state: 'registered', routing_code: 'D0123' });
  assert.equal((await f.run()).state, 'needs_reconciliation');
});
test('changing approval after an unfinished attempt stops before applying again', async () => {
  const f = engine(); f.options.invoke = async input => { f.calls.push(input); return { ok: false, state: 'awaiting_sync' }; };
  await f.run(); f.handoff.publication_hash = 'b'.repeat(64);
  await assert.rejects(f.run(), /다릅니다/); assert.deepEqual(f.calls, [{ apply: true }]);
});
test('same plan cannot have two concurrent registration processes', async () => {
  const f = fixture(); f.approve(); publisher.recordInstagramPublication(f.plan, f.item, f.url, '확인');
  let release, started;
  const wait = new Promise(resolve => { started = resolve; }), hold = new Promise(resolve => { release = resolve; });
  const options = { stateRoot: f.stateRoot, invoke: async () => { started(); await hold; return done; } };
  const first = registerPublication(f.plan, f.item, options); await wait;
  const second = await registerPublication(f.plan, f.item, options);
  assert.equal(second.state, 'registration_locked'); release(); assert.equal((await first).state, 'registered');
});
test('dead-process lock recovery hands the unknown outcome to the Talk CLI (which judges it from the folder)',async()=>{
  const f=fixture();f.approve();publisher.recordInstagramPublication(f.plan,f.item,f.url,'확인');
  await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,invoke:async()=>{throw Error('lost outcome');}});
  const name=fs.readdirSync(f.stateRoot).find(n=>n.endsWith('.status.json')).replace(/\.status\.json$/,'.lock');
  const lock=path.join(f.stateRoot,name);fs.writeFileSync(lock,JSON.stringify({pid:2147483647,startedAt:new Date().toISOString()}));
  fs.unlinkSync(path.join(f.stateRoot,name.replace(/\.lock$/,'.status.json')));
  const calls=[];const result=await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,invoke:async value=>{calls.push(value);return {ok:false,state:'retry_later',reason:'upload_recheck_wait'};}});
  assert.equal(result.state,'retry_later');assert.deepEqual(calls,[{apply:true}]);assert.equal(fs.existsSync(lock),false);
  const again=await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,invoke:async value=>{calls.push(value);return done;}});
  assert.equal(again.state,'registered');assert.deepEqual(calls,[{apply:true},{apply:true}]);
});
test('the dedicated Drive key reaches the Talk CLI as a private temporary registry that is removed afterwards',async t=>{
  const { uploadRegistryFrom } = require('../tools/lib/sns-dm-registration.js');
  const f=fixture();f.approve();publisher.recordInstagramPublication(f.plan,f.item,f.url,'확인');
  const keyFile=path.join(f.dir,'drive-oauth.json'),talk=path.join(f.dir,'talk');
  const key={client_id:'fixture-client',client_secret:'fixture-secret',refresh_token:'fixture-refresh',email:'Owner@Example.com',scope:'https://www.googleapis.com/auth/drive'};
  fs.writeFileSync(keyFile,JSON.stringify(key));
  fs.mkdirSync(path.join(talk,'tools'),{recursive:true});
  const seen=path.join(f.dir,'seen.json');
  fs.writeFileSync(path.join(talk,'tools','synkbrief-publication.js'),
    "const fs=require('fs');const a=process.argv.slice(2);const r=a[a.indexOf('--registry')+1];fs.writeFileSync("+JSON.stringify(seen)+",JSON.stringify({path:r,body:JSON.parse(fs.readFileSync(r,'utf8'))}));"+
    "console.log(JSON.stringify({ok:true,state:'registered',routing_code:'D0444',catchup_verified:true}));");
  const result=await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,talkRoot:talk,live:true,uploadKeyFile:keyFile});
  assert.equal(result.routing_code,'D0444');
  const got=JSON.parse(fs.readFileSync(seen,'utf8'));
  assert.equal(path.dirname(got.path),f.stateRoot);assert.equal(fs.existsSync(got.path),false);
  assert.deepEqual(got.body.connections,[{id:'dm-upload',email:'owner@example.com',credentials:{client_id:'fixture-client',client_secret:'fixture-secret',refresh_token:'fixture-refresh'}}]);
  await t.test('narrow, broken or missing keys fall back to the messenger connection',()=>{
    const out=path.join(f.stateRoot,'probe.registry.json');
    for(const bad of [{...key,scope:'https://www.googleapis.com/auth/drive.readonly'},{...key,refresh_token:''},{...key,email:''}]){
      fs.writeFileSync(keyFile,JSON.stringify(bad));assert.equal(uploadRegistryFrom(keyFile,out),null);}
    fs.writeFileSync(keyFile,'{broken');assert.equal(uploadRegistryFrom(keyFile,out),null);
    assert.equal(uploadRegistryFrom(path.join(f.dir,'none.json'),out),null);assert.equal(uploadRegistryFrom(null,out),null);
    assert.equal(fs.existsSync(out),false);
  });
});
test('legacy lock without a verifiable PID stays locked and reports its exact recovery location',async()=>{
  const f=fixture();f.approve();publisher.recordInstagramPublication(f.plan,f.item,f.url,'확인');
  await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,invoke:async()=>{throw Error('lost');}});
  const name=fs.readdirSync(f.stateRoot).find(n=>n.endsWith('.status.json')).replace(/\.status\.json$/,'.lock'),lock=path.join(f.stateRoot,name);
  fs.writeFileSync(lock,'');let calls=0;
  const result=await registerPublication(f.plan,f.item,{stateRoot:f.stateRoot,invoke:async()=>{calls++;return done;}});
  assert.equal(result.state,'registration_locked');assert.equal(result.lockPath,lock);assert.equal(calls,0);assert.equal(fs.readFileSync(lock,'utf8'),'');
});
test('child adapter calls the existing CLI without a shell and preserves literal paths', async () => {
  const f = fixture(), script = path.join(f.dir, 'CLI fixture $() &.cjs');
  fs.writeFileSync(script, "const a=process.argv.slice(2); if(!a.includes('--운영')||!a.includes('--apply')||!a.includes('fixture & $(literal)'))process.exit(9); console.error('private diagnostic'); console.log(JSON.stringify({ok:true,state:'registered',routing_code:'D0123',catchup_verified:true}));");
  assert.deepEqual(await invokeTalk({ script, publisherRoot: f.dir, planFile: f.plan, itemId: 'fixture & $(literal)', registry: path.join(f.dir, 'registry.json'), journal: path.join(f.dir, 'journal.json'), live: true }, { apply: true }), done);
});

test('child adapter passes the data repository to the Talk CLI without changing the publisher code root', async () => {
  const f = fixture(), script = path.join(f.dir, 'env-check.cjs'), data = path.join(f.dir, 'data repo');
  fs.writeFileSync(script, "const a=process.argv.slice(2),root=a[a.indexOf('--publisher-root')+1];if(process.env.SYNK_SNS_PUBLISHER_ROOT!==" + JSON.stringify(path.resolve(data)) + ")process.exit(9);if(root!==" + JSON.stringify(f.dir) + ")process.exit(8);console.log(JSON.stringify({ok:true,state:'registered',routing_code:'D0123',catchup_verified:true}));");
  assert.deepEqual(await invokeTalk({ script, publisherRoot: f.dir, repoRoot: data, planFile: f.plan, itemId: 'x', registry: path.join(f.dir, 'registry.json'), journal: path.join(f.dir, 'journal.json'), live: false }, { apply: true }), done);
});

// ── GB1 · CB6 — 운영 사본 데이터 저장소 + git 밖 미디어 읽기 전용 보조 저장소 ─────────────────
test('locateRepoFile reads only plain files from the media fallback root and refuses links or redirected folders', () => {
  const f = fixture();
  const repo = path.join(f.dir, 'ops'), shared = path.join(f.dir, 'shared');
  fs.mkdirSync(path.join(repo, 'media'), { recursive: true });
  fs.mkdirSync(path.join(shared, 'media'), { recursive: true });
  fs.writeFileSync(path.join(shared, 'media', 'final.mp4'), 'shared bytes');
  assert.equal(publisher.locateRepoFile('media/final.mp4', repo, shared), fs.realpathSync(path.join(shared, 'media', 'final.mp4')));
  assert.equal(publisher.locateRepoFile('media/final.mp4', repo, null), path.join(repo, 'media', 'final.mp4'));
  // 운영 사본에 있으면 운영 사본 파일이 먼저다
  fs.writeFileSync(path.join(repo, 'media', 'final.mp4'), 'ops bytes');
  assert.equal(publisher.locateRepoFile('media/final.mp4', repo, shared), path.join(repo, 'media', 'final.mp4'));
  // 보조 저장소의 링크 파일 · 링크 폴더(뿌리 안을 가리켜도)는 쓰지 않는다
  fs.writeFileSync(path.join(f.dir, 'outside.mp4'), 'outside');
  try {
    fs.symlinkSync(path.join(f.dir, 'outside.mp4'), path.join(shared, 'media', 'link.mp4'));
    assert.equal(publisher.locateRepoFile('media/link.mp4', repo, shared), path.join(repo, 'media', 'link.mp4'));
  } catch (e) { if (process.platform !== 'win32' || e.code !== 'EPERM') throw e; }
  fs.symlinkSync(path.join(shared, 'media'), path.join(shared, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(publisher.locateRepoFile('alias/final.mp4', repo, shared), path.join(repo, 'alias', 'final.mp4'));
  assert.throws(() => publisher.locateRepoFile('../outside.mp4', repo, shared), /잘못된 상대 경로/);
});

// 운영 사본(repo)에는 git 추적 원고(metadata)만 있고, git 밖 미디어는 보조 저장소에만 있는 실환경을 재현한다
function opsCopy(f, item, { metadata = true } = {}) {
  const repo = path.join(f.dir, 'ops'); fs.mkdirSync(repo, { recursive: true });
  if (metadata) for (const dep of item.dependencies.filter(d => !publisher.isMediaRole(d.role))) {
    const target = path.join(repo, dep.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, dep.path), target);
  }
  return repo;
}

test('approved plan media missing from the data repository is verified from the fallback root with the same publication hash', () => {
  const f = fixture(); const plan = f.approve();
  const item = plan.items[0];
  const repo = opsCopy(f, item);
  assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null }).map(x => x.replace(/^.*\//, '')), ['upload-1.png: 사라짐']);
  assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: publisher.REPO_ROOT }), []);
  const accounts = publisher.loadAccounts(path.join(f.dir, 'accounts.json')).accounts;
  assert.equal(publisher.publicationHash(item, accounts['test-instagram'], null, { repoRoot: repo, mediaFallbackRoot: publisher.REPO_ROOT }),
    item.approval.publicationHash);
  // 보조 저장소에서 읽은 파일 내용이 바뀌면 그대로 「내용 변경」
  const media = path.join(publisher.REPO_ROOT, item.dependencies.find(d => d.role === 'image').path);
  fs.appendFileSync(media, '!');
  assert.match(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: publisher.REPO_ROOT }).join(), /내용 변경/);
});

// GA1 — git 추적 원고(metadata)는 보조 저장소로 폴백하지 않는다. 운영 사본에서 원고.json이 지워졌으면 공용 작업본 원고로 통과시키지 않는다
test('git-tracked draft metadata never falls back to the media root and stays missing in the data repository', () => {
  const f = fixture(); const plan = f.approve();
  const item = plan.items[0];
  const repo = opsCopy(f, item, { metadata: false });
  const changed = publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: publisher.REPO_ROOT });
  assert.deepEqual(changed.map(x => x.replace(/^.*\//, '')), ['원고.json: 사라짐']);
  const metadata = item.dependencies.find(d => d.role === 'metadata');
  assert.equal(publisher.locateDependencyFile(metadata, repo, publisher.REPO_ROOT), path.join(repo, metadata.path));
  const image = item.dependencies.find(d => d.role === 'image');
  assert.equal(publisher.locateDependencyFile(image, repo, publisher.REPO_ROOT), fs.realpathSync(path.join(publisher.REPO_ROOT, image.path)));
  const accounts = path.join(f.dir, 'accounts.json');
  assert.throws(() => publisher.dmPublicationHandoff(f.plan, f.item, { repoRoot: repo, mediaFallbackRoot: publisher.REPO_ROOT, accountsFile: accounts }), /사라짐|승인/);
});

// GA2 — 실제 업로드(어댑터)도 승인 검사와 같은 규칙으로 git 밖 미디어를 보조 저장소에서 연다(승인 통과 뒤 ENOENT 불일치 제거)
test('publishing adapters open approved media from the fallback root the same way approval verification does', async () => {
  const f = fixture();
  const repo = path.join(f.dir, 'ops data'), shared = path.join(f.dir, 'shared data');
  fs.mkdirSync(path.join(repo, 'media'), { recursive: true });
  fs.mkdirSync(path.join(shared, 'media'), { recursive: true });
  fs.writeFileSync(path.join(shared, 'media', 'cover.png'), 'shared cover bytes');
  const script = `
    const publisher = require(${JSON.stringify(path.join(publisher.CODE_ROOT, 'tools', 'lib', 'sns-publisher.js'))});
    const sent = [];
    const fetchImpl = async (url, init) => {
      if (init.body instanceof FormData) sent.push(Buffer.from(await init.body.get('photo').arrayBuffer()).toString('utf8'));
      return new Response(JSON.stringify({ ok: true, result: { message_id: sent.length + 1 } }), { status: 200 });
    };
    publisher.telegramPublish({ images: ['media/cover.png'], title: 't', text: 'body' }, { chatId: '1', handle: '@x' }, { botToken: 'T' }, { fetchImpl })
      .then(() => { console.log(JSON.stringify({ sent, mediaPath: publisher.resolveMediaPath('media/cover.png') })); }, (e) => { console.error(e.message); process.exit(3); });`;
  const env = { ...process.env, SYNK_SNS_PUBLISHER_ROOT: repo, SYNK_SNS_MEDIA_FALLBACK_ROOT: shared };
  const { execFileSync } = require('node:child_process');
  const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { env, encoding: 'utf8' }));
  assert.deepEqual(out.sent, ['shared cover bytes']);
  assert.equal(out.mediaPath, fs.realpathSync(path.join(shared, 'media', 'cover.png')));
});

test('registration finds drive-storage and media in the fallback root and hands both roots to the Talk CLI', async () => {
  const f = fixture(); f.approve();
  const repo = path.join(f.dir, 'ops'), shared = path.join(f.dir, 'shared'), talk = path.join(f.dir, 'talk');
  fs.mkdirSync(repo);
  const plan = JSON.parse(fs.readFileSync(f.plan, 'utf8'));
  // GA5 — 운영 사본(repo)에는 git 추적 원고 · 계정 설정이, 보조 저장소에는 git 밖 미디어만 있다(accountsFile을 따로 주지 않는다)
  for (const relative of [...plan.items[0].dependencies.filter(d => !publisher.isMediaRole(d.role)).map(d => d.path), plan.accountsFile]) {
    const target = path.join(repo, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, relative), target);
  }
  for (const dep of plan.items[0].dependencies.filter(d => publisher.isMediaRole(d.role))) {
    const target = path.join(shared, dep.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(publisher.REPO_ROOT, dep.path), target);
  }
  const registry = path.join(shared, 'tools', 'company-messenger', 'data', 'drive-storage.json');
  fs.mkdirSync(path.dirname(registry), { recursive: true });
  fs.writeFileSync(registry, '{}');
  fs.mkdirSync(path.join(talk, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(talk, 'tools', 'synkbrief-publication.js'),
    "const a=process.argv.slice(2);" +
    "if(a[a.indexOf('--registry')+1]!==" + JSON.stringify(registry) + ")process.exit(7);" +
    "if(process.env.SYNK_SNS_PUBLISHER_ROOT!==" + JSON.stringify(path.resolve(repo)) + ")process.exit(8);" +
    "if(process.env.SYNK_SNS_MEDIA_FALLBACK_ROOT!==" + JSON.stringify(path.resolve(shared)) + ")process.exit(9);" +
    "console.log(JSON.stringify({ok:true,state:'registered',routing_code:'D0321',catchup_verified:true}));");
  // 게시 확인 기록은 이미 있는 상태(계획 파일이 이 시험의 빈 운영 사본 밖이라 먼저 코드 위치 기준으로 남긴다)
  publisher.recordInstagramPublication(f.plan, f.item, f.url, '게시 확인');
  // 운영 사본 계정 설정 · 원고와 보조 저장소 미디어로 실제 인계가 통과한다
  const handoff = publisher.dmPublicationHandoff(f.plan, f.item, { repoRoot: repo, mediaFallbackRoot: shared });
  assert.equal(handoff.post_url, 'https://www.instagram.com/p/Fixture/');
  const result = await recordAndRegister(f.plan, f.item, f.url, '운영 사본 회차 등록',
    { repoRoot: repo, mediaFallbackRoot: shared, talkRoot: talk, stateRoot: f.stateRoot, live: false });
  assert.deepEqual([result.dm.state, result.dm.routing_code], ['registered', 'D0321']);
  // 보조 저장소에 원고만 있고 운영 사본 원고가 사라지면 인계하지 않는다(GA1)
  fs.rmSync(path.join(repo, plan.items[0].dependencies.find(d => d.role === 'metadata').path));
  assert.throws(() => publisher.dmPublicationHandoff(f.plan, f.item, { repoRoot: repo, mediaFallbackRoot: shared }), /사라짐/);
});

test('child environments carry the fallback root, and an explicit null isolates an inherited one', () => {
  const { talkEnv } = require('../tools/lib/sns-dm-registration.js');
  const { preparationEnv } = require('../tools/lib/릴스DM계획.js');
  const base = { SYNK_SNS_MEDIA_FALLBACK_ROOT: '/inherited', KEEP: '1' };
  assert.equal(talkEnv('/data', '/shared', base).SYNK_SNS_MEDIA_FALLBACK_ROOT, path.resolve('/shared'));
  assert.equal('SYNK_SNS_MEDIA_FALLBACK_ROOT' in talkEnv('/data', null, base), false);
  assert.equal(talkEnv('/data', undefined, base).SYNK_SNS_MEDIA_FALLBACK_ROOT, '/inherited');
  assert.equal(preparationEnv('/data', '/shared', base).SYNK_SNS_MEDIA_FALLBACK_ROOT, path.resolve('/shared'));
  assert.equal(preparationEnv('/data', '/shared', base).SYNK_SNS_PUBLISHER_ROOT, path.resolve('/data'));
  assert.equal('SYNK_SNS_MEDIA_FALLBACK_ROOT' in preparationEnv('/data', null, base), false);
  assert.equal(talkEnv('/data', null, base).KEEP, '1');
  // GA3 — 대소문자만 다른 상속 키(Windows)도 격리 · 지정 때 모두 지운다
  const mixed = { Synk_Sns_Media_Fallback_Root: '/inherited-a', synk_sns_media_fallback_root: '/inherited-b', synk_sns_publisher_root: '/old', KEEP: '1' };
  for (const env of [talkEnv('/data', null, mixed), preparationEnv('/data', null, mixed)]) {
    assert.deepEqual(Object.keys(env).filter(k => k.toLowerCase() === 'synk_sns_media_fallback_root'), []);
    assert.deepEqual(Object.keys(env).filter(k => k.toLowerCase() === 'synk_sns_publisher_root'), ['SYNK_SNS_PUBLISHER_ROOT']);
  }
  for (const env of [talkEnv('/data', '/shared', mixed), preparationEnv('/data', '/shared', mixed)]) {
    assert.deepEqual(Object.keys(env).filter(k => k.toLowerCase() === 'synk_sns_media_fallback_root'), ['SYNK_SNS_MEDIA_FALLBACK_ROOT']);
  }
});

test('registration exceptions keep a short reason for reconciliation without raw provider output', async () => {
  const f = fixture(); f.approve();
  const result = await recordAndRegister(f.plan, f.item, f.url, '실제 게시 URL 확인',
    { stateRoot: f.stateRoot, readHandoff: () => { throw new Error('DM 승인·게시물이 바뀌었습니다.'); } });
  assert.equal(result.dm.state, 'registration_blocked');
  assert.equal(result.dm.error, 'DM 승인·게시물이 바뀌었습니다.');
});

// GA4 · CA1 — fs · JSON 원시 예외(비공개 경로 포함)는 고정 문구로 바꿔 돌려준다
test('raw filesystem or JSON exceptions before registration never leak private paths in the returned error', async () => {
  const f = fixture(); f.approve();
  const secretPath = path.join(f.dir, 'SECRET-학생-이름', 'private.json');
  for (const thrown of [
    Object.assign(new Error(`ENOENT: no such file or directory, open '${secretPath}'`), { code: 'ENOENT' }),
    new SyntaxError(`Unexpected token } in JSON at position 3 (${secretPath})`),
    new Error('DM 승인·게시물이 바뀌었습니다. ' + secretPath),
  ]) {
    const result = await recordAndRegister(f.plan, f.item, f.url, '확인', { stateRoot: f.stateRoot, readHandoff: () => { throw thrown; } });
    assert.equal(result.dm.state, 'registration_blocked');
    assert.equal(result.dm.error, '등록 전 확인에 실패했어요.');
    assert.doesNotMatch(JSON.stringify(result), /SECRET|private\.json|ENOENT|position/);
  }
  const { safeRegistrationError } = require('../tools/lib/sns-dm-registration.js');
  assert.equal(safeRegistrationError(new Error('기존 Talk 등록 도구와 비공개 Google 연결을 확인해 주세요.')), '기존 Talk 등록 도구와 비공개 Google 연결을 확인해 주세요.');
  assert.equal(safeRegistrationError('문자열 예외'), '등록 전 확인에 실패했어요.');
});

// GA1(r2) — 구형 릴스 DM 곁 파일 의존(dm-folder-override)은 기본(수동 --게시확인 · --DM등록재개)에서 바이트 변경을 잡고,
// 자료 폴더를 직접 대조하는 자동 경로가 ignoreLegacyDmFolderOverride: true를 명시할 때만 뺀다
test('legacy dm-folder-override dependency is verified by default and skipped only with an explicit opt-out', () => {
  const repo = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'legacy-dm-override-'));
  try {
    const rel = 'docs/마케팅/ep/게시/01-a/dm-폴더.json';
    fs.mkdirSync(path.join(repo, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), '{"folder_id":"A"}\n');
    const sha256 = require('node:crypto').createHash('sha256').update('{"folder_id":"A"}\n').digest('hex');
    const item = { dependencies: [{ role: publisher.LEGACY_DM_FOLDER_OVERRIDE_ROLE, path: rel, sha256 }] };
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null }), []);
    fs.writeFileSync(path.join(repo, rel), '{"folder_id":"B"}\n');
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null }), [`${rel}: 내용 변경`]);
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null, ignoreLegacyDmFolderOverride: 1 }), [`${rel}: 내용 변경`]);
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null, ignoreLegacyDmFolderOverride: true }), []);
    fs.rmSync(path.join(repo, rel));
    assert.deepEqual(publisher.verifyDependencies(item, { repoRoot: repo, mediaFallbackRoot: null }), [`${rel}: 사라짐`]);
  } finally { fs.rmSync(repo, { recursive: true, force: true }); }
});
