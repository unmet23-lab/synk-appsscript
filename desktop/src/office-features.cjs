'use strict';
/*
 * 셋째 조각의 기능 틀(기능줄_경쟁사_설계.md 3절, 사업계획서_설계.md 4절).
 * - 기능 목록: 기능마다 id, name, attach(부서), snapshot, act, run을 둔다. 손님이 기능을 만들지는 않는다.
 * - 저장: userData/Office/<계정>/features/<기능>/<부서>/ 아래. office.json에 넣지 않는다.
 *   계정마다 한 줄 서기 안에서 읽고 쓰고, 쓰기는 같은 폴더의 임시 파일을 이름 바꿔 넣는다. 이름 바꾸기 바로 앞에 계정을 다시 본다.
 * - 진행: 도는 기능 업무의 진행(묶음 2/5)은 메모리에만 둔다.
 */
const fs=require('node:fs/promises');
const {renameSync}=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {ID:MEMBER}=require('./site-visits.cjs');

const fail=code=>Object.assign(new Error(code),{code});
const FEATURE_ID=/^[a-z][a-z0-9-]{1,31}$/;
const DEPT_ID=/^[A-Za-z0-9_-]{4,32}$/;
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
    let done=false;
    try{
      const handle=await io.open(temp,'wx',0o600);
      try{await handle.writeFile(JSON.stringify(value),'utf8');await handle.sync();}finally{await handle.close();}
      if(!current())throw fail('AUTH_CHANGED');
      (io.renameSync||renameSync)(temp,path.join(folder,name));
      done=true;
    // 이름을 바꿔 넣었으면 치울 임시 파일이 없다. 여기서 기다리면 저장을 마친 뒤 답하기 전에 로그인이 바뀔 틈이 생긴다
    }finally{if(!done)await io.rm(temp,{force:true}).catch(()=>{});}
  }
  return {dir,line,readJson,writeJson,io};
}

/* 기능 목록. 둘째 기능부터 이 줄에 더한다. oss는 개발부의 「오픈소스」(조사관_오픈소스_설계.md)
   market-demand는 기획부의 「시장 수요 조사관」(기능줄_시장수요_설계.md), harness-clean은 개발부의 「안 쓰는 코드 정리」(하네스_비우기_설계.md),
   contests는 기획부의 「공모전 조사관」(유료 1, 12-04),
   branding은 「브랜딩」(유료 5), homepage는 「홈페이지 제작」(유료 4), autoreply는 「자동 답장」(무료 1, 12-04) */
