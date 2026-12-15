'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const {randomUUID} = require('node:crypto');
const C = require('./solio-design-common.cjs');
const {compareNotice} = require('./solio-notice-compare.cjs');
const {createSource, date, detail, validId} = require('./solio-notice-source.cjs');

const bad = code => ({ok:false,code});
const keys = (obj, fields) => C.plainObject(obj) && Object.keys(obj).length===fields.length &&
  fields.every(k=>Object.hasOwn(obj,k));
const ops = {list:[], recommend:[], open:['sourceId'], put:['revision','item'], remove:['revision','id']};
const fields = ['id','title','text','deadline','remind','sourceId','checked'];
const count = n => Number.isSafeInteger(n) && n >= 0;
const uuid = v => typeof v==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const day = value => value==='' || date(value);
const toPlan = canon => ({industry:canon.identity.industry,products:canon.essence.products});
const MAX=30;

// 항목의 줄과 분류는 공고 원문에서만 나온다. 정본의 값은 대조 결과만 바꾼다.
function validItem(item, saved=false) {
  if (!keys(item,saved ? [...fields,'updatedAt','planVersion','notifiedOn'] : fields)) return false;
  const {id,title,text,deadline,remind,checked,sourceId}=item;
  if (saved && (!count(item.updatedAt)||!count(item.planVersion)||!day(item.notifiedOn))) return false;
  if ((saved||id!=='')&&!uuid(id) || typeof title!=='string'||!title.trim()||title.length>100||
      /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(title)||typeof text!=='string'||text.length>20000||
      !day(deadline)||typeof remind!=='boolean'||(remind&&!deadline)||sourceId!==''&&!validId(sourceId)||
      !Array.isArray(checked)||checked.length>302||new Set(checked).size!==checked.length) return false;
  const result=compareNotice({industry:'검사',products:''},text);
  if (!result.ok) return false;
  const allowed=new Set(result.preparation.map(({kind,line})=>kind+'@'+(line??0)));
  return Array.from(checked).every(key=>allowed.has(key));
}

