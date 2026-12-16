'use strict';
/*
 * 셋째 조각의 기능 틀(기능줄_경쟁사_설계.md 3절, 사업계획서_설계.md 4절).
 * - 기능 목록: 기능마다 id, name, attach(부서), snapshot, act, run을 둔다. 손님이 기능을 만들지는 않는다.
 * - 저장: userData/Office/<계정>/features/<기능>/<부서>/ 아래. office.json에 넣지 않는다.
 *   계정마다 한 줄 서기 안에서 읽고 쓰고, 쓰기는 같은 폴더의 임시 파일을 이름 바꿔 넣는다. 이름 바꾸기 바로 앞에 계정을 다시 본다.
 * - 진행: 도는 기능 업무의 진행(묶음 2/5)은 메모리에만 둔다.
 */
const fs=require('./write-guard.cjs').fsp;
const {renameSync}=require('./write-guard.cjs').fs;
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {ID:MEMBER}=require('./site-visits.cjs');

const fail=code=>Object.assign(new Error(code),{code});
const FEATURE_ID=/^[a-z][a-z0-9-]{1,31}$/;
const DEPT_ID=/^[A-Za-z0-9_-]{4,32}$/;
const SOLIO_DEPT_ID='solio';
const SOLIO_SCREEN_ACTS=Object.freeze({contests:Object.freeze(['seen','open']),competitors:Object.freeze(['seen','open']),oss:Object.freeze(['seen','open']),'market-demand':Object.freeze(['open'])});
/* 원문 열기 길(openNotice)을 건네받는 기능. 열어도 되는 출처는 기능마다 스스로 정한다(그 기능이 실제로 주소를 얻은 곳) */
const OPEN_FEATURES=new Set(['contests','competitors','market-demand','oss','homepage']);
const COLLECT_FEATURES=Object.freeze(['contests','market-demand','competitors','oss']);
const MAX_JSON=40*1024*1024;

function createFeatureStore(userData,io=fs){
  const chains=new Map();
  function dir(member,feature,dept){
    if(typeof member!=='string'||!MEMBER.test(member)||['.','..'].includes(member))throw fail('ACCOUNT');
    if(!FEATURE_ID.test(feature)||!DEPT_ID.test(dept))throw fail('VALUE');
    return path.join(userData,'Office',member,'features',feature,dept);
  }
  /* 계정마다 한 줄. work 안에서 파일을 새로 읽고 고친다 */
  function line(member,work){
    const prev=chains.get(member)||Promise.resolve();
    const next=prev.then(work);
    chains.set(member,next.catch(()=>{}));
    return next;
  }
  async function readJson(file,{missing=null}={}){
    let raw;
    try{if((await io.stat(file)).size>MAX_JSON)throw fail('STORAGE');raw=await io.readFile(file,'utf8');}
    catch(e){if(e.code==='ENOENT')return missing;throw e;}
    try{return JSON.parse(raw);}catch{throw fail('BROKEN');}
  }
  async function writeJson(folder,name,value,current=()=>true){
    await io.mkdir(folder,{recursive:true,mode:0o700});
    const temp=path.join(folder,'.'+name+'.'+randomUUID()+'.tmp');
    try{
      const handle=await io.open(temp,'wx',0o600);
      try{await handle.writeFile(JSON.stringify(value),'utf8');await handle.sync();}finally{await handle.close();}
      if(!current())throw fail('AUTH_CHANGED');
      (io.renameSync||renameSync)(temp,path.join(folder,name));
    }finally{await io.rm(temp,{force:true}).catch(()=>{});}
  }
  return {dir,line,readJson,writeJson,io};
}

/* 기능 목록. 둘째 기능부터 이 줄에 더한다. oss는 개발부의 「오픈소스」(조사관_오픈소스_설계.md)
   market-demand는 기획부의 「시장 수요 조사관」(기능줄_시장수요_설계.md), harness-clean은 개발부의 「안 쓰는 코드 정리」(하네스_비우기_설계.md),
   contests는 기획부의 「공모전 조사관」(유료 1, 12-04), auto-reply는 마케팅부 · 고객지원부 · 운영부 · 영업부의 「자동 답장 비서」(무료 1 · 2, 12-04),
   branding은 디자인부 · 기획부 · 마케팅부의 「브랜딩 시안」(유료 5, 12-04), homepage는 디자인부 · 개발부 · 기획부의 「홈페이지 제작」(유료 4, 12-04).
   디자인부 부착은 공동 템플릿 장(설계_솔리오_디자인부_공동템플릿_20261208.md 7.1절)이다 */
