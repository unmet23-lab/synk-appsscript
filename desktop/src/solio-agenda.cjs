'use strict';
const {randomBytes,randomUUID}=require('node:crypto');
const {createLogin,createLine,fail,hasSecret}=require('./solio-member-file.cjs');
const {createAgendaStorage}=require('./solio-agenda-store.cjs');
const {createCalendar}=require('./solio-agenda-google.cjs');
const {createVoice}=require('./solio-agenda-voice.cjs');
const clock=require('./solio-agenda-clock.cjs');
const M=require('./solio-agenda-model.cjs');
const guard=require('./write-guard.cjs');
const COMP=['company','personal'];
const NONE={configured:false,connected:false,write:false,email:''};
const demand=(v,code='VALUE')=>{if(!v)throw fail(code);};
const logCode=e=>/^(?:STORAGE|BROKEN|FULL|CONFLICT|PAST|VALUE|STALE|AUTH_CHANGED|DATA_DELETING|CAL_[A-Z_]+|VOICE_[A-Z_]+|NOTIFICATIONS_OFF)$/.test(e?.code)?e.code:'NOT_AVAILABLE';
const empty=()=>Promise.resolve(null);
const byTime=(a,b)=>a.start-b.start;

function createAgenda({userData,getAuthState,safeStorage,openExternal,now=Date.now,zone=Intl.DateTimeFormat().resolvedOptions().timeZone,
  store=createAgendaStorage(userData,safeStorage),calendar=createCalendar({userData,getAuthState,safeStorage,openExternal,store,now}),
  voice=createVoice(),identity=empty,canon=empty,notify=()=>false,canNotify=()=>false,ready=()=>true}){
  const {login,same}=createLogin(getAuthState),queue=createLine(),notes=new Map();
  let active=null,working=false,online=true,voiceKey=null;
  function retract(id){
    for(const [key,n] of notes)if(!id||key.includes(id)){try{n?.close?.();}catch{}notes.delete(key);}
  }
  function reset(){
    active=null;voiceKey=null;voice.stop();calendar.close();retract();
  }
  function accountChanged(){
    if(active&&!same(active.held))reset();
  }
  function session(){
    accountChanged();
    const held=login();demand(held&&ready()&&online,'AUTH_CHANGED');
    if(!active)active={held,token:randomUUID(),checked:new Map(),account:{synk_user_id:held.id,sessionGeneration:held.generation}};
    return active;
  }
  function current(s,comp){
    return online&&ready()&&s===active&&same(s.held)&&!guard.deleting({member:s.held.id,product:'chief',compartment:comp});
  }
  const check=(s,c)=>demand(current(s,c),'AUTH_CHANGED');
  async function load(s,c){
    check(s,c);
    const d=await store.read(s.held.id,c)??M.initial();
    check(s,c);
    demand(d.v===1&&Number.isSafeInteger(d.revision)&&Array.isArray(d.events)&&d.attempts&&typeof d.attempts==='object','BROKEN');
    M.preferences(d.settings);
    // 0.6.42까지는 치과와 배달에도 상담 준비가 붙었다. 앞서 적은 약속에서도 뗀다
    for(const e of d.events)if(e.steps?.length&&!M.talks(e))e.steps=[];
    if(c==='company'&&d.events.some(e=>!e.cancelled&&e.steps.length)){
      let intervals=null;
      try{intervals=M.blocks((await load(s,'personal')).events);}
      catch(err){
        if(!['BROKEN','STORAGE'].includes(err.code))throw err;
        Object.defineProperty(d,'unverified',{value:true});
      }
      check(s,c);
      M.reflow(d.events,intervals,now());
    }
    return d;
  }
  async function commit(s,c,data,bump=true){
    check(s,c);
    if(bump)data.revision++;
    await store.write(s.held.id,c,data,()=>current(s,c));
    check(s,c);
  }
  async function material(s,c){
    if(c!=='company')return '';
    let doc;try{doc=await canon();}catch{}
    check(s,c);
    const a=doc?.canon;
    return [a?.identity?.industry,a?.essence?.products].filter(t=>typeof t==='string'&&t.trim()&&!hasSecret(t)).join('\n').slice(0,450);
  }
  async function plan(s,c,data,event,other,remote){
    const sibling=await load(s,other);
    // 실제 약속과 이동 시간만 막는다. 자동 배정한 준비는 저장할 때 재배치한다.
    const hard=[...M.blocks(data.events,event.id,false),...M.blocks(sibling.events,undefined,false)];
    const busy=[...hard],external=M.blocks(sibling.events,undefined,false);
    check(s,c);
    if(remote.connected){
      const from=Math.min(event.start-8*M.DAY,Math.max(now()-M.DAY,event.start-35*M.DAY));
      const google=await calendar.busy(s.account,{from,to:event.end+9*M.DAY});
      busy.push(...google);external.push(...google);
      check(s,c);
    }
    const args={...event,zone,now:now(),busy,preference:data.settings.preference};
    const proposal=clock.options(args);
    const allowOverlap=proposal.conflict&&!clock.options({...args,busy:hard}).conflict;
    const prep={...args,busy:[...busy,...M.blocks(data.events,event.id)]};
    const steps=c==='company'&&M.talks(event)&&(!proposal.conflict||allowOverlap)?M.tasks(event,clock.prepare(prep),[],await material(s,c)):[];
    check(s,c);
    return {preview:{...proposal,steps,allowOverlap},external};
  }
  function answer(s,c,data,status,extra={}){
    check(s,c);
    const {configured,connected,write,email}=status;
    const events=data.events.map(e=>M.view(e,c==='company')).sort(byTime);
    return {ok:true,session:s.token,revision:data.revision,zone,events,settings:{...data.settings},calendar:{configured,connected,write,email},
      briefing:(data.unverified?'개인 일정을 읽지 못해 준비 시간을 확인할 수 없습니다.\n':'')+M.summary(data,now(),zone,c==='company').briefing,...extra};
  }
  async function reconcile(s,c,data,status){
    if(!status.write)return;
    let dirty=false,problem;
    for(const e of data.events.filter(e=>e.copy&&(e.end>now()-M.DAY||e.sync!=='synced'))){
      check(s,c);
      const old=e.copy;
      if(old.binding!==status.binding){if(e.sync!=='conflict'){e.sync='conflict';dirty=true;}continue;}
      let got;
      try{got=await calendar.inspect(s.account,old);}catch(err){
        if(err.code==='CAL_CONFLICT'){e.sync='conflict';dirty=true;continue;}
        problem=err;break;
      }
      check(s,c);
      if(!got){
        if(e.sync==='pending'&&!old.etag)continue;
        delete e.copy;e.sync='local';dirty=true;continue;
      }
      if(got.etag===old.etag&&got.start===old.start&&got.end===old.end){
        if(e.sync!=='synced'&&got.start===e.start&&got.end===e.end){e.sync='synced';dirty=true;}
        continue;
      }
      if(got.start===e.start&&got.end===e.end){
        e.copy={...old,...got};e.sync='synced';
      }else{
        e.copy={...old,...got};e.sync='conflict';retract(e.id);
      }
      dirty=true;
    }
    if(dirty)await commit(s,c,data);
    if(problem)throw problem;
  }
  async function copyAction(s,c,d,e,status,action){
    demand(status.write&&status.binding,'CAL_RECONNECT');
    demand(!e.copy||e.copy.binding===status.binding,'CAL_ACCOUNT');
    if(action==='removeCopy'){
      demand(e.copy,'VALUE');
      const copy=e.copy;
      const observed=await calendar.inspect(s.account,copy);
      check(s,c);
      if(observed){
        demand(observed.etag===copy.etag,'CAL_CONFLICT');
        await calendar.remove(s.account,copy);
      }
      delete e.copy;e.sync='local';await commit(s,c,d);return;
    }
    demand(!e.cancelled&&e.sync!=='conflict','CAL_CONFLICT');
    if(e.copy&&e.sync==='synced'&&e.start===e.copy.start&&e.end===e.copy.end){
      await reconcile(s,c,d,status);return;
    }
    if(!e.copy)e.copy={id:randomBytes(16).toString('hex'),binding:status.binding};
    e.sync='pending';
    // 먼저 같은 ID를 저장해 응답을 잃은 뒤에도 두 번째 사본을 만들지 않는다.
    await commit(s,c,d);
    try{
      const got=await calendar.put(s.account,{...e.copy,start:e.start,end:e.end});
      check(s,c);
      e.copy={...e.copy,...got};e.sync='synced';
    }catch(err){
      check(s,c);
      e.sync=err.code==='CAL_CONFLICT'?'conflict':'error';
      await commit(s,c,d);throw err;
    }
    await commit(s,c,d);
  }
  async function manage(s,input){
    const t=now(),action=input.action,c=action==='today'?'company':input.compartment;
    demand(COMP.includes(c));check(s,c);
    const d=await load(s,c),company=c==='company';
    if(action==='today'){const {row,rows}=M.summary(d,t,zone,true);return {ok:true,row,rows};}
    const other=company?'personal':'company';
    if(action!=='list')demand(input.revision===d.revision&&input.session===s.token,'STALE');
    let status=company?await calendar.status(s.account):NONE;
    check(s,c);
    const result=(extra)=>answer(s,c,d,status,extra);
    if(action==='list')return result();
    if(action==='parse')return result({parsed:clock.parse(M.plain(input.text,500,true),{now:t,zone})});
    if(action==='testNotification'){
      demand(canNotify()&&send('test','test',c),'NOTIFICATIONS_OFF');return result();
    }
    if(action==='settings'){
      d.settings=M.preferences(input.settings);await commit(s,c,d);retract();return result();
    }
    if(action==='disconnect'||action==='refresh'){
      demand(company);
      if(action==='refresh')await reconcile(s,c,d,status);
      else {demand(!s.linking,'CAL_BUSY');status=await calendar.disconnect(s.account);}
      check(s,c);return result();
    }
    const e=d.events.find(x=>x.id===input.id);
    if(input.id!=null&&input.id!=='')demand(e,'STALE');
    if(action==='save'||action==='preview'||action==='restore'){
      const restore=action==='restore';
      demand(restore?e?.cancelled:!e?.cancelled);
      const fields=M.fields(restore?e:input,zone,t);
      const next={...fields,id:e?.id||randomUUID(),cancelled:false,declined:e?.declined||false,
        result:e?.declined?'declined':'pending',sync:e?.sync||'local'};
      const {preview:proposal,external}=await plan(s,c,d,next,other,status);
      if(action==='preview')return result({preview:proposal});
      demand(next.start>now()&&(!proposal.conflict&&proposal.slots[0]===next.start||
        proposal.allowOverlap&&input.allowOverlap===true),'CONFLICT');
      const moved=!!e&&(e.start!==next.start||e.minutes!==next.minutes);
      next.steps=proposal.steps;
      if(e){
        if(!moved){
          next.result=e.result;
          for(const step of next.steps)step.done=!!e.steps.find(old=>old.key===step.key)?.done;
        }
        if(e.copy){
          next.copy=e.copy;
          if(moved&&next.sync==='synced')next.sync='pending';
        }
        next.history=[...(e.history||[]),{start:e.start,result:e.result,steps:e.steps.filter(x=>x.done),at:t}].slice(-12);
        d.events[d.events.indexOf(e)]=next;
      }else{
        demand(d.events.length<1200,'FULL');d.events.push(next);
      }
      if(company)M.reflow(d.events,external,now());
      await commit(s,c,d);retract(next.id);return result({id:next.id});
    }
    demand(e);
    if(action==='export'||action==='removeCopy'){
      demand(company);await copyAction(s,c,d,e,status,action);return result();
    }
    demand(!e.cancelled);
    switch(action){
      case 'cancel':e.cancelled=true;break;
      case 'step':{
        const step=e.steps.find(x=>x.key===input.key);
        demand(company&&step&&typeof input.done==='boolean');
        step.done=input.done;break;
      }
      case 'result':
        demand(company&&['requested','declined','completed','pending'].includes(input.result));
        demand(!e.declined||input.result==='declined','DECLINED');
        e.result=input.result;e.declined=e.result==='declined';break;
      case 'allow':
        demand(company&&e.declined);
        e.declined=false;e.result='pending';break;
      default:throw fail('VALUE');
    }
    await commit(s,c,d);retract(e.id);return result();
  }

  function send(key,kind,compartment){
    let note;
    try{note=notify({key,kind,compartment});}catch{return false;}
    if(!note)return false;
    notes.set(key,note);
    if(notes.size>50)notes.delete(notes.keys().next().value);
    return true;
  }
  async function tick(){
    if(working||!online||!login()||!ready())return;
    working=true;
    try{
      const s=session();
      for(const c of COMP){
        const context=guard.capture({member:s.held.id,channel:'synk:solio-chief-agenda',product:'chief',compartment:c});
        await guard.run(context,()=>queue(s.held.id,async()=>{
          const d=await load(s,c);
          if(!d.events.length)return;
          if(c==='company'&&d.events.some(e=>e.copy&&!e.cancelled)&&now()-(s.checked.get(c)??0)>15*M.MINUTE){
            s.checked.set(c,now());
            try{await reconcile(s,c,d,await calendar.status(s.account));}catch{check(s,c);}
          }
          if(!canNotify())return;
          const list=M.due(d,now(),zone,c==='company');
          if(!list.length)return;
          for(const [key,when] of Object.entries(d.attempts))if(when<now()-10*M.DAY)delete d.attempts[key];
          for(const item of list)d.attempts[item.key]=now();
          await commit(s,c,d,false);
          for(const item of list){
            check(s,c);
            if(!canNotify())return;
            const key=c+':'+item.key;
            const state={...d,attempts:{}};
            if(M.due(state,now(),zone,c==='company').some(v=>v.key===item.key))send(key,item.kind,c);
          }
        })).catch(()=>{});
      }
    }finally{working=false;}
  }
  async function invoke(input){
    try{
      demand(input&&typeof input==='object'&&!Array.isArray(input)&&typeof input.action==='string'&&
        Object.keys(input).length<=16&&JSON.stringify(input).length<=12000);
      const s=session(),c=input.compartment;
      if(input.action==='connect'||input.action==='stopConnect'){
        demand(c==='company'&&input.session===s.token,'STALE');check(s,c);
        if(input.action==='stopConnect'){
          if(s.linking){s.linking.cancelled=true;calendar.stopConnect();}
        }else{
          demand(typeof input.write==='boolean'&&!s.linking,'CAL_BUSY');
          const attempt=s.linking={cancelled:false};
          try{
            const d=await queue(s.held.id,()=>load(s,c));
            demand(d.revision===input.revision,'STALE');
            const who=await identity();check(s,c);
            const google=who?.identities?.filter(x=>x.provider==='google'&&x.email)||[];
            const email=who?.email||(google.length===1?google[0].email:null);
            demand(who?.ok&&email&&who.accountId===s.held.id,'CAL_ACCOUNT');
            demand(!attempt.cancelled,'CAL_CANCELLED');
            await calendar.connect({...s.account,email},{write:input.write});
            check(s,c);
          }finally{s.linking=null;}
        }
        return await queue(s.held.id,()=>manage(s,{action:'list',compartment:c}));
      }
      if(input.action==='voice'||input.action==='stopVoice'){
        demand(COMP.includes(c)&&input.session===s.token,'STALE');
        const key=s.token+c;
        if(input.action==='stopVoice'){
          if(voiceKey===key)voice.stop();
        }else{
          demand(!voiceKey,'VOICE_BUSY');
          voiceKey=key;
          let text;
          try{text=await voice.listen();}finally{if(voiceKey===key)voiceKey=null;}
          check(s,c);
          const answer=await queue(s.held.id,()=>manage(s,{action:'list',compartment:c}));
          return {...answer,text:M.plain(text,500,true)};
        }
        return await queue(s.held.id,()=>manage(s,{action:'list',compartment:c}));
      }
      const answer=await queue(s.held.id,()=>manage(s,input));
      check(s,input.action==='today'?'company':c);
      return answer;
    }catch(e){return {ok:false,code:e?.code==='DECLINED'?'DECLINED':logCode(e)};}
  }
  return {invoke,tick,accountChanged,reset,close(){online=false;reset();}};
}
module.exports={createAgenda};
