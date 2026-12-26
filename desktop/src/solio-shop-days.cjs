'use strict';

// 요일마다 값이 다른 가게(2026-12-25). 가격표에 적은 요일(「주말 가족사진」, 「숙박 평일(월~목)」, 「주말 추가금 5만원」)을 읽어 상품마다 어느 날에 어느 값인지 낸다.
// 새 문의는 화면(solio-day-price.mjs)이 글에서 읽은 날로 고르고, 견적을 만들 때는 본체가 받는 날로 한 번 더 견준다(onDate).
// 값이 다른 것은 알지만 얼마인지 모르는 날은 price가 null이다. 평소 값을 주말 값이라고 하지 않는다
const {priceRows}=require('./solio-order-shop.cjs');
const {same,found,strict,onOf,without,apart,NAMELESS,LEVY,FEAST,FEASTS,SOME,tale,both,change,namesIn,mark,unmark,narrow,shift,weekday,isOff,restDays}=require('./solio-day-words.cjs');

// 가격표의 상품과 줄이 어느 요일의 것인지 한 번에 읽어 둔다. 요일 이야기가 없는 가게면 null이다. menu는 견적이 쓰는 가격표(offers)이고, raw는 거기서 「1인」을 떼기 전에 적힌 이름이다
function weekOf(canon,menu){
  // 「평일반」과 「주말반」은 요일마다 값이 다른 한 상품이 아니라 따로 파는 반이다
  const goods=menu.map(row=>{
    const tales=[],text=row.item.normalize('NFKC').replace(/\s*\(([^()]*)\)/g,(all,note)=>tale(note)?(tales.push(note),''):all),list=/주\s?\d\s?회/.test(text)||apart(text)?.rest===''?[]:found(text),sure=strict(list);
    return {row,list,tales,on:onOf(text,sure),name:without(text,sure),...(sure.length<list.length?{wide:{on:onOf(text,list),name:without(text,list),kin:list.some(t=>t.loose>1)}}:{})};
  });
  // 「화목 필라테스」의 화목은 나머지 이름이 같은 상품이 또 있을 때만, 「숙박 일」의 일은 그 상품에 다른 요일을 적은 것이 있을 때만 요일로 본다
  const read=goods.map((g,i)=>g.wide?.name&&goods.some((o,j)=>j!==i&&(g.wide.kin?o.on&&o.name===g.wide.name:o.name===g.wide.name||o.wide?.name===g.wide.name))?{...g,...g.wide}:g);
  // 요일을 적은 상품과, 값이 달라진다고 적은 줄. about은 요일과 띄어쓰기를 걷은 글이다
  const lines=priceRows(canon).flatMap(v=>{
    const good=read.find(g=>(g.row.raw||g.row.item)===v.item);
    // 「출장비 별도, 주말 촬영료 50,000원」은 이름과 값 꼴이어도 상품이 아니라 요금 이야기다
    if(!good||good.on&&unmark(mark(good.row.item)).raw.includes(',')&&!read.some(g=>g!==good&&g.name===good.name)){
      const got=change(v.line,v.ask,v.lead,v.own);
      // of는 「가족사진 25만 원 (평일 기준)」의 괄호가 붙은 상품이다. 그 괄호는 그 상품만의 이야기다
      return got?[{...got,about:v.of?same(v.of):got.parts.map(s=>without(s,strict(found(s)))).join('\u0002')}]:[];
    }
    if(good.tales.length)return good.tales.flatMap(note=>{const got=change(note,false,false,true);return got?[{...got,parts:[''],core:0,about:good.name}]:[];});
    const src=both(good.row.item),list=strict(found(src)),own=src===good.row.item?good:{on:onOf(src,list),name:without(src,list)},feast=FEAST.test(both(v.line)),on=feast&&!own.on.includes('h')?own.on+'h':own.on;
    return on?[{on,listed:true,parts:[''],core:0,about:feast?own.name.replace(FEASTS,''):own.name}]:[];
  });
  const plain=read.filter(g=>!g.on),dated=read.filter(g=>g.on);
  if(!dated.length&&!lines.length)return null;
  // 「주말 사진 30만원」처럼 한 번만 나온 말은 상품 이름이 아닐 수 있다
  const names=[...plain,...dated].map(g=>g.name),others=names.filter((n,i)=>n.length>1&&!NAMELESS.test(n)&&(i<plain.length||names.indexOf(n)<i));
  return {read,plain,dated,lines:lines.map(v=>({...v,...reach(v,others,plain)}))};
}
/* 값이 달라진다는 줄이 어느 상품의 것인가. 줄에 적힌 상품(only)만이고, 어느 상품인지 적지 않았으면 뺀 상품(out) 말고 모두다.
   「주말 추가금 5만원(프로필은 3만원)」은 모든 상품의 값이 달라지고, 「주말 5만원 추가 (가족사진만)」은 가족사진만이다 */
