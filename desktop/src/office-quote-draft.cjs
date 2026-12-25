'use strict';

// 자리 수를 묶어 둔다. 숫자가 길게 이어진 글에서 자리마다 끝까지 다시 읽지 않게
const money=/[$€£₩]\s*\d[\d,.]*|(?:\d[\d,.]{0,20}\s*(?:만|천|억)?\s*(?:원|달러|유로|USD|KRW|EUR))/gi;
const confirming=/희망|예산|말씀|요청|기준|맞으|맞나|맞을|확인|budget|target|requested|confirm/i;
const promisedPrice=/견적(?:은|이|가|으로)|(?:총액|단가|가격|금액)(?:은|이|는)|할인해\s*드|청구하|our (?:price|quote)|we (?:charge|offer)|will cost|price (?:is|will be)/i;
const promisedDelivery=/(?:납품|배송|발송|완료|도착)(?:을|이|은|는)?\s*(?:(?:보장|확약|약속)|(?:해\s*드리|하겠|합니다|가능합니다|가능합니|해\s*드릴게|됩니다))|\b(?:we (?:will|can|shall) (?:deliver|ship|complete)|(?:delivery|turnaround) (?:is guaranteed|is confirmed|will be))\b/i;
/*
  가져다준다, 와서 찾아가라, 쉬는 날에도 연다고 잘라 말하는 글을 찾는다. 가게마다 달라 AI가 알 수 없는데도 「네, 토요일 배달 가능합니다」라고 지어내곤 한다(2026-12-25).
  실제로 배달하는 가게의 맞는 답장도 여기에 걸린다. 어느 쪽인지는 사장님만 아시므로 막거나 글을 바꾸지 않고 SERVICE_NOTE로 알려 주기만 한다.
  배달이나 쉬는 날 이름 뒤에 한다는 끝말이 오는지 보되, 사이에 다른 이야기로 만드는 말(no, away)이 끼면 세지 않는다.
*/
const SERVICE_NOTE='배달, 픽업, 쉬는 날 영업을 한다고 쓴 말이 있습니다. 가게 사정과 맞는지 보고 보내 주세요.';
const r=String.raw;
// 안 한다, 묻거나 알아본다, 손님 말을 되짚는다, 인사한다
const no=r`않|못|(?<![가-힣])안 (?!쉬)|(?<!문제 ?)없|아니|어렵|어려|불가|힘들|곤란|쉬(?!지 ?않|는 날 ?없)|쉽니|휴무|닫|마감|찼|제외|대신|확인|여부|검토|상의|안내|연락|말씀|알려|알아|답[을장변]|답드|회신|계산|견적|문의|감사|고맙|죄송|부탁|양해|원하|희망|싶|하신|궁금|필요|어떠|어떤|얼마|보내 ?주시|받아 ?두|요청|사양|거절`;
// 그날을 피한다, 물건이나 행사를 말한다
const away=r`빼고|말고|외에|(?<!오)전에|전까지|지나|이후|뒤|끝나|다음|평일|[월화수목금]요일|행사|축제|선물|어울리`;
const gap=(n,skip=no)=>r`(?:(?!${skip})[^.!?\n]){0,${n}}?`,near=n=>gap(n,no+'|'+away);
/*
  끝말의 임자. 「수령 후 교환 가능합니다」, 「배달 건은 전화드리겠습니다」, 「우편번호를 적어 주시면 됩니다」의 끝말은 다른 일의 것이다.
  끝말 바로 앞이 배달이나 수령, 때와 곳, 조건을 적은 말일 때만 배달과 픽업의 끝말로 본다
*/
const goods=r`(?:배달|배송|택배|퀵(?:서비스)?|우편|등기|소포|화물|납품|(?<!재)발송|출고|픽업|수령)`;
const thing=r`${goods}(?: ?(?:서비스|주문|접수|예약|신청|이용|발송|배송|배달|수령|출발|전용))?(?:은|는|이|가|도|을|를|만|만은|까지|까지도|으?로|으?로도|으?로만|편으로|편)?`;
const place='(?:에|에도|에는|에서|에서도|에서는|에서만|까지|까지도|까지는|까지만|부터|으?로|으?로도|으?로는|으?로만|이내|이내로|안|내|이상|이상은|이상이면|이하|사이|이후|이후로|전|중|시|분|반|날|일|주|층|곳|편)';
const free=r`(?:모두|전부|다|언제든지?|언제나|얼마든지|어디든지?|물론|당연히|충분히|역시|항상|늘|매일|같이|함께|직접|바로|저희가|저희도|저희 ?쪽에서|정상|무료|오늘|내일|모레|익일|지금|주말|휴일|연휴|명절|오전|오후|아침|저녁|새벽|점심|낮|밤|그럼요|네)(?:도|은|는|이나|만|에도|에는|에)?|[^\s]{0,6}(?:요일|당일|지방|전국|지역|곳|시내|시외|[구동시군])(?:도|은|는|이나|만)?`;
const when=r`(?:[^\s,]{0,9}${place}|${free}|[^\s]{1,9}(?:이면|으면|하면|라면|시면|셔도|해도|어도|아도|라도)|\d[^\s]{0,6})`;
const own=r`(?<=(?:${thing}|${when}) ?)`;
const has=r`있(?:습니다|어요|으니|으나|고|지만)`,can=r`수(?:는|도)? ?${has}`,fine=r`괜찮(?:습니다|아요|으니)`;
const able=r`가능(?:합니다|해요|하세요|하십니다|하니|하오니|하며|하고|하지만|한데)`;
// 「드리는 서비스는 없습니다」, 「드리는 것이 편하신지」는 한다는 말이 아니다
const gives=r`드(?:립니다|려요|릴게|릴 ?(?:${can}|예정|테니|거예요|겁니다)|리(?:겠습니다|겠어요|니|오니|며|면서|기로|고(?! ?(?:싶|있지))|는데|는 ?(?:서비스|방식)[을를도]? ?(?:${has}|운영하고|제공하고|입니다|이에요)))`;
const does=r`${able}|${gives}|됩니다|돼요|되세요|되십니다|되오?니|되고요|되며|합니다|해요|하겠(?:습니다|어요)|할게|하오?니(?!까)|하니까|하며|하고 ?${has}|(?:할|실|볼) ?${can}|예정(?:입니다|이에요)|받습니다|받아요|받고 ?${has}`;
// 됩니다는 「적어 주시면 됩니다」처럼 시키는 말에도 붙어, 조건이 가지러 오거나 시키는 일일 때만 센다
const fetch=r`(?:오|가|받으|받아 ?가|찾으|들르|들러 ?주|방문하|방문해 ?주|수령하|픽업하|이용하|주문하|주문해 ?주|신청하|신청해 ?주)`;
const fits=r`(?:됩니다|돼요|되세요|되십니다|되오?니|되고요|되며)`;
const deed=r`(?:합니다|해요|하겠(?:습니다|어요)|할게|하오?니(?!까)|하니까|하며|하고 ?${has}|할 ?${can}|할 ?예정(?:입니다|이에요))`;
const run='(?:운영|진행|제공|출발|도착|취급|병행|지원|이용|완료|시작)';
// 물건을 옮기거나 건네는 말
const move='(?:보내|가져다|갖다|실어다|들어다|날라다?|옮겨|전해|부쳐|맞춰|챙겨|건네|쏴|쏘아)';
const owned=[r`${own}(?:${able}|${deed}|(?:해|하여) ?${gives}|${run}(?:도|은|을|이)? ?(?:${able}|${deed}|${fits}|해 ?${gives}))`,
  r`(?<=${thing} ?)${gives}`, r`${move} ?${gives}`, r`(?<=(?:${fetch}시면|${thing}|${place}|${free}) ?)${fits}`,
  r`(?:받으실|받아 ?보실|받아 ?가실|받을|이용하실|이용할|보내실|찾으실|가져가실|신청하실|주문하실|하실) ?(?:${can}|수 ?있게)`, r`(?<=(?:${thing}|${when}|주문|예약|신청|접수)(?:도|은|는|을|를)? ?)(?:받습니다|받아요|받고 ?${has})`].join('|');
