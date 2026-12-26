// 물어보기의 「공식 자료에서 찾기」(설계 4절, 6절). 앱이 AI에게 근거로 주는 묶음(ask-sources: 낡은 항목은 빠진다)의 문장에서
// 질문에 닿는 줄을 찾는다. 받아 둔 자료 안에서만 찾고 쓴 글은 어디에도 보내지 않는다(서버 호출이 늘지 않는다).
// 문장은 고쳐 쓰지 않고 그대로 보인다. 다만 「무슨 서류 내요?」에는 서류 이름을 내는 때마다 모아 보인다(paperList).
// 여권번호 같은 번호는 공개 앱의 물어보기와 같은 함수(maskAsk)로 가린 뒤에 찾고 남긴다. 창, DOM, 저장소를 쓰지 않는 순수 함수다.
//
// 2026-12-26에 셈을 새로 지었다. 앞 셈은 「언제, 어디서, 신청」 같은 묻는 말과 곁말을 주제처럼 세어, 비자 신청을 물으면 장학금 접수 줄을,
// 「몇 급이 필요해요」에 「없어도」가 든 아무 줄을 첫 답으로 냈다. 지금은 이렇게 센다.
//  1. 물음을 주제어(무엇을)와 묻는 꼴(asks: 언제, 까지, 얼마, 걸려요, 어디, 어떻게)로 나눈다. 꼴은 맞는 줄을 앞세울 뿐, 꼴만 맞은 줄은 답이 아니다.
//     거꾸로 금액, 시각, 몇 시간을 물었는데 그 값이 없는 줄도 답이 아니다.
//  2. 주제어는 드물수록 무겁다. 신청, 한국, 학생처럼 흔한 말(soft)은 가볍게 세고, 자료에 없는 낱말은 모르는 것을 물었다는 표시로 남겨 억지 답을 막는다.
//     유심, 원룸, 환불처럼 그 말이 빠지면 딴 답이 되는 낱말(vital)은 자료에 그 말이 있을 때만 답한다.
//  3. 줄을 문장으로 나눠 가장 잘 맞는 문장으로 잰다. 낱말이 같은 문장에 모일수록 높고, 제목에만 있으면 낮다.
//  4. 콕 집어 말한 조건(conds: 몇 차, 몇 회, 한 학기인지 한 해인지, 어느 계열, 어느 지역, 어느 학생, 어느 나라 시험, 몇 급)과 줄에 적힌 조건이 맞으면 앞세우고 어긋나면 뒤로 보낸다.
//     몇 차, 몇 회, 어느 입학의 것인지가 어긋난 줄은 아예 뺀다. 물은 값이 자료에 없으면 딴 값을 내지 않는다.
//  5. 어느 과정, 어느 비자(D-2인지 D-4인지 다른 비자인지, 새로 받는지 연장인지)의 이야기인지가 물음과 엇갈리면 깎거나 빼고, 지난 날짜는 뒤로 보낸다. PATH에 없는 대학, 대학원, 입학 학기를 물으면 없다고 먼저 말한다.
//  6. 물음을 묻는 말과 앞에 적은 사정으로 나누고, 사정은 묻는 말에 없는 것만 채운다(asking, readAsk). 「전북대에 떨어졌어요. 원광대 등록금 얼마예요?」는 원광대를 묻는 말이다.
//  7. 서류를 통째로 물으면(「무슨 서류 내요?」) 그 과정이나 그 비자의 서류 목록이 맨 앞이다.
//  8. 비자, 기숙사, 토픽, 장학금처럼 대학 원서가 아닌 일(far)을 물으면 대학의 줄은 그 일을 적은 것만 답이다. 날짜를 물었으면 소식도 그렇다. 「비자 신청 언제까지」에 원서 접수일을 내지 않는다.
//  9. 「유학 가고 싶은데 어떻게 해요?」 같은 첫마디(opening)에는 PATH가 다루는 과정과 이 앱이 하는 일을, 대학 이름을 대고 견주거나 준비만 물으면(versus) 그 과정의 소개를 보인다.
// 물음마다 따로 맞추지 않는다. 틀린 답을 고칠 때는 갈래(사전의 한 칸이나 무게 하나)로 고치고 evidence.test.mjs의 물음 묶음으로 다시 잰다.
import { allAskSources, buildAskSources } from './ask-sources.mjs';
import { maskAsk, MASK_TOKEN } from './ask-shape.mjs';
import { financeRule } from './study-data.mjs';
import { splitProgramName } from './home-feed.mjs';
import { seoulDay } from './settle-shape.mjs';

const tidy = (s) => String(s ?? '').replace(/\s·\s/g, ', ');

/** 곱하는 무게. 1보다 작으면 깎고 크면 앞세운다. */
const W = {
  soft: 0.6, aside: 0.3, before: 0.7, unknown: 2.5, reach: 0.34, // 흔한 말, 딴 문장의 말, 같은 문장에 먼저 적은 사정, 자료에 없는 낱말, 주제어를 적어도 이만큼은 덮어야 답이다
  line: 0.7, title: 0.45, titled: 0.75, label: 1.15, adjacent: 1.15, cover: 0.3, length: 0.2, // 같은 줄의 딴 문장, 제목, 주제를 모두 담은 글의 제목, 「면접:」 같은 이름표, 이어진 두 낱말, 덮은 몫, 긴 문장
  notList: 0.7, noShape: 0.45, noSureShape: 0.3, shapeLine: 0.7, // 묻는 꼴이 없는 문장, 걸리는 날을 물었는데 날수가 없는 문장, 꼴이 딴 문장에 있는 줄
  past: 0.7, ended: 0.95, pastPost: 0.7, closedPost: 0.85, noDate: 0.6, otherEvent: 0.6, otherPart: 0.75, otherLabel: 0.85, // 날짜를 물었을 때: 지난 문장, 「끝났어요」라고 알리는 문장, 다 지난 글, 끝난 접수 글, 그 과정에 날짜가 적힌 줄이 따로 있는데 날짜가 없는 줄, 딴 일의 날짜, 물은 일이 줄의 딴 문장에 있을 때, 「면접:」처럼 딴 일의 이름표가 붙은 문장
  eventLine: 0.85, nameLine: 0.55, headLine: 0.65, originLine: 0.4, repeated: 0.7, order: 0.06, missing: 0.75, key: 0.7, // 날짜를 묻지 않았을 때 소식의 날짜 줄(「…제출 마감: 12-29」), 서류 이름 줄, 글 제목 줄, 출처 줄, 되풀이 문장, 글의 뒤 줄, 같은 글의 딴 줄보다 주제어를 덜 담은 줄, 가장 드문 주제어(rare 이하)가 빠진 줄
  focus: 2, offShared: 0.7, offVisa: 0.55, chosen: 1.4, otherProgram: 0.4, grad: 0.85, otherLevel: 0.5, // 이름을 댄 과정(딴 과정의 줄은 아예 뺀다), 과정과 상관없는 글, 비자라는 말 없이 날짜를 물었을 때 비자 서류의 기한, 고른 과정, 고르지 않은 과정, 단계(어학당, 학부)가 다른 과정
  news: 0.8, help: 0.5, rule: 0.5, moneyRule: 1.2, myRule: 1.8, myVisaRule: 1.3, otherAreaRule: 0.8, noRegion: 0.8, noVisa: 0.95, // 소식, 도움말, 잔고 규칙(주제가 아닐 때, 과정을 안 골랐을 때, 고른 과정의 것, 같은 비자의 것, 딴 지역 것, 지역을 말하지 않았을 때 PATH 대학이 없는 지역 것, 비자를 말하지 않았을 때 D-4의 것)
  listed: 1.25, doc: 0.8, notPaper: 0.5, rare: 20, notVisa: 0.4, otherVisa: 0.6, otherScope: 0.65, noName: 0.5, blank: 0.6, // 서류 이름을 모은 줄, 이름을 대지 않은 서류, 서류 물음이 아닐 때의 서류(이만큼 드문 낱말로 그 비자 서류를 댔으면 깎지 않는다), 비자를 물었을 때 대학에 내는 서류, 딴 비자, 묻지 않은 갈래(GKS, F 계열), 콕 집은 이름이 없는 줄, 고르지 않은 과정의 「알 수 없어요」
  cond: 1.35, offCond: 0.3, noCond: 0.8, // 콕 집은 조건이 줄에 맞을 때, 어긋날 때, 줄에 안 적혔을 때
  theme: 0.8, docTheme: 0.3, floor: 0.4, ratio: 0.45, ownRatio: 0.3 // 글의 주제가 물음의 주제일 때, 서류에서 같을 때, 첫 답이 넘어야 할 점수, 첫 답에 견준 나머지 답의 문턱, 고른 과정의 줄에 남겨 주는 문턱
};
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
// 한국 대학 이름. PATH에 없는 대학을 물었는지 알아보는 데만 쓴다(PATH에 있는 대학은 빼고 본다)
const UNI_KO = '서울|서울예|서울예술|한국예술종합|서울시립|시립|서울과학기술|서울과기|서울교육|서울교|서울여자|서울여|남서울|고려|연세|성균관|한양|경희|중앙|이화여자|이화여|서강|건국|동국|홍익|국민|숭실|세종|단국|가천|가톨릭|광운|명지|상명|삼육|서경|한성|성신여자|성신여|덕성여자|덕성여|동덕여자|동덕여|숙명여자|숙명여|한국외국어|한국외|부산외국어|부산외|인하|아주|인천|경기|안양|평택|한경|강남|용인|수원|성결|협성|신한|한신|대진|차의과학|을지|강원|강릉원주|한림|상지|한라|경동|충남|충북|공주|한밭|대전|한남|배재|목원|우송|건양|중부|청주|서원|극동|유원|중원|호서|순천향|선문|백석|나사렛|한서|한국교통|교통|한국교원|교원|부산|부경|동아|동의|동서|신라|고신|동명|경성|한국해양|해양|경남|경상국립|창원|인제|가야|영산|울산|경북|대구|대구가톨릭|대구한의|계명|영남|안동|금오공과|금오공|동양|위덕|경일|경운|김천|경주|전남|광주|광주여자|광주여|조선|호남|남부|동신|초당|세한|순천|목포|여수|군산|우석|호원|예원예술|한일장신|예수|군장|제주|한국체육|한체|한국항공|항공|한국공학|한국기술교육|유한|부천|안산|영진전문';
const UNI_EN = 'seoul|korea|yonsei|hanyang|sogang|ewha|konkuk|sungkyunkwan|inha|ajou|dongguk|hongik|kookmin|kyungpook|gyeongbuk|chonnam|jeonnam|chungnam|chungbuk|sunmoon|woosuk|woosong|keimyung|yeungnam|busan|pusan|pukyong|kyung ?hee|chung-?ang|hankuk|sejong|soongsil|gachon|kangwon|gangwon|jeju|incheon|ulsan|daegu|daejeon|gwangju|dong-?a|dankook|hallym|sookmyung|sangmyung|myongji|kwangwoon|sahmyook|catholic|changwon|chosun|honam|hannam|pai ?chai|kunsan|gunsan|mokpo|howon|gyeongsang|hansung|seokyeong|sungshin|duksung|dongduk|sunchon|soonchunhyang|kyonggi|suwon|yongin|andong|kongju|hanbat|hanshin|hoseo|baekseok';

