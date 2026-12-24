'use strict';
// 자동 복원 사본과 수명이 다른, 사용자가 골라 보존한 정산 완료 주문. 합계에는 활성 장부만 쓴다.
const {fsp,readMemberJson,writeAtomic,sha256}=require('./solio-member-file.cjs');
const {key}=require('./solio-daily-backup.cjs');
const {record,worth,archived,goods}=require('./solio-studio-flow.cjs');
const max=32*1024*1024;
const check=(ok,msg='보관 파일을 확인해 주세요. 기존 장부는 그대로입니다.')=>{if(!ok)throw Error(msg);};
const digest=x=>sha256(JSON.stringify(x));
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s,]/g,'');
// 목록에 보이는 '어제', '12월 28일 월요일'도 찾는다. 날짜로 읽혀도 원래 글로 손님과 품목을 함께 찾는다.
function dateQuery(q,today){
  const relative=['어제','오늘','내일'].indexOf(q);
  if(relative>=0){
    const target=Date.parse(today)+(relative-1)*86400000;
    return date=>Date.parse(date)===target;
  }
  const match=/^(?:(\d{4})년)?(\d{1,2})월(\d{1,2})일(?:([일월화수목금토])요일)?$/.exec(q)
    ||/^(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})\.?$/.exec(q);
  if(!match)return ()=>false;
  const [,year,month,day,weekday]=match;
  const suffix=(year||'')+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0');
  return date=>!!date&&date.endsWith(suffix)&&(!weekday||'일월화수목금토'[new Date(date).getUTCDay()]===weekday);
}
function library({base,member,guard,now}){
  const owner=digest(member);
  async function load(){
    guard();
    const saved=await readMemberJson(fsp,base,member,max);
    guard();
    if(saved==null)return [];
    check(saved.format===1&&saved.owner===owner&&Array.isArray(saved.rows)&&saved.digest===digest([owner,saved.rows]));
    return saved.rows;
  }
  async function run(doc,data,v,today){
    const all=await load(),scope=key(doc),stored=all.filter(x=>x.scope===scope);
    const current=o=>({scope,o,r:record(data,o)});
    if(v.op==='preserve'){
      const o=data.orders.find(a=>a.id===v.id&&a.version===v.version);
      check(o?.confirmed&&!o.cancelled&&archived(data,o)&&v.approved===true,'납품과 정산을 마친 주문을 골라 주세요.');
      const entry=current(o),stamp=digest(entry);
      check(!stored.some(x=>x.stamp===stamp),'같은 내용이 이미 보관되어 있습니다.');
      const rows=[{...entry,stamp,at:now},...all];
      const payload=JSON.stringify({format:1,owner,rows,digest:digest([owner,rows])});
      check(Buffer.byteLength(payload)<=max,'보관 파일의 용량을 확인하세요. 기존 내역은 그대로입니다.');
      guard();
      await writeAtomic(fsp,base,member,payload,()=>{guard();return true;},null,true);
      guard();
      return {message:'장기 보관함에 사본을 남겼습니다. 원래 주문은 그대로입니다.'};
    }
    check(v.op==='findOrders'&&typeof v.query==='string'&&v.query.length<=100);
    const q=clean(v.query),onDate=dateQuery(q,today),offset=v.offset??0;
    check(Number.isSafeInteger(offset)&&offset>=0);
    const chosen=new Map(),seen=new Set();
    for(const x of stored)if(!chosen.has(x.o.id))chosen.set(x.o.id,x);
    const entries=v.stored?stored:[...data.orders.map(current),...chosen.values()];
    const rows=[];
    for(const {o,r,at,stamp} of entries){
      if(!v.stored&&seen.has(o.id))continue;
      seen.add(o.id);
      // 일부만 건넨 주문은 남은 약속일로 찾고, 다 건넨 주문은 실제 전달일로 찾는다.
      const amount=worth(o,r),code=r.code||'',date=r.done||r.nextVisit?.date||o.date;
      if(q&&!onDate(date)&&![code,date,o.id,...goods(o).map(l=>l.item)].some(s=>clean(s||'').includes(q))&&String(amount)!==q.replace(/원$/,''))continue;
      const {item,price,count,lines,rate,rush,terms,tier}=o;
      rows.push({id:o.id,version:o.version,code,item:goods(o).map(l=>l.item+' '+l.count+'개').join(', '),date,handed:!!r.done,amount,at,stamp,
        kept:chosen.has(o.id),saved:!!at||chosen.get(o.id)?.stamp===digest(current(o)),
        canKeep:!at&&!!o.confirmed&&!o.cancelled&&archived(data,o),
        quote:{item,price,count,lines,rate,rush,terms,tier}});
    }
    rows.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    return {total:rows.length,offset,rows:rows.slice(offset,offset+25)};
  }
  return {run};
}
module.exports={library};