function features(){
  return {competitors:require('./office-feature-competitors.cjs'),bizplan:require('./office-feature-bizplan.cjs'),oss:require('./office-feature-oss.cjs'),
    'market-demand':require('./office-feature-market-demand-host.cjs'),'harness-clean':require('./office-feature-harness-clean-host.cjs'),
    contests:require('./office-feature-contests.cjs'),'auto-reply':require('./office-feature-auto-reply.cjs'),
    branding:require('./office-feature-branding.cjs'),homepage:require('./office-feature-homepage.cjs')};
}
/* 한 번 쓴 기능(설정 파일이 있는 부서)을 'oss/<부서>' 꼴로 모은다. 부서 이름을 바꿔도 줄이 남게 attached()의 used로 넘긴다(오픈소스 설계 2절) */
async function usedFeatures(userData,member,io=fs){
  const out=new Set();
  if(typeof member!=='string'||!MEMBER.test(member)||['.','..'].includes(member))return out;
  for(const id of Object.keys(features())){
    let depts;
    try{depts=await io.readdir(path.join(userData,'Office',member,'features',id));}catch{continue;}
    for(const d of depts){
      if(!DEPT_ID.test(d))continue;
      try{await io.stat(path.join(userData,'Office',member,'features',id,d,'list.json'));out.add(id+'/'+d);}catch{}
    }
  }
  return out;
}
/* 「내 PC 진단」의 그래픽 메모리(MB). 기능이 「이 PC에서 무거움」을 셈할 때만 쓰고 AI에 보내지 않는다(pc-profile.cjs 4행의 약속) */
async function gpuMemMb(userData,io=fs){
  try{
    const file=path.join(userData,'solio','pc-profile.json');
    if((await io.stat(file)).size>64*1024)return null;
    const m=JSON.parse(await io.readFile(file,'utf8'))?.profile?.gpu?.memMb;
    return Number.isFinite(m)&&m>0?m:null;
  }catch{return null;}
}
/* 부서에 붙는 기능(기능줄_경쟁사_설계.md 3.2). 이름으로 붙고, 한 번 쓰면 부서 번호로 남는다 */
function attached(department,used=new Set()){
  const out=[];
  for(const [id,f] of Object.entries(features())){
    if(f.attach(department)||used.has(id+'/'+department.id))out.push({id,name:f.name});
  }
  return out;
}

const LIGHT_MODELS=Object.freeze({claude:{model:'claude-haiku-5-5'},codex:{model:'gpt-6-luna',effort:'low'}});
/* chooseFolder · saveFile은 본체의 고르기 · 저장 창(경로는 본체에만), readCountry는 시장 수요의 나라별 조사 어댑터다. 없으면 그 기능이 NOT_AVAILABLE · NOT_CONFIGURED로 답한다.
   fetchContests는 공모전 조사관의 공고 수집 어댑터, fetchPage는 그 어댑터의 후보 상세 공고를 읽는 함수(url, {signal}) → {status, text, finalUrl}, contestsTurn은 업무 줄을 거치지 않고 바로 부르는 조사관 차례다(시험 · 확장용). 없으면 출처 읽기와 업무 줄을 쓴다.
   replyTurn은 자동 답장의 바로 부르는 AI 차례(없으면 업무 줄), mailConnected(a)는 메일함 연결 여부, fetchInquiries(a, channel)는 새 문의를 읽는 어댑터다(없으면 자동으로 읽지 않는다. null을 돌려주면 그 통로는 읽는 연결이 없는 것이다).
   inquiryChannels는 fetchInquiries가 실제로 읽는 통로, openExternal은 손님의 메일 프로그램을 여는 본체 함수다.
   openNotice(url, sources)는 모은 자료의 원문을 출처 목록의 도메인일 때만 기본 브라우저로 여는 본체의 길(notice-link.cjs)이다. 공모전 · 경쟁사 · 시장 수요 · 오픈소스 · 홈페이지 제작에만 건네고,
   출처 목록은 기능마다 주소를 얻은 곳으로 정한다(공고 출처, 등록한 가게 페이지, 세계은행 통계 페이지, GitHub와 허깅페이스, 등록한 참고 사이트).
   mailSend는 자동 답장의 공식 메일 발송 본체(office-auto-reply-mail-send.cjs)다. 기능에는 로그인을 묶은 status · connect · disconnect · send만 건넨다. 없으면 초안만 쓴다.
   brandingTurn · homepageTurn은 브랜딩과 홈페이지 제작의 바로 부르는 AI 차례다(시험 · 확장용). 없으면 업무 줄을 쓴다.
   designCatalog는 디자인부 공동 템플릿 카탈로그(solio-design-catalog.cjs createDesignCatalog)다. 홈페이지 제작에만 회원에 묶어 건넨다. 없으면 내장 설계도 6종만 쓴다 */
