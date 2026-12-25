'use strict';

// 요일마다 값이 다른 가게(2026-12-25). 가격표에 적은 요일(「주말 가족사진」, 「숙박 평일(월~목)」, 「주말 추가금 5만원」)을 읽어 상품마다 어느 날에 어느 값인지 낸다.
// 새 문의는 화면(solio-day-price.mjs)이 글에서 읽은 날로 고르고, 견적을 만들 때는 본체가 받는 날로 한 번 더 견준다(onDate).
// 값이 다른 것은 알지만 얼마인지 모르는 날은 price가 null이다. 평소 값을 주말 값이라고 하지 않는다
const {priceRows}=require('./solio-order-shop.cjs');
const {offDays,shift}=require('./solio-tax-days.cjs');
const same=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase();

// 0은 일요일, 6은 토요일이고 h는 공휴일, e는 공휴일 전날, x는 공휴일을 뺀다고 적은 것이다
const WEEK='일월화수목금토',LINE='월화수목금토일',NAMED={주말:'06',평일:'12345',주중:'12345'},D='[월화수목금토일]',Y='(?:요일|욜)';
const AND='(?:[,·ᆞ・•/&+]|및|과|와|이?랑|그리고)',TO='(?:[~∼–—-]|부터|에서)',END='(?=$|[^가-힣]|(?:은|는|에|엔|만|도|의|까지|반|가|용|가격|요금)(?![가-힣])|에는|공?휴일|제외|빼고|휴무)';
const DAY=new RegExp([
  `(?<list>(?:(?<![가-힣\\d])${D}${Y}?|${D}${Y})(?:(?:\\s*${AND}\\s*|\\s*${TO}\\s*|\\s+)${D}${Y}?)+)${END}`,
  `(?<run>(?<![가-힣\\d])${D}{2,7})(?<tail>${Y}?)${END}`,
  `(?<one>${D})${Y}`,
  '(?<name>주말(?!농장|부부)|평일|(?<![가-힣])주중)',
  '(?<off>(?:(?:대체|임시|법정)\\s?)?공휴일|(?<![가-힣])휴일|빨간\\s?날)(?<eve>\\s*(?:전날|전일))?',
  `(?<=\\(\\s?)(?<in>${D})(?=\\s?\\))`,
  `(?<![가-힣a-z\\d])(?<bare>${D})(?![가-힣a-z])`].join('|'),'gi');
