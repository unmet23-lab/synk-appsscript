'use strict';

const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createBackgroundEstimateService}=require('./estimate-background.cjs');
const {readClientConfig,configPath}=require('./estimate-auth.cjs');
const {cakeShop,projectOrder}=require('./solio-cake-inquiry.cjs');
const {ruleStore,limits,hasRule}=require('./estimate-chat-rules.cjs');
const {chatAction,isChatAction}=require('./estimate-chat.cjs');

function createEstimateWindow({BrowserWindow,ipcMain,session,safeStorage,shell,userData,getBinding,getParent,readPlan,serviceFactory=createBackgroundEstimateService}){
  const base=path.join(__dirname,'..','renderer','estimate');
  const entry=pathToFileURL(path.join(base,'index.html')).href;
  const allowed=new Set(['index.html','estimate.css','estimate-ui.js','estimate-demo.js','estimate-chat.css','estimate-chat.js'].map(name=>pathToFileURL(path.join(base,name)).href));
  for(const font of ['SUIT.woff2','InterTight-Regular.woff2','InterTight-SemiBold.woff2','InterTight.woff2'])
    allowed.add(pathToFileURL(path.join(__dirname,'..','assets','launcher',font)).href);
  let panel=null,service=null,bound=null,changeTimer=null,retiring=null;
  const current=()=>{const binding=getBinding();return !!bound&&!!binding&&binding.owner===bound.owner&&binding.generation===bound.generation;};
  const checked=event=>current()&&panel&&!panel.isDestroyed()&&event.sender===panel.webContents&&event.senderFrame===panel.webContents.mainFrame&&event.senderFrame.url===entry;
  function changed(){
    if(changeTimer||!panel)return;
    changeTimer=setTimeout(()=>{changeTimer=null;if(current()&&panel&&!panel.isDestroyed()&&panel.webContents.getURL()===entry)panel.webContents.send('synk:estimate-updated');},200);
  }
  let refreshTimer,last=null,version=0;
  let watch='',sessionKey='',stopped=null;
  const scope=boxes=>boxes?.length?require('node:crypto').createHash('sha256')
    .update(JSON.stringify([sessionKey,boxes.map(b=>[b.id,b.label,b.provider]).sort()])).digest('hex'):'';
  function stopWatch(reason='중지',preserve=true){
    if(!watch||!current())return;
    watch='';
    stopped={owner:bound.owner,generation:bound.generation,reason};
    if(!panel){version++;clear(preserve);}else invalidate();
  }
  async function setWatch(enable,key){
    if(!enable){stopWatch();return true;}
    const original=service,stamp=version;
    if(!key||!original||!panel||!current()||!cakeShop(await settings()))return false;
    const state=await original.snapshot();
    if(!state?.ok||!current()||!panel||original!==service||stamp!==version||
      scope(state.data?.boxes)!==key||state.data.boxes.some(b=>b.phase!=='complete'))return false;
    stopped=null;watch=key;version++;return true;
  }
  let chatSession=null;
  function invalidate(){last=null;version++;}
  async function settings(){
    try{
      const plan=await readPlan?.();
      return plan?.ok===true?{...plan.canon?.identity,...plan.canon?.essence}:null;
    }catch{return null;}
  }
  async function orders(value,source,stamp,internal=false){
    if(!value?.ok||!value.data)return value;
    const data={...value.data};
    const named=[data.threads,data.selectedThreads].some(rows=>rows?.some(t=>t.cakeOrder));
    const shop=named?await settings():null;
    let orderRules;
    if(cakeShop(shop)&&source===service&&current()&&chatSession){
      try{
        const rules=chatSession.store.snapshot();
        if(hasRule(rules))orderRules=limits(rules);
      }catch{orderRules={unavailable:true};}
    }
    const projectionShop=orderRules?{...shop,orderRules}:shop;
    for(const key of ['threads','selectedThreads']){
      if(Array.isArray(data[key]))data[key]=data[key].map(t=>{
        const {orderMail,...plain}=t;
        const projected=projectOrder(plain,cakeShop(shop),projectionShop);
        const ruleCheck=internal&&projected.status==='review'&&t.cakeOrder&&projectOrder(plain,cakeShop(shop)).status==='reply';
        return internal?{...projected,orderMail,orderRuleCheck:!!ruleCheck,orderFields:cakeShop(shop)?t.cakeOrder?.fields:undefined,
          ...(orderRules&&t.cakeOrder?{orderRules}:{})}:projected;
      });
    }
    if(stamp===version&&source===service&&current()&&Array.isArray(data.threads)){
      const checked=Date.now();
      // Keep no addresses, body, customer text or actionable drafts after the panel closes.
      const threads=data.threads.filter(t=>!t.awaitingEvidence&&['reply','promise','draft','review'].includes(t.status))
        .slice(0,200).map(t=>({id:t.id,boxId:t.boxId,lastAt:t.lastAt,status:t.status,subject:'마지막 확인 때 남은 문의',
          orderMail:value.data.threads.find(row=>row.id===t.id&&row.boxId===t.boxId)?.orderMail,
          reason:'견적 비서를 다시 열어 현재 답장과 처리 상태를 확인해 주세요.'}));
      last={owner:bound.owner,generation:bound.generation,checked,threads};
    }
    return {...value,data};
  }
  // Same user-connected mailboxes as opening the assistant. Never start a new connection.
  function follow(original,valid){
    if(!readPlan||!valid())return;
    refreshTimer=setTimeout(async()=>{
      try{
        if(!valid())return;
        const shop=await settings();
        if(!valid())return;
        if(!cakeShop(shop)){if(watch)stopWatch('가게 설정 확인 필요');return;}
        if(watch){
          const before=watch;
          const state=await original.snapshot();
          if(!valid()||before!==watch)return;
          if(!state?.ok||scope(state.data?.boxes)!==watch){stopWatch('연결 상태 확인 필요',false);return;}
        }
        if(valid()){
          const result=await original.action('scan',{});
          if(valid()&&watch&&result?.ok===false)stopWatch('메일 확인 실패');
          else if(valid()&&watch&&!panel&&result?.ok)await orders(result,original,version,true);
        }
      }catch{if(valid()&&watch)stopWatch('메일 확인 실패');}
      finally{if(valid())follow(original,valid);}
    },5*60*1000);
    refreshTimer.unref?.();
  }
  function clear(keep=false){
    watch='';sessionKey='';
    chatSession?.controller.abort();
    chatSession=null;
    if(!keep||!current())invalidate();
    clearTimeout(refreshTimer);refreshTimer=null;
    bound=null;clearTimeout(changeTimer);changeTimer=null;
    const closed=service?.close();service=null;
    if(closed){
      retiring=closed;
      void closed.finally(()=>{if(retiring===closed)retiring=null;});
    }
    const old=panel;panel=null;if(old&&!old.isDestroyed())old.destroy();
  }
  const denied=()=>({ok:false,code:'AUTH_CHANGED',message:'현재 로그인한 회원을 확인해 주세요.'});
  const names=new Set(['connect','scan','more','openOriginal','openMailbox','readOriginal','confirmReceipt','disconnect','mark','reopen','quote','rememberQuote','repeatPreview','saveRepeatedQuote','job','handoff','accept','finish']);
  ipcMain.handle('synk:estimate-read',async (event,selectedIds)=>{
    if(!checked(event))return denied();const original=service;
    const stamp=version;
    const value=await orders(await original.snapshot(selectedIds),original,stamp);
    return original===service&&checked(event)?value:denied();
  });
  ipcMain.handle('synk:estimate-action',async(event,name,input)=>{
    if(!checked(event))return denied();
    if(isChatAction(name)){
      const active=chatSession;
      if(!active)return denied();
      return chatAction(name,input,{
        store:active.store,signal:active.controller.signal,settings,shopUI:{parent:panel},
        valid:()=>active===chatSession&&checked(event),
        readImage:(bytes,options)=>require('./estimate-chat-ocr.cjs').readChatImage(bytes,options),
        changed:()=>{invalidate();changed();}
      });
    }
    if(!names.has(name)||!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).length>22||
      !Object.values(input).every(v=>v===null||['boolean','number'].includes(typeof v)||typeof v==='string'&&v.length<=2000)){
      return {ok:false,code:'VALUE',message:'입력한 내용을 확인해 주세요.'};
    }
    const original=service;
    if(name==='connect'||name==='disconnect')watch='';
    invalidate();
    const stamp=version;
    const value=await orders(await original.action(name,input),original,stamp);
    return original===service&&checked(event)?value:denied();
  });
  function sync(){
    if(bound&&!current())clear();
    const active=getBinding();
    if(stopped&&(stopped.owner!==active?.owner||stopped.generation!==active?.generation))stopped=null;
    if(last&&(last.owner!==active?.owner||last.generation!==active?.generation||Date.now()-last.checked>15*60000))invalidate();
  }
  async function open(){
    sync();const binding=getBinding();
    if(!binding)return denied();
    if(retiring){
      await retiring;
      const latest=getBinding();
      if(!latest || latest.owner!==binding.owner || latest.generation!==binding.generation)return denied();
    }
    if(panel&&!panel.isDestroyed()){panel.show();panel.focus();return {ok:true};}
    const ses=session.fromPartition('estimate-private');
    ses.setPermissionRequestHandler((_wc,_permission,answer)=>answer(false));
    ses.setPermissionCheckHandler(()=>false);
    ses.webRequest.onBeforeRequest((details,answer)=>answer({cancel:!allowed.has(details.url)}));
    if(watch)version++;else invalidate();
    let store;
    try{store=ruleStore(path.join(userData,'Estimate'),binding.owner);}catch{return denied();}
    bound={...binding};
    chatSession={store,controller:new AbortController()};
    // 솔리오 본창처럼 순흑 제목줄을 화면이 직접 그린다. 창 단추는 오른쪽 위 52px 자리에 겹쳐 둔다.
    const instance=new BrowserWindow({title:'솔리오 견적 비서',width:1080,height:800,minWidth:390,minHeight:430,
      show:false,parent:getParent()||undefined,autoHideMenuBar:true,backgroundColor:'#0b0b0b',
      titleBarStyle:'hidden',titleBarOverlay:{color:'#0b0b0b',symbolColor:'#ffffff',height:52},
      webPreferences:{session:ses,preload:path.join(__dirname,'estimate-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,
        webviewTag:false,webSecurity:true,allowRunningInsecureContent:false}});
    panel=instance;
    const valid=()=>panel===instance&&current();
    const reuse=!!service;
    if(!reuse)sessionKey=require('node:crypto').randomUUID();
    const key=sessionKey;
    const live=()=>sessionKey===key&&current()&&!!(panel||watch);
    service ||= serviceFactory({root:path.join(userData,'Estimate'),owner:binding.owner,safe:safeStorage,isCurrent:live,
      readConfig:()=>readClientConfig({filename:configPath(process.env,process.platform,userData)}),
      openExternal:async url=>{if(!live()||!panel)throw Error('AUTH_CHANGED');return shell.openExternal(url);},onChange:changed});
    instance.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    instance.webContents.on('will-navigate',(e,url)=>{if(url!==entry)e.preventDefault();});
    instance.webContents.on('will-redirect',e=>e.preventDefault());
    instance.webContents.on('will-attach-webview',e=>e.preventDefault());
    instance.on('closed',()=>{if(panel===instance){panel=null;chatSession?.controller.abort();if(!watch||!current())clear(true);else version++;}});
    try {
      await instance.loadURL(entry);
      if(!valid())return denied();
      instance.show();if(!reuse){void service.opened();follow(service,live);}return {ok:true};
    } catch {if(panel===instance)clear();return {ok:false,code:'OPEN_FAILED',message:'견적 비서 창을 열지 못했어요.'};}
  }
  // Read saved quotes on demand. Do not run the order projection or start a scan.
  async function revenueQuotes(owner){
    const original=service,instance=panel,stamp=version;
    const valid=()=>!!original&&!!instance&&instance===panel&&!instance.isDestroyed()&&
      service===original&&stamp===version&&current()&&bound.owner===owner;
    if(!valid())return null;
    const state=await original.snapshot();
    if(!state?.ok||!valid())return null;
    return {session:[sessionKey,stamp],current:valid,quotes:state.data.quotes};
  }
  async function opsSnapshot(){
    sync();
    const original=service,stamp=version;
    const offline=()=>last||stopped?{ok:true,data:{closedAt:last?.checked,threads:structuredClone(last?.threads||[]),watchStopped:stopped?.reason}}:null;
    if(!original)return offline();
    if(!current())return null;
    const value=await orders(await original.snapshot(),original,stamp,true);
    if(service!==original||!current()||stamp!==version)return null;
    const key=scope(value?.data?.boxes);
    if(watch){
      const shop=await settings();
      if(service!==original||!current()||stamp!==version)return null;
      if(!value?.ok||key!==watch||!cakeShop(shop)){
        stopWatch('연결과 가게 설정 확인 필요',value?.ok&&key===watch);
        if(panel&&service===original&&current()&&value?.ok){
          if(key&&cakeShop(shop))value.data.watch={key,enabled:false};
          value.data.watchStopped=stopped?.reason;
          return value;
        }
        return offline();
      }
    }
    if(value?.ok&&key)value.data.watch={key,enabled:!!watch};
    if(value?.ok&&stopped)value.data.watchStopped=stopped.reason;
    return service===original&&current()&&stamp===version?value:null;
  }
  return {open,sync,close:()=>{stopped=null;clear();},opsSnapshot,setWatch,revenueQuotes};
}
module.exports={createEstimateWindow};