function createNoticeBoard({authorized,same,root,dirOf,lockOf,readCanon,now,
  source=createSource({now}),openExternal,notify}) {
  const file=who=>path.join(dirOf(who),'notice-board.json');
  const locked=(who,fn)=>C.withFileLock(lockOf(who),fn,{rootBoundary:root});
  const write=(who,data)=>C.writeJson(file(who),data,root,{checkpoint:()=>same(who)});
  async function read(who) {
    const target=file(who);
    await C.assertNotSymlink(target,{checkParentsUpTo:root});
    const stat=await fs.lstat(target).catch(e=>{if(e.code!=='ENOENT') throw e;});
    if (!stat) return {schema:1,revision:0,items:[]};
    if (!stat.isFile()||stat.nlink!==1||stat.size>5000000) throw C.fail('CORRUPT');
    let data;
    try { data=await C.readJsonSafe(target,null,{strict:true,checkParentsUpTo:root}); }
    catch(e){ if(e instanceof SyntaxError)throw C.fail('CORRUPT'); throw e; }
    if (!keys(data,['schema','revision','items'])||data.schema!==1||!count(data.revision)||
        !Array.isArray(data.items)||data.items.length>MAX||!data.items.every(x=>validItem(x,true))||
        new Set(data.items.map(x=>x.id)).size!==data.items.length) throw C.fail('CORRUPT');
    return data;
  }
  const list=({revision,items})=>({ok:true,revision,today:C.kstDay(now()),items:items.map(({notifiedOn,...item})=>item)});
  // 같은 날 여러 공고가 임박해도 일반 알림 한 번으로 묶는다. 읽음 표시는 사용자 편집 버전과 분리한다.
  const failedWrites = new Map();
  async function due(who, data) {
    if (typeof notify!=='function'||!same(who)) return;
    const time=now(), today=C.kstDay(time), end=C.kstDay(time+3*86400000);
    const pending=data.items.filter(x=>x.remind && x.deadline>=today && x.deadline<=end && x.notifiedOn!==today);
    if (!pending.length) return;
    // 디스크가 가득 차도 이 프로세스에서는 같은 알림을 띄우지 않고 기록만 재시도한다.
    const key=x=>who.subjectHash+'/'+x.id+'/'+x.deadline;
    for (const [k,day] of failedWrites) if(day!==today) failedWrites.delete(k);
    if (pending.some(x=>!failedWrites.has(key(x)))) {
      try { if (notify()!==true) return; } catch {return;}
    }
    for (const x of pending) {
      x.notifiedOn=today;
      failedWrites.set(key(x),today);
    }
    await write(who,data);
    for (const x of pending) failedWrites.delete(key(x));
  }
  function checkNoticeDeadlines() {
    return authorized(async who=>{
      await C.assertNotSymlink(file(who),{checkParentsUpTo:root});
      try { await fs.lstat(file(who)); } catch(e){ if(e.code==='ENOENT') return {ok:true};throw e; }
      return locked(who,async()=>{
        if(!same(who)) return bad('AUTH_CHANGED');
        await due(who,await read(who));
        return {ok:true};
      });
    });
  }
  async function change(who,input) {
    const data=await read(who);
    if (input.op==='list') return list(data);
    if (!count(input.revision)) return bad('VALUE');
    if (data.revision!==input.revision) return bad('BOARD_CONFLICT');
    if (!count(data.revision+1)) return bad('CAPACITY');
    let savedId;
    if (input.op==='remove') {
      const i=data.items.findIndex(x=>x.id===input.id);
      if (i<0) return bad('VALUE');
      data.items.splice(i,1);
    } else {
      const item=input.item;
      if (!validItem(item)) return bad('VALUE');
      C.assertNoSecret(item);
      const old=data.items.find(x=>x.id===item.id);
      if (item.id && (!old||item.text!==old.text||item.sourceId!==old.sourceId)) return bad('VALUE');
      if (!old && data.items.length>=MAX) return bad('CAPACITY');
      savedId=old?.id||randomUUID();
      data.items=data.items.filter(x=>x!==old);
      data.items.unshift({...item,id:savedId,title:item.title.trim(),planVersion:input.expectedVersion,
        updatedAt:now(),notifiedOn:old?.deadline===item.deadline ? old.notifiedOn : ''});
    }
    data.revision++;
    await write(who,data);
    if(input.op==='put') await due(who,data).catch(()=>{ /* 저장은 이미 완료. 다음 점검에서 알림 재시도 */ });
    return {...list(data),...(savedId?{savedId}:{})};
  }
  async function noticeBoard(input) {
    if (!C.plainObject(input)||typeof input.op!=='string'||!Object.hasOwn(ops,input.op)||
        !keys(input,['sessionStamp','expectedVersion','op',...ops[input.op]])||!count(input.expectedVersion)) return bad('VALUE');
    const {sessionStamp,expectedVersion,op}=input;
    return authorized(async who=>{
      async function work() {
        if (!same(who)) return bad('AUTH_CHANGED');
        const saved=await readCanon(who);
        if (saved.version!==expectedVersion) return bad('VERSION_CONFLICT');
        if (!same(who)) return bad('AUTH_CHANGED');
        if (op==='open') {
          const url=detail(input.sourceId);
          if (!url) return bad('VALUE');
          if (!openExternal) return bad('NOT_AVAILABLE');
          try { await openExternal(url); return {ok:true}; } catch {return bad('NOT_AVAILABLE');}
        }
        if (op==='recommend'||op==='put') {
          const plan=toPlan(saved);
          const compared=compareNotice(plan,op==='put'?input.item?.text:'공고');
          if (!compared.ok) return compared;
          if (op==='recommend') {
            const result=await source(plan);
            if (!same(who)) return bad('AUTH_CHANGED');
            if ((await readCanon(who)).version!==expectedVersion) return bad('VERSION_CONFLICT');
            return result;
          }
        }
        return change(who,input);
      }
      const result=['put','remove'].includes(op) ? await locked(who,work) : await work();
      return result.ok ? {...result,expectedVersion,sessionStamp} : result;
    },{sessionStamp,requireStamp:true});
  }
  return {noticeBoard,checkNoticeDeadlines};
}
module.exports={createNoticeBoard};