function reach({about,parts,core,listed},others,plain){
  const {yes,out}=namesIn(about,others),at=h=>about.slice(0,h.at).split('\u0002').length-1,rest=[...out].reduce((s,n)=>s.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:제외|빼고|말고)','g'),''),about);
  const all=core>=0&&!yes.some(h=>at(h)<=core)&&yes.every(h=>SOME.test(parts[at(h)]));
  return {out,only:yes.length&&!all?new Set(yes.map(h=>h.n)):null,loose:!listed||NAMELESS.test(rest)||LEVY.test(rest)&&!plain.some(g=>g.name===about)};
}
const goodOf=(week,row)=>week.read.find(g=>g.row.item===row.item);
// 이름이 name인 상품이 날마다 어느 값인지 [{on, item, price}]. 다른 상품의 이름이 적힌 줄은 그 상품의 것이고, 어느 상품인지 적지 않은 줄은 이 상품의 것이기도 하다
function spread(week,name){
  const hits=week.lines.filter(v=>v.listed&&v.about===name||v.out.has(name)?false:v.only?v.only.has(name):v.loose||name.includes(v.about));
  return [...week.dated.filter(g=>g.name===name).map(g=>({on:g.on,item:g.row.item,price:g.row.price})),...hits.map(v=>({on:v.on,item:'',price:null}))];
}
// 적지 않은 요일(rest). 평소 값(base)이 있으면 그것이고, 「평일 가족사진」과 「토요일 가족사진」뿐이면 일요일 값은 모른다
const left=(days,base)=>{const on=[...'0123456'].filter(d=>!days.some(r=>r.on.includes(d))).join('');return on?[{on,item:base?base.row.item:'',price:base?base.row.price:null,rest:true}]:[];};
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

// 그날의 값(들). 공휴일 값을 따로 적지 않았으면 그 요일의 값(「금,토」)이고, 없거나 평일 값이면 일요일과 같게 본다. 화면의 solio-day-price.mjs와 같은 규칙이다
function rowsOn(days,date){
  const on=d=>narrow(days.filter(r=>r.on.includes(d))),d=String(weekday(date)),own=()=>on(d).filter(r=>![...'1234'].every(k=>r.on.includes(k)));
  const rows=isOff(date)&&(on('h').length||d%6)?on('h').length?on('h'):own().length?own():on('0'):isOff(shift(date,1))&&on('e').length?on('e'):on(d);
  if(!isOff(date)||!rows.some(r=>r.on.includes('x')))return rows;
  // 「금토(공휴일 제외)」는 공휴일에 없는 줄이다. 그런 줄을 빼고 다시 골라, 적어 둔 값이 남지 않으면 얼마인지 모른다(gone)
  const rest=rowsOn(days.filter(r=>!r.rest&&!r.on.includes('x')),date);
  return rest.length?rest:[{on:'h',item:'',price:null,gone:true}];
}
/* 받는 날에 이 상품(row)의 값이 가격표에 따로 있으면 {item, price}, 얼마인지 모르면 price가 null이고, 평소 값 그대로면 null이다. 그날의 값이 가격표에 아예 없으면 none을 단다.
   요일을 적은 상품(「주말 가족사진」)은 받는 날이 그날이면 고른 대로 두고, 아니면 그날의 상품을 낸다. 목요일의 「숙박 평일」을 토요일로 옮기면 이름도 함께 바뀌어야 해서, 값이 같아도 dated를 달아 낸다.
   beside는 한 견적에 든 상품들이다. 목요일에 들어와 이틀을 묵는 견적에는 「숙박 평일」과 「숙박 금토」가 함께 선다. 하나라도 받는 날의 것이면 나머지는 다른 날의 것이라 그대로 두고, 하나도 아니면 어느 줄이 어느 날인지 몰라, 고칠 값 없이 beside의 첫 줄에서만 알린다 */
function onDate(week,row,date,beside=[]){
  const g=week&&goodOf(week,row);
  if(!g)return null;
  const rows=rowsOn(spread(week,g.name),date),fits=x=>x.on?rows.some(r=>r.item===x.row.item):!rows.length,kin=beside.map(o=>goodOf(week,o)).filter(x=>x?.name===g.name);
  if(fits(g)||kin.length>1&&(kin.some(fits)||kin[0]!==g))return null;
  const base=week.plain.find(p=>p.name===g.name),to=rows[0]||base?.row||{none:true},dated=g.on?{dated:true}:{};
  if(rows.length>1||kin.length>1||!to.price)return {item:'',price:null,...dated,...(to.none||to.gone&&!base?{none:true}:{})};
  return !g.on&&to.price===row.price?null:{item:to.item,price:to.price,...dated};
}
// 요일을 적은 줄(「주말할증」)인데 받는 날이 그날이 아닌가. 토요일 견적을 월요일로 옮기면 주말할증은 빠져야 한다
function astray(week,row,date){
  const g=week&&goodOf(week,row);
  return !!g?.on&&!rowsOn([{on:g.on,item:row.item,price:row.price}],date).length;
}
// 그날 그 값으로 권해도 되는 상품인가. 요일을 적은 상품은 그날의 줄이 모두 그 상품일 때만이다. 「주말 추가금」이 함께 걸린 날의 값은 하나로 정해지지 않는다
function sells(week,row,date){
  const g=week&&goodOf(week,row);
  if(!g)return true;
  return g.on?rowsOn(daysOf(week,row),date).every(r=>r.item===row.item):!onDate(week,row,date);
}
module.exports={weekOf,daysFor,variesOf,restDays,onDate,astray,sells};
