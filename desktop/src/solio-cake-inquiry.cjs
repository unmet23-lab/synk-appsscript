'use strict';

// Local order notes only. Never use the customer's message to fill a price, availability or payment field.
const {shopNote,oddQuantity,menuHints}=require('./solio-order-shop.cjs');
const {THING,SOME,unlisted}=require('./solio-studio-counts.cjs');
// 세는 말이 바로 붙은 「3-4명」, 「1.5시간」, 「1/2박스」, 「1-2월 중에」는 날짜가 아니다. 물건을 어림한 수(2-3박스)와 어느 쪽인지 모르는 「2-3일」은 확인을 받는다.
// 「12.30인데」, 「1.5점심에」, 「12-30일까지」, 「12/30 세트 하나」는 날짜다. 띄어 쓴 말은 「3-4 명」과 「1.5 시간 정도」처럼 세는 말이 분명할 때만 본다
const END='(?=[^가-힣]|$|정도|짜리|쯤|',GOODS=[...THING,...SOME].join('|'),SPANS=['명(?!절|함|동|품|찰|장|단)|사람|인용',
  '학년|페이지|종류|층|개월|번(?!호|역|거|가|개|창|화)|시간(?!표|대(?![여관]))|반(?!지|찬|드|죽|납|품|응|대|갑|려|송|짝|값|차|영|사|박|반|포|여)|겹(?!치|쳐)|주(?=\\s*(?:뒤|후|전(?!문)|간|동안|안|이내|걸|소요|정도|쯤|짜리)|[일면나요])|달(?!력|콤|걀|달|성|고나|빛|서|라|게|인)|교시',
  '인'+END+'가족|기준|으로|[이석실상씩])','분'+END+'동안|거리|[이만은을에안전후씩])','살'+END+'[이아된용])','세'+END+'이[하상에고라]|예요|입니|인데|미만|부터|까지|[아남여용])','회'+END+'차(?!식)|[이만권씩])','미리(?=\\s?(?:두께|짜리|정도)|로)',
  '배'+END+'확대|[이로크는])','평'+END+'[이인대형])','톤'+END+'트럭|이)','곡'+END+'[이을만씩])','박'+END+'이)','종'+END+'으로|이[요에]|[을만씩])','가지'+END+'종류|[이로를만씩요의는맛])','단'+END+'으로|(?:케이크|화환|트레이|도시락|찬합)|[이요])'].join('|');
const MEASURED=new RegExp('(?<![\\d.,/-])(\\d{1,3})[ \\t]*([-./])[ \\t]*(\\d{1,3})(?!건으로|대관|팀장|판교|마포|부천|통영)(?:([일월])(?!요일)|(?:\\s(?=명'+END+'까지|가족|모임|단체|기준|으로|[이은을만분용씩의])|인분|인용|(?:'+GOODS+'|'+SPANS+')\\s?(?:정도|쯤|짜리)))?(?:('+GOODS+')|'+SPANS+'))','g');
// 주소의 번지(「주소는 망원동 12-3」, 「양화로 1-5 2층」, 「망원동 12-3으로 보내 주세요」)도 날짜가 아니다. 「받는 곳은 매장이고 12-30 갈게요」처럼 바로 앞이 동이나 길 이름이 아니면 날짜로 읽는다
const PLACE='(?:(?<!으|주소|[송달]지|택배|[걸거곳]|회사|학교|가게|[따바별새앞뒤위])로|(?<![행활감이자])동|길|(?<![우빨미멀거자])리|\\d가|[읍구]|번지|아파트|빌라|빌딩|맨션|주택|단지|마을)[ \\t]{0,2}';
const SITE=new RegExp('(?<![\\d-])(?=\\d{1,4}-\\d)(?:(?<=(?:주소|배송지|배달지|받는\\s?곳|보낼\\s?곳)[^\\n]{0,60}'+PLACE+')(?!\\d+-\\d+[ \\t]*(?:일|에(?![가-힣])|까지|부터|\\([ \\t]*[월화수목금토일]))|'+
  '(?<='+PLACE+')(?=\\d+-\\d+[ \\t]*(?:으?로[ \\t]*(?:보내|배달|배송|가져|부쳐|와)|[,(]?[ \\t]*(?:지하[ \\t]*)?(?:\\d{1,4}[ \\t]*(?:층|호|동)|[가-힣a-z\\d]{1,12}(?:아파트|빌딩|빌라|오피스텔|상가|타워|건물|주택|맨션|센터)))))\\d{1,4}-\\d{1,4}(?!\\d)','gi');
