'use strict';
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {validatePageUrl} = require('./office-page-fetch.cjs');
const {scheduleOf} = require('./office-features-due.cjs');
const {privateText, privateUrl} = require('./office-page-privacy.cjs');
const REF = /^\d{8}T\d{6}Z-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idOK = id => typeof id==='string' && /^[a-z0-9_-]{1,64}$/i.test(id) && !['__proto__','constructor','prototype'].includes(id);
const fail = code => Object.assign(new Error(code),{code});
const emptyList = () => ({
  v:1, weekly:{on:false,day:1,hour:9,since:0}, schedule:{on:false,intervalDays:3,hour:9,since:0},
  own:{name:'우리 가게',pages:[]}, rivals:[]
});
const emptyState = () => ({v:1,lastSlotDone:0,unseen:[],pages:{}});
const textOK = (s,n) => typeof s==='string' && !!s.trim() && s.length<=n && !/[\u0000-\u001f\u007f]/.test(s);
const kinds = ['auto','product','shipping','posts'];
const ownersOf = list => [{...list.own,id:'own'},...list.rivals];
const pagesOf = list => ownersOf(list).flatMap(owner => owner.pages.map(page=>({...page,owner:owner.id})));
const slotOK = (day,hour) => Number.isInteger(day)&&day>=0&&day<=6&&Number.isInteger(hour)&&hour>=0&&hour<=23;
const intervalOK = n => Number.isInteger(n)&&n>=1&&n<=30;
// level and schedule are optional: lists from before 12-04 have neither and stay valid.
const scheduleOK = s => s===undefined || !!s&&typeof s==='object'&&typeof s.on==='boolean'&&intervalOK(s.intervalDays)&&slotOK(0,s.hour)&&Number.isSafeInteger(s.since)&&
  (s.mode===undefined||s.mode==='interval'||s.mode==='weekly'&&s.intervalDays===7);
