'use strict';

// 자리 수를 묶어 둔다. 숫자가 길게 이어진 글에서 자리마다 끝까지 다시 읽지 않게
const money=/[$€£₩]\s*\d[\d,.]*|(?:\d[\d,.]{0,20}\s*(?:만|천|억)?\s*(?:원|달러|유로|USD|KRW|EUR))/gi;
const confirming=/희망|예산|말씀|요청|기준|맞으|맞나|맞을|확인|budget|target|requested|confirm/i;
const promisedPrice=/견적(?:은|이|가|으로)|(?:총액|단가|가격|금액)(?:은|이|는)|할인해\s*드|청구하|our (?:price|quote)|we (?:charge|offer)|will cost|price (?:is|will be)/i;
const promisedDelivery=/(?:납품|배송|발송|완료|도착)(?:을|이|은|는)?\s*(?:(?:보장|확약|약속)|(?:해\s*드리|하겠|합니다|가능합니다|가능합니|해\s*드릴게|됩니다))|\b(?:we (?:will|can|shall) (?:deliver|ship|complete)|(?:delivery|turnaround) (?:is guaranteed|is confirmed|will be))\b/i;
/*
  가져다준다, 와서 찾아가라, 쉬는 날에도 연다고 잘라 말하는 글을 찾는다. 가게마다 달라 AI가 알 수 없는데도 「네, 토요일 배달 가능합니다」라고 지어내곤 한다(2026-12-25).
  실제로 배달하는 가게의 맞는 답장도 여기에 걸린다. 어느 쪽인지는 사장님만 아시므로 자동 답장은 막지 않고 알려 주기만 한다.
  한다는 끝말만 하나씩 적었으므로 「하지 않습니다」, 「드리기 어렵습니다」, 「가능한지 확인해 드릴게요」, 「가능하신가요」는 걸리지 않는다.
*/
const r=String.raw;
const has=r`있(?:습니다|어요|으니|으나|고|지만)`,can=r`수(?:는|도)?\s*${has}`;
const able=r`가능(?:합니다|해요|하세요|하십니다|하니|하오니|하며|하고|하지만|한데)`,fine=r`괜찮(?:습니다|아요|으니)`;
// 「드리는 서비스는 없습니다」와 「드리고 있지 않습니다」는 안 한다는 말이다
const gives=r`(?:(?:해|도와|보내)\s*)?드(?:립니다|려요|릴게|릴\s*(?:${can}|예정)|리(?:겠습니다|겠어요)?(?!지|기(?!로)|는지|는[^.!?\n]{0,20}(?:없|않|아[니닙]|못|어렵|확인)|면|려면|고\s*(?:싶|있지)))`;
const does=r`${able}|${gives}|됩니다|돼요|되세요|되십니다|되오?니|되며|합니다|해요|하겠(?:습니다|어요)?|할게|하고\s*${has}|할\s*${can}|(?:될|할)?\s*예정(?:입니다|이에요)`;
const come=r`(?:실\s*${can}|시면\s*(?:됩니다|돼요|되세요)|셔도\s*(?:됩니다|돼요|좋습니다|${fine})|세요)`;
// 「배달은 내일 오전 10시부터 가능합니다」처럼 사이에 끼는 때
const soon=r`(?:(?:매일|언제든지?|얼마든지|바로|당일|무료로|문제\s*없이|오늘|내일|모레|[월화수목금토일]요일|주말|평일|아침|오전|오후|저녁|\d+\s*[월일시분])(?:부터|까지|에도|에는|에|도|은)?\s*){0,4}`;
const unless=r`(?<!\b(?:if|whether) )\b`;
// 「배달은 괜찮습니다」는 사양하는 말일 수 있어 「픽업도 괜찮습니다」, 「픽업은 언제든 괜찮습니다」만 본다
const service=names=>r`(?:${names})(?:료|\s*(?:비용?|요금))?(?:\s*(?:서비스|앱))?(?:으로|까지|[을를이가은는도로만])*\s*${soon}(?:(?:제공|진행|운영|지원|이용|주문|접수|예약|보장|약속|확약|계속)[을를이가은는도]?\s*)?`
  +r`(?:${does}|${has}|보내겠(?:습니다|어요)|보낼게|보냅니다|나?(?:갑니다|갈게|가겠(?:습니다|어요)|가요)|받습니다|받아요|받고\s*${has}|무료(?:입니다|예요)|문제\s*없(?:습니다|어요)|(?<![은는이가] ?)${fine}|(?:하|해\s*가|하러\s*오|오|받으|받아\s*[가보])${come})`;
