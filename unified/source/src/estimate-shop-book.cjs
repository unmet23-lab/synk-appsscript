'use strict';
const path = require('node:path');
const {randomInt, randomUUID} = require('node:crypto');
const {fs, check} = require('./write-guard.cjs');
const {shape, problem} = require('./estimate-chat-rules.cjs');
const support = require('./estimate-shop-support.cjs');
const flavors = Object.freeze('딸기 딸기생크림 딸기초코 초코 초콜릿 초코생크림 생크림 바닐라 블루베리 당근 레드벨벳 녹차 말차 치즈 고구마 망고 오레오 티라미수 우유크림 얼그레이 기타'.split(' '));
const sizes = Object.freeze(['1호','2호','3호','4호','5호','6호','미니','도시락','중형','기본']);
const fields = ['day','time','flavor','size','count','minutes','lettering'];
const math=require('./estimate-shop-math.cjs');
const ledger=require('./estimate-shop-ledger.cjs');
const intake = require('./estimate-shop-intake.cjs');
const followup = require('./estimate-shop-followup.cjs');
const planning = require('./estimate-shop-planning.cjs');
const commands = {
  setHours:['hours'], saveLot:['lot'], removeLot:['id','confirmed'],
  trySlot:['day','time','count','minutes'], stockNeeds:['day'],
  confirmPreview:['id','seq','fields'],
  priceBatch:['rows','checked'], voice:['hello','end','ask'],
  billPlan:['id','seq','deposit','first','final'], billClear:['id'],
  returnPlan:['id','day','same','consent'], returnClear:['id'],
  starter:['industry','base','price'], recall:['code','consent','same'],
  remember:['code','consent','same','preferences','cautions'],
  label:['kind','name'], dropLabel:['kind','name'], sent:['id','estimate'], voidSent:['id','seq'],
  cost:['id','seq','cost'], cash:['id','received'],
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
const detailsOK = (s,names=flavors) => dayOK(s.day) && matches(s.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/) &&
  names.includes(s.flavor) && sizes.includes(s.size) && integer(s.count,999) &&
  integer(s.minutes,1440) && typeof s.lettering === 'boolean';
const requireTrue = (ok,code='VALUE') => { if (!ok) throw problem(code); };

// A check character catches single symbol errors. Never accept a user-chosen identifier.
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const checkChar = s => alphabet[[...s].reduce((n,c)=>n+alphabet.indexOf(c),0)%alphabet.length];
const codeOK = s => typeof s === 'string' && s.length === 12 && [...s].every(c=>alphabet.includes(c)) && s[11] === checkChar(s.slice(0,11));
const linked = (orders,code) => orders.some(o=>o.done && o.code===code);
function newCode(db) {
  for(let n=0;n<8;n++){
    const s=Array.from({length:11},()=>alphabet[randomInt(alphabet.length)]).join('');
    const code=s+checkChar(s);
    if(db.prepare('INSERT OR IGNORE INTO issued VALUES (?)').run(support.digest(code)).changes) return code;
  }
  throw problem('STORE');
}

function validate(x) {
  requireTrue(typeof x?.op==='string' && Object.hasOwn(commands,x.op));
  if(x.op==='read')return requireTrue(shape(x,['op']));
  const keys=['op','revision',...commands[x.op]];
  if(x.op==='delete'&&Object.hasOwn(x,'ack')){
    keys.push('ack');
    requireTrue(x.ack===true);
  }
  if(['add','edit','resume'].includes(x.op)||x.op==='done'&&x.done===false){
    if(Object.hasOwn(x,'overlap')){
      keys.push('overlap');
      requireTrue(Array.isArray(x.overlap)&&x.overlap.length<=2000);
    }
  }
  requireTrue(shape(x,keys) && (x.revision==='0' || keyOK(x.revision)));
  if(Object.hasOwn(x,'id'))requireTrue(keyOK(x.id));
  if(Object.hasOwn(x,'spec'))requireTrue(shape(x.spec,fields));
  if(x.op==='add'){
    requireTrue(['none','new','existing'].includes(x.link));
    requireTrue(typeof x.consent==='boolean' && (x.link!=='none'||!x.consent));
    requireTrue(x.link==='none'||x.consent,'CONSENT');
    requireTrue(x.link==='existing' ? codeOK(x.code) : x.code==='');
  }
  if(['forget','recall','remember'].includes(x.op))requireTrue(codeOK(x.code));
  if(x.op==='sample')requireTrue(integer(x.before,86400)&&integer(x.after,86400));
  if(x.op==='done')requireTrue(typeof x.done==='boolean');
}

// Do not accept free text as a product label. Changes persist in history and travel in backups.
const choices={
  menuFirst:'딸기 초코 망고 말차 우유 블루베리 산딸기 레몬 바나나 복숭아 오레오 홍차 얼그레이 인절미 흑임자 고구마 단호박 당근 연유 바닐라 밤 무화과 자몽 유자 쑥 시나몬 피스타치오 라즈베리 카라멜 커피 모카 쿠키 메론 키위 체리 두바이 제주 한라봉 애플 사과'.split(' '),
  menuLast:'케이크 생크림 크림치즈 갸또 타르트 치즈케이크 파운드 쉬폰 무스 롤케이크 컵케이크 떡케이크 설기 가나슈 시트 초코크림 버터크림 브라우니 쿠키 마들렌 마카롱 도시락'.split(' '),
  addonFirst:'생일 기념일 축하 숫자 영문 한글 하트 별 리본 곰돌이 캐릭터 꽃 생화 설탕 초코 딸기 과일 크림 미니 대형 보냉 선물 투명 개별 프리미엄 금박 은박'.split(' '),
  addonLast:'초 토퍼 장식 픽 카드 상자 리본 포장 가방 팩 케이스 받침 추가 스티커'.split(' ')
};
const rowsFor=(d,k)=>k==='menu'?d.menus:d.addons;
const defaultsFor=k=>k==='menu'?flavors:math.options;
const allowed=(kind,name)=>typeof name==='string'&&name.length<=24&&(
  choices[kind+'First'].some(first=>name.startsWith(first)&&choices[kind+'Last'].includes(name.slice(first.length)))||
  (support.starterLabel(kind,name)&&!defaultsFor(kind).includes(name)));
function supports(kind,name,onlyDefault=false) {
  if (kind==='size') return sizes.includes(name);
  return defaultsFor(kind).includes(name) || (!onlyDefault && allowed(kind,name));
}
function addLabel(data,kind,name,ifMissing=false){
  const rows=rowsFor(data,kind),exists=rows.includes(name)||defaultsFor(kind).includes(name);
  if(ifMissing&&exists)return;
  requireTrue(allowed(kind,name),'RATE');
  requireTrue(rows.length<(kind==='menu'?100:12),'FULL');
  requireTrue(!exists,'RATE');
  rows.push(name);
}
const extras=()=>({menus:[],addons:[],quotes:[],cash:[],costs:[]});
function context(data){
  const names=flavors.concat(data.menus);
  return {flavors:names, sizes, options:math.options.concat(data.addons), stampOK,
    detailsOK:s=>detailsOK(s,names)};
}
function validateMenu(x,ctx){
  if(x.spec)requireTrue(ctx.detailsOK(x.spec));
  if(x.op==='rate')math.validateRate(x.rate,ctx.flavors,sizes,ctx.options);
  if(['dropRate','calc'].includes(x.op))requireTrue(ctx.flavors.includes(x.flavor)&&sizes.includes(x.size),'RATE');
}

const legacy=()=>({version:2,next:1,orders:[],samples:[],catalog:[],cancelled:[],changes:[]});
const blank=()=>({...legacy(),...extras(),version:3});
const empty=data=>['orders','samples','catalog','cancelled','changes',...Object.keys(extras())].every(k=>!data[k].length);
const stamp=now=>localDay(now)+' '+pad(now.getHours())+':'+pad(now.getMinutes());
const stampOK=s=>typeof s==='string'&&s.length===16&&dayOK(s.slice(0,10))&&/^ (?:[01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10));
const asSpec=o=>Object.fromEntries(fields.map(k=>[k,o[k]]));
const sameMenu=(a,b)=>a.flavor===b.flavor && a.size===b.size;
const initSQL="CREATE TABLE shop(id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL, body TEXT NOT NULL) STRICT; CREATE TABLE issued(hash TEXT PRIMARY KEY) STRICT;";
function initialize(db){
  db.exec(initSQL);
  db.prepare('INSERT INTO shop VALUES(1,?,?)').run('0',JSON.stringify(blank()));
}

// Normalize old documents in memory only. A v2 reader rejects a v3 document without writing.
function verify(data,portable=false) {
  const must=ok=>requireTrue(ok,portable?'BACKUP_OPEN':'STORE');
  const list=(a,n)=>Array.isArray(a)&&a.length<=n;
  if(shape(data,Object.keys(legacy()))&&data.version===2){
    data={...data,...extras(),version:3};
  }
  must(shape(data,Object.keys(blank()))&&data.version===3&&integer(data.next,Number.MAX_SAFE_INTEGER));
  for(const k of ['menu','addon']){
    const labels=rowsFor(data,k),defaults=defaultsFor(k);
    must(list(labels,k==='menu'?100:12)&&new Set(labels).size===labels.length&&
      labels.every(n=>allowed(k,n)&&!defaults.includes(n)));
  }
  const ctx=context(data);
  must(list(data.orders,2000)&&list(data.cancelled,2000)&&data.orders.length+data.cancelled.length<=2000);
  must(list(data.samples,2000)&&list(data.changes,1000)&&list(data.catalog,ctx.flavors.length*sizes.length));
  const numbers=new Set(),ids=new Set(),rates=new Set();
  const remember=(set,x)=>{must(!set.has(x));set.add(x);};
  for(const rows of [data.orders,data.cancelled]){
    for(const o of rows){
      must(shape(o,[...fields,'number','id','done','code','consented']) && ctx.detailsOK(o) &&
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
    try{math.validateRate(rate,ctx.flavors,sizes,ctx.options);}catch{must(false);}
    remember(rates,rate.flavor+'-'+rate.size);
  }
  const last=new Map();
  for(const e of data.changes){
    must(shape(e,['number','at','kind','before','after'])&&numbers.has(e.number)&&stampOK(e.at));
    must(['add','edit','done','undo','cancel','resume'].includes(e.kind));
    must(e.kind==='add'?e.before===null:shape(e.before,fields)&&ctx.detailsOK(e.before));
    must(shape(e.after,fields)&&ctx.detailsOK(e.after));
    const prev=last.get(e.number);
    if(prev)must(e.before!==null&&fields.every(k=>prev.after[k]===e.before[k]));
    if(!['edit','add'].includes(e.kind))must(fields.every(k=>e.before[k]===e.after[k]));
    last.set(e.number,e);
  }
  for(const rows of [data.orders,data.cancelled])for(const o of rows){
    const e=last.get(o.number);
    if(e)must(fields.every(k=>o[k]===e.after[k])&&o.done===(e.kind==='done')&&(rows===data.cancelled)===(e.kind==='cancel'));
  }
  try{ledger.verify(data,ctx);}catch{must(false);}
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
    case 'setHours': case 'saveLot': case 'removeLot':
      planning.modify(db,x);break;
    case 'billPlan': case 'billClear': case 'voice': case 'returnPlan': case 'returnClear':
      followup.modify(db,state,x);break;
    case 'priceBatch': {
      requireTrue(x.checked===true && Array.isArray(x.rows) && x.rows.length>0 && x.rows.length<=100 &&
        Reflect.ownKeys(x.rows).length===x.rows.length+1);
      // Check the complete batch again under the owner's write transaction.
      const check=intake.preview({rows:x.rows,skipped:0},state,supports,checkPriceRow);
      requireTrue(!check.skipped && check.rows.length===x.rows.length,'RATE');
      for(const {flavor,size,base,extras} of check.rows){
        addLabel(state,'menu',flavor,true);
        for (const item of extras) addLabel(state,'addon',item.name,true);
        const rate={flavor,size,base,extras,free:0,per:0,recipe:[]};
        const updated=context(state);
        math.validateRate(rate,updated.flavors,sizes,updated.options);
        catalog.push(rate);
      }
      break;
    }
    case 'starter': {
      const rate=support.starterRate(x);
      requireTrue(!catalog.some(r=>sameMenu(r,rate)),'RATE');
      addLabel(state,'menu',rate.flavor,true);
      addLabel(state,'addon',rate.extras[0].name,true);
      const updated=context(state);
      math.validateRate(rate,updated.flavors,sizes,updated.options);
      catalog.push(rate);break;
    }
    case 'remember': support.remember(db,x);break;
    case 'sent':case 'voidSent':case 'cash':case 'cost':
      ledger.modify(state,x,at,context(state));break;
    case 'label':case 'dropLabel':{
      const {kind,name}=x;
      requireTrue(kind==='menu'||kind==='addon');
      if(x.op==='label'){
        addLabel(state,kind,name);
      }else{
        requireTrue(allowed(kind,name),'RATE');
        const rows=rowsFor(state,kind),menu=kind==='menu';
        const i=rows.indexOf(name);
        requireTrue(i>=0,'NOT_FOUND');
        const has=entry=>menu?entry.flavor===name:entry.extras.some(e=>e.name===name);
        requireTrue(!catalog.some(has)&&!state.quotes.some(q=>has(q.estimate)),'RATE');
        if(menu)requireTrue(!orders.some(has)&&!cancelled.some(has)&&
          !state.changes.some(e=>has(e.after)||(e.before&&has(e.before))),'RATE');
        rows.splice(i,1);
      }
      break;
    }
    case 'add': {
      requireTrue(orders.length+cancelled.length<2000&&state.next<Number.MAX_SAFE_INTEGER,'FULL');
      if(x.link==='existing')requireTrue(linked(orders,x.code),'NOT_FOUND');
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
      // Only another completed order can keep a note through a status change.
      // This also discards an orphan left by an older app before re-completion.
      if(o.code)support.pruneNotes(db,orders.filter(other=>other!==o));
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
      ledger.erase(state,row.number,x.ack);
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

function report({data,revision},at,db){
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
  const ctx=context(data);
  const view={...ledger.report(data),growth:followup.report(db,data),planning:planning.load(db),
    custom:{...choices,menus:data.menus,addons:data.addons},
    revision,today,now:at.slice(11),flavors:ctx.flavors,sizes,orders,samples:data.samples.slice().reverse(),
    months:[...byMonth.values()].sort((a,b)=>b.month.localeCompare(a.month)),
    changes:data.changes.slice().reverse(),cancelled:data.cancelled.map(dated).reverse(),catalog:data.catalog,
    options:ctx.options,ingredients:math.ingredients,units:math.units,materials:math.materials(orders,data.catalog),
    empty:empty(data),estimate:null,recovery:null};
  // 추천을 불러오거나 계산하지 못해도 장부 저장과 기존 응답은 유지한다.
  try{view.work=require('./estimate-shop-work.cjs').report(view);}
  catch{view.work=null;}
  return view;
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
    // Read the revision, completed orders and any requested note from one snapshot.
    db.exec(write?'PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE':'BEGIN');
    if(fresh&&!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='shop'").get())initialize(db);
    const value=fn(read(db),db);
    current();
    if(write)check(file);
    db.exec('COMMIT');
    return value;
  }finally{db.close();}
}
function persist(db,state,operation){
  const data=verify(state.data);
  followup.prune(db,data,operation);
  if(['cancel','delete','forget','restore'].includes(operation)||empty(data))support.pruneNotes(db,data.orders);
  // Keep a v2-only shop usable in older installations until a new feature is saved.
  const old=Object.keys(extras()).every(key=>!data[key].length);
  const disk=old?Object.fromEntries(Object.keys(legacy()).map(k=>[k,k==='version'?2:data[k]])):data;
  const body=JSON.stringify(disk);
  // Leave room for deletion, cancellation and the encrypted backup envelope.
  const reserve=['sent','cash','cost','label','sample','add','rate','starter','priceBatch','edit'].includes(operation)?65536:0;
  requireTrue(body.length<8000000-reserve&&Buffer.byteLength(body)<8*1024*1024-1024-reserve,'FULL');
  const result=db.prepare('UPDATE shop SET body=?,revision=? WHERE id=1 AND revision=?')
    .run(body,randomUUID(),state.revision);
  requireTrue(result.changes===1,'STALE');
  return read(db);
}
function shopBook(dir,x,valid,now=new Date()){
  validate(x);
  const at=stamp(now);
  requireTrue(stampOK(at),'STORE');
  const write=!['read','calc','recall','trySlot','stockNeeds','confirmPreview'].includes(x.op);
  return access(dir,valid,write,(state,db)=>{
    if(x.op!=='read')requireTrue(state.revision===x.revision,'STALE');
    if(x.op==='recall'||x.op==='remember'){
      requireTrue(x.consent===true&&x.same===true,'CONSENT');
      requireTrue(linked(state.data.orders,x.code),'NOT_FOUND');
    }
    validateMenu(x,context(state.data));
    if(write){
      modify(db,state.data,x,at);
      state=persist(db,state,x.op);
    }
    const view=report(state,at,db);
    if(x.op==='trySlot')view.slot=planning.slot(view,x);
    if(x.op==='stockNeeds')view.stockPlan=planning.stockPlan(view,x);
    if(x.op==='confirmPreview')view.confirmSheet=require('./estimate-shop-confirm.cjs').sheet(view,x);
    if(x.op==='recall')view.serviceNote=support.recall(db,x.code);
    if(x.op==='calc'){
      const {flavor,size,count,letters,extras}=x;
      view.estimate=math.quote(view.catalog,{flavor,size,count,letters,extras},view.options);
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
    const at=stamp(new Date());
    requireTrue(stampOK(at),'STORE');
    return {at,data:verify({...data,orders},true)};
  });
}
function reviewCopy(payload){
  requireTrue(shape(payload,['at','data'])&&stampOK(payload.at),'BACKUP_OPEN');
  const d=verify(payload.data,true);
  return {at:payload.at,orders:d.orders.length,cancelled:d.cancelled.length,samples:d.samples.length,
    rates:d.catalog.length,changes:d.changes.length,quotes:d.quotes.length,cash:d.cash.length,
    costs:d.costs.length,labels:d.menus.length+d.addons.length};
}
function importCopy(dir,revision,payload,valid){
  return access(dir,valid,true,(state,db)=>{
    requireTrue(state.revision===revision,'STALE');
    requireTrue(empty(state.data),'NOT_EMPTY');
    reviewCopy(payload);
    const next=Math.max(state.data.next,payload.data.next);
    state.data={...verify(payload.data,true),next};
    return report(persist(db,state,'restore'),stamp(new Date()),db);
  });
}
function checkPriceRow({flavor,size,base,extras}) {
  // Names and remaining slots are checked separately in intake.preview.
  try {
    return math.validateRate({flavor,size,base,extras,free:0,per:0,recipe:[]},[flavor],sizes,extras.map(e=>e.name));
  } catch(e) {
    if (e.code==='RATE') return false;
    throw e;
  }
}
function previewPrices(dir,revision,parsed,valid) {
  return access(dir,valid,false,(state,db)=>{
    requireTrue(state.revision===revision,'STALE');
    const view=report(state,stamp(new Date()),db);
    view.pricePreview=intake.preview(parsed,state.data,supports,checkPriceRow);
    return view;
  });
}
module.exports={shopBook,exportCopy,reviewCopy,importCopy,keyOK,previewPrices};
