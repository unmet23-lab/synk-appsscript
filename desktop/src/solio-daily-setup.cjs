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
// 「70만원」, 「1만 8천원」, 「2.5만원」, 「1,200만원」, 「3천원」
const MAN='(?:(?:[1-9]\\d{0,3}|[1-9],\\d{3})만(?:\\s*[1-9]천)?|[1-9]\\d{0,3}\\.\\d만|[1-9]\\d?천)',ONLY_MAN=new RegExp('^'+MAN+'$'),END_MAN=new RegExp('^(.*?\\S)\\s+('+MAN+'\\s*원)$');
function price(raw){
  const s=String(raw??'').trim().replace(/^[₩\\]\s*/,'').replace(/\s*원$/,'');
  const man=/^(?:([\d,.]+)\s*만)?\s*(?:(\d+)천)?$/.exec(s);
  if(man&&ONLY_MAN.test(s.replace(/(\d)\s+만/,'$1만')))return Math.round(Number((man[1]||'0').replace(',',''))*1e4)+Number(man[2]||0)*1e3;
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
// 쉼표는 이름과 값을 가르기도 하고(「쿠키,2500」) 값 안에 들기도 한다(「쿠키 2,500원」). 줄 끝에 천 단위가 온전한 금액이 서 있으면 그 쉼표는 값의 것이다.
// 이름에 남는 쉼표는 「4,000장」처럼 세는 말이 바로 붙은 수나 「(보정, 액자 포함)」의 것만 안다. 「커피 3,000, 라떼 4,500」은 두 상품이다
const COUNTED=/(?<![\d,])[1-9]\d{0,2}(?:,\d{3})+(?:(?:장|매|부|개|권|세트|박스|상자|팩|묶음|명|인분?|분|회|컷|벌|롤|구|판|병|송이|조각|피스|호|자|원권)입?|[cm]?m|ml|cc|k?g)(?![\p{L}\d])/giu;
const AMOUNT=/^(.*[^\s,₩\\*×])(\s*(?:[₩\\]\s*)?)(?<![\d,])([1-9]\d{0,2}(?:,\d{3}){1,2})\s*원?$/;
const lone=s=>!s.replace(COUNTED,'').replace(/\((?:(?!\d,\d)[^()])*\)/g,'').includes(',');
// 띄어쓰기로 가를 때는 「원」까지 적은 것만 값이다. 「전단지 1만」은 만 장일 수도 있고, 「세트 2 만원」은 세트 2가 만원일 수도 있다
const inMan=line=>END_MAN.exec(line.trim());
// 「20 - 30만원」, 「20에서 30만원」, 「10,15만원」, 「천 200만원」의 앞쪽은 이름이 아니라 값이다
const TORN=/\d\s*(?:에서|부터|[-–—,])\s*$|(?:^|\s)[일이삼사오육칠팔구십백천]*[십백천]$/;
const inPrice=line=>{
  const m=AMOUNT.exec(line.trim());
  return m&&lone(m[1])?m:null;
};
// 쉼표 뒤가 000이 아니면 쉼표에서 갈라도 말이 된다. 「쿠키 2,500」은 쿠키 2가 500원일 수도 있다
const splits=amount=>/^\d+,[1-9]/.test(amount);
// 「아메리카노 3, 500원」. 사진에서 읽은 글은 값의 쉼표가 벌어지기도 한다
const GAPPED=/\s\d{1,3}(?:\s+,\s*|,\s+)\d{3}\s*원?$/;
// 「아메리카노 4,50원」은 숫자가 빠진 값이다. 50원으로 읽지 않고, 쉼표로 가른 글의 증거로도 치지 않는다
const BROKEN=/\d,\d\d?\s*원?$/;
// 이름에는 글자가 있어야 한다. 「5*7」 같은 크기는 이름이고, 「2,500원」의 2는 아니다
const isName=s=>/\p{L}|\d\s*[*×]\s*\d/u.test(s);
// 「- 카페라떼 5,000원」, 「1. 커트 18,000원」, 「✔ 젤네일 55,000원」의 글머리표와 번호. 이름에 남으면 손님이 부르는 이름과 맞지 않는다. 「~30장」과 「+ 토퍼」의 기호는 뜻이 있어 그대로 둔다
const LIST=/^[\s\p{So}\p{Mn}\p{Sk}\u200D•‣·・∙▷*※‐-―−-]*(?:\(\d{1,2}\)\s*|\d{1,2}[.)]\s+)?(?=\S)/u;
// 쉼표로만 갈리는 줄(「쿠키 2,1500」)인가. 그런 줄이 섞인 글의 「쿠키 2,500」은 되묻는다
const commaCut=line=>{
  const s=line.trim(),at=s.indexOf(',');
  if(at<1||!isName(s.slice(0,at))||/[\t:]/.test(s)||/\s/.test(s[at+1]||' ')||GAPPED.test(s)||BROKEN.test(s)||inPrice(s)||inMan(s))return false;
  try{price(s.slice(at+1).replace(/^"([^"]+)"$/,'$1'));return true;}catch{return false;}
};
// 이름 안에 홀로 선 수(「커피 3000 라떼」, 「가족사진 25만 액자」, 「정가 35000원 판매가」, 「커피 3.000 라떼」, 「HOT 4.0 ICE」, 「남 커트 이만원 여 커트」). 세는 말이나 크기가 이어지는 「500 ml」, 「100~200장」, 「1200 x 800」은 아니다
const SOLO=/(?<![A-Za-z\d.,-])(?:(?<man>\d+(?:\.\d+)?)\s*만(?:\s*(?<rest>\d)\s*천)?|(?<chun>\d+)\s*천|(?<dot>\d{1,3}(?:\.\d{3})+)|(?<dec>\d{1,2}\.\d)|(?<num>\d+)|(?<![가-힣])(?<said>[일이삼사오육칠팔구십백천]*[백천만][일이삼사오육칠팔구십백천만]*)(?=\s*원))(?<won>\s*(?:원|won|krw)(?:부터|까지|에서)?)?(?![\d.,%\p{L}]|~\d|\s+(?:(?:장|매|부|개|명|인|분|회|컷|송이|가닥|피스|캡슐|자|원권|인치|리터|도|평)입?|[cm]?m|m[gl]|cc|k?g|px|iu|mah)(?![\p{L}\d])|\s*[x×*]\s*\d)/giu;
const nameEnd=s=>s.replace(/(?:[\s·=|/₩\\→⇒–—]|(?<![A-Za-z])[-.])+$/,'');
// 띄어쓰기로 가른 이름. 이름에 다른 값이 남으면 줄 끝의 금액이 누구 값인지 모르니 되묻는다
const title=(raw,amount)=>{
  const s=nameEnd(raw),both=splits(amount),worth=price(amount);
  // 「커트 만 5천원」의 만은 이름이 아니라 끊긴 값이고, 「벽걸이 최저 8만원」은 「8만원부터」와 같은 말이다
  check(isName(s)&&!/[~〜]\s*$/.test(raw)&&!/(?:^|\s)(?:(?:\d*[일이삼사오육칠팔구십백천]+)?만|최저|최소|최대|대략|약)$/.test(s)&&!/^(?:정가|정상가|판매가|할인가|공급가|가격|금액|단가|합계|총액|부가세|리뷰|후기|조회수?|구독자?|팔로워|방문자?|찜|좋아요)$/.test(s));
  // 「(개당 1500원)」처럼 괄호에 넣은 값은 덧붙인 말이다. 쉼표에서도 갈리는 줄은 그것까지 살핀다
  const bare=(both?s:s.replace(/\([^()]*\)/g,' ')).trimEnd(),face=/(?:정액|회원|이용|상품|금액)권|기프트|충전/.test(s);
  for(const m of bare.matchAll(SOLO)){
    const {man=0,rest=0,chun=0,dot='0',dec=0,num=0,said,won}=m.groups,n=Math.round(man*1e4+rest*1e3+chun*1e3+dec*1e3+Number(dot.replaceAll('.',''))+Number(num));
    const last=m.index+m[0].length===bare.length,tail=last&&!/[-–—→⇒]\s*$/.test(raw);
    // 「3만원 꽃다발 30,000원」의 3만원은 같은 값이고, 「정액권 30만원 270,000원」의 30만원은 액면이다. 「2027 달력」과 「2원 생중계」의 수는 값이 아니다
    check(!said);
    // 끝에 선 「16.5」는 도수나 크기로 본다. 쉼표에서도 갈리는 줄이면 「아메리카노 3.0 3,500」일 수 있어 살핀다
    if(dec&&last&&!both||n===worth&&(last||m.index===0)||face&&n<=worth*2||n<10||!won&&(n<100||n%10))continue;
    // 금액에 견줘 아주 작으면 「명함 1000 양면 25,000원」처럼 수량이나 규격이다. 비슷하거나 크면 다른 값이거나(「커피 3000 라떼 4000」) 「3만 5,000원」처럼 끊긴 값이다. 쉼표에서도 갈리는 줄은 작아도 되묻는다
    // 이름 가운데의 「커트 1만 염색 8만원」은 수량이 아니라 다른 값이다
    check(!won&&(last||!both&&!man&&!chun)&&n*(tail?2:5)<worth);
  }
  return s;
};
// 구분자를 먼저 고정한다. 금액 일부를 품목으로 옮겨 해석하지 않는다.
function priceColumns(line,cut,twin){
  const s=line.trim();
  if(s.includes(':')){
    const cells=s.split(':').map(t=>t.trim());
    // 「라스트오더 20:30」은 시각이다
    // 직접 가른 이름은 적은 그대로 믿는다. 「케이크,대: 35,000」과 「커피 3,000, 라떼: 4,500」처럼 쉼표에서도 갈리는 이름만 되묻는다
    const name=cells[0].replace(/(?<![\d,])[1-9]\d{0,2}(?:,\d{3})+(?!\d)/g,'000').replace(/\([^()]*\)/g,'');
    check(cells.length===2&&!/,\S|\d{3}\s*,/.test(name)&&!/\d:\d\d?$/.test(cells.join(':')));
    return cells;
  }
  const own=!cut&&inPrice(s);
  if(own){
    const [,name,gap,amount]=own;
    // 붙여 적은 「가족사진250,000원」은 한글이나 닫는 괄호 뒤일 때만 값이다. 「A4,500」은 A4가 500원, 「초6,250,000」은 초6이 250,000원일 수 있다
    check(gap?!/^\d{3},[1-9]\d\d,/.test(amount):/[가-힣)\]]$/.test(name)&&!/,[1-9]\d\d,/.test(amount));
    // 「리뷰 1,234」처럼 원 표시도 없이 1원까지 센 수는 값이 아니다
    check(/0$/.test(amount)||/[₩\\]/.test(gap)||/원$/.test(s));
    check(!(splits(amount)&&twin(name)));
    return [title(name,amount),amount];
  }
  check(!BROKEN.test(s)&&(cut||!GAPPED.test(s)));
  const man=inMan(s);
  // 「주방 공사 1,200만원」의 쉼표는 값의 것이다
  if(man&&man[2].includes(',')&&lone(man[1])){check(!cut);const amount=String(price(man[2]));return [title(man[1],amount),amount];}
  const choices=[];
  const consider=(item,value,spaced)=>{
    let amount;
    try{amount=price(value);}catch{return;}
    const big=/[만천]/.test(value);
    if((spaced||isName(item))&&!(big&&TORN.test(item+(spaced?'':','))))choices.push([item.trim(),String(amount),spaced||big]);
  };
  const comma=s.indexOf(',');
  if(comma>=0)consider(s.slice(0,comma),s.slice(comma+1).trim().replace(/^"([^"]+)"$/,'$1'),false);
  const plain=s.replace(/\s*원$/,'');
  const gap=plain.lastIndexOf(' ');
  if(man){if(lone(man[1]))consider(man[1],man[2],true);}
  else if(gap>0&&!/[만천]$/.test(plain)&&!plain.slice(0,gap).includes(','))consider(plain.slice(0,gap),plain.slice(gap+1),true);
  check(choices.length===1);
  const [item,amount,spaced]=choices[0];
  return [spaced?title(item,amount):item,amount];
}
function parse(kind,raw){
  check(Object.hasOwn(read,kind)&&typeof raw==='string'&&raw.length<=16000,'표를 16,000자 이내로 붙여 넣으세요.');
  const lines=(kind==='prices'?raw.replace(/^[^\S\n]*[①-⑳]/gm,'').replace(/[①-⑳](?=\d)/g,'$& '):raw).normalize('NFKC').split(/\r?\n/).map((line,i)=>({line,number:i+1})).filter(v=>v.line.trim());
  check(lines.length<=201,'한 번에 200행까지 읽을 수 있습니다.');
  const keys={prices:['품목','단가'],bookings:schemas.예약현황,stock:['재료','현재고','단위']}[kind];
  const split=s=>s.split(s.includes('\t')?'\t':',').map(x=>x.trim());
  const header=split(lines[0]?.line||'').map(s=>({상품명:'품목',메뉴:'품목',상품:'품목',가격:'단가',금액대:'단가',예약일:'날짜',시간:'시각',재고:'현재고'})[s]||s);
  const named=keys.every(k=>header.includes(k));
  if(named)check(new Set(header).size===header.length,'열 이름이 중복됩니다.');
  const rows=[],errors=[],free=!named&&kind==='prices';
  if(free)for(const v of lines)if(!v.line.includes('\t'))v.line=v.line.replace(LIST,'');
  const cut=free&&lines.some(v=>commaCut(v.line));
  // 「세트 1,500」과 「세트 2,600」이 함께 있으면 세트 1이 500원, 세트 2가 600원일 수도 있다
  const either=free?lines.map(v=>inPrice(v.line)).filter(m=>m&&splits(m[3])):[];
  const twin=name=>new Set(either.filter(m=>key(nameEnd(m[1]))===key(nameEnd(name))).map(m=>m[3])).size>1;
  for(const [i,{line,number}] of lines.entries()){
    if(i===0&&named)continue;
    try{
      let parts=free&&!line.includes('\t')?priceColumns(line,cut,twin):split(line);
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
