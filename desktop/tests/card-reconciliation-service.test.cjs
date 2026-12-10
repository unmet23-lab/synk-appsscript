'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createCardReconciliation, processCardTask, createLocalVolumeCheck, readSelectedFile, queryOpenVolume } = require('../src/card-reconciliation-service.cjs');

const binding = { owner:'member-A', generation:'login-1' };
const current = () => true;

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('allowed member and current window are required before a native selection', async () => {
  let account = null, dialogs = 0;
  const service = createCardReconciliation({
    getBinding: () => account,
    pick: async () => { dialogs++; return { canceled:true }; }
  });
  assert.equal((await service.request('select', 'member-A', 'statement', current)).code, 'SIGN_IN_REQUIRED');
  account = binding;
  assert.equal((await service.request('select', 'member-B', 'statement', current)).code, 'AUTH_CHANGED');
  assert.equal((await service.request('select', 'member-A', 'statement', () => false)).code, 'AUTH_CHANGED');
  assert.equal((await service.request('select', 'member-A', 'arbitrary', current)).code, 'INVALID_INPUT');
  assert.equal(dialogs, 0);
  const canceled = await service.request('select', 'member-A', 'receipt', current);
  assert.equal(canceled.canceled, true);
  assert.equal(canceled.report, null);
  assert.equal(dialogs, 1);
});

test('only the same verified login retains completed selections across token renewal', async () => {
  for (const renewal of [binding,{owner:'member-B',generation:'login-1'},{...binding,generation:'login-2'},null]) {
    let verified = binding, renewing = null, picks = 0;
    const service = createCardReconciliation({
      getBinding:() => verified, getRenewingBinding:() => renewing,
      pick:async () => { picks++; return {canceled:false,filePaths:[path.join(os.tmpdir(),'synthetic.csv')]}; },
      run:async () => ({records:['fixture'],state:{ok:true,statementFiles:1,report:{items:[]}}})
    });
    assert.equal((await service.request('select',binding.owner,'statement',current)).statementFiles,1);
    verified = null;
    renewing = renewal;
    service.sync();
    for (const action of ['status','select','compare']) {
      assert.deepEqual(await service.request(action,binding.owner,'statement',current),
        {ok:false,code:renewal?.owner === binding.owner ? 'AUTH_RENEWING' : 'SIGN_IN_REQUIRED'});
    }
    assert.equal(picks,1);
    verified = binding;
    renewing = null;
    const restored = await service.request('status',binding.owner,null,current);
    assert.equal(restored.statementFiles,renewal === binding ? 1 : 0);
  }
});

test('first visit during a verified renewal asks the same member to retry without opening a file', async () => {
  const service = createCardReconciliation({
    getBinding:() => null, getRenewingBinding:() => binding,
    pick:() => assert.fail('no file picker during renewal')
  });
  for (const action of ['status','select','compare','clear']) {
    assert.deepEqual(await service.request(action,binding.owner,'statement',current),{ok:false,code:'AUTH_RENEWING'});
  }
  assert.deepEqual(await service.request('status','member-B',null,current),{ok:false,code:'SIGN_IN_REQUIRED'});
});

test('a picker interrupted by same-member renewal can be retried without signing in again', async () => {
  let verified = binding, renewal = null, reads = 0;
  const pending = deferred();
  const service = createCardReconciliation({
    getBinding:() => verified, getRenewingBinding:() => renewal, pick:() => pending.promise,
    run:async () => { reads++; return {records:[],state:{ok:true}}; }
  });
  const selecting = service.request('select',binding.owner,'statement',current);
  verified = null;
  renewal = binding;
  service.sync();
  assert.equal((await service.request('status','another-member',null,current)).code,'SIGN_IN_REQUIRED');
  verified = binding;
  renewal = null;
  service.sync();
  pending.resolve({canceled:false,filePaths:[path.join(os.tmpdir(),'synthetic.csv')]});
  assert.equal((await selecting).code,'AUTH_RENEWING');
  assert.equal(reads,0);
  assert.equal((await service.request('select',binding.owner,'statement',current)).ok,true);
  assert.equal(reads,1);
});

test('sign-out and sign-in during an open picker prevents reading even when the same user returns', async () => {
  let account = binding, runs = 0;
  const pending = deferred();
  const service = createCardReconciliation({
    getBinding:() => account, pick:() => pending.promise, run:async () => { runs++; }
  });
  const opening = service.request('select', 'member-A', 'statement', current);
  account = null;
  service.sync();
  account = {...binding, generation:'login-2'};
  service.sync();
  pending.resolve({canceled:false, filePaths:['unread.csv']});
  assert.equal((await opening).code, 'AUTH_CHANGED');
  assert.equal(runs, 0);
  assert.equal((await service.request('status', account.owner, null, current)).report, null);
});