function createOfficeFeatures({userData,io=fs,tasks=null,collectTick=null,pick=null,reveal=null,departments=async()=>[],
  authorized=async()=>true, isCurrent=()=>true, quota=async()=>({}), now=Date.now, fetcher=null, chooseFolder=null, saveFile=null, readCountry=null, fetchContests=null, fetchPage=null, contestsTurn=null, workflowModel=null,
  replyTurn=null, mailBrief=null, mailConnected=null, fetchInquiries=null, inquiryChannels=['mail','sns'], openExternal=null, openNotice=null, brandingTurn=null, homepageTurn=null, mailSend=null, designCatalog=null}){
  const confirmations=new Map();
  const store=createFeatureStore(userData,io);
  const T=()=>typeof tasks==='function'?tasks():tasks;
  const progress=new Map();
  const list=features();
  const featureOf=id=>Object.hasOwn(list,id)?list[id]:null;
  const catalogFor=member=>designCatalog&&typeof designCatalog.forMember==='function'?designCatalog.forMember(member):null;
  async function deptOf(a,departmentId,feature,tool){
    if(departmentId===SOLIO_DEPT_ID)return COLLECT_FEATURES.includes(feature)
      ?{id:SOLIO_DEPT_ID,name:'솔리오',folder:null,virtual:true,tool}:null;
    const all=await departments(a);
    return Array.isArray(all)?all.find(d=>d?.id===departmentId)||null:null;
  }
  function context(a,dept,feature,current,collection){
    const member=a.synk_user_id, departmentId=dept.id;
    return {store,member,dept,io,now,confirmations,current:()=>isCurrent(a)&&(!current||current()),pick,reveal,chooseFolder,saveFile,readCountry,fetchContests,fetchPage,contestsTurn:collection?null:contestsTurn,workflowModel:nodeId=>workflowModel?workflowModel(a,nodeId):null,
      mailBrief:feature==='auto-reply'&&mailBrief?()=>mailBrief(a):null,
      replyTurn,mailConnected:async()=>{try{return !!mailConnected&&await mailConnected(a)===true;}catch{return false;}},fetchInquiries:fetchInquiries?(channel,options)=>fetchInquiries(a,channel,options):null,inquiryChannels,openExternal:openExternal?url=>openExternal(url):null,
      openNotice:OPEN_FEATURES.has(feature)&&openNotice?(url,sources)=>openNotice(url,sources):null,
      mailSend:feature==='auto-reply'&&mailSend?Object.freeze({status:()=>mailSend.status(a),connect:p=>mailSend.connect(a,p),disconnect:p=>mailSend.disconnect(a,p),send:input=>mailSend.sendMessage(a,input)}):null,
      brandingTurn,homepageTurn,designCatalog:feature==='homepage'?catalogFor(member):null,
      pageFetcher:feature==='homepage'&&!fetchPage?(fetcher??=require('./office-page-fetch.cjs').createPageFetcher()):null,
      contestsFetcher:feature==='contests'&&!fetchContests?(fetcher??=require('./office-page-fetch.cjs').createPageFetcher()):null,
      quota:provider=>quota(provider,now()),departments:()=>departments(a),
      taskRows:async()=>{
        const tasks=T(), result=await (tasks?.featureRows?tasks.featureRows(a):tasks?.snapshot(a));
        if(!result?.ok)throw fail(result?.code||'NOT_AVAILABLE');
        return result.tasks;
      },
      submitFeature:(provider,{kind='read',others=false,id=null,trigger='manual',slot,prompt}={})=>
        collection
          ? T()?.submitFeature(a,{id:collection.taskId,feature,departmentId,provider:collection.provider,kind,others:false,trigger:'collect',prompt})??{ok:false,code:'NOT_AVAILABLE'}
          : T()?.submitFeature(a,{id:id||randomUUID(),feature,departmentId,provider,kind,others,trigger,slot,prompt})??{ok:false,code:'NOT_AVAILABLE'},
      submitTask:input=>T()?.submit(a,{...input,id:randomUUID()})??{ok:false,code:'NOT_AVAILABLE'}};
  }
  async function tick(a){
    if(!isCurrent(a)||!await authorized(a))return;
    const used=await usedFeatures(userData,a.synk_user_id,io);
    for(const dept of await departments(a)){
      if(dept.id===SOLIO_DEPT_ID)continue;
      if(!isCurrent(a))return;
      if(used.has('competitors/'+dept.id))await list.competitors.due(context(a,dept,'competitors')).catch(()=>{});
      if(!isCurrent(a))return;
      if(used.has('auto-reply/'+dept.id))await list['auto-reply'].due(context(a,dept,'auto-reply')).catch(()=>{});
    }
    if(isCurrent(a))await collectTick?.(a);
  }
  async function snapshot(a,{feature,departmentId}){
    const f=featureOf(feature);
    if(!f||!DEPT_ID.test(departmentId||''))return {ok:false,code:'VALUE'};
    if(!await authorized(a)||!isCurrent(a))return {ok:false,code:'NOT_ALLOWED'};
    const dept=await deptOf(a,departmentId,feature);
    if(!dept)return {ok:false,code:'NOT_FOUND'};
    try{
      const s=await f.snapshot(context(a,dept,feature));
      return {ok:true,feature,departmentId,progress:progress.get(a.synk_user_id+'/'+feature+'/'+departmentId)||null,...s};
    }catch(e){return {ok:false,code:e.code||'STORAGE'};}
  }
  // 화면 입력으로는 collection을 만들 수 없다. 본체가 선택한 한 업무의 번호와 회사만 감싼다.
  const act=(a,input,current)=>dispatch(a,input,current,null);
  const collectAct=(a,input,job={})=>dispatch(a,{...input,departmentId:SOLIO_DEPT_ID},job.current,job);
  async function dispatch(a,{feature,departmentId,action,args},current,collection){
    const f=featureOf(feature);
    if(!f||!DEPT_ID.test(departmentId||'')||typeof action!=='string')return {ok:false,code:'VALUE'};
    if(!await authorized(a)||!isCurrent(a))return {ok:false,code:'NOT_ALLOWED'};
    // 솔리오 자리에서 화면이 부를 수 있는 것은 본 표시와 모은 자료의 원문 열기(notice-link.cjs)뿐이다
    if(departmentId===SOLIO_DEPT_ID&&!collection&&!(Object.hasOwn(SOLIO_SCREEN_ACTS,feature)&&SOLIO_SCREEN_ACTS[feature].includes(action)))return {ok:false,code:'NOT_ALLOWED'};
    const dept=await deptOf(a,departmentId,feature,collection?.provider);
    if(!dept)return {ok:false,code:'NOT_FOUND'};
    if(collection&&current&&!current())return {ok:false,code:'AUTH_CHANGED'};
    if(collection&&action==='scan')args={...args,provider:collection.provider};
    try{
      return await f.act({...context(a,dept,feature,current,collection),action,args:args&&typeof args==='object'?args:{}});
    }catch(e){return {ok:false,code:e.code||'STORAGE'};}
  }
  /* 런타임이 부른다. hooks.progress는 메모리 진행만 고친다 */
  async function run(spec,hooks,tools){
    const f=featureOf(spec.feature);
    if(!f)throw fail('PROVIDER');
    const k=spec.member+'/'+spec.feature+'/'+spec.departmentId;
    const withProgress={...hooks,progress:p=>{const pages=spec.feature==='competitors'?{...progress.get(k)?.pages,[p.pageId]:{state:p.state,fields:p.fields}}:null;
      progress.set(k,{...p,taskId:spec.id,...(pages?{pages}:{})});hooks.progress?.(p);hooks.changed?.();}};
    try{
      if(spec.feature==='competitors'){
        fetcher??=require('./office-page-fetch.cjs').createPageFetcher();
        // 모델은 손님이 고른 깊이(1 · 2 · 3)가 정한다. 여기서 가벼운 모델을 넘기면 2단계의 기본 모델을 덮는다
        return await f.run(spec,withProgress,{...tools,store,io,now,fetcher});
      }
      const workflowOf=nodeId=>workflowModel?workflowModel({synk_user_id:spec.member},nodeId):null;
      if(spec.feature==='contests'){
        if(!fetchContests)fetcher??=require('./office-page-fetch.cjs').createPageFetcher();
        // 업무 줄에는 로그인 묶음이 없다. 사업계획서를 읽은 부서는 그 회원의 기능 폴더(features/bizplan/<부서>)에서 찾는다
        const departmentsOf=async()=>{try{return (await io.readdir(path.join(userData,'Office',spec.member,'features','bizplan'))).filter(d=>DEPT_ID.test(d)).slice(0,40).map(d=>({id:d}));}catch{return [];}};
        return await f.run(spec,withProgress,{...tools,store,io,now,fetcher,fetchContests,fetchPage,departments:departmentsOf,
          workflowModel:workflowOf});
      }
      if(spec.feature==='homepage'){
        if(!fetchPage)fetcher??=require('./office-page-fetch.cjs').createPageFetcher();
        return await f.run(spec,withProgress,{...tools,store,io,now,fetcher,fetchPage,workflowModel:workflowOf,designCatalog:catalogFor(spec.member)});
      }
      // 오픈소스 수집과 브랜딩도 워크플로우 지도에서 고른 모델을 읽는다(공모전과 같은 방식)
      const workflow=['oss','branding'].includes(spec.feature)?{workflowModel:workflowOf}:{};
      return await f.run(spec,withProgress,{...tools,store,io,...(['auto-reply','branding'].includes(spec.feature)?{now}:{}),...workflow,gpuMemMb:()=>gpuMemMb(userData,io)});}
    finally{progress.delete(k);hooks.changed?.();}
  }
  /* 공동 템플릿 이용 철회(카탈로그의 onAuthRevoked): 이 회원의 모든 부서에서 서버 템플릿이 든 대기 홈페이지 생성을 실패로 끝내고(code: 'LOGIN' | 'ENTITLEMENT_REQUIRED') 업무 줄의 그 업무도 취소한다.
     - 순서(GA1): ⓪ 같은 틱에 회원별 메모리 철회 관문을 세우고(office-feature-homepage.cjs noteServerTemplateRevoke) ① 모든 부서를 먼저 돌며 그 업무를 「거둠」으로 적고(표시는 남김) ② 그 다음 부서마다 업무 줄에서 취소하고 ③ 표시를 지운다.
       앞 부서의 취소가 늦어져도 뒤 부서의 업무는 이미 거둠 기록이 있어 돌더라도 철회로 끝나고(office-feature-homepage.cjs run) 「만들 것이 없습니다」 완료나 초안 저장으로 끝나지 않는다.
     - 집계(GA6): cancelled는 업무 줄이 취소를 받아들인({ok: true}) 업무만 센다. 업무 줄이 없는 단독 호출은 방의 기록이 곧 취소이므로 센다.
     - 세션: revokeAt(철회 시각, 없으면 지금)보다 뒤에 맡긴 업무는 건드리지 않는다. LOGIN 철회는 기다리는 사이 세션이 바뀌면(다시 로그인) 새로 거두지 않는다.
       이미 거둔 업무의 취소와 정리는 끝까지 한다(업무 번호가 다르므로 새 세션의 업무는 건드리지 않는다).
     - 부서: features/homepage 아래 부서 폴더를 빠짐없이 돈다(지운 부서 폴더가 많아도 지금 부서가 뒤로 밀려 빠지지 않는다). 지금 부서를 먼저 돈다 */
  async function revokeTemplateJobs(a,code,{at}={}){
    const member=a?.synk_user_id;
    if(typeof member!=='string'||!MEMBER.test(member)||['.','..'].includes(member)||!['LOGIN','ENTITLEMENT_REQUIRED'].includes(code))return {ok:false,code:'VALUE'};
    const revokeAt=Number.isSafeInteger(at)?at:now();
    const still=()=>code!=='LOGIN'||isCurrent(a);
    // 0단계(GA1 · GA3): 첫 await(폴더 읽기 · 부서 목록 · 첫 부서 기록) 전에 메모리 철회 관문을 세운다. 디스크 거둠 기록이 늦어도 이미 도는 업무가 초안을 남기지 못한다
    const revokeSeq=list.homepage.noteServerTemplateRevoke({store,member,code,revokeAt,still}); // 맡긴 순번과 견줄 철회 순번(GA2 r5)
    let folders=[];
    try{folders=(await io.readdir(path.join(userData,'Office',member,'features','homepage'))).filter(d=>typeof d==='string'&&DEPT_ID.test(d));}catch{folders=[];}
    if(!still())return {ok:true,cancelled:0,stopped:true};
    let live=[];
    try{const all=await departments(a);live=Array.isArray(all)?all.map(d=>d?.id).filter(d=>typeof d==='string'&&folders.includes(d)):[];}catch{live=[];}
    const depts=[...new Set([...live,...folders])];
    const home=list.homepage;
    // 1단계: 모든 부서의 업무를 먼저 거둔다
    const marked=[];
    let stopped=false;
    for(const deptId of depts){
      if(!still()){stopped=true;break;}
      let taskId=null;
      try{taskId=await home.markServerTemplateJob({store,member,deptId,code,revokeAt,revokeSeq,still});}catch{taskId=null;/* 읽지 못한 부서의 업무는 실행 직전 확인이 막는다 */}
      if(taskId)marked.push({deptId,taskId});
    }
    // 2단계: 거둔 업무를 업무 줄에서 취소하고 표시를 지운다
    let cancelled=0;
    for(const {deptId,taskId} of marked){
      let cancelOk=false;
      const q=T();
      if(typeof q?.action!=='function')cancelOk=true;
      else{try{const res=await q.action(a,taskId,'cancel');cancelOk=res?.ok===true;}catch{/* 거둠 기록이 실행을 막는다 */}}
      try{await home.clearRevokedJob({store,member,deptId,taskId,code,at:now()});}catch{/* 다음 읽기에서 거둠 기록으로 실패를 보인다 */}
      if(cancelOk)cancelled++;
    }
    return stopped?{ok:true,cancelled,stopped:true}:{ok:true,cancelled};
  }
  async function mailCounts(a,departmentId){
    if(!mailBrief||!DEPT_ID.test(departmentId||'')||!isCurrent(a)||!await authorized(a))return null;
    const dept=await deptOf(a,departmentId,'auto-reply');
    if(!dept||!list['auto-reply'].attach(dept))return null;
    const ctx=context(a,dept,'auto-reply');
    return require('./office-mail-brief-service.cjs').counts(ctx,list['auto-reply'].repoOf(ctx));
  }
  return {snapshot,act,mailCounts,collectAct,authorized,isCurrent,run,tick,store,attached,revokeTemplateJobs,used:a=>usedFeatures(userData,a?.synk_user_id,io)};
}

module.exports={SOLIO_DEPT_ID,COLLECT_FEATURES,LIGHT_MODELS,createOfficeFeatures,createFeatureStore,features,attached,usedFeatures,gpuMemMb,FEATURE_ID,DEPT_ID};
