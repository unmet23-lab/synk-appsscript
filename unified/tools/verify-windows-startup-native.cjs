'use strict';
// Isolated QA only: no --synk-smoke, no gate bypass, no live feed or installer IO.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const args={};for(const arg of process.argv.slice(2)){const match=/^--(build|out|definition|source-hash)=(.+)$/.exec(arg);if(!match)throw Error('Unexpected argument: '+arg);args[match[1]]=match[2];}
if(process.platform!=='win32')throw Error('Windows native host required');
const build=path.resolve(args.build||path.join(__dirname,'windows'));
const out=path.resolve(args.out||path.join(__dirname,'windows-native'));
const archive=path.join(build,'dist/win-unpacked/resources/app.asar');
const executable=path.join(build,'dist/win-unpacked/SYNKPlatformPreview.exe');
const release=JSON.parse(fs.readFileSync(path.join(build,'build-report.json'),'utf8'));
if(!/^[a-f0-9]{64}$/.test(args['source-hash']||''))throw Error('Explicit reviewed --source-hash required');
const expected=JSON.parse(fs.readFileSync(path.resolve(args.definition||path.join(__dirname,'..','release-input.json')),'utf8'));
if(!release.ok||release.version!==expected.version||release.buildId!==expected.buildId||release.releaseId!==expected.releaseId||release.artifact.platform!=='win32'||release.sourceHash!==args['source-hash'])throw Error('Expected completed integrated Windows release identity and source hash');
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const before=sha(archive);if(before!==release.artifact.asarSHA256)throw Error('Archive differs from completed build');
// Reject a stale or mixed package before the first Windows notification probe.
if(expected.sourceHash!==release.sourceHash)throw Error('Frozen source hash differs from completed build');
const notificationOwnerVerified=require('./freeze-platform-release.cjs').verifyNotificationOwner(
  name=>require('@electron/asar').extractFile(archive,name),expected.sourceFiles
);
const shortcut=path.join(process.env.APPDATA,'Microsoft/Windows/Start Menu/Programs/SYNK Platform Preview.lnk');
function shortcutState(){
  try {const stat=fs.statSync(shortcut,{bigint:true});return stat.mtimeNs+':'+sha(shortcut);}
  catch(error){if(error.code==='ENOENT')return null;throw error;}
}
const shortcutBefore=shortcutState();
if(fs.existsSync(out))throw Error('QA output must be new');
for(const leaf of ['profile/Roaming','profile/Local','profile/Temp','programs'])fs.mkdirSync(path.join(out,leaf),{recursive:true});
const input={out,archive,version:release.version,buildId:release.buildId,appData:path.join(out,'profile/Roaming'),programs:path.join(out,'programs'),prefix:'SYNK_STARTUP_QA '};
function observe(config){
  process.stderr.write('SYNK_QA_TRACE observer-installed\n');
  const {app,shell,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  app.setPath('appData',config.appData);
  const checks=[],errors=[],requests=[],providerRequests=[],opened=[],forbidden=[],pageErrors=[],states=[],screenshots=[];
  let startupWindow,mainWindow,mainCount=0,startupCount=0,feedRequests=0,finished=false,startupReadyResolve,startupReadyReject,quitObserved=false;
  const startupReady=new Promise((resolve,reject)=>{startupReadyResolve=resolve;startupReadyReject=reject;});
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,...(detail===undefined?{}:{detail})});if(!ok)throw Error(name);};
  async function waitFor(contents,expression,label,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){try{if(!contents.isDestroyed()&&await contents.executeJavaScript(expression,true))return;}catch{}await sleep(80);}throw Error('TIMEOUT_'+label);}
  async function capture(window,name){await window.webContents.executeJavaScript('document.fonts.ready.then(()=>true)',true);await sleep(250);const file=path.join(config.out,name+'.png');for(let attempt=0;;attempt++){try{window.webContents.invalidate();await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});await sleep(150);fs.writeFileSync(file,(await window.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());break;}catch(error){if(attempt>=2||!String(error.message).includes('UnknownVizError'))throw error;await sleep(150);}}screenshots.push(file);}
  const deny=name=>(...args)=>{forbidden.push({operation:name});throw Error('QA_FORBIDDEN_'+name);};
  // These substitutions are installed before src/main.cjs evaluates any imports.
  // 검정 구 얼굴의 검사 실행 길(1단계_구현설계.md 11절). 이 값은 본체 프로세스에 심은 때만 참이 되고 보통 사용자는 켤 수 없다.
  globalThis.__synkNativeQAGuestEntry=true;
  require(app.getAppPath()+'/src/program-root.cjs').resolveProgramRoot=()=>config.programs;
  require('node:child_process').spawn=deny('child_process.spawn');
  require('node:child_process').exec=deny('child_process.exec');
  require('node:child_process').execFile=deny('child_process.execFile');
  app.setLoginItemSettings=deny('setLoginItemSettings');
  globalThis.fetch=async url=>{providerRequests.push(String(url));throw Error('QA_ACCOUNT_NETWORK_FORBIDDEN');};
  shell.openExternal=async url=>{opened.push({kind:'external',url});};
  shell.openPath=async()=>{forbidden.push({operation:'shell.openPath'});return 'QA_INSTALLER_OPEN_FORBIDDEN';};
  const updates=require(app.getAppPath()+'/src/platform-update.cjs'),original=updates.createPlatformUpdater;
  // 첫 피드 답은 시작 창 캡처가 끝난 뒤에 돌려준다. 느린 러너에서 관문의 4초 먼저 열기가 그보다 앞서 앱 창을 열지 않게 이 실행에서만 늘린다(0.4.96 검수 F3)
  const gates=require(app.getAppPath()+'/src/platform-startup-update.cjs'),originalGate=gates.createStartupUpdateGate;
  gates.createStartupUpdateGate=options=>originalGate({...options,earlyOpenMs:60000});
  const runtime=JSON.parse(fs.readFileSync(app.getAppPath()+'/runtime.json','utf8'));
  check('candidate runtime identity',runtime.update.buildId===config.buildId&&runtime.update.releaseId==='platform-preview-'+config.version);
  // 가게 숏폼 FFmpeg(GF1 · GA4 · A3): app.asar 안 서명된 src/shortform-ffmpeg-pins.cjs의 win32-x64 핀, runtime.json 봉인값,
  // resources/shortform-ffmpeg의 실제 파일 목록 · 바이트를 셋 다 대조한다. 실행(spawn)하지 않고, 큰 바이너리는 1MiB씩 읽어 해시한다.
  // SHORTFORM-VERIFY-BEGIN: 이 함수는 바깥 변수를 쓰지 않는다(desktop/tests/release-pipeline.test.cjs가 떼어 내 단위 시험한다)
  function verifyPackagedShortformFfmpeg({runtime,signedPin,dir,fs,path,crypto}){
    try{
      const hex=/^[a-f0-9]{64}$/,pin=runtime&&runtime.shortformFfmpeg,plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v),sorted=list=>JSON.stringify([...list].sort());
      const sha256Stream=file=>{const hash=crypto.createHash('sha256'),buffer=Buffer.allocUnsafe(1<<20),fd=fs.openSync(file,'r');try{let count;while((count=fs.readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,count));}finally{fs.closeSync(fd);}return hash.digest('hex');};
      if(!plain(signedPin)||!hex.test(signedPin.ffmpegSha256||'')||!hex.test(signedPin.ffprobeSha256||'')||!hex.test(signedPin.licenseSha256||'')||typeof signedPin.licenseFile!=='string'||!/^(?:LICENSE|COPYING|NOTICE)[A-Za-z0-9._-]*$/i.test(signedPin.licenseFile)||!Array.isArray(signedPin.licenses)||!signedPin.licenses.length||(signedPin.libs!==undefined&&!plain(signedPin.libs)))return {ok:false,reason:'signed win32-x64 shortform FFmpeg pin is missing or invalid'};
      if(!plain(pin)||!hex.test(pin.ffmpegSha256||'')||!hex.test(pin.ffprobeSha256||'')||!Array.isArray(pin.licenses)||!pin.licenses.length)return {ok:false,reason:'runtime.json has no valid shortformFfmpeg pin'};
      if(pin.ffmpegSha256!==signedPin.ffmpegSha256||pin.ffprobeSha256!==signedPin.ffprobeSha256)return {ok:false,reason:'runtime.json shortformFfmpeg hashes differ from the signed pin'};
      if(sorted(pin.licenses)!==sorted(signedPin.licenses))return {ok:false,reason:'runtime.json shortformFfmpeg licenses differ from the signed pin',licenses:pin.licenses,signed:signedPin.licenses};
      const signedLibs=signedPin.libs||{},sealedLibs=pin.libs===undefined?{}:pin.libs;
      if(!plain(sealedLibs)||sorted(Object.entries(sealedLibs).map(([k,v])=>k+'='+v))!==sorted(Object.entries(signedLibs).map(([k,v])=>k+'='+v)))return {ok:false,reason:'runtime.json shortformFfmpeg libs differ from the signed pin'};
      const dirStat=fs.lstatSync(dir);if(dirStat.isSymbolicLink()||!dirStat.isDirectory())return {ok:false,reason:'shortform-ffmpeg is not a real directory'};
      // 폴더 목록은 서명된 핀의 목록과 1:1이어야 한다(추가 DLL · pin.json · 하위 폴더 · 링크 0건)
      const wants={'ffmpeg.exe':signedPin.ffmpegSha256,'ffprobe.exe':signedPin.ffprobeSha256,...signedLibs,[signedPin.licenseFile]:signedPin.licenseSha256};
      const expected=['ffmpeg.exe','ffprobe.exe',...Object.keys(pin.libs||{}),signedPin.licenseFile].sort(),actual=fs.readdirSync(dir).sort();
      if(JSON.stringify(actual)!==JSON.stringify(expected)||JSON.stringify(Object.keys(wants).sort())!==JSON.stringify(expected))return {ok:false,reason:'shortform-ffmpeg folder listing differs from the signed pin',expected,actual};
      for(const [name,want]of Object.entries(wants)){
        let st;try{st=fs.lstatSync(path.join(dir,name));}catch{return {ok:false,reason:name+' is missing'};}
        if(st.isSymbolicLink()||!st.isFile())return {ok:false,reason:name+' is not a regular file'};
        if(sha256Stream(path.join(dir,name))!==want)return {ok:false,reason:name+' differs from the signed pin'};
      }
      return {ok:true,files:expected,kinds:[...pin.licenses]};
    }catch(error){return {ok:false,reason:error.message};}
  }
  // SHORTFORM-VERIFY-END
  const signedShortformPin=(()=>{try{return require(app.getAppPath()+'/src/shortform-ffmpeg-pins.cjs').SHORTFORM_FFMPEG_ARCHIVE_PINS['win32-x64']||null;}catch{return null;}})();
  const shortform=verifyPackagedShortformFfmpeg({runtime,signedPin:signedShortformPin,dir:path.join(process.resourcesPath,'shortform-ffmpeg'),fs,path,crypto});
  check('packaged shortform FFmpeg sealed and delivered',shortform.ok,shortform);
  // The candidate must pin real signing keys and refuse an unsigned feed; the QA feed below is signed by a
  // throwaway key handed only to this isolated updater, never by the publisher's key.
  check('packaged updater pins update signing keys',Array.isArray(updates.UPDATE_SIGNING_KEYS)&&updates.UPDATE_SIGNING_KEYS.length>=1&&updates.trustedSigningKeys(updates.UPDATE_SIGNING_KEYS).length===updates.UPDATE_SIGNING_KEYS.length);
  const qaKey=crypto.generateKeyPairSync('ed25519'),qaSpki=qaKey.publicKey.export({type:'spki',format:'der'});
  const qaKeys=updates.trustedSigningKeys([{keyId:crypto.createHash('sha256').update(qaSpki).digest('hex').slice(0,16),spki:qaSpki.toString('base64')}]);
  const signQa=value=>({...value,signature:{alg:'ed25519',keyId:qaKeys[0].keyId,value:crypto.sign(null,updates.signedManifestPayload(value),qaKey.privateKey).toString('base64')}});
  let unsignedRejected=false;try{updates.verifyManifestSignature({schemaVersion:1});}catch(error){unsignedRejected=error.updateCode==='UPDATE_SIGNATURE_INVALID';}
  check('packaged updater rejects an unsigned feed',unsignedRejected);
  updates.createPlatformUpdater=options=>original({...options,trustedKeys:qaKeys,request:async url=>{
    check('updater requests only the fixed manifest URL',url===updates.MANIFEST_URL);
    feedRequests++;
    if(feedRequests===1){await startupReady;check('main remains absent while startup check is pending',mainCount===0);}
    else await sleep(220);
    const manifest={schemaVersion:1,product:'platform',channel:'preview',version:config.version,releaseId:runtime.update.releaseId,buildId:config.buildId,publishedAt:new Date().toISOString(),artifacts:[{platform:'win32',arch:'x64',url:'https://github.com/unmet23-lab/synk-policy/releases/download/'+runtime.update.releaseId+'/qa-never-downloaded.exe',bytes:1,sha256:'a'.repeat(64),asarSHA256:'b'.repeat(64)}]};
    return {status:200,headers:{},body:require('node:stream').Readable.from([Buffer.from(JSON.stringify(signQa(manifest)))])};
  },onChange:value=>{states.push(value.state);options.onChange?.(value);}});
  function blockNetwork(contents){contents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(details,callback)=>{requests.push({url:details.url,method:details.method,resourceType:details.resourceType});callback({cancel:true});});contents.on('console-message',event=>{if(event.level==='error')pageErrors.push({message:event.message.slice(0,400),source:event.sourceId.split('?')[0],line:event.lineNumber});});}
  app.on('will-quit',()=>{quitObserved=true;process.stdout.write('SYNK_STARTUP_QA_QUIT '+JSON.stringify({normalQuit:true,mainCount,startupCount})+'\n');});
  globalThis.__synkNativeQAQuit=()=>app.quit();
  async function finish(ok){
    if(finished)return;finished=true;clearTimeout(deadline);
    const result={ok:ok&&!errors.length&&!pageErrors.length&&!requests.length&&!providerRequests.length&&!forbidden.length,checkedAt:new Date().toISOString(),packaged:app.isPackaged,platform:process.platform,arch:process.arch,version:app.getVersion(),buildId:runtime.update.buildId,profileIsolated:app.getPath('userData').startsWith(config.appData+path.sep),visible:BrowserWindow.getAllWindows().some(window=>window.isVisible()),mainCount,startupCount,feedRequests,states,checks,errors,pageErrors,requests,providerRequests,forbidden,openRequestsSuppressed:opened,screenshots,realAuthenticationPerformed:false,realInstallerOpened:false,realProfileTouched:false,syntheticCurrentFeed:true};
    fs.writeFileSync(path.join(config.out,'native-result.json'),JSON.stringify(result,null,2)+'\n');
    process.stdout.write(config.prefix+JSON.stringify(result)+'\n');
    setTimeout(()=>app.quit(),100);
  }
  const deadline=setTimeout(()=>{errors.push('QA internal deadline');void finish(false);},65000);
  // Surface a packaged startup exception before Electron opens a blocking error dialog.
  process.on('uncaughtException',error=>{errors.push('MAIN_STARTUP_EXCEPTION: '+(error.stack||error.message));void finish(false);});
  process.on('unhandledRejection',error=>{errors.push('MAIN_STARTUP_REJECTION: '+(error?.stack||error));void finish(false);});
  app.on('browser-window-created',(_event,created)=>{process.stderr.write('SYNK_QA_TRACE window-created\n');
    created.show=()=>{};created.showInactive=()=>{};created.focus=()=>{};
    const contents=created.webContents;contents.setBackgroundThrottling(false);contents.setAudioMuted(true);blockNetwork(contents);
    // 얼굴 단계 기록은 앱 창의 dom-ready에서 바로 심는다. did-finish-load 뒤에 심으면 본체가 넘긴 드러남 시각만큼 welcome이 짧아져, 느린 러너에서 welcome을 놓칠 수 있었다(0.4.96 공개 후보 검수 P3). webContents.executeJavaScript는 쪽이 다 실릴 때(did-stop-loading)까지 미뤄지므로 mainFrame.executeJavaScript로 바로 심는다. 미뤄진 채로는 겹쳐 넘기는 길(시작 창이 보이던 실행)에서 welcome이 끝난 뒤에 심겨 Mac 빌드가 welcome을 놓쳤다(0.4.96 첫 빌드 Mac 두 작업). 아래 기다림 식의 심기는 이미 심었으면 그냥 지나간다
    contents.on('dom-ready',()=>{if(contents.getURL()==='synk-desktop://platform/index.html')void contents.mainFrame.executeJavaScript("(()=>{if(window.__orbSeenPlant)return true;window.__orbSeenPlant=true;const plant=p=>{if(window.__orbSeen)return;const seen=window.__orbSeen=[p.dataset.portalState||''];const add=v=>{const s=v||'';if(seen[seen.length-1]!==s)seen.push(s);};const snap=()=>{if(p.dataset.portalState!=='welcome')return;const l=document.querySelector('.launcher'),c=p.querySelector('.orb-canvas')?.getBoundingClientRect();window.__orbWelcome={auth:p.dataset.portalAuthStatus,active:p.dataset.portalActive,client:p.dataset.orbClient,hidden:!!p.hidden,docActive:document.documentElement.dataset.portalActive,inert:!!l?.inert,inertAttr:!!l?.hasAttribute('inert'),covers:!!c&&c.width>=innerWidth-1&&c.height>=innerHeight-1};};snap();new MutationObserver(list=>{for(const r of list)if(r.attributeName==='data-portal-state')add(r.oldValue);add(p.getAttribute('data-portal-state'));snap();}).observe(p,{attributes:true,attributeOldValue:true,attributeFilter:['data-portal-state','data-portal-auth-status','data-portal-active','data-orb-client','hidden']});};const p=document.getElementById('portal-entry');if(p){plant(p);return true;}const o=new MutationObserver(()=>{const q=document.getElementById('portal-entry');if(q){o.disconnect();plant(q);}});o.observe(document.documentElement,{childList:true,subtree:true});return true;})()",true).catch(()=>{});});
    // Windows exposes preloadURL rather than preload in early preferences.
    // Classify only after the exact production document has finished loading.
    contents.once('did-finish-load',()=>{
    if(contents.getURL()==='synk-desktop://platform/startup-update.html'){
      startupWindow=created;startupCount++;
      (async()=>{try{
        await waitFor(contents,"document.documentElement.dataset.startupReady==='true'",'startup-renderer');
        // 1-가 시작 창은 확인하는 동안 구만 보이고 문장 칸은 숨는다. 문장은 그 칸의 글로, 구만 보이는 것은 data-ui로, 실제로 숨었는지는 보이는 글(innerText)이 빈 것으로 본다(0.4.96 대역 빌드 검사, 공개 후보 검수 P2)
        const state=await contents.executeJavaScript("(async()=>({status:await synkStartupUpdate.getStatus(),title:document.title,text:document.body.innerText,say:document.getElementById('startup-say')?.textContent||'',ui:document.getElementById('startup-update')?.dataset.ui||'',desktop:typeof synkDesktop,node:typeof require,keys:Object.keys(synkStartupUpdate)}))()",true);
        check('real startup window is isolated and checking',state.status.state==='checking'&&state.title==='SYNK Platform'&&state.say==='새 판을 확인하고 있습니다.'&&state.ui==='none'&&state.text.trim()===''&&state.desktop==='undefined'&&state.node==='undefined'&&state.keys.sort().join(',')==='close,getStatus,install,minimize,onChanged,onWindowState,openCurrent,retry,toggleMaximize',state);
        check('startup window stays hidden in QA',!created.isVisible());
        await capture(created,'startup-checking');startupReadyResolve();
      }catch(error){startupReadyReject(error);errors.push(error.stack||error.message);void finish(false);}})();
      return;
    }
    mainWindow=created;mainCount++;
    (async()=>{try{
      const run=expression=>contents.executeJavaScript(expression,true);
      check('actual packaged Windows candidate',app.isPackaged&&app.getAppPath()===config.archive&&process.platform==='win32'&&process.arch==='x64'&&app.getVersion()===config.version);
      check('profile isolated before main initialization',app.getPath('userData').startsWith(config.appData+path.sep));
      check('production gate reaches current before one main window',startupCount===1&&mainCount===1&&states.join(',')==='checking,current'&&feedRequests===1,{states:states.slice(),feedRequests});
      // 한 번에 묶여 온 바뀜은 옛 값을 차례로 적고 지금 값을 끝에 한 번만 적는다. 바뀜마다 지금 값을 끼우면 차례가 뒤집혔다(0.4.96 검수 E4)
      // 얼굴의 단계 바뀜을 앱이 뜨자마자 적어 둔다. 느린 러너에서는 검사기가 welcome을 잡기 전에 얼굴이 묻는 화면으로 커진다(0.4.95 첫 빌드 Mac x64, Mac 사본과 같다)
      await waitFor(contents,"(()=>{const p=document.getElementById('portal-entry');if(!p)return false;if(!window.__orbSeen){const seen=window.__orbSeen=[p.dataset.portalState||''];const add=v=>{const s=v||'';if(seen[seen.length-1]!==s)seen.push(s);};const snap=()=>{if(p.dataset.portalState!=='welcome')return;const l=document.querySelector('.launcher'),c=p.querySelector('.orb-canvas')?.getBoundingClientRect();window.__orbWelcome={auth:p.dataset.portalAuthStatus,active:p.dataset.portalActive,client:p.dataset.orbClient,hidden:!!p.hidden,docActive:document.documentElement.dataset.portalActive,inert:!!l?.inert,inertAttr:!!l?.hasAttribute('inert'),covers:!!c&&c.width>=innerWidth-1&&c.height>=innerHeight-1};};snap();new MutationObserver(list=>{for(const r of list)if(r.attributeName==='data-portal-state')add(r.oldValue);add(p.getAttribute('data-portal-state'));snap();}).observe(p,{attributes:true,attributeOldValue:true,attributeFilter:['data-portal-state','data-portal-auth-status','data-portal-active','data-orb-client','hidden']});}return location.href==='synk-desktop://platform/index.html'&&document.documentElement.dataset.ready==='true';})()",'main-renderer');
      await waitFor(contents,"window.synkDesktop.authStatus().then(auth=>auth.status==='signed-out')",'signed-out');
      const state=await run("(async()=>({environment:await synkDesktop.getEnvironment(),auth:await synkDesktop.authStatus(),update:await synkDesktop.updateStatus(),node:typeof require,startup:typeof synkStartupUpdate,methods:['authSignUp','updateStatus','checkForUpdate','downloadUpdate','installUpdate','onUpdateChanged'].every(key=>typeof synkDesktop[key]==='function')}))()");
      check('native environment and fixed update bridges',state.environment.clientId==='platform'&&state.environment.nativeShell===true&&state.environment.version===config.version&&state.environment.platform==='win32'&&state.environment.arch==='x64'&&state.node==='undefined'&&state.startup==='undefined'&&state.methods);
      check('empty isolated account stays signed out',state.auth.configured===true&&state.auth.signedIn===false);
      check('startup current status reaches manual updater',state.update.state==='current'&&state.update.currentVersion===config.version&&state.update.currentBuildId===config.buildId&&state.update.latestVersion===config.version&&state.update.latestBuildId===config.buildId,state.update);
      check('startup window is disposed after gate passes',startupWindow.isDestroyed());
      await run("window.__qaUpdateStates=[];window.__qaUpdateOff=synkDesktop.onUpdateChanged(state=>__qaUpdateStates.push(state.state));true");
      const clickVisible=async(selector,name)=>{
        const probe=await run(`(()=>{const node=document.querySelector(${JSON.stringify(selector)});if(!node)return {ok:false,reason:'missing'};const style=getComputedStyle(node),rect=node.getBoundingClientRect();const visible=!node.hidden&&!node.disabled&&!node.closest('[hidden],[inert],[aria-hidden="true"]')&&style.display!=='none'&&style.visibility==='visible'&&style.pointerEvents!=='none'&&Number(style.opacity)>0&&rect.width>0&&rect.height>0&&rect.left>=0&&rect.top>=0&&rect.right<=window.innerWidth&&rect.bottom<=window.innerHeight;const x=rect.left+rect.width/2,y=rect.top+rect.height/2,hit=visible?document.elementFromPoint(x,y):null,unobscured=Boolean(hit&&(hit===node||node.contains(hit))),ok=visible&&unobscured;if(ok)node.click();return {ok,visible,unobscured,disabled:Boolean(node.disabled),rect:{left:Math.round(rect.left),top:Math.round(rect.top),width:Math.round(rect.width),height:Math.round(rect.height),right:Math.round(rect.right),bottom:Math.round(rect.bottom)},viewport:{width:window.innerWidth,height:window.innerHeight},point:{x:Math.round(x),y:Math.round(y)},hit:hit?{tag:hit.tagName,id:hit.id||null,className:String(hit.className||'')}:null};})()`);
        check(name,probe?.ok===true,probe);
      };
      // 검정 구 얼굴(PC 클라이언트 1단계, 1단계_구현설계.md 15절): 구만 보이고, 누르지 않아도 묻는 화면으로 커지고, 검사 실행 길로 솔리오까지 간다.
      // welcome이 이미 지나간 뒤(겹쳐 넘기는 길) 기록으로 통과할 때는 지금 값이 아니라 welcome 때 적어 둔 값(__orbWelcome)으로 판정한다(0.4.96 Mac 사본 검수 P2)
      await waitFor(contents,"(()=>{const p=document.getElementById('portal-entry'),l=document.querySelector('.launcher');if(!p)return false;if(p.dataset.portalState==='welcome')return !p.hidden&&p.dataset.portalActive==='true'&&p.dataset.portalAuthStatus==='signed-out'&&p.dataset.orbClient==='portal'&&!!l&&l.inert===true;const w=window.__orbWelcome;return (window.__orbSeen||[]).includes('welcome')&&!!w&&!w.hidden&&w.active==='true'&&w.auth==='signed-out'&&w.client==='portal'&&w.inert===true;})()",'orb-welcome');
      const welcome=await run("(()=>{const p=document.getElementById('portal-entry'),l=document.querySelector('.launcher'),c=p?.querySelector('.orb-canvas')?.getBoundingClientRect(),w=window.__orbWelcome;if(p?.dataset.portalState!=='welcome'&&w)return {portalState:p?.dataset.portalState,seen:window.__orbSeen||[],portalActive:w.active,orbClient:w.client,portalHidden:w.hidden,docPortalActive:w.docActive,launcherInert:w.inert,launcherInertAttr:w.inertAttr,canvasCovers:w.covers,from:'record'};return {portalState:p?.dataset.portalState,seen:window.__orbSeen||[],portalActive:p?.dataset.portalActive,orbClient:p?.dataset.orbClient,portalHidden:Boolean(p?.hidden),docPortalActive:document.documentElement.dataset.portalActive,launcherInert:Boolean(l?.inert),launcherInertAttr:Boolean(l?.hasAttribute('inert')),canvasCovers:!!c&&c.width>=innerWidth-1&&c.height>=innerHeight-1,from:'live'};})()");
      check('orb starts alone at welcome with launcher inert',(welcome.portalState==='welcome'||welcome.seen.includes('welcome'))&&!(welcome.seen.indexOf('welcome')<0?welcome.seen:welcome.seen.slice(0,welcome.seen.indexOf('welcome'))).some(s=>s&&s!=='welcome')&&welcome.portalActive==='true'&&welcome.orbClient==='portal'&&!welcome.portalHidden&&welcome.docPortalActive==='true'&&welcome.launcherInert&&welcome.launcherInertAttr&&welcome.canvasCovers,welcome);
      // 누르지 않는다. 복원 결과(로그아웃)가 나온 뒤 1.35초 기다림을 지나 스스로 커지는 것까지가 검사다
      await waitFor(contents,"(()=>{const p=document.getElementById('portal-entry'),s=p?.querySelector('.orb-stage');return !!p&&p.dataset.portalState==='auth'&&s?.dataset.ui==='ask';})()",'orb-auth');
      for(const width of [1280,1024]){
        created.setSize(width,800);await sleep(420);
        const ask=await run("(()=>Object.fromEntries([['signin','[data-orb-act=signin]'],['signup','[data-orb-act=signup]'],['code','#portal-invite-input']].map(([name,selector])=>{const node=document.querySelector('#portal-entry '+selector),rect=node.getBoundingClientRect(),hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);return [name,{text:node.innerText||node.placeholder,visible:!node.hidden&&getComputedStyle(node).visibility==='visible'&&rect.width>0&&rect.height>0&&rect.left>=0&&rect.right<=innerWidth,unobscured:Boolean(hit&&(hit===node||node.contains(hit)))}];})))()");
        check('orb ask shows sign-in, sign-up and the code field at '+width,ask.signin.visible&&ask.signin.unobscured&&ask.signin.text==='로그인'&&ask.signup.visible&&ask.signup.unobscured&&ask.signup.text==='처음이라면 가입하기'&&ask.code.visible&&ask.code.unobscured,ask);
        await capture(created,'platform-orb-ask-'+width);
      }
      await clickVisible('#portal-entry [data-orb-act="signup"]','orb sign-up visible and unobscured');
      await waitFor(contents,"(document.querySelector('#portal-entry [data-ask-note]')?.textContent||'').includes('브라우저에서 가입한 뒤')",'orb-signup-note');
      check('orb sign-up opens only the fixed URL through native IPC',opened.length===1&&opened[0].kind==='external'&&opened[0].url==='https://synk.im/id/?view=signup',opened);
      const signedOut=await run("(async()=>({auth:await synkDesktop.authStatus(),note:document.querySelector('#portal-entry [data-ask-note]').innerText,phase:document.getElementById('portal-entry').dataset.portalState}))()");
      check('orb sign-up keeps the native session signed out and stays on the ask scene',signedOut.auth.signedIn===false&&signedOut.note==='브라우저에서 가입한 뒤 「로그인」을 눌러 주세요.'&&signedOut.phase==='auth',signedOut);
      // 검사 실행 길: 본체에 심은 값(__synkNativeQAGuestEntry)으로만 열린다
      await run("document.getElementById('portal-entry').dispatchEvent(new CustomEvent('synk:qa-guest-entry'));true");
      await waitFor(contents,"(()=>{const p=document.getElementById('portal-entry'),s=p?.querySelector('.orb-stage');return !!p&&p.dataset.portalState==='entered'&&p.dataset.orbClient==='app'&&s?.dataset.ui==='app';})()",'orb-solio');
      const entered=await run("(async()=>{const p=document.getElementById('portal-entry'),l=document.querySelector('.launcher'),auth=await window.synkDesktop.authStatus();return {portalState:p?.dataset.portalState,portalActive:p?.dataset.portalActive,orbClient:p?.dataset.orbClient,say:(p?.querySelector('[data-say]')?.textContent||'').trim(),launcherInert:Boolean(l?.inert),auth:{configured:auth.configured,signedIn:auth.signedIn}};})()");
      check('orb QA guest path reaches the Solio first screen and keeps the account signed out',entered.portalState==='entered'&&entered.portalActive==='false'&&entered.orbClient==='app'&&entered.say==='로그인하면 구독별 남은 양이 여기에 보입니다.'&&entered.launcherInert&&entered.auth.configured===true&&entered.auth.signedIn===false,entered);
      // 방이 다 드러난 뒤 찍는다. 곧바로 찍으면 도착 움직임 도중이라 문장이 아직 보이지 않았다(0.4.95 대역 빌드 캡처)
      await waitFor(contents,"(()=>{const s=document.querySelector('#portal-entry .orb-stage'),say=document.querySelector('#portal-entry [data-layer=app] [data-say]');return !!s&&!!say&&s.classList.contains('settled')&&getComputedStyle(say.closest('.rise')||say).opacity==='1';})()",'orb-solio-shown');
      await capture(created,'platform-orb-solio');
      // 작은 구 → 구 곁의 펼침(2단계 첫 조각) → 「설정」 → 새 얼굴의 설정 방(2단계 둘째 조각 6절) → 업데이트 줄의 「지금 확인」. 옛 설정 화면으로 가는 길은 없다
      await clickVisible('#portal-entry .here-orb','orb small orb visible and unobscured');
      await waitFor(contents,"(()=>{const s=document.querySelector('#portal-entry .orb-stage'),f=document.querySelector('#portal-entry .fan-foot');return s?.dataset.fan==='1'&&!!f&&getComputedStyle(f).opacity==='1';})()",'orb-fan');
      await clickVisible('#portal-entry .fan [data-foot="settings"]','orb fan settings visible and unobscured');
      // 업데이트 상태를 받기 전에는 업데이트 줄 없이 「설정을 불러오고 있습니다.」라고 쓴다. 줄이 선 뒤에 본다
      await waitFor(contents,"(()=>{const r=document.querySelector('#portal-entry [data-room=settings]'),say=r?.querySelector('[data-aside-text]');return document.documentElement.dataset.orbClient==='app'&&!!r&&!r.hidden&&!!say&&!!r.querySelector('button.row[data-key=update]')&&getComputedStyle(say.closest('.rise')||say).opacity==='1';})()",'orb-settings-room');
      // 설정 방은 새 얼굴 안의 방이다. 옛 런처는 잠긴 채이고 옛 설정 보기는 열리지 않는다
      const room=await run("(()=>{const l=document.querySelector('.launcher'),r=document.querySelector('#portal-entry [data-room=settings]');return {launcherInert:Boolean(l?.inert),orbClient:document.documentElement.dataset.orbClient,say:(r.querySelector('[data-aside-text]')?.textContent||'').trim(),foot:(r.querySelector('[data-aside-foot]')?.textContent||'').trim(),rows:[...r.querySelectorAll('button.row[data-key]')].map(b=>b.dataset.key)};})()");
      check('orb settings room opens in the face with the launcher still inert',room.launcherInert&&room.orbClient==='app'&&room.rows[0]==='update'&&room.foot.includes(config.version)&&room.foot.includes('시험판'),room);
      const UPDATE_ROW='#portal-entry [data-room=settings] button.row[data-key="update"]';
      await clickVisible(UPDATE_ROW,'settings update row visible and unobscured');
      // 줄 안쪽은 0.46초 동안 줄 아래로 펼쳐진다. 단추 자신의 불투명도는 늘 1이라, 단추를 품은 칸이 다 드러나고 단추가 줄 아래로 내려온 뒤에 누른다(대역 빌드 검사)
      await waitFor(contents,"(()=>{const b=document.querySelector("+JSON.stringify(UPDATE_ROW)+"),c=b?.nextElementSibling?.querySelector('[data-room-act=\"update-check\"]'),box=c?.closest('.more-in > *');if(!b||!b.classList.contains('opened')||!c||!box||b.nextElementSibling.inert)return false;const s=getComputedStyle(box);return s.opacity==='1'&&s.transform==='none'&&c.getBoundingClientRect().top>=b.getBoundingClientRect().bottom-1;})()",'settings-update-open');
      await run("(()=>{const c=document.querySelector("+JSON.stringify(UPDATE_ROW)+").nextElementSibling.querySelector('[data-room-act=\"update-check\"]');c.id='qa-settings-update-check';c.focus();return true;})()");
      await clickVisible('#qa-settings-update-check','settings 「지금 확인」 visible and unobscured');
      await waitFor(contents,"(()=>{const r=document.querySelector('#portal-entry [data-room=settings]'),b=document.querySelector("+JSON.stringify(UPDATE_ROW)+");return (r.querySelector('[data-aside-text]')?.textContent||'').trim()==='이 PC의 SYNK는 최신 판입니다.'&&(window.__qaUpdateStates||[]).includes('current');})()",'settings-update-current');
      const ui=await run("(()=>{const r=document.querySelector('#portal-entry [data-room=settings]'),b=document.querySelector("+JSON.stringify(UPDATE_ROW)+"),m=b.nextElementSibling;return {say:(r.querySelector('[data-aside-text]')?.textContent||'').trim(),val:(b.querySelector('.val')?.textContent||'').trim(),inner:(m.querySelector('.more-say')?.textContent||'').trim(),download:!!m.querySelector('[data-room-act=\"update-download\"]'),install:!!m.querySelector('[data-room-act=\"update-install\"]')};})()");
      check('settings room manual update displays the current candidate',ui.say==='이 PC의 SYNK는 최신 판입니다.'&&ui.val===config.version&&ui.inner==='최신 판입니다. 쓰는 동안에도 새 판이 있는지 저절로 확인합니다.'&&!ui.download&&!ui.install,ui);
      await capture(created,'platform-update-settings-room');
      const events=await run('window.__qaUpdateOff();window.__qaUpdateStates');
      check('manual checks emit real checking and current events',events.join(',')==='checking,current'&&feedRequests===2,{events,feedRequests});
      check('only one main window opened',mainCount===1);
      check('no account, remote assets, child process, or installer operation',requests.length===0&&providerRequests.length===0&&forbidden.length===0);
      check('all native QA windows remained hidden',!BrowserWindow.getAllWindows().some(window=>window.isVisible()));
      await finish(true);
    }catch(error){errors.push(error.stack||error.message);try{await capture(created,'failure');}catch{}await finish(false);}})();
    });
  });
  return {appData:app.getPath('appData'),archive:app.getAppPath(),initializationPaused:true};
}
const env={...process.env,APPDATA:input.appData,LOCALAPPDATA:path.join(out,'profile/Local'),TEMP:path.join(out,'profile/Temp'),TMP:path.join(out,'profile/Temp')};delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(executable,['--inspect-brk=127.0.0.1:0','--log-file='+path.join(out,'electron.log')],{cwd:out,windowsHide:true,env,stdio:['ignore','pipe','pipe']});
let stdout='',stderr='',ws,connected=false,sequence=0,injected=false,error=null,normalQuit=false;const pending=new Map();
const trace=(event,detail={})=>process.stderr.write('SYNK_QA_TRACE '+JSON.stringify({event,...detail})+'\n');
const rpc=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;trace('send',{id,method});const timer=setTimeout(()=>{pending.delete(id);reject(Error('INSPECTOR_TIMEOUT_'+method));},10000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});ws.send(JSON.stringify({id,method,params}));});
function connect(url){trace('connect');ws=new WebSocket(url);ws.addEventListener('open',async()=>{trace('open');try{await rpc('Debugger.enable');await rpc('Runtime.runIfWaitingForDebugger');}catch(e){error=e.message;trace('connect-error',{error});ws.close();}});ws.addEventListener('message',async event=>{const message=JSON.parse(event.data);if(message.id||message.method==='Debugger.paused'||message.method==='Debugger.resumed')trace('receive',{id:message.id,method:message.method,reason:message.params?.reason,url:message.params?.callFrames?.[0]?.url});if(message.id){const item=pending.get(message.id);if(item){pending.delete(message.id);message.error?item.reject(Error(message.error.message)):item.resolve(message.result);}return;}if(message.method==='Debugger.paused'&&!injected){injected=true;try{const result=await rpc('Debugger.evaluateOnCallFrame',{callFrameId:message.params.callFrames[0].callFrameId,expression:'('+observe.toString()+')('+JSON.stringify(input)+')',returnByValue:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));await rpc('Debugger.resume');}catch(e){error=e.message;try{await rpc('Debugger.evaluateOnCallFrame',{callFrameId:message.params.callFrames[0].callFrameId,expression:'require("electron").app.quit()'});await rpc('Debugger.resume');}catch{}ws.close();}}});}
const watchdog=setTimeout(async()=>{error='Native QA timeout; requested normal quit of owned QA process';try{await rpc('Runtime.evaluate',{expression:'globalThis.__synkNativeQAQuit?.()'});}catch{}ws?.close();},85000);
const hardDeadline=setTimeout(()=>{error=error||'Native QA process did not exit after normal quit';trace('owned-qa-final-deadline',{error});ws?.close();child.kill();},105000);
child.stdout.on('data',data=>{stdout+=data;if(stdout.includes('SYNK_STARTUP_QA_QUIT '))normalQuit=true;if(stdout.includes(input.prefix))ws?.close();});
child.stderr.on('data',data=>{stderr+=data;const match=stderr.match(/Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/);if(match&&!connected){connected=true;connect(match[1]);}});
child.on('error',e=>{error=e.message;});
child.on('close',code=>{clearTimeout(hardDeadline);clearTimeout(watchdog);ws?.close();let result;try{const line=stdout.split(/\r?\n/).find(line=>line.startsWith(input.prefix));result=JSON.parse(line.slice(input.prefix.length));}catch{}
  const unchanged=sha(archive)===before,shortcutUnchanged=shortcutState()===shortcutBefore;
  const report={checkedAt:new Date().toISOString(),ok:code===0&&result?.ok===true&&normalQuit&&!error&&unchanged&&notificationOwnerVerified&&shortcutUnchanged,notificationOwnerVerified,shortcutUnchanged,code,error,normalQuit,asarSha256:before,packageBytesUnchanged:unchanged,buildSourceHash:release.sourceHash,result,...(!result?.ok?{stderr:stderr.slice(-5000),stdout:stdout.slice(-2000)}:{})};
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({ok:report.ok,passed:result?.checks.filter(check=>check.ok).length,checks:result?.checks.length,normalQuit,error:error||result?.errors,report:path.join(out,'report.json')}));if(!report.ok)process.exitCode=1;
});