const NOT=/^\s*(?:은|는|엔|에는|만)?\s*(?:제외|빼고|말고|휴무|쉽|쉬[는어]|쉼|안\s?(?:함|합|해))/,JOINED=new RegExp(`^\\s*${AND}?\\s*$`),NEAR=/^[\s(\[:]*$/;
// 요일 뒤에 붙어 이름이 되지 않는 말: 주말가, 월수금반, 주말(공휴일 포함)
const REST=/^(?:\s*(?:은|는|엔|에는|만)?\s*(?:제외|빼고|말고|휴무|포함|한정|전용|기준)|\s?(?:가격|요금|단가|금액|비용)|가|반|용|때|까지)(?![가-힣])/;
const rises=(w,line)=>[...w].every((c,i)=>!i||line.indexOf(c)>line.indexOf(w[i-1])),meets=(a,b)=>[...a].some(d=>b.includes(d));
// 적힌 요일을 자리와 함께. loose는 요일이 아닐 수도 있는 말이다(「화목 난로」, 「장비 대여 일」)
function found(text){
  const out=[];
  for(const m of text.matchAll(DAY)){
    const {list,run,tail,one,name,off,eve,in:inside,bare}=m.groups,at=c=>String(WEEK.indexOf(c));
    let on='',loose=0;
    if(name)on=NAMED[name];
    else if(off)on=/^빨/.test(off)?eve?'6e':'0h':/^휴/.test(off)?eve?'56e':'06h':eve?'e':'h';
    else if(one||inside||bare){on=at(one||inside||bare);loose=one||(bare?bare==='토':!/[월일]/.test(inside))?0:2;}
    else if(run){
      // 월수금, 금토일처럼 차례로 이어 적은 말만 요일이다. 토목, 목화, 일일은 아니고 금일은 오늘이다
      const two=run.length===2,sure=!two||tail||/^(?:토일|금토)$/.test(run)||/^(?:반(?![가-힣])|공?휴일)/.test(text.slice(m.index+m[0].length))||text[m.index-1]==='('&&text[m.index+m[0].length]===')';
      if((rises(run,LINE)||!two&&rises(run,WEEK))&&!/^(?:금일|월일)$/.test(run)){on=[...run].map(at).join('');loose=sure?0:1;}
      else if(tail)on=at(run.at(-1));
    }else{
      const set=new Set(),letters=list.replace(new RegExp(Y,'g'),'').replace(new RegExp(`[^${LINE}]`,'g'),'');
      let last=0,span=false;
      for(const [,to,d] of list.matchAll(new RegExp(`(${TO})|(${D})${Y}?`,'g'))){
        if(to){span=true;continue;}
        const n=WEEK.indexOf(d);
        for(let i=span?last:n;;i=(i+1)%7){set.add(String(i));if(i===n)break;}
        last=n;span=false;
      }
      // 「월/일 대여」의 월과 일은 달과 날이고, 띄어 쓴 「일 일」은 요일 묶음이 아니다
      if(new RegExp(Y).test(list)||!/^(?:월일|일월)$/.test(letters)&&(new RegExp(`${AND}|${TO}`).test(list)||rises(letters,LINE)))on=[...set].join('');
    }
    if(!on)continue;
    const end=m.index+m[0].length;
    out.push({at:m.index,end,cut:end+(REST.exec(text.slice(end))?.[0].length||0),on,loose,named:!!name||/^06h$/.test(on),no:NOT.test(text.slice(end))});
  }
  // 「주말, 공휴일 제외」는 둘 다 빼는 말이고 「평일, 공휴일 제외」는 공휴일만 뺀다
  for(let i=out.length-1;i>0;i--)if(out[i].no&&/^[06he]+$/.test(out[i-1].on)&&JOINED.test(text.slice(out[i-1].end,out[i].at)))out[i-1].no=true;
  return out;
}
// 「평일(월~목)」은 월요일부터 목요일이다. 이름에서는 떨어져 있어도 그렇게 보고, 줄글에서는 바로 이어진 것만 본다(「주말 30만원, 토요일 35만원」)
function onOf(text,list,line=false){
  const live=list.filter(t=>!t.no),near=(a,b)=>NEAR.test(a.at<b.at?text.slice(a.end,b.at):text.slice(b.end,a.at));
  const yes=new Set(live.filter(t=>!t.named||!live.some(o=>!o.named&&meets(o.on,t.on)&&(!line||near(o,t)))).flatMap(t=>[...t.on])),no=new Set(list.filter(t=>t.no).flatMap(t=>[...t.on]));
  if(!yes.size&&no.size&&!line)for(const d of '0123456h')yes.add(d);
  if(no.has('h')&&yes.size)yes.add('x');
  for(const d of no)yes.delete(d);
  return [...yes].join('');
}
// 요일을 뺀 이름. 괄호와 띄어쓰기도 뺀다
function without(text,list){
  let s='',p=0;
  for(const t of list){s+=text.slice(p,Math.max(p,t.at))+'\u0001';p=Math.max(p,t.cut);}
  return same((s+text.slice(p)).replace(new RegExp(`\\u0001(?:\\s*${AND}?\\s*\\u0001)*`,'g'),'\u0001').replace(/(?:매주\s*)?[\s,·ᆞ・•/&+:~–-]*\u0001[\s,·ᆞ・•/&+:~–-]*/g,' ')).replace(/[()[\]]/g,'');
}
const strict=list=>list.filter(t=>!t.loose),daysIn=s=>{const t=s.normalize('NFKC');return onOf(t,strict(found(t)));};

// 그날의 값이 다르다는 줄인가. 출장비나 영업시간처럼 다른 이야기를 하는 줄은 빼고 본다. 「야간/주말 할증」은 주말 이야기이기도 하다
const COSTS=/\d\s*(?:원|만|천|%|퍼센트|프로)|\+\s*\d|할증|별도|할인|인상|가산|변동|협의|올라|비싸|비쌉|추가\s*(?:금|요금|비용)|(?:따로|개별)\s*문의|(?:가격|요금|금액|비용|단가|값|견적)[^;]*(?:문의|다르|다릅|달라|상이)/;
const ASIDE=/출장|야간|심야|새벽|당일|급행|긴급|배달|배송|퀵|연장|초과|주차|예약금|보증금|환불|취소|노쇼|위약|(?:영업|운영|상담)\s*시간/,NIGHT='(?:야간|심야|새벽)',ALSO='\\s*(?:[,·/&]|및|과|와|이나|또는)\\s*';
const both=s=>s.replace(new RegExp(`${NIGHT}${ALSO}(?=주말|공?휴일|[토일]요일)`,'g'),'').replace(new RegExp(`(주말|휴일|[토일]요일)${ALSO}${NIGHT}`,'g'),'$1');
// 「주말 추가금 없음」과 「주말도 같은 가격」은 값이 같다는 줄이다. 금액이나 비율을 함께 적었으면 다르다고 본다
const EVEN=/없(?:음|습|어|이|고)|동일|같(?:은|습|아|음)|무료|0\s*원/,SOME=/[1-9][\d,.]*\s*(?:원|만|천|%|퍼센트|프로)|\+\s*[1-9]/;
// 상품 이름이 아닌 말. 이것만 남으면 가게의 모든 상품에 걸리는 줄이다
const NAMELESS=/^(?:기본|요금|가격|금액|단가|비용|촬영|예약|작업|방문|할증료?|추가금?|가산금?|인상|\d+(?:인|명|개|시간|분)?(?:이상|이하|초과|부터|까지)?)*$/;
// 요일만 적은 이름(「주말 추가금」의 주말). 토퍼처럼 손님이 고르는 추가 주문이 아니다
const dayOnly=name=>{const list=strict(found(name.normalize('NFKC')));return list.length>0&&NAMELESS.test(without(name.normalize('NFKC'),list));};
// 「명절 할증 20%」. 「명절 선물세트」는 상품이다
const FEAST=/(?:명절|연휴|(?<![가-힣])설날?|추석)(?:에는?|엔|은|는)?\s*(?:할증|추가|가산|인상|별도|요금|가격|[+\d])/,FEASTS=/(?<![가-힣])설날?|추석|명절|연휴/g;

// 가격표의 상품과 줄이 어느 요일의 것인지 한 번에 읽어 둔다. 요일 이야기가 없는 가게면 null이다. menu는 견적이 쓰는 가격표(offers)이고, raw는 거기서 「1인」을 떼기 전에 적힌 이름이다
function weekOf(canon,menu){
  const goods=menu.map(row=>{
    const text=row.item.normalize('NFKC'),list=/주\s?\d\s?회/.test(text)?[]:found(text),sure=strict(list);
    return {row,list,on:onOf(text,sure),name:without(text,sure),...(sure.length<list.length?{wide:{on:onOf(text,list),name:without(text,list),kin:list.some(t=>t.loose>1)}}:{})};
  });
  // 「화목 필라테스」의 화목은 나머지 이름이 같은 상품이 또 있을 때만, 「숙박 일」의 일은 그 상품에 다른 요일을 적은 것이 있을 때만 요일로 본다
  const read=goods.map((g,i)=>g.wide?.name&&goods.some((o,j)=>j!==i&&(g.wide.kin?o.on&&o.name===g.wide.name:o.name===g.wide.name||o.wide?.name===g.wide.name))?{...g,...g.wide}:g);
  const lines=priceRows(canon).flatMap(v=>{
    const good=read.find(g=>(g.row.raw||g.row.item)===v.item),text=both(v.line),src=good?both(good.row.item):text,list=strict(found(src)),own=good&&src===good.row.item?good:{on:onOf(src,list,!good),name:without(src,list)};
    const feast=FEAST.test(text),on=feast&&!own.on.includes('h')?own.on+'h':own.on;
    return !on||!COSTS.test(text)||EVEN.test(text)&&!SOME.test(text)||!good&&ASIDE.test(text)?[]:[{on,listed:!!good,about:feast?own.name.replace(FEASTS,''):own.name}];
  });
  const plain=read.filter(g=>!g.on),dated=read.filter(g=>g.on);
  if(!dated.length&&!lines.length)return null;
  // 「주말 사진 30만원」처럼 한 번만 나온 말은 상품 이름이 아닐 수 있다
  const names=[...plain,...dated].map(g=>g.name),others=names.filter((n,i)=>n.length>1&&!NAMELESS.test(n)&&(i<plain.length||names.indexOf(n)<i));
  return {read,plain,dated,lines,others};
}
const goodOf=(week,row)=>week.read.find(g=>g.row.item===row.item);
// 이름이 name인 상품이 날마다 어느 값인지 [{on, item, price}]. 다른 상품의 이름이 적힌 줄은 그 상품의 것이고, 어느 상품인지 적지 않은 줄은 이 상품의 것이기도 하다
function spread(week,name){
  const hits=week.lines.filter(v=>{
    if(v.listed&&v.about===name)return false;
    const hit=week.others.filter(n=>v.about.includes(n)),longest=Math.max(0,...hit.map(n=>n.length));
    return hit.length?hit.includes(name)&&name.length===longest:!v.listed||NAMELESS.test(v.about)||name.includes(v.about);
  });
  const days=[...week.dated.filter(g=>g.name===name).map(g=>({on:g.on,item:g.row.item,price:g.row.price})),...hits.map(v=>({on:v.on,item:'',price:null}))];
  // 날마다 같은 값이지만 공휴일은 뺀다고 적은 상품의 공휴일 값은 모른다
  return days.some(r=>/x/.test(r.on)&&/0/.test(r.on))&&!days.some(r=>r.on.includes('h'))?[...days,{on:'h',item:'',price:null}]:days;
}
// 적지 않은 요일. 평소 값(base)이 있으면 그것이고, 「평일 가족사진」과 「토요일 가족사진」뿐이면 일요일 값은 모른다
const left=(days,base)=>{const on=[...'0123456'].filter(d=>!days.some(r=>r.on.includes(d))).join('');return on?[{on,item:base?base.row.item:'',price:base?base.row.price:null}]:[];};
// 가격표의 상품(row)이 날마다 어느 값인지. 평소 값 그대로인 날은 넣지 않는다
function daysOf(week,row){
  const g=goodOf(week,row),days=g?spread(week,g.name):[],base=week.plain.find(p=>p.name===g?.name);
  return !days.length||!g.on?days:[...days,...left(days,base)];
}
/* 손님의 글에서 고른 상품(row)의 요일 값. 손님은 「토요일에 가족사진이요」라고만 하므로 그 상품의 요일 값을 함께 낸다.
   「토요일 가족사진」이라고 그대로 적었으면 그 상품에 said를 달아, 화면이 적은 이름을 먼저 두고 받는 날을 옮길 때만 바꾸게 한다. 다른 요일의 값이 없는 상품(「일요일 특가 세트」)이면 옮길 데가 없다 */
function daysFor(week,row,text){
  const said=same(text);
  if(row){
    const g=goodOf(week,row),days=daysOf(week,row);
    if(!g.on||!said.includes(same(row.item)))return days;
    return spread(week,g.name).length>1||week.plain.some(p=>p.name===g.name)?days.map(r=>r.item===row.item?{...r,said:true}:r):[];
  }
  // 평일과 주말로만 나눠 적은 상품은 앞에서 하나로 고르지 못한다. 요일을 뺀 이름이 글에 그대로 있으면 그 상품이다
  const all=[...new Set(week.dated.map(g=>g.name))].filter(n=>n.length>1&&said.includes(n)),names=all.filter(n=>!all.some(m=>m!==n&&m.includes(n))),[name]=names;
  if(names.length!==1)return [];
  const days=spread(week,name);
  return [...days,...left(days,week.plain.find(p=>p.name===name))];
}
// 평소 값이 있는 상품 가운데 날에 따라 값이 다른 것. 사장님이 품목을 손으로 적었을 때 화면이 쓴다
const variesOf=week=>week.plain.map(g=>({item:g.row.item,days:daysOf(week,g.row)})).filter(v=>v.days.length);

// 쉬는 날: 장부의 공휴일 표에, 2026년부터 온 국민이 쉬는 노동절과 제헌절의 대체공휴일을 더한다
const MORE=['05-01','07-17'],weekday=day=>new Date(day).getUTCDay(),weekend=day=>weekday(day)%6===0,OFF=new Map();
function holidays(year){
  if(!OFF.has(year)){
    const off=new Set(offDays(year));
    for(const d of MORE){let day=year+'-'+d;off.add(day);if(weekend(day)){do day=shift(day,1);while(weekend(day)||off.has(day));off.add(day);}}
    OFF.set(year,off);
  }
  return OFF.get(year);
}
// 화면에는 올해부터 세 해 치를 준다. 돌잔치나 예식 촬영은 해를 넘겨 예약하기도 한다
const isOff=day=>holidays(day.slice(0,4)).has(day),restDays=today=>/^\d{4}-/.test(today||'')?[0,1,2].flatMap(n=>[...holidays(String(+today.slice(0,4)+n))]).sort():[];
// 그날의 값(들). 공휴일 값을 따로 적지 않았으면 그 요일의 값(「금,토」)이고, 없거나 평일 값이면 일요일과 같게 본다. 화면의 solio-day-price.mjs와 같은 규칙이다
function rowsOn(days,date){
  const on=d=>days.filter(r=>r.on.includes(d)),d=String(weekday(date)),own=()=>on(d).filter(r=>![...'1234'].every(k=>r.on.includes(k)));
  return isOff(date)&&(on('h').length||d%6)?on('h').length?on('h'):own().length?own():on('0'):isOff(shift(date,1))&&on('e').length?on('e'):on(d);
}
/* 받는 날에 이 상품(row)의 값이 가격표에 따로 있으면 {item, price}, 얼마인지 모르면 price가 null이고, 평소 값 그대로면 null이다. 사장님이 「주말 가족사진」을 골랐으면 고른 대로 둔다 */
function onDate(week,row,date){
  const g=week&&goodOf(week,row),rows=g&&!g.on?rowsOn(daysOf(week,row),date):[];
  return !rows.length?null:rows.length>1||!rows[0].price?{item:'',price:null}:rows[0].price===row.price?null:{item:rows[0].item,price:rows[0].price};
}
// 그날 그 값으로 권해도 되는 상품인가
function sells(week,row,date){
  const g=week&&goodOf(week,row);
  if(!g)return true;
  return g.on?rowsOn(daysOf(week,row),date).every(r=>r.item===row.item):!onDate(week,row,date);
}
module.exports={weekOf,daysFor,variesOf,restDays,onDate,sells,daysIn,dayOnly};
