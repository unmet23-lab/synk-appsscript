'use strict';

const {moneyTokens}=require('./office-page-money.cjs');
// Interpret only labelled, owner-supplied conditions. A customer's suggested
// amount, an approximate price or an unrecognised calendar never opens a slot.
const pad=n=>String(n).padStart(2,'0');
const lines=s=>String(s||'').normalize('NFKC').split(/[;\n]/).map(v=>v.trim()).filter(Boolean);
// 가격 칸은 사장님이 편한 대로 적는다: 「가족사진 25만 원」, 「1호 4만3천원」, 「1호 43,000」, 「1호 ₩43,000」, 「가족사진(250,000원)」. 줄 끝이 값 하나로 딱 떨어지면 「이름 43,000원」으로 맞춰 읽고,
// 「부터」나 「부가세 별도」가 붙었거나 「20~30만 원」처럼 값이 하나로 서지 않는 줄은 적힌 그대로 둔다. 조건을 떼고 값만 읽지 않는다
const PRICED=/^(.{1,48}?)(?:\s*:\s*|\s+)(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})\s*원$/;
const SIZE=/^(?:\d{1,3}(?:호|인|인분|장|구|cm|ml|g|kg)|[특대중소]형?|미니|도시락)?$/i,SIZED=/\s*(?:\d{1,3}\s*(?:호|인분?|장|구|cm|ml|g|kg)|[특대중소]형?|미니)$/i;
const TERM=/요일|주말|평일|휴일|당일|급행|이상|이하|초과|미만|[자인개장]당/;
// 상품 칸이 비었을 때 이름으로 보지 않는 말. 상품이 아니라 조건이거나 따로 받는 돈이다
const APART=/약$|대략|정도|추가|할인|예약금|계약금|보증금|선금|잔금|배송|배달|택배|출장|포장|부가세|vat|수수료|성수기|비수기|야간|연장|취소|환불|최소|최대/i;
// 「원」 없이 끝난 값. 네 자리가 안 되거나 끝이 00이 아닌 맨 숫자(「달력 2027」, 「명함 200」)는 값으로 보지 않는다
const BARE=/(^|[\s:(]|[가-힣)](?=\d+\s*[만천]))(\d{1,3}(?:,\d{3}){1,2}|\d{2,5}00|\d{1,4}\s*만(?:\s*(?:\d{1,3}\s*천|\d{3,4}|\d,\d{3}))?|\d{1,3}\s*천(?:\s*\d{3})?)(?=\)?$)/;
// 값을 바꾸지 않는 덧말: 「문구 포함」, 「(부가세 포함)」, 「1호 43,000원 (2~3인)」
const WITH=/^[^\d()]{0,16}(?<![미불])포함$/;
const RULE=/^(?:영업시간|휴무일|최소 준비시간|시간당 제작 한도|하루 제작 한도|별칭)\s*:/;
const NOTE=/\s*(?:\([^\d()]{0,16}(?<![미불])포함\)|,\s*[^\d(),]{0,16}(?<![미불])포함|(?<=\d\s*호.*)\(\s*\d{1,2}(?:\s*[~-]\s*\d{1,2})?\s*(?:인분?|인용|cm)\s*\))$/i;
function tidy(line,only,goods=[]){
  if(RULE.test(line))return line;
  const s=line.replace(/^(?:[-*•·▪]\s*|\d{1,2}[.)]\s+)/,'').replace(/[\s,.!]+$/,'').replace(NOTE,'').replace(/\\(?=\s*\d)/g,'₩')
    .replace(/(\d{1,3})\.(\d)\s*만(?=\s*원?\)?$)/,'$1$2천').replace(BARE,'$1$2원').replace(/\s*\(\s*([₩\d][\d,만천\s]*원?)\s*\)$/,' $1');
  const sum=moneyTokens(s).at(-1),before=sum?s.slice(0,sum.start):'';
  if(!sum?.value||sum.end!==s.length||/[~〜∼]\s*$|\d\s*[-–—]\s*$|\d\s*[만천억원]|\d,\d{3}|\d{4}\s*[,/|]/.test(before))return line;
  let name=before.replace(/\s*[-–—=]\s*$/,'').trimEnd();
  // 「마카롱 개당 2,500원」과 「마카롱 1개 2,500원」은 하나의 값이다. 상품 칸에 그 이름 그대로 있으면 이름으로 둔다
  if(!goods.includes(flat(name)))name=name.replace(/(?:^|\s+)(?:(?:1|한)\s*)?[개장]\s*당$|\s+(?:1|한)\s*개$/,'');
  // 파는 것이 하나뿐인 가게는 값만 적거나(「25만 원」) 크기만 적는다(「1호 43,000원」)
  if(only&&/^(?:(?:기본\s*)?(?:가격|단가|요금|금액)\s*:?)?$/.test(name))name=only;
  else if(only&&/^\d{1,2}\s*호\s*:?$/.test(name))name=only+' '+name;
  const neat=name+' '+sum.value.toLocaleString('ko-KR')+'원';
  return PRICED.test(neat)?neat:line;
}
// 첫 할 일의 가격 칸은 한 줄이라 쉼표나 빗금으로 이어 적는다. 조각마다 「가게 상품(크기) 값」이나 「… 추가금 값」으로 온전하고 상품으로 시작할 때만 나눈다.
// 조건(주말, 10개 이상, 부가세 별도)이나 상품 칸에 없는 이름이 하나라도 끼면 그 줄은 통째로 둔다
const COMMA='(?<!\\d),|,(?!\\d{3}(?!\\d))',CUTS=[COMMA,COMMA+'|[/|•·▪]',COMMA+'|[/|•·▪]|(?<=원)\\s+'].map(s=>new RegExp(s));
function priceLines(canon){
  const products=lines(canon.products),goods=[...new Set(products.flatMap(v=>[...v.split(/[,、]/),...v.split(/[,、/]/)]).map(flat).filter(Boolean))];
  const one=products.length===1&&goods.length===1?products[0].replace(/[\s,、/]+$/,''):'',only=one.length<=40&&!RULE.test(one)?one:'';
  // 추가금은 레터링이거나 상품 칸에도 적힌 것(토퍼)만 안다. 토요일이나 크리스마스 추가금은 모르는 조건이다
  const whole=(name,first)=>name.endsWith('추가금')?!first&&!TERM.test(name)&&['레터링',...goods].some(g=>name===g||name===g+'추가금'):
    !goods.length?!TERM.test(name)&&!APART.test(name):goods.some(g=>{const at=name.indexOf(g),head=name.slice(0,Math.max(0,at));
      return at>=0&&!TERM.test(head)&&!APART.test(head)&&SIZE.test(name.slice(at+g.length).replace(/^(?:세트|박스|상자|묶음|패키지|코스)/,''));});
  return lines(canon.pricing).flatMap(line=>{
    for(const cut of CUTS){
      const parts=line.split(cut).map(v=>v.trim()).filter(v=>v&&!WITH.test(v)).map(v=>tidy(v,only,goods));
      // 「딸기 케이크 1호 42,000원, 2호 52,000원」의 2호는 딸기 케이크 2호다. 크기만 떨어져 나온 이름으로 다른 상품에 값을 붙이지 않는다
      parts.forEach((v,i)=>{const size=PRICED.exec(v)?.[1].trim(),base=i&&PRICED.exec(parts[i-1])?.[1].trim();
        if(size&&SIZE.test(flat(size))&&SIZED.test(base||'')&&base.replace(SIZED,''))parts[i]=base.replace(SIZED,'')+' '+v;});
      const names=parts.map(v=>flat(PRICED.exec(v)?.[1]||''));
      // 한 이름이 다른 이름을 품으면(가족사진, 가족사진 주말) 어느 값인지 갈리므로 나누지 않는다
      if(parts.length>1&&names.every((name,i)=>name&&whole(name,!i)&&!names.some((other,j)=>j!==i&&name.includes(other))))return parts;
    }
    return [tidy(line,only,goods)];
  });
}
const flat=s=>s.replace(/\s+/g,'');
// 가게 업무의 「영업시간」에 저장한 값(solio-shop-hours.cjs가 canon.hours에 줄로 싣는다). 그 이름이 있으면 이것만 보고, 가게 정보에 글로 적어 둔 옛 줄이나 업무 폴더의 표와 견주지 않는다
const savedRule=(canon,name)=>lines(canon?.hours).find(v=>v.startsWith(name+':'))?.slice(name.length+1).trim()||'';
// 값이 적힌 추가금의 이름(레터링, 토퍼). 주문 글이 그것을 부탁하면 기본값만으로 금액을 셈하지 않는다
const feeNames=canon=>priceLines(canon).map(v=>/^(.{1,48}?)\s*추가금[\s:]+(?!0\s*원|없음|무료)\S/.exec(v)?.[1]).filter(Boolean).map(flat);
const key=s=>require('node:crypto').createHash('sha256').update(flat(s)).digest('hex').slice(0,32);
const extras=/할인|쿠폰|추가|옵션|토퍼|배달|별도|두\s*종류|각각|씩|여러|다른|빼고|제외/;
// Preserve only bounded menu lookup keys from unquoted, non-lettering text.
function menuHints(text){
  const keys=new Set(),aliases=new Set();
  for(const part of text.split(/[^가-힣a-zA-Z \t]+/)){
    const words=[];
    for(const word of part.split(/[ \t]+/)){
      if(!word)continue;
      if(word.length>36){words.length=0;continue;}
      const base=word.replace(/케이크[가-힣]*$/,'');
      if(base)words.push(base);
      if(words.length>6)words.shift();
      if(base!==word){
        for(let i=0;i<words.length;i++)keys.add(key(words.slice(i).join('')));
        words.length=0;
      }else if(aliases.size<96)aliases.add(key(base));
      if(keys.size>96)return {keys:[],overflow:true};
    }
  }
  return {keys:[...new Set([...keys,...aliases])],extra:extras.test(text)};
}
const menu=s=>[...new Set(lines(s).flatMap(v=>v.split(/[,、/]/)).map(v=>v.trim())
  .filter(v=>/^[가-힣a-zA-Z ]{1,36}케이크$/.test(v)))];