function features(){
  return {competitors:require('./office-feature-competitors.cjs'),bizplan:require('./office-feature-bizplan.cjs'),oss:require('./office-feature-oss.cjs'),
    'market-demand':require('./office-feature-market-demand-host.cjs'),'harness-clean':require('./office-feature-harness-clean-host.cjs'),
    contests:require('./office-feature-contests.cjs'),branding:require('./office-feature-branding.cjs'),
    homepage:require('./office-feature-homepage.cjs'),autoreply:require('./office-feature-autoreply.cjs')};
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
   fetchContests는 공모전 조사관의 공고 수집 어댑터, fetchPage는 그 어댑터의 후보 상세 공고를 읽는 함수(url, {signal}) → {status, text, finalUrl}, contestsTurn · brandingTurn은 업무 줄을 거치지 않고 바로 부르는 조사관 · 브랜딩 차례다(시험 · 확장용). 없으면 출처 읽기와 업무 줄을 쓴다 */
function createOfficeFeatures({userData,io=fs,tasks=null,pick=null,reveal=null,departments=async()=>[],
  authorized=async()=>true, isCurrent=()=>true, quota=async()=>({}), now=Date.now, fetcher=null, chooseFolder=null, saveFile=null, readCountry=null, fetchContests=null, fetchPage=null, contestsTurn=null, brandingTurn=null, workflowModel=null}){
  const confirmations=new Map();
  const store=createFeatureStore(userData,io);
  const T=()=>typeof tasks==='function'?tasks():tasks;
  const progress=new Map();
  const list=features();
  const featureOf=id=>Object.hasOwn(list,id)?list[id]:null;
  async function deptOf(a,departmentId){
    const all=await departments(a);
    return Array.isArray(all)?all.find(d=>d?.id===departmentId)||null:null;
  }
  function context(a,dept,feature,current){
    const member=a.synk_user_id, departmentId=dept.id;
    return {store,member,dept,io,now,confirmations,current:()=>isCurrent(a)&&(!current||current()),pick,reveal,chooseFolder,saveFile,readCountry,fetchContests,fetchPage,contestsTurn,brandingTurn,workflowModel:nodeId=>workflowModel?workflowModel(a,nodeId):null,
      contestsFetcher:feature==='contests'&&!fetchContests?(fetcher??=require('./office-page-fetch.cjs').createPageFetcher()):null,
      quota:provider=>quota(provider,now()),departments:()=>departments(a),
      taskRows:async()=>{
        const tasks=T(), result=await (tasks?.featureRows?tasks.featureRows(a):tasks?.snapshot(a));
        if(!result?.ok)throw fail(result?.code||'NOT_AVAILABLE');
        return result.tasks;
      },
      submitFeature:(provider,{kind='read',others=false,id=null,trigger='manual',slot,prompt}={})=>
        T()?.submitFeature(a,{id:id||randomUUID(),feature,departmentId,provider,kind,others,trigger,slot,prompt})??{ok:false,code:'NOT_AVAILABLE'},
      submitTask:input=>T()?.submit(a,{...input,id:randomUUID()})??{ok:false,code:'NOT_AVAILABLE'}};
  }
  async function tick(a){
    if(!isCurrent(a)||!await authorized(a))return;
    const used=await usedFeatures(userData,a.synk_user_id,io);
    for(const dept of await departments(a)){
      if(!isCurrent(a))return;
      if(used.has('competitors/'+dept.id))await list.competitors.due(context(a,dept,'competitors')).catch(()=>{});
    }
  }
  async function snapshot(a,{feature,departmentId}){
    const f=featureOf(feature);
    if(!f||!DEPT_ID.test(departmentId||''))return {ok:false,code:'VALUE'};
    if(!await authorized(a)||!isCurrent(a))return {ok:false,code:'NOT_ALLOWED'};
    const dept=await deptOf(a,departmentId);
    if(!dept)return {ok:false,code:'NOT_FOUND'};
    try{
      const s=await f.snapshot(context(a,dept,feature));
      return {ok:true,feature,departmentId,progress:progress.get(a.synk_user_id+'/'+feature+'/'+departmentId)||null,...s};
    }catch(e){return {ok:false,code:e.code||'STORAGE'};}
  }
  async function act(a,{feature,departmentId,action,args},current){
    const f=featureOf(feature);
    if(!f||!DEPT_ID.test(departmentId||'')||typeof action!=='string')return {ok:false,code:'VALUE'};
    if(!await authorized(a)||!isCurrent(a))return {ok:false,code:'NOT_ALLOWED'};
    const dept=await deptOf(a,departmentId);
    if(!dept)return {ok:false,code:'NOT_FOUND'};
    try{
      return await f.act({...context(a,dept,feature,current),action,args:args&&typeof args==='object'?args:{}});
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
        return await f.run(spec,withProgress,{...tools,store,io,now,fetcher,model:LIGHT_MODELS[spec.provider]});
      }
      if(spec.feature==='contests'){
        if(!fetchContests)fetcher??=require('./office-page-fetch.cjs').createPageFetcher();
        // 업무 줄에는 로그인 묶음이 없다. 사업계획서를 읽은 부서는 그 회원의 기능 폴더(features/bizplan/<부서>)에서 찾는다
        const departmentsOf=async()=>{try{return (await io.readdir(path.join(userData,'Office',spec.member,'features','bizplan'))).filter(d=>DEPT_ID.test(d)).slice(0,40).map(d=>({id:d}));}catch{return [];}};
        return await f.run(spec,withProgress,{...tools,store,io,now,fetcher,fetchContests,fetchPage,departments:departmentsOf,
          workflowModel:nodeId=>workflowModel?workflowModel({synk_user_id:spec.member},nodeId):null});
      }
      if(spec.feature==='branding'){
        // 공모전 조사관과 같다: 업무 줄에는 로그인 묶음이 없어 사업계획서를 읽은 부서를 그 회원의 기능 폴더에서 찾는다
        const departmentsOf=async()=>{try{return (await io.readdir(path.join(userData,'Office',spec.member,'features','bizplan'))).filter(d=>DEPT_ID.test(d)).slice(0,40).map(d=>({id:d}));}catch{return [];}};
        return await f.run(spec,withProgress,{...tools,store,io,now,departments:departmentsOf});
      }
      return await f.run(spec,withProgress,{...tools,store,io,gpuMemMb:()=>gpuMemMb(userData,io)});}
    finally{progress.delete(k);hooks.changed?.();}
  }
  return {snapshot,act,run,tick,store,attached,used:a=>usedFeatures(userData,a?.synk_user_id,io)};
}

module.exports={LIGHT_MODELS,createOfficeFeatures,createFeatureStore,features,attached,usedFeatures,gpuMemMb,FEATURE_ID,DEPT_ID};