function checkList(list){
  if(list?.v!==1 || list.level!==undefined&&![1,2,3].includes(list.level) || !scheduleOK(list.schedule) || list.clearedThrough!==undefined&&!Number.isSafeInteger(list.clearedThrough) || typeof list.weekly?.on!=='boolean' || !slotOK(list.weekly.day,list.weekly.hour) ||
     !Number.isSafeInteger(list.weekly.since) || !Array.isArray(list.rivals) || list.rivals.length>5 ||
     !list.own || list.rivals.some(r=>!r||r.id==='own')) throw fail('BROKEN');
  const owners=ownersOf(list), ids=new Set(), urls=new Set();
  if(new Set(owners.map(o=>o.id)).size!==owners.length) throw fail('BROKEN');
  for(const o of owners){
    if(!idOK(o.id)||!textOK(o.name,80)||!Array.isArray(o.pages)||o.pages.length>3) throw fail('BROKEN');
    for(const p of o.pages){
      if(!p||!idOK(p.id)||ids.has(p.id)||!kinds.includes(p.kind||'auto')||!textOK(p.label,80)) throw fail('BROKEN');
      let url;
      try{url=urlKey(p.url);}catch{throw fail('BROKEN');}
      if(urls.has(url)) throw fail('BROKEN');
      ids.add(p.id);urls.add(url);
    }
  }
  if(ids.size-list.own.pages.length>10) throw fail('BROKEN');
  return list;
}
function urlKey(value){
  let u;
  try{u=validatePageUrl(value);}catch{throw fail('VALUE');}
  u.hash='';
  u.pathname=u.pathname.replace(/\/+$/,'')||'/';
  return u.href;
}
function updateList(list,action,a,at){
  if (privateText(a.name) || privateText(a.label) || privateUrl(a.url)) throw fail('SECRET_DETECTED');
  const owner=a.owner==='own'?list.own:list.rivals.find(r=>r.id===a.owner);
  const keys=k=>Object.keys(a).every(x=>k.includes(x));
  const requireValue=ok=>{if(!ok)throw fail('VALUE');};
  if(action==='weekly'){
    requireValue(keys(['on','day','hour'])&&typeof a.on==='boolean' && slotOK(a.day,a.hour));
    if(list.weekly.on!==a.on||list.weekly.day!==a.day||list.weekly.hour!==a.hour||list.schedule&&(list.schedule.intervalDays!==7||list.schedule.mode==='interval')){
      list.weekly={...list.weekly,on:a.on,day:a.day,hour:a.hour,since:at};
      list.schedule={on:a.on,intervalDays:7,hour:a.hour,since:at};
      delete list.clearedThrough;
    }
  }else if(action==='level'){
    requireValue(keys(['level'])&&[1,2,3].includes(a.level));
    list.level=a.level;
  }else if(action==='schedule'){
    requireValue(keys(['on','intervalDays','hour','day'])&&typeof a.on==='boolean'&&intervalOK(a.intervalDays)&&slotOK(a.day??0,a.hour));
    // Seven days with a weekday is "every Monday"; without one it is "every seven days from today".
    const mode=a.intervalDays===7&&a.day==null?'interval':undefined;
    const day=a.day??list.weekly.day, was=list.schedule||{...list.weekly,intervalDays:7};
    // Saving the same choice again must not move the starting day. The weekday only counts when the schedule uses one.
    const weekly=a.intervalDays===7&&mode!=='interval';
    if(was.on!==a.on||was.intervalDays!==a.intervalDays||was.hour!==a.hour||weekly&&list.weekly.day!==day||(was.mode==='interval')!==(mode==='interval')){
      list.schedule={on:a.on,intervalDays:a.intervalDays,hour:a.hour,since:at,...(mode?{mode}:{})};
      delete list.clearedThrough;
      list.weekly={...list.weekly,on:a.on,day,hour:a.hour,since:at};
    }
  }else if(action==='page-add'){
    requireValue(keys(['url','owner','name','label','kind']) && (a.owner===undefined||owner) &&
      (a.name===undefined||textOK(a.name,80)) && (a.label===undefined||textOK(a.label,80)) && kinds.includes(a.kind??'auto'));
    const key=urlKey(a.url);
    if(pagesOf(list).some(p=>urlKey(p.url)===key))throw fail('DUPLICATE');
    if((owner?.pages.length||0)>=3 || (!owner&&list.rivals.length>=5) ||
        (a.owner!=='own'&&pagesOf(list).filter(p=>p.owner!=='own').length>=10))throw fail('LIMIT');
    const target=owner||{id:randomUUID(),name:a.name?.trim()||new URL(key).hostname.replace(/^www\./,'').split('.')[0].slice(0,80),pages:[]};
    if(!owner)list.rivals.push(target);
    target.pages.push({id:randomUUID(),url:a.url,kind:a.kind||'auto',label:a.label?.trim()||({product:'상품',shipping:'배송 안내',posts:'공지'}[a.kind]||'페이지')});
  }else if(action==='owner-rename'){
    requireValue(keys(['owner','name']) && owner && textOK(a.name,80));
    owner.name=a.name.trim();
  }else if(action==='owner-remove'){
    requireValue(keys(['owner'])&&owner&&a.owner!=='own');
    list.rivals=list.rivals.filter(r=>r!==owner);
  }else{
    const page=owner?.pages.find(p=>p.id===a.page);
    requireValue(page);
    if(action==='page-remove'){
      requireValue(keys(['owner','page']));
      owner.pages=owner.pages.filter(p=>p!==page);
      if(a.owner!=='own'&&!owner.pages.length)list.rivals=list.rivals.filter(r=>r!==owner);
    }else{
      requireValue(action==='page-edit' && keys(['owner','page','url','kind','label']) &&
        (a.kind===undefined||kinds.includes(a.kind)) && (a.label===undefined||textOK(a.label,80)));
      const newKey=a.url===undefined?urlKey(page.url):urlKey(a.url);
      if(pagesOf(list).some(p=>p.id!==page.id&&urlKey(p.url)===newKey))throw fail('DUPLICATE');
      // A changed source starts a fresh baseline, even when both addresses redirect to the same page.
      if(newKey!==urlKey(page.url)||a.kind!==undefined&&a.kind!==page.kind)page.id=randomUUID();
      if(a.url!==undefined)page.url=a.url;
      if(a.label!==undefined)page.label=a.label.trim();
      if(a.kind!==undefined)page.kind=a.kind;
    }
  }
  return checkList(list);
}

