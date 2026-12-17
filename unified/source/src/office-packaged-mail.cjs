'use strict';
// 설치판은 소스판의 작업 실행기와 발송 서비스를 만들지 않는다. 기존 사무실 권한과 읽기 동의만 사용한다.
const guard=require('./write-guard.cjs');
const {createOfficeMail}=require('./office-mail.cjs');
const {createFeatureStore,DEPT_ID}=require('./office-features.cjs');
const {createFeatureClock}=require('./office-features-due.cjs');
const reply=require('./office-feature-auto-reply.cjs');
const brief=require('./office-mail-brief-service.cjs');
const {prohibited}=require('./solio-chief-planner.cjs');
const {fail}=require('./office-mail-http.cjs');
const outbox=require('./office-mail-outbox.cjs');
const actions=new Set([...require('./office-mail-local.cjs').actions,'mail-brief-delegate','mail-brief-coach','mail-brief-plan','mail-brief-skip','mail-brief-classify','mail-brief-priority','mail-brief','mail-brief-open','mail-brief-clear','mail-brief-schedule','mail-brief-done','mail-brief-reopen']);
const eligible=d=>typeof d?.id==='string' && DEPT_ID.test(d.id) && d.compartment!=='personal'
  && reply.attach(d) && !prohibited(d,reply.id,'mail-brief');

function createPackagedMail({userData,current,office,changed,secrets,openExternal,notify,
    now=Date.now,makeMail=createOfficeMail,makeClock=createFeatureClock}){
  let closed=false;
  const store=createFeatureStore(userData);
  function live(a){
    const c=current();
    return !closed && !!c && !!a?.synk_user_id && a.synk_user_id===c.synk_user_id && a.sessionGeneration===c.sessionGeneration;
  }
  const authorized=async a=>live(a) && await (await office()).allowed(a) && live(a);
  const mail=makeMail({userData,current,authorized,changed,secrets,openExternal});
  async function departments(a){
    if(!await authorized(a))throw fail('NOT_ALLOWED');
    const s=await (await office()).snapshot(a);
    if(!live(a))throw fail('AUTH_CHANGED');
    if(!s?.available || !Array.isArray(s.departments))throw fail('NOT_ALLOWED');
    return s.departments.filter(eligible);
  }
  async function context(a,id,valid=()=>true,action='mail-brief'){
    const check=()=>live(a)&&valid();
    const find=async()=>{
      const dept=(await departments(a)).find(d=>d.id===id);
      if(!dept || prohibited(dept,reply.id,action))throw fail('NOT_ALLOWED');
      if(!check())throw fail('AUTH_CHANGED');
      return dept;
    };
    const dept=await find();
    const publish=state=>outbox.publish({folder:store.dir(a.synk_user_id,reply.id,id),io:guard.fs,
      secrets,member:a.synk_user_id,department:id,state,current:check,now});
    return {member:a.synk_user_id,store,now,current:check,dept,publish,mailDesk:find,
      mailEpoch:[a.sessionGeneration,mail.generation(a)],mailBrief:async()=>{
      const s=await mail.briefScope(a);
      return {...s,secrets,async collect(plan){
        const files=(plan.mode==='all'||plan.mode==='urgent'&&Number.isSafeInteger(plan.since))&&
          !plan.before&&outbox.permitsFiles({
          folder:store.dir(a.synk_user_id,reply.id,id),io:guard.fs,secrets,member:a.synk_user_id,department:id,key:s.key});
        const groups=await s.collect(files?{...plan,files:true}:plan);
        await find();
        groups.fileCheck=files&&groups.some(g=>g.provider==='gmail'&&g.folder==='inbox');
        return groups;
      },alert(urgent){if(check())notify?.(null,{urgent});},remind(alerts){if(check())notify?.(null,alerts);},ready(partial){if(check()){changed?.();notify?.(partial);}}};
    }};
  }
  async function handle(a,input,valid,read){
    const {feature,departmentId,action,args={}}=input||{};
    if(feature!==reply.id || typeof departmentId!=='string' || !DEPT_ID.test(departmentId) ||
       (!read && (!actions.has(action)||!args||typeof args!=='object'||Array.isArray(args))))return {ok:false,code:'NOT_ALLOWED'};
    try{
      const ctx=await context(a,departmentId,valid,read?'mail-brief':action);
      const repo=reply.repoOf(ctx);
      if(!read)return await brief.perform(ctx,repo,{action,args});
      const generation=mail.generation(a);
      const providers=await mail.snapshot(a);
      if(providers.code)throw fail(providers.code);
      const data=await repo.line(async()=>brief.view(ctx,await repo.list(),null,()=>null));
      if(!ctx.current() || !mail.atGeneration(ctx.member,generation))throw fail('MAIL_CHANGED');
      if(!data)throw fail('NOT_ALLOWED');
      return {ok:true,feature,departmentId,brief:{...data,only:true,providers:providers.providers},
        list:reply.emptyList(),drafts:[],tones:[],pendingCount:0,running:false,mailConnected:data.connected};
    }catch(e){return {ok:false,code:e.code||'MAIL_STORAGE'};}
  }
  async function due(a){
    const list=await departments(a);
    for(const d of list){
      if(!live(a))break;
      try{
        const ctx=await context(a,d.id);
        const repo=reply.repoOf(ctx);
        await brief.due(ctx,repo);
        await brief.flash(ctx,repo);
      }catch(e){if(!live(a))break;}
    }
  }
  const clock=makeClock({account:current,available:authorized,now,
    tick:a=>guard.tick({member:a.synk_user_id,product:'office',compartment:'company'},()=>due(a))});
  return {
    features:{async mailCounts(a,departmentId){
      if(typeof departmentId!=='string'||!DEPT_ID.test(departmentId))return null;
      const ctx=await context(a,departmentId);
      return brief.counts(ctx,reply.repoOf(ctx));
    },snapshot:(a,input)=>handle(a,input,undefined,true),act:(a,input,valid)=>handle(a,input,valid,false)},
    mail:{connect:(a,p)=>mail.connect(a,p),disconnect:(a,p)=>mail.disconnect(a,p)},
    accountChanged(a){mail.accountChanged(a);},
    close(){closed=true;clock.close();mail.close();}
  };
}
module.exports={createPackagedMail};
