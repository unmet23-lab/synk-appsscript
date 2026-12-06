'use strict';
// Private inherited stdio, not a listening socket. Boot arrives only after the
// native parent has assigned this process to its Windows kill-on-close job.
const {StringDecoder}=require('node:string_decoder');
const path = require('node:path');
// The same engine the handlers, the runner and the MCP mode load (SWB_ENGINE_ROOT, worker.rs), so one data worker module is used.
const engineRoot = process.env.SWB_ENGINE_ROOT || path.resolve(__dirname, '../engine');
const { createDispatcher } = require(path.join(engineRoot, 'src/data-worker.cjs'));
const router = createDispatcher(process.env.SWB_MODE || 'app');
const MAX_IN=131072,MAX_OUT=2*1024*1024;
const pending = new Map(), shutdownIds = [];
let nextCall = 0, buffer = Buffer.alloc(0), service, runWork = Promise.resolve(), terminating = false;
function send(value){const text=JSON.stringify({v:1,...value});if(Buffer.byteLength(text)+1>MAX_OUT)fatal('PAYLOAD_TOO_LARGE');else process.stdout.write(text+'\n');}
function fatal(code){if(terminating)return;terminating=true;process.stdout.write(JSON.stringify({v:1,fatal:code})+'\n',()=>process.exit(1));setTimeout(()=>process.exit(1),1000).unref();}
// How long a host call is waited for (0: no limit). 「새 PC로 옮겨 오기」's host calls take longer (4.6 · 4.6b): placing a
// large file compares it by SHA-256, the elevated reinstall waits for each machine-wide program (20 min each, 2 h in all,
// plus its own margin). An open (openExternal · openPath) waits longer than the windowless host's `ask` to SYNK 솔리오
// (host.rs ASK_WAIT, 30 s, SOLIO_ONE_CLIENT.md 2.6), so the worker always gets the host's own yes or OPEN_FAILED and a
// Google sign-in whose browser opened late is not dropped (GPT workbackup-solio-one-be-20261127 C4). The window opens
// at once, so the longer wait changes nothing there. tests/host-ask-wait.test.cjs holds the two together.
const hostWait=method=>method.startsWith('dialog.')?0:method.startsWith('secret.')?30000:method.startsWith('files.')?1800000:method.startsWith('folders.')?60000:method.startsWith('reinstall.')?10800000:(method==='openExternal'||method==='openPath')?40000:10000;
function host(method,args){
  // A graceful stop still lets the current backup persist its final encrypted
  // state. Reject new app operations, not its outstanding native callbacks.
  if(terminating||pending.size>=8)return Promise.reject(new Error('HOST_BUSY'));
  const call=++nextCall;
  return new Promise((resolve,reject)=>{
    // walkOdd owns its deadline. A blocked native read holds its slot until the OS actually answers.
    const timeout=method==='files.walkOdd'?0:hostWait(method);
    const timer=timeout?setTimeout(()=>{pending.delete(call);reject(new Error('HOST_TIMEOUT'));},timeout):null;
    pending.set(call,{resolve,reject,timer});send({call,method,args});
  });
}
async function message(value){
  if(!value||value.v!==1||typeof value!=='object')throw Error('INVALID_FRAME');
  if(Object.hasOwn(value,'callResult')){
    const entry=pending.get(value.callResult);if(!entry)return;pending.delete(value.callResult);clearTimeout(entry.timer);
    if(value.ok===true)entry.resolve(value.value);else entry.reject(new Error(typeof value.code==='string'?value.code:'HOST_FAILED'));return;
  }
  if(!Number.isSafeInteger(value.id)||value.id<1||!Array.isArray(value.args)||value.args.length>2||typeof value.method!=='string')throw Error('INVALID_REQUEST');
  const reply = result => send({ id: value.id, ok: true, value: result });
  const options = { host, root: process.env.SWB_ROOT, workRoot: process.env.SWB_CACHE_ROOT || null,
    resticPath: process.env.SWB_RESTIC, publish: state => send({ event: 'state', value: state }) };
  switch (router.action(value.method)) {
    case 'boot-run':
      service = await require('./runner.cjs').createRunner(options);
      router.ready(); reply({ mode: 'run' }); return;
    case 'boot-mcp':
      service = await require('./mcp.cjs').createMcp(options);
      router.ready(); reply({ mode: 'mcp' }); return;
    case 'boot-app':
      service = await require('./handlers.cjs').createApplication({ ...options,
        clientPath: process.env.SWB_CLIENT || null, testMode: process.env.SWB_TEST === '1' });
      router.ready(); reply(service.state()); return;
    case 'run':
    case 'fill': {
      const work = value.method === '$run' ? service.runOnce(value.args[0]) : service.fillOnce(value.args[0]);
      runWork = work.catch(() => {});
      const result = await work;
      if (value.method === '$run') router.finishRun();
      reply(result); return;
    }
    case 'shutdown':
      shutdownIds.push(value.id);
      await runWork;
      await service.stop();
      for (const id of shutdownIds) send({ id, ok: true, value: null });
      process.stdin.pause(); process.stdout.end(() => process.exit(0)); return;
    case 'stopping': send({ id: value.id, ok: false, code: 'WORKER_STOPPING' }); return;
    case 'run-busy': send({ id: value.id, ok: false, code: 'RUN_BUSY' }); return;
    case 'join-shutdown':
      shutdownIds.push(value.id); return;
    case 'mcp':
      try { reply({ ok: true, value: await service[value.method](value.args[0]) }); }
      catch (e) { reply({ ok: false, code: typeof e?.code === 'string' && /^[A-Z][A-Z_]{1,31}$/.test(e.code) ? e.code : 'FAILED' }); }
      return;
    case 'ending': await service.ending(); reply(null); return;
    case 'handoff': reply(service.takeFirstBackupHandoff()); return;
    case 'activity': reply({ active: service.active(), busy: service.busy() }); return;
    case 'app': reply(await service.call(value.method, value.args)); return;
    default: throw Error('INVALID_METHOD');
  }
}
process.stdin.on('data',chunk=>{
  buffer=Buffer.concat([buffer,chunk]);
  let end;
  while((end=buffer.indexOf(10))!==-1){
    if(end+1>MAX_IN){fatal('PAYLOAD_TOO_LARGE');return;}
    const line=buffer.subarray(0,end);buffer=buffer.subarray(end+1);
    let value;try{value=JSON.parse(new StringDecoder('utf8').end(line));}catch{fatal('INVALID_FRAME');return;}
    void message(value).catch(()=>fatal('WORKER_FAILED'));
  }
  if(buffer.length>MAX_IN)fatal('PAYLOAD_TOO_LARGE');
});
process.stdin.on('end',()=>{if(!terminating && !router.stopping())fatal('PARENT_CLOSED');});
process.stdin.on('error',()=>fatal('PIPE_FAILED'));
process.stdout.on('error',()=>process.exit(1));
process.on('uncaughtException',()=>fatal('WORKER_FAILED'));
process.on('unhandledRejection',()=>fatal('WORKER_FAILED'));
