'use strict';

/* 손님 메일마다 답장과 견적을 미리 써 둔다(2026-12-24). 파일도 통신도 없이, 업무 창구(solio-ops-host.cjs)가 읽어 둔 자료만 보고 글을 짓는다.
   보내는 일은 solio-reply-desk.cjs가 한다. 여기서 지은 것은 사장님이 「보내기」를 누르기 전까지 아무 데도 적히지 않는다.
   글을 읽는 법(renderer/solio-ask-read.mjs)과 견적 글(renderer/solio-work-model.mjs)은 「오늘」과 가게 업무가 쓰는 것을 그대로 받아 쓴다(words).
   값과 되는 시각은 가게 자료에서만 가져온다. 손님이 적은 값으로 금액을 말하지 않고, 읽지 못한 것은 답장에 넣지 않고 사장님께 보인다.

   kind  quote 견적  offer 되는 다른 시각  ask 빠진 것 여쭙기  price 가격 안내  fact 가게 정보로 답  booked 확정한 예약 알리기  write 미리 쓰지 못해 비워 둔 칸
   why   사장님이 보내기 전에 볼 것      open  손님 글에서 답을 쓰지 못한 문장      need  「price」면 값 하나만 적어 주시면 견적을 쓸 수 있다 */
const { preview, catalog, offers: shelf, counter, settings, availability } = require('./solio-studio-orders.cjs');
const { minute, stepped } = require('./solio-order-shop.cjs');
const { cakeShop } = require('./solio-cake-inquiry.cjs');
const { tradeShop } = require('./solio-trade-order.cjs');
const { subjects, answer } = require('./solio-ops-shop-faq.cjs');
const { refused } = require('./solio-order-mail.cjs');
const { hash } = require('./solio-ops-sources.cjs');
const flow = require('./solio-studio-flow.cjs');
const { valueOf } = require('./solio-studio-counts.cjs');
const { flat, named, near, headOf, VISIT, guests, crew, togo, sized, whenFees, WHEN_FEE, PER_HEAD, STAY, NAMELESS, adrift, forHeads, handed, tallied, longer, letteringIn, letterField, letterBack, putBack, readOne, readAll, bundle, addon, unanswered, saysWhen, DAYS, CLOCKED, OPEN_DAY, amountOf, halved, unsized, spanIn } = require('./solio-reply-read.cjs');
const { onDays } = require('./solio-reply-days.cjs');
const { doubt } = require('./solio-reply-sure.cjs');
const { mend, spaced, plused, feeOf, feesIn, inkPrice, inkSay, timesOf, tallyOf, saysFee, clearOf, strays, INKED, SENDS } = require('./solio-reply-fees.cjs');

const cardOf = threadId => 'inbox-' + hash(String(threadId));
const DAY = 86400000, LIST = 10, CLOSE = '더 궁금하신 점이 있으면 편하게 답장해 주세요.';

/* ── 미리 쓰지 않는 글 ── 값이나 시각을 말하기 전에 사장님이 먼저 살필 일이다. 까닭은 카드에 그대로 보인다.
   앞선 약속이나 돈, 불편, 권하는 이야기라 새로 받은 문의가 아니므로 held를 붙여 둔다. 셋째 칸은 메일함에서 온 글에만 덧붙이는 말이다 */
const HOLD = [
  [/취\s*소|환\s*불|철회|반품/, '취소나 환불 이야기가 있어 답장을 미리 쓰지 않았습니다.'],
  [/불만|클레임|컴플레인|파손|부서[져졌지]|(?<!(?:손톱|네일)[^.!?\n]{0,8})깨[져졌진]|(?<!(?:머리|머릿결|모발|피부|손톱|기분)[^.!?\n]{0,8})상했|(?<!이)상한\s|잘못\s*(?:왔|온|보내|받|나)|틀[리렸린]|안\s*왔|못\s*받았|누락|빠져\s*있|실망|엉망|불량|(?<![가-힣])하자(?!마자)|늦게\s*(?:왔|도착)/, '불편하셨다는 이야기로 보여 답장을 미리 쓰지 않았습니다.'],
  [/(?:입금|결제|송금|이체)(?:을|를|은|는|도|만|이|가)?\s*(?:방금|지금|먼저|오늘|어제|아까|이미|벌써|다|잘)?\s*(?:했|하였|됐|되었|됩니까|[함됨](?![가-힣])|완료|마쳤|마친|끝냈|끝났|드렸|해\s*(?:드렸|놨|놓[았은]|뒀|두었|둔)|한\s*상태)|입금\s*확인\s*(?:좀\s*)?(?:부탁|해\s*주|되셨|하셨)|(?:예약금|계약금|선금|잔금|대금|비용|금액|돈|\d\s*[만천]?\s*원|계좌|토스|[가-힣]{2,3}\s?페이|카뱅|[가-힣]{2}\s?뱅크|뱅킹)(?:을|를|은|는|도|으?로|에)?\s*(?:방금|지금|먼저|오늘|어제|아까|이미|벌써|다)?\s*(?:보냈|보냄(?![가-힣])|넣었|넣음(?![가-힣])|쐈|부쳤|(?:보내|넣어|부쳐)\s*(?:드렸|놨|놓[았은]|뒀|두었|둔)|냈습|냈어|드렸)|(?<!(?:전에?|저번|지난\s*번|항상|늘|평소)(?:에?는|에도?|엔)?\s[^.!?\n]{0,8})(?:입금|결제|송금|이체)(?:을|를|은|는|도|만)?\s[^.!?\n]{0,16}(?:으로|로)\s*(?:했(?!으면)|하였|드렸|완료)|(?:예약금|계약금|선금|잔금|대금|보증금)(?:을|를|은|는|도)?\s(?:(?!문자|안내|계좌|사진|캡처|메일)[^.!?\n]){0,16}(?:보냈|넣었|부쳤|냈[습어]|(?:보내|넣어|부쳐)\s*드렸)|(?:방금|아까|이미|벌써|조금\s*전에?|좀\s*전에?)\s*(?:입금|결제|송금|이체)\s*(?:하고|드리고|했)|(?:입금|송금|이체)\s*(?:하고|드리고)\s*(?:연락|문자|메일|카톡|글)[^.!?\n]{0,4}(?:드립|드려|드렸|남[깁겨겼])/, '돈을 보냈다는 이야기가 있습니다. 들어온 돈을 먼저 확인해 주세요.'],
  [/(?:지난\s*번|저번|지난\s*주|어제|그저께|아까|이미|앞서|전에)[^.!?\n]{0,24}(?:주문|예약|구매|구입|신청|계약|의뢰)(?:을|를)?\s*(?:했|하였|한|드렸|드린|넣)|(?:주문|예약|신청)(?:했던|한|하신|해\s*둔|해\s*놓은)\s*(?:거|것|건|상품|케이크|날)|(?:주문|예약|신청)한\s+[가-힣]{2,4}\s*(?:인데|입니다|이에요|예요|이요|라고)/, '앞서 한 주문 이야기로 보여 답장을 미리 쓰지 않았습니다. 그때 한 약속과 맞춰 보세요.'],
  [/(?:예약|주문|시간|날짜|수량|픽업)(?:을|를|만|은)?\s*(?:[^.!?\n]{0,10}(?:으로|로)\s*)?(?:바[꾸꿀꿔]|변경|옮[기길겨]|미[루룰뤄]|당[기길겨]|(?:(?:좀|조금|약간|살짝|혹시|만|정도|쯤|(?:한|두|세|반|\d{1,2})\s*(?:시간|분|일)|하루|이틀)\s*){0,3}(?:바[꾸꿀꿔]|변경|옮[기길겨]|미[루룰뤄]|앞?당[기길겨]|늦[추출춰])(?!\s*수도\s*있))|못\s*(?:갈|(?:찾으러\s*)?갈|찾을|받을|맞출)\s*(?:것|거|듯|꺼)|못\s*(?:가|찾|받)게\s*(?:됐|되)|늦[을어]\S{0,2}\s*(?:것|거|듯|꺼)\s*같/, '앞서 한 약속을 바꾸려는 글로 보여 답장을 미리 쓰지 않았습니다. 그 약속과 맞춰 보세요.'],
  [/(?:마케팅|광고|홍보|블로그|체험단|상위\s*노출|협찬|제휴|입점|투자|대출|보험|렌탈|컨설팅|대행)[^.!?\n]{0,30}(?:제안|소개|안내)\s*(?:드[리립려]|하고\s*싶|차)/, '영업이나 제휴를 권하는 글로 보여 답장을 미리 쓰지 않았습니다.', ' 답하지 않으실 글이면 끝낸 것으로 표시해 주세요.'],
];
/* 이미 보내신 돈의 이야기: 「입금한 내역 확인 부탁드려요」, 「예약금 납부했어요」, 「입금 확인됐나요?」. 「입금한 뒤에 갈게요」, 「입금 확인되면 만들어 주시나요?」는 아직 보내지 않으신 말이다 */
const PAY = '(?:입금|결제|송금|이체|납부|완납|지불)', DEPOSIT = '(?:예약금|계약금|선금|잔금|대금|입금액|돈)', JUST = '(?:(?:방금|지금|먼저|오늘|어제|아까|이미|벌써|다|잘|제대로|모두|전부|정상(?:적으로)?)\\s*)?';
const SENT = new RegExp(`${PAY}(?:한|했던|해\\s*(?:드린|놓은|둔))\\s*(?:내역|거|것|건|걸|돈|금액|영수증|(?:사람|분|계좌)?\\s*이름|지(?=\\s|\\d))|(?:${PAY}|${DEPOSIT})(?:을|를|은|는|도|이|가)?\\s*${JUST}(?:(?:납부|완납|지불|마무리)\\s*(?:했|하였|됐|되었|[함됨](?![가-힣])|완료|마쳤|드렸|해\\s*(?:드렸|놨|놓[았은]|뒀|두었|둔))|들어갔|들어왔|들어간|들어온|도착했)|${PAY}\\s*(?:내역|영수증|확인[증서]|캡[처쳐]|인증)(?:을|를|은|는|이|도)?\\s*(?:좀\\s*)?(?:확인|첨부|보내\\s*(?:드려(?!야)|드립|드렸|드릴)|보냈|보냅|올려(?!야)|올립|올렸|드려(?!야)|드립)|${PAY}(?:이|은|을)?\\s*(?:잘\\s*)?확인\\s*(?:이\\s*)?(?:됐|되었|되셨|하셨|되나|되는지|되셔|가능)|입금자\\s*(?:명|이름)?[^.!?\\n]{0,12}(?:입니다|이에요|예요|이요|했|보냈|넣었)`);
/* 「딸기 케이크 1호 예약했어요」, 「주문 넣었는데 확인 부탁드려요」, 「예약이 잘 됐는지 확인 부탁드려요」처럼 우리 가게에 이미 하신 주문. 「파티룸 예약했어요. 쿠키 10개 찾으러 갈게요」, 「친구가 주문했는데 맛있다고 해서요」처럼 다른 곳이나 다른 분의 이야기는 아니고,
   「예약 완료되면 문자 주시나요?」, 「예약 확정 부탁드려요」, 「아래 주문 내역 확인 부탁드립니다」는 아직 하지 않으신 주문이다 */
