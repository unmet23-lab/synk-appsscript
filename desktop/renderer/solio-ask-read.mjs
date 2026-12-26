/* 받은 문의를 견적의 칸으로 읽는다(2026-12-24). DOM이 없다.
   「오늘」의 받은 문의 카드와 가게 업무의 「새 견적」이 같은 읽기를 쓴다. 본체(src/solio-studio-orders.cjs의 parse)가 또렷하게 읽은 값은 그대로 두고,
   비워 둔 날짜(「토요일」), 시각(「4시」), 품목만 여기서 짐작한다. 짐작은 늘 고칠 수 있는 칸이나 읽은 내용으로 보여 드리고 확인을 받는다.
   날이나 시각이 둘 이상이면 고르지 않고 비워 둔다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { josa } from './solio-work-model.mjs';
import { dayPrice } from './solio-day-price.mjs';

export const ASK_FIELDS = Object.freeze(['item', 'price', 'count', 'date', 'time']);
export const ASK_NAMES = Object.freeze({ item: '품목', price: '가격', count: '수량', date: '받는 날', time: '시각' });
const DAY_MS = 86400000, WEEK = '월화수목금토일', PAST = '지난날';
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v : []);
const pad = n => String(n).padStart(2, '0');
const plus = (day, n) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
/* 달이 넘어가도 맞게. 없는 날(2월 30일)이면 비운다 */
const dayAt = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCDate() === d ? x.toISOString().slice(0, 10) : ''; };

/* ── 날짜 ── 「토요일」, 「이번 주 금요일」, 「다음 주 월요일」, 「내일」, 「26일」. 날이 둘 이상이거나 이미 지난 날을 말하면 비워 둔다 */
const DOW = '(?:\\s*(?:\\(\\s*([월화수목금토일])(?:요일|욜)?\\s*\\)|([월화수목금토일])(?:요일|욜)))?';
/* 바로 앞의 몇 글자만 본다. 긴 글에서도 느려지지 않게 */
const before = (s, at) => s.slice(Math.max(0, at - 24), at);
const SEEN = '\u0001', NEXT_TO = /(?:(?<![\d\-.,])(?:3[01]|[12]\d|0?[1-9])(?:[^\S\n]*일)?|\u0001)[^\S\n]*[,~\-–/][^\S\n]*$|(?<!(?:^|\n)[^\S\n]*)\d[^\S\n]*\.[^\S\n]*$|\d\.$/;
/* 「일주일 뒤 토요일」, 「1월 첫째 주 토요일」, 「셋째 토요일」, 「다음 달 토요일」의 요일은 다가오는 그 요일이 아니다. 「배달 토요일」과 「김한주 토요일」은 다가오는 토요일이다 */
const FAR = new RegExp(`(?:${['(?:주일?|달|개월|일|보름|열흘|이틀|사흘|나흘)[^\\S\\n]*(?:뒤|후|전|있다가?|지나서?)', '(?:째|차|마지막|\\d|(?<![가-힣])[한두세네첫])[^\\S\\n]*주(?:차)?', '첫|마지막|[첫둘셋넷섯]째|내년',
  '(?<![가-힣])(?:(?:다다음|다음|담|이번|이|내|매)?[^\\S\\n]*달|[일이삼사오유육칠팔구시십]{0,2}월)(?:[^\\S\\n]*(?:초|중순?|말))?'].join('|')})(?:에|의|인|쯤)?[^\\S\\n,]*,?[^\\S\\n]*$`);
const LASTS = /^[^\S\n]*(?:대여|렌탈|렌트|빌리|빌려|클래스|코스|체험|여행|숙박|이용|보관|숙성|수업|강의|특강|과정|투어|캠프|휴가)/;
const SPACED = /^[^\S\n]+(?=[가-힣\d])(?!오전|오후|새벽|아침|점심|낮|저녁|밤|정오|(?:\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*(?:시|:)|[월화수목금토일](?:요일|욜)|까지|아니면|또는|혹은|중|사이|픽업|방문|수령|받|배송|배달|택배|발송|출고|도착|예약|주문|촬영|찾|가능|되|될|돼|부탁|생일|결혼|웨딩|돌잔치|모임|파티|회식|제사|졸업|개업|오픈)/;
/* 해마다 같은 날. 「크리스마스 케이크」나 「크리스마스 이브 코스」처럼 물건의 이름이면 날로 읽지 않아, 「당일」이나 「에」, 시각이 이어질 때만 본다 */
const HOLIDAYS = [['크리스마스|성탄절', 12, 25], ['(?:밸런|발렌)타인(?:데이)?', 2, 14], ['화이트데이', 3, 14], ['어린이날', 5, 5], ['어버이날', 5, 8], ['스승의\\s*날', 5, 15], ['빼빼로데이', 11, 11]];
export function dayGuess(text, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(today))) return '';
  let rest = str(text).normalize('NFKC');
  const got = new Set(), now = (new Date(today).getUTCDay() + 6) % 7, [y, m, d0] = today.split('-').map(Number);      // 월요일이 0
  // 읽은 날이 있던 자리에는 표시를 남긴다. 까닭이 있어 날로 보지 않은 것(null)은 글에 그대로 둔다
  const take = (re, fn) => { rest = rest.replace(re, (...a) => { const day = fn(...a); if (day === null) return a[0]; got.add(day || PAST); return SEEN; }); };
  // 「다음 달 2일 토요일」처럼 날짜에 붙여 적은 요일은 따로 세지 않는다. 그 날짜의 요일이 아니면 어느 쪽이 맞는지 알 수 없어 비워 둔다
  const fits = (day, a, b) => (day && (a || b) && WEEK[(new Date(day).getUTCDay() + 6) % 7] !== (a || b) ? '' : day);
  take(/(?:지지난|지난|저번)\s*(?:주|달|번)?\s*(?:[월화수목금토일](?:요일|욜)|\d{1,2}\s*일)/g, () => PAST);
  take(new RegExp(`(1[0-2]|0?[1-9])\\s*월\\s*(3[01]|[12]\\d|0?[1-9])\\s*일${DOW}`, 'g'), (_, mm, dd, a, b) => { const day = dayAt(y, +mm, +dd); return fits(day && day < today ? dayAt(y + 1, +mm, +dd) : day, a, b); });
  // 「12/28」은 본체가 먼저 읽는다. 양식에 적어 본체가 비워 둔 것만 여기서 읽고, 「1/2」처럼 절반일 수도 있는 것은 두 자리 날이나 요일이 있을 때만 날로 본다
  take(new RegExp(`(?<![\\dA-Za-z./\\-])(1[0-2]|0?[1-9])\\s?/\\s?(3[01]|[12]\\d|0[1-9]|[1-9](?=\\s*(?:\\(\\s*)?[월화수목금토일](?:\\s*\\)|요일|욜)))(?![\\d/]|\\s*(?:스케일|사이즈|배|비율))${DOW}`, 'g'), (_, mm, dd, a, b) => { const day = dayAt(y, +mm, +dd); return fits(day && day < today ? dayAt(y + 1, +mm, +dd) : day, a, b); });
  take(new RegExp(`(다음|담|이번)\\s*달\\s*(3[01]|[12]\\d|0?[1-9])\\s*일${DOW}`, 'g'), (_, w, dd, a, b) => { const day = dayAt(y, m + (w === '이번' ? 0 : 1), +dd); return day < today ? PAST : fits(day, a, b); });
  // 「26일로」처럼 날만 말하면 다가오는 그날이다. 「3일 뒤」, 「3일 걸리나요」, 「1박 2일」, 「100일」은 날짜가 아니다.
  // 「26일, 27일」과 「26~27일」은 날이 둘이라 비워 둔다. 「네, 27일이요」는 하나다. 다음 달로 넘어가는 「3일」은 때나 주문하는 말이 이어질 때만 날로 본다(「3일 대여」는 기간이다)
  take(new RegExp(`(?<![\\d월박]\\s{0,2})(3[01]|[12]\\d|0?[1-9])\\s*일(?!\\s*(?:전|뒤|후|간|동안|정도|이상|이내|안에|차|째|치|분|권|만|씩|반|연속|내내|밖에|(?:이나|이면|은)?\\s*(?:걸리|걸려|걸린|걸릴|소요)))(?=$|[^가-힣]|[에로날은이요과와랑]|하고|까지|부터|쯤|경|오[전후]|아침|점심|저녁|밤|낮|새벽|[월화수목금토일](?:요일|욜))${DOW}`, 'g'), (all, dd, a, b, at, whole) => {
    const after = whole.slice(at + all.length, at + all.length + 24);
    if (NEXT_TO.test(before(whole, at)) || after.startsWith('부터')) return '';
    return !a && !b && ((+dd < 11 && LASTS.test(after)) || (+dd < d0 && SPACED.test(after))) ? null : fits(dayAt(y, m + (+dd < d0 ? 1 : 0), +dd), a, b);
  });
  take(/(다다음|다음\s*다음|다담|다음|담|차|이번|금)\s*주\s*([월화수목금토일])(?:요일|욜)/g, (_, w, d, at, whole) => {
    if (/그[^\S\n]*$/.test(before(whole, at))) return '';
    const n = WEEK.indexOf(d) - now + (/^(?:다다|다담|다음\s*다)/.test(w) ? 14 : /^(?:다음|담|차)/.test(w) ? 7 : 0);
    return n < 0 ? PAST : plus(today, n);
  });
  take(/([월화수목금토일])(?:요일|욜)/g, (_, d, at, whole) => (/(?<![가-힣\d])[월화수목금토일][^\S\n]*[,~\-–/][^\S\n]*$/.test(before(whole, at)) || FAR.test(before(whole, at)) ? '' : plus(today, (WEEK.indexOf(d) - now + 7) % 7)));
  // 해마다 오는 날은 앞뒤의 말을 함께 본다. 「작년 크리스마스에」와 막 지난 날은 앞으로 받을 날이 아니고, 「내년」은 다음 해다. 「크리스마스 말고 전날」, 「이브나 당일」은 하나로 정하지 않는다.
  // 지난 지 석 달이 넘었으면 다가오는 해의 그날로 본다
  const yearly = (mm, dd, at, end, whole) => {
    if (/(?:작년|재작년|지난(?:\s*번)?|저번|예전)(?:\s*해)?(?:의|에)?\s*$/.test(before(whole, at)) || /^\s*(?:이?나|또는|혹은|아니면|이랑|랑|하고|와|과|[,~\-–/])\s*(?:당일|이브|전날|다음\s*날)|^(?:에|날|당일)?(?:은|는)?\s*(?:말고|빼고|제외|아니)/.test(whole.slice(end, end + 16))) return '';
    if (/(?:내년|다음\s*해|이듬해)(?:의|에)?\s*$/.test(before(whole, at))) return dayAt(y + 1, mm, dd);
    const day = dayAt(y, mm, dd);
    return day >= today ? day : (Date.parse(today) - Date.parse(day)) / 86400000 > 90 ? dayAt(y + 1, mm, dd) : PAST;
  };
  const ON = '\\s*(?:당일|날|아침|점심|저녁|오전|오후|밤|낮|\\d{1,2}\\s*(?:시|:))|에(?![가-힣])|에[는도]|까지|(?=\\s*(?:픽업|수령|방문))', EVE = `${ON}|(?:요|로|인데|이고)(?![가-힣])|(?=\\s*(?:예약|배송|배달|받|찾|가능|(?:이?나|또는|아니면)\\s*(?:당일|크리스마스)))`;
  for (const [name, mm, dd, on] of [['크리스마스\\s*(?:이브|전날)', 12, 24, EVE], ...HOLIDAYS]) take(new RegExp(`(?:${name})(?:${on || ON})`, 'g'), (all, at, whole) => yearly(mm, dd, at, at + all.length, whole));
  take(/글피/g, () => plus(today, 3));
  take(/모레/g, () => plus(today, 2));
  take(/내일|명일|익일/g, () => plus(today, 1));
  take(/오늘|금일(?!봉)/g, () => today);
  const day = got.size === 1 ? [...got][0] : '';
  return day === PAST ? '' : day;
}

