// Server and PC must make the same decision from the sender's own text.
// No network access, addresses or message text in returned routing metadata.
const names = {
  ko: 'korean|한국어|한국말|солонгос|корейском|韓国語|韩语',
  en: 'english|영어|англи|английском|英語|英语',
  mn: 'mongolian|몽골어|монгол|монгольском',
  ja: 'japanese|일본어|日本語', zh: 'chinese|중국어|中文', ru: 'russian|러시아어|русском|орос',
  vi: 'vietnamese|베트남어|tiếng việt', es:'spanish|스페인어|español', fr:'french|프랑스어|français',
  de:'german|독일어|deutsch', pt:'portuguese|포르투갈어|português',
};
const requests = Object.entries(names).map(([lang,values]) => {
  const word = '(?:'+values+')';
  return [lang,new RegExp(String.raw`(?:(?:\b(?:reply|respond|answer)|\bplease\s+write)(?:\s+to\s+me)?\s+(?:in|using)\s+${word}(?!\p{L})|(?:^|[.!?。？！\n])\s*${word}\s*,?\s*please\b|${word}\s*(?:(?:으)?로\s*(?:답변|회신|답장|안내해\s*주(?:세요|십시오)|부탁)|(?:хэлээр|аар|ээр)\s*(?:хариу|бич(?:нэ үү|ээрэй|иж (?:өг|хариу)))|で(?:回答|返信)|回复)|(?:ответьте|ответить)\s+на\s+${word}(?!\p{L})|(?:preferred language|reply language|답변 언어|회신 언어)\s*[:：]\s*${word}(?!\p{L}))`,'iu')];
});
const normalize = value => String(value??'').normalize('NFC').replace(/\r\n?|[\u2028\u2029\u0085\v\f]/gu,'\n').trim();
const header = /^\[(?:SYNK 사전예약|AI 매뉴얼 시즌 1 사전예약|울란바토르 관심 등록[^\]]*|TOPIK 4급 온라인 반 관심 등록)\]$/;
const fields = /^(?:관심|동의|이름|누가 적었나|학생 한국어|한국에 가려는 때|생각하는 유학|다니기 좋은 때|함께 등록|지금 급수|4급이 필요한 때|토요일 시간|값 의향|들어온 곳|다시 등록|전화|연락처|이메일)\s*[:：]/u;
// 홈페이지가 SNS에서 온 분의 문의에 스스로 붙이는 출처 「[SYNK SNS 계정]」은 보낸 분의 말이 아니다. 그 영문이 「Үнэ хэд вэ?」처럼 짧은 글을 이겨 언어를 못 정하면 접수 메일과 답장이 함께 멈춘다.
const origin=/\[SYNK SNS [^\]\n]{1,60}\]/gu;
export function authoredMessage(row) {
  const lines = normalize(normalize(row.message).replace(origin,'')).split('\n').map(line=>line.trim());
  const form=header.test(lines[0]);
  if(form)lines.shift();
  return lines.filter(line=>!/^>/.test(line)&&!(form&&fields.test(line)))
    .map(line=>line.replace(/^(?:궁금한 점|쓰기에서 어려운 점)\s*[:：]\s*/u,'')).join('\n')
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+/giu,' ').trim();
}
// 가게 한 장(synk.im/ai/owners/sheet/)은 첫 줄 표시 아래가 모두 그 가게의 장사 이야기다. 외국어 메뉴, 「영어로 답장 가능」, 「사흘 전까지 환불」,
// 「예약 때 받은 연락처는 한 달 뒤 삭제」가 늘 섞이므로 보낸 분이 우리에게 하는 말로 읽지 않는다. 답장 언어는 화면이 붙인 마지막 줄 「들어온 곳: … · 한국어로 답장」에서만 읽는다.
const shopSheet=/^(?:\[SYNK 기능 점검[^\n]*\n)?\s*\[오늘 세 가지\][^\S\n]*(?:\n|$)/u;
export const isShopSheet=message=>shopSheet.test(normalize(message));
// 홈페이지의 견적 신청 두 가지. 첫 줄 표시로 알아보고, 답장 도구와 승인함과 견적 보내기가 함께 쓴다
const quoteTitles={'[한글 이름 선물 견적]':'name','[Hangul name gift quote]':'name','[호텔 프런트 교육 견적]':'hotel','[Hotel front desk training quote]':'hotel'};
export const quoteKind=row=>{const title=String(row?.message||'').normalize('NFC').split(/[\r\n\u2028\u2029\u0085\v\f]/u)[0].trim();return Object.hasOwn(quoteTitles,title)?quoteTitles[title]:'';};
// 한 장 안에서 보낸 분이 우리에게 하는 부탁: 내 정보를 지워 달라, 메일을 그만 보내라. 같은 칸에 가게가 제 손님께 두는 규정(「개인정보는 한 달 뒤 삭제」,
// 「수신 거부는 매장으로 연락 주세요」)이 함께 적히고 말만으로는 다 가를 수 없어 그물을 둘로 둔다.
// 가. sheetRightsRequest: 「제, 저희, 보낸」처럼 제 것이라고 밝히고 부탁하는 말로 끝난 마디만 좁게 잡는다. 이 말이 있으면 대표의 휴대폰이 울리고 답장 초안이 멈춘다.
// 나. sheetRightsDoubt: 지우거나 그만두라는 낱말이 있으면 넓게 모두 돌려준다. 답장 도구가 승인 카드에 그 자리를 옮겨 사람이 읽는다. 놓치는 것보다 한 줄 더 보이는 쪽이 낫다.
const THING='(?:(?:개인|회원|가게|매장)?\\s*정보|이름|성함|상호|연락처|이?메일(?:\\s*주소)?|(?:(?:핸드폰|휴대폰|휴대\\s*전화|전화|폰)\\s*)?번호|주소|기록|자료|데이터|글|내용|계정|문의|신청서?|한\\s*장)(?:은|는|을|를|이|도|만|과|와|하고|의)?(?=[\\s,·(:：]|$)';
const MINE='(?:(?<![가-힣])(?:제|저의|저희|내|본인)\\s*(?:(?:가게|매장|모든)\\s*)*|(?:제가\\s*)?(?:보낸|보내\\s*드린|적은|적어\\s*(?:보낸|드린|낸)|신청한)\\s*)(?:'+THING+'|(?:거|것|건)(?=[\\s은는을를도만]|$))';
const ASK='(?:를|을|도)?\\s*(?:(?:좀|꼭|바로|모두|다|전부|함께|같이)\\s*)?(?:처리\\s*(?:를\\s*)?)?(?:(?:해|하여)\\s*(?:주|줘|달라)|부탁|바랍|바라|바람|요청(?!이\\s*(?:있|오|들))|요망|원(?:합|해|함)|희망|하고\\s*싶)';
const END='[^,\\n]{0,16}$',STOP='(?:그만\\s*(?:보내|받)|보내지\\s*(?:마(?!시고)|말(?!고))|(?:하|주)지\\s*(?:마(?!시고)|말(?!고))|(?:받고\\s*싶|원하)지\\s*않|원치\\s*않|안\\s*받(?:고\\s*싶|겠|을))';
const clear=[
  // 앞에는 「답장을 보낸 뒤」처럼 때를 이르는 말만 올 수 있다
  new RegExp('^(?:[^\\n]{0,24}?(?:뒤|후|다음|나면|시면)(?:에|에는|엔)?\\s+)?'+MINE+'[^\\n]{0,50}?(?:(?:삭제|파기|폐기|탈퇴|정정|열람)\\s*'+ASK+'|(?:지워|없애)\\s*(?:주|줘|달라)|지우고\\s*싶)'+END,'u'),
  // 「개인정보 삭제해 주세요」뿐인 마디. 앞에 무엇의 개인정보인지 붙은 말(「맡기실 휴대폰의 개인정보는」)은 가게의 안내일 수 있어 의심 그물로 간다
  new RegExp('^개인\\s*정보(?:를|을|는|도)?\\s*(?:(?:모두|전부|바로|꼭)\\s*)?(?:(?:삭제|파기|폐기|열람)\\s*'+ASK+'|(?:지워|없애)\\s*(?:주|줘))'+END,'u'),
  new RegExp('^(?:개인\\s*정보|마케팅|'+MINE+')[^\\n]{0,24}?(?:동의|수집|이용|제공)[^\\n]{0,8}?철회\\s*(?:합니다|할게|하겠|해요|'+ASK+')'+END,'u'),
  /^(?:앞으로\s*)?(?:(?:광고|안내|홍보|소식)\s*)?(?:(?:이?메일|뉴스레터|소식|마케팅)\s*)?수신(?:을|를)?\s*(?:(?:거부|중단)\s*(?:합니다|할게요|하겠습니다|해요)|원(?:하지|치)\s*않)[^,\n]{0,8}$/u,
  new RegExp('^(?=[^\\n]*(?:그만|더\\s*이상|더는|앞으로|이제|이젠|다시는|저(?:에게|한테|희에게|희한테)|제게))[^\\n]{0,24}?(?:이?메일|소식|뉴스레터|연락)(?:은|는|을|를|도)?\\s*[^\\n]{0,16}?'+STOP+END,'u'),
  /\b(?:delete|remove|erase)\s+(?:all\s+)?my\s+(?:personal\s+)?(?:data|information|info|name|email|phone|account)\b|\bstop\s+(?:e-?mailing|contacting)\s+me\b|\bstop\s+sending\s+(?:me\s+)?(?:e-?mails?|messages?)\b|\bunsubscribe\b/iu,
];
// 가게가 스스로 지운다고 알리는 말끝은 부탁이 아니다. 얼룩, 문신, 음식처럼 가게가 하는 일에도 쓰는 낱말은 무엇을 지울지나 부탁하는 말이 곁에 있을 때만 본다
const SAID='\\s*(?:(?:를|을|도)\\s*)?(?:처리\\s*)?(?:합니다|됩니다|한다|된다|해\\s*(?:드|요)|돼|하(?:며|니|고\\s*있|지\\s*않)|불가)';
const doubts=[
  new RegExp(MINE+'[^\\n]{0,40}?(?:삭제|파기|폐기|지워|지우|없애)','gu'),
  new RegExp('개인\\s*정보(?:를|을)?\\s*(?:열람|정정)|(?:삭제|파기|탈퇴|철회)(?!'+SAID+')|(?:수신|구독)(?:을|를)?\\s*(?:거부(?!감)|중단|중지|해지|취소)|동의(?:를|을)?\\s*취소','gu'),
  new RegExp(THING+'[^\\n,]{0,30}?(?:폐기(?!'+SAID+')|(?:지워|없애)(?!\\s*(?:드|지|주는|진))|지우(?:시|세|고\\s*싶)|빼\\s*(?:주|줘)|남기지\\s*(?:마|말)|(?:저장|보관|활용|이용|사용|공개|공유)하지\\s*(?:마|말))','gu'),
  /(?:지워|없애)\s*(?:주(?!는)|줘|줬|달라)|그만\s*보내|(?:명단|목록)에서\s*(?:빼|지)/gu,
  /(?:이?메일|스팸|소식|뉴스레터|광고\s*문자|홍보\s*문자)[^\n,]{0,30}?(?:그만|보내지\s*(?:마|말|않)|안\s*보내|받지\s*않|안\s*받|받고\s*싶지|필요\s*없|사절|거절|중단|중지|원치|원하지)/gu,
  /(?:앞으로|더\s*이상|이제|다시는|저(?:에게|한테|희에게|희한테)|제게)[^\n,]{0,20}?연락(?:은|을|도)?\s*(?:(?:하|주)지\s*(?:마|말)|그만|받고\s*싶지)/gu,
];
// 한 장의 칸들. 화면은 한 칸 안의 줄바꿈을 「 / 」로 바꿔 보낸다. 인터넷 주소와 메일 주소는 그것만 걷고 앞뒤의 말은 남긴다
const sheetRows=message=>normalize(message).split('\n').map(line=>{
  const at=/^([^:：]{1,12})[:：]\s*/u.exec(line);
  return {label:at?at[1].trim():'',text:line.slice(at?at[0].length:0).replace(/(?:https?:\/\/|www\.)\S+/giu,' ').replace(/[(（[<]?[\w.%+-]{1,64}@[\w-]{1,64}(?:\.[\w-]{1,64}){1,4}[)）\]>]?/gu,'')};
});
/** 마디와, 이어진 마디를 넷까지 붙인 글. 「제 정보는 2027. 1. 31. 이후 / 지워 주세요」처럼 점, 쉼표, 줄바꿈으로 갈라진 말도 한 말로 읽는다 */
const spans=text=>{const cut=text.split(/[.!?。！？…]+(?=\s|$)|,(?=\s)|\s\/(?=\s)/u).map(piece=>piece.trim()).filter(Boolean);return cut.flatMap((_,i)=>[1,2,3,4].filter(n=>i+n<=cut.length).map(n=>cut.slice(i,i+n).join(' ')));};
// 「손님의 걱정」과 「말투」는 손님이나 가게의 말을 옮겨 적는 칸이라 긴급으로 읽지 않는다(의심 그물은 본다)
export const sheetRightsRequest=message=>sheetRows(message).some(({label,text})=>!/걱정|말투/u.test(label)&&spans(text).some(part=>!/손님|고객/u.test(part)&&clear.some(pattern=>pattern.test(part))));
/** 걸린 말이 든 마디(60자 안). 마디가 짧으면 앞 마디까지, 길면 걸린 말을 남기고 앞을 줄인다 */
function around(text,from,to){
  const edges=[0,...[...text.matchAll(/[.!?。！？…]+\s|,\s|\s\/\s/gu)].map(cut=>cut.index+cut[0].length),text.length+1];
  const next=edges.find(at=>at>to)??text.length+1,before=edges.filter(at=>at<=from);
  let start=before.at(-1);if(next-start<12&&before.length>1)start=before.at(-2);
  const end=Math.min(text.length,next),cut=Math.max(start,Math.min(from,end-58));
  return (cut>start?'…':'')+text.slice(cut,Math.min(end,cut+58)).replace(/\s\/\s/gu,' ').replace(/[\s,.]+$/u,'').trim();
}
export function sheetRightsDoubt(message){
  if(!isShopSheet(message)||sheetRightsRequest(message))return [];
  const found=sheetRows(message).flatMap(({label,text})=>{
    // 파는 것과 하는 일에 적힌 「점 삭제」, 「문서 파기」는 그 가게의 일이다. 부탁하는 말이 있을 때만 본다
    if(/^(?:하는 일|파는 것|값|한 줄 소개)$/u.test(label)&&!/주세요|주십|주시|줘|부탁|바랍|바라/u.test(text))return [];
    const flat=text.replace(/\s\/\s/gu,'   ');
    return doubts.flatMap(pattern=>[...flat.matchAll(pattern)]).sort((x,y)=>x.index-y.index).slice(0,60).map(hit=>around(text,hit.index,hit.index+hit[0].length));
  });
  return [...new Set(found)].filter((part,i,all)=>!all.some((other,j)=>j!==i&&other.length>part.length&&other.includes(part)));
}
// 권리 요청(개인정보 삭제, 열람, 동의 철회, 수신 거부)으로 보이는 글. 문의 접수 분류기(website-inquiry-service.mjs rightsHint)는 한국어만 보므로
// 영어, 몽골어, 러시아어를 더한 넓은 거름을 한 번 더 건다. 잘못 걸려도 사람이 맡을 뿐이다
const rightsWords = Object.freeze([
  [/(?:정보|연락처|이메일|메일|전화|번호|이름|주소|동의|계정|회원|등록|기록)/u, /(?:삭제|지워|지우|철회|파기|열람|탈퇴|수신\s*거부|정정|수정|사본|내려받)/u],
  // 하는 말은 줄기로 본다(deleted, removed, withdrawn, corrected처럼 꼴이 바뀐 말과 수동태도 잡게, 12-14 GPT GE1).
  // 「correct」는 고친다는 말의 꼴만 보고 부사 correctly는 보지 않는다(「does not play correctly」, 11회차 GPT). 「access」는 내 정보를 볼 때만 본다
  // (「access more information about the course」 같은 말을 잡지 않게)
  [/\b(?:data|information|info|personal|consent|details|registrations?|profiles?|records?)\b/i,
    /\b(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|access\w*(?=\W+(?:\w+\W+){0,2}?(?:my|our)\b)|cop(?:y|ies|ied|ying)|export\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\b/i],
  [/(?:мэдээл|имэйл|и-мэйл|бүртгэл|дугаар|утас|хаяг|нэр|зөвшөөр)/iu, /(?:устга|арилга|цуцла|татгалз|засуул|засах|харуул|хуулбар)/iu],
  [/(?:данн|информац|почт|аккаунт|соглас|регистрац|телефон|номер|адрес|имя)/iu, /(?:удали|удален|удалит|отозв|отпис|стере|исправ|доступ|копи)/iu],
]);
// 메일 주소, 계정, 전화, 이름 같은 연락 자리는 「내」 것을 지우거나 고치라는 말이 가까이(네 낱말 안) 있을 때만 권리 요청으로 본다. 같은 글에 낱말이
// 따로 있기만 한 기능 문의(「access my account」, 「the video does not play correctly on my phone」)는 자동 초안 대상으로 둔다(11회차 GPT)
const ownContact = /\b(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\W+(?:\w+\W+){0,4}?(?:my|our)\s+(?:e-?mail|account|phone|number|address|name|contact)|\b(?:my|our)\s+(?:e-?mail|account|phone|number|address|name|contact)\w*\W+(?:\w+\W+){0,4}?(?:delet\w*|eras\w*|withdr[ae]w\w*|remov\w*|correct(?:s|ed|ing|ion|ions)?|rectif\w*)\b/i;
// 수신 중단 말(12-13 GPT GB10): 대상 낱말(정보, 이메일 등)이 없어도 이 말만으로 권리 요청으로 본다. 목록 밖 표현은 승인하실 때 맥락으로 거른다(한계).
// 「stop sending emails to this address」처럼 me가 없는 말과 unsubscribed, opted out 같은 꼴도 잡는다(11회차 GPT)
export const stopContact = /\b(?:remove me from|take me off|stop (?:e-?mailing|sending|contacting|messaging|texting|mailing)\b|(?:do not|don'?t|never) (?:e-?mail|contact|message|text|send) me|(?:no|(?:do not|don'?t) send(?: any)?) (?:more|further) (?:e-?mails?|messages?|newsletters?)|take my (?:e-?mail(?: address)?|address|name|details|number) off|(?:no longer|do not|don'?t) (?:want|wish) to hear from|unsubscrib\w*|opt(?:ed|ing|s)?[- ]?out\b|(?:don'?t|do not|no longer) (?:want|wish) to (?:receive|get) (?:any )?(?:more )?(?:e-?mails?|messages?|newsletters?))\b|수신(?:을|를)?\s*(?:거부|중단|중지)|(?:이메일|메일|문자|연락)\s*(?:은|을|를|도)?\s*(?:(?:좀|제발|이제|앞으로|다시는?|더는|더\s*이상|더|저(?:에게|한테))\s*)*(?:그만|보내지\s*(?:마|말)|(?:하|주)지\s*(?:마|말)|사절)|(?:이메일|메일|문자|소식|뉴스레터)\s*(?:발송|전송)?\s*(?:은|을|를|도)?\s*(?:(?:좀|제발|이제|앞으로|다시는?|더는|더\s*이상|더|저(?:에게|한테))\s*)*(?:중단|중지)\s*(?:(?:해|하여)\s*(?:주세|주십|주시기|주시면|줘|달)|부탁|바랍|요청)|(?:이메일|메일)\s*(?:수신|발송)?\s*(?:은|을|를|도)?\s*(?:(?:좀|제발|이제|앞으로|다시는?|더는|더\s*이상|더|저(?:에게|한테))\s*)*원(?:하지|치)\s*않|(?:더\s*이상|더는|다시는|앞으로는?|이제)\s*(?:저(?:에게|한테)\s*)?(?:보내지|연락하지)\s*(?:마세|마십|마시|말아\s*(?:주|줘|달))|(?:이메일|메일|문자|연락|소식)\s*(?:은|을|를|도)?\s*(?:(?:좀|제발|이제|앞으로|다시는?|더는|더\s*이상|더|저(?:에게|한테))\s*)*(?:받고\s*싶지\s*않|받기\s*싫|안\s*받고\s*싶|받지\s*않겠)|그만\s*(?:보내|연락)|жагсаалтаас\s+хас|битгий\s+(?:илгээ|холбогд|бич)|отпи[сш]|не\s+(?:пишите|присылайте|отправляйте)\s+мне|удалите\s+меня/iu;
// 홈페이지가 미리 채우는 호텔 견적 첫 두 줄에서 요금 정정만 업무 동작이다.
// 원문과 별도 권리 판정은 보존하고, 뒤에 적은 요청과 '정보' 등의 대상은 그대로 검사한다.
const hotelLines = [
  ["[호텔 프런트 교육 견적] 호텔 한 지점 프런트팀의 미니바 요금 정정과 공항버스 안내 두 실습 유료 교육에 대한 무료 견적을 요청합니다. 교육 진행은 2027년 2월부터 희망하며, 직원과 고객 정보는 본문에 적지 않고 아래에 예산과 희망 구매 시기만 남깁니다.", '미니바 요금 정정', '미니바 요금'],
  ["[Hotel front desk training quote] I would like a free quote for paid front desk training for one hotel branch covering two practice exercises in minibar billing corrections and airport bus guidance from February 2027 onward. I am leaving out staff and guest details and sharing only our budget and purchase timing below.", 'minibar billing corrections', 'minibar billing'],
];
function actionText(text) {
  const start = text.trimStart();
  for (const [prefix, action, label] of hotelLines) {
    if (start === prefix || start.startsWith(prefix+' ')) return text.replace(action, label);
  }
  return text;
}
export const rightsRequest = (message) => {
  // 줄바꿈과 겹친 빈칸은 한 칸으로 본다(「stop emailing⏎me」도 한 줄로 쓴 것과 같게, 12-13 GPT GD5).
  // 휴대폰이 넣는 둥근 작은따옴표(don’t)는 곧은 따옴표로 본다(12-13 카본 D4)
  // 글자는 NFC로 맞춘다(자모로 풀어 쓴 「개인정보」도 같은 말로 읽게, 이름 찾기와 모델 입력과 같은 꼴, 12회차 GPT)
  const text = String(message || '').normalize('NFC').replace(/\s+/gu, ' ').replace(/[‘’ʼ]/gu, "'");
  return /\b(?:GDPR|CCPA|unsubscribe|opt[- ]?out|right to be forgotten)\b|개인\s*정보|personal\s+data|хувийн\s+мэдээлэл|персональн/iu.test(text)
    || stopContact.test(text)
    || ownContact.test(text)
    || rightsWords.some(([what, act]) => what.test(text) && act.test(actionText(text)));
};
// 가게 한 장에는 「가게 이름」 줄과 운영 조건의 「당일 취소」, 「수정 2회」가 늘 함께 있어 위의 낱말 거름과 문의 접수의 확인 대기(rightsHint)에 거의 다 걸린다.
// 그래서 이 글에서는 우리에게 내 정보를 지워 달라거나 메일을 그만 보내라고 하는 문장만 권리 요청으로 본다(2026-12-24, 규칙은 위의 sheetRightsRequest). 가게가 제 손님께 두는 규정
// (「늦은 밤 연락은 사절」, 「개인정보는 예약이 끝나면 지웁니다」)은 넘긴다. 놓친 말은 초안 지시 13번과 승인하는 사람이 한 번 더 본다
/** 개인정보 요청(확정 또는 확인 대기)이거나 그렇게 보이는 행. 이런 행이 하나라도 있는 분께는 자동 초안을 쓰지 않고 그 글을 모델에 넘기지 않는다 */
export const rightsRow = (row) => row?.classification?.category === 'privacy'
  || (isShopSheet(row?.message) ? sheetRightsRequest(row?.message) : Boolean(row?.classification?.reviewNeeded) || rightsRequest(row?.message));
// 답장 언어: 한 장이면 화면이 붙인 줄, 다른 문의면 손님이 쓴 글. 한 장인지는 받은 글 그대로 본다(인용 줄을 걷은 뒤에 표시가 첫 줄이 된 글은 한 장이 아니다).
const askedIn=(row,text)=>isShopSheet(row.message)?normalize(row.message).match(/^들어온 곳\s*[:：].*$/gmu)?.at(-1)||'':text;
function explicitLanguage(s) {
  const langs=requests.filter(([,pattern])=>pattern.test(s)).map(([lang])=>lang);
  if(langs.length&&/(?:답변|회신|답장)(?:은|는|을|를|도)?\s*(?:말고|하지\s*(?:마|않)|(?:해\s*)?주지\s*마)/u.test(s))return 'review';
  if (langs.length>1 || (langs.length && /(?:do not|don't|never)\s+(?:reply|respond|answer|write)|(?:답변|답장|회신)\s*하지\s*(?:마|않)/iu.test(s))) return 'review';
  if (!langs.length && /\b(?:reply|respond|answer)\s+in\s+(?:[a-z]+(?:ish|ese|ian|ic)|hindi|thai|urdu|tamil|dutch|turkish|malay|tagalog|swahili|hebrew|bengali|greek|khmer|lao|nepali)\b/iu.test(s))return 'review';
  return langs[0]||'';
}
export function textLanguage(raw) {
  const clean=normalize(raw).split('\n').filter(line=>!/^\s*>/u.test(line)).join('\n').replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|\[SYNK\]|\b(?:SYNK|TOPIK|PULSE|API|KRW|SOLIO|Instagram|Facebook|YouTube|WhatsApp|TikTok|Google|DM|AI|ChatGPT|SYNK WORLD|HANGUL 365)\b/giu,' ');
  const noSalutation=clean.replace(/^\s*(?:안녕하(?:세요|십니까)|감사합니다)[.,!。\s]+/u,'')
    .replace(/\s+감사합니다[.!。\s]*$/u,'')
    .replace(/\n\s*(?:thanks|best regards|kind regards|sincerely)[,!. \t]*(?:\n?[a-z ]{0,50})?$/iu,'').trim();
  const core=/\p{L}/u.test(noSalutation)?noSalutation:clean;
  const s=core;
  // Decide by independent grammatical evidence. Product names, nouns and acronyms
  // alone are weak evidence for a Latin-script language, regardless of case.
  const koreanClause=/(?:[가-힣]+(?:니다|니까|세요|나요|까요|해요|돼요|있어요|가요|드림|줘|습니다|나요|싶다)|(?:문의|견적|가격|비용|신청|상담|구매|지원|희망|가능|얼마)(?:요)?)(?=[\s.,!?。？！]|$)/u.test(s);
  const englishWords=s.match(/\b(?:i(?:'m|'d|'ll)?|we|you|they|he|she|it|my|our|your|what|which|when|why|where|how|who|please|can|could|would|will|do|does|are|is|am|have|has|want|need|looking|interested)\b/giu)||[];
  const englishClause=englishWords.length>0;
  const otherLatinClause=/(?<!\p{L})(?:hola|bonjour|xin chào|olá|hallo|sain uu|sain baina uu|gracias|merci|danke|necesito|quisiera)(?!\p{L})/iu.test(s);
  const n=pattern=>(s.match(pattern)||[]).length;
  const ko=n(/\p{Script=Hangul}/gu),kana=n(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu),han=n(/\p{Script=Han}/gu);
  const cy=n(/\p{Script=Cyrillic}/gu), latin=n(/\p{Script=Latin}/gu);
  const top=Math.max(ko,kana+han,cy,latin);
  if(!top)return n(/\p{L}/gu)?'review':'';
  const other=n(/\p{L}/gu)-ko-kana-han-cy-latin;
  if(ko&&latin&&!cy&&!kana&&!han&&!other){
    if(koreanClause){
      // A single function word can also be a grade (TOPIK I) or an acronym (IT).
      // Require an actual phrase before treating it as a competing English sentence.
      const englishPhrase=englishClause&&(englishWords.length>=2||latin>=ko)&&
        /\b[a-z]+(?:['’][a-z]+)?[ \t]+[a-z]{2,}\b/iu.test(s);
      return englishPhrase||otherLatinClause?'review':'ko';
    }
    if(englishClause&&otherLatinClause)return 'review';
    if(englishClause&&latin>ko)return 'en';
    if(ko>=5&&latin>=5&&Math.min(ko,latin)>=top*0.7)return 'review';
  }
  if(other>=top||[ko,kana+han,cy,latin].filter(value=>value>=5&&value>=top*0.8).length>1)return 'review';
  if(kana+han===top)return kana?'ja':'zh';
  if(ko===top)return 'ko';
  if(cy===top){
    const russian=/щ|(?<!\p{L})(?:спасибо|добрый|привет|здравствуйте|сколько|стоит|можно|хочу|ответ|как|пожалуйста|вам|что|вопрос|когда|где|какие|нужен|помогите|скажите|занятия|воскресенье|здоровье|третье|семье|статье)(?!\p{L})/iu.test(s);
    const mongolian=/[өү]|(?<!\p{L})(?:сургалт|мэдээл|хичээл|авъя|хавсарга|бүртгэл|холбогдо|хуваарь|захиалг)|(?<!\p{L})(?:сайн|байна|баярлалаа|уу|юу|вэ|бэ|таны|хариу|талаар|хэзээ|хэд|болно|илгээх|хэрхэн|хүсэлт)(?!\p{L})/iu.test(s);
    if(russian&&mongolian)return 'review';
    if(russian)return 'ru';
    if(mongolian)return 'mn';
    // Shared endings such as -ье are not sufficient, even in a short request.
    const suffixes=s.match(/[а-я]{2,}(?:ын|ийн|ыг|ийг|ъя|аад|ээд|оод)(?!\p{L})/giu);
    return (suffixes?.length||0)>=2?'mn':'review';
  }
  if(/\b(?:hicheel|hezee|ehleh ve|sain baina uu|sain uu|bayarlalaa|une hed|mongoloor|medku|sain bna uu)\b/iu.test(s))return 'mn';
  if(/[ăơưđạảấầẩẫậắằẳẵặếềểễệịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]|xin chào|tiếng việt/iu.test(s))return 'vi';
  if(/[¿¡ñ]|\b(?:hola|gracias|cuánto|precio|quisiera|necesito)\b/iu.test(s))return 'es';
  if(/\b(?:bonjour|merci|combien|voudrais|souhaite)\b/iu.test(s))return 'fr';
  if(/\b(?:hallo|danke|bitte|möchte|guten tag)\b/iu.test(s))return 'de';
  if(/(?<!\p{L})(?:obrigad[ao]|gostaria|vocês|olá|preço)(?!\p{L})/iu.test(s))return 'pt';
  if(/\b(?:hello|hi|dear|i|we|your|you|this|that|the|to|could|would|can|need|please|thank|thanks|price|pricing|cost|course|interested|want|how|our|what|is|are|for|with|when|where|send|proposal|reach|offer|inquiry|help|available|reply|support|delivery|starter|get|using|trial|quote|request|refund|subscription|enterprise|partnership|opportunity|details|registration|does|do|my|learn|study|much|looking|video|fixed|per|ad|buy)\b/i.test(s))return 'en';
  return latin?'review':'';
}
export function inquiryLanguage(row) {
  const text=authoredMessage(row);
  const requested=explicitLanguage(askedIn(row,text));
  const decided=row.routing?.reviewedLanguage;
  const manual=Object.hasOwn(names,decided)?{language:decided,reason:'reviewed'}:null;
  if(requested)return requested==='review'&&manual?manual:{language:requested,reason:'request'};
  const language=textLanguage(text);
  if(manual)return manual;
  if(language)return {language,reason:'message'};
  const screen=String(row.registration?.language||'').toLowerCase().split(/[-_]/)[0];
  return {language:Object.hasOwn(names,screen)?screen:'review',reason:screen?'screen':'missing'};
}
export function internalCheck(row){
  const s=normalize(row.message);
  return row.classification?.isTest===true||row.classification?.category==='test'||
    /^\[SYNK 기능 점검\s*[·-]\s*실제 문의 아님\]/u.test(s)||
    /^\[시스템 점검 테스트\s*[-·]\s*확인 후 즉시 삭제 예정\](?:\s|$)/u.test(s);
}
export function registrationQuestion(row){
  if(row.registration?.hasNote)return true;
  let note=false;
  for(const line of normalize(row.message).split('\n').slice(1).map(x=>x.trim())){
    if(/^(?:들어온 곳|다시 등록)\s*[:：]/u.test(line)){note=false;continue;}
    if(/^궁금한 점\s*[:：]/u.test(line)){
      if(line.replace(/^궁금한 점\s*[:：]/u,'').trim())return true;
      note=true;
    }else if(note&&line)return true;
  }
  const s=authoredMessage(row);
  return /[?？]|(?:가격|비용|문의|언제|궁금|신청하고|알려\s*주|연락\s*주|부탁|출시일)|\b(?:can|could|how|when|help|please|where|what|interested|price|need|request|would|looking|want)\b|(?<!\p{L})(?:уу|юу|вэ|бэ|хэзээ|хэрхэн|хэд|үнэ|хүсэж)(?!\p{L})/iu.test(s);
}
export function inquiryKind(row){
  if(internalCheck(row))return 'test';
  if(row.classification?.category==='privacy'||row.classification?.reviewNeeded||row.salesPurpose==='privacy')return 'manual';
  if(row.registration?.waitlistOnly)return 'waitlist';
  if(/^\[(?:SYNK 사전예약|AI 매뉴얼 시즌 1 사전예약)\](?:\n|$)/u.test(normalize(row.message))&&!registrationQuestion(row))return 'registration-review';
  // 한 장에 적힌 「회사에 납품해 드립니다」는 그 가게가 파는 것이지 우리에게 하는 공급 제안이 아니다.
  if(isShopSheet(row.message))return 'consultation';
  if(/utm_source=outreach\b/iu.test(row.message))return 'vendor';
  if(/(?:견적\s*(?:을|이)?\s*(?:요청|문의|부탁)|제작\s*문의|\b(?:need|want|request|looking for)\s+(?:a\s+)?(?:quote|video production|estimate))/iu.test(row.message))return 'consultation';
  if(/\b(?:we|i)\s+(?:can\s+)?(?:offer|supply|provide|sell)\b[^.!?。！？\n]{0,100}\b(?:API|services?|discount|rates?|pricing|access)\b|\b(?:discounted|wholesale)\s+(?:video\s+)?API|(?:공급|판매|입점|납품)(?:을|해|하고|을\s*해)?\s*(?:제안|드립니다)/iu.test(row.message))return 'vendor';
  return 'consultation';
}
export function replyProblem(row,body,declared='') {
  if(['test','waitlist','registration-review'].includes(inquiryKind(row)))return 'excluded';
  const {language}=inquiryLanguage(row),actual=textLanguage(body);
  if(language==='review')return 'language-review';
  if((declared&&declared!==language)||actual!==language)return 'language-mismatch';
  return '';
}
