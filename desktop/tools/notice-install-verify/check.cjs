'use strict';
if(process.env.RUNNER_ENVIRONMENT!=='github-hosted')throw Error('Only disposable hosts');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
const executable=process.env.QA_EXE;
const archive=path.join(path.dirname(executable),process.platform==='darwin'?'../Resources/app.asar':'resources/app.asar');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'), before=sha(archive);
const base=path.join(process.env.RUNNER_TEMP,'notice-qa');
const release=JSON.parse(fs.readFileSync(path.join(base,'artifact.json'),'utf8'));
if(before!==release.artifact.asarSHA256)throw Error('App mismatch '+before);
const out=path.join(base,'stage'+process.argv[3]),profile=path.join(base,'member');
for(const leaf of ['profile/Local','profile/Temp'])fs.mkdirSync(path.join(out,leaf),{recursive:true});
for(const leaf of ['Roaming','Programs'])fs.mkdirSync(path.join(profile,leaf),{recursive:true});
const input={out,archive,appData:path.join(profile,'Roaming'),programs:process.platform==='win32'?path.dirname(path.dirname(executable)):path.join(profile,'Programs'),prefix:'SOLIO_TEST ',qa:fs.readFileSync(path.join(__dirname,process.argv[2]+'.js'),'utf8'),step:process.argv[3]||'1'};
function observe(config) {
  const {app,shell,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path');
  if(!app.isPackaged||path.resolve(app.getAppPath())!==config.archive||!config.appData.includes('notice-qa')) throw Error('Unexpected QA root');
  app.setPath('appData',config.appData);
  const notifications=[];
  const alerts=require('electron').Notification;
  alerts.isSupported=()=>true;
  alerts.prototype.show=function(){if(this.body?.includes('준비 목록'))notifications.push({title:this.title,silent:this.silent});};
  shell.writeShortcutLink=()=>false;
  const checks=[],errors=[],requests=[],pageErrors=[],screenshots=[];
  require(app.getAppPath()+'/src/program-root.cjs').resolveProgramRoot=()=>config.programs;
  for(const k of ['setAsDefaultProtocolClient','setLoginItemSettings','removeAsDefaultProtocolClient'])app[k]=()=>false;
  const links=[]; shell.openExternal=async u=>{links.push(u);return true};
  shell.openPath=async()=>'disabled in QA';
  globalThis.fetch=async()=>{requests.push(String(new Error().stack).split('\n').slice(2,5).map(l=>l.match(/[a-z-]+\.cjs:\d+/)?.[0]||'runtime'));throw Error('OFFLINE_QA')};
  if(config.step!=='0'){
  const authModule=require(app.getAppPath()+'/src/auth-service.cjs');
  const create=authModule.createAuthService;
  const http=require('node:http');
  const crypto=require('node:crypto');
  authModule.createAuthService=opts=>{
    if(!opts.config || opts.config.product!=='platform')return create(opts);
    let challenge='';
    const account={synk_user_id:'20000000-0000-4000-8000-000000000002',status:'active',display_name:'공고 시험',profile:{display_name:'공고 시험'}};
    const openExternal=async input=>{
      const req=new URL(input),cb=new URL(req.searchParams.get('redirect_uri'));
      if(cb.hostname!=='127.0.0.1'||cb.protocol!=='http:'||cb.href!==opts.config.redirectUri)throw Error('Not the local callback');
      challenge=req.searchParams.get('code_challenge');
      cb.searchParams.set('state',req.searchParams.get('state'));
      cb.searchParams.set('code','synthetic-qa-code');
      setTimeout(()=>http.get(cb,r=>r.resume()).on('error',()=>errors.push('callback rejected')),80);
    };
    const fetcher=async (url,options)=>{
      const endpoint=new URL(url).pathname;
      const send=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
      if(endpoint==='/auth/v1/oauth/token'){
        const p=new URLSearchParams(options.body),kind=p.get('grant_type');
        const valid=kind==='authorization_code'?p.get('code')==='synthetic-qa-code'&&crypto.createHash('sha256').update(p.get('code_verifier')).digest('base64url')===challenge:kind==='refresh_token'&&p.get('refresh_token')==='qa-local-restore';
        if(!valid)throw Error('Invalid test grant');
        checks.push({name:kind,ok:true});
        return send({token_type:'bearer',access_token:'qa-memory-only',refresh_token:'qa-local-restore',expires_in:3600});
      }
      if(endpoint==='/auth/v1/user')return send({id:account.synk_user_id});
      if(endpoint==='/functions/v1/synk-account'&&(!options.method||options.method==='GET'))return send({ok:true,account,memberships:[],entitlements:[],sessions:[{id:'10000000-0000-4000-8000-000000000001',current:true,revoked:false}]});
      return new Response('{}',{status:503});
    };
    return create({...opts,openExternal,fetcher});
  };
  }
  for(const k of ['show','showInactive','focus','moveTop'])BrowserWindow.prototype[k]=()=>{};
  globalThis.__synkNativeQAQuit=()=>app.quit();
  app.on('quit',()=>process.stdout.write('SYNK_STARTUP_QA_QUIT '+JSON.stringify({pid:process.pid})+'\n'));
  let done=false;
  const end=(ok,info={})=>{
    if(done)return;
    done=true;
    process.stdout.write(config.prefix+JSON.stringify({ok,pid:process.pid,packaged:app.isPackaged,checks,errors,requests,pageErrors,screenshots,...info})+'\n');
    setTimeout(()=>app.quit(),100);
  };
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const urls=[],startup=[],began=Date.now();
  setTimeout(()=>end(false,{urls,startup}),80000).unref();
  app.on('browser-window-created',(_,win)=>{
    const w=win.webContents;
    w.on('console-message',(_,m)=>{if(m.level==='error')pageErrors.push(m.message.slice(0,250))});
    w.once('did-finish-load',async()=>{
      const u=w.getURL();urls.push(u);
      if(u==='synk-desktop://platform/startup-update.html'){
        while(!w.isDestroyed()&&!done){
          try {
            const st=await w.executeJavaScript("(async()=>{const v=await synkStartupUpdate.getStatus();const b=document.getElementById('startup-open-current');return {state:v.state,code:v.code||null,prompt:!!(b && b.getClientRects().length && !b.disabled),text:document.body.innerText.includes('지금 판 열기')}})()");
            if(JSON.stringify(startup.at(-1))!==JSON.stringify(st))startup.push(st);
            if(st.prompt||st.text||st.state==='error'){errors.push('STARTUP_PROMPT');end(false,{urls,startup});return;}
          }catch{break;}
          await wait(45);
        }
        return;
      }
      if(!u.startsWith('synk-desktop:')||!u.includes('index.html'))return;
      try{
        const run=expr=>w.executeJavaScript(expr,true);
        const shot=async name=>{await wait(320);w.invalidate();await wait(150);fs.writeFileSync(path.join(config.out,name+'.png'),(await w.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());screenshots.push(name)};
        const check=(name,ok)=>{checks.push({name,ok:!!ok});if(!ok)throw Error(name)};
        const loadedAt=Date.now(), elapsed=loadedAt-began;
        const launchToLoadMs=loadedAt-config.launchAt;
        let update;for(let i=0;i<175;i++){update=await run('synkDesktop.updateStatus()');if(update.state==='current'||update.state==='error')break;await wait(80)}
        check('current signed feed without interaction',update.ok&&update.state==='current'&&update.currentVersion===app.getVersion()&&update.latestVersion===app.getVersion()&&update.currentBuildId===update.latestBuildId);
        check('startup did not require a button',startup.every(s=>!s.text&&!s.prompt&&s.state!=='error'));
        const script=eval('(async({run,check,shot,wait,w,win,step,links})=>{'+config.qa+'\n})');
        const res=await script({run,check,shot,wait,w,win,links,step:config.step});
        if(config.step!=='0')check('native login and restore',checks.some(x=>x.name===(config.step==='1'?'authorization_code':'refresh_token')));
        if(config.step==='1')check('one deadline notice sent to simulated notification service',notifications.length===1);
        if(config.step==='2')check('no duplicate notification after restart',notifications.length===0);
        end(true,{...res,startup,urls,elapsed,launchToLoadMs,update,notifications});
      }catch(e){errors.push(String(e.stack).slice(0,1300));let text='';try{text=await w.executeJavaScript('document.body.innerText.slice(0,900)')}catch{}end(false,{text,urls});}
    });
  });
}
const tool=fs.readFileSync(path.join(root,'desktop/tools/verify-windows-startup-native.cjs'),'utf8');
if(!process.env.GITHUB_ACTIONS||!process.env.RUNNER_TEMP)throw Error('Run in a disposable hosted runner only');
// Host clock just before the isolated launcher prepares its environment and spawns Electron.
input.launchAt=Date.now();
eval(tool.slice(tool.indexOf('const env={...process.env,APPDATA:')).replace("LOCALAPPDATA:path.join(out,'profile/Local')","LOCALAPPDATA:process.platform==='win32'?process.env.LOCALAPPDATA:path.join(out,'profile/Local')"));



