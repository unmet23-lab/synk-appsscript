'use strict';

// Interpret only labelled, owner-supplied conditions. A customer's suggested
// amount, an approximate price or an unrecognised calendar never opens a slot.
const {daysIn,spans,apart,dated,mark,unmark,hide,after,shifts,limits,errand,FEAST,TIMES}=require('./solio-day-words.cjs');
const pad=n=>String(n).padStart(2,'0');
const lines=s=>String(s||'').normalize('NFKC').split(/[;\n]/).map(v=>v.trim()).filter(Boolean);
// 가격 칸은 사장님이 편한 대로 적는다: 「가족사진 25만 원」, 「1호 4만3천원」, 「가족사진 ₩250,000」, 「가족사진(250,000원)」.
// 가격 칸의 모든 줄이 상품 칸에 적힌 이름(과 크기)에 값 하나씩일 때만 「가족사진 250,000원」으로 맞춰 읽는다. 이름과 조건의 뜻은 짐작하지 않는다.
// 한 줄이라도 모르는 말이 있으면 새로 맞춰 읽지 않는다. 「주말 가족사진 30만원」을 못 읽고 「가족사진 25만원」만 읽으면 주말 손님에게 25만 원을 말한다.
// 그때는 전부터 읽던 대로, 「이름 숫자원」으로 또박또박 적은 줄만 그 이름과 값이다
const PRICED=/^(.{1,48}?)(?:\s*:\s*|\s+)(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})\s*원$/;
// 상품 이름 뒤에 붙는 크기: 1호, 4인, 200매, 10개, 2시간, 5m, 소, 미니
const UNIT='(?:호|인분?|장|매|부|구|개입?|판|세트|박스|상자|팩|병|송이|조각|시간|분|회|[cm]?m|ml|k?g)',EACH='(?:개|장|매|벌|권|부|병|잔|캔|통|판|대|건|곡|컷|팀|명|인분?|회|송이|다발|조각|마리|켤레|그릇|접시|세트|박스|상자|묶음|팩|봉지|자루|시간)',SIZE=new RegExp('^(?:\\d{1,4}'+UNIT+'|1'+EACH+'|[특대중소]형?|미니|도시락)?$','i'),SIZED=new RegExp('(?:\\s*\\d{1,4}\\s*'+UNIT+'|\\s+(?:[특대중소]형?|미니))$','i');
// 숫자로 적은 줄을 쉼표에서 나눌 때 전부터 쓰던 크기
const PLAIN=/^(?:\d{1,3}(?:호|인|인분|장|구|cm|ml|g|kg)|[특대중소]형?|미니|도시락)?$/i;
// 값에 이미 든 것을 알리는 덧말(「보정 포함」, 「배송비와 부가세 포함」)만 걷는다. 모르는 말이 섞이거나(「주말 한정, 부가세 포함」) 추가금을 따로 셈하는 레터링이면 여쭌다
const INCLUDED=/^(?:(?:부가(?:가치)?세|vat|세금|(?:배송|택배|배달|출장|포장|재료|교재|설치|시공|디자인|인쇄|제작|촬영|대여|자재)비?|보정본?|원본|파일|인화|액자|앨범|의상|소품|헤어|메이크업|시안|수정|상자|박스|케이스|쇼핑백|봉투|리본|음료|커피|케어|제거|코팅|로고|각인|자수|프린트|용지|편집|자막|음악|공기밥|주차|장비|도구|상담|픽업)(?:[\s,·/&]|와|과|및)*){1,5}포함$/i;
const RULE=/^(?:영업시간|휴무일|최소 준비시간|시간당 제작 한도|하루 제작 한도|별칭)\s*:/;
// 이름 안에서 값 뒤에 빗금이나 쉼표가 이어지면(「6구 12,000원 / 보냉백 2,000원」) 여러 상품이 뭉친 줄이다
const MIXED=/\d\s*(?:[만천]\s*원?|원)\s*[,~/|•·▪ᆞ・]/;
// 요일에 붙어 그날 값이 달라진다는 말, 나머지 날을 부르는 말
const LIFTS=new RegExp(`추가|할증|가산|인상|할인|별도|문의|협의|상이|다르|다릅|다름|달라|웃돈|[+%]|퍼센트|더(?![가-힣])|${TIMES}`),USUAL=/^(?:기본|평소|평상시|그외|나머지)(?:요일|날)?$/;
// 글 끝의 값: 250,000 · 25만 · 4만 3천 · 4만 3,000 · 4.3만 · 3천 · 3천500
const WON=/^(.*?)(₩ ?)?(?:(\d{1,3}(?:,\d{3}){1,2}|\d{1,9})|(\d{1,4}|\d{1,2},\d{3}) ?만(?: ?(\d) ?천(?: ?(\d{3}))?| ?(\d{3,4}|\d,\d{3}))?|(\d{1,3})\.(\d) ?만|(\d{1,3}) ?천(?: ?(\d{3}))?)( ?원)?$/;
const num=s=>Number((s||'0').replace(/,/g,''));
// 하나의 값이라는 표시는 여러 꼴로 적는다: 「12,000원/장」, 「12,000원(1장)」, 「장당 12,000원」, 「한 장에 12,000원」. 모두 「1장 12,000원」으로 맞춘다
const AFTER=new RegExp('^(.*\\d ?[만천]? ?원?) ?(?:/ ?(?:1 ?)?('+EACH+')|\\( ?(?:[1한] ?)?('+EACH+')(?: ?당| ?기준)? ?\\))$'),BEFORE=new RegExp('^(|.*[\\s(]|.*[가-힣)](?=1))(?:(?:[1한] ?)?('+EACH+') ?당|[1한] ?('+EACH+')(?: ?에| ?기준)?)\\)?$');
const single=(s,find)=>{const m=find.exec(s);return m?{s:m[1],unit:m[2]||m[3]}:{s,unit:''};};
// 손님이 서로 바꾸어 쓰는 세는 말
const ALIKE=[['장','매','벌'],['권','부'],['박스','상자'],['봉지','봉','팩'],['판','홀','통'],['잔','컵'],['개','ea','EA','pcs','PCS','갠']],alike=(a,b)=>a===b||ALIKE.some(g=>g.includes(a)&&g.includes(b)),COUNTED=new RegExp('\\d ?('+EACH+')(?! ?(?:입|들이|세트|묶음|박스|상자|팩))','g');
// 상품 이름의 「1장」을 이름과 단위로 가른다. 「30장 이상 1장」이나 「추가 1인」처럼 조건이 붙은 이름, 얼마나 자주인지를 적은 이름(「영어 과외 (주 1회)」, 「정기 청소 분기 1회」), 같은 것을 센 수가 또 있는 이름(「명함 100장 장당 500원」)은 그대로 둔다
const eachOf=item=>{const {s,unit}=single(item.normalize('NFKC').trim(),BEFORE),name=s.replace(/[ :=(–—-]{1,40}$/,'');return unit&&name&&![...name.matchAll(COUNTED)].some(m=>alike(m[1],unit))&&(name.match(/\(/g)||[]).length===(name.match(/\)/g)||[]).length&&!/이상|이하|미만|초과|이내|부터|까지|추가|할인|(?:^|[\s(])(?:\d{1,2}\s?|[매격한일]\s?)?(?:주일?|월|달|개월|년|일|연|하루|분기|반기|학기|주말|평일)(?:에|당|간|마다|별)?$|(?:^|[\s(])(?:최초|첫|단|딱|총|각|매|약|선착순)$/.test(name)?{name,per:unit}:null;};
// 한 조각을 이름과 값으로 가른다. 글이 값으로 끝나지 않으면(「25만원부터」) null이다. 이름은 적힌 그대로 돌려주고, 상품인지는 부르는 쪽이 상품 칸과 대 본다
function priced(line,goods){
  // 「게임 코인 1만 9,000원」의 이름이 상품 칸에 「게임 코인 1만」으로 있으면 9,000원이다
  const exact=PRICED.exec(line);
  if(exact&&goods.includes(flat(exact[1])))return {name:exact[1].trim(),price:num(exact[2])};
  const s=line.replace(/\s+/g,' ').replace(/^(?:[-*•·▪] ?|\d{1,2}(?:\) ?|\. ))/,'').replace(/[ ,.!]{1,20}$/,'').replace(/\\(?= ?\d)/g,'₩')
    // 「(부가세 포함)」과 「1호 43,000원 (2~3인)」의 괄호는 값을 바꾸지 않는다. 「1호 (43,000원)」의 괄호는 값이다
    .replace(/ ?\(([^()]{1,40})\)$/,(all,note,at,text)=>{
      const before=text.slice(0,at),said=note.trim();
      if(INCLUDED.test(said)||/^\d{1,2}(?: ?[~-] ?\d{1,2})? ?(?:인분?|인용|cm)$/.test(said)&&/\d ?호/.test(before))return '';
      return WON.exec(said)?.[1]===''&&!/[\d만천원] ?$/.test(before)?' '+said:all;
    });
  const last=single(s,AFTER),m=WON.exec(last.s);
  if(!m)return null;
  const [,head,sign,digits,ten,thousand,rest,tail,whole,tenth,thousands,after,won]=m;
  // 「원」도 쉼표도 없는 맨 숫자는 00으로 끝날 때만 값이다(「달력 2027」, 「명함 200」). 이름에 바로 붙은 점과 빼기(「.5만 원」, 「-5만 원」)는 이름과 값을 가르는 표시가 아니다
  if(digits&&!sign&&!won&&!digits.includes(',')&&!/^[1-9]\d{1,4}00$/.test(digits)||/[.·]$|(?:^| )[-–—]$/.test(head))return null;
  const price=digits?num(digits):ten?num(ten)*10000+num(thousand)*1000+num(rest)+num(tail):whole?num(whole)*10000+num(tenth)*1000:num(thousands)*1000+num(after);
  const said=head.replace(/[ .·:=–—-]{1,40}$/,''),first=last.unit?{s:said,unit:last.unit}:single(said,BEFORE),name=first.s.replace(/[ :=(–—-]{1,40}$/,'');
  return {name:[/^(?:기본 ?)?(?:가격|단가|요금|금액)$/.test(name)?'':name,first.unit&&'1'+first.unit].filter(Boolean).join(' '),price,colon:/: ?$/.test(head)};
}
// 「증명사진 4장 20,000원, 1장 3,000원」의 1장은 더 뽑는 값일 수 있어, 앞의 크기와 단위가 같고 수와 값이 함께 커질 때만 같은 상품의 크기로 본다. 케이크 호수는 큰 것부터 적기도 한다.
// 수로 적은 크기와 말로 적은 크기(도시락, 미니)가 이어지는 것은 케이크뿐이다
const grows=(a,b)=>{
  const x=/(\d+)\s*(\D+)$/.exec(a.name),y=/^(\d+)\s*(\D+)$/.exec(b.name);
  return x&&y?x[2]===y[2]&&(y[1]-x[1])*(b.price-a.price)>0&&(y[2]==='호'||+y[1]>+x[1]):!x&&!y||(x||y)[2]==='호';
};
// 가격 칸은 한 줄이라 쉼표나 빗금으로 이어 적는다. 통째로 한 상품의 값이 아니면(「가족사진 25만원 (보정, 부가세 포함)」은 하나다) 나눠 보고, 조각마다 「가게 상품(크기) 값」이나 「… 추가금 값」으로 온전할 때만 나눈다.
// 조건(주말, 10개 이상, 부가세 별도)이나 상품 칸에 없는 이름이 하나라도 끼면 그 줄은 통째로 둔다
const COMMA='(?<!\\d),|,(?!\\d{3}(?!\\d))',BAR='|/(?! ?(?:1 ?)?'+EACH+' ?(?:$|[/|,、]))|[|•·▪ᆞ・]',CUTS=['(?!)',COMMA,COMMA+BAR,COMMA+BAR+'|(?<=원)\\.?\\s+(?!/ ?(?:1 ?)?'+EACH+' ?(?:$|[/|,、]))'].map(s=>new RegExp(s));
// 가격 칸의 줄마다 { line, item, price }. 상품의 값으로 서지 않는 줄은 적힌 글(line)만 있다
function priceRows(canon){
  // 가게 업무에 이름과 단가를 나눠 등록한 품목은 글로 합쳐 다시 풀지 않는다. 가격 칸이 한 줄인지도 사장님이 적은 글로만 센다
  const given=canon.priceList,typed=lines(given?given.typed:canon.pricing);
  // 상품 칸의 「딸기 케이크 1호, 2호」에서 떨어져 나온 2호는 상품 이름이 아니다. 「딸기 케이크, 도시락」의 도시락은 상품이다
  const named=list=>list.filter((v,i)=>!SIZE.test(flat(v))||/^(?:미니|도시락)$/.test(flat(v))&&!SIZED.test(list[i-1]||''));
  const products=lines(canon.products),pick=f=>[...new Set(products.flatMap(v=>[/[,、]/,/[,、/]/].flatMap(cut=>f(v.split(cut)))).map(flat).filter(Boolean))],listed=pick(v=>v),goods=pick(named);
  // 파는 것도 가격 칸도 하나뿐인 가게는 값만 적거나(「25만 원」) 크기만 적는다(「1호 4만원, 2호 5만원」). 가격이 여러 줄이면 어느 것의 크기인지 모른다
  // 「평일 촬영, 주말 촬영」은 요일만 다른 한 상품이다
  const kinds=new Map(products.flatMap(v=>v.split(/[,、/]/)).map(v=>apart(v.trim())?.rest??v.trim()).filter(Boolean).map(v=>[flat(v),v]));
  const sole=listed.length===1&&listed[0].length<=40&&!RULE.test(products[0])?products[0].replace(/[\s,、/]+$/,''):listed.length>1&&kinds.size===1?[...kinds.values()][0]:'',alone=apart(sole)?.rest||sole;
  const only=listed.length===1&&typed.filter(v=>!RULE.test(v)&&!/^\S+ ?추가금/.test(v)&&!daysIn(v)).length===1?sole:'';
  // 이름 없이 값만 있거나 크기만 있는가. 상품 칸에 적힌 말(도시락)이면 크기가 아니라 상품이다
  const bare=name=>SIZE.test(flat(name))&&!goods.includes(flat(name));
  // 「딸기 케이크 1호 4만원, 도시락 1만5천원」의 도시락이 따로 파는 도시락 케이크일 수 있으면 앞 상품의 크기로 잇지 않는다
  const other=(base,name)=>name.length>1&&goods.some(g=>g!==flat(base)+name&&(g.startsWith(name)||!/\d/.test(name)&&g.includes(name)));
  // 상품 칸의 이름이거나, 거기에 크기만 더한 이름인가. 추가금은 레터링이거나 상품 칸에도 적힌 것(토퍼)만 안다. 주말이나 급행 추가금은 모르는 조건이다
  const fee=(name,goods)=>['레터링',...goods].some(g=>name===g||name===g+'추가금');
  const fits=(name,first,pool=goods)=>name.endsWith('추가금')?!first&&fee(name,goods):
    pool.some(g=>name.startsWith(g)&&SIZE.test(name.slice(g.length).replace(/^(?:세트|박스|상자|묶음|패키지|코스)/,'').replace(/^\((.{1,8})\)$/,'$1')));
  // 이미 「이름 숫자원」이면 적힌 그대로 둔다. 주문 창구는 추가금을 「레터링 추가금:」으로 찾으므로 붙여 쓴 것은 띄우고 쌍점은 남긴다
  const write=(said,v,raw)=>{
    const name=said.replace(/(\S)추가금$/,'$1 추가금'),neat=name+(v.colon?': ':' ')+v.price.toLocaleString('ko-KR')+'원',m=PRICED.exec(raw);
    return m&&name===said&&flat(m[1])===flat(name)||!PRICED.test(neat)?raw:neat;
  };
  // 한 줄을 맞춰 읽은 줄들. 못 알아들었으면 null이다
  const read=line=>{
    if(RULE.test(line)||INCLUDED.test(line))return [line];
    for(const cut of CUTS){
      const parts=line.split(cut).map(v=>v.trim()).filter(v=>v&&!INCLUDED.test(v)),got=parts.map(v=>priced(v,goods));
      if(!parts.length||!got.every(Boolean))continue;
      const alone=!!only&&got.every(v=>bare(v.name)||v.name.endsWith('추가금'));
      let base=alone?only:'';
      const names=got.map((v,i)=>{
        // 「딸기 케이크 1호 42,000원, 2호 52,000원」의 2호는 딸기 케이크 2호다
        if(!alone&&!bare(v.name))base=SIZED.test(v.name)?v.name.replace(SIZED,''):'';
        else if(!base||i&&!grows(got[i-1],v)||other(base,flat(v.name)))base='';
        return (base&&bare(v.name)?base+' '+v.name:v.name).trim();
      }),keys=names.map(flat);
      // 한 이름이 다른 이름을 품으면(가족사진, 가족사진 주말) 어느 값인지 갈리므로 나누지 않는다
      if(keys.every((name,i)=>name&&fits(name,parts.length>1&&!i)&&!keys.some((k,j)=>j!==i&&name.includes(k))))return got.map((v,i)=>write(names[i],v,parts[i]));
    }
    return null;
  };
  /* 요일마다 값을 달리 적은 줄: 「가족사진 25만 원, 주말 30만 원」, 「파티룸 평일 10만원 / 주말 15만원」, 「가족사진 25만원(주말 30만원)」, 「스냅 20만원, 주말 5만원 추가」. 줄이나 {line, near, said}로 준다.
     요일만 적은 값은 바로 앞 상품의 것이다(near). 앞에 요일 없는 상품이 둘 이상이면(「가족사진 25만원, 스냅 20만원, 주말 30만원」) 누구의 값인지 몰라 적힌 그대로(said) 두고, 그날의 값은 여쭌다 */
  const weekly=(line,up)=>{
    if(RULE.test(line)||!daysIn(line)&&!FEAST.test(line))return null;
    const text=mark(linked(line));
    for(const cut of CUTS){
      const parts=text.split(new RegExp(cut.source+'|\uE1FF')).map(unmark).filter(v=>v.text&&!INCLUDED.test(v.text)),got=parts.map((v,i)=>part(v,parts[i-1]));
      const rows=got.length&&got.every(Boolean)&&chain(got,{...up});
      if(rows)return rows;
    }
    return null;
  };
  // 「주말 가족사진·프로필 5만원 추가」처럼 상품 이름을 나란히 적은 자리에서는 나누지 않는다
  const linked=line=>line.replace(/\s*[,、/|·•▪ᆞ・]\s*/g,(all,at,src)=>{
    const a=flat(src.slice(0,at)),b=flat(src.slice(at+all.length));
    return goods.some(g=>a.endsWith(g))&&goods.some(g=>b.startsWith(g))?hide(all):all;
  });
  // 한 조각: 상품과 요일의 값이거나, 값이 달라진다는 말(「주말 5만원 추가」)이나 값이 붙는 날(「평일 기준」), 값과 무관한 요일 이야기(「일요일 휴무」)다
  const part=({raw,text:typed,own},past)=>{
    // 요일을 차례로 적은 줄의 「금 12만원」과 「일 휴무」는 금요일과 일요일이다. 「월 10만원」은 한 달 값일 수 있다
    const text=typed.replace(/^([화수목금토일])(?=\s*:?\s*(?:\d[\d,.]*\s*[만천원]|휴무|쉼))/,(d)=>d==='일'&&!/토/.test(past?.text||'')?d:d+'요일');
    const days=spans(text).length>0,tail=days?after(text):null,v=priced(tail?tail.head:text,goods),whole=!CUTS[2].test(raw);
    if(days&&LIFTS.test(text)||FEAST.test(text))return whole?{row:{said:v?.name.endsWith('추가금')?write(v.name,v,text):text,note:own&&limits(text,true),own}}:null;
    // 값이 아닌 요일 이야기는 뜻을 가려 여쭌다(ask). 「일요일 휴무」는 값과 무관하고, 「주말은 전화 주세요」는 그날의 값을, 「평일 기준」은 나머지 날의 값을 모른다는 말이다. 뜻을 모르는 말이면 모든 날을 여쭌다
    // 「주말 가족사진」뿐이면 뒤의 값과 떨어진 조각이라 무슨 말인지 모른다
    if(!v)return days&&whole&&(errand(text)||!/\d/.test(text.replace(/\d{1,2}(?::\d\d|\s*(?:시간?|분|명|인|개|팀))/g,'')))&&!fits(flat(apart(text)?.rest||''),false,[...goods,...kinds.keys()])?{row:{said:text,ask:true,note:own&&limits(text,true),own}}:null;
    const name=!tail?v.name:spans(v.name).length?v.name+'('+tail.day.trim()+')':v.name+' '+tail.day,run=!days&&apart(name,true),day=run&&!run.rest&&run.day.length>1?run:apart(name);
    // 「일요일 휴무, 가족사진 25만원」의 휴무는 상품에 붙은 말이 아니다. 쉼표에서 나눠 본다
    return day&&(!day.on||day.no&&!whole)?null:{text,own,v,rest:day?day.rest:name,day,tail:tail&&!spans(v.name).length?tail.day:''};
  };
  const chain=(got,up)=>{
    let base='',head=null,mine=false;
    const rows=[],seen=[],last=new Map(),goodsAt=got.flatMap((g,i)=>g.row||!flat(g.rest)||USUAL.test(flat(g.rest))||g.rest.endsWith('추가금')?[]:[i]);
    // 「25만원/30만원 (평일/주말)」은 두 값을 차례로 부른 것이다. 어느 값이 어느 날의 것인지 짝짓지 않고 여쭌다
    if(got.some((g,i)=>i&&g.tail&&!flat(g.rest)&&/[1-4]/.test(g.day.on)&&/[06]/.test(g.day.on)))return null;
    // 「가족사진 25만 원, 프로필 10만 원 (평일)」의 평일은 마지막 상품만의 날이 아닐 수 있다. 적은 값이 모두 그날의 것이라고 본다
    const end=goodsAt.at(-1),{tail,v:sold}=got[end]||{};
    if(tail&&goodsAt.length>1&&got.every((g,i)=>i===end||!g.day)&&goodsAt.filter(i=>flat(got[i].rest)===flat(sold.name)).length<2)got.splice(end,1,{...got[end],rest:sold.name,day:null},{row:{said:tail.trim(),ask:true}});
    // 「평일 가족사진 25만 원, 프로필 10만 원」처럼 맨 앞에만 요일을 적은 줄의 요일은 머리말일 수 있다. 다른 요일 이야기가 없으면 모두 그날의 것이라고 본다
    const top=got[goodsAt[0]]?.day;
    if(top&&!top.last&&goodsAt.length>1&&got.every((g,i)=>i===goodsAt[0]||!g.day&&!(g.row&&shifts(g.row.said))))head=top;
    // 「평일 가족사진 25만 원, 프로필 10만 원, 주말 가족사진 30만 원, 프로필 13만 원」처럼 같은 상품들을 요일마다 되풀이해 적었으면, 앞에 적은 요일이 다음 요일까지 이어진다
    const turns=goodsAt.filter(i=>got[i].day),turn=n=>goodsAt.filter(i=>i>=turns[n]&&i<(turns[n+1]??got.length)).map(i=>flat(got[i].rest)).join('|');
    const again=turns.length>1&&turns[0]===goodsAt[0]&&goodsAt.length>turns.length&&turns.every((i,n)=>!got[i].day.last&&!got[i].tail&&turn(n)===turn(0));
    for(const [i,{row,text,own,v,rest,day:said}] of got.entries()){
      // 「가족사진 25만 원 (평일 기준), 프로필 10만 원」의 괄호는 가족사진의 것이고, 여러 상품을 적은 줄의 맨 끝 괄호는 모두의 것이다
      if(row){const {note,...said}=row;rows.push(!up.full?{...said,lead:true}:note&&(goodsAt.length<2||goodsAt.at(-1)>i)?{...said,of:flat(up.full)}:said);continue;}
      const name=flat(rest),usual=!said&&USUAL.test(name);
      let to=rest,day=usual?null:said||head,near='';
      if(rest.endsWith('추가금')){if(said||!fee(name,goods))return null;rows.push(write(rest,v,text));continue;}
      if(said?.head||again&&said)head=said;
      if(!rest||usual){
        // 요일만 적은 값. 이름도 요일도 없는 값은 상품이 하나뿐인 가게의 맨 앞에서만 안다. 「주말 30만원, 그 외 25만원」의 그 외는 평소 값이다
        to=up.full||alone;
        if(!day&&(usual?!to||!up.day&&up.full:i||up.full||!alone))return null;
        if(!to||day&&up.full&&!own&&!up.day&&up.free>1){rows.push({said:text,ask:true});continue;}
        if(day){near=flat(to);if(up.day&&!day.no&&!day.head)day={...day,last:up.day.last};}
      }else if(bare(rest)){
        // 「평일 2시간 5만원, 4시간 9만원」의 4시간도 평일이다
        const on=base||alone,past1=i&&up.day&&!said;
        // 앞에 요일 없이 적은 크기들에 없던 크기면(「1인 5만원, 주말 1인 6만원, 4인 20만원」) 어느 날의 값인지 모른다
        if(!on||past1&&(!up.sized||seen.some(o=>!o.on&&o.base===flat(on))&&!seen.some(o=>!o.on&&o.key===flat(on+rest)))||i&&other(on,name))return null;
        day=said||(past1?up.day:null)||head;to=on+' '+rest;
        const past=last.get(day?.on||'');
        if(past&&!grows(past,{...v,name:rest}))return null;
      }else{
        if(!fits(name,false,[...goods,...kinds.keys()]))return null;
        base=SIZED.test(rest)?rest.replace(SIZED,''):'';last.clear();
        // 줄마다 상품 하나씩 적은 가게의 「원데이 클래스 45,000원, 주말 55,000원」은 윗줄의 상품과 섞이지 않는다
        if(!mine){mine=true;up.free=0;}
      }
      const key=flat(to),on=day?.on||'',inside=(a,b)=>a.length<b.length&&[...a].every(d=>b.includes(d));
      // 같은 상품의 요일이 겹치면 어느 값인지 모른다. 「평일 10만원, 금요일 12만원」처럼 한쪽이 더 좁은 것은 좁은 쪽의 값이다
      if(seen.some(o=>o.key===key?!on&&!o.on||[...on].some(d=>o.on.includes(d))&&!inside(on,o.on)&&!inside(o.on,on):o.key.includes(key)||key.includes(o.key)))return null;
      seen.push({key,on,base:flat(to.replace(SIZED,''))});last.set(on,{...v,name:rest||to});
      Object.assign(up,{full:to,free:day?0:up.free+1,day,sized:SIZED.test(to)});
      const neat=write(day?dated(to,day):to,v,day?'':text);
      if(!PRICED.test(neat))return null;
      rows.push(near?{line:neat,near,on,said:text}:neat);
    }
    Object.assign(state,up);
    return rows;
  };
  // 줄을 바꾸어 적은 「주말 30만원」도 바로 윗줄의 상품에 딸린 것이다
  const state={full:'',free:0,day:null,sized:false};
  const each=line=>{
    const rows=read(line);
    if(!rows)return weekly(line,state);
    for(const v of rows){const name=RULE.test(v)?'':PRICED.exec(v)?.[1].trim();if(name&&!name.endsWith('추가금'))Object.assign(state,{full:name,free:state.day?1:state.free+1,day:null,sized:SIZED.test(name)});}
    return rows;
  };
  // 모르는 줄이 있을 때 전부터 하던 대로 나누기: 쉼표로 이은 숫자 값이 모두 상품 칸의 이름(과 크기)이나 추가금일 때만
  const plain=line=>{
    const parts=line.split(CUTS[1]).map(v=>v.trim()),names=parts.map(v=>flat(PRICED.exec(v)?.[1]||''));
    return parts.length>1&&names.every((name,i)=>name&&(name.endsWith('추가금')?i&&fee(name,listed):listed.some(g=>name.startsWith(g)&&PLAIN.test(name.slice(g.length))))&&!names.some((k,j)=>j!==i&&name.includes(k)))?parts:[line];
  };
  const got=typed.map(each),row=line=>{
    const m=PRICED.exec(line),item=m&&!MIXED.test(m[1])?m[1].trim():'',price=m?num(m[2]):0;
    return item&&price?{line,item,price}:{line};
  },list=(got.every(Boolean)?got.flat():typed.flatMap(plain)).map(v=>v.said?{...v,...(v.line?row(v.line):{line:v.said})}:row(v));
  // 「가족사진 25만 원, 주말 5만 원」의 5만 원은 더 받는 값일 수 있다. 앞에 적은 값과 견주어 너무 싸거나 비싸면 그날의 값을 여쭌다
  const likely=(r,i)=>list.slice(0,i).every(o=>!o.item||flat(apart(o.item)?.rest||o.item)!==r.near||r.price>=o.price*(/[1-4]/.test(r.on)?.4:.8)&&r.price<=o.price*4);
  const rows=list.map((r,i)=>r.near?likely(r,i)?{line:r.line,item:r.item,price:r.price}:{line:r.said,ask:true}:r.said?{line:r.line,...(r.ask?{ask:true}:{}),...(r.lead?{lead:true}:{}),...(r.own?{own:true}:{}),...(r.of?{of:r.of}:{})}:r);
  return [...rows,...(given?.rows||[]).map(({item,price})=>({line:lines(item+' '+price+'원').join(' '),item:item.normalize('NFKC').trim(),price}))];
}
const priceLines=canon=>priceRows(canon).map(v=>v.line);
/* 여러 개면 값이 달라진다고 적은 말(「30장 이상 10,000원」, 「4인부터 10% 할인」, 「10~29장 11,000원」, 「대량 주문 할인」)이 이 상품(row)을 count만큼 시킨 주문에 걸리는가. 걸리면 하나의 값을 그대로 곱하지 않고 여쭌다.
   수를 모르면(null) 걸린다고 보고, 글(text)에서 같은 말로 센 수(「가족 여섯 명」)도 함께 본다. 다른 상품의 이름을 적은 줄, 값 이야기가 없는 줄(「최소 10장 이상 주문」), 배송비나 예약금 이야기는 뺀다 */
const FEWS={두:2,세:3,네:4,다섯:5,여섯:6,일곱:7,여덟:8,아홉:9,열:10,스무:20,서른:30},TALLY='(?:개|장|매|벌|권|부|병|잔|캔|통|판|대|건|곡|컷|팀|명|인분|인|회|송이|다발|조각|마리|켤레|그릇|접시|세트|박스|상자|묶음|팩|봉지|자루|ea|pcs|(?<=[가-힣] ?)분)',FROMS=/이상|부터|초과|넘|[↑~∼]/;
const MANY='(?:(?<![\\d.,])(\\d[\\d,]*)|(?<![가-힣])('+Object.keys(FEWS).join('|')+')) ?',TOLD=new RegExp(MANY+'('+TALLY+')','gi'),STEP=new RegExp(MANY+'('+TALLY+')?(?: ?[~∼–-] ?(\\d[\\d,]*) ?('+TALLY+')(?!용)| ?(이상|부터|초과|넘[는게으]|이하|미만|까지|이내|↑|(?<=[가-힣a-z] ?)[~∼](?=[\\s)]|$)))','gi');
const BULK=/대량|다량|수량(?:에 ?따라|별| ?할인|이? ?많)|많이 ?(?:하|주문|구매|사|시키)|단체 ?(?:할인|요금|가격|단가|문의|주문|예약|구매)|인원(?:에 ?따라|별)|묶음 ?할인|여러 ?(?:개|장|벌|명|분)/,ELSE=/배송|배달|택배|퀵|출장|최소|주차|예약금|계약금|보증금|선금|취소|환불|노쇼|위약/;
const PAYS=/\d ?(?:원|만|천|%|퍼센트|프로)|[만천백] ?원|\d,\d{3}|[1-9]\d+00(?!\d)|할인|문의|협의|전화|연락|상담|톡|별도|추가|가격|요금|단가|금액|저렴|싸[게집]|상이|다[르른릅름]|달라|조정|특가|우대/,BITS=new RegExp(COMMA+BAR+'|[()[\\];]');
function stepped(canon,menu,row,count,text=''){
  const steps=s=>[...s.matchAll(STEP)],named=s=>flat(eachOf(s)?.name||s),me=named(row.item),own=[flat(row.item),flat(row.raw||row.item)],names=menu.map(v=>named(v.item)).filter(n=>n.length>1&&!steps(n).length);
  const folk=u=>/^(?:명|인|분)$/.test(u),like=(a,b)=>alike(a.toLowerCase(),b.toLowerCase())||folk(a)===folk(b)&&(folk(a)||a==='개'||b==='개'),many=(n,few)=>n?num(n):FEWS[few],told=[...text.normalize('NFKC').matchAll(TOLD)].map(([,n,few,unit])=>({k:many(n,few),unit}));
  const within=([,n,few,,to,,word],k)=>{const from=many(n,few);return to?k>=from&&k<=num(to):word==='초과'?k>from:FROMS.test(word)?k>=from:word==='미만'?k<from:k<=from;};
  return priceRows(canon).some(v=>{
    if(RULE.test(v.line)||v.item&&own.includes(flat(v.item)))return false;
    const line=v.line.replace(/\s+/g,' '),here=names.filter(n=>flat(line).includes(n)),its=here.filter(n=>!here.some(o=>o!==n&&o.includes(n))),bits=line.split(BITS).map(s=>s.trim()).filter(Boolean);
    return !(its.length&&!its.includes(me))&&bits.some((s,i)=>{
      const all=steps(s),spans=[];
      if(ELSE.test(s))return false;
      if(!all.length)return !v.item&&BULK.test(s)&&PAYS.test(s)&&(count===null||count>=(/대량|다량|많/.test(s)?10:/단체/.test(s)?4:2));
      // 「30장 이상 주문 시, 10,000원」과 「10,000원 (30장 이상)」은 값이 옆 마디에 있다
      const only=!s.replace(STEP,'').replace(/주문|구매|신청|예약|제작|인쇄|방문|참여|하[시실]?[면는]?|시|경우|[은는의]|[\s:=~-]/g,'');
      if(!PAYS.test(s)&&!(only&&[bits[i-1],bits[i+1]].some(b=>b&&PAYS.test(b))))return false;
      // 「10장 이상 29장 이하」는 한 구간이고 「10장 이상 11,000원 30장 이상 10,000원」은 두 구간이다
      for(const m of all){const p=spans.at(-1),last=p?.at(-1);if(last&&FROMS.test(last[6])&&m[6]&&!FROMS.test(m[6])&&!/\d/.test(s.slice(last.index+last[0].length,m.index)))p.push(m);else spans.push([m]);}
      return spans.some(p=>{
        const unit=p.map(m=>m[3]||m[5]).find(Boolean)||'',said=told.filter(t=>unit&&like(t.unit,unit)).map(t=>t.k),counts=(!unit||!row.per||like(unit,row.per))&&(count!==null||!said.length)?[count,...said]:said;
        return counts.some(k=>k===null||p.every(m=>within(m,k)));
      });
    });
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
    // 「주말 5,000원 추가」라고 적은 가게의 주말 주문. 다른 메뉴의 값을 적은 줄은 빼고 본다
    if(amount&&priceLines(canon).some(v=>!rows.includes(v)&&!menus.some(m=>m!==f.flavor&&flat(v).includes(flat(m)))&&shifts(v,validDay(date)?date:'')))amount=0;
  }
  const review=!!(note.review||warnings.length);
  return {fields:f,date,time,count,amount:review?0:amount,limit,dayLimit,deadline,warnings,review,...(applied.length?{applied}:{})};
}
module.exports={shopNote,savedRule,menu,PRICED,priceRows,eachOf,alike,priceLines,stepped,feeNames,validDay,minute,oddQuantity,menuHints};
