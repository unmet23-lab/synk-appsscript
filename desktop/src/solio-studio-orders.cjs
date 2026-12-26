'use strict';

const {randomBytes}=require('node:crypto');
const {RULE,validDay,minute,shopNote,savedRule,priceRows,sheetOf,eachOf,alike,feeNames,stepped}=require('./solio-order-shop.cjs');
const {weekOf,daysFor,variesOf,restDays,onDate,astray,sells}=require('./solio-shop-days.cjs');
const {dayOnly,apart,found,strict}=require('./solio-day-words.cjs');
const {loads}=require('./solio-order-desk.cjs');
const {cakeNote,stripUnitQuestions,BEFORE}=require('./solio-cake-inquiry.cjs');
const {asks,spoken,unstamped}=require('./solio-studio-asks.cjs');
const {askedCount,unknown,mark,THING,SOME,PAST,BREAK}=require('./solio-studio-counts.cjs');
const {choose}=require('./solio-studio-items.cjs');
const flow=require('./solio-studio-flow.cjs');
const fail=message=>{throw Error(message);};
const clock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
const number=(n,max,min=0)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const contact=s=>/@|(?:\d[\s\p{P}\p{S}]*){9}|[\p{Cc}\p{Cf}]/u.test(s.normalize('NFKC')
  .replace(/(?<!\d)20\d\d[-.](?:0?[1-9]|1[0-2])[-.](?:0?[1-9]|[12]\d|3[01])\s+(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/g,'날짜'));
const clean=(s,max)=>typeof s==='string'&&s.length<=max&&!contact(s)&&!/[<>]|https?:/i.test(s);
const same=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase(),UNIT=/^(?:개|건|판|세트|장|명)$/;
const won=n=>n.toLocaleString('ko-KR')+'원';
const dateAt=ms=>new Date(ms).toISOString();
// 요일뿐인 줄(「주말 300,000원」)은 상품이 아니지만, 「주말반」이나 상품 칸과 저장한 가격표에 그대로 적은 이름은 상품이다
function catalog(ctx,said=priceRows(ctx.canon)){
  const prices=new Map(),own=new Set([...String(ctx.canon.products||'').split(/[,、/;\n]/),...(ctx.canon.priceList?.rows||[]).map(row=>row.item)].map(same)),dayOf=item=>{const day=apart(item);return day?.rest===''&&!/반$/.test(day.day)&&!own.has(same(item));};
  for(const {item,price} of said){
    if(!item||!clean(item,48)||/추가금|할인|예약금|수수료|한도|\d\s*원\s*[,~]/.test(item)||dayOf(item))continue;
    const key=same(item);
    prices.set(key,prices.has(key)?null:{item,price});
  }
  return [...prices.values()].filter(Boolean).slice(0,80);
}
// 손님 글과 견적이 쓰는 가격표. 「티셔츠 1장 12,000원」의 1장은 크기가 아니라 하나의 값이라는 표시라, 이름에서 떼어 세는 말(per)로 둔다. 손님은 「티셔츠 30장이요」라고 한다.
// 같은 상품을 다른 묶음으로도 팔면(「증명사진 1장」과 「4장」) 하나의 값을 곱해 셈할 수 없으니 적힌 그대로 둔다. 시간은 곱하지 않는다. raw는 가격표에 적힌 이름이다
function offers(ctx,said){
  const rows=catalog(ctx,said),keys=rows.map(row=>same(row.item)),each=rows.map(row=>{const m=eachOf(row.item);return m&&m.per!=='시간'&&!UNIT.test(same(m.name))?m:null;}),names=keys.map((key,i)=>each[i]?same(each[i].name):key);
  const kin=i=>rows.some((o,j)=>j!==i&&(names[j]===names[i]?o.price!==rows[i].price:keys[j].startsWith(names[i])&&/^\(?\d/.test(keys[j].slice(names[i].length))));
  const list=rows.map((row,i)=>each[i]&&!kin(i)?{item:each[i].name,price:row.price,per:each[i].per,raw:row.item}:row);
  const seen=new Set();
  return list.filter(row=>{const key=same(row.item);return !seen.has(key)&&seen.add(key);});
}
// 글에 상품의 이름이 적힌 자리. 이름 끝의 숫자에 숫자가 이어지면(「명함 500」과 「명함 5000장」) 그 이름이 아니다
const spot=(name,flags='i')=>new RegExp((/^\d/.test(same(name))?'(?<!\\d|\\d[.,])':'')+[...same(name)].map(c=>c.replace(/[^\p{L}\p{N}]/u,'\\$&')).join('\\s*')+(/\d$/.test(same(name))?'(?!\\d|[.,]\\d)':''),flags);
// 「택배로 부탁드려요」의 택배는 받는 방법이다. 가격표에 값이 적혀 있어도 시킨 물건으로 고르지 않고, 더하지 않은 값이라고 알린다(way).
// 다른 물건이 없는 글에서만 시킨 물건일 수 있다. 수를 붙여 말했으면(「택배 2건이요」) 그것을 시킨 것이고, 값을 물었거나(「택배비 얼마예요」) 일을 맡겼으면(「설치 부탁드려요」) 짐작으로 채워 확인을 받는다. 그런 줄만 파는 가게는 모두 물건으로 읽는다
// 가격표의 줄이 받는 방법의 값인지는 그 말이 선 자리로 가른다. 값이라는 말이 붙었거나(「쿠키 택배비」, 「지방 출장비」) 뒤에 곳, 거리, 때만 이어지면(「제주 택배 추가」, 「배달 5km 이내」) 받는 방법의 값이고,
// 물건이나 일의 이름이 이어지면(「택배 박스」, 「새벽배송 샐러드」, 「퀵 세차」) 파는 상품이다. 「사과 5kg 택배비 포함」이나 「감귤 10kg 무료배송」은 그 상품에 딸린 조건이다.
// 출장, 설치, 포장은 앞에 다른 이름이 있으면 그 일이 곧 상품일 수 있다(「벽걸이 에어컨 설치비」). 그 이름(of)이 가격표의 다른 상품에 있을 때만(「현수막 설치비」) 받는 방법의 값이다
const PLACE=/^(?:서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충[북남청]|전[북남라]|경[북남상]|제주|강남|강북|강동|강서|송파|서초|노원|마포|성북|성동|도봉|은평|종로|양천|구로|금천|영등포|동작|관악|중랑|동대문|서대문|광진|용산|홍대|잠실|성수|신촌|건대|명동|이태원|을지로|충무로|여의도|분당|판교|일산|동탄|수원|성남|용인|안양|부천|고양|파주|김포|하남|구리|의정부|안산|광명|화성|평택|천안|청주|전주|창원|포항|송도|수도권|지방|국내|해외|국제|타지역?|도서|산간|도서산간|전국|시내|시외|관내|관외|근처|근거리|장거리|반경|전|외|내|밖|이내|이하|미만|이상|초과|이후|이전|까지|지역|전지역|[가-힣]{2,5}(?:시|군|구|읍|동|도|역|권|동네|지역)|옆?동네|[동서남북중]구|\d[\d.,]*[가-힣a-z]{0,5}|[월화수목금토일]요일|주말|평일|공?휴일|명절|새벽|야간|오전|오후|당일|익일|지정|일반|기본|추가|별도|왕복|편도|착불|선불|냉장|냉동|소형|중형|대형|특대형?|[소중대특]|방문|[가-힣]{1,2}당|오토바이|다마스|라보|트럭|용달|화물|차량|발송|서비스|배송|주문|시|때|도착|보내[가-힣]{0,3}|부치[가-힣]{0,3}|엘리베이터|엘베|계단|건물|예식장|웨딩홀|행사장|자택|현장|가능|및|[없있][음는])$/;
// 값을 부르는 말은 가게마다 다르다(「배달팁」, 「택배 운임」, 「퀵 서비스 이용료」, 「설치 인건비」). 사이에 물건의 이름이 끼면(「출장 세차비」) 그 일의 값이다
const FEE=/^(.*?)(택배|퀵|배송|배달|출장|설치|포장)(?: ?(?:서비스|배송|발송|설치|시공|조립|이용|대행|작업|기사|방문|출동|운반|운송|인건|교통|수고|기름|재료|자재|박스|상자|용기|봉투|추가|기본|왕복|거리|유류|할증))* ?(?:비용?|료|요금|값|가격|단가|팁|운임비?|할증|수수료)(?![가-힣])(.*)$/;
const SIZED=/\d\s?(?:kg|g|키로|킬로|개입?|장|매|호|구|입|팩|병|박스|상자|세트|망|봉지?|단|송이|인분|평)\s*$/;
const wayOf=name=>{
  const plain=name.normalize('NFKC').replace(/\([^()]*\)|(?<=[가-힣]{2})[은는]\s*$/g,' ').replace(/^\s*\[([^\]]*)\]\s*$/,'$1').toLowerCase().trim(),names=s=>s.replace(/택배|퀵|배송|배달|출장|설치|포장/g,' ').split(/[\s,/~→·+-]+/).filter(w=>w&&!PLACE.test(w));
  const fee=FEE.exec(plain);
  const [,front,word,rest]=fee||/^(.*?)(택배|퀵|배송|배달|출장|설치|포장)(?:서비스|배송|발송)?(.*)$/.exec(plain)||[];
  if(!word||/(?:정기|무료)\s?$/.test(front)||/^\s?(?:불?포함|무료)/.test(rest))return;
  const of=names(word==='포장'?front.replace(/^.*(?:선물|낱개|개별|안전|고급|보자기|리본|박스|상자|쇼핑백|봉투|비닐|에어캡|뽁뽁이|완충|진공|스티로폼|보[냉온](?:백|팩|가방|박스)?|아이스(?:팩|박스)?|지관|띠지)\s?$/,''):front);
  if(of.length&&/^\s?(?:별도|제외|없)|가능/.test(rest)||!fee&&(names(rest).length||of.length&&(/출장|설치|포장/.test(word)||SIZED.test(front))))return;
  return {word,of:/출장|설치|포장/.test(word)?of:[],front:of};
},ways=new Map(),wayFor=name=>{if(!ways.has(name)){if(ways.size>2000)ways.clear();ways.set(name,wayOf(name));}return ways.get(name);},by=name=>wayFor(name)?.word;
// 가게는 「배송비」라고 적고 손님은 「택배로 보내 주세요」라고 한다. 「퀵배송」의 배송은 퀵이다
const wayCall=word=>word==='배송'?'(?:배송|택배|배달|퀵)':/택배|배달/.test(word)?'(?:'+word+'|(?<!(?:택배|배달|퀵)\\s?)배송)':word;
// 알리지 않을 말: 다른 낱말(「포장지」, 「배달의민족」)과 받지 않겠다고 또렷이 말한 방법(「택배 말고」, 「택배는 빼 주세요」, 「택배 안 하고 갈게요」, 「설치는 저희가 할게요」).
// 알리지 않으면 값이 빠진 채 나가니 그 밖의 말은 부탁이든 물음이든(「택배로 안 깨지게 보내 주세요」, 「배달 안 되나요?」) 모두 알린다. 값을 두고 한 말(「택배비 빼고 얼마예요?」, 「퀵비 없이 될까요?」)도 그 방법을 마다한 것이 아니다
const NO_WAY='(?!(?<=포장)(?:지(?!금)|재)|(?<=배달)의\\s*민족)(?!(?:서비스|배송|발송)?(?:으?로|[은는이가도을를만])*\\s*(?:말[고구]|대신|없이|빼(?!먹|놓|지)|아니(?!면)|제외|싫|보다|필요\\s*없|됐[고구]|하지\\s*말|x(?![가-힣a-z\\d])|(?:받|하|원하)지\\s*않|(?:저희|제|우리)가\\s*(?:직접\\s*)?(?:할[게께]|하려|하기로)|안\\s*(?:(?:하|받)[고구](?!\\s*(?:있|계))|하려|할|해(?:\\s*주셔)?도|받[을아]|보내(?:도|셔도|\\s*주셔도)|시[키켜킬]|부[르를]|불러도|쓰[고구]|쓸)))';
const COST='\\s*(?:서비스|배송|발송)?\\s*(?:비용?|료|요금)?\\s*(?:[은는이가도만]|이?랑|하고)?\\s*(?:얼마|가격|금액|요금|비용|궁금|알려|문의|어떻게|[?？])';
// 글에 적힌 금액 가운데 주문한 값으로 말한 것에서 가장 큰 것: 「5만원」, 「1만 5천 원」, 「50,000원」, 「5만 정도로」, 「오만원」, 「₩50,000」.
// 배송비, 할인, 포인트처럼 다른 돈을 말한 자리의 금액(「5만원부터 배송 무료인가요」)과 이미 치른 값(「5만원어치 샀었는데」)은 주문한 값이 아니다. 「5만원 살 건데 배송비 얼마예요」는 앞과 뒤를 나눠 본다.
// 시킨 말이 바로 이어지면(「택배 5만원 주문할게요」) 그런 자리에 있어도 주문이다. 조건으로 말한 것(「5만원 주문 시 무료배송인가요」, 「5만원 이상 구매해야 하나요」)은 아니다
const DIGIT='일이삼사오육칠팔구',spelled=word=>{let all=0,part=0,n=0;for(const c of word.replace(/ /g,''))if(DIGIT.includes(c))n=DIGIT.indexOf(c)+1;else if(c==='만'){all=(part+n||1)*1e4;part=n=0;}else{part+=(n||1)*{십:10,백:100,천:1000}[c];n=0;}return all+part+n;};
const OTHER=/(?:배송|배달|택배|퀵|출장|설치|포장)(?:서비스)? ?(?:비(?!스)|료|요금|값)|무료|할인|쿠폰|상품권|포인트|적립|거스름|예약금|계약금|선금|잔금|추가금|최소|이상|초과|미만|부터|넘(?!지)/,NEAR=/(?:배송|배달|택배|퀵|출장|설치|포장|현금)(?:으?로)? ?[은는이가]? ?$/;
const ABOUT='정도|선|안쪽|이내|이하|내외',IF='(?! ?(?:[하되이]|하시|이시)?면(?![가-힣])| ?(?:해|하셔|이어|여)야| ?시(?:에|엔|에는)?(?![가-힣])| ?(?:할|하실|하는|하시는|했을)? ?(?:때|경우)| ?인[가지]| ?(?:고객|손님|금액|기준|부터|건(?!데)))';
const ORDERED=new RegExp('^ ?(?:어치|대로|(?:'+ABOUT+'|안|사이|이상|넘게)?(?:에서|으?로|에|만큼|만)? ?(?:주문|구매|구입|결제|부탁|맞[춰추]|예약(?!금)|담아|골라|살|사려|시키|시킬|하려|할(?=[게께까건거지래 ])|필요|포장해|준비)'+IF+')'),CLAUSE=/(?<=[가-힣]데요?,?) +/;
const paid=text=>{
  const said=text.replace(/[₩\\] ?(\d[\d,]*)(?![\d,]| ?[만천])(?: ?원)?/g,'$1원').replace(new RegExp('(?<![가-힣\\d])(?:([일이삼사오육칠팔구십백천만]+(?: [일이삼사오육칠팔구십백천]+)?) ?원|([일이삼사오육칠팔구십백]*만)(?= ?(?:어치|'+ABOUT+')))','g'),(all,full,short)=>spelled(full||short)+'원');
  const won=said.split(BREAK).flatMap(part=>part.split(CLAUSE)).flatMap(part=>[...part.matchAll(new RegExp('(?<![\\d.,])(?:(\\d[\\d,]*(?:\\.\\d+)?) ?만 ?)?(?:(\\d) ?천 ?)?(\\d[\\d,]*)?(?: ?원(?!권)|(?<=[만천] ?)(?=(?:어치|'+ABOUT+'|까지|에|으로|이면)))','g'))].filter(m=>{
    const after=part.slice(m.index+m[0].length);
    return !PAST.test(/^\S*(?:\s+\S+)?/.exec(after)[0].replace(/[가-힣]으면|나왔/g,''))&&(ORDERED.test(after)||!OTHER.test(part)&&!NEAR.test(part.slice(0,m.index)));
  }));
  return Math.max(0,...won.map(([,man='',chun='',rest=''])=>man.replace(/,/g,'')*1e4+chun*1e3+rest.replace(/,/g,'')*1));
};
// 가격표의 줄 가운데 받는 방법의 값. 「현수막 설치비」는 현수막을 파는 가게에서만 그렇고, 그런 줄만 파는 가게(퀵 회사)는 모두 파는 물건이다. 거기에 「야간 추가」 같은 더하는 돈만 함께 적었어도 그렇다.
// 상품 칸(canon.products)에 다른 물건이 적혀 있으면(「맞춤 케이크」, 「꽃배달」) 그 값을 「50,000원부터」나 「문의」로 적어 상품으로 읽지 못했어도 그런 가게가 아니다. 상품 칸이 비었으면 가격표의 줄을 모두 본다.
// 나르는 값과 그날의 값(「퀵 10,000원;주말 12,000원」), 어느 가게나 적는 안내(「부가세 별도」, 「장거리는 전화 주세요」)만 있어야 그런 가게이고, 「케이크 35,000원부터」, 「꽃다발은 전화 주세요」처럼 파는 물건을 말한 줄이 하나라도 있으면 파는 물건이 따로 있다
// 상품 목록(sold)에는 「택배 수수료」와 한 이름에 값이 둘인 「배송비」가 없다. 그런 줄은 가격표의 줄(rows)에서 찾아 더하고, 값이 둘이면 비운다(null)
const HAUL=/^(?:퀵|택배|배송|배달|소?화물|서류|물건|짐|용달|운송|운반|탁송|이사|심부름|물류|오토바이|다마스|라보|트럭|\d톤|서비스|대행|전문|접수|발송|픽업|당일|긴급|급행|급송|우천|새벽|심야|할증|경유지?|대기료?)+$/,MOVE=/퀵|택배|배송|배달|화물|용달|운송|운반|탁송|이사|심부름|물류|오토바이|다마스|라보|트럭|\d톤|발송|할증|경유|대기료/,RIDE=/퀵|화물|용달|탁송|이사|심부름|오토바이|다마스|라보|트럭/;
// 나르는 일과 그 조건만 말하는가. 「소, 중, 대」, 「당일 40,000원부터」처럼 무엇으로 나르는지가 없으면 파는 물건의 이야기다. 「맞춤가구」, 「상품권」, 「청포도」는 「강남구」, 「경기도」와 끝 글자만 같으니 동네로 보지 않는다
// 이미 아는 동네에 붙었거나(「강남」과 「강남구」) 퀵이나 용달과 나란히 적었으면(「해운대구 퀵」) 동네다
const known=words=>{const ride=words.some(w=>RIDE.test(w));return words.every(w=>HAUL.test(w)||PLACE.test(w)&&(ride||!/..(?:시|군|구|읍|동|도|(?<!지)역|권)$/.test(w)||/^(?:수도|경기|강원|충청|전라|경상|제주)[도권]$/.test(w)||/[시군구읍동도역]$/.test(w)&&PLACE.test(w.slice(0,-1))));},moves=words=>words.some(w=>MOVE.test(w)),hauling=words=>known(words)&&moves(words);
// 어느 가게나 적는 안내의 말: 돈 받는 법, 더하고 빼는 돈, 거리, 문 여는 때, 물어보라는 말. END는 그 뒤에 붙는 말끝이다
const NOTE=/^(?:부가세|vat|(?:현금)?영수증|(?:세금)?계산서|카드|현금|계좌|이체|입금|결제|정산|발행|할인|추가금|예약제?|보험|보상|고객|단골|기업|대량|무게|중량|부피|(?:대기|통행|톨(?:게이트)?|재료|부품|수수)(?:비용?|료|값)|(?:주차|배송|배달|택배|퀵|출장|설치|포장)(?:비용?|료)?|거리|기타|그|후|것|내용|사항|[월화수목금토일]|첫|[첫둘셋넷]째|연중|매[주월일]|(?:연중)?무휴|휴무일?|영업일?|운영|(?:영업|운영|접수)?시간|문의|전화|연락|카톡|상담|협의|견적|안내|(?:기본)?요금표?|가격표?|금액|기준|(?:가능|불가|있|없|포함|상이|따라|다르|다름|달라|정확|자세|주[시세]|드려|드립니|됩니|입니|합니|받[습아])[가-힣]{0,5})$/i,END=/(?:은|는|이|가|을|를|에|도|만|별로?|마다|으?로|요|입니다|이에요|예요|시)+$/;
// 줄의 첫머리에 적힌 이름(「현수막은 크기에 따라 달라요」의 현수막)
const headOf=line=>line.split(/[은는](?=\s)|[:(]|\s\d/)[0].trim();
const usual=words=>words.every(w=>!/[가-힣a-z]/i.test(w)||w.length<20&&[w,w.replace(END,'')].some(x=>known([x])||NOTE.test(x)));
// 상품으로 읽지 못한 줄이 파는 물건 이야기가 아닌가. 값을 적은 줄은 나르는 값(「퀵 5,000원부터」)일 때만, 나머지는 모르는 이름이 하나도 없을 때만(「부가세 별도」, 「장거리는 전화 주세요」) 그렇다. 전화번호와 연도는 값이 아니다
const valued=line=>/\d,\d{3}|(?<![\d-])\d{4,8}(?![\d-]|\s?(?:년|[./]\d))|\d\s*[원만천]/.test(line.replace(/(?<!\d)0\d{1,2}[ .-]\d{3,4}[ .-]\d{4}(?!\d)/g,' ')),idle=line=>RULE.test(line)||hauling(headOf(line).split(/\s+/))||!valued(line)&&usual(line.split(/[\s,/·:()[\]~∼-]+/));
// 무엇에 더하거나 돌려주는 돈인가. 모르는 이름이 남으면(「돌상 보증금」, 「토퍼 추가」) 파는 물건의 이야기다
const forWhat=item=>bareOf(item).replace(/(?:추가|할증|할인|쿠폰|적립|예약금|계약금|선금|보증금|환불|위약|한도|수수료)\s?(?:금액?|비용?|요금|료|액|가)?(?![가-힣])/g,' ').split(/\s+/).filter(Boolean);
// 다른 물건을 시킨 문장이 따로 있는가(「케이크 하나 주문할게요. 배달 부탁드려요」). 나르는 일과 함께 말한 문장(「냉장고 1대 용달 예약할게요」)과 이미 산 것(「블라인드 구매했어요. 설치 부탁드려요」)은 그렇지 않다
const parts=text=>text.replace(/(\d)(?:\.| ?~ ?)(?=\d)/g,'$1-').split(/[.!?~\n]|(?<=[가-힣](?:요|다|까|죠|데|고))\s+/),WAYS=/출장|설치|포장/,cargo=(words,ride)=>words.filter(w=>!known(ride?[w,'퀵']:[w])).join(' '),afar=w=>w.replace(/(?:에서|까지|으?로)$/,'');
const buys=text=>parts(text).some(part=>/(?:주문|예약|구매|구입|제작)(?!한|하신| ?예정)|필요/.test(part)&&!PAST.test(part)&&!MOVE.test(part)&&!WAYS.test(part)&&unknown(cargo(part.split(/\s+/).map(afar))));
const namesOf=canon=>String(canon?.products||'').split(/[,、/;·\n]/).map(name=>bareOf(name).trim()).filter(Boolean);
// 받는 방법의 값(ways)과 가게의 갈래(kind). haul은 나르는 일을 파는 회사이고, maybe는 나르는 값만 읽혔지만 모르는 줄이 섞여 어느 쪽인지 모르는 가게다. 나머지는 물건을 파는 가게다
function waysOf(sold,rows,canon){
  // 「현수막 설치비」의 현수막을 상품 칸이나 가격표에 따로 적은 가게면 그 설치비는 받는 방법의 값이다. 상품 칸에 「현수막 설치」도 적은 가게의 「현수막 설치 50,000원」은 파는 일이다
  const names=namesOf(canon),wares=rows.filter(row=>row.item&&!by(row.item)),heads=new Set(rows.filter(row=>!row.item).map(row=>same(headOf(row.line)))),fits=row=>{const way=!backs(row.item)&&wayFor(row.item),of=way&&same(way.of.join(''));return way&&(!of||heads.has(of)||names.some(name=>same(name)===of)||way.of.some(w=>wares.some(x=>same(x.item).includes(same(w)))));};
  const own=row=>fits(row)||hauling(row.item.split(/\s+/))||(isPlus(row.item)||backs(row.item)||/수수료$/.test(row.item))&&(!!names.length||usual(forWhat(row.item)));
  // 때만 적은 값(「퀵 10,000원;주말 12,000원」)은 나르는 일의 그날 값이다. 평일과 주말을 다 적었거나 그 일의 곱절이 넘거나(「주말 60,000원;배달 5,000원」) 출장비나 설치비가 있는 가게면 파는 물건의 값이다
  const jobs=sold.filter(own),top=jobs.some(row=>/출장|설치|포장/.test(by(row.item)))?0:Math.max(0,...jobs.map(row=>row.price)),on=rows.map(row=>row.item&&apart(row.item)).filter(day=>day?.rest==='').map(day=>day.on).join('');
  const hauls=row=>own(row)||row.price<top*2&&!(/[1-5]/.test(on)&&/[06]/.test(on))&&(apart(row.item)?.rest===''||/^(?:심야|야간|새벽)$/.test(row.item));
  const plus=row=>hauls(row)||isPlus(row.item)||backs(row.item),kind=names.length?sold.every(hauls)&&names.every(name=>known(name.split(/\s+/)))&&moves(names)&&'haul':sold.every(plus)&&(rows.every(row=>row.item?hauls(row):idle(row.line))?'haul':'maybe');
  const lost=new Map();
  for(const {item,price} of rows){
    if(!item||!clean(item,48)||/추가금|\d\s*원\s*[,~]/.test(item)||!fits({item})||sold.some(row=>isOffer(row,item)))continue;
    const was=lost.get(same(item));
    lost.set(same(item),{item,price:was&&was.price!==price?null:price});
  }
  return {ways:[...sold.filter(fits),...lost.values()],kind,open:rows.some(row=>!row.item&&valued(row.line)&&!idle(row.line)),others:[...names.filter(name=>!by(name)),...rows.filter(row=>!row.item||!by(row.item)&&!isPlus(row.item)&&!backs(row.item)).map(row=>row.item||headOf(row.line))].filter(name=>name&&!known(name.split(/\s+/))).map(same)};
}
// 가격표에 적힌 더하는 돈: 받는 방법의 값(「배송비 3,500원」, 「택배 3,500원」)과 추가(「토퍼 추가금 3,000원」, 「인원 추가 20,000원」), 할증(「야간 할증 30,000원」). 만들 물건이 아니라 견적의 비용 줄에 들어가고, 제작 수량으로 세지 않는다.
// 추가의 앞에 붙은 요일과 때(「주말 추가 보정」, 「야간 추가 인원」), 뒤에 붙은 조건(「토퍼 추가 주문 시」, 「레터링 추가 최대 10자」, 「인원 추가 4인 이상」, 「시간 추가 30분당」)은 걷고 본다. 「토퍼(추가)」도 추가이고, 「설탕 무추가」는 아니다.
// 깎아 주는 돈과 미리 받거나 돌려주는 돈(BACK)도 더하는 돈이 아니다. 괄호에 적은 것은 그 말로 끝날 때만(KIND) 그렇다: 「인원 추가 (예약금)」은 아니고, 「인원 추가 (할인 불가)」는 더하는 돈이다
const PLUS=/^(?:(?:야간|심야|새벽|아침|저녁|오전|오후|당일|급행|긴급|밤|명절|연휴|추석|설날?|크리스마스|성탄절|준?성수기|비수기) ?)*추가 ?[가-힣\d]|(?:(?<!무)추가|할증) ?(?:금액?|비용?|요금|료)? ?(?:(?:[가-힣]{2} ?)?시|할 ?(?:때|경우))? ?(?:(?:(?:최대|최소) ?)?\d[\d.,]* ?[가-힣a-z]{1,3}(?: ?(?:이내|이상|이하|초과|미만|까지|단위))?|[가-힣]{1,2}당)?$/i,BACK=/할인|쿠폰|적립|예약금|계약금|선금|보증금|환불|위약|한도/,KIND=/(?:할인|쿠폰|적립|예약금|계약금|선금|보증금|환불|위약)(?:금액?|액|가)? ?(?:\d[\d.,]* ?[만천]? ?(?:원|%|퍼센트|프로)?)?$/;
const bareOf=name=>name.normalize('NFKC').replace(/\([^()]*\)/g,' '),noted=(name,re)=>[...name.normalize('NFKC').matchAll(/\(([^()]*)\)/g)].some(([,note])=>re.test(note.trim())),backs=name=>BACK.test(bareOf(name))||noted(name,KIND);
const isPlus=name=>{const text=bareOf(name);return !backs(name)&&(noted(name,/^추가(?:금액?|비용?|요금)?$/)||PLUS.test(strict(found(text)).reduceRight((s,t)=>s.slice(0,t.at)+' '+s.slice(t.cut),text).replace(/\s+/g,' ').trim()));};
// 「인원 추가 1인」은 세는 말을 떼어 이름으로 삼고, 가격표에 적힌 이름은 raw에 둔다. 떼면 이름이 같아지는데 값이 다르면(「인원 추가 1인 20,000원」과 「인원 추가 30,000원」) 적힌 이름 그대로 따로 둔다.
// 이름까지 같은데 값이 다르면 어느 것인지 몰라 값을 비운다(null). 그래도 더하는 돈인 것은 안다.
// 상품 칸을 채운 가게의 「주말 추가 3,000원」은 그날 값이 달라진다는 말로도 읽혀 이름 없이 온다. 만들기 전에 여쭙는 것과 별개로, 고를 수는 있게 적힌 글(line)에서 찾는다
const dayPlus=line=>{const m=/^(.{1,48}?)\s*:?\s*(\d{1,3}(?:,\d{3})+|\d{1,9})\s*원$/.exec(line);return m&&isPlus(m[1])?{item:m[1],price:Number(m[2].replace(/,/g,''))}:{};};
function charges(ctx,sold=offers(ctx)){
  const rows=priceRows(ctx.canon),{ways:carry,kind}=waysOf(sold,rows,ctx.canon),ways=kind==='haul'?[]:carry,all=[];
  for(const row of rows){
    const {item:raw,price}=row.item?row:dayPlus(row.line);
    if(!raw||!clean(raw,48)||!number(price,1e9,1))continue;
    const way=ways.find(row=>isOffer(row,raw)),each=eachOf(raw,true),item=way?way.item:each&&each.per!=='시간'?each.name:raw;
    if(way||isPlus(item))all.push({item,price,raw});
  }
  const split=new Set(all.filter(x=>all.some(o=>same(o.item)===same(x.item)&&o.price!==x.price)).map(x=>same(x.item))),out=new Map();
  for(const {item,price,raw} of all){
    const name=split.has(same(item))?raw:item,key=same(name),was=out.get(key);
    out.set(key,was&&was.price!==price?{item:was.item,price:null}:was||{item:name,price,...(name===raw?{}:{raw})});
  }
  return [...out.values()];
}
// 그 상품을 세는 말. 「1벌 35,000원」으로 적었으면 벌이고, 사람은 명으로 센다. 적지 않은 상품은 개다
const counter=ctx=>{const menu=[...offers(ctx),...units(ctx)];return item=>{const per=menu.find(row=>isOffer(row,item))?.per||'';return per==='인'?'명':/^(?:ea|pcs|갠)$/i.test(per)?'개':per||'개';};},unitOf=(ctx,item)=>counter(ctx)(item);
const isOffer=(row,name)=>same(row.item)===same(name)||!!row.raw&&same(row.raw)===same(name);
// 앞 판에서 만든 주문과 급행료, 재료표에는 가격표에 적힌 이름(「수제 쿠키 1개」)이 남아 있다. 견줄 때만 지금 부르는 이름(「수제 쿠키」)으로 맞춘다. 저장된 주문의 이름은 손님께 보낸 확인 링크에도 들어 있어 고치지 않는다
// 화면 하나를 그릴 때 여러 표가 부르므로, 가격표가 그대로면 앞에 읽은 것을 쓴다
const CALLED=new WeakMap();
function calls(ctx){
  const canon=ctx?.canon;
  if(!canon)return name=>name;
  const key=JSON.stringify([canon.products,canon.pricing,canon.priceList]),was=CALLED.get(canon);
  if(was?.key===key)return was.call;
  const by=new Map(offers(ctx).filter(row=>row.raw).map(row=>[same(row.raw),row.item])),call=by.size?name=>typeof name==='string'&&by.get(same(name))||name:name=>name;
  CALLED.set(canon,{key,call});
  return call;
}
// 12월에 받은 「1월 5일」은 다음 달이다. 연도를 적었거나 반년이 넘게 남는 날은 적힌 그대로 두고 사장님이 고친다
function coming(info,today){
  const day=info.date,next=(+day.slice(0,4)+1)+day.slice(4);
  return today&&day<today&&!/년/.test(info.fields.date)&&validDay(next)&&Date.parse(next)-Date.parse(today)<=183*86400000?next:day;
}
// 하나의 값으로 적은 상품은 그 세는 말(per)로 말한 수가 주문한 수다. 「1인 45,000원」의 「8명」과 「1벌」의 「15벌」을 「8개」, 「15개」처럼 또렷한 수로 센다.
// 다른 것을 센 수는 곱하지 않는다: 1다발 값의 「20송이」와 1장 값의 「3박스」는 비워 여쭙고, 1회 값의 「20명」은 듣는 사람의 수다
const TENS='(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)',FEW='(?:\\d[\\d,]*|(?<![가-힣])(?:'+TENS+' ?)?(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)|(?<![가-힣])(?:열|스무|서른|마흔|쉰|예순|일흔|여든|아흔|[일이삼사오육칠팔구]?백(?: ?[일이삼사오육칠팔구]?십)?|[일이삼사오육칠팔구]?십[일이삼사오육칠팔구]?)) ?';
const HEADS='명|사람|인(?!분|용|쇄|형|테|원|스|기|사|증|화|덕|삼|천|건|권)',TIMES='회(?!차|원|사|의|식|비|계|장|담|관|복|권)|번(?!째|지|길|들|거|개|호| ?(?:세트|메뉴|문항))',PACKS=/^(?:세트|박스|상자|묶음|팩|봉지|봉|다발|꾸러미|바구니|포대)$/;
const UNITS=[...THING,...SOME],wordOf=s=>s.replace(/\(.*$/,'');
function inUnits(text,per){
  const people=/^(?:명|인)$/.test(per),own=people?HEADS:per==='회'?TIMES:UNITS.find(u=>wordOf(u)===per)||per;
  // 「한 장에 얼마예요」는 하나의 값을 묻는 말이고, 「주 2회」는 주문한 수가 아니다
  const asked=text.replace(new RegExp('(?<![\\d.,])(?:(?:(?<![가-힣])(?<!'+TENS+' )한|1) ?(?:'+own+') ?당?|(?:'+own+') ?당)(?:에|은|는|이)? ?(?=(?:가격|단가|비용)?[은는이가]? ?얼마|(?:가격|단가|비용)[은는이가]? ?(?:어떻게|궁금|알|문의))','g'),' ');
  const often='(?<!(?:주|월|달에|주일에|하루에?|매[주일달]) ?)',said=asked.replace(new RegExp(often+'('+FEW+')(?:'+own+')','g'),(all,n)=>/^한 ?번$/.test(all)?all:n+'개');
  // 품목의 이름을 볼 글. 센 말은 앞뒤의 「어른」과 「만」까지 통째로 「1개」 하나로 바꾸어, 화면이 그 자리에서 이름을 찾게 한다. 「2인권」과 「30장짜리」는 손님이 부른 이름이다
  const named=asked.replace(new RegExp('(?:(?<![가-힣])(?:어른|성인|대인|아이|어린이|소인|학생|총|모두|전부) ?)*'+often+FEW+'(?:'+own+')(?!짜리|들이|입(?![가-힣])|권)(?:(?:이서|씩|만|이|가|은|는|도)(?![가-힣]))?','g'),all=>/^한 ?번$/.test(all)?all:' 1개').replace(/ 1개(?:\s+1개)+/g,' 1개');
  const crowd=/^(?:회|팀|대|건)$/.test(per)?new RegExp(FEW+'(?:'+HEADS+')','g'):null,rest=crowd?said.replace(crowd,' '):said;
  // 「20인분짜리 1개」의 20인분은 하나의 값이 아니다
  const others=UNITS.filter(u=>!alike(wordOf(u),per)&&new RegExp(FEW+'(?:'+u+')').test(text)).map(wordOf),odd=others.some(u=>u!=='개')||new RegExp('(?:(?!1(?!\\d))'+FEW+')(?:'+own+')(?:짜리|들이|입(?![가-힣]))').test(text);
  // 「3회차 수업」의 3회차는 주문한 수가 아니라 몇 번째인지다. 수를 확인받는다
  return {text:rest,named,odd,ask:rest!==said||others.length>0&&PACKS.test(per)||per==='회'&&/(?:\d|첫|[한두세네]) ?(?:회차|번째)/.test(text)};
}
function countFor(text,full,row){
  if(!row?.per)return countOf(text,full,row?.item);
  const {text:said,odd,ask}=inUnits(text,row.per),told=countOf(said,full,row.item);
  if(odd)return {...told,count:null,maybe:null,unclear:true};
  return ask?{...told,count:null,maybe:told.count||told.maybe||(told.unclear?null:1),unclear:true}:told;
}
// 「명함으로 200장이요」의 200장은 시킨 수가 아니라 「명함 200장」이라는 이름의 수다. 이름을 그대로 적지 않으면 표시로 바뀌지 않아 글에 남는다.
// 이름에 든 수를 걷고 세어 달라지면 걷은 쪽을 쓰고, 그 수량은 늘 확인을 받는다. 표시에 바로 이어 적은 또렷한 수와 세지 않는 말(「10개입」)은 그대로 둔다
function countOf(text,full,name=''){
  const asked=askedCount(text,full);
  if(asked.count)return asked;
  const rest=[...name.normalize('NFKC').matchAll(/(\d[\d,]*)\s*(?![가-힣]{1,2}입)([가-힣]+)/g)].reduce((t,[,n,word])=>t.replace(new RegExp('(?<![\\d.,])'+n.replace(/,/g,'').replace(/(\d)(?=(?:\d{3})+$)/g,'$1,?')+'\\s*'+[...word].reduceRight((more,c)=>c+(more?`(?:\\s*${more})?`:''),''),'g'),' '),text);
  const again=rest===text?asked:askedCount(rest,full);
  return again.count===asked.count&&again.maybe===asked.maybe&&again.unclear===asked.unclear?asked:{...again,count:null,maybe:again.count||again.maybe||(again.unclear?null:1),unclear:true};
}
// 다 읽지 못한 가격표에 적힌 상품을 세는 말(「12,000원/장」의 장). 답장과 견적이 「10개」가 아니라 「10장」으로 적는 데 쓴다. 세는 말을 적지 않은 상품(「명함 케이스 5,000원」)도 함께 주어야 이름이 비슷한 명함의 「장」을 빌리지 않는다
const tallies=rows=>{
  const all=new Map();
  for(const row of rows){const key=same(row.item);if(!all.has(key)||row.per&&!all.get(key).per)all.set(key,row);}
  const list=[...all.values()];
  return list.some(row=>row.per)?list.map(({item,raw,per})=>({item,...(raw?{raw}:{}),...(per?{per}:{})})):[];
};
const units=ctx=>{const told=sheetOf(ctx.canon)?.told;return told?.length?tallies(offers(ctx,told)):[];};
// 다 읽지 못한 가격표에서 손님 글과 맞춰 볼 상품. 값은 또렷이 적힌 칸에서만 온다. 못 읽은 칸과 값을 적지 않은 상품은 값 없이 이름만 넣어, 손님이 그것을 말했거나 둘이 함께 걸리면 값을 고르지 않는다
const loosely=(ctx,{rows=[],names=[]})=>{
  // 한 상품에 다른 값을 둘 적었으면(「티셔츠 12,000원/장, 티셔츠 2만원」) 어느 것인지 몰라 고르지 않는다
  const base=item=>same(eachOf(item)?.name||item),torn=item=>new Set(rows.filter(r=>base(r.item)===base(item)).map(r=>r.price)).size>1;
  const list=offers(ctx,rows).filter(row=>!torn(row.raw||row.item)),none=[...names,...rows.map(row=>row.item).filter(item=>!list.some(row=>same(row.raw||row.item)===same(item)))],off=new Set(none.map(same));
  // 함께 물은 배송비나 출장비는 상품이 아니라, 둘을 말한 것으로 치지 않는다
  return [...list.filter(row=>!off.has(same(row.item))),...none.map(item=>({item,price:null}))].filter(row=>!by(row.item));};
function parse(ctx,raw,previous,cycleDate){
  if(typeof raw!=='string'||!raw.trim()||raw.length>12000)fail('고객이 요청한 부분을 12,000자 안에서 선택하세요.');
  // 「다름이 아니라 쿠키 20개 될까요」의 다름이 아니라는 말을 꺼내는 인사다. 바꿔 달라는 말로 읽지 않게 걷는다
  const whole=raw.normalize('NFKC').replace(/다름(?:이|도)?[ \t]*아니(?:라|고|오라)(?:요|,)?/g,' '),said=spoken(whole,ctx.today,ctx.nowHHmm).trim()||whole,text=previous?said:unstamped(said),note=cakeNote(text);
  // 날짜와 시각은 파는 물건과 상관없이 읽는다. 바꿔 달라는 답에는 물건 이름이 없을 때가 많다
  const info=shopNote(note||cakeNote(text,'케이크 주문'),text,ctx);
  const names=namesOf(ctx.canon),sold=offers(ctx),shop=waysOf(sold,priceRows(ctx.canon),ctx.canon),carry=shop.ways.filter(row=>row.price);
  // 다른 물건 이야기 없이 나르는 일만 말한 글인가(「퀵 하나 불러 주세요」, 「강남에서 분당까지 퀵이요」)
  const solely=said=>!unknown(cargo(parts(said).filter(part=>!PAST.test(part)).join(' ').replace(/(?:퀵|택배|배송|배달|출장|설치|포장)(?:비용?|료|값)?|비용|요금|불러|접수|신청/g,' ').split(/\s+/).map(afar),RIDE.test(said)));
  // 물건을 세거나 시킨 문장이 따로 있으면(「가족사진 1건이요. 출장비도 알려 주세요」) 함께 물은 값이라 짐작하지 않는다. 「얼마나 하나요」, 「궁금한 게 하나 있는데요」, 「하나만 사도 되나요」의 하나는 시킨 수가 아니다
  const tell=text.replace(/(?:얼마나|어떻게|질문|문의|(?:궁금한|[볼릴할]) ?[게거]) ?하나|하나만 ?[가-힣]{1,3}도(?![가-힣])/g,' '),tallied=said=>{const {counts,unclear}=askedCount(said,said);return counts.length>0||unclear;};
  const bought=buys(text),counting=tallied(parts(tell).filter(part=>!MOVE.test(part)&&!WAYS.test(part)&&!PAST.test(part)).join('\n'));
  // 나르는 값만 읽힌 가게에서는 그것이 시킨 물건일 수 있다. 상품 칸에 나르는 일을 적은 회사는 늘 그렇고, 상품 칸이 비었으면 다른 물건을 시킨 문장이 따로 없을 때만, 모르는 줄이 섞였으면 그 일만 말한 글일 때만 그렇다.
  // 고치는 주문이 「오토바이 퀵」이면 퀵을 파는 가게다. 「다마스 퀵으로 바꿔 주세요」를 물건으로 찾는다. 「꽃배달」 주문이면 이름이 붙은 배달(「근조화환 배달」)만 물건으로 찾고 배달비는 비용으로 둔다
  const titled=row=>same(wayFor(row.item).front.join('')),mine=previous&&carry.find(row=>isOffer(row,previous.item));
  const hauler=previous?names.length?shop.kind:(shop.kind||sold.every(row=>carry.includes(row)))&&sold.some(row=>isOffer(row,previous.item)):shop.kind==='haul'?names.length||!bought:shop.kind&&!counting&&/퀵|택배/.test(text)&&!/\d ?(?:개|장|판|세트|인분|박스|상자|병|팩|봉)/.test(text)&&solely(text);
  const ways=hauler?[]:mine&&titled(mine)?carry.filter(row=>!titled(row)):carry,things=sold.filter(row=>!ways.includes(row));
  // 「택배로 2개 보내 주세요」와 「배달 30개 부탁드려요」의 수는 보낼 물건의 수다. 이름에 바로 붙은 수만, 나르는 일이면 그 일을 센 수(건, 번, 곳)만 그것을 시킨 수로 센다. 「도시락 배달 예약하려고요. 20개요」처럼 앞에 이름이 붙었으면 그 이름의 수다
  const numbered=row=>{const at=text.replace(new RegExp(spot(row.item).source+(titled(row)?'(?!으?로)':'(?=\\s*(?:\\d+|하나(?!요)|둘|셋|넷|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*'+(WAYS.test(by(row.item))?'':'(?:건|번|회|곳|군데)')+')'),'gi'),mark(0));return at!==text&&countFor(at,text,row).count!==null;};
  const alone=row=>{
    const word=by(row.item),fee=new RegExp(word+'(?:서비스)? ?(?:비|료|요금|값)').test(text),rest=same(text.replace(spot(row.item,'gi'),' '));
    // 이 가게가 따로 파는 물건을 말한 글이면 그 물건을 시킨 것이다. 물건 이름을 몰라도 세거나 시켰으면 그렇고, 상품 칸에 그 일을 적은 가게(「에어컨 설치」)만 그 일로 짐작한다
    if(bought||shop.others.some(name=>rest.includes(name))||(counting||fee&&tallied(tell))&&!(names.length&&names.every(name=>name.includes(word))))return false;
    // 이름이 붙은 배달로만 값을 적은 가게(「꽃배달 50,000원;근조화환 배달 60,000원;계좌 국민은행」)는 그 이름이 파는 물건이다. 그 이름의 물건이나 값을 정하지 않은 물건을 따로 적었으면 배달비다
    if(shop.kind&&!shop.open&&titled(row)&&!shop.others.some(name=>name.includes(titled(row))))return true;
    return new RegExp(WAYS.test(word)?word+'(?!으?로)'+NO_WAY:'(?:'+spot(row.item).source+'|'+wayCall(word)+')'+COST,'i').test(text);
  };
  // 이름을 줄이거나 늘려 부른 상품까지 함께 본다
  const find=menu=>{
    let rest=same(text);
    const items=[];
    for(const row of [...menu].sort((a,b)=>same(b.item).length-same(a.item).length)){
      const key=same(row.item);
      if(rest.includes(key)&&spot(row.item).test(text)){items.push(row);rest=rest.replaceAll(key,' ');}
    }
    return {menu,items,rest,goods:choose(menu,text,{exact:items})};
  };
  const hit=({items,goods})=>items.length||goods.item||goods.maybe||goods.many;
  let found=find(things);
  // 바꿔 달라는 글에는 주문한 물건이 따로 있으니 받는 방법을 물건으로 찾지 않는다
  if(!previous)for(const pick of [numbered,alone]){
    // 같은 방법의 다른 줄(「주말 배달」)도 함께 놓고 고른다. 이름이 붙은 줄(「도시락 배달」)을 시켰으면 그것만 놓는다
    const rows=hit(found)?[]:ways.filter(pick),other=rows.length?find([...things,...rows.some(titled)?rows:ways.filter(row=>rows.some(x=>by(x.item)===by(row.item)))]):null;
    // 가격표에 없는 물건을 시킨 글(「머그컵 주문할게요. 택배 2건이요」)이거나 앞에 붙은 이름을 따로 파는 가게면(「도시락 30,000원부터;도시락 배달 6,000원」) 수를 붙여 말했어도 확인을 받는다
    if(other&&hit(other))found={...other,guess:pick===alone||rows.some(row=>titled(row)&&shop.others.some(name=>name.includes(titled(row))))||unknown(rows.reduce((t,row)=>t.replace(spot(row.item,'gi'),' ').replace(new RegExp(wayCall(by(row.item))+'(?:서비스)? ?(?:비용?|료|요금|값)?','g'),' '),text))};
  }
  // 상품 칸이 빈 가게는 나르는 값만 적혀 있어도 그 일을 파는 가게인지 모른다. 모르는 줄이 섞였거나 다른 것도 말한 글이면(「도시락 30개 배달 부탁드려요」) 확인을 받는다. 퀵이나 용달을 적은 가게는 나르는 회사로 보되 물건을 센 글이면 여쭙는다
  if(!previous&&hauler&&!names.length&&(shop.kind!=='haul'||(counting||!found.items.some(row=>RIDE.test(row.item)))&&!solely(found.items.reduce((t,row)=>t.replace(spot(row.item,'gi'),' '),text))))found={...found,guess:true};
  // 모르는 말이 섞여 다 읽지 못한 가격표면, 이름과 값이 또렷이 적힌 칸에서 한 번 더 찾는다. 나머지 글에 다른 조건이 있을 수 있어 값은 늘 확인을 받는다(loose)
  const paper=previous?null:sheetOf(ctx.canon);
  // 「긴팔 티셔츠는 가격 문의」라고 따로 적은 이름을 물은 글에는 그 안의 짧은 이름(티셔츠)의 값을 넣지 않는다
  const apart=(paper?.own||[]).some(name=>found.items.some(row=>same(name)!==same(row.item)&&same(name).includes(same(row.item)))&&spot(name).test(text));
  if(paper?.rows?.length&&(apart||!hit(found))&&!/변경|바[꾸꿔]|대신|말[고구]|수정|아니[라고에예]|아닙|않고|(?<![가-힣])안 ?(?:[가-힣]{1,4}[고구](?:요|(?![가-힣]))|사(?!용|진|이)|[살삽]|시[키켜킬]|할[게래])|(?:주문|구[매입]|예약|신청|결제)[은는을를도]? ?안|(?:사|시키|주문하|구[매입]하|예약하|신청하)지[는도]? ?[않말못]|없이|필요 ?없|(?<!빼) ?(?:빼 ?(?:[고구주서요]|겠|도|면)|[뺄뺍])|제외/.test(text)){
    const other=find(loosely(ctx,paper)),row=other.goods.many?null:other.goods.item||other.goods.maybe;
    // 「1호 35,000원, 초코 1호 40,000원」에서 초코를 말한 손님에게 이름 없이 적은 1호의 값을 넣지 않는다
    const kind=row?.price&&(paper.kinds||[]).some(kind=>!same(row.item).includes(same(kind))&&spot(kind).test(text));
    // 「펌 8만원부터」의 펌처럼 상품 칸에 적은 이름이면 값을 몰라도 품목은 넣어 둔다
    if(apart)found={...other,guess:true,loose:!!row?.price};
    else if(row&&!kind&&(row.price||String(ctx.canon.products||'').split(/[,、/;\n]/).some(name=>same(name)===same(row.item))))found={...other,guess:true,loose:!!row.price};
  }
  const {menu,items,rest,goods}=found;
  // 고치는 주문에 이미 들어 있는 값(「비용 더하기」로 적은 택배)은 넣지 않았다고 말하지 않는다
  const had=previous?[previous.item,...(previous.lines||[]).map(x=>x.item)].map(by):[];
  // 찾은 물건의 이름(「포장 세트」)을 걷은 글에서 띄어 쓴 그대로 본다. 붙여 보면 「퀵 지금」이 「포장지」와 같은 꼴이 된다
  const open=items.reduce((t,row)=>t.replace(spot(row.item,'gi'),' '),text);
  // 곳마다 값이 다르면 글에 적힌 곳의 줄을, 그다음은 짧은 이름(「택배」와 「택배 도서산간」)을 먼저 보인다. 방법을 둘 말했으면(「퀵이나 택배로요」) 방법마다 하나씩 먼저다
  const here=row=>row.item.split(/[\s(),/]+/).filter(w=>w.length>1&&!by(w)&&text.includes(w)).length;
  const way=ways.filter(row=>!menu.includes(row)&&!had.includes(by(row.item))&&new RegExp(wayCall(by(row.item))+NO_WAY,'i').test(open)).sort((a,b)=>here(b)-here(a)||a.item.length-b.item.length).map((row,i,all)=>({row,nth:all.slice(0,i).filter(o=>by(o.item)===by(row.item)).length})).sort((a,b)=>a.nth-b.nth).slice(0,3).map(x=>x.row).map(({item,price})=>({item,price}));
  // 상품 이름에 든 숫자(증명사진 4장)는 수량이 아니다. 이름을 표시로 바꾼 글에서 세고, 그 표시에 바로 이어 적은 수만 확인 없이 받는다. 이름이 단위 낱말 하나(세트)면 바꿀 것이 없다
  const bare=t=>items.filter(row=>!UNIT.test(same(row.item))).reduce((t,row,i)=>t.replace(spot(row.item,'gi'),mark(i)),t);
  const change=/변경|바[꾸꿔]|대신|말고|수정|아니라/.test(text);
  // 바꿔 달라는 글에서 찾은 상품은 짐작으로만 쓴다
  const good=change||found.guess?null:goods.item,near=good?null:goods.item||goods.maybe;
  const counted=bare(stripUnitQuestions(text)),told=countFor(counted,text,good||near),{counts}=told,named=(good||near)?.per?inUnits(text,(good||near).per).named:text;
  // 품목이 여럿이면 적힌 수가 다른 상품의 이름에 든 수(「명함 200장 500장 얼마예요」)이거나 한 품목의 수일 수 있어 확인을 받는다
  // 「쿠키로 5만원 주문할게요」처럼 값으로만 말한 주문이 몇 개인지는 사장님이 정한다. 하나의 값이면(「3천원짜리 쿠키요」) 묻지 않는다
  const silent=!told.count&&!told.maybe&&!told.unclear&&(good||near)?.price&&paid(counted)>=(good||near).price*2;
  const asked=goods.many&&told.count?{...told,count:null,maybe:told.count,unclear:true}:silent?{...told,unclear:true}:told;
  // 추가금이 적힌 것(토퍼, 레터링)을 부탁했으면 기본값을 단가로 넣지 않는다. 더한 값을 사람이 적는다. 「주말 추가금」은 아래에서 받는 날로 본다
  const lettering=info?.fields.lettering,fees=feeNames(ctx.canon).filter(name=>name==='레터링'?lettering&&lettering!=='없음':rest.includes(same(name))),plus=fees.some(name=>!dayOnly(name));
  const stop=/취\s*소|쥐\s*소|환불|철회|하지\s*마|거절|안\s*할|(?<![가-힣])그만/.test(text);
  // 여러 개면 값이 달라진다고 적은 가게(「30장 이상 10,000원」)에서 그만큼 시켰거나 몇 개인지 모르면 단가를 비워 여쭌다. 한 개 값을 그대로 곱하지 않는다
  const steps=!stop&&!!(good||near)&&stepped(ctx.canon,menu,good||near,asked.count||asked.maybe||(asked.unclear?null:1),text),held=plus||steps;
  // 요일마다 값이 다른 가게면 고른 상품의 날마다의 값(days)과, 품목을 손으로 적으셨을 때 볼 상품별 값(varies)을 함께 낸다
  const week=stop?null:weekOf(ctx.canon,menu),days=!week||!(good||near)&&items.length?[]:daysFor(week,good||near,text).map(v=>held?{...v,price:null}:v),varies=week?variesOf(week):[];
  // 값을 여쭐 때 화면이 곁에 보일, 적으신 그대로의 가격표(sheet)와, 모르는 말이 섞여 다 읽지 못한 가격표인지(rough)
  const sheet=!stop&&paper?paper.text:'',rough=!!sheet&&!!paper.rows;
  const warning=stop?'취소나 거절 가능성이 있습니다. 새 견적을 만들지 말고 고객과 확인하세요.':
    change?'변경 요청입니다. 기존 주문을 골라 변경 전후를 대조하세요.':
    note?.review||goods.many||counts.length>1||held?'모호한 조건이나 가격 질문이 있습니다. 고객이 적은 가격은 쓰지 않았습니다.':'잘린 문장과 고객의 마지막 요청을 원본에서 확인하세요.';
  const [match,y,m,d]=text.match(/\b(20\d\d)[./-](\d\d?)[./-](\d\d?)(?!\d)/)||[];
  // 위에서 읽고 비워 둔 날짜와 「10:30 전에」 같은 시각을 여기서 되살리지 않는다
  const iso=match&&!info?[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-'):'',noted=validDay(info?.date)?coming(info,ctx.today):'';
  const times=[...text.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)/g)].filter(m=>!BEFORE.test(text.slice(m.index+m[0].length).slice(0,24)));
  // 「3:30」은 새벽이 아니라 오후일 때가 많다. 여덟 시부터만 적힌 그대로 읽고, 그 앞은 비워 두어 확인을 받는다
  const time=times.length===1&&+times[0][1]>7&&!/오전|오후|\d\s*시(?!간)/.test(text)?times[0][0].padStart(5,'0'):'';
  if(previous&&!stop){
    const scheduled=typeof cycleDate==='string'&&validDay(cycleDate),own=previous.lines?null:sold.find(row=>isOffer(row,previous.item));
    const call=calls(ctx),before=previous.lines?.[0]||previous;
    const {unsure,part,...read}=asks(own?.per?inUnits(text,own.per).text:text,{...before,item:call(before.item),date:scheduled?cycleDate:previous.date,time:previous.time,amount:previous.amount},{items:menu,today:ctx.today,lines:previous.lines?.map(x=>({...x,item:call(x.item)})),plus:fees.length>0});
    // 정기 주문에 온 문의는 품목과 수량을 함께 말하기도 한다. 명확한 날짜와 시각은 새 문의와 같이 읽고
    // 여러 후보가 섞였으면 회차의 기본값으로 조용히 돌아가지 않게 해당 칸을 비운다.
    if(scheduled){
      const direct=!change&&!/아니|또는|[이거]나|혹은|[~∼]/.test(text);
      const hint={date:noted||(validDay(iso)?iso:''),time:clock(info?.time)?info.time:time};
      for(const k of ['date','time'])if(read.unread.includes(k)){
        read.fields[k]=direct?hint[k]:'';
        if(read.fields[k])read.unread=read.unread.filter(key=>key!==k);
      }
    }
    return {...read,said:text,...(own?.per?{per:own.per}:{}),stop,change:true,unsure,part,...(way.length?{way}:{}),warning:'바뀐 값만 제안합니다. 단가와 요청 내용을 확인하세요.'+
      (part==='first'?' 일부를 먼저 달라는 말로 보여 전체 수량은 그대로 두었습니다. 건넨 만큼은 일부만 건넨 것으로 적어 주세요.':'')+
      (part==='pack'?' 나눠 담는 수는 전체 수량과 따로 확인하세요.':'')+
      (previous.lines?' 묶음 품목의 수량과 단가는 줄별로 직접 수정하세요.':'')+
      (unsure?' 애매한 조건은 원본과 대조해 직접 입력하세요.':'')};
  }
  // ‘총 12장, 2장씩 포장’처럼 한 가지로 읽히고 정확히 나눠질 때만 채운다.
  const packed=counted.replace(/[\uE010-\uE0FF]/g,' ').trim().match(/^(?:총|합계)\s*([1-9]\d{0,2})\s*(개|건|판|세트|장|명)\s*[,，]?\s*([1-9]\d{0,2})\s*\2씩\s*(?:포장|나눠\s*담)(?:\s*(?:부탁(?:해요|드려요|드립니다)?|해주세요|해\s*주세요|요))?[.!]?\s*$/u);
  const packing=!stop&&!change&&items.length===1&&packed&&+packed[1]%+packed[3]===0?{total:+packed[1],unit:packed[2],each:+packed[3]}:null;
  // 수를 말했는데 정하지 못한 수량은 unread로, 확인을 받고 쓸 수량은 maybe로 알린다. 아무 말이 없으면 둘 다 없다.
  // said는 보낸 사람과 보낸 시각을 걷은 손님의 말이다. 화면이 날짜와 품목을 짐작할 때 이 글을 본다. named는 하나의 값 상품을 센 말(「4회」, 「어른 두 명」)을 「1개」로 바꾼 글로, 품목의 이름을 볼 때만 쓴다. per는 그 상품을 세는 말(벌, 인)이고, units는 품목을 고치셨을 때 볼 다른 상품들의 세는 말이다
  const kinds=stop?[]:tallies([...offers(ctx),...units(ctx)]);
  return {said:text,...(named!==text?{named}:{}),...((good||near)?.per&&!stop?{per:(good||near).per}:{}),...(kinds.length?{units:kinds}:{}),warning:packing?'전체 '+packing.total+packing.unit+', '+packing.each+packing.unit+'씩 '+(packing.total/packing.each)+'묶음입니다. 포장 조건을 확인하세요.':warning+(asked.split?' 전체 주문 수량을 따로 확인하세요.':''),...(packing?{packing}:{}),stop,change,counts,unread:stop?[]:[...(goods.many?['item']:[]),...(!packing&&(asked.unclear||asked.maybe)?['count']:[])],
    maybe:stop?{}:{...(packing||!asked.maybe?{}:{count:asked.maybe}),...(near?{item:near.item,price:held?null:near.price}:{})},...(days.length?{days}:{}),...(varies.length?{varies}:{}),...(days.length||varies.length?{off:restDays(ctx.today)}:{}),...(plus?{plus}:{}),...(steps?{steps}:{}),...(found.loose&&!held&&!stop?{loose:true}:{}),...(sheet?{sheet}:{}),...(rough?{rough}:{}),...(way.length&&!stop?{way}:{}),fields:stop?{}:{
    item:good?good.item:'',price:good&&!held?good.price:null,
    count:packing?packing.total:asked.count,
    date:noted||(validDay(iso)?iso:''),
    time:clock(info?.time)?info.time:time}};
}
function settings(ctx){
  const rows=[ctx.canon.products,ctx.canon.pricing,ctx.canon.oneLiner].join(';').normalize('NFKC').split(/[;\n]/).map(s=>s.trim().replace(/\s+:/,':'));
  function read(name,regex){
    const own=savedRule(ctx.canon,name),set=new Set(own?[own]:rows.filter(r=>r.startsWith(name+':')).map(r=>r.slice(name.length+1).trim()));
    if(!own&&ctx.facts?.get(name)?.value)set.add(ctx.facts.get(name).value.trim());
    if(!set.size)return null;
    const value=[...set][0],m=regex.exec(value);
    if(set.size>1||!m)fail(own?'저장해 둔 영업시간을 읽지 못했습니다. 가게 업무의 자료 탭에서 「영업시간」을 다시 저장해 주세요.':
      ['영업시간','휴무일','최소 준비시간','하루 제작 한도'].includes(name)?'가게 정보에 적은 「'+name+'」 줄이 두 곳에 다르게 적혀 있거나 읽을 수 없습니다. 가게 업무의 자료 탭에서 「영업시간」을 한 번 저장하면 그 값만 봅니다.':
      name+' 설정이 모호합니다. 사업계획서와 가게 정보를 확인하세요.');
    return m;
  }
  const hours=read('영업시간',/^(\d\d:\d\d)\s*[~-]\s*(\d\d:\d\d)$/);
  if(hours&&(!clock(hours[1])||!clock(hours[2])||hours[1]>=hours[2]))fail('영업시간을 확인하세요.');
  const days=read('휴무일',/^(.+)$/)?.[1].split(/[,/\s]+/).filter(Boolean)||[];
  if(days.some(s=>!validDay(s)&&!/^([일월화수목금토]요일|없음|연중무휴)$/.test(s)))fail('휴무일을 확인하세요.');
  const prep=read('최소 준비시간',/^(\d{1,3})\s*시간$/);
  const rule=ctx.canon.orderRules;
  if(rule?.unavailable||rule?.planUnavailable||rule?.leadHours!=null&&
    (!number(rule.leadHours,999)||prep&&+prep[1]!==rule.leadHours))fail('공방의 준비시간과 사업계획서를 확인하세요.');
  const hoursNeeded=rule?.leadHours??(prep?+prep[1]:null);
  return {hours,days,leadMinutes:hoursNeeded==null?null:hoursNeeded*60,limit:+(read('시간당 제작 한도',/^([1-9]\d{0,2})\s*개$/)?.[1]||0),
    dayLimit:+(read('하루 제작 한도',/^([1-9]\d{0,3})\s*개$/)?.[1]||0)};
}
// 그 날과 시각에 받을 수 있는지 본다. 걸리면 까닭을 모두 말하고(reason) 그 종류를 함께 낸다(kinds): lead 준비시간, closed 쉬는 날, hours 영업시간, slots 예약표, limit 제작 한도.
// 이 규칙은 사장님이 정한 것이라, 알고도 그때 하기로 한 종류(order.agreed)로는 다시 막지 않는다. 적어 둔 그 날과 시각(at)에만 통한다. passed는 그렇게 넘긴 종류다. 이미 지난 시각은 넘길 수 없어 종류가 없다.
// begun은 이미 만들고 있는 주문이다. 남은 것을 건넬 때라 준비시간을 새로 재지 않고, 지난 시각인지만 본다
const KINDS=['lead','closed','hours','slots','limit'];
// 가게가 정한 두 한도. 하나만 말하면 넘긴 뒤에야 나머지를 알게 되니 넘는 것을 모두 말한다. key는 그때 이미 잡혀 있는 수(loads)의 이름이다
const CAPS=[{key:'hour',rule:'limit',name:'시간당',span:'한 시간에',when:'같은 시간에'},{key:'day',rule:'dayLimit',name:'하루',span:'하루에',when:'같은 날'}];
const long=m=>[m>=60?Math.floor(m/60)+'시간':'',m%60?m%60+'분':''].filter(Boolean).join(' ');
function availability(ctx,orders,order,suggest=true,begun=false){
  const rules=settings(ctx), now=minute(ctx.today,ctx.nowHHmm);
  // 이 주문만으로 한도를 넘으면(alone) 어느 시각에도 만들 수 없다. 다른 시각 대신 나누어 받을 수 있는지 여쭙게 한다
  const caps=CAPS.filter(c=>rules[c.rule]),alone=caps.filter(c=>order.count>rules[c.rule]);
  // 그 상품을 세는 말로 적는다. 품목이 여럿이면 개다
  const unit=alone.length&&!(order.lines?.length>1)?unitOf(ctx,order.item):'개',tail=(yes,no)=>(unit.charCodeAt(unit.length-1)-0xac00)%28?yes:no;
  const limits=(date,time)=>{
    const has=loads(booked,date,time),more=caps.filter(c=>!alone.includes(c)&&has[c.key]+order.count>rules[c.rule]).map(c=>`${c.when} ${has[c.key]}개가 잡혀 있습니다. ${c.name} ${rules[c.rule]}개 한도를 넘습니다.`),wide=alone.at(-1);
    return [...(wide?[`${order.count}${unit}${tail('은','는')} ${alone.map(c=>c.name+' 제작 한도 '+rules[c.rule]+unit).join(tail('과 ','와 '))}${tail('을','를')} 넘습니다.`]:[]),...more,
      ...(wide&&!more.length&&has[wide.key]?[`${wide.when} 이미 ${has[wide.key]}개가 잡혀 있습니다.`]:[]),...(wide?['나누어 받을 수 있는지 손님께 여쭤 보세요.']:[])].join(' ');
  };
  const booked=Object.entries(ctx.state).filter(([k,o])=>k.startsWith('order_')&&['reserved','paid','picked'].includes(o?.stage));
  for(const o of orders)if(o.id!==order.id&&o.confirmed)booked.push([o.id,o]);
  for(const o of ctx.dailyBookings||[])booked.push(['import_'+o.id,o]);
  const windows=ctx.tables.예약가능||[],held=ctx.tables.취소자리||[];
  // 걸리는 까닭을 [종류, 말]로 모두 모은다. 지난 시각이면 그 말만 한다
  function blocks(date,time){
    const list=[],at=minute(date,time),lead=begun?0:Math.max(rules.leadMinutes||0,order.leadMinutes||0);
    if(at<=now)return [['',begun?'이미 지난 시각입니다. 남은 것을 건넬 때를 다시 적어 주세요.':'이미 지난 시각입니다.']];
    const limit=limits(date,time);
    if(limit&&alone.length)list.push(['limit',limit]);
    if(at<=now+lead)list.push(['lead',`준비시간이 부족합니다. ${lead>(rules.leadMinutes||0)?'이 주문':'가게'}의 준비시간은 ${long(lead)}인데 ${long(at-now)} 남았습니다.`]);
    if(rules.days.includes(date)||rules.days.includes('일월화수목금토'[new Date(date).getUTCDay()]+'요일'))list.push(['closed','휴무일입니다.']);
    if(rules.hours&&(time<rules.hours[1]||time>=rules.hours[2]))list.push(['hours','영업시간을 벗어납니다.']);
    const hits=rows=>{
      const day=rows.filter(r=>r.날짜===date).map(r=>[String(r.시작).padStart(5,'0'),String(r.종료).padStart(5,'0'),r.예약창]);
      if(day.some(([a,b])=>!clock(a)||!clock(b)||a>=b))fail('예약표의 시각을 확인하세요.');
      return day.filter(([a,b])=>a<=time&&time<b);
    };
    const slots=hits(windows);
    if(windows.length&&(slots.length!==1||slots[0][2]!=='공개')||hits(held).length)list.push(['slots','예약표에서 받을 수 있는 시각을 확인하세요.']);
    if(limit&&!alone.length)list.push(['limit',limit]);
    return list;
  }
  // 한도는 넘기기로 한 때(agreed.load)보다 더 찼거나, 그때는 넘지 않던 한도까지 넘으면(그사이 하루 한도를 낮추셨으면) 다시 여쭌다. load가 없으면 이미 확정해 잡아 둔 자리거나 방금 누르신 것이다
  const has=loads(booked,order.date,order.time),room=Object.fromEntries(caps.filter(c=>has[c.key]+order.count>rules[c.rule]).map(c=>[c.key,has[c.key]])),seat=order.agreed?.at===order.date+' '+order.time?order.agreed:null;
  const known=(seat?.of||[]).filter(kind=>kind!=='limit'||!seat.load||Object.keys(room).every(key=>room[key]<=seat.load[key]));
  const all=blocks(order.date,order.time),left=all.filter(([kind])=>!kind||!known.includes(kind)),kinds=left.map(([kind])=>kind),reason=left.map(([,text])=>text).join(' '),options=[];
  // 이 주문만으로 한도를 넘으면 다른 시각도 마찬가지라 찾지 않는다
  if(suggest&&reason&&!alone.length&&(rules.hours||windows.length)&&(order.leadMinutes!=null||rules.leadMinutes!=null)){
    const start=minute(order.date,order.time);
    for(let i=1;i<=48&&options.length<3;i++)for(const delta of [i,-i]){
      const stamp=dateAt((start+delta*30)*60000),date=stamp.slice(0,10),time=stamp.slice(11,16);
      if(date<order.date||options.length>=3||blocks(date,time).length)continue;
      options.push({date,time});
    }
  }
  return {reason,kinds,passed:all.map(([kind])=>kind).filter(kind=>known.includes(kind)),room,options,leadMinutes:rules.leadMinutes,
    ...(kinds.includes('limit')&&alone.length?{split:`${alone.map(c=>`${c.span} ${rules[c.rule]}${unit}`).join(', ')}까지 준비할 수 있습니다. 나누어 받으실 수 있을까요?`}:{})};
}
// 이 견적에서 넘기고 갈 종류(of). 사장님이 화면에서 누른 것(told)에, 같은 날과 시각으로 이미 한 약속을 더한다. 확정한 주문은 그때 건네기로 했고, 앞 견적은 넘긴 것이 적혀 있다.
// 한도는 개수가 늘면 다시 여쭙는다. 앞 견적에서 넘긴 한도에는 그때 이미 잡혀 있던 수(load. 넘은 한도의 것만)가 따라온다
function agreedOf(previous,told,at,count){
  const of=new Set((Array.isArray(told)?told:[]).filter(kind=>KINDS.includes(kind)));
  let load;
  for(const o of [previous,previous?.pending])if(o&&o.date+' '+o.time===at)for(const kind of o.confirmed?KINDS:o.agreed?.of||[]){
    if(of.has(kind)||kind==='limit'&&count>o.count)continue;
    of.add(kind);
    if(kind==='limit'&&!o.confirmed)load=o.agreed.load;
  }
  return {at,of:KINDS.filter(kind=>of.has(kind)),...(load?{load}:{})};
}
// 견적과 주문에 적어 둘 것. 걸리지 않은 것까지 적으면 나중에 생긴 까닭을 말없이 넘기니 실제로 넘긴 것만 남기고, 한도를 방금 누르셨으면(told) 지금 잡혀 있는 수를 함께 적는다
const passOf=({at,load},{passed,room},told)=>({at,of:passed,...(!passed.includes('limit')?{}:Array.isArray(told)&&told.includes('limit')?{load:room}:load?{load}:{})});
function preview(ctx,store,v){
  const {id,item,count,date,time,terms,image,rush,rate,leadMinutes}=v;
  let price=v.price;
  const previous=store.orders.find(o=>o.id===id);
  if(id&&(!previous||previous.cancelled||previous.version!==v.version))fail('주문이 바뀌었습니다. 다시 열어 주세요.');
  if(!clean(item,48)||!item.trim()||typeof terms!=='string'||!clean(terms.replace(/[\r\n\t]/g,' '),180)||typeof image!=='string'||image.length>240||
    !number(count,999,1)||!number(price,1e9,1)||!validDay(date)||!clock(time)||typeof rush!=='boolean'||
    !number(rate,100)||!rush&&rate!==0||leadMinutes!=null&&!number(leadMinutes,60000))fail('품목과 수량, 단가, 일정, 추가 요금과 공개 조건을 확인하세요. 연락처는 넣지 마세요.');
  // 발행한 정기 견적을 다시 고칠 때도 처음 선택한 회차 안에서만 제안한다.
  const month=previous?.sourceMonth||(!previous&&v.repeat?.month);
  if(month&&date.slice(0,7)!==month)fail('정기 견적은 해당 달 안에서 날짜를 골라 주세요. 다른 달에는 별도 주문을 만들어 주세요.');
  if(rush&&rate===0)fail('급행료를 1~100%로 입력하거나 급행 주문 선택을 해제하세요.');
  if(image){
    let url;
    try{url=new URL(image);}catch{}
    let unsafe=true;
    try{const decoded=decodeURIComponent(image);unsafe=contact(decoded)||/%[0-9a-f]{2}/i.test(decoded);}catch{}
    if(unsafe||url?.protocol!=='https:'||url.username||url.password||url.search||url.hash)fail('공개 시안은 연락처, 인증 정보와 쿼리가 없는 https 주소만 쓰세요.');
  }
  const call=calls(ctx),prior=previous?.tier&&same(call(previous.tier.item))===same(call(item))?previous.tier:null;
  const tier=require('./solio-daily-fulfillment.cjs').tier(item.trim(),v.tier,prior);
  if(tier)price=count>=tier.min?tier.sale:tier.regular;
  const extras=v.extras??[],lines=[{item:item.trim(),price,count,fee:false}];
  if(!Array.isArray(extras)||extras.length>7)fail('추가 품목과 비용은 7줄까지 적을 수 있습니다.');
  let units=count,products=price*count,fees=0;
  // 깎아 드리는 조건(deal)은 방금 사장님이 정한 것이라, 가격표와 맞지 않아 여쭐 말(warnings)과 따로 둔다
  const warnings=[],deal=tier?tier.min+'개 이상 '+won(tier.sale)+' / 정상가 '+won(tier.regular)+' / 적용 단가 '+won(price):prior?'기존 묶음 할인 조건을 해제합니다.':'';
  // 앞 판에서 「수제 쿠키 1개」로 만든 주문을 다시 고칠 때는 그 이름을 그대로 둔다. 부탁하지 않은 품목이 바뀐 것처럼 보이지 않게 한다
  const kept=(name,entry)=>(previous?.lines||[previous]).some(l=>l&&same(l.item)===same(name))?name:entry.item;
  const menu=offers(ctx),week=weekOf(ctx.canon,menu),day={};
  // 날만 옮기고 앞 견적의 값을 그대로 둔 줄인가. 그사이 가격표의 단가가 바뀌었어도 손으로 새로 정하신 값이 아니다
  const was=previous?previous.pending||previous:store.orders.find(o=>o.id===v.repeat?.id);
  const asWas=(entry,price)=>!!was&&was.date!==date&&(was.lines||[was]).some((l,i)=>isOffer(entry,l.item)&&(l.price===price||!i&&was.tier?.regular===price));
  // 이 견적에 든 상품들. 여러 날을 함께 적은 견적이면 줄마다 다른 날의 값이다. 그날의 값을 모를 때는 맨 앞의 것에서 여쭈므로, 손으로 정한 값은 뒤에 둔다
  const goods=[{item,price:tier?.regular??price},...extras].filter(x=>!x?.fee&&typeof x?.item==='string').map(x=>({row:menu.find(e=>isOffer(e,x.item)),price:x.price})).filter(x=>x.row)
    .map(x=>({row:x.row,own:x.price!==x.row.price&&!asWas(x.row,x.price)})).sort((a,b)=>a.own-b.own).map(x=>x.row);
  // 가격표의 값과 다른가. 요일마다 값이 다른 가게면 받는 날의 값과 견주고, 그날의 값을 모르면 가격표나 앞 견적의 값 그대로일 때 여쭌다. name은 화면이 그 줄을 찾는 이름이고, dealt는 여러 개일 때의 값을 방금 정했다는 표시다
  const differs=(entry,price,count,name=entry.item,rows=menu,days=week,dealt=false)=>{
    const to=onDate(days,entry,date,rows===menu?goods:[]),one=to?to.price:entry.price;
    if(to)day[name]={item:to.price?to.item:'',price:to.price,...(to.dated&&to.price?{dated:true}:{})};
    // 날을 옮긴 견적의 값은 앞 날의 것이다. 받는 날의 값이 앞 날과 다르면(평일 단체 27,000원을 주말로 옮겼다) 손으로 새로 정하신 값으로 보지 않는다
    const moved=!!to&&(to.dated||asWas(entry,price)&&onDate(days,entry,was.date,rows===menu?goods:[])?.price!==to.price);
    // 여러 개면 값이 다르다고 적은 가게다. 한 개 값이 그대로일 때만 여쭙고, 손으로 고친 값은 그대로 둔다. 주말인데 평소 값이면 아래에서 받는 날의 값을 말한다
    if(!dealt&&one&&(price===one||price!==entry.price&&!moved)&&stepped(ctx.canon,rows,entry,count))return price===one?won(price)+'은 '+(to?'받는 날의':'평소')+' 가격입니다. 이 수량이면 가격이 다르다고 적어 두셨습니다.':'';
    if(!to)return price===entry.price?'':'등록 단가 '+won(entry.price)+'과 다릅니다.';
    if(to.price)return price!==to.price?'받는 날의 가격은 「'+to.item+'」 '+won(to.price)+'입니다.':to.dated?'받는 날의 상품은 「'+to.item+'」입니다.':'';
    if(price!==entry.price&&!asWas(entry,price))return '';
    return to.none?'가격표에 받는 날의 가격이 없습니다.':(price===entry.price&&!to.dated?won(price)+'은 평소 가격입니다. ':'')+'받는 날은 요일 때문에 가격이 다를 수 있습니다.';
  };
  // 다 읽지 못한 가격표에서 찾아 넣은 값과, 가격표의 이름에 말을 덧붙인 품목의 값도, 수량을 늘려 여러 개 값에 걸리면 여쭌다. 다르게 적으신 값은 그대로 둔다
  let rough;
  const many=(name,price,count)=>{
    const paper=rough||sheetOf(ctx.canon);rough||=paper?.rows?.length?loosely(ctx,paper):menu;
    // 「흰색 단체 티셔츠」처럼 이름에 말을 덧붙여 적었어도 그 상품의 값 그대로면 그 상품이다
    const own=rough.filter(p=>p.price===price),entry=own.find(p=>isOffer(p,name))||own.filter(p=>same(name).includes(same(p.item))).sort((a,b)=>same(b.item).length-same(a.item).length)[0];
    return entry&&stepped(ctx.canon,rough,entry,count)?won(price)+'은 평소 가격입니다. 이 수량이면 가격이 다르다고 적어 두셨습니다.':'';
  };
  // 더하는 돈도 받는 날의 값이 따로 있을 수 있다(「주말 출장비 50,000원」). 상품 목록에 없는 줄(「토퍼 추가금」)까지 이름이 있는 줄로 놓고 보아야, 「주말 토퍼 추가금」을 다른 줄의 주말 값으로 읽지 않는다.
  // 「품목 더하기」에서 고른 것(auto)은 품목처럼 견준다. 「비용 더하기」로 적은 것은 손으로 정한 값일 때가 많아, 가격표에 적힌 값(평소 값이나 다른 날의 값) 그대로인데 받는 날의 값이 다를 때만 여쭌다.
  // 토요일 견적에 넣은 「주말 출장비」의 값은 월요일로 옮기면 맞지 않는다
  let own;
  const plus=()=>own??=charges(ctx,menu),dues=extras.some(x=>x?.fee)?plus().filter(e=>e.price):[],more=dues.map(e=>({item:e.raw||e.item,price:e.price})).filter(e=>!menu.some(row=>isOffer(row,e.item)));
  const every=[...menu,...more],days=more.length?weekOf(ctx.canon,every):week;
  const feeOff=x=>{
    const due=dues.find(e=>isOffer(e,x.item)),row=due&&every.find(e=>isOffer(e,due.raw||due.item));
    if(row&&astray(days,row,date))return '받는 날에는 붙지 않는 비용입니다.';
    if(!row||x.auto===true)return row?differs(row,x.price,x.count,due.item,every,days):'';
    const to=onDate(days,row,date),right=to?to.price:row.price,other=days?variesOf(days).find(v=>v.item===row.item)?.days||[]:[];
    if(!right||x.price===right||![row,...other].some(v=>v.price===x.price))return '';
    day[due.item]={item:to?to.item:row.item,price:right};
    return '받는 날의 가격은 「'+day[due.item].item+'」 '+won(right)+'입니다.';
  };
  // 줄이 여럿이면 어느 줄의 말인지 이름을 앞에 적는다
  const named=(name,off)=>name+(off.startsWith('등록')?' ':': ')+off;
  // 「인원 추가」와 「인원 추가 1인」은 가격표의 한 줄이다
  const called=name=>{const due=dues.length?plus().find(e=>isOffer(e,name)):null;return same(due?due.item:call(name));};
  for(const x of extras){
    if(!clean(x?.item,48)||!x.item.trim()||!number(x.count,999,1)||!number(x.price,1e9,1)||typeof x.fee!=='boolean')
      fail('추가 품목과 비용의 이름, 수량, 단가를 확인하세요.');
    const twin=lines.find(l=>called(l.item)===called(x.item));
    if(twin)fail(same(twin.item)===same(x.item)||!x.fee?'같은 품목은 한 줄에 수량을 합쳐 주세요.':'가격표의 같은 비용이 두 줄입니다(「'+twin.item+'」, 「'+x.item.trim()+'」). 한 줄만 남겨 주세요.');
    const entry=menu.find(e=>isOffer(e,x.item)),name=entry?kept(x.item.trim(),entry):x.item.trim();
    const off=x.fee?feeOff(x):entry?differs(entry,x.price,x.count):many(name,x.price,x.count);
    if(off)warnings.push(named(x.fee||!entry?name:entry.item,off));
    // auto는 「품목 더하기」에서 더하는 돈을 골라 비용이 된 줄이다. 다시 열어 이름을 상품으로 고치면 품목으로 돌아가야 해서 함께 적는다
    lines.push({item:name,price:x.price,count:x.count,fee:x.fee,...(x.fee&&x.auto===true?{auto:true}:{})});
    if(x.fee)fees+=x.price*x.count;
    else{products+=x.price*x.count;units+=x.count;}
  }
  const work=previous&&flow.record(store,previous).rework;
  const billed=work?Math.max(0,work.used-work.free):0;
  if(billed){
    if(lines.some(l=>same(l.item)===same('추가 수정')))fail('추가 수정 비용이 자동 계산됩니다. 중복된 항목을 빼세요.');
    fees+=work.price*billed;
    lines.push({item:'추가 수정',fee:true,count:billed,price:work.price,automatic:true});
  }
  if(units>999)fail('전체 제작 수량은 999개까지입니다.');
  const amount=Math.round(products*(100+rate)/100)+fees;
  if(!number(amount,1e12,1))fail('전체 금액을 확인하세요.');
  const order={id,version:Math.max(previous?.version||0,previous?.serial||0)+1,item:item.trim(),count:units,date,time,terms:terms.trim(),image,price,amount,rush,rate,leadMinutes:leadMinutes??null};
  if(tier)order.tier=tier;
  if(billed)order.billed=billed;
  if(lines.length>1){
    order.lines=lines;
    require('./solio-studio-confirm.cjs').details(order);
  }
  order.agreed=agreedOf(previous,v.agreed,date+' '+time,units);
  const check=availability(ctx,flow.schedule(store),order);
  if(check.leadMinutes!=null)order.leadMinutes=Math.max(order.leadMinutes||0,check.leadMinutes);
  if(check.passed.length)order.agreed=passOf(order.agreed,check,v.agreed);else delete order.agreed;
  const options=month?check.options.filter(t=>t.date.slice(0,7)===month):check.options, original=menu.find(p=>isOffer(p,order.item));
  if(original)order.item=lines[0].item=kept(order.item,original);
  const others=options.length?menu.filter(p=>p!==original&&!plus().some(x=>isOffer(x,p.item))&&sells(week,p,options[0].date)).slice(0,3):[];
  const risk=require('./solio-daily-fulfillment.cjs').risk(v.risk,amount);
  const forecast=require('./solio-daily-fulfillment.cjs').forecast(v.forecast,amount);
  // agree는 화면이 「이대로 만들기」에 실어 보낼 종류다. 지난 시각이 섞이면 비운다
  // asks는 화면이 여쭐 말이다. 깎아 드리기로 했으면 깎기 전 가격을 가격표와 견준다. 여러 개일 때의 값은 방금 정한 것이라 묻지 않는다
  const settled=original&&tier&&!onDate(week,original,date,goods)&&stepped(ctx.canon,menu,original,count),first=original?settled?'':differs(original,tier?.regular??price,count,original.item,menu,week,!!tier):tier?'':many(order.item,price,count);
  const asks=[first&&lines.length>1?named(original?.item||order.item,first):first,...warnings].filter(Boolean).join('\n');
  // 값을 여쭐 때 곁에 보일, 적어 두신 가격표. 받은 글 없이 손으로만 적은 견적에서도 몇 개부터 얼마인지 보고 고치시게 한다
  const sheet=asks?sheetOf(ctx.canon)?.text:'';
  return {order,reason:check.reason,agree:check.kinds.every(Boolean)?check.kinds:[],options,others,previous,risk,forecast,
    asks,...(sheet?{sheet}:{}),priceWarning:[asks,deal].filter(Boolean).join('\n'),
    // 요일마다 값이 다른 가게에서 받는 날의 값이 평소와 다른 품목과, 가격표에 적힌 그날의 이름과 값(얼마인지 모르면 null). 화면이 「가격표대로 고치기」에 쓴다
    ...(Object.keys(day).length?{day}:{}),
    // 되는 시각이 없을 때 손님께 여쭐 말. 견적 글은 화면(solio-work-model.mjs의 quoteText)이 짓는다
    draft:check.reason?check.split||'말씀하신 시간은 어렵습니다. 편하신 다른 시간을 알려 주시면 확인해 드리겠습니다.':''};
}
function proposals(store,ctx){
  const call=calls(ctx),items=new Set(store.orders.filter(o=>o.rush).map(o=>call(o.item))),list=[];
  for(const item of items){
    const rows=store.orders.filter(o=>call(o.item)===item&&o.rush&&!o.learned).slice(-30);
    const counts=new Map();
    for(const row of rows)if(row.rate&&!row.learned)counts.set(row.rate,(counts.get(row.rate)||0)+1);
    const [rate,n]=[...counts].sort((a,b)=>b[1]-a[1])[0]||[];
    if(n>=3&&n>rows.length/2)list.push({item,rate,n,total:rows.length});
  }
  return list;
}
// 조건에 돈 이야기가 있는가. 있으면 확정할 때 사람이 고른다: 먼저 받을 돈이 들어왔거나(paymentChecked), 나중에 받기로 했거나(payLater).
// 줄임말과 어순이 가게마다 달라, 글만 보고 막거나 통과시키면 늘 어느 쪽으로든 틀린다. 넉넉히 묻고, 한 번 누르면 끝나게 한다
const MONEY=new RegExp('예약금|선금|계약금|착수금|보증금|중도금|잔금|잔액|대금|금액|비용|요금|선불|후불|선납|후납|입금|수금|현장\\s*수납|수납\\s*(?:후|뒤|전|완료|확인)|청구|외상|통장|예치금|결제|이체|송금|완납|완불|지불|지급|납부|정산|계산|계좌|현금|전액|반액|절반|일시불|할부|카드\\s*(?:단말기|(?:로|만|도)\\s*(?:만\\s*)?(?:가능|받(?!는\\s*분)|[됩돼]|되|내|낼))|'+
  '돈(?!까|가스|카|코|부리|독)|페이(?![지스퍼크])|토스(?![트티카])|[\\d만천백십]\\s*원(?![형하])|\\d\\s*만(?![가-힣])|(?<!\\d)\\d{1,2}\\s*(?:%|퍼센트|프로)|(?:전|먼저)\\s*100\\s*(?:%|퍼센트|프로)|100\\s*(?:%|퍼센트|프로)\\s*먼저|[₩$€¥]|\\b(?:deposit|pre-?pay|pre-?paid|payment|paid|pay)\\b','i');
const plain=terms=>String(terms||'').normalize('NFKC');
const payAsk=terms=>MONEY.test(plain(terms));
// 건넬 때나 건넨 뒤에 받는다는 말과 먼저 받지 않는다는 말을 빼고도 돈 이야기가 남으면 먼저 받는 조건으로 본다.
// 어느 단추를 앞에 세울지에만 쓴다
const EARLY='예약금|선금|계약금|착수금|보증금|선입금|선결제|선불|선납|먼저',PAID='(?:잔금|잔액|대금|금액|비용|전액|나머지|돈|현금|입금|수금|결제|계산|이체|송금|완납|지불)';
const HAND='(?:(?:제작|작업|시공|촬영)\\s*(?:완료|끝난)|픽업|수령|받(?:으실|으시는|는|을)|찾(?:으실|으시는|는|을)|찾아가(?:실|시는|는)|찾아갈|배송|납품|전달|설치|행사|방문|도착)(?:\\s*완료)?(?:\\s*하(?:실|시는|신))?\\s*(?:후|뒤|때|날(?!짜)|시(?:에|에는)?(?![가-힣])|당일)|현장에서|만나서|나중에|추후';
const LATER=new RegExp('(?:'+PAID+'(?:은|는|을|를|도)?\\s*)*(?:'+HAND+')(?:(?!'+EARLY+'|전(?:까지|에|\\s))[^.,\\n]){0,20}|후(?:불|납|결제|지급|정산)(?:\\s*'+PAID+')?|'+
  '(?:'+EARLY+'|입금)(?:은|는|이|을)?\\s*(?:없이|없음|없습|없어도|안\\s*받|받지\\s*않|아니|아님|아닙)','g');
const payFirst=terms=>payAsk(plain(terms).replace(LATER,' '));
function modify(ctx,store,action,v,now,proposal=false){
  const old=store.orders.find(o=>o.id===v.id);
  if(action==='rule'){
    const call=calls(ctx),item=call(v.item),candidate=proposals(store,ctx).find(r=>r.item===item&&r.rate===v.rate);
    if(typeof v.enable!=='boolean')fail('급행료 설정을 확인하세요.');
    const existing=store.rules.some(r=>call(r.item)===item&&r.rate===v.rate);
    if(v.enable&&existing)return {};
    if(v.enable?!candidate:!existing)fail('현재 추천을 다시 확인하세요.');
    store.rules=store.rules.filter(r=>call(r.item)!==item);
    if(v.enable===true&&candidate)store.rules.push({item,rate:v.rate});
    return {};
  }
  if(action==='issue'){
    if(old&&(flow.archived(store,old)||old.confirmed&&!proposal))fail('확정된 주문은 변경 견적으로 다시 확인하세요.');
    if(v.approved!==true)fail('조건을 확인하고 다시 눌러 주세요.');
    if(!old&&store.orders.filter(o=>!flow.archived(store,o)).length>=120)fail('진행 중인 주문은 120건까지입니다. 끝난 주문은 건넨 날과 받은 돈을 적어 지난 주문으로 넘겨 주세요.');
    const {order,reason,priceWarning}=preview(ctx,store,v);
    if(order.tier)store.extended=true;
    if(priceWarning&&v.checkedDifference!==priceWarning)fail('단가표와 다른 가격을 다시 확인하세요.');
    if(reason)fail(reason);
    if(old?.confirmed&&v.replace!==true)fail('확정된 예약을 다시 여는 데 동의해 주세요.');
    order.id=old?.id||randomBytes(8).toString('hex');
    // 이미 만든 회차의 견적을 고쳐도 그 회차를 다시 열지 않는다.
    if(old?.sourceCycle)Object.assign(order,{sourceCycle:old.sourceCycle,sourceMonth:old.sourceMonth});
    // 답은 이레 안에, 준비를 시작하기 전까지 받는다. 준비시간이 모자란 것을 알고 만든 견적은 준비 대신 건네기 전까지다
    order.expires=Math.min(now+7*86400000,new Date(order.date+'T'+order.time+':00').getTime()-(order.agreed?.of.includes('lead')?0:order.leadMinutes||0)*60000);
    if(order.expires<=now)fail('이미 준비가 시작되어야 하는 주문입니다.');
    const call=calls(ctx);
    order.learned=order.rush&&store.rules.some(r=>call(r.item)===call(order.item)&&r.rate===order.rate);
    const link=require('./solio-studio-confirm.cjs').makeLink(order);
    store.orders=store.orders.filter(o=>o!==old).concat(order);
    return {link};
  }
  if(!old||old.version!==v.version)fail('주문을 다시 확인하세요.');
  if(action==='remove'){
    if(v.approved!==true||v.confirmed!==!!old.confirmed||v.change!==!!old.change)fail('최신 상태에서 삭제를 다시 확인하세요.');
    store.orders=store.orders.filter(o=>o!==old);return {};
  }
  if(old.confirmed||old.change)fail('이미 처리한 회신입니다.');
  // manual은 손님이 카톡이나 전화로 그대로 하겠다고 한 것을 사장님이 직접 적는 길이다. 기한과 자리, 조건에 적힌 돈은 회신 글을 붙여 넣은 때와 똑같이 본다
  const manual=action==='accept'&&v.manual===true;
  if(manual&&now>=old.expires)fail('답할 수 있는 기한이 지났습니다. 조건을 확인하고 새 견적으로 다시 보내 주세요.');
  const reply=manual?{status:'confirmed',message:''}:require('./solio-studio-confirm.cjs').readReply(old,v.reply,now);
  if(action==='accept'){
    if(v.approved!==true)fail('고객과 회신 내용을 대조하세요.');
    if(reply.status==='confirmed'){
      if(payAsk(old.terms)&&(v.paymentChecked===true)===(v.payLater===true))
        fail('조건에 적힌 돈이 들어왔는지, 나중에 받기로 했는지 골라 주세요.');
      const seat=agreedOf(old,v.agreed,old.date+' '+old.time,old.count),check=availability(ctx,flow.schedule(store),{...old,agreed:seat}),{reason,kinds,leadMinutes}=check;
      // 견적을 보낸 사이에 자리가 찼거나 쉬는 날이 됐다. 되물을 수 있는 화면(agreed를 함께 보낸다)에는 적지 않고 까닭을 돌려주어, 그래도 하실지 여쭙게 한다
      if(reason&&Array.isArray(v.agreed)&&kinds.every(Boolean))return {ask:{reason,agree:kinds}};
      if(reason)fail(reason);
      if(check.passed.length)old.agreed=passOf(seat,check,v.agreed);
      if(leadMinutes!=null)old.leadMinutes=Math.max(old.leadMinutes||0,leadMinutes);
      old.confirmed=true;
    }else old.change=true;
  }
  return {reply};
}
module.exports={parse,preview,modify,proposals,catalog,offers,units,charges,counter,unitOf,calls,availability,settings,contact,payAsk,payFirst};
