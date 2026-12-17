'use strict';
const {briefPlan,buildReport,latestSlot}=require('./office-mail-brief.cjs');
const {fail}=require('./office-mail-http.cjs');
const {prohibited}=require('./solio-chief-planner.cjs');
const work=require('./solio-chief-mail.cjs');
const insights=require('./office-mail-insights.cjs');
const progress=require('./office-mail-progress.cjs');
const desk=()=>require('./office-mail-desk.cjs');
const pc=()=>require('./office-mail-local.cjs');
const working=new Set();
const allowed=ctx=>!!ctx.mailBrief && ctx.dept.compartment!=='personal' && !prohibited(ctx.dept,'auto-reply','mail-brief');
const owns=(ctx,scope,value)=>value?.member===ctx.member && value?.department===ctx.dept.id && value?.key===scope.key;
const empty=(ctx,scope)=>({key:scope.key,member:ctx.member,department:ctx.dept.id,on:false,through:0,retry:0,report:null,error:null,work:[]});

// 1부서에 최신 보고 1개만 보관한다. 기존 설정 파일의 다른 값은 변경하지 않는다.
function read(ctx,scope,list) {
  if(!list.brief) return empty(ctx,scope);
  let value;
  try {value=JSON.parse(scope.secrets.decrypt(Buffer.from(list.brief,'base64')));}
  catch {throw fail('MAIL_STORAGE');}
  if(!owns(ctx,scope,value))return empty(ctx,scope);
  return work.restore(value,value.report?briefPlan('',value.report.at).period:null);
}
function seal(ctx,scope,state) {
  if(!scope.secrets?.available())throw fail('MAIL_STORAGE');
  const data=JSON.stringify({...state,key:scope.key,member:ctx.member,department:ctx.dept.id});
  return Buffer.from(scope.secrets.encrypt(data)).toString('base64');
}
function checked(ctx,scope) {
  if(!ctx.current())throw fail('AUTH_CHANGED');
  if(!scope.current())throw fail('MAIL_CHANGED');
}
function known(all,id) {
  return all.inFlight.includes(id)||all.handled.includes(id)||all.drafts.some(d=>d.sourceId===id && d.status!=='failed');
}
async function view(ctx,list,all,toInput) {
  if(!allowed(ctx))return null;
  try {
    const scope=await ctx.mailBrief();
    const state=read(ctx,scope,list);
    checked(ctx,scope);
    const {on,report,error}=state;
    if(!report)return {connected:scope.connected,on,error,report:null};
    const {items,followups}=work.project(state,ctx.now());
    for(const [i,row] of items.entries()){
      const inquiry=report.items[i].inquiry;
      const input=inquiry&&row.status!=='시험 메일'&&row.status!=='처리'&&toInput(inquiry,'mail');
      row.canDraft=!!input&&!known(all,input.sourceId)&&!prohibited(ctx.dept,'auto-reply','draft-create');
    }
    if(!error)progress.recommend(state,items);
    if(error)for(const task of followups)delete task.completion;
    const agenda=work.agenda(followups,ctx.now());
    const extras=ctx.mailDesk?desk().view(state,items,ctx.dept):{};
    const projection=insights.decorate(state,{items,followups});
    const week=insights.week(state,projection);
    if(ctx.mailDesk)Object.assign(extras,pc().view(ctx,scope,state,{items,followups,longWait:extras.longWait},ctx.now()));
    const {weekScope,hiddenCorrections,...visible}=report;
    if(weekScope&&!report.partial&&hiddenCorrections?.length){
      visible.restorable=hiddenCorrections.map(({id,subject,date,correction})=>({id,subject,date,correction}));
    }
    return {connected:scope.connected,on,error,report:{...visible,...extras,items,followups,agenda,...(week?{week}:{})}};
  } catch(e) {
    if(['NOT_ALLOWED','AUTH_CHANGED'].includes(e.code))throw e;
    return {connected:false,on:false,error:'MAIL_STORAGE',report:null};
  }
}
function validate(action,args) {
  const keys=Object.keys(args);
  if(action==='mail-brief' && (!keys.length || keys.length===1 && keys[0]==='query' && typeof args.query==='string'))return;
  if(action==='mail-brief-clear' && !keys.length)return;
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
  if(action==='mail-brief-delegate'&&keys.length===2&&keys.includes('id')&&keys.includes('target')&&uuid(args.id)&&['quote','order'].includes(args.target))return;
  if(action==='mail-brief-coach'&&keys.length===1&&keys[0]==='on'&&typeof args.on==='boolean')return;
  if(action==='mail-brief-plan'&&keys.length===3&&['id','field','date'].every(k=>keys.includes(k))&&
    uuid(args.id)&&['due','wake'].includes(args.field)&&(args.date===''||work.dayValid(args.date)))return;
  if(action==='mail-brief-skip'&&keys.length===2&&keys.includes('id')&&keys.includes('token')&&uuid(args.id)&&uuid(args.token))return;
  if(action==='mail-brief-classify' && keys.length===2 && keys.includes('id') && keys.includes('value') &&
    typeof args.id==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(args.id)&&progress.choices.includes(args.value))return;
  if(action==='mail-brief-priority' && keys.length===2 && keys.includes('id') && keys.includes('level') &&
    typeof args.id==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(args.id)&&insights.levels.includes(args.level))return;
  if(action==='mail-brief-schedule' && keys.length===1 && typeof args.on==='boolean')return;
  if(['mail-brief-draft','mail-brief-open','mail-brief-done','mail-brief-reopen'].includes(action) && keys.length===1 && typeof args.id==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(args.id))return;
  throw fail('VALUE');
}