// 말마다 다른 것. 자료 문장은 바꾸지 않고 물음을 읽는 데만 쓴다.
//  stop, verb: 주제가 아닌 곁말과 움직씨 / soft: 흔한 말 / syn: 묻는 말과 자료의 말을 잇는 짝 / early, phrase: 찾기 전에 다듬는 말(early는 대학 이름을 읽기 전에)
//  failed, since, did: 앞에 적은 사정에서 떨어졌다는 말, 이미 온 때, 이미 한 연장(그 대학, 차수, 때는 묻는 말이 아니다) / wasGrade: 지난 급수
//  branch, fresh, degree: 어느 과정인지를 말하는 낱말(학부, 어학당, 신입생). 대학 이름과 함께 적으면 주제로 세지 않는다
//  asks: 묻는 꼴(ask)과 그 답이 되는 문장(is), 날짜 물음(day), 금액 물음(coin), 어디로 가는지 묻는 꼴(aim), 먼저 적은 사정에서도 읽는 꼴(all), 없으면 많이 깎는 꼴(sure), 그 줄에 없으면 답이 아닌 것(must)과 낱말(vital) / act, event, exam: 날짜가 붙는 일
//  far, own: 대학 원서가 아닌 일과 대학의 일 / opening, opener: 첫마디라고 알려 주는 말과 첫마디에 쓰이는 낱말 / versus: 대학을 견주거나 고를 때 쓰는 낱말 / way: 하는 법만 묻는 꼴(주제가 없으면 답하지 않는다)
//  make: 만들거나 받는 법을 묻는 말 / copy, copied: 사본 줄과 등록증, 여권 사본(만드는 법의 답이 아니다) / fraud, scam: 사기인지 묻는 말과 조심 글에 붙여 둘 말 / scholar: 장학금 물음 / forVisa: 비자에 내는 서류 물음 / whole: 서류를 통째로 묻는 말
//  uni: 대학 이름(notUni, anyUni는 이름이 아닌 말) / place: PATH 대학이 없는 지역의 대학 / missing, track: PATH에 없는 단계와 전형 / scope: 묻지 않았으면 뒤로 보낼 갈래 / entity: 콕 집은 이름 / papers, docs: 서류 물음 / which: 무엇인지 묻는 말 / intake: 원서 접수 기간 줄 / paperDue: 서류 마감 줄 / contact, reach: 연락처 물음과 문의처 줄 / mail, sendTo: 보낼 주소 물음과 보낼 곳 줄 / blank: 값을 모른다는 문장
// 학생이 흔히 쓰는 말을 자료의 말로 맞추는 표는 둘이다. ANY는 어느 물음에나 쓴다(정부 장학금, 비자 받는 법, 일하기, 대학 고르기).
// APPLY는 대학 지원의 말이다. 「지원 언제까지 해요?」의 지원은 원서 접수이고 「합격 통보」는 합격 발표다. 「비자 신청」, 「기숙사 합격」, 「토픽 결과」처럼 딴 일(OTHER)을 말한 마디에는 쓰지 않고,
// 「결과 언제 나와요?」처럼 무엇의 것인지 안 적은 마디는 앞 마디의 일을 따른다. OWN은 대학의 일이라고 알려 주는 말이다. 내는방법, 학교위치, how-to-apply 같은 붙인 말은 syn에 짝이 있다
const unless = (re, change) => [/^[^]+$/, (s) => (re.test(s) ? s : change(s))];
// 뒤 문장이 딴 일을 물으면(「GKS 떨어졌어요. 전주대 장학금 얼마예요?」) 그 말이 든 문장만 바꾼다
const within = (other, change) => (s) => { const own = other.test(s) ? s.match(/^[^.?!]*/)[0] : s; return change(own) + s.slice(own.length); };
// 딴 일의 첫 묶음(일자리, GKS)은 「지원」이라는 말도 함께 쓴다. 나머지는 「비자가 없는데 지원 언제까지 해요?」의 지원이 대학의 일이다(mine)
const OTHER_KO = /(GKS|정부\s*초청|알바|아르바이트|시간제|취업|취직|구직|일자리|회사|인턴|교환\s*학생|봉사)|비자|사증|KVAC|체류|허가|연장|외국인\s*등록|등록증|(?:토픽|TOPIK|시험)(?!\s*(?:시험)?\s*(?:을|를|이|가|은|는|도)?\s*(?:[1-6일이삼사오육]\s*급|급수|점수|성적|없|있|안\s|못\s))|장학|기숙사|생활관|보험|통장|계좌|예약|여권|지원금|수강|휴학|복학|자퇴|전과|환불|유심|휴대폰|핸드폰/i;
const OWN_KO = /원서|입학|모집|편입|대학|학부(?!모)|어학당|[가-힣]대(?=$|[^가-힣]|는|은|가|이|에|도|의|를|을|랑|로|학교)|등록금|학비|수업료|전형/;
const OTHER_EN = /\b(?:(gks|jobs?|part-time|internships?|exchange|volunteer\w*|(?<!\b(?:does|do|it|process|applications?|that|this) )work(?:ing)?)|visas?|d-?\d+|kvac|dorm\w*|housing|scholarships?|topik(?! ?(?:level |grade )?\d)|permits?|permission|cards?|arc|insurance|passports?|hikorea|exten(?:d|sion)\w*|bank|accounts?|exams?|tests?|transfer\w*|(?:appl(?:y|ying|ied)|applications?)(?: (?:is|are))?(?: due)? for (?:an? |the |my |your |our |his |her |their )?(?!undergrad|bachelor|universit|college|school|program|course|class|degree|admission|enrol|intake|entry|semester|term|year|spring|summer|fall|autumn|winter|march|june|september|december|next|this|20\d\d|first|second|third|round|language|korean?|jbnu|jeonbuk|jeonju|wonkwang|wku|jj|it\b|both|two|three|more|another|other|any|all|one|many|several|different|multiple|private|national|public|foreign|international|freshm|new|stud|institute|major|master|ph|graduate|online|free|son|daughter|child|kid|brother|sister|friend|a\b)[a-z]+)\b/i;
const OWN_EN = /\b(?:universit\w*|colleges?|schools?|undergrad\w*|admissions?|enrol\w*|jbnu|jeonbuk|jeonju|wonkwang|wku|jj|language (?:course|program|cent)\w*|korean (?:course|class|program)\w*|tuition|semester|intake|freshm\w+)\b/i;
const onUni = (other, own, mine, rules, rest) => [/^[^]+$/, (text) => {
  const runs = [];
  let by = 0; // 0 대학 지원, 1 딴 일, 2 「지원」이라는 말도 쓰는 딴 일
  for (const s of text.split(/(?<=[?？!\n]|\.(?!\d)|[가-힣]데,?\s|,\s)/)) {
    const m = s.match(other);
    by = m ? (m[1] ? 2 : 1) : own.test(s) || (by === 1 && mine.test(s)) ? 0 : by;
    if (runs.length && !runs.at(-1)[0] === !by) runs.at(-1)[1] += s; else runs.push([by, s]);
  }
  return runs.map(([away, s]) => (away ? rest : rules).reduce((x, [re, to]) => x.replace(re, to), s)).join('');
}];
const ANY_KO = [
  // 흔한 맞춤법: 「신청햇어요」, 「어떡해 준비해요」
  [/(?<!무)[햇냇봣왓갓잇엇앗겟됫렷쳣졋](?=어|습|는|나|던|다)/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1)], [/됬/g, '됐'], [/언재/g, '언제'], [/[몆몃]/g, '몇'], [/몇\s?칠|몇일/g, '며칠'], [/(이내|안에?|된|뗀|받은|발급한)\s*[꺼거](?=이?[여어]야)이?[여어]야/g, '$1 것이어야'], [/어떡해|어떻해|어떻케|어떠케|어떻개|어떡게/g, '어떻게'], [/어(떡|떻)하/g, '어떻게 하'], [/(?<![가-힣])머(?=\s|예요|에요|가\s|를\s|해|내)/g, '뭐'],
  // 「아직 안 늦었나요?」, 「며칠 남았어요?」, 「기간 지났나요?」는 언제까지인지 묻는 말이다
  unless(/비자[^.?!]*(결과|심사|발급|기간)|체류|유효|만료|여권|보험|(수업|학교|시험|면접|비행기)(에|시간에)?\s*늦|야\s*안\s*늦/, (s) => s
    .replace(/((하|내)기(에|엔)?(는)?|해도|내도|넣어도|하면|내면)?\s*((이미|벌써|너무|아직|혹시|좀|많이)\s*)*(안\s*늦(었|은|나|겠|어)|늦지(는|도)?\s*않|늦었|늦은\s*(거|건|것|편)|늦나요|늦은가요)(?!는데|지만|으면|다면|고|으니|어서|어도)[가-힣]*(\s*(거|건|것)[가-힣]*)?/g, ' 언제까지예요 ')
    .replace(/(며칠|얼마나?|몇\s*(주|달|개월))\s*((이나|정도|더)\s*)*남[가-힣]*/g, ' 언제까지예요 ')
    .replace(/(날짜|기간|기한|마감일?)(이|가|은|는|을|를)?\s*((이미|벌써|혹시|아직)\s*)*(안\s*)?(지났|끝났|놓쳤)(?!는데|지만|으면|다면|고|으니|어서|어도)[가-힣]*/g, ' 언제까지예요 ')),
  [/(어디(에다?|로|다)?|누구(에게|한테))\s*(물어|문의|연락|전화)[가-힣]*(\s*(봐|보|해|하|돼|되)[가-힣]*)?/g, '문의처 알려 주세요'],
  [/한국어\s*능력\s*시험(\s*\(?\s*(TOPIK|토픽)\s*\)?)?/gi, '토픽'],
  // 「기숙사 신청했는데 결과 언제 나와요?」는 기숙사의 결과를 묻는 말이다. 앞말에 적은 일을 묻는 말로 잇는다
  [/((?:비자|체류기간|체류)\s*연장|비자|사증|외국인\s*등록증?|GKS|(?:정부\s*초청\s*)?장학금|기숙사|생활관|토픽|TOPIK|한국어능력시험|[가-힣]*보험|통장|여권|유심|휴학|환불|알바|아르바이트|인턴|취업|교환\s*학생|편입|대학원)(?:을|를|은|는|에)?\s*(?:[^.?!]{0,14}\s)?(?:신청|접수|지원|시험|응시|면접)?(?:을|를|은|는)?\s*(?:했|냈|넣었|봤|쳤|해\s*놨|해\s*뒀)(?:는데|어요|습니다|고|음)(?:요)?[,.!]*\s*(?=(?:그럼\s*|그런데\s*|혹시\s*|근데\s*)?(?:결과|발표|합격|승인|허가|배정|선발|(?:언제|며칠|얼마나)[^.?!]{0,8}(?:나와|나오|걸려|걸리|받)))/gi, '$1 '],
  [/(한국\s*)?(국비|국가)\s*(장학|유학)(금|생)?|(한국\s*)?정부\s*장학(금|생)?/g, ' 정부 초청 장학금 '],
  [/[^.?!]*(GKS|정부\s*초청)[^]*/gi, within(/떨어|탈락|못\s*붙|[가-힣]대(학교)?(?!학?원)|어학당|기숙사|비자/, (s) => (/언제|기간|마감|몇\s*월|며칠|일정|날짜/.test(s) ? s.replace(/(신청|지원|모집)(을|를|은|는|이|가)?(?!서|자|금|대상|조건|자격)/g, ' 접수 ') : s).replace(/(혜택|(뭐|뭘|무엇을?)\s*(주|줘|받)|돈[^.?!]{0,8}얼마|얼마[^.?!]{0,8}(주|줘|받))[가-힣]*|(?<=(GKS|장학(금|생)))(이|가|은|는)?\s*(뭐|무엇|뭔|무슨\s*장학금)([예에]요|이에요|인가요?|가요?|죠|지|야)/g, ' 생활비 얼마 받아요').replace(/어떻게\s*(받|신청|지원|해|하)[가-힣]*|(신청|지원)\s*(어떻게|방법)[가-힣\s]*/g, '지원 조건').replace(/^(?![^]*(항공|비행기|생활비|등록금|보험|용돈))[^]*$/, (x) => x.replace(/(누가|외국인도|몽골\s*(사람|학생)도|저도|나도)?\s*(받을|지원할|신청할)\s*수\s*있[가-힣]*/g, ' 지원 조건')))],
  unless(/연장|변경|바꾸|바꿔|갱신|거절|떨어|취업|구직|졸업|D-?10|[EFH]-?\d|관광|가족|초청|결혼/i, (s) => s.replace(/(유학|학생|어학연수|연수|한국)?\s*(D-?[24](?:-\d)?)?\s*비자(는|를|을|가)?\s*((신청|발급|받는|준비)(은|는|을)?\s*)?(어떻게(?!\s*(확인|조회|알|됐|되었|나오))|방법|절차|순서)\s*(신청|받|해|하|발급|내|준비|돼|되)?[가-힣\s]*/gi, (m, a, code) => (code ? ` ${code} 비자 신청 서류 뭐 내요` : /어학|연수/.test(a || '') ? ' D-4 비자 신청 서류 뭐 내요' : ' 비자 어디서 신청해요'))),
  [/비자(를|을)?\s*(신청|발급|준비|받)[가-힣]*\s*(때|데|려면)(는|에)?\s*(뭐|뭘|무엇|무얼)[^.?!]*/g, '비자 신청할 때 무슨 서류 내요'],
  [/(식당|편의점|카페|커피숍|빵집|마트|가게|호텔)(에서|에)?\s*((알바|아르바이트)(를|을)?|일)(?=\s*(을|를|하|해|할|돼|되|가능|구))/g, '아르바이트 '],
  unless(/장학|기숙사|생활관|학비|등록금|수업료/, (s) => s.replace(/(?<![가-힣])((제일|가장|더)\s*)?(싼|저렴한|좋은|유명한|쉬운)\s*(대학교?|학교|어학당)[^.?!]*|학교\s*추천[가-힣\s]*|(어느|어떤)\s*(대학교?|학교)(가|이)\s*((제일|가장|더)\s*)?(좋|싸|쉬|저렴|유명)[가-힣]*/g, (m) => (/어학당/.test(m) ? '어학당 추천해 주세요' : '대학 추천해 주세요'))),
  // 「어디가 더 싸요?」, 「비싸요?」는 얼마인지 묻는 말이다
  unless(/원룸|자취|보증금|월세|전세|(?<![가-힣])(방|집)(을|를|이|도|은)?\s|짐/, (s) => s.replace(/(?<![가-힣])((더|제일|가장|훨씬|좀|덜|많이|너무)\s*)*(비싸|비싼|싼|저렴|싸(?=요|나|지|죠|게|고|냐|\s|[?？]|$))[가-힣]*(\s*(데|곳|거|것|쪽|편)(?![가-힣]{3})[가-힣]*)?/g, ' 얼마예요 ')),
  [/장학금(을|를)?\s*(제일|가장)?\s*많이\s*(주|줘)[가-힣]*\s*(대학교?|학교)[^.?!]*/g, '장학금 얼마예요'],
  [/(마감|접수)(이|가|은|는)?\s*(아직\s*)?안\s*(끝난|끝났|지난|된|닫힌)\s*(대학교?|학교|과정|어학당)?[^.?!]*/g, '접수 언제까지예요'],
  unless(/알바|아르바이트|시간제|얼마나|최대|몇|기간/, (s) => s.replace(/졸업(하고\s*(나서)?|하면|한\s*(뒤|후|다음)(에)?|\s*(뒤|후)(에)?)?(?=[^.?!]{0,14}(취업|취직|일하|일할|일을|일자리|회사))|취업\s*비자(?=\s*(조건|자격|뭐|어떻|받|알려|$))/g, '졸업 뒤 구직 일자리 ')),
  [/(원서\s*)?(접수|모집)(이|은|는|가|도)?\s*(벌써\s*|이미\s*|다\s*|아직\s*|안\s*)*(끝났|끝난|마감\s*(됐|되었|된|했)|닫혔|닫힌|지났)[가-힣]*/g, '접수 언제까지예요'],
  [/(토픽|TOPIK)(?![^]*(장학|깎|할인|면제|\d\s*급))[^.?!]{0,12}?((?<![가-힣])|(?<=[때면시]))(돈|비용|시험비|접수비|응시비|가격|수수료|요금)(을|은|이|는|가)?/gi, '토픽 응시료 '],
  [/시간\s*제한(?=[^가-힣]*$|[^.?!]{0,6}(있|뭐|얼마|몇|어떻|알려))/g, '몇 시간까지'], [/(기숙사|생활관)\s*(돈|비용|비(?=\s|$|는|가|를)|요금)/g, '기숙사비'],
  [/보험\s*돈/g, '보험료'],
  [/(등록금|학비|수업료|장학금|기숙사비)\s*(액수|총액)/g, '$1 얼마예요'],
  [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*(나눠|나누어|분할|할부)[가-힣]*(\s*(내|납부)[가-힣]*)?/g, '등록금 분할납부'],
  [/장학금\s*(종류|목록)/g, '장학금'],
  [/(학비|등록금|수업료)(를|을|이|가)?\s*(할인|감면|깎|면제)[가-힣]*/g, '장학금 '],
  [/어디(서|에서|에)\s*(살|지내|머물|자야|자요)[가-힣]*/g, '기숙사 있어요'],
  [/입학식/g, '개강'],
  [/학교(는|를|에)?\s*언제(부터)?\s*(가|다니|다녀|시작)[가-힣]*|언제부터\s*학교(를|에)?\s*(가|다니|다녀)[가-힣]*/g, '수업 언제 시작해요'],
  [/인터뷰/g, '면접'],
  [/한국어\s*(능력|실력)(이|은|도|가)?\s*(부족|낮|모자|없|안\s*좋)[가-힣]*/g, '한국어 못해도'],
  [/한국어\s*능력(?!\s*(시험|증명))(\s*(조건|자격|수준|기준))?|(필요한|최소|요구하는)\s*(한국어|토픽|TOPIK)\s*(급수|등급|점수|성적)/g, '토픽 몇 급 필요해요'],
  [/(입학|모집)\s*(조건|자격|요건)|지원\s*(조건|요건)/g, '지원 자격'],
  [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*(내는|납부하는)\s*(날짜?|때|시기|기간|기한)(?=\s*(은|는|이|가)?\s*(언제|알려|[?？.]|$))/g, '등록금 언제 내요 '],
  [/(토픽|TOPIK)(\s*시험)?(을|를)?\s*지원(?=[^.?!]{0,10}(언제|기간|마감|날짜|일정|까지|어떻게|방법))/gi, '$1 접수'],
  [/(등록금|학비|수업료|수강료)(을|를|은|는)?\s*납부(?=\s*(일|기간|기한|마감|날짜|언제|시작|시기))일?/g, '등록금 언제 내요 ']
];
const APPLY_KO = [
  [/지원(을)?\s*(하고(\s*(나서|나면))?|한\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,24}(면접|발표|등록금|결과))|합격\s*(하고(\s*(나서|나면))?|하면|되면|한\s*(뒤|후|다음))(에는|에|로|부터)?(?=[^.?!]{0,10}(등록금|학비|수업료|((?<![가-힣])|(?<=[면고뒤후]))돈))/g, ' '],
  [/합격\s*(통보|통지(?!서)|소식|연락)(이|가|은|는|을|를)?(\s*언제)?\s*(와요|오나요|올까요|받아요|받나요|받을)[가-힣\s]*/g, '합격 발표 언제예요'],
  [/(?:(?<!신)입학\s*)?(?:원서|지원|접수|신청)(?:를|을|서)?\s*(?:접수|신청|지원|제출|쓰|쓸|내|낼|넣|넣을)?\s*(?:하는|하|할|는)?\s*(?:때|데|려면|면)(?:는|에|에는)?\s*(?:돈|비용)[^.?!]*/g, '전형료 얼마예요'],
  [/^[^]+$/, (s) => s.replace(/(원서|지원서?|접수|입학\s*신청)(을|를|은|는|이|도)?\s*(접수|신청|제출)?(을|를|은|는|이|도)?\s*(어떻게(?!\s*(돼|되|됐|생))|방법|온라인|인터넷|우편|직접\s*(가|내)|방문|어디(에다?|서|로|다)?(?=\s*(내|넣|접수|신청|제출|해|하|지원)))[가-힣]*|(어떻게|어디(에다?|서|로)?|온라인(으로)?|인터넷(으로)?|우편으로)\s*(원서|지원|접수|입학\s*신청)[가-힣]*|서류(를|을|는)?\s*(어떻게|온라인으로|인터넷으로|이메일로|메일로|우편으로|스캔해서)\s*(보내|내|제출|접수|부치)[가-힣]*/g, ' 내는방법 어떻게 ')],
  unless(new RegExp(`서류|발표|결과|면접|인터뷰|등록금|학비|돈|전형료|개강|입학(해|하|할)|필요|무슨|무엇|뭘|뭐\\s*(내|필요|있|준비)|방법`, 'i'), (s) => (/언제|몇\s*월|며칠|몇일|기간|마감|일정|날짜|늦|(지금|아직)[^.?!데]{0,20}지원/.test(s) ? s.replace(/지원(서|원서)?(을|를|은|는|이)?(?!\s*(했|한\s|한지|해서|할\s*때|하는\s*데|자격|조건|요건|대상|동기|센터|사업|비))/g, ' 원서 접수 ') : s)),
  [/(?<=(?:^|대|대학교?|학부|신입학|어학당|과정|센터|학교|학과|입학|유학|연수|학기)(?:에|의)?\s*)신청(을|를|은|는|이)?(?=[^]{0,12}(언제|몇\s*월|며칠|기간|마감|일정|날짜))/g, ' 원서 접수 '],
  [/^(?=[^]*(언제|몇\s*월|까지|기간|마감))[^]+$/, (s) => s.replace(/원서(를|을)?\s*(써|쓰|작성)[가-힣]*/g, '원서 접수 해요')],
  [/합격\s*(여부|통보|통지(?!서)|소식|결과|자\s*발표일?)|입학\s*결과/g, '합격 발표'],
  [/언제\s*(합격|붙었)(했는지|는지|을|를)?\s*(알|확인)[가-힣]*(\s*수\s*있[가-힣]*)?|(합격|붙었)(했는지|는지|을|를)?\s*언제\s*(알|확인)[가-힣]*(\s*수\s*있[가-힣]*)?/g, '합격 발표 언제'],
  unless(/비자|KVAC|토픽|TOPIK|GKS|시험|성적|심사|건강|신체|검사|신청|허가|상담|연습|합격/i, (s) => s.replace(/(?<=(^|[.?!]|대|대학교|학부|신입학|어학당|센터|과정|최종|입학|면접|하고|나서|뒤에?|후에?|차)\s*)(결과(\s*발표)?|발표)/g, '합격 발표')),
  [/합격\s*(했는지\s*)?(여부\s*)?(를|을)?\s*(?=((어디|어떻)[^.?!]{0,6})?(확인|조회))/g, '합격 발표 '],
  [/(학교|대학교?|어학당)(를|을)?\s*다니(는\s*데|려면)\s*(돈이?|비용이?)?\s*얼마[가-힣]*\s*(들|필요|있)[가-힣]*/g, '등록금 얼마예요'],
  unless(new RegExp(`계좌|잔고|은행|시험|번역|공증|아포스티유|인증|비행기|유학원|원서|지원|접수|전형|서류|생활|교재|책|한\\s*달|벌`, 'i'), (s) => s.replace(/(?<![가-힣])돈(을|은|이)?\s*얼마(나|를)?\s*(내|들)[가-힣]*/g, '등록금 얼마예요').replace(/(?<![가-힣])돈(을|은)?\s*언제(까지|부터)?\s*(내|납부|보내|입금)[가-힣]*/g, '등록금 언제까지 내요')),
  [/(?<![가-힣])등록\s*(기간|마감일?|기한|날짜)/g, '등록금 언제 내요 '],
  [/(지원|입학|접수|신청|원서(를)?\s*(접수|넣|낼|쓸))\s*(할|하는|을)?\s*(때|데)\s*(뭐|뭘|무엇|무얼)(가|를|을|이)?\s*(내|필요|있어야|준비|제출|챙)[가-힣]*|(지원|입학|접수)\s*(하려면|할려면|하려고)\s*(뭐|뭘|무엇|무얼)(가|를|을|이)?\s*(내|필요|있어야|준비|제출|챙)[가-힣]*/g, '무슨 서류 내요'],
  [/서류\s*도착\s*(날짜|일|기한|마감)/g, '서류 언제까지 내요'],
  [/^\s*(학교|대학교?|캠퍼스)?(는|가|이|은)?\s*(어디에?\s*(있어요?|있나요?|있죠|있지|[예에]요|인가요?|이에요|이야|야)|위치[가-힣]*|어느\s*(도시|지역|동네)[가-힣]*)[^가-힣]*$/, '이 대학 학교위치'],
  [/((?:[가-힣]{2,4}대(?:학교)?|어학당|센터)(?:\s*(?:학부|신입학|한국어학당|어학당|캠퍼스))*)(?:는|가|이|은)?\s*(?:학교\s*|캠퍼스\s*)?(?:어디에?\s*(?:있어요?|있나요?|있죠|있지|[예에]요|인가요?|이에요|이야|야)(?![가-힣])|위치[가-힣]*|어느\s*(?:도시|지역|동네)[가-힣]*)/g, '$1 학교위치'],
  [/^[^]+$/, (s) => s.replace(/^\s*(학교\s*|대학교?\s*)?(?=(전화\s*번호|연락처|문의처|이메일(\s*주소)?)(가|는|이|를|은|좀)?\s*(뭐|알려|어떻게|어디|좀|[?？.]|$))/, '이 대학 ')],
  unless(/\d\s*(년|월)|전기|후기|봄|여름|가을|겨울|내년|올해|다음/, (s) => s.replace(/(?<![가-힣])입학\s+원서\s*접수/g, '원서 접수'))
];
const ANY_EN = [
  ...Object.entries({ university: 'univer[cs]?i?ty|univer[ie]?s[ie]?ty|unversity', scholarship: 'schol[aeo]r?ship|scolarship|scholl?arship', dormitory: 'dorm[aei]t[aeo]?ry|domitory', tuition: 'tution|tuiton|tuision|tutition', document: 'doc[aeu]m[ae]nt|dokument', deadline: 'dead ?lin|dead line|dedline', application: 'aplication|applicaton|applycation', apply: 'aply|aplly', certificate: 'certificat|sertificate', registration: 'registeration|registretion', interview: 'interveiw|intervew', language: 'langauge|languge|lenguage' }).map(([to, re]) => [new RegExp(`\\b(?!${to}s?\\b)(?:${re})(?=s?\\b)`, 'gi'), (m) => (/^[A-Z]/.test(m) ? to[0].toUpperCase() + to.slice(1) : to)]),
  // TOPIK에 apply한다는 말은 접수(register)를 가리킨다
  [/\b(apply(?:ing)?|applications?(?: (?:period|deadline|dates?))?)(?: now| online| in time)? (?:for|to) (?=(?:(?:the|a|an|next|coming|\d+\w*|mongolian?|korean?|pbt|ibt) )*topik\b(?! ?(?:level |grade )?\d))/gi, (m, w) => (/^appl(y|ying)$/i.test(w) ? 'register for ' : `${w.replace(/applications?/i, 'registration')} for `)],
  [/\btopik( test| exam| pbt| ibt)? (?:applications?|apply(?:ing)?)\b(?! (?:fee|form|cost|number))/gi, 'topik registration'],
  [/\b(?:is|are) ((?:the |next )*topik)(?: test| exam)? registrations? (?:(?:still|already|now|currently) )*(?:open|closed|over|finished|available|started)\b/gi, 'when is $1 registration period'],
  [/\b(?:(?:am i|are we|is it) )?(?:(?:already|too|still|a bit) )*late to apply for (?=(?:(?:an?|the|my|next|this|d-\d(?:-\d)?|student|study|korean?|part-time) )*(?:gks|visas?|arc|residence card|dorm\w*|housing|scholarships?|permits?|permission|jobs?|insurance)\b)/gi, 'what is the deadline to apply for '],
  [/\bhow (many|much) (more )?(days?|weeks?|months?|time) ((are |is )?(there )?(left|remain(s|ing)?)|do (i|we) (still )?have( left)?)\b( (for|until|till|before)\b)?/gi, 'what is the deadline for'],
  [/\b((am i|are we|is it|it is|it's|is that) ((already|too|still|a bit) )*|(already |too ))late\b(?! ((to|for) (an? |the )?(apply|applying|applications?|admissions?)\b|fee|payment|june|july))( (to|for)\b)?|\b(did|have) (i|we) (already )?miss(ed)?\b( the| my)?/gi, 'what is the deadline for'],
  [/\b(?:i|we)(?:['’]ve| have)? (?:just |already |also )?(?:applied|registered|signed up) for ([^.,?!\n]{2,40}?)(?: (?:last|yesterday|today|recently|two|a|three|few|\d+)\b[^.,?!\n]{0,16})?[.,!]*\s+(?:and |but |so |now )?((?:when|how long)\b[^.?!\n]*)/gi, '$2 for $1'],
  [/\b(?:can|could|may) (?:i|we) still (apply|register|sign up) for\b/gi, 'what is the deadline to $1 for'],
  [/\b(working |work )?hours? limits?\b|\blimits? (on|for|of) (working |work )?hours?\b/gi, 'how many hours work'],
  [/\b((south )?korean? )?(government|national|state)[- ](sponsored |funded )?scholarships?( program(me)?)?\b|\bglobal korea scholarships?( program(me)?)?\b/gi, 'gks'],
  [/[^.?!]*\bgks\b[^]*/gi, within(/\b(reject\w*|fail\w*|denied|refused|did ?n.?t (get|pass|make)|not (accepted|selected)|jbnu|jeonbuk|jeonju|wonkwang|dorm\w*|visa)\b/i, (s) => s.replace(/\b(requirements?|eligib\w+|criteria|qualif\w+|conditions?)\b|\bwho can (apply|get)\b|\bhow (do|can|should|to)( (i|we|you))? (apply|get|win|receive)\b/gi, 'age limit requirement').replace(/\b(final )?results?\b/gi, 'final results date').replace(/\b(what (does|do|is|will)|how much (does|do|is|will))\b(?=[^.?!]{0,24}\b(cover|pay|give|include|provide|gks\s*(scholarship\s*)?(\?|$)))|\bbenefits?\b/gi, 'stipend tuition airfare').replace(/\b(?:is|are)\b([^.?!]{0,20})\bstill open\b/gi, (m, name) => `${name.trim()} application deadline`))],
  [/\bwhat (should|do|must|to) (i |we |you )?(do |need to do |have to do )?(first )?(when|after|once|as soon as|upon) (i |we |you )?(arriv\w+|land\w*|get(ting)? (to|in)|com(e|ing) to|enter\w*)( (in|to))?( (south )?korea)?\b/gi, 'how do i get a residence card'],
  [/\bhow (do|can|should|to)( (i|we|you))? (apply for|get|obtain) (a |an |the |my )?((korean?|student|study) )?((d-?[24](-\d)?) )?((korean?|student|study) )?visa\b(?! (exten|renew))/gi, (m, a, b, c, d, e, f, g, h, code) => (code ? `what documents for ${code} visa` : 'where do i apply for visa')],
  [/\b(get|buy|need|have) (a |an |my )?((korean|new|local|prepaid) )?(phone( number| plan)?|sim( card)?|mobile( phone)?)\b(?! (of|for|at)\b)/gi, 'sim-card'],
  [/\b(at|in) (a |an |the )?((convenience|grocery|clothing) store|store|restaurant|cafe|coffee shop|shop|supermarket|hotel|bakery)s?\b(?<=\b(work\w*|job)\b[^]*)/gi, ' '],
  [/\bwhen (can|may|could) (i|we|he|she|students?|my \w+) (start )?(working|work|doing|have|get)( (a )?(part-time( (job|work))?|job))?\b(?<=\b(work\w*|job|part-time)\b)/gi, 'when can $2 part-time'],
  unless(/\b(how (many|long|much)|hours?|when|graduat\w*|after|d-?10|e-?7)\b/i, (s) => s.replace(/\b(can|may|could|am i allowed to|is it (ok|okay|possible|legal) to) ((i|we|students?|international students?) )?(also )?(legally )?(work|have a (part-time )?job|get a (part-time )?job|do a (part-time )?job)\b/gi, 'part-time work permit')),
  [/\b(universit(y|ies)|schools?|colleges?|programs?|courses?)( that (accept|take|allow)\w*)?( students| you| me)? without (a |any )?(topik|korean)\b( (score|test|level))?/gi, 'can i apply without a korean test score'],
  [/\b(which|what|any) (universit(y|ies)|schools?|colleges?|programs?|courses?) (is |are |can i |do )?(still )?(open|accepting|taking|apply)\b[^.?!]*/gi, 'when is the uni-application period'],
  unless(/scholarship|dorm|housing|tuition|gks/i, (s) => s.replace(/\b(which|what)( is the)? ((best|cheapest|good|top|easiest) )?(universit(y|ies)|schools?|colleges?) (is|are) (the )?(best|cheapest|good|easiest|better)\b|\b(the )?(best|cheapest|easiest|top) (universit(y|ies)|schools?|colleges?)\b/gi, 'which university')),
  [/\bhow expensive (is|are)\b/gi, 'how much $1'], unless(/\b(apartment|rent|flight|ticket|housing off)/i, (s) => s.replace(/\b((is|are|be) )?(the )?((much|a lot|far) )?(cheap(er|est)|(less|more|most|too|very) expensive|pricier)\b/gi, ' how much ').replace(/\b(is|are) ([^.?!]{2,40}?) (expensive|pricey)\b/gi, 'how much $1 $2')),
  [/\b(cost of living|living (costs?|expenses?)|how much (is|does) it (cost )?to live|costs? to live)\b/gi, 'living-cost'],
  [/\bhow much (is|does|are|do) (a |the )?topik( (test|exam))?( cost)?\b|\btopik( (test|exam))? (costs?|price)\b/gi, 'how much topik test-fee'],
  [/\b(proof of (funds|finances?)|bank balance|balance|deposit) amount\b/gi, 'how much $1'],
  [/\bpay(ing)? (for )?(the |my )?(?=dorm)/gi, ' '],
  [/\b(tuition|fee) (discount|reduction|waiver)s?\b/gi, 'scholarship'],
  [/\b(when (is|are) (the |my )?)?tuition( fees?)?( payment| payments)?( is| are)? (due( date)?|deadline|period|dates?|schedule)\b/gi, 'when do I pay tuition'],
  [/\b(first day of (the )?(class(es)?|school|semester|term)|(start|beginning) of (the )?(semester|term|classes)|(semester|term|school year|classes|class) (starts?|begins?|starting|beginning)( date)?)\b/gi, 'classes start'],
  [/\binterview (done|held|conducted|like)\b/gi, 'interview'],
  unless(/\bwhen\b/i, (s) => s.replace(/\bvisa (requirements?|eligibility|conditions?|checklist|papers?|paperwork)\b|\bwhat (do|will|would|should) (i|we) need (for|to get) (an? |the |my )?visa\b/gi, 'what documents for visa').replace(/\b(requirements?|eligibility) for (an? |the )?(d-?\d(-\d)?) visa\b|\bwhat (do|will|would|should) (i|we) need (for|to get) (an? |the |my )?(d-?\d(-\d)?) visa\b/gi, 'what documents for $3$9 visa')),
  [/\bgks\b([^.?!]{0,16}?)\bapplications?( period)? (start|open|begin)(s|ing)?\b/gi, 'gks$1application deadline'],
  [/\b(is |are )?(a |the )?topik( (score|level|test|certificate))? (is |are )?(required|needed|necessary|mandatory)\b|\b(what|which) (topik|korean)( language)? (level|score) (is |are )?(required|needed|necessary)\b|\brequires? (a |the )?topik\b/gi, 'need korean-level'],
  [/\b(eligibility|(admission|entry|entrance) (requirement|condition|criteria|criterion)s?|requirements? (for|to) (admission|entry|enter|enrol\w*|apply)|(topik|korean( language)?) (requirement|criteria)s?)\b/gi, 'need korean-level'],
  [/(?<!\bvisa )\bpaper ?work\b/gi, 'required documents']
];
const APPLY_EN = [
  [/\b(apply|applying|applications?|admissions?|deadline)\b([^.?!]{0,30}?)\bfor (?:the )?(?:(?:next|this|coming|upcoming) )?(march|june|september|december)\b(?! (?:intake|entry|semester|term|admission|enrol|20\d\d|\d))/gi, '$1$2for $3 intake'],
  [/\b((is it |am i )(too )?|too )late (to|for) (an? |the )?(apply(ing)?|applications?|admissions?)\b|\b(last day|final date|cut-?off)( date)? (to|for) (apply(ing)?|applications?|admissions?)\b|\bapplications? (is |are )?due\b|\bhow late (can|could|may) (i|we) (still )?apply\b/gi, 'when is the application deadline'],
  [/\b(costs?|pay|paid|charges?) (to|for|when)( (i|we))? (apply|applying|the application)\b/gi, 'apply-fee'],
  [/^[^]+$/, (s) => s.replace(/\bhow (do|can|should|to|must)( (i|we|you|one|students?))? (apply|(submit|send) (my |the |an? )?application)( (online|to|for)\b)?|\bwhere (do|can|should|to)( (i|we|you))? (apply|submit (my |the |an? )?application)|\b(can|may|do|must|should) (i|we) (apply|submit (my |the |an? )?application) (online|in person|by (post|mail|e-?mail))|\bapply (online|in person|by (post|mail|e-?mail))|\bapplication (method|process|procedure|steps?)\b|\bhow (do|can|should|to)( (i|we|you))? (send|submit|mail|deliver) (my |the )?documents?|\b(can|may) (i|we) (e-?mail|scan|post|mail) (my |the )?documents?|\b(can|may) (i|we) (send|submit) (my |the )?documents? (by (post|mail|e-?mail)|online)/gi, ' how-to-apply ')],
  unless(new RegExp(`\\b(refund\\w*|fees?|costs?|documents?|certificates?|transcripts?|results?|interviews?|announce\\w*|letter|accept\\w*|change|cancel|withdraw|edit|how-to-apply|apply-fee)\\b`, 'i'), (s) => (/\b(when|deadline|until|dates?|period|schedule)\b|\b(still|now) (open|apply)\b|\b(apply|open) (now|today|still)\b|\b(applications?|admissions?) (is |are )?(still )?(open|start|begin)/i.test(s) ? s.replace(/\b(?<!when )(can|could|may) (i|we) (still )?apply( now| today)?\b/gi, 'when is the uni-application period').replace(/\b(?<!uni-)(submit(ting)? )?(my |the |an? )?(enroll?ment )?(applications?( form)?|(?<!graduate )admissions?|(?<!\bgraduate )admissions?(?= (period|dates?|schedule|deadline|open|start|begin)))( (period|dates?|schedule|deadline))?\b|\bapply(ing)?\b/gi, 'uni-application period') : s)),
  [/\b(know|hear|find out|learn)\b[^?]{0,20}\b(if|whether) (i|we|he|she|my \w+) (got|get|gets|am|was|were|is) (in|accepted|admitted|selected)\b|\bacceptance (announcement|results?|news)\b|\badmission (announcement|decision)\b|\bhear back\b/gi, 'uni-results announced'],
  unless(/\b(visa|kvac|topik|gks|tests?|exams?|medical|health|scores?|practice)\b/i, (s) => s.replace(/\b(?<!uni-)((announce|publish|release) )?((admissions?|final|my|the) )*results?\b(?<!\b(match|game|election|search|blood|football|soccer|exam|test) results?)( (are|is|be|get|come|will be) (announced|released|published|out))?/gi, 'uni-results')),
  [/\bwhat (do|will|would|should) (i|we) need (to apply|for (the |my |an? )?(?=((undergraduate|university|language\w*|institute|course|program) )*(application|admission)s?\b))/gi, 'what documents do i need '],
  [/\b(?<!visa [^?]{0,20})(when are (the |my )?)?(documents?|papers?) (are |is )?due( date)?\b/gi, 'when is the document deadline'],
  [/\bwhere is (the |this |your |my )?(school|university|campus|institute|it)( located)?\b(?! of)|\b(in )?(what|which) (city|town|region|province|area)( of korea)? (is|are) (the |this |your |my )?(school|university|campus|college|institute|it)\b(?! of)[^?.!]*|(?<=^|: )\s*location\b/gi, 'this university school-location'],
  [/\b(?:in )?(?:what|which) (?:city|town|region|province|area)(?: of korea)? (?:is|are) ([^?.!]+?)(?:\s+(?:located|situated|based|in|at)\b[^?.!]*)?(?=[?.!]|$)/gi, '$1 school-location'],
  [/(?<=^|: )\s*(who|where) (can|should|do) (i|we) (ask|contact|call)\b/gi, 'contact'],
  [/^\s*(phone( number)?|contact( (info|information|details|number))?|e-?mail( address)?)\s*[?.]?\s*$/gi, 'this university $1']
];
const KO = {
  stop: new Set(['이', '그', '저', '이거', '과정', '대학', '좀', '제가', '저는', '내가', '나는', '저희', '우리', '수', '할', '하는', '되는', '뭐', '무엇', '방법', '다음', '꼭', '지금', '현재', '날짜', '일정', '기간', '기한', '몇', '안내', '정보', '내용', '관련', '설명', '조건', '정도', '보통', '혹시', '제일', '가장', '미리', '먼저', '바로', '따로', '같이', '그냥', '진짜', '정말', '최대', '최소', '올해', '내년', '작년', '이번', '경우', '사람', '가능', '시기', '아들', '딸', '아이', '자녀', '동생', '친구', '엄마', '아빠', '학기', '때', '같은', '자격', '무슨', '어느', '중에', '좀요', '아니', '아니면', '아닌', '근데', '그런데', '그럼', '그러면', '그리고', '만약', '만약에', '얼마나', '오래', '동안', '총', '총액', '합계', '모두', '전부', '전체', '이제', '아직', '이미', '일단', '여기', '거기', '뭐뭐', '전공', '아예', '전혀']),
  verb: /^(뭐(야|임|니|냐|지|죠|에요)|뭔가|뭔데|내는|가져|가지고|챙겨|챙기|들고|하는|하고|해서|되는|되요|됩|될|보는|보고(?!서)|인가|이에|예요|이예|에요|입니|합니|에서|으로|까지|부터|가고|가서|가도|와도|그래|그러|걸려|걸리|걸릴|기다려|기다리|기다릴|알려|알고|알아|싶|가요|가야|가면|가나|가려|가는|가서|하나요|하려|하러|해야|해도|해요|했|할까|될까|되나|되면|돼|있어|있나|있는|있을|있다|써야|써도|쓰나|주세요|주나|주는|준다|줘|궁금|부탁|가능|언제|며칠|몇|얼마|어디|어떤|어떻|나와|나오|나온|나올|나서|받|봐|보나|보려|볼|보낼|보내|내야|내나|내려|내면|내도|내요|낼|만들|만드|끝나|바꾸|바꿀|바꿔|바뀌|맞는|맞나|올라가|들어가|들어갈|들어갔|살다|살고|떼|때면|뗀|넣|괜찮|모르|것|이내)/,
  soft: /^앱$|^붙음$|^처음$|^\d급$|^(신청|접수|확인|제출|발급|취소|시작|조회|준비|필요|사용|문의|등록|지원|방문|신고)(?=$|하|해|받|되|돼|할|했)|^(한국|몽골|유학|유학생|학생|외국인|국내|학교|울란바토르|외국|해외)$/,
  syn: {
    내는방법: ['온라인으로 접수', '접수 방법은', '온라인 원서', '우편이나 방문으로 내'], 학교위치: [/^학교: /],
    한국어: ['한국어', 'TOPIK'], 토픽: ['TOPIK'], topik: ['TOPIK'], 급수: ['한국어 성적', 'TOPIK'], 없이: ['없어도', '필수가 아니', '몰라도', '필요한 한국어: '], 없이도: ['없어도', '필수가 아니', '몰라도', '필요한 한국어: '], 필요: ['필요', '필수', '없어도'],
    돈: ['잔고', '금액', '돈'], 빼면: ['유지'], 빼도: ['유지'], 인출: ['유지'], 신고: ['신고', '알리세요'], 내신: ['성적 평균'], 평점: ['성적 평균'], 통장: ['통장', '계좌', '잔고'], 잔고증명서: ['잔고증명서', '잔고 증명'], 잔고증명: ['잔고증명서', '잔고 증명'], 비용: ['비용', '등록금', '수업료'], 등록금: ['등록금', '수업료', '수강료'], 학비: ['등록금', '수업료', '수강료'], 교육비: ['등록금', '수업료', '수강료'], 수강료: ['수업료', '수강료', '등록금'], 수업료: ['수업료', '등록금', '수강료'], 기숙사비: ['기숙사'], 장학금: ['장학금', '장학생'], 석사: ['석사', '대학원'], 박사: ['박사', '대학원'], 생활비: ['생활비', '학업장려금'],
    졸업증명서: ['졸업(예정)증명서', '졸업증명서', '졸업 서류', /학력 ?인증(?! 안내)/], 성적증명서: ['성적증명서'], 성적: [/성적(?!표|증명)/], 온라인: ['온라인', '화상', '동영상'], 시간: [/시간(?!제)/], 한국: [/한국(?!어)/], 왜: ['때문'], 성적표: ['성적표', '성적증명서', '성적 발표', '시험 성적', 'TOPIK 성적'],
    비자: ['비자', 'D-2', 'D-4'], 신청: [/(^|[^리])신청/, '접수'], 마감: ['마감', '접수', '기한'], 원서: [/원서(?!를 낸|와 함께)/, '온라인으로 접수', '접수 방법', '우편이나 방문'], 외국: ['외국에'],
    합격자: ['합격자', '합격 발표'], 결과: ['결과', '발표', '성적이 나', '심사 기간'], 개강: ['개강', '수업 시작', '수업은'], 수업: ['수업 시작', '수업은', '수업을', '개강'], 대학전형: ['대학 전형'], 신입생: [/신입(생|학)/],
    알바: ['아르바이트', '시간제', '일할 수'], 아르바이트: ['아르바이트', '시간제', '일할 수'], 취직: ['취업', '일자리', '구직'], 비회원: ['비회원', '회원가입을 하지 않'], 이메일: ['이메일', '@'], 연락처: [/\d{3,4}-\d{4}|1345/, '@', '요강 문의처'], 전화번호: [/\d{3,4}-\d{4}|1345/, '요강 문의처'], 인터넷: ['온라인'], 지우: ['지우', '지워', '삭제'], 삭제: ['삭제', '지우', '지워'], 저장한: ['저장'], 자료: ['자료', '데이터'], 탈퇴: ['계정을 삭제', '계정 삭제', '계정 지우기'], 대신: ['다른 사람', '대리'], 대리신청: ['다른 사람', '대리'], 환불: ['환불', '돌려'], 복사본: ['사본'], 나이: ['나이', /세 미만(?!은)/, '이후 출생'], 붙음: ['합격'], 다음학기: ['다음 학기', '첫 학기에만', '재학생'],
    예약없이: ['예약 없이'], 비자센터: ['비자센터', '비자신청센터', 'KVAC'], 울란바토르: ['울란바토르', '몽골'], 도착: ['도착', '입국'], 입국: ['입국', '도착'], 일주일: ['일주일', '한 주', '주당', '주중'], 도장: ['도장', '허가'], 유학원: ['유학원', '등록한 업체'], 브로커: ['유학원', '등록한 업체', '제3자'], 사기: ['사기', '믿지', '보장할 수 없'],
  },
  // 대학 이름과 「말고」를 읽기 전에 바꿀 말
  early: [...ANY_KO, onUni(OTHER_KO, OWN_KO, /지원(?!금)/, APPLY_KO, [[/합격\s*(여부|통보|통지(?!서)|소식|연락|발표)|(합격|붙었|붙은)(했)?(는지|지)(를|을)?/g, '결과']]), [/학부모집/g, '학부 모집'], [/(접수|모집|원서)(를|은|는|이|가)?\s*(언제)?(부터)?\s*(시작|열리|열려|열렸|개시)[가-힣]*/g, '접수 언제부터예요'], [/(?<!비자[^]*)((다시|또|재차)\s*(지원|접수|원서\s*접수)|재지원)(?![^]*비자)/g, '접수'], [/(?<=[1-9]차)(에|로|도)?\s*지원/g, ' 접수'], [/(전북|전주|원광)\s?((?:의|한의|치|치의|약|수의|간호|공|공과|인문|사범|법|농|상|경상|경영|예술|체육|자연과학|사회과학|생활과학|농업생명과학|의과|한의과|치과|수의과)대)(?!학교)/g, '$1대 $2'], [/학부모(님)?\s*(입니다|이에요|예요|인데요?|이고요?|로서)/g, ' '], [/학부모/g, '부모'], [/어학\s*(성적|점수|능력|자격|시험)/g, '한국어 $1'], [/수도권\s*(이|은|는)?\s*(아닌|아니|이외|외|밖|말고|빼고|제외)[가-힣]*/g, '비수도권']],
  phrase: [
    [/(주소|체류지|사는\s*곳)(를|을|이|가|지)?\s*(변경|바꾸|바꿨|바꿀|바뀌|바뀐|바뀔|옮기|옮겼|이전)[가-힣]*|이사(했|하|한|갔|간|가)[^?]{0,40}?신고|여권(번호)?(을|를|이|가)?\s*(새로|바꾸|바꿨|바뀌|바뀐|갱신|재발급|변경)[^?]{0,30}?신고/g, ' 변경신고 '],
    [/아직(도)?\s*(원서\s*)?(지원|접수|신청)\s*(할\s?수|가능|돼|되)[^\s]*/g, ' 접수 언제까지 '], [/(?<=GKS[^.?!]{0,60})(비행기\s?(표|값|티켓)|항공권)|(비행기\s?(표|값|티켓)|항공권)(?=[^.?!]{0,60}GKS)/g, '항공료'],
    [/(?<!\d)(3|6|9|12)월(에|부터)?\s*((?:(?:한국|유학|어학당|어학연수|학부|대학|대학교|[가-힣]{2,5}대|[가-힣]{2,5}대학교)(?:에|으로|를|을|에서)?\s*)*)((가고|가려|가면|갈|들어가|들어갈)[가-힣]*(\s*싶[가-힣]*)?|(시작하|다니)(려[가-힣]*|고\s*싶[가-힣]*|는(?=\s*(학기|과정|수업))))/g, (m, month, by, names) => ` ${month}월 입학 ${names.replace(/한국(에|으로)?|유학/g, ' ')} `], [/(\d{1,2})월에\s*(?=입학|개강)/g, '$1월 '], [/(20\d\d)년(에|부터)?\s+([^.?!]{0,14}?)\s*(가고|가려|갈|들어가|들어갈|입학하)[가-힣]*(\s*싶[가-힣]*)?/g, ' $1년 입학 $3 '],
    [/한국(에서|의)?\s*(공부|유학|대학교?)(에|을|를|로)?\s*(가|들어가|들어갈|입학|다니|하)(려면|려고|기\s*(전|위해)|고\s*싶)[가-힣]*/g, ' '], [/한국(에|으로)?\s*(유학\s*)?(가려면|갈려면|가려고|가기\s*(전|위해)[가-힣]*|가고\s*싶[가-힣]*)/g, ' '], [/원서\s*(를\s*)?(낸|내고|내서|접수한|접수하고|넣은|넣고)\s*(나서|난\s*(뒤|후|다음)|뒤|후|다음)?(에|로|부터)?(?=\s.{0,24}(서류|면접|발표|등록금))/g, ' '], [/원서\s*(접수|낼\s*때|내는|제출|신청)?\s*(하는\s*)?(데\s*)?(드는\s*)?(비용|비(?=\s|$|는|가|를)|돈|수수료|요금)|(?<!(토픽|TOPIK|시험|비자|장학금)\s*)(지원|접수)\s*(비용|비(?=\s|$|는|가|를))/g, ' 전형료 '],
    [/비밀번호[를을]?\s*(잊|잃|까먹|분실|모르|몰라|기억|찾|바꾸|바꿀)[^\s]*/g, ' 비밀번호 재설정 로그인 '], [/(유학원|브로커|에이전시|대행사)(?=.{0,40}(달라|맡기라|맡겨야|요구|보내라|보내\s*달|믿|보장))/g, '$1 사기 '], [/(통장|계좌)\s*(을|를)?\s*((어떻게|어디서|바로|하나|새로|빨리)\s*)?(개설|만들|만드|열려|열고|열어|틀)[^\s]*|은행\s*(앱|어플)[^\s]*|(어느|어떤|무슨)\s*은행(?!.*(잔고|증명|예치|내역))[^\s]*/g, ' 통장개설 '], [/(한국\s*)?비자\s*(신청)?\s*센터/g, ' KVAC'], [/시험.{0,12}(뭐|뭘|무엇|무얼)\s*(를|을)?\s*(가져|챙겨|챙기|들고)/g, '신분증 $&'], [/정부\s*초청\s*(외국인\s*)?(유학생\s*|장학생\s*|장학금\s*|장학\s*사업\s*)*(GKS)?/g, 'GKS '], [/GKS([^.?!]{0,12}?)\s*장학(금|생)/g, 'GKS$1'], [/날자/g, '날짜'], [/등녹/g, '등록'], [/비융/g, '비용'], [/몇\s*월(에|달)?/g, '언제 '], [/몇일/g, '며칠'], [/([가-힣])때(?=\s|$|는|에|마다)/g, '$1 때'], [/(넣어|묶어|놔|가지고|갖고)\s*(둬|두|놔|놓|있)[^\s]*|안\s*빼고/g, ' 유지 '], [/(나이|연령)\s*제한/g, '나이'], [/(20\d\d)\s*(년|학년도)?\s*1\s*학기/g, '$1년 봄학기 '], [/(20\d\d)\s*(년|학년도)?\s*2\s*학기/g, '$1년 가을학기 '], [/(?<!(전기|후기)\s*)모집(?=\s|$|을|은|이|일|기간|시작|마감|언제|하)/g, '접수'], [/2\s*학기|(다음|둘째)\s*학기/g, '다음학기'], [/(?<![\d.~-])[3-8]\s*학기/g, ' '], [/붙었는데/g, '합격했는데'], [/붙었(어요|습니다)?|붙으면|붙은/g, ' 붙음 '], [/대신(?=.{0,20}(신청|접수|가서|가도|제출|낼|내도))/g, '대리신청'], [/합격\s*발표일?/g, '합격 발표'], [/(성적|결과)발표/g, '$1 발표'], [/(접수|시험|마감|개강|면접|신청)일(?=\s|$|은|이|을|도)/g, '$1 날짜'], [/(시험|비자|외국인|원서|서류)(접수|신청|등록)(?=\s|$|은|을|하|일)/g, (m, a, b) => (m.startsWith('외국인등록') ? m : `${a} ${b}`)],
    [/(유학원|에이전시|대행사|브로커|학원|학교|친구|선배|아는\s*(사람|언니|오빠|형|누나|동생))(에서|가|이|들이|한테)\s+(?=.{4,}(다던데|라던데|다는데|라는데|다고\s*(하|들)|라고\s*(하|들)|대요|래요))/g, ' '], [/잃어\s*버[^\s]*|분실[^\s]*/g, ' 분실 '], [/(비자)(가|를|이)?\s*(떨어|탈락|안\s*나왔|못\s*받았)[^\s]*/g, '$1 거절 '], [/(?<!(면접|시험).{0,16})(뭐|뭘|무엇을?|무얼)\s*(를|을)?\s*(가져|가지고|챙겨|챙기|준비해|준비하|들고)(?!.{0,12}(면접|시험))/g, '무슨 서류 $4'], [/(가족|부모님?|엄마|아빠|남편|아내|배우자|아이|동생)(들)?(도|이랑|랑|하고|과|와|을|를)?\s*(다\s*|모두\s*)?(데리고|데려|동반|(같이|함께)\s*(가|갈|오|올|와|살))[^\s]*/g, ' 가족동반 '],
    [/비자\s*(신청|발급|접수|받)[가-힣]*\s*(데|때)?\s*(돈이?|비용이?)?\s*얼마나?\s*(들|내)[가-힣]*/g, '비자 수수료 얼마예요'], [/비자\s*(신청|발급|접수)?\s*(하는\s*)?(데\s*)?(드는\s*)?(비용|비(?=\s|$|는|가|를)|수수료|요금|가격|값)/g, '비자 수수료'], [/비자가?\s*(나왔는지|나온지|나왔나)/g, '비자 결과 $1'], [/(토픽|TOPIK)?\s*몇\s*급[이을은]?(?=\s|$)/gi, ' 급수'], [/대학\s+전형/g, '대학전형'], [/유효\s*기간/g, '유효'], [/(한국어|한국말|영어|말|토픽|TOPIK|급)(을|를|은|는|도)?\s*(잘\s*|전혀\s*|하나도\s*|아예\s*)*(못\s*해도|못\s*하는데|못\s*하면|몰라도|모르는데|없어도|없는데)/g, '$1 없이'], [/(토픽|TOPIK)(이|은|는|을|를|도)?\s*(성적이?\s*|점수가?\s*)?((꼭|아예|전혀|하나도|아직)\s*)*(?=필요|있어야|없이|없으면|없는|안\s*(봐|보|내))/g, ' 급수 '], [/믿어도|믿을\s*(만|수)|사기인가|사기예요|사기인지|가짜/g, ' 사기 '],
    // 예약: 「이미 예약했는데 가도 돼요?」는 해 둔 예약이 그대로 유효한지, 「비자센터에 그냥 가도 돼요?」는 예약 없이 가도 되는지를 묻는 말이다
    [/(?<!KVAC[^?]*)((이미|벌써)\s*)?예약(을|은|이)?\s*((이미|벌써)\s*)?(했는데|했거든[가-힣]*|해\s?(놨|놓|뒀|두었|둔)[가-힣]*|잡았[가-힣]*|잡아\s?(놨|놓|뒀|두었|둔)[가-힣]*|한\s*(거|건|것)[가-힣]*)(?=[^?]{0,24}(가도|가면|되|돼|유효|취소|그대로|괜찮))/g, ' 해 둔 예약 유효 '],
    [/(출입국[가-힣]*?|KVAC)(에|에는|로|은|는)?\s*(그냥|바로|무작정|당일에?)\s*(가|와|방문)[가-힣]*/g, '$1 예약 없이 '], [/(?<!KVAC[^?]*)예약(을|은|도)?\s*(없이도?|안\s*하고도?|안\s*해도|하지\s*않고도?)(?![^?]*KVAC)/g, ' 예약 예약없이 '], [/(방문\s?)?예약(이|을|은|도)?\s*(꼭\s*|반드시\s*)?(필요|필수|해야|잡아야)[가-힣]*(\s*(하|되|돼|해)[가-힣]*)?/g, ' $1예약 '],
    // 「한국어 없이」는 한국어를 몰라도 되는지를 묻고, 「잔고증명 없이」나 「면접 없이」는 잔고증명과 면접을 묻는 말이다
    [/(번역|공증|잔고\s*증명서?|잔고|돈)(이|가|은|는|도)?\s*없이도?(?=[\s?.!]|$)/g, '$1 필요 '], [/(?<=[가-힣A-Z])(?<!(한국어|한국말|영어|말|언어|토픽|TOPIK|급|급수|성적|점수|예약|유학원|에이전시|브로커|업체|상관|관계|문제|빠짐|틀림)(이|가|은|는|을|를|도)?\s*)\s*없이도?(?=[\s?.!]|$)/g, ' '],
  ],
  asks: [
    { ask: /걸려|걸리|걸릴|기다려|기다리|기다릴/, is: /걸려|걸리|심사 기간은/, must: /걸려|걸리|심사 기간|넘어야|\d{4}-\d{2}-\d{2}/, sure: true },
    { ask: /까지|마감|기한|이내|안에/, is: /까지|안에|마감|기한/, day: true },
    { ask: /나와|나오|나온|나올|받아요|받나요|받을/, is: /나와|나오|발표(?!일로부터)|심사 기간은|알려 줘|(?<!깎아 )줘요|받을 수/, says: ['나와', '나오'] },
    { ask: /^(?!.*(학부|학위|대학생|D-?2)).*(지\s*[^\s]{1,4}\s*(달|개월|주|일)?\s*(만에|됐|되|된|지났|밖에|째).*(알바|아르바이트|시간제|일\s?(할|해|을))|(알바|아르바이트|시간제|(?<![가-힣\d])일)(은|는|을|를)?\s*언제부터|언제부터\s*(알바|아르바이트|시간제|일(을|할|해)))/, all: true, is: /개월이 지나야/, must: /개월이 지나야/ },
    { ask: /(온|왔|입국한?|도착한?)\s*지\s*[^\s]{1,4}\s*(달|개월|주|일)?\s*(됐|되|된|지났|밖에|째)/, all: true, is: /개월이 지나야|\d+일(까지| 안)/ },
    { ask: /언제|며칠|날짜|일정|기간|부터|[가-힣]일$/, is: /\d\s?월|\d\s?일|\d{4}-\d{2}(?!-\d\d 판)|개월이 지나야|\d\s?개월 안에 발급/, day: true },
    { ask: /(?<!(기간|시간|길이)(이|은|는|가)?\s*)얼마(?!나?\s*(더\s*)?(걸|기다|오래|자주|있을|머|동안|전))|몇 ?원|(응시료|수수료|전형료|요금|가격|비용)$/, coin: true, is: /\d원|\d[만억] ?원|무료|알 수 없|(장학금|등록금|수업료|기숙사비?|비용|수수료|전형료|보험료)[^.]{0,14}없어요/, must: /\d원|\d[만억] ?원|\d ?%(를)? (깎|감면|할인)|무료|알 수 없|적지 않|(장학금|등록금|수업료|기숙사비?|비용|수수료|전형료|보험료)[^.]{0,14}없어요/ },
    { ask: /금액/, is: /\d원|\d[만억] ?원/ },
    { ask: /몇\s?시(?!간)|(영업|운영|근무|상담|업무|여는)\s?시간/, is: /\d{1,2}:\d{2}|\d+시(?!간)/, must: /\d{1,2}:\d{2}|\d+시(?!간)/ },
    { ask: /몇\s*시간|\d\s?시간|시간\s*(제한|한도)|(알바|아르바이트|일하는|일할 수 있는)\s*시간(?!제)|(최대|주당|한\s*주|일주일).{0,5}시간/, is: /\d+\s?시간/, must: /\d+\s?시간/ },
    { ask: /며칠\s*(안|이내|동안|내로)/, is: /\d+일|\d+\s?개월 안|닷새|하루/, must: /\d+일|\d+\s?개월 안|닷새|하루/ },
    { ask: /얼마나?\s*(더\s*)?(오래|있을|머|동안)|몇\s*(년|개월|달|주)/, is: /\d+\s?(년|개월|달|주|시간)(?!\s?\d)|\d+일 (안|이상|동안|이내|넘게)/ },
    { ask: /어디|곳/, aim: true, is: /에서만|[^월]에서 .{0,14}(접수|신청|받|구|내|이체|볼|봐|발급)|누리집|KVAC(에|로)|관서|창구|topik\.mn|@|병원|보낼 곳|구하는 곳|온라인으로|우편|방문(과|으로)|대학에 내/ },
    { ask: /필요|급수|조건|자격/, is: /필요|필수|없어도|이상|미만|조건은 없|받아야/ }, { ask: /조건|자격/, is: /조건|기준: / },
    { ask: /어떻게|방법|하려면/, way: true, is: /직접|온라인|방문|이메일로|누리집|통해|로그인|누르|눌러|올려|올린|동영상|전화|없이/ },
  ],
  event: /접수|시험|발표|개강|면접/, eventEnd: /(접수|시험|발표|개강|면접)(은|는|이|요|일|날)*$/, vital: /^(분실|재발급|가족동반|병원비?|약국|환불|삭제|탈퇴|대리신청|차이|다른점|유심|휴대폰|핸드폰|원룸|월세|전세|자취방?|운전면허|면허증?|택시|버스|지하철|택배|와이파이|환전|송금|감기|치과|수술|중고|이사|거절|거부|불허|반려|통장개설|분할납부|구급차|경찰서?|영주권?|귀화|지역특화[가-힣]*|변경신고)$/,
  dateRule: /^날짜 조건: /, monthly: /(?<!\d)\d{1,2}월(?!\s*입학)/, past: /(이었|였|지났)어요/, done: /끝났어요/, blank: /알 수 없/, none: /급수 장학금이 없어요|장학금은 요강에 없어요/,
  trim(w) {
    const cut = (s, re) => s.replace(re, (m) => (m.length === 1 && s.length < 3 && !Object.hasOwn(KO.syn, s.slice(0, -1)) ? m : ''));
    w = cut(w, /(하려면|하려고|하러|하고|해서|하면|해야|어야|아야|하나요|되나요|있나요|인가요|해요|돼요|봐요|내요|나요|어요|아요|에요|예요|으면|면)$/);
    return cut(w, /(에서는|에서|으로는|으로|에게|까지|부터|이랑|은|는|이|가|을|를|에|의|로|와|과|도|만|랑)$/) || w;
  },
  stem: (w) => (w.length === 2 && /[은는이가을를에의도만과와로]$/.test(w) ? w[0] : ''), // 「딸이」의 「딸」
  noun: /^([가-힣]{2,}?)(하|해|했|할|한|되|돼|됐|된|될|받|시켜)/, entity: /^(kvac|하이코리아|비자센터|gks|topik|토픽|[c-h]-?\d+|uway|사기|브로커|유학원|지우|삭제|탈퇴|환불|대리신청)$/i, scam: ' 사기 주의',
  loose: /.{2,}(요|까|죠|데|서|고|면|자|(하|되|있|없|려|가|오|보|주|쓰|내|던)(는|은)|던|냐고|래요|다고|라고|해도|지만|거나|다가|도록|네|면서|때|한지|는지)$/, count: /^\d+[.\d]*(%|점|살|년|월|일|명|번|시간|개월|학년|만원|원|주)/, least: (n) => Math.max(2, Math.ceil(n / 2)),
  fresh: /신입(생|학)/g, branch: /^(한국어)?학당$|^학부|^신입학?$|^신입생$|^어학$|^어학당$|^(한국)?어학?연수$|^한국어연수|^석사$|^박사$/,
  lang: /어학|학당|연수(?!비)|교육센터|한국어(만|를|을|부터)?\s*(배우(러|려|고\s*싶)|공부(하러|하려|하고\s*싶))|한국어\s*(과정|코스|프로그램)|한국어를?\s*배우는\s*(과정|곳|데)|(언어|한국어)\s*교육원/, course: /한국어(만|를|을|부터)?\s*(배우(러|려|고)|공부(하러|하려|하고\s*싶))[가-힣]*|한국어\s*(과정|코스|프로그램)|한국어를?\s*배우는\s*(과정|곳|데)|(언어|한국어)\s*교육원/g, ug: /학부|신입|대학교? (입학|졸업)/, degreeOnly: /학부|대학교? (입학|졸업)/, gr: /대학원|석사|박사/, missing: /대학원|석사|박사/, track: /편입|교환\s?학생/, campus: /모집|입학|원서|학비|등록금|기숙사|장학금|면접/, failed: /떨어졌|떨어져서|불합격|탈락/, since: /왔|입국했|다녔|졸업했|시작했/, did: /(연장|변경)\s?했|바꿨/, gks: /GKS|정부\s?초청/i,
  d2: /D-?2(?!\d|-[5-9])|유학\s?비자|학부|대학원|석사|박사/i, d4: /D-?4(?!\d|-[2-9])|어학|학당|연수(?!비)|한국어\s*(과정|코스|프로그램)/i, not: () => /[^\s]+\s*(말고|아니고|아니라|아닌|빼고|제외하고)/,
  left: (k) => new RegExp(`(?:${k})[^.?!\\n]{0,18}?(?:대신|안\\s*가|못\\s*가|떨어|탈락|불합격|마치|마쳤|끝나|끝내|끝냈|졸업(?!\\s*(?:증명|예정|장|식))|수료(?!증)|다니|다녀|다녔|놓치|놓쳐|놓쳤|포기|그만)[^\\s.?!]*\\s+(?=[^.?!\\n]*(?:${k}))`, 'g'),
  self: /이\s*(과정|대학|학교)|여기/, retry: /다시|재지원|재도전|또\s/, selfUni: /(?<![가-힣])(이\s*(대학|학교)|여기)/, across: /(과정|대학|학교|곳|데|어학당)(은|이|가|도|들)?\s*(있|어디|뭐|몇)|어느\s*(과정|대학|학교|곳|쪽|데|어학당)|어떤\s*(과정|대학|학교)|어디가/,
  uni: new RegExp(`(?:(?:${UNI_KO}|(?<![가-힣])(?:전북|전주|원광)(?!대|지역|지방|소재|시내|도내|근처)[가-힣]{1,6})\\s?대(?:학교?)?|(?<![가-힣])[고연이홍건외성]대)(?=$|[^가-힣]|은|는|이|가|을|를|에|의|도|만|과|와|랑|나|입학|어학|한국어|학부|신입|국제|기숙|등록|장학|원서|접수|합격|면접|서류|비자|전화|외국|대학원|석사|박사)|[가-힣]{2,}대학교|카이스트|포스텍|유니스트|지스트|한예종`, 'g'),
  notUni: /^(몽골|울란바토르)|^(한국|외국|해외|국립|사립|공립|지방|일반|전문|종합|명문|유명|거점|수도권|여자|년제|우리|저희|다른|같은|어느|어떤|무슨|모든|좋은|원하는|지원한|합격한|목표|희망|인증|우수|협약)+대학교?$/,
  place: /(서울|인천|경기도?|(?<!비\s?)수도권(?!\s*(밖|외))|부산|대구|대전|광주|울산|제주도?|강원도?|충청도?|경상도?)[가-힣]{0,2}\s*(있는\s*)?((국립|사립|좋은|유명한|4년제)\s*)?(대학(?!로)|어학당|학교)/,
  // 비자: 물은 비자가 D-2, D-4가 아닌가(code, otherVisa), 한국 안에서 하는 연장(extend)이나 변경(change)인가. 몽골 비자센터의 신규 신청(abroad)과 섞이면 안 된다
  code: /(?<![A-Za-z])([C-H])-?(\d{1,2}(?!\d)(?:(?:(?<=D-?4)-[2-9]|(?<=D-?2)-[5-9])(?!\d))?)/gi, otherVisa: /관광\s*비자|단기\s*방문|방문\s*비자|부모님?.{0,4}(방문|초청)|가족.{0,3}(초청|동반)|동반\s*비자|배우자|결혼\s*비자|취업\s*비자|초청\s*비자|워킹\s*홀리데이/, series: /F 계열/,
  extend: /연장|갱신|체류\s?기간.{0,6}(늘|더)/, change: /(체류\s?자격|비자|D-?\d+).{0,14}(변경|전환|바꾸|바꿔|바꿀)/i, abroad: /KVAC|비자센터|비자신청센터|몽골에서(?!\s*(왔|온|오|살다))/i, balance: /잔고|통장|예치|재정/,
  // 급수: 「TOPIK 4급 이상 기준」 줄은 물은 급수가 채우는 것 가운데 가장 높은 것이 그 학생의 값이다. 급수가 없으면 「모든 신입생 기준」 줄이다
  atLeast: /TOPIK (\d)급 이상 기준|(모든) 신입생 기준/, grade: /(?<![\d.~-])([1-6])\s?급/g, notGrade: /(토픽|TOPIK)?\s*(?<![\d.~-])[1-6]\s?급(까지)?(은|는|을|를|이|가|도|에|에서)?\s*(떨어|탈락|불합격|실패|못|안\s*(되|돼|나왔|나와))[^\s]*(\s*(땄|따|했|하|봤)[^\s]*)?/g, aimGrade: /(?<![\d.~-])[1-6]\s?급(을|를)?\s*(준비|공부|목표|도전)[^\s]*/g, wasGrade: /(?<![\d.~-])[1-6]\s?급\s*(보다|에서|이었|였|인데|이지만|있는데|있지만|[은이도]\s*안)/g, noGrade: /(토픽|TOPIK|급수|한국어\s?성적)(이|가|은|도)?\s*(없|아직)[^\s]*/i, scholar: /장학/, gradeWord: /^\d급$/,
  // 조건 갈래. is는 값마다 [물음에서 읽는 식, 줄에서 읽는 식], ask와 line은 숫자가 값인 갈래, when은 그 조건을 볼 물음, keep은 주제에서도 빼지 않는 갈래, after는 뺄 때 함께 빼는 뒷말이다
  after: '(?:학과|학부|대학교?|대|과|계열|전공|학기|기|차|에|은|는|의|에서|까지|부터|로|도|만|이|가|당|마다)*',
  conds: {
    round: { ask: /(?<![\d.])([1-9])\s?차(?!이|량|례)/g, line: /(?<![\d.])([1-9])차/g },
    topik: { ask: /(1\d\d|\d\d(?=\s?회.{0,12}IBT)|(?<=IBT\s*(?:시험\s*)?(?:제\s*)?)\d\d)\s?회/g, line: /(1\d\d|\d\d)회/g, range: /(\d{2,3})회부터 제?(\d{2,3})회까지/g },
    term: { when: /얼마|비용|금액|등록금|수업료|수강료|학비|기숙사|\d원|돈/, is: { half: [/(한|첫|매|1)\s?학기|학기\s?(당|마다|별)/, /(한|첫|다음|1) ?학기(에|\(\d+주\))? ?(약 )?\d[\d,]*만? ?원/], year: [/한\s?해|연간|매년|일\s?년|(?<!\d)1\s?년/, /^한 해 /] } },
    field: { when: /등록금|학비|수업료|수강료|비용|얼마|장학/, is: {
      eng: [/공대|공학|공과|이공계|컴퓨터|소프트웨어|전자(?=과|공)|기계(?=과|공)|건축|토목|화공/, /공학|공과대학|소프트웨어/], art: [/예대|예술|미술|음악|(?<![가-힣])(음대|미대)|디자인|예능|무용/, /예술|예능|디자인/],
      sport: [/체대|체육|스포츠|태권도/, /체육/], tour: [/(관광|호텔)\s?(경영|관광|학|과|계열|대(?!사))/, /관광/], med: [/의과학|간호|(?<![가-힣])(의대|약대|치대)|의예|약학|한의/, /의과학/],
      etc: [/(?<![가-힣])(?!(입|유|어|방|개|휴|복|재|편입|진)학과)(?!(어느|무슨|어떤|모든|다른|같은|여러|희망|지원|관련|인기|이)\s?(학과|전공|계열))[가-힣]{1,12}(학과|계열|전공|생명과학대학)(?!별)|(?<![가-힣])(수의|농|자연|사범|법|생활과학|농업생명과학)대(학)?(?!교|원|사)/, /$^/],
      human: [/인문|국문(?=과|학)|영문(?=과|학)|사회(과학|복지|계열)|(?<!(관광|호텔)\s?)경영|경상(?=대학|계열)|경제(?=학|과)|무역(?=학|과)|행정(?=학|과)|회계/, /인문|사회|경영|경상/] } },
    area: { when: /잔고|통장|은행|재정|예치|돈|금액|비자|얼마/, is: { local: [/비\s?수도권|수도권\s*(밖|외)|지방/], metro: [/(?<!비\s?)수도권(?!\s*(밖|외))|서울|인천|경기도?/] } },
    intake: { is: { spring: [/봄|3월(에)?\s*(신?학기|입학|개강|모집)|전기\s*(모집|입학|전형)/, /봄학기|3월 입학/], summer: [/여름\s*학기|6월(에)?\s*(신?학기|입학|개강|모집)/, /여름학기/], fall: [/가을|9월(에)?\s*(신?학기|입학|개강|모집)|후기\s*(모집|입학|전형)/, /가을학기|9월 입학/], winter: [/겨울\s*학기|12월(에)?\s*(신?학기|입학|개강|모집)/, /겨울학기/] } },
    who: { keep: true, is: { lang: [/어학당|어학\s?연수|어학원|D-?4(?!\d)/i, /(?<!유학생(과|이나|,)\s?)어학연수생/], degree: [/학부|학위|대학생|대학교?에?\s*(다니|재학)|D-?2(?!\d)/i, /학위과정 학생/] } },
    entry: { keep: true, ask: /(20\d\d)\s*(?:년|학년도)?\s*(?:\d{1,2}월\s*)?(?=봄|가을|여름|겨울|전기|후기|신?입학|학기|입시|학년도)|(?<!(?:토픽|topik|시험|gks|장학)[^.?!]{0,12})(20\d\d)\s*년도?(?:에|에는)?\s*(?=원서|접수|지원|모집|합격|등록금)/gi, line: /$^/g },
    year: { keep: true, ask: /(20\d\d)/g, line: /(20\d\d)년/g },
    country: { keep: true, when: /토픽|TOPIK|시험|\d회/i, is: { kr: [/한국에\s*(와\s*)?(있(어|습|는데|고|지만|음)|살(고|아)|사는데|거주|체류)|한국에서.{0,10}(다니|다녀|재학|공부(하고|해요))|한국에서\s*(보|봐|볼|본|시험|응시)|한국(에서(?!\s*(공부|유학|대학|배우|한국어|일하|살|취업|알바|생활))|\s?국내)[^.?!]{0,14}(토픽|TOPIK|시험|접수|신청|\d회)|한국(?!어)\s*(토픽|TOPIK|시험|접수|\d회)|국내.{0,6}(토픽|TOPIK|시험|접수)/i, /한국(?!어)|국내/], mn: [/몽골(에서|의)?.{0,14}(토픽|TOPIK|시험|접수|신청|\d회)|몽골에서\s*(보|봐|볼|본|시험|응시)|(토픽|TOPIK).{0,12}몽골/i, /몽골/] } }
  },
  scope: [[/· 장학금$/, /장학|감면|면제|할인|깎|혜택|전액|공짜|무료|지원금/], [/GKS/, /GKS|장학|정부/i], [/^한국에서 보는/, /한국|국내|110/], [/면제 계획/, /면제|4급/], [/F 계열|사증발급인정서/, /F-?\d|F 계열|인정서|결혼/], [/구직\(D-10\)/, /구직|D-?10|졸업|일자리|취업/]],
  papers: /서류|증명|여권|사본|원본|사진|신청서|번역|공증|아포스티유|진단서|통장|잔고|예치|소개서|계획서|추천서|가족|확인서|내요|내야|내나|내면|제출/,
  words: ['언제', '얼마', '얼마나', '어디', '며칠', '무슨', '무엇', '어떻게', '조건', '필요', '가능', '서류', '까지', '부터', '한국', '몽골', '유학생', '학부', '어학당', '원서', '접수', '신청', '합격', '발표', '날짜', '일정'],
  act: /^(접수|발표|결과|면접|개강|성적)$/, exam: /^시험$/, degree: /^(학부|대학원|석사|박사)$/,
  docs: /서류|준비물|준비할 것|챙길 것/, which: /무슨|무엇|뭐|뭘|어떤|목록/, whole: /^((유학|입학|어학|연수)?(비자|서류)|입학|원서|지원|모집|유학|필요한?|제출|신청|접수|목록|어학연수|KVAC|비자센터|D-?[24].*)$/i, forVisa: /비자|D-?[24](?!\d)|KVAC/i, intake: /원서 접수: \d/, paperDue: /서류.{0,14}(기한|마감).{0,40}: \d{4}/, paperIn: /서류\s*(접수|제출|도착)/, taking: /^(접수|원서)$/, opens: /원서|접수|모집|지원|신청|입학(?!\s?허가)|마감/, who: '해당자: ', group: (s) => s.replace(/내요\.$/, '내는 서류'), someone: (s) => `${s} 내는 서류`, again: '확인한 지 90일이 지나 다시 확인하고 있는 서류', list: '서류 신청 지원 접수 준비 제출 필요 서류 목록',
  canI: /(접수|시험|면접|발표|개강)(이|을|도)?\s*(되|돼|해도|안\s*(하|해|봐)|있|없|못)/, age: /^나이$/, fraud: /^사기$/, make: /만들|만드|발급|재발급|신청|처음|외국인\s*등록(?!증)|등록증\s*(서류|하려)/,
  far: /^(비자|사증|kvac|비자센터|체류.*|연장|외국인등록증?|등록증|토픽|topik|기숙사비?|생활관비?|.*장학금?|gks|알바|아르바이트|시간제|취업|구직|일자리|인턴|.*보험료?|통장.*|계좌|여권|휴학|복학|자퇴|편입|교환학생|대학원|석사|박사|유심|휴대폰)$/i, own: /원서|입학|모집|등록금|학비|수업료|수강료|전형료|합격\s*발표/, copy: /사본/, copied: /(외국인등록증|여권)\s*(앞뒤\s*)?사본/,
  versus: /^(중에서?|둘|둘중에?|어디|어디가|어디로|어느|어떤|쪽이?|데가?|곳이?|더|제일|가장|좋[가-힣]*|나을[가-힣]*|나아[가-힣]*|나은[가-힣]*|낫[가-힣]*|괜찮[가-힣]*|추천[가-힣]*|비교[가-힣]*|고민[가-힣]*|차이[가-힣]*|달라[가-힣]*|다른[가-힣]*|뭐가|뭐를|갈까요?|갈지|가는|가면|선택[가-힣]*|골라[가-힣]*|고를[가-힣]*|아니면|또는|이랑|랑|하고|어때요?|어떤가요|소개[가-힣]*)$/, opening: /안녕|유학|한국|대학|공부|앱|도와|도움|부터|처음|시작|막막|모르겠|할\s*수/, opener: /^(안녕|안녕하세요|저|저[는도]|나|나[는도]|제가|우리|아들|딸|아이|동생|학생|고등학생|고[1-3](인데)?|몽골|몽골인(데)?|사람|한국|한국(에서|에|으로|의)|유학(을|은|이|도)?|유학생|대학교?(에|를|을|로|도)?|공부(를|는|하러|하고|하려면|하려고|할래요)?|[가하오]고|다니고|들어가고|싶[가-힣]*|[가하]려(면|고|는데)?|들어가려(면|고)?|갈려면|갈래요?|가요?|가나요|들어가요|들어가나요|갈|할|수|있[가-힣]*|어떻게|[뭐무엇]+부터|뭐|뭘|무엇(을|이)?|뭐(가|예요|에요|야)|어디서?부터|먼저|처음(이에요|인데|이라|이라서|으로)?|시작[가-힣]*|준비(를|는|해요?|해야|하나요|할까요|하고|하는)?|필요(한|해요?|한가요|하나요)|해요?|하나요|해야|하면|하죠|할까요|할지|[돼되]요?|되나요|될까요|방법(이|은|을)?|조건(이|은)?|알려|알려줘요?|주세요|줘요?|궁금해요|도와[가-힣]*|도움|줄|해줄|좀|이|앱|앱은|이앱|모르겠어요|잘|그런데|근데|것|게|거|처음부터|막막해요)$/,
  tuition: '등록금', place0: /^(한국|유학|공부|추천(?!서|인)[가-힣]*)$/, anyCourse: /(어떤|어느|무슨|대학|학교|과정).{0,8}(있|알려|추천|다뤄|나와)|추천|유학.{0,8}(가고|하고)\s*싶/, span: /몇\s*(개월|달|주|년|학기)|기간|얼마나\s*(오래|길|걸|돼|되)/, selfWord: '이 과정', masked: '[가린 번호]', name: /^서류: /, avg: 45, gap: 6, visa: '비자', contact: /(전화|연락처|문의처|이메일|메일)(\s*(번호|주소))?(은|는|이|가|을|를|도|좀)?\s*(뭐|무엇|몇|알려|알고|어디|어떻|주세|있|찾|궁금|$)|문의.{0,4}(어디|어떻|누구)/, office: /^(?!.*GKS).*(입학|원서|국제|모집|행정실|기숙사|생활관|장학|등록금|학비)/, reach: ['문의처:'], mail: /(보낼|보내는|부칠|부치는|제출할|우편)\s*(주소|곳|데)|(?<!메일\s*)주소(는|가|를|좀)?\s*(알려|뭐|무엇|어디|어떻|있|$)|어디로\s*(보내|부치|부쳐)|주소.{0,14}(보내|부치|부쳐|제출)|(보내|부치|부쳐|제출).{0,14}주소/, sendTo: ['서류 보낼 곳:'], tail: ' · ',
};
const EN = {
  en: true, dateRule: /^date rule: /,
  stop: new Set(['the', 'a', 'an', 'wait', 'waiting', 'is', 'are', 'am', 'was', 'were', 'do', 'does', 'did', 'i', 'my', 'me', 'to', 'of', 'for', 'in', 'on', 'at', 'how', 'what', 'when', 'where', 'which', 'who',
    'can', 'could', 'need', 'needs', 'this', 'that', 'it', 'its', 'with', 'and', 'or', 'be', 'have', 'has', 'much', 'many', 'about', 'should', 'there', 'any', 'will', 'would', 'if', 'from',
    'by', 'as', 'get', 'getting', 'your', 'you', 'program', 'programme', 'course', 'school', 'university', 'uni', 'college', 'please', 'national', 'take', 'taking', 'come', 'comes', 'out', 'go', 'make', 'find', 'know', 'want', 'wants', 'send', 'next', 'long', 'date', 'dates', 'period', 'open', 'trust', 'announced', 'must', 'not',
    'son', 'daughter', 'child', 'someone', 'enter', 'new', 'one', 'two', 'last', 'first', 'time', 'year', 'years', 'month', 'months', 'ago', 'before', 'after', 'during', 'right', 'away', 'just', 'still', 'also', 'so', 'he', 'she', 'they', 'their', 'our', 'we', 'us', 'into', 'up', 'happens', 'give', 'having', 'be', 'fall', 'spring', 'accepted', 'got', 'lives', 'live', 'keep', 'him', 'his', 'her', 'them', 'recent', 'already', 'some', 'every', 'all', 'most', 'best', 'cheap', 'hard', 'like', 'days', 'weeks', 'hours', 'use', 'using', 'monthly', 'max', 'maximum', 'total', 'limit', 'why', 'again', 'but', 'dont', "don't", 'wonder', 'idea', 'sure', 'ask', 'asks', 'asked', 'hi', 'hello', 'hey', 'dear', 'sir', 'pls', 'plz', 'thanks', 'thank', 'info', 'information', 'details', 'tell', 'told', 'said', 'say', 'says', 'heard', 'true', 'same', 'correct', 'possible', 'allowed', 'able', 'late', 'left', 'let', 'help', 'really', 'okay', 'ok']),
  verb: /^(ca|could|do|does|did|has|have|had|is|are|was|were|wo|would|should|must|need)n't$|^cannot$|^(i|you|we|they|he|she|it|that|there)'(m|ve|ll|d|re)$/,
  soft: /^(apply|application|check|submit|register|registration|issue|start|cancel|contact|app|outside|deadline|requirement|require|required|korea|mongolia|mongolian|student|study|international|abroad|visit|ulaanbaatar|level-\d)$/,
  syn: {
    job: ['job', /\bwork(s|ing)?\b/], korean: ['korean', 'topik'], topik: ['topik'], level: ['topik', 'level'], 'korean-level': ['topik', 'korean test score'], cost: ['tuition', 'fee', /₩\s?\d/], costs: ['tuition', 'fee', /₩\s?\d/], price: ['tuition', 'fee', /₩\s?\d/], money: ['balance', 'proof of funds', /₩\s?\d/],
    fee: ['fee', 'tuition'], fees: ['fee', 'tuition'], 'apply-fee': ['application fee', /\bthe (application .{0,14})?fee (is|of) ₩/], 'test-fee': ['test fee', 'exam fee'], 'service-fee': [/visa (and service )?fees?/, 'service fee'], pay: ['tuition', 'fee', /₩\s?\d/], tuition: ['tuition'], visa: ['visa', 'd-2', 'd-4'], deadline: ['deadline', 'until', 'closed', 'within', 'must arrive', / due: \d/, /took applications/, /\d{4}-\d{2}-\d{2} to \d/, new RegExp(`\\b${MONTH} \\d+ to `)],
    diploma: ['diploma', 'graduation'], 'graduation-certificate': ['graduation certificate', 'graduation documents', 'diploma'], graduation: ['graduation'], transcript: ['transcript'], bank: ['bank', 'balance', 'proof of funds'], account: ['account', 'balance'], balance: ['balance', 'proof of funds'], exam: ['test', 'exam'], test: ['test', 'exam'], ulaanbaatar: ['ulaanbaatar', 'mongolia'],
    without: ['not required', 'without', 'korean needed: '], required: ['required', 'must'], abroad: ['abroad', 'overseas', 'outside korea'], phone: ['phone'], 'phone-number': [/\d{3,4}-\d{4}|\b1345\b/], 'email-address': ['@'], scam: ['scam', 'guarantee'], legitimate: ['scam', 'legitimate'], legit: ['scam'], fake: ['scam', 'false'], guaranteed: ['guarantee', 'promise'], agency: ['agency', 'agencies'], agent: ['agency', 'agencies'], broker: ['agency', 'agencies'],
    foreigner: ['foreigner', 'foreign resident'], semester: ['semester', 'term', 'classes start'], apply: [/appl(y|ication)/], application: [/appl(y|ication)/], dormitory: ['dorm'], dorm: ['dorm'], housing: ['dorm', 'housing'], doc: ['document'], 'university-track': ['university track'], delete: ['delet', 'erase'], admission: ['admission', 'admitted', 'applying'],
    registration: [/\bregist(er|ration)/], register: [/\bregist(er|ration)/], work: [/\bwork(s|ing)?\b/, 'job'],
    scholarship: ['scholar'], age: [/under \d\d(?!:)/, 'born on'], gpa: ['gpa', 'grades', 'average of'], relationship: ['relationship', 'family relation'], bring: ['bring', /\bids?\b/], allowance: ['stipend', 'allowance'], 'admission-letter': ['admission letter', 'certificate of admission'], login: ['sign in', 'signing in', 'sign-in'], forgot: ['recovery', 'reset', 'forgot'], freeze: [/keep the (same )?amount/], frozen: [/keep the (same )?amount/], hold: [/keep the (same )?amount/], book: [/\bbook(ing|ed)?s?\b/, 'appointment'], appointment: [/\bbook(ing|ed)?s?\b/, 'appointment'], permission: ['permission', 'permit'], arc: [/\barc\b/, 'residence card'], withdraw: ['stay in', 'keep', 'held'], report: ['report', 'tell the embassy', 'contact the embassy'], proxy: ['agency', 'applying for you'], 'next-semester': ['next semester', 'entry semester', 'current students'], graduated: [/(?<!under)graduat/], graduate: [/(?<!under)graduat/], graduating: [/(?<!under)graduat/], master: ['master', /(?<!under)graduate (scholar|guideline|program|school|student)/], mongolian: ['mongolia'], online: ['online', 'video'],
    'how-to-apply': ['apply online', 'ways to submit', 'by post or in person'], 'uni-results': [/^results: /, /\bresults \d{4}/], 'school-location': [/^school: /], 'living-cost': ['living costs'],
    'uni-application': ['apply online', 'ways to submit', 'by post or in person', /round \d (applications|runs)/, /^applications?:/, /\bapplications (for|opened)/], 'part-time': ['part-time', 'may work', 'can work'],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`level-${n}`, [new RegExp(`level ${n}\\b`)]])),
  },
  early: [...ANY_EN, onUni(OTHER_EN, OWN_EN, /$^/, APPLY_EN, []), [/\buniv\b\.?/gi, 'university'], [/\b(outside( of)?|not (in|at)|other than|except( for)?) (the )?(seoul|capital|metropolitan)( (metropolitan )?(area|region|city))?\b/gi, 'non-capital area']],
  phrase: [[/\bvisa( application| issuance| processing)? (fees?|costs?|price)\b/gi, 'visa service-fee'], [/\bhow much (do|does|is|are|will)\b(.{0,20}?)\bvisa (cost|charge)s?\b/gi, 'how much $2 visa service-fee'], [/\b(chang(e|ed|ing) (of |my |the )?address|address change|new address|(moved|moving) (house|home|out|to (a |my )?(new|another|different)))\b|\b(new|renewed|changed) (my )?passport\b[^?]{0,40}?\b(report|notify)\b/gi, ' change-report '], [/\b(can|could|may) i still apply( (to|for|at)\b)?/gi, ' can i application deadline '], [/(?<=\bgks\b[^.?!]{0,60})\b(flight|plane|air) ?(tickets?|fares?|cost)?\b/gi, 'airfare'], [/어학당/g, ' language institute '], [/학부/g, ' undergraduate '], [/\b(forg[oe]t|lost|reset|recover|change|remember)( \w+){0,2} password\b/gi, 'login password reset'], [/\b(my |the |an? |some |one )?(agency|agent|broker|friend|teacher|someone|somebody|people) (told|tell|tells|said|say|says)( (me|us))?( that)?\b(?!.{0,60}\b(pay|password|guarantee|promise|passport|bank ?book)\b)/gi, ' '], [/\b(bring|carry)\b(?=.{0,30}\b(test|exam|topik)\b)|\btake(?= to (the )?(\w+ )?(test|exam|topik))/gi, '$& ID'], [/\b(for|to) study(ing)? in korea\b/gi, ' '], [/\blose my\b|\blost\b/gi, 'lost'], [/\bi (stay|stayed|live|lived)( in)? (here|korea)\b/gi, 'i in korea'], [/\bwhat (else )?(should|do|must|can) (i|we) (need to |have to )?(bring|prepare|submit|hand in|take(?= (to|with)))\b(?!.*\b(interview|test|exam|topik)\b)/gi, 'what documents $2 $3 $5'], [/\b(bring|take|invite) (my |the )?(whole )?(family|parents?|mother|father|wife|husband|spouse|kids?|child(ren)?|brother|sister)\b|\b(family|parents?|wife|husband|spouse) (can |could )?(come|live|stay|go) with me\b/gi, 'bring-family'], [/\b(agency|agent|broker)s?\b(?=.{0,60}\b(ask(s|ed|ing)? (me|us|for|my)|pay (first|before)|password|guarantee|promise|trust))/gi, '$1 scam'], [/\bopen(ing)? (an? |my |the )?(korean? )?(bank )?accounts?\b|\bbank(ing)? apps?\b|\b(which|what|best) banks?\b(?!.*\b(balance|certificate|statement|proof|deposit)\b)/gi, 'bank-app'], [/\b(first|1st)[ -]round\b/gi, 'round 1'], [/\b(second|2nd)[ -]round\b/gi, 'round 2'], [/\b(third|3rd)[ -]round\b/gi, 'round 3'], [/\b(level|grade)[ -]?([1-6])\b/gi, 'level-$2'], [/\btopik[ -]([1-6])\b/gi, 'topik level-$1'], [/\b(global korea|korean? government|kgsp) scholarships?( program)?( \(?gks\)?)?/gi, 'gks'], [/\bgks([^.?!]{0,30}?) scholarships?\b/gi, 'gks$1'], [/\bgks graduate\b/gi, 'gks master'], [/\b(topik |test |exam )+fees?\b/gi, 'topik test-fee'], [/\b(application|admission|applying|entrance) fees?\b/gi, 'apply-fee'], [/university track/gi, 'university-track'], [/\bage (limit|restriction|requirement)s?\b/gi, 'age'], [/\b(instead of|on behalf of) (him|her|them|me|my \w+)\b/gi, 'proxy'], [/\b(2nd|second|next) (semester|term)\b/gi, 'next-semester'], [/(?<!(visa|gks|topik|test|exam|scholarship|master|graduate|track|permit) |uni-)\bapplication (deadline|period|dates?)/gi, 'uni-application $2'], [/\bgraduate (school|program|degree)/gi, 'master'], [/\bwork permit/gi, 'permission'], [/(graduation|school leaving) (certificate|diploma)|school diploma/gi, 'graduation-certificate'], [/visa (application )?status/gi, 'visa result'],  [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my )?admissions?\b/gi, 'uni-application'],
    [/\bappl(y|ying|ication)\s+(to|for)\s+(an? |the |my |your |this )?(?=(universit|school|college|program|course|jeon|jbnu|wonk|wku|jj))(?!.{0,40}(dorm|scholar|visa|housing))/gi, 'uni-application '], [/\baccept(s|ing)? applications?|(?<!\b(gks|topik|visa|dorm\w*|scholarship)\b[^.?!]*)\b(uni-)?applications?( period)? (start|open|begin)(s|ing)?\b/gi, 'uni-application period'], [/\badmission application\b|(?<!\bvisa\b[^]*)\b(re-?apply(ing)?|apply(ing)? again)\b(?![^]*\bvisa\b)/gi, 'uni-application'], [/(phone|telephone) number/gi, 'phone-number'], [/e-?mail address/gi, 'email-address'], [/need (a |any )?topik/gi, 'need korean-level'], [/without (a |any )?topik( (score|level|test|certificate))?/gi, 'without korean-level'], [/\b(what|which) topik (level|score)|\btopik level (is |do |does )/gi, ' korean-level '], [/\b(certificate of admission|(standard )?admission (letter|certificate)|letter of (admission|acceptance)|acceptance letter)\b/gi, 'admission-letter'], [/\b(log|sign)(ging|ing)? ?in(to)?\b/gi, 'login'], [/\bsim cards?\b/gi, 'sim-card'], [/\b(study|studying|learn|learning)( korean)? in korea\b/gi, '$1$2'], [/\b(education|study|school|course)(al)? (fees?|costs?|expenses?)\b/gi, 'tuition'], [/\bpart[- ]time( (jobs?|work(ing)?))?\b/gi, 'part-time'], [/alien registration/gi, 'residence card'], [/\bproof of (funds|finances?)\b/gi, 'balance'],
    // 예약: reserve, schedule, make an appointment는 자료의 booking과 같은 말이고, walk in은 예약 없이 가는 것이다
    [/\breserv(e|es|ing|ations?)\b/gi, 'booking'], [/\breserved\b/gi, 'booked'], [/\b(walk(ing)?[- ]?in|just (go|come|show up|turn up|visit))( to| at)?\b(?=.{0,30}\b(immigration|kvac|visa cent(er|re))\b)/gi, 'without booking'],
    [/\b(do|must|should) (i|we) (need|have) (to )?(make |get |have )?(an? |any )?(booking|appointment|book)\b|\b(is|are) (an? |any |the )?(booking|appointment)s? (required|needed|necessary|mandatory|compulsory)\b/gi, 'visit booking'], [/\b((book|booking|schedule|arrange) (an? |my |the )?((immigration|hikorea|kvac|visa cent(er|re)) )?(visit|appointment|time|slot)|(make|get) (an? |my |the )?((immigration|hikorea|kvac|visa cent(er|re)) )?(appointment|booking))\b/gi, '$4$10 visit booking'],
    [/\balready (have|made|got) (an? |my )?(\w+ ){0,2}(booking|appointment)\b|\balready booked\b/gi, '$& valid'], [/\bwithout (?!((an?|the|my|any) )?(korean|topik|language|booking|appointment)\b)(an? |the |my |any )?(?=\w)/gi, ' ']],
  asks: [
    { ask: /how long (does|do|will|would)(?! (i|we|you|they|students?) have(?! to wait))|how (long|many (days|weeks)).{0,24}\b(takes?|process\w*)\b|\bwait\b|processing time/, is: /takes? (a month|\d+|more|about|up to)|processing period|over a month/, must: /takes? (a month|\d+|more|about|up to)|processing (period|time)|(over|more than) a month|\d{4}-\d{2}-\d{2}/, sure: true },
    { ask: /how many hours|\b\d+ ?hours?\b|\bmax(imum)?\b.{0,16}\bhours?|\bhours?\b.{0,8}(limit|per week|a week|can i work)|\bhour limit/, is: /\d+ (weekday |weekend )?hours?/, must: /\d+ (weekday |weekend )?hours?/ }, { ask: /how many days/, is: /\d+[ -]days?|\bday\b/, must: /\d+[ -]days?|\bday\b/ },
    { ask: /how long (can|may|should|must|is|are|to)|how many (weeks|months|years)/, is: /\b(\d+|one|two)[ -](hour|day|week|month|year)s?\b/ },
    { ask: /how (recent|old|fresh)/, is: /within \d+/ }, { ask: /^(?!.*(undergrad|bachelor|degree|d-?2|graduat)).*(\b(\d+|one|two|three|four|five) (days?|weeks?|months?)\b.*\b(part-time|works?|working|jobs?)\b|\bwhen (can|may|could) (i|we|he|she|students?|my \w+) (start )?(work|working|a (part-time )?job|part-time|doing part-time)\b)/, all: true, is: /\d+ months after/, must: /\d+ months after/ },
    { ask: /\b(came|arrived|here|in korea|been)\b.{0,24}\b\d+ (days|weeks|months?)|\b\d+ (days|weeks|months?) (ago|already|in korea)/, all: true, is: /\d+ months after|within \d+ days/ },
    { ask: /deadline|until|by when|when should|how long do (i|we|you|they|students?) have(?! to wait)/, is: /deadline|until|within|closed?\b|\bdue\b|must arrive.*\d{4}|by (dec|jan)|\d to \d/, day: true },
    { ask: /come out|results?\b|announced/, is: /announce|results? (are|will|come)|results?:|results \d{4}|check the result/ },
    { ask: /\bwhen\b|\bdates?\b|\bperiod\b/, is: new RegExp(`\\d{4}-\\d{2}|\\b(early|mid|late)-${MONTH}|(?<!manual, )\\b${MONTH} \\d|within \\d+|\\d+ (days|weeks|months) after`), day: true },
    { ask: /how much(?! (time|longer))|^(?!.*\b(how|when|where|what|which|who|why|can|do|does|is|are|will)\b).*\b(fees?|costs?|price)\b/, coin: true, is: /₩\s?\d|\bfree\b|not known|\bno (korean-level )?scholarship/, must: /₩\s?\d|\d ?% off|\bfree\b|not known|not listed|\bno (korean-level )?scholarship/ },
    { ask: /what time|(opening|working|office|business|operating) hours/, is: /\d{1,2}:\d{2}|\d ?(am|pm)\b/, must: /\d{1,2}:\d{2}|\d ?(am|pm)\b/ },
    { ask: /\bwhere\b/, aim: true, is: /only at|\bat (the|kvac|topik)|website|log in|by email|center|\boffice\b|kvac|topik\.mn|@|hospital|online/ },
    { ask: /(?<!when (do|should) (i|we|you|they) )\bneeds?\b|\brequire|\bmust\b|\beligib/, is: /needed|required|\bmust\b|without/ },
    { ask: /how (do|can|to|should|will)\b/, way: true, is: /\b(apply|check|by email|on the (university )?website|log in|book|online|in person|write to|call|upload|submit|click|go to|press|delete[ds]?|use|yourself|no interview)\b/ },
  ],
  event: /registration|test|results|interview/, eventEnd: /^(registration|tests?|(uni-)?results?|interviews?)$/, vital: /^(lost|stolen|reissue|bring-family|hospital|clinic|doctor|medicine|refund|delete|proxy|difference|compare|sim|sim-card|apartment|rent|driver|driving|taxi|bus|subway|wifi|wi-fi|exchange-money|remittance|dentist|restaurant|furniture|reject(ed|ion)?|denied|refus(ed|al)|bank-app|instal?lments?|ambulance|police|citizenship|permanent|change-report)$/,
  monthly: new RegExp(`\\b${MONTH}\\b(?! (entry|intake))`), past: /\b(were|was)\b/, done: /\b(has closed|have closed|closed (at|on))\b/, blank: /not known/, none: /no korean-level scholarship|lists no scholarship/,
  trim(w) { w = w.replace(/'s$/, '').replace(/^(submit)t(ed|ing)$|^(book|check|register|track|issue|cancel|contact)(ed|ing)$/, '$1$3').replace(/^track$/, 'check').replace(/^applying$/, 'apply'); return w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w; },
  stem: () => '', noun: /^$/, entity: /^(kvac|hikorea|gks|topik|[c-h]-?\d+|uway|scam|legit|legitimate|fake|agency|agent|broker|delete|refund|proxy)$/, scam: ' scam alert',
  loose: /^$/, count: /^\d+$/, least: (n) => Math.max(5, Math.ceil(n * 0.6)),
  fresh: /\bfreshm[ae]n\b/gi, branch: /^(language|institute|undergraduate|freshm[ae]n|bachelor|degree)$/,
  course: /\b(korean )?language (cent(er|re)s?|institutes?|schools?|courses?|program(me)?s?|training|class(es)?)\b|\bkorean (courses?|class(es)?|program(me)?s?)\b|\b(learn|study)(ing)? korean( language)?\b/gi, city: /\b(from .{2,20} to|in|near|around|visit|travel to|go to|move to|live in) jeonju\b(?!\s*(univ|undergrad))/gi, not: (keys) => new RegExp(`\\b(instead of|rather than|except( for)?|other than|not) (a |an |the |at |for |in )*(d-?\\d+( visa)?|(${keys.join('|')})( national)?( univ\\w*)?|undergrad\\w*|language (course|program|institute)\\w*)`, 'i'),
  left: (k) => new RegExp(`\\b(?:finish\\w*|complet\\w*|graduat\\w*|leav\\w*|left|quit|miss\\w*|fail\\w*|reject\\w*|stud(?:y|ying|ies)|goes|attend\\w*)\\b[^.?!]{0,30}?(?:${k})[^.?!]{0,30}?(?:,|\\b(?:and|but|so|then|now)\\b)(?=[^.?!]*(?:${k}))`, 'gi'),
  lang: /\b(learn|study)(ing)? korean\b|language (institute|cent|school|course|program|training|class)|\binstitute\b|korean (course|class|program|language cent)/, bareLang: /\blanguage\b(?! (requirement|score|test|level|skill))/, ug: /undergrad|bachelor|freshm[ae]n|(?<!(master|masters|master's|doctor|doctoral|doctorate|ph\.?d\.?) )degree/, degreeOnly: /undergrad|bachelor|degree/, gr: /\bgraduate (school|scholar|program|student|guideline)|\bmaster|\bph\.?\s?d\b|doctora/, missing: /\b(post)?graduate (school|program|student|course|degree|admission|application|tuition)|\bpostgrad|\bmaster|\bph\.?\s?d\b|doctora/, track: /\btransfer (admission|student|application|uni-application)|\bexchange (student|program)/, campus: /admission|tuition|dorm|scholarship|interview|intake/, failed: /\b(fail(ed)?|reject(ed)?|not (accepted|admitted|selected)|didn'?t (pass|get in))\b/, since: /\b(came|arrived|entered|moved|graduated|started|since)\b/, did: /\b(extended|changed)\b/, gks: /gks|government scholar/, d2: /d-?2(?!\d|-[5-9])|undergrad|bachelor|master/, d4: /d-?4(?!\d|-[2-9])|language (institute|cent|school|course|program|training)|korean (course|class|program)/,
  self: /\bthis (program|programme|course|school|university)\b|\bhere\b/, retry: /\bagain\b|\bre-?appl/i, selfUni: /\bthis (school|university)\b/, across: /\bwhich (program|course|school|universit|college|one|institute|of)|\bany (program|course|school|universit)/,
  uni: new RegExp(`\\buniversity of (?:the )?(?!korea\\b)(?:${UNI_EN}|science|arts)\\b(?: and technology)?|\\b(?:${UNI_EN})(?: (?:national|womans?|women'?s|foreign studies|metropolitan|city|global|cyber|catholic))* (?:university|univ\\b\\.?|uni\\b|college)|\\b(?:kaist|postech|snu|skku|gist|unist|knu|cnu|cbnu|pnu|jnu|hufs|hyu|khu|yonsei|hanyang|sogang|ewha|konkuk|sungkyunkwan|inha|ajou|dongguk|hongik|kookmin|kyungpook|chonnam|chungnam|chungbuk|sunmoon|woosuk|woosong|keimyung|yeungnam|soongsil|dankook|hankuk)\\b|\\b(?:wonkwang|jeonju|jeonbuk) (?:health|digital|vision|kijeon|science|education)(?: (?:science|health|digital))*(?: (?:university|univ\\b\\.?|college))?|\\bjeonju national university(?: of education)?`, 'gi'), uniCase: /\bUniversity of (?!Mongolia)[A-Z][a-z'’]+(?:(?: and| of)? [A-Z][a-z'’]+)*|\b(?:[A-Z][a-z'’]+ ){1,4}(?:University|College)\b|\b(?!(?:YOU|MENU|THRU|EDU|EU|MNU)\b)[A-Z]{1,4}U\b/g,
  anyUni: /^(university|univ\.?|uni|college|the|a|an|my|your|our|this|that|which|what|any|each|every|other|another|is|are|was|does|do|did|can|could|should|will|would|how|when|where|who|why|at|in|for|to|of|from|by|with|and|or|if|korean|national|private|public|state|foreign|international|mongolian|local|regional|top|best|good|new|first|second|apply|applying|application|admissions?|tuition|fees?|scholarships?|dormitory|visa|i|we|he|she|they|please|tell|about|path|certified|accredited|target|chosen|language)$/,
  place: /\b(universit\w*|colleges?|schools?|institutes?|programs?) (located )?(in|near|around) (the )?(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi|capital)|(?<!outside (the )?)\b(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|jeju|gyeonggi)('s)? (area )?(universit\w*|colleges?|schools?|language)/,
  code: /(?<![a-z])([c-h])-?(\d{1,2}(?!\d)(?:(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])(?!\d))?)/gi, otherVisa: /\b(tourist|visitor|short[- ]term|spouse|dependent|family|marriage|parents?'?s?|work|working holiday|employment)\b.{0,12}\bvisa|visa for (my )?(parents|mother|father|family|wife|husband|spouse)/, series: /f-series/,
  extend: /\bexten(d|sion)|\brenew/, change: /status change|\b(chang(e|ing)|switch(ing)?) .{0,30}(visa|status|d-?\d)/, abroad: /\bkvac\b|visa (application )?cent(er|re)|\b(in|at|inside) (mongolia|ulaanbaatar)\b/, balance: /balance|proof of funds|bank/,
  atLeast: /with topik level (\d) or higher, the|for (all) freshmen, the/, grade: /\blevel-([1-6])\b/g, notGrade: /\b(fail(ed)?|did(n't| not) (get|pass|reach)|could(n't| not) (get|pass)|ca(n't|nnot) (get|pass))( the| my| a)?( topik)?( test| exam)? level-[1-6]\b/gi, aimGrade: /\b(prepar\w*|study\w*|aim\w*)( for)?( the| my)?( topik)? level-[1-6]\b/gi, wasGrade: /\b(after|from|had|was|than|not|have|has)( an?)?( topik)? level-[1-6]\b/g, noGrade: /\b(no|without( a| any)?|don'?t have( a| any)?) (topik|korean-level)( level| score)?/i, scholar: /scholar/, gradeWord: /^level-\d$/,
  after: '(?: (?:semester|term|intake|entry|admission|department|major|college|faculty|school|science|sciences|engineering|administration|area|region))*',
  conds: {
    round: { ask: /\bround ([1-9])\b/g, line: /\brounds? ([1-9])\b/g },
    topik: { when: /topik|test|exam|round/, ask: /(?<![\d,₩.-])\b(1\d\d|(?<=\bibt (?:test |exam )?(?:round )?)\d\d|\d\d(?=(?:st|nd|rd|th)? (?:round |test )?ibt\b))(?:st|nd|rd|th)?\b(?!,\d| ?(?:won|krw|days?|hours?|points?|%))/g, line: /(?<![\d,₩.])\b(1\d\d|(?<=\bround )\d\d)(?:st|nd|rd|th)?\b(?![,.]\d|%)/g, range: /\brounds? \(?(\d{2,3})[–-](\d{2,3})/g },
    term: { when: /how much|cost|fee|tuition|dorm|price|amount/, is: { half: [/\b(per|a|each|one|every|for the first|first|1st) (semester|term)\b|\bsemester (?=fee|tuition|cost)/, /₩[\d,]+ (per|for the first)\b.{0,22}(semester|term)\b/], year: [/\b(per|a|each|one|every) year\b|\bannual(ly)?\b|\byearly\b/, /per year:/] } },
    field: { when: /tuition|fee|cost|how much|scholar/, is: {
      eng: [/\b(mechanical |electrical |electronic |civil |chemical )?engineering\b|\bcomputer\b|\bsoftware\b|\barchitecture\b/, /engineering|software/], art: [/\b(fine )?arts?\b|\bmusic\b|\bdesign\b|\bdance\b/, /\barts?\b|design/], sport: [/\bsports?\b|physical education|taekwondo/, /sports/],
      tour: [/\btourism\b|\bhotel\b/, /tourism/], etc: [/\b(chemistry|biology|physics|math(ematics)?|statistics|veterinary|agricultur\w*|nutrition|culinary|cooking|physical therapy|artificial intelligence|ai|data science|psychology|education(?! (cent|fee|cost|expense))|law|history|philosophy|media|film|beauty|cosmetic\w*|fashion|dental|dentistry|journalism|communication|marketing|accounting|finance|aviation|logistics|animation)\b(?= (tuition|major|department|program|degree|fee|scholarship|student)|\?|$|.{0,30}(tuition|major|fee))/, /$^/], med: [/\bmedical\b|\bnursing\b|\bmedicine\b|\bpharmacy\b/, /medical/], human: [/\bhumanities\b|\bbusiness\b|\beconomics\b|\bcommerce\b|\bsocial (?=science)|\bliterature\b|\btrade major\b/, /humanities|business|commerce/] } },
    area: { when: /balance|bank|fund|money|visa|how much/, is: { local: [/outside (the )?(seoul|capital)|non-capital|\bregional\b|\bprovinc\w+|countryside/], metro: [/(?<!outside (the )?|non-)\b(seoul|incheon|gyeonggi|capital(?= (area|region)))/] } },
    intake: { is: { spring: [/\bspring\b|\bmarch( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) march\b/, /spring|march 20\d\d|march (entry|intake)/], summer: [/\bsummer (semester|term|intake|entry)|\bjune( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) june\b/, /summer/], fall: [/\b(fall|autumn)\b|\bsep(t|tember)?( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start|(uni-)?application)|\b(start|enter|go|come|begin|study)(ing)?\b.{0,40}\b(in|from) sep(t|tember)?\b|\b(intake|entry|admission|start|enrol\w*)( in)? sep(t|tember)?\b/, /\bfall\b|autumn|september (entry|intake)/], winter: [/\bwinter (semester|term|intake|entry)|\bdecember( \d{4})? (semester|term|intake|entry|admission|enrol\w*|start)/, /winter/] } },
    who: { keep: true, is: { lang: [/language (school|institute|cent(er|re)|training|trainee|student)|d-?4(?!\d)/, /(?<!students and )language trainees/], degree: [/undergrad|bachelor|degree|universit(y|ies) student|d-?2(?!\d)/, /degree students/] } },
    entry: { keep: true, ask: /\b(20\d\d)\b(?=.{0,12}\b(?:intake|entry|admission|enrol|semester|spring|fall|autumn|academic|uni-(?:application|results)))|(?<=\b(?:spring|fall|autumn|intake|entry|academic year|uni-application period|uni-results(?: announced)?) (?:of |for |in )?(?:the )?)(20\d\d)\b|(?<=\b(?:start|enter|enrol|begin|go|come|study|join)\w*\b[^.?!]{0,30}\b(?:in|from) )(20\d\d)\b/g, line: /$^/g },
    year: { keep: true, ask: /\b(20\d\d)\b/g, line: /\b(20\d\d)\b/g },
    country: { keep: true, when: /topik|test|exam|round/, is: { kr: [/\bi( am|'m)?( now| currently| already| still)? in korea\b|(topik|test|exam|round).{0,44}(?<!(study|studying|study korean|learn korean|learning korean|university|universities|live|work) )\b(in|for) korea\b|\bkorea (topik|test|exam)|topik korea/, /(?<!study in )\bkorea\b/], mn: [/mongolia|ulaanbaatar|ulan bator/, /mongolia/] } }
  },
  scope: [[/: scholarships?$/, /scholar|waive|waiver|discount|reduc|\bfree\b|\boff\b|benefit|full tuition/], [/gks/, /gks|scholar|government/], [/in korea:/, /in korea|110/], [/plan to waive/, /waive|exempt|level 4/], [/f-series|issuance certificate/, /f-?\d|f-series|issuance|spouse/], [/job-seeker/, /job.?seek|d-?10|graduat|find work|\bjobs?\b/]],
  papers: /document|certificate|transcript|diploma|passport|cop(y|ies)|photo|translat|notar|apostille|balance|deposit|statement|\bform\b|letter|submit/,
  words: [], act: /^(registration|register|result|interview|announce|deadline)$/, exam: /^(test|exam)$/, degree: /^(undergraduate|bachelor|master)$/,
  docs: /document|\bdocs?\b|paperwork|\bpapers\b/, which: /\b(what|which|list)\b/, whole: /^(visa|kvac|d-?[24]\S*|uni-application|application|apply|admission|admissions|document|paperwork|paper|list|enrollment|student|submit|required?|need|bring|prepare)$/, forVisa: /\bvisa\b|\bd-?[24](?!\d)|\bkvac\b/, intake: /applications?: \d/, paperIn: /documents? (submission|registration|application)/, taking: /^(registration|register|application|uni-application)$/, paperDue: /documents?( (deadline|must arrive)|.{0,20} due).{0,70}: \d{4}/, opens: /appl|deadline|intake|(?<!certificate of )admission|enrol/, who: 'Who: ', group: (s) => s.replace(/\.$/, ''), someone: (s) => s, again: 'Documents being checked again (last checked over 90 days ago)', list: 'documents apply application required needed submit prepare document list',
  canI: /\b(can|could|do|does|is|are|should|must) (i|we|they|there|it|my)\b/, age: /^age$/, fraud: /^scam$/, make: /\b(make|get|getting|obtain|issue|apply for|renew|first|for (a|an|the|my) (new )?(residence card|arc|alien registration))\b/,
  far: /^(visa|kvac|d-\d+|extension|extend|card|arc|topik|dorm\w*|housing|scholarships?|gks|jobs?|part-time|work(ing)?|permission|permits?|internships?|insurance|bank-app|accounts?|passports?|transfer|exchange|master|leave|loan|sim-card)$/i, own: /\buni-(application|results)|admission|tuition|enrol|intake|apply-fee/i, copy: /\bcop(y|ies)\b/, copied: /(residence card|passport) cop(y|ies)/,
  versus: /^(or|vs|versus|which|one|better|best|good|compare|comparing|comparison|differences?|between|choose|choosing|choice|pick|select|recommend\w*|national|both|two|the|program|programs|course|courses|school|schools|me|think|more|than|introduce|introduction)$/, opening: /korea|abroad|universit|college|hello|^\s*(hi|hey)\b|help|\bapp\b|start|begin|can you/i, opener: /^(hello|hi|hey|i|i'm|im|i'd|am|we|he|she|you|me|my|our|son|daughter|child|student|a|an|the|this|app|want|wants|would|like|love|hope|to|study|studying|in|at|south|korea|korean|abroad|go|going|come|attend|enter|get|getting|into|university|universities|college|how|can|could|do|does|should|where|what|start|started|starting|begin|first|new|here|help|please|from|mongolia|mongolian|is|are|it|possible|for|tell|about|know|more|need|prepare|preparing|planning|plan|thinking|of|steps?|there|and|but|so|don't|not|sure|with)$/,
  tuition: 'tuition', place0: /^(korea|study|studying|abroad|recommend\w*)$/, anyCourse: /\b(which|what|list|recommend|best|cheapest|easiest|top)\b.{0,24}\b(universit|school|college|program|course)|\bstudy (in korea|abroad)\b/i, span: /how (long|many (weeks|months|terms|years))|duration/, selfWord: 'this program', masked: '[hidden number]', name: /^document: /, avg: 90, gap: 12, visa: 'visa', contact: /\b(phone-number|phone|email-address|e-?mail|contact)( details?| info(rmation)?)?( of\b| for\b| to\b|$)|how (can|do|to|should) .{0,8}contact|\bwho (can|do|should|to) .{0,6}(contact|ask|call|e-?mail)\b/, office: /^(?!.*\bgks\b).*(admission|appl(y|ication)|international|enrol|dorm|scholarship|tuition)/, reach: ['contact in the guide:'], mail: /\b(mailing|postal|shipping|street) address|\baddress (for|to) .{0,24}(document|mail|send)|(?<!e-?mail |email-)\baddress of\b|\bwhere .{0,24}\b(send|mail|post)\b/, sendTo: ['send documents to:'], tail: ': ',
};

const uniKo = (p) => splitProgramName(p).uni.ko;
const uniKey = (p, en) => (en ? splitProgramName(p).uni.en.split(/\s+/)[0].toLowerCase() : `${uniKo(p).slice(0, 2)}대`);
const courseName = (p, en) => splitProgramName(p).name[en ? 'en' : 'ko'];
const fullName = (p, en) => `${splitProgramName(p).uni[en ? 'en' : 'ko']} ${courseName(p, en)}`.trim();
const synOf = (L, w) => (Object.hasOwn(L.syn, w) ? L.syn[w] : null);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hit = (text, set) => set.some((t) => (typeof t === 'string' ? text.includes(t) : t.test(text)));
/** a 바로 뒤(gap 글자 안)에 b가 오는가. 「비자 심사 결과」도 「비자 결과」로 본다. */
function near(s, a, b, gap) {
  for (let i = s.indexOf(a); i >= 0; i = s.indexOf(a, i + 1)) { const j = s.indexOf(b, i + a.length); if (j >= 0 && j - i - a.length <= gap) return true; }
  return false;
}
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], EN_DAY = new RegExp(`\\b(${MONTHS.join('|')}) (\\d{1,2})(?:(?: to |[–-])(?:(${MONTHS.join('|')}) )?(\\d{1,2}))?, (\\d{4})`, 'gi');
/** 글에 적힌 날짜 모두. 「1월 18일부터 22일까지」, 「January 18 to 22, 2027」은 끝날도 읽는다(마지막 날까지는 지나지 않은 기간이다). */
function datesIn(s) {
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, nth = (w) => MONTHS.indexOf(w.toLowerCase()) + 1;
  return [...(s.match(/\d{4}-\d{2}-\d{2}/g) || []),
    ...[...s.matchAll(/(\d{4})년 (\d{1,2})월 (\d{1,2})일(?:부터 (?:(\d{1,2})월 )?(\d{1,2})일까지)?/g)].flatMap(([, y, m, d, m2, d2]) => [iso(y, m, d), ...(d2 ? [iso(y, m2 || m, d2)] : [])]),
    ...[...s.matchAll(EN_DAY)].flatMap(([, m, d, m2, d2, y]) => [iso(y, nth(m), d), ...(d2 ? [iso(y, nth(m2 || m), d2)] : [])])];
}
const allPast = (ds, day) => ds.length > 0 && ds.every((d) => d < day);

/** 글에 적힌 조건 값. side는 0이면 물음, 1이면 줄이다. 「2차」의 2처럼 숫자이거나 half, year 같은 갈래 이름이다. */
const valuesOf = (c, s, side) => {
  if (c.is) return Object.keys(c.is).filter((k) => c.is[k][side]?.test(s));
  const span = side && c.range ? [...s.matchAll(c.range)].flatMap(([, a, b]) => Array.from({ length: Math.max(0, Math.min(b - a + 1, 20)) }, (_, i) => String(Number(a) + i))) : [];
  return [...[...s.matchAll(side ? c.line : c.ask)].map((m) => m.slice(1).find(Boolean)), ...span];
};
/** 조건을 볼 줄(on)과 문장에 안 적혔을 때의 값(or). whole은 제목에 값이 하나면 그 글 전체가 그 값인 갈래, title은 제목의 값만 보는 갈래, up은 문장에 없는 값을 어디까지 물려받는지(1 줄, 2 제목), must는 어긋난 문장을 아예 빼는 갈래(topik이면 회차도 함께 콕 집었을 때만), many는 값을 둘 이상 모아 적은 줄이면 물은 값이 없어도 뒤로 보내지 않는 갈래(어느 계열까지 자료에 있는지 보인다), blind는 값이 안 적혔으면 빼는 줄(인문 계열로 셈한 금액을 공대의 것으로 내지 않는다), only와 none은 값이 없으면 뒤로 보낼 문장과 그 무게다. same은 콕 집은 회차나 학생의 줄에 주는 무게이고, 이런 줄은 주제어가 제목에만 있어도 답이 된다. */
const COND = {
  round: { on: (l) => !l.rounds, up: 2, none: 0.6, must: true }, topik: { up: 2, none: 0.5, same: 2.2, must: true, about: /TOPIK/i },
  term: { only: /\d원|₩\d/ }, field: { none: 0.6, many: true, blind: /(등록금|수업료|장학금)[^.]*\d원|(tuition|scholarship)[^.]*₩\d/ },
  area: { on: (l) => l.it.kind === 'rule', or: (l) => l.it.id.match(/(local|metro)$/)?.slice(1) || [] },
  intake: { on: (l) => Boolean(l.season), or: (l) => [l.season], must: true }, entry: { on: (l) => Boolean(l.entry), or: (l) => [l.entry], must: true },
  who: { on: (l) => l.split && !l.head, up: 1, same: 2 },
  year: { on: (l) => l.it.kind === 'channel', title: true, only: /$^/ },
  country: { on: (l) => /TOPIK/i.test(l.title), whole: true, only: /$^/, must: true }
};

/** 물음에 나온 PATH 밖 대학의 이름. 「전주비전대학교」처럼 PATH 대학과 앞 글자만 같은 이름도 든다. */
function otherUnis(ask, programs) {
  const own = programs.flatMap((x) => [uniKey(x, false), splitProgramName(x).uni.en.toLowerCase(), `${uniKey(x, true)} uni`, `university of ${uniKey(x, true)}`, x.id.split('-')[0]]);
  return [KO.uni, EN.uni, EN.uniCase].flatMap((re) => ask.match(re) || []).map((s) => s.trim())
    .filter((s) => !own.some((k) => s.toLowerCase().includes(k)) && !KO.notUni.test(s) && s.toLowerCase().split(/\s+/).some((w) => !EN.anyUni.test(w)));
}

/**
 * 과정이나 비자의 서류 이름을 내는 때마다 모은 것: [{ when, names }]. 이름은 자료의 것 그대로이고, 일부만 내는 서류는 누가 내는지로 따로 묶는다.
 * 확인한 지 오래되어 근거에서 빠진 서류(stale)도 이름은 따로 묶어 남긴다. 말없이 빼면 목록이 다인 것처럼 보인다.
 */
function paperList(it, stale, L, en) {
  const owner = (x) => x.title.ko.split(' · ')[0].replace(/ 서류$/, ''), by = new Map(), old = [];
  for (const d of allAskSources().filter((x) => x.id.startsWith('doc-') && x.program === it.program && owner(x) === owner(it))) {
    const ls = en ? d.lines.en : d.lines.ko, who = ls.find((s) => s.startsWith(L.who)), name = tidy(ls[0]).replace(/^[^:]+: /, '').replace(/\.$/, '');
    if (stale.has(d.id)) { old.push(name); continue; }
    const when = who ? L.someone(who.slice(L.who.length).replace(/\.$/, '')) : L.group(ls[1]);
    by.set(when, [...(by.get(when) || []), name]);
  }
  if (!by.size) return [];
  return [...by, ...(old.length ? [[L.again, old]] : [])].map(([when, names]) => ({ when: tidy(when), names }));
}

/** 물음에서 PATH 밖 대학 이름이 있던 자리. 사람이 칠 수 없는 글자라 다른 말과 섞이지 않는다. */
const AWAY = '\uE000';

let CACHE = { key: '', lines: [], words: null };
/** 근거 줄 모두. low, lowTitle은 견주는 글, about은 과정 이름을 뺀 제목, parts는 문장(지난 날짜면 past가 낮다), over는 날짜가 다 지난 글, last는 날짜가 다 지난 줄의 마지막 날, rounds는 접수 일정을 모아 적은 줄이면 줄이 따로 있는 차수들, season과 entry는 날짜가 어느 입학(학기, 연도)의 것인지, least는 「몇 급 이상」의 급수, split은 어학연수생과 학위과정 학생을 줄마다 갈라 적은 글이다. */
function linesOf(now, en) {
  const day = seoulDay(now), key = `${day}|${en}`, L = en ? EN : KO;
  if (CACHE.key === key) return CACHE;
  const lines = [], same = new Map(), low = (s) => (en ? s.toLowerCase() : s), sources = buildAskSources(now), items = sources.items, stale = new Set(sources.stale);
  const heads = new Map(items.filter((x) => x.id === `prog-${x.program}`).map((x) => [x.program, low((en ? x.lines.en : x.lines.ko).join(' '))])), headOf = (id) => heads.get(id) || '';
  for (const it of items) {
    const texts = en ? it.lines.en : it.lines.ko, raw = String((en ? it.title.en : it.title.ko) || ''), title = tidy(raw);
    if (!Array.isArray(texts) || !title) continue;
    const cut = raw.split(L.tail), about = low(it.kind === 'rule' ? raw.split(' · ')[0] : (it.kind === 'program' || it.kind === 'doc') && cut.length > 1 ? cut.slice(1).join(' ') : raw);
    const base = { it, title, lowTitle: `${low(title)}${it.id.startsWith('post-scam-') ? L.scam : ''}`, about, over: allPast(datesIn(texts.join(' ')), day), split: it.kind === 'channel' && texts.some((t, i) => i > 0 && valuesOf(L.conds.who, low(t), 1).length), head: false, origin: false, event: false };
    const turns = it.program && it.id.endsWith('-apply') ? valuesOf(L.conds.round, low(texts.filter((x) => /^.{1,40}?: /.test(x)).join('\n')), 1) : [];
    texts.forEach((text, i) => {
      const line = tidy(text), ll = low(line);
      if (!line || (en && /[가-힣]/.test(line))) return;
      same.set(ll, (same.get(ll) || 0) + 1);
      const days = datesIn(line), last = allPast(days, day) ? days.sort().at(-1) : '';
      const parts = ll.replace(/([.!?])\s+/g, '$1\n').split('\n').map((s) => {
        const ds = datesIn(s), gone = ds.length ? allPast(ds, day) : L.past.test(s);
        // 「면접 12-04, 합격 발표 12-11, 등록금 1-25」처럼 여러 일이 적힌 문장은 일마다 지났는지 본다
        const events = ds.length > 1 && s.includes(': ') ? s.split(': ').slice(1).join(': ').split(', ').filter((x) => datesIn(x).length).map((x) => ({ s: x, gone: allPast(datesIn(x), day), last: datesIn(x).sort().at(-1) })) : [];
        return { s, events, len: s.length, label: /^.{1,40}?: /.test(s) ? s.split(': ')[0] : '', past: L.done.test(s) ? W.ended : gone ? W.past : 1 };
      });
      const rounds = it.program && it.id.endsWith('-apply') && days.length && !parts.some((x) => x.label) ? turns : null;
      const least = ll.match(L.atLeast), dates = it.program && /-apply$|^docs?-/.test(it.id) && (datesIn(line).length || L.monthly.test(ll));
      lines.push({ ...base, i, line, last, rounds, season: dates ? valuesOf(L.conds.intake, headOf(it.program), 1)[0] || '' : '', entry: dates ? headOf(it.program).match(/20\d\d/)?.[0] || '' : '', least: least ? Number(least[1] || 0) : null, low: ll, parts, head: it.kind === 'channel' && i === 0, origin: it.id.startsWith('docs-visa') && i === 0, event: /^[^:]+: \d{4}-\d{2}-\d{2}[^.]*\.$/.test(ll) });
    });
    const papers = it.id.startsWith('docs-') ? paperList(it, stale, L, en) : [], words = `${L.list} ${base.lowTitle}`;
    if (papers.length) lines.push({ ...base, i: 'all', papers, last: '', rounds: null, season: '', entry: '', least: null, line: papers.map((g) => `${g.when}: ${g.names.join(', ')}.`).join(' '), low: words, parts: [{ s: words, events: [], len: 0, label: '', past: 1 }] });
  }
  for (const l of lines) l.again = same.get(l.low) > 2;
  CACHE = { key, lines, words: null };
  return CACHE;
}

/** 띄어 쓰지 않은 말을 자료의 낱말로 나눈다: 「원광대장학금조건뭐예요」 → 「원광대 장학금 조건 뭐예요」. 자료에 그대로 있는 말(입학허가서)은 두고 본다. */
function spread(q, L, data, unis) {
  const wordRe = () => {
    const key = unis.join('|');
    if (data.words?.key === key) return data.words.re;
    const seen = new Map();
    for (const l of data.lines) for (const x of new Set(`${l.low} ${l.lowTitle}`.split(/[^가-힣]+/).map((v) => L.trim(v)))) if (x.length > 1 && x.length < 9) seen.set(x, (seen.get(x) || 0) + 1);
    const words = [...unis, ...L.words, ...Object.keys(L.syn), ...[...seen].filter(([x, n]) => n > 2 && !L.verb.test(x)).map(([x]) => x)];
    data.words = { key, re: new RegExp([...new Set(words)].sort((a, b) => b.length - a.length).map(esc).join('|'), 'g') };
    return data.words.re;
  };
  return q.split(/\s+/).map((w) => {
    if (w.length < 5 || !/[가-힣]{4}/.test(w)) return w;
    const heads = w.length > 6 ? [w, w.slice(0, -2), w.slice(0, -3)] : [w];
    if (data.lines.some((l) => heads.some((s) => l.low.includes(s)))) return w;
    return (w.match(wordRe()) || []).length > 1 ? w.replace(wordRe(), ' $& ') : w;
  }).join(' ');
}

/**
 * 물음을 주제어로 나눈다. 하나는 { w: 낱말, set: 이 가운데 하나만 맞아도 되는 말, n: 맞는 줄 수, soft: 흔한 말, says: 이어진 낱말을 볼 글자 }이다.
 * 자료에 없는 낱말은 붙여 쓴 말(원서접수)이거나 끝말이 붙은 말(접수하려는데)일 수 있어 띄어 보고 앞부분으로도 찾는다. 그래도 없으면 n이 0인 모르는 말로 남긴다.
 */
function terms(q, L, { keys, branch }, all) {
  const count = (set) => all.reduce((n, l) => n + (hit(l.low, set) ? 1 : 0), 0), out = [];
  const add = (w, set, verb = false) => { if (!out.some((t) => t.w === w)) out.push({ w, set, n: count(set), verb }); };
  for (const word of String(q).replace(/[?？!.,()「」"“”‘’]/g, ' ').split(/\s+/)) {
    const raw = L.en ? word.toLowerCase() : word;
    if (!raw || raw.length > 60) continue; // 띄어 쓰지 않은 긴 글은 찾을 낱말이 아니다
    if (synOf(L, raw)) { add(raw, synOf(L, raw)); continue; }
    const w = (!L.en && raw.match(L.soft)?.[1]) || L.trim(raw);
    if (L.verb.test(raw) || L.stop.has(w) || L.stop.has(raw) || L.stop.has(L.stem(raw)) || w.length < 2 || keys.some((u) => w.startsWith(u)) || branch(w)) continue;
    if (synOf(L, w)) { add(w, synOf(L, w)); continue; }
    const set = synOf(L, w.toLowerCase()) || [L.en ? new RegExp(`\\b${esc(w)}${w.length < 6 ? '(s|es)?\\b' : ''}`) : w];
    if (count(set)) { if (!L.count.test(w) || L.en) add(w, set); continue; }
    if (L.count.test(w)) continue;
    if (L.vital.test(w)) { add(w, set); continue; }
    const spaced = !L.en && w.length > 2 ? [new RegExp([...w].map(esc).join(' ?'))] : null;
    if (spaced && count(spaced)) { add(w, spaced); continue; }
    const loose = L.loose.test(raw), noun = raw.match(L.noun)?.[1];
    let found = noun && (synOf(L, noun) || count([noun])) ? noun : '';
    for (let n = raw.length - 1; !found && n >= L.least(raw.length); n--) { const s = raw.slice(0, n); if (synOf(L, s) || count([L.en ? new RegExp(`\\b${esc(s)}[a-z]{0,4}\\b`) : s])) found = s; }
    if (found) { if (!L.stop.has(found) && !branch(found) && !(!L.en && L.verb.test(found))) add(found, synOf(L, found) || [found], loose && found !== noun && !synOf(L, found)); } else if (!loose) add(w, set);
  }
  return out.map((t) => ({ w: t.w, set: t.set, n: t.n, soft: t.verb || L.soft.test(t.w), grade: L.gradeWord.test(t.w), says: [t.w, ...t.set.filter((x) => typeof x === 'string')] }));
}

/**
 * [묻는 말, 같은 문장에 먼저 적은 사정, 딴 문장]. 「저 24살이에요. 나이 제한 있어요?」는 물음표가 붙은 문장이, 물음표가 없으면 언제, 얼마를 묻는 문장이나 마지막 문장이 묻는 말이다.
 * 「합격했는데 등록금 언제 내요?」는 「~는데」 뒤가 묻는 말이다. 뒤에 찾을 낱말이 없으면(bare, 「~라던데 맞아요?」) 나누지 않는다.
 */
function asking(s, L, bare) {
  const full = (x) => x.trim(), all = s.split(/(?<=[?？!])\s*|(?<=(?:[가-힣a-z]{2}|\uE000|[a-z]-\d{1,2}|[가-힣]\))\s?[.。])\s+|(?<=[a-z가-힣]\s?\d{1,4}[.。])\s+(?!\d{1,2}[.])|(?<=[어아해돼되에예고든지네데와워져셔여겨켜춰줘봐써쳐세나까]요|니다)\s+(?!아니면|혹은|또는)(?=\S+\s+\S)|\n+/i).filter(full);
  const marked = all.filter((x) => /[?？]\s*$/.test(x)), shaped = all.filter((x) => L.asks.some((f) => f.ask.test(x))), on = [marked, shaped, all.slice(-1)].find((x) => x.length) || [];
  if (on.length < all.length && bare(on.join(' '))) return [s, '', ''];
  const cut = on.map((x) => { const c = x.split(/(?<=(?:[았었했됐됬렸졌왔갔냈났샀봤셨겼켰혔쳤섰탔잤뺐폈였뒀줬웠있없]는|던)데),?\s+|,\s+(?=(?:how|what|when|where|which|who|why|can|could|do|does|did|is|are|am|should|will|would|may)\b)|(?<=^[^?]{8,}),?\s+(?=(?:(?:but|and|so) )?(?:i|we) (?:still )?(?:do ?n['o]?t|don.t|dont|have no idea|am not sure|wonder|want to know|would like to know|need to know) (?:know |about )?(?:when|how|what|where|which|if)\b)|(?<=^(?:i|my|we)\b[^?]{8,})\s+(?=(?:can|could|do|should) i\b|(?:how|what|when|where|which) (?:much|many|long|is|are|do|does|can|will|should)\b)/i).filter(full); return c.length > 1 && !bare(c.at(-1)) ? [c.at(-1), c.slice(0, -1).join(' ')] : [x, '']; });
  return [cut.map((c) => c[0]).join(' '), cut.map((c) => c[1]).join(' '), all.filter((x) => !on.includes(x)).join(' ')];
}

/** 물음 읽기: 어느 과정을, 무엇을, 어떤 조건으로, 어떤 꼴로 묻는가. */
function readAsk(q, { L, en, programs, p, data }) {
  const all = data.lines, keys = [...new Set(programs.map((x) => uniKey(x, en)))];
  let ask = q;
  // 고른 과정 이름으로 시작하는 질문(보기 질문이 그렇다)은 「이 과정」으로 찾는다. 보이는 질문은 쓴 그대로 둔다.
  if (p && q.startsWith(fullName(p, en))) ask = `${L.selfWord}${q.slice(fullName(p, en).length).replace(/^\s*(은|는)/, '은')}`;
  ask = ask.replaceAll(L.masked, ' ').replace(/(?<=[a-z])’(?=[a-z])/gi, "'").replace(/\bchonbuk\b/gi, 'Jeonbuk');
  for (const [from, to] of L.early) ask = ask.replace(from, to);
  // PATH에 없는 대학 이름은 먼저 표시(AWAY)로 바꾼다. 남겨 두면 「전주비전대학교」가 전주대로 읽힌다
  for (const s of otherUnis(ask, programs)) ask = ask.replaceAll(s, ` ${AWAY} `);
  // 「JBNU」, 「전북 대학교」처럼 달리 쓴 대학 이름을 자료의 이름으로 맞춘다. 한국어 물음에 영어로 적은 이름도 같다
  for (const x of programs) {
    const short = uniKo(x).slice(0, 2);
    ask = ask.replace(new RegExp(`(?<![a-z])(${esc(x.id.split('-')[0])}u?|${esc(splitProgramName(x).uni.en)})(?![a-z])`, 'gi'), en ? splitProgramName(x).uni.en : `${uniKo(x)} `).replace(new RegExp(`${short}\\s+대`, 'g'), `${short}대`);
    if (en) ask = ask.replace(new RegExp(`${short}대(학교)?`, 'g'), ` ${splitProgramName(x).uni.en} `);
  }
  if (en) ask = ask.replace(L.city, ' '); else ask = ask.replace(/(?<![a-z])(gks|kvac|topik|uway|pbt|ibt)(?![a-z])/gi, (m) => m.toUpperCase());
  // 「전북대 아니고 전주대」는 앞의 것을 버리고 뒤에 댄 것으로 읽는다. 뒤에 대학 이름이 없으면 바로 앞 낱말만 버린다
  const no = ask.match(L.not(keys));
  if (no) {
    const tail = ask.slice(no.index + no[0].length), moved = !en && keys.some((k) => tail.includes(k));
    ask = `${moved ? keys.reduce((s, k) => s.replaceAll(k, ' '), ask.slice(0, no.index)) : ask.slice(0, no.index)} ${tail}`;
  }
  const places = [AWAY, ...keys.map(esc)].join('|');
  ask = ask.replace(L.left(places), ' ');
  if (!en) ask = spread(ask, L, data, programs.flatMap((x) => [uniKo(x), uniKey(x, en)]));
  ask = ask.replace(/(?<![a-z\d-])([c-h])-?(\d{1,2}(?:(?<=d-?4)-[2-9]|(?<=d-?2)-[5-9])?)(?![\d.%])/gi, (m, a, n) => `${a.toUpperCase()}-${n}${en ? '' : ' '}`);
  for (const [from, to] of L.phrase) ask = ask.replace(from, to);
  if (L.scholar.test(ask)) ask = ask.replace(L.notGrade, ' ');
  // 묻는 말이 먼저이고, 먼저 적은 사정(같은 문장, 딴 문장)은 묻는 말에 없는 것만 채운다. 「전북대에 합격했어요. 원광대 등록금 얼마예요?」는 원광대를,
  // 「D-2예요. 부모님 C-3 비자 서류요」는 C-3을 묻는 말이다. 묻는 말이 대학 이름을 대고 무엇을 묻는지도 말했으면 사정에서는 급수, 차수 같은 조건만 읽는다
  const known = (s) => terms(s, L, { keys, branch: () => false }, all).filter((t) => t.n || L.vital.test(t.w)), unisIn = (s) => [AWAY, ...keys].filter((k) => s.includes(k)), namesUni = (s) => unisIn(s).length > 0;
  const plain = (s) => programs.reduce((x, y) => x.replace(new RegExp(esc(courseName(y, en)), 'gi'), ' '), s.replace(L.course, ' '));
  const bare = (s) => !known(plain(s)).some((t) => (!t.soft && !L.branch.test(t.w)) || ((L.act.test(t.w) || L.taking.test(t.w)) && (namesUni(s) || ((L.failed.test(text) || L.ug.test(s) || L.lang.test(s)) && L.asks.some((f) => f.day && f.ask.test(s))))));
  const text = en ? ask.toLowerCase() : ask, [head, ...sides] = asking(text, L, bare), subject = L.forVisa.test(head) || known(head).some((t) => L.entity.test(t.w));
  const wipe = (s, res) => res.reduce((x, re) => x.replace(new RegExp(re.source || re, 'gi'), ' '), s), uniNames = [AWAY, ...keys.map(esc)].join('|'), asks = (k) => Object.values(L.conds[k].is || { x: [L.conds[k].ask] }).map(([a]) => a), levels = [L.lang, L.ug, L.gr];
  // 사정 한 문장에 대학이 둘이면 대학마다 나눠 읽는다. 「전주대 1차 붙었는데 원광대 2차 볼 거예요. 전주대 등록금은요?」의 2차는 원광대의 차수다
  const heads = unisIn(head), clauses = (s) => (unisIn(s).length > 1 ? s.split(new RegExp(`(?=${uniNames})`)) : [s]);
  // 떨어진 대학은 묻는 대학이 아니다. 다만 묻는 말에 딴 대학이 없고 다른 차수나 다시 내는 것을 물으면 그 대학의 일이다(「전주대 2차 떨어졌는데 3차 지원할 수 있어요?」)
  const again = !heads.length && unisIn(sides.join(' ')).length === 1 && (valuesOf(L.conds.round, head, 0).length > 0 || L.retry.test(q));
  const elsewhere = (s) => heads.length && namesUni(s) && !unisIn(s).some((k) => heads.includes(k));
  const parts = [head, ...sides.map((side) => side.split(/(?<=[.。!?？])\s+/).flatMap(clauses).map((s) => wipe(s, [L.docs, // 이미 낸 서류
    ...(L.failed.test(s) ? [L.gks, ...asks('round'), ...(again ? [] : [uniNames, ...levels])] : elsewhere(s) ? asks('round') : []), // 떨어진 대학, 물은 대학이 아닌 곳의 차수
    ...(L.since.test(s) ? [...asks('intake'), ...asks('entry'), ...asks('year')] : []), // 이미 온 때
    ...(L.did.test(s) ? [L.extend, L.change] : []), // 이미 한 연장과 변경
    ...(namesUni(head) ? [uniNames, L.gks, ...(namesUni(s) ? levels : [])] : subject ? [AWAY, L.gks] : [])])).join(' '))]; // 묻는 말이 따로 댄 것
  const [, before] = parts, full = parts.join(' '), low = namesUni(head) ? head : full, clean = head.replace(/[?？!.\s]+$/, '');
  const told = (read) => { for (const s of parts) { const v = s ? read(s) : []; if (v.length) return v; } return []; };

  // 묻는 꼴. 꼴이 없어도 「토픽 접수」처럼 일 이름으로 짧게 묻거나 그 말로 끝맺으면 날짜 물음이다
  const shapes = (s) => L.asks.filter((f) => f.ask.test(f.all ? text : s));
  let forms = shapes(clean);
  if (!forms.length && before) forms = shapes(before);
  const marks = clean.split(/\s+/);
  if (!forms.length && (marks.length < 5 && L.event.test(clean) && !L.canI.test(clean) || L.eventEnd.test(marks.at(-1)) && !L.canI.test(clean))) forms = L.asks.filter((f) => f.day).slice(-1);
  const dated = forms.some((f) => f.day);

  // 콕 집어 말한 조건: [갈래 이름, 식, 물은 값]. 주제에서는 뺀다(「2차」, 「한 학기」는 무엇을이 아니라 어느 것을 묻는 말이다)
  const wants = Object.entries(L.conds).filter(([, c]) => !c.when || c.when.test(low)).map(([k, c]) => [k, c, told((s) => valuesOf(c, s, 0))]).filter(([, , v]) => v.length);

  // 어느 과정: 이름을 댄 대학, 「이 과정」, 어학당이나 학부 같은 단계
  const uni = told((s) => { const own = programs.filter((x) => s.includes(uniKey(x, en))); return own.length ? own : s.includes(AWAY) ? [AWAY] : []; }), away = uni[0] === AWAY, lean = subject && !namesUni(head), named = away || lean ? [] : uni;
  // 신입생은 어학당에도 있다. 단계를 말로 안 적었으면 비자 번호가 단계다(「원광대 D-2 등록금」은 학부의 것)
  // 사정에 적은 단계는 물은 대학에 그 단계가 있을 때만 읽는다(「어학당 다녀요. 전주대 등록금은요?」, 전주대에는 어학당 과정이 없다)
  const paired = (s) => !namesUni(head) && s.split(/(?<=[.。!?？])\s+/).some((x) => namesUni(x) && (L.lang.test(x) || L.ug.test(x)));
  const there = (s, v) => v.filter((x) => s === head || !named.length || paired(s) || named.some((y) => (y.level === 'language') === (x === 'language' || x === 'D-4')));
  const said = told((s) => there(s, L.lang.test(s) || (named.length && L.bareLang?.test(s)) ? [L.degreeOnly.test(s) ? 'both' : 'language'] : L.ug.test(s) || valuesOf(L.conds.field, s, 0).length ? ['ug'] : []))[0], level = said === 'both' ? '' : said || '';
  const code = told((s) => { const a = L.d2.test(s), b = L.d4.test(s); return there(s, a && b ? ['both'] : a ? ['D-2'] : b ? ['D-4'] : []); })[0], studyVisa = code === 'both' ? '' : code || { ug: 'D-2', language: 'D-4' }[level] || '';
  const stage = level || (said ? '' : { 'D-2': 'ug', 'D-4': 'language' }[studyVisa] || ''), fits = (x) => !stage || (x.level === 'language') === (stage === 'language');
  // 과정 이름을 끝까지 적었으면 그 과정만 본다. 「한국문화교육센터」처럼 하나뿐인 이름은 대학 이름을 줄여 써도 그 과정이다
  const has = (s) => full.includes(en ? s.toLowerCase() : s), course = (x) => courseName(x, en);
  const sole = (x) => course(x).length > 4 && programs.filter((y) => course(y) === course(x)).length === 1;
  const whole = named.filter((x) => has(fullName(x, en)) || (sole(x) && has(course(x))));
  // PATH에 없는 것을 물었나: 다른 대학이면 name, 이름을 댄 대학에 없는 단계나 전형이면 level, 대학원이나 편입, PATH 대학이 없는 지역이면 kind
  const noLevel = (!L.gks.test(low) && (L.missing.test(head) || (!level && L.missing.test(full)))) || L.track.test(full), noPlace = !uni.length && L.place.test(low);
  const mail = L.mail.test(low) && !L.forVisa.test(low) && !L.gks.test(low);
  let focus = null, absent = away ? 'name' : (noLevel && named.length) ? 'level' : noLevel || noPlace ? 'kind' : '';
  if (named.length && !absent) {
    focus = named.filter((x) => (whole.some((y) => uniKey(y, en) === uniKey(x, en)) ? whole.includes(x) : fits(x))).map((x) => x.id);
    if (!focus.length) { absent = 'level'; focus = null; }
  } else if (p && !absent && (L.self.test(low) || ((mail || (L.contact.test(clean) && L.office.test(clean))) && !L.across.test(low) && fits(p)))) { // 보낼 곳과 문의처는 고른 과정의 것만 답이다
    // 「이 대학 어학당」은 그 대학의 다른 과정을 묻는 말이다
    const peers = fits(p) || !L.selfUni.test(low) ? [p] : programs.filter((x) => uniKey(x, en) === uniKey(p, en) && fits(x));
    if (peers.length) focus = peers.map((x) => x.id); else absent = 'level';
  }
  // 비자, GKS, 토픽을 물으며 다니거나 붙은 대학을 사정으로 적었으면 그 과정을 고른 것으로 친다
  const near = lean ? uni.filter(fits).find((x) => stage || x.level !== 'language') || null : null;

  // 무엇을: 과정 이름은 범위를 정하는 데만 쓰고 주제로 세지 않는다. 대학을 대지 않았으면 학부, 대학원도 가벼운 주제어다
  const strip = (s) => {
    let topic = s.replace(L.course, ' ');
    for (const [, c] of wants) if (!c.keep) topic = topic.replace(new RegExp(`(?:${(c.is ? Object.values(c.is).map(([a]) => a) : [c.ask]).map((a) => a.source).join('|')})${L.after}`, 'gi'), ' ');
    if (L.scholar.test(low) && !L.gks.test(low)) topic = topic.replace(L.noGrade, ' '); else if (focus) topic = topic.replace(L.fresh, ' ');
    for (const x of whole) for (const name of [fullName(x, en), ...(sole(x) ? [course(x)] : [])]) topic = topic.replace(new RegExp(esc(name), 'gi'), ' ');
    return topic;
  };
  const cut = (namesUni(head) ? [head, '', ''] : parts).map(strip);
  // 앞에 적은 사정의 낱말은 거들기만 한다: 맞으면 더하고 없어도 깎지 않는다. 묻는 말에 찾을 낱말이 없으면(「등록금 알려 주세요. 감사합니다」) 모두 같은 무게로 본다
  const words = (branch) => {
    const [on, by, rest] = cut.map((s) => terms(s, L, { keys, branch }, all));
    if (!on.some((t) => t.n && !t.soft)) return terms([cut[2], cut[1], cut[0]].join(' '), L, { keys, branch }, all);
    const out = [...on], add = (ts, soft) => { for (const t of ts) if (t.n && !out.some((x) => x.w === t.w)) out.push({ ...t, soft: soft || t.soft, aside: true }); };
    add(by, false); add(rest, true);
    return out;
  };
  let ts = words((w) => L.branch.test(w) && (named.length > 0 || !L.degree.test(w))).map((t) => (L.degree.test(t.w) ? { ...t, soft: true } : t));
  // 날짜를 물으면 접수, 발표 같은 일이 주제이고 「시험」은 그 앞에 붙는 이름이다
  if (dated && ts.some((t) => L.act.test(t.w) && !t.aside)) ts = ts.map((t) => ({ ...t, soft: t.aside || L.exam.test(t.w) || (t.soft && !L.act.test(t.w)) }));
  // 무엇의 값인지 적지 않고 얼마인지만 물으면 등록금이다(「어학당 얼마예요?」)
  if (!ts.length && forms.some((f) => f.coin) && !wants.some(([k]) => k === 'topik' || k === 'country')) ts = terms(L.tuition, L, { keys, branch: () => false }, all);
  // 어느 과정에 갈지만 말했으면 그 단계의 과정을(「한국어 배우고 싶은데 어디가 좋아요?」), 어학당이 몇 주인지 물으면 그 길이를, 단계도 없이 유학 가고 싶다거나 어느 대학이 있는지 물으면 PATH가 다루는 과정을 보인다
  const vague = (more) => ts.every((t) => L.degree.test(t.w) || L.place0.test(t.w) || (more && L.count.test(`1${t.w}`))), free = !named.length && wants.every(([k]) => k === 'who') && !L.gks.test(low) && !L.scholar.test(low);
  const each = text.toLowerCase().split(/[\s?？!.,~()]+/).filter(Boolean), about = named.length > 0 && each.every((w) => keys.some((k) => w.startsWith(k)) || [L.opener, L.versus, L.branch, L.lang, L.ug].some((re) => re.test(w) || re.test(L.trim(w))));
  if (about) { ts = []; forms = []; } // 「전북대 유학 어떻게 준비해요?」, 「전북대랑 전주대 중에 어디가 좋아요?」
  const said0 = q.toLowerCase().split(/[\s?？!.,~()]+/).filter(Boolean), start = L.opening.test(q) && said0.every((w) => L.opener.test(w)); // 첫마디: 「유학 가고 싶은데 어떻게 해요?」, 「뭘 도와줄 수 있어요?」
  const overview = start ? 'start' : !free ? '' : level === 'language' && L.span.test(low) && vague(true) ? 'span' : !forms.every((f) => f.aim) || !vague(false) ? '' : level ? 'list' : (ts.length ? !p : L.anyCourse.test(q)) ? 'path' : '';
  if (!ts.length && level && !named.length) ts = words(() => false);
  // 서류를 언제까지 내는지 물으면 원서 접수 기간도 답이다. 원서와 함께 받는 과정은 서류 마감을 따로 적지 않는다. 따로 적은 과정은 그 줄만 답이다
  const turn = wants.find(([k]) => k === 'round'), due = (l) => (focus || (p ? [p.id] : [])).includes(l.it.program) && l.season && L.paperDue.test(l.low) && (!turn || valuesOf(turn[1], l.low, 1).some((x) => turn[2].includes(x)));
  const papersDue = dated && L.docs.test(low) && all.some(due);
  // 떨어졌다는 말은 사정이다. 비자가 거절된 일은 앱이 답하지 않는 일이라 남긴다
  if (!L.forVisa.test(low)) ts = ts.filter((t) => t.n || !L.failed.test(t.w));
  if (papersDue && L.paperIn.test(low)) ts = ts.filter((t) => !L.taking.test(t.w));
  if (dated && L.docs.test(low) && !papersDue) ts = ts.map((t) => (t.soft || L.docs.test(t.w) ? { ...t, set: [...t.set, L.intake] } : t));
  // 「외국인등록증 만들 때 필요한 서류」처럼 만드는 법을 물으면 서류라는 말은 거들기만 한다. 서류 이름을 모르면 그 일의 안내라도 보인다
  if (L.make.test(low) && ts.some((t) => t.n && !t.soft && t.n <= W.rare)) ts = ts.map((t) => (L.docs.test(t.w) ? { ...t, soft: true } : t));
  // 대학의 전화번호나 이메일을 물으면 요강의 문의처 줄만, 서류를 보낼 주소를 물으면 보낼 곳 줄만 본다. 그 과정에 문의처 줄이 없으면 주제를 비워 과정 소개를 보인다(다른 기관의 번호를 내지 않는다)
  const only = (set) => [{ w: '', set, n: 1, soft: false, says: [] }];
  const atDesk = L.contact.test(clean) && (focus || L.office.test(clean)), reach = mail ? L.sendTo : L.reach, desk = (l) => (focus ? focus.includes(l.it.program) : l.it.program) && hit(l.low, reach);
  const deskOnly = Boolean((mail || atDesk) && all.some(desk));
  if (deskOnly) ts = only(reach); else if (atDesk && focus) ts = [];
  // 「얼마예요?」처럼 꼴만 있는 물음은 그 꼴의 줄을, 「111회」처럼 조건만 있는 물음은 그 조건이 적힌 줄을 찾는다
  const shape = forms.find((f) => !f.way), shapeOnly = !ts.length && Boolean(shape) && !atDesk, number = wants.find(([, c]) => c.line);
  if (shapeOnly) ts = only([shape.is]); else if (!ts.length && !forms.length && number) ts = only([{ test: (s) => valuesOf(number[1], s, 1).some((x) => number[2].includes(x)) }]);
  ts = ts.map((t) => (/^f-\d/i.test(t.w) ? { ...t, set: [...t.set, L.series], n: all.filter((l) => hit(l.low, [...t.set, L.series])).length } : t));
  const coded = (t) => /^d-[24]$/i.test(t.w);
  if (!head.includes(L.visa) && focus && ts.some((t) => t.n && !t.soft && !coded(t))) ts = ts.filter((t) => !coded(t));
  else if (!head.includes(L.visa) && ts.some((t) => t.n && !t.soft && t.n <= W.rare && !coded(t))) ts = ts.map((t) => (coded(t) ? { ...t, soft: true } : t));
  if (ts.some((t) => L.fraud.test(t.w))) forms = forms.filter((f) => f.aim || f.day || f.coin);
  if (ts.some((t) => L.fraud.test(t.w))) ts = ts.map((t) => (L.fraud.test(t.w) ? { ...t, soft: false, aside: false } : { ...t, soft: true, aside: true }));
  // 급수별 장학금이 없는 과정의 장학금을 물으면 급수는 사정일 뿐이다(「이 과정은 한국어 급수 장학금이 없어요」가 답이다)
  const its = focus || (p && !L.across.test(low) && fits(p) ? [p.id] : null);
  if (its && L.scholar.test(low) && !L.gks.test(low) && !all.some((l) => l.least !== null && its.includes(l.it.program))) ts = ts.filter((t) => !t.grade && !/토픽|topik/i.test(t.w));
  if (ts.length && ts.every((t) => t.soft)) ts = ts.map((t) => ({ ...t, soft: false }));

  // 비자: 물은 번호가 D-2, D-4가 아니거나 「관광 비자」처럼 다른 비자면 other, 한국 안에서 하는 연장이나 변경이면 stay
  const visa = told((s) => { const c = [...s.matchAll(L.code)].map((m) => [m[1].toUpperCase(), m[2]]); return c.length || L.otherVisa.test(s) ? [c] : []; })[0] || null, codes = visa || [];
  const other = visa && !codes.some(([a, n]) => a === 'D' && /^[24]$/.test(n)) ? codes : null;
  // 「비자 연장했어요. 등록금 언제 내요?」는 연장을 묻는 말이 아니다. 딴 문장의 연장은 묻는 말이 비자나 서류일 때만 본다
  // 어학연수생과 학위과정 학생을 갈라 적은 글은, 어느 쪽인지 말로 안 적었으면 물은 과정이나 고른 과정으로 읽는다
  const kinds = new Set(stage ? [stage] : programs.filter((x) => (focus || (p ? [p.id] : [])).includes(x.id)).map((x) => x.level));
  if (!other && kinds.size === 1 && !wants.some(([k]) => k === 'who')) wants.push(['who', L.conds.who, [kinds.has('language') ? 'lang' : 'degree']]);
  const staying = (s) => [L.extend, L.change].find((re) => re.test(s)), onVisa = ts.every((t) => t.soft || t.aside || L.docs.test(t.w) || L.whole.test(t.w) || L.balance.test(t.w));
  const stay = L.abroad.test(low) ? null : staying(head) || (onVisa && staying(low)) || null;
  // 급수: 「3급이었는데」, 「3급에서」처럼 지난 급수는 빼고 읽는다. 그래도 둘이면 어느 것인지 모르니 급수별 기준을 적은 줄에 맡긴다
  const grades = told((s) => { const read = (x) => [...new Set([...x.matchAll(L.grade)].map((m) => m[1]))], sure = s.replace(L.aimGrade, ' '), now = read(sure.replace(L.wasGrade, ' ')), g = [now, read(sure).slice(-1), read(s).slice(-1)].find((x) => x.length) || []; return g.length || !L.noGrade.test(s) ? g : ['0']; });
  // 서류를 통째로 묻는가. 번역, 아포스티유, 장학금처럼 딴 주제가 함께 있으면 아니다
  const listAsk = L.docs.test(low) && (!dated || L.which.test(low)), papers = listAsk && !other && !L.gks.test(low) && !forms.some((f) => f.aim) && ts.every((t) => t.soft || L.docs.test(t.w) || L.whole.test(t.w)) ? (L.forVisa.test(low) ? 'visa' : 'school') : '';
  const entries = dated || L.opens.test(low) ? wants.filter(([k]) => k === 'intake' || k === 'entry') : [];
  const far = absent || L.own.test(head) ? [] : ts.filter((t) => !t.aside && L.far.test(t.w));
  return { low, far, forms, dated, mixed: said === 'both' || new Set((focus || []).map((id) => id.split('-')[0])).size > 1, focus, near, absent, fits, overview: absent ? '' : overview, across: !focus && L.across.test(low), ts, shapeOnly, desk: deskOnly ? desk : null, wants, entry: entries, due: papersDue ? due : null, codes, other, stay, studyVisa, grade: grades.length === 1 ? Number(grades[0]) : NaN, listAsk, papers };
}

/** 근거 항목을 앱 안에서 어디로 여는가. 화면 이름은 ask-sources의 screen(univDetail/id, post/id, path/id)이다. */
function goOf(it) {
  const sc = String(it.screen || '');
  if (sc.startsWith('univDetail/')) return { action: 'univOpen', id: sc.slice(11) };
  if (sc.startsWith('post/')) return { action: 'postOpen', id: sc.slice(5) };
  if (sc === 'path' || sc.startsWith('path/')) return { action: 'nav', page: 'path' };
  if (it.program) return { action: 'univOpen', id: it.program };
  return null;
}
const PART = /-(apply|costs|scholarship)$|^docs-/;
const show = ({ it, i, line, title, papers = null }, score) => ({ key: `${it.id}#${i}`, item: it.id, kind: it.kind, program: it.program, line, papers, title, score, checked: it.checked || '', src: it.source || '', go: goOf(it) });

/** 줄마다 점수를 매기는 함수를 짓는다. 답이 못 되는 줄은 0이다. */
function scorer(ask, { L, programs, p, rules, all }) {
  const { low, forms, dated, focus, fits, across, ts, shapeOnly, desk, wants, codes, other, stay, grade, listAsk } = ask, N = all.length;
  const turn = wants.find(([k]) => k === 'round')?.[2] || [];
  const w = ts.map((t) => (t.n ? Math.log((N + 1) / (1 + t.n)) : W.unknown) * (t.aside ? (t.soft ? W.aside : W.before) : t.soft ? W.soft : 1)), sum = (on) => on.reduce((a, x, k) => a + (x && !ts[k].aside ? w[k] : 0), 0), total = sum(w) || 1;
  const hard = (on) => on.filter((x, k) => x && !ts[k].soft).length, core = (on) => on.filter((x, k) => x && !ts[k].soft && !ts[k].aside).length, need = ts.filter((t) => !t.soft && !t.aside).length, known = ts.filter((t) => t.n && !t.soft && !t.aside).length;
  const musts = forms.filter((f) => f.must), both = musts.every((f) => f.coin) && forms.some((f) => f.day), orDay = (s) => both && forms.some((f) => f.day && f.is.test(s)), fit = (s) => (forms.length ? forms.filter((f) => f.is.test(s)).length / forms.length : 1), noShape = forms.some((f) => f.sure) ? W.noSureShape : W.noShape;
  // 나란히 쓴 두 낱말(비자 결과, 외국인등록 기간)이 자료에서도 나란하면 앞세운다
  const pairs = ts.slice(1).flatMap((t, k) => ts[k].says.flatMap((a) => t.says.map((b) => [a, b])));
  for (const f of forms) for (const b of f.says || []) for (const a of ts.at(-1).says) pairs.push([a, b]);
  // 어느 비자, 어느 지역: 물음에 적은 것이 먼저이고, 없으면 이름을 댄 과정이나 고른 과정의 것이다
  const own = focus ? programs.filter((x) => focus.includes(x.id)) : p ? [p] : [], mainOwn = own.find((x) => x.id === p?.id) || (new Set(own.map((x) => x.visa)).size === 1 ? own[0] : null);
  const visaAsk = ask.studyVisa || mainOwn?.visa, areaAsk = wants.find(([k]) => k === 'area')?.[2][0];
  const fin = areaAsk || mainOwn?.visa === visaAsk ? financeRule(rules || [], visaAsk, areaAsk || mainOwn?.region) : null;
  const anyUg = programs.some((x) => x.level !== 'language' && ask.fits(x)); // 어학당만 물었으면 「장학금이 없어요」도 답이다
  const gks = L.gks.test(low), papers = L.papers.test(low), forVisa = L.forVisa.test(low) && (!focus || (papers && low.includes(L.visa))), names = ts.filter((t) => t.n && L.entity.test(t.w));
  const making = L.make.test(low) && !L.copy.test(low), scope = L.scope.filter(([, re]) => !re.test(low)).map(([re]) => re);
  // 다른 비자의 서류나 잔고를 물으면 그 비자가 적힌 줄만 답이 된다. D-2와 D-4의 목록과 금액은 답이 아니다
  const ofCode = ([a, n], s) => new RegExp(`(?<![a-z])${a}-?${n}(?!\\d)`, 'i').test(s) || (a === 'F' && L.series.test(s)), ofOther = (s) => other.some((c) => ofCode(c, s)) || (!other.length && L.otherVisa.test(s));
  const strict = Boolean(other) && (L.docs.test(low) || L.balance.test(low) || musts.length > 0);
  // 물은 급수가 채우는 「몇 급 이상」 가운데 가장 높은 것
  const best = new Map();
  for (const l of all) if (l.least !== null && l.least <= grade) best.set(l.it.id, Math.max(best.get(l.it.id) ?? -1, l.least));
  const entry = (!Number.isNaN(grade) || L.noGrade.test(low)) && L.opens.test(low) && !L.scholar.test(low);
  const graded = (l) => l.least !== null && !Number.isNaN(grade), met1 = (l, s, t) => (t.grade && graded(l) ? best.get(l.it.id) === l.least : hit(s, t.set));
  /** 이 문장이 콕 집은 조건에 맞는가. 맞으면 앞세우고 어긋나면 뒤로 보내거나 뺀다. */
  const condOf = (l, s) => wants.reduce((v, [k, c, want]) => {
    const { on, or, whole, title, up = 0, must, many, blind, only, none, same = W.cond, about } = COND[k];
    if (about && !about.test(l.title)) return 0;
    if (on && !on(l)) return v;
    const top = whole || title ? [...new Set(valuesOf(c, l.lowTitle, 1))] : [], said = top.length === 1 ? top : title ? [] : [s, ...[l.low, l.lowTitle].slice(0, up)].map((x) => valuesOf(c, x, 1)).find((x) => x.length) || [], has = said.length || !or ? said : or(l).filter(Boolean);
    if (!has.length) return v * (blind?.test(l.low) && !valuesOf(c, l.low, 1).length ? 0 : !only || only.test(s) ? none || W.noCond : 1);
    if (has.some((x) => want.includes(x))) return v * (c.range && !want.some((x) => new RegExp(`(?<!\\d)${x}(?!\\d)`).test(`${l.low} ${l.lowTitle}`)) ? 1 : same);
    return v * (must === true || wants.some(([x]) => x === must) ? 0 : many && new Set(valuesOf(c, l.low, 1)).size > 1 ? W.noCond : W.offCond);
  }, graded(l) ? (best.get(l.it.id) === l.least ? W.cond : W.offCond) : 1);
  const theirs = (l) => wants.some(([k, c, want]) => COND[k].same && (!COND[k].on || COND[k].on(l)) && valuesOf(c, l.low, 1).some((x) => want.includes(x)));
  const vitals = ts.map((t, k) => (L.vital.test(t.w) && !t.aside ? k : -1)).filter((k) => k >= 0), vital = vitals.length ? (l) => { const met = either(l); return vitals.every((k) => met[k]); } : null;
  const tierOf = (s) => (L.gr.test(s) ? 'gr' : L.ug.test(s) ? 'ug' : ''), tier = tierOf(low);
  const seen = new Map(all.map((l) => [l, [ts.map((t) => met1(l, l.low, t)), ts.map((t) => hit(l.lowTitle, t.set))]])), either = (l) => { const [a, b] = seen.get(l); return a.map((x, k) => x || b[k]); };
  const key = ts.reduce((a, t, k) => (t.n && !t.soft && !t.aside && t.n <= W.rare && (a < 0 || t.n < ts[a].n) ? k : a), -1), fullest = new Map();
  for (const l of all) if (l.i !== 'all') fullest.set(l.it.id, Math.max(fullest.get(l.it.id) || 0, core(either(l))));

  // 물은 것의 날짜가 적힌 줄이 있는 과정. 그 과정에서는 지난 날짜라도 날짜 없는 줄보다 먼저다
  const when = L.asks.filter((f) => f.day).at(-1), hasDay = (s) => when.is.test(s), dates = new Set(dated ? all.filter((l) => l.it.program && hasDay(l.low) && hard(seen.get(l)[0])).map((l) => l.it.program) : []);
  const visaLine = (it) => it.kind === 'rule' || /^docs?-visa-/.test(it.id), visaOf = (it) => it.title.ko.match(/\((D-[24])/)?.[1];
  /** 서류를 통째로 물었을 때 맨 앞에 둘 목록인가: 비자 서류면 그 비자의 것, 아니면 이름을 댄 과정이나 고른 과정의 것 */
  const list = (l) => l.i === 'all' && !(stay && visaLine(l.it)) && (ask.papers === 'visa' ? visaLine(l.it) && (!visaAsk || visaOf(l.it) === visaAsk)
    : ask.papers === 'school' && Boolean(l.it.program) && (focus ? focus.includes(l.it.program) : p && !across && fits(p) ? l.it.program === p.id : fits(programs.find((x) => x.id === l.it.program))));

  /** 문장에 적힌 일 가운데 물은 것(「면접 12-04, 합격 발표 12-11」에서 면접) */
  const askedOf = (part) => (dated ? part.events.filter((e) => ts.some((t) => !t.aside && hit(e.s, t.set))) : []);
  /** 물은 일이 적혀 있고 모두 지났으면 그 마지막 날 */
  const gone = (l) => { const es = l.parts.flatMap(askedOf); return es.length && es.every((e) => e.gone) ? es.map((e) => e.last).sort().at(-1) : ''; };

  return { list, gone, score: (l) => {
    const { it, low: ll, lowTitle, about } = l;
    if (making && L.name.test(ll) && L.copy.test(ll)) return 0;
    if (!focus && p && it.program && it.program !== p.id && !across && fits(p) && PART.test(it.id)) return 0;
    if ((desk && !desk(l)) || (l.i === 'all' && !listAsk) || (focus && it.program && !focus.includes(it.program)) || ((focus || ts.some((t) => L.age.test(t.w))) && !gks && (dated || !L.scholar.test(low)) && L.gks.test(lowTitle))) return 0;
    // 비자, 기숙사, 토픽 같은 딴 일을 물었으면 대학의 줄은 그 일을 적은 것만 답이다. 그 일을 하는 법을 물을 때는 대학에 내는 등록증, 여권 사본도 답이 아니다
    if (ask.far.length && (it.program || (dated && it.kind === 'channel')) && !ask.far.some((t) => hit(ll, t.set) || hit(lowTitle, t.set) || (L.scholar.test(t.w) && L.gks.test(lowTitle)))) return 0;
    if (making && ask.far.length && it.id.startsWith('doc-') && L.copied.test(lowTitle)) return 0;
    if ((musts.length && !musts.every((f) => f.must.test(ll)) && !orDay(ll)) || (vital && !vital(l))) return 0;
    if (l.rounds && turn.length && ![...l.rounds, ...valuesOf(L.conds.round, ll, 1)].some((x) => turn.includes(x))) return 0;
    if ((other && visaLine(it)) || (strict && !ofOther(ll) && !ofOther(lowTitle)) || (stay && (visaLine(it) || !stay.test(ll) || scope.some((re) => re.test(lowTitle)) || !codes.every((c) => ofCode(c, ll))))) return 0;
    if (ask.studyVisa && it.kind === 'channel') { const tag = it.title.ko.match(/\(([C-H]-\d+)\)/)?.[1]; if (tag && tag !== ask.studyVisa && !/D-[24]/.test(it.title.ko) && scope.some((re) => re.test(lowTitle))) return 0; }
    const [inLine, inTop] = seen.get(l), met = either(l), on = ts.map((t) => hit(about, t.set)), cover = sum(met) / total;
    const mine = Boolean(focus?.includes(it.program)), main = hard(on) > 0, titled = it.kind === 'channel' && known > (theirs(l) || (names.length && forms.length && fit(ll) === 1) || forms.some((f) => f.all && f.must?.test(ll)) ? 0 : 1) && core(on) === known;
    // 단단한 주제어가 둘 이상이면 줄이나 그 제목에서 둘 이상 맞아야 한다. 이름을 댄 과정 안에서는 하나면 된다
    if ((!hard(inLine) && !titled && !(main && mine)) || hard(met) < Math.min(mine ? 1 : 2, need) || cover < W.reach) return 0;

    const inTitle = titled ? W.titled : W.title, lineFit = fit(ll);
    let s = 0;
    for (const part of l.parts) {
      let v = condOf(l, part.s) * ts.reduce((a, t, k) => a + w[k] * (met1(l, part.s, t) ? (part.label && hit(part.label, t.set) ? W.label : 1) : Math.max(inLine[k] ? W.line : 0, inTop[k] ? inTitle : 0)), 0);
      v *= noShape + (1 - noShape) * Math.max(fit(part.s), lineFit * W.shapeLine);
      const asked = askedOf(part);
      if (dated || l.event) v *= !asked.length ? part.past : asked.every((e) => e.gone) ? W.past : 1;
      if (dated && part.label && !ts.some((t) => hit(part.label, t.set))) v *= W.otherLabel;
      if (dated && ts.some((t, k) => L.act.test(t.w) && inLine[k] && !met1(l, part.s, t))) v *= W.otherPart;
      if (scope.some((re) => re.test(part.s) && !re.test(lowTitle))) v *= W.otherScope;
      s = Math.max(s, v / (1 - W.length + W.length * (Math.max(part.len, L.avg) / L.avg)));
    }
    s *= (W.cover + (1 - W.cover) * cover) * (l.event && !dated && it.kind === 'channel' ? W.eventLine : 1);
    for (const x of l.head ? [ll] : [ll, about]) if (pairs.some(([a, b]) => near(x, a, b, L.gap))) s *= W.adjacent;
    if (l.i === 'all') s *= W.listed * (ask.papers ? 1 : W.notList); else if (L.name.test(ll)) s *= W.nameLine; else if (l.head) s *= W.headLine; else if (l.origin) s *= W.originLine;

    // 어느 과정, 어느 비자의 이야기인가
    const visa = visaOf(it), area = /-(local|metro)$/.test(it.id), owner = it.program ? programs.find((x) => x.id === it.program) : null;
    if (focus) s *= !it.program ? (forVisa && visaLine(it) ? 1 : dated && !L.forVisa.test(low) && visaLine(it) ? W.offVisa : W.offShared) : W.focus * (focus.length > 1 && it.program === p?.id ? W.chosen : 1);
    else if (it.program && p && !across && fits(p)) s *= it.program === p.id ? W.chosen : W.otherProgram;
    else if (it.kind === 'rule' && (main || shapeOnly)) s *= !p ? W.moneyRule : fin && it.id === `rule-${fin.id}` ? W.myRule : visa === visaAsk ? (area ? W.otherAreaRule : W.myVisaRule) : 1;
    if (!focus && owner && !fits(owner)) s *= W.otherLevel;
    if (!it.program && visa && visa !== (visaAsk || 'D-2')) s *= visaAsk ? W.otherVisa : W.noVisa;
    if (area && !areaAsk && !programs.some((x) => it.id.endsWith(`-${x.region}`))) s *= W.noRegion;
    if (it.kind === 'rule' && !main && !shapeOnly) s *= W.rule;

    // 어떤 글인가
    const theme = on.reduce((a, x, k) => a + (x ? w[k] : 0), 0) / w.reduce((a, b) => a + b, 0);
    if (it.kind === 'channel') {
      const other = tierOf(lowTitle);
      s *= W.news * (1 - W.order * l.i);
      if (other && other !== (tier || 'ug')) s *= tier ? W.otherLevel : W.grad;
      if (dated && L.done.test(lowTitle)) s *= W.closedPost;
    }
    if (it.kind === 'help' && theme < 0.5) s *= W.help;
    if (it.id.startsWith('doc-')) { if (!papers && (it.program || !on.some((x, k) => x && !ts[k].soft && ts[k].n <= W.rare))) s *= W.notPaper; else if (!on.some((x, k) => x && !ts[k].soft && ts[k].w !== L.visa)) s *= W.doc * (l.again ? W.repeated : 1); }
    if (dated && lineFit === 1 && L.dateRule.test(ll)) s *= W.cond;
    if (forVisa && it.program && it.id.startsWith('doc')) s *= W.notVisa;
    if (gks && !L.gks.test(ll) && !L.gks.test(lowTitle)) s *= W.noName;
    if (entry && it.id === `prog-${it.program}` && /topik/i.test(ll)) s *= W.cond;
    if (names.some((t) => !hit(ll, t.set) && !hit(lowTitle, t.set))) s *= W.noName;
    if (l.i !== 'all' && core(met) < fullest.get(it.id)) s *= W.missing;
    if (key >= 0 && !met[key]) s *= W.key;
    if (dated && l.over && !(it.program && it.id.endsWith('-apply'))) s *= W.pastPost; // 접수 줄은 그 과정의 하나뿐인 날짜라 지났다고 한 번 더 깎지 않는다
    if (known && dates.has(it.program) && !hasDay(ll)) s *= W.noDate;
    if ((dated && ts.some((t, k) => L.act.test(t.w) && !inLine[k])) || (ask.due && l.season && !ask.due(l))) s *= W.otherEvent;
    if (scope.some((re) => re.test(lowTitle))) s *= W.otherScope;
    if (l.rounds?.some((x) => turn.includes(x))) s *= W.missing; // 물은 차수의 줄이 따로 있으면 그 줄이 먼저다
    if (!(mine && focus.length === 1) && it.program !== p?.id && (L.blank.test(ll) || (anyUg && L.none.test(ll)))) s *= W.blank;
    return s * (1 + (it.kind === 'doc' ? W.docTheme : W.theme) * theme);
  } };
}

/**
 * 질문에 닿는 근거 문장 넷까지. 셈은 이 파일 머리에 적은 차례를 따른다.
 * 질문에 대학 이름이 있으면 그 대학, 「이 과정」이면 고른 과정, 「있나요」처럼 여러 과정을 묻는 말이면 고루, 그 밖에는 고른 과정을 앞에 둔다.
 * o: { lang, programs, rules, target(고른 과정 id), now }
 * 돌려줌: { q(가린 질문), hits: [{ key, item, kind, program, line, papers, title, score, checked, src, go }], count(과정 수), focus(먼저 본 과정 이름) }
 * papers는 서류 이름을 모은 줄에만 있다([{ when(내는 때나 내는 사람), names }]). 화면은 이것을 목록으로 그리고, 없으면 line을 그대로 보인다.
 */
export function findEvidence(raw, o = {}) {
  const en = o.lang === 'en', L = en ? EN : KO, programs = o.programs || [], data = linesOf(o.now || new Date(), en), all = data.lines;
  // 가린 뒤에 자른다. 먼저 자르면 잘린 번호가 가려지지 않는다
  const q = maskAsk(String(raw ?? '').trim().slice(0, 2000)).replaceAll(MASK_TOKEN, L.masked).slice(0, 500), chosen = programs.find((x) => x.id === o.target) || null;
  const reply = (hits, ids = []) => ({ q, hits, count: programs.length, focus: programs.filter((x) => ids.includes(x.id)).map((x) => fullName(x, en)).join(', ') });
  const ask = readAsk(q, { L, en, programs, p: chosen, data }), { focus, ts } = ask, p = ask.near || chosen;
  // PATH가 다루는 과정을 알리는 줄. 없는 대학을 물으면 이 줄이 먼저다
  const outside = all.find((l) => l.it.id === 'help-programs' && l.i === 1), guide = ask.absent ? outside : null;
  const line = (id, i) => all.find((l) => l.it.id === id && l.i === i);
  if (ask.overview) return reply((ask.overview === 'start' ? [line('help-programs', 0), line('help-app-what', 0), line('help-app-what', 1)] : ask.overview === 'path' ? [line('help-programs', 0)]
    : programs.filter(ask.fits).sort((a, b) => (b.id === p?.id) - (a.id === p?.id)).slice(0, 4).map((x) => all.find((l) => l.it.id === `prog-${x.id}` && l.i === (ask.overview === 'span' ? 1 : 0)))).filter(Boolean).map((l) => show(l, 1)));
  if (!ts.some((t) => t.n)) {
    if (!focus || ts.length) return reply(guide ? [show(guide, 1)] : []);
    // 대학 이름만 쳤으면 그 과정이 어떤 과정인지 보인다
    return reply(all.filter((l) => focus.some((id) => l.it.id === `prog-${id}`) && l.i > 0 && l.i < 5).sort((a, b) => (ask.mixed ? a.i - b.i : 0)).slice(0, 4).map((l) => show(l, 1)), focus);
  }
  // 물은 토픽 회차가 자료에 아예 없으면 다른 회차의 날짜를 답으로 내지 않는다
  const round = ask.wants.find(([k]) => k === 'topik');
  if (round && !all.some((l) => valuesOf(round[1], l.low, 1).some((x) => round[2].includes(x)))) return reply([]);
  // 접수를 몇 차로 나누는 과정에서 자료에 없는 차수의 날짜를 물어도 마찬가지다(「전주대 4차 원서 접수 언제예요?」)
  const turn = ask.wants.find(([k]) => k === 'round'), of = turn && (ask.dated || ts.some((t) => L.taking.test(t.w))) && !ask.absent ? [...new Set(all.filter((l) => (focus || []).includes(l.it.program) && l.it.id.endsWith('-apply')).flatMap((l) => valuesOf(turn[1], l.low, 1)))] : [];
  if (of.length && !of.some((x) => turn[2].includes(x))) return reply([], focus);
  const { score, list, gone } = scorer(ask, { L, programs, p, rules: o.rules, all });
  // 점수가 같고 둘 다 지난 날짜면 나중 것(1차보다 2차)이 먼저다
  const ranked = all.map((l) => [l, score(l)]).filter(([, s]) => s > 0).sort(([a, x], [b, y]) => y - x || (a.last && b.last ? b.last.localeCompare(a.last) : 0));
  // 「1차에 원서를 낸 뒤: 면접 …, 합격 발표 …」처럼 차수마다 적은 줄은 물은 일이 모두 지났을 때 나중 차수가 먼저다
  if (ask.dated && !turn) for (const id of new Set(ranked.map(([l]) => l.it.id))) {
    const at = ranked.flatMap(([l], i) => (l.it.id === id && gone(l) ? [i] : [])), late = at.map((i) => ranked[i][0]).sort((a, b) => gone(b).localeCompare(gone(a)) || b.i - a.i);
    at.forEach((i, k) => { ranked[i] = [late[k], ranked[i][1]]; });
  }
  let hits = ranked.map(([l, s]) => show(l, s));
  const top = hits[0]?.score || 0, lead = (ls) => { const keys = new Set(ls.map((l) => `${l.it.id}#${l.i}`)); hits = [...ls.map((l) => show(l, Math.max(top, 1))), ...hits.filter((h) => !keys.has(h.key))]; };
  if (ask.papers) lead(all.filter(list).sort((a, b) => (b.it.program === p?.id) - (a.it.program === p?.id)));
  // 물은 입학 학기나 입학 연도의 접수가 자료에 없으면, 그 과정의 자료가 어느 입학의 것인지와 요강을 보라는 말을 먼저 보인다
  const its = focus || (p && ask.fits(p) ? [p.id] : null), pool = programs.filter((x) => (its ? its.includes(x.id) : ask.fits(x))).map((x) => x.id), dated = all.filter((l) => l.season && pool.includes(l.it.program));
  const same = (says) => (l) => ask.entry.every(([k, c, want]) => want.some((x) => (k === 'entry' ? l.entry === x : l.season === x || (says && c.is[x][1].test(l.low)))));
  if (ask.entry.length && outside && !ask.absent && !dated.some(same(false)) && (its || !ts.some((t) => L.entity.test(t.w)))) {
    const told = dated.filter(same(true)); // 금액도 함께 물었으면 금액 줄이 먼저다
    if (!told.length || !ask.forms.some((f) => f.coin)) lead(told.length ? told.slice(0, 1) : [...all.filter((l) => its?.some((id) => l.it.id === `prog-${id}`) && l.i === 1), outside]);
  }
  if (ask.absent) {
    // 대학 이름을 대고 물었으면 소식이 답일 때(GKS, 외국인등록)만 빼고 PATH에 없다는 말이 먼저다. 모집, 등록금, 기숙사는 그 대학의 것을 묻는 말이다
    const led = ask.absent === 'level' || !hits.length || Boolean(hits[0].program) || (ask.absent === 'name' && (hits[0].kind !== 'channel' || (L.campus.test(q) && !L.gks.test(ask.low))));
    hits = hits.filter((h) => !h.program);
    if (led && guide) lead([guide]);
  }
  const out = [], per = new Map();
  for (const h of hits) {
    if (out.length >= 4 || h.score < Math.max(W.floor, top * W.ratio)) break;
    const n = per.get(h.item) || 0;
    if (n >= 2) continue;
    per.set(h.item, n + 1);
    out.push(h);
  }
  // 고른 과정의 줄이 답이 되는데 넷 안에 없으면 마지막 자리를 준다. 비자에 내는 잔고증명과 대학에 내는 잔고증명은 서로 다르다
  const mine = focus || (p && !ask.across && ask.fits(p) ? [p.id] : []), own = !out.some((h) => mine.includes(h.program)) && hits.find((h) => mine.includes(h.program) && h.score >= Math.max(W.floor, top * W.ownRatio));
  if (own) out.splice(3, 1, own);
  return reply(out, focus || mine.filter((id) => out.some((h) => h.program === id)));
}