/* ── 시각 ── 「4시」처럼 오전과 오후를 말하지 않으면 가게 문을 여는 때로 본다. 1시부터 6시는 오후, 9시부터 11시는 오전, 12시는 낮이다.
   7시와 8시는 어느 쪽인지 알 수 없어 비워 둔다 */
const HOURS = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
const HOUR = {
  '': h => (h > 12 ? h : h === 12 ? 12 : h > 8 ? h : h > 0 && h < 7 ? h + 12 : null), 오전: h => (h > 0 && h < 12 ? h : null), 아침: h => (h > 4 && h < 12 ? h : null), 새벽: h => (h > 0 && h < 7 ? h : null),
  점심: h => (h > 10 ? h : h < 4 ? h + 12 : null), 낮: h => (h > 10 ? h : h < 7 ? h + 12 : null), 오후: h => (h > 11 ? h : h + 12), 저녁: h => (h > 12 ? h : h > 3 && h < 12 ? h + 12 : null), 밤: h => (h > 12 ? h : h > 5 && h < 12 ? h + 12 : null),
};
/* 「네 시트」, 「두시루」, 「3시간」, 「한시도」의 시는 시각이 아니다 */
const NOT_HOUR = '(?!간|안|작|적|설|험|장|청|즌|리|켜|키|트|름|도\\s*때|세|루)';
const CLOCK = new RegExp(`(?:(오전|오후|새벽|아침|점심|낮|저녁|밤)(?:에|쯤)?\\s*|(?<![가-힣\\d.:/]))(\\d{1,2}|열한|열두|한(?!\\s?시도)|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\\s*(?::([0-5]\\d)(?!\\d)|시${NOT_HOUR}(?:\\s*(반)(?!드시|납|품)|\\s*(\\d{1,2})\\s*분)?)`, 'g');
/* 가게가 여닫는 때를 묻는 시각은 받을 시각이 아니다: 「6시까지 하시죠?」, 「5시에 문 닫으세요?」, 「몇 시까지 하세요? 6시?」 */
const SHUTS = /^\s*(?:에|까지|부터|이?면|쯤|이?후(?:에)?(?:는|엔)?)*\s*(?:문\s*(?:을|도)?\s*(?:닫|여|열)|영업|(?:오픈|마감|운영)\s*(?:하|이[죠지신세]|인[가지]|시간)|(?<=까지\s*)하(?:시|세요|죠|지요|는지|나요)|닫(?:으|나|죠|는)|여(?:시나|시죠|세요|나요))/;
const TILL = /몇\s*시(?:(?:까지|부터)\s*(?:하|해(?!\s*주)|되|돼|가능|여|열|영업|오픈|운영|이?에요|예요|인[가지]|이?죠)|에?\s*(?:문\s*(?:을\s*)?)?(?:여[시세는]|열|닫|끝|영업|오픈|마감))[^\n?.!]{0,10}[?.!\s]*$|(?:마감|영업|오픈|운영)[^\n?.!]{0,8}몇\s*시[^\n?.!]{0,8}[?.!\s]*$/;
/* 여닫는 때를 물으며 덧붙인 시각은 거기서 말이 끝난다. 「몇 시에 되나요? 4시쯤 가고 싶은데요」처럼 말이 이어지면 오실 때다 */
const BARE = /^\s*(?:쯤|정도|까지|부터)?\s*(?:이?(?:요|죠|지요|신가요|세요)|인가요?|맞(?:나요|죠|지요|아요))?\s*(?:\?|\n|$)|^\s*까지(?:이?면|라면)\s/;
export function timeGuess(text) {
  const got = new Set(), say = str(text).normalize('NFKC');
  for (const { 0: all, index, 1: part = '', 2: word, 3: colon, 4: half, 5: min } of say.matchAll(CLOCK)) {
    if (colon && !/^\d/.test(word)) continue;
    // 「오후 3시」로 끝난 줄 다음 줄의 「문 여시나요?」는 그 시각을 물으신 말이 아니다
    if (SHUTS.test(say.slice(index + all.length, index + all.length + 16).replace(/^[^\S\n]*\n[^]*/, '')) || (TILL.test(before(say, index)) && BARE.test(say.slice(index + all.length, index + all.length + 16)))) continue;
    // 「2시~4시」, 「2, 4시」는 시각이 둘이다
    if (/(?:시|반|분|(?<![\d.:/\-])(?:2[0-4]|1\d|0?\d)(?::[0-5]\d)?)[^\S\n]*[~\-–][^\S\n]*$|(?<![\d.:/\-])(?:1[0-2]|0?[1-9])[^\S\n]*,[^\S\n]*$/.test(before(say, index))) got.add('?');
    // 「4시 전에」는 그 시각이 아니라 그보다 앞이다. 「4시까지」와 「4시 이후」는 그때 준비되어 있으면 되니 그 시각을 채운다
    if (/^\s*(?:이전|전)(?:에|까지|으?로|이?[요면나]|\s|$)/.test(say.slice(index + all.length, index + all.length + 8))) got.add('?');
    const n = /^\d/.test(word) ? +word : HOURS.indexOf(word), h = n < 24 ? HOUR[part](n) : null, mm = half ? 30 : +(min || colon || 0);
    got.add(h === null || h > 23 || mm > 59 ? '?' : `${pad(h)}:${pad(mm)}`);
  }
  const at = got.size === 1 ? [...got][0] : '';
  return at === '?' ? '' : at;
}