function repository(store,member,departmentId,current){
  const dir=store.dir(member,'competitors',departmentId), reads=path.join(dir,'reads');
  const read=(name,missing)=>store.readJson(path.join(dir,name),{missing});
  async function writeFile(folder,name,value,allowed=current){
    try{await store.writeJson(folder,name,value,allowed);}
    catch(e){if(e.code==='ENOSPC'||e.code==='EDQUOT')throw fail('STORAGE_FULL');if(['AUTH_CHANGED','CANCELLED'].includes(e.code))throw e;throw fail('WRITE');}
  }
  const write=(name,value)=>writeFile(dir,name,value);
  const unlink=async file=>{if(!current())throw fail('AUTH_CHANGED');await store.io.rm(file,{force:true});};
  async function names(){
    try{return (await store.io.readdir(reads)).filter(n=>n.endsWith('.json')&&REF.test(n.slice(0,-5))).sort();}
    catch(e){if(e.code==='ENOENT')return [];throw e;}
  }
  async function finish(pending){
    if(pending.clear){
      if(Number.isSafeInteger(pending.clearedThrough) && pending.clearedThrough>0){
        // The first day of an N-day schedule must not move, only the slots before the clear are skipped.
        const list=checkList(await read('list.json',emptyList()));
        if(scheduleOf(list).mode==='interval' && (list.clearedThrough||0)<pending.clearedThrough){
          list.clearedThrough=pending.clearedThrough;
          await write('list.json',list);
        }
      }else if(Number.isSafeInteger(pending.handledThrough) && pending.handledThrough>0){
        const list=checkList(await read('list.json',emptyList()));
        if(list.weekly.on && list.weekly.since<=pending.handledThrough){
          list.weekly.since=pending.handledThrough+1;
          await write('list.json',list);
        }
      }
      for(const file of await names())await unlink(path.join(reads,file));
      await unlink(path.join(dir,'state.json'));
    }else{
      if(!REF.test(pending.ref)||!pending.read||!pending.state)throw fail('STORAGE');
      await writeFile(reads,pending.ref+'.json',pending.read);
      await write('state.json',pending.state);
      const keep=new Set(pending.state.reads||[]);
      if(keep.size)for(const file of await names())if(!keep.has(file.slice(0,-5)))await unlink(path.join(reads,file));
    }
    await unlink(path.join(dir,'pending.json'));
  }
  // The journal rename is the commit point. Every access recovers a partial commit under the same account lock.
  async function transaction(work){
    return store.line(member,async()=>{
      if(!current())throw fail('AUTH_CHANGED');
      const journal=await read('pending.json',null);
      if(journal)await finish(journal);
      return work();
    });
  }
  async function state(){
    let s;
    try{s=await read('state.json',null);}catch(e){if(e.code!=='BROKEN')throw e;}
    if(s?.v!==1 || !s.pages || typeof s.pages!=='object' || Array.isArray(s.pages) ||
        !Array.isArray(s.unseen) || (s.reads!==undefined&&(!Array.isArray(s.reads)||s.reads.some(r=>!REF.test(r)))) || !Number.isSafeInteger(s.lastSlotDone??0) ||
        Object.values(s.pages).some(p=>!p||typeof p!=='object'||typeof p.key!=='string'||(p.seenPosts&&!Array.isArray(p.seenPosts))))return emptyState();
    return s;
  }
  return {transaction,list:async()=>checkList(await read('list.json',emptyList())),state,
    saveList:v=>write('list.json',v),saveState:v=>write('state.json',v),
    readResult:ref=>REF.test(ref)?store.readJson(path.join(reads,ref+'.json')):null,
    async commit(change,allowed=current){await writeFile(dir,'pending.json',change,()=>current()&&allowed());await finish(change);},
    names};
}
module.exports={repository,updateList,pagesOf,ownersOf,emptyList,emptyState,textOK,REF,fail};
