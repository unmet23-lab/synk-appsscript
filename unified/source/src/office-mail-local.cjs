'use strict';
// Packaged PC only. All new persistent data is part of the encrypted brief.
// The renderer never receives provider keys or the source identifiers.
const {createHmac,randomBytes}=require('node:crypto');
const {fail}=require('./office-mail-http.cjs');
const work=require('./solio-chief-mail.cjs');
const desk=require('./office-mail-desk.cjs');
const notes=require('./office-mail-notes.cjs');
const results=require('./office-mail-results.cjs');
const events=require('./office-mail-events.cjs');
const nonce=randomBytes(32);
const actions=new Set(['mail-brief-note','mail-brief-verified','mail-brief-measure',
  'mail-brief-event','mail-brief-cancel-event','mail-brief-event-check']);
function session(ctx,scope,state){
  const r=state.report;
  return createHmac('sha256',nonce).update(JSON.stringify([ctx.member,ctx.dept.id,
    scope.key,ctx.mailEpoch,r?.at,r?.items.map(i=>i.id)])).digest('hex');
}
function valid(action,a){
  const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
  const id=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
  const minutes=n=>Number.isInteger(n)&&n>=1&&n<=1440;
  if(!a||typeof a!=='object'||Array.isArray(a)||!hex(a.session))return false;
  const exact=(...keys)=>Object.keys(a).length===keys.length+1&&
    Object.hasOwn(a,'session')&&keys.every(k=>Object.hasOwn(a,k));
  if(action==='mail-brief-measure')return exact('manual','assisted')&&
    ((a.manual===null&&a.assisted===null)||(minutes(a.manual)&&minutes(a.assisted)));
  if(!id(a.id))return false;
  switch(action){
    case 'mail-brief-note':return exact('id','kind','token','version','text')&&
      ['suggestion','personal','longwait','handoff:quote','handoff:order'].includes(a.kind)&&
      hex(a.token)&&Number.isSafeInteger(a.version)&&a.version>=0&&a.version<Number.MAX_SAFE_INTEGER&&
      (a.text===null||typeof a.text==='string'&&a.text.length<=4000&&!a.text.includes('\0'));
    case 'mail-brief-verified':return exact('id','method')&&['site','app','phone','elsewhere'].includes(a.method);
    case 'mail-brief-event':return exact('id','day','time')&&work.dayValid(a.day)&&
      typeof a.time==='string'&&(!a.time||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time));
    case 'mail-brief-event-check':
    case 'mail-brief-cancel-event':return exact('id');
    default:return false;
  }
}
function view(ctx,scope,state,context,at){
  if(!scope.connected)return {};
  return {...results.view(state,context,at),calendar:events.view(state,at),
    localKey:session(ctx,scope,state),notes:notes.view(state,context,at)};
}
function apply(ctx,scope,state,dept,action,args,at){
  if(!scope.connected||!state.report||args.session!==session(ctx,scope,state))throw fail('MAIL_CHANGED');
  switch(action){
    case 'mail-brief-note':{
      const context=work.project(state,at);
      context.longWait=desk.view(state,context.items,dept).longWait;
      const {id,kind,token,version,text}=args;
      const saved=notes.save(state,context,{id,kind,token,version,text},at);
      return {ok:true,version:saved.version};
    }
    case 'mail-brief-verified':
      results.mark(state,args.id,args.method,at);
      require('./office-mail-progress.cjs').remember(state,at,true);
      notes.prune(state,at);
      break;
    case 'mail-brief-measure':results.measure(state,args.manual,args.assisted,at);break;
    case 'mail-brief-event':events.register(state,{id:args.id,day:args.day,time:args.time},at);break;
    case 'mail-brief-cancel-event':events.cancel(state,args.id,at);break;
    case 'mail-brief-event-check':
      if(!events.view(state,at).events.some(e=>e.id===args.id&&e.time))throw fail('MAIL_CHANGED');
      break;
    default:throw fail('VALUE');
  }
  return {ok:true};
}
function capture(state,groups,at){
  const own=[...new Set(groups.flatMap(g=>g.items.map(m=>m.address)).filter(Boolean))];
  results.capture(state,groups,at,own);
  events.capture(state,groups,at);
  notes.prune(state,at);
}
module.exports={actions,valid,view,apply,capture,results,events,notes};
