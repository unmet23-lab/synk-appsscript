'use strict';
const path = require('node:path');
const {randomInt, randomUUID, createHash} = require('node:crypto');
const {fs, check} = require('./write-guard.cjs');
const {shape, problem} = require('./estimate-chat-rules.cjs');
const flavors = Object.freeze('딸기 딸기생크림 딸기초코 초코 초콜릿 초코생크림 생크림 바닐라 블루베리 당근 레드벨벳 녹차 말차 치즈 고구마 망고 오레오 티라미수 우유크림 얼그레이 기타'.split(' '));
const sizes = Object.freeze(['1호','2호','3호','4호','5호','6호','미니','도시락']);
const fields = ['day','time','flavor','size','count','minutes','lettering'];
const math=require('./estimate-shop-math.cjs');
const commands = {
  cancel:['id'], resume:['id'], rate:['rate'], dropRate:['flavor','size'], calc:['flavor','size','count','letters','extras'],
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
  const keys=['op','revision',...commands[x.op]];
  if(['add','edit','resume'].includes(x.op)||x.op==='done'&&x.done===false){
    if(Object.hasOwn(x,'overlap')){
      keys.push('overlap');
      requireTrue(Array.isArray(x.overlap)&&x.overlap.length<=2000);
    }
  }
  requireTrue(shape(x,keys) && (x.revision==='0' || keyOK(x.revision)));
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
  if(x.op==='rate')math.validateRate(x.rate,flavors,sizes);
  if(['dropRate','calc'].includes(x.op))requireTrue(flavors.includes(x.flavor)&&sizes.includes(x.size),'RATE');
}

const blank=()=>({version:2,next:1,orders:[],samples:[],catalog:[],cancelled:[],changes:[]});
const empty=data=>['orders','samples','catalog','cancelled','changes'].every(k=>!data[k].length);
const stamp=now=>localDay(now)+' '+pad(now.getHours())+':'+pad(now.getMinutes());
const stampOK=s=>typeof s==='string'&&s.length===16&&dayOK(s.slice(0,10))&&/^ (?:[01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10));
const asSpec=o=>Object.fromEntries(fields.map(k=>[k,o[k]]));
const sameMenu=(a,b)=>a.flavor===b.flavor && a.size===b.size;
const initSQL="CREATE TABLE shop(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL, body TEXT NOT NULL) STRICT; CREATE TABLE issued(hash TEXT PRIMARY KEY) STRICT;";
function initialize(db){
  db.exec(initSQL);
  db.prepare('INSERT INTO shop VALUES(1,?,?)').run('0',JSON.stringify(blank()));
}

