'use strict';
const path=require('node:path');
const journey=require('./solio-customer-journey.cjs');
const {ui}=journey;
const {autoShop}=require('./solio-trade-order.cjs');
const {randomUUID}=require('node:crypto');
const {fsp,createLogin,memberBase,readMemberJson,writeAtomic,createLine}=require('./solio-member-file.cjs');
const {load,stamp,publish,error,templates}=require('./solio-ops-files.cjs');
const {hash,fromApp,addMail,addStatements,localDay,mobileSites}=require('./solio-ops-sources.cjs');
const outputFolders=Object.freeze({lead:'고객 연락',balance:'변경 견적과 잔금',shop:'가게 점검',delivery:'납품',tax:'정산',wait:'빈자리 안내',faq:'반복 질문',work:'업종별 업무'});
const {reconcile}=require('./solio-order-mail.cjs');
const {desk}=require('./solio-order-desk.cjs');
const {growth}=require('./solio-order-growth.cjs');
const {webCards,revenueCard,loadError}=require('./solio-cake-inbox.cjs');
const webText=require('./solio-cake-labels.json');
const {stats,copy,format,linkReceipts}=require('./estimate-order-events.cjs');
const kinds=Object.keys(outputFolders);
const studio=require('./solio-studio-service.cjs');
const replyDesk=require('./solio-reply-desk.cjs');
const commands=new Set(['setup','connect','open','disconnect','month','export','choose','saveRecipe','runRecipe','removeRecipe','studio','reply','copied']);
// 가게 업무의 장부에 적는 일. 누른 사람이 보던 가게(shop)를 꼭 함께 받아, 그사이 업무 폴더가 바뀌었으면 다른 가게에 적지 않는다
const writes=new Set(['issue','accept','rule','remove','train','plan','hours','daily','bring']);
const validKinds=ks=>Array.isArray(ks)&&ks.length>0&&ks.length<=kinds.length&&new Set(ks).size===ks.length&&ks.every(k=>kinds.includes(k));
const validMonth=m=>typeof m==='string'&&/^(?:19|20)\d\d-(?:0[1-9]|1[0-2])$/.test(m);
const validName=s=>typeof s==='string'&&s.trim()&&s.length<=32&&!/[\x00-\x1f]/.test(s);
const stale=()=>error('STALE','자료가 바뀌었습니다. 다시 읽고 내용을 확인해 주세요.');
const cancel=()=>error('CANCELLED','취소했습니다.');
// 전화 받아쓰기 줄(app.calls)도 반복 질문의 근거라 같은 도장에 넣는다. 뒤에서 새 통화를 받아쓰면 방금 본 카드로는 저장하지 않는다
// 마지막으로 읽은 때와 못 읽은 횟수(health)는 보이기만 한다. 넣으면 새 메일이 없어도 5분마다의 확인이 보고 계신 판을 낡은 것으로 만든다
const mailStamp=app=>hash(JSON.stringify([app.canon,app.boxes.map(({id,label,phase})=>[id,label,phase]),app.inbox,app.watch&&{...app.watch,health:undefined},app.calls||[]]));
const invalid=()=>error('VALUE','선택한 항목을 다시 확인해 주세요.');
function validate(input){
  const {action,id,revision,choice}=input||{};
  // 답장은 판(revision)이 아니라 본 답장의 번호(mark)로 대조한다. 새 메일이 와서 다른 카드가 바뀌어도 누른 답장은 그대로 나간다
  if(action==='reply'){if(!replyDesk.valid(input))throw invalid();return;}
  // 복사해 두신 글을 보는 것도 판과 상관없다. on은 켜고 끄는 것이고, seen은 화면이 이미 본 글의 지문이다
  if(action==='copied'){
    if(input.on===undefined?!Array.isArray(input.seen)||input.seen.length>24||!input.seen.every(p=>typeof p==='string'&&/^[0-9a-z]{1,16}$/.test(p)):typeof input.on!=='boolean')throw invalid();
    return;
  }
  if(!commands.has(action)||typeof revision!=='string'||!/^[0-9a-f]{24}$/.test(revision))throw invalid();
  if(action==='studio'&&(typeof input.payload!=='string'||input.payload.length>8*1024*1024+128))throw invalid();
  if(['choose','export','runRecipe','removeRecipe'].includes(action)&&(typeof id!=='string'||!/^[-a-zA-Z0-9_.]{1,100}$/.test(id)))throw invalid();
  if(action==='choose'&&(typeof choice!=='string'||!/^[-a-zA-Z0-9_]{1,40}$/.test(choice)))throw invalid();
  if(action==='saveRecipe'&&(!validName(input.name)||!validKinds(input.kinds)))throw invalid();
  if(action==='month'&&!validMonth(input.month))throw invalid();
}
function view(card){
  const {id,title,kind,detail,draft,label,blocked,open,ids,jobs,reply}=card;
  // ids는 그 줄에 든 주문이다. 오늘 넘긴 줄에 새 주문이 더해졌는지 화면이 이것으로 안다. jobs는 그 자리에서 끝낼 수 있는 일들이다
  return {id,title,kind,detail,draft:blocked?undefined:draft,label,blocked:!!blocked,open,...(ids?{ids}:{}),...(jobs?{jobs}:{}),...(reply?{reply}:{}),
    canExport:!blocked&&!!(card.make||card.outputs?.length||draft),
    choices:blocked?[]:(card.choices||[]).map(({id,label})=>({id,label}))};
}
const emptyStore=()=>({version:1,folder:null,state:{},history:[],recipes:[],month:''});
function checkedStore(doc){
  if(doc===null)return emptyStore();
  if(doc.version!==1||!Array.isArray(doc.recipes)||!Array.isArray(doc.history)||!doc.state||typeof doc.state!=='object'||
    doc.recipes.some(r=>!validKinds(r.kinds)||!validName(r.name))||doc.folder&&typeof doc.folder.path!=='string')throw error('BROKEN','저장된 연결 정보를 읽지 못했습니다.');
  return doc;
}
function suggest(doc,available,canon){
  const used=[...new Set([...doc.history].reverse())].reverse().filter(k=>available.has(k));
  if(used.length)return used;
  const order=/예약|스튜디오|미용|네일|사진/.test(canon.industry)?['wait','lead','faq','shop']:
    /제작|디자인|영상|개발/.test(canon.industry)?['balance','delivery','lead']:['work','lead','shop','faq'];
  return order.filter(k=>available.has(k));
}
function createOps({userData,getAuthState,pick,open,readApp,setWatch,setupMail,cakeInbox,marketingVideo,savePlan,saveHours,replies,copies,now=()=>new Date(),checkSites=mobileSites,domains}){
  const login=createLogin(getAuthState), queue=createLine(), base=memberBase(fsp,userData,'SolioOps');
  const backups=memberBase(fsp,userData,'SolioOpsBackups');
  const libraryBase=memberBase(fsp,userData,'SolioOpsLibrary');
  const modules=domains||[require('./solio-ops-sales.cjs'),require('./solio-ops-pack.cjs'),require('./solio-ops-shop.cjs'),require('./solio-ops-work.cjs'),require('./solio-marketing.cjs')];
  const schemas=Object.assign({},...modules.map(d=>d.schemas)), guide=Object.assign({},...modules.map(d=>d.guide));
  if(!domains){Object.assign(schemas,studio.schemas);Object.assign(guide,studio.guide);}
  let controller=new AbortController(), evidence=null;
  const pair=require('./solio-daily-pair.cjs').create();
  // 손님 메일의 답장을 미리 써 두고, 누르면 보낸다
  const letters=replies&&!domains?replyDesk.createReplyDesk({...replies,now:()=>now().getTime(),work:(held,run)=>execute(undefined,{held,run})}):null;
  const stop=()=>{pair.stop();evidence=null;controller.abort();controller=new AbortController();};
  // 복사 받기를 켜 두셨는지. 회원 파일(copies)을 읽을 때마다 맞춘다. 켜 두신 회원의 글만 본다. 끄기는 누르신 그 자리에서 듣는다. closing은 끄는 것을 아직 적고 있는 수다
  let agreed={id:'',on:false},closing=0;
  // 로그인 알림은 같은 계정의 토큰을 새로 받을 때도 온다. 하던 일을 멈추고 붙잡고 있는 답장을 놓는 것은 계정이 정말 바뀌었을 때만이다
  let member=login.login();
  function accountChanged(){
    const next=login.login();
    if(next?.id===member?.id&&next?.generation===member?.generation)return;
    member=next;letters?.drop();stop();
  }
  // inner는 보내기 책상이 뒤에서 가게 장부를 고치는 길이다. 같은 줄에 서고, 그사이 로그인이 바뀌었으면 하지 않는다
  async function execute(input,inner){
    const held=inner?.held??login.login(), signal=controller.signal;
    const guard=()=>{if(signal.aborted||!login.same(held))throw error('AUTH_CHANGED','로그인한 계정이 바뀌었습니다.');};
    if(!held)return {ok:false,code:'SIGN_IN_REQUIRED',message:'로그인한 뒤 이용해 주세요.'};
    const read=async()=>{const doc=checkedStore(await readMemberJson(fsp,base,held.id,512*1024));guard();agreed={id:held.id,on:doc.copies===true&&!closing};return doc;};
    let undone=null,undo=null,copied=null,shut=false;
    const off={ok:true,copied:null,off:true};
    try{
      if(input!==undefined)validate(input);
      // 고쳐 적는 글은 업무 자료를 새로 살피지 않고 바로 남긴다
      if(input?.action==='reply'&&input.op==='draft'&&letters)return await letters.note(input);
      // 되돌리기도 줄을 서지 않는다. 자료를 살피는 사이 붙잡는 시간이 지나면 되돌리신 답장이 나간다. 함께 적은 견적은 줄 안에서 거둔다
      if(input?.action==='reply'&&input.op==='unsend'&&letters)undone=await letters.unsend(input.token);
      if(input?.action==='copied'&&input.on===false){shut=true;closing++;agreed={id:held.id,on:false};}
      if(input?.action==='copied'&&input.on===undefined){
        if(letters&&copies){
          if(agreed.id!==held.id)await queue(held.id,read);
          guard();
          if(!agreed.on)return off;
          copied=await copies.look(held.id,input.seen);guard();
          // 보는 사이 끄셨으면 그 글은 버린다
          if(!agreed.on)return off;
        }
        // 문의일 수 없는 글이면 업무 자료를 살피지 않고 여기서 끝난다. other는 회원이 바뀐 뒤 처음 보는 글이라 넣지 않은 것이다
        if(!copied||copied.other)return {ok:true,copied:null,...(copied?{other:true}:{})};
      }
      return await queue(held.id,async()=>{
        guard();
        if(input?.action==='studio'&&input.payload.length<512){
          let q;
          try{q=JSON.parse(input.payload);}catch{throw invalid();}
          if(q?.cmd==='pair'&&['approve','poll','stop'].includes(q.value?.op)){
            const response=pair.command(q.value,input.revision);
            return {ok:true,revision:input.revision,response};
          }
        }
        const doc=await read();
        // Scope parsed cells to this queued action and the selected directory.
        // A refresh, another account or a folder switch must start from scratch.
        const parsed=input?new Map():undefined;
        const readFolder=(folder,digestOnly=false)=>load(folder.path,folder.stamp,schemas,guard,{parsed,digestOnly});
        const save=async()=>{
          pair.stop();
          const text=JSON.stringify(doc);
          if(Buffer.byteLength(text)>512*1024)throw error('LIMIT','저장된 처리 기록이 많습니다. 완료한 건을 자료에서 정리해 주세요.');
          await writeAtomic(fsp,base,held.id,text,()=>!signal.aborted&&login.same(held),null,true);
          guard();
        };
        // 복사 받기를 켜고 끈다. 켜시면 그 자리에서 한 번 본다
        if(input?.action==='copied'&&!copied){
          if(!letters||!copies)throw invalid();
          const was=doc.copies===true;
          if(was!==input.on){doc.copies=input.on;await save();}
          agreed={id:held.id,on:input.on&&!closing};
          if(agreed.on&&!was)copies.front();
          return {ok:true,on:input.on};
        }
        if(copied&&!agreed.on)return off;
        const archive=()=>require('./solio-daily-backup.cjs').archive({base:backups,member:held.id,guard,now:now().getTime()});
        // 답장과 함께 나가는 견적을 장부에 적고 거둔다
        const book=seen=>({store:()=>studio.state(doc),ledger:payload=>studio.handle({current:seen,doc,payload,mailed:true,now:now().getTime(),guard,save,verify:()=>{},
          backup:payload.cmd==='issue'?archive():undefined})});
        if(inner||undone?.length){
          const at=now(),plain=book({ctx:{today:localDay(at),nowHHmm:at.toTimeString().slice(0,5),tables:{},state:doc.state,canon:{}}});
          if(inner)return await inner.run(plain);
          await letters.withdraw(undone,plain);
        }
        const remote=async payload=>{
          guard();
          try{
            const next=await cakeInbox(payload,{guard,signal,owner:held.id});
            guard();return next;
          }catch(e){guard();if(e.code==='WEB_STALE')throw e;throw loadError();}
        };
        async function inspect(){
          guard();
          const clock=now(), today=localDay(clock), month=doc.month||today.slice(0,7);
          const notices=[], excluded=new Set();
          function exclude(name,reason){
            if(name==='카카오톡'||name==='인스타그램'){
              (ctx.chatErrors||=new Set()).add(name);return;
            }
            if(name==='솔리오주문'){
              ctx.statementError=true;notices.push('주문 파일을 읽지 못했습니다. '+reason);return;
            }
            const blocked={카드:['tax'],증빙:['tax'],가게:['shop','faq'],메일:['lead','faq','tax'],원본:['delivery'],납품:['delivery','work-3']}[name];
            for(const k of blocked)excluded.add(k);
            notices.push(name+' 자료가 필요한 업무는 보류했습니다. '+reason);
          }
          const source=await readApp();guard();
          const told=letters?await letters.read():null;guard();
          let written=null;
          const app=fromApp(source,notices);
          const mailKey=mailStamp(app);
          const ctx={today,month,nowHHmm:clock.toTimeString().slice(0,5),tables:{},files:[],state:doc.state,signal,
            canon:app.canon,hours:app.hours,sites:app.sites,marketingVideo};
          let digest='',unavailable=false,orders=null,marks=null,money=null;
          const cards=[...app.cards];
          if(doc.folder){
            try{
              const payload=await readFolder(doc.folder);
              digest=payload.digest;ctx.tables=payload.tables;ctx.files=payload.files;
              for(const issue of payload.failed)exclude(issue.name,issue.reason);
              for(const [group,add] of [['카드',addStatements],['메일',addMail]]){
                try{add(ctx,notices,cards);}catch(e){guard();exclude(group,e.ops?e.message:'파일 형식을 확인하세요.');}
              }
            }catch(e){
              guard();unavailable=true;
              notices.push(e.ops?e.message:'폴더를 읽지 못했습니다. 연결 상태와 접근 권한을 확인해 주세요.');
            }
          }else notices.push('업무 폴더를 연결하면 문의와 예약, 견적, 납품, 정산 자료를 함께 확인합니다.');
          reconcile(ctx,app,cards,notices);
          // 휴대폰 통화를 받아쓴 줄은 메일 문의와 같은 반복 질문 입력에 더한다(손님 답장이나 견적 카드는 만들지 않는다)
          if(app.calls?.length)ctx.faqRows.push(...app.calls);
          if(!unavailable){
            // A button should use the same public page and OCR evidence the owner just saw.
            // Snapshot, another account, another folder or changed inputs always start a new read.
            const sourceKey=hash(JSON.stringify([held.id,held.generation,doc.folder,digest,app.sites,today]));
            if(!input||evidence?.key!==sourceKey||Date.now()-evidence.at>5*60*1000)
              evidence={key:sourceKey,at:Date.now(),pages:new Map(),ocr:new Map()};
            const session=evidence;
            ctx.ocr=session.ocr;
            async function probe(links){
              const key=JSON.stringify(links);
              if(!session.pages.has(key))session.pages.set(key,await checkSites(links,signal));
              guard();
              return session.pages.get(key);
            }
            if(doc.folder?.online&&ctx.sites.length){
              const other=ctx.sites.slice(10);
              if(other.length)notices.push('등록한 공개 주소 중 첫 10개를 새로 확인했습니다. 나머지는 이전 확인 결과입니다.');
              ctx.sites=[...await probe(ctx.sites.slice(0,10)),...other];
            }
            guard();
            const links=modules.flatMap(d=>d.links?.(ctx)||[]);
            const urls=[...new Map(links.map(s=>[s.url,s])).values()].filter(s=>!ctx.sites.some(t=>t.url===s.url));
            if(urls.length>10)notices.push('가게 링크는 앞에서 10개까지 직접 확인했습니다.');
            if(urls.length&&doc.folder?.online){
              const live=await probe(urls.slice(0,10));guard();
              ctx.sites=[...ctx.sites,...live.map(({text,...s})=>s)];
            }else if(urls.length)notices.push('공개 링크의 모바일 접속 확인은 폴더를 다시 연결할 때 켤 수 있습니다.');
            const facts=canon=>modules.find(mod=>mod.replyFacts)?.replyFacts({...ctx,canon});
            ctx.facts=excluded.has('shop')?null:facts(ctx.canon);
            // 이미 한 약속에 찍는 도장은 저장한 영업시간을 보지 않는다. 쉬는 날을 하루 더할 때마다 잡아 둔 예약이 모두 다시 확인하라고 서지 않게 한다(solio-order-desk.cjs)
            ctx.sealFacts=ctx.facts&&ctx.canon.hours?facts({...ctx.canon,hours:''}):ctx.facts;
            for(const mod of modules){cards.push(...await mod.build(ctx));guard();}
          }
          const emptyInput=!Object.values(ctx.tables).some(t=>t?.length)&&!ctx.files.length;
          const primary={lead:['문의','후속'],wait:['취소자리','대기자'],balance:['견적','입금','추가요청'],delivery:['납품'],tax:['카드거래','영수증'],faq:['문의']};
          for(let i=cards.length-1;i>=0;i--){
            const c=cards[i];
            const unused=c.blocked&&!c.id.startsWith('inbox-')&&primary[c.kind]&&!primary[c.kind].some(k=>ctx.tables[k]?.length)&&!(c.kind==='faq'&&(ctx.faqRows.length||ctx.tables.문의&&emptyInput));
            if(unused||c.id==='shop-audit'&&c.blocked||excluded.has(c.id)||excluded.has(c.kind))cards.splice(i,1);
          }
          if(doc.folder&&!unavailable&&emptyInput&&!ctx.faqRows.length)notices.push('사업자료.xlsx에서 필요한 시트에 입력한 뒤 저장하고 다시 점검해 주세요.');
          if(!unavailable&&!domains){
            studio.attach(ctx,doc,cards);
            require('./solio-order-import.cjs').imports(ctx,cards,notices);
            if(!excluded.has('메일')&&!excluded.has('가게'))desk(ctx,cards,notices);
            growth(ctx,cards,app);
            for(let i=cards.length-1;i>=0;i--){
              if(excluded.has(cards[i].kind)||excluded.has(cards[i].id))cards.splice(i,1);
            }
            if(told&&!excluded.has('lead')){
              try{written=letters.attach({ctx,store:studio.state(doc),cards,letters:told,held,now:clock.getTime()});}
              catch{notices.push('손님께 보낼 답장을 미리 쓰지 못했습니다. 견적 비서에서 문의를 확인해 주세요.');}
            }
            ctx.dailyMail=cards.filter(c=>c.ref&&c.stage);
            ctx.dailyLeads=new Map(cards.filter(c=>c.id.startsWith('sales-lead-')&&!c.blocked).map(c=>[c.ref,c]));
            try{
              const day=studio.brief(ctx,doc,clock.getTime());
              // 견적을 메일로 보낸 대화는 그 주문이 맡는다. 온 답도 재촉도 주문의 줄 하나로 선다
              for(const card of ctx.dailyLeads.values())if(day.takes(card))cards.splice(cards.indexOf(card),1);
              cards.push(...day.cards);orders=day.open;marks=day.marks;money=day.money;
              // 앱에서 손님께 처음 답장을 보낸 날
              if(told?.list.since)marks={...marks,firsts:{...marks.firsts,reply:localDay(new Date(told.list.since))}};
            }
            catch{notices.push('가게 업무의 주문과 돈을 읽지 못해 오늘 목록에 올리지 못했습니다. 가게 업무에서 확인해 주세요.');}
          }
          const isCake=require('./solio-cake-inquiry.cjs').cakeShop(app.canon);
          const device=setupMail&&!domains?await Promise.resolve().then(()=>setupMail(false)).catch(()=>({error:true})):null;
          guard();
          if(device?.setup)cards.push({id:'order-gmail',kind:'work',title:copy.setupTitle,detail:device.damaged?copy.damaged+'\n'+copy.setupDetail:copy.setupDetail,
            choices:[{id:'install',label:copy.setupPick}]});
          if(device?.error)notices.push(copy.unavailable);
          if(!unavailable&&!domains){
            if(autoShop(app.canon))journey.prepare(ctx,cards);
            if(autoShop(app.canon)&&device?.gmailKey&&setWatch&&!app.watch?.enabled&&!app.boxes.length&&!device.pending){
              cards.push({id:'order-mail-entry',kind:'work',title:ui.gmail,
                detail:(device.office?ui.office+'\n':'')+ui.consent,
                choices:[{id:'gmail',label:device.office?ui.officeConnect:ui.connect,scope:device.gmailKey}]});
            }
          }
          if(isCake&&!domains){
            const report=stats(app);
            if(report)cards.push(report);
          }
          if(cakeInbox&&!domains&&(isCake||doc.state.webRead)){
            let data;
            if(doc.state.webRead){
              try{data=await remote({action:'read'});}catch{guard();notices.push(webText.webError);}
            }
            ctx.webNow=clock.getTime();
            const links=webCards(ctx,data);
            if(isCake){
              if(cards.some(c=>c.settlement||c.stage==='quoted'))cards.push(revenueCard(cards));
              if(!app.watch?.key&&!device?.can)notices.push(setupMail?copy.grantNeeded:webText.restartWatch);
              linkReceipts(app,links,cards);
            }
            cards.splice(cards[0]?.id==='order-day'?1:0,0,...links);
          }
          // 메일 문의를 먼저 읽어 두는 일. 가게 업무의 자료에서 켜고 끄고, 꺼져 있으면 「오늘」의 처음 할 일에도 선다(renderer/solio-today-list.mjs)
          const watch=app.watch,watching=watch?.enabled===true;
          if(setWatch&&(watching||device?.can||device?.pending)){
            // scope이 판 번호에 들어가므로, 본 뒤에 메일함이 달라졌으면 켜지 않고 새로 보인다
            const choices=!watching&&device?.can?[{id:'on',label:copy.on,scope:app.scope}]:[];
            if(watching||device?.pending)choices.push({id:'stop',label:copy.stop});
            const details=app.boxes.map(b=>b.label+'  '+(Number.isSafeInteger(b.completedAt)&&b.completedAt>0?new Date(b.completedAt).toLocaleString('ko-KR'):'확인 전')+
              (b.phase==='complete'?'':'  '+(b.detail||'연결 확인 필요')));
            if(watching&&device?.quiet)notices.push(copy.notifyOff);
            if(watching&&watch.retrying){
              const health=watch.health;
              // 한 번 끊긴 것은 곧 다시 보므로 말하지 않는다
              if(!health||health.failures>1)notices.push(copy.retryLater);
              if(health?.failures)details.push(journey.format('health',{n:health.failures,at:health.last?new Date(health.last).toLocaleString('ko-KR'):ui.never}));
              if(!unavailable)choices.push({id:'retry',label:ui.retry,scope:watch.key});
            }
            cards.push({id:'order-watch',kind:'work',title:copy.watchTitle+'  '+(watching?copy.active:copy.inactive),
              detail:[watching?copy.resumed:device?.pending?copy.retryNext:copy.watchInfo,copy.resumeInfo,device?.launch?copy.launchOn:copy.launchHint,...details].join('\n'),choices});
          }
          // 비밀번호가 바뀌어 읽지 못하는 메일함. 조용히 두면 문의가 없는 줄 아시게 되므로 지금 하실 일로 세운다
          const locked=watching?app.boxes.filter(b=>b.cut).map(b=>b.label):[];
          if(locked.length)cards.push({id:'order-mail-lost',kind:'work',title:copy.lostTitle,detail:format('lost',{boxes:locked.join(', ')}),blocked:true});
          if(new Set(cards.map(c=>c.id)).size!==cards.length)throw error('DUPLICATE','중복된 업무 번호를 확인해 주세요.');
          const rows=cards.map(view);
          if(unavailable)for(const row of rows)row.canExport=false;
          // A scan timestamp is display-only. Consent, mailbox IDs, connection state and messages are in mailKey.
          // 답장은 자기 번호(mark)로 대조하고, 보내는 중인지와 남은 시간은 볼 때마다 달라진다
          const stableRows=rows.map(row=>row.id==='order-watch'?{...row,detail:undefined}:row.reply?{...row,reply:undefined}:row);
          const revision=hash(JSON.stringify([held.id,held.generation,{...doc,copies:undefined},today,digest,mailKey,stableRows,notices,ctx.sites.map(({text,...item})=>item)]));
          const unique=[...new Set(notices)].slice(0,15);
          if(notices.length>15)unique.push('자료 확인 안내가 더 있습니다. 표시된 내용을 먼저 확인해 주세요.');
          return {ctx,at:clock.getTime(),plan:source.plan,cards,digest,mailKey,unavailable,letters:written,data:{revision,asOf:today,month,shop:studio.shopOf(doc),source:doc.folder?path.basename(doc.folder.path):'',
            cards:rows,notices:unique,recipes:doc.recipes,suggestion:suggest(doc,new Set(rows.filter(r=>r.canExport).map(r=>r.kind)),ctx.canon),orders,marks,money,
            // 앱을 켠 뒤 메일함을 처음 읽는 중인가. 첫인사가 밤사이 온 문의를 잠깐 기다린다
            mail:{reading:told?.reading===true,on:watching},message:''}};
        }
        const current=await inspect();
        async function verifySource(selected){
          if(doc.folder){
            const latest=await readFolder(doc.folder,true);
            if(latest.digest!==current.digest)throw stale();
          }
          guard();
          if(selected.some(c=>c.orderStamp||c.id.startsWith('inbox-')||c.id.startsWith('order-')||c.kind==='faq')){
            const latest=fromApp(await readApp(),[]);guard();
            if(mailStamp(latest)!==current.mailKey)throw stale();
          }
          const date=now();
          const clock=localDay(date)+' '+date.toTimeString().slice(0,5);
          if(current.data.asOf!==localDay(date)||selected.some(c=>c.validUntil&&c.validUntil<=clock))throw stale();
        }
        const result=(snapshot,message='')=>{guard();return {ok:true,data:{...snapshot.data,message}};};
        if(input===undefined||undone)return result(current);
        const {action,id,choice}=input;
        if(action==='reply'){
          if(!letters)throw invalid();
          const seat=seen=>({...book(seen),current:seen,held,fresh:inspect,seat});
          const out=await letters.act(input,seat(current));undo=out.undo;
          return {...result(out.fresh||current),...(undo?{undo}:{})};
        }
        if(action==='copied'){
          if(current.unavailable)return {ok:true,copied:null};
          const note=await studio.handle({current,doc,payload:{cmd:'parse',value:{text:copied.text}},now:now().getTime(),guard,save,verify:()=>{}});
          const got=await letters.caught({ctx:current.ctx,store:studio.state(doc),text:copied.text,note});guard();
          if(!agreed.on)return off;
          copies.done(copied.print);
          return {ok:true,copied:got&&{...got,print:copied.print}};
        }
        if(action==='choose'&&id==='order-watch'&&choice==='stop'&&setWatch){
          const answer=await setWatch(false);
          if(answer==='disk')return result(await inspect(),copy.attentionStopped);
          if(answer!==true)throw stale();
          return result(await inspect(),copy.stopped);
        }
        if(input.revision!==current.data.revision){
          if(action==='choose'&&id.startsWith('web-'))return result(current,webText.stale);
          throw stale();
        }
        if(action==='studio'){
          if(domains)throw invalid();
          let payload;
          try{payload=JSON.parse(input.payload);}catch{throw invalid();}
          if(!payload||typeof payload.cmd!=='string'||(payload.cmd!=='capture'&&input.payload.length>64000)||writes.has(payload.cmd)&&typeof payload.shop!=='string')throw invalid();
          const backup=archive();
          const library=require('./solio-daily-library.cjs').library({base:libraryBase,member:held.id,guard,now:now().getTime()});
          const response=await studio.handle({current,doc,payload,pair,backup,library,now:now().getTime(),guard,save,savePlan,saveHours,
            exportMobile:async html=>{
              const parent=(await pick('export'))?.path;
              guard();if(!parent)throw cancel();
              await verifySource([{id:'order-studio'}]);
              return publish(parent,'솔리오 휴대폰 검토',[{name:'solio.html',bytes:html}],guard);
            },
            verify:()=>verifySource([{id:'order-studio'}])});
          guard();
          // 붙여 넣은 문의의 답장도 메일과 같은 솜씨로 함께 쓴다. 이미 있는 주문에 온 말은 그 주문이 맡는다
          if(payload.cmd==='parse'&&letters&&!payload.value?.id&&!response.stop)response.answer=await letters.chat({ctx:current.ctx,store:studio.state(doc),note:response}).catch(()=>undefined);
          const fresh=writes.has(payload.cmd)?await inspect():current;
          const model=payload.cmd==='open'||writes.has(payload.cmd)?studio.view(fresh.ctx,doc,fresh.at):undefined;
          guard();
          return {ok:true,revision:fresh.data.revision,data:fresh.data,model,response};
        }
        let message='';
        if(action==='connect'||action==='setup'){
          const answer=await pick(action);
          guard();if(!answer)throw cancel();
          const dir=action==='setup'?await publish(answer.path,'솔리오 사업 자료',templates(schemas,guide),guard,true):answer.path;
          const folder={path:dir,stamp:stamp(dir),online:answer.online===true};
          parsed.clear();
          if(action==='connect')await readFolder(folder,true);
          if(doc.folder?.stamp!==folder.stamp){doc.state={};doc.history=[];}
          const left=studio.adopt(doc,folder);
          await save();
          if(action==='setup'){guard();await open(dir);}
          message=(action==='setup'?'사업자료.xlsx를 만들었습니다. 필요한 시트에 입력하고 저장한 뒤 다시 읽어 주세요.':'업무 폴더를 연결했습니다.')+
            (left?' 앞에서 보던 주문 '+left+'건은 이 폴더와 따로 있습니다. 가게 업무의 자료 탭에서 볼 수 있습니다.':'');
        }else if(action==='disconnect'){
          studio.leave(doc);
          doc.folder=null;doc.state={};doc.history=[];
          message='연결을 해제했습니다. 기존 파일은 그대로 있습니다.';
          await save();
        }else if(action==='open'){
          if(!doc.folder||stamp(doc.folder.path)!==doc.folder.stamp)throw stale();
          guard();
          if(await open(doc.folder.path))throw error('OPEN','업무 폴더를 열지 못했습니다.');
          return result(current);
        }else if(action==='month'){
          doc.month=input.month;await save();
        }else if(action==='saveRecipe'){
          if(doc.recipes.length>=20||doc.recipes.some(r=>r.name===input.name.trim()))throw error('RECIPE','다른 이름을 쓰거나 기존 버튼을 정리해 주세요. 최대 20개까지 만들 수 있습니다.');
          doc.recipes.push({id:randomUUID(),name:input.name.trim(),kinds:input.kinds});
          await save();message='다음에도 이 순서로 준비할 수 있습니다.';
        }else if(action==='removeRecipe'){
          doc.recipes=doc.recipes.filter(r=>r.id!==id);await save();message='전용 버튼을 지웠습니다.';
        }else if(action==='choose'){
          const card=current.cards.find(c=>c.id===id&&!c.blocked);
          const selected=card?.choices?.find(c=>c.id===choice);
          if(id==='order-watch'&&choice==='on'&&selected&&setWatch){
            const answer=await setWatch('on',selected.scope);guard();
            if(answer===false)throw stale();
            return result(await inspect(),typeof answer==='string'?answer:ui.unavailable);
          }
          if(selected?.scope&&setWatch&&!current.unavailable&&(id==='order-mail-entry'&&choice==='gmail'||id==='order-watch'&&choice==='retry')){
            await verifySource([card]);guard();
            const answer=await setWatch(choice,selected.scope);guard();
            return result(await inspect(),typeof answer==='string'?answer:ui.unavailable);
          }
          if(id==='order-gmail'&&choice==='install'&&selected&&setupMail){
            await verifySource([card]);guard();
            const resultText=await setupMail(true);guard();
            return result(await inspect(),typeof resultText==='string'?resultText:copy.setupFail);
          }
          if(cakeInbox&&id.startsWith('web-')&&selected?.remote){
            try{await remote(selected.remote);}
            catch(e){
              if(e.code==='WEB_STALE')return result(await inspect(),webText.stale);
              throw e;
            }
            if(choice==='finish'){delete doc.state.webFinish;await save();}
            return result(await inspect());
          }
          if(!selected?.key||current.unavailable&&!id.startsWith('web-'))throw invalid();
          if(id==='web-inbox'&&choice==='pause')delete doc.state.webFinish;
          await verifySource([card]);
          if(selected.value===null)delete doc.state[selected.key];else doc.state[selected.key]=selected.value;
          await save();message='처리 상태를 반영했습니다.';
        }else{
          if(current.unavailable)throw error('FOLDER','연결한 업무 폴더를 읽을 수 없습니다. 폴더 위치와 접근 권한을 확인해 주세요.');
          const recipe=doc.recipes.find(r=>r.id===id);
          if(action==='runRecipe'&&!recipe)throw invalid();
          const chosen=action==='export'?current.cards.filter(c=>c.id===id):
            recipe.kinds.flatMap(k=>current.cards.filter(c=>c.kind===k&&view(c).canExport));
          if(!chosen.length||chosen.some(c=>!view(c).canExport))throw error('EMPTY','먼저 자료와 확인할 항목을 점검해 주세요. 지금 저장할 결과가 없습니다.');
          const missing=action==='runRecipe'?recipe.kinds.filter(k=>!chosen.some(c=>c.kind===k)):[];
          const target=doc.folder?.path;
          let parent=target;
          if(!parent){
            parent=(await pick('export'))?.path;guard();if(!parent)throw cancel();
          }
          const outputs=[];
          for(const [index,card] of chosen.entries()){
            const files=card.make?await card.make():card.outputs?.length?card.outputs:[{name:'안내문.txt',bytes:card.draft}];
            guard();
            if(!files.length)throw invalid();
            const folder=chosen.length>1?String(index+1).padStart(String(chosen.length).length,'0')+' '+outputFolders[card.kind]+'/':'';
            for(const f of files)outputs.push({name:folder+f.name,bytes:f.bytes});
          }
          await verifySource(chosen);
          const out=await publish(parent,'솔리오 결과 '+current.data.asOf,outputs,guard);
          message=chosen.length+'건을 '+path.basename(out)+' 폴더에 저장했습니다. 외부로 전송하지 않았습니다.';
          if(missing.length)message+=' 준비할 자료가 없는 업무 '+missing.length+'종은 제외했습니다.';
          doc.history=[...doc.history,...new Set(chosen.map(c=>c.kind))].slice(-20);
          try{await save();}catch{guard();message+=' 최근 사용 순서는 저장하지 못했습니다.';}
          guard();
          if(await open(out).catch(()=>true))message+=' 결과 폴더를 직접 열어 주세요.';
        }
        return result(await inspect(),message);
      });
    }catch(e){
      // 되돌리기나 보내기는 이미 받아 두었다. 새로 살피지 못했다고 하지 못한 것으로 알리지 않는다. 남은 견적은 다음에 읽을 때 거둔다
      if(undone||undo&&login.same(held))return {ok:true,...(undo?{undo}:{})};
      if(signal.aborted||!login.same(held))return {ok:false,code:'AUTH_CHANGED',message:'로그인한 계정이 바뀌었습니다.'};
      return e.ops?{ok:false,code:e.code,message:e.message,...(e.fit?{fit:e.fit}:{})}:{ok:false,code:'STORAGE',message:'자료 처리에 실패했습니다. 폴더 권한과 양식을 확인해 주세요.'};
    }finally{if(shut)closing--;}
  }
  // close: 이 PC의 자료를 지울 때. 계정이 그대로여도 붙잡고 있던 답장까지 모두 놓는다
  return {snapshot:()=>execute(),run:input=>execute(input??null),accountChanged,close(){letters?.drop();stop();},replies:letters};
}
module.exports={createOps,validate};
