'use strict';

// Local-only preferences and reminders. They do not belong in a portable
// order snapshot. The caller holds the same transaction as the shop revision.
const {problem, shape} = require('./estimate-chat-rules.cjs');
const ledger = require('./estimate-shop-ledger.cjs');
const fresh = () => ({voice:{hello:0,end:0,ask:0}, bills:[], returns:[]});
const num = (n,limit) => Number.isSafeInteger(n) && n >= 0 && n <= limit;
const date = s => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const check = (ok,code='VALUE') => { if (!ok) throw problem(code); };
const voiceOK = v => shape(v,['hello','end','ask']) && num(v.hello,3) && num(v.end,3) && num(v.ask,2);
// A damaged reminder cannot make the ledger or the other two settings unreadable.
const settings = [
  ['voice','shop_voice',null],
  ['bills','shop_bills',['id','seq','deposit','first','final']],
  ['returns','shop_returns',['id','day']]
];
function exists(db,table) {
  return db && db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table);
}
function hasBody(db,table) {
  const cols=db.prepare("SELECT name FROM pragma_table_info(?)").all(table);
  return cols.length===2 && cols.some(c=>c.name==='id') && cols.some(c=>c.name==='body');
}
function load(db,bad=[]) {
  const v=fresh();
  for (const [key,table,fields] of settings) {
    if (!exists(db,table) || !hasBody(db,table)) continue;
    const row=db.prepare('SELECT body FROM '+table+' WHERE id=1').get();
    if (!row) continue;
    try {
      check(typeof row.body==='string' && row.body.length<=700000,'STORE');
      const val=JSON.parse(row.body);
      if (fields) {
        check(Array.isArray(val) && val.length<=2000 && val.every(i=>shape(i,fields) &&
          typeof i.id==='string' && i.id.length===36) && new Set(val.map(i=>i.id)).size===val.length,'STORE');
      } else check(voiceOK(val),'STORE');
      v[key]=val;
    } catch(e) {
      if (!(e instanceof SyntaxError) && e.code!=='STORE') throw e;
      bad.push(key);
    }
  }
  return v;
}
function save(db,v) {
  for (const [key,table,fields] of settings) {
    const val=v[key];
    if (exists(db,table) && !hasBody(db,table)) {
      check(fields ? !val.length : !Object.values(val).some(Boolean),'STORE');
      continue;
    }
    if (fields ? !val.length : !Object.values(val).some(Boolean)) {
      if (exists(db,table)) db.exec('DELETE FROM '+table);
      continue;
    }
    db.exec('CREATE TABLE IF NOT EXISTS '+table+'(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL) STRICT');
    db.prepare('INSERT INTO '+table+'(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE body<>excluded.body')
      .run(JSON.stringify(val));
  }
}
function active(data, needQuotes) {
  const orders = new Map(), last = new Map(), pending = new Set(), accounts = new Map();
  for (const o of data.orders) {
    orders.set(o.id,o);
    if (o.code && !o.done) pending.add(o.code);
    if (o.code && o.consented && (!last.has(o.code) || last.get(o.code).number<o.number)) last.set(o.code,o);
  }
  if (needQuotes) for (const a of ledger.report(data).accounts) accounts.set(a.number,a);
  return {orders,last,pending,accounts};
}
function billable(ctx,b) {
  const order=ctx.orders.get(b.id), a=order && ctx.accounts.get(order.number);
  if (!a || a.stale || !a.last || a.last.seq!==b.seq || !num(b.seq,Number.MAX_SAFE_INTEGER)) return false;
  const total=a.last.estimate.totalWon;
  return total>0 && (a.received===null || a.received<total) && num(b.deposit,total) && date(b.final) &&
    (b.deposit===0 ? b.first==='' : date(b.first) && b.first<=b.final);
}
function repeatable(ctx,r) {
  const o=ctx.orders.get(r.id);
  return o && o.done && o.code && o.consented && ctx.last.get(o.code)===o && !ctx.pending.has(o.code) &&
    date(r.day) && r.day>o.day;
}
function clean(data,v) {
  if (!v.bills.length && !v.returns.length) return v;
  const ctx=active(data,v.bills.length);
  return {voice:v.voice,bills:v.bills.filter(b=>billable(ctx,b)),returns:v.returns.filter(r=>repeatable(ctx,r))};
}
function report(db,data) {
  return clean(data,load(db));
}
function prune(db,data,op) {
  if (!db) return;
  if (op==='restore') { save(db,fresh()); return; }
  const bad=[];
  const before=load(db,bad);
  const after=clean(data,before);
  if (bad.length || before.bills.length!==after.bills.length || before.returns.length!==after.returns.length) save(db,after);
}
function modify(db,data,x) {
  const v=report(db,data);
  const remove=list=>list.filter(r=>r.id!==x.id);
  switch (x.op) {
    case 'voice': {
      const {hello,end,ask}=x;
      check(voiceOK({hello,end,ask}));
      v.voice={hello,end,ask};
      break;
    }
    case 'billPlan': {
      const {id,seq,deposit,first,final}=x;
      const b={id,seq,deposit,first,final},ctx=active(data,true);
      const order=ctx.orders.get(id);
      check(order,'NOT_FOUND');
      const a=ctx.accounts.get(order.number);
      check(a && !a.stale && a.last && a.last.seq===seq,'STALE');
      check(billable(ctx,b));
      v.bills=remove(v.bills).concat(b);
      break;
    }
    case 'returnPlan': {
      check(x.same===true && x.consent===true,'CONSENT');
      const r={id:x.id,day:x.day};
      check(repeatable(active(data,false),r));
      v.returns=remove(v.returns).concat(r);
      break;
    }
    case 'billClear': case 'returnClear': {
      const list=x.op==='billClear'?'bills':'returns';
      check(v[list].some(row=>row.id===x.id),'NOT_FOUND');
      v[list]=remove(v[list]);
      break;
    }
    default: throw problem('VALUE');
  }
  save(db,v);
}
module.exports={modify,prune,report};