test('clear, owner changes, and navigation invalidate work already in flight', async () => {
  for (const change of ['clear', 'account', 'window']) {
    let account = binding, frame = true;
    const started = deferred(), finish = deferred();
    const service = createCardReconciliation({
      getBinding:() => account,
      pick:async () => ({canceled:false, filePaths:[path.join(os.tmpdir(), 'private.csv')]}),
      run:async (_job, signal) => {
        started.resolve(signal);
        await finish.promise;
        return { records:['private'], state:{report:{secret:'old account'}} };
      }
    });
    const importing = service.request('select', account.owner, 'statement', () => frame);
    const signal = await started.promise;
    assert.equal((await service.request('compare', account.owner, null, current)).code, 'CARD_BUSY');
    if (change === 'clear') await service.request('clear', account.owner, null, current);
    else if (change === 'account') { account = {owner:'member-B',generation:'login-B'}; service.sync(); }
    else frame = false;
    if (change !== 'window') assert.equal(signal.aborted, true);
    finish.resolve();
    assert.equal((await importing).code, 'AUTH_CHANGED');
    assert.equal((await service.request('status', account.owner, null, current)).report, null);
  }
});

const header = '거래일,가맹점명,종류,금액,통화,출처,상태,거래ID,주문번호,원거래일,서비스\n';
const issuer = header +
  '2026-08-10,Fixture Store,청구,1100,KRW,카드명세,청구확정,C1,ORDER1,,\n' +
  '2026-08-12,Fixture Store,환불,300,KRW,카드명세,환불확정,C2,ORDER1,2026-08-10,\n' +
  '2026-08-13,Fixture Store,청구,1100,KRW,카드명세,승인대기,C3,ORDER2,,\n';
const merchant = header +
  '2026-08-10,Fixture Store,청구,1000,KRW,영수증,결제완료,R1,ORDER1,,Fixture Service\n' +
  '2026-08-12,Fixture Store,환불,300,KRW,영수증,환불완료,R2,ORDER1,2026-08-10,Fixture Service\n';

test('real file parser and worker compare receipts locally, deduplicate, reload, preserve results on errors and clear', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'solio-card-test-'));
  const file = name => path.join(folder,name);
  const files = ['statement.csv','receipt.csv','another.csv','invalid.csv','fresh.csv','renamed.xlsx'].map(file);
  t.after(async () => { for (const name of files) await fs.rm(name,{force:true}); await fs.rmdir(folder); });
  await fs.writeFile(files[0], issuer);
  await fs.writeFile(files[1], merchant);
  await fs.writeFile(files[2], issuer);
  await fs.writeFile(files[3], issuer.replace('1100,KRW','x,KRW'));
  await fs.writeFile(files[4], issuer.replaceAll('Fixture Store', 'Fresh Store'));
  await fs.writeFile(files[5], issuer);
  let selection, account = binding;
  const service = createCardReconciliation({ getBinding:() => account, pick:async () => selection });
  const call = (name, role) => service.request(name, account.owner, role, current);
  selection = {canceled:false,filePaths:[files[0],files[2]]};
  const first = await call('select','statement');
  assert.equal(first.ok, true, first.code);
  assert.equal(first.statementFiles, 1);
  assert.equal(first.statementRows, 2);
  assert.equal(first.pending, 1);
  selection = {canceled:false,filePaths:[files[1]]};
  const complete = await call('select','receipt');
  assert.equal(complete.ok, true, complete.code);
  assert.deepEqual(complete.report.items.map(item => [item.chargeDifference,item.refundAmount,item.refundStatus]), [[100,300,'반영']]);
  assert.equal(JSON.stringify(complete).includes(folder), false);
  assert.equal(JSON.stringify(complete).includes('ORDER1'), false);
  assert.deepEqual(await call('compare'), complete);
  selection = {canceled:true,filePaths:[]};
  assert.deepEqual(await call('select','receipt'), {...complete,canceled:true});
  for (const batch of [[files[1]], [files[4],files[3]], [files[3]]]) {
    selection = {canceled:false,filePaths:batch};
    assert.equal((await call('select','statement')).code, 'CARD_INVALID_ROWS');
    assert.deepEqual(await call('status'), complete);
  }
  selection = {canceled:false,filePaths:[files[5]]};
  assert.equal((await call('select','statement')).code, 'CARD_FORMAT');
  assert.deepEqual(await call('status'), complete);
  await fs.writeFile(files[1], merchant.replace('1000,KRW','900,KRW'));
  selection = {canceled:false,filePaths:[files[1]]};
  const refreshed = await call('select','receipt');
  assert.equal(refreshed.receiptFiles, 1);
  assert.equal(refreshed.report.items[0].chargeDifference, 200);
  account = {owner:'member-B',generation:'other'};
  service.sync();
  assert.equal((await call('status')).statementFiles, 0);
  assert.equal((await call('clear')).report, null);
});