// 받는 때를 에둘러 말한 글은 비워 두고 여쭙는다. 「12/30 전에」와 「3시 전까지」는 그보다 앞이고, 「12/29-30 사이」와 「12/29, 30 중에」는 날이 둘이며, 「생일이 12/30이라 전날 찾을게요」의 받는 날은 적힌 날이 아니다.
// 「12/20에 샀던 쿠키」의 날은 받는 날과 상관없는 지난 일이다. 「12/30에 받았으면 해요」는 바라는 말이라 그대로 읽는다
const ALL='(?:임?직원|교직원|사원|부서|학생|학년|학급|가족|매장|지점|품목|메뉴|제품|상품|회원|인원|세대|층|반|팀)';
const BEFORE=new RegExp('^\\s*(?:\\(?[월화수목금토일](?:요일|욜)?\\)?\\s*)?(?:[이가]\\s*)?(?:(?:되|오|지나|넘)기\\s*|보다\\s*)?(?:(?:이전|전(?!\\s+'+ALL+'))(?:에|엔|까지|쯤|으?로|요|이[요면나라고]|[\\s,.!?~]|$)|(?<=보다\\s*)(?:(?:조금|좀|더)\\s*)?(?:빨리|일찍|먼저|앞[서당]|이른|빠른|미리))');
const DAY='(?:3[01]|[12]\\d|0?[1-9])',SECOND=new RegExp('^\\s*(?:[-~～]\\s*'+DAY+'(?!\\d|\\s*(?:[:./,]\\s?\\d|시|분|번|만|천|원|%|호|'+GOODS+'|'+SPANS+'))|[,·/]\\s*'+DAY+'\\s*(?:중|사이))');
const TAKE='(?:찾|받|픽업|수령|가지러|갈게|갈\\s?수|가[서려면]|방문|배송|배달|도착|보내)',PART='(?:오전|오후|새벽|아침|점심|낮|저녁|밤)',
  // 「전날 저녁에 쿠키 하나 찾을게요」는 한 문장 안에서 받는 말까지 잇는다. 「전날 연락 주세요」나 「하루 전에 주문해도 되나요」는 받는 날을 바꾸지 않고, 「이틀 전에 산 쿠키」는 지난 일이다
  AWAY=new RegExp('(?:(?:전날|다음\\s?날|(?:하루|이틀|사흘|나흘|닷새|며칠|몇\\s?일|일주일|한\\s?주|\\d\\s?주일?)\\s*(?:정도|쯤)?\\s*(?:전|뒤|후|먼저|일찍|앞서))(?:(?!연락|전화|문자|카톡|알려|말씀|말하|확인|입금|결제|취소|변경|환불|안내|주문|예약|문의|상담|[았었였했갔왔봤샀먹]|산\\s|\\d\\s*(?:월|일|[./-]\\s*\\d)|[.!?\\n]).){0,30}?|(?<!에\\s{0,2})미리\\s*(?:좀\\s*)?)(?:'+TAKE+'|필요)(?!은|았(?!으면|음)|던|한\\s|했|셨|주[신셨])'),
  // 날짜에 바로 이어 찾거나 받는다고 했으면(「12/30 오후 3시에 찾아서 다음 날 보내려고요」) 그날이 받는 날이다
  TIED=new RegExp('^(?:\\s|\\(?[월화수목금토일](?:요일|욜)?\\)?|'+PART+'|\\d{1,2}\\s*(?::\\s*\\d\\d|시(?:\\s*(?:반|\\d{1,2}\\s*분))?)|에|날|쯤|까지|정도|경)*'+TAKE),TAKEN=new RegExp('^\\s*(?:에|쯤|까지|정도|경)*\\s*'+TAKE);
