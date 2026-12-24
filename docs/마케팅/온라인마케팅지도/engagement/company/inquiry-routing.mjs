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
export function authoredMessage(row) {
  const lines = normalize(row.message).split('\n').map(line=>line.trim());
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
// 한 장 안에서 우리에게 내 정보를 지워 달라거나 메일을 그만 보내라고 하는 말. 회사 서버의 분류와 문의 답장 도구가 이 하나를 함께 쓴다.
// 가게가 제 손님께 두는 규정(「개인정보는 한 달 뒤 삭제합니다」, 「수신 거부는 매장으로 연락 주세요」)이 같은 칸에 적히므로, 한 문장 안에서 무엇을 / 어떻게 / 부탁인가를 함께 본다.
// 가. 내 것이라고 밝힌 것은 지운다는 말만 있어도 부탁이다. 가게가 스스로 지운다고 알리는 말끝(삭제합니다, 지워 드려요)과 지우지 말라는 말만 뺀다.
// 나. 누구 것인지 밝히지 않은 개인정보와 연락처는 지우는 말에 부탁하는 말끝이 바로 붙어야 부탁이다. 손님이 보낼 서류에서 가리라는 안내는 뺀다.
// 다. 동의 철회, 수신 거부, 메일과 연락을 그만두라는 말. 가게가 손님께 하는 안내(「싫으시면 수신 거부해 주세요」, 「메일은 밤에 보내지 말아 주세요」)는 뺀다.
// 여기에 들지 않아도 비슷한 말이 있으면 sheetRightsDoubt가 그 문장을 돌려주고, 답장 도구가 승인 카드에 그대로 옮겨 사람이 읽는다.
const PLEASE='\\s*(?:(?:를|을|도)\\s*)?(?:(?:좀|꼭|바로|모두|다|전부|함께|같이)\\s*)?(?:처리\\s*(?:를\\s*)?)?(?:(?:해|하여)\\s*(?:주(?:세요|십시오|시|셨|실|기)|줘|달라)|부탁|바랍니다|바라요|바람|바래요|요청\\s*(?:합|드|해요|이|$)|요망|원(?:합니다|해요)|희망(?:합니다|해요)|하고\\s*싶)';
const WIPE='지워\\s*(?:주(?:세요|십시오|시|셨|실|기)|줘|달라)|지우고\\s*싶|없애\\s*(?:주(?:세요|십시오|시)|줘)';
const THING='(?:(?:개인|회원|가게|매장)?\\s*정보|이름|성함|상호|연락처|이?메일(?:\\s*주소)?|(?:핸드폰|휴대폰|휴대\\s*전화|전화|폰)(?:\\s*번호)?|번호|주소|기록|자료|데이터|글|내용|계정|문의|신청서?|한\\s*장)(?=[\\s,·:：()（）은는을를도과와이가의만]|$)';
const OWN='(?<![가-힣])(?:제|저의|저희|내|우리|본인)\\s*(?:가게|매장|업체)?\\s*'+THING+'|(?:보낸|보내\\s*드린|적은|적어\\s*(?:보낸|드린|낸)|남긴|쓴|드린|신청한)\\s*(?:'+THING+'|(?:거|것|건)(?=[\\s은는을를도만]|$))';
const ownRights=new RegExp('(?:'+OWN+')[^\\n]{0,40}?(?:(?:삭제|파기|폐기)(?!\\s*(?:(?:를|을|은|는)\\s*)?(?:처리\\s*)?(?:합니다|해\\s*(?:드|요|둡|놓)|하(?:며|고\\s*있|겠|지|니|는)|할게|됩|돼|되|한다|했|함(?![가-힣])))|(?:열람|정정|탈퇴|철회)'+PLEASE+'|'+WIPE+')','u');
const DATA='(?:(?:개인|회원)\\s*정보|이?메일(?:\\s*주소)?|연락처|(?:전화|휴대폰|핸드폰)\\s*번호)(?=[\\s,·:：()（）은는을를도과와이가의만]|$)';
const dataRights=new RegExp('(?:'+DATA+'[^\\n]{0,40}?(?:(?:삭제|파기|폐기|열람|정정)'+PLEASE+'|'+WIPE+')|(?:회원|계정)\\s*(?:을\\s*)?탈퇴'+PLEASE+')','u');
const papers=/서류|신분증|등본|사본|파일|시안|첨부|도안|원고/u;
const withdraw=new RegExp('(?:동의|수집|이용|제공)[^\\n]{0,12}?철회\\s*(?:합니다|할게요|하겠습니다|해요|'+PLEASE+')','u');
const optOut=new RegExp('수신(?:을|를)?\\s*(?:거부|중단|중지)(?:(?:를|을)?\\s*(?:합니다|할게요|하겠습니다|해요|입니다)|'+PLEASE+')','u');
const optOutOnly=/^(?:[^:：\n]{1,12}[:：]\s*)?(?:이?메일\s*)?수신\s*거부\s*$/u;
const NOW='(?:(?:이제는?|이젠|더는?|더\\s*이상은?|앞으로는?|다시는|절대|제발|좀|그냥|저(?:에게|한테|희에게|희한테)|제게|안내|발송|수신(?:을|를)?)\\s*){0,3}';
const mailStop=new RegExp('(?:이?메일|소식|뉴스레터)(?:은|는|을|를|도|이|가)?\\s*'+NOW+'(?:그만\\s*(?:보내|받|주)|(?:보내|주)지\\s*(?:마|말)|(?:받고\\s*싶|원하)지\\s*않(?:습|아|네|으니)|원치\\s*않|받지\\s*않(?:겠|을)|안\\s*받(?:고\\s*싶|겠|을))','u');
const contactStop=/(?:앞으로는?|더\s*이상은?|이제는?|다시는|저(?:에게|한테|희에게|희한테)|제게)\s*(?:[^\n]{0,8}\s)?연락(?:은|을|도)?\s*(?:(?:하|주)지\s*(?:마|말)|그만|받고\s*싶지\s*않)/u;
const english=/\b(?:delete|remove|erase)\s+(?:all\s+)?my\s+(?:personal\s+)?(?:data|information|info|name|email|phone|account)\b|\bstop\s+(?:e-?mailing|contacting)\s+me\b|\bstop\s+sending\s+(?:me\s+)?(?:e-?mails?|messages?)\b|\bunsubscribe\b/iu;
// 「광고가 싫으시면 수신 거부해 주세요」는 가게가 손님께 하는 안내다. 우리가 할 일을 조건으로 단 말(「답장 보내시면」, 「다 쓰셨으면」)은 안내가 아니다
const toCustomers=/(?:시면|다면|으면|하면|할\s*때|분은|손님은|고객님은)\s[^\n]*수신[^\n]*(?:주|부탁|바랍)/u;
const ourWork=/(?:답장|답변|회신|초안|대본)[^\n]{0,14}(?:면|뒤|후|다음)|다\s*쓰|만드시|받아\s*보/u;
const asksUs=part=>english.test(part)||ownRights.test(part)||dataRights.test(part)&&!papers.test(part)||withdraw.test(part)||mailStop.test(part)||contactStop.test(part)||optOutOnly.test(part)||
  optOut.test(part)&&!/전화/u.test(part)&&(ourWork.test(part)||!toCustomers.test(part));
// 한 장의 문장들. 화면은 한 칸 안의 줄바꿈을 「 / 」로 바꿔 보내므로, 말이 끝나지 않은 조각은 다음 조각과 이어서도 읽는다. 주소는 주소만 걷고 앞뒤의 말은 남긴다
const sheetSentences=message=>normalize(message).replace(/(?:https?:\/\/|www\.)\S+/giu,' ').replace(/[(（[<]?\s*[\w.%+-]+@[\w-]+(?:\.[\w-]+)+\s*[)）\]>]?/gu,'').split(/[\n.!?。！？]+/u).flatMap(line=>{
  const pieces=line.split(/\s\/\s/u).map(piece=>piece.trim()).filter(Boolean),open=piece=>!/(?:다|요|죠|까|음|함|됨|임|줘)$/u.test(piece);
  return pieces.flatMap((piece,i)=>[piece,...(open(piece)&&pieces[i+1]?[piece+' '+pieces[i+1]]:[]),...(open(piece)&&pieces[i+1]&&open(pieces[i+1])&&pieces[i+2]?[pieces.slice(i,i+3).join(' ')]:[])]);
});
export const sheetRightsRequest=message=>sheetSentences(message).some(asksUs);
// 우리에게 하는 부탁인지 가게의 규정인지 말만으로는 가를 수 없는 문장들. 긴급으로 올리지 않고, 답장 도구가 승인 카드에 옮겨 적어 사람이 읽는다
const own=new RegExp(OWN,'u'),mood='(?:주세요|주시|주십|주심|줘|부탁|바랍|바라|바람|요청|원하|원해|원합|싶|나요|까요|할게요|하겠|마세요|말아)';
const maybe=[
  new RegExp('(?:정보|이?메일|연락처|번호|동의|계정|회원|한\\s*장|글|내용|자료|기록)[^\\n]*(?:삭제|파기|폐기|지워|지우|철회|탈퇴)[^\\n]*'+mood,'u'),
  new RegExp('(?:수신\\s*(?:거부|중단|중지)|구독\\s*(?:해지|취소))[^\\n]*(?:합니다|'+mood+')','u'),
  /(?:이?메일|스팸)[^\n]*(?:그만|보내지\s*(?:마|말)|필요\s*없|사절)/u,
  new RegExp('(?:개인\\s*정보|'+OWN+')[^\\n]*(?:저장|보관|활용|이용|사용|공개|공유)하지\\s*(?:마|말)','u'),
];
const erasing=new RegExp('(?:삭제|파기|폐기|지워|지우)[^\\n]*'+mood,'u');
const houseRule=/전화|(?:매장|가게|카톡|카카오톡|문자|디엠|DM|인스타|네이버)(?:으로|로)\s|시면|분은|손님|고객/u;
export const sheetRightsDoubt=message=>isShopSheet(message)&&!sheetRightsRequest(message)
  ?normalize(message).split(/[\n.!?。！？]+|\s\/\s/u).map(part=>part.trim())
    .filter(part=>ourWork.test(part)&&erasing.test(part)||maybe.some(pattern=>pattern.test(part))&&(own.test(part)||!houseRule.test(part))):[];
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
