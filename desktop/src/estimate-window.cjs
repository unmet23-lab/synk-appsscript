'use strict';

const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createBackgroundEstimateService}=require('./estimate-background.cjs');
const {readClientConfig,configPath}=require('./estimate-auth.cjs');
const {cakeShop,projectOrder}=require('./solio-cake-inquiry.cjs');
const {ruleStore,limits,hasRule}=require('./estimate-chat-rules.cjs');
const {autoShop,projectTrade}=require('./solio-trade-order.cjs');
const {monitor,whole}=require('./estimate-poll-health.cjs');
const ux=require('./solio-customer-copy.json');
const {deviceStore,mailSignature,agreed,hash}=require('./estimate-device.cjs');
const {tally,news,copy,describeAlert}=require('./estimate-order-events.cjs');
const {chatAction,isChatAction}=require('./estimate-chat.cjs');
const {withHours,withLead,shareHours}=require('./solio-shop-hours.cjs');

function createEstimateWindow({BrowserWindow,ipcMain,session,safeStorage,shell,userData,getBinding,getParent,readPlan,readHours,saveHours,getRenewingBinding,deviceEnabled=false,notify,canNotify,onMail,onToday,onOwnCopy,chooseFile,atLogin,protectedRun,serviceFactory=createBackgroundEstimateService}){
  const base=path.join(__dirname,'..','renderer','estimate');
  const entry=pathToFileURL(path.join(base,'index.html')).href;
  const allowed=new Set(['index.html','estimate.css','estimate-ui.js','estimate-demo.js','estimate-chat.css','estimate-chat.js'].map(name=>pathToFileURL(path.join(base,name)).href));
  for(const font of ['SUIT.woff2','InterTight-Regular.woff2','InterTight-SemiBold.woff2','InterTight.woff2'])
    allowed.add(pathToFileURL(path.join(__dirname,'..','assets','launcher',font)).href);
  let panel=null,service=null,bound=null,changeTimer=null,retiring=null;
  // 같은 회원의 토큰을 새로 받는 동안에는 회원이 잠깐 비어 보인다(회원과 세대는 그대로다). 그동안 창의 일과 새 확인은 쉬고,
  // 열어 둔 창과 하던 읽기는 그대로 둔다. interrupted는 그 틈에 쉰 일이 있다는 표시이고, 회원이 돌아오면 이어서 한다(pickUp)
  let interrupted=false;
  const renewing=()=>{
    const b=getRenewingBinding?.();
    return !!bound&&!getBinding()&&!!b&&b.owner===bound.owner&&b.generation===bound.generation;
  };
  const current=()=>{
    if(!bound)return false;
    if(same(bound))return true;
    if(renewing())interrupted=true;
    return false;
  };
  const alive=()=>current()||renewing();
  const checked=event=>current()&&panel&&!panel.isDestroyed()&&event.sender===panel.webContents&&event.senderFrame===panel.webContents.mainFrame&&event.senderFrame.url===entry;
  // 「오늘」이 다시 읽게 한다. 한꺼번에 여러 가지가 달라져도 한 번만 알린다
  let poked=null;
  function poke(){
    if(!onMail||poked)return;
    poked=setTimeout(()=>{poked=null;onMail();},100);
    poked.unref?.();
  }
  // 메일함을 다 읽었고 목록이나 메일함의 연결 상태가 달라졌으면 본체에 알린다. 앱을 켠 뒤 뒤에서 읽은 밤사이 문의도, 끊긴 메일함을 다시 이어 달라는 카드도 「오늘」에 바로 선다
  let mailTimer=null,mailSeen='';
  function tell(){
    if(!onMail||mailTimer||!service)return;
    const original=service;
    mailTimer=setTimeout(async()=>{
      mailTimer=null;
      const state=await Promise.resolve(original.snapshot()).catch(()=>null);
      if(original!==service||!current()||!state?.ok||state.data.boxes?.some(b=>b.phase==='scanning'))return;
      const key=hash([(state.data.threads||[]).map(t=>[t.id,t.evidenceId,t.status]),(state.data.boxes||[]).map(b=>[b.id,b.phase,b.settled,b.problem,b.cut])]);
      if(key!==mailSeen){mailSeen=key;poke();}
    },400);
    mailTimer.unref?.();
  }
  function changed(){
    observe();tell();
    if(changeTimer||!panel)return;
    changeTimer=setTimeout(()=>{changeTimer=null;if(current()&&panel&&!panel.isDestroyed()&&panel.webContents.getURL()===entry)panel.webContents.send('synk:estimate-updated');},200);
  }
  let refreshTimer,last=null,version=0,paused=false,revision=0;
  let watch='',sessionKey='',stopped=null;
  // 보내는 중인 답장. 그동안은 창을 닫아도 메일함 확인을 끝내지 않는다
  const holds=new Set(),needed=()=>!!(panel||watch||holds.size);
  function keep(){
    const one=Symbol();holds.add(one);
    return ()=>{if(holds.delete(one)&&service&&!needed())shut();};
  }
  // 메일함 확인을 끝냈다. 써 둔 답장을 더는 보낼 수 없으므로 「오늘」도 다시 읽는다
  function shut(preserve=true){clear(preserve);poke();}
  const scope=boxes=>boxes?.length?require('node:crypto').createHash('sha256')
    .update(JSON.stringify([sessionKey,boxes.map(b=>[b.id,b.label,b.provider]).sort()])).digest('hex'):'';
  function stopWatch(reason='중지',preserve=true){
    if(!watch||!current())return;
    watch='';paused=true;revision++;clearTimeout(refreshTimer);refreshTimer=null;
    stopped={owner:bound.owner,generation:bound.generation,reason};
    if(!panel&&!holds.size){version++;shut(preserve);}else{invalidate();poke();}
  }
  let running=null,health=monitor(),connecting=false;
  // 먼저 읽어 두기를 마지막에 어떻게 고르셨는가. 메일함을 잇거나 푸는 동안 그 창에서 다시 고르셨으면 끝난 뒤에 그것을 따른다. joining은 지금 잇거나 푸는 중인 수다
  let wanted=false,joining=0;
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
      // 누르기 전에 읽으신 안내에 먼저 읽어 두는 일까지 적혀 있다
      wanted=true;
      const result=await original.action('connect',{provider:'gmail'});
      if(!same(b)||!current()||original!==service||!result?.ok)return ux.unavailable;
      if(wanted)await agree(original);
      return ux.opened;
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
  async function setWatch(enable,key){
    if(enable==='gmail'){
      if(connecting)return copy.setupBusy;
      connecting=true;
      try{return await quickConnect(key);}finally{connecting=false;}
    }
    if(enable==='retry')return retryNow(key);
    if(enable==='on')return switchOn(key);
    if(enable!==false)return false;
    version++;wanted=false;
    if(restoring&&!watch)clear();
    const owner=getBinding()?.owner;
    const removed=revoke(owner);
    stopWatch(removed?copy.stopped:copy.attentionStopped);
    if(owner)stopped={...getBinding(),reason:removed?copy.stopped:copy.attentionStopped};
    return removed?true:'disk';
  }
  function begin(original,boxes){
    health=monitor();health.seed(boxes);
    stopped=null;retrying=false;warned=false;locked=false;watch=scope(boxes);version++;
    if(paused){
      paused=false;
      const expected=sessionKey;
      follow(original,()=>sessionKey===expected&&current()&&needed());
    }
  }
  // 지금 이은 메일함 모두를 솔리오를 켤 때마다 먼저 읽기로 적는다. 첫 확인이 끝나기를 기다리지 않는다.
  // key는 고르실 때 보신 메일함들이다(scope). 이은 메일함이 없는 것을 보셨으면 'none'이고, 무엇이 이어져 있는지 아직 읽지 않았으면 비어 있다. 그사이 달라졌으면 적지 않고 null을 준다
  async function agree(original,key=''){
    const b=bound,stamp=version;
    const valid=()=>!!b&&!!original&&original===service&&stamp===version&&same(b)&&current();
    if(!deviceEnabled||!valid())return false;
    const store=device(b.owner),state=await original.snapshot(),config=await store.config().catch(()=>null);
    const boxes=state?.data?.boxes;
    if(!valid()||!state?.ok||!config||!boxes?.length||boxes.some(x=>x.provider!=='naver'&&!config[x.provider]))return false;
    if(key&&scope(boxes)!==key)return null;
    const id=mailSignature(b.owner,boxes,config);
    if(!id)return false;
    const now=Date.now(),since=Math.min(now,...boxes.map(box=>Number.isSafeInteger(box.completedAt)&&box.completedAt>0?box.completedAt:now));
    // mail은 이은 메일함에만 묶인 동의라는 표시다(estimate-device.cjs의 mailSignature)
    const doc=tally(state.data,{id,seen:[],since,mail:true},now,true).next;
    try{store.remember(doc);}catch{return false;}
    consent=doc;attempted=JSON.stringify([b.owner,b.generation]);
    begin(original,boxes);
    return true;
  }
  // 「켜 두기」. 이은 메일함이 있으면 창을 열지 않고 바로 켜고, 없으면 메일을 잇는 화면을 연다. 누르신 카드가 본 메일함과 달라졌으면 켜지 않고 false를 준다.
  // 메일함을 잇거나 푸는 동안에는 받지 않는다. 카드에서 보신 메일함과 끝난 뒤의 메일함이 다르다
  async function switchOn(key){
    const b=getBinding();
    if(!deviceEnabled||!b||importing||connecting)return ux.unavailable;
    if(restoring)await restoring;
    if(!same(b))return ux.unavailable;
    if(joining)return copy.setupBusy;
    if(key&&!consent&&!service)return false;
    wanted=true;
    if(!consent&&service){if(await agree(service,key)===null)return wanted=false;}
    else if(!consent&&!panel){
      attempted=JSON.stringify([b.owner,b.generation]);
      restoring=restore(b,true).catch(()=>{}).finally(()=>{restoring=null;});
      await restoring;
    }
    if(!same(b))return ux.unavailable;
    if(consent)return ux.on;
    return (await open())?.ok?ux.link:ux.unavailable;
  }
  const device=owner=>deviceStore({userData,owner,safe:safeStorage});
  let consent=null,attempted='',restoring=null,probeTimer,importing=false;
  // warned: 이어지지 않는다고 알린 적이 있다. locked: 비밀번호가 맞지 않는 메일함이 있다. rearm: 다음 확인을 다시 잡는다
  let retrying=false,warned=false,locked=false,rearm=null,notificationFailed=false;
  const same=b=>b&&getBinding()?.owner===b.owner&&getBinding()?.generation===b.generation;
  function alert(body){
    try{notificationFailed=!notify||notify({title:copy.notifyTitle,body})===false;}catch{notificationFailed=true;}
    // 솔리오를 보고 계시면 본체가 알림을 띄우지 않는다. 보고 계신 화면이 바로 달라져야 한다
    poke();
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
      // 노트북을 막 켰을 때처럼 잠깐 끊긴 것은 조용히 곧 다시 본다. 세 번 잇달아 읽지 못했을 때만 알린다
      const first=health.fail();
      retrying=true;
      if(!warned&&health.info().failures>(locked?1:2)){warned=true;alert(locked?copy.lostAlert:copy.retryLater);}
      if(first)rearm?.();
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
      return {...(offer?{gmailKey:offer.key,office:offer.office}:{}),can:require('./estimate-store.cjs').secureAvailable(safeStorage),setup,pending:!consent&&!!device(b.owner).consent(),damaged:setup&&device(b.owner).damaged(),quiet:notificationFailed||!notify||canNotify?.()===false,launch:!!atLogin?.(),busy:!!service||!!restoring||importing};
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
    if(!boxes?.length||boxes.some(x=>x.provider!=='naver'&&!config[x.provider])||!agreed(doc,owner,boxes,shop,config))return 'revoke';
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
        // 읽다가 멈춘 메일함. 글을 읽지 못한 메일이 한 통 있어도 끝까지 읽었으면 다 읽은 것이다
        const lost=boxes.filter(b=>b.phase==='partial'&&!whole(b));
        locked=lost.some(b=>b.problem==='MAIL_AUTH');
        if(lost.length)halt(copy.failure);
        if(boxes.some(b=>!whole(b)&&!lost.includes(b)))return;
        const shop=await settings(true),config=await device(bound?.owner).config();
        if(!valid())return;
        const check=decision(valid(),before,bound.owner,state,shop,config);
        if(check!=='ok'){if(check!=='stop')halt(check==='revoke'?copy.deniedResume:copy.failure);return;}
        if(!lost.length&&health.success(boxes)){retrying=false;if(warned)alert(ux.recovered);warned=false;}
        // 한 메일함이 끊겨도 다 읽은 메일함의 새 문의는 알린다
        if(retrying&&!lost.length)return;
        const projected=await orders(state,original,version,true,shop);
        if(!valid())return;
        // Cake fill-only and change stamps belong to the original thread.
        const threads=(state.data.threads||[]).map((t,i)=>Number.isSafeInteger(projected.data.threads?.[i]?.tradeMissing)
          ?projected.data.threads[i]:t).filter(t=>!lost.some(b=>b.id===t.boxId));
        const {event,next}=tally({threads},before,Date.now());
        if(next.seen.length!==before.seen.length||next.seen.some((k,i)=>k!==before.seen[i])){
          device(bound.owner).remember(next);consent=next;
          if(event.n||event.review||event.missing)alert(news(event));
        }
      }catch{if(valid())halt(copy.failure);}
    },350);
    probeTimer.unref?.();
  }
  // 지금 한 번 읽고, 끝나면 달라진 것을 살핀다
  function readNow(original,input){
    const key=sessionKey,live=()=>key===sessionKey&&original===service&&current()&&!!consent;
    health.begin();
    void Promise.resolve(original.action('scan',input)).then(result=>{
      if(!live())return;
      if(!result?.ok)halt(copy.failure);else observe();
      // 바뀐 것이 없어 알림이 오지 않았어도 첫 확인이 끝난 것은 적는다(reply의 reading)
      tell();
    }).catch(()=>{if(live())halt(copy.failure);});
  }
  // 토큰을 새로 받고 같은 회원이 돌아왔다. 그 틈에 쉰 확인을 그 자리에서 잇고, 열어 둔 창에도 다시 읽으라고 알린다
  function pickUp(){
    interrupted=false;
    if(!service)return;
    rearm?.();
    if(watch&&consent)readNow(service,{auto:true});
    changed();
  }
  // fresh: 방금 켜 두기를 누르셨다. 적어 둔 동의 대신 지금 이은 메일함으로 새로 적는다
  async function restore(b,fresh=false){
    if(!deviceEnabled||!b||!same(b)||panel||service||importing)return;
    const store=device(b.owner);
    let doc=null;
    if(!fresh){
      try{doc=store.consent();}catch{
        stopped={...b,reason:copy.unavailable};alert(copy.unavailable);return;
      }
      if(!doc)return;
    }
    const startVersion=version;
    if(retiring)await retiring;
    if(startVersion!==version||!same(b)||service||panel||importing)return;
    const key=require('node:crypto').randomUUID();
    bound={...b};sessionKey=key;
    let checking=true;
    const held=()=>key===sessionKey&&(checking||needed()),live=()=>held()&&current();
    try{
      const shop=await settings(true);
      if(!live())return;
      if(!shop)throw Error('TEMPORARY');
      const config=await store.config();
      if(!live())return;
      const original=service=watchService(b,()=>held()&&alive());
      const state=await original.snapshot();
      if(!live())return;
      const boxes=state?.data?.boxes;
      if(fresh){
        if(!await agree(original)){if(live())clear();return;}
      }else{
        // 잇자마자 끄셔서 아직 한 번도 훑지 않은 메일함도 여기서 이어서 읽는다
        const check=decision(live(),doc,b.owner,state,shop,config,true);
        if(check==='stop')return;
        if(check!=='ok')throw Error(check==='revoke'?'SCOPE':'TEMPORARY');
        consent=doc;begin(original,boxes);
      }
      checking=false;
      follow(original,live);
      // 켤 때마다 스스로 하는 확인이다. 비밀번호가 거절된 메일함에는 앱을 여러 번 다시 켜도 거듭 로그인하지 않는다
      readNow(original,fresh?{}:{auto:true});
    }catch(error){
      if(key===sessionKey&&current()){
        if(fresh){clear();return;}
        const changed=error.message==='SCOPE';
        const erased=!changed||revoke(b.owner);
        stopped={...b,reason:!erased?copy.attentionStopped:changed?copy.deniedResume:copy.retryNext};
        alert(stopped.reason);clear();
      }
    }finally{
      checking=false;
      // 토큰을 새로 받는 틈에 걸려 다 켜지 못했다. 반쯤 켠 것을 남기지 않고, 회원이 돌아오면 처음부터 다시 한다(maybeResume)
      if(key===sessionKey&&!consent){clear();attempted='';}
    }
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
  // 첫 실패 뒤에는 20초, 다음에는 1분 뒤에 다시 본다. 와이파이가 늦게 붙어도 아침 카드가 곧 선다.
  // 비밀번호가 거절된 메일함은 1분 뒤 한 번만 더 보고, 그 뒤로는 estimate-service.cjs가 한 시간에 한 번으로 줄인다
  const gap=()=>{
    const n=consent&&retrying?health.info().failures:0;
    return n===1?(locked?60:20)*1000:n===2&&!locked?60*1000:5*60*1000;
  };
  // Same user-connected mailboxes as opening the assistant. Never start a new connection.
  function follow(original,valid){
    if(!readPlan||paused||!valid())return;
    const initial=revision,live=valid;
    valid=()=>!paused&&initial===revision&&live();
    clearTimeout(refreshTimer);
    rearm=()=>{if(valid())follow(original,live);};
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
        // 감춰 둔 창은 새 메일을 스스로 읽지 않는다
        if(!watch&&(!cakeShop(shop)||panel?.isVisible?.()===false))return;
        if(!shop){if(watch)halt('가게 설정 확인 필요');return;}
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
          const result=await original.action('scan',{auto:true});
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
    },gap());
    refreshTimer.unref?.();
  }
  function clear(keep=false){
    holds.clear();clearTimeout(mailTimer);mailTimer=null;mailSeen='';consent=null;clearTimeout(probeTimer);probeTimer=null;
    running=null;health=monitor();
    interrupted=false;watch='';sessionKey='';paused=false;retrying=false;warned=false;locked=false;rearm=null;notificationFailed=false;revision++;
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
  // 메일 연결 화면이 켜고 끄는 칸을 그릴 자료
  const shown=value=>{if(value?.ok&&value.data&&deviceEnabled)value.data.watch={on:!!watch,can:require('./estimate-store.cjs').secureAvailable(safeStorage)};return value;};
  // 보기만 하는 동작. 그 밖의 동작은 「오늘」의 답장을 달라지게 한다
  const looks=new Set(['scan','more','openOriginal','openMailbox','readOriginal','repeatPreview','job']);
  const names=new Set(['connect','watch','today','ownCopy','scan','more','openOriginal','openMailbox','readOriginal','confirmReceipt','disconnect','mark','reopen','quote','rememberQuote','repeatPreview','saveRepeatedQuote','job','handoff','accept','finish']);
  ipcMain.handle('synk:estimate-read',async (event,selectedIds)=>{
    if(!checked(event))return denied();const original=service;
    const stamp=version;
    const value=shown(await orders(await original.snapshot(selectedIds),original,stamp));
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
    if(name==='watch'){
      if(typeof input.on!=='boolean')return {ok:false,code:'VALUE',message:'입력한 내용을 확인해 주세요.'};
      if(input.on)wanted=true;
      const done=input.on?await agree(original):await setWatch(false)===true;
      if(original!==service||!checked(event))return denied();
      if(!done)return {ok:false,code:'STORAGE',message:input.on?ux.unavailable:copy.attentionStopped};
      poke();
      const stamp=version,value=shown(await orders(await original.snapshot(),original,stamp));
      return original===service&&checked(event)?value:denied();
    }
    // 이 창에서 복사하거나 붙여 넣은 글은 새로 받은 문의가 아니다. 글은 남기지 않고 「복사 받기」에 알리기만 한다
    if(name==='ownCopy'){if(typeof input.text==='string')onOwnCopy?.(input.text);return {ok:true};}
    if(name==='today'){
      // 「오늘」을 앞으로 부르고 그 문의의 답장을 펼친다. 이 창은 본창 위에 떠 있으므로 닫는다.
      // 적던 칸이 남아 있거나(keep), 먼저 읽어 두기를 꺼 두어 창을 닫으면 메일함도 함께 닫히는 때에는 감춰만 둔다
      if(typeof input.threadId!=='string'||!onToday)return {ok:false,code:'VALUE',message:'입력한 내용을 확인해 주세요.'};
      const instance=panel;
      onToday(require('./solio-reply-ready.cjs').cardOf(input.threadId));
      setImmediate(()=>{if(panel===instance&&!instance.isDestroyed()){if(input.keep===true||!watch)instance.hide();else instance.close();}});
      return {ok:true};
    }
    // 메일함을 잇거나 풀면 먼저 읽어 두기의 범위가 달라진다. 잇는 화면의 칸에서 고르신 대로 새로 적고, 연결을 풀면 남은 메일함만 이어서 읽는다.
    // 적어 둔 동의는 메일함이 달라지는 순간 맞지 않게 되므로, 잇는 도중에 창을 닫으셔도 다른 범위로 읽는 일은 없다
    const held=consent,joins=name==='connect',parts=name==='disconnect',wish=joins?input.watch===true:parts&&held?.mail===true,off=joins&&input.watch===false;
    // 연결을 푸는 동안 창을 닫으셔도, 남은 메일함에 맞게 동의를 고쳐 적을 때까지는 끝내지 않는다. 잇는 동안 창을 닫으신 것은 그만두신 것이라 붙들지 않는다
    const release=parts?keep():null;
    let result;
    if(joins||parts)joining++;
    try{
      if(joins||parts){
        const {watch:_choice,...rest}=input;input=rest;
        watch='';wanted=wish;
        if(wish&&held){consent=null;clearTimeout(probeTimer);probeTimer=null;attempted='';}
        else if(!revoke(bound.owner))return {ok:false,code:'STORAGE',message:copy.attentionStopped};
      }
      invalidate();
      result=await original.action(name,input);
      if((joins||parts)&&(held||wish||wanted)&&original===service&&current()){
        const before=held||consent,on=wanted&&(result?.ok||!!before)&&await agree(original);
        if(!on&&original===service&&current()){
          if(wanted&&before)revoke(bound.owner);
          if(!wanted&&(off||wish))stopped={...bound,reason:copy.stopped};
          else if(held&&!(parts&&result?.data?.boxes?.length===0)){stopped={...bound,reason:copy.deniedResume};alert(copy.deniedResume);}
        }
      }
    }finally{if(joins||parts)joining--;release?.();}
    // 메일함이나 문의의 처리, 셈한 견적이 달라지면 「오늘」의 답장도 달라진다
    if(!looks.has(name)&&original===service&&current())poke();
    const stamp=version;
    const value=shown(await orders(result,original,stamp));
    return original===service&&checked(event)?value:denied();
  });
  function sync(){
    if(bound&&!current()){
      if(renewing())return;
      clear();
    }
    if(interrupted)pickUp();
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
    const live=()=>sessionKey===key&&current()&&needed();
    service ||= watchService(binding,()=>sessionKey===key&&alive()&&needed());
    instance.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    instance.webContents.on('will-navigate',(e,url)=>{if(url!==entry)e.preventDefault();});
    instance.webContents.on('will-redirect',e=>e.preventDefault());
    instance.webContents.on('will-attach-webview',e=>e.preventDefault());
    instance.on('closed',()=>{if(panel===instance){panel=null;chatSession?.controller.abort();if(!alive())clear(true);else if(!needed())shut();else version++;}});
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
    // 「켜 두기」를 누르실 때 무엇을 보셨는지 대조한다(agree)
    if(value?.ok)value.data.scope=key||'none';
    if(watch){
      const shop=await settings();
      if(service!==original||!current()||stamp!==version)return null;
      const previous=consent,owner=bound.owner;
      const config=previous?await device(owner).config().catch(()=>null):null;
      // 새 문의를 알린 표시(seen)만 바뀐 것이면 같은 동의다. 다 읽은 바로 그때 목록이 통째로 비지 않게 한다
      if(service!==original||!current()||stamp!==version||previous?.id!==consent?.id)return null;
      const check=previous?decision(true,previous,owner,value,shop,config):'ok';
      if(previous&&check==='retry'){
        halt(copy.failure);
        if(!value?.ok)return {ok:true,data:{boxes:[],threads:[],watch:{key:watch,enabled:true,remembered:true,retrying:true,health:health.info()}}};
      }else if(check==='revoke'||!value?.ok||key!==watch||!shop){
        halt('연결과 가게 설정 확인 필요',value?.ok&&key===watch);
        if(panel&&service===original&&current()&&value?.ok){
          if(key&&shop)value.data.watch={key,enabled:false};
          value.data.watchStopped=stopped?.reason;
          return value;
        }
        return offline();
      }
    }
    if(value?.ok&&key)value.data.watch={key,enabled:!!watch,...(deviceEnabled?{...(consent?{health:health.info()}:{}),remembered:!!consent,retrying:!!consent&&retrying}: {})};
    if(value?.ok&&stopped)value.data.watchStopped=stopped.reason;
    return service===original&&current()&&stamp===version?value:null;
  }
  // 답장 장부의 입구(estimate-service.cjs의 reply). 업무 창구의 보내기 책상(solio-reply-desk.cjs)만 부른다. 이 창의 화면에는 내지 않는다
  async function reply(op,input){
    sync();
    if(restoring)await restoring;
    const original=service;
    // 토큰을 새로 받는 동안이면 곧 다시 부르면 된다(later)
    if(!original||!current())return {ok:false,code:'CLOSED',later:!!original&&renewing()};
    const value=await original.reply(op,input);
    // 보내는 사이 토큰을 새로 받기 시작했어도 같은 회원의 일이라 그 답을 그대로 믿는다
    if(original!==service||!alive())return {ok:false,code:'AUTH_CHANGED'};
    // 켠 뒤 첫 확인이 끝나면 tell이 mailSeen을 적는다
    return op==='list'&&value?.ok?{...value,reading:!mailSeen}:value;
  }
  // refresh: 가게 업무에서 영업시간을 고치면 열어 둔 창의 문의도 새 기준으로 다시 읽는다
  return {open,sync,install,available,refresh:changed,close:()=>{stopped=null;clear();},opsSnapshot,reply,keep,setWatch,revenueQuotes};
}
module.exports={createEstimateWindow};
