'use strict';
// 이 PC에 두는 장부 사본. 바꾸기 직전 다섯, 직접 저장 둘, 되돌리기 직전 둘을 가게(업무 폴더)마다 따로 둔다
const {createHash,randomUUID}=require('node:crypto');
const {fsp,readMemberJson,writeAtomic}=require('./solio-member-file.cjs');
const {unpack}=require('./solio-studio-flow.cjs');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const check=(ok,msg='장부 사본을 읽을 수 없습니다. 지금 장부는 그대로입니다.')=>{if(!ok)throw Error(msg);};
const maxBytes=16*1024*1024;
// 주문은 가게(업무 폴더)마다 따로 둔다. 폴더 없이 적은 것은 unlinked에 두고, 연결을 끊은 뒤에는 마지막에 쓰던 가게(last)를 그대로 본다
const key=doc=>doc.folder?.stamp||doc.studio?.last||'unlinked';
function usage(doc){
  const bytes=Buffer.byteLength(JSON.stringify(doc.studio||{}));
  const shop=doc.studio?.shops[key(doc)];
  const raw=shop?Buffer.byteLength(JSON.stringify(unpack(shop,doc.studio.version))):0;
  const limit=220*1024,rawLimit=3*1024*1024;
  return {bytes,limit,raw,rawLimit,near:bytes>=limit*.8||raw>=rawLimit*.8};
}
function archive({base,member,guard,now}){
  const owner=hash(member);
  async function load(){
    guard();
    const store=await readMemberJson(fsp,base,member,maxBytes);
    guard();
    if(!store)return [];
    check(store.format===1&&store.owner===owner&&Array.isArray(store.rows));
    for(const row of store.rows){
      check(row&&typeof row==='object'&&!Array.isArray(row));
      const {digest,...payload}=row;
      check(digest===hash([owner,payload])&&[1,2,3,4,5].includes(row.version)&&typeof row.scope==='string');
    }
    return store.rows;
  }
  async function list(doc){
    const rows=await load();
    return rows.filter(x=>x.scope===key(doc)).map(({id,date,count,why,digest})=>({id,date,count,why,digest}));
  }
  async function save(doc,why,restoreId){
    const scope=key(doc),shop=doc.studio?.shops[scope]||{orders:[],rules:[],daily:{}};
    const version=doc.studio?.version||1;
    const rows=await load();
    const snapshot={scope,shop,version,count:unpack(shop,version).orders.length,date:now,id:randomUUID(),why};
    // An ordinary edit must never evict a manual or pre-restore recovery point.
    const capacity=why==='변경 직전'?5:2;
    const group=rows.filter(x=>x.scope===scope&&x.why===why);
    if(why!=='직접 저장'&&group.length&&hash(group[0].shop)===hash(shop))return;
    const selected=group.find(x=>x.id===restoreId);
    const keep=rows.filter(x=>x.scope===scope&&x.why!==why);
    keep.push(...(selected?[selected]:group.slice(0,capacity-1)));
    keep.sort((a,b)=>b.date-a.date);
    const next=[{...snapshot,digest:hash([owner,snapshot])},...keep,...rows.filter(x=>x.scope!==scope)];
    const text=JSON.stringify({format:1,owner,rows:next});
    check(Buffer.byteLength(text)<=maxBytes,'장부 사본을 둘 자리가 모자랍니다.');
    guard();
    await writeAtomic(fsp,base,member,text,()=>{guard();return true;},null,true);
    guard();
  }
  async function restore(doc,v){
    const rows=await load();
    const hit=rows.find(x=>x.scope===key(doc)&&x.id===v.snapshot&&x.digest===v.digest);
    check(hit&&v.approved===true,'고른 사본을 다시 확인해 주세요.');
    const shop=structuredClone(unpack(hit.shop,hit.version));
    check(Array.isArray(shop.orders)&&Array.isArray(shop.rules)&&shop.orders.length===hit.count);
    shop.daily??={};
    // Restoring may rewind quote counters. Never reactivate an outstanding customer link.
    delete shop.daily.mobile;
    // 사본을 뜰 때 남아 있던 되돌리기는 그 뒤의 일을 모른다
    delete shop.daily.undo;
    for(const o of shop.orders){
      o.serial=Math.max(o.serial||0,o.version||0,now)+1;
      check(Number.isSafeInteger(o.serial)&&o.serial<Number.MAX_SAFE_INTEGER);
      delete o.pending;
      if(shop.daily.records?.[o.id])delete shop.daily.records[o.id].proposal;
      if(!o.confirmed&&!o.cancelled){o.expires=0;delete o.change;}
    }
    return shop;
  }
  return {list,save,restore};
}
module.exports={archive,usage,key};