const DID = '(?:(?:했|하였|됐|되었)(?!다고|다는|다던|다면|대[요서]|단|으면)|된|돼\\s*있|되어\\s*있|드렸|[함됨](?![가-힣]))';
const DONE = new RegExp(`(?:주문|예약|신청|접수)(?:을|를|이|가|은|는|도)?\\s*(?:넣었|넣어\\s*(?:뒀|놨|둔|놓은)|넣은\\s*(?:거|것|건|지(?=\\s|\\d))|한\\s*(?:지(?=\\s|\\d)|내역)|해\\s*(?:뒀|놨|두었|놓았|둔|놓은)|했(?:어요|습니다|는데요|고요|거든요|음)(?![가-힣])|했는데[\\s,]*[^.!?\\n]{0,16}(?:확인|접수|들어갔|잘\\s*[됐되]|됐는지|되었는지|문자|연락)|${JUST}(?:(?:완료|마무리|접수|확정|신청|등록)\\s*${DID}|완료\\s*(?:(?:입니다|이에요|이요|요)(?![가-힣])|(?=\\s*(?:[.!~]|$)))|마쳤|마친|끝냈|끝났|들어갔|들어간|돼\\s*있|되어\\s*있)|(?:잘|제대로|정상(?:적으로)?)\\s*(?:됐|되었|된)|(?:됐|되었)(?:나|는지|을까|을지)|된\\s*(?:거|것|건))|(?<!(?:아래|다음|하기|위)(?:의|와)?\\s*)(?:주문|예약|신청)\\s*내역(?:을|이|은)?\\s*(?:좀\\s*)?확인`, 'g');
const LONG_AGO = /지난|작년|예전|[년달]\s*전|매[년달번]|항상|자주|종종|가끔/, ELSEWHERE = /(?:데|곳|가게|업체|매장)(?:에서?|에다가?|으?로|[은는이가])?$|^(?:친구|지인|동료|언니|오빠|누나|동생|엄마)(?:들)?(?:이|가|은|는|도|네)?$/;
const BY = new RegExp(`\\d|^(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열|개|판|장|분|명|벌|병|송이|다발|상자|박스|세트|조각|건|대|팀)(?:만|요|으?로)?$|^(?:이미|벌써|방금|아까|어제|오늘|그제|그저께|미리|먼저|분명히?|제가|저는|저도|저희가?|여기서?|거기서?|잘|다|모두|새로|급하게|함께|같이)$|(?:일|시|분|날|주|달|월|요일|오전|오후|낮|저녁|아침|때|네이버|플레이스|카톡|카카오톡?|톡톡|인스타(?:그램)?|전화|문자|메일|홈페이지|사이트|앱|링크|온라인|인터넷)(?:에|에서)?$|으?로$|^(?:촬영|시술|수업|레슨|상담|방문|픽업|배송|배달|자리|시간|날짜|일정|제작|작업|상품|메뉴)(?:[은는이가을를도])?$`);
const booked = (menu, industry, text) => String(text).split(/[.!?\n]+/).some(s => !LONG_AGO.test(s) && [...s.matchAll(DONE)].some(m => {
  const w = /([^\s,]+)[\s,]*$/.exec(s.slice(0, m.index))?.[1] || '', name = flat(w.replace(/(?<=..)[은는이가을를도만]$/, ''));
  return !ELSEWHERE.test(w) && (!w || BY.test(w) || name.length > 1 && [industry || '', ...menu.map(row => row.item)].some(x => flat(x).includes(name)));
}));
const paidBefore = text => String(text).split(/[.!?\n]+/).some(s => SENT.test(s) && !LONG_AGO.test(s));
/* 취소나 환불을 해 달라는 것이 아니라 규정만 묻는 글. 해 달라는 말이 함께 있으면 규정만 답하고 넘기지 않는다(「주문 취소해 주세요. 환불 규정도 알려 주세요」) */
const POLICY = /(?:취소|환불|반품)[^.!?\n]{0,14}(?:규정|조건|정책|기준|수수료|(?:어떻게|얼마나)\s*되)/;
const CANCEL = /(?:취소|환불|반품|철회)\s*(?:을|를|은|는|도)?\s*(?:좀\s*)?(?:해\s*[주줘]|하고\s*싶|하려|할게|할께|하겠|합니다|했|원[해하합]|부탁|요청|신청|받고|바라)/;
const besidePolicy = text => text.split(/(?<=[.!?。！？~])\s+|\n+/).filter(s => !POLICY.test(s)).join('\n'), policyOnly = body => POLICY.test(body) && !CANCEL.test(body) && !HOLD[0][0].test(besidePolicy(body));
/* 「두 달 전에도 주문했었어요」는 앞선 약속이 아니라 다시 찾아 주신 말이다. 「그때 그걸로요」처럼 앞 주문을 봐야 아는 글이면 미리 쓰지 않는다 */
const AGAIN = /(?:전|번|때|주|달|해|년|일)에도\s*[^.!?\n]{0,16}(?:주문|구매|구입|이용|예약)(?:을|를)?\s*(?:했|하였)[가-힣]*/g, SAME = /같은\s*(?:걸|거|것|상품|제품|케이크|맛)|똑같|그대로|처럼|그때|그걸/;
/* 「저번에 주문했는데 맛있어서 또 주문해요」는 단골이 새로 하시는 주문이다. 맞는지 확인해 달라거나 바꿔 달라는 말이 있으면 그 주문의 이야기다 */
const ONCE = /(?:지난\s*번|저번|지난\s*(?:주|달|해)|작년|예전|(?<![가-힣])전|[년달]\s*전)에\s*[^.!?\n]{0,16}(?:주문|구매|구입|이용|예약)(?:을|를)?\s*(?:했|하였)[가-힣]*/g, LOVED = /맛있|좋[았아]|만족|[예이]뻤|[예이]뻐서|(?:또|다시)\s*(?:주문|시[키켜]|부탁|구매|예약|찾|먹|하고)|이번에도|재주문|단골/, CHECK = /확인|접수|변경|바[꾸꿔뀌]|아직|언제/;
/* 묻는 말이 없는 글 가운데 업체가 보낸 안내를 가른다 */
const NOTICE = /접수(?:되|했|하였)|주문\s*번호|송장|운송장|발송(?:되|했|하였|완료)|배송\s*(?:예정|완료|중)|결제가?\s*완료|영수증|세금\s*계산서|입고|인증\s*번호|고객님(?:의|께서)?\s*(?:주문|예약|결제)/;
const WANT = /(?:주문|예약|구매|구입|신청|의뢰)\s*(?:하고\s*싶|합니다|할게|할께|하려|해\s*주|부탁|원해|원합|드려|드립)|찾으러|찾을게|찾아갈게|받을게|받고\s*싶|사고\s*싶/;
/* 주문한다고까지는 하지 않으셨어도 되는지 물으신 글. 상품이 정해졌으면 값과 함께 언제가 좋으신지 여쭙는다 */
const LIKE = /(?:주문|구매|신청)(?:은|는)?\s*(?:방법|어떻게|하려면)|픽업|수령|가능|예약(?!금)|되나|되는지|될지|생각\s*(?:하고|중)|하려고|할까|될까/;
/* 무엇이 있는지, 무엇이 좋은지 물으신 글에는 상품과 가격을 모두 알려 드린다 */
const CHOOSE = /추천|종류|메뉴|(?:어떤|무슨)\s*(?:게|것|거|상품|케이크|꽃|떡|시술|사진)|뭐(?:뭐)?가?\s*(?:있|좋|하[시세나])/;
const MONEY = /얼마|가격|비용|단가|요금|금액|견적/;
/* 보낸 견적대로 하겠다는 말. 묻는 말이 함께 있어도 그 주문의 줄에 온 답을 세운다 */
const ACCEPT = /진행|그대로|좋(?:아|습|네)|할게|할께|하겠|확정|이대로/, AGREE = /진행|그대로|이대로|확정/g;
/* 이 대화에서 앱으로 보낸 견적의 주문. 가장 나중에 보낸 것이다 */
const quotedOf = (store, after) => (after?.quotes || []).map(id => (store.orders || []).find(o => o.id === id && !o.cancelled)).find(Boolean) || null;