/* ── 품목 ── 수량이나 「주문, 예약, 얼마」 앞에 놓인 말에서 인사와 날짜를 걷고 남은 끝의 몇 낱말. 세는 말은 본체의 수량 읽기(src/solio-studio-counts.cjs)와 맞춘다 */
const ONES = '(?:하나|한|둘|두|셋|세|넷|네|다섯|여섯|일곱|여덟|아홉)', SINO = '[일이삼사오육칠팔구]';
/* 어림수(「열댓 개」, 「이삼십 개」)와 천 단위(「명함 2천 장」)도 수다. 이름 쪽에 남기지 않는다. 뒤의 것은 세는 말 없이도 수로 읽는다(「쿠키 서넛 주세요」) */
const FEW = '(?:네다섯|대여섯|대엿|[네너]댓|너더댓|예닐곱|일고여덟|일곱여덟|엳아홉|여덟아홉|두서너|서넛|두서넛|너덧)', ROUGH = `(?:(?:열|스물|서른|마흔|쉰)(?:댓|몇|두어|서너|${FEW})|${FEW}|(?:여|스무)남은|(?:몇|수|이삼|삼사|사오|오[육륙]|육칠|칠팔|팔구)\\s?[십백천만]+)`;
const MANY = `(?:${ROUGH}|(?:\\d{1,3}|${SINO})?\\s?[천만](?:(?:\\d|${SINO})?백)?|\\d{1,3},\\d{3}|\\d{1,5}|(?:이삼|삼사|사오|오륙)(?=\\s?인분)|(?:열|스물|스무|서른|마흔|쉰|예순|일흔|여든|아흔)(?:\\s?${ONES})?|${ONES}|${SINO}?백\\s${SINO}?십${SINO}?|${SINO}?[백십][일이삼사오육칠팔구십]*|몇|여러|두세|두어|서너|한두)`;
export const ASK_UNITS = Object.freeze(['개', '판', '건', '세트', '장', '송이', '다발', '병', '인분', '박스', '상자', '팩', '권', '벌', '조각', '묶음', '그릇', '봉지', '잔', '켤레', '매', '마리', '포기', '포대', '캔', '컵', '접시', '꾸러미', '바구니', '컷', 'ea', 'EA', '통', '대', '부', '쌍', '팀', '말', '곳', '편', '근', '마', '명', '봉', '홀', '알', '피스', 'pcs', 'PCS', '쪽', '갠', '점']);
/* 드물게 세는 말. 본체는 수를 정하지 않고 여쭙지만, 이름에는 붙이지 않는다. 「3단 케이크」, 「아이폰 15 케이스」처럼 이름에 들어가는 말은 넣지 않는다 */
const RARE = '덩이|덩어리|뭉치|토막|꼬치|타래|트레이|시루|롤|가마|다스|더즌|타스|셋트|군데|자리|곡|폭|줄|시트|명분';
const COUNT = new RegExp(`(?:^|\\s)(?:하나|둘|셋|넷|(?!수\\s)${ROUGH}|${MANY}\\s*여?\\s*(?:${ASK_UNITS.join('|')}|${RARE}))(?=\\s|$|[^가-힣]|만|씩|정도|쯤|이|가|를|을|은|는|로|으로|도|요|랑|하고|와|과|에|의|처럼|같은|예요|입니|인(?:데|가|지)|데|임|까지|부터|주세|주문|부탁|예약|추가|이?[구고](?![가-힣]))`, 'g'), ONLY = new RegExp(`^(?:${ROUGH}|${MANY}\\s*여?\\s*(?:${ASK_UNITS.join('|')}|${RARE})?)$`);
const WANT = /주문|예약|문의|파시나|파나요|파는지|판매|취급|하시나|하시는지|구매|구입|신청|견적|가격|비용|단가|얼마|가능|될까|되나|되는|돼요|할\s*수|\s[가-힣]{1,3}고\s*싶|찾으러|찾을|받을|필요|있나|있을까|있으면|부탁|원해|궁금|맡[기길]|가지러|사러|찍으러|알아[보봐]|추천|의뢰|할게|하려/g;
/* 받는 길. 앞에 놓인 말이 물건이다(「케이크 픽업」). 수나 주문하는 말로 못 찾았을 때만 본다 */
const WAY = '픽업|방문|수령|퀵|배달|배송|택배|포장', HOW = new RegExp(WAY, 'g');
/* 이름을 끊는 말. 앞에 놓인 것은 이름이 아니다. BREAK는 「품목:」이나 「 / 」이 있던 자리다 */
const BREAK = '\u0003';
const JOINT = new RegExp(`(?:요|다|다가|죠|[까세려해게나네데어아예]용|서|데|라|려고|까지|부터|에|한테|께|때|위해|처럼|말고|아니고|아니라|대신|(?<!특)대로|던|드린|[르있쁘하렇크싸쉽]게|(?:있|하|되|맞|같)는|(?:으|되|하|다|려|시|주|내|기|보|드리)면|(?:해|돼|봐|와|줘|워|려|져)도)$|(?:하|되|싶|있|없|같|보|주|받|찾|쓰|먹|맞추)고$|(?:회사|학교|가게|매장|사무실|댁|여기|거기|저기|이쪽|주소|줄)로?$|^(?:서로|따로|새로|바로|미리)$|^(?:갈|할|올|살|받을|먹을|찍을)수$|^(?:하나|둘)[는은]$|[가-힣](?:는|한|인|된|을|할|될|갈|올)지$|^(?:쓸|할|수|줄|찾을|받을|먹을|드실|마실|만들|입을|드릴|보낼|돌릴|나눌|올릴|놓을|(?:선물|사용|준비|주문|예약|구매)할|필요한|가능한|가[도면서]|이런|저런|그런|이|그|저|위|지난번?|저번|받는|찾는|날|예정일|희망일|연락처|전화번호|${BREAK}|(?:주문|예약|구매|신청|말씀|부탁|문의|구입)(?:한|했던|드린|하면|하려면))$|^(?:총|합계|총액|예산|여부|회신|답변|답장|없음|없이|생략|(?:총|합계)?(?:가격|금액|비용|견적)|단가|값|주문|예약|문의|신청|구매|구입|수량|할인|시간|날짜|가능|얼마|${WAY})(?:이|은|는|을|를|도|만|요|날|일|시간|으?로|과|와|이?랑|이?[구고]요?)?$`);
/* 이름 끝에 붙은 받는 길과 까닭(「케이크 픽업」, 「축하화환 예식인데」)은 떼고 그 앞을 본다 */
const TAIL = new RegExp(`^(?:(?:${WAY})(?:[은는이도만]|으?로|이?요|일|날|시간|[하해].*)?|하(?:는|려는)데|시간|자리|(?:포함|추가)(?:해서|하고)|(?:예식|결혼식|행사|생일|생신|돌잔치|모임|파티|회식)(?:인데|이라서?|이고)|수량|${BREAK})$`);
/* 「케이크로 떡케이크」처럼 물건 앞에 놓인 쓰임새와 「주문한 거 딸기 1호」의 거. 끝에 놓이면(「원피스 줄이는 거」) 이름이다.
   「자주 가는」, 「거기서 파는」은 가게를 꾸미는 말이라 걷고, 「얼굴 그려주는 쿠키」, 「쿠키 만드는 수업」은 다른 물건이라 남긴다 */