const come=r`(?:실 ?${can}|시면|셔서|셔도|세요)`;
const carry=r`(?:갑니다|가요|갈게|가겠(?:습니다|어요)|가서)`;
const drop=r`(?:놓|두|둡)(?:습니다|을게|겠|니다|니)|둘게|놔 ?${gives}|놓아 ?${gives}`;
const payer=r`(?:저희|우리|가게|매장)(?: ?(?:쪽|측|가게|매장|회사))?(?:가|이|에서) ?(?:전액 ?)?`;
// 배달비를 저희가 내거나 받지 않겠다는 말. 손님이 낸다는 말은 약속이 아니다
const fee=r`(?:(?:배달|배송|택배|퀵) ?(?:비용?|료|요금)|운임)[은는을를도]?(?:(?!고객|손님|구매|주문하|받으시|받는|보내시|의뢰|신청|본인|소비자|착불)[^.!?\n]){0,12}?(?:무료(?:입니다|예요)|(?:${payer})?부담(?:합니다|해요|할게|하겠|하오?니|할 ?${can}|하고 ?${has}|해 ?${gives}|은 저희가)|${payer}(?:냅니다|낼게|내겠|내고)|안 ?받(?:습니다|아요|을게)|받지 ?않(?:습니다|아요|을게|겠|고 ?있))|${payer}(?:배달비|배송비|택배비|퀵비|운임)[를은]? ?(?:내|부담)`;
const bring=r`(?:배달|배송|택배|퀵(?:서비스)?|우편|등기|소포|화물|납품|발송|기사님? 편)(?! ?(?:비|료|지(?!만)|처|요금|방법|주소|날짜|일정|앱|상자|박스|기사|가능 ?지역|받|로고|스티커))${gap(20)}(?:${owned}|(?<=${goods}(?:편|서비스)?으?로 ?(?:\S{1,9} ){0,4})보(?:내겠|낼게|냅니다)|${own}(?:나?${carry}|${drop}|무료(?:입니다|예요)|문제 ?없|(?<![은는이가] ?)${fine}))`
  +r`|(?:가져다|갖다|실어다|들어다) ?(?:${gives}|${drop})|부쳐 ?${gives}|(?:앞에|앞까지|안까지|댁까지|댁으로|집으로) ?${gap(8)}(?:${gives}|${drop})|(?:들고|싣고|가지고|몰고) ?(?:찾아|나)?${carry}|${fee}`;