test('five-column receipts display their merchant in the customer app and keep numbered labels in the CLI', async () => {
  const {parseCardFile} = require('../src/card-statement-input.cjs');
  const {reconcile} = require('../src/card-reconcile.cjs');
  const bytes = Buffer.from('거래일,가맹점명,종류,금액,통화\n2026-08-10,Fixture A,청구,1000,KRW\n2026-08-10,Fixture B,청구,1000,KRW\n');
  const {rows} = parseCardFile({name:'fixture.csv', bytes, role:'receipt'});
  const {state} = await processCardTask({records:[], paths:['fixture.csv'], role:'receipt'},
    {read:async () => bytes, parseCardFile, reconcile});
  assert.deepEqual(state.report.items.map(item => item.label), ['FIXTURE A', 'FIXTURE B']);
  assert.deepEqual(reconcile([], [], rows).items.map(item => item.label), ['영수증 1', '영수증 2']);
});

test('budgets reject a multi-file batch before comparing and do not accumulate an excessive row total', async () => {
  const read = async name => Buffer.from(name);
  const parseCardFile = async () => ({rows:[],pending:11000,invalid:0});
  const reconcile = () => { throw Error('should not run'); };
  await assert.rejects(processCardTask({records:[],paths:Array.from({length:65},(_,n)=>String(n)),role:'statement'},
    {read:async () => assert.fail('Too many files must be rejected before reading'),parseCardFile,reconcile}),{code:'CARD_LIMIT'});
  await assert.rejects(processCardTask({records:[],paths:['one','two'],role:'statement'},
    {read,parseCardFile,reconcile}),{code:'CARD_LIMIT'});
});
test('native picker capabilities cannot select UNC, device, or URL resources', async () => {
  let calls = 0;
  const remote = ['https://example.invalid/a.csv', 'file:///C:/a.csv', String.raw`\\\\server\\share\\a.csv`,
    String.raw`\\\\?\\C:\\a.csv`, String.raw`\\\\.\\pipe\\a.csv`, '//server/a.csv'];
  if (process.platform === 'win32') remote.push('C:/tmp/NUL.csv','C:/tmp/one.csv:secret.csv');
  else remote.push('/dev/zero','/proc/self/mem');
  for (const name of remote) {
    const service = createCardReconciliation({
      getBinding:() => binding, pick:async () => ({canceled:false,filePaths:[name]}),
      run:async () => { calls++; }
    });
    assert.deepEqual(await service.request('select', binding.owner, 'statement', current), {ok:false,code:'CARD_READ'});
  }
  assert.equal(calls,0);
});

test('renderer bridge exposes only fixed card operations and omits caller-provided file paths', async () => {
  const vm = require('node:vm');
  let api;
  const requests = [];
  const electron = {contextBridge:{exposeInMainWorld:(_name, value) => { api=value; }},
    ipcRenderer:{on:() => {}, invoke:(...args) => { requests.push(args); return Promise.resolve({ok:true}); }}};
  const preload = await fs.readFile(path.join(__dirname,'../src/preload.cjs'),'utf8');
  vm.runInNewContext(preload, {require:name=>{ assert.equal(name,'electron'); return electron; }});
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(requests.splice(0), [['synk:auth-key']]);
  const card = api.cardReconciliation;
  assert.deepEqual(Object.keys(card).sort(), ['clear','compare','select','status']);
  await card.status(binding.owner, 'not-a-path');
  await card.select('statement',binding.owner,'not-a-path');
  await card.compare(binding.owner,'not-a-path');
  await card.clear(binding.owner,'not-a-path');
  assert.equal((await card.select('not-a-path',binding.owner)).code,'INVALID_INPUT');
  assert.deepEqual(requests, [
    ['synk:card-reconciliation-status',binding.owner], ['synk:card-reconciliation-select','statement',binding.owner],
    ['synk:card-reconciliation-compare',binding.owner], ['synk:card-reconciliation-clear',binding.owner]
  ]);
});