const validDay=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const validTime=s=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const minute=(date,time)=>Date.parse(date+'T'+time+':00Z')/60000;
const oddQuantity=/(?:[-−–—~～∼〜‐―]\s*\d+|\d+[.,]\d+)\s*(?:개|판)|(?:개|판)\s*(?:반|에서|내지|또는|혹은|이?나\s*(?:\d|한|두|세|네|다섯))|(?:\d+|한|두|세|네|다섯)\s*(?:에서|내지|또는|혹은|이?나|[-−–—~～∼〜‐―])\s*(?:\d+|한|두|세|네|다섯)\s*(?:개|판)/;
function calendar(f,today){
  const d=/^(?:(\d{4})년 )?(\d{1,2})월 (\d{1,2})일$/.exec(f.date);
  const t=/^(?:(오전|오후|아침|저녁|낮) )?(\d{1,2})시(?: (\d{1,2})분)?$/.exec(f.time);
  const date=d?[d[1]||today.slice(0,4),pad(d[2]),pad(d[3])].join('-'):'';
  const hour=t&&(t[1]?Number(t[2])%12+(/저녁|오후|낮/.test(t[1])?12:0):+t[2]);
  const doubtful=t&&t[1]&&(+t[2]<1||+t[2]>12||/낮|저녁/.test(t[1])&&+t[2]>=10&&+t[2]!==12||
    /아침|저녁/.test(t[1])&&+t[2]===12);
  return {date,time:t&&!doubtful?pad(hour)+':'+pad(t[3]||0):''};
}
function shopNote(note,text,{canon={},facts,tables={},today,nowHHmm,orderRules=canon.orderRules}={}){
  if(!note)return null;
  const now=new Date();
  today ||= [now.getFullYear(),pad(now.getMonth()+1),pad(now.getDate())].join('-');
  nowHHmm ||= now.toTimeString().slice(0,5);
  const f={...note.fields},warnings=[],menus=menu(canon.products);
  const unquoted=String(text||'').normalize('NFKC').split(/^\s*(?:>|From:|보낸 사람:|On .*wrote:)/im)[0]
    .replace(/["'“‘「][^"'”’」\n]*["'”’」]/g,' ');
  const query=unquoted.replace(/(?:문구|레터링|글씨)\s*:[^/,\n;，]*/g,' ');
  const tokens=query.split(/[\s,:，]+/);
  const hints=note.hints;
  const hit=s=>hints?hints.keys.includes(key(s)):tokens.includes(s);
  const matched=menus.filter(v=>(!hints&&flat(query).includes(flat(v)))||hit(v.replace(/\s*케이크$/,'')));
  if(hints?.overflow)warnings.push('주문 원문에서 메뉴를 확인해 주세요.');
  for(const line of lines(canon.products)){
    const pair=/^별칭:\s*([가-힣a-zA-Z]{1,16})\s*=\s*(.+)$/.exec(line);
    if(!pair||!hit(pair[1]))continue;
    if(!menus.includes(pair[2]))warnings.push('메뉴 별칭을 확인해 주세요.');
    else if(!matched.includes(pair[2]))matched.push(pair[2]);
  }
  const builtin=f.flavor&&flat(f.flavor.replace(/\s*케이크$/,''));
  const compound=matched.length===1&&builtin&&flat(matched[0].replace(/\s*케이크$/,'')).includes(builtin)&&
    !menus.some(v=>flat(v)===flat(f.flavor));
  if(matched.length>1||matched.length&&f.flavor&&!compound&&!matched.some(v=>flat(v)===flat(f.flavor)))
    warnings.push('메뉴가 여러 개로 읽혀 종류를 확인해 주세요.');
  else if(matched.length===1)f.flavor=matched[0];
  if(hints?.flavorReply&&(!f.flavor||!hints.flavorReply.includes(key(f.flavor.replace(/\s*케이크$/,'')))))
    warnings.push('회신에 적힌 종류를 가게 메뉴와 대조해 주세요.');
  if(f.flavor&&menus.length&&!menus.some(v=>flat(v)===flat(f.flavor)))warnings.push('가게 메뉴와 종류를 대조해 주세요.');
  const {date,time}=calendar(f,today);
  if(f.time&&!validTime(time))warnings.push('오전과 오후를 확인해 주세요.');
  if(f.date&&(!validDay(date)||date<today||date===today&&time&&time<=nowHHmm))
    warnings.push('수령일이나 시각이 지났거나 불분명합니다. 연도와 시간을 다시 확인해 주세요.');
  const rules=[...lines(canon.products),...lines(canon.oneLiner),...priceLines(canon)];
  // plain: 콜론 없이 「레터링 추가금 3,000원」으로 적은 값도 읽는다
  function rule(name,plain=false){
    const own=savedRule(canon,name);
    if(own)return own;
    const choices=rules.filter(v=>v.startsWith(name+':')||plain&&v.startsWith(name+' ')&&!/^[\s:]*(?:0\s*원|없음|무료)$/.test(v.slice(name.length)))
      .map(v=>v.slice(name.length+1).trim()).map(v=>plain?v.replace(/^:\s*/,''):v);
    const value=facts?.get(name)?.value;
    if(value)choices.push(value);
    if(new Set(choices).size>1||choices.includes(''))warnings.push(name+' 기준을 확인해 주세요.');
    return choices[0]||'';
  }
  // 콜론 없는 꼴은 레터링이 있는 주문에서만 읽는다. 레터링이 없는 주문의 값과 안내는 전과 같다
  const lettered=!!f.lettering&&f.lettering!=='없음',letteringFee=()=>rule('레터링 추가금',lettered);
  const off=rule('휴무일'),hours=rule('영업시간'),prep=rule('최소 준비시간'),capacity=rule('시간당 제작 한도');
  const daily=rule('하루 제작 한도');
  const dayLimit=Number(/^([1-9]\d{0,3})\s*개$/.exec(daily)?.[1]||0);
  if(daily&&!dayLimit)warnings.push('하루 제작 한도를 확인해 주세요.');
  const limit=Number(/^([1-9]\d{0,2})\s*개$/.exec(capacity)?.[1]||0);
  let lead=Number(/^(\d{1,3})\s*시간$/.exec(prep)?.[1]??-1);
  if(capacity&&!limit||prep&&lead<0)warnings.push('제작 한도와 최소 준비시간을 확인해 주세요.');
  const applied=[];
  if(orderRules?.unavailable)warnings.push('저장된 공방 기준을 읽지 못했습니다. 기준을 확인해 주세요.');
  if(orderRules?.planUnavailable)warnings.push('사업계획서를 읽지 못했습니다. 가게 조건을 확인하고 다시 정리해 주세요.');
  if(!orderRules?.planUnavailable&&orderRules?.leadHours!=null){
    if(prep&&lead!==orderRules.leadHours){
      warnings.push('사업계획서의 최소 준비시간과 내 공방 기준이 다릅니다. 예약 조건을 확인해 주세요.');
      lead=-1;
    }else{
      lead=orderRules.leadHours;
      applied.push('최소 준비시간 '+lead+'시간');
    }
  }
  if(!orderRules?.planUnavailable&&orderRules?.freeLetters!=null){
    const free=orderRules.freeLetters;
    const extra=letteringFee();
    // A fixed zero price and a finite free allowance disagree, as do
    // a fixed positive charge and a positive free allowance.
    if(extra&&(free>0||!/^(?:[1-9]\d{0,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})\s*원$/.test(extra))){
      warnings.push('사업계획서의 레터링 추가금과 무료 기준을 먼저 대조해 주세요.');
    }else if(lettered){
      const n=[...new Intl.Segmenter('ko',{granularity:'grapheme'}).segment(f.lettering)].length;
      if(n>free)warnings.push('레터링이 '+n+'자로 무료 기준 '+free+'자를 넘습니다. 추가 비용을 확인해 주세요.');
      else applied.push('레터링 '+n+'자 (무료 '+free+'자까지)');
    }
  }
  let deadline=0;
  if(validDay(date)){
    const closed=off.split(/[,/\s]+/).filter(Boolean);
    if(closed.some(v=>!validDay(v)&&!/^(?:[일월화수목금토]요일|없음|연중무휴)$/.test(v)))
      warnings.push('휴무일 표기를 확인해 주세요.');
    if(closed.includes(date)||closed.includes('일월화수목금토'[new Date(date).getUTCDay()]+'요일'))warnings.push('휴무일입니다.');
    if(validTime(time)){
      deadline=minute(date,time)-Math.max(0,lead)*60;
      if(lead>0&&deadline<minute(today,nowHHmm))warnings.push('최소 준비시간이 부족합니다.');
      const [a,b,...rest]=hours.split(/\s*[~-]\s*/);
      if(hours&&(!validTime(a)||!validTime(b)||rest.length||a>time||b<=time))warnings.push('영업시간을 확인해 주세요.');
      if(tables.예약가능?.length){
        // Spreadsheet clocks may use H:MM. Apply the same rule to both actual and proposed orders.
        const clock=value=>/^\d:\d\d$/.test(value)?'0'+value:value;
        const windows=tables.예약가능.filter(r=>r.날짜===date).map(r=>({
          start:clock(r.시작),end:clock(r.종료),open:r.예약창==='공개'
        }));
        const hit=windows.filter(r=>r.start<=time&&time<r.end);
        if(hit.length!==1||!hit[0].open||windows.some(r=>!validTime(r.start)||!validTime(r.end)||r.start>=r.end))
          warnings.push('공개된 예약 시간을 확인할 수 없습니다.');
      }
    }
  }
  const count=Number(/^([1-9]\d{0,2})\s*개$/.exec(f.count)?.[1]||0);
  if(f.count&&!count||oddQuantity.test(unquoted))
    warnings.push('정확한 주문 수량을 확인해 주세요.');
  if(limit&&count>limit)warnings.push('시간당 제작 한도를 넘습니다.');
  if(dayLimit&&count>dayLimit)warnings.push('하루 제작 한도를 넘습니다.');
  let amount=0;
  if(f.flavor&&f.size&&count&&menus.includes(f.flavor)){
    const item=flat(f.flavor+f.size);
    const rows=priceLines(canon).filter(v=>flat(v).includes(item));
    const price=rows.length===1&&/^(.+?)\s*:?\s+([1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})\s*원$/.exec(rows[0]);
    if(price&&flat(price[1])===item)amount=Number(price[2].replace(/,/g,''))*count;
    const extra=letteringFee();
    if(amount&&extra&&lettered){
      if(/^(?:0|[1-9]\d{0,7}|[1-9]\d{0,2}(?:,\d{3}){1,2})\s*원$/.test(extra))
        amount+=parseInt(extra.replace(/,/g,''),10)*count;
      else amount=0;
    }
    if(hints?.extra||extras.test(unquoted)||feeNames(canon).some(name=>name!=='레터링'&&flat(query).includes(name)))amount=0;
  }
  const review=!!(note.review||warnings.length);
  return {fields:f,date,time,count,amount:review?0:amount,limit,dayLimit,deadline,warnings,review,...(applied.length?{applied}:{})};
}
module.exports={shopNote,savedRule,menu,PRICED,priceLines,feeNames,validDay,minute,oddQuantity,menuHints};
