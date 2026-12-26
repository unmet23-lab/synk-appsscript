'use strict';

const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createBackgroundEstimateService}=require('./estimate-background.cjs');
const {readClientConfig,configPath}=require('./estimate-auth.cjs');
const {cakeShop,projectOrder}=require('./solio-cake-inquiry.cjs');
const {ruleStore,limits,hasRule}=require('./estimate-chat-rules.cjs');
const {autoShop,projectTrade}=require('./solio-trade-order.cjs');
const {monitor}=require('./estimate-poll-health.cjs');
const ux=require('./solio-customer-copy.json');
const {deviceStore,signature,hash}=require('./estimate-device.cjs');
const {tally,format,copy,describeAlert}=require('./estimate-order-events.cjs');
const {chatAction,isChatAction}=require('./estimate-chat.cjs');
const {withHours,withLead,shareHours}=require('./solio-shop-hours.cjs');

function createEstimateWindow({BrowserWindow,ipcMain,session,safeStorage,shell,userData,getBinding,getParent,readPlan,readHours,saveHours,getRenewingBinding,deviceEnabled=false,notify,canNotify,chooseFile,atLogin,protectedRun,serviceFactory=createBackgroundEstimateService}){
  const base=path.join(__dirname,'..','renderer','estimate');
  const entry=pathToFileURL(path.join(base,'index.html')).href;
  const allowed=new Set(['index.html','estimate.css','estimate-ui.js','estimate-demo.js','estimate-chat.css','estimate-chat.js'].map(name=>pathToFileURL(path.join(base,name)).href));
  for(const font of ['SUIT.woff2','InterTight-Regular.woff2','InterTight-SemiBold.woff2','InterTight.woff2'])
    allowed.add(pathToFileURL(path.join(__dirname,'..','assets','launcher',font)).href);
  let panel=null,service=null,bound=null,changeTimer=null,retiring=null;
  let interrupted=false;
  const renewing=()=>{
    const b=getRenewingBinding?.();
    return !!bound&&!!b&&b.owner===bound.owner&&b.generation===bound.generation;
  };
  const current=()=>{
    const binding=getBinding();
    if(!binding&&bound&&renewing()&&watch&&consent)interrupted=true;
    return !interrupted&&!!bound&&!!binding&&binding.owner===bound.owner&&binding.generation===bound.generation;
  };
  const checked=event=>current()&&panel&&!panel.isDestroyed()&&event.sender===panel.webContents&&event.senderFrame===panel.webContents.mainFrame&&event.senderFrame.url===entry;
  function changed(){
    observe();
    if(changeTimer||!panel)return;
    changeTimer=setTimeout(()=>{changeTimer=null;if(current()&&panel&&!panel.isDestroyed()&&panel.webContents.getURL()===entry)panel.webContents.send('synk:estimate-updated');},200);
  }
  let refreshTimer,last=null,version=0,paused=false,revision=0;
  let watch='',sessionKey='',stopped=null;
  const scope=boxes=>boxes?.length?require('node:crypto').createHash('sha256')
    .update(JSON.stringify([sessionKey,boxes.map(b=>[b.id,b.label,b.provider]).sort()])).digest('hex'):'';
  function stopWatch(reason='중지',preserve=true){
    if(!watch||!current())return;
    watch='';paused=true;revision++;clearTimeout(refreshTimer);refreshTimer=null;
    stopped={owner:bound.owner,generation:bound.generation,reason};
    if(!panel){version++;clear(preserve);}else invalidate();
  }
  let running=null,health=monitor(),connecting=false;
  async function gmailEntry(b){
    const store=device(b.owner);
    const config=await store.config().catch(()=>null);
    if(!config)return null;
    if(config.gmail)return {key:hash([b.owner,b.generation,config.gmail]),office:false};
    const office=await store.officeKey().catch(()=>'');
    return office?{key:hash([b.owner,b.generation,office]),office:true,source:office}:null;
  }
  async function quickConnect(key){
    const b=getBinding();
    const idle=()=>!!b&&same(b)&&!panel&&!service&&!restoring&&!watch&&!consent&&!importing;
    if(!deviceEnabled||!key||!idle())return copy.setupBusy;
    const store=device(b.owner);
    try{
      const offer=await gmailEntry(b);
      if(!idle()||offer?.key!==key||store.consent())return copy.setupBusy;
      if(offer.office&&!await store.useOffice(offer.source,idle))return copy.setupFail;
      if(!idle()||store.consent())return copy.setupBusy;
      const ok=await open();
      const original=service;
      if(!ok?.ok||!original||!same(b)||!current()||!panel||watch||consent)return ux.unavailable;
      const stamp=version;
      const valid=()=>same(b)&&current()&&!!panel&&original===service&&stamp===version&&!watch&&!consent;
      const state=await original.snapshot();
      if(!valid()||!state?.ok||state.data.boxes?.length)return ux.opened;
      const fresh=await gmailEntry(b);
      if(!valid()||!fresh||fresh.office||!offer.office&&fresh.key!==key||
          offer.office&&hash((await store.config()).gmail)!==offer.source||!valid())return ux.unavailable;
      invalidate();
      const result=await original.action('connect',{provider:'gmail'});
      return same(b)&&current()&&original===service&&result?.ok?ux.opened:ux.unavailable;
    }catch{return ux.unavailable;}
  }
  async function retryNow(key){
    const b=bound,original=service,prior=consent,session=sessionKey;
    const valid=()=>!!prior&&!!key&&key===watch&&current()&&same(b)&&original===service&&session===sessionKey&&prior===consent&&!paused;
    if(!valid()||!retrying||running)return ux.wait;
    const run=running=Symbol();
    try{
      const state=await original.snapshot();
      if(!valid()||state?.data?.boxes?.some(x=>x.phase==='scanning'))return ux.wait;
      const shop=await settings(true),config=await device(b.owner).config();
      if(!valid())return ux.unavailable;
      const check=decision(valid(),prior,b.owner,state,shop,config,true);
      if(check==='revoke'){halt(copy.deniedResume);return copy.deniedResume;}
      if(check!=='ok'||scope(state.data.boxes)!==watch){health.begin();halt(copy.failure);return copy.retryLater;}
      health.begin();
      const result=await original.action('scan',{});
      if(!valid())return ux.unavailable;
      if(!result?.ok){halt(copy.failure);return copy.failure;}
      observe();
      return ux.retryStart;
    }catch{if(valid())halt(copy.failure);return copy.failure;}
    finally{if(running===run)running=null;}
  }
  async function setWatch(enable,key,keep=false){
    if(enable==='gmail'){
      if(connecting)return copy.setupBusy;
      connecting=true;
      try{return await quickConnect(key);}finally{connecting=false;}
    }
    if(enable==='retry')return retryNow(key);
    if(typeof enable!=='boolean')return false;
    if(!enable){
      version++;
      if(restoring&&!watch)clear();
      const owner=getBinding()?.owner;
      const removed=revoke(owner);
      stopWatch(removed?copy.stopped:copy.attentionStopped);
      if(owner)stopped={...getBinding(),reason:removed?copy.stopped:copy.attentionStopped};
      return removed?true:'disk';
    }
    const original=service,stamp=version;
    if(!key||!original||!panel||!current()||!autoShop(await settings()))return false;
    const state=await original.snapshot();
    if(!state?.ok||!current()||!panel||original!==service||stamp!==version||
      scope(state.data?.boxes)!==key||state.data.boxes.some(b=>b.phase!=='complete'))return false;
    if(!keep&&deviceEnabled&&!revoke(bound.owner))return false;
    if(keep){
      if(!deviceEnabled)return false;
      const b=bound,shop=await settings();
      if(!same(b)||!autoShop(shop))return false;
      const store=device(b.owner),config=await store.config();
      if(!same(b)||!panel||original!==service||stamp!==version||state.data.boxes.some(x=>x.provider!=='naver'&&!config[x.provider]))return false;
      const id=signature(b.owner,state.data.boxes,shop,config);
      if(!id)return false;
      const now=Date.now(),since=Math.min(now,...state.data.boxes.map(box=>Number.isSafeInteger(box.completedAt)&&box.completedAt>0?box.completedAt:now));
      const doc=tally(state.data,{id,seen:[],since},now,true).next;
      try{store.remember(doc);}catch{return false;}
      consent=doc;attempted=JSON.stringify([b.owner,b.generation]);
    }
    health=monitor();health.seed(state.data.boxes);
    stopped=null;retrying=false;watch=key;version++;
    if(paused){
      paused=false;
      const expected=sessionKey;
      follow(original,()=>sessionKey===expected&&current()&&!!(panel||watch));
    }
    return true;
  }
  const device=owner=>deviceStore({userData,owner,safe:safeStorage});
  let consent=null,attempted='',restoring=null,probeTimer,importing=false;
  let retrying=false,notificationFailed=false;
  const same=b=>b&&getBinding()?.owner===b.owner&&getBinding()?.generation===b.generation;
  function alert(body){
    try{notificationFailed=!notify||notify({title:copy.notifyTitle,body})===false;}catch{notificationFailed=true;}
  }
  function revoke(owner){
    consent=null;clearTimeout(probeTimer);probeTimer=null;
    if(!owner||!deviceEnabled)return true;
    try{return device(owner).revoke();}catch{return false;}
  }
  function halt(reason,preserve=reason!=='연결 상태 확인 필요'){
    if(!current())return;
    const live=!!consent;
    if(live&&reason===copy.failure){
      health.fail();if(!retrying)alert(copy.retryLater);
      retrying=true;
      return;
    }
    const erased=!live||revoke(bound.owner);
    if(live)alert(erased?copy.deniedResume:copy.attentionStopped);
    stopWatch(erased?reason:copy.attentionStopped,!live&&preserve);
  }
  async function available(){
    const b=getBinding();
    if(!deviceEnabled||!b)return {};
    try{
      const setup=await device(b.owner).canInstall();
      if(!same(b))return {};
      const offer=!service&&!panel&&!restoring&&!importing&&!device(b.owner).consent()?await gmailEntry(b):null;
      if(!same(b))return {};
      return {...(offer?{gmailKey:offer.key,office:offer.office}:{}),setup,pending:!consent&&!!device(b.owner).consent(),damaged:setup&&device(b.owner).damaged(),quiet:notificationFailed||!notify||canNotify?.()===false,launch:!!atLogin?.(),busy:!!service||!!restoring||importing};
    }catch{return {error:true,pending:!!stopped&&stopped.reason!==copy.stopped};}
  }
  async function install(){
    const b=getBinding();
    if(!deviceEnabled||!b||!chooseFile||importing||connecting||panel||service||restoring)return copy.setupBusy;
    importing=true;
    try{
      const selected=await chooseFile(copy.setupPick,copy.setupFilter);
      if(!same(b)||!selected)return copy.setupCancel;
      return await device(b.owner).install(selected,()=>same(b)&&!panel&&!service&&!restoring)?copy.setupOk:copy.setupFail;
    }catch{return copy.setupFail;}finally{importing=false;}
  }
  function watchService(binding,live){
    return serviceFactory({root:path.join(userData,'Estimate'),owner:binding.owner,safe:safeStorage,isCurrent:live,
      readConfig:()=>deviceEnabled?device(binding.owner).config():readClientConfig({filename:configPath(process.env,process.platform,userData)}),
      openExternal:async url=>{if(!live()||!panel)throw Error('AUTH_CHANGED');return shell.openExternal(url);},onChange:changed});
  }
  // Scope changes revoke an opt-in. A failed read must never count as a changed scope.
  function decision(active,doc,owner,state,shop,config,rescan=false){
    if(!active)return 'stop';
    if(!state?.ok||!shop||!config)return 'retry';
    const boxes=state.data?.boxes;
    if(!autoShop(shop)||!boxes?.length||boxes.some(x=>x.provider!=='naver'&&!config[x.provider])||
       signature(owner,boxes,shop,config)!==doc.id)return 'revoke';
    // Only a scoped rescan may recover a mailbox in the ready/error phase.
    return !rescan&&boxes.some(x=>!['complete','scanning','partial'].includes(x.phase))?'retry':'ok';
  }
  function observe(){
    if(!consent||!watch||probeTimer||!current())return;
    const original=service,before=consent,key=sessionKey;
    const valid=()=>!!watch&&before===consent&&key===sessionKey&&original===service&&current();
    probeTimer=setTimeout(async()=>{
      probeTimer=null;
      try{
        if(!valid())return;
        const state=await original.snapshot();
        if(!valid())return;
        const boxes=state?.data?.boxes;
        if(!state?.ok){halt(copy.failure);return;}
        if(scope(boxes)!==watch){halt(copy.deniedResume);return;}
        if(boxes.some(b=>b.phase==='partial')){halt(copy.failure);return;}
        if(boxes.some(b=>b.phase!=='complete'))return;
        const shop=await settings(true),config=await device(bound?.owner).config();
        if(!valid())return;
        const check=decision(valid(),before,bound.owner,state,shop,config);
        if(check!=='ok'){if(check!=='stop')halt(check==='revoke'?copy.deniedResume:copy.failure);return;}
        if(health.success(boxes)){retrying=false;alert(ux.recovered);}
        if(retrying)return;
        const projected=await orders(state,original,version,true,shop);
        if(!valid())return;
        // Cake fill-only and change stamps belong to the original thread.
        const threads=(state.data.threads||[]).map((t,i)=>Number.isSafeInteger(projected.data.threads?.[i]?.tradeMissing)
          ?projected.data.threads[i]:t);
        const {event,next}=tally({threads},before,Date.now());
        if(next.seen.length!==before.seen.length||next.seen.some((k,i)=>k!==before.seen[i])){
          device(bound.owner).remember(next);consent=next;
          if(event.n||event.review||event.missing)alert(format('notifyBody',event));
        }
      }catch{if(valid())halt(copy.failure);}
    },350);
    probeTimer.unref?.();
  }
  async function restore(b){
    if(!deviceEnabled||!b||!same(b)||panel||service||importing)return;
    const store=device(b.owner);
    let doc;
    try{doc=store.consent();}catch{
      stopped={...b,reason:copy.unavailable};alert(copy.unavailable);return;
    }
    if(!doc)return;
    const startVersion=version;
    if(retiring)await retiring;
    if(startVersion!==version||!same(b)||service||panel||importing)return;
    const key=require('node:crypto').randomUUID();
    bound={...b};sessionKey=key;
    let checking=true;
    const live=()=>key===sessionKey&&current()&&!!(checking||panel||watch);
    try{
      const shop=await settings(true);
      if(!live())return;
      if(!shop)throw Error('TEMPORARY');
      if(!autoShop(shop))throw Error('SHOP');
      const config=await store.config();
      if(!live())return;
      const original=service=watchService(b,live);
      const state=await original.snapshot();
      if(!live())return;
      const boxes=state?.data?.boxes;
      const check=decision(live(),doc,b.owner,state,shop,config);
      if(check==='stop')return;
      if(check!=='ok')throw Error(check==='revoke'?'SCOPE':'TEMPORARY');
      health=monitor();health.seed(boxes);health.begin();
      consent=doc;stopped=null;watch=scope(boxes);version++;
      checking=false;
      follow(original,live);
      void Promise.resolve(original.action('scan',{})).then(result=>{
        if(!live()||!consent)return;
        if(!result?.ok)halt(copy.failure);else observe();
      }).catch(()=>{if(live()&&consent)halt(copy.failure);});
    }catch(error){
      if(key===sessionKey&&current()){
        const changed=['SCOPE','SHOP'].includes(error.message);
        const erased=!changed||revoke(b.owner);
        stopped={...b,reason:!erased?copy.attentionStopped:changed?copy.deniedResume:copy.retryNext};
        alert(stopped.reason);clear();
      }
    }finally{checking=false;}
  }
  function maybeResume(){
    const b=getBinding();
    if(!deviceEnabled||!b||panel||service||importing||attempted===JSON.stringify([b.owner,b.generation]))return;
    if(restoring)return;
    const attempt=version;
    const run=async()=>{
      if(attempt!==version||!same(b))return;
      attempted=JSON.stringify([b.owner,b.generation]);
      await restore(b);
    };
    restoring=Promise.resolve().then(()=>protectedRun?protectedRun(run):run()).catch(()=>{}).finally(()=>{
      restoring=null;
      if(!same(b))maybeResume();
    });
  }
  let chatSession=null;
  function invalidate(){last=null;version++;}
  async function settings(scheduled=false){
    try{
      const plan=await readPlan?.(scheduled);
      return plan?.ok===true?{...plan.canon?.identity,...plan.canon?.essence}:null;
    }catch{return null;}
  }
  // 가게 업무와 한 벌로 쓰는 영업시간(solio-shop-hours.cjs). 저장한 적이 없으면 null이고, 읽지 못했으면 규칙이 없는 것처럼 지나가지 않게 그 사실을 넘긴다
  async function shopHours(scheduled=false){
    if(!readHours)return null;
    try{const hours=await readHours(scheduled);return hours?.ok===false?{unavailable:true}:hours??null;}
    catch{return {unavailable:true};}
  }
  async function orders(value,source,stamp,internal=false,verifiedShop=null){
    if(!value?.ok||!value.data)return value;
    const data={...value.data};
    const named=[data.threads,data.selectedThreads].some(rows=>rows?.some(t=>t.cakeOrder||t.orderAlert||t.orderMail?.trade));
    const shop=named?verifiedShop||await settings(!panel&&!!consent):null;
    const hours=cakeShop(shop)?await shopHours(!panel&&!!consent):null;
    let orderRules;
    if(cakeShop(shop)&&source===service&&current()&&chatSession){
      try{
        const rules=chatSession.store.snapshot();
        if(hasRule(rules))orderRules=limits(rules);
      }catch{orderRules={unavailable:true};}
    }
    const projectionShop=withHours(orderRules?{...shop,orderRules:withLead(orderRules,hours)}:shop,hours);
    for(const key of ['threads','selectedThreads']){
      if(Array.isArray(data[key]))data[key]=data[key].map(t=>{
        const {orderMail,orderAlert,...plain}=t;
        const handled=t.sentQuoteReply||t.repliedSinceRequest||t.activityId||t.awaitingEvidence||
          t.status==='review'&&t.reason!=='직접 답할 내용인지 확인해 주세요.';
        if(!shop&&!handled&&(orderAlert||orderMail?.trade||t.cakeOrder)&&['reply','review','promise','draft'].includes(t.status))
          return {...plain,status:'review',replyDraft:'',quoteRequest:null,canRepeatSameThread:false,reason:ux.inspect,
            ...(internal?{orderMail,orderAlert,tradeHeld:true}:{})};
        if(orderAlert&&autoShop(shop)&&!t.awaitingEvidence&&!t.orderUncertain&&['review','reply','promise','draft'].includes(t.status)){
          const {cakeOrder,...shown}=plain;
          return {...shown,reason:describeAlert(orderAlert),status:'review',replyDraft:'',canRepeatSameThread:false,quoteRequest:null,
            ...(internal?{orderMail,orderAlert}:{})};
        }
        const trade=projectTrade(plain,orderMail,shop);
        if(trade)return internal?{...trade,orderMail}:trade;
        const projected=projectOrder(plain,cakeShop(shop),projectionShop);
        const ruleCheck=internal&&projected.status==='review'&&t.cakeOrder&&projectOrder(plain,cakeShop(shop)).status==='reply';
        return internal?{...projected,orderMail,orderRuleCheck:!!ruleCheck,orderFields:cakeShop(shop)&&t.cakeOrder?require('./solio-order-shop.cjs').shopNote(t.cakeOrder,t.evidence||t.request,{canon:projectionShop})?.fields:undefined,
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
    if(!readPlan||paused||!valid())return;
    const initial=revision,live=valid;
    valid=()=>!paused&&initial===revision&&live();
    refreshTimer=setTimeout(async()=>{
      if(!valid())return;
      if(running){follow(original,live);return;}
      const run=running=Symbol();
      let attemptedScan=false;
      try{
        const before=watch,prior=consent,owner=bound.owner;
        const state=before?await original.snapshot():null;
        if(!valid()||before!==watch||prior!==consent)return;
        if(state?.data?.boxes?.some(b=>b.phase==='scanning'))return;
        if(watch){health.begin();attemptedScan=true;}
        const shop=await settings(true);
        if(!valid()||before!==watch||prior!==consent)return;
        if(consent&&!shop){halt(copy.failure);return;}
        if(!watch&&!cakeShop(shop))return;
        if(!autoShop(shop)){if(watch)halt('가게 설정 확인 필요');return;}
        if(watch){
          if(!state?.ok&&prior){halt(copy.failure);return;}
          if(!state?.ok||scope(state.data?.boxes)!==watch){halt('연결 상태 확인 필요');return;}
          if(prior){
            const config=await device(owner).config();
            if(!valid()||prior!==consent)return;
            const check=decision(valid(),prior,owner,state,shop,config,true);
            if(check!=='ok'){if(check!=='stop')halt(check==='revoke'?copy.deniedResume:copy.failure);return;}
          }
        }
        if(valid()){
          const result=await original.action('scan',{});
          if(valid()&&watch&&result?.ok===false)halt(consent?copy.failure:'메일 확인 실패');
          else if(valid()&&watch&&!panel&&result?.ok)await orders(result,original,version,true);
        }
      }catch{
        if(valid()&&watch){
          if(!attemptedScan)health.begin();
          halt(consent?copy.failure:'메일 확인 실패');
        }
      }
      finally{if(running===run)running=null;if(valid())follow(original,live);}
    },5*60*1000);
    refreshTimer.unref?.();
  }
  function clear(keep=false){
    consent=null;clearTimeout(probeTimer);probeTimer=null;
    running=null;health=monitor();
    interrupted=false;watch='';sessionKey='';paused=false;retrying=false;notificationFailed=false;revision++;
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
      const hours=await shopHours();
      if(active!==chatSession||!checked(event))return denied();
      return chatAction(name,input,{
        store:saveHours?shareHours(active.store,hours,saveHours):active.store,hours,signal:active.controller.signal,settings,shopUI:{parent:panel},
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
    if(name==='connect'||name==='disconnect'){
      const keep=!!consent;
      watch='';
      if(!revoke(bound.owner))return {ok:false,code:'STORAGE',message:copy.attentionStopped};
      if(keep){stopped={...bound,reason:copy.deniedResume};alert(copy.deniedResume);}
    }
    invalidate();
    const stamp=version;
    const value=await orders(await original.action(name,input),original,stamp);
    return original===service&&checked(event)?value:denied();
  });
  function sync(){
    if(bound&&!current()){
      if(!getBinding()&&interrupted&&renewing())return;
      if(interrupted)attempted='';
      clear();
    }
    maybeResume();
    const active=getBinding();
    if(stopped&&(stopped.owner!==active?.owner||stopped.generation!==active?.generation))stopped=null;
    if(last&&(last.owner!==active?.owner||last.generation!==active?.generation||Date.now()-last.checked>15*60000))invalidate();
  }
  async function open(){
    sync();const binding=getBinding();
    if(!binding||importing)return denied();
    if(restoring){await restoring;if(!same(binding))return denied();}
    if(retiring){
      await retiring;
      const latest=getBinding();
      if(!latest || latest.owner!==binding.owner || latest.generation!==binding.generation)return denied();
    }
    if(panel&&!panel.isDestroyed()){panel.show();panel.focus();return {ok:true};}
    const ses=session.fromPartition('estimate-private');
    // 「복사」는 이 창의 첫 화면이 글을 쓰는 것만 연다(2026-12-26). 클립보드를 읽는 것과 그 밖의 허락은 모두 닫아 둔다.
    const copying=(wc,permission,details)=>permission==='clipboard-sanitized-write'&&!!panel&&!panel.isDestroyed()&&wc===panel.webContents&&details?.isMainFrame!==false&&(details?.requestingUrl||wc.getURL())===entry;
    ses.setPermissionRequestHandler((wc,permission,answer,details)=>answer(copying(wc,permission,details)));
    ses.setPermissionCheckHandler((wc,permission,_origin,details)=>copying(wc,permission,details));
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
    service ||= watchService(binding,live);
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
    if(restoring)await restoring;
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
      const previous=consent,owner=bound.owner;
      const config=previous?await device(owner).config().catch(()=>null):null;
      if(service!==original||!current()||stamp!==version||previous!==consent)return null;
      const check=previous?decision(true,previous,owner,value,shop,config):'ok';
      if(previous&&check==='retry'){
        halt(copy.failure);
        if(!value?.ok)return {ok:true,data:{boxes:[],threads:[],watch:{key:watch,enabled:true,remembered:true,retrying:true,health:health.info()}}};
      }else if(check==='revoke'||!value?.ok||key!==watch||!autoShop(shop)){
        halt('연결과 가게 설정 확인 필요',value?.ok&&key===watch);
        if(panel&&service===original&&current()&&value?.ok){
          if(key&&autoShop(shop))value.data.watch={key,enabled:false};
          value.data.watchStopped=stopped?.reason;
          return value;
        }
        return offline();
      }
    }
    if(value?.ok&&key)value.data.watch={key,enabled:!!watch,...(deviceEnabled?{...(consent?{health:health.info()}:{}),remembered:!!consent,retrying:!!consent&&retrying,canRemember:!!panel&&require('./estimate-store.cjs').secureAvailable(safeStorage)}: {})};
    if(value?.ok&&stopped)value.data.watchStopped=stopped.reason;
    return service===original&&current()&&stamp===version?value:null;
  }
  // refresh: 가게 업무에서 영업시간을 고치면 열어 둔 창의 문의도 새 기준으로 다시 읽는다
  return {open,sync,install,available,refresh:changed,close:()=>{stopped=null;clear();},opsSnapshot,setWatch,revenueQuotes};
}
module.exports={createEstimateWindow};