test('real file selection and reconciliation run in main and worker with network calls blocked', async t => {
  const runNode = require('node:util').promisify(require('node:child_process').execFile);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(),'solio-card-offline-'));
  const names = ['guard.cjs','activity.txt','one.csv','two.csv'].map(name => path.join(folder,name));
  t.after(async () => { for (const name of names) await fs.rm(name,{force:true}); await fs.rmdir(folder); });
  await fs.writeFile(names[0], [
    "const mark=kind=>require('node:fs').appendFileSync(process.env.CARD_TEST_ACTIVITY,kind+'\\n');",
    "mark(require('node:worker_threads').isMainThread?'main':'worker');",
    "function deny(){mark('network');throw Error('Network access during local processing');}",
    "globalThis.fetch=deny;require('node:net').Socket.prototype.connect=deny;require('node:tls').connect=deny;",
    "require('node:dgram').Socket.prototype.send=deny;require('node:dns').lookup=deny;"
  ].join('\n'));
  await fs.writeFile(names[2],issuer);
  await fs.writeFile(names[3],merchant);
  const source = [
    "const service=require(process.argv[1]).createCardReconciliation({getBinding:()=>({owner:'fixture',generation:'one'}),",
    "pick:async role=>({canceled:false,filePaths:[process.argv[role==='statement'?2:3]]})});",
    "(async()=>{await service.request('select','fixture','statement',()=>true);",
    "const state=await service.request('select','fixture','receipt',()=>true);",
    "if(!state.ok||state.report.items[0].chargeDifference!==100)process.exitCode=1;})().catch(()=>process.exitCode=1);"
  ].join('\n');
  await runNode(process.execPath,['--require',names[0],'-e',source,require.resolve('../src/card-reconciliation-service.cjs'),names[2],names[3]],
    {env:{...process.env,CARD_TEST_ACTIVITY:names[1]},windowsHide:true,timeout:30000});
  const activity = (await fs.readFile(names[1],'utf8')).trim().split(/\s+/);
  assert.ok(activity.includes('main') && activity.includes('worker'));
  assert.ok(!activity.includes('network'));
});

test('mounted SMB, mapped drives and unknown volumes are rejected, including ordinary-looking paths', async () => {
  const mac = createLocalVolumeCheck('darwin', (_platform, file) => new Map([
    ['/Volumes/USB/statement.csv','local'], ['/Users/sample/statement.csv','local'],
    ['/Volumes/Team/statement.csv','remote'], ['/private/mount/statement.csv','remote']
  ]).get(file));
  await mac('/Volumes/USB/statement.csv');
  await mac('/Users/sample/statement.csv');
  for (const file of ['/Volumes/Team/statement.csv','/private/mount/statement.csv','/unknown.csv'])
    await assert.rejects(mac(file), {code:'CARD_READ'});
  const driveTypes = {C:'3', D:'2', Z:'4', X:'0'};
  const windows = createLocalVolumeCheck('win32', (_platform, root) => driveTypes[root[0]]);
  await windows('C:/work/statement.csv');
  await windows('D:/statement.csv');
  for (const file of ['Z:/team/statement.csv','X:/unknown.csv','N:/missing.csv'])
    await assert.rejects(windows(file), {code:'CARD_READ'});
});

test('worker rejects an unconfirmed volume before parsing its file', async () => {
  const selected = path.join(os.tmpdir(),'private-mount-fixture.csv');
  await assert.rejects(processCardTask({records:[],paths:[selected],role:'statement'}, {
    checkVolume:async file => {
      assert.equal(file, selected);
      throw Object.assign(new Error('CARD_READ'), {code:'CARD_READ'});
    },
    parseCardFile:() => assert.fail('unexpected parse'), reconcile:() => assert.fail('unexpected compare')
  }), {code:'CARD_READ'});
});

test('a different mounted device selected between pathname verification and open is rejected before reading', async () => {
  const file = path.resolve('synthetic-card.csv');
  const stats = {isFile:() => true, size:3n, dev:77n, ino:123n};
  const events = [];
  const handle = {
    fd:17, stat:async () => stats, close:async () => events.push('close'),
    read:async () => { assert.fail('No bytes may be read when the open handle is remote'); }
  };
  const files = { realpath:async () => file, stat:async () => stats, open:async () => handle };
  await assert.rejects(readSelectedFile(file, async () => events.push('path'), async opened => {
    assert.equal(opened, handle);
    events.push('handle');
    throw Object.assign(new Error('remote file system'), {code:'CARD_READ'});
  }, files), {code:'CARD_READ'});
  assert.deepEqual(events,['path','handle','close']);
});

