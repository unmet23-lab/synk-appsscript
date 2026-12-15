'use strict';
// Pure, local interpretation of a first job. Only the seller supplies a rate.
const C=require('./solio-design-common.cjs');
const {types,topics,text:t}=require('./solio-practice-text.cjs');
function check(ok,code='VALUE'){if(!ok)throw C.fail(code)}
function exact(value,names){
  check(value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===names.length&&names.every(n=>Object.hasOwn(value,n)));
}
function line(v,size,multi=false){
  if(multi&&typeof v==='string')v=v.replace(/[\p{Zl}\p{Zp}]/gu,'\n').replace(/\p{Cf}/gu,'');
  check(typeof v==='string'&&v.length<=size&&v.isWellFormed()&&!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(multi?v.replace(/[\t\r\n]/g,''):v));
  C.assertNoSecret(v);
  return v.trim().normalize('NFC');
}
const aliases={
  brand:['상호','회사명','상호명','업체명','브랜드','브랜드명','가게명','brand','company','business name'],
  industry:['업종','분야','업태','업종명','industry','sector'],
  product:['상품','품목','상품명','주요 상품','서비스명','서비스','제품','제품명','product','service'],
  price:['단가','기준 단가','판매가','금액','단가(원)','가격','요금','price','unit price'],
  target:['고객','대상','주요 고객','주요 고객층','고객층','대상 고객','타깃','target','audience']
};
const names=new Map(Object.entries(aliases).flatMap(([k,all])=>all.map(s=>[s.replace(/\s/g,''),k])));
const nameOf=s=>names.get(s.replace(/[\s*#-]/g,'').toLowerCase());
const cleanPrice=s=>{
  const m=s.match(/^(?:₩\s*)?([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3})+)\s*(만)?\s*원?$/u);
  if(!m)return null;
  const price=Number(m[1].replace(/,/g,''))*(m[2]?10000:1);
  return price>0&&price<=1e9?price:null;
};
function csv(row){
  const cells=[];let q=false,value='';
  for(let i=0;i<row.length;i++){
    const c=row[i];
    if(c==='"'){
      if(q&&row[i+1]==='"'){value+='"';i++}else q=!q;
    }else if((c===','||c==='\t')&&!q){cells.push(value.trim());value=''}
    else value+=c;
  }
  if(q)return [];
  return [...cells,value.trim()];
}
function parse(cmd){
  exact(cmd,['op','text']);
  const text=line(cmd.text,8000,true);
  check(text);
  const entries={brand:new Set(),industry:new Set(),product:new Set(),price:new Set(),target:new Set()};
  const conflicts=new Set();
  function apply(k,v){
    if(!k||!v)return;
    if(k==='price')v=cleanPrice(v);
    if(!v||String(v).length>64||typeof v==='string'&&/^[=+@]|https?:\/\/|\S+@\S+\.\S+|01[016789][- .]?\d{3,4}[- .]?\d{4}/iu.test(v)){conflicts.add(k);return}
    entries[k].add(v);
    if(entries[k].size>1)conflicts.add(k);
  }
  const rows=text.split(/[\r\n]+/).filter(s=>s.trim());
  const keys=csv(rows[0]).map(nameOf);
  if(keys.filter(Boolean).length>=2){
    for(const row of rows.slice(1)){
      const values=csv(row);
      if(keys.length!==values.length){keys.filter(Boolean).forEach(k=>conflicts.add(k));continue}
      keys.forEach((k,i)=>apply(k,values[i]));
    }
  }else{
    for(const row of rows){
      const fields=row.replace(/[|;·,/](?=\s*([^|;·,/:\n=：\t]{1,28})[:=：\t])/gu,(sep,label)=>nameOf(label)?'\n':sep);
      for(const field of fields.split('\n')){
        const pair=field.match(/^\s*([^:=：\t]{1,28})[:=：\t]\s*(.*)$/);
        if(pair){apply(nameOf(pair[1]),pair[2].trim());continue}
        const parts=csv(field);
        if(parts.length===2&&nameOf(parts[0]))apply(nameOf(parts[0]),parts[1]);
      }
    }
  }

  const profile={},missing=[];
  for(const k of Object.keys(entries)){
    profile[k]=!conflicts.has(k)&&entries[k].size===1?[...entries[k]][0]:k==='price'?null:'';
    if(!profile[k])missing.push(k);
  }
  return {profile,missing,conflicts:[...conflicts]};
}
function day(s){
  return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
}
const one=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
const measure=u=>/^[가-힣a-zA-Z]{1,8}$/u.test(u)&&!['원','만원','년','월','시','분'].includes(u);
const toneOK=s=>['plain','polite','warm'].includes(s);
function category(industry,product){
  const direct=types.find(x=>x.industry===industry);
  if(direct)return direct;
  // Only explicit industry names and specific, unambiguous aliases infer a rate unit.
  const hits=types.filter(x=>x.aliases.split('|').some(term=>{
    if(industry)return industry.toLowerCase()===term.toLowerCase();
    return product===term||['케이크','꽃다발','도시락','영상','번역','통역','사진','영어 회화'].includes(term)&&product.endsWith(' '+term);
  }));
  return hits.length===1?hits[0]:null;
}
const commonUnits=new Set([...types.map(x=>x.unit),'건','회차','세션','마리','부','인','팀','분량','개월','달','대','통','상자','팩','봉','평','박스','시간','장','인분','시간대','분','일','회']);
// Classify spans on the original string. No deletion may turn a second
// quantity into the only quantity. A typed total is an explicit choice.
function interpret(text,unit,manual){
  const dates=new Set(),changes=new Set(),amounts=[];
  const used=Array(text.length);
  let partialDate=false,uncertain=false,budget=false;
  const scan=(re,kind,visit)=>{
    for(const m of text.matchAll(re)){
      const start=m.index,end=start+m[0].length;
      if(used.slice(start,end).some(Boolean))continue;
      if(visit&&visit(m,start,end)===false)continue;
      used.fill(kind,start,end);
    }
  };
  const until=()=>{partialDate=true};
  scan(/(?<!\d)(?:0\d{1,2}[ .-]\d{3,4}[ .-]\d{4}|1[568]\d{2}-\d{4})(?!\d)/gu,'contact');
  const dateToken=m=>{dates.add([m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'))};
  scan(/(?<!\d)(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/gu,'date',dateToken);
  scan(/(?<!\d)(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/gu,'date',dateToken);
  // A calendar month may refer to an earlier purchase. Never infer a day
  // from the next count. With a typed total, ask about timing separately.
  let monthOnly=false;
  scan(/(?<!\d)\d{4}\s*년\s*\d{1,2}\s*월/gu,'month',()=>{
    monthOnly=true;if(manual===null)uncertain=true;
  });
  scan(/(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d/gu,'clock');
  scan(/[가-힣]+(?:동|로|길|리|동\d+가|로\d+길)\s+\d{1,5}-\d+(?=$|[,.\s]|번지|에서|으로|로|에)/gu,'address',(m,i,end)=>
    !/^\s*(?:개|편|회|시간|장|박|대|명|건|인분|권|벌|종|쪽|세트|점)/u.test(text.slice(end)));
  scan(/(?:평점|리뷰|별점|만족도)\s*\d+(?:\.\d+)?\s*점|(?:평점|리뷰|별점|만족도|버전|배속|배율|규격|윈도우|모델명|모델|[A-Za-z]+)(?:은|는|이|가)?\s*(?:v\s*)?\d+\.\d+(?=\s|이고|인\s|$)/giu,'spec');
  scan(/(?:구독자|조회수|팔로워)(?:은|는|이|가)?\s*\d+(?:\.\d+)?(?:만|천|억)(?:명|회)?(?!원)/gu,'audience');
  scan(/(?<![\d.])\d+(?:\.\d+)?\s*(?:인치|배속|배율|cm|mm|GB|TB|kg|센티미터|해상도|픽셀)/giu,'spec');
  scan(/(?:[A-Za-z]+|아이폰|갤럭시)\d+(?:만)?(?=$|\s|[.,])/gu,'model');
  scan(/(?:₩\s*)?\d[\d,.]*\s*(?:만|천|억)?\s*원|\d[\d,.]*\s*(?:만|천|억)(?=에|이|으|까|이하|미만|\s|$)/gu,'budget',()=>{budget=true});
  scan(/\d{1,2}\s*월\s*\d{1,2}\s*일|(?<![\d.,])\d{1,2}\s*\/\s*\d{1,2}(?!\d)|(?<![\d.,])\d{1,2}\s*\.\s*\d{1,2}(?=\s*(?:마감|까지|납기|배송|촬영|예정|부터|에|로))/gu,'partial',until);
  scan(/(?:\d+\s*(?:일|주|시간)|하루|이틀|사흘)\s*(?:이내|내로|내|안에|뒤|후|까지)|\d+\s*일(?:에|자|날|부터|로\s*예약)|(?<![가-힣])(?:(?:금주|차주)\s*(?=까지|마감|희망|중|안에|납기|납품|로|에|월요일|화요일|수요일|목요일|금요일|토요일|일요일|가능|예정)|(?:다음\s*주|내일|모레|이번\s*주)(?=$|[^가-힣]|까지|마감|희망|에|로|중|안에))|\d+\s*주(?:간|동안)/gu,'deadline',until);
  scan(/(?:수정 횟수|수정|시안 변경)(?:은|는|을|를)?\s*[:：]?\s*(\d{1,5})\s*(?:회|번)|(\d{1,5})\s*(?:회|번)\s*(?:까지\s*)?수정/gu,'change',m=>{changes.add(Number(m[1]||m[2]))});
  scan(/(\d+)\s*박\s*(\d+)\s*일/gu,'length',(m,start)=>{
    if(Number(m[1])+1!==Number(m[2]))return false;
    if(['박','일'].includes(unit))amounts.push({n:Number(m[unit==='박'?1:2]),u:unit,start});
  });
  if(!['분','명','인','인분'].includes(unit))scan(/\d+\s*분(?=$|[\s,.?!]|짜리|으로|으로만|만|로|정도|길이|분량|영상|내외)/gu,'duration');
  // A self-introduction can distinguish an age from equipment when billed in another unit.
  if(unit!=='대')scan(/(?<!\d)[1-9]0\s*대\s*(?:대상|(?:직장인|학생|주부|회사원|자영업자|프리랜서)(?:입니다|인데|이고|예요))(?=\s|[.,!?]|$)/gu,'age');
  const units=[...new Set([...commonUnits,unit].filter(Boolean))].sort((a,b)=>b.length-a.length).join('|');
  const suffix=/^(?:$|[^가-힣]|씩|만|도|의|에|당|과|와|은|는|이|가|을|를|로|으로|부터|까지|에서|정도|짜리|분량|기준|하고|또는|더|견적|가격|신청|요청|부탁|주문|가능|필요|원해|입니다|인데|예요|이요|요|나|랑|이나|이랑|쯤)/u;
  const recurrent=/(?:일주일|하루|(?<![가-힣])(?:주|월|달|개월|매주|매일|매달|매월|격주|주당|한달))\s*(?:에|마다|당)?\s*$/u;
  scan(new RegExp('([0-9][0-9,.]*)\\s*('+units+')','gu'),'quantity',(m,start,end)=>{
    const n=/^(?:[1-9]\d{0,3}|1,000)$/.test(m[1])?Number(m[1].replace(',','')):0;
    const prev=text.slice(0,start),next=text.slice(end);
    if(!suffix.test(next)||!n||m[2]==='대'&&n%10===0&&n>=10&&n<100||
      /[-−~〜～–—]\s*$/u.test(prev)||recurrent.test(prev)||/^씩/u.test(next)){
      uncertain=true;return;
    }
    amounts.push({n,u:m[2],start});
  });
  // A bare number, an unknown unit or a second count cannot silently disappear.
  scan(/\d+/gu,'unclassified',()=>{uncertain=true});
  if(new RegExp('(?:^|[^가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|서너|몇)\\s*(?:'+units+'|판|묶음|팩|켤레)(?:$|[^가-힣]|랑|나|와|과|만|도|을|를|이|로|씩|에)','u').test(text))uncertain=true;
  const periodic=/(?<![가-힣])(?:매주|매일|매달|매월|격주|주당|달마다|월마다|주마다|날마다|월별|주별|월간)/u;
  if(amounts.length&&periodic.test(text.replace(/(?:매일|매주)\s*(?:쓰는|사용하는|쓰던|사용하던)\s/gu,' ')))uncertain=true;
  const typed=manual!==null;
  const single=amounts.length===1&&!uncertain;
  const mismatch=amounts.some(a=>a.u!==unit)&&(!typed||single);
  const conflict=typed&&single&&amounts[0].n!==manual;
  const qty=conflict||mismatch?null:typed?manual:single?amounts[0].n:null;
  return {dates,changes,partialDate,monthOnly,budget,qty,mismatch,ambiguous:uncertain||amounts.length>0};
}
function quote(cmd){
  exact(cmd,['op','brand','industry','product','price','qty','unit','tone','terms','inquiry']);
  const brand=line(cmd.brand,64),product=line(cmd.product,64),industry=line(cmd.industry,64);
  const terms=line(cmd.terms,240),inquiry=line(cmd.inquiry,1200,true);
  check(![terms,brand,industry,product].some(x=>/(?:01[016789][- .]?\d{3,4}[- .]?\d{4}|\S+@\S+\.\S+|https?:\/\/)/iu.test(x)));
  const chosen=line(cmd.unit,8);
  const {tone,price}=cmd;
  check((!chosen||measure(chosen))&&toneOK(tone)&&(price===null||one(price,1e9))&&(cmd.qty===null||one(cmd.qty,1000)));
  const type=category(industry,product);
  const fill=(s,data)=>s.replace(/\{(\w+)\}/g,(_,k)=>data[k]);
  const flags=[],questions=[];
  const warn=(message,prompt)=>{flags.push(message);if(prompt&&!questions.includes(prompt))questions.push(prompt)};
  const unit=chosen||type?.unit||'';
  const {dates,changes,partialDate,monthOnly,budget,qty,mismatch,ambiguous}=interpret(inquiry,unit,cmd.qty);
  const date=!partialDate&&dates.size===1&&day([...dates][0])?[...dates][0]:'';
  const revisions=changes.size===1&&[...changes][0]<=100?[...changes][0]:null;
  if(!product)warn(t.missingProduct);
  if(!unit)warn(t.unknownUnit,t.askUnit);
  if(mismatch)warn(t.unitMismatch,t.askUnit);
  if(!one(qty,1000))warn(ambiguous?t.quantityConflict:t.qtyMissing,unit?fill(t.askQty,{unit}):t.askUnit);
  if(!price)warn(t.amountMissing,t.noRate);
  if(budget||/₩|할인|부가세\s*(?:포함|별도)|예산|단가\s*[:=]?\s*\d/u.test(inquiry))warn(t.uncertainPrice,t.amountCheck);
  if(dates.size&&!date||partialDate)warn(t.invalidDate,t.askSchedule);
  else if(monthOnly&&!date)questions.push(t.askSchedule);
  if(changes.size&&revisions===null||/수정\s*(?:\d+\s*(?:~|[-–])|무제한)/u.test(inquiry))warn(t.revisionConflict,t.askRevision);
  const ready=flags.length===0,total=ready?price*qty:null;
  const data={brand,product,qty,unit,terms,date,count:revisions,price:price?.toLocaleString('ko-KR')+'원',total:total?.toLocaleString('ko-KR')+'원'};
  // Specific replies are prewritten. Never echo the inquiry or infer the seller's approval.
  const topic=type&&topics[type.industry];
  const addressed=topic&&topic.tokens.split('|').some(group=>group.split('&').every(word=>inquiry.includes(word)));
  if(type||!questions.length)questions.push(addressed?topic.reply:type?.question||t.generic);
  const conditions=[date?fill(t.date,data):'',revisions!==null?fill(t.revisions,data):'',ready&&terms?fill(t.neutralTerms,data):''].filter(Boolean);
  const clarification=questions.join(' ');
  const answer=ready?fill(brand?t[tone==='plain'?'reply':tone]:t.noReply,data):'';
  return {industry:industry||type?.industry||'',unit,qty,price,total,date,revisions,questions,flags,ready,
    quote:ready?[fill(brand?t.quote:t.unbranded,data),...conditions].join('\n'):clarification,
    reply:[answer,...conditions,clarification].filter(Boolean).join('\n'),
    intro:ready?fill(brand?t.intro:t.noIntro,data):clarification};
}
module.exports={parse,quote,check,exact,line,measure,one,toneOK,day};

