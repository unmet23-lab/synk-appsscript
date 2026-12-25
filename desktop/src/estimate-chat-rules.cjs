'use strict';

// No mailbox, customer words, OCR data or drafts belong in this store.
// Only the signed-in owner's two numbers and one rollback point are retained.
const path = require('node:path');
const {fs,check} = require('./write-guard.cjs');
const {createHash,randomUUID} = require('node:crypto');
const empty = () => ({leadHours:null,freeLetters:null});
const hasRule = r => r.leadHours !== null || r.freeLetters !== null;
function problem(code) { return Object.assign(new Error(code),{code}); }
function shape(v,keys) {
  return !!v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).length===keys.length &&
    keys.every(key=>Object.hasOwn(v,key));
}
function limits({leadHours,freeLetters}) {
  if(!(leadHours===null || Number.isInteger(leadHours)&&leadHours>=1&&leadHours<=720) ||
     !(freeLetters===null || Number.isInteger(freeLetters)&&freeLetters>=0&&freeLetters<=50))throw problem('LIMITS');
  return {leadHours,freeLetters};
}
function ruleStore(root,owner) {
  if(typeof owner!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(owner))throw problem('AUTH_CHANGED');
  const dir=path.join(root,createHash('sha256').update(owner).digest('hex'));
  const file=path.join(dir,'order-rules.sqlite');
  const initial=()=>({revision:'0',...empty(),canUndo:false});
  const view=r=>r?{revision:r.revision,...limits(r),canUndo:r.previous>0}:initial();
  function read(db) {
    return db.prepare('SELECT * FROM studio WHERE id=1').get();
  }
  function snapshot(){
    // An interrupted first open can leave an empty file. If a journal
    // survived a crash SQLite needs write permission to roll it back.
    const pending=fs.existsSync(file+'-journal');
    if(!pending&&(!fs.existsSync(file)||fs.statSync(file).size===0))return initial();
    if(pending)check(file);
    const {DatabaseSync}=require('node:sqlite');
    const db=new DatabaseSync(file,{readOnly:!pending});
    try{return view(read(db));}finally{db.close();}
  }
  // seen: what the owner was looking at. The lead time can also be edited with the shop's opening hours, so it may differ from
  // the row here. Undo always returns to what was seen, and saving it unchanged adds no undo point.
  // seen.blank: the opening hours had no lead time yet and this save fills it in. Kept as previous=2, because null here also stands
  // for an explicit zero. An older build reads 2 as "nothing to undo".
  // also: writes the same value in a second place. It gets the new row while the transaction is still open and may return a promise.
  // Its second argument is true when an undo returns to such a blank.
  // The row is committed only after that place has it, so a failure there leaves nothing half changed. Without a promise this stays synchronous.
  function change(action,input,valid,seen=null,also=null) {
    const save=action==='chatSave';
    if(!['chatSave','chatUndo','chatClear'].includes(action)||
       !shape(input,save?['revision','leadHours','freeLetters']:['revision'])||typeof input.revision!=='string')throw problem('VALUE');
    const next=save?limits(input):null;
    if(save&&!hasRule(next))throw problem('LIMITS');
    if(!valid())throw problem('AUTH_CHANGED');
    const {DatabaseSync}=require('node:sqlite');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const db=new DatabaseSync(file);
    let waiting=false;
    try{
      db.exec('CREATE TABLE IF NOT EXISTS studio (id INTEGER PRIMARY KEY CHECK(id=1),revision TEXT NOT NULL,leadHours INTEGER,freeLetters INTEGER,previous INTEGER NOT NULL,oldLead INTEGER,oldLetters INTEGER) STRICT');
      // One immediate transaction: no await between checking ownership/version and commit.
      db.exec('BEGIN IMMEDIATE');
      const row=read(db),curr=view(row);
      if(curr.revision!==input.revision)throw problem('STALE');
      if(action==='chatUndo'&&!curr.canUndo)throw problem('UNDO');
      const equal=(a,b)=>a.leadHours===b.leadHours&&a.freeLetters===b.freeLetters;
      if(save&&equal(curr,next)&&equal(seen||curr,next))return curr;
      const value=save?next:action==='chatClear'?empty():limits({leadHours:row.oldLead,freeLetters:row.oldLetters});
      const keep=save&&!equal(seen||curr,next),prior=keep?seen||curr:empty();
      db.prepare('INSERT OR REPLACE INTO studio VALUES(1,?,?,?,?,?,?)')
        .run(randomUUID(),value.leadHours,value.freeLetters,keep?seen?.blank?2:1:0,prior.leadHours,prior.freeLetters);
      const result=view(read(db));
      if(!valid())throw problem('AUTH_CHANGED');
      check(file);
      const commit=()=>{db.exec('COMMIT');operations?.invalidate();return result;};
      const second=also?.(result,action==='chatUndo'&&row.previous===2);
      if(!second)return commit();
      // The second place checks the signed-in owner itself right before it writes. Once it has written, this row must follow.
      waiting=true;
      return second.then(commit).finally(()=>db.close());
    }finally{
      // Closing also rolls back a rejected or no-op transaction.
      if(!waiting)db.close();
    }
  }
  let operations;
  return {snapshot,change,book:(input,valid,ui)=>{
    operations ||= require('./estimate-shop-transfer.cjs').session(dir,owner);
    return operations(input,valid,ui);
  }};
}

