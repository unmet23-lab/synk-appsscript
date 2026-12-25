'use strict';

// 가격표에 적은 요일을 읽는 말(2026-12-25). 한 줄로 적은 가격 칸을 나눌 때(solio-order-shop.cjs)와 받는 날의 값을 고를 때(solio-shop-days.cjs) 함께 쓴다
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
const LINKED=new RegExp(`^\\s*${AND}\\s*$`),BARS='제외|빼고|말고|불포함|미\\s?적용|적용\\s?(?:불가|제외|안\\s?(?:되|됨|됩|돼|함|합|해)|되지|하지)',NOT=new RegExp('^\\s*(?:은|는|엔|에는|에|만)?\\s*(?:'+BARS+'|휴무|쉽|쉬[는어]|쉼|안\\s?(?:함|합|해))'),JOINED=new RegExp(`^\\s*${AND}?\\s*$`),NEAR=/^[\s(\[:]*$/;
// 요일 뒤에 붙어 이름이 되지 않는 말: 주말가, 월수금반, 주말(공휴일 포함), 주말에는
const REST=/^(?:\s*(?:은|는|엔|에는|만)?\s*(?:제외|빼고|말고|불포함|미\s?적용|적용\s?(?:불가|제외)|휴무|포함|한정|전용|기준)|\s?(?:가격|요금|단가|금액|비용)|가|반|용|때|까지|은|는|엔|에는?|에만|만|도|의)(?![가-힣])/;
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
// 「평일(월~목)」은 월요일부터 목요일이다. 이름에서는 떨어져 있어도 그렇게 보고, 줄글에서는 바로 이어진 것만 본다(「주말 30만원, 토요일 35만원」).
// 「토요일·휴일」이나 「휴일(토요일 포함)」처럼 이어 적었거나 포함한다고 적은 날은 모두 그날이다
function onOf(text,list,line=false){
  const live=list.filter(t=>!t.no),gap=(a,b)=>a.at<b.at?text.slice(a.end,b.at):text.slice(b.end,a.at),with_=t=>/^\s*포함/.test(text.slice(t.end));
  const only=(o,t)=>!o.named&&meets(o.on,t.on)&&(!line||NEAR.test(gap(o,t)))&&!LINKED.test(gap(o,t))&&!with_(o)&&!with_(t);
  const yes=new Set(live.filter(t=>!t.named||!live.some(o=>only(o,t))).flatMap(t=>[...t.on])),no=new Set(list.filter(t=>t.no).flatMap(t=>[...t.on]));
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

// 값이 달라진다는 말. 「주말 1.5배」와 「주말 오만원」, 「주말은 더 받습니다」도 그렇다. PRICES는 값 이야기인 것만 아는 말이다
const TIMES='(?:\\d|두|세|몇)\\s*배(?:로|요|예요|입니다)?(?![가-힣])|(?<![가-힣])배(?:로|예요|이에요|입니다)(?![가-힣])',SPOKEN='[일이삼사오육칠팔구십백천]+\\s*[만천백]\\s*원(?=$|[^가-힣]|씩|을|이|의|추가|정도|더|부터)';
const COSTS=new RegExp(`\\d\\s*(?:원|만|천|%|퍼센트|프로)|[1-9]\\d{0,2}(?:,\\d{3})+|[1-9]\\d+00(?!\\d)|(?<![가-힣])[만천]\\s*원|\\+\\s*(?:\\d|α|알파)|할증|별도|따로|추가|할인|인상|가산|변동|협의|올라|올[려립]|오[르릅]|높|비[싸쌉쌈]|더(?![가-힣])|웃돈|견적|차등|문의|상이|다[르른릅름]|달라|${TIMES}|${SPOKEN}`),PRICES=/가격|요금|금액|비용|단가|(?<![가-힣])값/;
// 「주말 추가금 없음」과 「주말도 같은 가격」은 값이 같다는 말이다. 그 말을 걷고도 값 이야기가 남거나(「추가금 없고 주말은 별도」) 금액이나 비율을 함께 적었으면 다르다고 본다
const SOME=new RegExp(`[1-9][\\d,.]*\\s*(?:원|만|천|%|퍼센트|프로)|\\+\\s*[1-9]|${TIMES}|${SPOKEN}`),EVEN=/(?:(?:추가|별도|할증|할인|인상|변동|차이|요금|금액|금|료|비용|비|가격|단가|값) ?(?:[이가은는도의] ?)?){0,4}(?:없[가-힣]{0,3}|(?:동일|똑?같)[가-힣]{0,3}|그대로|무료|(?<!\d)0 ?원)(?: ?(?:가격|요금|금액|단가|비용|값))?/g;
const even=text=>{const s=text.replace(/\s+/g,' '),rest=s.replace(EVEN,' ');return rest!==s&&!SOME.test(s)&&!/않|아니|아닙/.test(s)&&!COSTS.test(rest)&&!PRICES.test(rest);};
/* ── 요일을 적은 한 마디의 뜻 ──
   아는 말로만 된 마디만 믿는다. 모르는 말이 섞이면 뜻이 반대일 수 있다: 「평일 기준 부가세 별도」는 평일 값이 다르다는 말이 아니고, 「평일에만 가능」은 값과 무관한 말이 아니다.
   그래서 낱말을 하나씩 찾지 않고, 요일을 한 글자(DAYS)로 바꾼 마디가 아는 말로 끝까지 채워지는지를 본다. 못 채우면 모든 날의 값을 여쭌다 */
const DAYS='\uE1FD',tokens=text=>{let s='',p=0;for(const t of spans(text)){s+=text.slice(p,t.at)+DAYS;p=t.end;}return same(s+text.slice(p)).replace(/[^\uE1FD가-힣a-z\d%+]/g,'');};
const wholly=words=>{
  const word=new RegExp(words.split('|').sort((a,b)=>b.length-a.length).join('|'),'y');
  return s=>{word.lastIndex=0;while(word.lastIndex<s.length)if(!word.test(s))return false;return true;};
};
// 값과 무관한 이야기(「일요일 문 닫습니다」, 「주말 예약 가능」, 「토요일은 3시까지」)를 이루는 말
const CALM=/휴무|쉬[는어]|쉽|쉼|닫|영업|운영|오픈|가능|불가|안 ?(?:함|합|해|돼|됨|됩|받)|예약|마감/,SOFT=/진행|열[어고]|엽니다|합니다|해요|됩니다|돼요|되어요|받[아는습]|\d\s*시(?!\s?간)|\d:\d\d|오[전후]\s?(?:에?만|까지|부터)/,SHUT=/휴무|쉬|쉽|쉼|닫|불가|안(?:함|합|해|돼|됨|됩|받)/;
const calmly=wholly(DAYS+'|\\d+|시|시간|분|팀|명|건|타임|번째|은|는|이|가|을|를|에|에는|엔|에도|도|만|로|으로|의|과|와|및|부터|까지|이후|이전|전|후|사이|동안|첫|첫째|둘째|셋째|넷째|다섯째|마지막|주|매주|매달|매월|격주|정기|연중무휴|무휴|오전|오후|아침|점심|저녁|낮|밤'
  +'|휴무|휴무일|휴업|쉽니다|쉬어요|쉬는|날|쉼|문|닫습니다|닫아요|닫음|영업|영업일|운영|오픈|마감|종료|시작|매장|가게|스튜디오|예약|예약제|촬영|상담|방문|픽업|수령|배송|배달|발송|출고|택배|작업|수업|시술|대관|대여|이용|주문|접수|제작|진행|정상영업|정상운영|정상진행|정상촬영'
  +'|가능|불가|불가능|어렵습니다|어려워요|안|못|합니다|해요|함|됩니다|돼요|됨|받아요|받습니다|받음|열어요|엽니다|열고|하고|있습니다|있어요|입니다|이에요|예요|이며|이고|사전|당일|필수|모두|항상|일찍|늦게|빨리|빠릅니다|빨라요|단축|연장|조기');
// 앞에 적은 값이 어느 날의 것인지 알리는 말(「위 가격은 평일 기준입니다」, 「평일 정상가」, 「평일만 촬영 가능」)을 이루는 말
const basely=wholly(DAYS+'|위|상기|모든|모두|전체|전부|이|본|해당|표시|기재|표기|된|의|은|는|들은|에|에만|만|으로|로|가격|가격표|요금|요금표|금액|단가|비용|값|가|정가|기본가|정상가|정상가격|정상요금|적용|적용가|가능|진행|촬영|이용|예약|운영|영업|판매|작업|대관|대여|방문|수업|상품|메뉴|주문|픽업|기준|한정|전용|제외|빼고|말고|안내|입니다|이에요|예요|임|합니다|해요|하며|됩니다|돼요|받아요|받습니다|이며|이고|이고요|드립니다|드려요');
const TIED=new RegExp(DAYS+'에?(?:기준|한정|전용|적용)'),ONLY=new RegExp(DAYS+'(?:에|에는)?만'),LIMIT=new RegExp(ONLY.source+'|'+DAYS+'에?적용|기준|한정|전용|정상가|정가|기본가'),TOPIC=new RegExp(DAYS+'(?:은|는|엔|에는|도|에도)'),LIMITS=/(?:기준|한정|전용)(?:가격|요금|금액|단가|가|적용|으로|안내|입니다|이에요|예요|임|드립니다|드려요|이며|이고)*$/,WHOLE=/^(?:위|상기|이|본|해당|표시|기재|표기|모든|모두|전체|전부)/,CALLED=new RegExp('^'+DAYS+'(?:의)?(?:가격|요금|금액|단가|가)(?:입니다|이에요|예요|임)?$');
// 「평일 할인가」와 「주중 특가」는 깎아 준다는 말이 아니라 적은 값의 이름이다. 금액이나 비율을 함께 적지 않았으면 「평일 가격」으로 읽는다
const DEAL=/(?:(?:할인|특별|행사|이벤트|프로모션|우대|세일)\s*(?:적용\s*)?(?:된\s*)?(?:가격|요금|금액|단가|가)|특가)(?=$|[^가-힣]|입니다|이에요|예요|임)/g;
// 「평일 예약 시」와 「주말 이용하실 경우」는 적은 값이 그날의 것이라는 조건이다. 「10시」와 「상시」의 시는 아니다
const WHEN=/(?:(?<![\d상수즉매택])시|(?<!물)건|경우|때)(?:에|에만|에는|만|한정|기준)?$/;
/* 값이 아니라 다른 일의 때를 적은 마디: 문의를 받는 때(「문의는 평일 10시~18시」, 「고객센터 평일 10시~17시」, 「상담은 평일만 가능」)와 만드는 데 걸리는 날(「제작 기간 평일 기준 3일」, 「작업은 평일 기준 3~5일」).
   그 일의 이름이 요일보다 먼저 온다. 「주말은 전화 문의만 가능」은 주말 값을 물으라는 말이다 */
const DESK=new RegExp('^[가-힣a-z]{0,8}?(?:문의|상담|고객센터|연락|전화|톡|채널|디엠|dm|응대|답변|답장|회신)(?:전화|가능|운영|업무|예약|접수)?(?:시간|요일)?(?:은|는|이|가|도)?'+DAYS),
  TERM=new RegExp('(?:제작|작업|보정|완성|인화|인쇄|시안|편집|배송|발송|출고|납기|납품|준비|소요|수정|시공|발행|기간)[가-힣]{0,6}'+DAYS+'(?:기준|제외|빼고|말고)?(?:으로|으로는)?(?:약|최소|최대|보통|평균)?\\d+(?:일|주)|'+DAYS+'(?:기준|제외|빼고)(?:으로)?(?:약|최소|최대|보통|평균)?\\d+(?:일|주)(?:정도|가량|이내|안)?(?:가|이|에|로)?(?:소요|걸|뒤|후|이내|발송|출고|배송|완성|제작)');
const errand=text=>{const s=text.normalize('NFKC'),[t]=spans(s),said=t?tokens(s):'';return !!t&&(DESK.test(said)?!COSTS.test(s.slice(t.end))&&!PRICES.test(s.slice(t.end)):TERM.test(said)&&!COSTS.test(s)&&!PRICES.test(s));};
// 값을 사람에게 물으라는 말(「주말은 전화 주세요」). 「주말 상담 가능」은 아니다
const ASKS=/전화|연락|상담|안내|문자|톡|디엠|dm|채널/i,asking=s=>ASKS.test(s.replace(/(?:전화|방문)?\s*상담(?:도|은|이)?\s*(?:가능|됩니다|돼요|합니다|해요|받습니다|받아요)/g,'')),EVERY='0123456h';
const others=on=>[...EVERY].filter(d=>!on.includes(d)&&!(d==='h'&&/0/.test(on)&&!/x/.test(on))).join('');
// 뺀다고 적은 날(「주말 제외」, 「주말 적용 불가」). 「일요일 휴무」는 아니다
const barred=(s,list)=>{const on=list.every(t=>t.no)&&new RegExp(BARS).test(s)&&!/휴무|쉬|쉽|쉼/.test(s)?[...new Set(list.flatMap(t=>[...t.on]))].join(''):'';return on+(/0/.test(on)&&!/h/.test(on)?'h':'');};
/* as는 same(값이 같다), base(적은 값이 붙는 날이 따로 있다. on은 값을 모르는 나머지 날), cost(on의 값이 다르다), calm(값과 무관하다), odd(모든 날을 여쭌다)이고, 요일이 있지만 모르는 말이면 비어 있다.
   lead는 상품보다 먼저 적은 말이다. 「주말 할인 요금, 가족사진 20만 원」의 앞말은 머리말일 수 있어 어느 날의 값인지 모른다.
   own은 값에 바로 붙은 말(「25만 원 (평일 10시~17시)」)이다. 떨어져 적었으면 영업시간일 말도 여기서는 그 값의 조건이라, 쉬는 날(「일요일 휴무」)과 그날도 된다는 말(「주말 예약 가능」, 「토요일은 3시까지」)만 값과 무관하다 */
function sense(text,lead=false,own=false){
  const raw=text.normalize('NFKC'),s=SOME.test(raw)?raw:raw.replace(DEAL,'가격'),list=strict(found(s)),said=tokens(s),costs=COSTS.test(s)||asking(s)&&!basely(said),odd={as:'odd',on:EVERY},calm={as:'calm',on:''};
  if(!list.length)return even(s)?{as:'same',on:''}:costs||FEAST.test(s)&&PRICES.test(s)?{as:'cost',on:''}:calm;
  if(errand(s))return calm;
  const on=onOf(s,list,true),base={as:'base',on:others(on)},tied=LIMIT.test(said),money=PRICES.test(s)||/정상가|정가|기본가/.test(said),cheap=/할인/.test(s);
  if(even(s))return tied?odd:{as:'same',on:''};
  if(!on){
    const off=barred(s,list);
    // 「주말 제외 10% 할인」은 주말이 아닌 날의 이야기다
    return !off?costs?{as:'cost',on:''}:calm:!costs?{as:'base',on:off}:cheap?{as:'cost',on:others(off)}:odd;
  }
  const rest=/[06he]/.test(on),work=/[1-4]/.test(on)&&!rest;
  if(costs){
    // 「평일 한정 20% 할인」과 「주말만 5만원 추가」는 그날 값이 다르다는 말이다. 「평일 요금 별도」는 어느 날의 값이 적혀 있는지 갈린다
    const clear=cheap&&!/기준|적용/.test(said)||ONLY.test(said)&&!/[1-5]/.test(on);
    // 값에 바로 붙은 「(평일 할인)」은 적은 값이 깎은 값인지 깎기 전 값인지 갈린다
    if(own&&cheap&&!SOME.test(s)&&!/있|가능|됩|돼|되[며어]|드[려립]|해[요줘]|받/.test(said))return odd;
    return tied&&!clear||money&&work&&!cheap||lead&&!TOPIC.test(said)&&!SOME.test(s)?odd:{as:'cost',on};
  }
  if(WHEN.test(said)&&!SHUT.test(said))return base;
  // 요일에 붙었거나 마디를 맺는 「기준」은 사이에 무슨 말이 끼어도(「평일 2시간 기준」) 적은 값이 붙는 날이다
  if(TIED.test(said)||LIMITS.test(said)&&!TOPIC.test(said))return base;
  if(ONLY.test(said))return SHUT.test(said)&&calmly(said)?calm:basely(said)?base:odd;
  // 「평일 가격」과 「평일 촬영」은 그날의 값이라는 말이지만, 「주말 요금」은 더 받는 날의 이름이기도 하다
  if(basely(said)&&!rest)return base;
  if(work&&/만/.test(said))return odd;
  // 값 뒤의 「(주말 가격)」은 그 값의 이름이고, 「(주말 요금 적용)」과 「(주말 특별 요금)」은 주말에 따로 받는다는 말일 수 있다
  if(money)return own&&basely(said)&&(!rest||CALLED.test(tokens(raw)))?base:!rest||lead||basely(said)||WHOLE.test(said)?odd:{as:'cost',on};
  if(!CALM.test(s)&&!SOFT.test(s)||!calmly(said))return {as:'',on:''};
  return own&&!SHUT.test(said)&&(/[1-4]/.test(on)||!TOPIC.test(said)&&!/가능|받[아습]/.test(said))?base:calm;
}
const calm=(s,own=false)=>['same','calm'].includes(sense(s,false,own).as);
// 적은 값이 붙는 날을 말하는 마디인가. 다 알아듣지 못했어도(「평일 기준 부가세 별도」) 그렇다
const limits=(text,own=false)=>['base','odd'].includes(sense(text,false,own).as);
/* 한 마디 때문에 값을 모르는 날. days는 그 마디에 적힌 요일이고, 요일 없이 이어진 마디(「주말 촬영 가능 (추가금 있음)」)는 앞 마디의 요일(past)이다.
   「금요일은 주말과 동일」과 「금요일은 주말 기준」은 금요일의 이야기다. 무슨 말인지 모르면(ask) 모든 날을 여쭌다 */
function unsure(s,days,past,ask,lead,own){
  const [a,...more]=spans(s),{as,on}=sense(s,lead,own),topic=more.length&&/^\s*(?:은|는|도|엔|에는|에도)(?![가-힣])/.test(s.slice(a.end)),first=topic?daysIn(s.slice(0,a.end)):'';
  if(as==='same')return !topic||/[1-4]/.test(daysIn(s.slice(more.at(-1).at,more.at(-1).end)))||!/[^he]/.test(first)?'':first;
  if(as==='calm'||!as)return as||!ask?'':EVERY;
  if(topic)return first;
  // 「평일」이라고만 적은 줄은 뒤에 적을 줄의 머리말이다
  if(as==='base')return a.at||s.trim().length>a.end||ask?on:'';
  return on||days||past;
}
// 이름 뒤 괄호에 적은 이야기(「가족사진(주말은 전화 주세요)」)의 요일은 그 값이 붙는 날이 아니다. 「(주말만)」과 「(평일 가능)」, 「(주말 가격)」은 그 값이 붙는 날이다
const tale=note=>!!daysIn(note)&&sense(note,false,true).as!=='base'&&(even(note)||COSTS.test(note)||!/\d/.test(note)&&(calm(note,true)||asking(note)));
// 출장비나 영업시간처럼 상품의 값이 아닌 이야기. 「야간/주말 할증」은 주말 이야기이기도 하다
const ASIDE=/출장|야간|심야|새벽|당일|급행|긴급|배달|배송|퀵|연장|초과|주차|예약금|보증금|환불|취소|노쇼|위약|(?:영업|운영|상담)\s*시간/,NIGHT='(?:야간|심야|새벽)',ALSO='\\s*(?:[,·/&]|및|과|와|이나|또는)\\s*';
const both=s=>s.replace(new RegExp(`${NIGHT}${ALSO}(?=주말|공?휴일|[토일]요일)`,'g'),'').replace(new RegExp(`(주말|휴일|[토일]요일)${ALSO}${NIGHT}`,'g'),'$1');
// 상품 이름이 아닌 말. 이것만 남으면 가게의 모든 상품에 걸리는 줄이다. LEVY는 따로 파는 상품의 이름이기도 하다(「대관 100,000원」)
const NAMELESS=/^(?:기본|요금|가격|금액|단가|비용|촬영|예약|작업|방문|할증료?|추가금?|가산금?|인상|\d+(?:인|명|개|시간|분)?(?:이상|이하|초과|부터|까지)?)*$/;
const LEVY=/^(?:기본|별도|특별|추가[금료비]?|할증료?|가산금?|웃돈|프리미엄|(?:촬영|작업|시술|방문|이용|대관|대여|서비스|공임|인건)?[료비]?(?:요금|가격|금액|단가|비용)?)*$/;
// 요일만 적은 이름(「주말 추가금」의 주말). 토퍼처럼 손님이 고르는 추가 주문이 아니다
const dayOnly=name=>{const s=name.normalize('NFKC'),list=strict(found(s)),rest=list.length?without(s,list):'';return list.length>0&&(NAMELESS.test(rest)||LEVY.test(rest));};
// 「명절 할증 20%」. 「명절 선물세트」는 상품이다
const FEAST=/(?:명절|연휴|(?<![가-힣])설날?|추석)(?:에는?|엔|은|는)?\s*(?:할증|추가|가산|인상|별도|요금|가격|[+\d])/,FEASTS=/(?<![가-힣])설날?|추석|명절|연휴/g;
// 「평일 10만원, 금요일 12만원」의 금요일은 12만원이다. 화면의 solio-day-price.mjs와 같은 규칙이다
const narrow=rows=>rows.filter(r=>!rows.some(o=>o.on.length<r.on.length&&[...o.on].every(d=>r.on.includes(d))));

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

/* ── 한 줄에 적은 요일 값 ── */
// 붙여 적은 요일(「토, 일」, 「평일(월~목)」)을 한 덩이로 본 자리
const spans=(text,all=false)=>(all?found(text):strict(found(text))).reduce((out,t)=>{
  const p=out.at(-1),gap=p&&text.slice(p.end,t.at);
  if(p&&(JOINED.test(gap)||NEAR.test(gap)))Object.assign(p,{end:t.end,cut:t.cut,no:t.no});else out.push({at:t.at,end:t.end,cut:t.cut,no:t.no});
  return out;
},[]);
// 상품 이름에서 요일을 뗀다: 「숙박 평일(월~목)」은 {on, day:'평일(월~목)', rest:'숙박', last:true}. 요일이 없으면 null이고, 두 군데에 따로 적혀 있으면 on이 빈다
function apart(name,all=false){
  const [t,...more]=spans(name,all);
  if(!t)return null;
  const to=Math.max(t.end,t.cut),kept=name.slice(t.at,t.no||/^\s*(?:포함|반)/.test(name.slice(t.end))?to:t.end),open=(kept.match(/\(/g)||[]).length>(kept.match(/\)/g)||[]).length;
  const before=name.slice(0,t.at).replace(/매주\s*$/,''),after=name.slice(to).replace(/^(?:은|는|엔|에는|에|만|도|의)(?![가-힣])/,'').replace(open?/^\s*\)/:/(?!)/,'');
  const rest=(before+'\u0001'+after).replace(/[([<]\s*\u0001\s*[)\]>]/g,' ').replace(/([([])\s*\u0001\s*/g,'$1').replace(/\s*\u0001\s*(?=[)\]])/g,'').replace(/\u0001/g,' ').replace(/\s+/g,' ').replace(/^[\s,·ᆞ・•/&+:=~–—-]+|[\s,·ᆞ・•/&+:=~–—-]+$/g,'');
  return {on:more.length?'':onOf(name,all?found(name):strict(found(name))),day:kept.trim()+(open?')':''),rest,no:t.no,last:!!before.trim()&&!/[가-힣a-z\d]/i.test(after),head:!before.trim()&&(/^\s*(?::|[–—-]\s)/.test(after)||/기준|한정|전용|가격|요금|금액|단가|비용|제외|빼고|말고|불포함|적용|만|^가/.test(name.slice(t.end,to)))||/^\s*[([]\s*$/.test(before)&&/^\s*[)\]]/.test(after)};
}
// 상품 이름에 요일을 붙인다. 적은 차례를 따르고, 뺀다는 말은 괄호에 적는다
const dated=(rest,{day,no,last})=>no?rest+'('+day+')':last?rest+' '+day:day+' '+rest;
/* 나눌 자리(\uE1FF)와 앞의 값에 딸린 조각(\uE1FE)을 표시한다. 요일을 이어 적은 쉼표와 빗금(「토, 일」, 「주말/공휴일」)에서는 나누지 않고,
   값 뒤의 괄호(「25만원(주말 30만원)」)와 값 뒤에 띄어 쓴 요일(「평일 10만 주말 15만」)에서는 나눈다 */
const PAID=/(?:원|\d ?[만천]|\d{3}|%|추가|할증)\s*$/,HIDE=',/|·ᆞ・•、',VALUE=new RegExp(`\\d\\s*(?:원|만|천|%)|\\d,\\d{3}|\\d{4}|추가|할증|가산|별도|문의|${TIMES}`);
const hide=s=>[...s].map(c=>HIDE.includes(c)?String.fromCharCode(0xE210+HIDE.indexOf(c)):c).join('');
// 요일을 이어 적은 자리(「주말·공휴일」)는 두고 쉼표와 빗금에서 나눈다
const pieces=text=>{let s='',p=0;for(const t of spans(text)){s+=text.slice(p,t.at)+hide(text.slice(t.at,t.end));p=t.end;}return (s+text.slice(p)).split(/[,/|·ᆞ・•、]/).map(v=>unmark(v).text).filter(Boolean);};
// 요일만 적은 말. 「(주말 가격)」도 「(주말)」과 같다
const bareDays=text=>{let s='',p=0;for(const t of spans(text)){s+=text.slice(p,t.at);p=t.end;}return !/[^\s,·ᆞ・•/&+()~–-]/.test(s+text.slice(p))||CALLED.test(tokens(text))&&!/[1-5]/.test(daysIn(text));};
function mark(line){
  let s=line.replace(/\[([^[\]]*)\]/g,'($1)').replace(/\s*\(([^()]*)\)/g,(all,note,at,src)=>{
    const paid=PAID.test(src.slice(0,at)),bits=pieces(note);
    // 「(평일 기준, 부가세 포함)」은 두 이야기다
    if(paid&&bits.length>1&&bits.some(v=>limits(v,true)))return bits.map(v=>'\uE1FF\uE1FE'+hide(v)+'\uE1FF').join('');
    // 요일만 적은 「25만원(평일), 30만원(주말)」의 괄호는 그 값이 붙는 날이다
    const story=tale(note)&&!VALUE.test(note)||paid&&limits(note,true)&&!bareDays(note);
    if(!spans(note).length||!VALUE.test(note)&&!story)return hide(all);
    return story||paid?'\uE1FF\uE1FE'+note+'\uE1FF':' '+note+'\uE1FF';
  }),out='',p=0,shut=0;
  const upto=n=>{out+=shut>p&&shut<=n?s.slice(p,shut)+'\uE1FF'+s.slice(shut,n):s.slice(p,n);p=n;};
  for(const t of spans(s)){
    // 「토요일 30만 원 일요일 휴무」와 「25만 원 평일 기준」의 뒤 말은 앞의 값에 붙은 요일이 아니다. 그 말은 다음 쉼표나 빗금에서 끝난다(「가족사진 25만 원 평일 기준, 프로필 10만 원」)
    const paid=PAID.test(s.slice(0,t.at)),[more]=s.slice(t.end).split(/[,/|\uE1FF]/),end=t.end+more.length,said=s.slice(t.at,end),value=VALUE.test(s.slice(t.cut).split(/[,/|\uE1FF]/)[0]),own=paid&&!value&&more.trim()&&(limits(said)||calm(said)||s.slice(Math.max(t.end,t.cut),end).trim());
    upto(t.at);
    out+=(own?'\uE1FF\uE1FE':paid&&value?'\uE1FF':'')+hide(s.slice(t.at,t.end));p=t.end;
    if(own)shut=end;
  }
  upto(s.length);
  return out;
}
const unmark=s=>({raw:s,text:s.replace(/[\uE1FE\uE1FF]/g,'').replace(/[\uE210-\uE217]/g,c=>HIDE[c.charCodeAt(0)-0xE210]).trim(),own:s.includes('\uE1FE')});
// 값 뒤에 적은 요일(「25만원(평일)」, 「30만원 주말」)을 떼어 준다
function after(text){
  const t=spans(text).at(-1),head=t&&text.slice(0,t.at).replace(/[\s(]+$/,'');
  return t&&PAID.test(head)&&/^[\s)]*$/.test(text.slice(Math.max(t.end,t.cut)))?{head,day:text.slice(t.at,Math.max(t.end,t.cut))}:null;
}
/* 값이 달라지는 날을 적은 줄(「주말 추가금 5만원 (출장비 별도)」, 「명절 할증 20%」, 「주말은 전화 주세요」)을 읽는다. 아니면 null이다. on은 그 날들이다.
   한 줄에 다른 이야기가 섞이면 마디마다 보고, 출장비나 예약금 이야기인 마디는 뺀다. 「출장비 평일 3만원, 주말 5만원」의 뒤 마디도 출장비다.
   parts는 남은 마디이고 core는 요일과 값이 함께 적힌 마디의 자리다(「주말 가족사진, 프로필 촬영 시 3만원 추가」처럼 나뉘어 적혔으면 -1) */
const LIFT=/추가|할증|가산|인상|할인|요금|가격|웃돈|촬영[료비]/,ENDED=/[가-힣](?:고|며|지만|데|요|다|음|함|임|됨)\s*$/;
function change(line,ask=false,early=false,own=false){
  const text=both(line.normalize('NFKC')),dayOf=s=>onOf(s,strict(found(s)),true)+(FEAST.test(s)?'h':'');
  let hidden='',p=0;
  for(const t of spans(text)){
    // 「평일(월~목) 할인」의 괄호는 한 덩이이고, 「추가금 없고 주말은 별도」는 두 마디다
    const before=text.slice(p,t.at),said=text.slice(t.at,t.end),shut=/[([]/.test(said)?/^\s*[)\]]/.exec(text.slice(t.end))?.[0].length||0:0;
    hidden+=before+(ENDED.test(before)?'|':'')+hide(said.replace(/[([]/g,' '));p=t.end+shut;
  }
  const all=(hidden+text.slice(p)).split(/[()[\]|;·•ᆞ・]|(?<!\d),|,(?!\d{3}(?!\d))|\/|(?<=[가-힣])\.\s/).map(v=>unmark(v).text).filter(Boolean),lead=text.split(':');
  const head=!all.length||(lead.length>1&&!/\d$/.test(lead[0])?ASIDE.test(lead[0]):ASIDE.test(all[0])&&!!dayOf(all[0]));
  const parts=all.filter(s=>!ASIDE.test(s)&&(!head||LIFT.test(s))),got=new Set();
  let core=-1,past='';
  for(const [i,s] of parts.entries()){
    const days=dayOf(s),off=unsure(s,days,past,ask,early,own);
    if(off&&days&&core<0)core=i;
    for(const d of off)got.add(d);
    past=days||past;
  }
  // 「추가금 5만원 (주말)」처럼 값 뒤의 마디에 요일만 적었으면 그날의 이야기다
  if(!got.size){const told=parts.filter(s=>!even(s)&&!(dayOf(s)&&calm(s))).join(', ');if(!calm(told)&&(COSTS.test(told)||asking(told)))for(const d of dayOf(told))got.add(d);}
  return got.size?{on:[...got].join(''),parts,core}:null;
}
/* 글에 적힌 상품 이름들. 「가족사진」 안의 「사진」은 따로 세지 않는다. 「프로필 제외」와 「프로필은 동일」의 프로필은 뺀 상품(out)이다. 글은 요일과 띄어쓰기를 걷은 것이다 */
const OUT=/^(?:촬영|상품)?(?:[은는이가도]|만)?(?:추가금?|추가요금|할증료?)?(?:제외|빼고|말고|무관|미적용|해당없|없[음습어이]|동일|그대로|같[은음아습])/;
function namesIn(text,names){
  const hits=[],yes=[],out=new Set();
  let s=text,after=null;
  for(const n of [...new Set(names)].sort((a,b)=>b.length-a.length))for(let at;(at=s.indexOf(n))>=0;){hits.push({n,at});s=s.slice(0,at)+'\u0001'.repeat(n.length)+s.slice(at+n.length);}
  for(const h of hits.sort((a,b)=>b.at-a.at)){
    const end=h.at+h.n.length,no=OUT.test(text.slice(end))||!!after?.no&&/^[\u0002,·/&]*(?:와|과|및|이?랑)?$/.test(text.slice(end,after.at));
    after={at:h.at,no};if(no)out.add(h.n);else yes.push(h);
  }
  return {yes,out};
}
// 그날(date) 값이 달라진다고 적은 줄인가. 받는 날을 모르면 그럴 수 있다고 본다
function shifts(line,date){
  const on=change(line)?.on;
  return !!on&&(!date||on.includes(String(weekday(date)))||isOff(date)&&/[0h]/.test(on)||isOff(shift(date,1))&&on.includes('e'));
}
module.exports={same,found,strict,onOf,without,daysIn,dayOnly,NAMELESS,LEVY,FEAST,FEASTS,SOME,TIMES,limits,errand,tale,both,change,namesIn,narrow,shift,weekday,isOff,restDays,spans,apart,dated,mark,unmark,hide,after,shifts};
