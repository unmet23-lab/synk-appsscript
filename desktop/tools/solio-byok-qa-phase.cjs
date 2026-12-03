'use strict';

// Copied into src only by the local QA installer. No generation adapter or
// subscription CLI is imported here. The real IPC bridge, host and vault run.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {isDeepStrictEqual} = require('node:util');
const {app, BrowserWindow, ipcMain, session, protocol, safeStorage} = require('electron');
const {PLATFORM_ENTRY} = require('./catalog.cjs');
const {preferences, assertSender, nativeContentSecurityPolicy} = require('./security.cjs');
const {createNativeContent} = require('./native-content.cjs');
const {createAiSubscriptions} = require('./ai-subscriptions.cjs');
const {createSolioByokApp} = require('./solio-byok-app.cjs');
const {codexWindows} = require('./subscription-common.cjs');

// Serialized for execution in the sandboxed renderer. The localhost fixture
// never exposes the Electron/Node API to this document.
async function exerciseDialog(action, expected) {
  const {createOrbRooms} = await import(new URL('./orb-rooms.mjs', location.href).href);
  const bridge=window.synkDesktop.subscriptions;
  let failNextState=false, refreshFailed=false;
  const subs=action==='paid-refresh-error' ? {...bridge,byok:async(name,input)=>{
    if(name==='state' && failNextState) {
      failNextState=false; refreshFailed=true;
      return {ok:false,code:'byok_unavailable'};
    }
    const result=await bridge.byok(name,input);
    if(name==='ask' && result.ok && result.route==='byok') failNextState=true;
    return result;
  }} : bridge;
  const row={id:'qa-account-claude',service:'claude',source:'auto',kind:'weekly',state:'ok',label:'시험 계정',
    email:'fixture@example.invalid',live:{readAt:Date.now(),weekly:{usedPercent:0,resetsAt:null}}};
  const snapshot={ok:true,seq:1,rows:[row],settings:{usdKrw:1400}};
  const rooms=createOrbRooms({subs,snapshot:()=>snapshot,changed:()=>{}});
  rooms.observe(snapshot); rooms.open('manage');
  const spec=rooms.scene({aside:'manage'}).manage.rows.find(r=>r.key==='a:'+row.id);
  const button=spec.more.filter(r=>r[0]==='acts').flatMap(r=>r[1]).find(a=>a[1]==='byok-open');
  if (!button) throw new Error('missing_subscription_row_action');
  await rooms.handle({room:'manage',key:spec.key,act:button[1]});
  const dialog=document.querySelector('dialog[open]');
  const password=dialog?.querySelector('input[type=password]');
  if (!password || !dialog.querySelector('textarea')) throw new Error('missing_fields');
  const waitFor=async condition=>{
    for(let i=0;i<800;i++) {
      if(await condition())return;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw new Error('dialog_timeout');
  };
  const state=()=>subs.byok('state',{provider:'claude',accountId:row.id});
  const findButton=pattern=>[...dialog.querySelectorAll('button')].find(b=>pattern.test(b.textContent));
  const click=async pattern=>{
    const b=findButton(pattern);
    if (!b)throw new Error('missing_button');
    await waitFor(()=>!b.disabled); b.click();
  };
  const savedConfirm=window.confirm;
  let confirmed=0;
  try{
    if(action==='preview') {
      window.__qaDialogReady=true;
      await waitFor(()=>window.__qaDialogCaptured===true);
    }else if(action==='register') {
      password.value='s'+'k-ant-SYNTHETIC_fixture_only';
      await click(/키 등록|등록.*검증|검증.*등록/);
      if(password.value)throw new Error('key_not_cleared');
      await waitFor(async()=>(await state()).policy.registeredProviders.includes('claude'));
    }else if(action==='policy') {
      const optIn=dialog.querySelector('input[type=checkbox]');
      const [daily,monthly]=dialog.querySelectorAll('input[type=number]');
      if(!optIn || optIn.checked || !daily || !monthly)throw new Error('invalid_initial_consent');
      optIn.click(); daily.value='0.002'; monthly.value='0.004';
      await click(/정책 저장|예산.*저장|동의.*저장|설정 저장/);
      await waitFor(async()=>{
        const {policy}=await state();
        return policy.enabledProviders.includes('claude') && policy.limits.dailyMicros===2000 && policy.limits.monthlyMicros===4000;
      });
    }else if(action==='reconcile'||action==='ack'){
      window.confirm=()=>{confirmed++;return true;};
      await click(action==='reconcile'?/정산/:/차단 해제|회로 해제/);
      await waitFor(async()=>{
        const s=await state();return action==='reconcile'?s.pending.length===0:s.circuit===null;
      });
      if(confirmed!==1)throw new Error('missing_confirmation');
    }else{
      const question=dialog.querySelector('textarea');
      question.value='설치판 화면 질문';
      question.dispatchEvent(new Event('input',{bubbles:true}));
      await click(/질문 보내기|질문하기|묻기|전송/);
      await waitFor(()=>dialog.textContent.includes(expected));
      if(action==='paid-refresh-error' && (!refreshFailed || !dialog.textContent.includes('예산 표시를 갱신하지 못했습니다'))) {
        throw new Error('lost_settled_reply');
      }
    }
  }finally {window.confirm=savedConfirm;rooms.close();}
  return !document.querySelector('dialog[open]');
}

function start() {
  const installed = path.dirname(process.execPath);
  const run = path.dirname(installed);
  const phase = process.env.SOLIO_BYOK_QA_PHASE;
  const profile = path.join(run, 'profile');
  const reportFile = path.join(run, phase === 'prepare' ? 'prepare.json' : 'recover.json');
  if (!['prepare','recover'].includes(phase) || path.basename(installed) !== 'installed' ||
      !path.basename(run).startsWith('run-') || path.basename(path.dirname(run)) !== 'byok-install-qa' ||
      path.resolve(process.env.SOLIO_BYOK_QA_PROFILE || '.') !== profile ||
      path.resolve(process.env.SOLIO_BYOK_QA_REPORT || '.') !== reportFile) process.exit(78);
  fs.mkdirSync(profile, {recursive:true});
  app.setName('Solio BYOK Offline QA');
  app.setPath('appData',profile);
  app.setPath('userData',profile);
  app.setPath('sessionData',path.join(profile,'Session'));
  app.setAppUserModelId('im.synk.solio.offline-byok-qa');
  app.enableSandbox();
  app.commandLine.appendSwitch('disable-background-networking');
  protocol.registerSchemesAsPrivileged([{scheme:'synk-desktop',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
  const checks = {}, routes = [], calls = {subscription:0, paidFake:0, external:0};
  const report = (ok, extra={}) => fs.writeFileSync(reportFile, JSON.stringify({
    ok, phase, pid:process.pid, execPath:process.execPath, profile, checks, routes, calls, ...extra},null,2));
  let step = 'ready';
  const fail = () => {report(false,{failedStep:step}); app.exit(1);};
  function check(name, condition) {step = name; assert.ok(condition,name); checks[name] = true;}
  app.whenReady().then(async () => {
    const ses = session.fromPartition('byok-qa');
    const nativeContent = createNativeContent({appRoot:app.getAppPath()});
    ses.webRequest.onBeforeRequest((details, cb) => {
      const denied = /^(https?|wss?|ftp):/i.test(details.url);
      if (denied) calls.external++;
      cb({cancel:denied});
    });
    const rejectNetwork = () => {calls.external++; throw new Error('external_disabled');};
    globalThis.fetch = rejectNetwork;
    await ses.protocol.handle('synk-desktop', req => req.url === PLATFORM_ENTRY ?
      new Response('<!doctype html><html lang="ko"><title>솔리오 오프라인 시험</title><body></body></html>',
        {headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':nativeContentSecurityPolicy()}}) : nativeContent(req));
    const win = new BrowserWindow({show:false, webPreferences:preferences(path.join(__dirname,'preload.cjs'),'byok-qa')});
    let at = Date.UTC(2026,11,3,12, phase === 'prepare' ? 0 : 30);
    let mode = 'healthy', resetAt = at + 5000, crash = false;
    const now = () => at;
    const names = ['claude','openai','gemini'];
    const keyFor = p => p === 'gemini' ? 'AI'+'za'+'T'.repeat(35) : 's'+'k-'+(p === 'claude' ? 'ant-' : '')+'SYNTHETIC_fixture_only';
    const fakeProviders = Object.fromEntries(names.map(p => [p, {
      verifyKey:key => key === keyFor(p),
      prepare:({text}) => ({request:{text}, rates:{inputMicrosPerMillion:1000000,outputMicrosPerMillion:1000000},maxTokens:{inputTokens:50,outputTokens:50}}),
      execute:({key}) => {
        assert.ok(key === keyFor(p)); calls.paidFake++;
        if (crash) {
          check('awaitingTerminationInsidePaidAdapter',true);
          check('noNetwork',calls.external === 0);
          report(true);
          // The test supervisor terminates this exact OS process after reading its PID.
          // Keep the request in flight so Electron cannot run settlement during shutdown.
          return new Promise(() => {});
        }
        return {value:'가짜 공급자 응답',usage:{inputTokens:7,outputTokens:3}};
      }
    }]));
    function observation(scope) {
      const {provider} = scope;
      const used = mode === 'exhausted' ? 100 : 0;
      const rt = used === 100 ? resetAt : null;
      let live = {weekly:{usedPercent:used,resetsAt:rt}}, raw = {};
      if (provider === 'gemini') raw = {geminiGroups:[{name:'Gemini Models',buckets:[
        {window:'weekly',remaining_fraction:used ? 0 : 1, reset_time:rt ? new Date(rt).toISOString() : null}]}]};
      if (provider === 'openai') {
        const snap = {primary:{usedPercent:used,windowDurationMins:10080,resetsAt:rt ? rt/1000 : null}};
        live = codexWindows(snap,at); raw = {codexSnapshot:snap};
      }
      return {...scope,service:provider === 'openai' ? 'gpt' : provider,state:mode === 'auth' ? 'needs-login' : 'ok',
        source:'auto',transportOk:mode !== 'auth',stateAt:at, live:{...live,readAt:at},...raw};
    }
    const root = path.join(profile,'AiSubscriptions');
    const subs = createAiSubscriptions({root,home:profile,env:{},now,spawn:rejectNetwork,fetch:rejectNetwork,
      priceFetch:null,openExternal:rejectNetwork});
    const appOptions = {directory:profile,sessionDataPath:app.getPath('sessionData'),safeStorage,now,subscriptions:()=>subs,
      accountStatus:()=>({signedIn:true,account:{synk_user_id:'qa-fixture-member'},sessionGeneration:1}),
      adapters:fakeProviders,readObservation:observation,
      onEvent:event=>win.webContents.send('synk:subscriptions-byok-event',event)};
    const service = createSolioByokApp({...appOptions, runSubscription:()=>{
      calls.subscription++;
      return '가짜 구독 응답';
    }});
    let ipcService = service;
    ipcMain.handle('synk:subscriptions-byok',(event,action,input)=>{
      assertSender(event,win,PLATFORM_ENTRY,'platform');
      return ipcService.call(action,input);
    });
    await win.loadURL(PLATFORM_ENTRY);
    const js = code => win.webContents.executeJavaScript(code);
    const ipc = (action,input) => js('window.synkDesktop.subscriptions.byok('+JSON.stringify(action)+','+JSON.stringify(input)+')');
    check('packagedSecurePreload',app.isPackaged && await js("typeof window.synkDesktop.subscriptions.byok === 'function' && typeof require === 'undefined'"));
    check('osEncryption',safeStorage.isEncryptionAvailable());
    const hasUI=fs.existsSync(path.join(app.getAppPath(),'renderer','solio-byok.mjs'));
    const ui=(action,expected='')=>js('('+exerciseDialog.toString()+')('+JSON.stringify(action)+','+JSON.stringify(expected)+')');
    for (const p of (phase === 'prepare' ? names : ['claude'])) {
      const row = {provider:p,accountId:'qa-account-'+p};
      step = p+'-state';
      const state = await ipc('state',row);
      check(step,state.ok === true);
      const call = (action,detail={}) => ipc(action,{...row,stamp:state.stamp,...detail});
      const ask = async (id, stamp=state.stamp) => {
        step = p+'-'+id;
        const reply = await call('ask',{stamp,text:'시험 질문',requestId:p+'-'+id});
        routes.push({provider:p,id,route:reply.route || null,code:reply.code || null}); return reply;
      };
      if (phase === 'prepare') {
        if (p === 'claude') fs.writeFileSync(path.join(profile,'fixture-previous-stamp'),state.stamp);
        if (p === 'claude' && hasUI) {
          step = 'dialogLayout';
          const preview=ui('preview');
          for(let i=0;i<100 && !await js('window.__qaDialogReady===true');i++)await new Promise(r=>setTimeout(r,25));
          for(const width of [390,1440]){
            win.setContentSize(width,720);
            const fits=await js("new Promise(resolve=>setTimeout(()=>{const d=document.querySelector('dialog[open]');resolve(!!d&&innerWidth==="+width+"&&d.getBoundingClientRect().right<=innerWidth+1&&d.scrollWidth<=d.clientWidth+1);},120))");
            check('dialogFits'+width,fits);
            const png=(await win.webContents.capturePage()).toPNG();
            check('renderedDialog'+width,png.length>1024);
            fs.writeFileSync(path.join(run,'dialog-'+width+'.png'),png);
          }
          await js('window.__qaDialogCaptured=true'); await preview;
          step = 'openActualDialog';
          const previousSubscriptionCalls=calls.subscription;
          const dialog=await ui('question','가짜 구독 응답');
          check('questionSubmittedFromDialog',calls.subscription === previousSubscriptionCalls+1 && calls.paidFake === 0);
          check('actualDialogWithHiddenKey',dialog);
          check('keyRegisteredFromAccountRow',await ui('register'));
        }
        at+=1000; mode='healthy';
        check(p+'-normal',(await ask('normal')).route === 'subscription');
        check(p+'-register',(await call('register',{key:keyFor(p)})).ok);
        check(p+'-optIn',p==='claude' && hasUI ? await ui('policy') : (await call('policy',{enabled:true,dailyMicros:2000,monthlyMicros:4000})).ok);
        at+=1000; mode='auth';
        const before = calls.paidFake, auth = await ask('expired');
        check(p+'-authNoPaidRoute',!auth.ok && calls.paidFake === before);
        at+=1000; mode='exhausted'; resetAt=at+5000;
        if(p==='claude' && hasUI){
          const beforeSpent=(await call('state')).budget.daily.spentMicros;
          const paidCalls=calls.paidFake;
          check('settledReplySurvivesRefreshFailure',await ui('paid-refresh-error','가짜 공급자 응답'));
          check('paidReplyFromAccountRow',calls.paidFake===paidCalls+1);
          check(p+'-fallbackAndSettle',(await call('state')).budget.daily.spentMicros===beforeSpent+10);
          routes.push({provider:p,id:'fallback',route:'byok',source:'account-row'});
        }else{
          const charged=await ask('fallback');
          check(p+'-fallbackAndSettle',charged.route === 'byok' && charged.chargedMicros === 10);
        }
        at=resetAt; mode='healthy';
        // A healthy subscription is free, so it answers at once while recovery is still being confirmed.
        const paidBeforeRecovery=calls.paidFake;
        const firstHealthy=await ask('first-healthy');
        check(p+'-recoveryDelay',firstHealthy.route === 'subscription' && calls.paidFake === paidBeforeRecovery);
        at+=30000;
        check(p+'-return',(await ask('confirmed-healthy')).route === 'subscription');
        if (p === 'gemini') {
          // A fresh host on the same QA profile uses the product's dispatch
          // capabilities. Only the subscription transport override is omitted.
          const productService = createSolioByokApp(appOptions);
          const audit = new DatabaseSync(path.join(profile,'solio-byok.sqlite'), {readOnly:true});
          try {
            ipcService = productService;
            const beforeState = await ipc('state',row);
            check('geminiProductHostRestoresConsentAndKey', beforeState.ok &&
              beforeState.policy.enabledProviders.includes(p) && beforeState.policy.registeredProviders.includes(p));
            const receiptCount = audit.prepare('SELECT count(*) AS total FROM solio_byok_receipt');
            const beforeReceipts = receiptCount.get().total;
            const beforeCalls = {...calls};
            const refusal = await ask('recovered-production-subscription',beforeState.stamp);
            check('geminiProductionSubscriptionRefusedAfterRecovery', refusal.ok === false &&
              String(refusal.code).toLowerCase() === 'subscription_unverified');
            const afterState = await call('state',{stamp:beforeState.stamp});
            check('geminiRefusalWithoutFakeDispatchOrExternalCall', isDeepStrictEqual(calls, beforeCalls));
            check('geminiRefusalPreservesBudgetAndReservations', afterState.ok &&
              isDeepStrictEqual(afterState.budget, beforeState.budget) && isDeepStrictEqual(afterState.pending, beforeState.pending));
            check('geminiRefusalCreatesNoReceipt', beforeReceipts > 0 && receiptCount.get().total === beforeReceipts);
          } finally {
            ipcService = service;
            productService.close();
            audit.close();
          }
        }
      } else {
        const stale = fs.readFileSync(path.join(profile,'fixture-previous-stamp'),'utf8');
        check('expiredDialogCannotRefreshMemberData',(await ipc('state',{...row,stamp:stale})).code === 'account_changed');
        const rejected = await ipc('ask',{...row,stamp:stale,text:'지난 회차',requestId:'old-window'});
        check('rejectsPreviousProcessStamp',rejected.code === 'account_changed' && calls.paidFake === 0 && calls.subscription === 0);
        check('keyAndConsentRestored',state.policy.registeredProviders.includes(p) && state.policy.enabledProviders.includes(p));
        check('durableInterruptedDispatch',state.circuit === 'interrupted_dispatch');
        check('pendingReservation',state.pending.length === 1 && state.pending[0].reservedMicros === 100 &&
          state.budget.daily.spentMicros === 30 && state.budget.daily.reservedMicros === 100);
        mode='exhausted'; resetAt=at+5000;
        check('blocksNewPaidRequest',(await ask('after-crash')).ok === false && calls.paidFake === 0);
        const receiptId=state.pending[0].receiptId;
        check('explicitConservativeSettlement',hasUI ? await ui('reconcile') : (await call('reconcile',{receiptId,confirmed:true})).ok);
        const settled=await call('state');
        check('settledExactlyOnce',settled.pending.length === 0 && settled.budget.daily.spentMicros === 130 &&
          settled.budget.monthly.spentMicros === 130 && !settled.budget.daily.reservedMicros && !settled.budget.monthly.reservedMicros);
        await call('reconcile',{receiptId,confirmed:true});
        check('repeatSettlementNoDoubleCharge',(await call('state')).budget.daily.spentMicros === 130);
        check('stillRequiresAcknowledgement',settled.circuit === 'interrupted_dispatch');
        check('explicitAcknowledgement',(hasUI ? await ui('ack') : (await call('ack',{confirmed:true})).ok) && !(await call('state')).circuit);
        check('noReplay',(await ask('crash')).code === 'duplicate_request' && calls.paidFake === 0 && calls.subscription === 0);
        check('noNetwork',calls.external === 0);
        report(true,{spentMicros:settled.budget.daily.spentMicros,reservedMicros:settled.budget.daily.reservedMicros});
        service.close(); subs.dispose(); app.exit(0); return;
      }
    }
    at+=1000; mode='exhausted'; resetAt=at+5000; crash=true;
    const row={provider:'claude',accountId:'qa-account-claude'};
    const {stamp}=await ipc('state',row);
    await ipc('ask',{...row,stamp,text:'중단 시험',requestId:'claude-crash'});
    throw new Error('missing_fixture_crash');
  }).catch(fail);
}
module.exports = {start};