async function perform(ctx,repo,{action,args,draft,clock=false}) {
  if(!allowed(ctx))return {ok:false,code:'NOT_ALLOWED'};
  const pcAction=!!ctx.mailDesk&&pc().actions.has(action);
  if(pcAction){
    if(!pc().valid(action,args))throw fail('VALUE');
  }else validate(action,args);
  const at=ctx.now(), key=ctx.member+'/'+ctx.dept.id;
  const correcting=action==='mail-brief-classify';
  const plan=action==='mail-brief'||correcting?briefPlan(args.query??'',at):null;
  const mark=action==='mail-brief-done'||action==='mail-brief-reopen';
  // Saving a draft should not wait for a long network read. All writes
  // including the read's commit are serialized against the latest encrypted brief.
  const exclusive=!mark&&!pcAction;
  if(exclusive&&working.has(key))return {ok:false,code:'BUSY'};
  if(exclusive)working.add(key);
  try {
    if(action==='mail-brief-clear'){
      // 연결 저장소가 손상돼도 이 회원과 부서의 로컬 기록은 직접 지울 수 있다.
      return await repo.line(async()=>{
        const list=await repo.list();
        if(!ctx.current())throw fail('AUTH_CHANGED');
        delete list.brief;
        await repo.saveList(list,ctx.current);
        if(!ctx.current())throw fail('AUTH_CHANGED');
        ctx.publish?.(null);
        return {ok:true};
      });
    }
    const scope=await ctx.mailBrief();
    const check=()=>checked(ctx,scope);
    if(pcAction)return await repo.line(async()=>{
      const list=await repo.list();check();
      const state=read(ctx,scope,list);
      const dept=await ctx.mailDesk();check();
      const result=pc().apply(ctx,scope,state,dept,action,args,ctx.now());
      if(action!=='mail-brief-event-check'){
        await save(ctx,scope,repo,list,state,action==='mail-brief-verified');
      }
      check();
      return result;
    });
    const change=fn=>repo.line(async()=>{
      const list=await repo.list();check();
      const state=read(ctx,scope,list);
      fn(state);
      await save(ctx,scope,repo,list,state);
    });
    if(action==='mail-brief-delegate'||action==='mail-brief-coach'){
      if(!ctx.mailDesk||!scope.connected)throw fail('NOT_ALLOWED');
      const dept=await ctx.mailDesk();check();
      await change(s=>{
        if(action==='mail-brief-delegate')desk().delegate(s,dept,args,at);
        else {s.coachOn=args.on;if(!args.on)delete s.replyProfile;}
      });
      return {ok:true};
    }
    if(action==='mail-brief-plan'||action==='mail-brief-skip'){
      if(!scope.connected)throw fail('MAIL_CONNECT');
      await change(s=>work.plan(s,args,at));
      return {ok:true};
    }
    if(action==='mail-brief-priority'){
      if(!scope.connected)throw fail('MAIL_CONNECT');
      await change(s=>insights.setPriority(s,args.id,args.level));
      return {ok:true};
    }
    if(mark){
      await change(s=>{
        work.setDone(s,args.id,action==='mail-brief-done');
        if(ctx.mailDesk){
          pc().results.clearMark(s,args.id);
          pc().notes.prune(s,at);
        }
        if(s.report)progress.remember(s,at,true);
      });
      return {ok:true};
    }
    const state=await repo.line(async()=>read(ctx,scope,await repo.list()));
    check();
    const slot=latestSlot(at);
    if(clock && (!state.on || slot<=state.through || at<state.retry))return null;
    if(!scope.connected)throw fail('MAIL_CONNECT');
    if(action==='mail-brief-schedule'){
      await change(s=>{
        if(s.on!==args.on){s.on=args.on;s.through=slot;s.retry=0;
          s.flash={start:at,through:at,seen:[]};
        }
      });
      return {ok:true};
    }
    if(action==='mail-brief-open'||action==='mail-brief-draft'){
      const row=state.report?.items.find(r=>r.id===args.id)||state.work.find(r=>r.id===args.id)||
        (ctx.mailDesk&&action==='mail-brief-open'&&desk().findOld(state,args.id));
      if(!row&&ctx.mailDesk&&action==='mail-brief-open'&&scope.connected){
        const source=pc().results.resolve(state,args.id);
        if(source){await scope.open(source);return {ok:true};}
      }
      if(!row)throw fail('MAIL_NOT_FOUND');
      if(action==='mail-brief-open'){await scope.open(row.source);return {ok:true};}
      if(work.trial(row.subject)||!row.inquiry || prohibited(ctx.dept,'auto-reply','draft-create'))throw fail('NOT_ALLOWED');
      return await draft(row.inquiry,scope.current,known);
    }
    // Re-evaluate the whole conversation under the new rule before committing.
    // An interrupted read must leave both the previous report and the rule intact.
    const findTarget=report=>report?.items.find(r=>r.id===args.id)||
      (args.value==='auto'&&report?.hiddenCorrections?.find(r=>r.id===args.id));
    const target=correcting&&findTarget(state.report);
    if(correcting){
      if(!target?.correction||!state.report.weekScope||state.report.partial||work.trial(target.subject))throw fail('MAIL_NOT_FOUND');
      progress.change(state,target,args.value,at);
    }
    let report,items,local,groups;
    const captured=new Map();
    try {
      groups=await scope.collect(plan);
      check();
      const classify=progress.rules(state);
      report=buildReport(plan,groups,at,captured,classify);
      // The attachment setting describes this scan, even if the date range
      // differs or a different folder could not be read.
      report.fileCheck=groups.fileCheck===true;
      if(plan.mode==='all'&&!plan.before&&plan.after===briefPlan('',at).after&&report.originals&&
        report.originals.read===report.originals.total&&!report.partial){
        // A different message can become the representative after a correction.
        // Keep the other, corrected originals reachable without counting twice.
        const represented=new Set(report.items.map(progress.reference));
        const hidden=[];
        for(const g of groups)for(const m of g.items){
          const ref=progress.reference(m),correction=classify(m);
          if(!ref||represented.has(ref)||m.folder!=='inbox'||correction==='auto'||work.trial(m.subject))continue;
          represented.add(ref);
          const {provider,sourceId,graphId,subject,date}=m;
          const id=target&&ref===progress.reference(target)?target.id:require('node:crypto').randomUUID();
          hidden.push({id,source:{provider,sourceId,graphId},subject:(subject||'제목 없음').slice(0,320),date,correction});
        }
        if(hidden.length)report.hiddenCorrections=hidden;
        if(ctx.mailDesk)local=await desk().analyze(scope,state,report,groups,at,check);
      }
      if(correcting){
        if(report.partial||!report.originals)throw fail('MAIL_NETWORK');
        const match=report.items.find(i=>progress.reference(i)===progress.reference(target));
        if(!groups.some(g=>g.items.some(m=>m.folder==='inbox'&&progress.reference(m)===progress.reference(target))))
          throw fail('MAIL_NOT_FOUND');
        if(match&&target.id!==match.id){
          if(captured.has(match.id)){captured.set(target.id,captured.get(match.id));captured.delete(match.id);}
          match.id=target.id;
        }
      }
    } catch(e) {
      check();
      if(correcting||['AUTH_CHANGED','NOT_ALLOWED','MAIL_CHANGED'].includes(e.code))throw e;
      const code=['MAIL_CONNECT','MAIL_RECONNECT','MAIL_STORAGE','MAIL_CONFIG','MAIL_LIMIT'].includes(e.code)?e.code:'MAIL_NETWORK';
      await change(s=>{s.error=code;if(clock)s.retry=at+15*60_000;});
      return {ok:false,code};
    }
    await change(s=>{
      report.weekScope=plan.mode==='all'&&!plan.before&&plan.after===briefPlan('',at).after;
      if(correcting){
        const current=findTarget(s.report);
        if(!current||current.correction!==target.correction||progress.reference(current)!==progress.reference(target))throw fail('MAIL_CHANGED');
        progress.change(s,target,args.value,at);
      }
      work.update(s,report,captured,report.weekScope);
      if(ctx.mailDesk){
        desk().apply(s,local);
        s.error=null;
        pc().notes.capture(s,groups);
        if(report.weekScope)pc().capture(s,groups,at);
      }
      progress.remember(s,at,correcting);
      items=work.project(s,at).items.filter(i=>i.status!=='시험 메일');
      s.error=null;s.retry=0;
      if(clock)s.through=slot;
    });
    if(clock)scope.ready?.(report.partial);
    const count=s=>items.filter(r=>r.status===s||r.tags?.includes(s)).length;
    return {ok:true,total:items.length,urgent:count('긴급'),replies:count('답장 필요'),
      ...(report.originals?{direct:count('직접 처리'),optional:count('회신 선택')}:{}),partial:report.partial};
  }finally{if(exclusive)working.delete(key);}
}
async function save(ctx,scope,repo,list,state,publish=true){
  checked(ctx,scope);
  const next={...list,brief:seal(ctx,scope,state)};
  if(Buffer.byteLength(JSON.stringify(next))>40*1024*1024)throw fail('MAIL_STORAGE');
  await repo.saveList(next,()=>ctx.current()&&scope.current());
  checked(ctx,scope);
  if(publish)ctx.publish?.(state);
}
async function counts(ctx,repo){
  if(!allowed(ctx))return null;
  return repo.line(async()=>{
    const list=await repo.list();
    if(!list.brief)return null;
    const scope=await ctx.mailBrief();
    checked(ctx,scope);
    return work.counts(read(ctx,scope,list),ctx.now());
  });
}
// 조회가 실패하거나 이미 지난 회차여도 오늘 알려야 할 일은 별도로 확인한다.
async function remind(ctx,repo){
  const scope=await ctx.mailBrief();
  if(!scope.remind)return;
  await repo.line(async()=>{
    const list=await repo.list();
    checked(ctx,scope);
    const state=read(ctx,scope,list);
    const at=ctx.now();
    if(!state.on||new Date(at).getHours()<9)return;
    const alerts=work.reminders(state,at)||{};
    const today=ctx.mailDesk?pc().events.reminders(state,at):0;
    if(today)alerts.agenda=today;
    if(!Object.keys(alerts).length)return;
    await save(ctx,scope,repo,list,state);
    scope.remind(alerts);
  });
}
async function due(ctx,repo){
  if(!allowed(ctx))return;
  if(!await repo.line(async()=>!!(await repo.list()).brief))return;
  try{return await perform(ctx,repo,{action:'mail-brief',args:{},clock:true});}
  finally{
    // 별도 알림 실패는 원래 보고의 성공 또는 실패 사유를 덮지 않는다.
    try{await remind(ctx,repo);}catch{}
  }
}
// 긴급 수신 검사는 정기 보고나 치프의 새 업무를 덮어쓰지 않는다.
// 2분 간격의 시계로 약 4분마다 실행하고 제공자의 반영 지연에 대비해 10분 겹쳐 읽는다.
const polling=new Set();
async function flash(ctx,repo){
  if(!allowed(ctx))return;
  const key=ctx.member+'/'+ctx.dept.id;
  if(working.has(key)||polling.has(key))return;
  polling.add(key);
  try{
    const at=ctx.now(), minute=60000;
    const scope=await ctx.mailBrief();
    if(!scope.alert)return;
    const state=await repo.line(async()=>{
      const list=await repo.list();
      checked(ctx,scope);
      const saved=read(ctx,scope,list);
      ctx.publish?.(scope.connected?saved:null);
      return saved;
    });
    if(!scope.connected||!state.on)return;
    const cursor=state.flash||{start:at-5*minute,through:0,seen:[]};
    if(cursor.through&&at>=cursor.through&&at-cursor.through<4*minute)return;
    const since=Math.max(cursor.start,cursor.through-10*minute,at-7*86400000);
    if(since>at)return;
    const plan={...briefPlan('오늘',since),since,asOf:new Date(at).toISOString(),mode:'urgent'};
    const groups=await scope.collect(plan);
    checked(ctx,scope);
    const captured=new Map(),report=buildReport(plan,groups,at,captured);
    if(!report.originals)return;
    await repo.line(async()=>{
      const latest=await repo.list();
      const fresh=read(ctx,scope,latest);
      checked(ctx,scope);
      if(!fresh.on||fresh.flash?.through!==state.flash?.through||fresh.flash?.start!==state.flash?.start)return;
      const seen=new Map(cursor.seen.filter(([,time])=>time>=since));
      const added=new Set();
      for(const tasks of captured.values())for(const item of tasks){
        if(!item.urgent||item.pending||Date.parse(item.row.date)<since||item.row.autoReply||work.trial(item.row.subject))continue;
        const id=work.identifier(fresh,item.row,'urgent');
        if(!id||seen.has(id))continue;
        if(fresh.work.some(x=>x.done&&x.id===work.identifier(fresh,item.row,item.kind)))continue;
        added.add(id);seen.set(id,Date.parse(item.row.date));
      }
      fresh.flash={start:cursor.start,through:report.partial?cursor.through:at,seen:[...seen]};
      await save(ctx,scope,repo,latest,fresh);
      checked(ctx,scope);
      if(added.size)scope.alert(added.size);
    });
  }finally{polling.delete(key);}
}
module.exports={view,perform,due,counts,flash};