const FOR = /(?:으로|[가-힣]{2}로)$|^(?:거|것|건|걸|꺼)$/, OF = /^(?:잘?나?가|나?오|파시?|먹|드시|쓰시?|찾|사시?|받|시키|보이)는$/;
/* 끝 글자가 조사와 같은 물건: 「휘낭시에 3개」, 「떡볶이」, 「포도」, 「뽀로로」 */
const WHOLE = /(?:휘낭시에|알로에|오보에|담요|(?<![가-힣])타요|젤다|물때|모던|런던|사이다|판다|베란다|로로|토토로|피에로|히어로|레트로|디아블로|유니클로|포도|카도|요가|축가|[걸볶꽂양놀종맞둥팽돌순깎깍잡먹쟁멍냥뚱]이|(?<!양)말이|[분물날칼]갈이|다육이|호랑이|[유육영]아용|가게용|추가|\d[키킬]로)$|^(?:키로|킬로|제로|프로|폴로|타로|진로|화로|솔로|유로|메로|지도|파도|수도|온도|각도|용도|정도|제주도|완도|진도|검도|유도|태권도|합기도|상가|화가|작가|휴가|단가|원가|정가|평가|추가|국가|낭만)$/;
const bat = c => (c.charCodeAt(0) - 0xAC00) % 28 > 0;
/* 말끝과 같은 글자로 끝나는 물건의 이름: 「카라」, 「누텔라」, 「마라」, 「체다」, 「엽서」. 이름은 끝이 없으니 적어 두지 않고, 말끝의 꼴(「생일이라」, 「합니다」, 「해서」)이 아니면 이름으로 본다 */
const ENDING = /(?:[이니더거으해려하구때터지도시주기가사무티빠교게제내체]|[가-힣]자|엄마|누나|초보|(?<![가-힣])[몰골달올])라$|[니보려하되이가오]다$|면서$/;
const thing = w => /[가-힣][라다서]$/.test(w) && !ENDING.test(w) && (w.endsWith('라') || (w.endsWith('다') ? !bat(w.at(-2)) : bat(w.at(-2)) || /(?:부|도|안내|보고|자소|청구|고지|의뢰)서$/.test(w)));
const breaks = w => JOINT.test(w) && !WHOLE.test(w) && !thing(w);
/* 조사를 뗀 이름. 한 글자만 남는 것은 흔한 물건일 때만 뗀다 */
function stem(w, alone) {
  if (WHOLE.test(w)) return w;
  if (/\d호이?랑$/.test(w)) return w.replace(/이?랑$/, '');
  const m = /^(.*?[가-힣A-Za-z\d])(으로만?|로만?|[을은이를는가도만])$/.exec(w);
  if (!m || (/[가-힣]$/.test(m[1]) && ((/^[을은이]/.test(m[2]) && !bat(m[1].at(-1))) || (/[를는가]/.test(m[2]) && bat(m[1].at(-1)))))) return w;
  return m[1].length > 1 || !alone || SHORT.test(m[1]) ? m[1] : w;
}
/* 물건 둘을 잇는 말(「케이크랑 쿠키」, 「꽃과 케이크」, 「케이크 그리고 쿠키」). 「노랑」, 「사과」, 「약과」, 「기와」는 이름이다 */
const AND = /^(?:그리고|및|이?랑|와|과)$/, pairs = w => AND.test(w) || (/.랑$/.test(w) && !/^[노파신사자명호]랑$/.test(w)) || (/.와$/.test(w) && !bat(w.at(-2)) && w !== '기와') || (/.과$/.test(w) && bat(w.at(-2)) && !/[약한정견건안학결통성문전본청당실]과$/.test(w))
  // 「초코나 딸기 1호 하나요」는 둘 가운데 하나를 묻는 말이다. 「바나나 케이크」의 나는 이름이다
  || (/.이나$/.test(w) && bat(w.at(-3) || '')) || (/..나$/.test(w) && !bat(w.at(-2)) && !/(?:바나|코로|마리|아레|시에|루|카)나$/.test(w));