const pickup=r`(?:픽업|수령)(?! ?(?:날짜|시간|방법|장소|일정))${gap(20)}(?:${owned}|(?<=(?:${thing}|${place}|${free}) ?)(?:하실 ?${can}|하시면|하셔도|하세요)|(?<![은는이가] ?)${fine}|문제 ?없)|(?:찾으러|받으러|가지러|픽업하러) ?오${come}|(?:찾아|받아|가져|실어|포장해) ?가${come}|(?:찾아|받아|가져) ?갑니다`;
/*
  쉬는 날 이름은 물건과 행사 이름에도 붙는다(「크리스마스 카드 300장 제작 가능합니다」, 「토요일 행사용 현수막」).
  「일요일에도」처럼 그날도 한다는 꼴이거나, 그날과 끝말 사이에 때와 가게 말만 있을 때 그날 연다는 말로 본다.
*/
const feast='명절|설날|추석|신정|크리스마스|성탄절|어린이날|한글날|현충일|삼일절|광복절|개천절|노동절';
const week='토요일|일요일|주말|휴일|쉬는 날|빨간 날|연휴';
const part=r`(?: ?(?:당일|첫날|마지막 날|오전|오후|저녁|아침|새벽|점심(?:때)?|낮|밤|내내|기간))?`;
const opens=r`(?:영업|운영|오픈|근무|진료)[을은도]? ?(?:계속 ?)?(?:합니다|해요|하오?니|하며|하고|하겠(?:습니다|어요)|할게|입니다|이에요|됩니다|중(?:입니다|이에요|이오?니|이며|이고|이라))|(?:문[을은도]? ?)?(?:엽니다|열어요|열게요|열겠습니다|열어 ?(?:둡니다|두니|둘게|두겠)|(?:열려|열고) ?${has}|열려요|열립니다|여니)|문[을은도]? ?열고|(?:영업|운영|진료)하는 ?(?:곳|가게|매장|병원)|손님[을도]? ?맞(?:습니다|이합니다)`;
const going='진행(?:합니다|해요|하고|하니|됩니다|돼요)';
const visit=r`(?:(?:\S{1,6} )?\S{1,4}러 ?|찾아 ?)?(?:오${come}|와 ?주세요|방문(?:하|해 ?주)${come}|들(?:르|러 ?주)${come})`;
const clock=r`(?:\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열(?:한|두)?) ?시(?: ?(?:\d{1,2} ?분|반))?`;
const work='(?:수업|상담|진료|작업|촬영|클래스|체험|예약|접수|방문|시술|정비|점검|수리|근무|포장)';
const words=r`(?: ?,? ?(?:${week}|${feast}|공휴일|당일|첫날|기간|동안|내내|하루|때|모두|전부|다|정상(?:적으로)?|똑같이|평소(?:처럼|대로|와 (?:같이|똑같이))|그대로|계속|쉬지 않고|없이|늦게|일찍|조금|더|언제든지?|얼마든지|편하게|편히|정오|자정|${clock}|오전|오후|저녁|아침|새벽|점심|낮|밤|저희|우리|매장|가게|문|손님|전화|${work}|영업|운영)(?:에도|에는|에|은|는|도|이|가|을|를|과|와|이나|나|부터|까지|만|로)?){0,8}? ?`;
const day=r`(?:${week}|(?:${feast})(?= ?(?:당일|연휴|기간|때|날)|에|은|는|도|이나))`;
const open=[
  r`(?:${week}|${feast})${part}(?:에도|도)${near(28)}(?:${does}|${opens}|${visit}|봅니다|봐요|${carry}|팝니다|팔고 ?${has}|${has}|쉬지 ?않|안 쉬)`,
  // 「신청은 토요일까지 받습니다」, 「접수는 토요일 오후 6시까지 가능합니다」는 연다는 말이 아니라 마감이다
  r`${day}(?:에도|에는|에|은|는|도|이나|이면|과|와)?${words}(?:${opens}|${visit}|${going}|(?:${clock}|늦게|저녁|밤|새벽|정오|자정)(?:까지|부터)만? ?(?:합니다|해요)|(?<!까지만? ?)(?:${able}|받습니다|받아요|받고 ?${has}))`,
  r`${day}(?:에도|에는|은|는|도)${words}(?:${able}|받습니다|받아요|받고 ?${has})`,
  r`${day}(?:에|은|는)?${near(14)}(?<!까지 ?)${work}[은는이도을를]? ?(?:${going}|(?<=도 ?)${fine}|됩니다|돼요|합니다|해요|해 ?${gives}|${able}|있습니다|있어요)`,
  r`(?<!(?:제외하고|제외한|제외하면|빼고|말고|아니면|평일은|평일에는|평일|금요일까지|금요일은) ?)(?:매일|날마다|365일|주 ?7일|24시간|일주일 내내)(?:로|은|에)?${words}(?:${opens})`,
  r`연중 ?무휴(?! ?(?:는|가)? ?아)|쉬는 (?:날|요일)[이은도]? ?(?:따로 ?)?없(?:습니다|어요|이)|휴일 ?없이`,
].join('|');
// 영어는 외국 손님께 쓰는 답장에만 나온다. 아니라거나 닫는다는 말이 있으면 통째로 보지 않는다
const off=/\b(?:not|no(?! (?:problem|need|extra|charge|cost))|closed?|cannot|unable|unfortunately|sorry|except|weekdays|after (?:the|our))\b|(?<!\bdo)n['’]t\b|\bdon['’]t (?!worry)/i;
const we=r`\b(?:we|i|our (?:driver|staff|team|courier))(?:['’]ll| will| can| do| also| are happy to)?(?: \w+)?`;
// 「take a look at your request」, 「get back to you at the earliest」도 있어, 가져다 놓을 곳이 적혔을 때만 센다
const spot='(?:home|house|door|place|office|hotel|venue|hospital|address|reception|lobby|school|church|hall|station|shop|store|company|building|room)';
const english=[
  r`${we} (?:hand-)?(?:deliver|ship|courier)\b|\bby (?:\w+ )?courier\b|(?:shipping|delivery)(?: fee)? is (?:on us|free)|\boffer (?:\w+ )?(?:delivery|shipping|pick-?up)|\b(?:our (?:driver|courier|rider)(?:['’]ll| will| can)|happy to) (?:\w+ )?(?:bring|drop|deliver|ship|send it to)\b|\b(?:cover|waive) (?:the |your )?(?:delivery|shipping)\b|\b(?:delivery|shipping|pick-?up) (?:is (?:available|possible|free)|works)|${we} (?:bring|carry|drop|take|get)\b[^.!?\n]{0,40}\b(?:to|at) (?:your|the|her|his|their) (?:\w+ ){0,2}${spot}\b|\b(?:delivered|sent|mailed|shipped)(?: out)? to (?:you|your (?:home|door|office|hotel|address))\b|arrive at your (?:door|home|office|hotel)`,
  r`\b(?:you can|you['’]re welcome to|feel free to|please)\b[^.!?\n]{0,30}\b(?:collect|pick (?:\w+ ){0,3}up|swing by|stop by|drop by|drop in|come (?:in|by|and get))\b|\bcan be (?:collected|picked up)\b`,
  r`\b(?:open|here|works|working|available|possible)\b[^.!?\n]{0,32}\b(?:saturdays?|sundays?|weekends?|holidays?|christmas|new year|chuseok|seollal|easter|every day|(?:7|seven) days|all year)\b|\b(?:saturday|sunday|weekend|holiday)s?\b[^.!?\n]{0,24}\b(?:open|works|available|possible|come (?:by|in|then))\b|\b(?:welcome|fine)\b[^.,!?\n]{0,24}\bon (?:(?:a|the|any|public|national) )?(?:saturday|sunday|weekend|holiday)s?\b|\b(?:saturday|sunday|weekend|holiday)s?(?: \w+){0,3} (?:is|are|would be|will be|you are|you['’]re)(?: \w+)? (?:welcome|fine)\b`,
];
// 「영업하고」, 「오시면」까지만 보면 그 뒤의 「있지 않습니다」, 「문이 닫혀 있습니다」를 놓친다. 다른 날 이야기로 넘어간 뒤의 말은 그날의 것이다
const undone=/^(?: ?있지|(?:(?!요일|주말|휴일|연휴|평일)[^,.!?])*?(?:닫|잠겨|잠기|어렵|어려|불가|곤란|헛걸음|쉽니|쉬는|휴무|없|않|못 |안 (?:됩|돼|계|합|해)))/;
const says=(topic,text)=>[...text.matchAll(topic)].some(({0:said,index})=>!(/(?:시면|셔도|셔서|하고|열고|며)$/.test(said)&&undone.test(text.slice(index+said.length))));
const services=[bring,pickup,open].map(text=>new RegExp(text,'g')),abroad=english.map(text=>new RegExp(text,'i'));
const online=/메일|e-?mail|pdf|문자|카톡|팩스|링크/i,forms=/\b(?:quot\w+|estimates?|invoices?|receipts?|e-?mails?|contracts?|proposals?|documents?|files?|links?|pdfs?|details|information|confirmation|proofs?|drafts?|samples? images?)\b/i,paper=/견적서|계산서|계약서|영수증|명세서|안내문|증명서|서류|자료|파일|시안|사본|원본/;
// 한 문장에 약속이 있는지. 묻는 말과 알아보겠다는 말은 뺀다
function promises(line){
  let text=line.replace(/\s+/g,' ').replace(/ (?=[?？])/g,'').trim();
  const last=text.lastIndexOf(' ')+1,asks=/[?？]/.test(text.slice(last));
  if(!/[가-힣]/.test(text)){
    // 영어는 묻는 말이 앞에 있다: 「Where should we deliver」, 「let us know when you can pick up」
    text=text.replace(/\b(?:check|confirm|see|ask|know|sure|wonder|tell|find out)\b[^.!?]{0,40}\b(?:if|whether|when|where|how|what|which)\b.*/i,'');
    text=text.replace(/\bwhether\b.*/i,'');if(forms.test(text))text=text.replace(/\b(?:sent|mailed)\b/gi,'');
    return !asks&&!off.test(text)&&abroad.some(topic=>topic.test(text));
  }
  // 우리말은 마지막 말로 묻는다: 「토요일에 픽업 가능하세요?」
  if(asks)text=text.slice(0,last);
  // 견적서와 파일을 메일로 발송하고 수령하는 일, 지도를 보고 길을 찾아가는 일은 배달과 픽업이 아니다
  if(online.test(text))text=text.replace(/발송|수령/g,'');else if(paper.test(text))text=text.replace(/발송/g,'');
  text=text.replace(/((?:지도|주소|약도|내비)\S{0,3} (?:\S{1,6} )?)찾아 ?(?=가)/g,'$1');
  return services.some(topic=>says(topic,text));
}
const promisedService=draft=>draft.split(/(?<=[.!?。？])\s+|\n/).some(promises);
const serviceNote=draft=>promisedService(draft)?SERVICE_NOTE:'';
function ungrounded(draft,source){
  const normalize=s=>s.toLowerCase().replace(/[\s,]/g,'');
  const budget=new Set((source.match(money)||[]).map(normalize));
  return draft.split(/(?<=[.!?。？])\s+|\n/).some(line=>{
    if(promisedDelivery.test(line))return true;
    const amounts=line.match(money)||[];
    if(!amounts.length)return false;
    return amounts.some(a=>!budget.has(normalize(a)))||!confirming.test(line)||promisedPrice.test(line)&&!/[?？]/.test(line);
  });
}
function acknowledgement(evidence){
  return /[가-힣]/.test(evidence)
    ?'문의 주셔서 감사합니다. 보내주신 조건을 확인했습니다. 견적에 꼭 포함해야 할 사항이 더 있으면 알려주세요. 확인한 내용을 바탕으로 견적을 준비하겠습니다.'
    :'Thank you for your enquiry. I have received your requirements. If there is anything else the quote should include, please let me know so I can prepare it.';
}
module.exports={ungrounded,promisedService,serviceNote,SERVICE_NOTE,acknowledgement};