/* 「딸기 케이크 1호요」처럼 상품만 적은 짧은 글. 찾으시는 것으로 보고 값과 함께 때를 여쭙는다 */
const bare = (row, said) => !!row && flat(said).length < flat(row.item).length + 8;
/* 약속한 날까지 넘기는 일은 손님께 시각을 여쭙지 않는다. 언제까지 필요하신지만 있으면 된다 */
const DEADLINE = /디자인|로고|번역|통역|편집|개발|홈페이지|웹|원고|카피|일러스트|마케팅|컨설팅|문서|자막|녹음|작곡/;
/* 케이크 공방에서 파는 것 가운데 글을 넣지 않는 것 */
const NO_CAKE = /떡(?!\s*케)|백설기|쿠키|마카롱|휘낭시에|마들렌|스콘|빵|타르트|답례|커피|음료|구움|초코볼|잼/;
/* 물건이 아니라 시간을 파는 일은 개수로 말하지 않는다 */
const PERSONAL = /^(?!.*(?:애견|반려|펫|동물)).*(?:네일|미용|헤어|속눈썹|피부|마사지|왁싱|클래스|레슨|수업|과외|요가|필라테스)/;
/* 문구를 케이크마다 넣어 달라고 하신 말(「둘 다 문구는 사랑해로요」, 「레터링은 두 개 모두요」) */
const EVERY_INK = /(?:[둘셋넷]\s*다|모두|전부|각각|마다|(?:두|세|네|[2-9]|\d\d)\s*(?:개|판)\s*다)(?:에)?[\s,]+[^.!?\n「」"“”']{0,10}(?:문구|레터링|글씨|글자)|(?:문구|레터링|글씨|글자)[^.!?\n「」"“”']{0,10}(?:[둘셋넷]\s*다|모두|전부|각각|마다|(?:두|세|네|[2-9]|\d\d)\s*(?:개|판)\s*다)(?![가-힣])/;
const SOME_LETTERS = /(?:레터링|문구|글씨|글자)[^.!?\n「」"“”']{0,12}?(?<![가-힣\d])(?:두|세|네|다섯|여섯|[2-9]|\d\d)\s*(?:개|군데|곳|판)(?:만|에|에만|씩)?(?![가-힣]*\s*(?:글자|줄))/;
/* 사진관에서도 한 분씩 따로 찍는 것 */
const SOLO_SHOT = /증명|여권|비자|반명함|민증|신분증|이력서|취업\s*사진/;
/* 때에 따라 붙는 값 가운데 손님이 부탁하시는 것(「급행으로 부탁드려요」) */
const RUSH = /급행|급건|긴급|특급/;
const PEOPLE = /(?<![가-힣\d.,])(?:(?:두|세|네|다섯|여섯|일곱|여덟|[2-9]|\d{2})\s*(?:명|사람|인(?=$|[^가-힣]|이|으로|예약))|(?:두|세|네|다섯|여섯)\s*분|둘이서|셋이서|넷이서)/g;

const FACT = { 환불: '취소와 환불', 예약안내: '예약 방법', 예약링크: '예약 주소', 휴무일: '쉬는 날', 주말문의: '주말 상담', 소요시간: '소요 시간' };
/* 그날 여는지 물으신 말(OPEN_DAY)에서 요일은 저장해 둔 영업시간으로 답이 되지만, 특별한 날(SPECIAL)은 따로 적어 두신 휴무일일 때만 답이 된다 */
const SPECIAL = /휴일|크리스마스|성탄절|명절|설날|추석|신정|구정|연휴|\d\s*일/;
function factLines(ctx, W, rules, text) {
  const lines = [], done = new Set();
  for (const field of new Set([...OPEN_DAY.test(text) ? ['영업시간'] : [], ...subjects(text)])) {
    if (field === '가격') continue;
    const found = ctx.facts ? answer(field, ctx.facts) : [];
    // 저장해 둔 영업시간은 말로 풀어 답한다
    if (field === '영업시간' && rules?.hours) {
      const days = rules.days.filter(d => /요일$/.test(d));
      done.add(field); lines.push(`영업시간은 ${W.clockKo(rules.hours[1])}부터 ${W.clockKo(rules.hours[2])}까지입니다.${days.length ? ` ${W.josa(W.andWords(days), '은/는')} 쉽니다.` : ''}`);
      continue;
    }
    if (!found.length) continue;
    done.add(field);
    for (const x of found) lines.push(`${FACT[x.field] || x.field}: ${String(x.value).trim()}`);
  }
  return { lines: [...new Set(lines)], done };
}

/* 바라시는 때가 안 될 때 여쭐 때를 셋까지 고른다. 같은 날의 가까운 시각이 먼저고, 준비할 때가 모자라면 가장 빠른 때, 그다음이 가까운 다른 날의 같은 시각이다.
   일요일 오후 2시를 바라셨으면 월요일 문 여는 때가 아니라 토요일과 월요일의 오후 2시를 여쭙는다 */
const NOT_YET = /준비시간|이미 지난/;
function others(ctx, store, rules, order, reason) {
  if (!rules?.hours && !ctx.tables?.예약가능?.length) return [];
  const booked = flow.schedule(store), out = [], half = 30 * 60000, at = Date.parse(`${order.date}T${order.time}:00Z`), slot = ms => { const s = new Date(ms).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
  const add = x => x.date >= ctx.today && !out.some(o => o.date === x.date && o.time === x.time) && !availability(ctx, booked, { ...order, ...x }, false).reason && !!out.push(x);
  try {
    for (let i = 1; i < 7; i++) for (const n of [i, -i]) { const x = slot(at + n * half); if (out.length < 2 && x.date === order.date) add(x); }
    if (!out.length && NOT_YET.test(reason)) {
      const from = Math.ceil((minute(ctx.today, ctx.nowHHmm) + Math.max(rules.leadMinutes || 0, order.leadMinutes || 0)) / 30) * half;
      for (let i = 0; i < 336 && !out.length; i++) add(slot(from + i * half));
    }
    for (let i = 1, n = 0; i < 8; i++) for (const d of [i, -i]) if (n < 2 && out.length < 3 && add(slot(at + d * DAY))) n++;
  } catch { return []; }
  return out.sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
}

/* 셈에 넣을지 정하지 못한 말을 짚어 비워 두는 까닭 */
const puzzled = say => `${say ? `「${say.length > 60 ? say.slice(0, 59) + '…' : say}」라는 말씀을` : '손님 말씀을'} 셈에 어떻게 넣을지 정하지 못해 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.`;

/* 견적 비서가 셈한 견적 글이 이미 답한 것: 거기 적힌 상품과 말, 수, 문구 */
const quotedIn = (menu, quote) => ({ names: menu.map(row => row.item).filter(name => flat(quote).includes(flat(name))), money: true, says: quote, echo: true, used: (quote.match(/\d[\d,]*/g) || []).map(n => Number(n.replaceAll(',', ''))), letter: /문구\s*「([^」\n]{1,40})」|「([^」\n]{1,40})」\s*문구/.exec(quote)?.slice(1).find(Boolean) || '' });

/* 답할 것까지는 아니어도 답장에 쓰지 않은 말. 보내기 전에 한 번 보시게 한다 */
const asideSay = list => list.length ? `답장에 쓰지 않은 말이 있습니다: ${list.slice(0, 2).map(s => `「${s.length > 40 ? s.slice(0, 39) + '…' : s}」`).join(', ')}${list.length > 2 ? ` 말고도 ${list.length - 2}가지` : ''}` : '';

/* 읽을 때는 잇단 빈칸과 빈 줄을 하나로 본다. 화면에는 적으신 그대로 보인다 */
const lean = s => String(s || '').replace(/[^\S\n]{2,}/g, ' ').replace(/(?:\n[^\S\n]?){3,}/g, '\n\n');
const leaned = target => ({ ...target, said: lean(target.said), texts: target.texts.map(lean), ...(target.after ? { after: { ...target.after, asked: target.after.asked.map(lean) } } : {}) });

/* 답장 한 통을 짓는다. t는 견적 비서가 본 대화, target은 답장 장부가 낸 것(estimate-outbox.cjs의 list), price는 사장님이 이 글에 적어 주신 값이다.
   texts는 아직 답하지 않은 손님 글들이고 said는 그것을 이은 글이다 */
function compose({ ctx: shop, store, W, menu: shown, t, target: raw, ref = '', price = 0, now = Date.now() }) {
  const target = leaned(raw);
  // 글은 적는 꼴을 맞춘 가격표로 읽고, 견적은 적어 두신 그대로의 가격표로 셈한다(preview)
  const canon = plused(shop.canon), goodsOf = canon === shop.canon ? [] : catalog({ ...shop, canon }), ctx = goodsOf.length ? { ...shop, canon } : shop, menu = goodsOf.length ? goodsOf : shown;
  const { today } = ctx, letterIn = target.said || lean(t.evidence || t.request), after = target.after;
  const why = [], blank = (reason, more = {}) => ({ kind: 'write', text: '', quote: null, more: false, open: [], why: [reason, ...why].filter(Boolean), ...more });
  const brand = String(ctx.canon.brandName || '').trim(), hello = `안녕하세요${brand && brand.length <= 30 && !/[\r\n<>@]/.test(brand) ? `, ${brand}입니다. ` : ', '}${after ? '답장' : '문의'} 주셔서 감사합니다.`;
  // 요일까지 적으므로 반년 안의 날이면 해가 바뀌어도 「2027년」을 되풀이하지 않는다
  const brief = s => s.replace(/(20\d\d)년 (\d{1,2})월 (\d{1,2})일(?= .요일)/g, (all, y, m, d) => (Math.abs(Date.UTC(y, m - 1, d) - Date.parse(today)) < 183 * DAY ? `${m}월 ${d}일` : all));
  const write = (kind, lines, more = {}) => ({ kind, text: brief([hello, ...lines].filter(Boolean).join('\n')), quote: null, more: false, open: [], why, ...more });
  // 견적 비서에서 이 글을 보고 셈해 두신 견적이 있으면 그 글이 답장이다. 두 창에 같은 글이 선다. 취소하시려는 글에는 내지 않고, 앞선 약속이나 돈 이야기가 섞였으면 그렇다고 알린다. 그 견적에 답이 없는 말도 함께 보인다
  if (target.quote && !t.orderAlert && !(HOLD[0][0].test(letterIn) && !policyOnly(letterIn))) {
    const { open, aside } = unanswered(W, target.texts, quotedIn(menu, target.quote));
    return { kind: 'quote', text: target.quote, quote: null, more: /알려\s*주/.test(target.quote), open, why: ['견적 비서에서 셈한 견적입니다.', HOLD.slice(1).some(([re]) => re.test(letterIn)) && '앞선 약속이나 돈, 불편하셨다는 말이 섞인 글로 보입니다. 손님 글을 한 번 더 읽어 보고 보내 주세요.', asideSay(aside.filter(s => !HOLD.some(([re]) => re.test(s))))].filter(Boolean) };
  }
  // 업무 폴더의 표에 같은 건번호로 적어 둔 견적이나 약속이 있으면 그것이 먼저다
  if (ref && (ctx.clashes?.has(ref) || ['견적', '추가요청', '후속'].some(k => ctx.tables?.[k]?.some(r => r.건번호 === ref)))) return blank('업무 폴더에 같은 건번호로 적어 둔 거래가 있습니다. 그 내용과 맞춰 보고 답해 주세요.');
  if (t.orderAlert) return blank('주문을 바꾸거나 취소하려는 글로 보입니다. 앞서 한 약속과 맞춰 보고 답해 주세요.', { held: true });
  if (!target.said && target.files) return blank('글 없이 파일만 온 메일입니다. 원래 메일에서 열어 보고 답해 주세요.');
  if (!target.said || !target.whole) return blank('글이 길거나 다 읽지 못해 답장을 미리 쓰지 않았습니다. 원래 메일에서 읽어 보세요.');
  if (!/[가-힣]/.test(letterIn)) return blank('한글이 아닌 글이라 답장을 미리 쓰지 않았습니다. 읽어 보고 답해 주세요.');
  const rules = (() => { try { return settings(ctx); } catch { return null; } })();
  // 규정을 묻는 문장에는 적어 두신 규정으로 답하고, 나머지 말만 읽는다(「케이크 하나 부탁드려요. 환불 규정이 어떻게 되나요?」)
  const { lines: facts, done } = factLines(ctx, W, rules, letterIn), policy = done.has('환불') && policyOnly(letterIn), body = policy ? besidePolicy(letterIn) : letterIn, texts = policy ? target.texts.map(besidePolicy) : target.texts;
  // 보낸 돈과 앞선 주문은 규정을 물으신 바로 그 문장에 있어도 본다(「이미 입금했는데 환불 규정은 어떻게 돼요?」)
  const calmed = s => (SAME.test(s) ? s : (LOVED.test(s) && !CHECK.test(s) ? s.replace(ONCE, ' ') : s).replace(AGAIN, ' ')), calm = calmed(body), allSaid = calmed(letterIn);
  for (const [i, [re, reason, mail = '']] of HOLD.entries()) if (re.test(i === 2 || i === 3 ? allSaid : calm) || i === 2 && paidBefore(allSaid) || i === 3 && booked(menu, ctx.canon.industry, allSaid)) return blank(target.chat ? reason : reason + mail, { held: true });
  /* 답장에 쓰지 않은 말. 답을 더 적으실 만한 것은 open으로 돌려주고, 그 밖의 말은 보내기 전에 보시게 알린다 */
  const rest = more => { const { open, aside } = unanswered(W, target.texts, { facts: done, says: facts.join(' '), reply: !!after?.asked.length, ...more }); if (aside.length) why.push(asideSay(aside)); return open; };

  if (policy && !flat(body)) return write('fact', [...facts, CLOSE], { open: rest() });
  const quoted = quotedOf(store, after);
  // 여쭙기 전에 하신 말도 함께 읽는다. 「10페이지요」에 이어 「12월 30일까지요」라고 하셨으면 둘이 한 부탁이다
  const before = after?.asked || [], said = [...before, ...texts], told = said.join('\n\n'), read = readAll(ctx, W, menu, said, before.length);
  if (read.stop) return blank('취소나 거절로 읽히는 말이 있어 답장을 미리 쓰지 않았습니다.', { held: true });
  // 본문에 상품이 없으면 제목에서 찾는다(「딸기 케이크 1호 주문」). 본문에서 다른 이름을 읽었으면 제목으로 덮지 않는다(제목 「케이크 문의」, 본문 「쌀케이크 하나요」)
  if (!after && !read.row && !read.rows.length) {
    const title = named(menu, t.subject).rows;
    if (title.length === 1 && flat(title[0].item).includes(flat(read.guess))) { read.row = title[0]; read.guess = ''; }
  }
  const heads = (PERSONAL.test(ctx.canon.industry || '') || read.rows.some(row => SOLO_SHOT.test(row.item))) && !read.sureCount && read.rows.length === 1 ? forHeads(read.row, guests(ctx, told, menu)) : null;
  if (heads) Object.assign(read, { row: heads, rows: [heads], count: 1, sureCount: true, alike: false });
  const cake = cakeShop(ctx.canon), trade = tradeShop(ctx.canon), goods = cake || ['flower', 'custom'].includes(trade);
  // 케이크에 넣을 글은 글에서 읽은 것이 먼저고, 없으면 견적 비서가 「문구:」 칸에서 읽어 둔 것이다
  const cakeSaid = cake ? said.map(letteringIn) : [], spoken = cakeSaid.findLast(x => x.say || x.clash), back = spoken ? null : letterBack(said, cakeSaid), lettering = spoken ? spoken.say : back?.say || (cake ? letterField(t.orderFields?.lettering) : ''), unwritten = lettering ? cakeSaid.flatMap(x => [x.say, ...x.was || []]).filter(x => x && x !== lettering) : [];
  // 문구를 넣고 싶다고만 하셨으면 더 받는 값을 알려 드리고 무엇을 적을지 여쭙는다. 앞의 글에서 그러셨으면(back) 다음 글에서도 잊지 않는다. 적으신 말이 넣을 글인지 알 수 없으면(unsaid) 값에 넣지 않고 사장님께 알린다
  const own = cakeSaid.slice(before.length), wish = !lettering && !!back && !back.odd && !own.some(x => x.odd), unsaid = !lettering && !wish && (own.some(x => x.odd) || !!back?.odd);
  // 날을 여럿 적으셨거나 「명함 200장」처럼 건수가 아닌 수를 적으셨으면 그 말은 늘 사장님께 보인다
  const must = [], used = [], both = [], declined = [];
  const left = (names, { money = true, sizes = [], added = [], total = 0, each = [], listed = false, next = false } = {}) => rest({ names, money, sizes, added, used, both, people: s => togo(ctx, crew(ctx, s)), total, each, listed, next, off: [...read.off || [], ...declined], wish: money && wish, letter: lettering, letters: unwritten, eve: read.eve, when: { date: read.eve ? '' : read.date, time: read.time, today: ctx.today, was: read.was }, must: must.length ? new RegExp(must.join('|')) : null });
  const files = () => { if (target.files) why.push('첨부 파일이 있습니다. 원래 메일에서 먼저 열어 보세요.'); };
  const ready = kind => { files(); return kind; };

  // 보낸 견적대로 하겠다고 하셔서 사장님이 확정한 주문이면, 잡아 두었다는 말을 돌려 드린다
  if (quoted?.confirmed && !target.asks) {
    const pay = ctx.facts ? answer('결제', ctx.facts).map(x => `결제: ${String(x.value).trim()}`) : [];
    return ready(write('booked', [`${W.slotKo(quoted, today)} ${W.orderName(quoted)} 예약을 잡아 두었습니다. 금액은 ${W.won(quoted.amount)}입니다.`, ...pay, '달라지는 것이 있으면 편하게 답장해 주세요.']));
  }
  // 견적을 이미 보낸 손님이면 값과 시각을 다시 말하지 않는다. 그 견적의 답은 주문이 맡고, 새 물음에만 답한다
  if (quoted || after && !after.asked.length || !after && t.repliedSinceRequest) {
    if (facts.length && target.asks) return ready(write('fact', facts, { open: left([], { money: false }) }));
    return blank(quoted ? (quoted.confirmed ? '예약을 잡아 둔 손님의 글입니다. 그 약속과 맞춰 보고 답해 주세요.' : quoted.change ? '조건을 바꾸기로 한 견적의 손님이 다시 보낸 글입니다. 바꿀 조건과 맞춰 보고 답해 주세요.' :
      now >= quoted.expires ? '보낸 견적의 답할 기한이 지난 뒤에 온 글입니다. 지금도 되는지 보고 답해 주세요.' : '견적을 보낸 손님의 글입니다. 보낸 견적과 맞춰 보고 답해 주세요.') : target.asks ? '앞서 답장하신 대화입니다. 그때 드린 말씀과 맞춰 보고 답해 주세요.' : '답장을 받은 손님이 다시 보낸 글입니다. 답할 것이 없으면 끝낸 것으로 표시해 주세요.');
  }
  if (read.change) return blank('조건을 바꾸는 말이 있어 답장을 미리 쓰지 않았습니다.');
  if (read.clash) return blank('수량을 바꾸거나 더하신 것 같아 견적을 미리 쓰지 않았습니다. 손님 글을 읽어 보고 답해 주세요.');
  if (read.other) return blank(`앞의 글과 다른 상품(${read.other})을 말씀하셔서 견적을 미리 쓰지 않았습니다. 손님 글을 읽어 보고 답해 주세요.`);
  if (after && !read.fresh && facts.length && target.asks) return ready(write('fact', [...facts, CLOSE], { open: left([], { money: false }) }));
  if (after && !read.fresh) return blank('여쭌 것의 답을 읽지 못했습니다. 답할 것이 없는 글이면 끝낸 것으로 표시해 주세요.');

  // 케이크 공방은 맛과 크기를 따로 읽어 둔 것이 있으면 그것으로 상품을 정한다(「1호로 딸기 케이크 하나요」). 「생초코 케이크 1호」는 초코 케이크가 아니다
  const { flavor, size } = t.orderFields || {}, wanted = read.guess;
  if (!read.row && !read.strange && read.rows.length < 2 && cake && flavor && size) read.row = menu.find(row => flat(row.item) === flat(flavor + size)) || null;
  const opens = !rules || !!rules.hours || !!ctx.tables?.예약가능?.length;
  // 문 여는 때가 없는 일(디자인, 번역)과 「15일까지 필요합니다」라고 하신 주문제작은 그날 문 닫기 전까지로 적는다
  const jobs = !goods && !trade && DEADLINE.test(`${ctx.canon.industry || ''} ${ctx.canon.products || ''}`), byDay = !opens && jobs, evening = !!read.date && !read.time && (byDay || (trade === 'custom' || jobs || /인쇄|출력|제작|제본/.test(ctx.canon.industry || '')) && !read.times && /까지/.test(told));
  if (evening) read.time = rules?.hours ? W.clockOf(new Date(2020, 0, 1, ...rules.hours[2].split(':').map(Number)).getTime() - 3600000) : '18:00';
  const when = read.date && read.time, asked = !!after, order = WANT.test(body) || LIKE.test(body) || !!read.count || !!read.date || !!read.time, money = MONEY.test(body) || bare(read.row, body);
  // 한 글에 여러 상품을 함께 부탁하셨고 수까지 분명하면 묶음 견적으로 쓴다
  const set = read.rows.length > 1 && read.together && (when || WANT.test(body)) ? read.vague ? null : bundle(read.rows, read.together, read.as, PERSONAL.test(ctx.canon.industry || '')) : null;
  // 시각 없이 쉬는 날만 말씀하셨으면(shut) 그 말부터 드리고 다른 날을 여쭙는다
  const off = !!read.date && !!rules && (rules.days.includes(read.date) || rules.days.includes('일월화수목금토'[new Date(read.date).getUTCDay()] + '요일')), shut = off && !read.time;
  // 요일마다 값이 다른 가게면 받는 날의 값으로 바꾼다. 사장님이 값을 적어 주셨으면 그 값이 먼저다
  const called = set ? [...read.rows] : [read.row], day = onDays(ctx, W, menu, read, told, shut), main = set ? read.rows[0] : read.row;
  const item = main ? `${main.item}${read.size ? ` ${read.size}` : ''}` : read.guess, listed = read.size ? 0 : main?.price || 0;
  // 시간이나 무게로 파는 것을 얼마나 찾으시는지 적지 않으셨으면 하나로 셈하지 않고 여쭌다(「합주실 예약하고 싶어요」)
  const bulk = main && !read.size ? (set ? read.rows : [main]).map(row => unsized(row, told, set ? 0 : read.count)).find(Boolean) || '' : '';
  // 사진관에서 말한 사람 수는 물건의 수가 아니다. 아무 말이 없으면 하나로 본다
  const visit = VISIT.test(ctx.canon.industry || ''), things = visit && main && !read.sureCount && !PERSONAL.test(ctx.canon.industry || '') ? handed(main, told) : 0, solo = (visit || trade === 'studio' && read.heads) && !things && !(main && PER_HEAD.test(main.item)), sheets = (byDay || trade === 'studio') && (read.count > 1 || read.odd) && new RegExp(`(?<!\\d)${read.count || '\\d[\\d,]*'}\\s*(?:장|매|부|권|쪽|페이지|자|단어|초|분|시간|컷)`).exec(told)?.[0], count = set ? set.counts[0] : bulk ? 0 : sheets || solo && !read.sureCount ? 1 : things || read.count || (trade === 'studio' || !read.odd ? 1 : 0);
  /* 글은 가격표에 적힌 이름으로 읽고, 견적과 장부에는 「오늘」의 받은 문의가 적는 이름과 수로 적는다. 「티셔츠 1장 12,000원」인 가게의 「티셔츠 30장」은 12,000원짜리 티셔츠 서른 장이다. from은 가격표의 그 줄, all은 모두 몇인지, per는 세는 말이다. 가게 장부가 적는 수(999)를 넘으면 읽은 이름 그대로 둔다 */
  const goodsNow = shelf(ctx), asRead = (row, n) => ({ from: menu.find(x => x.item === (row.by || row.item)) || row, item: row.item, count: n, all: n * (row.n || 1), price: row.price, per: '' });
  const deal = (row, n) => { const from = goodsNow.find(x => x.raw === (row.by || row.item)), all = n * (row.n || 1); return from ? { from, item: from.item, count: all, all, price: row.price / (row.n || 1), per: W.unitKo(from.per) } : asRead(row, n); };
  const pairs = set ? read.rows.map((row, i) => [row, set.counts[i]]) : main && !read.size ? [[main, count]] : [], neat = pairs.map(x => deal(...x)), deals = neat.reduce((n, x) => n + x.count, 0) > 999 ? pairs.map(x => asRead(...x)) : neat;
  const sold = deals[0] || { item, count, price: listed, per: '' }, tally = x => W.countKo(x.count, { unit: x.per });
  // 값 하나를 여쭐 때 무엇의 값인지. 「티셔츠 한 장 값」이고, 부르신 만큼이 이름에 든 것(「꿀떡 3kg」)이면 그 모두의 값이다
  const box = { need: 'price', item: sold.item, per: sold.per || (main?.by ? '' : '개') };
  // 값만 함께 물으신 다른 상품은 그 값도 적는다(「2호는 얼마예요?」)
  const asks = read.ask.filter(row => !day.apart.includes(row.item) && ![main, ...read.rows].some(x => x?.item === row.item)), asides = asks.slice(0, 4).map(row => `${W.josa(row.item, '은/는')} ${W.won(row.price)}입니다.`);
  const names = [...set ? read.rows.map(row => row.item) : [item, read.size && main?.item, main?.by], ...deals.map(x => x.item), ...read.gave, ...asks.map(row => row.item), ...day.names, ...day.other.map(x => x.item)], lack = [!read.date && '날짜', !read.time && !byDay && '시각', !count && (bulk === '시간' ? '이용 시간' : '수량')].filter(Boolean);
  // 촬영과 시술, 맡기는 일, 빌리는 자리는 「1개」라고 세지 않는다
  const one = trade === 'studio' || byDay || visit || STAY.test(ctx.canon.industry || '') || !!main && PER_HEAD.test(main.item);
  const bring = lack.length && ['flower', 'custom'].includes(trade) && t.orderFields && !t.orderFields.method ? ['받으시는 방법'] : [];
  /* 문구에 더 받는 값. 무료 글자 수를 넘겼거나 무료 글자 수와 추가금이 함께 적혀 있어 정하지 못하면 null이다. 상품 값을 알면 그 값 하나만 적으시게 한다(ownFee). 그 밖에 적어 주신 값은 상품의 값이라 가격표보다 먼저다 */
  // 「초콜릿 레터링 5,000원」이나 「레터링/토퍼 추가 3,000원」처럼 적으셔서 어느 값인지 모르거나, 레터링 케이크를 찾으셔서 그 값에 이미 든 것인지 모르면 값을 정하지 않는다
  const inkFee = feeOf(ctx.canon, '레터링'), inkCake = [main, ...read.rows].some(row => row && INKED.test(row.item)), vague = inkCake && !!inkFee && inkFee.price !== 0 || cake && !inkFee && [...feesIn(ctx.canon), ...strays(ctx.canon, menu), ...inkCake ? [] : menu.map(x => x.raw || x.item).filter(name => !/케이크|\d\s*[호단]/.test(name))].some(name => INKED.test(name));
  const letterFee = vague ? { label: '레터링', per: '', by: '', price: null, tiers: [] } : inkFee, inkWon = lettering ? inkPrice(letterFee, lettering) : letterFee?.price, free = ctx.canon.orderRules?.freeLetters ?? null, letters = [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(lettering)].length;
  const fee = !lettering ? 0 : free && letters <= free ? (inkWon ? null : 0) : free != null && !inkWon || free ? null : letterFee ? inkWon : 0, ownFee = fee === null && !!listed, dear = ownFee && price ? price : fee, unit = ownFee ? sold.price : price || sold.price;
  // 받는 날의 값이 다른 것은 알지만 얼마인지는 모른다. 평소 값으로 견적을 쓰지 않고 그날의 값을 여쭌다
  const unsure = (!price || ownFee) && (set ? read.rows : [main]).some(row => row && day.apart.includes(row.by || row.item)), later = () => (price && !ownFee || !(read.date || read.time) ? [] : whenFees(ctx.canon, { ...read, today })).slice(0, 2).map(line => `「${line.slice(0, 40)}」`).join(', ');
  const apart = () => blank(later() ? `가격표의 ${later()}에 따라 받는 날의 값이 달라 견적을 미리 쓰지 않았습니다.` : '받는 날은 요일에 따라 값이 다를 수 있어 견적을 미리 쓰지 않았습니다.', set || ownFee ? {} : box);
  const feeSay = f => (f?.price ? `${W.josa(f.label, '은/는')} ${f.per ? `${f.per} ` : ''}${W.won(f.price)}이 더해집니다.` : f?.price === 0 ? `${W.josa(f.label, '은/는')} 추가금 없이 해 드립니다.` : f && inkSay(f, W.won) ? `${W.josa(f.label, '은/는')} ${inkSay(f, W.won)}` : '');
  // 문구를 넣고 싶다고 하셨거나 값을 물으셨는데 답장에 적을 값을 모르는지
  const inkless = wish && !feeSay(letterFee);
  const letterAsk = rows => (letterFee?.none ? '' : wish ? `${feeSay(letterFee)} 넣으실 문구를 알려 주세요.`.trim() : cake && !lettering && !/문구|레터링|글씨/.test(told) && rows.some(name => name && !NO_CAKE.test(name)) ? '케이크에 넣을 문구가 있으면 함께 적어 주세요.' : '');
  const slot = o => brief(W.slotKo(o, today)), onDate = date => slot({ date, time: '00:00' }).replace(/\s*오전 12시$/, '');
  // 쉬는 요일을 영업시간과 함께 알려 드리면 되풀이하지 않는다
  const closed = off && !(done.has('영업시간') && !rules.days.includes(read.date)) ? `말씀하신 ${W.josa(onDate(read.date), '은/는')} 쉬는 날입니다.` : '';
  // 특별한 날에 여는지 물으셨는데 쉬는 날로 적어 두지 않으셨으면 사장님이 보시게 한다
  if (done.has('영업시간') && !off && (!rules?.hours || SPECIAL.test(OPEN_DAY.exec(body)?.[0] || '')) && OPEN_DAY.test(body)) must.push(OPEN_DAY.source);
  // 날을 이미 말씀하셨으면 그날의 몇 시가 좋으신지 여쭙는다. 우리가 읽은 날도 함께 확인된다
  const please = list => list.length ? (list.join() === '인원' ? '모두 몇 분 예약하실지' : list.join() === '이용 시간' ? '몇 시간 이용하실지' : byDay && list.join() === '날짜' ? '언제까지 필요하신지' : list.join() === '시각' && read.date ? `${onDate(read.date)} 몇 시가 좋으신지` : `원하시는 ${W.josa(W.andWords(list), '을/를')}`) + ' 알려 주시면 가능한지 바로 확인해 드리겠습니다.' : '';
  // 수나 날을 적으셨는데 우리가 읽지 못한 것이면 손님께 다시 여쭙지 않고 사장님께 알린다
  const unread = [read.days && '날짜', read.times && !byDay && '시각', !count && read.odd && '수량'].filter(Boolean);
  if (read.days) must.push(DAYS.source);
  if (read.times && !byDay) must.push(CLOCKED.source);
  const wants = (head = [], counted = true) => please([...head, ...shut ? ['날짜'] : [], ...lack.filter(x => !unread.includes(x) && (counted || !['수량', '이용 시간'].includes(x))), ...bring]);
  // 부탁하신 것에 더 받는 값. 얼마인지, 몇 개인지 알 수 없으면 값을 정하지 않는다
  // 「합주실 2시간」, 「명함 200장」, 「젤네일 2명」처럼 이름에 든 양(held)까지 넘긴다. 몇 시간인지 아직 모르면 한 시간의 값을 알려 드린다
  const held = set ? {} : amountOf(main), amount = (held.amount || 0) * (count || 1);
  const base = { many: set ? 0 : held.unit?.includes('명') ? amount : sold.count || (bulk ? 1 : 0), unit: sold.per, amount, units: held.unit || [], item: main?.item || sold.item, heads: PERSONAL.test(ctx.canon.industry || '') || !!main && (PER_HEAD.test(main.item) || PER_HEAD.test(main.by || '') || SOLO_SHOT.test(main.item)), crowd: !!guests(ctx, told, menu).match(PEOPLE) }, times = f => put => timesOf(f, base, put), clear = (name, text) => clearOf(ctx.canon, name, text), fees = feesIn(ctx.canon);
  // 시간이나 장마다 받는 값(「마이크 1시간당 3,000원」)은 찾으시는 시간만큼 곱한 값 하나로 적는다. 「마이크 2개」라고 적으면 두 개를 빌리시는 말이 된다
  const lump = f => (f.price && f.count > 1 && (f.by === 'span' || base.units.includes(f.unit)) && f.count === timesOf(f, base) ? { ...f, price: f.price * f.count, count: 1 } : f);
  // 「선물 포장」과 「포장」이 따로 적혀 있는데 「선물용으로 포장해 주세요」라고 부르시면 어느 것인지 모른다(torn)
  const torn = name => { const rest = fees.filter(x => x !== name && x.includes(name)).map(x => x.replace(name, '')).filter(x => x.length > 1); return rest.length > 0 && clear(name, told).split(/[.!?\n]+/).some(s => saysFee(s, name) && rest.some(x => flat(s).includes(x))); };
  const plusOf = f => addon(clear(f.name, told), f.name, times(f), [...fees, ...menu.map(row => flat(row.item))]);
  const extra = fees.filter(name => name !== '레터링' && !WHEN_FEE.test(name) && !SENDS.test(name) && saysFee(clear(name, read.rest), name)).map(name => ({ ...feeOf(ctx.canon, name), name })).map(f => ({ ...f, count: torn(f.name) ? 0 : plusOf(f) })).map(lump);
  // 값만 여쭈신 것을 다음 글에서 「그럼 하나 넣어 주세요」라고 하셨으면 그것이다. 여쭈신 것이 둘이면 어느 것인지 모른다
  const asking = extra.filter(x => x.count < 0).map(x => [x, putBack(said.slice(said.findLastIndex(s => saysFee(s, x.name)) + 1).join('\n'))]).filter(([, put]) => put);
  for (const [x, put] of asking) Object.assign(x, lump({ ...x, count: asking.length > 1 ? 0 : times(x)(put) }));
  const plus = extra.filter(x => x.count != null), added = [...plus.map(x => x.label), ...extra.filter(x => x.count === null).map(x => x.name)];
  declined.push(...extra.filter(x => x.count === null).map(x => x.name));
  // 「인화 5장 추가요」의 5장은 더하는 것의 수로 셈에 넣었다. 넣지 않은 분량으로 알리지 않는다
  const spare = sheets && !plus.some(x => x.count > 0 && x.count === Number.parseInt(sheets, 10)) ? sheets : '';
  if (spare) must.push(`(?<!\\d)${spare.replace(/\s+/g, '\\s*')}`);
  // 셈에 넣지 않은 수는 답장에 쓴 수가 아니다. 그 말은 보인다
  // 「쿠키를 20개 사고 싶어요」로 「쿠키 20개」를 골랐으면 그 20개는 답한 수다
  used.push(count, ...deals.map(x => x.count), ...(solo && !read.sureCount && !set ? [] : [read.count]), ...set?.counts || [], ...plus.map(x => x.count), ...(read.alike || main?.by) && !set ? [amountOf(main).amount] : []);
  // 「둘 다 할게요」는 이르신 것이 모두 답장에 들었을 때만 답한 말이다
  both.push(set ? read.rows.length : 1, plus.length + (lettering || wish ? 1 : 0));
  // 넣어 달라고 하신 것은 그 수만큼, 되는지만 물으신 것은 하나의 값을 적는다. 묶음이면 넣어 달라고 하신 것까지 더해 모두 얼마인지 적는다
  const plusSay = x => (x.count > 1 && x.price ? `${W.josa(`${x.label} ${tallyOf(x)}`, '은/는')} ${W.won(x.price * x.count)}이 더해집니다.` : feeSay(x));
  const elsewhile = shown => day.other.filter(x => !shown.some(row => row?.item === x.item)), daySay = rows => rows.slice(0, 3).map(x => `${W.josa(x.item, '은/는')} ${W.won(x.price)}입니다.`);
  // few: 몇 분의 값인지 흐려 한 분 값만 적는다  either: 둘 가운데 고르시는 글이라 값만 모두 적는다
  let few = false, either = false;
  const oneSay = () => { const row = few && menu.find(x => x.item === main?.by) || { item, price: unit }; return `${W.josa(row.item, '은/는')} ${W.won(row.price)}입니다.`; };
  // 더하는 것이 있으면 하나씩 적고 모두 얼마인지 맺는다. 손님이 더해 보시지 않아도 된다
  const paid = plus.filter(x => x.count > 0 && x.price), inked = !set && !!lettering && dear > 0, inks = ownFee && price ? sold.count || 1 : timesOf(letterFee || { by: '', unit: '' }, base, { all: EVERY_INK.test(told) }), sum = (set ? deals.reduce((n, x) => n + x.price * x.count, 0) : unit * (sold.count || 1) + (inked ? dear * inks : 0)) + paid.reduce((n, x) => n + x.price * x.count, 0);
  // 얼마나 찾으시는지 모르면(「합주실 예약하고 마이크 2개요」) 모두 얼마인지 맺지 않는다
  const total = () => [...(set || sold.count && !few && (paid.length || inked) ? [...set ? deals.map(x => `${x.item} ${tally(x)} ${W.won(x.price * x.count)}`) : [`${sold.item}${one && sold.count === 1 ? '' : ` ${tally(sold)}`} ${W.won(unit * sold.count)}`], ...paid.map(x => `${x.label} ${tallyOf(x)} ${W.won(x.price * x.count)}`),
    ...inked ? [`${letterFee?.label || '레터링'}${inks > 1 ? ` ${inks}개` : ''} ${W.won(dear * inks)}`] : [], `모두 ${W.won(sum)}입니다.`, ...plus.filter(x => x.count < 0 || !x.price).map(plusSay), !set && lettering && dear === 0 && (letterFee || free != null) ? feeSay({ label: letterFee?.label || '레터링', price: 0 }) : '', ...asides]
    : [sold.count > 1 ? `${W.josa(`${sold.item} ${tally(sold)}`, '은/는')} 모두 ${W.won(unit * sold.count)}입니다.` : oneSay(), ...asides, ...plus.map(plusSay), lettering && dear !== null && (letterFee || free != null) ? feeSay({ label: letterFee?.label || '레터링', price: dear }) : '']), ...daySay(elsewhile([main, ...set ? read.rows : [], ...asks]))];
  // 되는지만 물으신 것은 더 받는 값을 알려 드린다. 견적에는 넣지 않는다
  const offers = plus.filter(x => x.count < 0).map(x => `${feeSay(x)} 함께 원하시면 알려 주세요.`);
  // 가격표의 상품을 그 이름과 세는 말로 부르셨으면(「티셔츠 30장」) 짐작한 것이 아니라 알리지 않는다
  const called1 = sold.per ? named([{ item: sold.item }], told) : null, plain = !!called1?.rows.length && !called1.other.length && tallied(told, sold.count, sold.per);
  // 여러 개면 값이 달라진다고 적어 두신 가게인지(「30장 이상 10,000원」). 몇 개인지 모르면(null) 걸리는 것이 하나라도 있는지 본다
  const tiered = known => (!price || ownFee) && deals.some((x, i) => stepped(ctx.canon, goodsNow, x.from, known ? x.all : null, known ? said.join('\n') : '') || longer(ctx.canon, menu, pairs[i][0], known));
  const noticed = (quote, elsewhen = false) => {
    if (read.alike && main && !plain) why.push(`상품을 「${main.item}」${W.josa(main.item, '으로/로').slice(main.item.length)} 읽었습니다.`);
    if (set && read.as.size) why.push(`함께 찾으시는 상품을 ${W.andWords([...read.as.keys()].map(row => `「${row.item}」`))}로 읽었습니다.`);
    if (day.moved.length && !(read.alike && main)) why.push(`받는 날의 값은 가격표의 ${W.andWords([...new Set(day.moved)].map(name => `「${name}」`))} 값으로 적었습니다.`);
    for (const name of day.odd) why.push(`${W.josa(`「${name}」`, '은/는')} 받는 날의 상품이 아닌 것 같습니다. 받는 날과 상품을 한 번 더 봐 주세요.`);
    if (day.hidden) why.push('가격표에 요일에 따라 더 받는 값이 있지만 적지 않았습니다. 함께 알려 드리려면 답장에 더해 주세요.');
    if (main?.by && !few && !plain && !day.moved.includes(main.by)) why.push(`「${main.item}」${W.josa(main.item, '은/는').slice(main.item.length)} 가격표의 「${main.by}」 값으로 셈했습니다.`);
    if (!set && sold.count > 1 && !read.sureCount) why.push(`수량을 ${W.josa(tally(sold), '으로/로')} 읽었습니다.`);
    // 받지 않는다고 적어 두신 것과 적어 두지 않으신 것은 다르다
    if (lettering && dear === null) why.push('레터링에 더 받을 값은 정하지 못해 적지 않았습니다.');
    else if (lettering && !letterFee && free == null) why.push('가격표에 레터링 추가금이 없어 더하지 않았습니다.');
    if (!quote && unread.length) why.push(`${W.josa(W.andWords(unread), '을/를')} 하나로 읽지 못했습니다. 손님 글을 보고 답을 더해 주세요.`);
    if (unsaid) why.push('케이크에 넣을 문구가 정해지지 않아 레터링 값은 넣지 않았습니다.');
    if (inkless) why.push(letterFee ? '레터링에 더 받을 값은 정하지 못해 적지 않았습니다. 가격표를 보고 답장에 더해 주세요.' : '가격표에 레터링 추가금이 없어 값은 적지 않았습니다.');
    // 「배달비 추가금 5,000원」처럼 더하는 값으로 적어 두신 것도 같다
    const ways = [...read.way, ...feesIn(ctx.canon).filter(name => new RegExp(`${/^(?:배달|배송|택배|퀵)/.exec(name)?.[0] || '(?!)'}(?!\\s*(?:비|말고|안|없이|아니|필요))`).test(told)).map(name => ({ item: name, price: feeOf(ctx.canon, name)?.price }))].filter((x, i, all) => x.price > 0 && !extra.some(y => flat(y.name) === flat(x.item)) && all.findIndex(y => y.item === x.item) === i);
    if (ways.length) why.push(W.wayWords(ways, '답장에 더해'));
    // 주말이나 야간처럼 때에 따라 붙는 값은 사장님이 정하신다
    if (!elsewhen && later()) why.push(`가격표의 ${later()} 값은 더하지 않았습니다. 더 받으시려면 금액을 고쳐 보내 주세요.`);
    if (!quote) { if (read.date && (read.eve || read.torn)) why.push(`받는 날을 ${W.josa(onDate(read.date), '으로/로')} 읽었습니다.`); return; }
    if (evening) why.push(`시각은 말씀이 없어 주문에 ${W.josa(W.clockKo(read.time), '으로/로')} 적습니다.`);
    else if (!read.sureWhen) why.push(`받는 때를 ${W.josa(slot(read), '으로/로')} 읽었습니다.`);
    // 몇 분이신지 말씀하셨는데 한 건 값만 적었으면 그렇게 알린다. 사람 수대로 받는 가게도 있다
    const came = (guests(ctx, told, menu).match(PEOPLE) || []).map(s => s.trim()).filter(s => !flat(main?.item || '').includes(flat(s)));
    // 「8인 회의실」의 8인은 방의 이름이고, 「다과 6명분」으로 셈한 여섯은 답장에 적은 수다
    for (const x of plus) if (x.by === 'head' && x.count > 0) { const i = came.findLastIndex(s => valueOf(s.replace(/\s*(?:명|사람|인|분)$/, '')) === x.count); if (i >= 0) came.splice(i, 1); }
    const crowd = [...new Set(came)].slice(0, 3).join(', '), people = one && count === 1 && !(main && PER_HEAD.test(main.item)) && !main?.by ? crowd : '';
    // 빌리는 자리는 몇 분이 오시든 값이 같지만, 들어가실 수 있는 인원인지는 사장님이 아신다
    if (crowd && main?.by && STAY.test(ctx.canon.industry || '')) why.push(`말씀하신 인원(${crowd})은 답장에 적지 않았습니다.`);
    if (set && !set.sure) why.push(set.loose ? `수량을 ${W.josa(deals.map(x => `${x.item} ${tally(x)}`).join(', '), '으로/로')} 읽었습니다.` : people ? `말씀하신 인원(${people})은 셈에 넣지 않고 하나씩으로 적었습니다.` : '수량은 하나씩으로 적었습니다.');
    if (!set && sold.count === 1 && !read.sureCount) why.push(people ? `말씀하신 인원(${people})은 셈에 넣지 않고 한 건 값으로 적었습니다.` : one ? '한 건으로 적었습니다.' : `수량은 ${W.josa(tally(sold), '으로/로')} 적었습니다.`);
    if (togo(ctx, told) !== told) why.push('포장해 가신다고 하셨습니다.');
    if (spare) why.push(`말씀하신 분량(${spare})은 셈에 넣지 않고 한 건 값으로 적었습니다.`);
    if (byDay) why.push('그때까지 되는 일정인지는 앱이 알지 못합니다. 살펴보고 보내 주세요.');
    if (!opens && !byDay) why.push('영업시간을 적어 두지 않으셔서 문 여는 때인지는 보지 못했습니다.');
  };
  /* 바라시는 때가 왜 안 되는지 사장님께 한 줄로 적는다. 다른 때를 여쭈었으면(more) 그 말까지 잇는다. 까닭은 가게 장부가 준 글이다(solio-studio-orders.cjs의 availability) */
  const cannot = (reason, more) => {
    // 한 번에 만들 수 있는 수를 넘는 주문이면 다른 때가 아니라 나누어 받으실지를 여쭌다(본체의 split). 쉬는 날이기도 하면 그 까닭까지 모두 적는다
    const many = /제작 한도/.test(reason);
    if (many && more) return `${W.josa(slot(read), '은/는')} 받을 수 없어 나누어 받으실 수 있는지 여쭙니다. ${reason.replace(/\s*나누어 받을 수 있는지 손님께 여쭤 보세요\./, '')}`;
    const [when, no, so] = many ? [W.josa(slot(read), '은/는'), `받을 수 없습니다. ${reason}`, ''] : /휴무일/.test(reason) ? [W.josa(onDate(read.date), '은/는'), '쉬는 날입니다.', '쉬는 날이라'] : /영업시간/.test(reason) ? [W.josa(W.clockKo(read.time), '은/는'), '영업시간이 아닙니다.', '영업시간이 아니어서']
      : [W.josa(slot(read), '은/는'), `받을 수 없습니다. ${reason}`, ''];
    return `${when} ${!more ? no : so ? `${so} 다른 때를 여쭙니다.` : `받을 수 없어 다른 때를 여쭙니다. ${reason}`}`;
  };
  /* 바라시는 때가 안 될 때 여쭐 말. 왜 안 되는지 손님이 아실 만큼만 적고, 되는 때를 골라 드린다 */
  const elsewhere = (reason, draft, options) => {
    const hard = '말씀하신 시간은 어렵습니다.', ask = W.slotText(options, draft, { today }), so = /휴무일/.test(reason) ? `말씀하신 ${W.josa(onDate(read.date), '은/는')} 쉬는 날입니다.` : /영업시간/.test(reason) ? `말씀하신 ${W.josa(W.clockKo(read.time), '은/는')} 영업시간이 아닙니다.` : NOT_YET.test(reason) ? '말씀하신 때까지는 준비가 어렵습니다.' : hard;
    const text = ask.includes(hard) ? ask.replace(hard, so) : [so === hard ? '' : so, ask].filter(Boolean).join(' ');
    return evening ? text.replaceAll(` ${W.clockKo(read.time)}`, '').replace('편한 시간이', '편한 날이') : text;
  };

  // 「쿠키 1,000원」 아래에 「10개 9,000원」이라고만 적은 줄은 어느 상품의 값인지 모른다. 둘을 더한 견적을 쓰지 않는다
  const lone = read.rows.some(row => !NAMELESS.test(row.item)) && (read.rows.find(row => NAMELESS.test(row.item)) || adrift(ctx.canon, said.join('\n'), sold.count));
  if (lone) return blank(`가격표의 「${lone.item} ${W.won(lone.price)}」이 어느 상품의 값인지 몰라 견적을 미리 쓰지 않았습니다. 상품 이름까지 적어 두시면 다음부터 써 둡니다.`);
  if (read.rows.length > 1 && !set && !money && !order) return blank('여러 상품을 함께 찾는 글이라 견적을 미리 쓰지 않았습니다.');
  if (read.rows.length > 1 && !set && (!read.together || !money && when)) return blank('여러 상품을 함께 찾는 글이라 견적을 미리 쓰지 않았습니다.');
  // 하지 않는다고 적어 두신 레터링을 부탁하셨으면 넣어 드린다고도, 얼마라고도 쓰지 않는다
  if (letterFee?.none && (lettering || wish || unsaid || back || read.lettering)) return blank('가격표에 레터링은 하지 않는다고 적어 두셔서 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.');
  if (plus.some(x => !x.count || x.price == null)) {
    // 하나마다 받으시는지만 적혀 있으면 셈할 수 있던 것이면 어떻게 적으면 되는지 알려 드린다
    const unsure = plus.filter(x => !x.count || x.price == null), basis = unsure.every(x => x.price && !x.by && !torn(x.name) && plusOf({ ...x, by: 'each', unit: '개' }) > 0) && unsure[0];
    return blank(`추가금이 붙는 부탁(${plus.map(x => x.label || '').join(', ')})이 있어 값을 정하지 않았습니다.${basis ? ` 가격표에 「${basis.label} 1개당 ${W.won(basis.price)}」처럼 하나마다인지 한 번인지 적어 두시면 다음부터 셈해 둡니다.` : ''}`);
  }
  if (spoken?.clash && (letterFee || free != null)) return blank('케이크에 넣을 문구를 여럿 적으셔서 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.');
  if (back?.clash && (letterFee || free != null)) return blank('어디까지가 케이크에 넣을 문구인지 정하지 못해 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.');
  if (inked && !inks) return blank(`레터링 값을 케이크마다 받으시는지 가격표에 적혀 있지 않아 견적을 미리 쓰지 않았습니다. 「레터링 1개당 ${W.won(dear)}」처럼 적어 두시면 다음부터 써 둡니다.`);
  // 「레터링은 그중 두 개만 해주세요」. 몇 개에 넣을지까지 적으셨으면 하나의 값으로 적지 않는다
  const partly = letterFee?.price && told.split(/(?<=[.!?~])\s+|\n+/).find(s => SOME_LETTERS.test(s));
  if (partly) return blank(puzzled(partly.trim()));
  if (set && lettering) return blank('여러 상품에 문구까지 부탁하신 글이라 견적을 미리 쓰지 않았습니다. 어느 것에 넣을지 살펴봐 주세요.');
  if (read.size && !unit) return blank(`가격표에서 「${item}」 값을 찾지 못해 견적을 미리 쓰지 않았습니다.`, { need: 'price', item });

  // 몇 시부터 몇 시까지라고 적으셨으면 몇 시간인지 다시 여쭙지 않는다. 묶음에서 얼마나인지 빠진 것도 비워 둔다
  if (bulk && (set || bulk === '시간' && spanIn(told))) return blank(set ? '얼마나 찾으시는지 적지 않은 상품이 있어 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.' : puzzled(spanIn(told)));
  const half = (set ? read.rows : [main]).map(row => halved(row, told)).find(Boolean);
  if (half) return blank(puzzled(half));
  // 「청소비까지 다 해서 얼마예요?」에서 상품을 읽지 못하고 청소비만 읽었으면 그것으로 견적을 쓰지 않는다
  if (when && main && (set ? read.rows : [main]).every(row => /(?:비|료|비용|요금|보증금)$/.test(flat(row.item)))) return blank(`「${main.item}」 말고 무엇을 찾으시는지 읽지 못해 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.`);
  // 손님이 그 값을 부르셨으면(「한 되 25,000원짜리」, 「3천원짜리 토퍼」) 답한 말이다
  const each = [...(set ? deals.map(x => x.price) : [unit]), ...(set ? read.rows : [main]).map(row => row?.by && menu.find(x => x.item === row.by)?.price), ...plus.map(x => x.price), dear].filter(Boolean);
  // 확실히 알아들은 말로만 금액을 적는다. 주문을 바꾸는 말이 셈에 들어가지 않았으면 비워 두고 그 말을 보여 드린다(solio-reply-sure.cjs)
  if (item && unit && count && (when || order || money)) {
    const heads = PERSONAL.test(ctx.canon.industry || '') || (set ? read.rows : [main]).some(row => row && (PER_HEAD.test(row.item) || PER_HEAD.test(row.by || '') || SOLO_SHOT.test(row.item))), times = row => { const from = row?.by && menu.find(x => x.item === row.by); return from ? Math.round(row.price / from.price) : 1; };
    const rows = (set ? read.rows : [main]).map((row, i) => ({ names: [row?.item, row?.by, called[i]?.item, called[i]?.by, ...set ? [] : [read.guess, ...day.names]], count: set ? set.counts[i] : count, cost: set ? row.price : price && !ownFee ? 0 : listed, base: row?.by && menu.find(x => x.item === row.by)?.price, ...amountOf(row) }));
    const lost = doubt(ctx, [...menu.filter(x => !read.sent.includes(x.item)), ...main ? [] : [{ item, price: unit }]], said, { rows, fees: plus.filter(x => x.count > 0).map(x => ({ name: x.name, count: x.count, cost: x.price || 0 })), others: extra.filter(x => !(x.count > 0)).map(x => x.name), letter: !!lettering || !!wish, addable: [...feesIn(ctx.canon).filter(name => !WHEN_FEE.test(name) || RUSH.test(name)).map(name => feeOf(ctx.canon, name)?.label || name), ...strays(ctx.canon, menu)], free: [...asks.map(row => row.item), ...read.gave, ...read.off], people: !heads || (set ? read.rows : [main]).some(row => row && /단체|커플|가족|그룹|패밀리/.test(row.item)) ? 0 : set ? Math.max(...set.counts) : count * times(main), told: [spare && Number.parseInt(spare, 10), solo && read.count].filter(Boolean) });
    // 몇 분이신지만 흐리면 한 분 값을 알리고 여쭙는다. 날도 말씀하지 않고 둘 가운데 고르시는 글이면 아래에서 값만 모두 알려 드린다
    few = lost?.why === 'who' && heads && !set && count === 1 && !asked && !target.files, either = lost?.why === 'or' && !when && read.rows.length > 1;
    if (lost?.why === 'tag') return blank(`손님은 「${lost.word}」${W.josa(lost.word, '을/를').slice(lost.word.length)} 찾으시고 가격표의 값은 ${W.won(unit)}이라 견적을 미리 쓰지 않았습니다.`, set ? {} : box);
    if (lost && !few && !either) return blank(puzzled(lost.say));
    // 하나의 값을 그대로 곱하지 않고, 이만큼이면 하나에 얼마인지 여쭌다
    if (!few && !either && tiered(true)) return blank('수량에 따라 가격이 다르다고 적어 두셔서 견적을 미리 쓰지 않았습니다.', set || ownFee ? {} : box);
  }
  if (item && unit && when && count) {
    const extras = [...deals.slice(1).map(x => ({ item: x.item, count: x.count, price: x.price, fee: false })), ...plus.filter(x => x.price && x.count > 0).map(x => ({ item: x.label, count: x.count, price: x.price, fee: true }))];
    if (dear === null) return blank('레터링에 더 받을 값을 정하지 못해 견적을 미리 쓰지 않았습니다.', ownFee ? { need: 'price', item: '레터링' } : {});
    if (dear) extras.push({ item: '레터링', count: inks, price: dear, fee: true });
    // 문구에 숫자가 들었으면 견적에는 숫자를 옮기지 않는다. 수량이나 금액으로 읽히지 않게 하려는 것이다. 손님께 드리는 글에는 문구를 그대로 적는다
    const terms = !lettering ? '' : /[<>@\d]/.test(lettering) ? '레터링 문구는 적어 주신 그대로 넣습니다.' : `레터링 문구 「${lettering}」`;
    const value = { item: sold.item, count: sold.count, price: unit, date: read.date, time: read.time, terms, image: '', rush: false, rate: 0, ...(extras.length ? { extras } : {}) };
    let seen;
    try { seen = preview(shop, store, value); } catch (e) { return blank(/^[^a-zA-Z]{4,170}$/.test(e.message) ? e.message : '견적을 미리 쓰지 못했습니다.'); }
    if (seen.reason) {
      const options = /제작 한도/.test(seen.reason) ? seen.options : others(ctx, store, rules, seen.order, seen.reason);
      if (asked && !options.length) return blank(seen.reason);
      why.unshift(cannot(seen.reason, true));
      noticed(false, true);
      return ready(write('offer', [...money && !unsure ? [...total(), ...daySay(day.rest)] : [], elsewhere(seen.reason, seen.draft, options), ...facts], { more: true, open: left(names, { added: money ? added : [], money: !unsure }) }));
    }
    if (unsure) return apart();
    if (few) {
      noticed(false);
      why.push('몇 분의 값인지 또렷하지 않아 한 분 값을 적고 여쭙니다.');
      return ready(write('ask', [...total(), ...facts, please(['인원']), letterAsk(names)], { more: true, open: left(names, { added, next: true }) }));
    }
    noticed(true);
    // 견적의 조건 줄은 메일에서는 말로 풀어 적는다
    const at = W.slotKo(seen.order, today), by = `${onDate(read.date)}까지`;
    const by1 = counter(ctx), per = name => { const x = paid.find(f => f.label === name); return x ? tallyOf(x).replace(/^\d+/, '') : by1(name); }, worded = { ...seen.order, unit: per(seen.order.item), ...(seen.order.lines ? { lines: seen.order.lines.map(x => ({ ...x, unit: per(x.item) })) } : {}) };
    const lines = W.quoteText(worded, '', { today }).split('\n').slice(1).map(line => (terms && line === terms ? `「${lettering}」 문구도 함께 넣어 드리겠습니다.` : (evening ? line.replace(`${at}에`, by) : line).replace(/ 1개 (?=[\d,]+원$)/, m => (one ? ' ' : m))));
    return ready(write('quote', [...lines, ...asides, ...offers, ...facts, letterAsk(names)], { open: left(names, { added, total: seen.order.amount, each }), item: sold.item, per: box.per, quote: { label: `${W.orderName(worded)}, ${evening ? by : slot(seen.order)}`, amount: seen.order.amount },
      order: { ...value, checkedDifference: seen.priceWarning }, checks: [W.won(seen.order.amount), evening ? by : slot(seen.order)] }));
  }
  // 한 번 여쭈었는데도 읽지 못한 것이 남으면 같은 것을 또 여쭙지 않는다
  if (asked) return blank(`${W.josa(W.andWords([!main && '상품', ...lack].filter(Boolean)), '을/를')} 읽지 못했습니다. 손님 글을 읽어 보고 답해 주세요.`);
  if (target.files) return blank('첨부 파일이 있습니다. 원래 메일에서 열어 보고 답해 주세요.');

  if (item && unit && (order || money) && !either) {
    if (unsure) return apart();
    const next = wants(few ? ['인원'] : []);
    if (few) why.push('몇 분의 값인지 또렷하지 않아 한 분 값을 적고 여쭙니다.');
    if (!next && !shut && !read.days && !read.times) return blank(!count && read.stray ? puzzled(read.stray) : '수량을 읽지 못해 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.');
    if (!few && !read.count && tiered(false)) why.push('수량에 따라 가격이 다르다고 적어 두신 것은 답장에 적지 않았습니다. 함께 알려 드리려면 답장에 더해 주세요.');
    noticed(false);
    return write('ask', [...total(), closed, ...facts, next, letterAsk(names)], { more: true, open: left(names, { added, total: set || !sold.count ? 0 : sum, each, next: !!next }) });
  }
  // 상품을 하나로 정하지 못했을 때. 비슷한 것이 있으면 그 값들을 알려 드리고 고르시게 한다. 없는 상품을 찾으셨으면 없다고 답하고, 하시는 상품이면 값만 적으시게 한다
  // 「케이크」만 적어 둔 가게에 「쌀케이크」를 물으셨으면 없다고 하지 않는다. 하시는 것인지는 사장님만 아신다
  // 적어 두신 상품인데 값만 또렷하지 않으면(「초코 케이크 시가」, 「매직 8만원부터」) 가격표에 없다고도, 비슷한 상품의 값으로도 답하지 않는다
  const { all, some } = near(W, menu, wanted), unpriced = !!wanted && !all.length && new RegExp(`(?<![가-힣a-z])${spaced(wanted)}(?=$|[^가-힣a-z]|[은는이가도](?![가-힣]))`, 'i').test(mend(`${ctx.canon.products || ''}\n${ctx.canon.priceList ? ctx.canon.priceList.typed : ctx.canon.pricing || ''}`)), gone = !!wanted && !all.length && !unpriced && headOf(W, menu, wanted).clean && !menu.some(row => flat(wanted).endsWith(flat(row.item)));
  const { rows: list, sizes } = unpriced ? { rows: [], sizes: [] } : read.rows.length > 1 ? { rows: read.rows, sizes: [] } : sized(wanted ? (some.length || !gone ? some : menu) : money || read.lettering || CHOOSE.test(body) || (read.date || read.time) && (WANT.test(body) || LIKE.test(body) || sized(menu, body).sizes.length > 0) ? menu : [], body);
  const need = wanted && !all.length ? { need: 'price', item: wanted } : {};
  if (list.length && (money || order || gone || CHOOSE.test(body))) {
    if (gone) why.push(`가격표에 「${wanted}」 값이 없습니다. 하시는 상품이면 값을 적어 견적으로 바꿔 보내세요.`);
    else if (need.need) why.push(`가격표에 「${wanted}」 값은 없어 비슷한 상품의 값을 적었습니다.`);
    if (later()) why.push(`가격표의 ${later()} 값은 적지 않았습니다. 함께 알려 드리려면 답장에 더해 주세요.`);
    // 때를 이미 말씀하셨는데 그때가 안 되면 상품과 함께 다시 여쭙는다
    const check = when && !byDay ? (() => { try { return availability(ctx, flow.schedule(store), { id: '', count: count || 1, date: read.date, time: read.time }, false); } catch { return null; } })() : null;
    const options = check?.reason && !check.split ? others(ctx, store, rules, { id: '', count: count || 1, date: read.date, time: read.time }, check.reason) : [];
    if (check?.reason) why.push(cannot(check.reason, options.length > 0));
    // 여러 상품을 짚으셨으면 고르시는 것일 수도, 모두 찾으시는 것일 수도 있어 수량까지 여쭙는다
    const pick = !one && read.rows.length > 1 ? ['상품', '수량'] : ['상품'], picks = W.josa(W.andWords(pick), '을/를'), both = W.josa(pick.join(', '), '을/를');
    const choose = options.length ? elsewhere(check.reason, '', options).replace(/ 가운데 편한 시간이 있으실까요\?$/, ` 가운데 편한 시간과 원하시는 ${both} 알려 주세요.`).replace(/ 괜찮으실까요\?$/, ` 가능합니다. 원하시는 ${picks} 알려 주세요.`)
      : check && !check.reason && rules?.hours ? `말씀하신 ${W.josa(slot(read), '은/는')} 가능합니다. 원하시는 ${picks} 알려 주세요.` : wants(pick, false);
    return write('price', [gone ? `말씀하신 ${W.josa(wanted, '은/는')} 지금 가격표에 없습니다. 가격표에 있는 상품은 아래와 같습니다.` : '', ...[...list, ...elsewhile(list)].slice(0, LIST).map(row => `${row.item} ${W.won(row.price)}`), (read.lettering || lettering) && !wish ? feeSay(letterFee) : '', shut ? closed : '', ...facts, choose, letterAsk(list.map(row => row.item))],
      { more: true, open: left([...[...list, ...day.other].map(row => row.item), all.length || gone ? wanted : '', read.lettering && letterFee?.price != null ? '레터링' : ''], { sizes, listed: list.length <= LIST, next: true }), ...need });
  }
  // 그날 여는지를 물으셨으면 쉬는 날인지부터 답한다
  if (facts.length) return write('fact', [done.has('영업시간') ? closed : '', ...facts, CLOSE], { open: left([], { money: false }) });
  // 견적 비서가 이미 빠진 조건을 여쭙는 글을 지어 두었으면 그 글을 쓴다. 작업 내용과 납품일, 수정 횟수를 여쭙는 글(kind)은 맡기는 일을 하는 곳(jobs)에서만 쓴다. 케이크를 찾으신 분께 수정 횟수를 여쭙지 않는다
  const draft = String(t.replyDraft || '');
  if (/알려\s*주/.test(draft) && (t.tradeMissing || t.kind === 'quote' && jobs)) return write('ask', [draft.replace(/^안녕하세요\.\s*/, '')], { more: true, open: left(Object.values(t.orderFields || {}).map(String)) });
  if (wanted && (order || money)) return blank(`가격표에서 「${wanted}」 값을 찾지 못해 견적을 미리 쓰지 않았습니다.`, { need: 'price', item: wanted });
  if (read.several) return blank('여러 상품을 함께 찾는 글이라 견적을 미리 쓰지 않았습니다.');
  return blank(money ? '값을 정하지 못해 견적을 미리 쓰지 않았습니다.' : order && (read.count || read.date || read.time) ? '찾으시는 상품을 알아보지 못해 견적을 미리 쓰지 않았습니다. 손님 글을 보고 답해 주세요.' : '가게 정보에 답이 없어 비워 두었습니다. 답을 적어 보내 주세요.');
}

/* 묻는 말 없이 적은 글을 카드로 세울까. 앱에서 답장한 대화에 온 글은 늘 세운다(「첫 번째 시간으로 할게요」를 읽지 못했다고 조용히 넘기지 않는다).
   처음 온 글은 주문으로 읽힐 때만 세운다. 업체가 보낸 안내는 세우지 않는다 */
function stands({ ctx, W, menu, target: raw }) {
  const target = leaned(raw);
  const { said, after } = target;
  if (!said) return target.files === true;
  if (after) return true;
  if (NOTICE.test(said)) return false;
  const r = readOne(ctx, W, menu, said);
  return r.rows.length ? !!(r.count || r.date || r.time || WANT.test(said) || bare(r.row, said)) : WANT.test(said) && !!r.guess && !!(r.count || r.date);
}

/* 견적을 보낸 손님의 글에 답할 것이 남았는지. 「그대로 진행해 주세요」처럼 부탁하는 꼴일 뿐이면 묻지 않은 것으로 본다.
   그 견적과 다른 날이나 시각을 적으셨거나 읽지 못한 때가 있으면 물으신 것이다(「내일 오후 4시도 가능할까요?」).
   확정한 뒤에 온 글이면 묻는 꼴이 아니어도 취소, 보낸 돈, 불편, 바꾸는 말은 답할 것이다(「사정이 생겨 예약 취소할게요」) */
function asksStill({ ctx, W, menu, quoted, said, t }) {
  if (quoted.confirmed && (t.orderAlert || HOLD.some(([re]) => re.test(said)))) return true;
  if (unanswered(W, said.replace(AGREE, ' '), { names: [quoted.item], used: [quoted.count] }).open.length) return true;
  if (!saysWhen(said)) return false;
  const r = readOne(ctx, W, menu, said);
  return !(r.date || r.time) || !!r.date && r.date !== quoted.date || !!r.time && r.time !== quoted.time;
}
/* list는 답장 장부가 낸 것이다(사장님이 고쳐 적어 두신 글과 값은 mine에 있다).
   아직 누르지 않았거나 못 보낸 답장(settled)은 지금 자료로 새로 쓴다. 이미 누른 답장은 누른 때의 받는 분, 글, 견적을 그대로 보인다. 원래 메일이 지워졌거나 그 대화에 다른 글이 왔어도 어찌 되었는지 정하실 때까지 세운다.
   돌려주는 것은 카드 번호마다의 답장(replies), 세우지 않을 카드 번호(hide), 보낸 견적에 온 답(answers)이다 */
function prepare({ ctx, store, list, words: W, now = Date.now() }) {
  const out = { replies: new Map(), hide: new Set(), answers: [] }, menu = catalog(ctx), threads = new Map((ctx.inbox || []).map(x => [x.t.id, x]));
  for (const raw of list?.targets || []) {
    const row = { ...raw, texts: raw.said, said: raw.said.join('\n\n') };
    const state = { queued: 'holding', sending: 'holding', failed: 'failed', unknown: 'unknown' }[row.state] || 'ready', settled = state === 'ready' || state === 'failed';
    // 원래 메일. 훑는 사이 바뀌었거나, 이미 누른 답장의 메일이 지워졌으면 없다
    const item = [threads.get(row.threadId)].find(x => x?.t.evidenceId === row.evidenceId), t = item?.t || { id: row.threadId, subject: row.title, lastAt: row.lastAt }, ref = item?.ref || '', quoted = quotedOf(store, row.after);
    const target = item && quoted && (row.asks || quoted.confirmed) ? { ...row, asks: asksStill({ ctx, W, menu, quoted, said: lean(row.said), t }) } : row;
    // 원문이 서로 다르거나, 연락하지 말라고 한 손님이면 답장을 내지 않는다
    if (settled && (!item || item.conflict || item.unread || item.closed || refused.test(target.said || t.evidence || t.request || ''))) continue;
    const cardId = cardOf(t.id);
    if (out.replies.has(cardId)) continue;
    for (const id of target.twins) out.hide.add(cardOf(id));
    // 보낸 견적에 온 답은 그 주문의 줄이 맡는다. 확정한 뒤에 온 인사는 답할 것이 아니다. 기한이 지났거나 조건을 바꾸는 중이면 주문의 줄에 서지 않으므로 답장 칸으로 보인다
    const at = Number(t.lastAt) || 0, live = quoted && !quoted.confirmed && !quoted.change && now < quoted.expires;
    if (item && live && (!target.asks || ACCEPT.test(target.said))) out.answers.push({ order: quoted, at, said: target.said, ref });
    if (settled && !target.asks && !target.quote && (live || (quoted?.confirmed ? at > quoted.confirmedAt : !quoted && !stands({ ctx, W, menu, target })))) continue;
    let made;
    if (!settled) made = { kind: 'write', text: target.text, quote: target.shown || null, open: [], why: state === 'unknown' && target.newer ? ['이 답장을 누르신 뒤에 손님이 새 글을 보냈습니다. 갔는지 정하시면 새 글의 답장을 써 드립니다.'] : [] };
    else try { made = compose({ ctx, store, W, menu, t, target, ref, price: target.mine?.price || 0, now }); }
    catch { made = { kind: 'write', text: '', quote: null, more: false, open: [], why: ['답장을 미리 쓰지 못했습니다. 손님 글을 읽어 보고 답해 주세요.'] }; }
    if (settled && target.quote && target.mine?.text) made.why = ['견적 비서에서 셈한 견적이 따로 있습니다. 「처음 글로 되돌리기」를 누르면 그 견적이 보입니다.'];
    if (settled && !target.to) made.why.unshift('답장 받을 주소가 분명하지 않습니다. 원래 메일에서 답해 주세요.');
    if (settled && target.twins.length) made.why.push('같은 글이 여러 번 와서 한 번만 답합니다.');
    if (target.answeredAt) made.why.push('같은 손님이 같은 글을 앞서 보내셨고, 그때 답장을 보냈습니다.');
    // 고쳐 적으신 글은 그대로 돌려 놓는다. 고치지 않은 글은 못 보냈어도 지금 자료로 다시 쓴 것을 보인다
    const mine = settled && target.mine?.text || '', edited = !!mine || !settled && target.edited === true, text = mine || made.text;
    const { order = null, checks = [], more, need = '', item: name = '', per = '개' } = made;
    // 메일함에서 처음 보내는 것인지는 넣지 않는다. 한 통을 보내면 같은 메일함의 다른 답장도 함께 바뀌기 때문이다. 그 확인은 장부가 누를 때 다시 한다.
    // 이미 누른 답장이면 지금 새로 쓴 글도 넣지 않는다. 날이 지나 그 글이 달라져도 「갔어요」와 「안 갔어요」는 한 번에 듣는다
    const mark = hash(JSON.stringify([target.id, target.evidenceId, target.said, ...(settled ? [made.kind, made.text, order] : []), target.state, target.code, target.at]));
    out.replies.set(cardId, { mark, title: String(t.subject || '답변할 문의').slice(0, 150), kind: made.kind, state, code: target.code, to: target.to, from: target.from, provider: target.provider, said: target.said || String(t.evidence || t.request || ''), at, files: target.files,
      text, edited, late: !!mine && target.mine.late === true, quote: made.quote, first: target.first, why: made.why, open: made.open, need, item: name, per,
      send: { id: target.id, threadId: target.threadId, evidenceId: target.evidenceId, ref, cardId, own: made.text, more, order, checks, quoteId: target.quoteId || '', price: target.mine?.price || 0 } });
  }
  // 같은 분이 다른 메일로도 물으셨으면 두 답장이 어긋나지 않게 알려 드린다
  for (const [cardId, r] of out.replies) if (r.to && [...out.replies].some(([id, x]) => id !== cardId && x.to?.address === r.to.address)) r.why.push('같은 손님이 보낸 문의가 더 있습니다. 함께 보고 답해 주세요.');
  return out;
}

module.exports = { prepare, compose, stands, unanswered, cardOf };
