'use strict';
/* 손님 문의를 AI가 알아듣고 값은 가게가 적어 둔 표에서 셈하는 길(2026-12-25). 파일, 화면, 통신을 모르는 순수한 부분이다.
   AI에는 가게가 적은 차례 그대로 번호를 매긴 값표와 연락처를 가린 손님 글만 보낸다. AI는 줄 번호와 개수, 규칙 번호와 횟수, 날짜, 사장님께 넘길지만 답하고 돈은 답하지 않는다.
   총액은 언제나 여기서 셈한다. 고른 줄의 근거가 손님 글에 없거나 값의 뜻이 하나로 서지 않으면 셈하지 않고 사장님께 넘긴다.
   켜고 끄는 자리는 회사 서버의 solio-plans.mjs(SOLIO_READ) 하나다. 꺼져 있으면 readAsk는 받은 것을 그대로 돌려준다. */
const { daysFor, restDays, weekOf } = require('./solio-shop-days.cjs'), { daysIn, narrow } = require('./solio-day-words.cjs');
const { maskSensitive } = require('./bizplan-profile-schema.cjs');
const { eachOf, stepped: bulkIn } = require('./solio-order-shop.cjs');

const ONCE = '한 번 더하기', EACH = '개수마다 더하기', PLUS = '비율 더하기', MINUS = '비율 깎기', TIER = '수량이나 크기 구간', NOTE = '조건만';
const EFFECTS = Object.freeze([ONCE, EACH, PLUS, MINUS, TIER, NOTE]), ADDS = [ONCE, EACH, PLUS, MINUS];
const LIMITS = Object.freeze({ rows: 150, row: 200, store: 200, said: 1500, count: 99999, won: 1e9 });
// 누리집에서 긁어 붙인 글에는 보이지 않는 글자가 섞여 있다. 그대로 두면 빈 줄이 되거나 전화번호가 갈라져 가려지지 않는다
const str = v => (typeof v === 'string' ? v.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '') : ''), isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), list = v => (Array.isArray(v) ? v : []);
const tidy = s => s.replace(/\s+/g, ' ').replace(/^(?:[\s,./·•▪|→>:)=-]|~(?!\s*\d))+|[\s,./·•▪|→>:(=-]+$/g, '').trim(), bare = s => s.replace(/\([^()]*\)/g, ' ');
const flat = s => s.replace(/\s/g, '').toLowerCase(), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 이름 뒤에 값이나 셈하는 법을 붙여도 한 줄의 한도(row)를 넘지 않게 30자를 남긴다
const cut = s => (s.length > LIMITS.row - 30 ? s.slice(0, LIMITS.row - 31) + '…' : s), comma = n => Math.abs(n).toLocaleString('en-US'), number = s => Number(s.replaceAll(',', ''));

/* ── 돈 읽기 ── 「12,300원」, 「1만 2천원」, 「1.2만 원」, 「7만」, 「₩1,200」, 「12300」. 「7,000장」처럼 세는 말이 붙은 수와 모델 번호는 돈이 아니다 */
const COUNTED = /^(?:대|\s?(?:단어|글자|곡|톤|cc|평형|학년|리터|미터|센치|센티|초|점|장|매|개|건|부|권|벌|세트|박스|상자|팩|묶음|명|인분?|분|시간|일|주|개월|월|년|번|회|호|구|판|도|폭|평|층|곳|군데|자|쪽|페이지|단|줄|수|컷|다발|송이|병|통|롤|잔|캔|켤레|마리|봉지|그릇|접시|자루|채|알|그램|키로|cm|mm|km|m|kg|g|ml|l|px?|%|×|x|\*|헤베|㎡|인치))(?=$|[^가-힣A-Za-z]|이상|이하|이내|이나|미만|초과|까지|부터|기준|당|씩|짜리|정도|[이은는을를의에로만])/i;
/* 「단가 : 800」처럼 값의 딱지 바로 뒤에 적은 작은 수는 돈이고, 「폭 300~700 이하」의 수는 크기다 */
const LABELED = /(?:가격|비용|요금|금액|단가|판매가|정가|할인가)\s*[:：=]\s*$/, LENGTH = '(?:높이|가로|세로|폭|너비|길이|두께|지름|깊이|둘레|무게)\\s*(?:약\\s*)?', SIDE = new RegExp(`${LENGTH}\\d[\\d.,]*\\s*[~x×*-]\\s*$`), SIDE_OF = new RegExp(`${LENGTH}$`), SIDE_END = /^\s*(?:이하|이상|미만|이내|초과|까지|[x×*~]\s*\d)/;
/* 「100원형」, 「레벨1 원데이」의 원은 돈의 원이 아니다. 「탁자 3000 원형」, 「배너 1500 원단」의 수는 크기인 때가 많다. 「엽서 1,500원목걸이」는 엽서의 값과 목걸이를 붙여 쓴 것이다 */
const SHAPED = /^\s*원(?:[형탁통목단](?![가-힣])|[형목]\s?(?:테이블|탁자|식탁|책상|의자|침대|선반|도마|트레이|액자|가구|책장|스툴|벤치|상판|판|틀|거울|러그|매트|쟁반|접시|케이크|기둥|마루|바닥))/;
/* 「식탁 3,000 원목 650,000원」의 뒤 값은 앞 수의 이백 배라 앞 수가 크기고, 「정규반 4,500 원목 도마 9,900」의 둘은 엇비슷해 저마다 값이다 */
const sizeLike = (plain, won, after) => { const [, all, man] = /(\d{1,3}(?:,\d{3})+|\d{4,})|(\d+(?:\.\d+)?)\s*만/.exec(after) || [], next = all ? number(all) : man ? man * 10000 : Infinity; return won < 10000 && (plain.includes(',') ? next >= won * 50 : won < 1000 || next >= won * 5); };
const WON_LIKE = '[형두단피목탁룸]|통(?!일)|하[는면시신실]|데이|어민|컬러|칼라|포인트|터치|웨이', NOT_WON = `(?!${WON_LIKE})`, WON_WORD = new RegExp(`^\\s*원(?=${WON_LIKE})`), NUM = String.raw`\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?`;
/* 「1만 2천 3백원」의 백은 바로 뒤가 원일 때만, 「3만 5,000원」의 뒤 수는 원까지 적혔을 때만 앞의 돈에 잇는다 */
const TEN = String.raw`만(?=\s*(?:\d\s*천\s*)?(?:\d\s*백\s*|\d{3,4}\s*|\d,\d{3}\s*)?원)`, MONEY = new RegExp(String.raw`(?<![\d.,A-Za-z×]|\d-)(?:₩\s*)?(?:(${NUM}|(?<=^|[\s:(])(?=${TEN}))\s*만(?:\s*(\d)\s*천)?(?:\s*(\d)\s*백(?=\s*원)|\s*(\d{3,4}|\d,\d{3}(?=\s*원))(?![\d,]))?|(\d+(?:\.\d+)?)\s*천(?:\s*(\d)\s*백(?=\s*원)|\s*(\d{3})(?![\d,]))?|(${NUM}))(?!\d|-\d)(\s*원${NOT_WON})?`, 'g');
/* 「만5천5백원」, 「만 5,000원」의 만은 1만이다 */
const BARE_TEN = new RegExp(String.raw`(?<=^|[\s:(])(?<!\d\s*)${TEN}`, 'g');
/* 「게임 코인 1만 9,000원」, 「상품권 5만 4,800원」의 앞 수는 산 만큼이고 뒤가 값이다 */
const FACE = /(?:코인|포인트|캐시|상품권|금액권|기프트\s?카드|충전|머니|다이아|마일리지)\s*$/;
function moneys(source) {
  // 「15.000원」의 마침표는 천 단위를 끊은 것이다
  const out = [], text = source.replace(/(?<![\d.,])(\d{1,3})\.(\d{3})(?=\s*원)/g, '$1,$2');
  for (const m of text.matchAll(MONEY)) {
    const [all, man, manChun, manBaek, manRest, chun, chunBaek, chunRest, plain, unit] = m, before = text.slice(0, m.index), after = text.slice(m.index + all.length), signed = /[+＋]\s*$|[(\s]-$/.test(before) || all.startsWith('₩') || LABELED.test(before);
    if (manRest?.includes(',') && FACE.test(before)) { const at = m.index + all.lastIndexOf(manRest); out.push({ start: at, end: m.index + all.length, won: number(manRest), small: false }); continue; }
    const won = Math.round(man !== undefined ? number(man || '1') * 10000 + Number(manChun || 0) * 1000 + Number(manBaek || 0) * 100 + number(manRest || '0') : chun ? Number(chun) * 1000 + Number(chunBaek || 0) * 100 + Number(chunRest || 0) : number(plain));
    // 「원」이 없으면 세는 말이 붙지 않은 천 원 넘는 수만 돈으로 본다. 「2027」이나 「00123」은 백 원 단위로 떨어지지 않는다. 백 원 단위는 「+300」이나 「1호 300, 2호 1,300원」처럼 값이 늘어선 줄에서만 본다
    const small = !!plain && won < 1000, listed = /[호장매개구형]\s$/.test(before) && /^\s*[,/·]/.test(after);
    const odd = plain && (won % 10 || (!plain.includes(',') && (won % 100 || plain.startsWith('0')))), word = !plain && /^(?!부터|정도|대(?![가-힣])|내외|안팎|이상|이하|미만|까지|씩|추가|할인)[가-힣]/.test(after);
    // 그 앞의 수는 크기나 차례다(「1200 원형」, 「레벨1 원데이」). 「커트 20,000원컬러」와 「정규반 35,000 원목 도마」처럼 값만큼 크면 앞 상품의 돈이다
    const like = unit ? '' : WON_WORD.exec(after)?.[0] || '', paid = !!like && (!plain || (won >= (like === '원' ? 100 : 1000) && !(SHAPED.test(after) && sizeLike(plain, won, after)) && (plain.includes(',') || !(won % 100))));

    if (!unit && plain && ((like && !paid) || SIDE.test(before) || (SIDE_OF.test(before) && SIDE_END.test(after)))) continue;
    // 「번역 1,000~2,000자 70,000원」의 1,000은 값이 아니라 글자 수의 앞쪽이다
    const spread = /^\s?[~–-]\s?\d[\d,]*(?:\.\d+)?/.exec(after);
    if (!unit && spread && COUNTED.test(after.slice(spread[0].length))) continue;
    if (!unit && !paid && (COUNTED.test(after) || (/[A-Za-z]-$/.test(before) && plain && !plain.includes(',')) || (!signed && (odd || word)) || (small && (won < 100 || won % 100 || !(signed || listed))))) continue;
    out.push({ start: m.index, end: m.index + all.length + (paid && like === '원' ? 1 : 0), won, small: small && !unit && !signed });
  }
  return out.some(m => !m.small) ? out : [];
}
const unmoney = s => moneys(s).reduceRight((t, m) => `${t.slice(0, m.start)} ${t.slice(m.end)}`, s);
/* 값 바로 앞뒤의 말로 「부터」, 폭(3,000~7,000원), 문턱(20만원 미만이면), 부호를 가른다. 「머리 손질 - 12,300원」의 줄은 빼는 표가 아니다 */
const FROM = /^(?:대(?=부터|$|[^가-힣])|\s*(?:부터|~(?!\s*\d)|\+\s*[@aα&]|이상|내외(?![부측])|안팎|정도|쯤|전후))+/i;
const GATE = /^\s*(?:\((?:배송비?|택배비?|부가세|vat|포함|미포함|불포함|제외|별도|할인|전|후|\s)+\)\s*)?(이상|초과|(?:을|를)?\s*넘|미만|이하|까지|이내|안\s*(?:되|넘))(?=\s*(?:이?시?면|[은는을기]|시(?![가-힣])|일\s|주문|결제|구매|구입|이용|상당|무료|배송|택배|할인|서비스|[₩\d]))/;
function values(text) {
  const all = moneys(text), out = [];
  for (let i = 0; i < all.length; i++) {
    const m = { ...all[i] }, next = all[i + 1], before = text.slice(0, m.start), gate = GATE.exec(text.slice(m.end));
    if (gate) { const over = /이상|초과|넘/.test(gate[1]) && !/안/.test(gate[1]); out.push({ ...m, won: m.won + (/초과|넘|이하|까지|이내/.test(gate[1]) ? 1 : 0), gate: over ? 'over' : 'under' }); continue; }
    if (next && /^\s*(?:~|-|–|에서)\s*$/.test(text.slice(m.end, next.start))) { m.end = next.end; m.from = true; i++; }
    const more = FROM.exec(text.slice(m.end));
    if (more) { m.from = true; m.end += more[0].length; }
    // 「1~3만원」은 앞 수에 돈을 세는 말이 없어도 폭으로 적은 돈이다
    const low = /(?<![\d.])\d[\d.]*\s*(?:만|천)?\s*~\s*$/.exec(before);
    if (low) m.start -= low[0].length;
    if (low || /(?:최저|최소|최대|약|대략|평균)\s*$/.test(before)) m.from = true;
    m.sign = /[+＋]\s*$/.test(before) ? 1 : /[△▽]\s*$|\([-−–]$/.test(before) || (/\s[-−–]$/.test(before) && OFF.test(text)) ? -1 : 0;
    // 「큰 판은 곳당 -7,000원」의 줄은 이름과 값을 잇는 것인지 빼는 표인지 갈린다
    m.dash = !m.sign && /\s[-−–]$/.test(before) && PER.test(before);
    out.push(m);
  }
  return out;
}

/* ── 줄의 뜻을 가르는 말 ── */
const ADD = /추가(?!(?:로)?\s*(?:구매|주문|구성|(?:더\s*)?할인|[&/]))|더하|더함|할증|가산/, OFF = /할인(?!\s*(?:가|된|판매|행사가))|깎|빼|차감|감액|낮은\s*값/, MORE_PAY = /(?:^|\s)더(?=$|[\s(.])|더\s*(?:받|붙|내|드|들)/;
/* 「먼 지역 추가 배송비」는 기본 배송비와 함께 받는 돈이다 */
const MORE_SHIP = /추가\s*(?=배송|택배|배달|운송)/;
/* 「최소 주문 금액 13,000원」, 「최소 출장 70,000원」. 합계가 이보다 적으면 받을 수 있는지 사장님이 정한다 */
const LEAST = /^최소\s*(?:(?:주문|결제|구매|출장|시공|작업|이용|제작)\s*)?(?:금액|비용|요금|비)?[은는]?$/;
/* 값 바로 뒤에 붙은 말. 「추가」, 「씩 더함」, 「을 더 받습니다」, 「할인」 */
const ADD_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:추가(?!(?:로)?\s*(?:더\s*)?할인)|더(?=$|[\s(.,하해함받붙내드들])(?!\s*할인)|할증|가산|(?:별도|따로)(?!\s*(?:문의|견적|상담)))/, OFF_AFTER = /^\s*(?:을|를|이|가|씩|까지)?\s*(?:추가(?:로)?\s*)?(?:더\s*)?(?:할인(?!\s*(?:가(?:격)?(?![가-힣])|중(?![가-힣])|중(?:입|이)|판매|행사|된|특가))|깎|빼|차감|감액|낮은)/;
/* 「10,000원 할인중」, 「10,000원 할인된 가격」은 그만큼 깎아 준다는 말로도, 깎아서 그 값에 판다는 말로도 읽혀 셈하지 않는다. 「10,000원 할인판매」는 파는 값이다 */
const ON_OFFER = /^\s*(?:에|으로|로)?\s*할인\s*(?:중(?![가-힣])|중(?:입|이)|행사|된)/;
/* 「포장비 2,000원 포함」, 「포장비 2,000원은 상품 값에 포함」, 「(포함: 포장비 2,000원)」, 「(포장비 2,000원 상당 무료)」는 이미 값에 든 돈이다. 「포함 사항: …」은 뒤에 늘어놓은 것의 제목이다 */
const HELD_IN = /^\s*\)?\s*[이가도은는]?\s*(?:\(|→|➜|->|=>)?\s*(?:(?:상당의?|어치|모두|이미|기본|다|[가-힣]{0,3}\s?(?:값|가격|금액|요금|비용|품가))(?:에는?|이|은|는)?\s*)*(?:포함(?!\s*(?:사항|내역|내용|품목|구성|[:：]))|(?:무료|서비스|증정)(?=\s*(?:[),./]|$|입니다|이에요|예요|로\s?(?:해\s?)?드|드려|드립|제공))|(?:별도|추가)\s*(?:청구|비용|요금)?\s*(?:없|안\s*받))/, HELD_UNDER = /\(\s*(?:기본\s*)?(?:포함|증정|서비스|무료(?:\s*제공)?)\s*(?:사항|내역|품목|구성)?\s*[:：][^()]*$/, FEE_NAME = /(?:비용?|료|부가세|vat|추가금|옵션)$/i;
const WORK = /(?:디자인|시안|도안|제판|스크린|샘플|설치|철거|포장|편집)비/, FEE = new RegExp(`배송|택배|배달|퀵|출장비|운송|운임|주차비|수수료|급행료|${WORK.source}`), SHIP = /배송|택배|배달|퀵|운송|운임/;
/* 「리본을 금색으로 바꾸면 얼마」는 더하는 돈이고, 「7장 이상이면 얼마」, 「작은 방이면 얼마」, 「둘을 구매하면 얼마」는 파는 값이다 */
const IF = /(?<!이상|이하|미만|초과|부터|(?:구매|주문|구입|결제)하)(?<=[하되드우추꾸키리기시]|[가-힣]으)면(?=[\s,(]|$)|(?<!(?:이상|이하|미만|초과|이내)[일인할]?\s?)경우(?:에는|엔|에)?\s*$|바꾸기|(?:넘으면|넘기면|초과하면|초과\s*시).*마다|늘\s*때/;
const AFTERWARD = /(?:무료|포함|까지)[^\d]{0,14}(?:이후|초과|그\s*뒤)/;
const CASH = /취소|환불|노쇼|no-?show|지각\s?시|불참\s?시|위약금|예약금|계약금|보증금|선금|착수금|적립금|마일리지|페이백|캐시백/, BACK = /^\s*(?:을|를|은|이|가)?\s*(?:돌려|환불|적립|환급|페이백|(?:선\s*)?입금)/;
const PER = /(?:때|개|장|매|벌|대|건|명|인|사람|곳|군데|방|벽면|세대|가구|권|판|구|쪽|평|평수|번|회|팀|자|박스|세트|상자|제품|상품|케이크|페이지|헤베|㎡|m|미터|kg|키로|킬로|시간|(?<=\d\s?)분|색|도|면|단|줄|자리|층|칸|박|송이|다발|병|팩|묶음|봉지|롤|마리|(?<=\d\s?)점|켤레|족|쌍|곡|컷|잔|그릇|접시|캔|통|자루)\s*(?:마다|당(?!일)|씩)|(?<!\d)1\s?(?:개|장|매|벌|대|명|인|권|구|쪽|평|번|회|박스|세트|상자|시간|마리|층)\s*(?:더\s*)?(?:추가|늘)(?:\s*시(?![가-힣])|하면|하실|할\s*(?:때|경우)|될\s*(?:때|경우)|되면|날\s*때|어날\s*때|마다)/;
const ONE = /한\s*번|1회\s*(?:만|한정|한해|적용)|[내당]\s*1회(?![가-힣])|주문당|건당|배송|택배|배달|퀵|출장|운송|운임|급행료|(?:디자인|시안|도안|제판|샘플|편집)(?:비|[을를]?\s*(?:맡기|의뢰|부탁))|찾아가|픽업|방문|수령/;
/* 값을 물어봐야 아는 줄. 수량이나 크기마다 값이 다르다는 말은 표에 이미 줄로 있으니 조건으로만 본다 */
const APART = /별도|따로|시가|견적|[미불]포함/, UNKNOWN = /별도|따로|시가|견적|[미불]포함|(?:상담|문의|협의)\s*(?:후|뒤에?|로|시)?\s*(?:결정|정함|정한다|정합니다|조율)?\s*$|달라|다름|차이|변동/;
/* 「답례품은 7일 전에 일정 문의」는 날짜를 맞추자는 말이지 값을 모른다는 말이 아니다 */
const ASK_DAY = /(?:일정|날짜|예약|재고|시간)[은는을를이가]?\s*(?:[가-힣]+으?로\s*)?(?:상담|문의|협의|조율)/;
/* 「정왕동 배달 가능합니다」, 「오전 10시부터 4시 사이에 배송됩니다」, 「입금 시 주문 가능합니다」는 더 받는 돈이 아니라 보내 주는 곳과 때를 적은 말이다. 「전국 택배 가능」은 택배비를 알 수 없어 그대로 둔다 */
const SERVED = /배달\s?(?:이\s?)?(?:가능|됩니다|돼요|해\s?드|갑니다|합니다|드립니다)|(?:\d\s?시|오전|오후|당일|익일|다음\s?날|\d\s?일)[^.]*(?:배송|배달|발송|출고)\s?(?:이\s?)?(?:됩니다|돼요|되어요|해\s?드립니다|합니다|시작|완료)|(?:주문|예약|접수)\s?(?:이\s?)?(?:가능|마감)[^.]{0,6}$/, COSTS = /추가|별도|따로|비용|요금|유료|부담|착불|선불|발생|청구|문의|상담|협의|견적|상이|다르|달라|다릅|차등|부과|(?:배송|택배|배달|퀵|출장)[비료]|[₩원]/;
const SURE = /정확한|최종|확정|실제\s*(?:값|금액|가격)/, BY_SIZE = /(?:수량|장수|매수|크기|사이즈|호수|평수|종이|재질|면)[^.]*(?:마다|따라|별로)/;
/* 부가세를 받는 때를 적은 말. 「카드 결제 시」, 「세금계산서 발행을 원하시면」 바로 뒤에 부가세가 오거나, 「부가세 별도(카드 결제 시)」처럼 뒤에 온다. 「현금 결제 시 부가세 제외」는 더하는 돈이 아니다 */
const PAY_TAX = /(?:(?:신용|체크|세금|현금)\s?)?(?:(?:카드|계산서|영수증|증빙(?:서류|자료)?)[가-힣\s]{0,12}?(?:시(?:에는?)?|경우(?:에는?|는)?|면|때(?:에는?|는)?|[은는])|카드\s?(?:결제|계산)|(?:계산서|영수증)(?:\s?(?:발행|발급))?)\s*$/, PAY_AFTER = /^\s*\(\s*(?:신용|체크|세금|현금)?\s?(?:카드|계산서|영수증|증빙)[^()]*?(?:시|경우|때|만|면)\s*\)/;
const CASH_TAX = /(?:현금(?!\s?영수증)|이체|입금|무통장)[가-힣\s]{0,8}(?:시(?:에는?)?|경우(?:에는?|는)?|면|때(?:에는?|는)?|[은는])\s*$/;
const VAT = /(?:부가세|부가가치세|vat)(?:\s*\((?:부가세|부가가치세|vat)\))?(?:\s*\(\s*10\s*(?:%|퍼센트|프로)\s*\))?\s*(?:(?:는|가|은|이)\s*)?(?:10\s*(?:%|퍼센트|프로)\s*)?(?:(?:는|가|은|이|를|을)\s*)?(별도|따로|미포함|불포함|제외|추가|더|포함|(?:붙|부과|발생|청구|가산)(?![가-힣]*\s?(?:안|않|없)))/i;
/* 「부가세를 따로 받지 않습니다」, 「부가세 10%를 별도로 청구하지 않습니다」는 더하는 돈이 아니다 */
const NO_TAX = /(?:부가세|부가가치세|vat)(?:\s*\([^()]*\))?\s*(?:[은는이가을를도]\s*)?(?:10\s*(?:%|퍼센트|프로)\s*(?:[은는이가을를도]\s*)?)?(?:(?:따로|별도로?|추가로?|더)\s*){0,2}(?:(?:비용|금액|요금)[은는이가을를도]?\s*)?(?:(?:받|붙|내|매기|더하|청구하?|부과하?|요구하?|계산하?|가산하?|발생하?|추가하?)지\s?(?:는\s?|도\s?)?(?:않|안|마)|안\s?(?:받|붙|내|더|청구|부과)|없)/i;
/* 「10% 부가세 별도」, 「10프로의 부가세가 붙습니다」, 「별도 부가세 10%」, 「카드 결제 시 10% 추가」를 「부가세 10% 별도」의 차례로 맞춘다 */
const TENTH = '10\\s*(?:%|퍼센트|프로)', TAX_NAME = '(부가세|부가가치세|vat)', taxFirst = s => s.replace(new RegExp(`${TENTH}\\s*의?\\s*${TAX_NAME}`, 'gi'), '$1 10%').replace(new RegExp(`별도(?:의|로)?\\s*${TAX_NAME}(?:\\s*${TENTH})?(?!\\s*(?:별도|따로|미?포함|불포함|제외|추가)|[^.\\n]{0,8}?(?:없|안\\s?(?:붙|받|내)|지\\s?않|면제))`, 'gi'), '$1 10% 별도')
  .replace(new RegExp(`((?:카드|계산서|영수증|증빙)[가-힣\\s]{0,12}?(?:시(?:에는?)?|경우(?:에는?)?|면|때(?:에는?)?|[은는])\\s*)${TENTH}(?=\\s*(?:추가(?!\\s*할인)|별도|가산|할증|더(?!\\s*할인)))`, 'g'), '$1부가세 10%');
/* 「2027년 1월 1일부터 20,000원으로 인상됩니다」는 파는 줄이 아니라 그날부터 값이 바뀐다는 안내다. 언제부터인지 적지 않았으면 빈 글로 두고 늘 여쭌다 */
const RAISED = /^\s*(?:으로|로)\s*(?:(?:가격|요금|금액)[이은을]?\s*)?(?:인상|인하|변경|조정|오[르릅]|올라|바[뀌뀝])/, sinceOf = t => { const m = /(20\d\d)\s?(?:년|[./-])\s?(?:(\d{1,2})\s?(?:월|[./-])\s?(?:(\d{1,2})\s?일?)?)?/.exec(t); return m ? `${m[1]}-${(m[2] || '1').padStart(2, '0')}-${(m[3] || '1').padStart(2, '0')}` : ''; };
/* 「가까운 곳은 추가비 없음」은 더할 돈이 없다는 말이다. 「배송 기간 3일」은 돈 이야기가 아니다 */
/* 「정기배달」, 「도시락 배달」이라는 제목 아래의 값은 배달비가 아니라 그 음식의 값이다 */
const SOLD_SHIP = /정기\s?(?:배송|배달)|(?:반찬|도시락|이유식|식단|음식|샐러드|밀키트)\s?(?:정기\s?)?(?:배송|배달)(?!\s?[비료])/g;
const NONE = /(?:추가|비용|요금|할증)(?:비|금|료)?[이은는가도]?\s*(?:없|안\s*받|무료)/, NOT_FEE = /(?:배송|택배|배달|발송)\s*(?:기간|소요|일정|일자|시간|방법|업체|조회)/g;
const FREE = /무료|(?<!금액\s?)없음|없어|없다|면제|안\s*받|(?<!퀵\s?)서비스(?!\s*(?:비|료|요금|안내|지역|신청))/;
/* 주문하는 수를 세는 말. 「몇 인용」, 「몇 구」, 「몇 호」, 「몇 kg」은 물건의 크기라 수량으로 보지 않는다. 「10잔 이상」, 「5인분 이상」처럼 문턱으로 적은 것(EVEN)은 더 넓게 읽는다 */
const LOT = '(?:장|매|벌|세트|박스|상자|부|권|개(?!월)|대|팩|묶음|판)', EVEN = `(?:${LOT}|잔|캔|병|송이|다발|마리|켤레|봉지|그릇|접시|자루|채|줄|명|인분?)`;
const RANGES = new RegExp([`(\\d[\\d,]*)\\s*${LOT}?\\s*[~–-]\\s*(\\d[\\d,]*)\\s*${LOT}(?!입)`, `(\\d[\\d,]*)\\s*(?:${EVEN}\\s*(?:이상|부터)|${LOT}\\s*~(?!\\s*\\d))`, `최소\\s*(?:주문\\s*)?(?:수량\\s*)?(\\d[\\d,]*)\\s*${EVEN}`,
  `(\\d[\\d,]*)\\s*${LOT}\\s*(미만|이하|까지|이내)`, `(\\d[\\d,]*)\\s*${LOT}\\s*(?:을|를)?\\s*(?:초과|넘)`, `(\\d[\\d,]*)\\s*${LOT}\\s+(?=(?:장|매|개|벌|세트)당)`].join('|'), 'g');
/* 「3호 (9인 이상)」의 아홉은 케이크의 크기라 사야 하는 수가 아니다 */
const range = text => rangeOf(/\d\s*호(?!선|기|실)|cm|센[치티]|인치|지름/.test(text) ? text.replace(/\d+\s*(?:명|인분?)\s*(?:이상|부터)/g, ' ') : text);
function rangeOf(text) {
  const all = [...text.matchAll(RANGES)].map(([, a, b, least, min, most, how, over, lot]) => (a ? { min: number(a), max: number(b) } : least || min || lot ? { min: number(least || min || lot) } : over ? { min: number(over) + 1 } : { max: number(most) - (how === '미만' ? 1 : 0) }));
  return all.length === 1 ? all[0] : {};
}

/* ── 한 줄에 값이 여럿일 때의 이름 ── 「리본 5폭 2m 4,100 / 3m 6,200」의 둘째는 「리본 5폭 3m」다.
   같은 종류의 말(m, 장, 호)이 앞 이름에 있으면 그 자리를 갈고, 고르는 말(단면과 양면, A4와 A3) 하나면 끝 낱말을 간다. 나머지는 적힌 그대로 둔다 */
const pieces = s => s.match(/\([^()]*\)|[^\s()]+(?:\([^()]*\))?/g) || [];
const kind = w => (/^(?:미니|도시락)$/.test(w) ? '호' : /^\(?\s*(?:[A-Za-z](?=\s*[가-힣])|\d[\d,.]*(?:\s*[~-]\s*\d[\d,.]*)?)\s*([가-힣㎡]+?|[a-z]+)(?=$|[\s()\d]|이상|이하|이내|미만|초과|까지|부터|이나|[은는을를시]|짜리)/i.exec(w)?.[1] || '').toLowerCase();
const WHO = /^(?:성인|대인|어른|아동|소인|어린이|유아|학생|초등|중고등|청소년|남[성자]?(?![가-힣])|여[성자]?(?![가-힣]))/;
const PICK = /^(?:단면|양면|[소중대]|특대|[특소중대]형|경차|경형|준[중대]형|소량|대량|[SMLX]{1,3}|[AB]\d(?:\s*이[하상내])?|유색|백색|흰색|검정|미니|도시락|기본|고급|일반|특수|프리미엄|성인|아동|학생|남[성자]?|여[성자]?|평일|주말|오전|오후|가정용|업소용|실내용?|실외용?)[은는이만]?(?:\([^()]*\))?$/;
/* 한 상품을 가르는 말의 묶음. 「이불 싱글 15,000원 더블 18,000원」의 더블은 싱글 자리에 갈아 끼운다 */
const SIBLINGS = [/^(?:슈퍼싱글|싱글|더블|트윈|퀸|킹|라지킹|패밀리)$/, /^(?:상의|하의|상하의|재킷|자켓|바지|치마|조끼|점퍼|패딩|코트|원피스|셔츠|남방|블라우스|니트|스커트|티셔츠|청바지|정장|가디건)$/, /^(?:대여|렌탈|렌트|구매|구입)$/, /^(?:반팔|긴팔|반소매|긴소매|민소매|나시|칠부)$/, /^(?:스몰|레귤러|미디엄|미디움|라지|패밀리|점보|톨|그란데|벤티)$/, /^(?:핫|아이스|hot|iced?)$/i, /^(?:숏|쇼트|단발|미디엄|미디움|롱)$/, /^(?:성인|대인|어른|어린이|소인|유아|아동|청소년|학생|경로|초등|중고생)$/, /^(?:벽걸이|스탠드|천[장정]형|창문형|투인원|2\s?in\s?1|\dway)$/i, /^(?:소형견|중형견|대형견|고양이)$/], sibling = (a, b) => SIBLINGS.some(re => re.test(a) && re.test(b));
const PER_ONLY = /^1?\s*(?:장|매|벌|개|대|건|명|인|권|곳|세트|박스|시간)당(?:\s*추가)?$/, MORE = /비수기|성수기|주말|평일|야간|할인가?|이벤트|참여|이상|이하|미만|초과|당일|시\s|[대장개]당/;
/* before는 앞 값들의 온전한 이름이다. 같은 종류의 말이 든 가장 가까운 이름을 바탕으로 삼는다 */
function named(before, own) {
  const mine = pieces(own), k = kind(mine[0] || ''), first = (own && k && before.findLast(name => pieces(name).some(w => kind(w) === k))) || before.at(-1) || '', base = pieces(first);
  if (!first || !own) return tidy(own || first);
  // 「체험 수업 26,000원 8회권 190,000원」의 8회권은 체험 수업의 것이 아니라 제 이름이다
  if (/^(?:(?:첫|신규|재)\s?(?:방문|고객|회원|체험|이용)(?:가|시)?|(?:체험|맛보기|원\s?데이|일일)\s?(?:수업|레슨|클래스|이용|관리))$/.test(first) && k) return tidy(own);
  if (PER_ONLY.test(own)) return tidy(first.replace(/\s*\S+당$/, '') + ' ' + own);
  // 「단면 20장」 다음의 「양면 20장」은 두 말을 제자리에서 함께 간다
  const spots = mine.map(w => base.findLastIndex(b => (kind(w) ? kind(b) === kind(w) : PICK.test(w) && PICK.test(b))));
  if (mine.length > 1 && !spots.includes(-1) && new Set(spots).size === mine.length) return tidy(base.map((w, i) => (spots.includes(i) ? mine[spots.indexOf(i)] : w)).join(' '));
  const at = k ? base.findLastIndex(w => kind(w) === k || kind(w.replace(/^[^(]*\(/, '(')) === k) : -1;
  if (at >= 0) {
    const inside = kind(base[at]) !== k, rest = base.slice(at + 1).filter(w => !kind(w) && !PICK.test(w) && !/^(?:\(|이상|이하|이내|미만|초과|까지|부터)/.test(w) && !mine.includes(w));
    return tidy([...base.slice(0, at), ...(inside ? [bare(base[at])] : []), ...mine, ...rest].join(' '));
  }
  // 「작은 꾸러미 4알」 다음의 「큰 꾸러미 12알 이상」은 제 이름과 수를 다 갖춘 온전한 이름이다
  if (mine.length > 1 && mine.some(w => kind(w) && base.some(b => kind(b) === kind(w)))) return tidy(own);
  if (mine.length === 1 && base.length > 1 && (k || PICK.test(own) || sibling(base.findLast(w => !w.startsWith('(')) || '', own))) return tidy([...base.slice(0, base.at(-1).startsWith('(') ? undefined : -1), own].join(' '));
  return tidy(MORE.test(own + ' ') && !(mine.length > 1 && mine.at(-1) === base.at(-1)) ? first + ' ' + own : own);
}

/* ── 줄 하나 ── 값마다 이름과 뒤에 붙은 말을 떼어 값 줄과 규칙 줄로 나눈다. under는 위의 제목이 「출장비」처럼 붙는 돈일 때의 그 제목이다.
   더하는 돈인지 뚜렷하지 않으면 값 줄로 둔다. 어느 쪽으로 읽어도 더한 총액은 같다 */
// 「싱글 15,000원 더블 18,000원」의 「더블」은 더하는 돈이 아니다
const TAIL = /^\s*(?:(?:을|를|이|가|씩|까지)?\s*(?:추가(?:로)?\s*할인|추가|더함|더하기|더(?!블)|할인(?!\s*가(?:격)?(?![가-힣]))|할증|차감|별도|낮은 값)(?:\s*(?:됩니다|돼요|입니다|이에요|예요|받습니다|받아요|붙습니다|붙어요|붙는다|드립니다))?)?\s*(?:\([^()]*\))?/;
/* 날과 때에 붙는 돈. 주문에 한 번인지 물건마다인지 적지 않는 가게가 많다 */
const BY_DAY = /공휴일|휴일|주말|명절|연휴|성수기|야간|심야|새벽|이른\s*아침|당일|급행|긴급|급하/;
/* 「수정 2번을 넘으면 1번마다」, 「10명 초과 시 1인당」, 「3회까지 무료, 이후 회당」의 2, 10, 3. 넘은 만큼만 센다 */
const PAST = /(\d+)\s*(번|회|장|매|개|벌|명|인|쪽|페이지|시간|평|글자|자|곳|컷|km|키로|킬로)\s*(?:(?:을|를|이|가)?\s*(?:넘|초과)|(?:까지|무료|포함|기준)[^\d]{0,14}(?:1\s*[가-힣]{1,2}\s*)?(?:이후|초과|추가|넘|그\s*뒤))/;
const stepOf = (near, each) => Number(new RegExp(`(\\d+)\\s*(?:\\S{1,3}\\s*(?:늘(?:어날|릴)?|넘을)\\s*)?${esc(each)}`).exec(near)?.[1] || 1);
/* 「45,000원 → 32,000원」은 예전 값과 지금 값이다. 뒤가 더 낮으면 앞 값을 지우고 지금 값으로 읽는다. 뒤가 더 높으면 언제부터인지 알 수 없어 그대로 두고 셈하지 않는다.
   누리집에서 줄을 그어 지운 값은 긁어 붙이면 「45,000원32,000원」처럼 붙어 온다. 「정가 45,000원 할인가 32,000원」도 뒤의 값에만 판다. 「회원 할인가」, 「할인가 32,000원 (10개 이상)」처럼 조건이 붙은 값은 따로 두어 손님 글로 가른다 */
const WAS = '(?:정가|(?:정상|소비자|시중|기존|원래)\\s?가(?:격)?|원가|원래)', SALE = '(?:(?:할인|판매|행사|이벤트|세일|현재|할인\\s?판매)\\s?가(?:격)?|특가)', LISTED_AT = new RegExp(`\\s*[([]?\\s*${WAS}\\s*[:：]?\\s*$`);
const TO_SALE = new RegExp(`^\\s*(?:[([/,·|→⇒➜➡]|->|=>)*\\s*${SALE}\\s*[:：]?\\s*$|^\\s*(?:인데|이었는데|이지만|에서|짜리)?\\s*(?:(?:오픈|기념|연말|한정|할인|시즌|\\d+주년)\\s?)*(?:세일|이벤트|기념|지금은?|현재|이제|우리\\s?(?:가게|매장)(?:에서는?)?|${SALE})\\s*[:：]?\\s*$`), IF_ONLY = /(?:회원|현금|카드|신규|학생|단체|이상|이하|후기|리뷰|당일|멤버|지인|제휴|예약|평일|주말|방문)\S{0,3}\s?(?:가(?:격)?)?\s*[:：]?\s*$/, FROM_LIST = new RegExp(`^\\s*[([/,·|]*\\s*${WAS}\\s*[:：]?\\s*$`), ON_SALE = new RegExp(`(?<!(?:회원|현금|카드|신규|학생|단체|이상|평일|주말|예약|후기|리뷰|당일|방문|멤버|지인|제휴)\\S{0,2}\\s?)${SALE}\\s*[:：]?\\s*$`), IF_MET = /^\s*[)\]]?\s*\(?[^()]{0,12}(?:이상|이하|회원|신규|한정|현금|시(?![가-힣]))/;
function nowOnly(text) {
  const all = moneys(text), next = m => all[all.indexOf(m) + 1], between = m => text.slice(m.end, next(m).start), cuts = all.filter(m => next(m) && next(m).won < m.won && (/^\s*(?:→|⇒|➜|➡|->|=>)\s*$/.test(between(m)) || (m.end === next(m).start && text[m.end - 1] === '원') || (TO_SALE.test(between(m)) && !IF_MET.test(text.slice(next(m).end)))));
  const now = cuts.reduceRight((t, m) => t.slice(0, m.start).replace(LISTED_AT, ' ') + t.slice(next(m).start), text);
  if (cuts.length) return now;
  // 「할인가 32,000원 (정가 45,000원)」, 「32,000원 (정가 45,000원)」. 「회원가 32,000원 (정가 45,000원)」은 둘 다 파는 값이다
  return all.filter((m, i) => i && all[i - 1].won < m.won && FROM_LIST.test(text.slice(all[i - 1].end, m.start)) && (ON_SALE.test(text.slice(0, all[i - 1].start)) || !IF_ONLY.test(text.slice(0, all[i - 1].start)))).reduceRight((t, m) => t.slice(0, all[all.indexOf(m) - 1].end) + t.slice(m.end).replace(/^\s*[)\]]/, ''), text);
}
/* 값 옆에 덧붙인 조건. 「스티커 5,000원 (10장 이상 20% 할인)」의 할인과 「꽃다발 30,000원 / 배송비 별도」의 배송비는 이름에 묻히지 않게 규칙 줄로 뗀다. 「할인가 8,000원 (20% 할인)」처럼 조건이 없는 것은 이미 깎은 값이라 그대로 둔다 */
const EXTRA = '(?:배송|택배|배달|퀵|출장|설치|시공|포장|운송|운임|재료|디자인|시안|도안|편집|제판|샘플|주차|폐기|수거)\\s?(?:비용|비|료)?', APART_FEE = new RegExp(`(?:${EXTRA}\\s*[,/·및와과]\\s*)*${EXTRA}\\s*(?:[은는이가]\\s*)?(?:별도|따로|미포함|불포함|제외)(?!\\s*[:：]?\\s*₩?\\s*\\d|\\)\\s*(?:이상|초과|이하|미만|넘))`);
const RATED = /\d\s*(?:%|퍼센트|프로(?![가-힣]))/, WHENEVER = /이상|부터|시(?![가-힣])|면(?![가-힣])|때|경우|고객|회원|결제|주문|구매/;
function riders(text) {
  const [first] = moneys(text), out = [], from = first?.end ?? text.length;
  const rest = text.slice(from).replace(/\(\s*([^()]*)\)|(?<=[,/])\s*([^(),/]*)/g, (all, inner, part) => {
    const said = inner ?? part;
    if (!RATED.test(said) || moneys(said).length || !WHENEVER.test(said) || !(OFF.test(said) || ADD.test(said))) return all;
    out.push({ words: tidy(said), rate: true });
    return ' ';
  }).replace(APART_FEE, said => { out.push({ words: tidy(said) }); return ' '; });
  return { text: out.length ? (text.slice(0, from) + rest).replace(/\(\s*[,/]?\s*\)/g, ' ').replace(/[\s,/]+$/, '') : text, out };
}
function readLine(source, under = '') {
  const lines = [], rules = [], typed = source.replaceAll('￦', '₩'), now = nowOnly(typed), settled = now !== typed, paid = FEE.test(under);
  // 「26,000원 / 1인」은 한 사람 값이고, 「91,000원 / 1인 추가 26,000원」의 1인은 다음 값의 이름이다
  const typedRaw = now.replace(/(원)\s*,?\s*(?:[+＋]\s*)?[[(]?\s*(?:(부가(?:가치)?세|VAT)\s*(별도|포함)?)\s*[\])]?\s*(?=\/\s*(?:1\s*)?(?:인|명|개|장|매|벌|시간|회|건|평|박|마리|곳|대|팀|권)(?=$|[\s,/.)]))/gi, (all, won, tax, how) => `${won} (${tax} ${how || '별도'})`).replace(/(?<=원|\d|원\s?\((?:[^()\d]|10\s?%){1,30}\))\s*\/\s*(?:1\s*)?(인|명|개|장|매|벌|시간|회|건|평|일|박|마리|곳|대|팀|권|쪽|페이지|세트|박스|켤레|잔|병|층|칸|방|키로|킬로|kg|미터|m|㎡|헤베|글자|단어|자)(?=$|[\s,/.)])(?!\s*(?:추가|더|초과|이상|부터|[^,/()]*(?:\d[\d,]*\s*(?:원|만|천)|(?<!\d)\d{1,3}(?:,\d{3})+|\d{4,})))/g, ' (1$1당)').replace(BARE_TEN, '1만'), raw = taxFirst(typedRaw), say = tidy(typedRaw);
  // 「출장비 30,000원 (부가세 별도)」는 그 돈에만 부가세가 붙는지 알 수 없어 표시해 둔다
  const rule = (words, effect, won, more = {}) => rules.push({ words: cut(tidy(words)), effect, amount: won, ...(apart && !more.always && ADDS.includes(effect) ? { taxed: true } : {}), ...more }), vat = VAT.exec(raw), added = !!vat && vat[1] !== '포함' && !NO_TAX.test(raw) && !CASH_TAX.test(raw.slice(0, vat.index)), paying = added ? PAY_TAX.exec(raw.slice(0, vat.index)) : null, onPay = !!paying || (added && PAY_AFTER.test(raw.slice(vat.index + vat[0].length))), apart = added && !onPay;
  if (onPay) {
    // 「카드 결제 시 부가세 별도」는 늘 붙는 돈이 아니라 손님이 카드로 내거나 계산서를 청했을 때만 더하는 돈이다
    const left = `${raw.slice(0, paying ? paying.index : vat.index)} ${raw.slice(vat.index + vat[0].length).replace(PAY_AFTER, '')}`.replace(/\(\s*\)/g, ' ').replace(/^[\s·/,.]+|[\s·/,]+$/g, ''), more = moneys(left).length > 0 || /\d\s*(?:%|퍼센트|프로)/.test(left), rest = more ? readLine(left, under) : { lines, rules };
    return { lines: rest.lines, rules: [...rest.rules, { words: cut(more ? tidy(paying ? raw.slice(paying.index, vat.index + vat[0].length) : raw.slice(vat.index)) : say), effect: PLUS, amount: 10, pay: true }] };
  }
  let text = raw;
  if (vat) {
    text = raw.replace(vat[0], ' ').replace(/\(\s*[,/]?\s*\)/g, ' ');
    // 「모든 금액은 부가세 별도이며, 주말은 20% 할증」의 부가세는 가게 전체의 것이다. 「명함 9,000원 / 부가세 별도」는 그 값에 붙은 말이다
    if (!/\S\s*\([^()]*$/.test(raw.slice(0, vat.index)) && (moneys(text).length || /\d\s*(?:%|퍼센트|프로)/.test(text))) {
      const rest = readLine(text.replace(/(^|\s)(?:입니다|이며|이고|이구요|이고요)(?=[\s,.]|$)/, '$1').replace(/\(\s*[,/·]\s*/g, '(').replace(/^[\s·/,.]+|[\s·/,]+$/g, ''), under);
      if (!rest.lines.length && rest.rules.some(r => ADDS.includes(r.effect))) return { lines, rules: [...(apart ? [{ words: tidy(vat[0]), effect: PLUS, amount: 10, always: true }] : []), ...rest.rules] };
    }
    if (!moneys(text).length) { rule(say, apart ? PLUS : NOTE, apart ? 10 : null, apart ? { always: true } : {}); return { lines, rules }; }
  }
  const ride = settled ? { out: [] } : riders(text);
  if (ride.out.length) {
    const read = readLine(ride.text, under);
    if (read.lines.length) return { lines: read.lines.map(x => (apart ? { ...x, taxed: true } : x)), rules: [...read.rules, ...ride.out.flatMap(x => readLine(x.words).rules.map(r => ({ ...r, ride: true })))] };
  }
  const all = values(text), won = all.filter(v => !v.gate), gates = {}, left = all.reduceRight((t, v) => t.slice(0, v.start) + ' '.repeat(v.end - v.start) + t.slice(v.end), text);
  // 돈인지 알 수 없는 「4천」이 남았으면 어느 이름의 값인지 갈린다. 줄을 통째로 두고 셈하지 않는다
  const stray = won.length > 0 && [...left.matchAll(new RegExp(`\\d\\s*(?:만|천)(?!\\s*\\d)|\\d\\s*원${NOT_WON}`, 'g'))].some(m => !COUNTED.test(left.slice(m.index + m[0].length)));
  // 「5만원 이상 무료배송, 미만 3,000원」의 3,000원은 5만원에 못 미칠 때의 돈이다
  for (const g of all) if (g.gate) gates[g.gate === 'over' && won.length && /^[^,/\d]*(?:무료|없음|없어|면제|서비스)/.test(text.slice(g.end)) ? 'under' : g.gate] = g.won;
  if (!won.length) {
    const rates = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|프로(?![가-힣]))/g)], times = Number(/(?:단가|값|가격|요금|금액)의?\s*(\d+(?:\.\d+)?)\s*배/.exec(text)?.[1] || 0), more = ADD.test(text) || MORE_PAY.test(text), gated = Object.keys(gates).length > 0;
    const sized = [...text.matchAll(RANGES)].length > 0, fee = FEE.test(text.replace(NOT_FEE, ' ')) && !/(?<![미불])포함|착불/.test(text) && !FREE.test(text) && !(SERVED.test(text) && !COSTS.test(text));
    if (CASH.test(text) || NONE.test(text)) rule(say, NOTE, null);
    // 「9,000원 이하는 주문받지 않습니다」는 그만큼은 사야 한다는 말이다
    else if ('under' in gates && (/(?:주문|접수|제작|예약|배송|배달|출고|결제)[^.]{0,12}(?:받지\s*않|불가|안\s*(?:받|됩|돼|되)|어렵|못\s*받)/.test(text) || /(?:이하|미만)(?:의\s?(?:금액|주문))?[은는]?\s*(?:받지\s*않|안\s*받|못\s*받|불가|어렵)/.test(text))) rule(say, NOTE, null, { least: gates.under });
    else if (rates.length && (OFF.test(text) || more || FEE.test(text) || /더해/.test(text))) rule(say, OFF.test(text) ? MINUS : PLUS, rates.length === 1 && !/%\s*(?:~|부터)|~\s*\d+\s*%/.test(text) ? Number(rates[0][1]) : null, { ...gates, ...range(text) });
    else if (times > 1) rule(say, PLUS, Math.round((times - 1) * 1000) / 10);
    else if (FREE.test(text) && (gated || SHIP.test(text))) rule(say, NOTE, null, { free: true, ...gates, ...range(text) });
    else if ((more || fee || OFF.test(text) || (UNKNOWN.test(text) && (APART.test(text) || !(sized || BY_SIZE.test(text) || ASK_DAY.test(text))))) && !SURE.test(text)) rule(say, EACH, null);
    else rule(say, sized ? TIER : NOTE, null, range(text));
    return { lines, rules };
  }
  if (won.length === 1 && RAISED.test(text.slice(won[0].end))) { rule(say, NOTE, null, { since: sinceOf(text.slice(0, won[0].start)) }); return { lines, rules }; }
  // 값과 값 사이의 글을 앞 값의 꼬리와 다음 값의 이름으로 나눈다. 「향 추가: 장미 700원, 백합 900원」의 향 추가는 모든 값의 이름이다
  const lead = text.slice(0, won[0].start), open = won.length > 1 && /^([^()]*[^()\s])\s*\((?=[^()]*$)/.exec(lead), shared = open && !text.slice(won[0].end, won[1].start).includes(')');
  const parts = [], headed = shared ? open : /^\s*([^:：\d]{1,24}?)\s*[:：]\s*(?=\S)/.exec(lead);
  let at = headed ? headed[0].length : 0, rest0 = '';
  for (const [i, v] of won.entries()) {
    const name = text.slice(at, v.start).replace(/[+＋−△▽₩–-]\s*$/, ''), end = won[i + 1]?.start ?? text.length, rest = text.slice(v.end, end), ask = i === won.length - 1 && /^(.*?)\s*[/,|]\s*([^/,|()]*(?:상담|문의|견적|협의|시가)[^/,|()]*)$/.exec(rest), nested = /^\s*\(/.test(name) && i > 0;
    const tail = i < won.length - 1 ? TAIL.exec(rest)[0] : (ask ? ask[1] : rest).replace(/^([^(]*)\)/, '$1');
    if (ask) rest0 = tidy(ask[2]);
    at = v.end + (i === won.length - 1 ? rest.length : tail.length);
    parts.push({ ...v, nested, from: !!v.from || (nested && parts[i - 1].from), sign: v.sign || (/^[\s,/·|]*[+＋]/.test(name) ? 1 : 0), own: tidy(name.replace(/^\s*[()]/, m => (i || m.includes(')') ? ' ' : '(')).replace(/(?<=\S\s*)\((?=[^()]*$)/, ' ').replace(/^\s*씩\s*[,.]\s*/, '')), each: /^\s*씩/.test(rest), after: tail, tail: tidy(tail) });
  }
  // 「기본 가격 : 13,000원」의 앞말은 값의 딱지라 이름으로 물려주지 않는다. 「대: 한 켤레 9만, 두 켤레 17만」의 대는 모든 값의 크기다
  const title = !headed ? '' : !nameless(headed[1]) ? tidy(headed[1]) : wordsOf(headed[1]).every(w => PICK.test(w) || GRADE.test(w)) ? unlabel(headed[1]) : '', first = parts[0].own, last = parts.at(-1), adding = s => ADD.test(bare(s)) || IF.test(bare(s)) || AFTERWARD.test(bare(s)) || (FEE.test(bare(s)) && !/포함/.test(s));
  // 끝의 「추가」가 앞의 값에도 걸리는지. 「소형 700원, 대형 900원 더」는 모두 더하는 돈이고 「화분 12,300원, 받침 700원 추가」는 받침만이다
  const alike = parts.every(p => kind(pieces(p.own).at(-1) || '') === kind(pieces(last.own).at(-1) || '')) && (!!kind(pieces(last.own).at(-1) || '') || (parts.every(p => !/\s/.test(p.own)) && Math.max(...parts.map(p => p.won)) < 3 * Math.min(...parts.map(p => p.won))));
  const every = (ADD_AFTER.test(last.after) || OFF_AFTER.test(last.after)) && !ADD.test(last.own) && (!!title || alike || /[은는]\s/.test(first));
  // 「4회 100,000원 2.5만」, 「10장 9,000원 900원」의 뒤엣것은 하나에 얼마인지 알려 주는 값이다. 곱해서 맞을 때만 앞의 것을 값으로 읽는다
  if (parts.length === 2 && !parts[1].own && !apart && !parts.some(p => p.sign || p.dash) && !tidy(parts[1].after) && [...inDigits(parts[0].own).matchAll(/(\d[\d,]*)\s*(?:회|번|장|매|개(?!월)|부|권|병|곡|박스|세트|시간)/g)].map(m => number(m[1])).some(n => n > 1 && Math.abs(parts[0].won / n - parts[1].won) <= parts[1].won * 0.02)) return readLine(text.slice(0, parts[1].start).trimEnd(), under);
  // 이름 없이 값만 잇따르면(「1,230원 / 4,560원」, 「6만원 → 7만원」) 어느 값인지 갈린다. 줄을 통째로 두고 셈하지 않는다
  if (stray || parts.slice(1).some(p => !p.own)) {
    if (paid || parts.some(p => p.sign) || ADD_AFTER.test(last.after) || adding(first) || adding(title)) rule(say, EACH, null);
    else lines.push({ text: cut(say), won: null, from: false });
    return { lines, rules };
  }
  if (parts.length === 1 && !first && !paid && (ADD.test(last.after) || FEE.test(last.after)) && SPOKEN.test(last.after)) { rule(say, FEE.test(last.after) ? ONCE : EACH, null); return { lines, rules }; }
  // 「배송비 3,400원, 제주 6,700원」의 제주는 파는 물건이 아니라 배송비가 갈리는 곳이다
  const names = [first], fare = parts.length > 1 && !title && /\S*(?:배송|택배|배달|퀵|출장|운송|운임)\S*/.exec(first)?.[0];
  if (rest0) rule(named([named([first], last.own)], rest0), EACH, null);
  let ruled = false;
  for (const [i, p] of parts.entries()) {
    // 「5만원 이상 사시면 배송료(3,700원)를 받지 않습니다」의 3,700원은 받는 돈이 아니라 받지 않는 돈이다
    if ('over' in gates && /^\s*\)?\s*[은는이가을를도]?\s*(?:면제|무료|안\s*받|받지\s*않)/.test(text.slice(p.end))) { rule(say, NOTE, null, { free: true, over: gates.over }); continue; }
    // 「꽃다발 30,000원 (포장비 2,000원 포함)」의 2,000원은 더 받는 돈이 아니다
    if ((i || FEE_NAME.test(p.own)) && (HELD_IN.test(text.slice(p.end)) || HELD_UNDER.test(text.slice(0, p.start)))) { rule(parts.length === 1 ? say : `${p.own} ${comma(p.won)}원 포함`, NOTE, null); continue; }
    const outer = i && p.nested ? names.at(-1) : '', name = outer ? tidy(`${outer} ${p.own}`) : i && !title ? (fare && !FEE.test(p.own) && !kind(p.own) ? tidy(`${fare} ${p.own}`) : named(names, p.own)) : p.own, near = ` ${p.own} ${p.won}원${p.after}`, off = p.sign < 0 || (!p.sign && !ADD_AFTER.test(p.after) && (OFF_AFTER.test(p.after) || (every && OFF_AFTER.test(last.after))));
    if (i && !p.nested) names.push(name);
    // 돌려주거나 미리 받는 돈은 값이 아니다. 「할인」이 이름에만 있으면 깎는 돈인지 깎은 값인지 갈려 셈하지 않는다
    const least = LEAST.test(p.own) && !p.sign;
    if (CASH.test(bare(p.own)) || CASH.test(title) || BACK.test(p.after) || least) { rule(parts.length === 1 ? say : `${name} ${comma(p.won)}원 ${p.tail}`, NOTE, null, least ? { least: p.won } : {}); continue; }
    // 「매월 5천원씩, 모두 15,000원 할인」의 5천원은 더하는 돈인지 깎는 돈인지 갈린다
    const doubt = (!settled && !off && !p.sign && !ADD_AFTER.test(p.after) && (OFF.test(bare(p.own)) || OFF.test(title)) && !/%/.test(p.own)) || (i < parts.length - 1 && !off && !p.sign && p.each && OFF_AFTER.test(last.after)), price = p.won > LIMITS.won || p.dash || (!settled && ON_OFFER.test(p.after)) ? null : p.won;
    ruled = !!(paid || p.sign || off || doubt || every || ((p.nested || shared) && ruled) || ADD_AFTER.test(p.after) || adding(p.nested ? p.own : name) || adding(title) || all.length > won.length);
    if (!ruled) {
      const words = [title && !name.includes(title) ? title : '', name, p.tail].filter(Boolean).join(' ');
      lines.push({ text: cut(tidy(words)), won: price, from: p.from, ...(apart ? { taxed: true } : {}), ...range(words) });
      continue;
    }
    const words = parts.length === 1 ? say : [title && `${title}:`, name, `${off ? '-' : ''}${comma(p.won)}원${p.from ? '부터' : ''}`, p.tail || (off ? '할인' : doubt ? '' : '더함')].filter(Boolean).join(' ');
    const where = parts.length === 1 ? text : `${title} ${name} ${near}`, each = PER.exec(where)?.[0] || (/^\s*씩/.test(p.after) ? '씩' : ''), once = !each && (paid || ONE.test(where) || all.length > won.length), step = each && each !== '씩' ? stepOf(where, each) : 1, past = each && PAST.exec(where);
    // 「배송비 3,400원」과 「제주 6,700원」은 둘 가운데 하나만 받는 돈이다. 「제주 2,900원 추가」는 앞 돈에 더한다
    const fee = off || p.sign || ADD_AFTER.test(p.after) || ADD.test(p.own.replace(MORE_SHIP, '')) ? '' : SHIP.test(`${title} ${name} ${under}`) ? 'ship' : /출장/.test(`${title} ${name} ${under}`) ? 'trip' : '';
    rule(words, once ? ONCE : EACH, p.from || doubt || price == null ? null : off ? -price : price, { ...(each || once || (p.sign && !BY_DAY.test(where)) ? {} : { loose: true }), ...(once && fee ? { fee } : {}), ...(step > 1 ? { step } : {}), ...(past ? { past: Number(past[1]), of: past[2] } : {}), ...gates, ...(off && !past ? range(name) : {}) });
  }
  return { lines, rules };
}

/* ── 이름이 떨어진 값 ── 값의 딱지(판매가, 수강료), 크기와 수량(2호, 60분), 등급(S, 프리미엄), 세는 법(1인당)만 적힌 값은 제 이름이 없다. 위의 제목이나 앞 상품에 이어 읽는다 */
const UNITS = '(?:호|장|매|구|명|인|분|평|시간|회|단|개|종|p|도|way|폭|m|cm|mm|kg|g|ml|l|㎡|송이|박스|상자|세트|부|권|쪽|페이지|팩|묶음|병|잔|층|일|박|개월|달|년|월|주일|주간|주|곡|컷|번|벌|대|켤레|족|쌍|점|통|자|글자|줄|롤|타입|코스|마리|미터|센치|센티|키로|킬로|리터|ea|pair|pcs|set)';
const PRICES = '(?:(?:기본|정상|일반|할인|행사|이벤트|회원|비회원|판매|소비자|시중|특별|최종|오픈|공시|시술|제작|서비스|이용|대여|렌탈|수업|수강|교육|레슨|참가|체험|작업|시공|현금|카드|세일)\\s?(?:가격|요금|금액|비용|단가|값|[가료비])|정상?가|원가|특가|가격|요금|금액|비용|단가|값)';
const LABEL = new RegExp(`(?<![가-힣A-Za-z\\d])${PRICES}(?:표)?(?![가-힣])`, 'g'), LISTED = /(?:소비자|시중|정상?|원)\s?가(?:격)?$/, SOLD = /(?:판매|할인|행사|이벤트|특|세일)\s?가(?:격)?$/;
const LOOSE = /^(?:[월주연]|하루|매[월주]|정기|기준|이상|이하|미만|이내|초과|까지|부터|(?:추가|제거|교체|탈착|철거|변경)(?:[&/·](?:추가|제거|교체|탈착|철거|변경))*|[+&~/,·→×xX-]+)$/;
const COLUMN = /^(?:구분|장소|지역|타입|분류|품목|품명|상품명?|제품명?|메뉴|종류|항목|내용|이름|규격|사이즈|크기|용량|수량|단위|소요시간|시간|기간|비고|옵션|설명|차종|시술명?|코스명?|서비스명?)$/;
const GRADE = /^(?:basic|standard|semi|deluxe|premium|mini|big|vip|vvip|special|regular|lite|light|gold|silver|bronze|platinum|베이직|스탠[다더]드|세미|디럭스|스페셜|레귤러|라이트|골드|실버|브론즈|플래티넘|빅|작은|중간|넓은|좁은|긴|짧은|것|거|[A-Z가-하]|\d+|[A-Z가-하\d]\s?(?:세트|코스|타입|패키지|플랜|반|급))$/i;
const SIZED = new RegExp(`^(?:약\\s*|[주월](?=\\d+\\s?[회번]))?[×xX*]?\\d[\\d,.]*(?:\\s*[~–x×*-]\\s*\\d[\\d,.]*)*\\s*${UNITS}?(?:권|용|짜리|입|이상|이하|미만|이내|초과|까지|부터|기준|정도|씩|당|마다)*$`, 'i'), EVERY = new RegExp(`^${UNITS}(?:당|마다|씩)$`);
/* 「월,화,수,목」, 「금,토」, 「공휴일」도 제 이름이 아니라 위 제목의 값을 가르는 말이다 */
const WEEK = /^(?:(?:[월화수목금토일](?:요일)?|공휴일|휴일|주말|평일|주중)(?:[,/·~&-]+|$))+$/;
const wide1 = s => s.replace(/(?<![가-힣])([소중대광])\s폭(?![가-힣])/g, '$1폭'), unlabel = s => tidy(s.replace(LABEL, ' ')), wordsOf = s => pieces(wide1(unlabel(s)).replace(new RegExp(`(\\d)\\s+(?=${UNITS}(?![가-힣A-Za-z]))`, 'gi'), '$1')).map(w => (w.startsWith('(') ? '' : tidy(bare(w)))).filter(Boolean);
/* 「커트 20,000원 / 펌 80,000원」의 펌은 커트에서 고르는 말이 아니라 따로 파는 것이다 */
const GOODS = '펌컷초꽃컵떡빵죽술옷책젤칼차밥국탕쌀귤회면김잼', LONE = new RegExp(`^[${GOODS}]$`);
/* 「물레 반 62,000원 체험 수업 26,000원」의 반은 갈래가 아니라 상품 이름의 끝말이다 */
const HEAD_NOUN = /^(?:반|코스|세트|수업|클래스|레슨|강습|강의|과정|관리|케어|시술|패키지|상품|제품|이용권|회원권|수강권|청소|세탁|세차|촬영|교체|수리|수선|설치|제작|인쇄|대여|렌탈|케이크|꽃다발|꽃바구니)$/;
/* 「회원가」, 「자재만」, 「설치 포함」은 갈래가 아니라 사는 방법이다 */
const WAY = /(?:가|만|포함|미포함|제외|할인|회원|현금|카드|예약)$/;
/* 「배 5kg」, 「무 3단」, 「꿀 1병」처럼 한 글자 뒤에 무게나 묶음이 붙으면 등급이 아니라 파는 것의 이름이다 */
const FRESH = /^[배감무파갓콩팥깨쑥꿀잣굴게닭]\s?\d[\d,.]*\s?(?:kg|g|키로|킬로|그램|근|되|말|포기|단|박스|상자|마리|병|망|접|ml|l)(?![A-Za-z가-힣])/i;
const nameless = s => !FRESH.test(tidy(s)) && wordsOf(s).every(w => !LONE.test(w) && (LOOSE.test(w) || WEEK.test(w) || COLUMN.test(w) || GRADE.test(w) || PICK.test(w) || SIZED.test(w) || EVERY.test(w)));

/* ── 붙여 넣은 표 풀기 ── 누리집이나 엑셀의 표를 긁으면 칸이 탭이나 세로줄로 이어지거나 한 칸이 한 줄씩 떨어진다.
   「화분 | 한 달 | 두 달」 아래의 「난초 | 12,300원 | 21,500원」은 「난초 한 달 12,300원」과 「난초 두 달 21,500원」으로 푼다 */
const lone = row => { const [m, ...more] = moneys(row); return !!m && !more.length && !tidy(row.slice(0, m.start) + row.slice(m.end)); };
const cells = row => (row.includes('\t') ? row.split('\t') : row.includes('|') ? row.replace(/^\s*\||\|\s*$/g, '').split('|') : row.split(/\s{2,}/)).map(c => c.trim());
function unfold(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    let k = 0;
    while (lone(rows[i + 1 + k] || '')) k++;
    const full = j => !!rows[j] && !moneys(rows[j]).length && rows.slice(j + 1, j + 1 + k).filter(lone).length === k && !lone(rows[j + 1 + k] || '');
    // 값만 적힌 줄이 이름 한 줄마다 똑같이 둘 넘게 되풀이되면 표다. 그 바로 위의 줄들이 칸 이름이다
    if (k < 2 || !full(i) || !full(i + k + 1) || out.slice(-k).filter(r => r && !moneys(r).length).length < k) { out.push(rows[i]); continue; }
    out.push(['', ...out.splice(-k)].join('\t'));
    for (; full(i); i += k + 1) out.push(rows.slice(i, i + k + 1).join('\t'));
    i--;
  }
  return out;
}
function ungrid(rows) {
  const out = [], priced = c => moneys(c).length === 1, ask = c => /^(?:별도\s*)?(?:문의|상담|협의|시가|별도)$/.test(c);
  // 칸의 이름이 「반년치 5천원 할인」이면 그 칸의 이름에 깎아 준다는 말을 덧붙인 것이다
  const off = c => moneys(c).length > 0 && /할인\s*$/.test(c), title = c => (off(c) ? tidy(unmoney(c).replace(/할인\s*$/, '')) : c);
  const column = c => COLUMN.test(tidy(bare(c))), unit = c => ({ 수량: '개', 매수: '매', 장수: '장', 부수: '부', 권수: '권' })[c] || '';
  // 「무광지 | 유광지」 아래에 「단면 | 양면 | 단면 | 양면」이 되풀이되면 윗줄이 묶음의 이름이다. 두 줄 위까지 찾는다
  const grouped = (top, i) => {
    const first = column(top[0]) || unit(top[0]) ? 1 : 0, subs = top.slice(first), k = subs.findIndex((c, j) => j > 0 && c === subs[0]), g = subs.length / k;
    if (k < 1 || !Number.isInteger(g) || !subs.every((c, j) => c && c === subs[j % k])) return top;
    const above1 = [1, 2].map(b => cells(rows[i - b] || '')).find(up => up.length > 1 && (up.length === g || up.length === g + 1) && up.every(c => c && !moneys(c).length)), names = above1?.slice(above1.length - g);
    return names ? top.map((c, j) => (j < first ? c : `${names[Math.floor((j - first) / k)]} ${c}`)) : top;
  };
  for (let i = 0; i < rows.length; i++) {
    // 머리글보다 칸이 하나 많으면 머리글의 첫 칸이 비었거나, 「장소」처럼 첫 칸의 이름이 있으면 끝 칸에 이름이 없는 것이다. 「비고」 칸은 비어 있으면 긁을 때 사라진다
    const top = grouped(cells(rows[i]), i), width = cells(rows[i + 1] || '').length, more = width - top.length, shift = more === 1 && !column(top[0]) ? 1 : more === 0 || more === 1 || (more < 0 && width > 1 && top.slice(width).every(column)) ? 0 : -1, from = i;
    // 「분양 평수 27 | 전용면적 21 | 장판」은 「분양 27평 전용 21평 장판」으로 푼다
    const floor = (c, k, row) => { const t = tidy(top[k - shift] || ''), kind = /^(.*?)\s*(?:평(?:수|형)?|면적)$/.exec(t); return k - shift < 0 || !kind || !/^\d[\d.]*$/.test(c) ? c : tidy(`${k ? '(' : ''}${kind[1]} ${c}${/㎡|m2|제곱/i.test(t) || (k && Number(c) > Number(row[0]) * 1.5) ? '㎡' : '평'}${k ? ')' : ''}`); };
    if (top.length > 1 && shift >= 0 && !top.some(c => moneys(c).length && !off(c))) for (; ; i++) {
      const row = cells(rows[i + 1] || '').map(nowOnly);
      if (unit(top[0]) && /^\d[\d,]*$/.test(row[0])) row[0] += unit(top[0]);
      if (row.length !== width || moneys(row[0]).length || row.filter(priced).length < (i === from ? 2 : 1)) break;
      const name = row.map((c, k) => floor(c, k, row)).filter(c => c && !moneys(c).length && !ask(c) && !/^[-–xX]$/.test(c)).join(' ');
      row.forEach((c, k) => { if (k && (priced(c) || ask(c))) out.push(`${name} ${title(top[k - shift] || '')} ${c}`.replace(/\s+/g, ' ')); });
    }
    if (i === from) out.push(moneys(rows[i]).length > 1 ? rows[i] : rows[i].replace(/\s*[|\t]\s*/g, ' ').trim());
  }
  return out;
}
/* 「64,000 KRW」와 「12,000won」은 원으로 적은 것이고, 「Mini64,000원」은 이름과 값이 붙은 것이다 */
const inWon = s => s.replace(/(?<![\d.,])(\d{1,2}\s?)원\s+(?=데이|포인트|터치|웨이)/g, '$1원').replace(/(?<=\d)\s*(?:KRW|won)(?![A-Za-z])/gi, '원').replace(/(?<![A-Za-z])KRW\s*(?=\d)/g, '₩').replace(/(?<=[A-Za-z])(?=\d{1,3}(?:,\d{3})+\s*원)/g, ' ');
const BULK_WORD = /^(?:대량|다량|수량|단체|묶음|추가|할인|구매|구입|주문|결제|이벤트|행사|혜택|모든|전체|전품|상품|제품|품목|합계|최대|많이|회원|고객|기본|안내)/;
const STEPPED = new RegExp(`(?:\\d[\\d,]*(?:\\s*만\\s*\\d[\\d,]*)?\\s*(?:만|천)?\\s*원|\\d[\\d,]*(?:\\s*만\\s*\\d[\\d,]*)?\\s*(?:만|천)|\\d[\\d,]*\\s*${EVEN})\\s*(?:이상|부터|초과)`, 'g');
/* 「최소 출장 70,000원 · 오래된 집 +17,000원 · 큰 창 +9,000원」처럼 이어 적은 조건과, 「3대 이상 5% 할인 / 6대 이상 11% 할인」은 저마다 한 줄이다 */
function divide(row) {
  if (/[\t|]/.test(row)) return [row];
  // 「10만원 이상 10% 할인, 20만원 이상 15% 할인」, 「10개 이상 5% 30개 이상 10% 할인」은 문턱마다 한 줄이다. 끝에 한 번만 적은 「할인」은 앞의 것에도 걸린다
  const steps = OFF.test(row) ? [...row.matchAll(STEPPED)].map(m => m.index) : [];
  if (steps.length > 1) {
    // 「쿠키 10개 이상 5%, 20개 이상 10% 할인」의 뒤 구간도 쿠키의 것이다. 「쿠키 10개 이상 5%, 마카롱 20개 이상 10%」의 뒤 구간은 마카롱의 것이다
    const from = steps.map((at, i) => { if (!i) return 0; const m = /^[\s\S]*(?:%|퍼센트|프로|원|할인|적립|무료|배송|[,/·&]|그리고|및|이고|하고)/.exec(row.slice(steps[i - 1], at)); return m ? steps[i - 1] + m[0].length : at; });
    let owner = '';
    const cuts = steps.map((at, i) => { const name = tidy(row.slice(from[i], at)), own = nameWords(name).some(w => !BULK_WORD.test(w)); if (own) owner = `${name} `; return `${own || !i ? '' : owner}${row.slice(from[i], from[i + 1])}`.replace(/(?:\s|[,/·&]|그리고|및|이고|하고)+$/, '').trimStart(); }), paid = p => RATED.test(p) || moneys(p.replace(STEPPED, ' ')).length === 1;
    if (cuts.every(p => paid(p) !== FREE.test(p))) return cuts.map(p => (FREE.test(p) || OFF.test(p) ? p : `${p} 할인`));
  }
  const parts = row.split(/\s+·\s+/), paid = parts.filter(p => moneys(p).length), rates = row.split(/\s*[/,]\s*/), own = p => !nameless(unmoney(p));
  if (parts.length > 2 && paid.length > 1 && paid.some(own) && paid.every(p => own(p) || /[+＋]\s*\d/.test(p))) return parts;
  return rates.length > 1 && rates.every(p => RATED.test(p) && OFF.test(p) && [...p.matchAll(RANGES)].length === 1) ? rates : [row];
}
/* 「+VAT」, 「V.A.T 별도」, 「세금 별도」, 「부가세는 포함되어 있지 않습니다」는 모두 부가세 별도다 */
const TAX = '(?:부가세|부가가치세|VAT)(?:\\s*10\\s*(?:%|퍼센트|프로))?', taxes = s => s.replace(/V\s?\.\s?A\s?\.\s?T\b\.?/gi, 'VAT').replace(/세금(?=\s*[은는이가]?\s*(?:별도|따로|미포함|불포함|제외|추가))/g, '부가세')
  .replace(new RegExp(`(${TAX})\\s*[은는이가]?\\s*포함\\s*(?:되어\\s*있지\\s*않|되지\\s*않|하지\\s*않|안\\s*[됨돼된되한함]|이?\\s*아닙|[xX×])[가-힣]*(?:\\s*(?:금액|가격|값)(?:입니다|이에요)?)?`, 'gi'), '$1 별도').replace(new RegExp(`[+＋]\\s*(${TAX})(?!\\s*(?:포함|별도|따로|미포함|불포함))`, 'gi'), '$1 별도').replace(new RegExp(`(${TAX})\\s*[은는이가를]?\\s*(?:붙(?:습니다|어요|음|는다)|부과(?:됩니다|돼요|됨)?|발생(?:합니다|해요|함)?|받(?:습니다|아요))`, 'gi'), '$1 별도');
function page(source) {
  const rows = inWon(source.replace(/[∼〜～]/g, '~')).split(/[\n;]/).map(taxes).map(overCount).flatMap(divide).map(s => s.replace(/\*\*/g, '').replace(/^[ \u00a0■□●○▶▷▸►◆◇★☆※▪•·*#✔✅☑]+/, '').trimEnd()).filter(s => !/^[\s|:=_-]+$/.test(s) || !s);
  // 거의 한 줄마다 빈 줄이 끼어 있으면 빈 줄은 묶음을 가르는 표시가 아니다
  return ungrid(unfold(rows.filter(r => !r).length * 3 > rows.length ? rows.filter(Boolean) : rows)).map(s => s.trim());
}

/* ── 값표 ── 가게 정보의 상품 칸과 가격 칸을 가게가 적은 차례대로 번호 붙은 줄로 만든다. rows가 AI에 보내는 글이고, lines(값 줄)와 rules(규칙 줄)의 n은 rows의 몇 번째 줄인지다. 번호는 서버가 같은 차례로 매긴다.
   loose는 한 번인지 개수마다인지 적히지 않은 돈, step은 「2쪽마다」의 2, past와 of는 「2번을 넘으면」의 2와 번, under와 over는 합계 문턱, min과 max는 수량 문턱, fee는 둘 가운데 하나만 받는 배송비나 출장비, always는 모든 값에 붙는 부가세다 */
const SETTING = /^(?:영업\s*시간|운영\s*시간|휴무일?|최소 준비시간|시간당 제작 한도|하루 제작 한도|시간대|정기|계좌|입금처|주소|위치|전화|연락처|문의처|홈페이지|인스타그램)\s*[:：]/;
const EXAMPLE = /^(?:ex|예시?)\s*[).:]\s*/i, ASIDE = /^[(※]|^(?!\d\s?:\s?\d(?!\d))[^:：]{1,14}(?:(?<!\d\s?)[:：]|[:：](?!\s?\d(?!\d)))\s*\S/, SPOKEN = /(?:니다|세요|[어아해예]요|까요|나요|네요)[\s.!?~)]*$/;
const baseOf = text => tidy(text.replace(RANGES, ' ').replace(/(?:^|\s)[장매개벌]당(?=\s|$)/g, ' ').replace(/\(\s*\)/g, ' ')), rootOf = text => flat(baseOf(text).replace(new RegExp(`(?:^|\\s)1\\s*${LOT}당?(?=\\s|$)`, 'g'), ' '));
/* 「20장부터」, 「대량(20장 이상)」, 「(10개 이상 구매 시 장당」, 「20장 이상은」처럼 수량 문턱을 적은 값의 이름에서 그 문턱에 딸린 말을 뗀다. 남는 것이 없으면 바로 위 상품을 많이 살 때의 값이다 */
const ON_COUNT = /(?:대량|다량|단체|도매|수량)(?:\s*(?:구매|주문|구입|할인|특가|단가|가격))*(?=[\s():：]|$)|(?:구매|주문|구입|결제|제작|예약|의뢰|이용)\s*(?:시(?:에는|엔|는)?|하면|하시면|할\s*(?:때|경우)|고객)?(?=[\s():：,]|$)|할인가?(?=[\s():：]|$)/g, tierRoot = text => flat(rootOf(tidy(text.replace(RANGES, ' ').replace(/(?:^|[\s(])(?:1\s*)?[가-힣]{1,2}당(?=[\s)]|$)/g, ' ').replace(ON_COUNT, ' ').replace(/(?:^|(?<=\s))[은는이가을를의](?=\s|$)|[():：,]/g, ' '))));
/* 「화분 가격은 어떻게 되나요?」, 「[화분 가격표]」의 화분 */
const plainly0 = s => s.replace(/[[\]<>「」【】★☆♥♡◆◇■□●○◎◈※]/g, ' '), titleOf = s => tidy(plainly0(s).replace(/(?:기본\s*)?(?:가격|요금|비용|금액|할인가|단가)(?:표|\s*안내)?(?:[은이]?요?\s*[가-힣\s]*\?)?(?=\s*(?:\(|$))/, ' '));
/* 「상품명 : 보기 손잡이」의 딱지와, 「- 뜻 옮기기」처럼 제목 아래에 늘어놓은 설명 */
const NAMED = /^(?:상품명?|제품명?|품명|품목|메뉴명?|시술명?|코스명?|서비스명?|프로그램명?|모델명?)\s*[:：]\s*(?=\S)/, DASHED = /^[–—-]\s*(?=\S)/;
/* 「메뉴와 요금」, 「요금 안내」, 「가격표」는 무엇의 값인지 말해 주지 않는 제목이다 */
const BLAND = new RegExp(`^(?:[가-힣]{2,4}\\s*(?:과|와|및|&|/|·)\\s*)?${PRICES}(?:표|\\s*(?:안내|정보|표))?$`);
/* 「3일 전 예약」, 「팥, 녹두 중 선택」, 「이틀 전에 예약해 주세요」는 제목 아래에 덧붙인 말이라 이름에 넣지 않는다. 「1. 유자차」와 「② 쿠키」의 번호도 이름이 아니다 */
const NOTICE = /(?:(?:\d\s?(?:일|주일?|시간|달|개월)|하루|이틀|사흘|나흘|며칠|일주일|보름|한\s?달)\s?전(?:에|까지)?\s*(?:예약|주문)|중\s*(?:택\s?\d|선택)|예약\s?필수|(?:예약|주문|문의|확인|연락|참고)\S{0,3}\s?(?:주세요|바랍니다|부탁\S*|필수))[\s.!~)]*$/, unnumbered = s => s.replace(/^(?:\d{1,2}\s?[.)](?:\s*(?=[가-힣A-Za-z])|\s+(?=\d))|[①-⑳❶-❿]\s*)/, '');
/* 「30장 이상 주문 시」, 「작은 인쇄 무료」는 이름이 아니라 그 값에 붙은 조건이다 */
const ONLY_IF = /(?:이상|이하|미만)\s*(?:주문|구매|구입|제작|예약)\s*시?(?=\s|$)/;
/* 이름 없는 값 바로 위에 모인 줄에서 이름을 고른다. 제목은 모두 쓰고, 마지막 줄은 말하듯 적은 것(「1. 기장을 줄이고 싶어요!」)이어도 쓴다. 괄호 속 설명과 「모임 시간 : 3시간」 같은 줄은 뺀다 */
const rowName = t => cut60(unnumbered(titleOf(t.replace(NAMED, '')) || tidy(t)));
/* 「구분 수강권 가격 회당」, 「사이즈 가격 페이지수 부수 금액」처럼 칸 이름만 이어 적은 줄. 「제본 가격」은 제본의 값을 적는 제목이다 */
const PRICE_COLUMN = /^(?:가격|금액|요금|비용|단가|수강료|이용료|판매가|정가|할인가|(?:회|개|장|인|권|건)당)$/, MORE_COLUMN = /^(?:용지|종이|페이지수?|쪽수|부수|매수|장수|권수|인원수?|횟수|회차|할인율|합계|총액)$/;
const heading = t => { const words = pieces(plainly0(t)).map(w => tidy(bare(w))).filter(Boolean), column = w => COLUMN.test(w) || MORE_COLUMN.test(w), hits = words.filter(w => column(w) || PRICE_COLUMN.test(w)); return words.length > 1 && hits.some(column) && hits.some(w => PRICE_COLUMN.test(w)) && (words.length === 2 || hits.length * 2 >= words.length); };
function above(block) {
  const plain = block.map(t => t.replace(NAMED, '')).filter((t, i, all) => !ASIDE.test(t) && !heading(t) && !(i && ONLY_IF.test(all.slice(i - 1, i + 1).join(' ')) && (ONLY_IF.test(t) || FREE.test(t))) && !BLAND.test(tidy(t.replace(/[[\]<>「」【】]/g, ' '))) && !moneys(t).length && !wordsOf(t).every(w => COLUMN.test(w) || LOOSE.test(w))).filter((t, i, all) => all.length === 1 || !NOTICE.test(t)), last = plain.at(-1);
  return plain.filter(t => (t === last ? plain.length === 1 || !/니다[\s.!)]*$/.test(t) : !SPOKEN.test(t))).map(rowName);
}
const cut60 = s => (s.length > 60 ? s.slice(0, 59) + '…' : s), joined = (names, own) => tidy([...names.filter((w, i) => names.indexOf(w) === i && !own.includes(w)), own].join(' '));
/* 「할인」 아래의 돈은 깎는 돈이고, 「환불 안내」 아래의 돈은 돌려주거나 물리는 돈이라 파는 값이 아니다. 설명하는 줄이면 앞의 제목(now)이 이어진다. 「당일 취소 불가」는 제목이 아니라 말이다 */
const CASH_WORD = '(?:환불|취소|위약금|해지|예약금|계약금|보증금|적립금?|마일리지)', CASH_TITLE = new RegExp(`${CASH_WORD}(?:\\s*(?:안내|규정|정책|기준표?|사항|방법|약관|수수료|금액|비율|보기|표|[및·/&,]))*$`);
function sectionOf(row, now) {
  const t = titleOf(row);
  if (SPOKEN.test(row) || DASHED.test(row) || ASIDE.test(row)) return now;
  if (/^[가-힣\s]{0,6}할인(?:\s*(?:혜택|안내|항목|정책|제도|사항|내용))?$/.test(t)) return 'off';
  return (t.length <= 30 && CASH_TITLE.test(t)) || (now === 'cash' && new RegExp(CASH_WORD).test(row)) ? 'cash' : '';
}
/* 「할인」 아래의 「비 오는 날-3,000원」은 깎는 돈이다. 부호 없이 적은 돈은 깎는 돈인지 깎아 준 값인지 갈려 셈하지 않는다 */
function cutting(row) {
  const minus = /(?<=[가-힣)])\s*[-−–]\s*(?=₩?\s*\d[\d,.]*\s*(?:만|천|원))/g, { lines, rules } = readLine(minus.test(row) ? `${row.replace(minus, ' -')} 할인` : row);
  return { lines: [], rules: [...rules, ...lines.map(x => ({ words: cut(lineText(x)), effect: EACH, amount: null, ...(x.min ? { min: x.min } : {}), ...(x.max ? { max: x.max } : {}) }))] };
}
/* 「단가: 협의」도 바로 위 상품의 값 자리다 */
const ASKED = new RegExp(`^${PRICES}\\s*[:：]?\\s*(?:별도|문의|상담|협의|시가|견적)`);
/* 같은 돈을 두 칸에 다르게 적은 줄(「금색 리본 700원 추가」와 「금색 리본은 700원 추가」)은 하나로 본다 */
const sameRule = x => unmoney(x.words).replace(/추가(?:금|비용)?|더함|더하기|더|[+\s,.:()]/g, '').replace(/[은는을를]$/, '') + x.amount;
/* 「1:1 개인레슨 / 50분」처럼 제목 아래에 크기를 덧붙였으면 이름이 있는 줄부터가 제목이다 */
const titleIn = names => names.slice(Math.max(0, names.findLastIndex(w => !nameless(w)))), TRIAL = /^(?:체험|맛보기|원데이|시범|첫방문|첫회|첫)(?:권|가|용)?$/, TRIAL_WORD = /^(?:체험|맛보기|원데이|시범|첫방문|첫회|첫|방문|신규)(?:권|가|용)?$/;
/* 한 칸의 글을 차례대로 읽는다. 한 줄은 {line}(값), {rule}(규칙), {note}(제목과 설명) 가운데 하나고 say는 AI에 보이는 글이다 */
function readPage(source) {
  const rows = page(source), out = [], reads = rows.map(row => readLine(row.replace(EXAMPLE, ''))), adds = r => r.rules.filter(x => ADDS.includes(x.effect) || x.free);
  const after = i => { do i++; while (i < rows.length && !rows[i]); return i; }, money = i => moneys(rows[i] || '').length > 0;
  const kinds = rows.map((row, i) => (!row || SETTING.test(row) ? '' : reads[i].lines.length ? 'P' : adds(reads[i]).length ? 'R' : 'T'));
  const titles = new Set();
  for (let i = rows.length - 1; i >= 0; i--) {
    const k = kinds[i], below = after(i);
    // 「리본 추가」처럼 돈 없이 적은 말 바로 아래에 값이나 다른 제목이 이어지면 값을 모르는 돈이 아니라 제목이다
    if (k === 'R' && !money(i) && (money(below) || titles.has(below)) && adds(reads[i]).every(x => x.amount == null && !x.free) && rows[i].length <= 40 && !/[은는]\s|추가금|비용|금액|안\s*적|없|문의|상담|협의|별도|따로|견적|시가|달라|다름|변동|발생/.test(rows[i])) { kinds[i] = 'T'; titles.add(i); }
    // 「정기배달」만 적은 줄은 배달비가 아니라 제목이다
    if (k === 'R' && !money(i) && !tidy(rows[i].replace(SOLD_SHIP, ' '))) { kinds[i] = 'T'; titles.add(i); }
    // 「1~3개마다 1,300원 추가」 다음의 「예) 1~3개 1,300원, 4~6개 2,600원」은 그 셈의 보기다
    const rule = EXAMPLE.test(rows[i]) && kinds[i - 1] === 'R' && adds(reads[i - 1])[0]?.amount;
    if (rule > 0 && moneys(rows[i]).every(m => m.won % rule === 0)) kinds[i] = 'T';
  }
  let part = '', met = false;
  rows.forEach((row, i) => {
    if (!row) { if (met) part = ''; return; }
    if (!money(i)) { const to = sectionOf(row, part); if (to !== part) { part = to; met = false; } return; }
    if (!part || !kinds[i] || kinds[i] === 'T') return;
    met = true;
    if (part === 'cash') kinds[i] = 'T';
    else if (kinds[i] === 'P') { reads[i] = cutting(row); kinds[i] = 'R'; }
  });
  const priced = kinds.map((k, i) => (k === 'P' ? i : -1)).filter(i => i >= 0), notes = (from, to) => rows.slice(from, to).filter((r, i) => r && kinds[from + i] === 'T');
  // 「거북이마을 배달 가격 (건당 2,000원 추가)」, 「흑백 출력(9,000원 이하는 받지 않습니다)」은 괄호 속에만 돈이 적힌 제목이다. 바로 아래에 이름 없는 값이 이어질 때만 제목으로도 쓴다
  const titled = i => {
    if (!money(i) || kinds[i] === 'P' || !rows[i].includes('(')) return '';
    const t = tidy(rows[i].replace(/\((?:[^()]|\([^()]*\))*\)/g, ' ')), j = heading(rows[after(i)] || '') ? after(after(i)) : after(i);
    return t && t.length <= 30 && !moneys(t).length && !nameless(t) && !SPOKEN.test(t) && !ASIDE.test(t) && !DASHED.test(t) && kinds[j] === 'P' && nameless(unnumbered(reads[j].lines[0].text)) ? t : '';
  };
  // 「비데 설치 포함 300,000원 자재만 170,000원」이 줄마다 되풀이되면 「자재만」은 따로 파는 것이 아니라 앞 상품을 사는 다른 방법이다
  const seconds = priced.flatMap(i => reads[i].lines.slice(1).map(x => flat(x.text))), firsts = new Set(priced.map(i => flat(reads[i].lines[0].text))), echoed = x => !nameless(x.text) && !firsts.has(flat(x.text)) && seconds.filter(t => t === flat(x.text)).length > 1;
  // 첫 줄부터 이름 없는 값이면 이름이 값 아래에 적히는 글이다. 값 뒤에 설명이 붙는 글이면 둘째 값부터는 첫 값과 같은 수의 줄만 이름으로 본다
  const start = priced[0] ?? 0, below = priced.length > 0 && !above(notes(0, start)).length && reads[start].lines.every(x => nameless(x.text)) && priced.every(p => kinds[after(p)] === 'T'), ahead = above(notes(0, start)).length, trail = above(notes((priced.at(-1) ?? 0) + 1)).length > 0;
  let block = [], used = true, fare = true, head = [], parent = null, past = null, chain = -1, top = '', near0 = '', heir = -1, sizes = new Set();
  // 「꽃다발 소」 아래의 「중」은 「꽃다발 중」이다. 같은 묶음에서 고르는 말은 갈아 끼운다
  // 「체험 1회 첫 방문」 아래의 「10회」는 체험이 아니라 제목에 적힌 수업이다
  const inherit = own => { const said = wordsOf(own), mine = said.map(kind).filter(Boolean), trial = parent.words.some(w => TRIAL.test(bare(w))), base = parent.words.filter(w => !w.startsWith('(') && !(trial && TRIAL_WORD.test(tidy(bare(w)))) && !SIZED.test(tidy(bare(w))) && !mine.includes(kind(tidy(bare(w)))) && !(PICK.test(said[0] || '') && rivals(w, said[0])) && !sibling(tidy(bare(w)), said[0] || '')).join(' '); return base ? [base] : trial ? head : []; };
  // 「꽃다발 소」와 「중」 사이의 「포장 포함」은 제목이 아니라 덧붙인 말이다. 「2호 76,000원」과 「3호 98,000원」 사이의 「보정 포함」도 그렇다. 앞에서 쓴 크기가 다시 나오면 새 제목이다
  const goesOn = w => parent.units.has(kind(w)) || (PICK.test(w) && parent.words.some(v => rivals(tidy(bare(v)), w)));
  const rivals = (a, b) => sibling(a, b) || [/^[AB]\d/i, WHO].some(re => re.test(a) && re.test(b)) || CHOICES.some(g => sidesOf(g, choiceIn(g, a)).length > 0 && sidesOf(g, choiceIn(g, b)).length > 0);
  // 「딸기 케이크 42,000원」 바로 아래의 「2호 52,000원」은 그 케이크다. 1호부터 적었으면 따로 파는 것일 수 있다
  const bigger = (text, won) => !parent.units.size && /케(?:이크|익|잌)/.test(parent.text) && /^(?:[2-9]|[1-9]\d)\s*호(?:\s|\(|$)/.test(text) && won > parent.won;
  rows.forEach((row, i) => {
    // 빈 줄 하나를 두고 적은 「20장 이상 4,700원」도 바로 위 상품을 많이 살 때의 값이다
    if (!row) { head = []; past = chain === i - 1 ? parent : null; if (past) chain = i; parent = null; return; }
    if (!kinds[i]) return;
    const label = titled(i);
    if (kinds[i] === 'T' || label) { if (used) { block = []; used = false; } block.push(label || row); fare = !label; }
    if (kinds[i] === 'T') { out.push({ note: { words: cut(tidy(row)), effect: NOTE, amount: null, ...reads[i].rules.find(x => x.effect === TIER || x.least || 'since' in x) }, say: row }); return; }
    // 제목의 괄호에 적힌 돈은 아래 값에 이미 들었는지 알 수 없다
    if (label) { for (const x of reads[i].rules) out.push(ADDS.includes(x.effect) || x.free ? { rule: { ...x, inside: true }, say: ruleText(x), row } : { note: x, say: x.words }); return; }
    const next = unnumbered(reads[i].lines[0]?.text || '');
    if (!used && !below && parent && block.every(t => /(?:포함|증정|무료)[\s.!)]*$/.test(t)) && next && nameless(next) && wordsOf(next).some(goesOn) && !wordsOf(next).some(w => sizes.has(flat(w)))) { used = true; if (heir >= 0) heir = i - 1; }
    const over = used || below ? [] : above(block), near = fare ? over.at(-1) || head.at(-1) || '' : '', read = FEE.test(bare(near).replace(/\S*(?:비|료|배송)\s*(?:포함|무료)/g, ' ').replace(SOLD_SHIP, ' ')) && !FEE.test(row) && kinds[i] === 'P' ? readLine(row, near) : reads[i];
    // 「1:1 개인 요가 / 체험 1회 42,000원」 아래의 「10회 회당 72,000원」은 체험이 아니다
    const take = names => { const named = names.filter((w, k) => !nameless(w) || (k > 0 && k === names.length - 1 && /^(?:[AB]\d|[가-힣]*[단양]면|컬러|흑백)$/i.test(tidy(w)))), steady = named.filter(w => !wordsOf(w).every(v => TRIAL_WORD.test(v) || SIZED.test(v))); used = true; head = steady.length ? steady : named; return names; };
    // 이름이 같은 값이 여럿일 때 가르는 제목과 그 아래의 설명
    if (over.length) { const plain = above(block.filter(t => !DASHED.test(t))); const big = over.every(nameless) ? head.filter(w => !nameless(w)) : []; top = [...big, titleIn(plain).join(' ') || over.at(-1)].join(' '); near0 = [...big, ...block].join(' '); }
    // 줄의 첫 값이 이름 없이 위의 제목을 이으면 그 줄의 나머지 값(「체험 수업」, 「8회권」)도 같은 제목의 것이다
    let shared = null, leader = '';
    for (const [j, x] of read.lines.entries()) {
      const text = unnumbered(x.text), own = nameless(text) ? unlabel(text).replace(/\(\s*\)/g, ' ') : text, say = lineText(x);
      let names = [];
      // 「수건 5,000원」 바로 아래의 「20장부터 4,500원」은 수건을 많이 살 때의 값이다. 표에 없는 이름이라 AI에 보이는 글은 그대로 둔다
      const kin = parent || past, tier = x.min > 1 && !below && kin && !tierRoot(text) && (chain === i || (chain === i - 1 && !over.some(w => tierRoot(w))));
      if (tier) { chain = i; if (over.length) used = true; }
      // 「소/중 1개 100,000원 소/중 2개 90,000원」의 둘째 값은 앞의 이름을 다시 적은 것이라 물려받지 않는다
      // 「티셔츠 반팔 8,000원 긴팔 10,000원」의 긴팔은 반팔 자리에 갈아 끼운다. 「회원가」와 「자재만」은 같은 상품을 사는 다른 방법이라 앞 이름을 그대로 잇는다
      const last = wordsOf(read.lines[0].text).at(-1) || '', twins = j && echoed(x) ? priced.filter(p => reads[p].lines.slice(1).some(y => flat(y.text) === flat(x.text))) : [];
      const swaps = rivals(last, wordsOf(text)[0] || '') || (twins.length > 0 && wordsOf(text).length === 1 && !SIZED.test(last) && !HEAD_NOUN.test(last) && twins.every(p => wordsOf(reads[p].lines[0].text).at(-1) === last)), stem = leader.includes(' ') && leader.endsWith(last) ? tidy(leader.slice(0, leader.length - last.length)) : '';
      if (j && !nameless(text) && !WAY.test(flat(text)) && swaps && last) names = stem ? [stem] : [];
      else if (j && echoed(x) && !wordsOf(text).some(w => !SIZED.test(w) && wordsOf(read.lines[0].text).includes(w))) names = [leader.replace(/\s*(?:설치|교체|시공|부품|자재|공임|배송|재료)비?\s*포함$/, '').replace(/\s\d+\s?(?:ea|pair|set|개|대|조|벌|세트|켤레)$/i, s => (/^\d+\s?(?:ea|pair|set|개|대|조|벌|세트|켤레)/i.test(text) ? '' : s))];
      else if (shared) names = shared;
      else if (tier && !wordsOf(text).some(w => kin.units.has(kind(w)))) names = [tidy(kin.text.replace(new RegExp(`(?:^|\\s)1\\s*${LOT}당?(?=\\s|$)`, 'g'), ' '))];
      else if (nameless(text)) {
        const beside = parent && (read.lines[0].won === parent.won || wordsOf(text).some(w => parent.units.has(kind(w))) || (heir === i - 1 && ((PICK.test(wordsOf(text)[0] || '') && !/^(?:기본|고급|일반|특수|프리미엄)/.test(wordsOf(text)[0])) || bigger(text, x.won))));
        if (beside) heir = i;
        names = below ? above(notes(i + 1, priced.find(p => p > i) ?? rows.length)).slice(0, 1) : over.length && !(j && parent?.at === i) ? take(over.length > ahead && ahead && trail ? over.slice(-ahead) : over.every(nameless) ? [...head.filter(w => !nameless(w)), ...over] : over) : beside ? inherit(text) : head;
        if (!j && read.lines.length > 1) shared = names;
      } else {
        if (over.length) take(titleIn(over));
        parent = { words: pieces(own), units: new Set(wordsOf(text).map(kind).filter(Boolean)), won: read.lines[0].won, at: i, text: own };
        chain = heir = i; sizes = new Set();
      }
      if (!j) leader = joined(names, own);
      for (const w of wordsOf(text)) if (kind(w) || PICK.test(w)) sizes.add(flat(w));
      // 「4종 세트 X 100박스 이상」이라는 제목 아래의 값은 100박스부터의 값이다
      const steps = x.min || x.max || !/(?:이상|이하|미만|부터|까지|~)/.test(names.join(' ')) ? {} : range(names.at(-1));
      out.push({ line: { ...x, ...(steps.min > 1 ? steps : {}), text: cut(joined(names, own)) || say }, tag: tidy((x.text.match(LABEL) || []).join(' ')), say, row, top: below ? '' : top, near: `${near0} ${row}` });
    }
    for (const x of read.rules) {
      const own = unmoney(x.words).replace(/추가(?:금|비용|요금)?|더(?:함|하기|받습니다)?|할인|할증|부터|원|[+()]/g, ' '), lost = read !== reads[i] || nameless(own) || LONE.test(tidy(own)) || ASKED.test(row);
      if (!ADDS.includes(x.effect) && !x.free) { out.push({ note: x, say: x.words }); continue; }
      const plain = over.filter(w => !nameless(w)).slice(-1), everyone = MORE_HEAD.test(x.words) && out.filter(e => e.line).length > 1 && !rows.some((r, k) => k !== i && kinds[k] === 'R' && MORE_HEAD.test(r)), names = !lost || x.always ? [] : over.length ? (trail && ahead && block.some(t => DASHED.test(t)) ? [] : take(plain)) : parent && parent.at === i - 1 ? (everyone ? [] : inherit(own)) : head.slice(-1);
      out.push({ rule: { ...x, words: cut(joined(names, x.words)) }, say: ruleText(x), row });
    }
  });
  // 「정가 19,000원, 판매가 17,000원」은 뒤의 값만 판다. 다른 딱지면 이름에 남겨 가른다
  for (const e of out) if (e.line && e.tag) {
    const twins = out.filter(o => o !== e && o.line && o.tag && o.line.text === e.line.text && o.line.won !== e.line.won);
    if (LISTED.test(e.tag) && twins.some(o => SOLD.test(o.tag))) { e.note = { words: e.say, effect: NOTE, amount: null }; e.sale = true; }
    // 「외부 세차 32,000원 회원가 27,000원」의 둘째 값은 회원에게 파는 값이다
    else if (twins.some(o => o.tag !== e.tag && !o.sale && !(SOLD.test(e.tag) && LISTED.test(o.tag))) || (MEMBER.test(e.tag) && out.some(o => o !== e && o.line && !o.tag && o.row === e.row && o.line.text === e.line.text && o.line.won !== e.line.won))) e.name = tidy(`${e.line.text} ${e.tag}`);
  }
  // 「외부 세차 32,000원」 바로 아래 줄에 「회원가 27,000원」만 적은 것도 그 상품의 회원가다. 상품이 둘 넘게 이어진 뒤면 누구의 것인지 갈린다
  const only = e => e?.line && !e.note && MEMBER.test(e.tag) && !tidy(unlabel(e.line.text.replace(/=.*$/, ' ')));
  out.forEach((e, k) => { const p = out[k - 1], q = out[k - 2]; if (only(e) && !e.name && p?.line && !p.note && !only(p) && p.row !== e.row && !(q?.line && !q.note && !only(q) && !(q.name && MEMBER.test(q.name)) && q.row !== p.row)) e.name = tidy(`${p.line.text} ${e.tag}`); });
  // 「STANDARD 90,000원」처럼 등급만 적은 값은 다음 등급까지의 설명이 이름을 대신한다. 다음 값의 제목은 뺀다
  const at = out.map((e, k) => (e.line && !e.note ? k : -1)).filter(k => k >= 0);
  if (trail) for (const [j, k] of at.entries()) {
    const x = out[k].line, next = at[j + 1], words = wordsOf(plainly(x.text));
    if (words.length && words.every(w => GRADE.test(w))) x.about = tidy(out.slice(k + 1, next).filter((e, i, all) => e.note && (next === undefined || i < all.length - ahead)).map(e => e.say).join(' / '));
  }
  // 「물레 반」과 「손빚기 반」 아래에 똑같이 적힌 「한 달」은 제목을 붙여 가른다. base는 붙이기 전의 이름, near는 두 값을 가르는 글이다
  const same = new Map();
  for (const e of out) if (e.line && !e.note) { const key = flat(e.name || e.line.text); same.set(key, [...(same.get(key) || []), e]); }
  for (const twins of same.values()) if (new Set(twins.map(e => e.top)).size > 1) for (const e of twins) if (e.top && !e.line.text.includes(e.top)) e.more = { text: cut(tidy(`${e.top} ${(e.name || e.line.text).split(/\s+/).filter((w, k, all) => !(all.length > 1 && e.top.split(/\s+/).includes(w))).join(' ') || e.name || e.line.text}`)), base: flat(e.name || e.line.text), top: e.top, near: e.near };
  return out.map(({ line, rule, note, name, more, say, row }) => (note ? { note, say } : line ? { line: { ...line, text: name || line.text, ...more }, say, row } : { rule, say, row }));
}
function tableOf(...sources) {
  const seen = new Set(), all = [], texts = sources.map(str);
  texts.forEach((source, s) => {
    // 가격 칸에 「게임 코인 1만 9,000원」이 있으면 상품 칸의 「게임 코인 1만」은 이름이지 값이 아니다. 「꽃다발 3만원 이상 배송비 무료」는 꽃다발의 값을 적은 줄이 아니다
    const plain = t => flat(unnumbered(tidy(plainly0(t)))), told = texts.slice(0, s).join('\n').split('\n').filter(t => moneys(t).length).map(plain);
    const named = e => { const x = e.line || e.rule, row = x && plain(e.row); return !!row && (e.line ? row.startsWith(plain(x.text)) : x.amount == null && !moneys(e.row).length) && told.some(t => t.startsWith(row) && /^(?!이상|초과|이하|미만|이내|까지|부터)[^\d]{0,12}\d/.test(t.slice(row.length))); }, read = readPage(source).filter(e => !named(e)), priced = read.some(e => e.line);
    let here = new Set();
    for (const e of read) {
      const key = e.line ? flat(e.line.text) + e.line.won : e.rule ? (e.rule.amount == null ? e.rule.words : sameRule(e.rule)) : e.note.words;
      // 같은 추가금이라도 다른 상품 아래에 다시 적혀 있으면 그 자리의 줄로 둔다
      if (e.line) here = new Set();
      if (e.note ? !(s && !priced && seen.has(key)) : !seen.has(key) && !here.has(key)) all.push(s && !priced ? { ...e, extra: true } : e);
      if (e.rule) here.add(key); else if (e.line) seen.add(key);
      e.key = key;
    }
    read.forEach(e => seen.add(e.key));
  });
  // 「액자 설치비 17,000원」처럼 붙는 돈만 적어 둔 값표는 그 일이 곧 파는 것이다. 값 줄이 하나도 없으면 금액이 선 줄을 값 줄로 옮긴다
  if (!all.some(e => e.line)) for (const e of all) {
    const x = e.rule;
    if (x?.amount > 0 && WORK.test(x.words) && !ADD.test(x.words) && !IF.test(x.words) && !('under' in x || 'over' in x)) { e.line = { text: tidy(unmoney(x.words)), won: x.amount, from: false }; e.say = lineText(e.line); delete e.rule; }
  }
  const lines = all.flatMap(e => e.line || []), tiers = [...lines, ...all.flatMap(e => e.rule || [])], nameOf = x => baseOf(x.text ?? unmoney(x.words).replace(/\d+(?:\.\d+)?\s*%/g, '%'));
  // 「설치비는 벽마다 따로 붙음」은 값 줄에 이미 있는 돈을 세는 법이다. 값을 모르는 돈으로 보지 않는다
  for (const e of all) { const x = e.rule, fee = x && x.amount == null && ADDS.includes(x.effect) && /(?:마다|당|별로)\s*(?:따로|별도|각각)/.test(x.words) && FEE.exec(x.words)?.[0]; if (fee && lines.some(l => l.won != null && l.text.includes(fee))) { e.note = { ...x, effect: NOTE }; e.say = x.words; delete e.rule; } }
  // 「7장 이상」 다음에 「24장 이상」이 있으면 앞 값은 23장까지다
  for (const x of tiers) if (x.min && !x.max) { const next = tiers.filter(y => y.min > x.min && 'text' in y === 'text' in x && (nameOf(y) === nameOf(x) || ('text' in x && !!tierRoot(x.text) && tierRoot(y.text) === tierRoot(x.text)))).map(y => y.min); if (next.length) x.max = Math.min(...next) - 1; }
  // 「10만원 이상 10% 할인」 다음에 「20만원 이상 15% 할인」이 있으면 앞의 할인은 20만원 전까지다
  const cutsOff = x => x.over && !x.free && (x.effect === MINUS || x.amount < 0);
  for (const x of tiers) if (cutsOff(x) && !('under' in x)) { const next = tiers.filter(y => cutsOff(y) && y.over > x.over && y.effect === x.effect && nameOf(y) === nameOf(x)).map(y => y.over); if (next.length) x.under = Math.min(...next); }
  // 「티셔츠 한 장 15,300원 (10장 이상 13,200원)」의 앞 값은 9장까지다
  for (const x of lines) if (!x.min && !x.max) { const next = lines.filter(y => y.min > 1 && (rootOf(y.text) === rootOf(x.text) || tierRoot(y.text) === rootOf(x.text))).map(y => y.min); if (next.length) x.max = Math.min(...next) - 1; }
  // 상품 칸에 이름만 적은 줄(「화분, 꽃바구니」)은 값 줄에 이미 있는 이름이면 보내지 않는다
  const known = x => unnumbered(tidy(plainly0(x.words))).split(/[,/·]/).every(w => lines.some(l => flat(l.text).includes(flat(w)))), rows = all.filter(e => !e.note || !e.extra || !known(e.note));
  // 「광 폭」은 「광폭」이라고 부른다. 한 글자로는 이름이 되지 않는다
  for (const x of lines) x.text = wide1(x.text);
  rows.forEach((e, i) => { (e.line || e.rule || e.note).n = i + 1; });
  const table = { lines, rules: rows.flatMap(e => e.rule || (e.note && !known(e.note) ? e.note : [])), rows: rows.map(e => (e.note ? maskSaid(e.say) : maskRow(e.say)).slice(0, LIMITS.row)) };
  // 「휴무: 월, 화」, 「영업시간: 화~토 10시~19시」는 값이 아니라 AI에 보내지 않지만, 받을 날이 쉬는 날인지 볼 때 쓴다
  Object.defineProperty(table, 'hours', { value: texts.flatMap(t => t.split('\n')).map(t => tidy(t)).filter(t => SETTING.test(t) && /^(?:영업|운영|휴무)/.test(t)) });
  return table;
}
/* 같은 추가금을 두 칸에 말을 바꿔 적은 줄(「금색 리본 추가」와 「금색이나 은색 리본으로 바꾸면」). 돈이 같고 한쪽의 낱말이 모두 다른 쪽에 들어 있다. 둘 다 고르면 두 번 더해진다 */
const gist = x => unmoney(x.words).split(/[\s,.:;/()+]+/).map(w => w.replace(/(?:은|는|을|를|이|가|으로|로|의|에|도|나|이나|하면|시)$/, '')).filter(w => w.length > 1 && !/^(?:추가|더함|더하|금액|비용|가격|마다|경우|바꾸|기본|이용)|당$/.test(w));
const within = (few, many) => few.some(w => many.join('').includes(w)) && few.every(w => many.join('').includes(w) || many.some(m => w.includes(m)));
const again = (a, b) => a.amount === b.amount && (within(gist(a), gist(b)) || within(gist(b), gist(a)));
/* AI에 보내는 줄 글. 이름 없는 값도 가게가 적은 그대로 두고, 제목은 제자리의 줄로 따로 보인다 */
const HOW = { [ONCE]: '한 번', [EACH]: '개수마다', [PLUS]: '비율', [MINUS]: '비율' };
function lineText(x) { const won = x.won == null ? '값 모름' : `${comma(x.won)}원${x.from ? '부터' : ''}`; return x.text ? `${x.text} = ${won}` : won; }
function ruleText(x) { return x.effect === NOTE || x.effect === TIER ? x.words : `${x.words} (${x.always ? '앱이 저절로 더함' : x.amount == null ? '값 모름' : HOW[x.effect]})`; }

/* ── 손님 글에서 사람을 알아볼 것 가리기 ── 전화, 메일, 계좌, 카드 번호는 사업계획서에서 쓰는 가리개를 함께 쓴다.
   지역 이름은 출장비를 가르는 말이라 시, 구, 동까지 남기고 그 뒤의 상세 주소만 가린다. 배송을 알아듣도록 주소 자리는 따로 표시한다 */
const HID = '[가림]', HOME = '[주소]', PHONE = '[전화]', DIGIT = '[0-9공영일이삼사오육칠팔구]';
const MAIL = /[A-Za-z0-9][A-Za-z0-9._%+-]*\s?(?:@|＠|골뱅이|[([]\s?at\s?[)\]])\s?[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}(?![A-Za-z])/gi;
const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|net|kr|me|io|im|gl|ly|be|app|page|link|shop|store|co)(?:\/\S*)?(?![\w.])/gi;
const SPELLED = new RegExp(`[0공영Oo]\\s*[1일Il]\\s*[016-9공영일육칠팔구Oo][\\s./·ㆍ_–-]*(?:(?:[Oo]|${DIGIT})[\\s./·ㆍ_–-]*){6,7}(?:[Oo]|${DIGIT})`, 'g');
/* 「010(1234)5678」, 「02 (123) 4567」, 「(010)1234-5678」처럼 괄호로 나눈 전화번호 */
const CURVED = /(?<!\d)(?:0(?:1[016-9]|[2-6]\d?|[57]0)[\s.-]*[(（]\s?\d{3,4}\s?[)）]|[(（]\s?0(?:1[016-9]|[2-6]\d?|[57]0)\s?[)）][\s.-]*\d{3,4})[\s.-]*\d{4}(?!\d)/g;
/* 쉼표, 쌍점, 물결, 점, 빗금으로 나눈 전화번호. 「0507.0000.1234」 같은 안심번호와 지역 번호도 본다 */
const DOTTED = /(?<![\d.])0(?:1[016-9]|2|[3-6]\d|[57]0\d?|80)\s?([.:,~·ㆍ/_])\s?\d{3,4}\s?\1\s?\d{4}(?!\d)/g;
const HANDLE = /(?<!\S)@[A-Za-z0-9._]{3,}|(?<=(?:카톡|카카오톡|인스타(?:그램)?|페이스북|텔레그램|스레드|아이디|ID)\s*(?:아이디|ID)?\s*[:은는]?\s*)[A-Za-z][A-Za-z0-9._-]{3,}|[A-Za-z0-9가-힣._-]+\s?골뱅이\s?(?:네이버|지메일|다음|한메일|카카오|핫메일|구글|네이트|[A-Za-z][A-Za-z0-9.-]+)(?:\s?(?:닷|쩜|점|\.)\s?(?:컴|넷|케이알|com|net|kr))?/gi;
const HOUSE = '(?:아파트|오피스텔|빌라|빌딩|타워|맨션|자이|푸르지오|래미안|힐스테이트|아이파크|더샵|롯데캐슬|편한세상|센트레빌|하늘채|꿈에그린|포레나|베르디움|데시앙|비발디|스위첸|휴먼시아)', DOOR = String.raw`(?:(?:지하\s*|[A-Za-z]-?)?\d+\s*(?:층|호|동)|[A-Za-z가-하]\s?동)(?![가-힣]*\s*케)`, ROOM_END = String.raw`(?=\s*(?:으?로(?![가-힣])|에(?![가-힣])|이에요|예요|입니다|이요|요(?![가-힣])|[,.\n]|$))`, UNIT = String.raw`(?:\s*[,-]?\s*${DOOR})*(?:(?<=동)\s*\d{3,4}${ROOM_END})?(?:\s*,?\s*[(（]?\s*\d{2,4}\s?-\s?\d{2,4}(?:\s*호)?(?![\d-]|\s*(?:개|장|매|벌|명|인|세트|박스|상자|권|번|원|만|천|부|팩|병|송이))\s*[)）]?)?`;
/* 도로 번호와 층, 호 사이에 적은 건물과 동네 이름. 「235, 해오름스퀘어 나동 7층」, 「152 (보기동) 12층」. 뒤에 층이나 호가 이어질 때만 함께 가린다 */
const BUILDING = String.raw`(?:\s*,?\s*(?:\([가-힣0-9·,\s]{2,20}\)|(?![가-힣]*케[이익])[가-힣A-Za-z0-9·]{2,20}(?=\s*(?:지하\s*)?(?:[A-Za-z]?\d{1,3}\s*층(?!\s*(?:짜리|케))|[A-Za-z]?-?\d{3,4}\s*호|(?:[A-Za-z가-하]|\d{1,4})\s?동\s*\d)))){0,2}`;
const REGION = '(?:(?!혹시|다시|역시|잠시|즉시|동시|임시|친구|가구|도구|입구|출구|문구|누구|하면|되면|이면|으면|라면|화면|단면|양면|측면|앞면|뒷면|자동|활동|이동|운동)[가-힣]{1,6}(?:시|군|구|읍|면|동)\\s+)', NOT_LOT = String.raw`(?!\d|-\d|\s*(?:개|장(?!소)|매|벌|명(?!동)|인(?!천|근)|세트|박스|상자|판(?!교)|권|번|색|도(?!착|로)|원|만(?!나)|천(?!안)|시(?!청|장|내|외)|일(?!요일)|월(?!요일)|분(?!당)|센[치티]|cm|m))`;
/* 「서울 새봄로 35」처럼 줄여 부른 시와 도. 뒤의 수가 주소로 끝날 때만 본다. 「광주 본사로 50부」의 50은 산 만큼이다 */
const LAND = '(?:(?<![가-힣])(?:서울|경기|인천|강원|충[남북]|충청[남북]도?|전[남북]|전라[남북]도?|경[남북]|경상[남북]도?|부산|대구|대전|광주|울산|세종|제주)\\s+)', AT_END = String.raw`(?=\s*(?:[,.()\n]|$|번지|\d|입니다|이에요|예요|이요|요(?![가-힣])|이고|으?로(?![가-힣])|에(?![가-힣])|까지|부탁|보내|배송|배달|택배|지하|[A-Za-z가-하]\s?동(?![가-힣])|[가-힣A-Za-z0-9]{1,12}${HOUSE}))`;
/* 지역 없이 적은 길 이름. 「그대로 2」, 「시안대로 3」, 「별도로 10」은 길이 아니다 */
const ROAD = String.raw`(?<![가-힣])(?!(?:그|이|저|제|맘|마음|멋|뜻|시안|사진|도안|견본|원래|평소|순서|차례|예정|계획|말씀|[가-힣]*[는던한])대로|[가-힣]*(?:비닐|한글|영어|영문|한자|종이|용지|칼라|컬러|무지|고무|나무|목재|원목|유리|실크|사이즈|박스|세트|낱개|단체|번호|숫자|글자|크기|높이|단위|최대|최소|택배|스티커|포스터|배너|봉투|재질|케이크)로)[가-힣]{2,10}\d{0,3}(?:대로|(?<![가세으별도새바따서])로|길)\s*\d{1,4}(?:-\d{1,4})?(?:\s*번?[가나다라]?길\s*\d+(?:-\d+)?)?(?:번지)?`;
/* 주소를 적는 자리. 「주소: 보기로 123」, 「배송지 새봄로 35」는 시군구가 없어도 주소다 */
const PLACE_OF = '(?<=(?:주소지?|배송지|배달지|도착지|수령지|(?:받을|받는|보낼|보내실)\\s?곳)\\s*(?:[은는이가]|[:：=–-])?\\s*)';
const ADDRESS = [
  [new RegExp(String.raw`${PLACE_OF}((?:${LAND}|[가-힣]{1,6}(?:시|도|군|구|읍|면|동)\s+){0,4})[가-힣0-9·]{1,12}(?:로|길)\s*\d{1,4}(?:-\d{1,4})?(?:\s*번?[가나다라]?길\s*\d+(?:-\d+)?)?(?:번지)?${NOT_LOT}${BUILDING}${UNIT}(?:\s*,?\s*[가-힣A-Za-z0-9]{0,12}${HOUSE}${UNIT})?`, 'g'), `$1${HOME}`],
  // 「105-1203으로 배달해 주세요」, 「배송지: 303-1201」의 동과 호
  [new RegExp(String.raw`${PLACE_OF}\d{2,4}\s?-\s?\d{3,4}(?:\s*호)?(?![\d-])|(?<![\d-])\d{2,4}-\d{3,4}(?:\s*호)?(?=\s?(?:으로|로|에|까지)\s?(?:배달|배송|보내|갖다|가져다|와\s?주|방문|택배|퀵))`, 'g'), HOME],
  [new RegExp(String.raw`(${LAND}(?:${REGION}|${LAND}){0,3})[가-힣A-Za-z0-9·]{1,20}(?:(?<![가세으별새바따서])로|길)\s*(?:\d+(?:-\d+)?(?:번?길|번가길|가길)\s*)?\d+(?:-\d+)?(?:번지)?${NOT_LOT}${AT_END}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  // 「성수동2가 289-5」, 「을지로3가 95-1」, 「동성로2가 88 2층」
  [new RegExp(String.raw`((?<![가-힣])[가-힣]{1,6}(?:동|로)\s?\d{1,2}가\s*)\d{1,4}(?:-\d{1,4})?(?:번지)?${NOT_LOT}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(${REGION}+)[가-힣A-Za-z0-9·]{1,20}(?:(?<![가세으])로|길)\s*(?:\d+(?:-\d+)?(?:번?길|번가길|가길)\s*)?\d+(?:-\d+)?(?:번지)?${NOT_LOT}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?<![가-힣])[가-힣0-9]{2,12}(?:(?<![가세으])로|길)\s*\d+(?:-\d+)?\s+(?:\d+\s*동\s*)?(?:지하\s*)?(?:\d{1,2}\s*층|\d{3,4}\s*호)(?:\s*\d{2,4}\s*호)?`, 'g'), HOME],
  [new RegExp(String.raw`${ROAD}${NOT_LOT}(?:(?<=대로\s*\d[\d-]*)|(?=${BUILDING}\s*,?\s*${DOOR})|(?=\s*,?\s*[(（]?\s*\d{2,4}\s?-\s?\d{3,4}(?!\d))|(?=으?로\s|에\s|이에요|예요|입니다))${BUILDING}${UNIT}`, 'g'), HOME],
  [new RegExp(String.raw`([가-힣]{1,6}\d?(?:동|읍|면|리)\s*)(?:\d{1,4}-\d{1,4}(?:번지)?|\d{1,4}번지)${NOT_LOT}${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  // 「보기읍 들말리 1234」, 「보기동 123입니다」. 「단면 700」, 「자리 10」은 주소가 아니다
  [new RegExp(String.raw`((?:[가-힣]{1,5}[읍면]\s+[가-힣]{1,5}리|(?<![가-힣])(?!자동|수동|활동|운동|이동|행동|전동|공동|변동|아동|합동)[가-힣]{1,4}\d?동)\s*)\d{2,4}(?=\s*(?:으?로(?![가-힣])|에(?![가-힣])|이에요|예요|입니다|이요|[,.\n]|$))${BUILDING}${UNIT}`, 'g'), `$1${HOME}`],
  [new RegExp(String.raw`(?:[가-힣A-Za-z0-9]*${HOUSE}\s*)?\d{2,4}\s*동\s*(?:\d{2,4}\s*호|\d{3,4}${ROOM_END})`, 'g'), HOME],
  // 「보기마을 5단지 505-1203」, 「보기아파트 101-1202호」
  [new RegExp(String.raw`(?<![가-힣])[가-힣A-Za-z0-9]*(?:${HOUSE}|마을|주공|단지)\s*(?:\d{1,2}\s*(?:단지|차)\s*)?\d{2,4}\s*-\s*\d{2,4}(?:\s*호)?(?!\d)`, 'g'), HOME],
  [new RegExp(String.raw`[가-힣A-Za-z0-9]*${HOUSE}(?:\s*[A-Za-z]?-?\d+\s*(?:층|호|동))+|\d{1,2}\s*층\s*\d{2,4}\s*호`, 'g'), HOME],
];
const FAMILY = '(?:남궁|황보|제갈|사공|선우|독고|[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용])', AFTER_NAME = '(?=\\s*(?:이고|이구|이에요|예요|이요|입니다|이며|님|씨|\\d|[,./\\n]|$|\\[))';
/* 성으로 시작하는 세 글자 뒤에서만 이름의 끝으로 보는 말. 「홍길동고요」, 「홍길동인데」, 「홍길동 연락처 010-」 */
const NAME_ON = '(?:고요|구요|고(?![가-힣])|인데|이?라서|이?라고|이라|이?에[요여]|이[구고][요여]|이?거든요?|\\s?맞(?:아요|습니다)|으?로요|으?로\\s?(?:예약|주문|접수|신청|등록|입금|해\\s?주|했|할게|하[면고려]|부탁))', NAME_NEXT = '\\s*(?:\\(|(?:연락처|전화|휴대폰|핸드폰|폰|번호|주소|이?메일)(?![가-힣]*\\s*(?:새|넣|인쇄|각인)))';
const NOT_NAME = /^(?:안[들넣쓰써되돼보]|인쇄|전사|지[우워]|고[치쳐]|원하|정하|여쭤|유료|추가|이상[한하해]|이[쁘뻐]|길[어게]|도안|명함|금[박색]|은[박색]|하나[로랑도요]|.{2}고$|인원|정보|전[부체]|이[거걸것]|이니셜|한글|영[문어]|한자|문구|정확|현재|변경|추후|이따|미정|조부모|주인장|주인공|배우자|임산부|이모부|고모부|전문가|안주인|장인어|이벤트|이번주|이정도|이거는|여기는|지금은|오늘은|선생|원장|신랑신|신혼부|구매자|주문.|유치원|어머니|공방장|이용자|문의자|유튜브|인스타|연락처|전화[는은번]|주소[는지]|배송지|이메일|문의는|금요일|오[전후]중|오[전후]엔|주말|오늘.|오[전후]반|(?:선물|성인|남[성자]|여[성자]|유아|전시|주방|방문)용|(?:성인|주[중말])반|현수막|전단지|강아지|고양이|기본형|양면|원룸|하나만|한(?:개|장|번|벌|통|팩|박스|세트|마리|송이|시간)[만도]?$|[이오육백천]{1,2}[십백천만][장개매부권벌원]$|(?:강[남동북서]|구로|금천|노원|도봉|마포|서초|성[동북]|송파|양천|용산|은평|연수|남동|유성|수영|연제)구)/;
/* 주민등록번호와 외국인등록번호, 여권번호. 이것이 든 글은 가려서도 보내지 않는다 */
const RESIDENT = String.raw`(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?[-–~]?\s?[1-8]\s?(?:\d{6}(?!\d)|\d{0,5}[*●•xX]{1,6})`;
const SECRET = new RegExp(`${RESIDENT}|(?<![A-Za-z0-9])[A-Za-z](?:\\d{8}|\\d{3}[A-Za-z]\\d{4})(?![A-Za-z0-9])|(?:여권|passport)[^\\n]{0,12}?(?<![A-Za-z])(?:[A-Za-z]{1,2}\\s?\\d{6,8}(?!\\d)|[A-Za-z]\\s?\\d{3}\\s?[A-Za-z]\\s?\\d{4}(?!\\d))`, 'i');
/* 태어난 날. 「1월 9일이 생일이라」는 받을 날이라 두고, 해까지 적은 것만 가린다 */
const REST = String.raw`\s*[-./년]?\s*\d{1,2}\s*[-./월]?\s*\d{1,2}(?:\s*일)?(?!\d)`, BORN = new RegExp(String.raw`(?<=생년월일\s*(?:[은는이]|[:：])?\s*)(?:19|20)?\d{2}${REST}|(?<=생일\s*(?:[은는이]|[:：])?\s*)(?:19\d{2}|[3-9]\d)${REST}|(?<!\d)(?:19|20)?\d{2}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}(?:\s*일)?\s?(?=생(?![일신각]))`, 'g');
/* 몽골 전화번호 여덟 자리. 「8000-9000장」 같은 수량과 폭, 여덟 자리 날짜는 그대로 둔다 */
const UNCOUNTED = '(?!\\d|[.,/-]\\d|\\s?(?:원|만|천|장|개|매|부(?![가-힣])|벌|권|명|건|병|세트|박스|상자|팩|[mck]m|kg))', REACH = /(?:연락|전화|번호|폰|문자|카톡|\+?976)[^\d\n]{0,10}$/, called = (whole, at) => REACH.test(whole.slice(Math.max(0, at - 18), at));
const MOBILE = new RegExp(`(?<![\\d.,/-])(\\+?976[\\s-]?)?([5-9]\\d{3})([\\s.-]?)(\\d{4})${UNCOUNTED}`, 'g'), mobile = (all, land, a, gap, b, at, whole) => (!land && !called(whole, at) && (gap ? /0$/.test(a) && /0$/.test(b) : /0000$/.test(b)) ? all : PHONE);
/* 「88 00 00 00」처럼 둘씩 띄어 적은 번호. 「80 85 90 95 한 장씩」처럼 차례로 커지는 것은 크기다 */
const PAIRED = new RegExp(`(?<![\\d.,/-])[89]\\d(?:[\\s.-]\\d\\d){3}${UNCOUNTED}`, 'g'), paired = (all, at, whole) => { const n = all.split(/\D/).map(Number), steps = way => n.every((x, i) => !i || (x - n[i - 1]) * way > 0); return !called(whole, at) && (steps(1) || steps(-1)) ? all : PHONE; };
/* 줄표나 빈칸으로 이어 적은 카드와 계좌 번호. 토막만 가려도 나머지가 남으니 통째로 가린다. 「1000 2000 3000 가운데」 같은 수량과 날짜, 뒤에 세는 말이 온 것은 그대로 둔다 */
const STRUNG = new RegExp(`(?<![\\d.,/-]|\\d\\s)\\d{2,6}(?:[\\s-]\\d{2,7}){1,4}(?!\\s?\\d)${UNCOUNTED}(?!\\s?(?:사이즈|크기|규격|폭|센))`, 'g'), BANK = /(?:카드|계좌|은행|뱅크|입금|환불|송금|이체|번호|농협|국민|신한|우리|하나|기업|토스|우체국|새마을|신협|수협|씨티|산업|부산|대구|광주|전북|경남|제주|SC)[^\d\n]{0,12}$/i;
/* 빗금, 가운뎃점, 마침표로 나눈 카드와 계좌 번호. 네 자리씩 넷이거나 은행이나 번호라는 말 뒤에 온 것만 본다 */
const SPLIT = /(?<![\d.,/-])\d{2,6}(?:([/·ㆍ.,_:~|])\d{2,7})(?:\1\d{2,7}){1,3}(?![\d]|[/·ㆍ.,_:~|]\d)/g, split = (all, gap, at, whole) => { const parts = all.split(gap), size = parts.join('').length; return size <= 20 && (/^\d{4}(?:\D\d{4}){3}$/.test(all) || (size > 9 && !parts.slice(1).every(p => p.length === 3) && BANK.test(whole.slice(Math.max(0, at - 24), at)))) ? HID : all; };
const strung = (all, at, whole) => {
  const parts = all.split(/\D/), size = parts.join('').length, known = BANK.test(whole.slice(Math.max(0, at - 24), at));
  if (size < 10 || size > 20 || /^(?:976\D|0\d{1,2}-\d{3,4}-\d{4}$)|(?<!\d)(?:19|20)\d\d-\d{1,2}-\d{1,2}(?!\d)/.test(all) || (!known && (parts.every(p => /00$/.test(p)) || (/\s/.test(all) && !(parts.length === 4 && parts.every(p => p.length === 4)))))) return all;
  return HID;
};
/* 이름을 적는 자리. 「주문자 홍길동」, 「수령인: 홍 길동 (010-…)」, 「입금자명 홍길동으로」는 넉넉하게 가린다. 「이름」 뒤에는 「이름 전사는 얼마」처럼 새기거나 찍는 말이 오기 쉬워 이름으로 끝난 것만 가린다 */
const CALL = '(?:이름|성함|성명)', ROLE = `(?:예금주|고객명|담당자|수취인|(?:입금|주문|신청|예약|수령|구매|의뢰|발송)(?:자|인(?!원|용|분))(?:명|\\s?${CALL})?|(?:받|보내|찾)(?:는|으실|시는|으시는)\\s*(?:분|사람|이(?=[\\s:：]))(?:\\s?${CALL})?)`;
const NAME_END = '(?=(?:님|씨)?(?:이고요?|이구[요여]?|고요?|구요|이?에[요여]|예요|이?요|입니다|이며|인데요?|이?라서요?|이?거든요?|이라고|라고|으?로요?|한테|에게|께서?|이?랑|하고|[은는이가을를의])?(?![가-힣]))';
/* 「상품 이름은 꽃바구니예요」는 사람 이름이 아니다 */
const MINE = '(?<!(?:상품|제품|메뉴|품목|가게|업체|회사|브랜드|팀|행사|반|수업)\\s?)';
const NAMES = [
  new RegExp(`(?<=(?:${MINE}${CALL}|${ROLE})\\s*(?:[은는]|[:：=–-])\\s*)[가-힣]{2,4}?${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=${MINE}${CALL}\\s*)${FAMILY}[가-힣]{2}${AFTER_NAME}`, 'g'),
  new RegExp(`(?<=${MINE}${CALL}\\s*(?:[은는이]|[:：=–-])?\\s*)${FAMILY}[가-힣](?!으로)[가-힣](?=${NAME_ON}|${NAME_NEXT})|(?<=(?:입금|송금|이체)[은는]?\\s*)${FAMILY}[가-힣](?!으로)[가-힣](?=으?로\\s?(?:했|할게|하겠|보[냈내]|넣[었을]))|(?<=${MINE}${CALL}\\s*(?:[은는]|[:：=–-])?\\s*)${FAMILY}[가-힣]{2}(?=요(?![가-힣]))|(?<=${MINE}${CALL}이\\s*)${FAMILY}[가-힣]{2}(?=이고|이구|이에요|예요|입니다)`, 'g'),
  new RegExp(`(?<=${ROLE}\\s*(?:[은는이]|[:：=–-])?\\s*)${FAMILY}[가-힣]{2}(?:${NAME_END}|(?=${NAME_NEXT}))`, 'g'),
  new RegExp(`(?<=(?:${CALL}\\s*(?:[은는]|[:：=])|${ROLE}\\s*(?:[은는이]|[:：=])?)\\s*)[김박최정강조윤임오권황송류홍허유심노곽민엄함변염추맹탁]\\s[가-힣]\\s?[가-힣]${NAME_END}|(?<=(?:${CALL}|${ROLE})\\s*[:：]\\s*)[이서장배남양손문백]\\s[가-힣]\\s?[가-힣](?![가-힣])`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=\\s?(?:님|씨)(?:[은는이가을를의도]|께서?|한테|에게|으?로|이?랑|하고|이고|이구|이에요|예요|입니다|이요)?(?![가-힣]))`, 'g'),
  new RegExp(`(?<=(?:^|[\\s,.!?~])(?:저는|저|전)\\s|안녕하(?:세[요여용]|십니까|심까)[\\s,.!?~^]*)${FAMILY}[가-힣]{2}(?=이고|이구|고요|구요|이라고|라고|입니다|이에요|예요|인데|이요)`, 'g'),
  new RegExp(`(?<![가-힣])${FAMILY}[가-힣]{2}(?=이?라고\\s*(?:합니다|해요|하는데|하고))`, 'g'),
  // 전화번호 바로 앞의 세 글자. 「두 송이요 010-」, 「오후쯤 010-」처럼 말끝이 붙었거나 세는 말 뒤에 온 것과 「서면역」 같은 자리 이름은 사람 이름이 아니다
  new RegExp(`(?<![가-힣]|(?:[한두세]|다섯|여섯|일곱|여덟|아홉|열|\\d|이번|다음|주)\\s)${FAMILY}[가-힣](?![시군역요에쯤는를까죠께])[가-힣](?=(?:이고요?|이구요?|입니다|이에요|이며|인데요?|이요)?[.!]?\\s?[,/:(]?\\s?(?:\\[전화\\]|01[016-9]|0[2-6]\\d?-))`, 'g'),
], NAME_AFTER = new RegExp(`(?<=\\[가림\\]\\s?[,/(]?\\s?)${FAMILY}[가-힣](?![요만로는도를면다까에])[가-힣](?=입니다|이에요|예요|이요|이고|이구|\\s*(?:$|[,.!)\\n]))`, 'g');
/* 「90 100 110 120 한 장씩」, 「12000 13000 14000 가운데」처럼 차례로 커지거나 작아지는 수와 「2027-01-16」도 번호가 아니다 */
const STEPS = /(?<![\d.,/-]|\d\s)[1-9]\d{1,4}([- ])[1-9]\d{1,4}(?:\1[1-9]\d{1,4}){1,7}(?!\s?\d|[.,/-]\d)/g, stepped = (all, gap, at, whole) => { const ns = all.split(gap).map(Number), way = Math.sign(ns[1] - ns[0]); return ns.every((n, i) => n % 10 === 0 && (!i || (n - ns[i - 1]) * way > 0)) && !BANK.test(whole.slice(Math.max(0, at - 24), at)) ? all.replaceAll(gap, KEEP[gap]) : all; };
const DATED = /(?<!\d)(20\d\d)-(\d{1,2})-(\d{1,2})(?![\d-])/g;
/* 「합판 1200 2400 18」처럼 띄어 말한 가로, 세로, 두께. 세 자리가 넘는 수가 모두 5로 떨어질 때만 크기로 본다 */
const SPACED = /(?<![\d.,/-]|\d\s)[1-9]\d{2,3} [1-9]\d{1,3} [1-9]\d{0,3}(?!\s?\d|[.,/-]\d)/g, spaced = (all, at, whole) => { const before = whole.slice(Math.max(0, at - 24), at); return all.split(' ').every(n => n.length < 3 || n % 5 === 0) && !BANK.test(before) && !REACH.test(before) ? all.replaceAll(' ', KEEP[' ']) : all; };
/* 「200-300-500장」, 「300-200-100mm」, 「100 200 300 장」은 계좌 번호가 아니라 수량과 크기다. 사이의 글자를 잠시 바꿔 지켜 둔다 */
const LISTING = /(?<![\d-]|\d\s)([1-9]\d{1,3})([- ])(\d{2,4})\2(\d{2,4})(?=\s?(?:장(?![미소갑화식비롱])|매(?![장일번주])|개(?![업월인])|부(?![가-힣])|벌|권|mm|cm|센[치티]|미터|사이즈|싸이즈|크기|규격|폭))/g, KEEP = { '-': '\ue000', ' ': '\ue001' };
const hidden = s => s.replace(/[\ue000\ue001]/g, ' ').replace(LISTING, (_, a, gap, b, c) => a + KEEP[gap] + b + KEEP[gap] + c).replace(STEPS, stepped).replace(SPACED, spaced).replace(DATED, `$1${KEEP['-']}$2${KEEP['-']}$3`).replace(new RegExp(RESIDENT, 'g'), HID).replace(BORN, HID).replace(MAIL, HID).replace(LINK, HID).replace(CURVED, PHONE).replace(DOTTED, PHONE).replace(SPELLED, PHONE).replace(STRUNG, strung).replace(SPLIT, split).replace(MOBILE, mobile).replace(PAIRED, paired).replace(HANDLE, HID);
const shown0 = s => maskSensitive(s).replaceAll(KEEP['-'], '-').replaceAll(KEEP[' '], ' ').replaceAll(PHONE, HID);
/* 가게가 상품 옆에 적어 둔 전화, 메일, 계좌, 링크도 보내기 전에 가린다. 이름과 주소는 상품의 말일 수 있어 그대로 둔다 */
const maskRow = s => { const [name, ...won] = s.split(/(?= = [^=]*$)/), veiled = shown0(hidden(name)); return veiled.split(HID).length > name.split(HID).length ? veiled + won.join('') : s; };
function maskSaid(raw) {
  const hide = name => (NOT_NAME.test(name) ? name : HID);
  let text = hidden(str(raw).replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, ' '));
  // 단지 이름 없이 「아파트 5층」이라고만 한 것은 주소가 아니다. 층에 붙는 돈을 AI가 알아보게 남긴다
  for (const [re, to] of ADDRESS) text = text.replace(re, (all, ...found) => (/^(?:아파트|빌라|오피스텔|빌딩)\s*\d{1,2}\s*층$/.test(all) ? all : to.replace('$1', () => found[0])));
  for (const re of NAMES) text = text.replace(re, hide);
  return shown0(text).replace(/(?<=\d\s?)m2(?![a-z\d])/gi, '㎡').replace(NAME_AFTER, hide).replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
}

/* ── 손님 글에 나온 수 ── 「두 개」, 「이백장」, 「6천 장」처럼 말로 적은 수를 먼저 숫자로 바꾼 글(「2 개」, 「200장」, 「6000 장」)에서 읽는다. AI가 고른 줄과 개수의 근거로만 쓴다 */
const TENS = { 열: 10, 스물: 20, 스무: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70, 여든: 80, 아흔: 90 }, BRIEF = { 한: 1, 두: 2, 세: 3, 석: 3, 네: 4, 넉: 4 }, ONES = { 하나: 1, 둘: 2, 셋: 3, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, ...BRIEF };
const ROUGH = { 한두: '1~2', 두세: '2~3', 두서너: '2~4', 서너: '3~4', 네다섯: '4~5', 네댓: '4~5', 대여섯: '5~6', 예닐곱: '6~7', 일고여덟: '7~8', 여덟아홉: '8~9', 엳아홉: '8~9', 열두어: '10~12', 여남은: '10~13', 열댓: '14~16' }, LOAN = { 원: 1, 투: 2, 쓰리: 3, 포: 4 }, SINO = ' 일이삼사오육칠팔구', BIG = { 만: 10000, 천: 1000, 백: 100 }, any = o => Object.keys(o).join('|');
const PIECE = '(?:개(?!월|업|봉)|장(?!소|면|식|미|갑)|매(?!장|일|번|주|달|년)|벌(?!써)|세트|박스|상자|판(?!매|넬|촉)|부(?=$|[\\s.,!?~)요만씩로를]|이[요고])|권|팩|묶음|병(?!원)|송이|다발|대(?!여|형|량|표|학|회|신|략|충|부분))';
const COUNTER = `(?:${PIECE}|명|분|인|사람|식구|가지|색|곳|군데|알|구|줄|시|번|쌍|쪽|페이지|글자|자루|자|마리|통|조|팀|층|호|폭|도|면|방향|컷|종|건|회|말|롤|미터|센치|센티|키로|킬로|평|꺼|커플|가족|단|칸|방|집|달|주(?![세시문실신십말소방스인변기])|박|봉지|봉(?=\\s|이[랑요에]|[은을도만이,.!?~]|$)|켤레|짝|잔|그릇|접시|캔(?!버스|들)|채(?![소널용식팅])|[다타]스|포대|마(?=\\s|이?요|만|씩|정도|[.,!?~]|$)|근(?=\\s|이?요|만|씩|정도|[.,!?~]|$)|되(?=요|만\\s|씩|로\\s))`;
/* 「20장 이상이면 개당 4,700원」, 「20장 이상 구매하시면 장당 4,700원에 드려요」, 「50장↑ 4,700원」, 「스무 장부터 4,700원」은 모두 「20장 이상 4,700원」과 같은 말이다. 「30장 넘으면」은 서른한 장부터다. 깎거나 더하는 말이 있으면 적은 그대로 둔다 */
const OVER = new RegExp(`(\\d[\\d,]*)\\s*(${EVEN})\\s*(?:(이상(?:\\s?부터)?[은는]?|부터[은는]?|↑)|초과|(?:을|를|이|가)?\\s*넘(?:으면|기면|게|을\\s?(?:때|경우)))\\s*(?:(?:이?시?면|일\\s?(?:때|경우)|인\\s?경우|시(?![가-힣]))\\s*)?(?:(?:구매|주문|구입|결제|제작|예약|의뢰)\\s*(?:하?시?면|시(?:에는|엔|는)?(?![가-힣])|할\\s?(?:때|경우))?\\s*)?(?:단가|가격)?\\s*[:：]?\\s*(?=(?:(?:1\\s*)?[장매벌개대잔병부권팩]\\s?당\\s*)?₩?\\s*\\d[\\d,.]*\\s*(?:만|천)?\\s*원)`, 'g');
const OVER_WORD = new RegExp(`(?<![가-힣])(?:(${any(TENS)})\\s?(${any(ONES)})?|(${any(ONES)}))\\s?(?=${EVEN}\\s*(?:이상|부터|↑|초과|넘))`, 'g');
const overCount = row => {
  const plain = row.replace(OVER_WORD, (_, ten, one, only) => (TENS[ten] || 0) + (ONES[one || only] || 0));
  if (/할인|추가|(?<![가-힣])더(?![가-힣])|빼|깎|적립|무료|서비스|증정|[+＋-]\s*\d/.test(plain)) return row;
  const read = plain.replace(OVER, (_, n, unit, from) => `${n}${unit} ${from ? '이상' : '초과'} `);
  return read === plain ? row : read.replace(/(?<=원)\s?에\s*(?:드려요|드립니다|드릴게요|해\s?드려요|해\s?드립니다|판매(?:해요|합니다)|가능(?:해요|합니다)?)(?=[\s.!]*$)/, '');
};
const NATIVE = new RegExp(`(?<![가-힣])(?:(${any(TENS)})\\s?(${any(ONES)})?|(${any(ONES)}))(?=\\s?${COUNTER}|이?[요서]|에서|이나|[은는을를이도에만씩로랑와과]|하고|[\\s.,!?~)]|$)`, 'g'), COUNTS_ON = new RegExp(`^\\s?${COUNTER}|^에서|^이나|^~`);
const HANJA = /(?:([일이삼사오육칠팔구])?천)?\s?(?:([일이삼사오육칠팔구])?백)?\s?(?:([일이삼사오육칠팔구])?십)?([일이삼사오육칠팔구])?(?=\s?(?:장|매|개|벌|명|부|권|세트|박스|상자|팩|병|송이|다발|마리|켤레|봉지|자루|그릇|접시|잔|줄|알|인분|인용|페이지|쪽|층|단(?=\s?케|짜리|으로|[\s,])|호(?!수)|분(?!들|께|이서|[을은]\s)))/g;
const hanja = (all, chun, baek, ten, one, at, text) => {
  const digit = (c, has) => (c ? SINO.indexOf(c) : has ? 1 : 0), before = text.slice(0, at), after = text.slice(at + all.length), big = /[천백십]/.test(all), glued = /^\S/.test(all) && /[가-힣]$/.test(before);
  // 「사장님」, 「구매」, 「이 매장」은 수가 아니다. 한 글자는 「삼호」, 「오인분」처럼 한자말로 세는 것만 읽는다. 「천장에 거는」, 「천장 조명」, 「동백 세트」, 「몇십 장」도 뺀다. 「사십분짜리」의 분은 십이 넘을 때만 시간이다
  if (/^\s*[이삼사오]$/.test(all) && /^\s?단(?:\s?케|짜리|으로|[\s,])/.test(after) && !glued) return `${SINO.indexOf(all.trim())}`;
  if ((/^\s?분/.test(after) && (!/십/.test(all) || glued)) || (/^\s*백$/.test(all) && /^팩/.test(after))) return all;
  // 「책갈피백장이요」처럼 붙여 쓴 「백장」은 읽고, 「동백」, 「흑백」, 「여백」은 두고 간다
  const stuck = glued && /^[천백십]/.test(all) && !(/^백/.test(all) && !/[동여고명공흑담독결자순창]$/.test(before) && /^(?:장|매|부|개)(?:이?[요랑고]|정도|씩|만|으로|짜리|[\s.,!?~]|$)/.test(after));
  if (!all.trim() || (big ? /[수몇]$/.test(before) || stuck || (/^\s*천$/.test(all) && !/^(?:매(?!장)|권|개(?!벽)|벌(?!\s?받)|부(?=[\s.,!?~]|짜리|이?요|씩|만|정도))|^장\s*(?:짜리|이?요|이에|이고|이구|이면|정도|쯤|씩|만|으로|하면|주문|인쇄|제작|뽑|부탁|맞[추춰출]|[.,!?~]|\d(?!\s?(?:way|웨이|구|대|형|방향|도어))|$)/i.test(after)) : glued || !/^(?:인분|인용|페이지|층|호)/.test(after))) return all;
  return /^\s*/.exec(all)[0] + (digit(chun, /천/.test(all)) * 1000 + digit(baek, /백/.test(all)) * 100 + digit(ten, /십/.test(all)) * 10 + digit(one));
};
const DAYS = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6 };
/* 「만 이천 자」, 「오천 자」, 「이만 장」처럼 말로만 적은 글자 수와 만이 넘는 수. 「천 자르기」, 「만 장소」는 수가 아니다 */
const WORDY = /(?<![가-힣\d.])(?=[일이삼사오육칠팔구만천백])(?:([일이삼사오육칠팔구])?만\s?)?(?:([일이삼사오육칠팔구])?천\s?)?(?:([일이삼사오육칠팔구])?백\s?)?(?=(글자|자(?=[\s.,!?~)]|[를은는가도로]|이?[요에네내구고]|입|인|정도|쯤|짜리|기준|$))|(?:장(?!소|면|식|미|갑|사)|매(?!장|일|번|주|달|년)|부(?=$|[\s.,!?~)요만씩로를]|이[요고])|개(?!월|업|봉|벽)|권))/g;
const wordy = (all, man, chun, baek, letter) => { const n = (c, unit) => (all.includes(unit) ? (c ? SINO.indexOf(c) : 1) * BIG[unit] : 0); return all.includes('만') || (letter && /[천백]/.test(all)) ? `${n(man, '만') + n(chun, '천') + n(baek, '백')} ` : all; };
const LIKE_COUNT = /^(?:세면(?:대|기|도구|용|수|볼|실|장|거울|타월|백)|두부(?:조림|전|구이|김치|찌개|스테이크|강정|부침|두루|면|과자|쿠키)|한방(?:차|삼|오리|약|샴|팩|비누)|한자(?!리|당|씩|마다|에|\s?\d)|열매)/;
const digits = said => str(said).replace(/(\d),(?=\d{3})/g, '$1')
  // 「이틀 빌릴게요」의 이틀은 날짜가 아니라 기간이다
  .replace(new RegExp(`(?<![가-힣])(${any(DAYS)})(?!\\s*(?:뒤|후|전|안|만에|걸|이내|남|종일))`, 'g'), (_, w) => `${DAYS[w]}일간`)
  // 「이주일」은 2주일이고, 「일주일에 세 번」의 일주일은 기간이 아니다
  .replace(/(?<![가-힣])([일이삼])주일(?!에)/g, (_, w) => `${'일이삼'.indexOf(w) + 1}주일`)
  .replace(/(?<![가-힣])(?:하룻밤|하루(?=\s?만?\s?(?:묵|자고|잘|숙박)))/g, '1박')
  // 「두 밤 자고」는 2박이다
  .replace(/(?<![가-힣])(한|두|세|네|다섯|여섯|일곱|\d+)\s?밤(?=\s?(?:자[고는면]|잘|재[우운울]|묵|맡|동안|지내|보내))/g, (_, w) => `${ONES[w] || w}박`)
  // 「세 분」은 사람이고 「30분」은 시간이다
  .replace(new RegExp(`(?<![가-힣])((?:${any(TENS)})?\\s?(?:${any(ONES)})|${any(TENS)})\\s?분(?![가-힣]{0,2}\\s*(?:전|후|뒤))`, 'g'), '$1 명')
  // 「비누열두개얼마예요」, 「잔치떡마흔개될까요」처럼 붙여 쓴 수. 「진열장」의 열은 수가 아니다. 「냥이둘」, 「이렇게넷이고」는 앞말이 뚜렷할 때만 읽는다
  .replace(new RegExp(`(?<=[가-힣])(?<!진)(?=(?:${any(TENS)})?(?:${any(ONES)}|${any(TENS)})(?:개(?!월)|장|벌|매|박스|세트|상자|다발|송이|병|권|캔|잔|팩|묶음|마리|켤레|명)(?:[요만씩로랑은는을를에]|이[요랑고구에]|하고|다(?![가-힣])|가능|얼마|뽑|주문|부탁|정도|필요|예약|할(?![인머아])|해(?!서)|[\\s.,!?~]|$))`, 'g'), ' ')
  .replace(new RegExp(`(?<=냥이|야옹이|멍멍이|댕댕이|강아지|고양이|아이|아기|식구|가족|이렇게|저희|우리|친구|커플|모두)(?=(?:둘|셋|넷|다섯|여섯)(?:[\\s,.!?~]|이?[요고서]|이에|이랑|이구|$))`, 'g'), ' ')
  .replace(/에이\s?포(?![가-힣]*(?:트|스))/g, 'A4')
  // 「빵 5ea」, 「빵 x 5」는 다섯 개고, 「30여 개」는 서른 개가 조금 넘는다는 말이다
  .replace(/(\d+)\s?(?:ea|pcs?)(?![a-z])/gi, '$1개').replace(/(?<=[가-힣)]\s?)[x×*]\s?(\d{1,4})(?!\s?(?:\d|[.x×*]|cm|mm|m|센|미터))/gi, ' $1개').replace(new RegExp(`(\\d+)\\s?여\\s?(?=${COUNTER})`, 'g'), (_, n) => `${n}~${Number(n) + 9} `)
  .replace(/(?<![가-힣])(원|투|쓰리|포)\s?(?=웨이|도어|버너|인원)/g, (_, w) => LOAN[w])
  // 「A3만 열 장」의 3만은 삼만이 아니다
  .replace(/(?<![A-Za-z\d.])(\d+(?:\.\d+)?)\s*([만천백])(?:\s*(\d)\s*([천백]))?/g, (_, n, unit, more, small) => Math.round(Number(n) * BIG[unit] + (more ? Number(more) * BIG[small] : 0)))
  .replace(WORDY, wordy).replace(HANJA, hanja).replace(new RegExp(`(?<![가-힣])(${any(ROUGH)})(?=\\s?${COUNTER})`, 'g'), (_, w) => ROUGH[w])
  // 「네, 맞아요」의 네와 「문 열 때」의 열은 세는 말 앞이 아니라 수로 보지 않는다. 「한쪽만 칠해」의 한쪽도 쪽수가 아니다
  .replace(NATIVE, (all, ten, one, only, at, text) => { const after = text.slice(at + all.length), last = one || only || '', n = (TENS[ten] || 0) + (ONES[last] || 0);
    // 「저희 다 스물넷이고」, 「올해 여든셋이신데」처럼 세는 말 없이 스물이 넘는 수는 나이다
    // 「세면대」, 「두부조림」, 「한방차」의 첫 글자도 수가 아니다
    if (LIKE_COUNT.test(all + after.slice(0, 4))) return all;
    return ((last in BRIEF || all === '열' || n >= 20) && !COUNTS_ON.test(after)) || (all === '한' && /^\s?쪽/.test(after)) ? all : n; })
  // 「두 다스」는 스물넷이다
  .replace(/(\d+)\s?[다타]스/g, (_, n) => `${n * 12}자루`);
/* 날짜, 시각, 전화번호, 층은 개수의 근거가 아니다. 「3일 대여」는 남긴다 */
const WHEN = /20\d\d\s*[-.년]|\d{1,2}\s*월(?:\s*\d{1,2}(?:\s*일)?(?!\d|\s*(?:개|장|매|벌|명)))?|(?<!\d\s?박\s?|\d)\d{1,2}\s*일(?!\s*(?:동안|간|대여|치|권|짜리|빌[리려릴]|렌탈|렌트|대관))|\d{1,2}\s*시(?!간)(?:\s*\d{1,2}\s*분|\s*반)?|(?<!\d)\d{1,2}\s*\/\s*\d{1,2}(?!\d)|\d{2,4}-\d{3,4}-\d{4}|\d+\s*층/g;
/* 시간으로 붙는 돈의 한 번이 몇 분인지. 「30분당」은 30, 「1시간마다」와 「시간당」은 60이다. minutesIn은 글에 적힌 시간들을 분으로 읽는다 */
const PER_TIME = [/(?:(\d+(?:\.\d+)?)\s*(분)|(\d+(?:\.\d+)?)?\s*(시간))\s*(?:마다|당|씩)/, /(?:(\d+(?:\.\d+)?)\s*(분)|(\d+(?:\.\d+)?)\s*(시간))\s*(?:[을를이가]\s*)?(?:추가|연장|초과|늘|더(?![가-힣]))/];
const lap = words => { const m = PER_TIME[0].exec(words) || PER_TIME[1].exec(words); return m ? Number(m[1] || m[3] || 1) * (m[4] ? 60 : 1) : /(?:^|[\s(,/])시간\s?(?:추가|연장|초과)/.test(words) ? 60 : 0; };
/* 「10:00~14:00」은 「10시~14시」고, 「2-5시」는 「2시-5시」다 */
const COLON = /(?<![\d:.])([01]?\d|2[0-4])\s?:\s?([0-5]\d)(?![\d:])/g, hoursOf = s => s.replace(COLON, (_, h, m) => `${Number(h)}시${Number(m) ? ` ${Number(m)}분` : ''}`).replace(/(?<![\d:.~–-])(\d{1,2})\s?([~–-])\s?(?=(?:(?:오전|아침|새벽|낮|점심|오후|저녁|밤)\s?)?\d{1,2}\s?시(?![간스안루트계작]))/g, '$1시$2');
const AWAY = '(?!\\s*(?:쯤|정도)?\\s*(?:뒤|후|안|내|전|걸))', TIMES = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*시간(?:\\s*(반)|\\s*(\\d+)\\s*분)?${AWAY}|(\\d+)\\s*분(?!홍|위|리|할|당|마다|씩)${AWAY}`, 'g');
const minutesIn = s => [...s.matchAll(TIMES)].map(m => ({ at: m.index, end: m.index + m[0].length, n: m[1] ? Number(m[1]) * 60 + (m[2] ? 30 : Number(m[3] || 0)) : Number(m[4]) }));
/* 「밤 9시~새벽 2시」, 「낮 1시에 들어가 5시에 나와요」처럼 시각 둘로 말한 시간의 길이(분). 시각을 꼭 둘만 말했을 때 본다 */
const CLOCK = /(?:(오전|아침|새벽|낮|점심|오후|저녁|밤)\s?)?(?<!\d)(\d{1,2})\s?시(?![간스안루트계작])\s?(?:(반)|(\d{1,2})\s?분)?/g;
function clocked(text) {
  const all = [...text.matchAll(CLOCK)], [a, b] = all, gap = b ? text.slice(a.index + a[0].length, b.index) : '';
  // 「2시에서 5시 사이에 갈게요」는 쓰는 시간이 아니라 들르는 때다
  if (all.length !== 2 || gap.length > 14 || !/[~–-]|부터|에서|들어|시작/.test(gap) || /^\s?사이/.test(text.slice(b.index + b[0].length))) return [];
  const [from, to] = all.map(([, part, h, half, m]) => { const n = Number(h), noon = /오후|저녁|밤|낮|점심/.test(part || '') && n < 12 && !(part === '밤' && n < 5) && !(/낮|점심/.test(part) && n > 9); return { at: ((n === 12 && /오전|새벽|밤/.test(part || '') ? 0 : n) + (noon ? 12 : 0)) * 60 + (half ? 30 : Number(m || 0)), sure: !!part || n > 12 }; });
  const day = from.sure && to.sure ? 1440 : 720, n = (to.at - from.at + 1440) % day;
  return n ? [n] : [];
}
/* 물건의 크기를 말하는 수. 「24쪽짜리」, 「여섯 구」, 「15키로」, 「세 시간」. 앞 둘(쪽과 구)은 표의 수와 꼭 같아야 하고, 나머지는 「20kg까지」처럼 폭으로 적힐 수 있어 표에 그 말이 있는지만 본다 */
const MEASURES = [['쪽|페이지|p(?![a-z])'], ['구(?![가-힣])|폭'], ['(?:kg|키로|킬로)(?!\\s*(?:[을를이가나]|정도|쯤)?\\s*(?:뺐|빠|찌|쪘|늘|감량))', /kg|키로|킬로/i], ['평(?!일)', /평(?!일)|㎡/], ['시간(?!\\s*(?:쯤|정도)?\\s*(?:뒤|후|안|내|전|걸))', /시간|\d\s*분/], ['센치|센티|cm|mm|인치|미터|m(?![a-z])', /센치|센티|cm|mm|인치|미터|\dm|헤베|㎡|\d\s*[x×*]\s*\d/i]];
/* 산 개수의 근거. 세어 말한 수(「두 개」, 「30명」, 「화분 2」)와, 단위가 같은 것끼리 더한 수, 단위가 다른 것끼리 곱한 수(「세 개씩 두 곳」)만 믿는다.
   「가로 9미터」, 「A4」, 「30수」, 「9평」, 「두 시간」은 물건을 센 수가 아니다. 「평당」, 「시간당」처럼 그 단위로 파는 줄에서만 근거가 되고, 넓이로 파는 줄은 가로와 세로를 곱한 수만 본다 */
const SPANS = [['평', '평'], ['시간', '시간'], ['분(?!홍|위|리|할)', '\\d\\s*분'], ['쪽|페이지|p(?![a-z])', '쪽|페이지|p'], ['kg|키로|킬로|g(?![a-z])|그램', 'kg|키로|킬로|그램|g'], ['센치|센티|cm|mm|m(?![a-z])|미터|인치', 'cm|mm|센치|센티|m|미터'], ['박(?!스)', '박'], ['일(?!반|단)|월(?!요)|주(?!년|세요|시|문|면)', '일|월|주'], ['도(?![가-힣])', '도'], ['헤베|㎡|제곱', '헤베|㎡']];
/* 「종류가 두 개던데」, 「둘 다」, 「5에서 7명」, 「포웨이」의 수도 산 개수가 아니다 */
const NOT_COUNT = new RegExp(`^\\s?(?:${SPANS.map(u => u[0]).join('|')}|층|(?:개|가지|종류)\\s?(?:던데|더라|중에)|다(?![가-힣]|\\s?해서)|다(?=요|로\\s|도\\s|[할해하])|에서\\s?\\d|에\\s?\\d|웨이|도어|버너|way|호(?!텔|실)|구(?![가-힣])|폭|수(?!건|량)|ml|리터|[x×*%.:/-]|프로|퍼센|원(?!형|목|룸|단|피)|시(?!스|안|루|트|계|작)|살|세(?!트)|학년|반|동|번지|년|주년|짜리)`, 'i');
const SIZED_BY = /(?:가로|세로|높이|폭|너비|길이|지름|사이즈|크기|두께|(?<![A-Za-z\d]|\d\s)[A-Za-z]|[x×*]|\d\s*[.:/-])\s*$/, TOGETHER = '(?:총|모두|합쳐서?|합해서?|전부|다\\s?해서|통틀어|이렇게)', UNIT_AFTER = new RegExp(`^\\s?(인분(?![용형])|명분|${COUNTER}|이(?=서|\\s))`), PERSON = /^(?:명|분|인|사람|이)$/;
/* 사람 수는 「1인당」으로 파는 줄이거나 「두 명 것」, 「각각」, 「하나씩」이라고 말했을 때만 물건의 수가 된다 */
const EACH_OF = /각각|각자|씩|(?:명|분|사람)\s?(?:꺼|것|거|치|몫|분(?![가-힣]))/, BY_HEAD = /인당|명당|1\s?인|인분|사람/, BY_AREA = /㎡|헤베|평방|1\s*m\s*[x×*]\s*1\s*m(?!\s*(?:이하|미만|이내|까지))/i;
const DISHES = '포대|잔(?!디|여|금)|그릇|접시|켤레|봉지|봉(?![가-힣])|캔(?!버스|들)|마리|자루|채(?![소널용식팅])';
const SOLD_BY = new RegExp(`^(?:${PIECE}|${DISHES})$`), PER_HEAD = /인당|명당|(?<!\d|[~-]\s?)1\s?(?:인(?!용)|명)/;
/* 수업과 체험, 입장권은 사람마다 산다. 「2인 수업」, 「가족 체험」처럼 몇 사람 값인지 적힌 것은 아니다 */
const LESSON = /수업|클래스|체험|레슨|강습|강좌|입장|관람|class|lesson/i, lesson = t => LESSON.test(t) && !/(?<!\d)(?:[2-9]|\d\d)\s?(?:인|명)|단체|가족|커플|팀/.test(t);
/* 머리, 손톱, 화장, 증명사진과 「성인」 줄도 한 사람 값이다. 「여권사진 세 명이요」면 셋이고, 「여권사진 6장」의 장은 사람이 아니다 */
const EACH_BODY = /(?:증명|여권|반명함|프로필|비자|이력서|취업|면허증?)\s?(?:용\s?)?사진|커트|컷트|(?:남[성자]|여[성자]|학생|아동|어린이|앞머리|디자인)\s?컷|펌(?![프핑])|파마|염색|매직(?![가-힣])|네일(?!\s?(?:재료|스티커|팁))|패디|왁싱|마사지|메이크업|퍼스널\s?컬러|두피|속눈썹|원데이|자유\s?(?:수영|이용)|이용권|일일권|한복|교복|기모노|유카타|(?:성인|어른|대인|소인|아동|어린이|유아|청소년|학생|경로)\s*$/, headly = t => EACH_BODY.test(t) && !/(?<!\d)(?:[2-9]|\d\d)\s?(?:인|명)|단체|가족|커플|부부|팀|출장/.test(t), perHead = t => lesson(t) || headly(t);
function mix(list) {
  const out = new Set(list.map(x => x.n)), all = new Map();
  list.forEach((a, i) => list.slice(i + 1).forEach(b => { const same = a.unit === b.unit; if (same || !a.unit || !b.unit) out.add(a.n + b.n); if (!same || !a.unit) out.add(a.n * b.n); }));
  for (const x of list) all.set(x.unit, (all.get(x.unit) || 0) + x.n);
  return new Set([...out, ...all.values()]);
}
/* 재어서 파는 줄 한 번에 든 만큼. 「100g당」에 600g은 여섯이고 「1m당」에 150cm는 하나 반이다 */
const GAUGE = /(\d[\d,]*(?:\.\d+)?)?\s*(평(?!일)|헤베|㎡|kg|키로|킬로|그램|g|cm|mm|센치|센티|미터|m)\s*(?:당|마다)(?![가-힣]*일)/i, HEFT = { 마: 1, 말: 1, 근: 1, 되: 1, kg: 1000, 키로: 1000, 킬로: 1000, 그램: 1, g: 1, m: 1000, 미터: 1000, cm: 10, 센치: 10, 센티: 10, mm: 1, 인치: 25.4, 평: 1, 헤베: 1, '㎡': 1, 제곱: 1 };
const LIKE_GAUGE = [/^\s?(마)(?![가-힣])|^\s?(마)(?=이?요|만|정도|로|씩)/, /^\s?(말)(?![가-힣])|^\s?(말)(?=이?요|만|정도|로|씩)/, /^\s?(근)(?![가-힣])|^\s?(근)(?=이?요|만|정도|으로|씩)/, /^\s?(되)(?![가-힣])|^\s?(되)(?=요|만|정도|로|씩)/, /^\s?(평)(?!일|상|소|균)/, /^\s?(헤베|㎡|제곱)/, /^\s?(kg|키로|킬로|그램|g(?![a-z])|근(?=\s|이?요|만|씩|정도|[.,!?~]|$))/i, /^\s?(cm|mm|센치|센티|미터|인치|m(?![a-z²]))/i];
/* 「고기 100g 9,000원」, 「김치 1kg」, 「시트지 1㎡」, 「원단 1마당」, 「떡 한 말」처럼 그만큼의 값을 적은 줄. 손님이 같은 단위로 다르게 말했으면 그 몇 배가 개수여야 한다. 「5kg 이하」는 크기의 폭이라 아니다 */
const SOLD_AS = /(?<![\d.,~–-]|[x×*]\s?)(\d[\d,]*(?:\.\d+)?)\s*(평(?![일형대상])|헤베|㎡|kg|키로|킬로|그램|g(?![a-z])|근(?![가-힣])|되(?![가-힣])|말(?![가-힣])|마(?=당|$|[\s)(,.])|(?<=(?<!\d)1\s?)(?:m(?![a-z²2])|미터))(?!\s*(?:이상|이하|미만|이내|까지|초과|부터|[~–x×*-]\s*\d))/i;
function evidence(text, floors) {
  const at = [...text.replace(WHEN, w => ' '.repeat(w.length)).matchAll(/\d+(?:\.\d+)?/g)].map(m => {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length), unit = (UNIT_AFTER.exec(after)?.[1] || '').replace('매', '장');
    return { n: Number(m[0]), at: m.index, before, after, unit };
  }).filter(x => x.n).slice(0, 40);
  // 「미니 사이즈 3개」의 셋과 「M 10장, L 5」의 열과 다섯은 크기가 아니라 산 개수다
  // 「주 2회로 다니고 싶어요」의 2는 다니는 횟수지 산 개수가 아니다
  const often = x => /^(?:회|번)$/.test(x.unit) && /(?:매?주|일주일에|[한1]\s?달에|매달|월)\s*$/.test(x.before);
  const things = at.filter(x => !NOT_COUNT.test(x.after) && !/^\s?[~–-]\s?\d+(?:\.\d+)?\s?(?:kg|키로|킬로|g(?![a-z])|cm|센치|센티|mm|m(?![a-z])|미터|km|평|인치|살|세(?!트)|개월|시간|박(?!스)|주(?![가-힣])|년|ml|리터)/i.test(x.after) && !often(x) && (!SIZED_BY.test(x.before) || (/(?:사이즈|크기)\s*$/.test(x.before) && SOLD_BY.test(x.unit)) || (/(?<![A-Za-z])[SML]\s+$/i.test(x.before) && (!x.unit || SOLD_BY.test(x.unit))))), sides = at.filter(x => /^\s?(?:m(?![a-z])|미터|cm|센치|센티)|^\s*[x×*]\s*\d/i.test(x.after) || /(?:가로|세로|[x×*])\s*$/.test(x.before)).map(x => x.n);
  const area = new Set([...sides.flatMap((a, i) => sides.slice(i + 1).flatMap(b => [a * b, a * b / 10000])), ...[...text.matchAll(/가로\s?세로\s*(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]) ** 2)]);
  // 「이름표 300장 = 13,000원」 두 개는 600장을 말했거나, 장이 아닌 것(「두 명 것」)을 둘 센 것이다. lots는 그 줄 한 개에 든 수다
  const bought = (n, words, lots = []) => {
    // 「가로 3미터 세로 2미터 두 장」은 열두 헤베다
    if (BY_AREA.test(words) && area.size) { const sheets = things.filter(x => x.n > 1 && /^(?:장|개|판|세트)$/.test(x.unit)); return sheets.length ? sheets.some(x => area.has(n / x.n)) : area.has(n); }
    if (/층\s*(?:당|마다|씩)/.test(words)) return floors.has(n);
    // 「흑백 출력 단면 30원」에 60페이지짜리 열 권이면 육백 번이다. 양면은 한 장이 두 쪽이라 이렇게 정하지 않는다
    if (/단면/.test(words) && !/양면/.test(outside(words)) && /출력|인쇄|복사|프린트/.test(words) && at.some(p => /^\s?(?:쪽|페이지|장(?!소|식)|p(?![a-z]))/i.test(p.after) && things.some(x => /^(?:권|부|세트)$/.test(x.unit) && x.n * p.n === n))) return true;
    const counted = things.filter(x => !PERSON.test(x.unit) || BY_HEAD.test(words) || perHead(words) || EACH_OF.test(text)), units = SPANS.filter(u => new RegExp(`(?:${u[1]})\\s*(?:당|마다|씩)${/^쪽/.test(u[1]) ? '|(?<![\\d~–-]\\s?)1\\s?(?:쪽|페이지)' : ''}`, 'i').test(words)).map(u => new RegExp(`^\\s?(?:${u[0]})`, 'i'));
    const own = at.filter(x => units.some(u => u.test(x.after))).map(x => x.n);
    if (own.length) return own.includes(n) || own.reduce((a, b) => a + b, 0) === n || own.some(k => counted.some(x => k * x.n === n));
    const told = mix(counted);
    // 줄에 적힌 단위 그대로(「양말 5켤레 10,000원」의 다섯 켤레)는 한 묶음에 든 수지 묶음의 수가 아니다
    const packed = lots.length ? new Set(['장', '부', '개', ...[...digits(words).matchAll(LOTS)].filter(m => number(m[1]) > 1).map(m => m[2].replace('매', '장'))]) : null;
    return packed ? lots.some(k => told.has(n * k)) || counted.some(x => x.n === n && !packed.has(x.unit)) : told.has(n);
  };
  // 「평당」, 「kg당」 줄에서 손님이 그 단위로 말한 만큼이 몇 번인지
  const gauged = (words, by = GAUGE) => { const m = by.exec(words), unit = m?.[2].toLowerCase(), like = m && LIKE_GAUGE.find(re => re.test(unit)); return like ? at.flatMap(x => { const got = like.exec(x.after), u = (got?.[1] || got?.[2])?.toLowerCase(); return u ? Math.round(x.n * HEFT[u] / (number(m[1] || '1') * HEFT[unit]) * 1000) / 1000 : []; }) : null; };
  const areas = [...area, ...at.filter(x => /^\s?(?:헤베|㎡|제곱|평방)/.test(x.after)).map(x => x.n)];
  return { bought, gauged, areas, things, area: n => area.has(n) || at.some(x => x.n === n && /^\s?(?:헤베|㎡|제곱|평방)/.test(x.after)) };
}
/* 손님이 물린 수는 지우고 읽는다. 「쉰 개 할까 하다가 서른 개로」, 「세 잔 말고 다섯 잔」, 「10명 예약하려다가 8명」의 앞 수다. 「쉰 장이냐 백 장이냐 하다가 백 장으로 정했어요」는 정한 수만 남긴다 */
const BACKED = new RegExp(`(\\d+)(?=\\s?${COUNTER}[가-힣]{0,3}\\s*(?:(?:정도|쯤)\\s*)?(?:(?:[가-힣]{1,4}\\s?)?(?:[가-힣]{0,3}까\\s?(?:하다|했|고민하다|생각했|싶었)|[가-힣]{0,3}려다|[가-힣]{0,3}려(?:고|구)?\\s?했|할라(?:고|구)?\\s?(?:했|다가))|생각(?:했|하고\\s?있었)(?:는데|다가|지만)|하다가|(?:[가-힣]{1,4}\\s?(?:거|건|게|것)[은는이도]?\\s?)?(?:말고(?!도)|아니고|아니라)|에서\\s*\\d+\\s?${COUNTER}[가-힣]{0,2}으?로\\s*(?:늘|줄|바꾸|바꿔|변경)))`, 'g');
const SETTLED = new RegExp(`(\\d+)\\s?${COUNTER}[가-힣]?으?로\\s*(?:정|결정|하기로|할게|갈게|부탁|주문|해\\s?주)`), WAVER = new RegExp(`(\\d+)(?=\\s?${COUNTER}이?냐)`, 'g'), TORN = new RegExp(`(\\d+)\\s?${COUNTER}\\S{0,3}\\s*할까요?\\s*(?:아니면\\s*)?(\\d+)\\s?${COUNTER}\\S{0,3}\\s*할까`);
const SWAP = new RegExp(`(\\d+)\\s?(${COUNTER})[가-힣]{0,2}\\s*말고\\s*(?:그냥\\s*)?\\d+\\s?${COUNTER}`);
function kept(text, table) {
  const blank = n => ' '.repeat(n.length), fixed = SETTLED.exec(text)?.[1], swap = SWAP.exec(text);
  // 「두 개 얼마예요 … 두 개 말고 세 개요」는 앞에서 말한 두 개도 물린 것이다
  const first = swap ? erase(text, earlier(text, swap.index, table).filter(m => m[1] === swap[1] && sameUnit(m[2]) === sameUnit(swap[2]))) : text;
  return changed(first.replace(BACKED, blank).replace(WAVER, n => (fixed && n !== fixed ? blank(n) : n)), table);
}
const sameUnit = u => (u === '매' ? '장' : u), erase = (text, found) => found.reduceRight((t, m) => t.slice(0, m.index) + ' '.repeat(m[1].length) + t.slice(m.index + m[1].length), text);
/* at에서 말한 물건을 그 앞에서 센 수들. 수 앞에서 가장 가까운 이름이 서로 다른 물건의 것이면 뺀다 */
function earlier(text, at, table) {
  const low = text.toLowerCase(), names = table ? [...new Set(table.lines.flatMap(x => nameWords(x.text)))].map(w => [w, table.lines.filter(x => nameWords(x.text).includes(w)).map(x => x.n)]) : [];
  const owner = spot => { let end = -1, of = null; for (const [w, ns] of names) { const i = low.lastIndexOf(w, spot - w.length); if (i >= 0 && spot - i - w.length <= 30 && i + w.length > end) { end = i + w.length; of = ns; } } return of; };
  const mine = owner(at);
  return [...text.slice(0, at).matchAll(new RegExp(`(\\d+)\\s?(${COUNTER})(?!\\s?(?:씩\\s?)?(?:짜리|든|들어|담))`, 'g'))].filter(m => { const of = owner(m.index); return !mine || !of || of.some(n => mine.includes(n)); });
}
/* 「네 대 청소하려구요 … 아 잠깐만요 … 3개만 해 주세요」, 「스무 개요 … 25개로 바꿀게요」. 고쳐 말한 수가 있으면 그 앞에서 같은 것을 센 수는 물린 것이다.
   앞의 수가 여럿이라 어느 것을 고쳤는지 모르거나(「네 명 … 한 명이 빠져서 세 명」처럼 셈이 맞는 것은 안다) 다른 물건의 수면 그대로 두어 사장님께 넘어가게 한다 */
const FIXED = new RegExp(`(\\d+)\\s?(${COUNTER})(?:으?로\\s*(?:다시\\s*)?(바꿀|바꾸|바꿔|변경|수정|늘[리려릴]|줄[이여일])|(?:으?로|만)\\s*(?:(?:각자|따로|같이|다시|그냥|일단|우선)\\s*)?(?:[가-힣\\d]{1,8}?으?로\\s*)?(?:할|하려|해|추가|주문|부탁|주세|갈|예약|정|결정))`, 'g');
const TURN = /아\s?(?:잠깐|잠시|아니)|잠(?:깐|시)만|아니다|생각해\s?(?:보|봤)|생각하니|다시\s(?:생각|세|얘기|이야기|확인|보니)|려(?:고|구)?\s?했|할라\s?했|빠진대|못\s?(?:온|간)|더\s?온/;
function changed(text, table) {
  const last = [...text.matchAll(FIXED)].filter(m => m[3] || TURN.test(text.slice(0, m.index))).at(-1);
  if (!last) return text;
  const now = Number(last[1]), piece = u => new RegExp(`^${PIECE}$`).test(u), before = earlier(text, last.index, table), close = before.filter(m => sameUnit(m[2]) === sameUnit(last[2]));
  const old = close.length ? close : piece(last[2]) ? before.filter(m => piece(m[2])) : [], ns = [...new Set(old.map(m => Number(m[1])))].filter(n => n !== now);
  return ns.length === 1 || (ns.length === 2 && (Math.abs(ns[0] - ns[1]) === now || ns[0] + ns[1] === now)) ? erase(text, old.filter(m => ns.includes(Number(m[1])))) : text;
}
/* 「여러 개」, 「몇십 장」, 「몇 개 주세요」. 「몇 개부터 돼요?」, 「몇 개 들었어요?」는 가게에 묻는 말이다 */
const SOME = new RegExp(`(?:몇십|몇백|수십|수백)\\s?${PIECE}|(?<![가-힣])(?:몇|여러)\\s?${PIECE}(?:만|정도|쯤)?\\s?(?=주세|주시|살게|사려|사고|할게|하려|부탁|필요해)`, 'g');
/* 「20대부터 50대까지 있어요」는 나이다 */
const AGES = /(?<!\d)[1-9]0대(?=\s?(?:부터|까지|초반|중반|후반|여성|남성|여자|남자|분들|부모|엄마|아빠|어머니|아버지|[~-]\s?[1-9]0대))|(?<=[1-9]0대\s?[~-]\s?)[1-9]0대/g;
/* 「세면수전」을 파는 가게의 「세면수전 하나요」를 「3면수전」으로 읽지 않는다. 값표에 적힌 이름은 통째로 가려 두고 수를 읽는다 */
function digitsApart(text, table) {
  const names = [...new Set((table?.rows || []).flatMap(nameWords))].filter(w => w.length > 2 && !/^[일이삼]주일$/.test(w) && text.includes(w) && digits(`${w} `) !== `${w} `).sort((a, b) => b.length - a.length), veil = i => `꿻${String.fromCharCode(0xac00 + i)}꿻`;
  return names.reduce((t, w, i) => t.replaceAll(veil(i), w), digits(names.reduce((t, w, i) => t.replaceAll(w, veil(i)), text)));
}
function numbersIn(said, table) {
  const far = table && table.rows.some(t => /\d\s?km|\d\s?[킬키]로미터/i.test(t)) && !table.rows.some(t => /\d\s?(?:kg|[킬키]로(?!미터))/i.test(t));
  const text = kept(digitsApart(hoursOf(str(said).replace(AGES, ' ').replace(/(?<=[\d십백천]\s?)그람/g, '그램')), table), table).replace(/(\d\s?)[킬키]로(?!그램)(?:미터)?/g, (all, n) => (far ? `${n}km` : all)).replace(/(?<![\d.:])[1-9]\s?:\s?1(?![\d:])|(?<![\d.])[1-9]대1(?![\d만천원시분일월개])/g, w => ' '.repeat(w.length)), torn = TORN.exec(text), minutes = minutesIn(text.replace(WHEN, w => ' '.repeat(w.length))), nums = s => [...s.matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])), counted = unit => [...text.matchAll(new RegExp(`(\\d+)\\s?${unit}(?!\\s*(?:들|짜리|입|던데|더라|중에))`, 'g'))].map(m => Number(m[1]));
  const found = [...nums(text.replace(WHEN, ' ')), ...(/커플|부부|둘이|쌍으로/.test(str(said)) ? [2] : [])].filter(Boolean).slice(0, 60), all = [...new Set(found)], out = new Set(all), floors = new Set();
  // 「한 시간」은 60분, 「두 시간 반」과 「2시간 30분」은 150분이다
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*시간(?:\s*(반)|\s*(\d+)\s*분)?/g)) out.add(Number(m[1]) * 60 + (m[2] ? 30 : Number(m[3] || 0)));
  // 「걸어서 세 층」, 「3개 층」은 층의 수다. 「3층」은 사는 층이라 수의 근거로 보지 않는다
  for (const m of str(said).matchAll(new RegExp(`(?<![가-힣])(?:(${any(ONES)})\\s?(?:개\\s?)?|(\\d+)\\s?개\\s?)층(?!짜리)`, 'g'))) { floors.add(ONES[m[1]] || Number(m[2])); out.add(ONES[m[1]] || Number(m[2])); }
  // 세어 말한 개수(「두 개」, 「200장」). 「300장짜리」, 「12개입」은 물건의 크기라 세지 않는다. 「두세 개」, 「10~15장」은 개수가 정해지지 않은 것이다
  const wants = counted(`(?:${PIECE}|${DISHES})`).filter(n => n > 1), rough = [...(text.match(SOME) || []).map(w => w.replace(/\s/g, '')),...text.matchAll(new RegExp(`(\\d+)\\s*[~-]\\s*(\\d+)\\s?${PIECE}`, 'g')), ...[...text.matchAll(new RegExp(`(\\d+)\\s?(?:${PIECE})?\\s?(?:에서|이?나|또는|혹은|아니면|내지)\\s?(\\d+)\\s?${PIECE}`, 'g'))].filter(m => m[1] !== m[2]), ...(torn && torn[1] !== torn[2] ? [torn] : [])].map(m => `${m[1]}~${m[2]}`), ho = sizesOf(text);
  const sizes = [...text.matchAll(/(\d+(?:\.\d+)?)(?:\s*(?:[~-]|에서|이나)\s*(\d+(?:\.\d+)?))?\s*(?:센치|센티|cm|인치|인분|인용|명\s*(?:이서|이|정도|쯤)?\s*(?:먹|드실|나눠))/gi)].map(m => [Number(m[1]), Number(m[2] || m[1])]);
  const marks = MEASURES.flatMap(([unit, near], i) => [...text.matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(?:${unit})`, 'gi'))].map(m => ({ n: Number(m[1]), word: flat(m[0]), near, long: i === 5 })));
  // 「30분 더」, 「연장 1시간」처럼 넘는 시간을 바로 말한 것
  const longer = minutes.filter(m => /^\s*(?:만|정도|쯤)?\s*(?:더(?![가-힣])|추가|연장)/.test(text.slice(m.end)) || /(?:추가|연장|더)(?:로|[는은을])?\s*$/.test(text.slice(0, m.at)));
  // 「한 개랑 두 개」처럼 세어 말한 것을 모두 더한 수와, 「모두 4개」라고 모아 말한 수
  const whole = counted(`(?:${PIECE}|${DISHES})`).reduce((a, b) => a + b, 0), summed = [...text.matchAll(new RegExp(`${TOGETHER}\\s?(\\d+)\\s?${COUNTER}`, 'g'))].map(m => Number(m[1]));
  return { text, whole, summed, ...evidence(text, floors), minutes: [...minutes.map(m => m.n), ...clocked(text)], longer: longer.map(m => m.n), has: n => out.has(n), counted, all, wants, silent: !counted(`(?:${PIECE}|${DISHES})`).length && !/(?:하나|둘|셋)(?![가-힣]{2})/.test(str(said)), rough, marks, ho, sizes, most: Math.max(0, ...counted(PIECE), ...wants, ...counted('(?:명|줄|인분?(?![용치쇄형테스사]))')) };
}

/* 손님이 사려는 호수. 「4호 말고 5호로」의 4, 「7호는 됐어요」의 7, 「2호는 남을 것 같아서 1호로 바꿀게요」의 2는 물린 것이다 */
function sizesOf(text) {
  const all = [...text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => ({ n: Number(m[1]), at: m.index })), next = [...text.matchAll(/(\d+)\s*호\s*(?:\d+\s?개)?\s*으?로\s*(?:바꿀|바꾸|바꿔|변경)/g)].at(-1);
  const gone = new Set(all.filter(x => /^\d+\s*호[가-힣]{0,3}\s*(?:말고(?!도)|빼\s?(?:고|주|줘)|아니고)/.test(text.slice(x.at))).map(x => x.n)), before = next ? new Set(all.filter(x => x.at < next.index && x.n !== Number(next[1])).map(x => x.n)) : new Set();
  if (before.size === 1) gone.add([...before][0]);
  return new Set(all.map(x => x.n).filter(n => !gone.has(n)));
}

/* ── AI의 답으로 셈하기 ── answer는 {lines:[{n,count}], rules:[{n,times}], date, human}이다. 넘길 때는 까닭(why)을 사장님이 읽을 말로 낸다 */
/* AI가 낸 날짜는 손님이 그날을 말했을 때만 쓴다. 「1월 9일」처럼 적었으면 그날이어야 하고, 「모레」나 「다음 주 토요일」은 그런 말이 있으면 된다 */
const SOON = /요일|[월화수목금토일]욜|주말|오늘|내일|낼(?!게)|모레|모래|글피|전날|다음\s?날|담날|담\s?주|다음\s?주|이번\s?주|차주|\d\s?일\s?(?:뒤|후|전)|성탄|크리스마스|설날|추석|말일|월말|보름|연말|새해|신정/;
const dated = (text, date) => (date && (SOON.test(inDigits(text)) || new RegExp(`(?<![\\d.])0?${Number(date.slice(8))}\\s?일(?!\\s?(?:간|동안|치|정도|이내|안에|째|차))|(?<!\\d)0?${Number(date.slice(5, 7))}\\s?[월./-]\\s?0?${Number(date.slice(8))}(?!\\d)`).test(inDigits(text))) ? date : '');
/* 「내일」, 「모레」라고만 한 손님의 날은 하나로 정해진다. AI가 다른 날을 적어 오면 쓰지 않는다 */
const NEARBY = { 오늘: 0, 내일: 1, 낼: 1, 모레: 2, 글피: 3 }, OTHER_DAY = /요일|[월화수목금토일]욜|주말|주\s|\d\s?[일월/]|전날|담날|다음\s?날|말일|월말|연말/, offDay = (text, date, today) => { const near = Object.entries(NEARBY).filter(([w]) => new RegExp(`${w}(?!게)`).test(text)).map(([, n]) => n); return !!today && near.length > 0 && !OTHER_DAY.test(inDigits(text)) && !near.includes((Date.parse(date) - Date.parse(today)) / 864e5); };
/* 손님이 받을 날을 말했는지. 며칠인지 알 수 없어도 준비 날짜가 있는 상품이면 사장님이 본다 */
const saysDay = text => SOON.test(inDigits(text)) || /\d\s?월\s?\d{1,2}(?!\d)|(?<![\d/])\d{1,2}\s?\/\s?\d{1,2}(?![\d/])|(?<![\d.])\d{1,2}\s?일(?!\s?(?:간|동안|치|정도|이내|안에|째|차)|[가-힣]{2})/.test(inDigits(text));
const day = v => (/^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(str(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v ? v : '');
const whole = (n, max = LIMITS.count) => Number.isSafeInteger(n) && n >= 1 && n <= max, short = s => (s.length > 32 ? s.slice(0, 31) + '…' : s);
const HO = /(\d+)\s*호(?!선|기|점|수|봉)/, SIZE = /(\d+(?:\.\d+)?)(?:\s*[~-]\s*(\d+(?:\.\d+)?))?\s*(?:cm|센치|센티|인치|인|명)/gi, LOTS = new RegExp(`(?<![\\d,.~–-]|[~–-]\\s|\\d\\s?:\\s?)(\\d[\\d,]*)\\s*(${LOT}|잔|캔|병|송이|다발|마리|켤레|봉지|그릇|접시|자루|채|알|줄)(?![가-힣]*당|\\s*(?:기준|까지|이하|미만|이내|포함))`, 'g');
/* 표의 줄도 「비누 세 개 10,000원」처럼 말로 적힌 수를 숫자로 바꿔 견준다 */
const typed = new Map(), inDigits = t => { if (!typed.has(t)) { if (typed.size > 2000) typed.clear(); typed.set(t, digits(t)); } return typed.get(t); };
/* 「90mm×60mm」와 「가로 9센치」처럼 단위를 달리 적은 길이. [적힌 수, 밀리미터] */
const MM = { mm: 1, cm: 10, 센치: 10, 센티: 10, 폭: 10, m: 1000, 미터: 1000 }, lengths = t => [...t.matchAll(/(\d+(?:\.\d+)?)\s?(mm|cm|센치|센티|미터|폭|m(?![a-z²]))/gi)].map(m => [Number(m[1]), Number(m[1]) * MM[m[2].toLowerCase()]]);
/* 「비누 3개입」, 「비누 3구 세트」, 「비누 선물세트 3개」, 「10회권」은 모두 비누나 수업을 그만큼 묶은 것이다 */
const BUNDLED = /(?<!(?:월|주)\s?)(?<![\d.,])(\d[\d,]*)\s*(개입|개?들이|입(?![가-힣])|구(?=\s*(?:선물\s?)?(?:세트|묶음|박스|상자))|회권|회(?![가-힣])|번(?![가-힣]))/g, countsIn = t => [...t.matchAll(LOTS), ...[...t.matchAll(BUNDLED)].filter(m => number(m[1]) > 1), ...[...t.matchAll(ONE_MORE)].map(m => [m[0], `${Number(m[1]) + Number(m[2])}`, '덤'])];
/* 「2개 사면 1개 더」, 「2개 구매 시 1개 무료」 */
const BUY_GET = /(\d{1,2})\s?[가-힣]{0,2}\s?(?:이상\s?)?(?:(?:구매|구입|주문|결제)(?:\s?시|하면|하시면|\s?고객)|사면|사시면|사실\s?때|살\s?때)(?:마다)?[에는]*\s?(\d)\s?[가-힣]{0,2}?[를을]?\s?(?:더(?!\s?(?:할인|싸|저렴))|무료(?!\s?(?:배송|택배))|증정|덤|서비스|공짜)/g;
const ONE_MORE = /(?<![\d.])([1-9]\d?)\s?[+＋]\s?([1-9])(?!\d)/g, nakedOf = t => flat(inDigits(t).replace(RANGES, ' ').replace(ONE_MORE, ' ').replace(BUNDLED, ' ').replace(LOTS, ' ').replace(/(?:구매|주문|구입)\s?(?:시|하면)|묶음|꾸러미|낱개|낱장|단품|(?:선물\s?|실속\s?|알뜰\s?)?세트|에(?=\s|$)|[()]/g, ' '));
/* 값표의 두 줄이 같은 물건을 다른 수로 묶은 것인지. 이름 없이 「3개 12,000원」이라고만 적은 줄은 바로 위 물건의 것이다 */
const packOf = (table, x, line) => { const name = nakedOf(x.text); return name === nakedOf(line.text) || (!name && x.n > line.n && table.lines.every(y => y.n <= line.n || y.n >= x.n || !nakedOf(y.text))); };
/* 「50장 넘게 하시면 싸게 4,700원」처럼 많이 살 때의 값인데 읽지 못한 줄 */
const OVERISH = new RegExp(`(\\d[\\d,]*)\\s*${EVEN}[^\\d\\n]{0,14}?(?:이상|부터|초과|넘|↑)`);
/* 「3. 바지 밑단을 줄여 주세요」의 3은 줄의 차례지 수가 아니다 */
const ORDINAL = /(?<=^|\s)\d{1,2}\s?[.)]\s+(?=[가-힣A-Za-z])/g, outside = t => bare(inDigits(t)).replace(ORDINAL, '').replace(RANGES, ' '), numbers = t => [...t.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(m => number(m[0])), shape = t => outside(t).replace(/\d[\d,.]*/g, '#').replace(/\s+/g, ' ').trim();
/* 「11kg ~ 14kg」, 「17평 미만」, 「6세 이상」, 「1억~3억」, 「1,000자 이내」처럼 폭으로 적은 크기 [아래, 위, 단위]. 손님이 말한 크기가 그 사이여야 한다 */
const CROWD = '명|식구|이서|인(?![가-힣])|인(?=으로|이[요에고라서며]|입니|정도|이\\s|가족|일행)', WIDE = [['kg', '키로(?!미터)', '킬로(?!미터)'], ['평(?:형)?(?!일)'], ['cm', '센치', '센티'], ['인치'], ['세(?!트)', '살'], ['개월(?!간)', '달'], ['km', '킬로미터', '키로미터'], ['층'], ['톤'], ['억'], ['글자', '자(?![리녀매동재격세료금전])'], ['리터', 'l(?![a-z])'], ['m(?![a-z²])', '미터'], ['년(?![식도생간])'], [CROWD], ['인분'], ['cc'], ['쪽(?!지)', '페이지', 'p(?![a-z])'], ['단어'], ['분(?![들께량홍류야점위])'], ['시간'], ['컷'], ['곡'], ['학년']].map(u => u.join('|')), NUMBER = '(\\d+(?:\\.\\d+)?)';
/* 「20평대」는 20평부터 30평 전까지다 */
const widths = said => WIDE.flatMap(u => {
  const t = said.replace(/(?<![\d.])(\d*0)\s?평\s?(?:형\s?)?대(?![가-힣])/g, (_, n) => `${n}평 이상 ${Number(n) + 10}평 미만`);
  // 「4kg 초과」의 4kg은 들지 않는다. 「3kg 초과 5kg 이하」처럼 물결 없이 이어 적은 것도 폭이다
  const range = [...t.matchAll(new RegExp(`${NUMBER}\\s*(?:${u})?\\s*(이상|초과|부터)?(?:\\s*[~–-]\\s*|(?<=이상|초과|부터)\\s*,?\\s*)${NUMBER}\\s*(?:${u})\\s*(미만|이하|이내|까지)?`, 'gi'))].filter(m => Number(m[3]) >= Number(m[1])).map(m => [Number(m[1]) + (m[2] === '초과' ? 0.001 : 0), Number(m[3]), u, m[4] === '미만']);
  const rest = range.length ? [] : [...t.matchAll(new RegExp(`(~\\s*)?${NUMBER}\\s*(?:${u})\\s*(미만|이하|이내|까지|이상|초과|부터|~(?!\\s*\\d))?`, 'gi'))].filter(m => m[1] || m[3]).map(m => (/이상|초과|부터|^~/.test(m[3] || '') ? [Number(m[2]) + (m[3] === '초과' ? 0.001 : 0), Infinity, u, false] : [0, Number(m[2]), u, m[3] === '미만']));
  return [...range, ...rest];
}), inside = ([low, high, , open], n) => n >= low && (open ? n < high : n <= high), unsized = t => shape(t).replace(/[#~–-]|미만|이하|이내|이상|초과|까지|부터|kg|키로|킬로|평|cm|\s/gi, '');
/* 「4kg 이하」 다음의 「6kg 이하」는 4kg을 넘고 6kg까지고, 「10kg 이상」 다음에 「20kg 이상」이 있으면 앞 줄은 20kg 전까지다 */
const bandOf = (x, all) => widths(outside(x.text)).map(([low, high, unit, open]) => {
  const kin = all.filter(o => o.n !== x.n && o.won !== x.won && unsized(o.text) === unsized(x.text)).flatMap(o => widths(outside(o.text))).filter(o => o[2] === unit), under = low ? [] : kin.filter(o => !o[0] && o[1] < high).sort((a, b) => b[1] - a[1]), over = high < Infinity ? [] : kin.filter(o => o[1] === Infinity && o[0] > low).sort((a, b) => a[0] - b[0]);
  return [under.length ? under[0][1] + (under[0][3] ? 0 : 0.001) : low, over.length ? over[0][0] : high, unit, over.length > 0 || open];
});
/* 「8평 안 돼요」는 8평에 못 미치고, 「4키로 조금 넘어요」는 4키로보다 크다 */
const UNDER = /^\s?(?:정도|쯤|도|이|가)?\s*(?:안\s*(?:돼|되|됨|넘)|채\s*안|미만|이하|이내|못\s*(?:돼|되|넘)|안쪽|아래)/, ABOVE = /^\s?(?:정도|쯤|이|가|은|는)?\s*(?:조금|좀|살짝|약간)?\s*(?:더\s*)?(?:넘|초과|나가고도)/;
/* 「1억 5천」은 1.5억이고 「8천만원」은 0.8억이다. 「3시 30분」의 30분은 길이가 아니라 때다. 거리로 적은 표에서는 「15키로」도 거리다 */
const inUnit = { 억: t => t.replace(/(\d+(?:\.\d+)?)\s?억\s?(\d{3,4})(?:\s?만)?/g, (_, a, b) => `${Number(a) + Number(b) / 10000}억`).replace(/(?<![\d.])(\d{3,5})\s?만(?!\s?\d)/g, (_, n) => `${Number(n) / 10000}억`), 분: t => t.replace(/\d{1,2}\s?시(?!간)\s?\d{1,2}\s?분/g, ' '), km: t => t.replace(/(\d)\s?(?:키로|킬로)(?!그램)(?:미터)?/g, '$1km') };
const saidIn = (said, unit) => { const text = (inUnit[unit.split(/[|(]/)[0]] || (t => t))(said.text); return [...text.matchAll(new RegExp(`${NUMBER}\\s?(?:${unit})(?!\\s*(?:[을를이가나]|정도|쯤)?\\s*(?:뺐|빠|찌|쪘|늘|감량|(?:전|뒤|후)(?![가-힣])|만에))`, 'gi'))].map(m => { const after = text.slice(m.index + m[0].length); return Number(m[1]) + (UNDER.test(after) ? -0.01 : ABOVE.test(after) ? 0.01 : 0); }); };
/* 「어른 둘 아이 셋」은 다섯 명이고, 「총 다섯 명인데 어른 둘 아이 셋」도 다섯 명이다 */
const GROUPS = /(?:성인|어른|대인|남자|남성|여자|여성|아이|어린이|아동|유아|청소년|학생|아기|애기|소인)(?:들)?(?:[은는이가])?\s?(\d+)(?:\s?(?:명|분(?!\s?(?:정도|동안|간))|인(?![가-힣])|사람)|(?=이?요|이[고랑에구]|이라|입니|인데|하고|[,.!?~]|\s(?!살|세|개월|학년|돌|번)|$))/g, groupsOf = t => [...t.matchAll(GROUPS)].map(m => Number(m[1]));
const crowd = said => { const ns = [...saidIn(said, CROWD), ...[...said.text.matchAll(/(?:식구|가족|인원)(?:\s?수)?[이가은는]?\s(?:총\s?|모두\s?)?(\d+)(?=이?요|이에요|예요|이고|입니다|[,.!?~]|$)/g)].map(m => Number(m[1]))], parts = groupsOf(said.text), most = Math.max(...ns), sum = ns.reduce((a, b) => a + b, 0); return parts.length > 1 ? parts.reduce((a, b) => a + b, 0) : ns.length < 2 ? ns[0] : sum - most === most ? most : sum; };
/* 「두 명 중 한 명만」, 「두 명 가는데 한 명만」은 한 명이고, 「세 명 예약했는데 한 명은 못 가요」는 두 명이다. 그렇게 말하지 않았으면 null, 「3~4명」, 「세 명이나 네 명」처럼 정하지 않았으면 NaN이다 */
const FOLK = '(?:명(?!함|찰)|사람|인(?![가-힣]))', SWING = new RegExp(`(?<![\\d.])(\\d+)\\s?${FOLK}?\\s?(?:[~–-]|에서|이?나|또는|혹은|아니면|내지)\\s?(\\d+)\\s?${FOLK}`, 'g');
function headcount(t) {
  if ([...t.matchAll(SWING)].some(m => m[1] !== m[2])) return NaN;
  const all = [...t.matchAll(new RegExp(`(?<![\\d.])(\\d+)\\s?${FOLK}`, 'g'))].map(m => ({ n: Number(m[1]), after: t.slice(m.index + m[0].length) })), only = all.filter(x => /^\s?만(?!에|큼)/.test(x.after)), gone = all.filter(x => /^\s?[은는이가도]?\s?(?:정도\s?)?(?:[가-힣]{1,5}\s)?(?:못|안\s?(?:찍|하|가|오|와|받|해)|빠[지졌질져진]|취소|불참|제외|빼)/.test(x.after)), rest = all.filter(x => !gone.includes(x)).map(x => x.n);
  if (all.length < 2 || !(only.length || gone.length)) return null;
  return only.length ? (only.length === 1 ? only[0].n : NaN) : Math.max(0, ...rest) - gone.reduce((a, x) => a + x.n, 0);
}
/* 「7만원짜리」처럼 값으로 짚었거나, 「제일 싼 걸로」, 「가장 큰 것」처럼 줄 세운 끝을 짚었거나, 「9에 13 크기」처럼 가로와 세로를 함께 말했으면 이름이나 호수를 말하지 않아도 그 줄이다. 「제일 싼 거 말고」는 짚은 것이 아니다 */
const NOT_THIS = '(?!\\S*\\s?\\S{0,6}\\s?(?:말고|아니|빼고|보다))', endmost = words => new RegExp(`(?:제일|젤|가장|최고로)\\s?(?:${words})${NOT_THIS}`), wonOf = x => x.won ?? NaN, sizeOf = x => numbers(outside(x.text))[0];
const ENDS = [[endmost('싼|싸고|저렴|낮은'), x => -wonOf(x)], [endmost('비싼|비싸고'), wonOf], [endmost('큰|크고|커다란'), sizeOf, true], [endmost('작은|작고|조그만'), x => -sizeOf(x), true]];
const bulkOf = x => Number(/(?<![\d.])(\d+(?:\.\d+)?)\s?(?:ml|리터|l(?![a-z])|g(?![a-z])|그램|kg|키로|cm|센치|센티|mm|인치|온스|oz|호(?!수))/i.exec(outside(x.text))?.[1] || 0);
const BIGGER = [[/(?<![가-힣])(?:큰|대용량|커다란)\s?[가-힣]{1,8}/g, bulkOf], [/(?<![가-힣])(?:작은|소용량|조그만)\s?[가-힣]{1,8}/g, x => -bulkOf(x)]];
const CALLED = new RegExp(`^\\s*(?:원\\s*)?(?:짜리|(?:하는|인)\\s?(?:거|걸|것)|상품|코스|걸로|거로|것으로)${NOT_THIS}`);
const PAIR = /(\d+(?:\.\d+)?)\s*(?:cm|mm)?\s*[x×*]\s*(\d+(?:\.\d+)?)/gi, pairsOf = t => [...t.matchAll(PAIR)].map(m => `${m[1]}x${m[2]}`);
function pointed(line, others, said, text) {
  if (!others.some(x => x.won === line.won) && moneys(text).some(m => m.won === line.won && /[만천원]/.test(text.slice(m.start, m.end)) && CALLED.test(text.slice(m.end)))) return true;
  // 이름이 닿는 줄을 모두 견준다. 「미니 꽃바구니」처럼 크기를 수로 적지 않은 줄이 섞여 있으면 어느 것이 제일 큰지 정할 수 없다
  const words = nameWords(line.text), alike = x => shape(x.text) === shape(line.text), kin = others.filter(x => alike(x) || nameWords(x.text).some(w => words.includes(w)));
  // 크기가 둘뿐이면 「큰 디퓨저」는 둘 가운데 큰 것이다
  if (kin.length === 1 && alike(kin[0]) && kin[0].won !== line.won && bulkOf(line) && bulkOf(kin[0]) && line.text.search(ANY_CHOICE) < 0 && BIGGER.some(([re, by]) => [...text.matchAll(re)].some(m => !dropped(text.slice(m.index + m[0].length), m[0])) && by(line) > by(kin[0])) && !BIGGER.every(([re]) => text.search(re) >= 0)) return true;
  if (kin.length && ENDS.some(([end, by, sized]) => end.test(text) && kin.every(x => (!sized || alike(x)) && by(line) > by(x)))) return true;
  const theirs = others.filter(x => x.won !== line.won).flatMap(x => pairsOf(x.text));
  return pairsOf(line.text).some(p => !theirs.includes(p) && p.split('x').every(n => said.has(Number(n))));
}
/* 형제 줄과 이 말로만 갈리면(「거치대 단면」과 「거치대 양면」) 손님이 그것을 말했어야 한다. 쪽마다 [값표의 말, 손님이 돌려 하는 말]이다. 「작은 걸로」는 소, 「토요일」은 주말, 「저녁에」는 오후와 야간이고, 반대쪽을 말했으면 고른 줄이 틀린 것이다.
   「크기도 알려 주세요」는 어느 쪽도 말하지 않은 것이다. 「기본」은 말하지 않아도 되는 값이라 넣지 않는다. 첫 묶음은 작은 것부터 차례가 있어 「큰 걸로」면 둘 가운데 큰 쪽이다 */
const BED = w => `(?<![A-Za-z가-힣])(?:${w})(?=\\s?(?:사이즈|매트|침대|베드|토퍼|이불|커버|패드|이?요|[은는이가을를로]|[^A-Za-z가-힣]|$))`, ALONE = w => `(?<![A-Za-z가-힣])(?:${w})(?![A-Za-z가-힣])`, LETTERS = w => `(?<![A-Za-z])(?:${w})(?![A-Za-z])`, SMALL = 1, LARGE = 3, FESTIVE = /^(?:0[13]-01|05-05|06-06|08-15|10-0[39]|12-25)$/;
const TINTED = /(?:빨간?|노란?|파란?|초록|분홍|보라|주황|하늘|남|금|은|회|갈|네이비|베이지|카키|민트|와인|자주|청록|소라)색|빨강|노랑|파랑|핑크|네이비|베이지|카키|민트|와인|오렌지|레드|블루|그린|옐로|퍼플|그레이|브라운|알록|색깔?\s?(?:있는|넣)/;
const CHOICES = [
  [[`경차|경형|${LETTERS('XS')}`, /모닝|스파크|캐스퍼|(?<![가-힣])레이(?=예|이|입|인|는|요|\s|$)|다마스|라보/], [`소형|스몰|${ALONE('소')}(?!\\s?폭)|${LETTERS('S')}`, /작은|작게|작고|조그|쪼그|자그|아담|(?<![가-힣])에스\s?(?:사이즈|크기|짜리)/], [`중형|미디엄|${ALONE('중')}|${LETTERS('M')}`, /중간|보통|적당|(?<![가-힣])엠\s?(?:사이즈|크기|짜리)/], [`대형|라지|${ALONE('대')}|${LETTERS('L')}`, /큰|크게|크고|커다|큼직|(?<![가-힣])엘\s?(?:사이즈|크기|짜리)/], [`특대형?|${LETTERS('XL')}`, /(?<![\d투리]\s?)엑(?:스)?라/], [LETTERS('XXL|2XL'), /[2투]\s?엑/], [LETTERS('XXXL|3XL'), /(?:3|쓰리)\s?엑/]],
  [['단면', /한\s?(?:쪽|면)|앞(?![^\n]*뒤)/], ['양면', /(?:양|두)\s?(?:쪽|면)|앞[^\n]*뒤|뒤[^\n]*앞/]],
  [['평일|[월화수목금]요일', ({ text, day }) => /주중|[월화수목금]욜/.test(text) || (day > 0 && day < 6)], ['주말|공휴일|[토일]요일', ({ text, day }) => /휴일|명절|연휴|[토일]욜/.test(text) || day === 0 || day === 6]],
  [['오전', ({ hours }) => hours.some(h => h < 12)], ['오후', ({ hours }) => hours.some(h => h >= 12)], ['주간', ({ hours }) => hours.some(h => h >= 6 && h < 18)], ['야간', ({ hours }) => hours.some(h => h < 6 || h >= 18)]],
  [['일반|스탠다드|standard', /스탠|보통|기본/i], ['고급', /좋은/], ['특수'], ['프리미엄|premium', /프리미/], ['디럭스|deluxe', /디럭/]],
  [['컬러|칼라', TINTED], ['유색', new RegExp(`${TINTED.source}|검은|검정|까만|까맣|블랙`)], ['흑백|검정색?', /검은|까만|까맣|블랙/], ['백색|흰색', /흰|하얀|하양|화이트/]],
  [['성인|어른', /엄마|아빠|부모|직원|회사|(?<!\d)[2-9]\d\s*살|(?<![가-힣])(?:저|나|저희)(?:랑|하고|와|도|까지)(?![가-힣])/], ['아동|어린이|유아|키즈|초등', /아이(?!스|디|템|보리|돌|콘|폰|패드|라인|섀)|애기|아기(?!자기)|(?<![가-힣])아가|애들|딸|아들|조카|손주|(?<!\d)(?:\d|1[0-3])\s*살/], ['학생', /중[1-3고]|고[1-3]|고딩|중딩|(?<!\d)1[4-9]\s*살/]],
  [[`남성|남자|${ALONE('남')}`, /남편|아들|아빠|신랑|오빠|(?<![가-힣])형(?![가-힣]*[태광식])|할아버지|아버지|삼촌|남동생/], [`여성|여자|${ALONE('여')}`, /아내|와이프|딸|엄마|신부|언니|누나|할머니|어머니|이모|고모|여동생/]],
  [['왕복', /돌아|다시|오가|갔다/], ['편도', /(?:가는|오는)\s?(?:것|거|길)?만|한\s?번만/]],
  [['실내(?!외)', /안에서|스튜디오|집(?!게)|카페|식당|가게|매장|행사장|호텔|연회장|강당|사무실|학교/], ['실외|야외', /밖|바깥|공원|바다|바닷가|해변|한강|마당|정원|캠핑/]],
  [['개인', /혼자|저만|(?<!\d)1\s*(?:명|인)/], ['단체|그룹', /둘이|셋이|커플|친구|가족|직원|회사|모임|동호회|동아리|팀|(?<!\d)(?:[2-9]|\d{2,})\s*(?:명|인)/]],
  [['온라인|비대면|화상', /줌|zoom|인터넷|영상/i], ['오프라인|대면|방문', /매장|직접|들러|찾아/], ['출장|방문', /집으로|집에서|와\s?주|오셔|오시/]],
  [['유광', /반짝|번들|광택/], ['무광', /매트/]],
  [[BED('슈퍼\\s?싱글|SS|슈싱')], [BED('싱글')], [BED('더블')], [BED('퀸')], [BED('킹')]],
  [['소\\s?폭', /폭\s?(?:이\s?)?좁|좁은\s?폭/], ['광\\s?폭', /폭\s?(?:이\s?)?넓|넓은\s?폭/]],
  [['(?<!무)타공', /뚫(?:어도|고|어서|어\s?(?:주|서|야)|는\s?(?:건|거|것)[은는]?\s?(?:괜찮|상관|돼|되))|구멍\s?(?:내|뚫)/], ['무타공', /(?:안|못)\s?뚫|뚫지\s?(?:않|마|말|못)|뚫을\s?수\s?없|구멍\s?(?:없이|안)/]],
  [['내부|내측', /(?<![가-힣])안(?:에|쪽)?만|(?<![가-힣])안쪽|(?<![가-힣])속(?:만|까지)|실내(?!외)/], ['외부|외측', /밖|바깥|겉(?:만|에|면)|외관/], ['내외부|내[·/,]\\s?외부|실내외|안팎', /안팎|실내외|(?<![가-힣])(?:안|속|내부|실내)(?:쪽)?\s?(?:이?랑|하고|[과와,])\s?(?:겉|밖|바깥|외부)|(?:겉|밖|바깥|외부)(?:쪽)?\s?(?:이?랑|하고|[과와,])\s?(?:안|속|내부|실내)/]],
  [['신축', /새\s?(?:아파트|집|건물|빌라)|새로\s?지|입주|분양/], ['구축', /오래\s?(?:된|됐)|지은\s?지|\d\s?년\s?(?:된|됐|넘|차)/]],
].map((sides, i) => ({ ordered: !i, week: i === 2, priced: i === 4, both: sides.findIndex(([w]) => /^내외부/.test(w)), words: new RegExp(sides.map(([w]) => w).sort((a, b) => /^비|^오프/.test(b) - /^비|^오프/.test(a)).join('|'), 'gi'), sides: sides.map(([w, told]) => [new RegExp(`^(?:${w})$`, 'i'), told instanceof RegExp ? new RegExp(told.source, `${told.flags}g`) : told]) })), ANY_CHOICE = new RegExp(CHOICES.map(g => g.words.source).join('|'), 'gi'), frame = s => flat(s.replace(/\(\s*(?:\d[\d.]*\s*(?:[x×*]\s*\d[\d.]*\s*)?(?:cm|mm|센치|센티|인치)|\d[\d.]*(?:\s*[x×*]\s*\d[\d.]*){1,2}|[AB]\s?\d)\s*(?:이내|이하|까지|정도)?\s*\)/gi, '').replace(ANY_CHOICE, '@'));
/* 손님이 말한 시각과 때. 오전인지 말하지 않은 「3시」는 낮으로, 「10시」는 오전으로 본다. 「7시」는 어느 쪽인지 알 수 없다 */
const hoursIn = text => [...[...digits(text).matchAll(CLOCK)].map(([, part, h]) => { const n = Number(h); return part ? n + (/오후|저녁|밤|낮|점심/.test(part) && n < 12 && !(part === '밤' && n < 5) && !(/낮|점심/.test(part) && n > 9) ? 12 : 0) : n === 7 ? NaN : n + (n < 7 ? 12 : 0); }), ...[[/새벽/, 4], [/아침|오전/, 9], [/낮|점심|오후/, 14], [/저녁/, 19], [/밤(?=\s|에|늦|[0-9])/, 22]].filter(([re]) => re.test(text)).map(([, h]) => h)];
/* 묶음마다 손님이 돌려 말한 쪽들. 받을 날을 알면 평일과 주말은 그날의 요일로 본다. 해마다 쉬는 날은 가게마다 달라 가르지 않는다 */
function leaning(text, date) {
  // 「큰 거 말고 작은 거요」의 큰 것과 「월욜은 안 되고 토욜이요」의 월요일은 물린 것이다
  const clear = text.replace(/너무\s?(?:크|커|큰|작)[가-힣]*/g, ' ').replace(/[월화수목금토일](?:요일|욜)|주중|휴일/g, (w, at, t) => (dropped(t.slice(at + w.length), w) ? ' ' : w)), near = { text: clear, hours: hoursIn(text), day: date && !FESTIVE.test(date.slice(5)) ? new Date(`${date}T00:00:00Z`).getUTCDay() : NaN };
  return CHOICES.map(g => new Set([...sidesOf(g, heardIn(g, text)), ...g.sides.flatMap(([, told], i) => (told && (typeof told === 'function' ? told(near) : [...clear.matchAll(told)].some(m => !dropped(clear.slice(m.index + m[0].length), m[0]))) ? [i] : []))]));
}
const sidesOf = ({ sides }, words) => sides.flatMap(([side], i) => (words.some(w => side.test(w)) ? [i] : [])), choiceIn = (g, s) => (s.match(g.words) || []).map(flat);
/* 손님이 한 말에서 그 묶음의 낱말. 「소 말고 중으로」의 소는 물린 것이고, 「중으로」와 「대짜」는 크기다. 「둘 중 하나」, 「이번 주 중으로」의 중은 크기가 아니다 */
const AMID = /(?:주|오늘|내일|모레|달|월|일|오전|오후|둘|셋|넷|\d|것|거|개|가지|이|그|저|상품|메뉴|종류|수업|회의|행사|영업|운영|진행|고민|생각|계획|작업|준비|선택)\s?중(?![짜자간형]|\s?(?:사이즈|크기))/g, SIZE_TAIL = /(?<![가-힣A-Za-z])([소중대])(?=(?:짜|자(?![가-힣])|으?로(?![가-힣])|사이즈|크기|[는은가도](?![가-힣])|이?랑(?![가-힣])|하고|이?요(?![가-힣])))/g;
const sized = s => s.replace(AMID, ' ').replace(/((?<![가-힣])(?:한|두|세|네|몇|여러)|\d)\s?대(?![가-힣]*(?:짜|자|형|사이즈))/g, '$1 ').replace(SIZE_TAIL, '$1 '), heardIn = (g, text) => { const s = g.ordered ? sized(text) : text; return [...s.matchAll(g.words)].filter(m => !dropped(s.slice(m.index + m[0].length), m[0])).map(m => flat(m[0])); };
/* 「소(7x7cm)」, 「대(B5 이내)」처럼 크기의 뜻을 수로 풀어 적은 것. 「무늬는 7센치요」는 소를 말한 것이다 */
const GAUGED = /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:cm|mm|센치|센티|인치|미터|호(?!수)|인분?|명|kg|키로|킬로|평|리터|[x×*])|(?<![A-Za-z])([AB]\s?\d)(?!\d)/gi, gauges = s => [...s.matchAll(GAUGED)].map(m => (m[1] ? `${Number(m[1])}` : flat(m[2])));
/* 갈리는 말마다 손님이 고른 줄을 말했는지(1), 저 줄을 말했는지(-1), 아무 말이 없거나 표에 없는 쪽을 말했는지(0) 본다. 그 말로 갈리는 줄이 아니면 null이다.
   「등은 크게, 가슴은 작게」처럼 둘을 함께 산 손님의 「크게」는 함께 고른 다른 줄의 말이라 이 줄이 틀렸다는 뜻이 아니다 */
function leanTo(g, told, line, x, text, { table, rows, days }) {
  // 요일만 다른 같은 상품은 받는 날로 따로 본다(offDate)
  if (g.week && days.get(line.n)?.some(r => r.item === x.text)) return null;
  const mine = choiceIn(g, line.text), theirs = choiceIn(g, x.text), spoken = heardIn(g, text);
  if (mine.join() === theirs.join()) return null;
  // 「외부 세차요」는 「내외부 세차」가 아니고, 「안팎 다요」는 「외부 세차」가 아니다
  if (g.both >= 0) {
    const all = new Set([...sidesOf(g, spoken), ...told]), whole = all.has(g.both) || (all.has(0) && all.has(1)), my = sidesOf(g, mine), its = sidesOf(g, theirs);
    if (my.includes(g.both)) return whole ? 1 : all.size ? -1 : 0;
    if (its.includes(g.both) && whole) return rows.some(r => r.text !== line.text && sidesOf(g, choiceIn(g, r.text)).some(k => !my.includes(k))) ? 1 : -1;
  }
  const covered = rows.some(r => r.text !== line.text && choiceIn(g, r.text).join() === theirs.join());
  if (spoken.some(w => mine.includes(w))) return 1;
  if (!covered && spoken.some(w => theirs.includes(w))) return -1;
  if (g.ordered) {
    const spelled = gauges(text), hit = words => table.rows.some(row => choiceIn(g, row).some(w => words.includes(w)) && gauges(row).some(n => spelled.includes(n))), [near, far] = spelled.length ? [hit(mine), hit(theirs)] : [];
    if (near !== far && (near || !covered)) return near ? 1 : -1;
    // 「S」 바로 아래에 「7cm까지」라고 적은 것처럼 다른 줄에 풀어 적었으면 AI가 견준 것을 믿는다
    if (spelled.length && table.rows.some(row => gauges(row).length)) return 1;
  }
  if (g.priced && /저렴|싼|싸게/.test(text)) return Math.sign(x.won - line.won);
  if (g.priced && /비싼|최고|제일\s?좋/.test(text)) return Math.sign(line.won - x.won);
  const my = sidesOf(g, mine), its = sidesOf(g, theirs), said = sidesOf(g, spoken), heard = g.ordered && said.length ? said : [...new Set([...said, ...told])], [a, b] = [Math.max(...my), Math.max(...its)];
  if (g.ordered && !said.length && my.length && its.length) { const near = heard.map(h => Math.sign(h === SMALL ? b - a : h === LARGE ? a - b : Math.abs(b - h) - Math.abs(a - h))); return near.includes(1) ? 1 : near.includes(-1) && !covered ? -1 : 0; }
  return heard.some(h => my.includes(h)) ? 1 : !covered && heard.some(h => its.includes(h)) ? -1 : 0;
}
/* 「자당」으로 받는 값은 손님이 글자 수를 말했을 때만 셈한다. 「7번, 10번, 23번」의 글자 수를 AI가 센 것은 믿지 않는다 */
const daysSaid = text => [[/일주일|(?<![\d가-힣])한\s?주(?![가-힣])|1\s?주일/, 7], [/이주일|두\s?주|2\s?주(?!문)|보름/, 14], [/보름/, 15], [/열흘/, 10], [/닷새/, 5], [/나흘/, 4], [/사흘/, 3], [/이틀/, 2], [/하루/, 1]].filter(([re]) => re.test(text)).map(([, n]) => n);
const FLOOR = /(\d+(?:\.\d+)?)\s?평\s?\((?:전용|실평수|실면적)\s?(\d+(?:\.\d+)?)\s?평\)/, innerIn = text => [...inDigits(text).matchAll(/(?:전용|실평수|실면적)\s?(?:면적|평수)?(?:[은는이가도]|으로는?|상)?\s?(?:약\s?)?(\d+(?:\.\d+)?)\s?평|(\d+(?:\.\d+)?)\s?평\s?\(?\s?(?:전용|실평수)(?!\s?(?:면적)?[가-힣]{0,2}\s?\d)/g)].map(m => Number(m[1] || m[2]));
const LETTER = /글자\s*(?:1개)?(?:마다|당|씩)|(?<![가-힣]|(?<=[가-힣])한)한?자\s*(?:마다|당|씩)/, letters = (words, count, said) => !LETTER.test(words) || said.counted('(?:글자|자(?![가-힣]))').some(k => count === k || (count % k === 0 && said.has(count / k)));
const SAME_UNIT = [['주', '주일', '주간'], ['자', '글자'], ['번', '회'], ['장', '매'], ['쪽', '페이지'], ['명', '인', '사람', '식구', '인용', '인분', '인실', '인석', '인조'], ['마리', '견', '묘'], ['way', '웨이', '방향'], ['g', '그램'], ['kg', '키로', '킬로'], ['ml', '미리', '밀리'], ['l', '리터'], ['cm', '센치', '센티']];
/* 그 줄 위에서 가장 가까운 제목이나 설명 */
function head(table, n) { while (--n > 0) if (!table.lines.some(x => x.n === n) && !table.rules.some(r => r.n === n && ADDS.includes(r.effect))) return table.rows[n - 1]; return ''; }
/* 줄을 알아보는 낱말. 등급과 「케익」, 「투인원」은 적는 꼴이 여럿이라 한쪽으로 맞추고, 값의 딱지와 조사, 「BEST」는 뺀다. 「3단케이크」는 케이크로 읽는다 */
const SPELLED_AS = [['롱', '긴\\s?(?=코트|패딩|부츠|원피스|치마|스커트|드레스|자켓|재킷|조끼|가운|가디건)'], ['숏', '짧은\\s?(?=코트|패딩|부츠|원피스|치마|스커트|드레스|자켓|재킷|조끼|가운|가디건)'], ['파마', '퍼머|펌(?![프핑웨])'], ['커트', '컷트|(?<!\\d\\s?)컷(?![당수팅])'], ['oneday', '원\\s?데이|one[\\s-]?day|일일(?=\\s?(?:체험|수업|클래스|강좌|과정))'], ['data', '데이터'], ['package', '패키지'], ['album', '앨범'], ['film', '필름'], ['snap', '스냅'], ['class', '클래스'], ['mini', '미니'], ['basic', '베이[직식]'], ['standard', '스탠[다더]드'], ['deluxe', '디럭스'], ['premium', '프리미엄'], ['semi', '세미(?!나)'], ['케이크', '케[익잌]'], ['슈퍼싱글', '슈싱(?![가-힣]{2}(?<!매트))'], ['twoinone', '투\\s?인\\s?원|2\\s?in\\s?1|2\\s?인원'], ['x배너', '엑스\\s?배[너나]'], ['공용욕실', '(?:공용|거실)\\s?(?:쪽\\s?)?(?:욕실|화장실)'], ['부부욕실', '(?:부부|안방)\\s?(?:쪽\\s?)?(?:욕실|화장실)']], plainly = s => SPELLED_AS.reduce((t, [a, b]) => t.replace(new RegExp(b, 'g'), a), s.toLowerCase());
const COMMON = /^(?:분양|공급|전용|면적|평수|평형|추가|기본|이상|이하|미만|이내|초과|포함|기준|가능|선택|별도|전체|합계|최소|최대|가격|요금|비용|금액|세트|박스|상자|묶음|장당|개당|벌당|인당|명당|대당|건당|회당|시간|지름|약|경우|하나|모든|모양|색깔|색상|종류|사이즈|크기|주문|예약|문의|상담|제작|방문|best|hot|new|인기|추천|베스트|cm|mm|ml|kg|.*(?:어요|아요|해요|니다|세요))$/;
/* 수에 붙은 말은 세는 말로 보고 뺀다. 「14 액정」, 「15 실크」처럼 띄어 쓴 말은 세는 말일 때만 뺀다. 「아이폰 14 프로」의 프로는 퍼센트가 아니라 이름이다 */
const AFTER_NUMBER = `(?:${COUNTER}|톤|시간|일|월|년|원|만|천|억|배|급|세|살|차|학년|주차|인치|퍼센트|프로|이상|이하|이내|이후|이전|미만|초과|부터|까지|추가|기준|적용|당|씩|전|후|전에|후에|한|는|은)(?![가-힣])`, NUMBERS_OUT = new RegExp(`\\d[\\d,.]*(?:[가-힣]{1,2}(?![가-힣])|\\s${AFTER_NUMBER}|[a-z㎡%]+|\\s[a-z㎡%]{1,4}(?![a-z]))?`, 'g'), MODEL = /((?:아이폰|갤럭시|아이패드|맥북|에어팟|버즈|워치)[^\d\n]{0,8}\d{1,3}(?:세대)?)\s?(?=프로|미니|맥스|플러스|울트라|에어)/g;
const nameWords = t => [...new Set(plainly(unlabel(t.replace(ORDINAL, '')).replace(MODEL, '$1/').replace(RANGES, ' ').replace(/(?<!\d)\d\s?:\s?\d(?!\d)/g, ' ')).replace(/(\d(?:단|호|구|층))(?=[가-힣]{2})/g, '$1 ').replace(NUMBERS_OUT, ' ').split(/[^가-힣a-z]+/).map(w => w.replace(/(?<=..)(?:으로|에서|하고|이나|[은는이가을를의에와과로])$/, '')).filter(w => w.length > 1 && !COMMON.test(w)))];
/* 뜻이 통하는 장사 말. 「각인」을 「이름 새겨 주세요」라고, 「제거」를 「떼 주세요」라고 하는 손님이 많다 */
const ALIKE = [
  /각인|이니셜|문구|레터링|글씨|글자|글귀|이름|새[기겨길긴김]|적어|써\s?주/, /카드|편지|메시지|메모|엽서/, /제거|탈거|철거|떼[어는고내려기]|뗄|뗀|없애|빼[는고주]/, /포장|선물|싸\s?주|쇼핑백|보자기/, /함께|같이|한꺼번에|동시/,
  /교체|교환|변경|바꾸|바꿔|바꿀|갈아/, /소매|팔/, /줄[이여임일]|좁[혀히힐]|자르|잘라|짧게/, /늘[리려림릴]|길게/, /길이|기장/, /세척|세탁|빨래|빨아|청소|닦/, /후기|리뷰|별점/, /재방문|단골|저번|지난번|지난\s?달|또\s/,
  /첫|처음|신규/, /샴푸|머리(?:만|도|를)?\s?감/, /신분증|민증|주민등록증/, /현금|계좌|이체|입금|송금/, /용돈|돈\s?(?:뽑|나오|봉투)/, /호텔|맡[기길겨긴김]/, /거치대|받침|스탠드|지지대/, /형제|자매|남매|오누이|쌍둥이/, /컬러|칼라|색/, /곰팡이|찌든|오염|얼룩/, /시안|디자인|도안/, /서브|보조/, /설치|달아|시공/, /무늬|패턴|그림/, /패드|뽕/, /봉제|미싱|박음질|재봉|박아|꿰매/, /트임|트인|갈라/, /보정|수정/,
];
/* 바로 그것을 부르는 다른 말. 다른 줄의 이름을 이렇게 불렀으면 그 줄을 말한 것이다 */
const SAME_THING = [/초코|초콜[릿렛]|쇼콜라/, /제거|탈거|철거|떼[어는고내려기가서]|떼(?=\s?[주줄줘])|뗄|뗀|뜯[어는고기을]/, /타\s?샵|다른\s?(?:샵|곳|데|가게|미용실|매장)/, /상하차|(?:같이|함께|도와)\s?(?:[가-힣]{1,3}\s)?(?:옮|날라|실어|내려|들어)/, /늘[리려림릴]/, /원\s?컬러|(?:한|1)\s?가지\s?(?:색|컬러)|단색/, /네모|사각/, /동그|원형|둥근|둥그/, /반소매|반팔/, /긴소매|긴팔/, /교체|교환|갈아|갈고|갈려|바꿔|바꾸|바꿀/, /벽걸이?|벽에\s?(?:거는|건|걸린|걸려|달린|달려|붙은|붙어)/, /시스템|천장형|천장에\s?(?:달|있|붙|박|매)/, /원룸|방\s?(?:이\s?)?(?:하나|한\s?개|1\s?개)/, /투룸|방\s?(?:이\s?)?(?:둘|두\s?개|2\s?개)/, /쓰리룸|방\s?(?:이\s?)?(?:셋|세\s?개|3\s?개)/, /강아지|반려견|애견|댕댕/, /고양이|반려묘|냥/, /후면|뒷면|뒷판|뒤판/, /전면|앞면|앞판/, /운반|옮[기겨길긴김]/,
  /양장|하드\s?커버/, /mini|(?:작은|조그만|쪼그만|제일\s?작은)\s?(?:거|걸|것|사이즈|크기|쪽)|꼬마/, /블랙|검은|검정|까만|까맣/, /화이트|흰|하얀|하양/, /레드|빨강|빨간/, /블루|파랑|파란/, /옐로|노랑|노란/, /핑크|분홍/, /그린|초록|녹색/, /그레이|회색/, /브라운|갈색/, /퍼플|보라/, /오렌지색|주황/];
/* 한쪽으로만 통하는 말. 「고2예요」는 고등을 말한 것이지만 「고등학생이에요」는 중등을 말한 것이 아니다. [값표의 말, 손님의 말] */
const TOLD_AS = [[/초등/, /초[1-6](?!\d)|초딩|국민학/], [/중등|중학/, /중[1-3](?!\d)|중딩|중학|중등/], [/고등/, /고[1-3](?!\d)|고딩|수험생|고등/], [/청소년/, /중[1-3](?!\d)|고[1-3](?!\d)|중딩|고딩|중학|고등|학생/], [/학생/, /중[1-3](?!\d)|고[1-3](?!\d)|중딩|고딩|대학|초등|중학|고등/],
  [/경기/, /일산|분당|판교|수원|광교|용인|성남|고양|부천|안양|안산|화성|동탄|평택|의정부|파주|김포|구리(?=시|로|에|요)|남양주|하남|광명|시흥|군포|이천|안성|양주|포천|여주/], [/시내/, /서울에서\s?서울/], [/주얼리|쥬얼리|액세서리|악세사리/, /귀걸이|귀고리|목걸이|팔찌|반지(?![갑하르])/]];
/* 이름 뒤에 이어 물린 말. 「리본은 빼 주세요」, 「작은 걸로 할까 하다가」, 「연장 말고」 */
const DROPPED = /^[가-힣]{0,3}\s?(?:(?:같은|그런)\s?(?:건|거는?|것은?)\s?)?(?:(?:거|건|것|걸|쪽|사이즈|크기)(?:[은는이가도]|으?로는?)?\s?)?(?:(?:이번(?:엔|에는?)|오늘은|굳이|따로|별도로|주문|추가|아예|그냥|일단)(?:[은는도])?\s?)*(?:말고(?!도)|아니고|아니라|빼고|빼\s?(?:주|줘|도|서|면|려|달)|뺄(?:게|래|까)|뺍니다|빼는\s?(?:걸|거|것|쪽)|뺀\s?(?:걸|거|것|가격|값|금액)|(?:하|넣|담|붙이|원하|쓰|사|시키|보내|받|필요하|추가하|주문하|신청하|선택하)지(?:는|도)?\s?(?:않(?!나|았나|을까|아요\s?\?)|마(?!음)|말)|달지\s?(?:않(?!게|은|나)|마(?!음)|말)|(?:은|는)?\s?안\s?(?:되고|되니|되는데|돼서|됩니다|될\s?(?:것|거))|(?:은|는)?\s?못\s?(?:가|와|옵|갑|해|먹|받|쓰)(?!나|요\s?\?|까)|없이|없어도|없는|없게|대신|보다는|(?:은|는)?\s?그대로\s?(?:두|놔|유지)|(?:은|는)?\s?(?:아닙|아니(?:에|예|구|라))|안\s?(?:해|하|넣|달(?!게(?!요))|붙|할|쓰|쓸|써|부르|부를|불러|시[키킬켜]|살(?=게|래|거|것|\s)|사(?=도|요|려|고)|주셔도|줘도|받|먹|마[셔실시]|담|원[해하]|필요|부탁)|필요\s?(?:는\s?)?없|됐|제외|생략|취소|(?:은|는)?\s?(?:패스|스킵|사양|노노)|(?:은|는)\s?괜찮(?!(?:을까|나|은가|은지)|[가-힣]*\s?\?)|(?:은|는)?\s?(?:다음에|나중에|담에)\s?(?:할|하|부탁|주문|시킬|살|추가|따로)|(?:은|는)?\s?너무\s?(?:크|커|큰|작|비싸|비싼|많|길|짧)|(?:[살갈맬]|할|시킬)까\s?(?:하다|했|고민하다|생각)|(?:[가-힣]{0,2}려(?:고|구)?\s?(?:다가?|했))|할라\s?(?:다|했)|생각(?:했|하고\s?있었))/;
/* 「리본이랑 카드는 빼 주세요」의 앞말도 물린 것이다. 「세척하고 덮개는 빼 주세요」의 세척은 하는 일이라 청한 것이고, 「세척하고 덮개는 안 해도 되죠?」는 둘로 읽혀 청한 것으로 보지 않는다 */
const BOTH = /^(?:(?:[가-힣]{0,2}?(?:이?나|이?랑|[과와])|,)\s\S{1,8}?[은는도]?\s?(?:아닙|아니|말고|빼|뺄|뺍|[하넣]지\s?(?:않|마|말)|없|그대로\s?(?:두|놔|유지)|안\s?[해하할넣달붙]|필요\s?(?:는\s?)?없)|하고\s\S{1,8}?[은는도]?\s?(?:안\s?[해하]|필요\s?(?:는\s?)?없))/, AND = /^하고\s\S{1,8}?[은는도]?\s?(?:아닙|아니|말고|빼|없|안\s?[넣달붙])/;
/* 「세척하고 덮개는 안 해도 되죠?」는 세척만 한다는 말로도, 둘 다 안 한다는 말로도 읽힌다 */
const MURKY = /(?<![\d개장벌명권병]\s?)하고\s\S{1,8}?(?:\s\S{1,8}?)?[은는도]?\s?안\s?(?:해|하셔|넣어|넣으셔|달아|붙여)도\s?(?:되|돼|괜)/;
const DOING = /(?:세척|청소|조율|설치|포장|인쇄|제거|수리|수선|교체|촬영|보정|시공|제작|산책|관리|코팅|각인|세탁|철거|운반|이사|돌봄|출장)$/, dropped = (rest, word) => DROPPED.test(rest) || BOTH.test(rest) || (AND.test(rest) && !DOING.test(word));
/* 「초 1,000원」, 「꽃 30,000원」처럼 한 글자로만 적은 이름. 「월 8회」의 월은 이름이 아니다. 「양초」는 초를 말한 것이고 「종이컵」은 컵이 아닌 다른 물건이다 */
const oneLetter = text => (nameWords(text).length ? [] : [...unmoney(digits(bare(text)).toLowerCase()).matchAll(/(?<![가-힣]|\d\s?)([가-힣])(?=\s|\d|\(|$)/g)].map(([, w]) => w).filter(w => !/[개장원당더매벌명권병판박일시분]/.test(w)));
/* 「배 3,500원」, 「감 1,600원」처럼 이름이 그 한 글자뿐이면 무엇이든 이름이다. 「소」, 「중」, 「여」는 크기나 사람을 가르는 말이라 따로 듣는다 */
const GOOD = new RegExp(`[${GOODS}손발팔등턱코]`), loneOf = text => oneLetter(text).filter(w => GOOD.test(w) || (flat(bare(text)).replace(/\d+(?:\.\d+)?(?:kg|g|ml|l|cm|mm|m|[가-힣])?/gi, '') === w && !/[소중대특남녀여상하좌우앞뒤월주총연각첫약단반전후]/.test(w))), WITH = { 초: '양|생일|숫자', 꽃: '생', 옷: '윗|겉|속|새|헌', 칼: '빵|케이크', 젤: '손|발', 책: '새|헌' }, THEN = { 꽃: '다발|', 젤: '네일|', 손: '톱|', 발: '톱|' };
/* 「초 없이 꽃 하나요」의 초는 물린 것이다. 여러 번 말했으면 마지막 말을 본다. 「2 컵」, 「30 초」는 세는 말이고 「초 하나 꽃 하나」의 꽃은 이름이다 */
const saidLone = (w, text) => {
  const all = plainly(text), last = [...all.matchAll(new RegExp(`(?<![가-힣\\d]${/[컷컵차초면회탕국발손]/.test(w) ? '|\\d\\s(?!.\\s?\\d)' : ''})${WITH[w] ? `(?:(?:${WITH[w]})\\s?)?` : ''}${w}(?=${THEN[w] || ''}[은는이가을를도만랑로요예의에과와하할해했합한두둘세셋네넷]|으로|주문|예약|추가|포함|값|가격|있|얼|몇|[^가-힣]|$)`, 'g'))].at(-1);
  return (w === '발' && /[패페]디/.test(text)) || (!!last && !dropped(all.slice(last.index + last[0].length), w));
};
/* 서로 다른 맛, 재질, 꽃. 「앙금 케이크 2호」를 고른 답에 손님은 「맛은 초코요」라고만 했으면 그 가게가 팔지 않는 것을 물었을 수 있다 */
const KINDS = ['초코|초콜릿|쇼콜라/딸기|스트로베리/말차|녹차|그린티/치즈/생크림/고구마/당근(?!\\s?(?:마켓|톡|페이|앱|거래|채팅|글)|에|으로\\s?(?:연락|문의))/블루베리/레몬/바닐라/얼그레이/티라미수/모카|커피/망고/복숭아/무화과/앙금|설기|떡/흑임자/단호박/인절미/오레오/캐러멜|카라멜/유자/생강/자몽/사과(?!드|하|합)/포도|샤인머스캣/버터/마늘/바나나/코코넛/피스타치오/레드벨벳/요거트|요구르트/크림치즈/옥수수/쑥(?!스)/팥|단팥/밤(?=\\s?(?:맛|케이크|앙금|식빵))/홍차/민트/체리/멜론/파인애플/땅콩/아몬드/호두/헤이즐넛/흑당/로투스/콩가루/쿠키앤크림|쿠앤크/시나몬|계피', '원목|나무|우드|목재/철제|메탈|스틸/알루미늄/유리/아크릴/종이(?!\\s?(?:가방|봉투|봉지|백|포장|상자|박스))/가죽|레더/패브릭|린넨|캔버스/도자기|세라믹/플라스틱/실리콘/스테인리스|스텐/대리석/라탄/고무/현무암/황동/실버|은도금/골드|금도금', '장미/튤립/수국/작약/카네이션/안개꽃/해바라기/프리지아/거베라/백합'].map(g => g.split('/').map(w => new RegExp(`(?<![가-힣]{2})(?:${w})`, 'g')));
/* 새길 글. 「레터링 없이 초코맛」, 「이름은 보리고 초코맛 2호」의 맛은 새길 글이 아니다 */
const QUOTED = /["“”'‘’「『][^"“”'‘’」』\n]{1,60}["“”'‘’」』]|(?:레터링|문구|글씨|글자|각인|이름)[은는이가]?\s(?!없|빼|안\s|말고|생략|필요|케)(?:(?!맛|[하이]?고\s|으?로\s)[^,.\n!?]){1,30}/g, STRESSED = /((?:맛|종류|재질|소재|시트|크림)\s?(?:[은는]|:)?\s*)["“”'‘’「『]([^"“”'‘’」』\n]{1,12})["“”'‘’」』]|["“”'‘’「『]([^"“”'‘’」』\n]{1,12})["“”'‘’」』](?=\s?(?:맛|케이크|시트|크림))/g, saidKind = (re, text) => [...text.matchAll(re)].some(m => !dropped(text.slice(m.index + m[0].length), m[0]));
/* 「2호 두 개랑 3호 한 개」, 「소 열 개, 중 다섯 개」, 「S 3장, XL 7장」, 「1kg 4개」, 「초 5개」처럼 두 글자가 안 되는 이름. 뒤의 개수가 어느 줄의 것인지 가를 때만 쓴다 */
function tags(text) {
  const row = digits(bare(text)).toLowerCase(), own = [...row.matchAll(/(?<![\d.~-])(\d+(?:\.\d+)?)\s?(호(?!수)|kg|키로|킬로|구(?![가-힣])|단(?![가-힣])|인용)/g)].map(([all, n, unit]) => [flat(all), `(?<![\\d.])${esc(n)}\\s?${/kg|로/.test(unit) ? '(?:kg|키로|킬로)' : unit}`]);
  const sizes = [...row.matchAll(/(?<![a-z가-힣])([소중대]|[sml]|x{1,3}[sl]|[2-4]xl)(?![a-z가-힣])/g)].map(([, w]) => [w, /[a-z]/.test(w) ? `(?<![a-z\\d])${w}(?![a-z])` : `(?<![가-힣a-z])${w}(?=짜|자(?![가-힣])|으?로(?![가-힣])|이?랑|하고|[는은도]?(?:\\s|\\d|,|$))`]);
  // 「콥 샐러드」를 「콥 하나요」, 「합지 도배 방 1개」를 「방 하나는 합지요」라고 부른다
  const lone = [...new Set([...oneLetter(text), ...syllables(text)])].map(w => [w, `(?<![가-힣])${w}(?=[는은를을도랑]|\\s|\\d|$)`]);
  return [...own, ...sizes, ...lone];
}
const AHEAD = new RegExp(`^\\s?(?:${COUNTER})?[은는]\\s`), BEFORE_NAME = new RegExp(`^\\s?(?:인분|명분|${PIECE}|${DISHES})\\s`);
function hearing(table, said, lean) {
  const text = said.text.toLowerCase(), spots = new Map(), apart = w => [...w].map(esc).join('\\s?'), short0 = new Map(table.lines.map(x => [x.n, tags(x.text).flatMap(([, re]) => [...text.matchAll(new RegExp(re, 'g'))].map(m => ({ at: m.index, end: m.index + m[0].length })))]));
  // 「채움」은 「채우면」으로도 찾는다
  const stem = w => { const code = w.charCodeAt(w.length - 1) - 0xac00; return code >= 0 && code < 11172 && code % 28 === 16 ? `${w.slice(0, -1)}${String.fromCharCode(0xac00 + code - 16)}` : ''; };
  const find = w => {
    if (!spots.has(w)) {
      const like = SPELLED_AS.find(([a]) => w.includes(a)), re = like ? w.split(like[0]).map(apart).join(`(?:${apart(like[0])}|${like[1]})`) : stem(w) ? `(?:${apart(w)}|${apart(stem(w))})` : apart(w);
      spots.set(w, [...text.matchAll(new RegExp(re, 'g'))].map(m => ({ at: m.index, end: m.index + m[0].length, lost: dropped(text.slice(m.index + m[0].length), w) })));
    }
    return spots.get(w).filter(s => !s.lost);
  };
  // 마지막에 물린 이름은 사려는 것이 아니다
  const told = w => find(w).length > 0 && !spots.get(w).at(-1).lost, gone = w => { find(w); return !!spots.get(w).at(-1)?.lost; };
  // 「딸기청」을 「딸기 세 개요」라고 부른다. 「레몬청」과 「레몬차」를 함께 파는 가게의 「레몬」은 어느 것인지 모른다
  // 「바스크치즈케이크」를 「치즈케이크」라고도 부른다. 그렇게 끝나는 이름이 표에 하나뿐일 때다
  const every0 = [...new Set(table.lines.flatMap(x => nameWords(x.text)))], alone0 = (w, by) => !every0.some(v => v !== w && by(v)), stemmed = w => w.length === 3 && /[청잼떡죽탕빵면밥전]$/.test(w) && alone0(w, v => v.startsWith(w.slice(0, 2))) && told(w.slice(0, 2)), tailed = w => (/^[가-힣]{4,5}$/.test(w) && alone0(w, v => v.endsWith(w.slice(2))) && told(w.slice(2))) || (/^[가-힣]{6,}$/.test(w) && [...w].some((_, i) => i > 1 && w.length - i > 3 && alone0(w, v => v.endsWith(w.slice(i))) && told(w.slice(i)))), aka = w => { const i = /^[가-힣]{4,}$/.test(w) ? [...w].findIndex((_, i) => i > 1 && (i < w.length - 1 || (i > 2 && /[꿀청잼떡죽탕빵면밥전차유젤]$/.test(w))) && every0.some(v => v !== w && v.endsWith(w.slice(i))) && every0.filter(v => v.startsWith(w.slice(0, i))).length === 1 && told(w.slice(0, i))) : -1; return i < 0 ? [] : find(w.slice(0, i)); }, headed = w => aka(w).length > 0;
  // 「볶음참깨」를 「참깨 하나요」라고 부른 자리
  const tails = w => { const i = [...w].findIndex((_, i) => i > 1 && w.length - i > 1 && alone0(w, v => v.endsWith(w.slice(i))) && told(w.slice(i))); return tailed(w) && i > 0 ? find(w.slice(i)) : []; }, called1 = w => (find(w).length ? find(w) : aka(w).length ? aka(w) : tails(w));
  // 「귀걸이 촬영」이 따로 있는 가게의 귀걸이는 「주얼리 촬영」을 고른 까닭이 아니다
  const kept = (re, its) => [...text.matchAll(new RegExp(re.source, 'g'))].some(m => !dropped(text.slice(m.index + m[0].length), m[0]) && !(its && every0.some(v => !its.test(v) && v.length > 1 && v.includes(flat(m[0]).replace(/이$/, '')))));
  // 「입주청소요」의 청소는 「이사청소」를 고른 까닭이 아니다. 견주는 줄에도 있는 뜻은 세지 않는다
  const called = (list, w, against = []) => list.some(re => re.test(w) && !against.some(v => re.test(v)) && kept(re));
  // 「글씨를 넣을까 했는데 글씨는 빼기로 했어요」는 「(레터링)」을 물린 말이다. 같은 뜻의 말까지 모아 마지막 것을 본다
  const refused = w => { find(w); const all = [...spots.get(w), ...[...ALIKE, ...SAME_THING].filter(re => re.test(w)).flatMap(re => [...text.matchAll(new RegExp(re.source, 'g'))].map(m => ({ at: m.index, lost: dropped(text.slice(m.index + m[0].length), m[0]) })))]; return all.length > 0 && all.reduce((a, b) => (b.at >= a.at ? b : a)).lost; };
  const like = w => over(w, []), over = (w, against) => told(w) || (!/^동시./.test(w) && ((w.length > 3 && told(w.slice(0, 2))) || called(ALIKE, w, against) || meant(w))), meant = w => stemmed(w) || (w.length > 2 && /[색용형식권비료물액]$/.test(w) && told(w.slice(0, -1))) || tailed(w) || headed(w) || called(SAME_THING, w) || TOLD_AS.some(([its, by]) => its.test(w) && kept(by, its)) || toward(w), toward = s => CHOICES.some((g, i) => lean[i].size > 0 && sidesOf(g, choiceIn(g, s)).some(k => lean[i].has(k)));
  const names = new Map(table.lines.map(x => [x.n, nameWords(x.text).filter(w => called1(w).length)]));
  // 「업라이트 옮기고」의 옮기고는 「업라이트 운반」을 시킨 말이다
  const voiced = w => SAME_THING.filter(re => w.length - (re.exec(w)?.[0].length ?? -9) < 2).flatMap(re => [...text.matchAll(new RegExp(re.source, 'g'))].map(m => ({ at: m.index, end: m.index + m[0].length })).filter(s => !dropped(text.slice(s.end), text.slice(s.at, s.end))));
  // 「작은 꽃다발 두 개랑 큰 꽃다발 하나」, 「어른 둘 아이 하나」, 「흰 거 두 장」의 돌려 말한 이름도 뒤의 수를 가진다
  const turned = CHOICES.map(g => g.sides.map(([side, by]) => [...[...text.matchAll(g.words)].filter(m => side.test(flat(m[0]))), ...(by instanceof RegExp ? text.matchAll(by) : [])].map(m => ({ at: m.index, end: m.index + m[0].length })).filter(s => !dropped(text.slice(s.end), text.slice(s.at, s.end)))));
  const nick = new Map(table.lines.map(x => [x.n, CHOICES.flatMap((g, i) => sidesOf(g, choiceIn(g, x.text)).flatMap(k => turned[i][k]))]));
  // 수마다 바로 앞에서 가장 가까운 이름을 가진 줄들. 「걸개 두 개랑 이름표 300장」의 300은 이름표의 수다
  const joined = new RegExp(`${TOGETHER}\\s*$`), owners = said.things.map(x => {
    // 「거실 하나, 안방 하나 이렇게 두 개」의 둘은 모아 말한 수라 어느 이름의 것도 아니다
    // 짧은 이름은 「2호로 두 개」처럼 바로 뒤에 온 수만 가진다
    // 「두 개는 1호, 한 개는 2호로」는 수 뒤에 온 이름이 임자다
    const lead = AHEAD.exec(x.after), start = lead ? x.at + String(x.n).length + lead[0].length : -1, next = lead ? table.lines.filter(l => [...names.get(l.n).flatMap(called1), ...short0.get(l.n), ...nick.get(l.n)].some(s => s.at === start)) : [];
    if (next.length) return { ...x, gap: '', of: new Set(next.map(l => l.n)) };
    const near = joined.test(x.before) ? [] : table.lines.flatMap(l => [...names.get(l.n).flatMap(w => (find(w).length ? find(w) : called1(w).filter(s => /^[은는을를도만]?\s?$/.test(text.slice(s.end, x.at))))).filter(s => x.at - s.end <= 30), ...[...short0.get(l.n), ...nick.get(l.n)].filter(s => x.at - s.end <= 8 && !/[,.\n]/.test(text.slice(s.end, x.at)))].filter(s => s.end <= x.at).map(s => ({ n: l.n, at: s.at, end: s.end }))), end = Math.max(0, ...near.map(s => s.end));
    // 「30인분 도시락이요」, 「두 개 비누요」는 바로 뒤의 이름을 센 것이다
    const then = near.length ? null : BEFORE_NAME.exec(x.after), from0 = then ? x.at + String(x.n).length + then[0].length : -1, named0 = then ? table.lines.filter(l => names.get(l.n).flatMap(called1).some(s => s.at === from0)) : [];
    if (named0.length) return { ...x, gap: '', of: new Set(named0.map(l => l.n)) };
    let last = near.filter(s => s.end === end), of = new Set(last.map(s => s.n));
    // 「초코 케이크 두 개랑 딸기 케이크 한 개」의 둘은 케이크 가운데 초코의 수다. 이름 바로 앞에 붙여 말한 이름으로 좁힌다
    for (let i = 0; i < 3 && of.size > 1; i += 1) {
      const from = Math.min(...last.map(s => s.at)), before = table.lines.filter(l => of.has(l.n)).flatMap(l => [...names.get(l.n).flatMap(called1), ...short0.get(l.n), ...nick.get(l.n)].filter(s => s.end <= from && /^\s?$/.test(text.slice(s.end, from))).map(s => ({ n: l.n, at: s.at, end: s.end })));
      if (!before.length) break;
      last = before; of = new Set(before.map(s => s.n));
    }
    return { ...x, gap: text.slice(end, x.at), of };
  });
  // 낱말 바로 뒤에서 그것을 센 수. 「다락 두 군데」의 2. 「유리 화분 두 개」의 둘은 유리가 아니라 화분을 센 것이다
  const after = w => (find(w).length || !stemmed(w) ? find(w) : find(w.slice(0, 2))).flatMap(s => said.things.filter(x => x.at >= s.end && /^[가-힣]{0,2}\s*$/.test(text.slice(s.end, x.at))).slice(0, 1).map(x => x.n));
  return { spots: find, counts: n => owners.filter(x => x.of.has(n)), strays: n => owners.some(x => x.of.size && !x.of.has(n)), told, gone, refused, stemmed, like, over, meant, toward, after, aka, voiced, called: called1 };
}
/* 이름에 적힌 수를 그 단위째로 말했는지. 「1호」, 「2단」, 「4way」, 「70평 이상 평당」의 평 */
const NUMBERED = /(\d+(?:\.\d+)?)\s?([가-힣]{1,2}|[a-z]+|%)/gi, unitsOf = t => [...digits(outside(t)).toLowerCase().replace(/(?<!\d)\d\s?:\s?\d(?!\d)/g, ' ').matchAll(NUMBERED)].map(m => [m[1], (SAME_UNIT.find(u => u.includes(m[2])) || [m[2]]).map(esc).join('|')]);
const saysUnit = (said, end = '') => ([n, unit]) => new RegExp(`(?<![\\d.])${esc(String(n))}\\s?(?:${unit})${end}`).test(said.text.toLowerCase()) || (/^(?:분|시간)$/.test(unit) && said.minutes.includes(n * (unit === '분' ? 1 : 60))) || (unit === '도' && new RegExp(`(?<![\\d.])${esc(String(n))}\\s?(?:가지\\s?)?(?:색|컬러|칼라)(?!\\s?(?:연필|종이))`).test(said.text)) || (unit.startsWith('명') && new RegExp(`(?<![\\d.])${esc(String(n))}이(?:서|[요고]|\\s|$)`).test(said.text)), without = (a, b) => a.filter(u => !b.some(v => String(v) === String(u)));
const PLAIN_GRADE = /^(?:standard|deluxe|premium|basic|스페셜|special|vip|럭셔리|로얄|royal|에센셜)$/, papersIn = t => [...inDigits(t).matchAll(/(?<![A-Za-z\d])([AB])\s?([0-9])(?![\dA-Za-z])/gi)].map(m => flat(m[0])),
  // 「A4 말고 A3로」, 「A4에서 A3로 바꿀게요」의 A4는 물린 것이다
  papersSaid = t => { const all = inDigits(t); return [...all.matchAll(/(?<![A-Za-z\d])([AB])\s?([0-9])(?![\dA-Za-z])/gi)].filter(m => { const rest = all.slice(m.index + m[0].length); return !dropped(rest, m[0]) && !/^\s?(?:용지|사이즈|크기)?\s?(?:[은는이가을를도]\s?)?(?:대신|안\s?(?:하|할|해)|에서\s?[AB]\s?\d)/i.test(rest); }).map(m => flat(m[0])); };
const inlaid = t => t.replace(/[()]/g, ' '), passesIn = t => [...inDigits(inlaid(t)).matchAll(/(?<![\d.,~–-])(\d+)\s?(회|번|개월|달|박)(?:권|짜리)?(?!차|째|당|\s?(?:이상|이하|이내|미만|초과|부터|까지|마다))/g)].map(([, n, unit]) => [n, unit === '회' || unit === '번' ? '회|번' : unit === '박' ? '박' : '개월|달']);
function numbered(line, x, count, said, apart = false, named = false) {
  const mine = unitsOf(line.text), theirs = unitsOf(x.text), says = saysUnit(said), per = /([가-힣]{1,2})\s?(?:당|마다)(?![가-힣])/.exec(line.text)?.[1];
  // 「A동 (4인)」과 「B동 (8인)」은 괄호 속의 수로 갈린다. 두 줄이 다 「장당」이면 「3장」은 어느 줄인지 말한 것이 아니다
  const within = t => [...t.matchAll(/\(([^()]*)\)/g)].flatMap(m => unitsOf(m[1]));
  return without(mine, theirs).some(says) || without(within(line.text), [...within(x.text), ...theirs]).some(says) || (!named && without(theirs, mine).length > 0 && !theirs.every(says)) || (count > 1 && !!per && !(apart && new RegExp(`${per}\\s?(?:당|마다)(?![가-힣])`).test(x.text)) && says([count, per]));
}
/* 이름이 같고 수만 다른 두 줄에서 손님이 저 줄의 수만 말했는지. 「가족사진 4인 하나」의 하나는 산 개수지 「가족사진 1인」이 아니다 */
const theirNumber = (line, x, said) => {
  // 「주3회 (월 12회)」의 열두 번은 손님이 말하지 않는 수다. 「월요일부터 금요일까지」는 주 5회다
  const has = saysUnit(said, '(?!\\s?(?:당|마다|추가))'), says = u => has(u) || (/회/.test(u[1]) && [line, x].some(l => new RegExp(`주\\s?${u[0]}\\s?[회번일]`).test(l.text)) && weekly(said.text) === Number(u[0]));
  return [t => t, bare].some(cut => { const mine = unitsOf(cut(line.text)), theirs = unitsOf(cut(x.text)), own = without(mine, theirs), other = without(theirs, mine); return own.length > 0 && other.length > 0 && other.every(says) && !own.some(says); });
};
/* 손님이 말한 이름이 다른 줄을 가리키는지. 「라떼 두 잔」인데 아메리카노를 고르면 값이 다른 라떼 줄에만 있는 말을 손님이 한 것이다. 「디카페인 아메리카노」와 「아메리카노」처럼 한쪽이 다른 쪽을 품은 이름은 거꾸로도 본다.
   함께 고른 줄과 규칙, 위의 제목에 있는 말은 빼고 본다 */
/* 「4종 세트 X 100박스 이상」은 「쿠키 4종 세트」를 많이 살 때의 줄이다. 문턱을 뺀 이름과 수가 모두 그 상품의 것일 때다 */
const tierOf = (x, line) => {
  if (!(x.min > 1) || line.min) return false;
  const names = nameWords(x.text).filter(w => !MASS.test(w)), units = unitsOf(x.text).filter(([n]) => ![x.min, x.max].includes(Number(n))).map(String), mine = nameWords(line.text), its = unitsOf(line.text).map(String);
  return names.length + units.length > 0 && names.every(w => mine.includes(w)) && units.every(u => its.includes(u));
};
const TRY_OUT = /체험|맛보기|원데이|시범/;
/* 「박스 1개 월 5,000원」, 「굽 교체 15,000원」의 박스와 굽은 그 줄의 하나뿐인 이름이다 */
const BOX_NAME = /^(?:박스|상자|세트|묶음|방문|상담|제작)$/, JOBS = /^(?:교체|수리|수선|추가|설치|청소|제거|세탁|시공|염색|관리|케어|인쇄|제작|대여|촬영)$/;
const namesOf = t => { const words = nameWords(t); return words.length ? words : wordsOf(plainly(unlabel(t))).filter(w => BOX_NAME.test(w)); };
/* 「투매트」와 「투 매트」는 띄어쓰기만 다른 같은 이름이다. 「비정품 액정수리」에 「정품액정수리」는 없다 */
const rejoined = (t, w) => !t.includes(w) && new RegExp(`(?<![가-힣A-Za-z])${[...w].map(esc).join('\\s?')}(?![가-힣A-Za-z])`, 'i').test(t);
/* 「한 장짜리예요」, 「2단이에요」처럼 매트리스를 몇 겹 쓰는지 부른 말. 「두 장 쓰는 거 아니고 한 장짜리」의 두 장은 물린 말이다 */
const layersIn = t => [...t.matchAll(/(?<!\d)([12])\s?(?:단(?![가-힣]{0,2}\s?(?:케이크|서랍|선반))|겹|장(?=\s?(?:짜리|쓰|씁|써|깔|겹)))/g)].filter(m => !/^[^.!?\n,]{0,10}(?:아니|말고|안\s?[써쓰])/.test(t.slice(m.index + m[0].length))).map(m => (m[1] === '1' ? '원' : '투'));
const matsIn = t => [...t.matchAll(/((?:(?:슈퍼\s?(?:싱글|킹)|싱글|더블|퀸|킹)\s?(?:사이즈)?\s?[/·,]?\s?)+)(원|투)\s?매트/g)].flatMap(m => bedsIn(m[1]).map(b => `${b}${m[2]}`));
const bedsIn = t => [...t.matchAll(/슈퍼\s?(?:싱글|킹)|슈싱|싱글|더블|퀸|킹(?!받)/g)].map(m => (m[0] === '슈싱' ? '슈퍼싱글' : flat(m[0])));
const soloOf = t => (nameWords(t).every(w => JOBS.test(w)) ? [...unmoney(digits(bare(t)).toLowerCase()).matchAll(/(?<![가-힣]|\d\s?)([가-힣])(?=\s|\(|$)/g)].map(([, w]) => w).filter(w => !/[개장원당더매벌명권병판박일시분소중대특남녀여상하좌우앞뒤월주총연각첫약단반전후회번인]/.test(w)) : []);
/* 「콩 시루떡」과 「팥 시루떡」, 「손 케어」와 「발 케어」, 「염색 숏」과 「염색 롱」처럼 이름 속의 한 글자로만 갈리는 줄. 「콩시루떡」처럼 붙여 부르기도 한다 */
const syllables = t => [...new Set([...unmoney(digits(bare(t)).toLowerCase()).matchAll(/(?<![가-힣]|\d\s?)([가-힣])(?=\s|\(|$)/g)].map(([, w]) => w))].filter(w => !/[개장원당더매벌명권병판박일시분소중대남녀여상하좌우월주총연각첫약단반전후회번인및와과의등용형색투퀸킹]/.test(w) || (w === '등' && /^\s*등\s[가-힣]/.test(t)));
const plusIn = t => [...t.replace(/투\s?(?:뿔|플러스)/g, '1++').replace(/원\s?(?:뿔|플러스)(?!\s?원)/g, '1+').matchAll(/(?<![\d+])1\s?(\+{1,2})(?![\d+]|\s?1(?!\d))/g)].map(m => m[1]), codesIn = t => [...t.toLowerCase().matchAll(/(?<![a-z\d])[a-z]{1,4}-?\d{1,4}[a-z]{0,2}(?![a-z\d])/g)].map(m => m[0].replace('-', '')).filter(c => !/^[ab]\d$|^(?:x|v|p|q|no|ver)\d/.test(c));
const INNER_AS = { 롱: /긴\s?(?:머리|기장|거|걸|것)|머리\s?(?:가\s?|는\s?)?(?:좀\s?|많이\s?)?(?:긴|길)|장발|(?<![가-힣])긴\s?[가-힣]/, 숏: /단발|짧은|짧아|짧고|숏컷|쇼트/, 손: /네일|손톱|손에/, 발: /[페패]디|발톱|발에/, 낮: /오전|오후|점심|한낮|낮에|일\s?낮/, 밤: /야간|저녁|한밤|밤에|일\s?밤/, 특: /곱빼기|특대/ };
const saidInner = (w, names, text) => saidLone(w, text) || new RegExp(`(?<![가-힣])${w}(?:인데|입니다|이에요|이고|이라|여서)`).test(text) || INNER_AS[w]?.test(text) || names.some(n => new RegExp(`(?<![가-힣])${w}\\s?${esc(n.slice(0, 2))}`).test(plainly(text)));
const ratiosIn = t => [...inDigits(t).replace(/일\s?대\s?일/g, '1:1').matchAll(RATIO)].map(m => `${m[1]}:${m[2]}`), ratiosSaid = text => ratiosIn(inDigits(text).replace(/일\s?대\s?일/g, '1:1').replace(new RegExp(`${RATIO.source}(?=\\s?(?:레슨|수업|클래스|반)?\\s?(?:[은는이가을를도]|말고)?\\s?(?:아니|아닌|말고|빼고|안\\s?(?:하|할|해)|됐고|대신))`, 'g'), ' '));
/* 「2:1 20회요」라는 손님에게 「1:1 20회」는 견줄 줄이 아니다 */
const offRatio = (x, text) => { const its = ratiosIn(x.text), told = its.length ? ratiosSaid(text) : []; return told.length > 0 && !its.some(r => told.includes(r)); };
function mistaken(line, count, { table, lines, picked, said, heard, text }) {
  // 「떡케이크」는 「케이크」보다 또렷한 이름이다
  const has = (words, w) => words.some(m => m.includes(w)), mine = namesOf(line.text), used = plainly(flat([head(table, line.n), ...table.lines.filter(x => x.n !== line.n && lines.has(x.n)).map(x => x.text), ...picked.map(r => r.words)].join(' ')));
  const taken = table.lines.filter(x => x.n !== line.n && lines.has(x.n)).flatMap(x => unitsOf(inlaid(x.text))), beside0 = table.lines.filter(x => x.n !== line.n && lines.has(x.n)).flatMap(x => soloOf(x.text)).filter(w => !soloOf(line.text).includes(w)), beside1 = table.lines.filter(x => x.n !== line.n && lines.has(x.n)).flatMap(x => syllables(x.text)), besideBeds = table.lines.filter(x => x.n !== line.n && lines.has(x.n)).flatMap(x => bedsIn(x.text));
  return table.lines.some(x => {
    if (lines.has(x.n) || x.won === line.won || (tierOf(line, x) && count >= line.min) || offRatio(x, text)) return false;
    // 「꿀 유자차 두 잔」인데 「유자차」를 고르면, 손님이 한 말은 처음부터 끝까지 긴 이름의 것이다
    const whole = flat(bare(x.text)), part = flat(bare(line.text)), left = part.length > 1 && whole !== part && whole.includes(part) ? flat(said.text).split(whole) : [];
    if (left.length > 1 && !left.some(s => s.includes(part))) return true;
    const theirs = namesOf(x.text), other = theirs.filter(w => !has(mine, w) && !rejoined(line.text, w)), own = mine.filter(w => !has(theirs, w) && !rejoined(x.text, w)), solo = soloOf(x.text).filter(w => !beside0.includes(w));

    if (!own.length && !other.length && mine.length) {
      const a = syllables(line.text).filter(w => !syllables(x.text).includes(w)), b = syllables(x.text).filter(w => !syllables(line.text).includes(w)), told = w => saidInner(w, mine, said.text);
      if (a.length ? !a.some(told) : b.some(w => told(w) && !beside1.includes(w))) return true;
    }
    // 「롱부츠(지퍼X)」는 「지퍼가 없어요」라고 한 손님의 것이다
    // 「청바지 허리 줄여 주세요」의 답이 「청바지 기장」이면 「바지 허리」가 따로 있다
    const missed0 = own.filter(w => !heard.like(w) && !PLAIN_GRADE.test(w) && !USUAL.test(w));
    if (missed0.length && missed0.length < mine.length && other.length > 0 && other.length < theirs.length && other.every(w => heard.told(w) && !used.includes(w)) && theirs.every(heard.told) && !unitsOf(line.text).some(saysUnit(said))) return true;
    // 「업라이트 피아노 조율이요」에 「디지털 피아노 점검」을 골랐다. 저 줄의 이름은 다 들렸고 고른 줄의 디지털은 들리지 않았다
    const aware = w => heard.told(w) || heard.meant(w), tailOf = t => nameWords(bare(t)).filter(w => !WEAK.test(w)).at(-1);
    if (missed0.length && theirs.length > 1 && other.length > 0 && theirs.every(heard.told) && (other.some(w => !used.includes(w)) || (missed0.includes(tailOf(line.text)) && heard.spots(tailOf(x.text) || '꿻').some(s => WANTED.test(said.text.toLowerCase().slice(s.end))))) && !unitsOf(line.text).some(saysUnit(said)) && syllables(x.text).every(w => syllables(line.text).includes(w) || saidInner(w, theirs, said.text))) return true;
    // 「에어컨 청소 벽걸이 70,000원」 다음 줄에 「스탠드 130,000원」만 적었다. 벽걸이는 말하지 않고 스탠드를 말했으면 다음 줄의 것이다
    const kinds = w => bare(w).replace(/\d+\s?(?:회|개|장|명|인|시간|분)(?:권)?$/, '').trim().split(/\s+/), mineLast = kinds(line.text).at(-1) || '', theirFirst = kinds(x.text)[0] || '', sayso = (w, names) => (w.length > 1 ? heard.told(w) || heard.meant(w) : saidInner(w, names, said.text));
    if (kinds(line.text).length > 1 && kinds(x.text).length === 1 && sibling(mineLast, theirFirst) && !sayso(mineLast, mine) && sayso(theirFirst, mine) && !used.includes(flat(theirFirst))) return true;
    // 「등심 1++로」에 「한우 등심 1+」를 골랐다
    const plus = plusIn(line.text), pluses = plusIn(x.text), plused = plusIn(said.text);
    if (plus.length && pluses.length && plused.length && !plus.some(w => plused.includes(w)) && pluses.some(w => plused.includes(w))) return true;
    // 「G90 한 대요」에 「벤츠 E클래스」를 골랐다
    const codes = codesIn(x.text).filter(c => !codesIn(line.text).includes(c));
    if (codes.length && !mine.some(heard.like) && codes.some(c => codesIn(said.text).includes(c))) return true;
    // 「패딩 두 개요, 하나는 롱이에요」의 롱은 「롱패딩」이고, 「애기 운동화」는 「운동화 어린이」다. 고른 줄의 이름에 그 말만 더 붙은 줄이 따로 있다
    const kids = new RegExp(`(?<![가-힣])(?:애기|아기|아가|아이|애들?|어린이|유아|키즈|아들|딸|조카|손주)(?:들)?\\s?(?:거|것|꺼|용|${mine.map(esc).join('|') || '용'})`);
    if (mine.length && !own.length && other.length > 0 && other.every(w => !used.includes(w) && ((/아동|어린|유아|키즈|초등|주니어/.test(w) && kids.test(said.text)) || mine.some(m => m.length > 1 && w.length - m.length > 0 && w.length - m.length < 3 && w.endsWith(m) && [...said.text.toLowerCase().matchAll(new RegExp(`(?<![가-힣a-z])${esc(w.slice(0, -m.length))}(?=\\s|이[요에고]|으?로|[은는도]|[,.!?~]|$)`, 'g'))].some(s => !dropped(said.text.slice(s.index + s[0].length), s[0])))))) return true;
    if (own.some(w => heard.over(w, other) || (/^[가-힣]{2,}x$/.test(w) && new RegExp(`${w.slice(0, -1)}[이가도은는]?\\s?(?:[가-힣]{1,3}\\s)?(?:없|안\\s|x)`, 'i').test(said.text)))) return false;
    // 「퀸 투매트 하나랑 킹 원매트 하나」의 킹은 함께 고른 다른 줄의 것이다. 고른 줄의 퀸은 들렸다
    const bed = bedsIn(line.text), beds = bedsIn(x.text), slept = bedsIn(said.text);
    if (bed.some(w => !beds.includes(w) && slept.includes(w)) && beds.every(w => !slept.includes(w) || besideBeds.includes(w)) && other.every(w => !heard.told(w) || mine.some(m => w.includes(m)))) return false;
    // 「커플룸 (2인)」을 골랐는데 손님은 「네 식구」라고 했다. 「가족룸 (4인)」의 수다
    const mineIn = unitsOf(inlaid(line.text)), theirsIn = unitsOf(inlaid(x.text)), a = without(mineIn, theirsIn), b = without(theirsIn, mineIn), says = saysUnit(said, '(?!\\s?(?:당|마다|추가|째))');
    if (own.length && (a.length || !other.length) && b.every(says) && without(b, taken).length && !a.some(says)) return true;
    // 이름은 같고 한쪽에만 수가 있다. 「두피 스케일링」과 「두피 스케일링 5회」는 손님이 다섯 번이라고 했을 때만 뒤의 것이다
    if (!own.length && !other.length && !x.min && !x.max && !line.min && !line.max) { const c = passesIn(line.text), d = passesIn(x.text), many = c.length ? c : d; if (!c.length !== !d.length && many.some(([n]) => Number(n) > 1)) return c.length ? !c.some(says) : d.every(says); }
    // 저 줄의 이름은 들렸고 고른 줄의 이름은 들리지 않았다. 「퀸 매트리스요」에 「소파 3인용」의 셋을 말하지 않았다는 것은 까닭이 되지 않는다
    // 「백색·멜란지」는 하나만 불러도 그 줄이고, 「DELUXE 벽걸이」의 등급은 손님이 부르지 않는 말이다
    const plain = other.filter(w => !PLAIN_GRADE.test(w)), beside = [...plainly(x.text).matchAll(/[가-힣a-z]{2,}(?:\s?[·/,]\s?[가-힣a-z]{2,})+/g)].map(m => m[0].split(/\s?[·/,]\s?/)), hit = w => (heard.told(w) || heard.meant(w)) && !used.includes(w);
    const named = own.length > 0 && plain.length + solo.length > 0 && plain.every(w => hit(w) || beside.some(g => g.includes(w) && g.some(v => plain.includes(v) && hit(v)))) && solo.every(w => saidLone(w, said.text));
    // 「방 두 개 합지로요」의 방은 「합지 도배 방」이지 「합지 도배 거실」이 아니다. 여러 줄에 흔한 말은 말하지 않아도 된다
    const inner = syllables(x.text).filter(w => !syllables(line.text).includes(w) && !beside1.includes(w)), rare = plain.filter(w => !table.lines.some(y => y !== x && nameWords(y.text).includes(w)));
    if (own.length && inner.length && !(x.min && count < x.min) && theirs.some(w => mine.includes(w) && aware(w)) && inner.every(w => saidInner(w, theirs, said.text)) && rare.every(hit) && !numbered(line, x, count, said, true)) return true;
    // 「가방 모서리 보수랑 염색이요」에 「지갑 염색」을 골랐다. 지갑은 들리지 않았고 「가방 염색」은 이름이 다 들렸다
    if (own.length && other.length && theirs.every(aware) && tailOf(x.text) === tailOf(line.text) && aware(tailOf(line.text) || '꿻') && inner.every(w => saidInner(w, theirs, said.text)) && !numbered(line, x, count, said, true)) return true;
    // 「일주일에 세 번 한 달이요」는 「주3회」지 「불고기 도시락」이 아니다
    if (mine.length && !mine.some(heard.like) && !unitsOf(line.text).some(says) && without(unitsOf(x.text), unitsOf(line.text)).some(u => Number(u[0]) > 1 && /회/.test(u[1]) && new RegExp(`주\\s?${u[0]}\\s?[회번]`).test(x.text) && (says(u) || weekly(said.text) === Number(u[0])))) return true;
    // 「A4 크기로」라고 했는데 A3 줄을 골랐다
    const paper = papersIn(line.text), papers = papersIn(x.text), told = papersSaid(said.text);
    if (paper.length && papers.length && !paper.some(w => told.includes(w)) && papers.some(w => told.includes(w))) return true;
    // 「체험 한 번만요」라고 했는데 체험이 아닌 줄을 골랐다
    if (TRY_OUT.test(x.text) && !TRY_OUT.test(line.text) && heard.told(flat(TRY_OUT.exec(x.text)[0])) && !used.includes(flat(TRY_OUT.exec(x.text)[0]))) return true;
    if (numbered(line, x, count, said, own.length > 0, named)) return false;
    // 「모임방 종일」을 골랐는데 손님은 「모임방 2시간」의 두 시간만 말했다
    const units = without(unitsOf(x.text), unitsOf(line.text));
    return named || other.some(w => heard.told(w) && !used.includes(w)) || (own.length > 0 && !other.length && theirs.length > 0 && (theirs.every(w => heard.told(w) || (own.every(v => PLAIN_GRADE.test(v) && !heard.like(v)) && heard.like(w))) || (units.length > 0 && units.every(saysUnit(said)))));
  });
}
/* 「액자 하나 얼마예요?」인데 원목 액자와 아크릴 액자의 값이 다르면 어느 쪽인지 손님이 말하지 않은 것이다. 두 줄이 함께 가진 이름만 들었고, 인사와 묻는 말, 수와 날, 누구에게 줄지를 빼면 남는 말이 없을 때다.
   「나무로 된 액자요」처럼 돌려 말한 것이 남아 있으면 AI가 알아들은 것을 믿는다. 「기본」은 말하지 않아도 되는 값이라 묻지 않는다 */
const USUAL = /기본|일반|보통|오리지널|클래식|플레인|basic|standard/;
const CHAT = new RegExp(`^(?:${[
  '안녕|반갑|사장|선생|작가|대표|실장|원장|담당|혹시|실례|저기|저희|저는|제가|저도|우리|그냥|일단|아직|조금|많이|정말|진짜|너무|여기|거기|이거|그거|이런|그런|어떤|어떻|어느|무슨|몇',
  '얼마|가격|비용|요금|금액|단가|총액|값이|값은|값도|견적|문의|궁금|알려|알고|여쭤|여쭙|질문|답장|답변|연락|전화|카톡|문자|주문|예약|구매|구입|신청|접수|부탁|드려|드립|드릴|드리|상담|보고|봤는|검색|추천',
  '할게|할까|할려|하려|하고|하는|하면|하나|하실|해요|해주|해서|했는|했어|합니|주세|주시|주실|줄수|싶어|싶은|싶습|되나|되는|되면|되죠|될까|될지|됩니|돼요|되요|가능|있나|있는|있을|있으|있습|없나|필요|원해|원합|사고|사려|살게|살까|맡기|맡길',
  '정도|이요|이에|예요|에요|입니|인데|이고|이면|총|전부|모두|합쳐|합해|다해|둘이|셋이|각각|씩|짜리',
  '오늘|내일|낼|모레|글피|이번|다음|담주|담달|주말|평일|[월화수목금토일]요일|[월화수목금토일]욜|오전|오후|아침|점심|저녁|언제|며칠|날짜|시간|시쯤|까지|쯤|이후|전에|안에|빨리|빠른|급하|급해|바로|지금|당일',
  '택배|배송|배달|퀵|픽업|방문|찾으|찾아|가지러|들러|받으|받을|받고|보내|직접|근처|동네|매장|가게|주소|서울|경기|인천|부산|대구|대전|광주|울산|세종|제주',
  '선물|생일|생신|기념|결혼|돌잔|백일|환갑|칠순|졸업|입학|승진|개업|행사|파티|집들이|크리스|어버이|스승|엄마|아빠|어머|아버|부모|할머|할아|언니|누나|오빠|동생|남편|아내|와이프|여자친|남자친|여친|남친|친구|딸|아들|아이|아기|조카|직원|회사|손님|가족',
  '아파트|빌라|주택|오피스텔|상가|원룸|투룸|빈집|신혼|이사|입주|평수',
  '같이|갈게|갈까|가려|가면|가서|거라|건데|거예|거고|다시|따로|생각|그날|이렇|되고|있고|없고|있어|없어|그럼|그래|그리|입금|결제|계좌|인원|처음|준비|미리|나올|나오|나와|같은|같아|하셔|일이|장이|장소|합치|아까|먼저|다들|이름|중에|들고|맞죠|맞나|맞아|만들|분이|분은|명이|명인|사람|보니|주셔|일까|그걸|싶고|오셔|오시|이제|이미|벌써|돼서|예산|시에|분에|일에|월에|확인|맞춰|잠깐|하기|하루|요즘|나중|저번|지난',
  // 「예쁜 걸로」, 「맛있게」, 「집에 있는 삼성 거예요」, 「냄새나서」는 어느 종류인지 말한 것이 아니다
  '예쁘|예쁜|예뻐|이쁘|이쁜|멋지|멋진|깔끔|꼼꼼|튼튼|맛있|맛나|신선|싱싱|깨끗|특별|소중|정성|잘해|잘좀|먹을|먹고|먹기|먹으|먹는|마실|마시|드실|드시|쓸거|쓰려|쓰는|쓰고|쓸건|쓸라|사용|이용|나눠|나누|돌릴|꾸미|꾸밀',
  '제일|가장|젤|아무|유명|인기|소문|인스타|블로그|네이버|유튜브|소개|포장|가져|테이크|넣을|담을|걸로|거로|것으로|거면|걸루|거루|이걸|저걸|요거|요런|저런|제작|만드|의뢰|진행|작업|오래|오랜|고장|망가|더러|더럽|지저분|냄새|집에|집인|댁에|삼성|엘지|위니아|캐리어|대우|브랜드|메이커|한번|한개|한분',
  '감사|고맙|수고|괜찮|좋을|좋은|좋겠|네요|네네|ㅎ|ㅋ|ㅠ|ㅜ',
].join('|')})`);
/* 「거실에 걸 거예요」의 거실은 벽걸이와 스탠드, 실내와 실외를 가르는 가게에서만 고른 까닭이 된다 */
const ROOM = /^(?:거실|안방|침실|주방|부엌|베란다|현관|사무실|학원|식당|카페|교회|복도|방에)/, HUNG = /벽|스탠드|천장|천정|시스템|실내|실외|야외|업소|가정|대형|소형|웨이|way|[SMLX]\b/i;
const TRADE = /^(?:세차|청소|세척|번역|통역|수리|수선|시공|설치|촬영|인쇄|제작|교체|이사|세탁|수업|레슨|강습|강의|class|체험|대여|렌탈|시술|관리|케어|서비스|작업)$/;
const NUMBER_TALK = new RegExp(`\\d[\\d,.]*\\s?(?:평형?|호|인용|센치|cm|kg|키로|박|일|주|달|개월|년|${COUNTER})(?:짜리|정도|쯤|이에요|이예요|예요|입니다|인데|이고|이구|이?랑|이?요|[은는이가을를의에도])*(?![가-힣])`, 'g');
function untold(line, count, { table, lines, said, heard, text }) {
  const mine = nameWords(line.text), apart = (xs, ys) => xs.filter(w => !ys.some(y => y.includes(w) || w.includes(y)));
  if (USUAL.test(plainly(line.text)) || line.min || line.max) return false;
  const names = nameWords(said.text.replace(/\[[^\]]*\]/g, ' ').replace(NUMBER_TALK, ' ')).filter(w => !CHAT.test(w) && !TRADE.test(w) && (!ROOM.test(w) || HUNG.test(line.text)));
  // 「번역 얼마예요?」의 번역은 이 가게의 모든 줄에 든 말이라 어느 줄인지 말한 것이 아니다
  const priced = table.lines.filter(x => x.won != null && !x.min && !x.max), shared = w => priced.length > 1 && priced.every(x => nameWords(x.text).some(m => m.includes(w))), silent = !mine.some(heard.like) && names.every(shared);
  return priced.some(x => {
    if (lines.has(x.n) || x.won === line.won || offRatio(x, text)) return false;
    const theirs = nameWords(x.text), own = apart(mine, theirs), other = apart(theirs, mine), both = mine.filter(w => !own.includes(w));
    return own.length > 0 && other.length > 0 && (silent || both.some(heard.like) || (!both.length && numbers(outside(x.text)).some(n => said.has(n) && numbers(outside(line.text)).includes(n)))) && !names.some(w => !shared(w) && !both.some(b => w.includes(b) || b.includes(w))) && !own.some(w => heard.like(w) || OPPOSED.some(([, b]) => b.test(w) && uttered(b, said.text))) && !other.some(heard.like) && !numbered(line, x, count, said, true);
  });
}
/* 짚어 말한 맛. 「맛은 레드벨벳이요」, 「요거트맛으로」, 「딸기맛 2호」. 「맛있게」는 맛을 고른 말이 아니고, 「매운맛」, 「아무 맛이나」는 어느 맛인지 말하지 않은 것이다 */
const HOW_BIG = '(?:(?:큰|작은|중간|미니|대형|소형|[대중소])\\s?)?', CHOOSING = '요|\\s?(?:[a-z]?\\d|한\\s|두\\s|둘|세\\s|셋|해|하|할|부탁|주[세문실]|변경|바꿔|바꾸|바꿀|가능|될|되[나는]|돼[요도]|있|예약|선택|만들|제작|골라|고를|고르|통일|진행|결정|정[하해할]|추가|보내\\s?주|넣|얹|올려|채워|준비|받|살게|사고|구[매입]|신청|가져)|\\s*(?:[,.!?/\\n]|$)';
const TASTES = [new RegExp(String.raw`(?<![입손밥단짠참꿀])맛\s?(?:은|:)\s*(?:(?:그대로|그냥|똑같이|역시|이번에도|둘\s?다|모두|전부|다|일단)\s+)?([가-힣]{1,8}?)(?=\s*(?:[,.!/\n]|$)|\s+(?:\d|하나|한\s|두\s|세\s|반반|부탁|주세|주문|예약|할게|해\s?주|선택|추가|케이?[이크익잌])|으?로(?=${CHOOSING})|(?:이?랑|하고|[과와])\s(?!같|똑같|비슷|동일|달)|이?고\s|이?요(?![가-힣])|이에요|예요|입니다)`, 'g'), /(?<![가-힣])([가-힣]{1,8}?)\s?맛(?=으?로|이?요(?![가-힣])|이?랑|하고|\s*(?:\d|하나|한\s|두\s|세\s|[,.!?/]|$)|\s?(?:케|시트|부탁|주세|주문|예약|할게|선택))/g];
const ANY_TASTE = /^(?:[단짠신쓴이그저제두세네한입손집옛다안덜또더꼭뭔젤꿀몇밥참]|(?:해[주드서도요야보]|하[는고자겠려죠지면시]|할[게래까]|부탁|준비|주[세문시실]|예약|진행|만들|보내|유지|변경|바꿔|통일|추가|넣|가[고면주능시]|두[고시어세면]|놔|남겨|드[려릴리]).*|뭐.*|무엇.*|제일|최고|보통|별로|대박|진짜|정말|최상|으뜸|일품|예술|나중|다음|지난번?|저번|사장님?|사진|선택|종류|취향|자유|걱정|상담|골고루|[그이저]거|[그이저]걸|원래.*|무슨|어[떤느떻때].*|모든|여러|같.*|다른|원래|기본|보통|그냥|본연의|엄마|할머니|우리|전체|전부|모두|반반|각각|그대|(?:상관|아무|추천|알아서|똑같|그대로|좋|괜찮|있|없|많|매[운콤]|달[콤달]|짭|새콤|랜덤|섞|인기|유명|다양|비슷).*|.*(?:[는던한운른은본온적]|(?<!와)인|가지|번째|처럼|대로?|만큼|히|[해돼워져려]|몰라|[되있없하]나|[있없했였왔갔]어|않|[한된했인있없]다|(?<!꽃)게))$/;

/* 「지난번에 딸기 케이크 맛있게 먹었어요.」는 지난 이야기다 */
const BYGONE = /(?:지난|저번|예전|작년|얼마\s?전|전에)(?:(?!이번|오늘|이제|바꾸|바꿔|말고|대신)[^.!?\n]){0,40}(?:[었았했샀봤]|갔|왔)(?:어요|습니다|네요|거든요|죠|답니다)[\s.!?~ㅎㅋ]*/g;
/* 「초코는 품절입니다」, 「딸기는 선택 불가」는 고를 수 있다고 적은 것이 아니다 */
const CLOSED = /품절|매진|불가|소진|마감|중단|종료|제외|없|않|안\s?(?:됩|돼|되|함|합|해|팔|나)|못\s?(?:하|해|만)/;
/* 「(품절)」, 「예약 마감」, 「당분간 받지 않습니다」라고 적어 둔 상품은 값이 있어도 지금 파는지 사장님이 보셔야 한다.
   「품절 시 대체」, 「주문 마감 오후 5시」, 「낱개 판매 안 함」은 지금 팔지 않는다는 말이 아니다 */
const SHUT = new RegExp([
  '(?:품절|매진|솔드\\s?아웃|sold\\s?out|절판|(?:재고|재료)\\s?소진|재고\\s?(?:가\\s?)?(?:없(?:음|습니다|어요|네요|는\\s?상태)|0\\s?개|0(?![\\d.])))(?!\\s?(?:시(?![가-힣])|시까지|될|되[면기는]|된(?!\\s?상태)|됩|이\\s?될|일\\s?(?:수|경우|때)|임박|주의|전(?![가-힣])|대비|여부|까지|후|이\\s?잦|잦|이\\s?빠|빠르))',
  '(?:판매|주문|예약|접수|신청|시즌|생산|제작|모집)\\s?(?:[이은는가을를]\\s?)?(?:잠시\\s?|일시\\s?|조기\\s?)?(?:중지|중단|종료|마감)(?!\\s?(?:시(?![가-힣])|시[간각]|시까지|기한|기준|일(?![가-힣])|까지|후|전|임박|예정|될|되[면기는]|된(?!\\s?상태)|됩|[은:]|\\d|오전|오후|매일|당일|하루|이틀|사흘))',
  '(?:현재|지금|당분간|잠시|일시(?:적으로)?)(?:(?!당일|취소|환불|교환|변경|배송|택배|퀵|배달|주차|카드|낱개|개별|단품|추가)[^.!?\\n]){0,24}?(?:불가|안\\s?(?:합|함|해|하|받|됩|돼|됨|되|팔|파)|[하받팔]지\\s?(?:않|못)|못\\s?(?:합|해|하|받)|중단|중지|쉽니|쉬어|쉼)',
  '[(\\[【]\\s*(?:판매|주문|예약)\\s?(?:불가|안\\s?(?:합|함|해|됩|됨|돼)|하지\\s?않)', '[은는]\\s?(?:(?:판매|주문|예약)(?:[을를은는]\\s?|\\s)?(?:불가|[하받]지\\s?(?:않|못)|안\\s?(?:합|해|받|됩|돼))|안\\s?[팝팔파])', '(?:출시|입고|오픈|판매)\\s?(?:예정|대기)', '재입고', '[(\\[【]\\s*준비\\s?중', '\\d{1,2}월(?:\\s?\\d{1,2}일)?\\s?부터\\s?(?:판매|주문|예약|출시|오픈)',
].join('|'), 'i'), WHILE = /^(?:현재|지금|당분간|잠시|일시|금일|오늘|이번|올해|시즌|상품|제품|메뉴|모든|모두|전체|사이즈|재[고료]|소진|품절|매진|마감|종료|죄송|양해|부탁|사정|관계|인해|인하여|예정|재입고|판매|주문|예약|접수|제작|생산|신청|모집|출시|입고|오픈|준비|받지|팔지|하지|않|없|못|안|불가|중단|중지|쉽|쉬|되었|됐|솔드|아웃|sold|out)/;
const ONLY_SHUT = /^[^가-힣a-z\d]*(?:현재|지금|일시적?)?\s?(?:품절|매진|솔드\s?아웃|sold\s?out|(?:판매|주문|예약|접수|시즌)\s?(?:중지|중단|종료|마감))(?:\s?(?:(?:되었|됐)(?:습니다|어요|음)|됨|입니다|상품|상태(?:입니다)?))?[^가-힣a-z\d]*$/i;
/* 「1월 8일~10일」, 「8일부터 10일까지」의 사이에 든 날인지. 「12월 30일~1월 2일」은 해를 넘긴다 */
const SHUT_SPAN = /(?:(\d{1,2})\s?월\s?)?(?<!\d)(\d{1,2})\s?일?\s?(?:[~–-]|부터|에서)\s?(?:(\d{1,2})\s?월\s?)?(\d{1,2})\s?일/g;
const withinSpan = ([, m1, d1, m2, d2], date) => { const month = Number(date.slice(5, 7)), from = Number(m1 || m2 || month) * 100 + Number(d1), to = Number(m2 || m1 || month) * 100 + Number(d2), at = month * 100 + Number(date.slice(8)); return from <= to ? at >= from && at <= to : at >= from || at <= to; };
/* 「1/8~1/10 주문 마감」, 「1.8 예약 마감」의 날짜를 말로 푼다. 「1/2 사이즈 품절」은 날짜가 아니다 */
const dayWords = t => t.replace(/(?<![\d./])(?:20\d\d\s?[./-]\s?)?(0?[1-9]|1[0-2])\s?[./]\s?(0?[1-9]|[12]\d|3[01])(?!\d|[./]\d|\s?(?:kg|cm|mm|m(?![a-z])|%|인치|배|만|천|원|리터|ml|사이즈|크기|판|조각|컷|개|박스|모(?![가-힣])|마리|호|인분))/gi, (_, m, d) => `${Number(m)}월 ${Number(d)}일`);
/* 고른 상품을 지금 팔지 않는다고 적은 줄. 「마카롱 2,500원 (초코맛 품절)」은 손님이 초코를 말했을 때만이고, 상품 바로 위아래에 「품절」만 적은 줄은 어느 쪽의 것인지 몰라 여쭌다 */
function shutOut(table, lines, heard, date) {
  const saidIt = w => heard.told(plainly(w).replace(/맛$/, '')), isShut = t => { const m = SHUT.exec(t); return m && !(/마감/.test(m[0]) && /(?:\d\s?(?:일|시간|주)|하루|이틀|사흘|일주일)\s?전|전날|당일|\d\s?시/.test(t)) ? m : null; }, closed = t => [...t.matchAll(/(?:(\d{1,2})\s?월\s?)?(?<!\d)(\d{1,2})\s?일(?![가-힣]*\s?(?:전|간|동안|이내))/g)], names = t => nameWords(t.replace(SHUT_SPAN, ' ').replace(/(?<=\s)까지(?=\s|$)/g, ' ')).filter(w => !WHILE.test(w)), sizes = t => [...t.matchAll(/(\d+)\s?(호|단|인|구|cm|센치)/g)].map(m => m[1] + m[2]);
  for (const n of lines.keys()) {
    const row = table.rows[n - 1], m = isShut(row), inside = m && (/^[(\[【]/.test(m[0]) ? '' : /[(\[【]([^()\[\]【】]*)$/.exec(row.slice(0, m.index))?.[1] || ''), own = names(row.replace(inside || ' ', ' ')), mine = w => own.some(o => o.includes(w) || w.includes(o)), part = inside ? names(inside) : [];
    if (m && (part.every(mine) || part.some(saidIt))) return row;
    const note = table.rules.find(r => {
      if (ADDS.includes(r.effect) || !isShut(r.words)) return false;
      const told = dayWords(r.words), all = names(told), at = sizes(r.words), fit = !at.length || at.some(s => sizes(row).includes(s));
      // 「24일, 25일 예약 마감되었습니다」는 그날 받을 손님에게만 걸린다
      const days = closed(told), spans = [...told.matchAll(SHUT_SPAN)];
      if (days.length) return (!all.length || all.some(mine)) && !!date && (days.some(([, m, d]) => Number(d) === Number(date.slice(8)) && (!m || Number(m) === Number(date.slice(5, 7)))) || spans.some(m => withinSpan(m, date)));
      if (!all.length) return at.length ? fit : ONLY_SHUT.test(r.words) && Math.abs(r.n - n) === 1;
      return fit && r.words.split(/[,/·&]|[과와]\s|이?랑\s|하고\s|및/).some(t => { const words = names(t); return words.length > 0 && words.every(w => mine(w) || saidIt(w)); });
    });
    if (note) return note.words;
  }
  return '';
}
/* 재질과 종류는 낱말을 아는 것만 본다. 「종류는 말티즈예요」는 파는 것의 종류가 아니다 */
const PICKED_KIND = KINDS.flat().map(re => [re, new RegExp(`(?:맛|종류|재질|소재)\\s?(?:[은는]|:)\\s*(?:그냥\\s)?${re.source}`)]);
/* 고른 줄에 적힌 맛이나 재질은 말하지 않고 그것과 다른 것을 골라 말했는지. 「커피랑 먹을 거예요」, 「창틀은 나무예요」는 고른 말이 아니다.
   함께 고른 다른 물건의 것(「초코 쿠키 하나」), 「시트는 초코, 딸기 중에 고르세요」라고 적어 둔 것, 레터링에 새길 글은 보지 않는다 */
function otherKind(line, { table, lines, picked, said, heard }) {
  const text = said.text.toLowerCase().replace(STRESSED, (_, a, b, c) => (a ? a + b : c)).replace(QUOTED, m => (/^[가-힣]{2,3}[은는]/.test(m) ? ' , ' : ' 글씨 ')).replace(BYGONE, ' ').replace(/[ \t]{2,}/g, ' ').replace(/(\d\s?(?:호|단|개|판|인분|박스|세트|조각))(?=[가-힣])/g, '$1 '), shop = table.rows.filter((r, i) => !CLOSED.test(r) || table.lines.some(x => x.n === i + 1)).join(' '), known = flat(plainly(shop)), flavor = w => KINDS.flat().some(re => w.search(re) >= 0);
  const tastes = TASTES.flatMap(re => [...text.matchAll(re)].filter(m => !dropped(text.slice(m.index + m[0].length), m[0])).map(m => m[1])).filter(w => !ANY_TASTE.test(w));
  // 「마카롱 1개 2,500원」처럼 맛을 따로 적지 않은 것을 이름대로 부른 손님은 어느 맛을 말해도 그 값이다
  const plain = !KINDS.flat().some(re => line.text.search(re) >= 0) && nameWords(line.text).every(w => /^(?:수제|주문|제작|주문제작|맞춤|커스텀|레터링|생일|기념일|파티|답례|선물|조각|기본)$/.test(w) || heard.told(w));
  if (!plain && tastes.some(w => !known.includes(flat(plainly(w))) && !KINDS.flat().some(re => w.search(re) >= 0 && shop.search(re) >= 0))) return true;
  if (!plain && PICKED_KIND.some(([re, picks]) => picks.test(text) && saidKind(re, text) && shop.search(re) < 0)) return true;
  // 「쿠키 맛은 초코, 딸기 중 선택」은 케이크에서 고를 수 있는 맛이 아니다
  const own = nameWords(line.text), theirs = table.lines.flatMap(x => nameWords(x.text)).filter(w => !flavor(w) && !own.includes(w)), names = (words, t) => words.some(w => plainly(t).includes(w));
  const free = table.rules.filter(r => r.effect === NOTE && !CLOSED.test(r.words) && !/추가|별도|문의|상이|[+＋]/.test(r.words) && !(names(theirs, r.words) && !names(own, r.words))), used = [...picked, ...free].map(r => r.words).join(' '), mates = table.lines.filter(x => x.n !== line.n && lines.has(x.n));
  const goods = ['케(?:이크|익|잌)', '시트', '크림', '빵', ...nameWords(line.text).map(esc)].join('|'), many = '[a-z]?\\d(?!\\d*\\s?(?:잔\\s?(?:하[며면]|마시|이랑\\s?(?:같이|함께))|시(?!트)|분|월|일|년|층|번지))|하나|한\\s|두\\s|둘|세\\s|셋';
  // 이름을 바로 부른 뒤에는 「초코로 해 주세요」, 「초코 케이크 2호 하나」처럼 또렷이 고른 것만 본다. 「초코로 이름 써 주세요」는 글씨다
  const buys = `\\s?${HOW_BIG}(?:(?:맛|${goods})\\s?){0,3}(?:(?:큰|작은|중간)\\s?(?:거|걸|것|사이즈)?\\s?)?(?:으?로(?=${CHOOSING}|\\s?(?:된|만든|만들어진)?\\s?${HOW_BIG}(?:${goods}))|${many}|\\s?반(?:반|씩|\\s|이|으|[,.!?/]|$)|(?:이?랑|하고|[과와,])\\s?[가-힣]{1,6}\\s?(?:맛\\s?)?반(?:반|씩))`, bought = new RegExp(`^${buys}`), next = new RegExp(`^(?:${buys}|\\s?${HOW_BIG}(?:맛(?![있나집없보]|\\s?좋)|${goods})|이?요(?![가-힣])|\\s*(?:[,.!?/\\n]|$))`);
  // 「앙금 케이크 말고 초코 케이크로」의 앙금은 물린 것이다. 「딸기 생크림 케이크」의 생크림은 딸기 케이크를 부르는 말일 수 있어 「생크림으로」라고 했을 때만 본다
  const aloud = new RegExp(`^\\s?으?로(?=${CHOOSING})`), named = new RegExp(`^\\s?(?:맛|${goods})`);
  // 「초코 케이크랑 초코 쿠키요」의 뒤엣것만 함께 고른 쿠키의 맛이다. 어느 것도 쿠키에 붙여 말하지 않았으면 내 이름에 붙은 것만 본다
  const beside = (m, words) => words.some(w => new RegExp(`^(?:맛|\\s)*${esc(w)}`).test(text.slice(m.index + m[0].length)) || new RegExp(`${esc(w)}(?:[은는이가도만]|\\s|,|맛|\\d|개|세트|박스)*$`).test(text.slice(0, m.index)));
  const heardOf = re => { const all = [...text.matchAll(re)], holders = mates.filter(x => x.text.search(re) >= 0), words = holders.flatMap(x => nameWords(x.text)).filter(w => !flavor(w)); return !holders.length ? all : all.some(m => beside(m, words)) ? all.filter(m => !beside(m, words)) : all.filter(m => beside(m, own.filter(w => !flavor(w) && !words.includes(w)))); };
  const hits = (re, how) => heardOf(re).some(m => { const rest = text.slice(m.index + m[0].length); return how.test(rest) && !dropped(rest, m[0]) && !dropped(rest.replace(named, ''), m[0]); });
  return KINDS.some(sides => { const mine = sides.filter(re => line.text.search(re) >= 0), told = mine.some(re => hits(re, /^/)); return mine.length > 0 && sides.some(re => !mine.includes(re) && used.search(re) < 0 && hits(re, !told ? next : re.source.includes('생크림') ? aloud : bought)); });
}
const TWO_COME = /(?<![가-힣])(?:둘이|둘만|두\s?(?:명|사람|분)|2\s?(?:명|인)(?!분|용)|부부(?:가|끼리|예요|이에요|인데)|(?:친구|언니|누나|엄마|어머니|아내|와이프)(?:랑|하고|와)|(?:남편|동생|신랑|아들|딸)(?:이랑|하고|과))/;
const GROUPED = /커플|부부|가족|단체|그룹|[2-9]\s?인(?!치)/, SOLO_COME = /(?<![가-힣])개인\s?(?:pt|피티|레슨|수업|강습|교습|과외|필라)|(?<!\d)1\s?(?::|대)\s?1(?!\d)|일\s?대\s?일|(?<![가-힣])(?:(?:저|나)\s?)?혼자(?:서)?\s?(?:갈|가[려고요는면]|참여|참석|신청|예약|들을|받을|배우|배울|이용|이?요(?![가-힣])|이에요|예요|입니다)/i;
/* 어느 말에서 어느 말로 옮기는지. 모르는 쪽은 빈 글이다. 「영한」, 「영문→국문」, 「한글을 영어로」, 「영어로 된 거 한글로」, 「한글 영어번역」 */
const TONGUE = { 한: '한국어|한국말|한글|국문|우리말', 영: '영어|영문', 일: '일본어|일어|일문|일본말', 중: '중국어|중문|중국말', 독: '독일어|독어', 불: '프랑스어|불어', 서: '스페인어', 러: '러시아어', 베: '베트남어', 몽: '몽골어', 태: '태국어', 아: '아랍어' };
const TONGUES = Object.values(TONGUE).join('|'), tongueOf = w => Object.keys(TONGUE).find(k => k === w || new RegExp(`^(?:${TONGUE[k]})$`).test(w)) || '', BRIEFLY = Object.keys(TONGUE).join('');
function tongues(text) {
  const t = text.replace(/\s+/g, ' ');
  const pair = new RegExp(`(?<![가-힣])([${BRIEFLY}])\\s?(?:→|->|=>|>)\\s?([${BRIEFLY}])(?![가-힣]{2})|(?<![가-힣])([${BRIEFLY}])([${BRIEFLY}])(?=\\s?(?:번역|으로|로(?![가-힣])|$|[)\\]\\d]|\\s\\d))`).exec(t)
    || new RegExp(`(${TONGUES})\\s?(?:→|->|=>|>|에서|[을를]|로\\s?(?:된|쓴|쓰인|적힌|적은|되어|작성)[가-힣]*(?:\\s[^\\s,.!?]{1,6}){0,2}|\\s[^\\s,.!?]{1,8}[을를])\\s?(${TONGUES})(?!\\s?로\\s?(?:된|쓴|쓰인|적))`).exec(t)
    || new RegExp(`(${TONGUES})\\s(${TONGUES})\\s?번역`).exec(t);
  if (pair) return [tongueOf(pair[1] || pair[3]), tongueOf(pair[2] || pair[4])];
  const to = new RegExp(`(${TONGUES})으?로\\s?(?!된|쓴|쓰|적|되|작성|말|발표|대화|소통)(?:[^\\s,.!?]{1,6}\\s){0,2}?(?:번역|옮|바꿔|바꾸|해\\s?주|부탁)`).exec(t);
  return ['', to ? tongueOf(to[1]) : ''];
}
const FIRST_TIME = /(?<![가-힣])(?:첫\s?(?:방문|구매|이용|예약|회|수강|등록|거래)(?![가-힣])|신규(?:\s?(?:회원|고객|등록|손님))?(?![가-힣]))/, AS_FIRST = /처음(?!에|엔|부터)|첫\s?(?:방문|이용|구매|수강)(?!\s?(?:이\s?)?(?:아니|아닙|은\s?아))|신규/, RATIO = /(?<![\d:])(\d)\s?(?::|대)\s?(\d)(?![\d:])/g;
const MEMBER = /((?<!비\s?)회원|현금|이체|신규|첫\s?(?:방문|구매|이용|예약)|재방문|단골|학생|멤버십?|지인|제휴|후기|리뷰|얼리\s?버드|사전\s?예약)(?:\s?(?:할인|특별|우대|이벤트))?\s?(?:가(?![가-힣])|가격|요금|할인가)/;
/* 「월요일부터 금요일까지」, 「평일 내내」는 일주일에 다섯 번이다 */
const weekly = text => { const m = /([월화수목금토일])(?:요일|욜)?\s?(?:부터|에서|[~-])\s?([월화수목금토일])(?:요일|욜)?\s?까지/.exec(text); return m ? ((SEVEN.indexOf(m[2]) - SEVEN.indexOf(m[1]) + 7) % 7) + 1 : /평일\s?(?:내내|마다|매일)/.test(text) ? 5 : 0; };
const STAY = /(?<![\d.~-])1\s?(박|일(?!반|단|체|시)|개월|달|주(?!년|문|차)|회|번|평(?!일)|곡|컷|시간|폭)(?![가-힣]*(?:이상|이하|이내|까지))/;
/* 「어른 넷 아이 둘이요」, 「여섯 식구예요」, 「친구 셋이랑 저요」처럼 「명」 없이 말한 사람 수를 「총 6명」으로 적어 둔다. 사람 수로 값이 갈리는 가게에서만이다 */
const HEAD_PRICED = /\d\s?(?:인|명)\s?(?:기준|까지|이하|이내|이상|초과|추가)|인원\s?추가|기준\s?인원|(?<!\d)1\s?(?:인(?!용|분)|명)|인당|명당/;
function headTotal(raw, table) {
  if (!table.rows.some(r => HEAD_PRICED.test(inDigits(r)))) return raw;
  const t = inDigits(raw), more = (re, by) => { const m = re.exec(t); return m ? by(m) : 0; }; if (/(?:총|모두|전부|합쳐서?|합해서?|도합|다\s?해서)\s?\d+\s?(?:명|인|분|사람)/.test(t)) return raw;
  const parts = groupsOf(t.replace(/(\d)에(?=\s)/g, '$1이고')), END = '(?=이?요|이에요|예요|입니다|이고|인데|[,.!?~]|\\s|$)';
  const n = (parts.length > 1 && parts.reduce((a, b) => a + b, 0)) || more(new RegExp(`(?:총|모두|합쳐서?|합해서?|도합|다\\s?해서)\\s?(\\d+)(?=이?요|이에요|예요|입니다)`), m => Number(m[1])) || more(/부모님\s?(\d)\s?(?:분|명)?(?:이?랑|하고|과)\s?(?:저희|우리)\s?(\d+)/, m => Number(m[1]) + Number(m[2])) || more(/(?:친구|언니|동생|직원|동료|지인|아이|애)(?:들)?\s?(\d+)(?:\s?명)?(?:이?랑|하고|과)\s?(?:저|나)(?=요|예요|이에요|까지|[,.!?\s]|$)/, m => Number(m[1]) + 1) || more(/(\d+)\s?(?:식구|이서)(?!\s?중)/, m => Number(m[1])) || more(new RegExp(`(?:식구|가족)(?:들)?(?:[이가은는]|\\s?수[는가]?)?\\s(?:총\\s?|모두\\s?)?(\\d+)${END}`), m => Number(m[1])) || (/\d\s?(?:명|인(?![가-힣])|사람|분)/.test(t) ? 0 : more(/(?<![가-힣])(?:친구|언니|누나|엄마|어머니|아빠|동생|남편|아내|딸|아들)(?:이?랑|하고)\s?(?:저|나)(?:랑|하고)?(?=요|예요|이에요|[,.!?]|$)/, () => 2));
  return n > 1 ? `${raw} 총 ${n}명` : raw;
}
/* 손님이 말한 기간을 한 가지 꼴로 맞춘다. 「3일로 할까 하다가 하루만」, 「하루는 짧아서 3일로」의 앞말은 물린 것이고, 「3박 4일」은 표가 며칠로 적혔으면 나흘이다. 「3일이요」는 사흘이지만 「3일 대여해서 4일에 반납」, 「3일 대여할게요 하루요」의 3일은 날짜다 */
const SPAN_SAID = '(?:(?<![\\d.])\\d+\\s?(?:박(?!스)|일(?!요)|주일?|개월|달)|하루|이틀|사흘|나흘|닷새|엿새|이레|일주일|열흘|보름|한\\s?달)(?!\\s?(?:전(?!체|부)|뒤|후))', WAVERED = new RegExp(`${SPAN_SAID}(?:간|동안)?\\s?(?:정도\\s?)?(?:[은는만]?\\s?(?:너무\\s?|좀\\s?)?(?:짧|길|부족|모자라|빠듯)[가-힣]*|말고|(?:으?로|만|을|를)?\\s?(?:빌릴까|빌리려|할까|하려|쓸까|쓰려|생각|고민)[가-힣]*(?:\\s(?:하|했|고)[가-힣]*)?(?=[^\\n]*?${SPAN_SAID}))`, 'g');
function spanText(raw, table) {
  const lent = table.lines.filter(x => LENDING.test(x.text)), text = raw.replace(WAVERED, ' ').replace(/(?<![\d.])(\d+)\s?박\s?(\d+)\s?일(?!요)/g, (all, n, d) => (table.rows.some(r => /\d\s?박\s?\d+\s?일/.test(r)) ? all : table.rows.some(r => /\d\s?박(?!스)/.test(r)) ? `${n}박` : lent.length ? `${d}일간` : all));
  return text.replace(/(?<![\d월./-]\s?)(\d{1,2})\s?일(?=\s?(?:이?요|이면|대여|빌[리려릴]|렌탈|렌트|동안|정도|할게|로\s?(?:할|하[고려]|빌|바[꿀꿔])))/g, (all, n, at) => {
    const before = text.slice(0, at), after = text.slice(at + all.length); if (!lent.length) return all;
    return /(?:달|이나)\s?$/.test(before) || /^[^.\n]{0,14}\d\s?일(?:에|날)?\s?(?:반납|돌려)/.test(after) || new RegExp(`${SPAN_SAID.replace('일(?!요)', '일간')}`).test(`${before} ${after}`) ? `${n}일자` : lent.some(x => new RegExp(`(?<!\\d)${n}\\s?일`).test(x.text)) ? `${n}일간` : all;
  });
}
/* 빌리는 날 수. 「2박 3일」은 둘로 읽혀 견주지 않는다 */
const lentFor = t => [...inDigits(t).matchAll(/(?<![\d.]|월\s?)(\d+)\s?(박(?!스)|일간|일(?=\s?(?:동안|빌|대여|렌탈|렌트|이용|쓸|쓰|사용|정도|이?요|만|$)|로\s?(?:할|하[고려]|바[꿀꿔]|빌))|주(?!년|차|문|말)|개월|달|(?<!\d{3}\s?)년(?![가-힣]))|보름|열흘|(?<![가-힣])일\s?년(?![가-힣])|반\s?년/g)].flatMap(m => (m[0] === '보름' ? [14, 15] : m[0] === '열흘' ? [10] : /반/.test(m[0]) ? [180, 182] : m[2] === '년' || !m[2] ? [360 * (m[1] || 1), 365 * (m[1] || 1)] : [m[1] * ({ 주: 7, 개월: 30, 달: 30 }[m[2]] || 1)]));
/* 손님이 그 단위로 말한 수. 「3일」은 「3일 동안」, 「3일 빌릴게요」라고 했을 때만 기간이다. 「두 번째」, 「세 시간 뒤」는 아니다 */
const SEVEN = '일월화수목금토', MONTHS = '(?:달|개월)(?!\\s?(?:전|뒤|후(?![가-힣]*불)|이후|있다|된|됐|되었|되는|째|차(?![가-힣])|짜리|아기|아이|아가|강아지|고양이))', staysIn = (text, unit) => {
  const like = { 일: '일(?=\\s?(?:간|동안|대여|빌|렌탈|쓸|사용|치|정도|이요|이에요|씩))', 회: '(?:회|번(?![째호지]))', 번: '(?:회|번(?![째호지]))', 달: MONTHS, 개월: MONTHS, 주: '주(?=\\s?(?:간|동안|정도|치|만|이?요|이에요|구독|이용|대여|빌|등록|신청))', 평: '평(?!일)', 박: '박(?!스)' }[unit] || unit;
  // 「금요일부터 일요일까지」, 「5일부터 7일까지」는 두 밤, 사흘이다
  const spans = /^[박일]$/.test(unit) ? [...text.matchAll(/([월화수목금토일])(?:요일|욜)?\s?(?:부터|에서|[~-])\s?(?:[가-힣]{1,3}\s)?([월화수목금토일])(?:요일|욜)/g)].map(m => (SEVEN.indexOf(m[2]) - SEVEN.indexOf(m[1]) + 7) % 7 || 7).concat([...text.matchAll(/(?<!\d)(\d{1,2})\s?일?\s?(?:부터|에서|[~-])\s?(?:\d{1,2}\s?월\s?)?(\d{1,2})\s?일(?![가-힣]*(?:간|동안))/g)].map(m => m[2] - m[1]).filter(n => n > 0)).map(n => n + (unit === '일' ? 1 : 0)) : [];
  if (spans.length) return spans;
  return unit === '시간' ? minutesIn(text).map(m => m.n / 60).filter(n => Number.isInteger(n)) : [...text.matchAll(new RegExp(`(?<![\\d./월-]|월\\s)(\\d+(?:\\.\\d+)?)\\s?${like}`, 'gi'))].map(m => Number(m[1]));
};
/* 물건이 아니라 일에 붙는 돈을 값 줄로 적은 것. 손님이 그 말을 했을 때만 함께 고른다 */
const SERVICE = /출장|배송|택배|배달|퀵|운송|수거|폐기|보증금|예약금|계약금|수수료|대관|주차|(?:디자인|시안|편집|설치|철거)\s?비/;
/* 표의 어느 줄에든 그 호수에 붙여 적은 인원과 크기. 「1호 2~3인용(지름 14cm), 2호 5~6인용」은 뒤의 것이, 「15cm 1호, 18cm 2호」는 앞의 것이 그 호수의 것이다 */
function serves(table, ho) {
  return [...table.lines.map(x => x.text), ...table.rules.map(x => x.words)].flatMap(t => {
    const names = [...t.matchAll(/(\d+)\s*호(?!수)|미니|도시락/g)], sizes = [...t.matchAll(SIZE)];
    if (!names.length || !sizes.length) return [];
    const ahead = sizes[0].index < names[0].index, owner = s => (ahead ? names.find(m => m.index > s.index) : names.findLast(m => m.index < s.index)) || (names.length === 1 ? names[0] : null);
    return sizes.filter(s => { const m = owner(s); return m && (m[1] ? Number(m[1]) : m[0]) === ho; }).map(s => [Number(s[1]), Number(s[2] || s[1])]);
  });
}
const servedBy = (table, ho, said) => serves(table, ho).some(([low, high]) => said.sizes.some(([a, b]) => low <= b && high >= a));
/* ── 산 길이, 횟수, 넓이, 무게로 적은 문턱 ── 「3개월 이상 등록 시 10% 할인」, 「연박 할인」, 「20평 이상 별도 견적」, 「5시간 이상 시간당 8,000원」. 낱개로 센 문턱(「30장 이상」)은 RANGES가 읽는다.
   「장기 대여」처럼 얼마부터인지 적지 않은 것은 석 달, 네 주, 이레, 네 밤부터로 본다. 「1m 이하」, 「8평 미만」은 물건의 크기라 widths가 보고, 「10평 이하는 별도 견적」처럼 규칙으로 적은 것만 여기서 본다 */
const SPANNED = { 달: '개월|달', 박: '박(?!스)', 시간: '시간', 일: '일(?!반|단|요)', 주: '주일?(?!년|문|차|말)', 회: '회|번(?!째)', 곡: '곡', 컷: '컷', 건: '건(?!물|강|조)', 쪽: '쪽|페이지', 평: '평(?!일)', kg: 'kg|키로|킬로', m: 'm(?![a-z²2])|미터', 집: '가구(?!점|류)|세대|집(?!\\s?(?:안|에|기|밥|들이|앞|근처))', 층: '층(?!고|짜리)', cm: 'cm|센치|센티', km: 'km|킬로미터|키로미터', 세: '세(?![트탁차대개로미면])|살(?![짝색구])', 분: '분', 자: '글자(?!체)|자(?![리녀매동재격세료금전루])', 명: '명(?!함)|인(?![분용치조원])' };
/* 층, 길이, 거리, 나이, 분, 글자 수는 산 만큼 더해지지 않는다. 규칙에 문턱으로 적혔을 때만 손님이 말한 수 하나하나와 견준다. 길이는 mm, cm, m를 맞추어 보고 「가로 40 세로 60」도 cm로 읽는다 */
const MEASURED = /^(?:층|cm|km|세|분|자)$/, lengthsIn = (text, unit) => [...text.matchAll(/(\d+(?:\.\d+)?)(?:\s?[x×*]\s?(\d+(?:\.\d+)?))?\s?(mm|cm|센[치티]|m(?![a-z²2])|미터)|(?:가로|세로|높이|길이|폭|너비|지름)[가-힣]{0,2}\s?(\d+(?:\.\d+)?)(?!\s?[\d.x×*a-z]|\s?(?:센|미터|폭|개|장))/gi)].flatMap(([, a, b, u = 'cm', bare1]) => [a, b, bare1].filter(Boolean).map(n => Number(n) * (/^mm/i.test(u) ? 0.1 : /^(?:m|미터)$/i.test(u) ? 100 : 1) / (unit === 'm' ? 100 : 1)));
const SPENT = /^(?:달|박|시간|일|주)$/, LONG_STAY = { 달: 3, 주: 4, 일: 7, 박: 4 }, spanAt = Object.entries(SPANNED).map(([unit, say]) => [unit, new RegExp(`(?<![\\d.,~–-])(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${say})\\s*(?:(이상|부터|초과|넘[는게으어]|↑|~(?!\\s*\\d))|(이하|미만)|(?:[가-힣]{2,4}\\s?)?(?:시(?![가-힣])|하면|하시면))`, 'gi')]);
const stepsOf = (words, rule) => {
  const t = inDigits(words).replace(/연박/g, '2박 이상'), found = spanAt.flatMap(([unit, re]) => [...t.matchAll(re)].filter(m => (rule || !(MEASURED.test(unit) || unit === '명')) && (!m[3] || rule || !/^(?:평|kg|m)$/.test(unit))).map(([, n, up, down]) => ({ unit, min: down ? 0 : number(n), over: /초과|넘/.test(up || ''), max: down ? number(n) : Infinity, under: down === '미만' })));
  return found.length || !/장기\s?(?:대여|렌탈|이용|등록|투숙|숙박|대관|계약|수강|예약|고객)/.test(t) ? found : Object.entries(LONG_STAY).map(([unit, min]) => ({ unit, min, max: Infinity }));
};
/* 손님이 그 단위로 얼마나 사는지. 때는 「의자 열 개 하루」처럼 개수와 다를 수 있어 손님이 말한 수를 먼저 보고, 나머지는 산 것끼리 더한다. 알 수 없으면 빈 묶음이다 */
function spansIn(unit, bought, { said, units }, rule) {
  const each = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:${SPANNED[unit]})|(?:^|[\\s(])(?:${SPANNED[unit]}${unit === '달' ? '|매?월(?=$|[\\s)])' : ''})(?:\\s?(?:당|마다|기준)|(?<=월))`, 'i');
  const limit = spanAt.find(([u]) => u === unit)[1], own = bought.flatMap(x => { const m = each.exec(inDigits(x.text).replace(limit, ' ')); return m ? [number(m[1] || '1') * x.count] : []; }), sum = own.length ? [own.reduce((a, b) => a + b, 0)] : [];
  const told = unit === '시간' ? said.minutes.map(m => m / 60) : unit === '분' ? said.minutes : unit === '명' ? [crowd(said)].filter(Boolean) : /^c?m$/.test(unit) ? lengthsIn(said.text, unit) : staysIn(said.text, unit === 'km' ? '(?:km|[킬키]로(?!그램))' : /^(?:kg|쪽|집|층|세|자)$/.test(unit) ? `(?:${SPANNED[unit]})` : unit);
  if (MEASURED.test(unit)) return told.length ? told : bought.flatMap(x => (unit === 'cm' ? lengthsIn(inDigits(x.text), unit) : staysIn(inDigits(x.text), `(?:${SPANNED[unit]})`)));
  if (!SPENT.test(unit)) return sum.length ? sum : told.length ? told : /^[회곡컷건]$/.test(unit) ? [units] : [];
  // 달이나 박을 입에 올리지 않은 손님은 한 번을 산다
  if (!sum.length && !told.length) return !rule || /열흘|보름|[일\d]\s?주일|장기/.test(said.text) ? [] : [1];
  return sum.length && (!told.length || told.includes(sum[0])) ? sum : /씩/.test(said.text) ? [...told, ...sum] : told;
}
const unstep = words => spanAt.reduce((t, [, re]) => t.replace(re, ' '), inDigits(words));
/* 「엘리베이터 없는 3층 이상」, 「계단 이용 시」는 걸어서 올라가야 할 때만 드는 돈이다. 손님이 엘리베이터가 있다고 했으면 true, 없다거나 계단이라고 했으면 false, 말하지 않았으면 undefined다 */
const LIFT = '(?:엘리베이터|엘레베이터|엘베|승강기)', ON_FOOT = new RegExp(`${LIFT}[가-힣]{0,2}\\s?(?:없|미|불|안\\s)|계단`), lifted = text => { const m = new RegExp(`${LIFT}([^.,!?\\n]{0,12})`).exec(text)?.[1]; return /없|안\s|못|불가|고장|점검/.test(m) ? false : /있|가능|이용|사용|타|돼|됩/.test(m) ? true : /계단/.test(text) ? false : undefined; };
/* 그 문턱에 드는 주문인지. 문턱이 없거나 얼마나 사는지 모르면 undefined다 */
function reach(words, bought, all, rule) {
  const known = stepsOf(words, rule).map(s => [s, spansIn(s.unit, bought, all, rule && s.max === Infinity)]).filter(([, ns]) => ns.length);
  return known.length ? known.some(([s, ns]) => ns.some(n => (s.over ? n > s.min : n >= s.min) && (s.under ? n < s.max : n <= s.max))) : undefined;
}
/* 「평당 12,000원 (최소 20평)」, 「1kg 28,000원 (최소 2kg 주문)」, 「1박 90,000원 (최소 2박)」에 적힌 가장 적은 만큼 */
const LEAST_BY = /최소\s*(?:주문|이용|예약|대여|촬영|수량|시간|인원)*\s*[:：]?\s*(\d[\d,]*(?:\.\d+)?)\s*(평(?!일)|헤베|㎡|m(?![a-z²2])|미터|cm|센치|센티|마(?![가-힣])|kg|키로|킬로|g(?![a-z])|그램|글자|자(?![가-힣])|회|번|박(?!스)|일|주(?![가-힣])|개월|달|시간|분|곡|컷|쪽|페이지|건)/i;
const scant = (text, count) => {
  const m = LEAST_BY.exec(inDigits(text)); if (!m) return false;
  const unit = m[2].toLowerCase(), one = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${HEFT[unit] && !/^[마평]$/.test(unit) ? 'kg|키로|킬로|그램|g|cm|센치|센티|m|미터' : esc(unit)})(?![a-z가-힣]*(?:이상|부터))`, 'i').exec(inDigits(text).replace(LEAST_BY, ' ')), heft = u => HEFT[u] || 1;
  return count * (one ? number(one[1]) * heft(one[2].toLowerCase()) : heft(unit)) < number(m[1]) * heft(unit);
};
/* 「명함 200매」, 「스티커 (100장 기준)」처럼 제목에 적은 묶음의 수. 그 아래에 적은 값은 하나 값이 아니라 그만큼의 값이다 */
const HEAD_LOT = /(?<![\d,.~–-]|[~–-]\s)(\d[\d,]*)\s*(?:장|매|부|개(?!월)|권|자루|병|벌)\s*(?:기준|가격|단위|묶음|세트|당)?\s*(?:가격|금액|요금)?\s*[)\]]?\s*$/;
const headLot = (table, line) => { const t = inDigits(head(table, line.n)), m = /최소|최대|이상|이하|부터|까지|한정|선착|하루|매일|미만/.test(t) ? null : HEAD_LOT.exec(t); return m && number(m[1]) > 1 && !PER.test(line.text) && !countsIn(inDigits(table.rows[line.n - 1].split(' = ')[0])).length ? number(m[1]) : 0; };
/* 「PT 10회 600,000원」, 「헬스 3개월 180,000원」에 든 횟수와 기간. 손님이 말한 같은 수를 개수로 또 곱하지 않는다 */
const TERM = /(?<![\d.,~–-])(\d+)\s*(회|번|개월|달|주|일|박)(?!차|째|당|\s*(?:이상|이하|이내|미만|초과|부터|까지|마다|전|후)|[가-힣]*당)/g, TERMS = { 회: '회|번', 번: '회|번', 개월: '개월|달', 달: '개월|달' };
const twice = (text, count, said) => !/(?:회|번)\s?당(?![가-힣])/.test(text) && [...outside(text).matchAll(TERM)].filter(m => Number(m[1]) > 1).some(([, n, unit]) => { const like = new RegExp(`^\\s?(?:${TERMS[unit] || unit})(?!에)`), at = said.things.concat(staysIn(said.text, unit).map(k => ({ n: k, after: unit }))); return at.some(x => x.n === count && like.test(x.after)) && !at.some(x => (x.n === count && !like.test(x.after)) || x.n === count * Number(n)); });
/* 「반찬세트 A」와 「반찬세트 B」, 「티셔츠 M」과 「티셔츠 L」처럼 글자 하나로만 갈리는 줄. 손님이 다른 줄의 글자를 불렀으면 그 줄이다 */
const MARK = /(?<![A-Za-z\d])([A-Za-z]{1,3})(?![A-Za-z\d])/g, lettersOf = t => [...t.matchAll(MARK)].map(m => m[1].toLowerCase()), called0 = (w, text) => new RegExp(`(?<![A-Za-z\\d])${w}(?![A-Za-z\\d])`, 'i').test(text);
const misread = (line, others, text) => { const mine = lettersOf(bare(line.text)); return mine.length > 0 && !mine.some(w => called0(w, text)) && others.some(x => x.won !== line.won && flat(bare(x.text).replace(MARK, ' ')) === flat(bare(line.text).replace(MARK, ' ')) && lettersOf(bare(x.text)).some(w => !mine.includes(w) && called0(w, text))); };
/* 「컬러로요」라고 했는데 「흑백 출력」을 골랐다. 함께 있을 수 없는 두 말은 다른 줄에 적혀 있지 않아도 견준다 */
const OPPOSED = [[/컬러|칼라/, /흑백/], [/단면/, /양면(?!\s?테이프)/], [/유광/, /무광/], [/(?<!무)타공/, /무타공/], [/왕복/, /편도/], [/소\s?폭/, /광\s?폭/], [/대여|렌탈|렌트|빌리|빌려|빌릴/, /구매|구입|살게|사려|사고\s?싶/]].flatMap(([a, b]) => [[a, b], [b, a]]);
const uttered = (re, t) => [...t.matchAll(new RegExp(re.source, 'g'))].some(m => !dropped(t.slice(m.index + m[0].length), m[0]));
/* 상자나 봉지처럼 물건을 담아 세는 말 */
const BOXED = /^(?:세트|박스|상자|팩|묶음|봉지|통)$/, ADDON_WORK = /각인|자수|이니셜|레터링|포장|인쇄|코팅|큐빅|세팅|손질|클리닉|드라이/;
/* 「STANDARD 90,000원 / 데일리 / 1시간 내외」처럼 등급만 적은 값은 그 아래 설명으로 알아듣는다. 다른 등급의 설명에는 없는 말이나 수를 손님이 했고, 다른 등급에만 있는 것은 말하지 않았을 때다 */
function graded(line, others, said, heard) {
  const rivals = others.filter(x => x.won !== line.won && x.about);
  if (!line.about || !rivals.length) return false;
  const own = x => { const rest = [line, ...rivals].filter(y => y !== x), units = rest.flatMap(y => unitsOf(inlaid(y.about))), words = rest.flatMap(y => nameWords(y.about)); return without(unitsOf(inlaid(x.about)), units).some(saysUnit(said)) || nameWords(x.about).some(w => !words.some(v => v.includes(w) || w.includes(v)) && heard.told(w)); };
  return own(line) && !rivals.some(own);
}
/* 「1회 19,000원 (2027년 20,000원)」과 「2027년 1월 1일부터 20,000원으로 인상됩니다」. 받을 날에 맞는 해의 값을 골랐는지 본다. 맞지 않으면 그 줄의 글이다 */
const YEARLY = /(20\d\d)\s?년도?(?:\s?\d{1,2}\s?월(?:\s?\d{1,2}\s?일)?)?(?:\s?부터)?/, yearOf = t => Number(YEARLY.exec(t)?.[1] || 0), startOf = t => (YEARLY.test(t) ? sinceOf(YEARLY.exec(t)[0]) : '');
function outdated({ table, lines, text }, on, sure) {
  // 날을 정하지 않은 손님이 「2027년에 1회요」라고 했으면 그 해의 값이다. 해 가운데서 바뀌는 값이면 언제인지 알아야 한다
  const saidYear = sure ? 0 : Number(/(?<!\d)(20\d\d)\s?년/.exec(inDigits(text))?.[1] || 0), raise = table.rules.find(r => 'since' in r), from1 = saidYear ? `${saidYear}-01-01` : on, to1 = saidYear ? `${saidYear}-12-31` : on, same = t => flat(t.replace(YEARLY, ' '));
  if (!on || !(raise || table.lines.some(x => yearOf(x.text)))) return '';
  const vague = !sure && /다음\s?달|담\s?달|내년|새해|연초|(?<!\d)\d{1,2}\s?월/.test(inDigits(text));
  for (const n of lines.keys()) {
    const x = table.lines.find(l => l.n === n), y = startOf(x.text), kin = table.lines.filter(o => o !== x && startOf(o.text) !== y && same(o.text) === same(x.text)).map(o => startOf(o.text));
    if (kin.length ? (vague && !saidYear) || y > from1 || kin.some(k => k > y && k <= to1) : raise && !y && (vague || !raise.since || (saidYear ? `${saidYear}-12-31` : on) >= raise.since)) return kin.length ? x.text : raise.words;
  }
  return '';
}
/* 고른 줄을 다른 줄과 가르는 수(1호와 2호, 200장과 400장, 2구와 3구)는 손님 글에도 있어야 한다. 없으면 AI가 짐작한 것이다 */
function unsure(line, count, all) {
  const { table, lines, rows, said, heard, held, picked: rules, text } = all;
  if (line.won == null) return `「${short(line.text)}」은 값표에 값이 하나로 적혀 있지 않습니다.`;
  if (line.from) return `「${short(line.text)}」은 「부터」로 적힌 값이라 사장님이 정해 주셔야 합니다.`;
  // 「도시락 스무 명 먹을 거요」는 도시락 하나가 아니다. 케이크처럼 여럿이 나누는 것은 하나가 맞다
  const eaters = /도시락|정식|백반|식판|뷔페/.test(line.text) && !/\d\s*인/.test(line.text) && /(?<!\d)(\d+)\s?(?:명|분|사람)(?:이서?|[은는의도])?\s?(?:정도|쯤)?\s?(?:이\s)?(?:먹|드실|드시|식사|점심|저녁)/.exec(inDigits(text));
  if (eaters && Number(eaters[1]) > all.units) return '손님이 말한 사람 수와 고른 개수가 다릅니다.';
  const capOf = t => Number(/(?:최대|정원|맥스)\s*(\d+)\s*(?:인|명)/.exec(inDigits(t))?.[1] || 0), cap = capOf(line.text), rooms = x => (PER_HEAD.test(x.text) || perHead(x.text) ? 1 : x.count);
  if (cap && crowd(said) > rows.reduce((a, x) => a + capOf(x.text) * rooms(x), 0)) return `「${short(line.text)}」 값은 손님이 말한 크기에 맞지 않습니다.`;
  // 「기준 4인, 최대 6인」 가게의 열 식구는 더 내고도 못 묵는다
  const caps = cap ? [] : table.rules.map(r => capOf(r.words)).filter(Boolean);
  if (caps.length && crowd(said) > Math.max(...caps) * Math.max(1, rooms({ text: line.text, count }))) return '손님이 말한 사람 수가 적어 두신 최대 인원보다 많습니다.';
  if (scant(line.text, count)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  // 「반 말」, 「한 말 반」이라고 했는데 「1말」이다
  const half = /(?<![가-힣\d])반\s?(말|되|근|판|단|포기|마리|통|박스|상자|봉지|세트)(?=\s|이?[요에]|이랑|[은는을를도만로씩하]|정도|짜리|[,.!?~]|$)|\d\s?(말|되|근|판|단|포기|마리|통|박스|상자|봉지|세트)\s?반(?=\s(?!으로|씩|나눠|잘라)|이?[요에]|이랑|[은을도만]|정도|짜리|[,.!?~]|$)/.exec(inDigits(text)), halved = half && (half[1] || half[2]);
  if (halved && Number.isInteger(count) && new RegExp(`(?<![가-힣])${halved}(?![가-힣])`).test(inDigits(line.text)) && !new RegExp(`반\\s?${halved}|0\\.5`).test(line.text)) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 「커플로 만들고 둘 다 각인이요」의 각인은 둘이다. 함께 고른 것이 둘일 때만이다
  if (count === 2 && ADDON_WORK.test(line.text) && nameWords(line.text).some(heard.told) && /(?<![\d가-힣])2\s?(?:개|명|분|벌|잔|장|쪽|사람)?\s?다(?=\s|[,.!?]|$)/.test(said.text) && rows.some(x => x.text !== line.text && (x.count === 2 || (x.count === 1 && (/(?<!\d)2\s?(?:개|인|명)/.test(inDigits(x.text)) || /커플/.test(x.text)))))) return '';
  const folk = PER_HEAD.test(line.text) || perHead(line.text) ? headcount(said.text) : null;
  if (count > 1 && folk !== null && (Number.isNaN(folk) || lines.size === 1) && count !== folk) return '손님 글에서 개수를 확인하지 못했습니다.';
  if (count > 1 && twice(line.text, count, said)) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 「10회 회당 72,000원」 하나는 한 번 값이다. 「열 번 할게요」에는 열을 곱해야 한다
  const each0 = Number(/(?<![\d.])(\d+)\s?회(?:권)?\s?[(/·,-]?\s?(?:1\s?)?회당/.exec(line.text)?.[1] || 0);
  const turnsIn = t => passesIn(t).filter(([n, unit]) => unit === '회|번' && Number(n) > 1).map(([n]) => Number(n)), myTurns = turnsIn(line.text), theirTurns = said.counted('(?:회|번)').filter(n => n > 1);
  if (myTurns.length && theirTurns.length && !myTurns.some(n => theirTurns.includes(n) || theirTurns.includes(n * count)) && table.lines.some(x => !lines.has(x.n) && turnsIn(x.text).some(n => theirTurns.includes(n)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (count === 1 && each0 > 1 && (said.has(each0) || theirTurns.length) && !/회당|번당|한\s?번(?:에|이|은|치)|1\s?회(?:에|비|가)|한\s?회/.test(text) && !(/(?:한\s?번|1\s?[회번])만/.test(text) && !theirTurns.includes(each0))) return '손님 글에서 개수를 확인하지 못했습니다.';
  const others = table.lines.filter(x => x.n !== line.n), me = flat(line.text), inner = s => [...s.matchAll(/\(([^()]*)\)/g)].map(m => flat(m[1])), ho = Number(HO.exec(bare(line.text))?.[1] || 0), small = /미니|도시락/.exec(line.text)?.[0] || '', shown = pointed(line, others, said, str(text)) || graded(line, others, said, heard);
  // 「딸기 케이크 42,000원」과 「딸기 케이크 2호 52,000원」이 함께 있으면 2호라고 말한 손님만 2호다
  const plainOf = t => flat(bare(t).replace(HO, '')), base = plainOf(line.text), hoOf = x => Number(HO.exec(bare(x.text))?.[1] || 0);
  // 2호까지만 적어 둔 가게의 3호도 이 값이 아니다. 2호부터 따로 적었으면 1호는 이 값으로 본다
  const hos = ho || !base ? [] : others.filter(x => hoOf(x) && x.won !== line.won && plainOf(x.text) === base).map(hoOf), chosen = others.filter(x => lines.has(x.n)).map(hoOf);
  if (hos.length && [...said.ho].some(n => !chosen.includes(n) && n !== Math.min(...hos) - 1)) return '손님이 말한 크기가 값표의 어느 크기인지 적혀 있지 않습니다.';
  if (!shown && others.some(x => (hoOf(x) || ho) !== ho || (ho && !hoOf(x) && x.won !== line.won && plainOf(x.text) === base)) && (ho ? !said.ho.has(ho) : small && said.sizes.length && !heard.told(small))) {
    // 「1호(7인치)」처럼 표의 어느 줄이든 그 크기를 함께 적어 두었으면 센치나 인원으로 찾아도 된다
    if (!servedBy(table, ho || small, said)) return '손님이 말한 크기가 값표의 어느 크기인지 적혀 있지 않습니다.';
  }
  // 「퀸 투매트」라고 했으면 「킹 투매트」도 「퀸 원 매트」도 아니다
  const bed = bedsIn(line.text), slept = bedsIn(said.text), mats = matsIn(said.text), mat = matsIn(line.text);
  if ((bed.length && slept.length && !bed.some(w => slept.includes(w)) && others.some(x => bedsIn(x.text).some(w => slept.includes(w)))) || (mat.length && mats.length && !mat.some(w => mats.includes(w)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「퀸 매트리스 청소요」라고만 한 손님에게 「퀸 원매트」와 「퀸 투매트」 가운데 하나를 짐작했다. 「한 장짜리예요」라고 했으면 투매트가 아니다
  const layers = mat.length ? layersIn(said.text) : [];
  if (layers.length && !mat.some(w => layers.includes(w.slice(-1)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (mat.length && !layers.length && !/(?:원|투)\s?매트|매트(?!리스)[가-힣]{0,2}\s?[12]\s?(?:개|장|겹)/.test(said.text) && others.some(x => x.won !== line.won && !lines.has(x.n) && matsIn(x.text).some(w => !mat.includes(w) && mat.some(m => m.slice(0, -1) === w.slice(0, -1))))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「비데 설치 없이요」, 「설치는 제가 할게요」라는 손님에게 「비데 설치 포함」을 골랐다
  const handed = /(설치|시공|교체|조립|배송|철거)\s?(?:비\s?)?포함/.exec(line.text)?.[1];
  if (handed && (heard.refused(handed) || new RegExp(`(?:제가|저희가|직접|셀프로?|알아서)\\s?(?:[가-힣]{1,5}\\s?)?${handed}(?!\\s?해\\s?주)|${handed}[은는을를]?\\s?(?:제가|저희가|직접|셀프로?|알아서)(?!\\s?해\\s?주)`).test(said.text))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「붙박이장 하나 달아주세요」라는 손님에게 「붙박이장 자재만」을 골랐다
  const partOnly = /(자재|부품|제품|물건|재료)\s?만|(설치|시공|교체|공임)\s?(?:비\s?)?(?:제외|미포함|불포함|없음)/.exec(line.text), whole1 = flat(bare(line.text).replace(partOnly?.[0] || ' ', ' ')).slice(0, 12);
  if (partOnly && whole1 && !/자재|부품|제품만|물건만|재료만|만\s?(?:살|사|구매|구입|주문|필요|주[세시실]|보내)|직접|셀프|(?:설치|시공|교체|공임)[은는이가을를도]?\s?(?:비\s?)?(?:없|안|빼|빠|제외|말고|필요\s?없|제가|저희가|알아서)|제가\s?(?:[가-힣]{1,5}\s?)?(?:설치|시공|교체|달|할)/.test(said.text) && others.some(x => x.won !== line.won && !lines.has(x.n) && flat(x.text).startsWith(whole1.slice(0, Math.max(2, whole1.length))) && !/(자재|부품|제품|물건|재료)\s?만/.test(x.text))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「글씨는 빼 주세요」라고 했는데 「(레터링)」이 붙은 줄을 골랐다. 그 말만 없는 같은 상품이 따로 있다
  const cut0 = nameWords(line.text).filter(heard.refused);
  if (cut0.length && others.some(x => { const its = nameWords(x.text); return x.won !== line.won && !cut0.some(w => its.includes(w)) && its.length > 0 && its.every(w => nameWords(line.text).includes(w)) && nameWords(line.text).every(w => its.includes(w) || cut0.includes(w)); })) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (OPPOSED.some(([a, b]) => a.test(line.text) && !b.test(line.text) && !uttered(a, said.text) && uttered(b, said.text) && ![...rows.filter(r => r.text !== line.text).map(r => r.text), ...rules.map(r => r.words)].some(t => b.test(t)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (!shown && line.about && !nameWords(line.text).some(heard.told) && others.some(x => x.won !== line.won && x.about && !lines.has(x.n) && graded(x, table.lines.filter(y => y !== x), said, heard))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (misread(line, others, text)) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「1:1 10회」와 「2:1 10회」는 손님이 말한 쪽이어야 한다
  const ratios = ratiosIn, pair = ratios(line.text), paired = ratiosSaid(text);
  if (paired.length && !paired.some(r => pair.includes(r)) && (pair.length ? !rows.some(x => ratios(x.text).some(r => paired.includes(r))) || others.some(x => ratios(x.text).some(r => paired.includes(r))) : !rows.some(x => ratios(x.text).some(r => paired.includes(r))) && others.some(x => ratios(x.text).some(r => paired.includes(r))))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「친구랑 둘이 받고 싶어요」라는 손님에게 「2:1」이 따로 있는데 「1:1」을 골랐다
  if (pair.includes('1:1') && !paired.length && !SOLO_COME.test(text) && TWO_COME.test(text) && others.some(x => x.won !== line.won && !lines.has(x.n) && ratios(x.text).includes('2:1'))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 혼자 간다는 손님에게 「커플 케이크 클래스」를 골랐다
  // 「퍼스널컬러 친구랑 둘이요」면 「2인」 값이 따로 있고, 세 명이면 「2인」 값이 아니다
  if (count < 3 && perHead(line.text) && TWO_COME.test(text) && others.some(x => !lines.has(x.n) && x.won !== line.won && /(?<!\d)2\s?인(?![용분치승])|커플/.test(x.text) && nameWords(line.text).every(w => flat(x.text).includes(flat(w))))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  const seats = Number(/(?<![\d~–-]\s?)([2-9]|1\d)\s?인(?![용분치승]|\s?(?:이상|이하|이내|까지|부터|기준|추가|초과|[~–-]))/.exec(inDigits(line.text))?.[1] || 0);
  if (seats && rows.every(x => x.text === line.text || !/\d\s?(?:인|명)/.test(inDigits(x.text))) && !rules.some(r => MORE_HEAD.test(r.words) || PER_HEAD.test(r.words)) && crowd(said) > seats * count) return `「${short(line.text)}」 값은 손님이 말한 크기에 맞지 않습니다.`;
  if (GROUPED.test(line.text) && !(/개인/.test(line.text) && heard.told(flat(GROUPED.exec(line.text)[0]))) && SOLO_COME.test(text) && others.some(x => x.won !== line.won && !GROUPED.test(x.text))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「영한 번역」과 「한영 번역」은 옮기는 쪽이 거꾸로다
  if (/번역/.test(`${line.text} ${head(table, line.n)}`) && !/통역/.test(line.text)) { const [from, to] = tongues(line.text), [has, wants] = tongues(text); if (from && to && ((wants && wants !== to) || (has && has !== from))) return `「${short(line.text)}」이 손님이 말한 번역 방향과 맞는지 확인해 주세요.`; }
  // 「큰 방 23,000원」과 「넓은 자리(큰 방) 21,000원」처럼 같은 이름의 값이 둘이면 어느 쪽인지 정할 수 없다
  if (others.some(x => x.won !== line.won && (flat(x.text) === me || inner(x.text).includes(me) || inner(line.text).includes(flat(x.text))))) return `「${short(line.text)}」의 값이 값표에 두 가지로 적혀 있습니다.`;
  // 「액자 (9x13cm)」와 「액자 (13x18cm)」는 괄호 속만 다르다. 손님이 그 속의 수나 말을 했어야 한다. 「(기본)」은 말하지 않아도 된다
  const insides = t => [...t.matchAll(/\(([^()]*)\)/g)].map(m => m[1]).join(' '), mineIn = insides(line.text), nearly = shown || line.min || line.max || !mineIn || /기본|일반|보통/.test(mineIn) ? [] : others.filter(x => x.won != null && x.won !== line.won && !x.min && !x.max && flat(bare(x.text)) === flat(bare(line.text)));
  const fitted = t => widths(inDigits(t)).some(w => saidIn(said, w[2]).some(n => inside(w, n)));
  // 「오브 풍선 (40cm)」과 「오브 풍선 (40cm) (레터링)」에서 글씨를 말하지 않았거나 뺀 손님은 앞의 것이다
  const plainer = theirs => { const more = nameWords(theirs).filter(w => !nameWords(mineIn).includes(w)); return more.length > 0 && !more.some(w => heard.like(w) && !heard.refused(w)) && nameWords(mineIn).every(w => nameWords(theirs).includes(w)) && String(numbers(inDigits(theirs))) === String(numbers(inDigits(mineIn))) && numbers(inDigits(mineIn)).every(said.has); };
  if (!nearly.every(x => { const theirs = insides(x.text), nums = numbers(inDigits(theirs)), words = nameWords(theirs); return plainer(theirs) || papersIn(mineIn).some(p => !papersIn(theirs).includes(p) && papersIn(said.text).includes(p)) || numbers(inDigits(mineIn)).some(n => !nums.includes(n) && said.has(n)) || nameWords(mineIn).some(w => !words.includes(w) && heard.like(w)) || (fitted(mineIn) && !fitted(theirs)); })) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 제목만 다른 같은 이름의 값(「물레 반」과 「손빚기 반」의 「한 달」)은 그 제목이나 그 아래 설명에만 있는 말을 손님이 했어야 한다
  const own0 = line.base ? nameWords(line.near) : [], rivals = line.base ? others.filter(x => x.base === line.base && x.won !== line.won) : [];
  // 「1:1 개인레슨」과 「1:1 프리미엄 개인레슨」에서 프리미엄을 말하지 않은 손님은 앞의 것이다
  const humbler = x => { const its = nameWords(x.top), my = nameWords(line.top), more = its.filter(w => !my.includes(w)); return more.length > 0 && my.every(w => its.includes(w)) && my.some(heard.like) && !more.some(heard.like); };
  const innerTop = x => syllables(line.top).some(w => !syllables(x.top).includes(w) && saidInner(w, nameWords(line.text), said.text));
  if (!shown && !rivals.every(x => { const theirs = nameWords(x.near), nums = numbers(outside(x.top)); return offRatio(x, text) || humbler(x) || innerTop(x) || own0.some(w => !theirs.some(m => m.includes(w)) && heard.like(w)) || numbers(outside(line.top)).some(n => !nums.includes(n) && said.has(n)); })) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「짐 11kg ~ 14kg」은 손님이 말한 무게가 그 사이여야 한다. 14kg이 두 줄에 걸치면 어느 값인지 정할 수 없다
  // 「3~4시간 소요」는 걸리는 시간을 알려 준 것이다. 「1호 4~6인」을 콕 집은 손님에게 몇 명이 먹는지로 따지지 않는다
  const mineWide = bandOf(line, table.lines), wide = mineWide.length === 1 && !/(?:초과|넘는).{0,8}(?:마다|당)/.test(line.text) && !(/^(?:분|시간)/.test(mineWide[0][2]) && /소요|걸[리려립]|완성/.test(line.text)) && !((ho || shown) && /^(?:명|인분)/.test(mineWide[0][2])) ? mineWide[0] : null, spokenIn = wide ? [...saidIn(said, wide[2]), ...(wide[2] === CROWD && crowd(said) ? [crowd(said)] : [])] : [], heavy = spokenIn.filter(n => inside(wide, n));
  // 「2-4kg」, 「3에서 5평 사이」처럼 폭으로 말한 크기의 두 끝이 한 줄에 들지 않으면 어느 값인지 정할 수 없다
  if (wide && [...inDigits(said.text).matchAll(new RegExp(`(?<![\\d.])${NUMBER}\\s*(?:${wide[2]})?\\s*(?:[~–-]|에서|이나|또는|아니면)\\s*${NUMBER}\\s*(?:${wide[2]})`, 'gi'))].some(m => Number(m[1]) < Number(m[2]) && inside(wide, Number(m[1])) !== inside(wide, Number(m[2])) && !(Math.abs(wide[0] - Number(m[1])) < 0.01 && wide[1] === Number(m[2])))) return '손님이 말한 크기가 값표의 두 줄에 걸쳐 있어 확인이 필요합니다.';
  if (wide && spokenIn.length && (!heavy.length || (wide[2] === CROWD && lines.size === 1 && !inside(wide, crowd(said))))) return `「${short(line.text)}」 값은 손님이 말한 크기에 맞지 않습니다.`;
  if (heavy.length && heavy.every(n => others.some(x => x.won !== line.won && unsized(x.text) === unsized(line.text) && bandOf(x, table.lines).some(w => w[2] === wide[2] && inside(w, n))))) return '손님이 말한 크기가 값표의 두 줄에 걸쳐 있어 확인이 필요합니다.';
  if (!letters(line.text, count, said)) return `「${short(line.text)}」은 손님이 글자 수를 말하지 않아 몇 글자인지 확인이 필요합니다.`;
  // 한 글자 이름을 골랐는데 그 말이 없거나, 고른 줄의 이름은 없고 다른 줄의 한 글자 이름만 들렸다. 「차 가져가도 되나요」, 「회의」처럼 다른 뜻이 흔한 말로는 보지 않는다
  const solo = loneOf(line.text), called = w => saidLone(w, said.text), quiet = !shown && (solo.length ? (!solo.some(called) && others.some(x => !solo.some(w => bare(x.text).includes(w)))) || others.some(x => { const theirs = loneOf(x.text), a = solo.filter(w => !theirs.includes(w)); return x.won !== line.won && !lines.has(x.n) && a.length > 0 && !a.some(called) && theirs.some(called); })
    : nameWords(bare(line.text)).length > 0 && !nameWords(line.text).some(heard.like) && others.some(x => !x.from && !lines.has(x.n) && x.won !== line.won && loneOf(x.text).some(w => GOOD.test(w) && !/[차회면김국손발팔등턱코]/.test(w) && saidLone(w, said.text))));
  // 「한 시간 볼게요」라고 했는데 「1시간 50,000원」을 두고 「30분 30,000원」을 골랐다
  const spanOf = t => { const all = minutesIn(outside(t)); return all.length === 1 && !lap(t) && !/이상|이하|미만|이내|초과|소요/.test(t) ? all[0].n : 0; }, mySpan = spanOf(line.text), restOf = t => flat(outside(t).replace(TIMES, ' '));
  if (mySpan && said.minutes.length && !said.minutes.includes(mySpan) && others.some(x => x.won !== line.won && !lines.has(x.n) && spanOf(x.text) !== mySpan && said.minutes.includes(spanOf(x.text)) && restOf(x.text) === restOf(line.text))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「캠코더 대여 일주일」을 골랐는데 손님은 열흘이나 한 달을 빌린다
  const nights = x => /\d\s?박/.test(x.text) && !/이상|연박|추가|연장|박\s?당/.test(x.text), lent = LENDING.test(line.text) || !nameWords(line.text).length || (nights(line) && others.some(x => nights(x) && nameWords(x.text).join() === nameWords(line.text).join())) ? lentFor(line.text) : [], lends = lent.length ? lentFor(text) : [];
  if (lends.length && !lends.some(d => d === lent[0] || (d > lent[0] && d % lent[0] === 0 && count % (d / lent[0]) === 0 && !others.some(x => lentFor(x.text)[0] === d && nameWords(x.text).every(w => nameWords(line.text).includes(w)))))) return `「${short(line.text)}」 값이 손님이 빌리는 기간에 맞는지 확인해 주세요.`;
  // 「타이어 튜브 동시교환」은 둘 다 청했을 때의 값이다
  if (/동시\s?(?:교체|교환|설치|시공)/.test(line.text) && nameWords(line.text).some(w => !/동시|교체|교환|설치|시공/.test(w) && !heard.told(w) && others.some(x => nameWords(x.text).includes(w)))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  if (quiet || otherKind(line, all) || mistaken(line, count, all) || (!shown && !bed.some(w => slept.includes(w)) && untold(line, count, all))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「회원가」, 「현금가」, 「첫 방문가」는 그런 손님에게만 파는 값이다. 손님이 그렇다고 했어야 한다
  const member = MEMBER.exec(line.text)?.[1] || FIRST_TIME.exec(line.text)?.[0], plainName = nameWords(line.text.replace(MEMBER, ' ').replace(FIRST_TIME, ' ').replace(/비\s?회원\s?(?:가(?![가-힣])|가격|요금)?/, ' '));
  const notMine = w => [...text.matchAll(new RegExp(esc(flat(w)), 'g'))].some(m => NOT_YET.test(text.slice(0, m.index)) || NOT_SO.test(text.slice(m.index + m[0].length)) || NOT_DONE.test(text.slice(m.index + m[0].length)));
  if (member && (!heard.like(member.replace(/\s/g, '')) || notMine(member)) && others.some(x => x.won !== line.won && (!MEMBER.test(x.text) || /정가|정상가|일반가/.test(x.text)) && (Math.abs(x.n - line.n) === 1 || plainName.every(w => nameWords(x.text).includes(w))))) return `「${short(line.text)}」에 드는 손님인지 확인해 주세요.`;
  // 회원이라는 손님에게 「외부 세차 회원가 27,000원」이 따로 있는데 「외부 세차 32,000원」을 골랐다
  const insider = !member && others.find(x => { const m = MEMBER.exec(x.text), names = m ? nameWords(x.text.replace(MEMBER, ' ')) : []; return m && x.won != null && x.won !== line.won && !lines.has(x.n) && heard.told(flat(m[1])) && !heard.refused(flat(m[1])) && !notMine(m[1]) && (names.length ? names.every(w => plainName.includes(w)) && plainName.every(w => names.includes(w)) : x.n > line.n) && String(unitsOf(x.text)) === String(unitsOf(line.text)); });
  if (insider) return `「${short(insider.text)}」에 드는 손님인지 확인해 주세요.`;
  // 처음 간다는 손님에게 「첫 방문 60분 50,000원」이 따로 있는데 「60분 70,000원」을 골랐다
  const newcomer = !FIRST_TIME.test(line.text) && AS_FIRST.test(text) && others.find(x => { const its = x.text.replace(FIRST_TIME, ' '), names = nameWords(its); return FIRST_TIME.test(x.text) && x.won != null && x.won !== line.won && !lines.has(x.n) && String(unitsOf(its)) === String(unitsOf(line.text)) && (names.every(w => plainName.includes(w)) || plainName.every(w => names.includes(w))); });
  if (newcomer) return `「${short(newcomer.text)}」에 드는 손님인지 확인해 주세요.`;
  // 「유리 세척하고 덮개 세척은 빼 주세요」의 세척은 두 줄에 다 있는 말이라 덮개를 청한 근거가 아니다
  const words = nameWords(line.text), core = nameWords(bare(line.text)), alone = core.filter(w => !rows.some(x => x.text !== line.text && nameWords(x.text).includes(w))), names = alone.length ? alone : core;
  if ((names.length > 0 && names.filter(heard.gone).length * 2 >= names.length && !(alone.length ? alone : words).some(heard.told)) || (lines.size > 1 && SERVICE.test(line.text) && !words.some(heard.like))) return `손님이 「${short(line.text)}」을 청했는지 손님 글에서 확인하지 못했습니다.`;
  if (!shown) for (const x of others) if (x.won !== line.won && frame(x.text) === frame(line.text)) {
    const heardAs = CHOICES.map((g, i) => leanTo(g, all.lean[i], line, x, str(text), all)).filter(n => n !== null);
    if (heardAs.length && (heardAs.includes(-1) || !heardAs.includes(1))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  }
  // 「이름표 (최소 200매) 17,000원」은 200매 한 묶음의 값이다. 손님이 그 수나 그 몇 배를 말했어야 한다
  const bundle = line.min > 1 && count < line.min && /최소/.test(line.text) && !PER.test(line.text);
  if (bundle && !said.has(line.min) && !said.has(line.min * count)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  if (!bundle && (line.min || line.max)) {
    const most = count > 1 ? count : said.most || count;
    if (most < (line.min || 0) || most > (line.max || Infinity)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
    // 「수건 100장 이상 3,200원」은 한 장 값이다. 백 장을 말한 손님의 답이 하나면 개수를 빠뜨린 것이다
    if (count === 1 && said.most > 1 && !heard.counts(line.n).some(x => x.n === 1) && (PER.test(line.text) || others.some(x => (x.min || x.max) && x.won !== line.won && tierRoot(x.text) === tierRoot(line.text) && (x.min || 0) < (line.min || 0) === x.won > line.won))) return '손님 글에서 개수를 확인하지 못했습니다.';
  }
  // 「연습실 시간당 10,000원, 5시간 이상 시간당 8,000원」처럼 산 길이나 횟수로 갈리는 값은 손님이 산 만큼에 맞는 줄이어야 한다. 이름 없이 문턱만 적은 줄은 바로 위 상품의 것이다
  const bought = [{ text: line.text, count }], step = reach(line.text, bought, all), from = Math.max(0, ...stepsOf(line.text).map(s => s.min));
  if (step === false) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  const elsewhere = x => heavy.length > 0 && widths(inDigits(x.text)).some(w => w[2] === wide[2]) && !widths(inDigits(x.text)).some(w => w[2] === wide[2] && heavy.some(n => inside(w, n)));
  const further = others.find(x => {
    if (elsewhere(x)) return false;
    // 「도예 체험 1인 30,000원, 단체 체험 1인 (10인 이상) 25,000원」에서 열두 명은 단체 값이다
    if (count >= x.min && !(x.max && count > x.max) && x.won !== line.won && !lines.has(x.n) && !MASS.test(line.text) && tierOf(x, line)) return true;
    const steps = stepsOf(x.text), names = nameWords(x.text).filter(w => !/^(?:곡|컷|건|회|쪽|평|kg|m|박|일|주|시간|개월)당$/.test(w)), mine = nameWords(line.text); return steps.some(s => s.min > from) && x.won !== line.won && !lines.has(x.n) && (names.length && names.some(w => mine.includes(w)) ? names.every(w => mine.includes(w)) : table.lines.findLast(y => y.n < x.n && !stepsOf(y.text).length) === line && !names.some(w => table.lines.some(y => y !== x && nameWords(y.text).includes(w)))) && reach(x.text, bought, all); });
  if (further) return `「${short(further.text)}」에 맞는 수량인지 확인해 주세요.`;
  // 「분양 32평(전용 24평)」은 손님이 「전용 24평」이나 「32평」이라고 했을 때의 줄이다. 「분양 24평(전용 18평)」을 전용 24평의 줄로 고른 것은 틀린 것이다
  const floor = FLOOR.exec(line.text), innerSaid = floor ? innerIn(text) : [], byInner = innerSaid.includes(Number(floor?.[2]));
  if (innerSaid.length && !byInner) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  const mine = numbers(outside(line.text)), twins = others.filter(x => !x.min && !x.max && shape(x.text) === shape(line.text)).map(x => numbers(outside(x.text)));
  if (!ho && !shown && !wide && !byInner && others.some(x => (x.min || 0) === (line.min || 0) && (x.max || 0) === (line.max || 0) && x.won !== line.won && !lines.has(x.n) && shape(x.text) === shape(line.text) && theirNumber(line, x, said))) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「40장 (장당)」의 40은 그만큼 살 때의 한 장 값이라 묶음에 든 수가 아니고, 「100장당」은 100장이 한 묶음이다
  const typedRow = inDigits(table.rows[line.n - 1].split(' = ')[0]), per = sameUnit(/(?<!\d\s?)([가-힣]{1,2})\s?당(?![가-힣])/.exec(typedRow)?.[1]), apart = ho || shown || heavy.length ? [] : mine.filter((n, i) => twins.some(t => t[i] !== n));
  // 많이 살 때의 값이 바로 아래 적혀 있는데 읽지 못했으면 그 수부터는 사장님이 본다
  const theirs = new Set(others.flatMap(x => nameWords(x.text)).filter(w => !nameWords(line.text).includes(w))), beyond = line.max ? null : table.rows.slice(line.n, line.n + 2).find((t, i) => { const m = OVERISH.exec(inDigits(t)); return m && number(m[1]) <= Math.max(count, said.most) && moneys(t).length > 0 && !others.some(x => x.n === line.n + i + 1 && x.min) && !table.rules.some(r => r.n === line.n + i + 1 && (r.min || r.max || (rules.some(p => p.n === r.n) && stepsOf(r.words, true).length > 0))) && !nameWords(t.slice(0, OVERISH.exec(t)?.index ?? 0)).some(w => theirs.has(w)); });
  if (beyond) return `「${short(beyond)}」에 맞는 수량인지 확인해 주세요.`;
  const least = [...outside(typedRow).matchAll(LOTS)].filter(m => sameUnit(m[2]) === per).map(m => number(m[1]));
  if (least.length && count < Math.min(...least)) return `「${short(line.text)}」 값은 손님이 말한 수량에 맞지 않습니다.`;
  // 「200자 기준」은 200자가 한 묶음이다. 「천 자」면 다섯이다
  const lots = [...[...outside(typedRow).matchAll(LOTS)].filter(m => sameUnit(m[2]) !== per), ...typedRow.matchAll(new RegExp(`(\\d[\\d,]*)\\s?(?:${LOT}\\s?당(?!일)|(?:글자|단어|자)\\s?(?:당|기준|마다|씩))`, 'g'))].map(m => number(m[1])).filter(n => n > 1);
  // 「1500매」 줄을 둘 고르고 손님이 「삼천 장」이라고 했거나, 「90mm」를 「9센치」라고 했으면 말한 것이다
  // 「천장형 1대요」의 하나는 산 개수지 「1way」가 아니다. 「한쪽으로만 나오는 에어컨 한 대」는 1way다
  const long = new Set(lengths(said.text).map(([, mm]) => mm)), sortOf = n => unitsOf(line.text).find(([k, unit]) => Number(k) === n && /way|웨이|버너|도어/.test(unit)), merely = n => { const u = n === count && sortOf(n); return !!u && !saysUnit(said)(u) && !/(?:한|두|세|네|양|\d)\s?(?:쪽|방향|군데)|사방/.test(text) && [...said.text.matchAll(new RegExp(`(?<![\\d.])${n}(?![\\d.])`, 'g'))].every(m => said.things.some(x => x.at === m.index && SOLD_BY.test(x.unit))); }, spoken = n => (said.has(n) && !merely(n)) || (n === 1 && (pair.includes('1:1') || /(?<!\d)1\s?인(?![용분치승])/.test(line.text)) && SOLO_COME.test(text)) || pair.some(r => paired.includes(r) && r.split(':').map(Number).includes(n)) || unitsOf(line.text).some(([k, unit]) => Number(k) === n && /^(?:분|시간)$/.test(unit) && said.minutes.includes(n * (unit === '분' ? 1 : 60))) || (new RegExp(`(?<!\\d)${n}\\s?일(?![가-힣])`).test(line.text) && daysSaid(text).includes(n)) || (new RegExp(`주\\s?${n}\\s?[회번일]`).test(line.text) && weekly(text) === n) || (n === 1 && count > 1 && unitsOf(line.text).some(([k, unit]) => Number(k) === 1 && saysUnit(said)([count, unit]))) || (byInner && n === Number(floor[1])) || (lots.includes(n) && said.has(n * count)) || lengths(line.text).some(([k, mm]) => k === n && long.has(mm)) || rules.some(r => [1, count].some(k => said.has(n + r.times * (r.step || 1) / k)));
  // 「커트 세 명 중 한 명만 염색도」의 염색은 하나다
  const few = nameWords(line.text).flatMap(w => [...said.text.matchAll(new RegExp(`(?<!\\d)(\\d+)\\s?(?:명|분|사람)만\\s(?:[^,.!?\\n]{0,6}\\s)?${esc(w)}`, 'g'))].map(m => Number(m[1])));
  if (few.length && !few.includes(count)) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 「증명 사진 6장 13,000원」처럼 그 이름의 값이 하나뿐인 가게에 손님이 개수 없이 값만 물었으면 그 묶음의 값이다
  const sole = count === 1 && said.silent && !twins.length && !others.some(x => packOf(table, x, line));
  for (const n of new Set([...apart, ...(sole ? [] : lots)])) if (!spoken(n)) return `손님 글에서 「${short(line.text)}」을 고른 근거를 찾지 못했습니다.`;
  // 「이름표 (최소 300매)」, 「1세트(9개)」, 「(70벌 이내 묶음)」처럼 괄호에 적힌 것도 한 개에 든 수다. 「(1~40장)」은 장당 값의 구간이라 아니다
  const packs = [...lots, ...inner(inDigits(table.rows[line.n - 1])).flatMap(s => [...(/묶음|일괄/.test(s) ? s : s.replace(RANGES, ' ')).matchAll(LOTS)].map(m => number(m[1]))).filter(n => n > 1)], titled = lots.length ? 0 : headLot(table, line);
  if (titled) packs.push(titled);
  // 「초5 한 명, 초3 한 명」은 「초등 수학」 둘이다
  const kin = TOLD_AS.flatMap(([its, by]) => [...said.text.matchAll(new RegExp(`(${by.source})[은는이가도]?\\s?(\\d+)\\s?(?:개|명|점|쌍)?(?![\\d.]|\\s?(?:월|일|시|분|년|번|층|만|천|원))`, 'g'))].map(m => ({ mine: its.test(line.text) && !others.some(x => !its.test(x.text) && x.text.includes(m[1])), at: m.index, n: Number(m.at(-1)) }))), ours = kin.filter(k => k.mine);
  if (ours.length && new Set(kin.map(k => k.at)).size > 1) return ours.reduce((a, k) => a + k.n, 0) === count ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
  // 「도장 15,000원 (2개 28,000원)」에서 도장 둘은 묶음 값이다
  // 「풍선 1개 1,000원, 10개 묶음 8,000원」에서 스무 개를 낱개로 셈하면 묶음 둘보다 비싸다. 「2+1」은 셋째가 덤이라 셋부터는 값이 달라진다
  const amount = count * (lots[0] || 1), packed = x => { const row = inDigits(x.text), one = sameUnit(/(?<!\d\s?)([가-힣]{1,2})\s?당(?![가-힣])/.exec(row)?.[1]); return countsIn(row).some(m => { const k = number(m[1]); return k === amount ? x.won !== line.won * count : sameUnit(m[2]) !== one && !x.min && !x.max && x.won != null && k > 1 && k < amount && x.won * amount < line.won * count * k; }); };
  if ((!EACH_OF.test(said.text) && others.some(x => packOf(table, x, line) && packed(x) && !(x.min && count < x.min))) || count > Number(/(?<![\d+])\s?([1-9])\s*[+＋]\s*1(?![\d+]|\s*[+＋])/.exec(line.text)?.[1] || Infinity)) return `「${short(line.text)}」을 ${count}개 묶은 값이 따로 있는지 확인해 주세요.`;
  // 「펜션 1박」, 「하루」, 「1회」처럼 한 번의 길이로 파는 줄은 손님이 그 단위로 말한 수가 곧 개수다. 넘는 만큼을 따로 받는 돈을 골랐으면 그 돈으로 셈한다
  // 「2시부터 5시까지」는 세 시간이다. 「수업 1시간 30분」은 90분이 한 번이다
  if (step && stepsOf(line.text).some(s => spansIn(s.unit, bought, all).includes(count))) return '';
  const often = /주\s?(\d)\s?[회번]/.exec(inDigits(line.text)), oft = often && count > 1 ? [...said.text.matchAll(/(?:주|일주일에|매주|주당)\s?(\d)\s?[회번]/g)] : [];
  if (oft.length && !(oft.some(m => m[1] === often[1]) && said.things.some(t => t.n === count && !oft.some(m => m.index <= t.at && t.at < m.index + m[0].length)))) return '손님 글에서 개수를 확인하지 못했습니다.';
  const stay = STAY.exec(inDigits(line.text)), hours = stay?.[1] === '시간' && minutesIn(inDigits(line.text)), stays = stay && !rules.some(r => r.past || MORE_ONE.test(r.words) || lap(r.words)) ? (hours ? said.minutes.map(m => m / (hours[0]?.n || 60)) : staysIn(said.text, stay[1])) : [];
  if (stays.length) {
    const right = stays.includes(count) || stays.reduce((a, b) => a + b, 0) === count || stays.some(k => said.things.some(x => x.n * k === count && (!PERSON.test(x.unit || '') || BY_HEAD.test(line.text) || perHead(line.text))));
    if (!right) return '손님 글에서 개수를 확인하지 못했습니다.';
    if (count > 1) return '';
  }
  // 「더블룸 121,000원」처럼 「1박」이라고 적지 않은 방도 이틀 밤이면 두 번이다
  if (count > 1 && !stay && STAYED.test(line.text) && !LENDING.test(line.text)) { const own1 = setsOf(line.n, heard); if (staysIn(said.text, '박').some(k => k > 1 && (own1.length ? own1.some(q => count === q * k) : count === k))) return ''; }
  // 「연습실 1시간」을 세 시간 쓰면 세 번 산 것이다. 시간을 늘리는 돈이 따로 적혀 있으면 그 돈으로 셈한다
  const span = count > 1 ? minutesIn(line.text.replace(LEAST_BY, ' ')) : [];
  if (span.length === 1 && !table.rules.some(r => ADDS.includes(r.effect) && lap(r.words)) && said.minutes.some(m => m === span[0].n * count)) return '';
  if (lap(line.text)) return overtime(line.text, count, { table, rows: rows.filter(x => x.text !== line.text), said }) ? '' : `「${short(line.text)}」을 몇 번 더하는지 손님 글에서 확인하지 못했습니다.`;
  // 「방등 세 개 설치해 주세요 기존 거는 떼 주시고요」의 철거는 세 번이다
  if (count === 1 && /철거|제거|탈거|각인|자수|이니셜|레터링/.test(line.text) && !heard.counts(line.n).length && !said.things.some(t => t.n === 1) && rows.some(x => x.count > 1 && !x.fee && x.text !== line.text && !/철거|제거|탈거|각인|자수|이니셜|레터링/.test(x.text) && SOLD_BY.test(said.things.find(t => t.n === x.count)?.unit || ''))) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 이름 바로 뒤에 말한 수가 있으면 그 수만 근거다. 옷과 인쇄처럼 같은 수로 함께 사는 것과 「세미 2」처럼 이름에 든 수는 보지 않는다
  const named = x => new RegExp(`(?<![\\d.,])${x.n}\\s?${x.unit}`).test(digits(line.text).replace(/매(?!장)/g, '장')),
    // 「기본에 구슬 세 개」의 셋은 구슬의 수다. 「떡케이크를 딸기 설기로 세 개」의 셋은 떡케이크의 수라 「~에」로 얹어 말한 것만 본다
    addon = x => /^[가-힣\s]{0,6}에(?:다가?)?\s/.test(x.gap) && rules.some(r => r.times === x.n && nameWords(r.words).some(w => !nameWords(line.text).includes(w) && new RegExp(`${esc(w)}[은는을를도만]?\\s?$`).test(x.before))), own = heard.counts(line.n).filter(x => !(x.unit === '면' && (/^\s?면\s?씩/.test(x.after) || (x.n < 3 && /[단양]면/.test(line.text)))) && !named(x) && !held(x) && !addon(x) && !SIZED_AS.test(x.after) && !/^이\s?(?:합|다\s?해|해서)/.test(x.after) && !(DISHFUL.test(x.unit) && /(?<!\d)(?:[2-9]|\d{2,})\s*인/.test(line.text)) && (!PERSON.test(x.unit) || BY_HEAD.test(line.text) || perHead(line.text)));
  // 「라떼 세 잔」인데 라떼를 하나만 골랐는지도 본다. 「케이크 두 개요, 1호랑 2호로」의 둘은 두 줄이 함께 가진 수라 보지 않는다
  // 「라떼 둘이요」, 「김밥 세 줄」처럼 세는 말이 없거나 드문 것은 이름 바로 뒤에 온 것만 본다
  const next = x => /^[은는을를이가도만로]?\s*$/.test(x.gap), heads1 = PER_HEAD.test(line.text) || perHead(line.text), sold = x => (SOLD_BY.test(x.unit) && !lesson(line.text) && !pair.length) || DISHFUL.test(x.unit) || (PERSON.test(x.unit) && heads1) || (next(x) && (/^(?:줄|알|구|단|쌍|통|롤|짝)$/.test(x.unit) || (!x.unit && /^(?:이?[요고]|이에|입니다|이랑|랑|하고|[\s,.!?~]|$)/.test(x.after))));
  // 「셋이 배우는데 저희 애 한 명 몫은 얼마예요?」는 하나가 맞다
  const only = own.length > 0 && !packs.length && !/(?<!\d)1\s?(?:명|인|사람)\s?(?:몫|앞으로|당|기준|치)|(?:제|내|저희\s?애|각자)\s?(?:몫|것만|거만)/.test(said.text) && !rules.some(r => r.past || MORE_ONE.test(r.words)) && own.every(x => x.n > 1 && sold(x) && ![...lines.keys()].some(n => n !== line.n && x.of.has(n)));
  // 「네 명이요. 화분 하나씩」처럼 말했으면 사람 수도 함께 본다
  const heads = EACH_OF.test(said.text) ? said.things.filter(x => PERSON.test(x.unit) && !own.includes(x)) : [];
  // 「작은 그림 2개, 큰 그림 2개, 모두 4개」의 넷은 모아 말한 수다. 다른 줄의 이름 뒤에 센 수가 섞여 있으면 그 줄의 것일 수 있어 믿지 않는다
  // 「3500매」 줄을 둘 고르고 「엽서 7천 장」이라고 했으면 말한 것이다
  // 100g 값에 「200g씩 2팩」이라고 했으면 네 번이다
  const weights = [...(said.gauged(line.text) || []), ...(said.gauged(inDigits(line.text), SOLD_AS) || [])], sum = mix([...own, ...heads]), told = (lines.size === 1 && folk === count) || (each0 > 1 && count === each0 && said.has(each0)) || sum.has(count) || packs.some(k => sum.has(count * k)) || own.some(x => weights.some(n => n * x.n === count));
  // 「쿠키 3개입 3상자」의 답이 하나면 상자를 세지 않은 것이다
  if (count === 1 && packs.length && own.some(x => x.n > 1 && BOXED.test(x.unit) && !new RegExp(`\\d\\s*${x.unit}`).test(typedRow))) return '손님 글에서 개수를 확인하지 못했습니다.';
  if (count > 1 ? own.length && !BY_AREA.test(line.text) && (!rows.some(x => x.count === count && x.text !== line.text) || (!/인쇄|자수|각인|나염|프린트|포장|리본|카드|레터링|코팅|박(?![가-힣])|수선|토핑|추가|작업|제거|시공|설치/.test(line.text) && own.some(x => next(x) && (!x.unit || SOLD_BY.test(x.unit) || (PERSON.test(x.unit) && heads1)) && !/^\s?(?:개|장|벌|명)?\s?씩/.test(x.after)))) && !told && !(said.summed.includes(count) && !heard.strays(line.n)) : only && !(lines.size === 1 && folk === count)) return '손님 글에서 개수를 확인하지 못했습니다.';
  // 「이름표 (최소 300매) 19,000원」은 한 장 값인지 300장 값인지 적혀 있지 않다. 한 장 값이면 가장 적게 사도 큰돈이 되는 줄만 여쭌다
  if (count > 1 && count >= line.min && line.min > 1 && /최소/.test(line.text) && !PER.test(line.text) && line.won * line.min >= 500000) return `「${short(line.text)}」이 하나 값인지 묶음 값인지 값표에 적혀 있지 않습니다.`;
  // 「넘는 넓이 ㎡당」처럼 넘은 만큼을 세는 줄은 넘은 수를 바로 말했거나, 가로와 세로를 곱한 넓이에서 1을 뺀 만큼이어야 한다
  // 현수막 두 장이면 넘는 넓이도 두 번이고, 두 가지 옷에 모두 찍는 인쇄는 두 옷의 수를 더한 만큼이다
  const rest = rows.filter(x => x.text !== line.text).map(x => x.count), joint = rest.length > 1 && rest.reduce((a, b) => a + b, 0) === count;
  const past = n => said.area(n) || said.area(n + 1), over = past(count) || rest.some(c => c > 1 && count % c === 0 && past(count / c));
  // 「평당 12,000원」에 24평이면 스물네 번이다. 몇 평인지 말하지 않았으면 한 평 값을 총액으로 내지 않는다
  const words0 = `${line.text} ${head(table, line.n)}`, gauge = floor || /(?:넘는|초과).{0,8}(?:당|마다)/.test(line.text) || BY_AREA.test(words0) ? null : said.gauged(line.text);
  const plot = BY_AREA.test(line.text) && SOLD_AS.exec(inDigits(line.text)), spread = plot && /헤베|㎡/.test(plot[2]) ? said.areas.map(n => n / number(plot[1])) : [];
  if (count === 1 && BY_AREA.test(line.text) && (spread.length ? !spread.includes(1) : GAUGE.test(line.text) && said.areas.length && !said.areas.includes(1))) return '손님 글에서 개수를 확인하지 못했습니다.';
  if (spread.length && !/당|마다/.test(line.text) && !/(?:넘는|초과)/.test(line.text)) return said.things.some(x => x.n > 1 && SOLD_BY.test(x.unit) ? spread.includes(count / x.n) : false) || (spread.includes(count) && !said.things.some(x => x.n > 1 && SOLD_BY.test(x.unit))) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
  // 「고기 100g 9,000원」에 600g이면 여섯이다
  const rate = gauge || floor || BY_AREA.test(words0) || heavy.length || shown ? [] : said.gauged(inDigits(line.text), SOLD_AS) || [];
  if (rate.length) return rate.some(n => n === count || said.things.some(x => x.n * n === count)) || (rate.length > 1 && rate.reduce((a, b) => a + b, 0) === count) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
  if (gauge) return gauge.some(n => n === count || said.things.some(x => x.n * n === count)) || (gauge.length > 1 && gauge.reduce((a, b) => a + b, 0) === count) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
  return (/(?:넘는|초과).{0,8}(?:당|마다)/.test(line.text) ? over : count === 1 || joint || (lines.size === 1 && folk === count) || (lines.size === 1 && GEM_ROW.test(line.text) && new Set(text.match(GEMS)).size === count) || said.bought(count, `${line.text} ${head(table, line.n)}`, packs)) ? '' : '손님 글에서 개수를 확인하지 못했습니다.';
}
/* 「300장짜리」, 「두 개씩 든 것」의 수는 한 개에 든 수다 */
const DISHFUL = /^(?:인분|명분)$/, SIZED_AS = new RegExp(`^\\s?(?:인분|${COUNTER})\\s?(?:씩\\s?)?(?:짜리|든|들어|들은|담긴|담은|묶음|입(?![니금]))`);
const ONE_OF = '(?:제|내|남편|아내|와이프|신랑|신부|엄마|아빠|어머니|아버지|친구|동생|언니|누나|오빠|형|딸|아들|첫째|둘째|막내)';
/* 「2호는 금색 리본으로」, 「한 개만 카드」, 「그 화분만」, 「카드 하나」처럼 여럿 가운데 하나를 짚어 청했는지. 그러면 한 번인지 개수마다인지 적혀 있지 않은 추가금도 값이 하나다 */
function onlyOne(rule, rows, said, near = '', picked = []) {
  if (/도\s?요|똑같|마찬가지|동일/.test(said.text)) return false;
  // 「제 거에는 각인 지수, 남편 거에는 민호」는 각인 둘이다. 「남편 거는 그냥 주세요」, 「남편 거에는 하늘색 술」이면 각인은 하나다
  const marks = [...said.text.matchAll(new RegExp(`(?<![가-힣])(?:${ONE_OF}\\s?(?:거|것|꺼)(?:에[는도]?|엔|[은는])|(?<![가-힣])나머지(?:에[는도]?|엔|[은는도]))`, 'g'))], parts = marks.map((m, i) => said.text.slice(m.index + m[0].length, marks[i + 1]?.index).split(/[.!?\n]/)[0]), asks = (part, r) => gist(r).some(w => part.replace(/\s/g, '').includes(w));
  if (parts.length > 1 && parts.some(p => asks(p, rule)) && parts.some(p => /[가-힣]/.test(p) && !asks(p, rule) && !/그냥|없이|안\s?(?:해|하|넣|새)|빼|말고|기본|필요\s?(?:는\s?)?없|괜찮/.test(p) && !picked.some(r => r.n !== rule.n && asks(p, r)))) return false;
  const names = rows.filter(r => r.count === 1).flatMap(r => pieces(bare(r.text))).filter(w => w.length > 1 && rows.filter(r => r.text.includes(w)).length === 1), ends = '(?:에?만|[은는]|에는|엔)';
  // 「제 거에는 별 그림, 남편 거에는 하늘색 술」은 저마다 하나다. 같은 것을 두 번 짚었으면 하나가 아니다
  const pairOf = new RegExp(`(?<![가-힣])${ONE_OF}\\s?(?:거|것|건|꺼)?\\s?(?:이?랑|하고|[과와,]|및)?\\s?${ONE_OF}\\s?(?:거|것|건|꺼)${ends}`).test(said.text), point = new RegExp(`(?:${[`(?<!\\d)1(?:\\s?${COUNTER})?${ends}`, '(?<![가-힣])[그이]\\s?[가-힣]{1,5}만\\s', ...(pairOf || /(?:거|것|건|꺼)(?:에|에게|한테)?도/.test(said.text) ? [] : [`(?<![가-힣])${ONE_OF}\\s?(?:거|것|건|꺼)${ends}`]), ...names.map(w => `${esc(w)}[가-힣]{0,4}${ends}`)].join('|')})${near}`);
  return gist(rule).map(w => w.replace(/(?<=..)이?면$/, '')).map(w => [...said.text.matchAll(new RegExp([...w].map(esc).join('\\s?'), 'g'))]).some(all => all.length === 1 && all.some(m => point.test(said.text.slice(Math.max(0, m.index - 30), m.index).split(/[\n.!?]/).at(-1)) || /^[가-힣]{0,3}\s?1(?!\d|[가-힣\s]{0,6}(?:씩|당|마다))|^[은는도]?\s?(?:큰|작은|[그이저](?!렇)|첫째|둘째|막내)\s?[가-힣]{0,3}만(?=\s)/.test(said.text.slice(m.index + m[0].length))));
}

/* 「1마리 추가 3,000원」은 기준을 넘는 마리마다다. 기준은 규칙(「2인 기준」)이나 고른 줄(「2마리 기준」, 「4인」)에 적힌 수고, 없으면 고른 물건의 수다 */
const MORE_ONE = /(?<!\d)1\s?([가-힣]{1,2})\s*추가|추가\s?(?:인원\s?)?(?:1\s?)?(인|명|마리|견|묘)\s?(?:당|마다)|\d\s?(인|명|마리|견|묘)\s?기준\s?인원\s?추가|(?:인원\s?추가|추가\s?인원)\s*1\s?(인|명)(?!\s?(?:당|마다))/, moreUnit = words => { const m = MORE_ONE.exec(words); return m ? m[1] || m[2] || m[3] || m[4] : ''; };
function bases(r, rows, units, table) {
  const unit = moreUnit(r.words);
  if (r.past || !unit) return r.past ? [r.past] : [];
  const same = (SAME_UNIT.find(u => u.includes(unit)) || [unit]).join('|'), least = t => [...inDigits(t).matchAll(new RegExp(`(?:기준|기본)\\s*(?:인원)?\\s*[:：]?\\s*(\\d+)\\s*(?:${same})|(\\d+)\\s*(?:${same})\\s*(?:기준|기본)`, 'g'))].map(m => Number(m[1] || m[2])), told = rows.flatMap(x => (least(x.text).length ? least(x.text) : [...x.text.matchAll(new RegExp(`(\\d+)\\s*(?:${same}|[가-힣]{1,2}\\s*(?:기준|까지|포함))`, 'g'))].map(m => Number(m[1]))));
  // 「기준인원 6명, 추가 1인당 10,000원」처럼 기준을 그 돈의 줄이나 다른 안내 줄에 적은 집
  const find = t => (least(t).length ? least(t) : [...inDigits(t).matchAll(new RegExp(`(?<![\\d~–-]|추가\\s?|인원\\s?)(\\d+)\\s*(?:${same})(?!\\s*(?:추가|당|마다))`, 'g'))].map(m => Number(m[1]))), noted0 = told.length || !table ? [] : find(r.words), notes = noted0.length || told.length || !table ? noted0 : table.rules.filter(x => x.n !== r.n && /기준|까지|포함/.test(x.words)).flatMap(x => find(x.words));
  return told.length ? told : notes.length ? notes : [units];
}
/* 물건이 아닌 것을 세는 돈. 「1회당」, 「2쪽마다」, 「1인당」 */
const NOT_PIECE = /(?:회|번|쪽|페이지|시간|분|명|인|사람|팀|평|층|키로|글자|자|색|도|면|곳|군데|m|미터|일)\s*(?:마다|당|씩)/i, fits = (r, ns) => ns.some(n => n >= (r.min || 1) && n <= (r.max || Infinity));
/* 「추가 30분당」을 몇 번 더하는지. 손님이 말한 시간에서 고른 줄이나 그 돈에 적힌 기본 시간을 뺀 만큼이다. 기본 시간을 모르면 「시간당 얼마」일 때만 말한 시간 그대로 센다 */
function overtime(words, times, { table, rows, said }) {
  const each = lap(words), base = [...minutesIn(words.replace(LEAST_BY, ' ').replace(PER_TIME[0], ' ').replace(PER_TIME[1], ' ')), ...rows.flatMap(x => minutesIn(x.text.replace(LEAST_BY, ' ')))].map(m => m.n);
  const more = /추가|연장|초과|이후|넘|더/.test(unmoney(words).replace(/더함\s*$/, '')), from = base.length ? base : more ? table.rows.flatMap(x => minutesIn(x)).map(m => m.n) : [0];
  return said.minutes.some(m => from.some(b => m > b && Math.ceil((m - b) / each) === times)) || said.longer.some(m => m === each * times);
}
/* 손님이 청한 적이 없는 돈인지. 「리본은 빼 주세요」처럼 물린 것도 청하지 않은 것이다. 배송비, 문턱, 넘는 시간과 인원, 층은 다른 자리에서 본다.
   날과 때에 붙는 돈은 손님이 그날이나 때를 말했는지 본다. 「공휴일」은 해마다 날이 달라 말로 한 것만 믿는다 */
const HOLIDAY = '공휴일|휴일|명절|연휴|설날?|추석|신정|구정|삼일절|어린이날|석가|현충일|광복절|개천절|한글날|크리스마스|성탄', WEEKEND = '주말|토욜|일욜|토요|일요|[(（][토일][)）]';
const DAY_PAID = [
  [/주말/, new RegExp(WEEKEND)], [/공휴일|명절|연휴/, new RegExp(HOLIDAY)], [/휴일/, new RegExp(`${HOLIDAY}|${WEEKEND}`)], [/급행|긴급|급하|익일/, /당일|오늘|급|빨리|빠르|빠른|바로|지금|내일|낼|얼른|서둘|최대한/], [/당일/, /당일|오늘|금일|지금|바로/],
  [/야간|심야|새벽|이른\s*아침/, /야간|심야|밤|새벽|저녁|아침|자정|\d\s*시(?!간)/], [/성수기/, /성수기|\d\s*[월\/]|휴가|방학|여름|겨울|이번|다음/],
];
/* 「야간 20% 할증」, 「오후 6시 이후 5,000원 추가」의 때 [부터, 까지]와 손님이 말한 시각. 「2시」처럼 낮인지 밤인지 말하지 않은 시각은 장사하는 때로 본다. 밤 1시는 25시다 */
const clocksIn = t => [...hoursOf(inDigits(t)).matchAll(CLOCK)].filter(m => Number(m[2]) <= 24).map(([, part = '', h, half, min]) => { const more = (half ? 30 : Number(min || 0)) / 60, n = Number(h); return (/오전|아침|새벽/.test(part) ? [n % 12] : part === '밤' ? [n === 12 ? 24 : n < 5 ? n + 24 : n < 12 ? n + 12 : n] : part ? [n < 12 && !(/낮|점심/.test(part) && n > 9) ? n + 12 : n] : n > 11 ? [n] : n < 7 ? [n + 12] : [n, n + 12]).map(x => x + more); });
function windowOf(words) {
  const t = inDigits(words), at = clocksIn(t);
  if (at.length > 1) {
    if (at.length !== 2 || !/[~–-]|부터/.test(t)) return null;
    // 「22시~06시」, 「밤 10시~새벽 2시」는 자정을 넘는다. 뒤의 시각을 적힌 그대로 보고 하루를 더한다
    const from = Math.min(...at[0]), to = Math.max(...at[1]), late = Number([...hoursOf(t).matchAll(CLOCK)][1][2]);
    return [from, to > from ? to : (late === 12 ? 0 : late) + to % 1 + 24];
  }
  if (at.length) return /이후|부터|넘|지나|초과/.test(t) ? [Math.max(...at[0]), 30] : /이전|전(?![가-힣])|전에|까지/.test(t) ? [0, Math.min(...at[0])] : null;
  return /야간|심야/.test(t) ? [18, 30] : /새벽/.test(t) ? [0, 7] : /이른\s?아침|조조/.test(t) ? [0, 9] : null;
}
const inWindow = ([from, to], hours) => hours.some(h => [h, h + 24].some(x => x >= from && x <= to));
const PLAIN_ADD = /^(?:더|할인|할증|추가|적용|경우|바꾸면|하면|옵션|고객|원하|필요|마다|결제|구매|주문|이용)/;
/* 「전 상품 10% 할인」은 청하지 않아도 드는 돈이다. 「회원은 전 상품 10% 할인」처럼 다른 조건이 붙었으면 그 조건을 본다 */
const SOMEWHERE = /서울|경기|인천|부산|대구|대전|광주|울산|세종|제주|강원|충청|충[남북]|전라|전[남북]|경상|경[남북]|지방|시외|외곽|도서|산간|[가-힣]{2}(?:시청|구청|역)|일산|분당|판교|수원|광교|용인|성남|고양|부천|안양|안산|화성|동탄|평택|의정부|파주|김포|구리(?=시|로|에|요)|남양주|하남|광명|시흥|군포|이천|안성|양주|포천|여주|창원|김해|양산|진주|거제|통영|밀양|경주|포항|구미|안동|경산|김천|천안|아산|청주|충주|당진|서산|공주(?=시|로|에|요)|논산|전주|군산|익산|여수|순천|목포|광양|나주|춘천|원주|강릉|속초|동해|삼척|홍천/;
const WHOLE_SHOP = /(?<![가-힣])(?:전|모든|전체)\s?(?:상품|품목|제품|메뉴|작품|수업|시술|코스|종목|종류)(?:에?\s?(?:한해|대해))?/, forAll = r => WHOLE_SHOP.test(r.words) && !nameWords(unmoney(r.words).replace(WHOLE_SHOP, ' ').replace(/\d+(?:\.\d+)?\s*(?:%|퍼센트|프로)/g, ' ')).some(w => !PLAIN_ADD.test(w));
function unasked(r, { table, rows, said, heard, text, date }) {
  if (r.pay) return !paidBy(r, text);
  if (forAll(r)) return false;
  // 「첫 방문이 아니에요」, 「급행 없이요」라고 한 손님에게는 그 할인과 할증이 없다. 「처음 가요」는 첫 방문이라는 말이다
  if (denied(r, text) || ((r.min || r.max || 'under' in r || 'over' in r) && !entitled(r, text))) return true;
  if (groundsOf(r).length && groundsOf(r).every(([, said]) => heardSo(said, text).yes)) return false;
  // 「재료비 10,000원 별도」는 청하는 것이 아니라 수업에 딸려 내는 돈이다
  if (/재료비/.test(r.words) && BESIDES.test(r.words)) return false;
  if (r.fee || r.min || r.max || 'under' in r || 'over' in r || r.past || lap(r.words) || SHIP.test(r.words) || MORE_ONE.test(r.words) || /주차/.test(r.words)) return r.fee === 'trip' && placesOf(r.words).length > 0 && text.search(PLACE) < 0 && !placesOf(text).length && !SOMEWHERE.test(text) && !placesOf(r.words).some(p => text.includes(String(p)));
  // 층이나 계단은 손님이 몇 층인지, 엘리베이터가 있는지 말했을 때만 드는 돈이다
  if (/사다리/.test(r.words) && /사다리/.test(text) && !uttered(/사다리\s?차?/, text)) return true;
  if (/층|계단|사다리|엘리베이터|엘베|승강기/.test(r.words)) return !/층|계단|사다리|엘리베이터|엘레베이터|엘베|승강기|지하|옥탑|옥상|\d\s?단(?![가-힣]{2})/.test(text);
  // 「2년 이상 조율 안 한 피아노」는 얼마 만인지 말한 손님의 것이다
  if (/\d\s?(?:년|개월|달)\s?(?:이상|넘|초과)/.test(r.words) && !/(?:\d|몇|한|두|세|네|수)\s?(?:년|개월|달|해)|오래|오랜|한\s?번도|처음|방치/.test(text)) return true;
  const when = DAY_PAID.find(([day]) => day.test(r.words));
  // 「2호 +9,000원」은 손님이 2호를 말했거나, 2호가 몇 사람 먹는 것인지 적혀 있고 그 인원을 말했어야 한다
  const span = windowOf(unmoney(r.words)), at = span ? clocksIn(text) : [];
  if (at.length) return !at.some(h => inWindow(span, h));
  const own = table.rows[r.n - 1].replace(/\s*\([^()]*\)\s*$/, ''), hos = nameless(unmoney(own)) ? [...own.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1])) : [];
  if (hos.length) return !hos.some(h => said.ho.has(h) || servedBy(table, h, said));
  if (when) return !(uttered(when[1], text) || (/주말|(?<!공)휴일/.test(r.words) && date && [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())));
  // 「9시 30분 전에 찾으면」은 시각을, 「6m보다 길면」은 길이를, 「수정본 장당」은 「두 장 더」를 말했으면 청한 것이다. 「중간 크기 +1,000」은 크기를 말했으면 된다
  const plain = unmoney(r.words), per = PER.exec(plain)?.[0].replace(/\s*(?:마다|당|씩).*$/, '').replace(/^\d+\s?/, ''), unit = per && (SAME_UNIT.find(u => u.includes(per)) || [per]).map(esc).join('|');
  if (/\d\s*:\s*\d\d|\d\s*시(?!간)/.test(plain) && /\d\s*(?:시(?!간)|:\s*\d\d)/.test(said.text)) return false;
  if (MEASURES.some(([u, near]) => near?.test(plain) && new RegExp(`\\d\\s?(?:${u})|(?:가로|세로)[가-힣]{0,2}\\s?\\d`, 'i').test(said.text))) return false;
  // 「20자 내외 +5,000원」은 「스무 글자 정도」라고 한 손님의 것이고, 「20자 초과 시」는 스물한 글자부터다
  const limit = /(?<![\d.])([2-9]|\d\d+)\s?(?:글자|자)(?![가-힣])(?:\s?(초과|넘|이상|부터|이내|이하|미만|까지))?/.exec(plain), wrote = [...said.text.matchAll(/(?<![\d.])(\d+)\s?(?:글자|자)(?![가-힣]{2})/g)].map(m => Number(m[1]));
  if (limit && (wrote.length || /초과|넘|이상/.test(limit[2])) && !/이내|이하|미만|까지/.test(limit[2])) return !wrote.some(n => (!limit[2] ? n === Number(limit[1]) : /초과|넘/.test(limit[2]) ? n > limit[1] : n >= limit[1]));
  if (unit && new RegExp(`\\d\\s?(?:${unit})[가-힣]{0,2}\\s?(?:더(?![가-힣])|추가)|(?:더|추가)[가-힣]{0,2}\\s?\\d+\\s?(?:${unit})`).test(said.text)) return false;
  if (heard.toward(plain)) return false;
  const mine = rows.flatMap(x => nameWords(x.text)), words = nameWords(plain.replace(PER, ' ').replace(/\d+(?:\.\d+)?\s*(?:%|퍼센트|프로)/g, ' ')).filter(w => !PLAIN_ADD.test(w)), fresh = words.filter(w => !mine.some(m => m.includes(w)));
  // 「샷 추가」, 「띠 추가」처럼 한 글자로만 적은 것도 그 말이 있어야 한다
  // 「이름 자수 없이요」는 이름이라는 말이 있어도 자수를 물린 것이다. 「띠/리본」처럼 여럿을 묶어 적은 돈은 하나만 물렸을 수 있다
  if (fresh.length && fresh.filter(heard.gone).length * 2 >= fresh.length && !/[/,·]|또는|이나/.test(plain)) return true;
  const tiny = fresh.length ? [] : plain.replace(PER, ' ').split(/[^가-힣]+/).filter(w => w.length === 1 && !/[더시장개원]/.test(w));
  const sure = fresh.filter(w => !WEAK.test(w)), need = sure.length ? sure : fresh;
  return fresh.length > 0 ? !need.some(w => heard.like(w) || (w.length > 3 && heard.told(w.slice(-2)))) : tiny.length > 0 && !tiny.some(heard.told);
}
/* 물건 하나하나를 바꾸는 말. 뒤는 물건이 아니라 물건에 더하는 줄을 가르는 말이다 */
const ALTERS = /맛|모양|시트|크림|필링|설기|토핑|샷|사이즈|크기|원단|재질|용지|종이|코팅|상자|박스/, ADDON = /맛|모양|시트|필링|토핑|추가|옵션|변경/;
/* 「2가구 이상 의뢰 시 10%」의 의뢰는 「1개 의뢰시 기본」이라는 줄이 있어도 상품의 이름이 아니다 */
const BUYING = /^(?:의뢰|주문|구매|구입|결제|예약|신청|방문|등록|이용|동시|추가)(?:시|하면|하시면|할때|고객|건)?$/;
/* 규칙에 이름이 적힌 상품의 번호들. 「초코 쿠키 10개 이상」은 초코 쿠키만, 「쿠키, 마카롱 10개 이상」은 둘 다다. 이름이 없으면 null이다 */
function namedIn(r, table) {
  const has = (x, w) => nameWords(x.text).includes(w), words = nameWords(r.words).filter(w => !BUYING.test(w) && table.lines.some(x => has(x, w))), all = table.lines.filter(x => words.every(w => has(x, w)));
  return words.length ? new Set((all.length ? all : table.lines.filter(x => words.some(w => has(x, w)))).map(x => x.n)) : null;
}
/* 「쿠키 10개 이상 개당 500원 할인」은 쿠키의 수로만 본다. 규칙에 상품의 이름이 없으면 null이다 */
const boughtFor = (r, table, lines) => { const own = namedIn(r, table); return own && [...lines].reduce((a, [n, count]) => a + (own.has(n) ? count : 0), 0); };
/* 「재방문 할인 (이벤트 및 횟수권 제외)」의 횟수권은 「팔 관리 10회권」이다. 규칙이 빼 둔 상품인지 본다 */
const TICKET = /^(?:횟수권|회수권|다회권|회원권|정기권|이용권)$/, barred = (r, x) => [...unmoney(r.words).matchAll(/([가-힣A-Za-z0-9·ㆍ,/&\s]{2,40}?)(?:[은는]\s*)?\s*제외/g)].some(m => nameWords(m[1]).some(w => nameWords(x.text).includes(w) || (TICKET.test(w) && /\d\s*회\s*권|회원권|정기권|이용권/.test(x.text))));
/* 머리 길이를 부르는 말. 「어깨 기장 추가」, 「가슴선 길이 추가」 */
const HAIR_LENGTH = /숏(?:컷|커트)?|단발|턱선?|쇄골|어깨|겨드랑이|가슴|명치|허리|엉덩이|롱|미디엄/g;
/* 「개당」, 「1장마다」처럼 산 것 하나하나에 붙는 돈 */
const EVEN_PER = new RegExp(`${EVEN}\\s?(?:당(?!일)|마다)`);
/* 「꽃다발 세 개에 리본 하나씩」의 리본은 셋이고, 「리본 한 개만」과 「세 개 중 한 개에만 리본」의 리본은 하나다. 그렇게 말하지 않았으면 빈 목록이다 */
function spelled(r, things, rows, said) {
  const words = gist(r).filter(w => !PLAIN_ADD.test(w) && !rows.some(x => x.text.includes(w)));
  return words.flatMap(w => [...said.text.matchAll(new RegExp(esc(w), 'g'))].flatMap(m => {
    const next = new RegExp(`^[가-힣]{0,3}\\s?(\\d+)\\s?(?:${COUNTER})?\\s?(씩|만)`).exec(said.text.slice(m.index + w.length)), before = new RegExp(`\\d\\s?(?:${COUNTER})?\\s?중(?:에서?)?\\s?(\\d+)\\s?(?:${COUNTER})?(?:에)?만\\s?[^.!?\\n]{0,4}$`).exec(said.text.slice(0, m.index));
    return next ? [Number(next[1]) * (next[2] === '씩' ? things : 1)] : before ? [Number(before[1])] : [];
  }));
}
/* 고른 규칙을 그 횟수만큼 더해도 되는지. 막을 까닭이 없으면 빈 글이다 */
function unsureRule(r, all) {
  const { table, rows, counts, units, sums, said, heard } = all, name = `「${short(r.words)}」`, step = r.step || 1, lost = `${name}을 몇 번 더하는지 손님 글에서 확인하지 못했습니다.`;
  // 돈이 적히지 않은 줄을 여러 번 골랐으면 더할 돈이 있다고 본 것이다
  if (ADDS.includes(r.effect) && r.amount != null && floorTimes(r, all.text) === r.times && Math.max(...counts) === 1) return '';
  // 「제주 추가 3,000원」은 한 번 보내는 데 붙는 돈이다
  if (ADDS.includes(r.effect) && r.times === 1 && r.loose && /제주|산간/.test(r.words) && ISLES.test(all.text) && all.picked.some(x => x.n !== r.n && SHIP.test(x.words))) return '';
  if (!ADDS.includes(r.effect)) return r.effect === TIER && r.min && units < r.min && said.most < r.min ? `${name}에 맞지 않는 수량입니다.` : r.times > 1 && !all.rules.has(r.n + 1) ? `${name}에 붙는 금액이 값표에 적혀 있지 않습니다.` : '';
  if (r.amount == null) return `${name}은 값표에 금액이 하나로 적혀 있지 않습니다.`;
  // 자재만 사는 손님에게 「동시 설치 시 스프레이건 +31,000원」은 드는 돈이 아니다. 스프레이건의 교체 값까지 골랐으면 같은 돈을 두 번 받는다
  const jointly = /(?:동시에?|함께|같이)\s?(?:설치|시공|교체|작업|진행|구매|주문|신청)\s?(?:시|하면|하시면|할\s?(?:때|경우))(?:에는?)?\s*([^+\d]*)/.exec(r.words);
  if (jointly && /설치|시공|교체|작업/.test(jointly[0]) && rows.some(x => /(?:자재|부품|제품|물건)\s?만|(?:설치|시공|교체)\s?(?:제외|미포함|불포함|없)/.test(x.text))) return `손님이 ${name}을 청했는지 손님 글에서 확인하지 못했습니다.`;
  if (jointly && nameWords(jointly[1]).some(w => !PLAIN_ADD.test(w) && rows.some(x => nameWords(x.text).includes(w)))) return `${name}이 고른 값에 이미 들어 있는지 확인해 주세요.`;
  // 「3개월 이상 등록 시 10% 할인」은 그만큼 등록할 때만 깎는다
  const long = r.past || lap(r.words) || r.fee || SHIP.test(r.words) ? undefined : reach(r.words, rows, all, true);
  if (long === false) return `${name}에 맞지 않는 수량입니다.`;
  if (ON_FOOT.test(r.words) && lifted(all.text) !== false) return `${name}에 드는지 확인해 주세요.`;
  if (long ? nameWords(unmoney(r.words)).some(heard.gone) : unasked(r, all)) return `손님이 ${name}을 청했는지 손님 글에서 확인하지 못했습니다.`;
  // 「20장 이상 장당 1,000원 할인」은 그만큼 살 때만 깎는다
  const own = r.min || r.max ? boughtFor(r, table, all.lines) : null;
  if ((r.min || r.max) && !fits(r, own === null || own === units ? [units, ...counts, said.most] : [own])) return `${name}에 맞지 않는 수량입니다.`;
  if (own !== null && own !== units && r.effect === EACH && r.times > own) return lost;
  // 「쿠키 10개 이상 개당 100원 할인」은 쿠키의 수만큼 깎는다. 다른 상품의 수나, 열 개에 못 미치는 횟수로 깎을 수 없다
  if (r.min && r.effect === EACH && step === 1 && EVEN_PER.test(r.words) && (own !== null && own !== units ? r.times !== own : r.times < r.min)) return lost;
  if (r.effect === PLUS || r.effect === MINUS) return '';
  if (lap(r.words)) return overtime(r.words, r.times, { table, rows, said }) ? '' : lost;
  // 「월 4회」를 모두 주말에 들으면 「주말은 1회당 5,000원 추가」도 네 번이다. 몇 번만 주말이면 손님이 그 수를 말했어야 한다. 「주 2회」는 한 달에 몇 번인지 적혀 있지 않다
  const turnsOf = x => { const t = inDigits(x.text), all = [...t.matchAll(/(?<![\d.])(주\s?)?(\d+)\s?(?:회|번)(?!\s?(?:당|마다|차|째|이상|이하|기준))/g)], sure = all.filter(m => !m[1]).map(m => Number(m[2])); return sure.length ? x.count * Math.max(...sure) : all.length ? NaN : 0; };
  const turns = !r.past && r.effect === EACH && /(?:^|[^\d])(?:1\s?)?(?:회|번)\s?(?:당|마다)/.test(r.words) ? rows.reduce((a, x) => a + turnsOf(x), 0) : 0;
  // 「월 4회로 등록하고 한 번은 주말에 갈게요」는 네 번이 아니다
  const fewer = turns > 1 ? said.counted('(?:회|번)').filter(n => n < turns) : [];
  if (fewer.length) return fewer.includes(r.times) ? '' : lost;
  if (turns > 1 || Number.isNaN(turns)) return r.times === turns || (!(r.times > turns) && said.counted('(?:회|번)').includes(r.times)) ? '' : lost;
  // 「카드 세 장」, 「다락 두 군데」처럼 붙이는 것을 바로 세어 말했으면 그만큼이다. 「(작은 판 1개)」처럼 적힌 돈은 판을 센다. 맛이나 모양처럼 물건 하나하나를 바꾸는 돈은 산 것마다 더한다
  const single = /([가-힣]{1,6})\s?1\s?(?:개|장|색|도|판)\s*\)/.exec(r.words)?.[1], counted = [...gist(r).filter(w => !PLAIN_ADD.test(w) && !rows.some(x => x.text.includes(w))), ...(single ? [single] : [])].flatMap(heard.after).filter(n => !(n > 1 && new RegExp(`(?<!\\d)${n}\\s?(?:가지|종|개|장|색|곳|줄)(?!\\s?(?:당|마다|이상|부터))`).test(inDigits(r.words)))).includes(r.times) || new RegExp(`추가[가-힣]{0,2}\\s?${r.times}\\s?(?:번|회)`).test(said.text)
    // 「봉지마다 상자에 하나씩 담아 주세요」는 산 것마다 하나다
    || ((counts.includes(r.times) || units === r.times) && gist(r).some(w => new RegExp(`${esc(w)}[가-힣]{0,3}\\s?1\\s?(?:${COUNTER})?\\s?씩`).test(said.text)));
  // 「케이크 하나 + 딸기 맛 하나」에서 물건은 케이크 하나다
  const real = rows.filter(x => !ADDON.test(x.text)), things = (real.length ? real : rows).reduce((a, x) => a + x.count, 0), alter = r.times === things && ALTERS.test(r.words);
  const exact = r.effect === EACH && PER.test(r.words) ? spelled(r, things, rows, said) : [];
  if (exact.length && !exact.includes(r.times)) return lost;
  // 「기본 클래스 두 명만 토핑 세 가지씩」의 토핑은 두 번이다
  const crews = counted ? [] : gist(r).filter(w => !PLAIN_ADD.test(w) && !rows.some(x => x.text.includes(w))).flatMap(w => [...said.text.matchAll(new RegExp(`(?<!\\d)(\\d+)\\s?(?:명|분|사람|인)(?:에게|한테|에)?(?:만|[은는이])?\\s(?:(?![,.!?\\n]|하고\\s|이고\\s)[^\\n]){0,16}?${esc(w)}`, 'g'))].map(m => Number(m[1])));
  if (r.effect === EACH && crews.length && !crews.includes(r.times)) return lost;
  if (r.times > units && !r.past && !LETTER.test(r.words) && /\d\s?(?:글자|자)\s?(?:를\s?)?(?:이상|초과|넘)/.test(r.words)) return lost;
  const headed = /^(?:인|명|마리|견|묘)$/.test(moreUnit(r.words));
  if (r.effect === ONCE ? r.times !== 1 : r.loose && !headed && !counted && !alter && (r.times > 1 || (things > 1 && !onlyOne(r, rows, said, '', all.picked)))) return `${name}을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  // 「트임 +4,000원」처럼 무엇마다인지 적지 않은 돈은 고른 물건의 수보다 여러 번 더할 수 없다. 「1마리 추가 +3,000원」은 넘는 마리마다다
  if (r.effect === EACH && r.times > units && !counted && !PER.test(r.words) && !MORE_ONE.test(r.words)) return `${name}을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  // 「2번을 넘으면 1번마다」는 손님이 말한 수에서 기준을 뺀 만큼이거나, 「두 번 더」처럼 넘는 만큼을 바로 말한 것이어야 한다
  const over = r.past || /^(?:인|명|마리|견|묘|시간|박|평|층)$/.test(moreUnit(r.words)) ? bases(r, rows, units, table) : [], more = new RegExp(`(?<!\\d)${r.times * step}\\s?[가-힣]{0,3}\\s*(?:더|추가|초과)|(?:더|추가)[가-힣]{0,2}\\s*${r.times * step}(?!\\d)`);
  // 「남자 3명 여자 2명 총 5명」의 기준을 넘은 수는 다섯에서 뺀다. 「아동 추가」처럼 누구의 것인지 적힌 돈은 그 수만 본다
  const parts1 = /성인|어른|대인|아동|어린이|유아|소인|아이|학생|남[성자]|여[성자]/.test(r.words) ? [] : groupsOf(said.text), whole2 = parts1.length > 1 ? [] : /(?:총|모두|전부|합쳐서?|합해서?|도합)\s?(\d+)\s?(?:명|인|사람)/.exec(said.text) || [];
  const heads0 = /^(?:인|명)$/.test(moreUnit(r.words)) && (parts1.length > 1 || whole2.length) ? [parts1.length > 1 ? Math.max(parts1.reduce((a, b) => a + b, 0), Number(/(?:총|모두|전부|합쳐서?|합해서?|도합)\s?(\d+)\s?(?:명|인|사람)/.exec(said.text)?.[1] || 0)) : Number(whole2[1])] : /^(?:인|명)$/.test(moreUnit(r.words)) ? [...said.text.matchAll(/(?<![\d.])(\d+)(?!\s?(?:\d|시|분(?:이?\s?(?:정도|동안|걸|짜리))|일|월|년|층|평|박|번|회|개|장|호|원|만|천|kg|g|cm|주|달|곡|컷))/g)].map(m => Number(m[1])) : said.all;
  if (over.length) return heads0.some(n => over.some(b => n > b && Math.ceil((n - b) / step) === r.times)) || more.test(said.text) ? '' : lost;
  // 「1~4개당 6,000원」은 세 개면 한 번, 다섯 개면 두 번이다
  const band = new RegExp(`\\d+\\s*[~-]\\s*(\\d+)\\s?${LOT}\\s?(?:당|마다)`).exec(r.words);
  if (band) return [...said.all, units].some(n => Math.ceil(n / Number(band[1])) === r.times) ? '' : lost;
  // 「카드 1개당」인데 화분 세 개에 한 번만 더했으면 하나에만 청했다는 말이 있어야 한다
  if (r.effect === EACH && !counted && !NOT_PIECE.test(r.words) && (r.times === 1 ? Math.max(...counts) > 1 && !onlyOne(r, rows, said, '', all.picked) : onlyOne(r, rows, said, '[^,.\\n]{0,8}$'))) return `${name}을 몇 개에 더하는지 손님 글에서 확인하지 못했습니다.`;
  if (!letters(r.words, r.times, said)) return lost;
  // 「2쪽마다」 4번은 손님이 8쪽을 더하거나, 24쪽짜리를 32쪽으로 말한 것이다. 둘을 사면 넘는 만큼도 두 번이다. 「소개 한 분마다」는 소개한 사람의 수다
  const grown = rows.some(x => numbers(x.text).some(b => said.has(b + r.times * step) || said.has(b + r.times * step / x.count))) || counted || (/소개|추천/.test(r.words) && said.counted('(?:명|분|사람)').includes(r.times));
  return grown || (step > 1 ? said.has(r.times * step) : r.times === 1 || sums.has(r.times) || said.bought(r.times, r.words)) ? '' : lost;
}
/* 「커튼+이불」, 「창틀+유리」처럼 묶어 적은 값. 묶음과 그 속의 것을 함께 고르면 두 번 셈하고, 묶음 값이 있는데 속의 것을 따로따로 고르면 다른 값을 낸다. 제목에 적힌 묶음은 그 아래 값에 든다 */
const sets = s => (s.match(/[가-힣A-Za-z0-9]{2,}(?:\s*[+＋&]\s*[가-힣A-Za-z0-9]{2,})+/g) || []).map(b => b.split(/\s*[+＋&]\s*/));
function doubled({ table, lines, said }) {
  const all = table.lines.map(x => ({ n: x.n, text: x.text, near: `${table.rows[x.n - 1]} / ${head(table, x.n)}` })).map(x => ({ ...x, sets: sets(x.near) })), mine = all.filter(x => lines.has(x.n)), same = (x, set) => x.sets.some(s => s.join() === set.join()), name = set => `「${short(set.join('+'))}」`;
  for (const x of mine) for (const set of x.sets) for (const y of mine) {
    const part = y !== x && !same(y, set) && set.find(w => y.text.includes(w));
    if (part && !new RegExp(`${part}[가-힣]{0,2}\\s*(?:\\d+\\s?${PIECE}\\s*)?(?:더(?![가-힣])|따로|추가)`).test(said.text)) return `${name(set)} 값에 「${part}」 값이 이미 들어 있는지 확인해 주세요.`;
  }
  // 「큰 이불」처럼 묶음에 없는 말이 붙은 것은 묶음 속의 것이 아니다
  const plain = (x, w, b) => x.text.includes(w) && x.text.split(/\s+/).every(p => p.includes(w) || b.near.includes(p));
  const pack = mine.length > 1 && all.filter(x => !lines.has(x.n)).flatMap(b => b.sets.filter(set => !mine.some(x => same(x, set)) && set.every(w => mine.some(x => plain(x, w, b)))))[0];
  return pack ? `${name(pack)}로 묶은 값이 따로 있어 어느 값인지 확인이 필요합니다.` : '';
}
/* 방, 빌리는 물건, 달마다 내는 값은 묵는 밤과 쓰는 날, 다니는 달만큼 센다. 손님이 둘 넘는 수를 말했는데 셈에 들지 않았으면 한 번 값만 낸 것이다 */
const LODGING = /룸(?!\s?(?:메이드|케이크))|객실|펜션|숙박|스테이|게스트|캠핑|글램핑|카라반|호텔|모텔|민박|독채|방갈로|(?<![가-힣])1?\s?박(?![가-힣])/, LENDING = /대여|렌탈|렌트|대관|임대/, MONTHLY = /(?<![가-힣\d])(?:매?월|한\s?달|1\s?개월)(?![가-힣\d])|월\s?(?:회비|수강료|이용료|요금|정액)|구독|월세/, STAYED = /룸(?!\s?(?:메이드|케이크|스프레이))|객실|펜션|숙박|스테이|게스트|글램핑|카라반|호텔|모텔|민박|독채|방갈로/;
/* 묵는 밤이나 쓰는 날을 늘리는 돈. 「조식 추가」, 「일요일 추가」는 아니다 */
const LONGER = /(?<![가-힣])(?:박|일|주|개월|달)\s?(?:당|마다|째|추가|연장|더)|\d\s?(?:박|일|주|개월|달)(?!\s?이?전|요)|연장|연박|하루|며칠|추가\s?(?:대여|숙박|이용|기간|투숙|박|일(?![가-힣]))/;
/* 「방 두 개」, 「한복 두 벌」의 둘 */
const setsOf = (n, heard) => heard.counts(n).filter(x => x.n > 1 && (SOLD_BY.test(x.unit) || /^(?:방|실|채|동)$/.test(x.unit))).map(x => x.n);
function unstayed({ table, lines, picked, said, heard }) {
  return [...lines].some(([n, count]) => {
    const t = inDigits(table.lines.find(x => x.n === n).text), units = [...(LODGING.test(t) ? ['박'] : []), ...(LENDING.test(t) ? ['박', '일', '달'] : []), ...(MONTHLY.test(t) ? ['달'] : [])];
    const ks = [...new Set(units.flatMap(u => staysIn(said.text, u)))].filter(k => k > 1);
    // 「3개월 등록 시 월 135,000원」은 석 달이어도 한 달 값이다
    const monthly = /(?:^|\s)(?:매?월|한\s?달(?:에)?|1\s?개월(?:에|당)?)\s*$/.test(bare(t));
    if (!ks.length || (!monthly && ks.some(k => new RegExp(`(?<!\\d)${k}\\s?(?:박|일|개월|달)`).test(t))) || picked.some(r => r.effect !== MINUS && !(r.amount < 0) && LONGER.test(r.words))) return false;
    // 「두 벌 이틀」은 네 번이다
    const own = setsOf(n, heard);
    return !ks.some(k => (own.length ? own.some(q => count === q * k) : count % k === 0));
  });
}
/* 이름을 불러 시켰는데 고르지 않은 상품. 「코트 소매랑 바지 기장 줄이고 싶어요」의 답에 바지 기장이 없다. 줄의 끝 이름(「축하 화분」의 화분)이 다른 줄에 없으면 그 말만 해도 부른 것이다.
   이름이 나왔다고 다 시킨 것은 아니다. 그 이름의 수를 세었거나, 고른 것과 나란히 불렀거나, 넣어 달라고 했을 때만 본다 */
/* 「도시락도 하나 더 하자는데 제가 말렸어요」, 「스탠드도 하나 있긴 한데 이번에는 빼 주세요」는 센 말이 있어도 시킨 것이 아니다 */
const TALKED_OUT = /말렸|말리|빼|있긴|있기는|제외|다음에|나중에|안\s?(?:할|해|하|살)|필요\s?(?:는\s?)?없/;
/* 「모두 채움으로 하려 했는데」는 하려다 만 것이다 */
const MEANT_TO = /^[가-힣]{0,3}\s?(?:하려|할려|할까|하고\s?싶)\s?(?:고\s?)?(?:했|하다|다가)/;
const SIDE_BY = /^(?:\s?(?:주|월|매주)?\s?\d+(?:[.,]\d+)?\s?(?:[가-힣]{0,3}|[a-z]{1,2})|\s[smlx]{1,3}(?:\s?사이즈)?)?\s?(?:이?랑|하고|[과와,및+&/]|그리고)\s*$/;
/* 이름 바로 뒤에 이어지는 시키는 말. 「볼륨으로 받고 싶어요」, 「제거도 해야 해요」, 「사물함도요」, 「조율까지요」. 「초코도 맛있던데요」는 아니다 */
const WANTED = /^(?:(?:도|까지|만)\s?(?:이?요(?![가-힣])|같이|함께|할|해|하[고려]|부탁|추가|필요|주[세시문]|넣|받|빌|갈아|바[꿔꿀]|교체|떼|뗄|살게|사고\s?싶|시킬|신청|예약|맡|보내)|으?로\s?(?:[가-힣]{2,4}\s?)?(?:할|해|하[고려]|받|맞[추출춰]|부탁|예약|진행|바[꿔꿀])|이?요(?![가-힣])|(?:을|를)?\s?(?:하고\s?싶|받고\s?싶|하려|할게|할래|부탁|신청할|신청하|맡기|해\s?(?:주[세시실]|줘)|원(?:해|합)))/;
/* 움직임으로 부른 말 뒤에 이어지는 시키는 말. 「떼 주시고요」, 「옮기고」, 「갈아주세요」 */
const DOING_SO = /^(?:고(?![가-힣])|[가-힣]{0,2}\s?(?:주[세시]|줘|드려|할게|부탁|달라|야\s?(?:해|하|돼|되)))/;
/* 어느 가게에나 흔한 일의 이름. 「후면 유리 교체」는 유리를 말했을 때 청한 것이고, 「교체요」만으로는 아니다 */
const WEAK = /^(?:교체|수리|수선|설치|시공|작업|제작|변경|진행|관리|케어|단품|기존|별도|부분|전용|일반|정품|도움|서비스|대여|렌탈)$/;
function unpicked({ table, lines, rows, picked, heard, said }) {
  // 「5시간 이상 시간당」처럼 이름 없이 적은 줄을 골랐으면 바로 위 상품을 고른 것이다
  const text = said.text.toLowerCase(), above1 = [...lines.keys()].filter(n => nameWords(table.lines.find(x => x.n === n).text).every(w => /^(?:연속|연박|장기|수강|등록|대여|예약|이용|구매)|당$/.test(w))).map(n => table.lines.findLast(x => x.n < n && nameWords(x.text).length)).filter(Boolean), held = [...rows, ...above1, ...picked.map(r => ({ text: r.words })), ...[...lines.keys()].map(n => ({ text: head(table, n) || '' }))].flatMap(x => nameWords(x.text)), both1 = (w, m) => heard.told(w) && heard.spots(m).some(s => !heard.spots(w).some(v => v.at <= s.at && s.end <= v.end)), known = w => held.some(m => m.includes(w) || (w.includes(m) && !both1(w, m))), spots = w => (heard.spots(w).length ? heard.spots(w) : heard.aka(w)), mine = rows.flatMap(x => nameWords(x.text)).flatMap(spots), beside = (s, near = mine) => near.some(m => (m.end <= s.at && SIDE_BY.test(text.slice(m.end, s.at))) || (s.end <= m.at && SIDE_BY.test(text.slice(s.end, m.at)))), clause = at => text.slice(at).split(/[.!?\n]|(?<=니다|[세어아해에예네]요)\s/)[0];
  // 시키는 말이 바로 붙었거나, 그것을 세었거나, 「세탁기랑 퀸 매트리스」처럼 한 낱말을 사이에 두고 고른 것과 나란히 부른 자리
  // 「갤럭시트리 케이크 1개」의 케이크는 고른 갤럭시트리를 다시 부른 것이고, 「블루베리크림으로」의 크림은 다른 낱말의 끝이다
  const again = s => mine.some(m => m.end <= s.at && /^\s?$/.test(text.slice(m.end, s.at))), wanted = s => !/[가-힣a-z]/.test(text[s.at - 1] || '') && !MEANT_TO.test(text.slice(s.end)) && !TALKED_OUT.test(clause(s.end)) && (WANTED.test(text.slice(s.end)) || said.things.some(t => t.at >= s.end && /^[은는이가도만]?\s?$/.test(text.slice(s.end, t.at)) && (!t.unit || SOLD_BY.test(t.unit))) || mine.some(m => (m.end <= s.at && /^(?:이?랑|하고|,)\s[가-힣a-z]{1,4}\s$/.test(text.slice(m.end, s.at))) || (s.end <= m.at && /^(?:이?랑|하고|,)\s[가-힣a-z]{1,4}\s$/.test(text.slice(s.end, m.at)))));
  const heldInner = [...rows, ...picked.map(r => ({ text: r.words }))].flatMap(x => syllables(x.text)), innerSpots = (w, x) => [...text.matchAll(new RegExp(`(?<![가-힣\\d]${/[쪽면줄칸층곳평컷곡집방팀조톤]/.test(w) ? '|\\d\\s' : ''})${w}(?=[은는을를도만로이]?(?:\\s|\\d|[,.!?~]|$)|이?랑|요(?![가-힣])|\\s?(?:${nameWords(x.text).map(esc).join('|') || '꿻'}))`, 'g'))].map(m => ({ at: m.index, end: m.index + m[0].length + (nameWords(x.text).map(n => (new RegExp(`^\\s?${esc(n)}`).exec(text.slice(m.index + m[0].length)) || [''])[0].length).sort((a, b) => b - a)[0] || 0) })).filter(s => !dropped(text.slice(s.end), w));
  // 「줄도 갈아주세요」의 줄은 「시계줄」이다. 고른 것의 이름이 그 글자로 끝나면 그것을 다시 부른 것이다
  const lastOne = w => (/^[가-힣]{3}$/.test(w) && /[줄굽띠끈솥틀통문창등솜]$/.test(w) && !held.some(m => m.endsWith(w.at(-1))) ? [...text.matchAll(new RegExp(`(?<![가-힣])${w.at(-1)}(?=[도은을만]\\s|이?랑\\s|하고\\s)`, 'g'))].map(m => ({ at: m.index, end: m.index + 1 })) : []);
  const plainly1 = (w, x) => table.lines.some(y => y.n !== x.n && nameWords(y.text).some(v => v.includes(w)));
  // 「속눈썹 연장」 아래의 「결 채움」을 골랐으면 연장은 이미 들은 말이다
  const titles = [...lines.keys()].flatMap(n => table.rows.slice(Math.max(0, n - 13), n - 1).filter((_, i) => !table.lines.some(l => l.n === Math.max(0, n - 13) + i + 1))).flatMap(nameWords), titled1 = w => titles.some(m => m.includes(w) || w.includes(m));
  const omitted = x => {
    if (matsIn(x.text).length || rows.some(r => !namesOf(r.text).length)) return false;
    // 여러 줄에 흔한 말과 「교체」, 「설치」 같은 말, 「선물」, 「생일」처럼 까닭을 말할 때 쓰는 말은 뺀 이름이 다 들렸고, 그 가운데 하나를 시켰다
    const all1 = nameWords(bare(x.text)), fresh = all1.filter(w => !known(w) && !titled1(w) && !WEAK.test(w) && !TRADE.test(w) && !BUYING.test(w) && !CHAT.test(w)), end1 = all1.filter(w => !WEAK.test(w)).at(-1), paired = s => /^(?:도|까지)/.test(text.slice(s.end)) || beside(s) || said.things.some(t => t.at >= s.end && /^[은는이가도만]?\s?$/.test(text.slice(s.end, t.at))) || mine.some(m => (m.end <= s.at && /^(?:이?랑|하고|,)\s[가-힣a-z]{1,4}\s$/.test(text.slice(m.end, s.at)))), added = s => !end1 || !known(end1) || /^(?:도|까지|으?로\s?(?:[가-힣]{2,4}\s?)?(?:할|해|하[고려]|받|맞|부탁|예약|진행|바[꿔꿀]))/.test(text.slice(s.end)) || beside(s), rare = fresh.filter(w => !plainly1(w, x)), core = rare.length ? rare : fresh, spot = w => (heard.called(w).length ? heard.called(w).filter(s => !dropped(text.slice(s.end), w) && ![TRADE, CHAT, BUYING].some(re => re.test(text.slice(s.at, s.end).trim()))) : lastOne(w));
    if (core.length && core.every(w => spot(w).length || heard.voiced(w).length) && core.some(w => spot(w).some(s => wanted(s) && added(s) && !(w === end1 && again(s))))) return true;
    // 「세탁기랑 퀸 매트리스요」의 매트리스는 싱글과 퀸에 다 있는 말이라도, 어느 쪽도 고르지 않았으면 빠뜨린 것이다
    if (fresh.length && fresh.at(-1) === all1.at(-1) && heard.spots(fresh.at(-1)).some(s => wanted(s) && paired(s) && !again(s))) return true;
    // 「선물 포장이요」처럼 이름을 통째로 부르고 시켰다
    if (all1.length > 1 && !all1.every(known) && [...text.matchAll(new RegExp(all1.map(esc).join('\\s?'), 'g'))].some(m => WANTED.test(text.slice(m.index + m[0].length)) && !MEANT_TO.test(text.slice(m.index + m[0].length)) && !TALKED_OUT.test(clause(m.index + m[0].length)))) return true;
    // 「3피스로 맞추고 셔츠도 하나요」의 3피스는 「맞춤 정장 3피스」다
    if (unitsOf(x.text).some(([n, unit]) => Number(n) > 1 && /^피스/.test(unit) && !rows.some(r => numbers(outside(r.text)).includes(Number(n))) && [...text.matchAll(new RegExp(`(?<![\\d.])${esc(n)}\\s?(?:${unit})`, 'g'))].some(m => /^으?로\s?(?:[가-힣]{2,4}\s?)?(?:할|해|하[고려]|맞[추출춰]|부탁|예약|진행)/.test(text.slice(m.index + m[0].length))))) return true;
    // 「옮기고 조율까지요」의 옮기고는 「업라이트 운반」이다
    if (core.length === 1 && !spot(core[0]).length && heard.voiced(core[0]).some(s => DOING_SO.test(text.slice(s.end))) && nameWords(bare(x.text)).filter(w => w !== core[0] && !WEAK.test(w)).every(w => heard.told(w) || plainly1(w, x))) return true;
    // 「닭가슴살 하나 콥 하나요」의 콥은 「콥 샐러드」고, 「방 하나는 합지요」의 방은 「합지 도배 방」이다
    const inner = syllables(x.text).filter(w => !heldInner.includes(w));
    return !fresh.length && inner.length > 0 && inner.every(w => innerSpots(w, x).length) && inner.flatMap(w => innerSpots(w, x)).some(s => wanted(s) || beside(s)) && (nameWords(x.text).some(heard.told) || lines.size > 0 && rows.some(r => nameWords(r.text).some(w => nameWords(x.text).includes(w))));
  };
  // 「27.5인치 튜브요」라고 한 손님이 「14인치 ~ 26인치 튜브」를 빠뜨린 것은 아니고, 「회오리 감자튀김」의 튀김은 고른 「회오리감자」의 끝이다
  const misfit = x => nameWords(bare(x.text)).every(w => known(w) || TRADE.test(w) || w === '교환') && bandOf(x, table.lines).some(w => { const ns = saidIn(said, w[2]); return ns.length > 0 && !ns.some(n => inside(w, n)); }), tailed = x => { const ws = nameWords(bare(x.text)).filter(w => !known(w)); return ws.length > 0 && ws.every(w => heard.spots(w).length > 0 && heard.spots(w).every(s => { const lead = /[가-힣]{2,}$/.exec(text.slice(0, s.at))?.[0]; return !!lead && rows.some(r => nameWords(r.text).some(v => v !== lead && v.includes(lead))); })); };
  // 「꽃다발 소 두 개, 대 하나요」, 「소랑 대요」처럼 이름이 같고 크기만 다른 줄을 함께 불렀다
  const bigness = t => /(?<![가-힣])(특대|소|중|대)(?![가-힣])/.exec(bare(t))?.[1], sizedToo = x => { const z = bigness(x.text), as = { 소: '소|작은\\s?(?:거|것|걸|꺼)', 중: '중|중간\\s?(?:거|것|걸|꺼)', 대: '대|큰\\s?(?:거|것|걸|꺼)' }[z] || z; return !!z && rows.some(r => bigness(r.text) && bigness(r.text) !== z && nameWords(bare(r.text)).join() === nameWords(bare(x.text)).join()) && [...text.matchAll(new RegExp(`(?<![가-힣\\d])(?:${as})(?:\\s?사이즈)?(?:으?로|[은는도])?(?:\\s?\\d+(?![\\d.]|\\s?(?:월|일|시|분|호|층|번))|(?=\\s?(?:이?랑|하고)\\s)|(?<=(?:이?랑|하고)\\s?(?:${as})(?:\\s?사이즈)?)(?=\\s?(?:으?로|이?요|도|$)))`, 'g'))].some(m => !TALKED_OUT.test(clause(m.index)) && !/^\s?[가-힣]{0,2}\s?(?:말고(?!도)|아니고|아니라)/.test(text.slice(m.index + m[0].length)) && (z !== '중' || /(?:^|[,.!?\n]|이?랑|하고|\d\s?[가-힣]{0,2})\s*$/.test(text.slice(0, m.index)) || nameWords(x.text).some(w => new RegExp(`${esc(w)}[은는을를도]?\\s*$`).test(text.slice(0, m.index))))); };
  return table.lines.find(x => {
    if (lines.has(x.n) || misfit(x) || tailed(x)) return false;
    if (sizedToo(x)) return true;
    // 「각인 한자당 500원」을 빠뜨렸는데 손님이 「각인 다섯 글자요」라고 했다
    if (LETTER.test(x.text) && !/까지|포함|초과|이상|부터|넘/.test(x.text) && said.counted('(?:글자|자)').length && nameWords(x.text.replace(LETTER, ' ')).some(w => heard.told(w))) return true;
    if (omitted(x)) return true;
    const fresh = nameWords(bare(x.text)).filter(w => !known(w)), last = fresh.at(-1);
    // 「커트랑 뿌리염색이요」의 커트는 남성과 여성 줄에 다 있는 말이라도, 어느 쪽도 고르지 않았으면 빠뜨린 것이다
    if (fresh.length && heard.told(last) && heard.spots(last).some(s => beside(s))) return true;
    if (!fresh.length || !(fresh.every(w => heard.told(w) || heard.aka(w).length) || (heard.told(last) && !table.lines.some(y => y.n !== x.n && nameWords(y.text).some(w => w.includes(last)))))) return false;
    // 「제육 5개 불고기 5개요」의 불고기는 「불고기도시락」이다
    if (fresh.flatMap(heard.aka).some(s => said.things.some(t => t.at >= s.end && /^\s?$/.test(text.slice(s.end, t.at)) && (!t.unit || SOLD_BY.test(t.unit)) && !TALKED_OUT.test(text.slice(t.at).split(/[.!?\n]|(?<=니다|[세어아해에예네]요)\s/)[0])))) return true;
    if (heard.counts(x.n).some(c => ![...lines.keys()].some(n => c.of.has(n)) && (!c.unit || SOLD_BY.test(c.unit) || (/^(?:명|분)$/.test(c.unit) && /^[은는을를도만]?\s?$/.test(c.gap) && !rows.some(r => nameWords(r.text).some(w => nameWords(x.text).includes(w))))) && !TALKED_OUT.test(text.slice(c.at).split(/[.!?\n]|(?<=니다|[세어아해에예네]요)\s/)[0]))) return true;
    return fresh.flatMap(spots).some(s => /^\s?(?:도\s?)?(?:넣어|추가|달아|박아|새겨|붙여)/.test(text.slice(s.end)) || beside(s));
  });
}
/* 「최소 주문 수량 10개」, 「10개 이상만 주문 가능」, 「주문은 10개부터 받습니다」, 「10개 미만은 제작이 어렵습니다」처럼 안내로 적은 가장 적은 주문. 배송비나 할인의 문턱은 아니다 */
const ORDERS = '(?:주문|제작|구매|구입|예약|판매|접수|신청|진행|생산)', LEAST_NOTE = [
  new RegExp(`최소\\s*${ORDERS}?\\s*(?:수량|단위|개수|인원)?\\s*[은는이:：]?\\s*(\\d[\\d,]*)\\s*(${EVEN})`),
  new RegExp(`(\\d[\\d,]*)\\s*(${EVEN})\\s*(?:이상\\s*부터|이상만|이상|부터)\\s*만?\\s*(?:${ORDERS}[은는이가을를도]?\\s*)?(?:가능|받|돼|됩|되(?!면)|해\\s?드)`),
  new RegExp(`${ORDERS}[은는이]?\\s*(\\d[\\d,]*)\\s*(${EVEN})\\s*(?:부터|이상)(?!\\s*${ORDERS}?\\s*(?:시|하면|고객))`),
  new RegExp(`(\\d[\\d,]*)\\s*(${EVEN})\\s*(미만|이하)[은는이]?\\s*[^.\\n]{0,12}?(?:불가|안\\s?(?:되|돼|됩|받)|어렵|어려|힘들|받지\\s?않)`),
], NOT_LEAST = /할인|무료|증정|서비스|사은|배송|택배|적립|별도|추가|%|\d\s*원|문의|협의|상담/;
function underLeast({ table, lines, rows, said }) {
  const theirs = goesWith(table, lines), heads = said.counted('(?:명(?!함)|사람|인(?![가-힣]))');
  return table.rules.find(r => {
    if (ADDS.includes(r.effect) || NOT_LEAST.test(r.words) || (MASS.test(r.words) && !rows.some(x => MASS.test(x.text))) || !theirs(r)) return false;
    const m = LEAST_NOTE.map(re => re.exec(inDigits(r.words))).find(Boolean); if (!m) return false;
    const least = number(m[1]) + (m[3] === '이하' ? 1 : 0);
    if (/^(?:명|인)/.test(m[2])) return heads.length > 0 && Math.max(...heads) < least;
    // 「쿠키 최소 주문 수량 10개」는 쿠키만 센다
    const own = namedIn(r, table), mine = new Map([...lines].filter(([n]) => !own || own.has(n)));
    return (BOXED.test(m[2]) ? [...mine.values()].reduce((a, b) => a + b, 0) : Math.max(...amounts({ table, lines: mine }))) < least;
  });
}
/* 기준보다 많은 사람이나 시간을 말했는데 「1인 추가 20,000원」, 「추가 30분당 50,000원」을 고르지 않은 것 */
const MORE_HEAD = /(?<!\d)1?\s?(인|명|마리|견|묘)\s*추가|추가\s*(?:인원\s*)?1?\s?(인|명|마리|견|묘)\s*(?:당|마다)|추가\s?인원|인원\s?추가/;
function beyond({ table, lines, rules, rows, said }) {
  const picked1 = [...rows.map(x => ({ words: x.text })), ...table.rules.filter(r => rules.has(r.n))], theirs = goesWith(table, lines), more = r => ADDS.includes(r.effect) && theirs(r) && !SHIP.test(r.words), timed = r => lap(r.words) > 0 && /추가|연장|초과|이후|넘/.test(r.words), headed = r => MORE_HEAD.test(r.words);
  const open = kind => { const all = table.rules.filter(r => more(r) && kind(r)); return all.some(r => rules.has(r.n)) ? null : all[0]; };
  const late = open(timed) || (said.longer.length && !picked1.some(timed) ? table.lines.filter(x => !lines.has(x.n) && lap(x.text) > 0 && /추가|연장|초과/.test(x.text)).map(x => ({ words: x.text }))[0] : null), many = open(headed);
  if (late) {
    const base = [...minutesIn(late.words.replace(PER_TIME[0], ' ').replace(PER_TIME[1], ' ')), ...rows.flatMap(x => minutesIn(x.text.replace(LEAST_BY, ' ').replace(PER_TIME[0], ' ')))].map(m => m.n);
    // 「4시간 초과 시 20,000원 추가」만 적힌 가게의 기준은 네 시간이다. 「대기 10분 초과 시」는 빌리는 시간이 아니다
    if (!base.length && /초과|넘/.test(late.words) && !/대기|지각|연체|보관|수정|주차/.test(late.words)) base.push(...minutesIn(late.words).map(m => m.n));
    if (said.longer.length || (base.length && said.minutes.some(m => m > Math.max(...base)))) return late;
  }
  if (many) {
    const heads = t => { const s = inDigits(t), m = /(?:기준|기본)\s*(?:인원)?\s*[:：]?\s*(\d+)\s*(?:인|명|마리|견|묘)|(\d+)\s*(?:인|명|마리|견|묘)\s*(?:기준|기본)/.exec(s); return m ? [Number(m[1] || m[2])] : heads0(s); }, heads0 = t => [...inDigits(t).matchAll(/(?<![\d~–-])(\d+)\s*(?:인(?!분|용)|명(?!함)|마리|견|묘)(?!\s*(?:추가|당|마다))/g)].map(m => Number(m[1])), base = [...rows.flatMap(x => heads(x.text)), ...heads(many.words)], notes = base.length ? base : table.rules.filter(r => /기준|까지|포함/.test(r.words)).flatMap(r => heads(r.words));
    const told = said.counted('(?:명(?!함|이서?\\s?먹)|사람|인(?![가-힣])|마리)'), all = /아이|아기|어른|성인|유아|소인|대인/.test(said.text) ? [told.reduce((a, b) => a + b, 0)] : told;
    if (notes.length && all.some(k => k > Math.max(...notes))) return many;
  }
  return null;
}
/* 「3종류 200장씩」, 「두 개씩 10명분」, 「200g씩 2팩」은 곱한 만큼 산 것이다. [한 몫, 몫의 수들]로 낸다. 「10개씩 포장」처럼 몫의 수를 말하지 않았거나 「상자에 10개씩 들었나요」처럼 묻는 말은 보지 않는다 */
const PORTION = new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(${COUNTER}|g(?![a-z])|그램)?\\s?씩(?!\\s?(?:들|담[긴겨]|포함|있|이나|인가|이에|인지))`, 'gi'), PARTS = /(\d+)\s?(?:종류?|가지|디자인|시안|명분?|분(?![가-힣])|사람|인분?(?![가-힣])|상자|박스|봉지|봉(?![가-힣])|팩|통|세트|묶음|다발|곳|군데|팀|반(?![가-힣])|테이블|색|컬러|집)/g;
const portions = text => text.split(/[.!?\n]/).flatMap(s => [...s.matchAll(PORTION)].map(m => ({ n: Number(m[1]), unit: m[2] || '', by: [...s.matchAll(PARTS)].filter(p => p.index !== m.index).map(p => Number(p[1])).filter(k => k > 1), every: /각각|각기|마다|(?:곳|군데|집)\s?당/.test(s) }))).filter(p => p.by.length);
/* 고른 줄 하나하나와 그 합이 손님이 말한 어떤 만큼이 되는지. 묶음과 무게로 파는 줄은 든 만큼까지 곱해 본다 */
function amounts({ table, lines }) {
  const each = [...lines].map(([n, count]) => { const x = table.lines.find(l => l.n === n), t = inDigits(table.rows[n - 1].split(' = ')[0]), g = (GAUGE.exec(t) || SOLD_AS.exec(t)), lot = [outside(t), ...[...t.matchAll(/\(([^()]*)\)/g)].map(m => m[1].replace(RANGES, ' '))].flatMap(s => [...s.matchAll(LOTS)].map(m => number(m[1]))).concat([...t.matchAll(BUNDLED)].map(m => number(m[1])), headLot(table, x), /최소/.test(t) && !PER.test(t) && x.min ? x.min : 0).filter(k => k > 1); return [count, ...lot.map(k => k * count), ...(g ? [count * number(g[1] || '1')] : [])]; });
  const out = new Set(); let sums = [0];
  for (const ks of each) { const more = []; for (const s of sums) for (const k of ks) more.push(s + k); sums = [...new Set([...sums, ...more])].slice(0, 4000); }
  for (const s of sums) out.add(s);
  return out;
}
/* 몫과 몫의 수를 곱한 만큼 고르지 않았으면 한 몫만 셈한 것이다. 「두 곳에 각각 3개씩 4봉지」는 스물넷이어야 한다 */
const unshared = all => {
  // 「토핑 3가지 추가 5,000원」에 「두 명은 토핑 세 가지씩」이면 세 가지가 한 번이다
  const packs = [...all.rows.map(x => x.text), ...all.picked.map(r => r.words)].map(inDigits), ps = portions(all.said.text).map(p => (p.unit && packs.some(t => new RegExp(`(?<!\\d)${p.n}\\s?${esc(p.unit)}`).test(t)) && !packs.some(t => new RegExp(`(?<!\\d)${p.n}\\s?${esc(p.unit)}\\s?(?:이상|이하|까지|부터)`).test(t)) ? { ...p, by: [...p.by], one: true } : p)); if (!ps.length) return false; const got = amounts(all); return ps.some(p => (p.one ? !p.by.some(k => got.has(k) || got.has(k * p.n)) : ![...(p.every && p.by.length > 1 ? [] : p.by.map(k => k * p.n)), p.by.reduce((a, b) => a * b, p.n)].some(n => got.has(n)))); };
/* 손님이 말했는데 셈에 들지 않은 것. 있으면 빠뜨렸거나 짐작한 것이다 */
/* 고른 상품 바로 아래에 「시안 3개, 수정 5회」라고 적혀 있고 손님이 「시안은 세 개」라고 했으면 그 셋은 산 개수가 아니라 상품에 든 수다 */
function inside0(table, lines) {
  const held = [...lines.keys()].flatMap(n => { const next = table.lines.find(x => x.n > n)?.n ?? table.rows.length + 1; return table.rules.filter(r => r.n > n && r.n < next && !ADDS.includes(r.effect)).flatMap(r => [...inDigits(r.words).matchAll(new RegExp(`([가-힣]{2,})\\s?(\\d+)\\s?(${PIECE})`, 'g'))]); });
  return x => held.some(([, word, k, unit]) => Number(k) === x.n && sameUnit(unit) === sameUnit(x.unit) && new RegExp(`${esc(word)}[가-힣]{0,2}\\s?$`).test(x.before));
}
function leftOut({ table, lines, rules, rows, picked, units, sums, said, held }) {
  const parts = [...rows.map(r => [r.text, r.count]), ...picked.map(r => [r.words, r.times])], all = ns => ns.reduce((a, b) => a + b, 0);
  // 「예닐곱 송이」는 값표에 「6~7송이」가 있을 때만 하나로 정해진 말이다
  if (said.rough.some(r => !rows.some(x => x.text.replace(/\s/g, '').includes(r)))) return '손님이 개수를 하나로 정해 말하지 않았습니다.';
  // 「2in1(창틀+유리) 한 세트와 창틀 하나」는 셋이다
  const packed = new Set([0]);
  for (const r of rows) { const k = Number(/(\d)\s?in\s?1/i.exec(r.text)?.[1]) || Math.max(1, ...sets(r.text).map(s => s.length)); for (const s of [...packed]) if (packed.size < 2000) { packed.add(s + r.count); packed.add(s + r.count * k); } }
  // 세어 말한 개수. 「모두 5개」는 고른 개수의 합으로, 「2개, 3개 더」는 말한 개수의 합으로 본다
  // 「1~3개마다」인 돈을 한 번 더했으면 두 개라고 말한 것도 셈에 든 것이다. 「한 개랑 두 개」는 셋을 고른 줄이 있으면 된다
  const spans = picked.flatMap(r => [...r.words.matchAll(new RegExp(`(\\d+)\\s*[~-]\\s*(\\d+)\\s?${LOT}\\s?(?:당|마다)`, 'g'))].filter(m => Number(m[2]) <= 50).flatMap(m => Array.from({ length: Number(m[2]) - Number(m[1]) + 1 }, (_, i) => (Number(m[1]) + i) * r.times)));
  const uses = new Set([...spans, ...[...lines].map(([n, c]) => headLot(table, table.lines.find(x => x.n === n)) * c), ...parts.flatMap(([t, c]) => [c, ...numbers(inDigits(t)).flatMap(n => [n, n * c])]), ...picked.flatMap(r => bases(r, rows, units, table).map(b => b + r.times * (r.step || 1)))]);
  const told0 = n => { const at = said.things.filter(x => x.n === n); return at.length > 0 && at.every(held); };
  // 「가로 3미터 세로 2미터 두 장」의 열둘과 「600g 두 팩」의 열둘은 둘을 곱해 넣은 수다
  const folded = n => rows.some(r => r.count % n === 0 && (said.area(r.count / n) || (said.gauged(r.text) || said.gauged(inDigits(r.text), SOLD_AS) || []).includes(r.count / n)));
  // 「두 개씩 10명분」의 둘과 열은 스물로 셈에 들었다
  const shared = new Set(portions(said.text).flatMap(p => [p.n, ...p.by]));
  // 사람 수로 파는 줄(「1인당」, 「하루 체험」)을 골랐으면 말한 사람 수도 셈에 들어야 한다
  const wants = [...said.wants, ...(rows.some(r => PER_HEAD.test(r.text) || perHead(r.text)) && !(rows.length === 1 && headcount(said.text) === rows[0].count) ? said.counted('(?:명(?!함)|사람)(?!\\s?[이은는]?\\s?(?:정도\\s?)?(?:못|안|빠|취소|불참))').filter(n => n > 1) : [])], left = wants.filter(n => !sums.has(n) && !uses.has(n) && !packed.has(n) && !told0(n) && !folded(n) && !shared.has(n));
  if (left.length && !sums.has(all(left)) && all(wants) !== units && all(said.wants) !== units && !rows.some(r => r.count === said.whole)) return '손님이 말한 개수 가운데 셈에 넣지 못한 것이 있습니다.';
  // 표에 있는 호수를 말했는데 고른 줄에 없으면 빠뜨린 것이다
  const hos = xs => xs.flatMap(x => [...x.text.matchAll(/(\d+)\s*호(?!수)/g)].map(m => Number(m[1]))), dropped = hos(table.lines).find(n => said.ho.has(n) && !hos([...rows, ...picked.map(r => ({ text: r.words }))]).includes(n));
  if (dropped) return `손님이 말한 ${dropped}호가 셈에 들어 있지 않습니다.`;
  // 크기. 고른 줄에도 표에도 없으면 어느 줄인지 짐작한 것이다
  const every = table.rows.join('\n');
  const told = m => rows.some(r => widths(outside(r.text)).some(w => inside(w, m.n) && new RegExp(`^[\\d.]+(?:${w[2]})`, 'i').test(m.word))) || parts.some(([t, c]) => c === m.n || numbers(t).some(b => b === m.n || b * c === m.n || picked.some(r => b + r.times * (r.step || 1) === m.n) || (m.long && [10, 100, 1000].some(k => b === m.n * k || b * k === m.n))));
  const booked = m => /쪽|페이지|장/.test(m.word) && rows.some(r => /단면/.test(r.text) && said.things.some(x => /^(?:권|부|세트)$/.test(x.unit) && x.n * m.n === r.count));
  // 「한돈 삼겹살 100g」 열 번은 「1kg」이다
  const weighed = m => /kg|키로|킬로/i.test(m.word) && rows.some(r => [...(said.gauged(r.text) || []), ...(said.gauged(inDigits(r.text), SOLD_AS) || [])].includes(r.count));
  const strange = said.marks.find(m => !told(m) && !booked(m) && !weighed(m) && !m.near?.test(every));
  if (strange) return `손님이 말한 크기(${strange.word})가 값표에 적혀 있지 않습니다.`;
  // 「12kg이랑 19kg 상자 두 개」면 말한 무게마다 그것이 드는 줄을 골랐어야 한다
  for (const unit of WIDE.filter(u => !/^(?:m\(|층|년|km|시간|분|명)/.test(u))) {
    const chosen = rows.flatMap(r => widths(outside(r.text))).filter(w => w[2] === unit), missing = chosen.length ? saidIn(said, unit).find(n => !chosen.some(w => inside(w, n))) : undefined;
    if (missing) return `손님이 말한 크기(${Number(missing.toFixed(1))}${unit.split('|')[0].replace(/\(.*/, '')})가 셈에 들어 있지 않습니다.`;
  }
  // 넘긴 횟수. 「수정 여섯 번」인데 「2번을 넘으면 1번마다」를 고르지 않은 경우다
  const missed = table.rules.find(r => r.past && !rules.has(r.n) && !picked.some(p => p.past === r.past && p.of === r.of) && said.counted(`(?:${(SAME_UNIT.find(u => u.includes(r.of)) || [r.of]).join('|')})`).some(n => n > r.past));
  return missed ? `「${short(missed.words)}」을 더하는지 확인해 주세요.` : '';
}
/* 택배로 받겠다는 말과 직접 찾아간다는 말. 주소만 적어 준 것도 보내 달라는 말로 본다 */
const ISLES = /제주|서귀포|울릉|백령|연평도|흑산|거문도|도서\s?산간/, PLACE = /제주|도서|산간|섬|울릉|수도권|지방|시외|서울|경기|인천|강원|충[청남북]|전[라남북]|경[상남북]|부산|대구|대전|광주|울산|세종/g;
const SEND = /택배|배송|배달|퀵|발송|부쳐|보내\s?주/, PICKUP = /찾으러|가지러|찾아\s?[가갈]|픽업|방문|직접|들러|들고|(?<!(?:택배|배송|배달|퀵|우편)(?:으?로)?\s?)수령|착불/;
/* 「픽업 안 하고 택배로」, 「직접 못 가서」, 「방문이 어려워서」는 찾아오지 않는다는 말이다 */
const NO_PICK = /(?:찾으러|가지러|찾아\s?가기|픽업|방문|직접|수령|들르기)(?:\s?(?:수령|픽업|방문|포장|찾으러|가지러))*(?:\s?(?:가기|갈\s?(?:수|시간)|하기|할\s?수))?[은는이가을를도]?\s?(?:말고|빼고|없|안\s?(?:하|해|할|돼|되|될|됩|가|갈)|못\s?(?:가|하|해|갈|할|받)|어려|어렵|힘들|힘듭|불가|여의치|곤란)[가-힣]*/g;
/* 「제주도로 보내고 싶은데」, 「부모님 댁으로 보내려고요」. 「사진은 메일로 보낼게요」는 물건을 보내는 말이 아니다 */
const SEND_TO = new RegExp('(?:제주|서울|경기|인천|강원|충[청남북]|전[라남북]|경[상남북]|부산|대구|대전|광주|울산|세종|지방|시골|집|댁|회사|사무실|학교|병원|매장|주소)[가-힣]{0,3}(?:으로|로|에|까지)\\s?보내(?:고|려|야|드리)');
/* 「택배 말고 픽업할게요」, 「배송은 필요 없어요」. 「포장은 필요 없어요」는 배송을 물린 말이 아니다 */
const NO_SHIP = /(?:택배|배송|배달|퀵|발송)(?:비|료)?[은는이가을를도]?\s?(?:말고|빼고|없이|안\s?(?:해|하|받|시|보)|필요\s?(?:는\s?)?없|아니[고라]|대신)/, NO_SHIPS = new RegExp(NO_SHIP.source, 'g');
/* 배송비에 적힌 곳과 손님이 말한 곳. 「지방」은 서울, 경기, 인천이 아닌 곳이고 「도서산간」은 제주와 섬이다. 「강남구」는 「강남」이라고도 부른다 */
const TOWN = /(?<![가-힣])(?!배송|택배|주문|구매|결제|발송|요청|이용|신청|수령|가구|문구|도구|기구|입구|출구|친구|다시|역시|즉시|임시|동시|당일)([가-힣]{2,4})(?:구|군|시)(?![가-힣])/g, placesOf = words => [...(words.match(PLACE) || []), ...[...words.matchAll(TOWN)].map(m => m[1])];
const AROUND = { 수도권: /수도권|서울|경기|인천/, 지방: /지방|강원|충[청남북]|전[라남북]|경[상남북]|부산|대구|대전|광주|울산|세종/, 도서: /도서|산간|섬|제주|울릉/, 산간: /도서|산간|섬|제주|울릉/, 섬: /도서|산간|섬|제주|울릉/ }, isThere = (p, text) => (AROUND[p] ? AROUND[p].test(text) : text.includes(p));
/* 고른 배송비와 출장비가 손님이 말한 곳의 것인지. 다른 곳의 것을 골랐거나, 그곳에 더 받는 돈을 빠뜨렸거나, 더 받는 돈만 고르고 기본을 빠뜨린 것을 낸다 */
function astrayFee({ table, rules, text }, live, asked) {
  const fees = live.filter(r => placesOf(r.words).length), more = r => MORE_SHIP.test(r.words) || (placesOf(r.words).length > 0 && /추가|더(?!함\s*$)/.test(r.words)), mine = r => placesOf(r.words).some(p => isThere(p, text)) || r.words.split(/[^가-힣]+/).some(w => w.length > 1 && !SHIP.test(w) && !FEE.test(w) && !/추가|지역|이상|구매|무료|한번|포함|별도|기타|나머지|이외/.test(w) && text.includes(w));
  return fees.find(r => rules.has(r.n) && !mine(r)) || (asked && fees.find(r => !rules.has(r.n) && placesOf(r.words).some(p => isThere(p, text)) && (more(r) || live.some(x => rules.has(x.n) && !mine(x))))) || (live.some(r => rules.has(r.n) && more(r)) && !live.some(r => rules.has(r.n) && !more(r)) && live.find(r => !rules.has(r.n) && !more(r) && !placesOf(r.words).length)) || null;
}
/* 「도기, 수전과 동시 설치 시 +30,000원」은 둘을 함께 살 때 따로 다는 값 대신 받는 돈이다 */
const AT_ONCE = /(?:동시|함께|같이)\s?(?:에\s?)?(?:설치|시공|교체|구매|구입|주문|신청|진행|이용|등록|제작|의뢰|결제|예약|촬영|작업|수강|하(?:면|시면|실)|할\s?(?:때|경우))/;
/* 다른 가게의 값을 이야기한 금액은 이 가게 값과 견주지 않는다. 그 값에 맞춰 달라는 말이면 견준다 */
const ELSEWHERE = /(?:다른|딴)\s?(?:데|곳|집|가게|업체)|옆\s?(?:집|가게)|타\s?업체|(?:맡긴|맡겼던|했던|하던|샀던)\s?(?:데|곳|집)/, HAGGLE = /맞춰|깎|할인|가능|(?<!어떻게\s?)되나|(?<!어떻게\s?)될까|되죠|비슷|그\s?(?:값|가격)/;
/* 「3일 전까지 주문」, 「예약은 이틀 전까지」, 「일주일 전 예약」, 「제작 기간 3~5일」, 「주문 후 3일 소요」, 「당일 제작 불가」. 손님이 받을 날이 그보다 이르면 해 드릴 수 있는지 사장님이 정한다. 「배송은 2~3일 소요」는 만드는 날이 아니다 */
const BOOK = '(?:주문|예약|신청|접수|부탁|필수|연락|문의|말씀|알려|의뢰)', TAKES = '(?:\\d+\\s*[~-]\\s*)?(\\d+)\\s*(?:영업)?일\\s*(?:정도|가량|이상|이내|내외|안팎)?\\s*';
const LEADS = [new RegExp(`(\\d+)\\s*일\\s*이?전(?:까지|에)?[^.\\n]{0,12}?${BOOK}`), new RegExp(`${BOOK}[^.\\n\\d]{0,10}(\\d+)\\s*일\\s*이?전`), new RegExp(`(?:주문|결제|입금|접수|확인)[^.\\n\\d]{0,10}${TAKES}(?:내\\s?)?(?:에\\s?)?(?:완성|제작|출고|발송)`), new RegExp(`(?:제작|준비|작업|제조|주문|완성|수리|수선)[^.\\n\\d]{0,12}${TAKES}(?:이?\\s?(?:걸|소요|필요)|후(?![가-힣]*\\s*(?:취소|환불|교환))|뒤|입니다|이에요|예요|$|[(),./])`), new RegExp(`${TAKES}이?\\s?(?:걸|소요)`)], ON_THE_WAY = /배송|택배|발송|배달|교환|반품/;
const inDays = t => t.replace(/(\d+)\s*(?:영업|근무)\s*일/g, '$1일').replace(/(\d+)\s*시간(?=\s*이?전)/g, (all, n) => (Number(n) >= 24 ? `${Math.ceil(Number(n) / 24)}일` : all)).replace(/(?<![가-힣])(보름|열흘)(?=\s*(?:이?전|정도|이상|가량|걸|소요|이내|내외|입니다|이?에요|예요|[.,()/]|$))/g, (_, w) => (w === '보름' ? '15일' : '10일')).replace(new RegExp(`(?<![가-힣])(${any(DAYS)})(?=\\s*(?:이?전|정도|이상|가량|걸|소요))`, 'g'), (_, w) => `${DAYS[w]}일`).replace(/(?<![가-힣])(?:일주일|한\s?주)(?=\s*(?:이?전|정도|이상|가량|걸|소요|이내|내외|입니다|이?에요|예요|[.,)]|$))/g, '7일').replace(/(\d+)\s*주일?(?=\s*(?:이?전|정도|이상|가량|걸|소요|이내|내외|입니다|이?에요|예요|[.,()/]|$))/g, (_, n) => `${n * 7}일`).replace(/(?:(\d+)\s?(?:개월|달)|(?<![가-힣])한\s?달)(?=\s*(?:이?전|정도|가량|걸|소요|입니다|이?에요|예요|[.,)]|$))/g, (_, n = 1) => `${n * 30}일`).replace(/(?<![가-힣])전날(?:까지|에)?/g, '1일 전까지');
const SAME_DAY = /당일\s*(?:주문|제작|예약|수령|픽업|접수|발송|배송)?[은는이가도]?\s*(?:불가|안\s*(?:되|돼|됩|받)|어렵|어려|힘들|받지)/;
/* 「주문은 3일 전까지, 취소 불가」의 취소는 주문을 받는 날과 다른 말이다. 「환불은 3일 전까지」, 「예약 변경은 3일 전까지」는 주문을 받는 날이 아니고, 「주문 및 변경은 3일 전까지」는 주문도 그렇다 */
const UNDO = '(?:취소|환불|변경|교환|반품|해지)', TOGETHER_UNDO = new RegExp(`(${BOOK})\\s*(?:및|와|과|이나|또는|[,/·&])\\s*${UNDO}|${UNDO}\\s*(?:및|와|과|이나|또는|[,/·&])\\s*(${BOOK})`, 'g');
/* 「제작기간 3일, 배송 2일」은 만드는 날만 본다 */
const leadOf = t => { const parts = t.replace(TOGETHER_UNDO, '$1$2').split(/(?<=[,.;()/])|(?<=[다며고])\s|\s(?=(?:배송|택배|배달)[가-힣\s:]{0,6}\d)/).filter(s => !CASH.test(s) && !/변경|교환|반품|해지|보증|무상|유효|보관/.test(s)), own = parts.join(' '), made = parts.filter(s => !ON_THE_WAY.test(s)).join(' '); return Math.max(SAME_DAY.test(own) ? 1 : 0, ...LEADS.map((re, i) => Number(re.exec(inDays(i > 2 ? made : own))?.[1] || 0))); };
/* 「3영업일」, 「주말 제외 3일」은 토요일과 일요일, 공휴일을 빼고 센 날수로 견준다 */
const WORKDAY = /영업일|근무일|평일\s?기준|(?:주말|휴일|공휴일|토요일|일요일|토[,·/]\s?일)[^.\n]{0,8}(?:제외|빼고|불포함)/;
const workdays = (today, date) => { const off = restDays(today); let n = 0; for (let t = Date.parse(today) + 864e5; t <= Date.parse(date) && n < 100; t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6 && !off.includes(d.toISOString().slice(0, 10))) n++; } return n; };
/* 부가세를 받는 때를 손님이 말했는지. 「손글씨 카드」의 카드는 결제가 아니다 */
const PAYS = [[/카드/, /카드(?:로|(?:는|은|도)?\s?(?:결제|계산|되|돼|가능|긁|할부|받))(?!\s?(?:하|결제하|계산하)?면\s?(?:더|비싸|추가|수수료|얼마\s?더))/], [/계산서/, /계산서/], [/영수증/, /현금\s?영수증/], [/증빙/, /증빙|계산서|현금\s?영수증/]], paidBy = (r, text) => PAYS.some(([when, said]) => when.test(r.words) && [...text.matchAll(new RegExp(said.source, 'g'))].some(m => !NOT_SO.test(text.slice(m.index + m[0].length))));
/* 「카드로 결제 안 할게요」, 「세금계산서는 필요 없어요」, 「회원은 아니에요」처럼 바로 뒤에서 아니라고 한 말 */
const NOT_SO = /^(?:(?![요다]\s|[요다][.,!?~])[^.,!?\n]){0,10}?(?:하려(?:다|고\s?했)|할까\s?(?:하다|했)|안\s?(?:할|하|해|받|끊|써|쓸|내)|말고|필요\s?(?:는\s?|도\s?)?없|아니|아닌|아녜|빼고|없이|없어|됐[고어]|괜찮)/;
/* 다른 상품의 이름을 적어 그 상품에만 걸리는 말이 아닌지. 「답례품은 7일 전까지 주문」은 답례품을 골랐을 때만 본다. 「A반 45,000원 (재료비 별도)」처럼 상품 옆에 붙여 적은 것은 그 상품의 것이다 */
function goesWith(table, lines) {
  const names = xs => new Set(xs.flatMap(x => nameWords(x.text))), all = names(table.lines), own = names(table.lines.filter(x => lines.has(x.n)));
  return r => { const named = nameWords(r.words).filter(w => all.has(w)), beside = r.ride && table.lines.findLast(x => x.n < r.n); return beside ? lines.has(beside.n) : !named.length || named.some(w => own.has(w)); };
}
/* ── 받는 날에 맞는 값인지 ── 「주말 가족사진」, 「숙박 평일(월~목)」, 「주말 추가금 50,000원」이 있는 가게에서 본다. 값표의 요일과 쉬는 날은 지금 앱이 쓰는 것(solio-shop-days)으로 읽는다.
   on은 요일 숫자(0은 일요일)와 공휴일(h), 공휴일 전날(e), 공휴일 빼고(x)이고, 그날 얼마인지 모르면(「주말은 별도 문의」) price가 null이다 */
const FEAST = /명절|연휴|(?<![가-힣])설(?:날|(?=당일|에|엔|은|[^가-힣]|$))|추석/, RED_DAY = /(?:공휴일|연휴|명절|빨간\s?날|(?<![가-힣])휴일|(?<![가-힣])설(?:날|(?=당일|에|엔|은|[^가-힣]|$))|추석|신정|구정|삼일절|어린이날|석가탄신일|부처님\s?오신\s?날|현충일|제헌절|광복절|개천절|한글날|크리스마스|성탄절)(?!\s*(?:이?\s?(?:지나|지난|끝나)|이후|후에|뒤에|이브|직?전(?![가-힣])|전에|전날|말고|빼고|제외|때문|선물|답례|인사|세트|케이크|쿠키|카드|트리|장식|느낌|분위기|시즌|행사|상차림))/;
/* 「3주일」의 주일은 일요일이 아니다. 「택배 수령과 반납은 평일에만 가능합니다」는 값이 아니라 되는 날이라, 손님이 날을 말했으면 그날 되는지만 본다 */
const weeksOnly = t => t.replace(/(?<=\d|(?<![가-힣])[일이삼한두세네몇])\s?주일/g, '주간'), openOnly = r => r.amount == null && /(?:평일|주말|주중|요일|공휴일|[~-]\s?[월화수목금토일])(?:에|날)?(?:만|에만)\s?(?:가능|받|운영|발송|출고|진행|배송|배달|수령|반납|되|됩)/.test(r.words) && !/할인|할증|추가|요금|가격|특가|이벤트|행사/.test(r.words);
const DAY_OF = '(?:[월화수목금토일]요일|[월화수목금토일](?![가-힣])|평일|주말|주중|공휴일|(?:설|추석)\\s?연휴|연휴|명절|설날|추석)', DAYS_OFF = new RegExp(`(?<![~-]\\s?|[가-힣])(${DAY_OF}\\s?[~-]\\s?${DAY_OF}|${DAY_OF}(?:\\s?(?:[,·ㆍ/&]|[와과]\\s|및)\\s?${DAY_OF})*)\\s?(?:은|는|에는?|엔)?\\s?(?:(?:정기|배송|택배|배달|발송|매장|가게)[은는이가도]?\\s?)?(?:휴무|휴점|쉽니다|쉬는\\s?날|쉬어요)|(?:휴무일?|쉬는\\s?날)[은는]?\\s?[:：]?\\s?(?:매주\\s?)?(${DAY_OF}(?:\\s?[,·ㆍ/&~]\\s?${DAY_OF})*)`);
const onDays = words => daysIn(weeksOnly(words)) + (FEAST.test(words) ? 'h' : ''), WEEKS = new WeakMap(), weekIn = table => {
  if (!WEEKS.has(table)) WEEKS.set(table, weekOf({ pricing: weeksOnly(table.rules.filter(r => !openOnly(r) && !leadOnly(r) && !(r.amount == null && IDLE_TALK(r.words))).map(r => table.rows[r.n - 1]).join('\n')), products: '' }, table.lines.map(x => ({ item: weeksOnly(x.text), price: x.won }))));
  return WEEKS.get(table);
};
/* 요일 on에 적힌 값이 손님이 받을 날의 것인지. 1은 그렇다, -1은 아니다, 0은 알 수 없다. 날을 모르면 글에 적은 요일(「주말에」)로 본다. 공휴일 값을 따로 적지 않은 가게의 평일 공휴일과, 달력에 없는 임시공휴일은 알 수 없다 */
function calendar(text, date, today) {
  const clear = text.replace(/(?:지지난|지난|저번)\s*(?:주|번)?\s*(?:주말|[월화수목금토일](?:요일|욜))/g, ' '), told = [...clear.matchAll(/주말|평일|주중|([월화수목금토일])(?:요일|욜)/g)].filter(m => !dropped(clear.slice(m.index + m[0].length), m[0])).flatMap(([w, one]) => [...(one ? `${'일월화수목금토'.indexOf(one)}` : w === '주말' ? '60' : '12345')]);
  const off = date ? restDays(today || date) : [], d = date && `${new Date(`${date}T00:00:00Z`).getUTCDay()}`, feast = RED_DAY.test(text), rest = date ? off.includes(date) : feast, eve = !!date && off.includes(new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10));
  const fits = on => {
    if (date ? feast && !rest : !rest && !told.length) return 0;
    if (rest) return on.includes('h') ? 1 : !date ? 0 : on.includes('x') ? -1 : /[06]/.test(d) ? (on.includes(d) ? 1 : -1) : on.includes(d) || on.includes('0') ? 0 : -1;
    if (date) return on.includes(d) || (eve && on.includes('e')) ? 1 : -1;
    const n = told.filter(k => on.includes(k)).length;
    return n === told.length ? 1 : n ? 0 : -1;
  };
  // 「금요일」이라고 했는데 받을 날이 토요일로 정해졌으면 어느 쪽이 맞는지 모른다. 「금요일 행사라 전날 받을게요」는 다른 날이 맞다
  // 「이번주토요일」, 「1월 9일토요일」처럼 붙여 쓴 것도 요일이다
  const named = [...clear.matchAll(/(?:(?<![가-힣\d])|(?<=주|\d\s?일))([월화수목금토일])(?:요일|욜)/g)].map(m => `${'일월화수목금토'.indexOf(m[1])}`), torn = !!date && named.length > 0 && !named.includes(d) && !/전날|전\s?날|하루\s?전|이틀\s?전|\d\s?일\s?(?:전|뒤|후)|다음\s?날|담날/.test(clear);
  return { fits, torn, said: !!date || rest || told.length > 0, date, first: on => (rest && on.includes('h') ? 3 : eve && on.includes('e') ? 2 : 1) };
}
/* 「두 명 커트랑 염색이요」는 둘 다 두 명이다. 한 사람만 받는 것이 있으면 손님이 그렇게 말했을 것이다 */
function uneven({ rows, said }) {
  const mine = rows.filter(x => (PER_HEAD.test(x.text) || perHead(x.text)) && !/성인|어른|아동|어린이|아이|학생|남[성자]|여[성자]|유아/.test(x.text)), most = Math.max(...mine.map(x => x.count)), folk = [...said.text.matchAll(/(?<![\d.])(\d+)\s?(?:명(?!함)|사람|인(?![가-힣])|이서?(?=\s))/g)].map(m => Number(m[1]));
  return mine.length > 1 && most > 1 && folk.length > 0 && folk.every(n => n === most) && mine.some(x => x.count < most) && !/만(?=\s|이?요|[,.!?]|$)|(?<![가-힣])(?:저|나|제가|본인)(?:는|은)|나머지|(?<!\d)1(?!\d)/.test(said.text);
}
/* 손님이 사는 층에서 층마다 붙는 돈이 몇 번인지. 층을 말하지 않았으면 undefined, 어디서부터 세는지 적혀 있지 않거나 층을 둘 말했으면 null이다 */
function floorTimes(r, text) {
  const flights = ' 한두세네'.indexOf(/(?<![가-힣])([한두세네])\s?(?:개\s?)?층(?!고|짜리)/.exec(text)?.[1] || ' ') || Number(/(?<!\d)(\d)\s?개\s?층/.exec(inDigits(text))?.[1] || 0), floors = [...new Set([...inDigits(text).matchAll(/(?<![\d.])(\d{1,2})\s?층(?!고|짜리)/g)].map(m => Number(m[1])))], at = floors[0], t = inDigits(r.words), from = /(\d+)\s?층\s?(?:부터|이상)/.exec(t), base = /(\d+)\s?층\s?(?:초과|기준|까지|이하|넘)/.exec(t);
  if (!(at || flights) || !/층\s?(?:당|마다)/.test(r.words)) return undefined;
  if (lifted(text) && new RegExp(`${LIFT}|계단`).test(r.words)) return 0;
  // 「계단으로 세 층 올라가요」는 셋째 층이 아니라 세 번이다
  if (flights && floors.length < 2) return flights;
  return floors.length > 1 ? null : from ? Math.max(0, at - Number(from[1]) + 1) : base ? Math.max(0, at - Number(base[1])) : at > 1 ? null : 0;
}
/* 층마다 붙는 돈이 손님이 사는 층의 횟수와 맞는지. 「2층부터 층당」과 「1층 초과 층당」은 넷째 층이면 세 번이고, 기준을 적지 않은 「층당」은 몇 번인지 가게만 안다. 엘리베이터가 없다는 손님에게 「엘리베이터 없을 시」를 빠뜨렸으면 그 줄을 낸다 */
function stairs(all) {
  const { table, lines, rules, rows, text } = all, theirs = goesWith(table, lines), up = lifted(text);
  const each = table.rules.find(r => { const k = ADDS.includes(r.effect) && r.amount != null && theirs(r) ? floorTimes(r, text) : undefined; return k !== undefined && k !== (rules.get(r.n) || 0); });
  if (each) return each;
  const foot = up === false ? [...table.rules.filter(r => ADDS.includes(r.effect)), ...table.lines.map(x => ({ n: x.n, words: x.text }))].filter(r => ON_FOOT.test(r.words)) : [];
  return foot.some(r => rules.has(r.n) || lines.has(r.n)) ? null : foot.find(r => reach(r.words, rows, all, true) !== false) || null;
}
/* 「목걸이랑 팔찌 촬영이요」는 「주얼리 촬영」 둘이고, 「초5랑 중1 수학이요」는 초등과 중등 둘이다. 하나만 셈했으면 그 줄을 낸다 */
const GEMS = /귀걸이|귀고리|목걸이|팔찌|반지(?![갑하르])/g, GEM_ROW = /주얼리|쥬얼리|액세서리|악세사리/, SCHOOLS = [/(?<![가-힣])초[1-6](?!\d)|초등/g, /(?<![가-힣])중[1-3](?!\d)|중학|중등/g, /(?<![가-힣])고[1-3](?!\d)|고등/g];
function folded1({ rows, units, table, lines, text }) {
  const asked = re => [...text.matchAll(re)].filter(m => !dropped(text.slice(m.index + m[0].length), m[0])).map(m => m[0]), gems = new Set(asked(GEMS)), at = SCHOOLS.filter(re => asked(re).length), gem = rows.find(x => GEM_ROW.test(x.text));
  if (gem && gems.size > units) return gem;
  // 「7살 하나 5살 하나 3살 하나 커트요」는 셋이다
  const ages = [...inDigits(text).matchAll(/(?<!\d)\d{1,2}\s?(?:살|세(?![가-힣])|개월)\s?(?:짜리\s?)?(?:아이|아들|딸|남아|여아|애)?\s?1(?!\d)/g)].length, kid = rows.find(x => /키즈|아동|어린이|유아|아이|소인|초등/.test(x.text) || PER_HEAD.test(x.text) || perHead(x.text));
  if (kid && ages > 1 && units < ages) return kid;
  const level = (re, t) => new RegExp(re.source).test(t);
  return at.length > 1 && !/선행|예비|올라가|진학|입학|인데|졸업/.test(text) && rows.some(x => at.some(re => level(re, x.text))) && (units < at.length || at.some(re => !rows.some(x => level(re, x.text)) && table.lines.some(x => !lines.has(x.n) && level(re, x.text)))) ? rows.find(x => at.some(re => level(re, x.text))) : null;
}
/* 「M 두 장 L 한 장」, 「소, 대 하나씩」인데 한 크기만 셈했으면 빠뜨린 줄을 낸다 */
const SIZE_MARK = /(?<![A-Za-z])(?:XXL|XL|XS|L|M|S)(?![A-Za-z])|(?<![가-힣])(?:특대|대|중|소)(?:형|자)?(?![가-힣])/;
function sizeLeft({ table, lines, text }) {
  const mark = t => SIZE_MARK.exec(outside(t))?.[0].replace(/(?<=[대중소])[형자]$/, ''), rest = t => flat(outside(t).replace(SIZE_MARK, '')), said = k => [...text.matchAll(new RegExp(/[A-Z]/.test(k) ? `(?<![A-Za-z])${k}(?![A-Za-z])` : `(?<![가-힣])${k}(?:[형자]|\\s?사이즈)?(?=\\s?(?:하나|한|두|세|\\d|이?랑|이?나\\s|아니면|하고|[,/]|이?요(?![가-힣])|[은는도]\\s|주세|주시|부탁|씩))`, 'gi'))].some(m => { const after = text.slice(m.index + m[0].length); return !dropped(after, m[0]) && !/^\s?(?:(?:하나|(?:한|두|\d)\s?(?:개|장|벌)?)\s?(?:말고|빼고|아니)|중에|에서)/.test(after); });
  for (const x of table.lines.filter(x => lines.has(x.n))) {
    const own = mark(x.text); if (!own || !said(own)) continue;
    const left = table.lines.find(o => { const k = !lines.has(o.n) && mark(o.text); return k && k !== own && rest(o.text) === rest(x.text) && !table.lines.some(c => lines.has(c.n) && mark(c.text) === k) && said(k); });
    if (left) return left;
  }
  return null;
}
/* 「10자 초과 시 글자당 500원」이 있는 가게에 열두 글자를 말했는데 그 돈이 셈에 없으면 그 줄을 낸다 */
function lettersOver({ table, lines, rules, said }) {
  const told = Math.max(0, ...[...said.text.matchAll(/(?<![\d.])(\d+)\s?(?:글자|자(?![리녀매동재격세료금전루]))/g)].map(m => Number(m[1])));
  return told ? table.rows.find((row, i) => { const m = /(?<![\d.])(\d+)\s?(?:글자|자)\s?(?:를\s?)?(이상|부터|초과|넘|이내|이하|까지)/.exec(inDigits(row)); return m && !lines.has(i + 1) && !rules.has(i + 1) && /초과|넘|추가|글자\s?당|자당/.test(row) && (/이상|부터/.test(m[2]) ? told >= Number(m[1]) : told > Number(m[1])); }) : null;
}
/* 가게가 적은 되는 날과 안 되는 날. 「월요일부터 수요일까지 휴무」, 「월화 휴무」, 「일요일 픽업 불가」, 「택배는 월~목 발송」, 「배송 요일: 화, 목」. off는 안 되는 날들이고 about은 보내는 일(ship)과 찾아가는 일(pick) 가운데 무엇의 말인지다 */
const COUNTED_DAYS = /\d\s?(?:영업\s?)?(?:일|주)/, WHEN_OPEN = /(?:배송|택배|배달|발송|출고|픽업|수령|방문|영업|운영|수업)(?:은|는|\s?(?:요일|시간|일)?\s?:|\s?(?:요일|시간)).*(?:[월화수목금토일](?:요일|\s?[,·~/-]|\s?\d)|평일|주중|주말)/, leadOnly = r => r.amount == null && /제외/.test(r.words) && COUNTED_DAYS.test(r.words);
// 「주말은 전화 상담이 어려워요」, 「주말 주차 불가」는 파는 날도 값도 아니다
const IDLE_TALK = s => /(?:전화|통화|상담|문의|연락|답장|답변).*(?:어렵|어려|힘들|안\s?(?:됩|되|받)|불가|늦|느[려리립])|주차|혼잡|붐비|한가|대기|야간|저녁|새벽/.test(s) && !/휴무|휴점|쉽니다|쉬[는어고]|닫|배송|택배|배달|발송|픽업|수령|영업|운영|원|%|할증|할인|추가|요금|가격|비용|별도|다르|달라|변동|상이|기준|한정/.test(s);
const SUN_ON = '일월화수목금토', A_DAY = '[월화수목금토일](?:요일)?', NOT_ON = /휴무|휴점|쉽니다|쉬(?:는|어|고)|문\s?(?:을\s?)?닫|불가|안\s?(?:돼|되|됩|해|합|하|받|나)|(?:하|나가)지\s?않|(?:배송|발송|택배|배달|영업|운영|픽업|수령|출고|수업|진행|접수|예약)(?:이|은|는)?\s?없(?:음|습|어)|어렵|어려|힘들|제외/, ONLY_ON = /가능|발송|출고|영업|운영|(?:배송|배달|픽업|수령)\s?(?:요일|일(?![가-힣]))/;
function dayRule(words) {
  if (/\d\s*(?:원|%)|할인|할증|추가|요금|가격|이벤트|특가|당일|이전|시작/.test(words)) return null;
  // 「제작 3일 (주말 제외)」는 만드는 날을 세는 말이고, 「주말은 전화가 어려워요」는 파는 날의 말이 아니다
  if (/제외/.test(words) && COUNTED_DAYS.test(words)) return null;
  words = words.split(/(?<=[,/;])/).filter(s => !IDLE_TALK(s)).join('');
  if (/영업|운영/.test(words) && /휴무|휴점|쉽니다|쉬[는어고]/.test(words)) words = /[^/;(]*(?:휴무|휴점|쉽니다|쉬[는어고])[^/;)]*/.exec(words)[0].replace(/^.*\d\s?시\s*,?/, '');
  if (NOT_ON.test(words)) words = words.split(/(?<=[,/])/).filter(s => !/마감|단축|\d\s?시/.test(s) || NOT_ON.test(s)).join('');
  const days = new Set(), add = (a, b = a) => { for (let i = SUN_ON.indexOf(a), k = 0; k < 7; i = (i + 1) % 7, k++) { days.add(i); if (SUN_ON[i] === b) break; } };
  let t = words.replace(new RegExp(`(?<![가-힣])([월화수목금토일])(?:요일)?\\s?(?:부터|에서|[~–-])\\s?([월화수목금토일])(?:요일)?(?![가-힣]*(?:주|간))`, 'g'), (_, a, b) => { add(a, b); return ' '; });
  t = t.replace(/(?<![가-힣\d])([월화수목금토일]{2,6})(?=\s?(?:요일)?\s?(?:정기\s?)?(?:휴무|쉽|쉬|휴점|발송|배송|출고))/g, (_, s) => { for (const d of s) add(d); return ' '; });
  t = t.replace(new RegExp(`(?<![가-힣\\d])${A_DAY}(?:\\s?(?:[,·ㆍ/&]|[와과])\\s?${A_DAY})+(?![가-힣]{2})`, 'g'), s => { for (const m of s.matchAll(/([월화수목금토일])(?:요일)?/g)) add(m[1]); return ' '; });
  t = t.replace(/(?<![가-힣\d])([월화수목금토일])(?=\s?(?:요일)?\s?(?:(?:정기\s?)?(?:휴무|쉽|쉬|휴점)|\d{1,2}\s?(?:시|[:~–-])))/g, (_, s) => { add(s); return ' '; });
  for (const m of t.matchAll(/([월화수목금토일])요일/g)) add(m[1]);
  if (/평일|주중/.test(t)) add('월', '금'); if (/주말/.test(t)) add('토', '일');
  if (!days.size || days.size > 6) return null;
  const shut = NOT_ON.test(words), about = /배송|택배|배달|발송|퀵|출고/.test(words) ? 'ship' : /픽업|수령|방문/.test(words) ? 'pick' : '';
  // 「주말도 가능」, 「토요일은 3시까지 영업」은 그날만 된다는 말이 아니다
  if (!shut && (/(?:요일|평일|주중|주말)도/.test(words) || (days.size < 3 && !/만\s?(?:가능|받|영업|운영|발송|배송|배달|픽업|수령|출고|진행|합|해|돼|되|됩)/.test(words) && !WHEN_OPEN.test(words)))) return null;
  return shut || ONLY_ON.test(words) ? { off: [0, 1, 2, 3, 4, 5, 6].filter(d => days.has(d) === shut).join(''), about } : null;
}
/* 고른 줄마다 받는 날의 값인지 보고, 아니거나 알 수 없으면 까닭을 낸다. 「주말 추가금」은 골랐으면 주말이어야 하고, 주말인데 고르지 않았으면 빠뜨린 것이다 */
function offDate({ table, line, days, picked, text }, cal) {
  const shut = cal.said && table.rules.find(r => { const off = DAYS_OFF.exec(r.words), closed = off && onDays((off[1] || off[2]).replace(/(?<![가-힣])([월화수목금토일])(?![가-힣])/g, '$1요일')), open = !off && openOnly(r) && onDays(r.words); return closed ? cal.fits(closed) === 1 : !!open && cal.fits(open) !== 1; });
  if (shut) return `「${short(shut.words)}」이라고 적어 두셨습니다. 그날 되는지 확인해 주세요.`;
  const sending = SEND.test(text.replace(NO_SHIPS, ' ')), closed1 = cal.said && [...table.rules, ...(table.hours || []).map(words => ({ words }))].find(r => { const d = r.amount == null && dayRule(r.words); return d && (!d.about || (d.about === 'ship') === sending) && cal.fits(d.off) === 1; });
  if (closed1) return `「${short(closed1.words)}」이라고 적어 두셨습니다. 그날 되는지 확인해 주세요.`;
  const unsent = cal.said && /(?:배송|택배|배달|발송)(?!\s?(?:말고|아니|빼고|안))/.test(text) && table.rules.find(r => /(?:배송|택배|배달|발송)/.test(r.words) && /불가|안\s?(?:됩|되|돼|해|합|하)|하지\s?않|쉽니다|쉬어요/.test(r.words) && !/당일|이후|이전|까지|할인|추가/.test(r.words) && onDays(r.words) && onDays(r.words).length < 4 && cal.fits(onDays(r.words)) === 1);
  if (unsent) return `「${short(unsent.words)}」이라고 적어 두셨습니다. 그날 되는지 확인해 주세요.`;
  const extra = picked.map(r => ({ r, on: onDays(r.words) })).filter(x => x.on), odd = extra.find(x => cal.fits(x.on) !== 1);
  if (odd) return `「${short(odd.r.words)}」에 드는 날인지 확인해 주세요.`;
  for (const [n, rows] of days) {
    const x = line(n), mine = rows.find(r => r.item === x.text), called = !cal.date && [...text.matchAll(new RegExp([...flat(x.text)].map(esc).join('\\s?'), 'gi'))].some(m => !dropped(text.slice(m.index + m[0].length), m[0])), paid = r => r.price == null && extra.some(e => [...r.on].some(d => e.on.includes(d)));
    if (mine && !called && cal.fits(mine.on) !== 1) return '요일마다 값이 달라 받는 날의 값이 맞는지 확인해 주세요.';
    if (rows.some(r => r.item !== x.text && r.price !== x.won && !paid(r) && (cal.fits(r.on) === 1 ? !mine || (cal.first(r.on) >= cal.first(mine.on) && !(mine.on.length < r.on.length && [...mine.on].every(d => r.on.includes(d)))) : !mine && !cal.fits(r.on) && (cal.said || r.price != null)))) return '요일마다 값이 달라 받는 날의 값이 맞는지 확인해 주세요.';
  }
  return '';
}
/* 이 총액이 맞는 날(on)과 다시 여쭐 날(not). 요일마다 값이 다른 가게에서 받는 날을 옮기시면 화면이 값을 비우고 여쭙게 한다. 어느 날이든 같은 값이면 null이다 */
function whenGood({ line, days, picked }, cal, today) {
  const extra = picked.map(r => onDays(r.words)).filter(Boolean), dated = [...days].filter(([, rows]) => rows.length), marks = [...extra, ...dated.flatMap(([, rows]) => rows.map(r => r.on))].join('');
  if (!marks) return null;
  const fits = d => extra.every(on => on.includes(d)) && dated.every(([n, rows]) => {
    const x = line(n), hit = narrow(rows.filter(r => r.on.includes(d)));
    return hit.length ? hit.every(r => r.item === x.text || r.price === x.won || (r.price == null && extra.length > 0)) : !rows.some(r => r.item === x.text);
  });
  // 손님이 말한 날은 위에서 이미 맞는 값인지 보았다. 공휴일과 그 전날은 그 요일의 여느 날과 값이 다를 수 있어 요일로 넓히지 않는다
  const off = restDays(today), eve = cal.date && new Date(Date.parse(cal.date) + 864e5).toISOString().slice(0, 10), asked = !cal.date || off.includes(cal.date) || (marks.includes('e') && off.includes(eve)) ? '' : `${new Date(`${cal.date}T00:00:00Z`).getUTCDay()}`;
  const all = [...'0123456he'].filter(d => /\d/.test(d) || marks.includes(d)), on = all.filter(d => d === asked || fits(d)), not = all.filter(d => !on.includes(d));
  return on.length && not.length ? { on: on.join('') + (marks.includes('x') ? 'x' : ''), not: not.join(''), off } : null;
}
/* 「금요일부터 2박」의 둘째 밤은 주말이다. 여러 밤을 묵거나 여러 날을 빌리면 밤마다, 날마다 그 값이 맞는지 본다 */
function laterNights(all, today) {
  const { lines, days, said, heard, line, date, text, picked } = all;
  const long = Math.max(1, ...[...lines].filter(([n]) => days.get(n)?.length).map(([n, count]) => {
    const t = inDigits(line(n).text), unit = LODGING.test(t) ? '박' : LENDING.test(t) || /(?<![\d~-])1\s?일(?!반|단)|하루|일당/.test(t) ? '일' : '', ks = unit ? staysIn(said.text, unit).filter(k => k > 1) : [];
    return ks.length ? Math.max(...ks) : unit === '박' && !setsOf(n, heard).length ? count : 1;
  }));
  if (long < 2) return '';
  // 「주말 추가금 20,000원」은 묵는 밤마다인지 한 번인지 적혀 있지 않다
  const once = picked.find(r => onDays(r.words) && [ONCE, EACH].includes(r.effect) && r.times !== long);
  if (once) return `「${short(once.words)}」을 몇 번 더하는지 값표에 적혀 있지 않습니다.`;
  const first = /([월화수목금토일])(?:요일|욜)/.exec(text)?.[1];
  for (let i = 1; i < Math.min(long, 31); i += 1) {
    const next = date ? calendar('', new Date(Date.parse(date) + i * 864e5).toISOString().slice(0, 10), today) : first ? calendar(`${SEVEN[(SEVEN.indexOf(first) + i) % 7]}요일`, '', today) : null, why = next && offDate(all, next);
    if (why) return why;
  }
  return '';
}
/* 「재료비 10,000원 별도」, 「시안비 별도」. 손님이 청하지 않아도 함께 낼 수 있는 돈이라 고르지 않았으면 넣지 않은 돈으로 알린다 */
const BESIDES = new RegExp(`(?:${EXTRA}|[가-힣]{1,6}\\s?(?:비용|비|료))\\s*[은는이가]?\\s*(?:₩?\\s*[\\d,.]+\\s*(?:만|천)?\\s*원?\\s*)?(?:별도|따로|미포함|불포함|추가(?=\\s*(?:됩|돼|되|발생|로?\\s?(?:받|있|청구)|입니다|[).,]|$))|(?:발생|청구)(?=\\s?(?:합|해|됩|돼|하)))`);
/* 「인쇄 1곳당 3,000원」, 「각인 글자당 500원」은 스무 장이면 스무 번인지 한 번인지 값표만으로 알 수 없다. 「장당」이나 「1장 기준」이 함께 적혀 있으면 안다 */
const perSpot = words => /인쇄|프린|전사|나염|자수|각인|로고|마킹|레터링|문구|이니셜/.test(words) && /(?:곳|군데|면|위치|부위|도|색|글자|자)\s*(?:마다|당(?!일)|씩)/.test(words) && !/(?:장|벌|개|매|점|병|잔|피스|pcs)\s*(?:마다|당(?!일)|씩|기준)/i.test(words);
const EITHER = /[,/·ㆍᆞ+\u2460-\u2473]|\s(?:또는|혹은|or)\s/i;
/* 고른 상품에 걸리는 준비 날짜 */
function tooSoon(table, lines, days, open) {
  const theirs = goesWith(table, lines);
  return [...table.lines.filter(x => lines.has(x.n)).map(x => x.text), ...table.rules.filter(r => (!ADDS.includes(r.effect) || (r.amount == null && SHIP.test(r.words))) && theirs(r)).map(r => r.words)].find(t => (WORKDAY.test(t) ? open : days) < leadOf(t));
}
/* 「모두 채움 받은 지 4주 됐어요」의 모두 채움은 이미 받은 일이다. 「에어컨 청소한 지 1년 됐어요」처럼 다시 맡기려고 꺼낸 말도 있어, 그 말을 빼고 나면 고른 물건의 근거가 남지 않을 때만 여쭌다 */
const SINCE = /(?:(?!할[게께래까라려]|하려|주세요|해\s?주|부탁|원해|싶)[^.!?\n,]){0,24}(?:받은|맡긴|주문한|구매한|구입한|붙인|바꾼|고친|[가-힣]한|\s한|\s산)\s?지\s?[^.!?\n]{0,12}?(?:일|주|달|개월|년|밤|오래|얼마)[^.!?\n,]{0,10}/g, AGAIN = /같은\s?(?:걸|거|것|상품|제품)|똑같|그대로|이번에도|한\s?(?:번|개)\s?더|다시\s?(?:주문|예약|받|하|맡)/;
/* 「이것도 리터치 가격으로 해 주시나요?」는 그 값에 드는지 묻는 말이라 사장님이 정한다 */
const AT_PRICE = /(?:가격|금액|값|정가|할인가|행사가|이벤트가|특가|도매가|단골가|최저가)(?:으로|로)도?\s?(?:해\s?(?:주시|주실|줄)|[되될]|가능|안\s?[되될돼])/;
/* 「예산은 8만원 안쪽」은 서로 다르게 아는 값이 아니라 쓸 수 있는 돈이다. 셈한 값이 그 안이면 그대로 둔다. 「예산에 맞춰 주세요」, 「5만원으로 뭐가 좋을까요」는 값을 깎거나 골라 달라는 말이라 사장님이 정한다 */
const PER_BUDGET = /(?:인당|1\s?인|한\s?(?:명|사람|개|분)|개당|하나)[^\d\n.!?]{0,8}$/, CHOOSE = /추천|골라|알아서|맞춰|맞추|깎|네고|할인\s?(?:해|되|가능)|뭐가\s?(?:좋|있|될)|(?:어떤|어느)\s?(?:게|거|걸|것|크기|사이즈|종류)|몇\s?(?:개|장)(?:까지|정도)?\s?(?:가능|되|할|살)/;
const COVERED = /^(?:(?:모든|모두|전부|전\s?(?:상품|제품|품목|메뉴)|상기|위의?|표시된?|적힌|기재된?|안내된?|아래|가격|금액|요금|비용|상품|제품|메뉴|판매가|단가|[은는이가에도의]|에는)\s*)*(?:(?:배송|택배)\s?비?[은는이가도]?\s*(?:모두\s*|전부\s*|다\s*)?(?:포함|무료)|무료\s?(?:배송|택배))/;
const budget = (text, m) => /예산[^\d\n.!?]{0,14}(?:1\s?[인명개][^\d\n.!?]{0,3})?$/.test(text.slice(Math.max(0, m.start - 20), m.start)) || /^\s*(?:정도|쯤|안쪽|이내|안|선|내외|까지)?[가-힣\s]{0,4}예산/.test(text.slice(m.end, m.end + 16));
/* 「티셔츠 1장 12,000원」의 1장은 하나의 값이라는 표시다. 지금 앱의 규칙 읽기(solio-studio-orders의 offers)처럼 이름에서 떼어 세는 말(per)로 둔다. 같은 상품을 다른 묶음으로도 팔면(「증명사진 1장」과 「4장」) 적힌 그대로 둔다 */
function eachIn(table, x) {
  const one = eachOf(x.text), name = t => flat(eachOf(t)?.name || t), mine = one && flat(one.name);
  return one && one.per !== '시간' && !table.lines.some(o => o.n !== x.n && !o.min && !o.max && (name(o.text) === mine ? o.won !== x.won : flat(o.text).startsWith(mine) && /^\(?\d/.test(flat(o.text).slice(mine.length)))) ? one : null;
}
/* 「대량 주문은 문의 주세요」, 「30장 이상 할인」처럼 많이 시키면 값이 달라진다고만 적고 얼마인지는 적지 않은 안내에 드는 주문인가. 걸리면 한 개 값을 그대로 곱하지 않고 여쭌다.
   잣대는 지금 앱의 규칙 읽기(solio-order-shop의 stepped)와 같다. 다만 몇 개부터인지 적지 않은 「대량」은 스무 개, 「단체」는 열부터로 보고, 고른 줄이 이미 많이 살 때의 값이면 걸리지 않는다 */
const UNSAID = /문의|협의|상담|할인|조정|저렴|싸게|특가|우대|달라|다[르른릅름]|(?<!이)상이|별도|견적|연락|전화|톡|디엠|DM|내려|낮[아춰]|도매가/, MASS = /대량|다량|단체|도매/;
const NOT_PRICE = /배송|배달|택배|퀵|출장|주차|예약금|계약금|보증금|취소|환불|위약|노쇼/, unsaid = r => UNSAID.test(r.words) && !/\d\s*(?:원|만|천|%|P)|무료/.test(r.words) && !/(?:할인|우대|조정|차이)[가-힣\s]{0,8}(?:없|않|불가|안\s?(?:돼|되|됩|합|해))/.test(r.words);
/* 고르지 않았는데 이 주문이 문턱에 드는 규칙. noted는 같은 말을 두 번 적은 것인지 본다 */
function overlooked(all, noted) {
  const { table, lines, rules, rows, text, heard } = all, offer = x => { const one = eachOf(x.text); return { item: one?.name || x.text, raw: x.text, ...(one ? { per: one.per } : {}) }; }, menu = table.lines.map(offer), theirs = goesWith(table, lines), mine = rows.flatMap(x => nameWords(x.text));
  const chosen = [...lines].map(([n, count]) => [table.lines.find(x => x.n === n), count]).filter(([x]) => !x.min && !MASS.test(x.text));
  // 「깃대 1m 이상 7,700원 더함」은 깃대를, 「3회 이상 수정 시 별도」는 수정을 청한 손님에게만 하는 말이다. 「보조 인력비 3시간 이상 50,000원 추가」는 청하지 않아도 붙는 돈이다
  const foreign = r => {
    const act = /수정|재작업|재촬영|변경|방문|연체|지각|결석|대기|보관|소요|걸리/.exec(r.words)?.[0]; if (act && !heard.told(act)) return true;
    const names = nameWords(/^([^\d]{2,16}?)[은는이가]?\s*(?=\d)/.exec(unmoney(r.words))?.[1] || '').filter(w => !PLAIN_ADD.test(w) && !/^(?:연속|연박|장기|동시|한번|합산|합계|최소|기간|수강|등록|대여|예약|수량|인원|길이|가로|세로|높이|너비|지름|두께|무게|체중|몸무게|거리|왕복|편도|이동|원본|분량|나이|연령|노령|시니어|경로|어르신|어린이|아동|건물|엘리베이터|엘레베이터|엘베|승강기|계단)/.test(w)); return names.length > 0 && !BESIDES.test(unstep(r.words)) && !names.some(w => mine.some(m => m.includes(w) || w.includes(m)) || heard.told(w)); };
  // 「정규반 3개월 330,000원」을 골랐으면 「3개월 이상 등록 시 할인」은 이미 그 값에 든 말이다
  const priced = r => rows.some(x => stepsOf(r.words, true).some(s => number(new RegExp(`(\\d+)\\s*(?:${SPANNED[s.unit]})`, 'i').exec(inDigits(x.text))?.[1] || '0') >= Math.max(2, s.min)));
  // 「소(10cm 미만)」과 「중(20cm 미만 +2,000)」이 함께 있으면 8cm는 소다
  const upTo = w => { const s = stepsOf(w, true); return s.length > 0 && s.every(x => !(x.min > 0) && x.max < Infinity) ? s[0] : null; }, smaller = r => { const m = upTo(r.words); return !!m && [...table.rules, ...table.lines.map(x => ({ n: x.n, words: x.text }))].some(o => { const s = o.n !== r.n && upTo(o.words); return s && s.unit === m.unit && s.max < m.max && reach(o.words, rows, all, true) === true; }); };
  return table.rules.find(r => {
    const open = r.amount == null;
    if (rules.has(r.n) || r.free || r.always || r.past || r.fee || NOT_PRICE.test(r.words) || (open ? !unsaid(r) : !ADDS.includes(r.effect)) || /\d\s?(?:견|묘|마리|인|명)\s?추가/.test(r.words) || smaller(r) || noted(r) || !theirs({ ...r, words: r.words.replace(MASS, ' ') }) || foreign(r) || (open && priced(r))) return false;
    if (open) {
      const least = /\d/.test(r.words) ? 0 : /대량|다량|많이|도매/.test(r.words) ? 20 : /단체/.test(r.words) ? 10 : 0;
      if (chosen.some(([x, count]) => (least && count >= least) || (least < 20 && bulkIn({ pricing: table.rows[r.n - 1].replace(/도매가/g, '도매 가격'), products: '' }, menu, offer(x), count, text)))) return true;
    }
    return !r.min && !r.max && !('under' in r) && !('over' in r) && !lap(r.words) && !(ON_FOOT.test(r.words) && lifted(text)) && reach(r.words, rows, all, open ? 'open' : true);
  });
}
/* 깎거나 더 받는 까닭과 손님이 그 까닭을 말하는 꼴. 「후기 보고 왔어요」와 「추천해 주세요」는 그 까닭을 말한 것이 아니다 */
const GROUNDS = [
  [/첫\s?(?:방문|주문|구매|거래|이용|예약|고객|손님|등록)|신규|처음/, /첫\s?(?:방문|주문|구매|거래|이용|예약|고객|손님|등록)|신규|처음\s?(?:이에|이고|인데|입니|이라|방문|주문|구매|이용|예약|등록|왔|뵙|가[요는려보])/, /기존|재(?:방문|구매|주문|이용|등록)|단골|[두세네]\s?번째/],
  [/재(?:방문|구매|주문|이용|등록)|단골/, /재(?:방문|구매|주문|이용|등록)|단골|[두세]\s?번째\s?(?:방문|주문|구매|이용)/, /첫\s?(?:방문|주문|구매|거래|이용|예약)|처음\s?(?:이에|이고|인데|입니|이라|방문|왔|뵙|가[요는려보])/], [/학생|청소년|수험생/, /학생|청소년|수험생/], [/현금|이체|무통장/, /현금|계좌\s?이체|이체\s?(?:할|하|로)|무통장/],
  [/후기|리뷰/, /(?:후기|리뷰)[가-힣]{0,2}\s?(?:꼭\s?|잘\s?|예쁘게\s?)?(?:작성|쓸|쓰|써|남기|남길|올리|올릴|적을|이벤트|할인|약속|참여)/], [/급행|긴급/, /급행|긴급|급해|급하|급한/], [/당일/, /당일\s?(?:제작|주문|예약|수령|픽업|배송|발송|출고|할증|급행)/],
  [/회원|멤버십/, /회원|멤버십/], [/픽업|방문\s?(?:수령|포장)|직접\s?수령/, /픽업|방문\s?(?:수령|포장)|직접\s?(?:수령|가지러|찾)|찾으러|가지러/], [/생일/, /생일\s?(?:할인|쿠폰|이벤트)/], [/지인|소개|추천/, /소개로|소개\s?(?:받|할인)|지인\s?(?:소개|추천|할인)|추천\s?(?:받|할인|으로\s?왔)/],
  [/[2-9]\s?(?:가구|세대|집)/, /(?:[2-9]|두|세|네|몇)\s?(?:가구|세대|집(?!\s?(?:안|에|기)))/], [/군인|장병|경찰|소방/, /군인|장병|경찰|소방/], [/다자녀/, /다자녀/], [/경로|어르신/, /경로\s?(?:우대|할인)/], [/팔로우|인스타|SNS/i, /팔로우|인스타\s?(?:할인|이벤트)/], [/카드/, /카드(?:로|\s?(?:결제|계산|할부))(?!\s?(?:하|결제하|계산하)?면\s?(?:더|비싸|추가|수수료|얼마\s?더))/],
];
/* 「비회원」, 「안 급해요」처럼 앞에서, 「첫 방문이 아니에요」, 「가입 안 했어요」, 「급하지는 않아요」처럼 뒤에서 아니라고 한 말 */
const NOT_YET = /(?:비|미|안|못)\s?$/, NOT_DONE = /^[^.,!?\n]{0,8}?안\s?했|^[가-힣]{0,2}지\s?(?:는|도)?\s?않/;
const heardSo = (re, text) => { const all = [...text.matchAll(new RegExp(re.source, 'gi'))], no = m => { const after = text.slice(m.index + m[0].length); return NOT_YET.test(text.slice(0, m.index)) || /^\s?(?:가입\s?(?:[을은]\s?)?(?:전|해야|하면|하려|할|안|어떻|어디|방법|되[나면]|가능|예정|신청할)|등록\s?(?:하면|하려|할|해야|예정)|이면\s?(?:[^.!?\n]{0,10}(?:나요|까요|돼요|되죠|[?]))|\s?(?:할인|혜택)[이은는]?\s?(?:뭐|무엇|있나|있어요\s?\?|어떻|되나|받으려)|이?었|[을를]?\s?탈퇴)/.test(after) || NOT_SO.test(after) || NOT_DONE.test(after); }; return { yes: all.some(m => !no(m)), no: all.length > 0 && all.every(no) }; };
const groundsOf = r => { const t = unmoney(r.words); return GROUNDS.filter(([when]) => when.test(t)); }, claimed = (r, text) => groundsOf(r).some(([, said]) => heardSo(said, text).yes);
/* 그 까닭이 아니라고 말한 손님인지. 「재방문입니다」는 첫 방문이 아니라는 말이고, 「기존 회원」은 신규가 아니라는 말이다 */
const denied = (r, text) => groundsOf(r).some(([, said, against]) => { const { yes, no } = heardSo(said, text); return no || (!yes && !!against && heardSo(against, text).yes); });
/* 「회원만 3개 이상 무료배송」, 「신규 회원 10만원 이상 5% 할인」은 그런 손님이라고 말했을 때만 그렇다 */
const FOR_WHOM = /첫\s?(?:방문|주문|구매|거래|이용|예약|고객|손님|등록)|신규|재(?:방문|구매|주문|이용|등록)|단골|회원|멤버십|학생|군인|장병|경찰|소방|다자녀|경로/, entitled = (r, text) => !FOR_WHOM.test(unmoney(r.words)) || (!denied(r, text) && groundsOf(r).filter(([when]) => when.test(FOR_WHOM.exec(unmoney(r.words))[0])).every(([, said]) => heardSo(said, text).yes));
/* 가게가 손님에게 가야 하는 말. 「매장에 방문할게요」는 손님이 가는 것이다 */
const COME_OVER = /출장|(?<![가-힣])와\s?(?:주[세시실]|줄\s?수|봐\s?주)|오셔서|오실\s?수|집으로\s?(?:오|와)|방문\s?(?:수리|설치|부탁|해\s?주)/;
const WHEELS = '타이어|바퀴|튜브|휠|브레이크|패드|디스크|쇼바|범퍼';
function total(table, answer, raw, { today = '', date: known0 = '' } = {}) {
  // 「브레이크 패드 앞뒤 세트 120,000원」은 한 벌 값이고, 「앞뒤 타이어 닳았는데 일단 뒤만요」는 하나다
  const bothEnds = part => !table.rows.some(r => /앞\s?뒤/.test(r) && r.includes(part)) && !/(?:앞|뒤|뒷)\s?(?:쪽|바퀴|타이어)?\s?(?:것|거|꺼)?만(?=\s)/.test(str(raw));
  // 받을 날은 앱의 규칙이 이미 읽은 것이 먼저고, 없을 때만 AI가 읽은 것을 본다
  // 「2027-01-04」처럼 해까지 적은 날이 하나면 AI가 빠뜨렸거나 다른 해로 적어 와도 그날이다. 지난 날은 전에 맡긴 날이라 보지 않는다
  // 「그거 말구 이거요」의 구는 고고, 「앞뒤 타이어」는 타이어 둘이다
  // 「4kg였는데 지금은 6kg」의 4kg은 옛 무게고, 「앞 타이어랑 뒤 타이어」는 앞뒤 타이어다. 방의 수로 값이 갈리는 집에서 「화장실 두 개」는 맡기는 수가 아니다
  const homes = table.lines.some(x => /투룸|쓰리룸/.test(x.text)), named0 = /원룸|투룸|쓰리룸|\d\s?박|숙박|묵/.test(str(raw));
  const sized = table.lines.some(x => /(?<![가-힣])(?:특대|대|중|소)(?![가-힣])/.test(x.text)), text = headTotal(spanText(str(raw).replace(/(?<![가-힣])(특대|대|중|소)자(?=\s|[로는은를도,.!?]|이?요|$)/g, (all, k) => (sized ? k : all)).replace(/(말|아니|빼|하|이|있|없|않)구(?=\s|요|[,.!?~]|$)/g, '$1고'), table).replace(/\d+(?:\.\d+)?\s?(?:kg|키로|킬로)(?:[이은는]?\s?(?:아니고|아니라|말고)|(?:이?었|였)는데|인\s?줄\s?알았는데)[^\d\n]{0,10}(?=\d)/gi, '').replace(/(?:화장실|욕실|베란다|거실|주방)[이은는도]?\s?(?:하나|둘|셋|(?:한|두|세|\d)\s?(?:개|곳|칸))/g, all => (homes && !table.rows.some(r => /화장실|욕실|베란다|거실|주방/.test(r)) ? ' ' : all)).replace(new RegExp(`앞\\s?(?:쪽\\s?)?((?:(?:${WHEELS})\\s?){1,2})(?:이?랑|하고|[과와,도]|및)?\\s?(?:뒤|뒷)\\s?(?:쪽\\s?)?\\1`, 'g'), '앞뒤 $1').replace(new RegExp(`앞\\s?(?:이?랑|하고|[과와,·/])\\s?뒤(?=\\s?(?:${WHEELS}))`, 'g'), '앞뒤').replace(new RegExp(`앞\\s?뒤\\s?(?:로\\s?|모두\\s?|다\\s?)?(${WHEELS})(?!\\s?(?:[2두]|둘(?!\\s?다)))`, 'g'), (all, part) => (bothEnds(part) ? `${part} 두 개` : all)).replace(new RegExp(`(${WHEELS})([^.\\n]{0,15}?)앞\\s?뒤\\s?(?:로\\s?)?(?:둘\\s?다|다|모두|전부|하나씩|한\\s?개씩)?(?=\\s?(?:이?요|이에요|예요|갈[아고]|교체|교환|바꿔|바꾸|얼마|부탁|해\\s?주|[,.!?\\n]|$))`, 'g'), (all, part, mid) => (bothEnds(part) ? `${part}${mid}두 개` : all)).replace(/방\s?(?:이\s?)?(?:(둘|두\s?개|2\s?개)|셋|세\s?개|3\s?개)(?!\s?만)/g, (all, two) => { const home = two ? '투룸' : '쓰리룸'; return !named0 && table.lines.some(x => x.text.includes(home)) && !table.rows.some(r => /방\s?(?:하나|한\s?개|\d\s?개?|한\s?칸)?\s?(?:당|마다|추가)/.test(r)) ? home : all; }), table), full = [...new Set([...text.matchAll(/(?<![\d.])(20\d\d)\s?(?:[-./]|년)\s?(\d{1,2})\s?(?:[-./]|월)\s?(\d{1,2})(?!\d)/g)].map(m => day(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`)).filter(d => d && (!today || d >= today)))], ai = day(answer?.date), read = full.length === 1 && (!ai || (ai !== full[0] && ai.slice(5) === full[0].slice(5))) ? full[0] : dated(text, ai), date = day(known0) || (read && offDay(text, read, today) ? '' : read), rows = [], pass = why => ({ human: true, why, won: null, rows, later: [], ...called(), date }), broken = 'AI의 답을 읽지 못했습니다.';
  // 개수의 근거는 AI가 본 글, 곧 연락처와 주소를 가린 글에서만 찾는다
  const lines = new Map(), rules = new Map(), from = new Map(), seen = maskSaid(text), said = numbersIn(seen, table);
  // 화면에 세울 이름과 세는 말. 여러 가지를 함께 시켰으면 세는 말이 하나가 아니다
  const called = () => { const x = lines.size ? line([...lines.keys()][0]) : null, one = x && eachIn(table, x); return { item: one?.name || x?.text || '', per: (lines.size === 1 && one?.per) || '' }; };
  if (!isObj(answer)) return pass(broken);
  const line = n => table.lines.find(x => x.n === n), rule = n => table.rules.find(x => x.n === n);
  // 번호가 줄마다 하나라 값 줄과 규칙 줄을 바꿔 담아 와도 제자리로 돌린다. 설명 줄은 규칙으로 골라도 더할 돈이 없고, 물건으로 고르면 무엇인지 알 수 없다.
  // 같은 번호가 한 칸에 두 번 오면(「흰색 둘, 분홍 셋」) 더하고, 두 칸에 걸쳐 오면 두 번 셈할 수 있어 넘긴다
  // 번호 줄은 가린 글이라 「① 리본」이 「1 리본」이 되어 있을 수 있다
  const heads = (n, words) => [rule(n)?.words || '', table.rows[n - 1]].map(t => flat(rowName(t))).flatMap(t => [t, t.replace(/^\d{1,2}(?=[가-힣])/, '')]).some(t => t && flat(words).startsWith(t));
  const under = n => (!line(n) && line(n + 1) && !line(n + 2) && heads(n, line(n + 1).text) ? n + 1 : n);
  // 「리본」과 「+1,700원」이 두 줄로 적혀 있어 AI가 이름 줄을 골랐으면 바로 아래의 돈을 고른 것이다
  const paid = n => { const next = rule(n + 1); return rule(n) && !ADDS.includes(rule(n).effect) && next && ADDS.includes(next.effect) && !list(answer.rules).some(x => x?.n === n + 1) && heads(n, next.words) ? n + 1 : n; };
  for (const [x, count, thing] of [...list(answer.lines).map(x => [x, x?.count, true]), ...list(answer.rules).map(x => [x, x?.times, false])]) {
    const n = whole(x?.n, table.rows.length) ? (thing ? under : paid)(x.n) : x?.n, into = line(n) ? lines : rule(n) && ADDS.concat(thing ? [] : EFFECTS).includes(rule(n).effect) ? rules : null;
    if (!whole(n, table.rows.length) || !whole(count) || (into ? from.has(n) && from.get(n) !== thing : thing)) return pass(broken);
    if (into) { from.set(n, thing); into.set(n, (into.get(n) || 0) + count); }
  }
  for (const [n, count] of lines) { const x = line(n); rows.push({ text: x.text, won: x.won, count, sum: (x.won || 0) * count, fee: false }); }
  if (answer.human === true || !lines.size) return pass('적어 두신 값표만으로는 값이 하나로 정해지지 않습니다.');

  // 셈하기 전에 AI가 고른 것마다 손님 글과 값표에서 근거를 찾는다. sums는 고른 개수로 만들 수 있는 합이다
  const picked = [...rules].map(([n, times]) => ({ ...rule(n), times })).filter(r => !r.always), counts = [...lines.values()], units = counts.reduce((a, b) => a + b, 0), sums = new Set([0]);
  for (const c of counts) for (const s of [...sums]) if (sums.size < 2000) sums.add(s + c);
  // 「다음 주에」라고만 한 손님의 요일은 AI가 고른 날로 정하지 않는다
  const sure = day(known0) || (/[월화수목금토일](?:요일|욜)|\d\s?일|\d\s?[월/]\s?\d|오늘|내일|낼|모레|글피/.test(inDigits(text)) ? date : ''), lean = leaning(text, sure), week = weekIn(table), days = new Map(week ? [...lines.keys()].map(n => [n, daysFor(week, { item: weeksOnly(line(n).text), price: line(n).won }, '').map(r => ({ ...r, item: table.lines.find(x => weeksOnly(x.text) === r.item)?.text ?? r.item }))]) : []), cal = calendar(text, sure, today);
  const all = { table, lines, rules, rows, picked, counts, units, sums, said, lean, heard: hearing(table, said, lean), held: inside0(table, lines), text, date: sure, line, days };
  const shut = shutOut(table, lines, all.heard, sure);
  if (shut) return pass(`값표에 「${short(shut)}」라고 적혀 있어 지금 파는지 확인이 필요합니다.`);
  for (const [n, count] of lines) { const why = unsure(line(n), count, all); if (why) return pass(why); }
  if (AT_PRICE.test(text)) return pass('손님이 말한 값으로 해 드릴 수 있는지 확인해 주세요.');
  if ([text, inDigits(text)].some(t => ORDERED.test(t)) && !ANEW.test(text)) return pass('받아 둔 주문을 고쳐 달라는 글인지 확인해 주세요.');
  const fresh = AGAIN.test(text) ? seen : seen.replace(SINCE, ' ');
  if (fresh !== seen) {
    const now = numbersIn(fresh, table), heard = hearing(table, now, lean);
    const only = n => { const names = nameWords(bare(line(n).text)); return names.some(all.heard.like) && !names.some(heard.like) && table.lines.some(x => !lines.has(x.n) && x.won !== line(n).won); };
    if ([...lines].some(([n, count]) => only(n) || unsure(line(n), count, { ...all, said: now, heard, text: fresh }))) return pass('이미 받으신 일을 말한 글이라, 새로 청한 것이 무엇인지 확인이 필요합니다.');
  }
  const ahead = date ? (Date.parse(date) - Date.parse(today)) / 864e5 : NaN, soon = today && (date || saysDay(text)) && tooSoon(table, lines, ahead >= 0 ? ahead : 0, ahead > 0 ? workdays(today, date) : 0);
  if (soon) return pass(`「${short(soon)}」에 맞는 날짜인지 확인해 주세요.`);
  if (cal.torn && (week || picked.some(r => onDays(r.words)))) return pass('손님이 말한 요일과 받을 날이 달라 어느 날인지 확인이 필요합니다.');
  const old = outdated(all, date || today, !!date);
  if (old) return pass(`「${short(old)}」이 받으실 날의 값인지 확인해 주세요.`);
  const apart = offDate(all, cal) || laterNights(all, today);
  if (apart) return pass(apart);
  if (unshared(all) || unstayed(all)) return pass('손님 글에서 개수를 확인하지 못했습니다.');
  const few = underLeast(all);
  if (few) return pass(`「${short(few.words)}」보다 적은 주문이라 확인이 필요합니다.`);
  const asked = unpicked(all);
  if (asked) return pass(`손님이 말한 「${short(asked.text)}」이 셈에 들어 있지 않습니다.`);
  if (uneven(all)) return pass('손님이 말한 사람 수와 고른 개수가 다릅니다.');
  const single = folded1(all) || sizeLeft(all);
  if (single) return pass(`「${short(single.text)}」을 몇 개로 셈하는지 확인해 주세요.`);
  const extra = beyond(all);
  if (extra) return pass(`「${short(extra.words)}」을 더하는지 확인해 주세요.`);
  const lost = doubled(all) || leftOut(all) || (MURKY.test(said.text) ? '손님이 무엇을 빼 달라고 했는지 둘로 읽혀 확인이 필요합니다.' : '');
  if (lost) return pass(lost);
  const adds = [], rates = [];
  for (const r of picked) {
    // 「주말 단체 촬영 시 3만원 추가」는 증명사진에 더하는 돈이 아니다
    const why = unsureRule(r, all) || (onDays(r.words) && !goesWith(table, lines)(r) ? `「${short(r.words)}」이 고른 상품에 붙는 돈인지 확인해 주세요.` : '') || (adds.some(x => again(x, r)) ? `「${short(r.words)}」이 값표에 두 번 적혀 있어 한 번만 더하는지 확인해 주세요.` : '');
    if (why) return pass(why);
    if (ADDS.includes(r.effect)) (r.effect === PLUS || r.effect === MINUS ? rates : adds).push(r);
  }

  const vague = rows.some(x => x.count > 1 && !perSpot(x.text)) && [...rows.map(x => x.text), ...picked.map(r => r.words)].find(perSpot);
  if (vague) return pass(`「${short(vague)}」을 몇 개에 더하는지 값표에 적혀 있지 않습니다.`);
  // 「타르트 2+1 행사」면 셋을 산 손님은 둘 값만 낸다
  const gives = table.rules.find(r => (!ADDS.includes(r.effect) || r.amount == null) && goesWith(table, lines)(r) && [...r.words.matchAll(ONE_MORE), ...inDigits(r.words).matchAll(BUY_GET)].some(m => Math.max(...counts) >= Number(m[1]) + Number(m[2])));
  if (gives) return pass(`「${short(gives.words)}」에 드는지 확인해 주세요.`);

  const least = table.rules.find(r => {
    if (!r.least) return false;
    // 「흑백 출력(전체금액이 9,000원 이하는 받지 않습니다)」은 함께 맡긴 제본까지 더한 값으로 본다
    const own = namedIn(r, table), any = !own || [...lines.keys()].some(n => own.has(n)), whole = !own || /전체\s?(?:금액|가격)|총\s?(?:금액|액|합)|합계/.test(r.words) || [...lines.keys()].every(n => own.has(n));
    if (!any) return false;
    return (whole ? rows.concat(adds.filter(r => !SHIP.test(r.words)).map(r => ({ sum: r.amount * r.times }))).reduce((a, r) => a + r.sum, 0) : [...lines].reduce((a, [n, count]) => a + (own.has(n) ? line(n).won * count : 0), 0)) < r.least;
  });
  if (least) return pass(`「${short(least.words)}」보다 적은 값이라 확인이 필요합니다.`);
  // 배송비처럼 합계로 갈리는 돈은 물건값을 모두 더한 뒤에 본다
  const goods = rows.reduce((a, r) => a + r.sum, 0), sub = goods + adds.filter(r => !SHIP.test(r.words) && !('under' in r) && !('over' in r)).reduce((a, r) => a + r.amount * r.times, 0);
  // 「쿠키 10,000원 이상 구매 시」, 「쿠키 10개 이상 무료배송」은 쿠키만 센다
  const subOf = r => { const own = namedIn(r, table); return own ? [...lines].reduce((a, [n, count]) => a + (own.has(n) ? (line(n).won || 0) * count : 0), 0) : sub; }, boughtOf = r => boughtFor(r, table, lines) ?? units, gift = table.rules.find(r => r.free && SHIP.test(r.words) && !(/제외|불가|빼고/.test(r.words) && placesOf(r.words).some(p => isThere(p, text))) && (entitled(r, text) && ((r.over && subOf(r) >= r.over) || (r.min && boughtOf(r) >= r.min && (!r.max || boughtOf(r) <= r.max) && goesWith(table, lines)(r)))));
  // 「모든 가격은 배송비 포함입니다」라고 적은 가게에서는 「우체국 택배로 보내 드립니다」가 값을 모르는 배송비가 아니다. 「선물 세트는 배송비 포함」은 그 물건만의 말이다
  const covered = table.rules.some(r => r.effect === NOTE && !('under' in r) && !('over' in r) && COVERED.test(r.words) && !/이상|초과|시(?![가-힣])|구매|주문|결제|제외|미포함|불포함|만\s*(?:포함|무료)/.test(r.words));
  const gated = r => 'under' in r || 'over' in r, idle = r => ('under' in r && subOf(r) >= r.under) || ('over' in r && subOf(r) < r.over), told0 = r => r.amount == null && !/추가|별도|따로|유료|부담|착불|비용|요금|(?:배송|택배|배달|퀵)비/.test(r.words), ships = table.rules.filter(r => ADDS.includes(r.effect) && SHIP.test(r.words) && !idle(r) && !(covered && told0(r))), sent = SEND.test(text.replace(NO_SHIPS, ' ')) || SEND_TO.test(text), self = NO_SHIP.test(text) || PICKUP.test(text.replace(NO_PICK, ' '));
  // 「택배 3,300원, 9만원 이상 무료」인 가게에서 그만큼 샀으면 받을 택배비가 없다. 「퀵은 별도」, 「섬 지역은 추가」는 손님이 그 말을 했을 때만 여쭌다
  const freed = !/퀵|용달|화물|고속|버스|직배|제주|산간|울릉|섬/.test(text) && table.rules.some(r => r.fee === 'ship' && 'under' in r && sub >= r.under && FREE.test(r.words));
  if (ships.some(r => !/착불/.test(r.words)) && !gift && !(freed && !ships.some(r => rules.has(r.n)))) {
    if (ships.some(r => rules.has(r.n)) ? !sent && !seen.includes(HOME) : sent && !self) return pass('배송비를 더하는지 확인해 주세요.');
  }
  // 제주와 섬은 더 받거나 무료배송에서 뺀다고 적어 둔 가게다. 그 줄이 셈에 없으면 여쭌다
  const isle = sent && !self && ISLES.test(text) ? table.rows.findIndex((t, i) => /제주|산간/.test(t) && !rules.has(i + 1) && !lines.has(i + 1) && !/포함|동일|똑같|무관|상관\s?없/.test(t) && !(/제외|불가|안\s?(?:됩|되|돼)|빼고/.test(t) && picked.some(r => SHIP.test(r.words)))) : -1;
  if (isle >= 0) return pass(`「${short(table.rows[isle])}」에 드는 곳인지 확인해 주세요.`);
  const stray = astrayFee(all, gift ? ships.filter(r => MORE_SHIP.test(r.words) || (placesOf(r.words).length && /추가/.test(r.words))) : ships, sent && !self);
  if (stray) return pass(`「${short(stray.words)}」에 드는 곳인지 확인해 주세요.`);
  // 손님이 사는 층은 주소와 함께 가려져 AI가 보지 못한다. 층이나 계단에 붙는 돈이 값표에 있으면 더하는지 여쭌다
  const floor = Number(/(\d+)\s*층/.exec(seen) ? 0 : /(\d+)\s*층/.exec(text)?.[1] || 0);
  if (floor > 1 && table.rules.some(r => ADDS.includes(r.effect) && !rules.has(r.n) && /층(?!고)|계단|사다리|엘리베이터|엘베|승강기/.test(r.words) && floor >= Number(/(\d+)\s*층\s*(?:이상|부터)/.exec(r.words)?.[1] || 2))) return pass('손님이 사는 층에 따라 더하는 돈이 있는지 확인해 주세요.');
  if (rows.some(x => /투룸|쓰리룸/.test(x.text)) && /(?:방|중(?:에서?)?|가운데)\s?(?:방\s?)?(?:하나|둘|(?:한|두|[12])\s?(?:개|칸|곳))\s?만/.test(text)) return pass('집의 일부만 맡기는지 확인해 주세요.');
  if (rows.filter(x => /평(?!일)/.test(x.text)).length > 1 && /(?:전용|실평수|실면적|공급|분양)[가-힣]{0,3}\s?\d+\s?평/.test(text)) return pass('전용면적과 공급면적 가운데 어느 쪽으로 셈하는지 확인해 주세요.');
  // 합계나 수량으로 갈리는 할인과 할증은 AI가 빠뜨렸는지 여기서 안다. 배송비와 출장비는 하나만 받고, 손님이 말한 곳의 것이어야 한다
  // 같은 할인을 요금표와 안내에 두 번 적어 둔 가게도 있다. 하나를 골랐으면 된다
  const noted = r => picked.some(x => ['effect', 'min', 'max', 'under', 'over'].every(k => x[k] === r[k]) && again(x, r));
  const out = picked.find(r => ADDS.includes(r.effect) && rows.some(x => barred(r, x)));
  if (out) return pass(`「${short(out.words)}」에서 빠지는 상품인지 확인해 주세요.`);
  // 「기본출장비 10,000원」과 「평일주간 출장료 10,000원」을 함께 고른 것은 같은 돈을 두 번 받는 것일 수 있다
  const within1 = picked.find(r => r.inside);
  if (within1) return pass(`「${short(within1.words)}」이 고른 값에 이미 들어 있는지 확인해 주세요.`);
  const twofold = picked.find(r => r.fee && !/추가|별도/.test(r.words) && rows.some(x => (r.fee === 'trip' ? /출장\s?(?:비|료|요금)/ : /(?:배송|택배|배달|퀵|운송|운)\s?(?:비|료|요금|임)/).test(x.text)));
  if (twofold) return pass(`「${short(twofold.words)}」을 따로 더하는지 확인해 주세요.`);
  const thin = picked.find(r => ADDS.includes(r.effect) && !SHIP.test(r.words) && 'over' in r && namedIn(r, table) && subOf(r) < r.over);
  if (thin) return pass(`「${short(thin.words)}」에 드는지 확인해 주세요.`);
  // 「어깨 기장 +20,000」이 있는데 손님이 「길이는 어깨에 닿아요」라고 했으면 그 돈이 드는지 보아야 한다
  const longer = table.rules.find(r => ADDS.includes(r.effect) && !rules.has(r.n) && !noted(r) && /기장|길이/.test(r.words) && goesWith(table, lines)(r) && [...r.words.matchAll(HAIR_LENGTH)].some(([w]) => text.includes(w)));
  if (longer) return pass(`「${short(longer.words)}」에 드는지 확인해 주세요.`);
  const missed = table.rules.find(r => ADDS.includes(r.effect) && !rules.has(r.n) && !noted(r) && !rows.every(x => barred(r, x)) && !r.always && !SHIP.test(r.words) && (gated(r) ? !idle(r) : (r.min || r.max) && fits(r, [boughtFor(r, table, lines)].flatMap(own => (own === null || own === units ? [units, said.most] : [own])))));
  if (missed) return pass(`「${short(missed.words)}」에 드는지 확인해 주세요.`);
  const steps1 = stairs(all);
  if (steps1) return pass(`「${short(steps1.words)}」을 몇 번 더하는지 확인해 주세요.`);
  const wordy = lettersOver(all);
  if (wordy) return pass(`「${short(wordy)}」에 드는지 확인해 주세요.`);
  const bulk = overlooked(all, noted);
  if (bulk) return pass(`「${short(bulk.words)}」에 드는지 확인해 주세요.`);
  // 「레터링 추가 3,000원」을 고르지 않았는데 손님이 「레터링」을 청했으면 빠뜨린 것이다
  const heldWords = [...rows, ...picked.map(r => ({ text: r.words }))].flatMap(x => nameWords(x.text)), mineToo = goesWith(table, lines);
  // 「입체, 캐릭터, 로고는 추가금」처럼 여럿을 늘어놓은 줄은 그 가운데 하나만 청해도 붙는 돈이다
  const asked0 = t => { const fresh = nameWords(t).filter(w => !PLAIN_ADD.test(w) && !heldWords.some(m => m.includes(w) || w.includes(m))), core = fresh.filter(w => !WEAK.test(w) && !/^[a-z]+$/.test(w)), need = core.length ? core : fresh; return need.length > 0 && need.every(w => all.heard.told(w) || all.heard.stemmed(w) || all.heard.voiced(w).length); };
  const skipped = table.rules.find(r => {
    if (reach(r.words, rows, all, true) !== undefined || ![ONCE, EACH].includes(r.effect) || r.amount < 0 || rules.has(r.n) || noted(r) || r.fee || r.past || r.min || r.max || gated(r) || nameless(unmoney(r.words)) || !mineToo(r)) return false;
    const plain = unmoney(r.words).replace(PER, ' '), parts = plain.split(EITHER);
    return (!SHIP.test(plain) && !/크기|사이즈|선택/.test(plain) && asked0(plain)) || (parts.length > 1 && parts.some(t => !SHIP.test(t) && !/크기|사이즈|선택/.test(t) && asked0(t)));
  });
  if (skipped) return pass(`「${short(skipped.words)}」을 더하는지 확인해 주세요.`);
  // 「첫 방문이에요」라고 했거나 밤 시각을 말했는데 그 할인과 할증이 셈에 없다. 「전 상품 10% 할인」은 말하지 않아도 드는 것이다
  const clock = clocksIn(text), unclaimed = table.rules.find(r => ADDS.includes(r.effect) && !rules.has(r.n) && !noted(r) && !rows.every(x => barred(r, x)) && !r.pay && !r.always && !r.fee && !gated(r) && !r.min && !r.max && !r.past && !SHIP.test(r.words) && mineToo(r) && (claimed(r, text) || (/당일/.test(r.words) && !!sure && sure === today) || (WHOLE_SHOP.test(r.words) && !GROUNDS.some(([when]) => when.test(r.words))) || (clock.length > 0 && [windowOf(unmoney(r.words))].some(w => w && clock.some(h => inWindow(w, h)))) || (lines.size > 1 && r.amount != null && AT_ONCE.test(r.words))));
  if (unclaimed) return pass(`「${short(unclaimed.words)}」에 드는지 확인해 주세요.`);
  const pay = table.rules.find(r => r.pay && !rules.has(r.n));
  if (pay && paidBy(pay, text)) return pass(`「${short(pay.words)}」에 드는지 확인해 주세요.`);
  const fees = picked.filter(r => r.fee && !idle(r)).map(r => r.fee + MORE_SHIP.test(r.words));
  if (new Set(fees).size < fees.length) return pass('배송비나 출장비를 두 번 더하는지 확인해 주세요.');
  // 「인천은 5만원 (송도는 없음)」인데 송도면 더하지 않는 것이 맞다
  const spared = r => (/\(((?:[가-힣]{2,6}[,\s·/]*)+?)[은는]?\s*(?:없음|제외|무료)\)/.exec(r.words.replace(/\([^()]*(?:구매|주문|이상|결제)[^()]*\)/g, ''))?.[1] || '').split(/[,\s·/]+/).some(p => p.length > 1 && text.includes(p));
  // 「출장비 서울 무료, 경기 50,000원」인데 서울이면 받을 돈이 없다
  const freeAt = r => [...r.words.matchAll(/((?:[가-힣]{2,6}[,\s·/]*)+?)(?:지역|시내|내)?[은는]?\s*(?:무료|없음|0\s?원|포함)/g)].flatMap(m => placesOf(m[1])), paidAt = r => placesOf(r.words).filter(p => !freeAt(r).includes(p));
  if (picked.some(r => r.fee && (spared(r) || (freeAt(r).some(p => isThere(p, text)) && !paidAt(r).some(p => isThere(p, text)))))) return pass('배송비나 출장비를 더하는지 확인해 주세요.');
  const side = picked.find(r => r.fee && [[/관외|시외|외곽/, /관내|시내/], [/관내|시내/, /관외|시외|외곽/]].some(([a, b]) => a.test(r.words) && !b.test(r.words) && uttered(b, text) && !uttered(a, text)));
  if (side) return pass(`「${short(side.words)}」에 드는 곳인지 확인해 주세요.`);
  const far = table.rules.find(r => r.fee && !rules.has(r.n) && !spared(r) && (r.fee === 'trip' ? placesOf(r.words).some(p => isThere(p, text)) && !(freeAt(r).some(p => isThere(p, text)) && !paidAt(r).some(p => isThere(p, text))) : sent && !self && r.words.match(PLACE)?.some(p => text.includes(p))));
  if (far) return pass(`「${short(far.words)}」에 드는지 확인해 주세요.`);
  // 「출장비 20,000원」을 고르지 않았으면 배송비처럼 따로 알린다. 와 달라고 했거나 출장비를 물은 손님이면 더하는지 여쭌다
  const trips = picked.some(r => r.fee === 'trip') || rows.some(x => /출장/.test(x.text)) ? [] : table.rules.filter(r => r.fee === 'trip' && ADDS.includes(r.effect) && r.amount != null && !rules.has(r.n) && !idle(r) && !spared(r) && !(freeAt(r).some(p => isThere(p, text)) && !paidAt(r).some(p => isThere(p, text))) && mineToo(r));
  if (trips.length && COME_OVER.test(text)) return pass(`「${short(trips[0].words)}」을 더하는지 확인해 주세요.`);
  for (const r of adds) {
    if (idle(r)) continue;
    // 무료배송이어도 「먼 지역 추가 배송비」는 그대로 받는다
    if (gift && SHIP.test(r.words) && !/추가/.test(r.words)) { if (!rules.has(gift.n)) return pass(`「${short(gift.words)}」에 드는지 확인해 주세요.`); continue; }
    rows.push({ text: r.words, won: r.amount, count: r.times, sum: r.amount * r.times, fee: true });
  }
  // 「10만원 이상 구매 시 10% 할인」은 합계가 그만큼일 때만 셈한다
  const due = rates.filter(r => !idle(r));
  if (due.length > 1 || (due.length && rows.length > 1 && ((!gated(due[0]) && !/합계|총|전체|결제|모든|[2-9]\s?(?:가구|세대)/.test(due[0].words) && !WHOLE_SHOP.test(due[0].words)) || rows.some(r => r.fee && SHIP.test(r.text))))) return pass(`「${short(due[0].words)}」을 어디까지 셈하는지 값표에 적혀 있지 않습니다.`);
  const taxed = [...lines.keys()].filter(n => line(n).taxed).length, vat = table.rules.find(r => r.always);
  if (!vat && (picked.some(r => r.taxed) || (taxed && (taxed < lines.size || rows.length > lines.size)))) return pass('부가세를 어디까지 더하는지 값표에 적혀 있지 않습니다.');
  const sum = () => rows.reduce((a, r) => a + r.sum, 0), rate = (words, by, base = sum()) => { const won = Math.round(base * by / 100); rows.push({ text: words, won, count: 1, sum: won, fee: true }); };
  // 「쿠키 2만원 이상 구매 시 쿠키만 20% 할인」은 쿠키 값에서만 깎는다. 쿠키만이라고 적지 않았으면 어디까지 깎는지 갈린다
  const own1 = due.length ? namedIn(due[0], table) : null, partly = !!own1 && !WHOLE_SHOP.test(due[0].words) && !/합계|총|전체|모든/.test(due[0].words) && [...lines.keys()].some(n => !own1.has(n));
  if (partly && (rows.some(r => r.fee) || !/[가-힣]만\s*\d+(?:\.\d+)?\s*(?:%|퍼센트|프로)|에\s?(?:한해|한하여|한정)|에만/.test(due[0].words))) return pass(`「${short(due[0].words)}」을 어디까지 셈하는지 값표에 적혀 있지 않습니다.`);
  // 「케이크만 10% 할인 (보냉백 제외)」은 보냉백을 뺀 값에서 깎는다. 빼 둔 것이라고 적지 않은 추가비가 있으면 어디까지 깎는지 갈린다
  const pieces1 = s => tidy(unmoney(s)).split(/[^가-힣A-Za-z0-9]+/).filter(Boolean), without1 = due.length ? [...unmoney(due[0].words).matchAll(/([가-힣A-Za-z0-9·ㆍ,/&\s]{1,40}?)(?:[은는]\s*)?\s*제외/g)].flatMap(m => pieces1(m[1])) : [], kept1 = rows.filter(r => r.fee && without1.length && pieces1(r.text).some(w => without1.includes(w)));
  if (due.length && !partly && rows.some(r => r.fee && !kept1.includes(r)) && /[가-힣]만\s*\d+(?:\.\d+)?\s*(?:%|퍼센트|프로)|에\s?(?:한해|한하여|한정)|에만/.test(due[0].words)) return pass(`「${short(due[0].words)}」을 어디까지 셈하는지 값표에 적혀 있지 않습니다.`);
  for (const r of due) rate(r.words, r.effect === MINUS ? -r.amount : r.amount, partly ? subOf(r) : kept1.length ? sum() - kept1.reduce((a, x) => a + x.sum, 0) : undefined);
  if (vat || taxed) rate('부가세 10%', vat ? vat.amount : 10);

  // 손님이 「5만원이죠?」처럼 금액을 말했는데 고른 값에도 총액에도 없으면 서로 달리 알고 있거나 예산을 말한 것이다
  const won = sum(), known = new Set([won, goods, ...rows.flatMap(r => [Math.abs(r.won), Math.abs(r.sum)]), ...table.rules.flatMap(r => [r.under, r.over, r.under - 1, r.over - 1, ...(ADDS.includes(r.effect) && rows.every(x => barred(r, x)) ? [Math.abs(r.amount)] : [])])]);
  const aside = m => ELSEWHERE.test(text.slice(Math.max(0, m.start - 30), m.start)) && !HAGGLE.test(text.slice(m.end, m.end + 40));
  const told = moneys(text).filter(m => /[만원]/.test(text.slice(m.start, m.end)) && !known.has(m.won) && !aside(m)), spare = told.filter(m => budget(text, m));
  if (told.length > spare.length) return pass('손님이 말한 금액과 셈한 값이 다릅니다.');
  // 예산을 말한 손님에게 이름을 듣지 못한 물건을 고른 것이면 예산에 맞춰 짐작한 것이다
  if (spare.length && (CHOOSE.test(text) || [...lines.keys()].some(n => { const words = nameWords(line(n).text); return words.length && !words.some(all.heard.like) && !numbers(outside(line(n).text)).some(said.has); }))) return pass('손님이 말한 예산에 맞춰 무엇을 권할지 정해 주세요.');
  if (spare.some(m => won > m.won * (PER_BUDGET.test(text.slice(Math.max(0, m.start - 16), m.start)) ? Math.max(...counts) : 1))) return pass('셈한 값이 손님이 말한 예산보다 큽니다.');
  const even = counts.every(c => c === counts[0]) && counts[0] <= 999 && won % counts[0] === 0;
  // 받는 방법을 말하지 않은 손님에게는 배송비를 넣지 않고, 택배로 보낼 때 더 받을 돈을 따로 알려 준다. 카드나 계산서일 때만 받는 부가세와 「재료비 별도」도 그렇다. 금액이 적혀 있지 않으면 won은 null이다
  const theirs = goesWith(table, lines), besides = table.rules.filter(r => reach(r.words, rows.filter(x => !x.fee), all, true) !== false && ADDS.includes(r.effect) && !rules.has(r.n) && !r.pay && !r.always && !gated(r) && !r.min && !r.max && !SHIP.test(r.words) && BESIDES.test(r.words) && theirs(r));
  // 받는 날을 말하지 않은 손님에게는 「주말 추가금」도 그렇게 알린다
  const dayAdds = cal.said ? [] : table.rules.filter(r => ADDS.includes(r.effect) && r.effect !== MINUS && !rules.has(r.n) && !besides.includes(r) && [...days.values()].some(xs => xs.some(d => d.price == null && [...d.on].some(k => onDays(r.words).includes(k)))));
  const later = [...dayAdds.map(r => ({ text: r.words, won: r.effect === PLUS ? Math.round(goods * r.amount / 100) : r.amount })), ...(sent || gift || self ? [] : ships.filter(r => !rules.has(r.n) && r.amount != null && !/착불/.test(r.words)).map(r => ({ text: r.words, won: r.amount }))), ...besides.map(r => ({ text: r.words, won: r.amount })), ...trips.filter(r => !besides.includes(r)).map(r => ({ text: r.words, won: r.amount })), ...(pay && !vat ? [{ text: pay.words, won: Math.round(won * pay.amount / 100) }] : [])];
  const when = whenGood(all, cal, today || date);
  return whole(won, LIMITS.won) ? { human: false, why: '', won, rows, later, ...called(), count: even ? counts[0] : 1, date, ...(gift || freed ? { free: true } : {}), ...(when ? { when } : {}) } : pass('셈한 값이 맞지 않습니다.');
}

/* ── 지금 화면이 받는 꼴 ── note는 문의 읽기(solio-studio-orders의 parse)가 낸 것이다. 단가에 수량을 곱하면 늘 총액이 된다.
   날짜는 지금 규칙이 읽은 것이 먼저고 AI는 빈칸만 채운다. 시각은 규칙이 읽은 그대로 둔다. 무엇을 더했는지는 read.rows에, 받는 방법이나 내는 방법을 말하지 않아 넣지 않은 돈은 read.later에 한 줄씩 있다 */
const BY_WAY = /택배|퀵|배송|배달|출장|설치|포장/, plain1 = t => t.normalize('NFKC').replace(/[^가-힣a-z\d]/gi, '');
/* 규칙 읽기가 「넣지 않았습니다」라고 알리는 받는 방법의 값(item)이 이 총액에 이미 들었거나, 많이 사서 받지 않는 택배비인가 */
const inTotal = ({ rows, free }, item) => (free && /택배|배송|배달/.test(item) && !/퀵/.test(item)) || rows.some(r => (r.fee || /^(?:택배|퀵|배송|배달)/.test(r.text) ? BY_WAY.test(item) && BY_WAY.exec(r.text)?.[0] === BY_WAY.exec(item)[0] : plain1(r.text) === plain1(item)));
function noteWith(note, read) {
  const f = isObj(note.fields) ? note.fields : {}, more = read.rows.filter(r => !r.fee).length - 1, name = baseOf(read.item) || read.item, tail = more > 0 ? ` 외 ${more}가지` : '';
  const item = name ? name.slice(0, 48 - tail.length).trim() + tail : '', date = f.date || read.date;
  const fields = read.human ? { ...f, item: f.item || item, price: null, date } : { ...f, item, count: read.count, price: read.won / read.count, date };
  // 세는 말은 화면에 세운 상품의 것이어야 한다. 「한 벌 가격」이 다른 상품에 붙지 않게 한다
  const { per: was, ...rest } = note, per = read.human && f.item ? was : read.per;
  // 총액이 서면 「택배비는 넣지 않았습니다」, 「가격표의 이 줄 값을 넣었습니다」, 「품목이 여럿이라 비워 두었습니다」처럼 규칙 읽기가 제 값을 두고 한 말은 걷는다. 그대로 두면 사장님이 이미 더한 돈을 또 더하신다.
  // 요일마다의 값도 이 총액이 맞는 날만 남긴다. 안 그러면 추가금까지 더한 총액이 그날의 한 줄 값으로 바뀐다
  if (!read.human) {
    const way = list(note.way).filter(w => !inTotal(read, w.item));
    for (const k of ['loose', 'days', 'way']) delete rest[k];
    Object.assign(rest, way.length ? { way } : {}, read.when ? { days: [{ on: read.when.on, item, price: fields.price }, { on: read.when.not, item: '', price: null }], off: read.when.off } : {});
  }
  return { ...rest, ...(per ? { per } : {}), fields, unread: list(note.unread).filter(k => (k !== 'date' || !date) && (read.human || !['item', 'count', 'price'].includes(k))), read: { human: read.human, why: read.why, won: read.won, rows: read.rows, later: read.later } };
}
/* 「어제 주문한 쿠키 3개로 바꿀게요」, 「아까 시킨 것 날짜만 옮길게요」, 「쿠키 예약했는데 내일로 미뤄 주세요」는 새 문의가 아니라 받아 둔 주문을 고쳐 달라는 말이다.
   「인터넷에서 주문한 커튼 길이 줄여 주세요」처럼 언제 주문했는지 없이 물건을 고쳐 달라는 말은 새 문의다 */
const HAD = '(?:주문|예약|신청|접수|결제|입금|의뢰)', PUT_OFF = '미[뤄루룰]|당[겨기길]|취소|환불', CHANGE = `(?:바[꿀꾸꿔뀌]|변경|옮[길기겨긴]|늘[려리릴]|줄[여이일]|수정해|${PUT_OFF})`;
const ORDERED = new RegExp([
  `(?:아까|방금|좀\\s?전에|어제|어젯밤|그제|그저께|엊그제|지난번?(?:에|주에?)?|저번(?:에|주에?)?|이미|기존에?|며칠\\s?전에?|\\d+\\s?일\\s?전에?|오전에|아침에)\\s?(?:[^.!?\\n]{0,12}\\s)?(?:${HAD}|시[켰킨]|맡[긴겼])[\\s\\S]{0,120}?${CHANGE}`,
  `${HAD}(?:을|를)?\\s?(?:한|했|해\\s?(?:둔|놓은|뒀|놨|두었|놓았)|드[린렸]|넣[은었])[\\s\\S]{0,40}?(?:(?:수량|개수|갯수|날짜|시간|일정|예약|주문|픽업|수령|배송|주소|장소|인원|요일|내일|모레|\\d\\s?${COUNTER})[가-힣]{0,2}\\s?(?:[^.!?\\n]{0,6}\\s)?(?:${CHANGE}|빼\\s?(?:주|줘|드))|(?:수량|개수|갯수)[은을]?\\s?\\d+\\s?${COUNTER}?으?로\\s?(?:해|할|부탁)|${PUT_OFF})`,
  `${HAD}(?:을|를)?\\s?(?:${PUT_OFF})\\s?(?:할게|하려|하고\\s?싶|부탁|해\\s?(?:주|줘))`,
  `${HAD}(?:을|를)?\\s?(?:완료\\s?)?(?:했|넣었|해\\s?뒀|해\\s?놨)는데\\s[^.!?\\n]{0,12}?(?:\\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s?${COUNTER}(?:으?로|만)\\s?(?:수정|변경|바[꿔꾸]|해|할|부탁)`,
].join('|'));
/* 「지난번에 주문한 과자 그대로 하되 상자만 바꿔 주세요」, 「다시 주문할게요」는 새 문의다. 「수량은 그대로 날짜만」, 「그대로 두고」는 받아 둔 주문의 이야기다 */
const ANEW = /같은\s?(?:걸|거|것|상품|제품)|똑같|이번에(?:는|도)|이번엔|한\s?(?:번|개)\s?더(?!\s?늘)|(?:다시|또|새로)\s?(?:주문|예약|받|하(?!나)|맡|시[키킬]|부탁|사)|(?:지난번|저번|작년|예전)(?!\s?주)[^.!?\n]{0,30}(?<![은는]\s?)그대로(?!\s?두)/;
/* 문의 하나를 읽는다. send는 본체의 회사 서버 부르기(solio-work-server의 now)다. 꺼져 있거나 몫이 다했거나 답이 오지 않으면 받은 note를 그대로 돌려주어 지금과 똑같이 움직인다 */
async function readAsk(note, canon, { send, signal, now = Date.now() } = {}) {
  if (!isObj(note) || note.stop || note.change || !str(note.said).trim() || typeof send !== 'function') return note;
  const said = str(note.said), table = said.length > LIMITS.said || SECRET.test(said) || ([said, inDigits(said)].some(t => ORDERED.test(t)) && !ANEW.test(said)) ? { lines: [] } : tableOf(canon?.pricing, canon?.products);
  if (!table.lines.length || table.rows.length > LIMITS.rows) return note;
  // 글이 잘린 채 가면 빠뜨린 물건이 있어도 모른다. 가린 글이 길어졌으면 보내지 않는다
  const doc = maskSaid(said);
  if (!doc || doc.length > LIMITS.said) return note;
  let got;
  try { got = await send({ store: maskSaid(canon.oneLiner).slice(0, LIMITS.store) || '작은 가게', rows: table.rows, doc }, { signal }); } catch { return note; }
  return got?.ok === true && isObj(got.answer) ? noteWith(note, total(table, got.answer, said, { today: new Date(now + 9 * 3600e3).toISOString().slice(0, 10), date: note.fields?.date })) : note;
}

module.exports = { tableOf, maskSaid, numbersIn, total, noteWith, readAsk, EFFECTS, LIMITS };