// V1 only knew three keys. Its strict reader rejects V2 rather than trimming it.
function verify(data,portable=false) {
  const must=ok=>requireTrue(ok,portable?'BACKUP_OPEN':'STORE');
  const list=(a,n)=>Array.isArray(a)&&a.length<=n;
  must(shape(data,Object.keys(blank()))&&data.version===2&&integer(data.next,Number.MAX_SAFE_INTEGER));
  must(list(data.orders,2000)&&list(data.cancelled,2000)&&data.orders.length+data.cancelled.length<=2000);
  must(list(data.samples,2000)&&list(data.changes,1000)&&list(data.catalog,flavors.length*sizes.length));
  const numbers=new Set(),ids=new Set(),rates=new Set();
  const remember=(set,x)=>{must(!set.has(x));set.add(x);};
  for(const rows of [data.orders,data.cancelled]){
    for(const o of rows){
      must(shape(o,[...fields,'number','id','done','code','consented']) && detailsOK(o) &&
        integer(o.number,data.next-1) && keyOK(o.id) && typeof o.done==='boolean');
      if(rows===data.cancelled)must(!o.done);
      if(o.code===null)must(o.consented===null);
      else must(!portable && rows===data.orders && codeOK(o.code) && dayOK(o.consented));
      remember(numbers,o.number); remember(ids,o.id);
    }
  }
  for(const s of data.samples){
    must(shape(s,['id','day','before','after']) && keyOK(s.id) && dayOK(s.day) &&
        integer(s.before,86400)&&integer(s.after,86400));
    remember(ids,s.id);
  }
  for(const rate of data.catalog){
    try{math.validateRate(rate,flavors,sizes);}catch{must(false);}
    remember(rates,rate.flavor+'-'+rate.size);
  }
  const last=new Map();
  for(const e of data.changes){
    must(shape(e,['number','at','kind','before','after'])&&numbers.has(e.number)&&stampOK(e.at));
    must(['add','edit','done','undo','cancel','resume'].includes(e.kind));
    must(e.kind==='add'?e.before===null:shape(e.before,fields)&&detailsOK(e.before));
    must(shape(e.after,fields)&&detailsOK(e.after));
    const prev=last.get(e.number);
    if(prev)must(e.before!==null&&fields.every(k=>prev.after[k]===e.before[k]));
    if(!['edit','add'].includes(e.kind))must(fields.every(k=>e.before[k]===e.after[k]));
    last.set(e.number,e);
  }
  for(const rows of [data.orders,data.cancelled])for(const o of rows){
    const e=last.get(o.number);
    if(e)must(fields.every(k=>o[k]===e.after[k])&&o.done===(e.kind==='done')&&(rows===data.cancelled)===(e.kind==='cancel'));
  }
  return data;
}
function read(db) {
  const row=db.prepare('SELECT * FROM shop WHERE id=1').get();
  requireTrue(row&&(row.revision==='0'||keyOK(row.revision))&&row.body.length<8000000,'STORE');
  let data=JSON.parse(row.body);
  if(shape(data,['next','orders','samples']))data={...blank(),...data};
  return {data:verify(data),revision:row.revision};
}
function modify(db,state,x,at) {
  const {orders,cancelled,samples,catalog}=state;
  const today=at.slice(0,10);
  const index=list=>{const i=list.findIndex(o=>o.id===x.id);requireTrue(i>=0,'NOT_FOUND');return i;};
  function ack(spec){
    const clashes=math.conflicts(orders,spec,x.id);
    const got=x.overlap||[];
    requireTrue((clashes.length>0||!Object.hasOwn(x,'overlap'))&&got.length===clashes.length&&clashes.every((n,i)=>n===got[i]),'OVERLAP');
  }
  function log(o,before,kind=x.op){
    state.changes.push({number:o.number,at,kind,before,after:asSpec(o)});
    if(state.changes.length>1000)state.changes.shift();
  }
  if(['edit','done','cancel'].includes(x.op)&&cancelled.some(o=>o.id===x.id))throw problem('CANCELLED');
  switch(x.op){
    case 'add': {
      requireTrue(orders.length+cancelled.length<2000&&state.next<Number.MAX_SAFE_INTEGER,'FULL');
      if(x.link==='existing')requireTrue(orders.some(o=>o.done&&o.code===x.code),'NOT_FOUND');
      ack(x.spec);
      const code=x.link==='new'?newCode(db):x.link==='existing'?x.code:null;
      const row={...x.spec,id:randomUUID(),number:state.next++,done:false,code,consented:code?today:null};
      orders.push(row); log(row,null);break;
    }
    case 'edit': {
      const current=orders[index(orders)];
      requireTrue(!current.done);
      ack(x.spec);
      const before=asSpec(current);
      if(fields.every(k=>before[k]===x.spec[k]))break;
      Object.assign(current,x.spec);
      log(current,before);break;
    }
    case 'done': {
      const o=orders[index(orders)];
      if(o.done===x.done)break;
      if(!x.done)ack(o);
      o.done=x.done;
      log(o,asSpec(o),x.done?'done':'undo');break;
    }
    case 'cancel': {
      const i=index(orders),o=orders[i];
      requireTrue(!o.done);
      orders.splice(i,1);
      o.code=o.consented=null;
      cancelled.push(o);log(o,asSpec(o));break;
    }
    case 'resume': {
      const i=index(cancelled),o=cancelled[i];
      ack(o);cancelled.splice(i,1);
      orders.push(o);log(o,asSpec(o));break;
    }
    case 'delete': {
      const list=orders.some(o=>o.id===x.id)?orders:cancelled;
      const [row]=list.splice(index(list),1);
      state.changes=state.changes.filter(e=>e.number!==row.number);break;
    }
    case 'forget': {
      const all=orders.filter(o=>o.code===x.code);
      requireTrue(all.length>0,'NOT_FOUND');
      for(const row of all)row.code=row.consented=null;
      break;
    }
    case 'sample':
      requireTrue(samples.length<2000,'FULL');
      samples.push({id:randomUUID(),day:today,before:x.before,after:x.after});break;
    case 'removeSample': samples.splice(index(samples),1);break;
    case 'rate': {
      const i=catalog.findIndex(r=>sameMenu(r,x.rate));
      if(i===-1)catalog.push(x.rate);else catalog[i]=x.rate;
      break;
    }
    case 'dropRate': {
      const i=catalog.findIndex(r=>sameMenu(r,x));
      requireTrue(i!==-1,'NO_PRICE');catalog.splice(i,1);break;
    }
    default:throw problem('VALUE');
  }
}