test('Darwin asks the open descriptor for fixed-width volume flags and rejects unknown replies', () => {
  const vm = require('node:vm');
  const run = (flags, length = 8, error = 0) => queryOpenVolume('darwin', 19, (exe, args, options) => {
    assert.equal(exe, '/usr/bin/osascript');
    assert.equal(options.stdio[3], 19);
    const result = Buffer.alloc(8);
    result.writeUInt32LE(length, 0);
    result.writeUInt32LE(flags, 4);
    const Foundation = {NSMutableData:{
      alloc:{initWithBase64EncodedStringOptions:text => ({mutableBytes:Buffer.from(text, 'base64')})},
      dataWithLength:() => ({mutableBytes:result,base64EncodedStringWithOptions:() => result.toString('base64')})
    }, fgetattrlist:(fd, attrs, data, size, opts) => {
      assert.equal(fd, 3);
      const wanted = Buffer.alloc(24);
      wanted.writeUInt16LE(5, 0);
      wanted.writeUInt32LE(0x80004000, 8);
      assert.deepEqual(attrs, wanted);
      assert.equal(data, result);
      assert.equal(size, 8);
      assert.equal(opts, 0);
      return error;
    }};
    const context = {ObjC:{import:() => {}, unwrap:value => value,
      bindFunction:name => assert.equal(name, 'fgetattrlist')}, $:Foundation};
    return {status:0, stdout:vm.runInNewContext(args.at(-1) + '\nrun()', context)};
  });
  assert.equal(run(0x1020),true);
  assert.equal(run(0x20),false);
  assert.equal(run(0x1000,4),false);
  assert.equal(run(0x1000,8,-1),false);
});

test('a date-only receipt with equal morning and evening charges cannot claim the intervening partial refund', () => {
  const {reconcile} = require('../src/card-reconcile.cjs');
  const purchase = {date:'2026-08-01', merchant:'합성 서점', currency:'KRW', amount:9900, kind:'charge', scope:'one-card'};
  const receipt = {...purchase, reference:'Y'};
  const early = {...purchase, id:'purchase-8', occurredAt:'2026-08-01T08:00:00.000'};
  const late = {...purchase, id:'purchase-18', occurredAt:'2026-08-01T18:00:00.000'};
  const refund = {...purchase, id:'refund-9', kind:'refund', amount:3000, originalDate:purchase.date, occurredAt:'2026-08-01T09:00:00.000'};
  const item = reconcile([], [early,refund,late], [receipt], {customerEvidence:true}).items[0];
  assert.equal(item.chargeAmount, null);
  assert.equal(item.refundAmount, null);
});

test('an unavailable local-file capability is reported before the picker opens', async () => {
  let picks = 0;
  const service = createCardReconciliation({
    getBinding:() => binding, pick:async () => { picks++; },
    ensureAvailable:() => { throw Object.assign(new Error('blocked native module'), {code:'CARD_LOCAL_UNAVAILABLE'}); }
  });
  assert.deepEqual(await service.request('select',binding.owner,'statement',current), {ok:false,code:'CARD_LOCAL_UNAVAILABLE'});
  assert.equal(picks, 0);
});

test('Darwin accepts only canonical flags and retries only an OS query timeout', () => {
  const valid = Buffer.from([8,0,0,0,0,16,0,0]).toString('base64');
  const run = replies => {
    const deadlines = [];
    const result = () => queryOpenVolume('darwin', 7, (_exe,_args,opts) => {
      deadlines.push(opts.timeout);
      assert.ok(replies.length, 'unexpected retry');
      return replies.shift();
    });
    return {deadlines,result};
  };
  for (const out of [valid.slice(0,4)+'\n'+valid.slice(4), valid+' ', ' '+valid, valid+'\r\n', valid+'\n\n','unknown']) {
    const probe = run([{status:0,stdout:out}]);
    assert.equal(probe.result(),false);
    assert.equal(probe.deadlines.length,1);
  }
  const retry = run([{status:null,error:{code:'ETIMEDOUT'}},{status:0,stdout:valid+'\n'}]);
  assert.equal(retry.result(),true);
  assert.deepEqual(retry.deadlines,[5000,10000]);
  const denied = run([{status:null,error:{code:'EACCES'}}]);
  assert.throws(denied.result,{code:'CARD_READ'});
  assert.equal(denied.deadlines.length,1);
});