/* 「케이크하고 쿠키」의 하고도 잇는 말이다. 「전화하고」처럼 하는 일이거나 「화사하고 풍성한」처럼 꾸미는 말이면 아니다 */
const DOING = /^(?:주문|예약|문의|구매|구입|신청|결제|입금|이체|계산|포장|픽업|방문|수령|배달|배송|발송|전화|연락|통화|상담|확인|변경|취소|추가|선택|준비|검색|비교|고민|생각|참고|말씀?|얘기|이야기|부탁|감사|축하|선물|퇴근|출근|하원|등원|결혼|졸업|이사|도착|출발|식사|필요|가능|안녕)$/;
const joins = (ws, i) => {
  const x = i === ws.length - 1 ? '' : ws[i] === '하고' ? ws[i - 1] : /^(.+)하고$/.exec(ws[i])?.[1];
  return !!x && (x.length > 1 ? !DOING.test(x) : SHORT.test(x)) && !/[한운은는인된진린난큰쁜]$/.test(ws[i + 1]);
};
/* 사람 수와 함께 보낸 사진 이야기는 물건의 이름이 아니다: 「5명이서 먹을」, 「아이 둘 어른 둘」, 「사진 한 장 보내드려요」 */
const ASIDE = new RegExp(`(?:\\d{1,3}\\s?[-–]\\s?)?${MANY}\\s*(?:명|분|인|사람)(?:이서|이|용)?\\s*(?:(?:나눠\\s*)?(?:먹을|드실|쓸|마실))?(?=\\s)|(?<=\\s)(?:[가-힣]{0,3}(?:친구|가족|동생|아이)들?\\s+)?(?:둘|셋|넷)이서?(?:\\s*(?:나눠\\s*)?(?:먹을|드실|쓸|마실))?(?=\\s)|(?:아이|아기|어른|성인|아들|딸)\\s*(?:\\d{1,3}\\s?[-–]\\s?)?${MANY}(?:\\s*(?:명|분))?(?=\\s)|(?:사진|이미지|그림|시안|캡처|캡쳐)\\s*${MANY}?\\s*(?:장|개)?\\s*(?:보내|보냅|첨부|올려|올립|남기|남깁|남겨|처럼|대로)[가-힣]*`, 'g');
/* 물건의 이름에 끼어드는 군말: 값, 함께 올 사람, 서두르는 말, 받는 때와 길 */
const FILLER = /(?:(?<![A-Za-z\d])\d[\d,.]*\s?(?:만(?:\s?\d?\s?천)?|천)?|(?<=\s)[일이삼사오육칠팔구십]{0,3}(?:만(?:\s?[일이삼사오육칠팔구]?천)?|천))\s*원(?:대|\s*(?:정도|쯤|이하|이상|이내|안쪽))?(?:짜리)?(?:으?로|에|이면|이고)?|(?<=\s)(?:선물용(?:으?로)?|(?:카드|현금)(?=\s+(?:되|가능|결제)))(?=\s)|(?:(?<=\s)(?:저번|지난\s?번|작년|예전)|(?<=[가-힣]))(?:이?랑|하고|와|과)\s*(?:똑?같은|비슷한)\s*(?:걸|거|것)(?:으?로)?(?:이?요)?(?=\s)|(?<=\s)(?:[가-힣]{0,3}(?:친구|가족|동생|엄마|아빠|부모님|어머니|아버지|아이|아기|애기|남편|아내|와이프|신랑|신부|동료|지인|언니|누나|오빠|할머니|할아버지|이모|고모|삼촌|조카|손주|선생님|남친|여친|직원|강아지|고양이|반려견|반려묘)|(?:우리|친|사촌|큰|작은|막내|남자|여자|다른|아는)?(?:형|애|딸|아들|사람)|저|나|우리)들?(?:이?랑|하고|와|과)(?=\s)|(?<=\s)(?:(?:제일|젤|가장)\s*)?(?:큰|작은|중간|[가-힣]{0,3}(?:한|운|은|쁜|른))\s*(?:걸|거|것)(?:으?로|루)?(?:이?요)?(?=\s)|(?<=\s)남아(?=\s*있)|(?<=\s\d{1,2}\s?호)(?:으?로|짜리|\s?사이즈로?)(?=\s+[가-힣])|(?<=케이크|케[익잌]|맛)으?로(?=\s+\d{1,2}\s?호)|(?<=\s)(?:드디어|역시|아무튼|암튼|최대한|늦어도|적어도|못해도|또|좀|꼭|더|같이|함께|당일|빨리|급하게|급히|급해요|급합니다|언제(?:쯤|까지|부터)?|언제든지?|아무\s*때나|늦게|일찍|아직|지금|이제|그냥|일단|먼저|우선|미리|다시|정말|진짜|너무|아까|방금|예전에|저번에|지난(?:번|주|달)에|작년에|직접|한\s?번|(?:이|그|저|요|똑?같은)\s*(?:걸|거|것)(?:으?로)?(?:이?요)?|(?:(?!거|것|걸)[가-힣]{1,6}(?:이?랑|하고|와|과)\s+)?똑?같은(?!\s*(?:걸|거|것))|남은\s*(?:걸|거|것|게|건)|자리(?=\s+(?:있|남))|(?:택배|배달|배송|퀵|전화|카톡|문자|인터넷|온라인|현금|카드)으?로)(?=\s)/g;
/* 한 글자로 된 물건은 흔한 것만 이름으로 본다 */
const SHORT = /^(?:떡|빵|꽃|책|옷|쌀|귤|감|배|술|김|죽|회|컵|잼|꿀|밥|묵|굴|펜)$/;
/* 물건이 아니라 가게의 일을 묻는 말과 사람 */
const OTHER = /(?:^|\s)(?:주차|결제|환불|변경|취소|확인|배송비|택배비|배달비|예약금|계약금|계좌|계좌번호|입금|가격표|메뉴판|영수증|세금계산서|픽업|방문|수령|배달|배송|택배|주소|위치|연락처|전화|문자|카톡|영업|휴무|인원|재고|연락|통화|주차장|현금영수증|발행|페이|네이버페이|카카오페이|인스타(?:그램)?|블로그|홈페이지|링크)$|^(?:(?:주말|평일|휴일|공휴일|연휴|설날?|추석|크리스마스|연말|연초|새해)에?|혼자|계속|엄마|아빠|어머니|아버지|부모님|친구|남편|아내|와이프|(?:여|남)(?:자)?친구?|아이|아기|딸|아들|동생|언니|누나|오빠|형|할머니|할아버지|선생님|직원|손님|지인|가족|쌍둥이|사진)$/;
/* 때와 연락처를 적은 꼴: 「12/26」, 「12.26」, 「18:30~19:00」, 「6-7시」, 「(토)」. 점과 물결에서 글을 나누기 전에 걷고 표시(WHEN)를 남긴다. 그림 글자와 「ㅠㅠ」도 걷는다 */
const WHEN = ' \u0002 ';
const HOURS_SAID = new RegExp(`(?:오전|오후|아침|점심|저녁|밤|낮|새벽)?\\s*(?:\\d{1,2}|몇|(?<=\\s)(?:열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열))\\s*시${NOT_HOUR}(?:\\s*(?:반|\\d{1,2}\\s*분))?(?:\\s*(?:이후|이전|전|넘어서?|지나서?)(?=에|로|이?요|\\s))?(?:쯤|경|까지|부터|에|로|이?나|이?요(?=\\s))*`, 'g');
const WHENS = [/[\p{Extended_Pictographic}\uFE0F\u200D]|[\u1100-\u11FF\u3131-\u318E]+/gu, /(?<!\d)01\d[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g,
  new RegExp(`(?<![\\dA-Za-z./\\-])(?:20\\d\\d\\s?[./\\-]\\s?)?(?:1[0-2]|0?[1-9])(?:\\s?[/\\-]\\s?|\\.\\s?(?=\\d\\d))(?:3[01]|[12]\\d|0?[1-9])(?![\\d/]|\\.\\d|\\s*(?:${ASK_UNITS.join('|')}|명|인|시|분|호|kg|cm|mm|스케일)|만)\\.?(?:일)?(?:까지|부터|쯤|날|에|로|이?요(?=\\s))*(?:\\s*\\(\\s*[월화수목금토일](?:요일|욜)?\\s*\\))?`, 'g'),
  /(?<![\d:])(?:[01]?\d|2[0-4])(?::[0-5]\d)?\s*(?:시\s*)?[~\-–]\s*(?=(?:[01]?\d|2[0-4])(?::[0-5]\d|\s*시(?!간)))/g, /(?<![\d:])(?:[01]?\d|2[0-4]):[0-5]\d(?:쯤|경|까지|부터|에|로|이?요(?=\s))*/g, /\(\s*[월화수목금토일]\s*\)/g];
/* 주문 양식에서 물건을 적는 줄: 「품목: 케이크」 */
const FORM = /(?:맛\s?[/,]\s?(?:크기|사이즈)|품목|품명|메뉴명?|상품명?|제품명?|주문(?:\s?(?:내용|상품|메뉴|품목|제품))?)[^\S\n]*:[^\S\n]*([^\n:]{1,40}?)(?=[^\S\n]*(?:\n|$|[^\S\n][가-힣]{1,4}(?:[^\S\n][가-힣]{1,4})?[^\S\n]*:))/;
/* 크기와 수와 색뿐이라 이름이 아닌 말: 「2호 하나」, 「세 개 정도」, 「12장 2장씩」, 「분홍색」. 「염색」은 이름이다 */
const nameless = name => ONLY.test(name.replace(/\s?(?:정도|쯤|가량)$/, '')) || /^[가-힣]{1,5}(?<![염탈착채])색$/.test(name) || (/\s/.test(name) && name.split(' ').every(w => ONLY.test(w.replace(/씩$/, '')) || /^\d{1,2}호$/.test(w)));
const okName = name => SHORT.test(name) || (!nameless(name) && !OTHER.test(name) && name.length <= 24 && (name.match(/[가-힣A-Za-z]/g) || []).length > 1 && !/[@]|\d{5,}/.test(name));
/* 이름 뒤에 놓여도 이름이 아닌 말: 「케이크 대량 주문」, 「명함 종류가 어떻게 되나요」, 「꽃다발 재주문이요」, 「구할 수 있나요」 */
const ASKS = /^(?:재|구|빈|어떻게|많이|넉넉히|(?:조금|약간)만?|전부|모두|몽땅|(?:종류|옵션|사이즈|크기|색상|색깔|무게|용량|유통기한|소비기한|후기|리뷰|인기|관련|건|기간|대량|단체|추가|진행|확정|급함|당일|카드결제|계좌이체|설명|안내|말씀|답)(?:이|가|은|는|만|으?로)?|(?:맛|양)[이은])$/;
/* 수나 주문하는 말 앞에 놓인 낱말들에서 이름만. 끝에 붙은 받는 길을 떼고, 이음말과 자리말(…에서, …인데, …라) 뒤에 남은 끝의 몇 낱말이 이름이다.
   물건 둘을 이어 말했으면 null이다. 둘 가운데 하나만 적거나 「1호랑 치즈 케이크」처럼 잘라 적지 않는다 */
function nameOf(words, late) {
  while (late && words.length && TAIL.test(words.at(-1))) words = words.slice(0, -1);
  const cut = words.reduce((n, w, i) => (((breaks(w) || (i < words.length - 1 && (FOR.test(w) || OF.test(w)) && !WHOLE.test(w))) && !joins(words, i)) || /\d{4,}/.test(w) ? i + 1 : n), 0), tail = words.slice(cut);
  while (AND.test(tail[0])) tail.shift();
  while (tail.length && ASKS.test(tail.at(-1))) tail.pop();
  if (tail.slice(0, -1).some((w, i) => pairs(w) || joins(tail, i))) return null;
  const last = tail.slice(-4);
  if (!last.length) return '';
  last[last.length - 1] = stem(last.at(-1), last.length < 2);
  // 끝에 남은 맨숫자(「쿠키 10 부탁드려요」, 「쿠키 x 5」)는 수량이다
  const name = last.join(' ').replace(/(?:\s+[xX×])?\s+\d{1,3}$/, '');
  return okName(name) ? name : '';
}
/* 글머리의 대답과 말머리: 「네, 케이크 두 개로 할게요」, 「아 그리고」의 아. 「네 개요」와 「네 시에」의 네는 수다 */
const HEAD = new RegExp(`^\\s*(?:(?:(?:네|넵|넹|예)+|아+|음+|참|앗|아니요|아뇨)(?:\\s*,\\s*|\\s+)(?!(?:${ASK_UNITS.join('|')}|시)(?:$|[^가-힣]|이?요|만|으?로|에|씩|정도|쯤|까지|[을를은는도이가](?![가-힣])|주세)))+`);
/* 걷은 자리의 빈칸은 바로 하나로 줄인다. 같은 말만 이어진 긴 글에서 빈칸이 쌓여 느려지지 않게 */
const sweep = (s, ...res) => res.reduce((t, re) => t.replace(re, ' ').replace(/\s{2,}/g, ' '), s);
/* 글 한 토막에서 인사와 때와 군말을 걷는다. at은 수나 주문하는 말이 있던 자리, way는 받는 길을 적은 자리다. only는 「케이크 2호 토요일 오후 3시」처럼 물건과 때만 적은 글의 낱말이다 */
function piece(raw) {
  // 「픽업일:」처럼 칸의 이름은 걷는다
  const bare = sweep(` ${raw.replace(HEAD, ' ').replace(/(?<=^|[\s\d.)-])(?!호\s)[가-힣]{1,4}(?:\s[가-힣]{1,4})?\s*:|\s[/|]\s/g, ` ${BREAK} `).replace(/\)(?=(?:으?로|은|는|이|가|을|를|도|만)(?![가-힣]))/g, '').replace(/[()[\]{}"'“”‘’,/\\|<>*_#:;^=+]+/g, ' ')} `, /안녕하(?:세요|십니까)|혹시|저기요|(?:사장|대표|선생|원장|실장|작가|기사|점장|강사|코치|관장|디자이너)님|저희(?:(?:가|는|도)(?=\s))?|제가|저는|그런데|그러면|그럼|이번(?:에는|에도|에|엔)|밤\s?늦게(?:까지)?/g, ASIDE, FILLER);
  // 「오늘 밤」, 「밤에」의 밤은 때이고 「밤 쿠키」의 밤은 맛이다
  const timed = sweep(bare, /(?<=(?:\d\s?일|요일|욜|날|오늘|내일|모레|어제|그제|주말|이브|\u0002|[시분반])\s{0,2})밤(?=\s)/g, /\s(?:\d{1,2}|[한두세네일이삼사])?\s*(?:주일?|달|개월|일|보름|열흘|이틀|사흘|나흘)\s*(?:뒤|후|있다가?|지나서?)(?:쯤|에|로)*(?=\s)|\s(?:[첫둘셋넷섯]째|첫|마지막|\d\s*째)\s*주(?:쯤|에)*(?=\s)/g,
    /(?:20\d\d\s*년\s*)?\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?(?:쯤|경|까지|에|날)*/g,
    /(?:이번|다다음|다음|담|차|금)\s*(?:주(?:말)?|달)(?:쯤|까지|에|이?나)*/g,
    /[월화수목금토일](?:요일|욜)(?:날|쯤|까지|에|이나|로|은|는|이?요(?=\s))*/g,
    /(?:오늘|내일|모레|글피|엊?그제|그저께|어제)(?:쯤|까지|부터|에|이?나|[은는](?=\s)|이?요(?=\s))*/g,
    /(?<!박)\s\d{1,2}\s*일(?:날|쯤|까지|에|로|이?요(?=\s))*(?=\s)(?!\s*(?:간|동안|전|뒤|후))/g,
    HOURS_SAID,
    /\s(?:(?:오전|오후|아침|점심|저녁|낮)(?:\s?(?:중|시간|때|타임))?(?:쯤|까지|에|으로|이?나|이?요)*|밤(?:\s?(?:중|시간|때|타임)|쯤|까지|에|이?나)+)(?=\s)/g);
  // 「케이크요」, 「1호요」, 「꽃다발이요」는 이름에 붙은 말끝이다. 「갈게요」, 「되나요」는 그대로 둔다
  const s = timed.replaceAll(WHEN.trim(), ' ').replace(/(?<=[가-힣\d][^\s가나네데까세게해돼봐줘와워려여어아져쳐셔혀켜껴겨펴고지서러거든군대래예에때써꺼커빠파타차자사라죠이])요(?=\s)/g, '').replace(/(?<=\s)(\S{0,20}[가-힣])이요(?=\s)/g, (_, w) => (WHOLE.test(w + '이') || w.endsWith('송') ? w + '이' : w));
  const spots = (...res) => res.flatMap(re => [...s.matchAll(re)].map(m => m.index)).sort((a, b) => a - b).slice(0, 40), at = spots(COUNT, WANT);
  return { s, at, way: spots(HOW), only: !at.length && (timed !== bare || bare.includes(WHEN.trim())) ? s.trim().split(/\s+/).filter(Boolean) : [] };
}
/* 그 자리 앞에 놓인 낱말. 바로 앞의 몇 낱말만 본다. 긴 글에서도 느려지지 않게 */
const lead = (s, i) => s.slice(Math.max(0, i - 120), i).replace(i > 120 ? /^\S+/ : '', '').trim().split(/\s+/).filter(Boolean);
/* 「케이크」나 「생일 케이크」처럼 무엇인지 아직 다 말하지 않은 이름. 뒤에 크기까지 적은 이름(「딸기 2호 1개」)이 하나 있으면 그것이 시키는 물건이다 */
const VAGUE = /^(?:(?:[가-힣]{0,2}(?:딸|아들)(?:램|래미|내미)?|엄마|아빠|부모님|어머니|아버지|남편|아내|아이|아기|조카|친구|회사|생일|생신|돌|첫돌|백일|환갑|칠순|팔순|기념일|결혼기념일|졸업|입학|승진|축하|파티|크리스마스|선물)\s?)*(?:케이크|케[익잌]|꽃|선물)$/, SIZED = /\d\s?호/;
/* 적은 글은 줄마다 먼저 보고, 캡처한 그림(shot)은 말풍선의 폭에서 줄이 나뉘므로 이어서 먼저 본다. 거기서 못 찾으면 나머지 쪽으로 한 번 더 본다 */
export function itemGuess(text, shot = false, again = false) {
  const said = str(text).normalize('NFKC').replace(/(?<=\d),(?=\d{3}\s*[가-힣])(?!\d{3}\s*원)/g, ''), told = (FORM.exec(said)?.[1] || '').replace(/[\s/|,;]+$/, ''), all = WHENS.reduce((t, re) => t.replace(re, WHEN), said), lines = all.split(/[.!?~\n]+/), joined = all.split(/[.!?~]+/);
  if (told) { const name = itemGuess(told, false, true) || nameOf(told.split(/\s+/), true); if (name) return name; }
  const pieces = (shot ? [...joined, ...lines] : [...lines, ...joined]).filter(x => /[가-힣A-Za-z]/.test(x)).map(piece);
  // 「딸기 2호 하나요. 아, 2호 말고 1호로요」의 앞 이름은 이제 시키지 않는 물건이다. 뒤에 다시 적은 이름만 믿는다
  // 마지막 「말고」만, 그 바로 앞의 몇 글자만 본다. 같은 말이 이어진 긴 글에서도 느려지지 않게
  const [turn, skip] = again ? [-1, 0] : ['말고', '아니고', '아니라', '대신'].map(w => [said.lastIndexOf(w), w.length]).sort((a, b) => b[0] - a[0])[0], no = turn < 0 ? '' : /([가-힣A-Za-z\d]{2,12}?)(?:으?로|은|는|이|가)?\s{0,3}$/.exec(said.slice(Math.max(0, turn - 20), turn))?.[1] || '';
  if (turn >= 0) { const next = itemGuess(said.slice(turn + skip), shot, true); if (SIZED.test(next)) return next; }
  const pick = name => {
    if (no && name.split(' ').includes(no)) return '';
    if (!VAGUE.test(name)) return name;
    const sized = [...new Set(pieces.flatMap(({ s, at }) => at.map(i => nameOf(lead(s, i), false) || '').filter(x => SIZED.test(x)).map(x => x.replace(/^(\S.*\d\s?호)\s.*$/, '$1'))))], kinds = new Set(pieces.flatMap(({ s }) => [...s.matchAll(/([가-힣]{2,})\s+(\d{1,2})\s?호/g)].map(m => m[1] + m[2])));
    return sized.length > 1 || kinds.size > 1 ? '' : sized[0] || name;
  };
  // 온 글에서 못 찾았을 때만(late) 이름 끝에 붙은 받는 길까지 떼어 본다
  for (const late of [false, true]) for (const { s, at, way, only } of pieces) {
    // 앞에 놓인 말이 이름이 아니면(「찾으러 갈게요 꽃다발 하나요」) 다음 자리의 앞을 본다
    for (const i of late ? [...at, ...way] : at) { const name = nameOf(lead(s, i), late); if (name !== '') return pick(name || ''); }
    if (only.length && only.length <= 4 && !only.some(breaks)) { const name = nameOf(only, late); if (name !== '') return pick(name || ''); }
  }
  return '';
}

/* ── 읽은 답을 칸으로 ── asks는 여쭐 칸, title은 그 칸의 이름으로 짓는다(적는 동안 바뀌지 않는다). guessed는 짐작해 채운 칸이다.
   수량은 아무 말이 없을 때만 1개로 둔다. 말했는데 본체가 정하지 못했으면(unread) 여쭙고, 확인이 필요한 수(maybe)는 채워 두고 여쭌다 */
/* 가격표에서 찾은 상품이 글의 물건과 꼭 같은지 본다. 크기는 본체가 맞춰 보았으니 이름의 낱말만 견준다.
   가격표의 「쿠키」로 읽은 글이 「초코 쿠키」나 「쿠키 상자」면 손님이 적은 이름으로 두고 쿠키의 가격을 빌려 확인을 받는다(front). 가격표의 이름이 글에 그대로 적혀 있으면 뒤에 무엇이 붙었든(「명함 200장 양면」, 「코트 세탁」, 「마카롱 10개 세트」) 그렇다.
   「딸기 케이크 1호」를 「딸기 타르트 1호」로 바꾸어 불렀으면 다른 물건이라 가격을 비운다(other). 다른 물건이 되는 말은 THING에 적어 둔다
   「케이크 1호」처럼 크기만 적은 가격표는 앞에 맛이 붙는 것이 당연하니 그대로 믿는다. 케이크라는 말은 케이크를 파는 이름에서만 있어도 없어도 같다. 「마카롱 케이크」는 마카롱이 아니다 */
/* 이름 뒤에 붙어도 같은 상품인 말: 수와, 「커플 상담」처럼 이름이기도 하여 이름에서는 걷지 않는 말. 앞에 붙은 쓰임새(「백일 떡케이크」)도 같은 상품이다 */
const ALIKE = new RegExp(`^(?:${MANY}(?:${ASK_UNITS.join('|')})?(?:이?나|정도|쯤|씩|만|도)?|상담|등록|제작|의뢰|시안|사진|선물(?:포장)?|생일|행사|이벤트|쿠폰|답례품?|(?:선물|답례품?|행사|단체|생일|파티|모임|개업|회사|명절|간식)용|기본|일반|준비)+$`);
const EVENT = /^(?:기본|일반|보통|생일|생신|돌|첫돌|백일|환갑|칠순|팔순|기념일|결혼기념일|졸업식?|입학식?|승진|축하|파티|크리스마스|개업|집들이|돌잔치|답례품?|선물|단체|행사|회사|명절|추석|설날)+$/;
const THING = /(?:상자|박스|케이스|봉투|쇼핑백|포장[지재]|리본|토퍼|카드|액자|앨범|인화|보정|원본|파일|영상|장식|화분|키트|재료|도구|기계|부품|만들기|잼|소스|시럽|가루|분말|반죽|타르트|파이|케이크|쿠키|빵|머핀|마카롱|떡|주스|라떼|스무디|빙수|아이스크림|젤리|초콜릿|사탕|세트|꾸러미|바구니|꽃다발|부케|화환|리스|리필|연장|제거|수리|수선|교체|세탁|청소|대여|렌탈|과외|책|교재)$/;
/* 등급 한 글자를 부르는 말: 중자, 중짜, 중형, 중간 사이즈, 중등, 중학생, 남자, 상급 */
const bulk = s => s.replace(/(?<=(?:^|\s)[대중소])(?:[자짜형품]|(?<=중)간)(?:\s?(?:사이즈|크기|[거걸것]))?(?=\s|$)|(?<=(?:^|\s)[초중고])(?:등(?:학[생교]|부)?|학[생교])(?=\s|$)|(?<=(?:^|\s)[남여])[자성]분?(?=\s|$)|(?<=(?:^|\s)[상중하특])급(?=\s|$)/g, '');
const kind = (s, cake, brief = bulk) => brief(str(s).normalize('NFKC').toLowerCase().replace(/케[익잌]/g, '케이크')).replace(cake ? /케이크/g : /(?!)/g, ' ').replace(/\d+(?:\.\d+)?\s*(?:호|cm|센[치티]|인분|인용)(?:짜리|사이즈|크기|으?로)*|(?:맛|사이즈|크기)(?=\s|$)|(?<=[가-힣a-z\d])짜리(?=\s|$)/g, ' ').match(/[가-힣]+|[a-z]+|\d+[가-힣a-z]*/g) || [];
const bare = s => str(s).normalize('NFKC').toLowerCase().replace(/\s/g, '');
function differs(item, said, text) {
  const cake = /케[이익잌]|\d\s*호/.test(item), a = kind(item, cake), b = kind(said, cake), x = a.join(''), at = b.join('').lastIndexOf(x);
  // 「200장 명함」처럼 차례만 바꾸어 말한 것은 같은 물건이다
  const y = [...a].sort().join('') === [...b].sort().join('') ? x : b.join('');
  if (!x || !y) return '';
  // 크기를 적지 않은 가격표(「딸기 케이크」)에 크기까지 말한 글(「딸기 케이크 2호」)이면 그 크기의 가격인지 여쭙는다
  if (x === y) return !SIZED.test(item) && SIZED.test(said) ? 'front' : '';
  if (at < 0) return a.every(w => b.includes(w)) ? 'front' : '';
  const rest = y.slice(at + x.length);
  if (!rest || ALIKE.test(rest)) return at && !EVENT.test(y.slice(0, at)) ? 'front' : '';
  return THING.test(rest) && !bare(text).includes(bare(item)) ? 'other' : 'front';
}
/* 함께 넣어 달라는 것과 만들며 정하는 것. 수를 붙여 이어 말해도(「꽃다발 하나 카드 한 장」) 둘을 시킨 것이 아니다 */
const WITH = /(?:초|촛불|폭죽|토퍼|포크|스푼|숟가락|젓가락|수저|칼|나이프|빨대|냅킨|물티슈|봉투|봉지|쇼핑백|종이백|카드|엽서|편지|리본|스티커|메모지|아이스팩|보냉[팩백]|문구|레터링|글씨|글자|시안|로고|사진)$/;
/* 「양면 주세요」의 양면은 옵션이고 「포장해 주세요」의 포장해는 부탁이다. 옵션(「컬러 주세요」, 「프리지아 주세요」)은 끝이 없어 부탁하는 말만 적어 둔다. 여기 없는 말은 이름에 남아 확인을 받는다 */
const DO = /[해줘봐]$|^(?:내|빼|써|싸|떼|둬|놔|펴|쪄|짜|매|켜|꺼|까)$|(?:넣|적|접|덮|얹|찍|섞|썰|열|풀|만들|다듬|묶|걸|심|씻|뜯|끊|틀|빗|집|밀|실|떼)어$|(?:꽂|담|깎|뽑|볶|감|잡|놓|달|말|갈|모|닫|빨|박|맡|받|팔|찾|닦|땋|삶|쌓)아$|(?:새겨|그려|올려|붙여|알려|돌려|남겨|챙겨|뿌려|튀겨|끓여|녹여|말려|줄여|늘려|당겨|옮겨|내려|보여|빌려|다려|벗겨|기다려|들려|절여|얼려|숨겨|꾸며|잘라|골라|발라|불러|눌러|둘러|보내|꺼내|꿰매|바꿔|나눠|미뤄|맞춰|늦춰|갖춰|구워|데워|채워|비워|키워|끼워|태워|세워|지워|씌워|도와|고쳐|펼쳐|합쳐|가르쳐)$/;
const glue = (s, i) => { const t = s.slice(0, i).replace(COUNT, x => ` ${x.replace(/\s/g, '')}`); return lead(t, t.length); }, isNum = w => ONLY.test(w.replace(/(?:이?랑|하고|와|과|이?요)$/, ''));
/* 가격표의 이름이 적힌 자리마다 바로 앞과 뒤에 붙은 말까지 넣은 이름(「카라 꽃다발」, 「투명 명함 200장」, 「명함 200장 양면」). 이름 자리에 「물건」이나 받침 없는 「물체」를 놓고 읽어 그 앞뒤에 남는 말을 본다.
   가격표에 없는 물건을 이어 말했으면(「마들렌하고 쿠키」) null이다. 여러 번 말하므로(「쿠키 있나요? 초코 쿠키 3개 주세요」) 몇 자리를 함께 보되, 고쳐 말했으면(「세트 말고 마카롱으로」) 그 뒤만 본다 */
const plain = s => str(s).normalize('NFKC').toLowerCase().replace(/(?<=\d)\s*[키킬]로(?:그램)?/g, 'kg').replace(/(?<=\d)\s*센[치티](?:미터)?/g, 'cm').replace(/(?<=\d)\s*미터/g, 'm');
function around(text, item) {
  const [word, ...rest] = kind(item, true, w => w), all = plain(text), mine = plain(item), extra = w => !mine.includes(bulk(w.replace(/(?:짜리|사이즈|크기|으?로)$/, ''))), names = [], clean = t => WHENS.reduce((x, re) => x.replace(re, WHEN), t);
  const other = words => { const name = nameOf(words.slice(-4), false); return name === null || (!!name && name.split(' ').some(extra) && !name.split(' ').some(w => WITH.test(w))); };
  const spell = w => [...w].join('\\s?').replace('.', '\\.'), own = [...rest, ...(mine.match(/\d+(?:\.\d+)?\s*[가-힣a-z]+/g) || []).map(w => w.replace(/\s/g, ''))].map(spell);
  const spots = word ? [...all.matchAll(new RegExp(`(?<![가-힣a-z\\d])${spell(word)}(?:(?:[\\s()[\\]/,]|맛|사이즈|크기|짜리|으?로){0,6}(?:${[...own, '케[이익잌]크?'].join('|')}))*`, 'g'))] : [], turn = Math.max(-1, ...[...all.matchAll(/말고|아니[고라다]|대신|바꿀|바꿔/g)].slice(-1).map(m => m.index)), kept = spots.filter(m => m.index > turn);
  for (const m of (kept.length ? kept : spots).slice(0, 6)) {
    const end = m.index + m[0].length, it = bat(m[0].at(-1)) ? '물건' : '물체', left = clean(all.slice(Math.max(0, m.index - 80), m.index)), right = clean(all.slice(end, end + 60));
    const head = t => { const p = piece(`${t} ${it} 하나`), words = glue(p.s, p.at.at(-1)); return [words, words.findLastIndex(isNum) + 1]; }, [words, n] = head(left.split(/[.!?~\n]/).at(-1)), to = piece(`${it}${right.split(/[.!?~\n]/)[0]}`);
    // 다른 물건에 따로 수를 붙였거나(「쿠키 3개 마들렌 2개」, 「화환 하나 및 꽃다발」) 수 뒤에 이어 말했으면(「쿠키 3개 그리고 마들렌 주문할게요」) 둘을 말한 것이다. 줄을 바꾸어 적은 것도 함께 본다
    const [listed, k] = left.includes('\n') ? head(left.split(/[.!?~]/).at(-1)) : [words, n], on = piece(`${it}${right.replace(/[.!?~\n]/g, ' ')}`), nums = [...on.s.matchAll(COUNT)].filter(x => !/명$/.test(x[0]));
    const two = (k > 1 && listed.slice(k, -1).every(w => AND.test(w)) && other(listed.slice(0, k - 1))) || nums.some((x, i) => {
      const at = x.index + x[0].length, next = nums[i + 1]?.index, gap = on.s.slice(at, next ?? on.at.find(j => j > at)).replace(/^\S+/, '').trim().split(/\s+/);
      return (next !== undefined || AND.test(gap[0])) && other(gap);
    });
    const front = two ? null : nameOf(words.slice(n).slice(-3), false), tail = lead(to.s, to.at[0] ?? to.s.length).slice(0, 4), stop = tail.findIndex((w, i) => i > 0 && breaks(w)), plea = stop > 1 && /^주(?:세요|십시오)$/.test(tail[stop]) && !DO.test(tail[stop - 1]) && !WITH.test(stem(tail[stop - 1]));
    const back = nameOf(tail.slice(0, stop < 0 ? 4 : stop), false) === null ? null : nameOf(plea ? tail.slice(0, stop) : tail, false);
    const more = front === null || back === null ? null : [...front.split(' ').slice(0, -1).filter(extra), item, ...(back.startsWith(`${it} `) ? back.split(' ').slice(1).filter(extra) : [])].join(' ');
    names.push(more);
  }
  return names;
}
export { dayPrice };
export const andWords = names => (names.length === 2 ? `${josa(names[0], '과/와')} ${names[1]}` : names.join(', '));
export const askTitle = blank => (blank.length ? `${andWords(blank.map(k => ASK_NAMES[k]))}만 알려 주세요` : '읽은 내용이 맞는지 봐 주세요');
/* own은 사장님이 먼저 적어 둔 받는 날이다. 있으면 글의 날보다 앞선다 */
export function askRead(raw, note, today, sample = null, shot = false, own = '') {
  // 카톡에서 옮겨 온 글은 본체가 보낸 사람과 보낸 시각을 걷어 둔 것(said)으로 본다
  const text = str(note?.said) || raw, named = str(note?.named) || text, told = list(note?.counts).length > 1 || list(note?.unread).includes('count');
  // 견적에 넣지 않은 값을 알렸으면(way) 「출장비」, 「현수막 설치 비용」은 시킨 물건이 아니다. 「배송비」만 알린 글의 「설치」는 시킨 일이다
  const isFee = x => list(note?.way).some(w => /(?:택배|퀵|배송|배달|출장|설치|포장)\s?(?:비용?|료|요금|값)$/.test(x) || /^(?:택배|퀵|배송|배달|출장|설치|포장)$/.test(x) && w.item.includes(x));
  let f = isObj(note?.fields) ? note.fields : {}, maybe = isObj(note?.maybe) ? note.maybe : {};
  const listed = sample ? '' : str(f.item) || str(maybe.item), names = listed ? [itemGuess(named, shot), ...around(named, listed)].map(x => (x && note?.named ? x.replace(/^(?:1개(?:\s|$))+/, '') : x)) : [], said = names.find(x => x && differs(listed, x, named)) || '', way = differs(listed, said, named) || (names.includes(null) ? 'pair' : '');
  if (way) { maybe = { ...maybe, item: !said || isFee(said) ? listed : said, price: way === 'other' ? null : f.price || maybe.price }; f = { ...f, item: '', price: null }; }
  const v = { item: str(f.item), price: f.price ? String(f.price) : '', count: f.count ? String(f.count) : told ? '' : '1', date: str(f.date) || dayGuess(text, today), time: str(f.time) };
  let asks = ASK_FIELDS.filter(k => !v[k]);
  // 본체가 가격표에서 짐작한 상품이 먼저고, 여럿으로 읽혔으면(unread) 하나를 고르지 않고 비워 둔다
  if (!v.item) v.item = sample ? sample.item : str(maybe.item) || (list(note?.unread).includes('item') ? '' : itemGuess(text, shot));
  // 그 말을 걷고 다시 본다(「출장비 얼마예요? 가족사진 1건 예약할게요」)
  if (!listed && isFee(v.item)) v.item = itemGuess(text.replace(/(?:택배|퀵|배송|배달|출장|설치|포장)(?:\s?(?:비용?|료|요금|값))?(?:(?:[은는이가을를도]|으?로)(?![가-힣]))?/g, ' '), shot);
  if (!v.price) v.price = sample ? sample.price : maybe.item && maybe.price ? String(maybe.price) : '';
  if (!v.count && maybe.count) v.count = String(maybe.count);
  if (!v.time) v.time = timeGuess(text);
  // like는 가격을 빌려 온 가격표의 이름이다. 모르는 말이 섞여 다 읽지 못한 가격표에서 찾은 값(loose)도 어디 것인지 말한다
  const base = { item: v.item, price: v.price, like: (way === 'front' || note?.loose) && v.price ? listed : '', open: asks.filter(k => k === 'item' || k === 'price') }, week = !sample && way !== 'other' && list(note?.days).length ? { days: note.days, off: list(note.off), base, way: !!way } : null, to = dayPrice(week, own || v.date, own ? '' : text) || base;
  Object.assign(v, { item: to.item, price: to.price });
  asks = ASK_FIELDS.filter(k => asks.includes(k) || to.open.includes(k));
  const blank = asks.filter(k => !v[k]), guessed = ['item', 'count', 'date', 'time'].filter(k => v[k] && (k === 'item' ? asks.includes(k) : !f[k]) && (k !== 'count' || !!maybe.count));
  // sheet는 가격을 여쭐 때 곁에 보여 드릴, 사장님이 적어 두신 가격표다. rough면 모르는 말이 섞여 다 읽지 못한 것이다
  return { values: v, asks, loose: !!note?.loose && !!v.price, sheet: sample ? '' : str(note?.sheet), rough: !sample && note?.rough === true, like: to.like, apart: !!to.apart, plus: !!note?.plus && !!v.item && !v.price, steps: !!note?.steps && !!v.item && !v.price, moved: to.price !== base.price, week, per: sample || way === 'other' ? '' : str(note?.per), title: askTitle(blank), blank, guessed };
}
/* 되풀이 주문의 견적은 다음 달이나 그다음 달 회차(cycle)의 것일 수 있다. 「25일」은 그 회차의 달에서 세고, 어느 주인지 알 수 없는 「토요일」이나 「내일」은 비워 둔다 */
function dayIn(text, today, cycle) {
  const day = dayGuess(text, today), month = str(cycle).slice(0, 7);
  if (!month) return day;
  const then = dayGuess(text, [today, `${month}-01`].sort().at(-1));
  return then.slice(0, 7) === month && then.slice(8) === day.slice(8) ? then : '';
}
/* 「새 견적」의 칸에 넣을 답. 본체의 답(note)에서 빈 곳만 같은 짐작으로 채우고, 짐작한 칸의 이름(guessed)을 함께 낸다. 손으로 적어 둔 칸(keep)에는 짐작을 넣지 않는다.
   heard는 손으로 적어 둔 칸까지 넣은 글의 값이다. 적어 두신 값과 다르면 화면이 지켰다고 말한다.
   수량을 말하지 않은 글이면 1개로 두되 읽었다고 하지 않는다(plain). 지난 주문과 같은 조건으로 만들 때(again)는 품목과 수량이 이미 있으니 날짜와 시각만 본다 */
export function askNote(raw, note, today, { again = false, shot = false, keep = [], cycle = '', day = '' } = {}) {
  if (!isObj(note) || note.stop) return note;
  const f = isObj(note.fields) ? note.fields : {}, unread = list(note.unread), text = str(note.said) || raw;
  const r = again ? null : askRead(raw, note, today, null, shot, day), v = r ? r.values : { date: f.date ? '' : dayIn(text, today, cycle), time: f.time || !unread.includes('time') ? '' : timeGuess(text) };
  const all = r ? r.guessed : ['date', 'time'].filter(k => v[k]), guessed = all.filter(k => !keep.includes(k)), plain = !!r && !f.count && !!v.count && !all.includes('count') && !keep.includes('count');
  // 짐작한 품목이면 가격도 그 품목의 것이다. 가격표에 없거나 덧붙는 값이 있으면 비운다
  const put = names => ({ ...f, ...Object.fromEntries(names.map(k => [k, v[k]])), ...(names.includes('item') || r?.moved ? { price: Number(v.price) || null } : {}) });
  return { ...note, loose: !!r?.loose && guessed.includes('item'), sheet: r ? r.sheet : '', like: guessed.includes('item') || r?.moved ? r?.like || '' : '', apart: !!r?.apart, week: r?.week || null, fields: put([...guessed, ...(plain ? ['count'] : [])]), heard: put(all), unread: unread.filter(k => !all.includes(k)), guessed, plain };
}