function report({data,revision},at){
  const today=at.slice(0,10);
  const byMonth=new Map();
  function totals(day){
    const month=day.slice(0,7);
    if(!byMonth.has(month))byMonth.set(month,{month,orders:0,done:0,pairs:0,before:0,after:0,saved:0});
    return byMonth.get(month);
  }
  totals(today);
  function dated(o){
    return {...o,...math.startOf(o),old:o.done && Date.parse(today)-Date.parse(o.day)>90*86400000};
  }
  const orders=data.orders.map(o=>{
    const m=totals(o.day);m.orders++;if(o.done)m.done++;
    return dated(o);
  }).sort((a,b)=>a.startDay.localeCompare(b.startDay)||a.startTime.localeCompare(b.startTime)||
    a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||a.number-b.number);
  for(const s of data.samples){
    const m=totals(s.day);m.pairs++;m.before+=s.before;m.after+=s.after;m.saved+=s.before-s.after;
  }
  return {revision,today,now:at.slice(11),flavors,sizes,orders,samples:data.samples.slice().reverse(),
    months:[...byMonth.values()].sort((a,b)=>b.month.localeCompare(a.month)),
    changes:data.changes.slice().reverse(),cancelled:data.cancelled.map(dated).reverse(),catalog:data.catalog,
    options:math.options,ingredients:math.ingredients,units:math.units,materials:math.materials(orders,data.catalog),
    empty:empty(data),estimate:null,recovery:null};
}

// Keep the write and both ownership checks synchronous. No dialog or crypto
// work runs with a SQLite transaction open.
function access(dir,valid,write,fn){
  const current=()=>requireTrue(valid(),'AUTH_CHANGED');
  current();
  const file=path.join(dir,'shop-book.sqlite');
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat)requireTrue(stat.isFile(),'STORE');
  const pending=fs.existsSync(file+'-journal');
  const fresh=(!stat||stat.size===0)&&!pending;
  if(fresh&&!write){
    const view=fn({revision:'0',data:blank()});
    current();return view;
  }
  if(write)fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(write||pending)check(file);
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(file,{readOnly:!write&&!pending,timeout:1100});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON');
    if(write)db.exec('PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE');
    if(fresh)initialize(db);
    const value=fn(read(db),db);
    current();
    if(write){check(file);db.exec('COMMIT');}
    return value;
  }finally{db.close();}
}
function persist(db,state){
  const body=JSON.stringify(verify(state.data));
  requireTrue(body.length<8000000,'FULL');
  const result=db.prepare('UPDATE shop SET body=?,revision=? WHERE id=1 AND revision=?')
    .run(body,randomUUID(),state.revision);
  requireTrue(result.changes===1,'STALE');
  return read(db);
}
function shopBook(dir,x,valid,now=new Date()){
  validate(x);
  const at=stamp(now);
  requireTrue(stampOK(at),'STORE');
  const write=!['read','calc'].includes(x.op);
  return access(dir,valid,write,(state,db)=>{
    if(x.op!=='read')requireTrue(state.revision===x.revision,'STALE');
    if(write){
      modify(db,state.data,x,at);
      state=persist(db,state);
    }
    const view=report(state,at);
    if(x.op==='calc'){
      const {flavor,size,count,letters,extras}=x;
      view.estimate=math.quote(view.catalog,{flavor,size,count,letters,extras});
    }
    return view;
  });
}

// These entry points are private to main. A renderer cannot send a backup
// payload or choose a file path via the shopBook action.
function exportCopy(dir,revision,valid){
  return access(dir,valid,false,state=>{
    requireTrue(state.revision===revision,'STALE');
    const data=state.data;
    const orders=data.orders.map(o=>({...o,code:null,consented:null}));
    return {at:stamp(new Date()),data:verify({...data,orders},true)};
  });
}
function reviewCopy(payload){
  requireTrue(shape(payload,['at','data'])&&stampOK(payload.at),'BACKUP_OPEN');
  const d=verify(payload.data,true);
  return {at:payload.at,orders:d.orders.length,cancelled:d.cancelled.length,samples:d.samples.length,
    rates:d.catalog.length,changes:d.changes.length};
}
function importCopy(dir,revision,payload,valid){
  return access(dir,valid,true,(state,db)=>{
    requireTrue(state.revision===revision,'STALE');
    requireTrue(empty(state.data),'NOT_EMPTY');
    reviewCopy(payload);
    const next=Math.max(state.data.next,payload.data.next);
    state.data={...payload.data,next};
    return report(persist(db,state),stamp(new Date()));
  });
}
module.exports={shopBook,exportCopy,reviewCopy,importCopy,keyOK};
