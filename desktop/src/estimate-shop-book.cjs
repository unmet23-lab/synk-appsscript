'use strict';
const path = require('node:path');
const {randomInt, randomUUID, createHash} = require('node:crypto');
const {fs, check} = require('./write-guard.cjs');
const {shape, problem} = require('./estimate-chat-rules.cjs');
const flavors = Object.freeze('딸기 딸기생크림 딸기초코 초코 초콜릿 초코생크림 생크림 바닐라 블루베리 당근 레드벨벳 녹차 말차 치즈 고구마 망고 오레오 티라미수 우유크림 얼그레이 기타'.split(' '));
const sizes = Object.freeze(['1호','2호','3호','4호','5호','6호','미니','도시락']);
const fields = ['day','time','flavor','size','count','minutes','lettering'];
const commands = {
  read: [], add: ['spec','link','code','consent'], edit: ['id','spec'], done: ['id','done'],
  delete: ['id'], forget: ['code'], sample: ['before','after'], removeSample: ['id']
};
const matches = (s,re) => typeof s === 'string' && re.test(s);
const integer = (x,max) => Number.isSafeInteger(x) && x >= 1 && x <= max;
const keyOK = s => matches(s,/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
const dayOK = d => matches(d,/^20\d\d-\d\d-\d\d$/) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const pad = n => String(n).padStart(2,'0');
const localDay = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const detailsOK = s => dayOK(s.day) && matches(s.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/) &&
  flavors.includes(s.flavor) && sizes.includes(s.size) && integer(s.count,999) &&
  integer(s.minutes,1440) && typeof s.lettering === 'boolean';
const requireTrue = (ok,code='VALUE') => { if (!ok) throw problem(code); };

// A check character catches single symbol errors. Never accept a user-chosen identifier.
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const digest = text => createHash('sha256').update(text).digest('hex');
const checkChar = s => alphabet[[...s].reduce((n,c)=>n+alphabet.indexOf(c),0)%alphabet.length];
const codeOK = s => typeof s === 'string' && s.length === 12 && [...s].every(c=>alphabet.includes(c)) && s[11] === checkChar(s.slice(0,11));
function newCode(db) {
  for(let n=0;n<8;n++){
    const s=Array.from({length:11},()=>alphabet[randomInt(alphabet.length)]).join('');
    const code=s+checkChar(s);
    if(db.prepare('INSERT OR IGNORE INTO issued VALUES (?)').run(digest(code)).changes) return code;
  }
  throw problem('STORE');
}
function validate(x) {
  requireTrue(typeof x?.op==='string' && Object.hasOwn(commands,x.op));
  if(x.op==='read')return requireTrue(shape(x,['op']));
  requireTrue(shape(x,['op','revision',...commands[x.op]]) && (x.revision==='0' || keyOK(x.revision)));
  if(Object.hasOwn(x,'id'))requireTrue(keyOK(x.id));
  if(Object.hasOwn(x,'spec'))requireTrue(shape(x.spec,fields) && detailsOK(x.spec));
  if(x.op==='add'){
    requireTrue(['none','new','existing'].includes(x.link));
    requireTrue(typeof x.consent==='boolean' && (x.link!=='none'||!x.consent));
    requireTrue(x.link==='none'||x.consent,'CONSENT');
    requireTrue(x.link==='existing' ? codeOK(x.code) : x.code==='');
  }
  if(x.op==='forget')requireTrue(codeOK(x.code));
  if(x.op==='sample')requireTrue(integer(x.before,86400)&&integer(x.after,86400));
  if(x.op==='done')requireTrue(typeof x.done==='boolean');
}
function initialize(db){
  db.exec(`
    CREATE TABLE shop(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL, body TEXT NOT NULL) STRICT;
    CREATE TABLE issued(hash TEXT PRIMARY KEY) STRICT;
    INSERT INTO shop VALUES(1,'0','{"next":1,"orders":[],"samples":[]}');
  `);
}
function read(db) {
  const row=db.prepare('SELECT * FROM shop WHERE id=1').get();
  requireTrue(row && (row.revision==='0'||keyOK(row.revision)) && row.body.length < 3000000,'STORE');
  const data=JSON.parse(row.body);
  const listOK=arr=>Array.isArray(arr)&&arr.length<=2000;
  requireTrue(shape(data,['next','orders','samples']) && integer(data.next,Number.MAX_SAFE_INTEGER) &&
    listOK(data.orders) && listOK(data.samples),'STORE');
  const numbers=new Set(),ids=new Set();
  const remember=(set,x)=>{requireTrue(!set.has(x),'STORE');set.add(x);};
  for(const o of data.orders){
    requireTrue(shape(o,[...fields,'number','id','done','code','consented']) && detailsOK(o) &&
      integer(o.number,data.next-1) && keyOK(o.id) && typeof o.done==='boolean' &&
      (o.code===null ? o.consented===null : codeOK(o.code) && dayOK(o.consented)), 'STORE');
    remember(numbers,o.number); remember(ids,o.id);
  }
  for(const s of data.samples){
    requireTrue(shape(s,['id','day','before','after']) && keyOK(s.id) && dayOK(s.day) &&
      integer(s.before,86400)&&integer(s.after,86400),'STORE');
    remember(ids,s.id);
  }
  return {data, revision:row.revision};
}
function modify(db,state,x,today) {
  const {orders,samples}=state;
  const index=list=>{const i=list.findIndex(o=>o.id===x.id);requireTrue(i>=0,'NOT_FOUND');return i;};
  switch(x.op){
    case 'add': {
      requireTrue(orders.length<2000,'FULL');
      // Only finished work can be checked as a reference before linking another order.
      if(x.link==='existing') requireTrue(orders.some(o=>o.done&&o.code===x.code),'NOT_FOUND');
      const code=x.link==='new'?newCode(db):x.link==='existing'?x.code:null;
      orders.push({...x.spec,id:randomUUID(),number:state.next++,done:false,code,consented:code?today:null});
      break;
    }
    case 'edit': {
      const current=orders[index(orders)];
      requireTrue(!current.done);
      Object.assign(current,x.spec);
      break;
    }
    case 'done': orders[index(orders)].done=x.done; break;
    case 'delete': orders.splice(index(orders),1); break;
    case 'forget': {
      const all=orders.filter(o=>o.code===x.code);
      requireTrue(all.length>0,'NOT_FOUND');
      for(const row of all)row.code=row.consented=null;
      break;
    }
    case 'sample':
      requireTrue(samples.length<2000,'FULL');
      samples.push({id:randomUUID(),day:today,before:x.before,after:x.after});
      break;
    case 'removeSample': samples.splice(index(samples),1);break;
    default:throw problem('VALUE');
  }
}
function report({data,revision},today){
  const byMonth=new Map();
  function totals(day){
    const month=day.slice(0,7);
    if(!byMonth.has(month))byMonth.set(month,{month,orders:0,done:0,pairs:0,before:0,after:0,saved:0});
    return byMonth.get(month);
  }
  totals(today);
  const orders=data.orders.map(o=>{
    const m=totals(o.day);m.orders++;if(o.done)m.done++;
    // Treat local shop hours as calendar minutes, independent of the runtime timezone.
    const t=Date.parse(o.day+'T'+o.time+':00Z')-o.minutes*60000;
    const start=new Date(t).toISOString();
    return {...o,startDay:start.slice(0,10),startTime:start.slice(11,16),
      old:o.done && Date.parse(today)-Date.parse(o.day)>90*86400000};
  }).sort((a,b)=>a.startDay.localeCompare(b.startDay)||a.startTime.localeCompare(b.startTime)||
    a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||a.number-b.number);
  for(const s of data.samples){
    const m=totals(s.day);m.pairs++;m.before+=s.before;m.after+=s.after;m.saved+=s.before-s.after;
  }
  return {revision,today,flavors,sizes,orders,samples:data.samples.slice().reverse(),
          months:[...byMonth.values()].sort((a,b)=>b.month.localeCompare(a.month))};
}
// Called synchronously only inside the checked estimate IPC handler. No customer free text crosses this boundary.
function shopBook(dir,x,valid,now=new Date()){
  const current=()=>requireTrue(valid(),'AUTH_CHANGED');
  current();validate(x);
  const file=path.join(dir,'shop-book.sqlite');
  const today=localDay(now);
  requireTrue(dayOK(today),'STORE');
  const write=x.op!=='read';
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat)requireTrue(stat.isFile(),'STORE');
  const pending=fs.existsSync(file+'-journal');
  // A rollback on the very first write can leave a zero-length file. Never
  // reset a nonempty database or bypass SQLite's interrupted-write recovery.
  const fresh=(!stat||stat.size===0)&&!pending;
  if(fresh){
    if(!write)return report({data:{orders:[],samples:[]},revision:'0'},today);
    requireTrue(x.revision==='0','STALE');
    requireTrue(['sample','add'].includes(x.op)&&x.link!=='existing','NOT_FOUND');
  }
  if(write)fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(write||pending)check(file);
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:!write&&!pending,timeout:1100});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON');
    if(write)db.exec('PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE');
    if(fresh)initialize(db);
    let state=read(db);
    if(write){
      requireTrue(state.revision===x.revision,'STALE');
      modify(db,state.data,x,today);
      const revision=randomUUID();
      const result=db.prepare('UPDATE shop SET body=?,revision=? WHERE id=1 AND revision=?')
        .run(JSON.stringify(state.data),revision,x.revision);
      requireTrue(result.changes===1,'STALE');
      state=read(db);
    }
    const view=report(state,today);
    current();
    if(write){check(file);db.exec('COMMIT');}
    return view;
  }finally{db.close();}
}
module.exports={shopBook};