// 배달비를 저희가 내거나 받지 않겠다는 말. 손님이 낸다는 말은 약속이 아니다
const payer=r`(?:저희|우리)(?:\s*(?:쪽|측|가게|매장|회사))?(?:가|이|에서)\s*(?:전액\s*)?`;
const bears=r`(?:배달|배송|택배|퀵)\s*(?:비용?|료|요금)[은는을를도]?\s*(?:무료(?:입니다|예요)|(?:${payer})?부담(?:합니다|해요|할게|하겠|할\s*${can}|하고\s*${has}|해\s*드(?:립니다|려요|릴게|리겠))|${payer}(?:냅니다|낼게|내겠)|(?:따로\s*|별도로\s*)?(?:안\s*받(?:습니다|아요|을게)|받지\s*않(?:습니다|아요|을게|고\s*있)))`;
const opens=r`(?:영업|운영|오픈|근무)[을은도]?\s*(?:계속\s*)?(?:합니다|해요|하오?니|하며|하겠(?:습니다|어요)|할게|하고\s*${has}|입니다|이에요|됩니다|중(?:입니다|이에요|이오?니|이며|이고|이라))|(?:문[을은도]?\s*)?(?:엽니다|열어요|열게요|열겠습니다|열어\s*(?:둡니다|둘게|두겠)|(?:열려|열고)\s*${has})`;
const visit=r`(?:오|와\s*주|방문(?:하|해\s*주)|들(?:르|러\s*주))${come}`;
const holiday='토요일|일요일|주말|휴일|쉬는\\s*날|명절|연휴|설날|추석|신정|크리스마스|성탄절|어린이날|한글날|현충일|삼일절|광복절|개천절|노동절';
// 쉰다는 말이나 다른 요일이 사이에 끼면 다른 이야기다. 배달과 픽업은 저마다의 규칙이 본다
const until=r`(?:(?!쉬(?!지\s*않)|휴무|닫|제외|빼|말고|외에|지나|이후|보내|되세|평일|[월화수목금]요일|확인|여부|배달|택배|퀵|픽업|수령|찾으|찾아|받아|가져)[^.!?\n]){0,30}?`;
// 「신청은 토요일까지 받습니다」는 토요일에 연다는 말이 아니라 마감이다
const services=[
  service('배달|배송|택배|퀵|납품|발송')+r`|(?:가져다|갖다)\s*(?:${gives}|(?:놓|두)겠|놓을게|둘게)|${bears}|${unless}(?:we (?:(?:will|can|do|also) )?(?:deliver|offer delivery)|delivery is (?:available|possible|free))\b`,
  service('픽업|수령')+r`|(?:(?:찾으러|받으러|가지러)\s*오|(?:찾아|받아|가져|포장해)\s*가)${come}|(?:찾아|받아|가져)\s*갑니다|${unless}(?:we offer pick-?up|pick-?up is (?:available|possible)|you can (?:collect|pick (?:\w+ ){0,3}up))\b`,
  r`(?:${holiday})(?:(?:에도|도|\s*(?:방문|예약|상담|작업|수업|오전|오후|저녁)도)\s*(?:쉬지\s*않고\s*)?(?:(?:(?:진료|수업|상담|작업|촬영|일)\s*)?(?:합니다|해요|됩니다|돼요|쉬지\s*않(?:습니다|아요)|${fine})|(?:진료|수업|상담|작업|촬영)\s*${gives})|${until}(?:${opens}|${visit}|\d\s*시(?:\s*\d+\s*분|\s*반)?(?:까지|부터)만?\s*(?:합니다|해요))|(?!까지)${until}(?:${able}|받습니다|받아요|받고\s*${has}))|(?<!(?:제외하고|제외한|빼고|말고)\s*)(?:매일|365일|주\s*7일|24시간|연중\s*무휴)${until}(?:${opens})`
  +r`|연중\s*무휴(?:입니다|예요)|쉬는\s*날[이은]?\s*없(?:습니다|어요|이)|${unless}we(?: are|['’]re) open (?:on|every|all)\b[^.!?\n]{0,20}(?:saturday|sunday|weekend|holiday|day)`,
].map(text=>new RegExp(text,'i'));
// 묻는 글은 마지막 말을 빼고 본다: 「토요일에 픽업 가능하세요?」
function claimed(line){
  const text=line.replace(/\s+/g,' ').replace(/ (?=[?？])/g,'').trimEnd(),last=text.lastIndexOf(' ')+1;
  return /\S[?？]/.test(text.slice(last))?text.slice(0,last):text;
}
const promisedService=draft=>draft.split(/(?<=[.!?。？])\s+|\n/).map(claimed).some(said=>services.some(topic=>topic.test(said)));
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
module.exports={ungrounded,promisedService,acknowledgement};