const BOUGHT=/^\s*(?:에|날)?\s*(?:(?:샀|사\s?갔|주문했|구[매입]했|시켰|받았|먹었|맞췄)(?!으면|음)|산\s|사\s?간|(?:주문|구[매입]|방문|결제)한\s|(?:방문|결제)했(?!으면|음)|다녀[왔간]|[갔왔]던|시킨|받은|먹은|맞춘)/,LAST=/(?:지난|저번)\s*(?:번|주|달)?(?:에)?\s*$/;
// 가게가 여닫는 때를 물으며 적은 시각은 받을 시각이 아니다. 「오후 3시에서 4시 사이」는 앞의 시각에 맞춰 둔다
const SHUTS=/^\s*(?:에|까지|부터|쯤)*\s*(?:문\s*[을도]?\s*[여열닫]|오픈|영업|마감|닫|여[시세나]|열)/,SPAN=/(?:시|분|반|:\d\d)\s*(?:에서|부터|[-~～])\s*$/;
// 「저녁 6.30」은 6월 30일이 아니라 6시 30분이고, 「3시30에」의 30은 분이다. 「3시 30,000원」과 「3시 10-15명」의 수는 분이 아니다
const DOTTED=new RegExp('('+PART+'(?:에)?[ \\t]*)((?:1[0-2]|0?[1-9])\\.[0-5][05])([ \\t]*[-~～][ \\t]*(?:'+PART+'[ \\t]*)?(?:1[0-2]|0?[1-9])\\.[0-5][05])?(?!\\d|\\.\\d|\\.?\\s*\\(?[월화수목금토일](?:요일|욜|\\)))(?:\\s*분)?','g');
const SINO='영일이삼사오육칠팔구',NOT_MINUTE='\\s*(?:[-~～]\\s*\\d+\\s*)?(?:월|일|시|분|번|만|천|원|%|호|여\\s?[명개분장]|대|'+GOODS+'|'+SPANS+')';
// 「오후 3시 30 부탁드려요」의 30은 분이고, 무엇의 수인지 모르는 두 자리(「오후 3시 20 초코로」)가 남으면 정각으로 채우지 않는다
const LOST=new RegExp('^[ \\t]{1,3}[0-5][05](?!\\d|[:.,/-]\\s?\\d|'+NOT_MINUTE+')'),BARE_MINUTE=new RegExp('(?<!\\d)(\\d{1,2}\\s*시)(?:([0-5][05])(?!\\d|[:.,]\\d|\\s*(?:[-~～]\\s*\\d+\\s*)?(?:분|번|만|천|원|%|호|'+GOODS+'|'+SPANS+'))|[ \\t]([0-5][05])(?=[ \\t]*(?:에|까지|쯤|정도|이?요|이?후|전|부터|으로|이[에고라면]|입니|인데|예[요약]|부탁|가능|픽업|수령|방문|찾|받|갈|가[려서지]|도착|출발|시작|배송|배달|될|되|괜찮|주[세시]|할게|$|[\\n!?)]|[,.](?!\\d)|[-~～](?!\\s*\\d)|[-~～]\\s*\\d{1,2}\\s*(?:시|:))))','g');
const labels={date:'수령일',time:'픽업 시각',flavor:'케이크 종류',size:'크기',count:'수량',lettering:'레터링 문구'};
const cake=/케이크|케익|케잌|\bcakes?\b/i;
const stop=/취소|환불|변경|알레르|알러지|수신\s*거부|연락.{0,8}(?:마세|마요|말아|말라|않)|필요\s*없|아니라|말고|거절|철회|배송|배달|재주문|주문.{0,8}(?:않|안\s*할)|이미\s*(?:결제|주문)|입금했|클레임|컴플레인|파손|예약\s*확정|재예약|불만/;
const countWords={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5};
function cakeShop(canon){
  return [canon?.industry,canon?.products,canon?.oneLiner].some(v=>typeof v==='string'&&cake.test(v));
}
function currentText(raw){
  return String(raw||'').normalize('NFKC').replace(/\r/g,'')
    .split(/^\s*(?:>|--\s*$|(?:On .+ wrote|From|보낸\s*사람|발신자)\s*:|[-_]{2,}\s*(?:Original Message|Forwarded message|원본 메시지)|.+님이 작성)/im)[0].trim();
}
function stripUnitQuestions(text,review=()=>{}){
  return text.replace(/(?<![\d가-힣])(?<!\d[.,])(?:한|1)[ \t]*(?:개|판)[ \t]*(?:에|당)[ \t]*(?=얼마|₩\s*\d|\d[\d,.]*[ \t]*(?:만|천|백|원|[~～-]\s*\d))/g,()=>{review();return ' ';});
}
function extract(raw,subject=''){
  let text=unlisted(currentText(raw));
  if(!text||text.length>=16000)return null;
  const named=cake.test(text)||cake.test(subject);
  const fields={};
  let review=stop.test(text.replace(/(?:레터링|문구|글씨)(?:은|는|가|를)?\s*필요\s*없/g,''))||
    stop.test(subject)||/^(?:fw|fwd|전달)\s*:/i.test(subject);
  if(/(?:저녁|아침|오전|새벽|밤)\s*12(?:\s*시|:)/.test(text)||oddQuantity.test(text))review=true;
  const conflicts=new Set();
  const put=(field,value)=>{
    if(!value || fields[field] && fields[field]!==value){
      review=true;
      conflicts.add(field);
      delete fields[field];
    }else if(!conflicts.has(field))fields[field]=value;
  };
  // Count and date words inside lettering belong to the message on the cake.
  const letter=value=>{
    value=value.trim().replace(/[.!]?\s*(?:이라고|라고)?\s*(?:넣어|적어|써)\s*주(?:세요|시면.*)$/u,'').trim();
    if(!value||value.length>50||/[@<>]|https?:|(?:\d[ -]?){7}/i.test(value))review=true;
    else put('lettering',/^(?:없(?:이|음|어요)?|생략|안\s*함)$/.test(value)?'없음':value);
    return ' ';
  };
  text=text.replace(/["'“‘「]([^"'”’」\n]{1,100})["'”’」]/g,(all,v,at,str)=>{
    if(/(?:문구|레터링|글씨)[은는를\s:]*$/.test(str.slice(0,at))||
      /^\s*(?:이?라고|로\s*(?:써|적어)|문구|레터링|넣어|써|적어|부탁)/.test(str.slice(at+all.length)))return letter(v);
    review=true;return ' ';
  }).replace(/(?:레터링|문구|글씨)(?:은|는|가|를)?\s*(?:빼[ \t]*주세요(?=[ \t]*(?:[.!。]|[\n,]|$))|없이|없음|없어요|생략|안\s*(?:해|하|넣)|필요\s*없)/g,()=>letter('없음'))
    .replace(/(?:레터링(?:\s*문구)?|문구|글씨)\s*:\s*([^\n,]{1,100})/g,(_,v)=>{
      if(/\d\s*(?:[월일시호개]|[:./-]\d)|픽업|수령|오전|오후/.test(v)){review=true;return ' ';}
      return letter(v);
    });
  if(!fields.lettering&&/(?:문구|글씨|레터링)(?:은|는|가|를)|(?:써|적어)\s*주/.test(text))review=true;
  if(/내일|모레|오늘|이번\s*주|다음\s*주|주말|또는|아니면|(?:\d|시|호|개|일)\s*[~～]|시\s*간\s*정도|[월화수목금토일]요일|바꿔|바꾸|바뀌/.test(text))review=true;
  const hints=menuHints(text);
  const reply=text.trim().replace(/^(?:네|넵|안녕하세요)[,!.~\s]+/,'').replace(/[.!~\s]+$/,'')
    .replace(/^(?:케이크\s*)?종류\s*:\s*/,'');
  const name=/^([가-힣A-Za-z ]{1,36}?)(?:\s*케이크(?:요|로요|로|예요|이에요|입니다|로\s*(?:할게요|부탁드려요|부탁드립니다|해주세요))?|요|예요|이에요|입니다)$/.exec(reply);
  if(name){
    hints.menuOnly=true;
    hints.replyKeys=menuHints(name[1]+' 케이크').keys;
  }
  const hours=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉','열','열한','열두'];
  text=text.replace(/(오전|오후|저녁|아침|낮)\s*(열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간)/g,
    (_,period,n)=>period+' '+hours.indexOf(n)+'시')
    .replace(/시\s*(?:([이삼사오]?)십([일이삼사오육칠팔구]?)|오)\s*분/g,(_,ten,one)=>'시 '+(ten===undefined?5:(ten?SINO.indexOf(ten):1)*10+(one?SINO.indexOf(one):0))+'분').replace(BARE_MINUTE,(_,h,near,far)=>h+' '+(near||far)+'분')
    .replace(DOTTED,(_,part,a,b='')=>part+a.replace('.',':')+b.replace('.',':'));
  // Exclude ancillary items, prices and measures ("1.5L" is not January 5) before matching numeric dates and quantities.
  // "2개, 한 개에 42,000원 맞죠?" has one ordered quantity. Keep
  // the price question for owner review even when the menu is unambiguous.
  text=stripUnitQuestions(text,()=>{review=true;});
  text=text.replace(/(?:초|토퍼|봉투|포크|포장지|상자|박스)(?:도|는|를)?\s*(?:\d+|한|두|세|네|다섯)\s*개/g,' ')
    .replace(/[별평]점\s*[:은는이]?\s*\d+(?:[.,]\d+)?|(?<![\d.,/-])[1-4]\/(?:[2-9]|10)(?=\s?(?:으?로|씩|만|정도)?\s?(?:줄[여이인]|잘라|자르|나눠|나누|덜|조각(?:만|씩|으?로|정도))|\s?(?:(?:정도|쯤)만|만큼|가량|분량|등분|토막))/g,' ')
    // 「12/30 M 2장」의 M은 옷의 크기지 미터가 아니다
    .replace(/(\d\/\d{1,2}[ \t]+)[ML](?![A-Za-z])/g,'$1')
    // 「12/30만 되나요」의 30만은 돈이 아니다. 「1/2만 넣어 주세요」는 나눔일 수 있어 그대로 둔다
    .replace(/(?<!\d)(20\d\d\s?[./-]\s?\d{1,2}\s?[./-]\s?\d{1,2}|(?:0?[5-9]|1[0-2])\/\d{1,2}|\d{1,2}\/(?:1[1-9]|2\d|3[01]))\s?만(?!\s?원)/g,'$1 ')
    .replace(/(?:예산|가격|금액|비용|단가)\s*[:은는]?\s*\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*\s*(?:만\s*원?|천\s*원|원|%|kg|cm|(?:mg|km|mm|ml|cc|oz|inch|[gml](?!\s*(?:사이즈|크기)))(?![a-z])|그[램람]|[키킬]로|리터|미터|센[치티]|인치)/gi,' ')
    .replace(SITE,' ').replace(MEASURED,(all,a,sign,b,near,goods)=>{if(near&&!(sign==='-'&&+b>+a&&(near==='일'?b-a<4:+b<13)))return all;if(near||goods)review=true;return ' ';})
    // 「날짜: 12/30」 다음 줄의 「시간: 오후 3시」나 「12/30 개별 포장」은 수를 어림한 말이 아니다
    .replace(/(?<![\d-])\d{1,2}[ \t]*[-~～/][ \t]*\d{1,2}[ \t]*(?:사이즈|크기|호(?!텔|실|수|두|박|빵)|개(?!별|인|업|봉|강|교|관|막|시|최|원|학|점|천|통|념|성|발)|판(?!교|매|넬|촉|지|타지)|시간(?=\s*(?:정도|쯤|걸|소요|동안|전|뒤|후|이내|안에|[내만씩]|이[상면요나]|짜리|대여|[,.?!]|$))|시(?!간|작|험|청|장|루|내|댁|골|설|식|음|공|즌|럽|스템)|인분|kg)/gim,()=>{review=true;return ' ';});
  const dated=text;let tied=false;
  text=text.replace(/(?<!\d)(?:(\d{4})\s*(?:년|[-./])\s*)?(\d{1,2})\s*(?:월\s*(?=\d{1,2}\s*일)|[-./])\s*(\d{1,2})(?!\d)\s*일?/g,
    (all,y,m,d,at,whole)=>{
      const date=new Date(Date.UTC(Number(y||2000),+m-1,+d)),after=whole.slice(at+all.length,at+all.length+40);
      if(date.getUTCMonth()+1!==+m||date.getUTCDate()!==+d||y&&Number(y)<2000||BOUGHT.test(after)||LAST.test(whole.slice(Math.max(0,at-12),at)))review=true;
      else tied||=TIED.test(after),put('date',BEFORE.test(after)||SECOND.test(after)||/^\s*전후/.test(after)?null:(y?y+'년 ':'')+(+m)+'월 '+(+d)+'일');
      return ' ';
    });
  if(fields.date&&!tied&&AWAY.test(dated))put('date',null);
  const loose=[];let taken=false;
  text=text.replace(/(?<!\d)(오전|오후|저녁|낮|아침)?\s*(\d{1,2})(?:\s*시(?!간)(?:\s*(?:(\d{1,2})\s*분|(반)))?|:(\d\d)(?!\d))/g,
    (all,period,h,m,half,clock,at,whole)=>{
      const min=half?30:Number(m||clock||0),after=whole.slice(at+all.length,at+all.length+16);
      if(min>=60||+h>=24||period&&(+h<1||+h>12)||!period&&+h>=1&&+h<=12){
        review=true;
        if(!period&&min<60&&!SHUTS.test(after)&&!SPAN.test(whole.slice(Math.max(0,at-12),at)))loose.push([h%12*60+min,TAKEN.test(after)||/^\s*(?:이?나\s|또는|혹은|아니면)/.test(after)||/(?:또는|혹은|아니면|말고)\s*$/.test(whole.slice(Math.max(0,at-12),at))]);
      }else taken=TAKEN.test(after),put('time',BEFORE.test(after)||!min&&LOST.test(after)?null:(period?period+' ':'')+(+h)+'시'+(min?' '+min+'분':''));
      return ' ';
    });
  // 「오후 5시 행사인데 3시에 찾을게요」는 시각이 둘이다. 「오후 3시에 찾을게요. 파티가 5시라서요」는 찾을 시각이 또렷하다
  const [,h=0,min=0]=/(\d+)시(?: (\d+)분)?$/.exec(fields.time||'')||[];
  if(fields.time&&loose.some(([t,other])=>t!==h%12*60+ +min&&(other||!taken)))put('time',null);
  if(/\d\s*일(?!정)|\d\s*월/.test(text))put('date',null);
  if(/오전|오후|낮\s|저녁|아침|[한두세네다섯여섯일곱여덟아홉열]\s*시|정오|\d\s*분/.test(text))put('time',null);
  // A bare "하나" can be an accessory. Only accept the explicit size and
  // standalone polite quantity at the end of a clause, never quoted lettering.
  text=text.replace(/(?<![\d.])([1-6][ \t]*호)[ \t]+(하나|둘|셋|넷)요(?=[ \t]*(?:[.!。]|[\n,]|$))/g,(_,size,word)=>{
    put('count',countWords[word]+'개');
    return size;
  });
  text=text.replace(/(?<![\d.])(\d{1,2})\s*호(?!선|실|점)|미니(?:\s*사이즈)?|도시락/g,(v,n)=>{
    if(n&&+n>6)review=true;
    else put('size',n?(+n)+'호':v.startsWith('미니')?'미니':'도시락');
    return ' ';
  });
  text=text.replace(/(?<![\d.])(\d{1,3}|(?<![가-힣])(?:한|두|세|네|다섯))\s*(?:개(?!월|수)|판)(?!인)|(?:수량\s*:\s*)(\d{1,3}|하나|둘|셋|넷)(?!\d)|(?:케이크|케익|케잌)\s*(하나|둘|셋|넷)(?=\s|[만로요씩,.?]|$)/g,(_,a,b,c)=>{
    b=b||c;
    const n=countWords[a||b]||Number(a||b);
    if(!n)review=true;
    else put('count',n+'개');
    return ' ';
  });
  for(const [value] of text.matchAll(/딸기\s*(?:생크림|초코)?|초코(?:릿|생크림)?|생크림|바닐라|블루베리|당근|레드벨벳|녹차|말차|치즈|고구마|망고|오레오|티라미수|우유크림|얼그레이/g)){
    put('flavor',value.replace(/\s/g,'')+' 케이크');
  }
  if(/보관|유통기한|영업시간|운영시간|오시는\s*길|위치|주차|매장\s*주소|어디|채용|레시피|클래스|수업|주문\s*방법|몇\s*시까지|배송비/.test(text))return null;
  const order=/주문|예약|픽업|수령|제작/.test(text+' '+subject);
  if(/어떻게|얼마|가격|비용|단가|가능한\s*개수/.test(text)&&!Object.keys(fields).length)return null;
  return {fields,review,named,order,hints};
}
function cakeNote(raw,subject=''){
  const note=extract(raw,subject);
  if(!note?.named || !note.order && !Object.keys(note.fields).length)return null;
  return {fields:note.fields,review:note.review,hints:note.hints};
}
function eligible(message){
  return message&&!['outgoing','draft','uncertain','copied','automatic','generated','bulk','excluded','directionUncertain',
    'possibleSelf','hasAttachments','unreadable','partialBody'].some(key=>message[key]);
}
function fromMessage(message,conversation){
  if(!eligible(message))return null;
  const single=cakeNote(message.text,message.subject);
  // Only Gmail supplies the full conversation and normalized addresses. Do not infer identity from a display name.
  if(conversation){
    const inbound=conversation.filter(m=>!m.outgoing&&!m.draft&&m.at<=message.at).sort((a,b)=>a.at-b.at);
    if(inbound.length>1&&inbound.length<=10&&inbound.at(-1)===message){
      const addresses=new Set(inbound.flatMap(m=>m.customerAddresses));
      if(addresses.size===1&&inbound.every((m,i)=>eligible(m)&&m.customerAddresses?.length&&
        (!i||m.at>inbound[i-1].at))&&message.at-inbound[0].at<=7*86400000){
        const combined=caseNote(inbound.map(m=>m.text));
        if(combined)return {...combined,review:combined.review||!!single?.review||stop.test(message.subject)};
      }
      if(single)return {...single,review:true};
    }
  }
  if(single&&/^(?:re|회신|답장)\s*:/i.test(message.subject))
    return {...single,review:true};
  return single;
}
function joinKorean(names){
  if(names.length<2)return names[0];
  const last=names.at(-2);
  return names.slice(0,-1).join(', ')+((last.charCodeAt(last.length-1)-44032)%28?'과 ':'와 ')+names.at(-1);
}
function describe(note){
  const found=[],missing=[];
  for(const [key,label] of Object.entries(labels)){
    if(note.fields[key])found.push(label+' '+note.fields[key]);
    else missing.push(label);
  }
  const check=note.review?'조건을 원문에서 먼저 확인해 주세요.':
    missing.length?'확인할 항목은 '+joinKorean(missing)+'입니다.':'여섯 항목이 모두 있습니다. 제작 가능 여부와 금액을 확인해 주세요.';
  const summary=[...(note.warnings||[]),check,found.join(' / '),...(note.applied||[])].filter(Boolean).join('  ');
  const draft=note.review?'':'안녕하세요. 케이크 문의 감사합니다. '+(missing.length?
    '희망하시는 '+joinKorean(missing)+'만 알려 주실 수 있을까요?'+(missing.includes(labels.lettering)?' 레터링이 필요 없으시면 없다고 적어 주세요.':''):
    '보내 주신 주문 내용을 확인했습니다. 제작 가능 여부와 금액을 확인한 뒤 안내드리겠습니다.');
  return {summary,missing,draft};
}
// A follow-up may fill empty slots in one sender-verified case, never replace a previous condition.
function caseNote(bodies){
  const latest=extract(bodies.at(-1));
  if(!latest)return null;
  if(bodies.length===1)return cakeNote(bodies[0]);
  const opening=cakeNote(bodies[0]);
  if(!opening)return cakeNote(bodies.at(-1));
  if(bodies.length>10 || !Object.keys(latest.fields).length&&!latest.hints.menuOnly || /새로|추가|다른|다시|재주문/.test(bodies.at(-1)))
    return {fields:latest.fields,review:true};
  for(const body of bodies.slice(1)){
    const next=extract(body);
    if(!next||next.review||!Object.keys(next.fields).length&&!next.hints.menuOnly||/새로|추가|다른|다시|재주문/.test(currentText(body)))return {fields:latest.fields,review:true};
    if(next.hints.menuOnly&&!Object.keys(next.fields).length){
      if(opening.hints.flavorReply||opening.fields.flavor)return {fields:{},review:true};
      opening.hints.flavorReply=next.hints.replyKeys;
      opening.hints.keys.push(...next.hints.replyKeys);
    }
    opening.hints.keys.push(...next.hints.keys);
    opening.hints.extra ||= next.hints.extra;
    opening.hints.overflow ||= next.hints.overflow||opening.hints.keys.length>256;
    for(const [key,value] of Object.entries(next.fields)){
      if(opening.fields[key]&&opening.fields[key]!==value)return {fields:{},review:true};
      opening.fields[key]=value;
    }
  }
  return opening;
}
function projectOrder(thread,enabled,canon){
  if(!thread.cakeOrder)return thread;
  const {cakeOrder,...plain}=thread;
  if(!enabled || thread.awaitingEvidence || thread.orderUncertain || thread.needsReceiptReview ||
     thread.sentQuoteReply || thread.activityId || !thread.reading?.complete ||
     !(thread.status==='reply'||thread.status==='review'&&thread.reason==='직접 답할 내용인지 확인해 주세요.'))return plain;
  const info=canon?shopNote(cakeOrder,thread.evidence||thread.request,{canon}):cakeOrder;
  const {summary,draft}=describe(info);
  return {...plain,reason:summary,replyDraft:draft,status:draft?'reply':'review'};
}
module.exports={cakeShop,cakeNote,fromMessage,caseNote,describe,projectOrder,stripUnitQuestions,BEFORE};