// A suggestion is never written. Only owner-entered material can reach this parser.
// Return no inference for ranges, exceptions, partial negatives and conflicting values.
function suggest(text){
  const s=text.normalize('NFKC').replace(/\s+/g,' ').trim()
    .replace(/^당일\s*(?:주문|예약)은?\s*(?:받지\s*않고|불가(?:하며|하고|입니다)?)[,.\s]*/,'');
  if(/\d\s*월\s*\d|\d\s*[,./]\s*\d|\d\s*(?:일|시간)?\s*(?:또는|혹은|이나)\s*\d/.test(s))throw problem('AMBIGUOUS');
  if(/(?:부터는|이상|이하|미만|초과|단[,\s]|제외|예외|주말|평일|대신|않|아니|불가|말고|취소|삭제|변경|말아|[~～?]|(?:\d|하루|이틀|사흘)\s*(?:자|시간|일)?\s*[-–—/]|(?:\d|\.)\.\d|-\s*\d)/.test(s))throw problem('AMBIGUOUS');
  const hours=new Set(), letters=new Set();
  const days={하루:1,이틀:2,사흘:3,나흘:4};
  for(const m of s.matchAll(/(?<![\d.])(?:(\d{1,3})\s*(시간|일)|(하루|이틀|사흘|나흘))\s*전(?:에|부터|까지)?/g)){
    if(!/최소|예약|주문|준비|접수/.test(s)||/배송|입금|송금|환불|픽업\s*취소/.test(s))throw problem('AMBIGUOUS');
    if(m[3])hours.add(days[m[3]]*24);
    else hours.add(Number(m[1])*(m[2]==='일'?24:1));
  }
  for(const m of s.matchAll(/(?:최소\s*)?준비\s*시간\s*[:은는]?\s*(\d{1,3})\s*(시간|일)/g))
    hours.add(Number(m[1])*(m[2]==='일'?24:1));
  for(const m of s.matchAll(/(?:레터링|문구|글씨)(?:은|는|를|가)?\s*[:：]?\s*(\d{1,2})\s*(?:글)?자\s*까지(?:는)?\s*무료/g))
    letters.add(Number(m[1]));
  if(hours.size>1||letters.size>1)throw problem('AMBIGUOUS');
  const value=limits({leadHours:[...hours][0]??null,freeLetters:[...letters][0]??null});
  if(!hasRule(value))throw problem('SUGGEST');
  return value;
}
module.exports={ruleStore,limits,hasRule,shape,problem,suggest};
