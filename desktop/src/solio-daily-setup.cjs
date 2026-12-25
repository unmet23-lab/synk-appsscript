'use strict';
const {validDay}=require('./solio-order-shop.cjs');
const {catalog}=require('./solio-studio-orders.cjs');
const schemas={가격표:['품목','단가'],예약현황:['예약번호','품목','날짜','시각','수량','금액']};
const guide={가격표:'품목별 원 단가를 한 줄씩 입력하세요. 첫 설정에서 확인해야 적용됩니다.',
  예약현황:'확정된 예약만 한 줄씩 입력하세요. 날짜는 2026-12-24, 시각은 13:30 형식입니다. 다른 장부에 기록한 예약은 제외하세요.'};
const industries=['공방','미용','사진','디자인','영상','쇼핑몰','교육','크리에이터','대행','시공','기타'];
const key=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const text=(s,n=48)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=n&&
  !/[<>\p{Cc}\p{Cf};:@]|(?:\d[ -]*){9}/u.test(s.normalize('NFKC'));
const check=(ok,msg)=>{if(!ok)throw Error(msg||'품목, 날짜와 숫자를 확인하세요.');};
function price(raw){
  const s=String(raw??'').trim().replace(/\s*원$/,'');
  check(/^(?:[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(s));
  return Number(s.replaceAll(',',''));
}
const read={
  prices:r=>{
    const item=r.item,amount=price(r.price);
    check(text(item)&&!/[=;+]/.test(item)&&!/^[-+]/.test(item));
    const p=catalog({canon:{priceList:{typed:'',rows:[{item,price:amount}]}}})[0];
    check(p&&p.item===item&&p.price===amount);
    return p;
  },
  bookings:r=>{
    const {id,item,date,time}=r;
    check(typeof id==='string'&&/^[\p{L}\d_-]{1,36}$/u.test(id)&&text(item)&&typeof date==='string'&&validDay(date)&&typeof time==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time));
    check(/^[1-9]\d{0,2}$/.test(String(r.count)));
    return {id,item,date,time,count:Number(r.count),amount:r.amount==null||r.amount===''?null:price(r.amount)};
  },
  stock:r=>{
    check(text(r.재료)&&text(r.단위,10)&&typeof r.현재고==='string'&&/^\d{1,10}(?:\.\d{1,3})?$/.test(r.현재고));
    return {재료:r.재료,현재고:r.현재고,단위:r.단위};
  }
};
const identity=(k,r)=>key(k==='bookings'?r.id:k==='stock'?r.재료:r.item);
// 구분자를 먼저 고정한다. 금액 일부를 품목으로 옮겨 해석하지 않는다.
function priceColumns(line){
  const s=line.trim();
  if(s.includes(':')){
    const cells=s.split(':').map(t=>t.trim());
    check(cells.length===2&&!cells[0].includes(','));
    return cells;
  }
  const choices=[];
  const consider=(item,value)=>{
    let amount;
    try{amount=price(value);}catch{return;}
    choices.push([item.trim(),String(amount)]);
  };
  const comma=s.indexOf(',');
  if(comma>=0)consider(s.slice(0,comma),s.slice(comma+1).trim().replace(/^"([^"]+)"$/,'$1'));
  const plain=s.replace(/\s*원$/,'');
  const gap=plain.lastIndexOf(' ');
  if(gap>0&&!plain.slice(0,gap).includes(','))consider(plain.slice(0,gap),plain.slice(gap+1));
  check(choices.length===1);
  return choices[0];
}
function parse(kind,raw){
  check(Object.hasOwn(read,kind)&&typeof raw==='string'&&raw.length<=16000,'표를 16,000자 이내로 붙여 넣으세요.');
  const lines=raw.normalize('NFKC').split(/\r?\n/).map((line,i)=>({line,number:i+1})).filter(v=>v.line.trim());
  check(lines.length<=201,'한 번에 200행까지 읽을 수 있습니다.');
  const keys={prices:['품목','단가'],bookings:schemas.예약현황,stock:['재료','현재고','단위']}[kind];
  const split=s=>s.split(s.includes('\t')?'\t':',').map(x=>x.trim());
  const header=split(lines[0]?.line||'').map(s=>({상품명:'품목',메뉴:'품목',상품:'품목',가격:'단가',금액대:'단가',예약일:'날짜',시간:'시각',재고:'현재고'})[s]||s);
  const named=keys.every(k=>header.includes(k));
  if(named)check(new Set(header).size===header.length,'열 이름이 중복됩니다.');
  const rows=[],errors=[];
  for(const [i,{line,number}] of lines.entries()){
    if(i===0&&named)continue;
    try{
      let parts=!named&&kind==='prices'&&!line.includes('\t')?priceColumns(line):split(line);
      if(kind!=='stock'&&!line.includes('\t')){
        const pos=named?header.indexOf(keys.at(-1)):keys.length-1;
        const count=named?header.length:keys.length;
        if(parts.length>count&&pos===count-1){
          const tail=parts.slice(pos).join(',');
          parts=[...parts.slice(0,pos),tail.replace(/^"([^"]+)"$/,'$1')];
        }
      }
      if(named){check(parts.length===header.length);parts=keys.map(k=>parts[header.indexOf(k)]);}
      check(parts.length===keys.length);
      const [a,b,c,d,e,f]=parts;
      const rec=kind==='prices'?{item:a,price:b}:kind==='stock'?{재료:a,현재고:b,단위:c}:
        {id:a,item:b,date:c,time:d,count:e,amount:f};
      rows.push(read[kind](rec));
    }catch{errors.push(number);}
  }
  return {rows,errors};
}
function modify(ctx,data,v){
  if(v.op==='preview')return parse(v.kind,v.text);
  if(v.op==='clear'){
    check(v.approved===true,'설정을 지울지 확인하세요.');
    delete data.daily.setup;return {message:'직접 등록한 설정만 해제했습니다.'};
  }
  check(v.op==='apply'&&v.approved===true&&industries.includes(v.industry),'업종과 등록할 내용을 확인하세요.');
  const next={industry:v.industry};
  for(const k of Object.keys(read)){
    const most=k==='prices'?80:120,fits='단가는 80개, 예약과 재고는 각각 120개까지 등록하세요.';
    check(Array.isArray(v[k])&&v[k].length<=most*2,fits);
    next[k]=v[k].map(read[k]);
    // 첫 견적에서 채워 둔 품목을 같은 값으로 다시 적었으면 하나로 본다
    if(k==='prices')next[k]=next[k].filter((r,i,all)=>all.findIndex(p=>key(p.item)===key(r.item)&&p.price===r.price)===i);
    check(next[k].length<=most,fits);
    check(new Set(next[k].map(r=>identity(k,r))).size===next[k].length,'품목, 예약번호 또는 재료가 중복됩니다.');
  }
  const base=ctx.dailyBase||ctx.canon;
  const prices=catalog({canon:base});
  // 사업계획서에 같은 값으로 적힌 품목은 그쪽 하나만 둔다
  next.prices=next.prices.filter(p=>!prices.some(r=>key(r.item)===key(p.item)&&r.price===p.price));
  check(prices.length+next.prices.length<=80,'기존 품목과 합쳐 80개 이내로 등록하세요.');
  check(!next.prices.some(p=>prices.some(r=>key(r.item)===key(p.item))),'사업계획서에 등록된 품목은 제외하세요.');
  const ids=new Set([...data.orders.map(o=>o.id),...Object.entries(ctx.state).filter(([k])=>k.startsWith('order_')).map(([,o])=>o?.ref)]
    .filter(x=>typeof x==='string').map(key));
  check(!next.bookings.some(r=>ids.has(key(r.id))),'이미 장부에 있는 예약번호가 있습니다.');
  data.daily.setup=next;
  return {message:'가게에 적용했습니다. 원본 파일은 바뀌지 않습니다.'};
}
function enrich(ctx,data){
  const s=data.daily.setup;
  ctx.dailyBase??={...ctx.canon};
  ctx.dailyStock??=ctx.tables.재고||[];
  const base=ctx.dailyBase,existing=catalog({canon:base});
  const extras=(s?.prices||[]).filter(p=>!existing.some(o=>key(o.item)===key(p.item)));
  // 등록한 단가는 이름과 값이 이미 나뉘어 있다. 글로 합친 pricing은 사람이 읽는 자리에 쓰고, 값표는 priceList를 그대로 쓴다
  ctx.canon={...base,pricing:[base.pricing||'',...extras.map(p=>p.item+' '+p.price+'원')].filter(Boolean).join('\n'),priceList:{typed:base.pricing,rows:extras}};
  ctx.dailyBookings=s?.bookings||[];
  if(!ctx.dailyStock.length&&s?.stock?.length)ctx.tables={...ctx.tables,재고:s.stock};
}
function view(ctx,data){
  const base=ctx.dailyBase||ctx.canon;
  const saved=data.daily.setup||{industry:industries.find(v=>base.industry?.includes(v))||'기타',prices:[],bookings:[],stock:[]};
  const tables=ctx.tables,stock=ctx.dailyStock||tables.재고||[];
  const incoming={
    prices:(tables.가격표||[]).map(r=>({item:r.품목,price:r.단가})),
    bookings:(tables.예약현황||[]).map(r=>({id:r.예약번호,item:r.품목,date:r.날짜,time:r.시각,count:r.수량,amount:r.금액}))};
  const notices=[],candidates={};
  for(const [kind,rows] of Object.entries(incoming)){
    candidates[kind]=[];
    for(const [i,obj] of rows.entries()){
      try{candidates[kind].push(read[kind](obj));}
      catch{notices.push((kind==='prices'?'가격표':'예약현황')+' '+(i+2)+'행을 확인하세요.');}
    }
  }
  if(stock.length&&saved.stock.length)notices.push('현재고는 연결한 재고표가 우선입니다.');
  const known=catalog({canon:base});
  if(saved.prices.some(r=>known.some(p=>key(p.item)===key(r.item)&&p.price!==r.price)))notices.push('중복 품목은 사업계획서 단가가 우선입니다. 중복을 해제하세요.');
  return {industries,saved,candidates,notices,known,stock,active:!!data.daily.setup};
}
module.exports={schemas,guide,modify,enrich,view,parse};
