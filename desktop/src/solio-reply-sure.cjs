'use strict';

/* 견적을 쓰기 전의 마지막 문(2026-12-25). 확실히 알아들은 말로만 금액을 적는다.
   solio-reply-read.cjs는 무엇을 몇 개 찾으시는지 고르고, 여기서는 거꾸로 본다. 손님의 말을 낱말로 끊어 금액에 닿는 말(상품, 더하는 것, 수와 양, 오시는 분)마다 셈에 넣었는지 짚는다.
   주문을 바꾸는 말(빼기, 미루기, 더하기, 둘 가운데 하나, 그것만)이 거기에 걸렸는데 셈에 넣은 흔적이 없으면 그 문장을 돌려준다. compose는 그 말을 까닭에 적고 견적을 비운다.
   바꾸는 말이 다른 것에 걸렸으면(「포장은 필요 없어요」, 「초는 다음에 살게요」) 금액과 상관없다. 그 말은 답하지 않은 말로 따로 보인다 */
const { flat, named, WORDS } = require('./solio-reply-read.cjs');
const { passing, TAG, tagOf } = require('./solio-reply-whose.cjs');
const { NUMBER, THING, SOME, valueOf } = require('./solio-studio-counts.cjs');
const { IF_MORE, BOTH, spaced, callings, settle, NO, SELF, LATER, PAST_AT, AND_SO, QUERY, WHEN, CLOCKS, PHONE, SUM, BRING, INNER, SIZE, NOT_NAME, ALONG, UNITS, LONG, SOLO } = WORDS;

/* ── 낱말로 끊기 ── */
const COUNTER = `(?:${[...THING, ...SOME].join('|')})`, MEASURE = `(?:${[...UNITS, ...LONG].flat().join('|')})`, FREE = '(?:(?<![가-힣])|(?=\\d))';
/* 수나 바꾸는 말처럼 보여도 주문과 상관없는 말 */
const PHRASE = [
  '하나도(?=\\s*(?:안|못|없|빠))',
  '(?:하나|[한두몇]\\s*가지)(?:만)?\\s*(?:더|만)?\\s*(?:여쭤|여쭐|여쭙|물어|질문|궁금|문의|확인|부탁\\s*드릴\\s*게)[가-힣]*',
  '(?:예약|주문|연락|사전|부담|말씀|이유|문제|차질|실수|빠짐|상관|관계)\\s*없이',
  '(?<![가-힣])(?:안|못)\\s*해\\s*[봤봐본][가-힣]*',
  '열\\s*손가락',
  '\\d0\\s*대(?=\\s*(?:[초중후]반|어머|아버|부모|할머|할아|여|남|분|[이세시예인의]))',
  `(?:${NUMBER})\\s*벌\\s*(?:정도\\s*)?(?:로\\s*)?(?:갈아|바꿔\\s*입)[가-힣]*`,
  `(?:${NUMBER}|반)\\s*시간\\s*(?:반\\s*)?(?:\\d+\\s*분\\s*)?(?:정도\\s*)?(?:전|뒤|후|걸|일찍|먼저|늦|이내|안에|마다|거리|만에)[가-힣]*`,
  `(?:두세|서너|${NUMBER})\\s*(?:가지|종류|번째?|번(?![가-힣])|살|층|호점|년|월(?![가-힣])|개월|주년)[가-힣]*|\\d+\\s*세(?![가-힣])`,
  `${NUMBER}\\s*${COUNTER}\\s*씩\\s*(?:나눠|나누|담|포장|넣|묶|소분|개별|따로)[가-힣]*`,
  '더\\s*(?:필요한|필요하신|궁금|여쭤|여쭐|좋|낫|나을|편[하한]|이상|빨리|일찍|늦|크|큰|작|예[쁘쁜]|달|맛|자세|알|말씀|확인|기다|미루|싸|싼|저렴|비싸|진하|연하|길|짧|넉넉|할\\s*말)[가-힣]*',
  '추가\\s*(?:금|요금|비용|금액|할인|문의|질문)[가-힣]*',
  IF_MORE,
];
/* 더하거나 줄이는 말 */
const MORE = [
  '더(?=$|[^가-힣]|요)',
  '더\\s*(?:주|주문|예약|할|하[고려겠]|해|살|사[고려]|시[킬키켜]|부탁|필요|있|추가|가능|되|돼|넣|만들|보내|준비|오|올|갈|가|계|받)[가-힣]*',
  '추가[가-힣]*',
  '늘[리려릴어었려][가-힣]*|늘[어려]\\s*[가-힣]*',
  '두\\s*배[가-힣]*|2\\s*배[가-힣]*|배로|곱(?:절|빼기)[가-힣]*',
  '(?<![가-힣])(?:절반|반)(?:만|으로|이면|정도)[가-힣]*(?!\\s*(?:잘라|나눠|나누|갈라|접|썰|쪼개))',
  '덜\\s*(?:주|할|해|사|살)[가-힣]*|줄[여이일었][가-힣]*|적게(?:요|\\s*(?:주|할|해)[가-힣]*)?',
  `또(?=\\s*(?:${NUMBER}|하나|둘|셋|넷|주[세시문]|추가|시[킬키]))`,
  '똑같이|같은\\s*(?:걸로|거로|것으로|거|걸)',
];
const PAIRS = '부부|커플(?!링|룩|티)|자매|모녀|남매|쌍둥이', FOLKS = `${BRING}|일행|일행분|가족|와이프|신랑|남친|여친|남자친구|여자친구|직원|조카|할머니|할아버지|어머니|아버지|${PAIRS}`, PAIR = new RegExp(`^(?:저희\\s*|우리\\s*)?(?:${PAIRS})`);
/* 손님 자신에게 이어진 말(「저랑 엄마」, 「저하고 동생」) */
const WITH_ME = /^(?:저|나|본인|저희)(?:랑|하고|와|과)$/;
/* 낱말의 종류. 위에 있는 것이 먼저고, 어느 것도 아니면 word다.
   tag는 값을 정해 부르신 말, mark는 가격표의 상품, part는 상품 이름의 한 낱말, fee는 더하는 것(토퍼, 문구), no는 빼는 말, self는 따로 챙기신다는 말, later는 미루는 말, slot은 시간과 받는 방법처럼 값과 상관없는 이야깃거리, ago는 지난번 이야기의 때, qty는 「수량」, 「메뉴」처럼 무엇을 이르는지 정해지지 않은 말이다 */
const KINDS = [
  ['tag', TAG.source],
  ['sorts', `${FREE}(?:${NUMBER})\\s*종(?:류)?(?=$|[^가-힣]|[의을를이은는]|으?로|요|이요)(?!\\s*(?:색|맛|컬러|톤|모양|스타일|버전))`],
  ['skip', PHRASE.join('|')],
  ['sum', `${SUM.source}|${PHONE.source}`],
  ['skip', INNER.source],
  ['mark', '[\\uE100-\\uF8FF]'],
  // 여기에 견적의 fee와 part가 끼어든다(lex)
  ['no', `(?:(?:추가|포함|이용|진행|선택|신청|예약|주문|구매)(?:[은는도로을를])?\\s*)?(?:${NO})${AND_SO}`],
  ['self', `(?:${SELF})[가-힣]*`],
  ['meant', '[가-힣]{0,3}려(?:다가?|[고구]\\s*했(?:다가|는데|지만)(?=[^.!?\\n]{0,12}(?:그냥|차라리|아무래도|역시|마음|바꿔|말고)))(?![가-힣])|[가-힣]{0,2}[할받살찍]까\\s*(?:했다가|하다가?|했는데)(?![가-힣])'],
  ['later', `(?:${LATER})${AND_SO}|(?<=아직[^.!?\\n]{0,8})(?:모르|몰라|결정|확정|생각)[가-힣]*`],
  ['when', `${WHEN.source}|${CLOCKS.source}`],
  ['slot', '(?<![가-힣])(?:시간|시각|날짜|일정|요일|픽업|수령|방문|배송|배달|도착|언제|몇\\s*시)'],
  ['ago', PAST_AT],
  ['both', BOTH.source],
  ['heads', `${FREE}(?:${NUMBER})\\s*(?:명(?!함|절|품)|사람|인(?=$|[^가-힣분]|이|으로|예약|만|도|요)|분(?=$|[^가-힣]|이[서요에]|도|만|더|으로|예약|요))|(?<![가-힣])[한두세네]\\s*분(?=은|이|께)|(?:둘|셋|넷|다섯|여섯)이서|(?<![가-힣])(?:혼자|(?:저|나)만(?=$|[^가-힣]))`],
  ['who', `(?<![가-힣])(?:제\\s*|저희\\s*|우리\\s*)?(?:${FOLKS})(?!기)(?:들|분들?)?(?:\\s*(?:것|거|꺼|몫))?`],
  // 「반지갑 하나 상자에 담아 주세요」의 상자는 세는 말이 아니다. 세는 말 앞에서는 「한」이라고 한다
  ['num', `${FREE}(?!(?:하나|둘|셋|넷)\\s)(?:${NUMBER})\\s*(?:${COUNTER}|${MEASURE}(?![가-힣]*(?:사이즈|크기)))|(?<![가-힣])(?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열)(?=$|[^가-힣]|[은는이가을를도만요로씩]|이[요에]|으로|랑|하고|까지|더|추가|주세|부탁)`],
  ['more', MORE.join('|')],
  ['or', '(?<![가-힣])(?:또는|혹은|아니면|(?:안\\s*되|없으|어려우|힘드|품절이|불가하|불가능하)(?:시)?면|힘들면)|거나(?![가-힣])'],
  ['qty', '(?<![가-힣])(?:수량|개수|갯수|인원|사이즈|크기|종류|맛|상품(?!권)|메뉴|시술|코스|몇\\s*(?:개|명))'],
].map(([k, re]) => [k, new RegExp(re, 'iy')]);
const JOSA = /(?:이랑|하고|으로|까지|이?라도|이?나(?=\s)|[은는이가을를도만의랑와과로에씩])(?:만|도|는|은)?요?(?=$|[^가-힣]|추가|같이|함께|하나|주세|부탁|할게|안\s|못\s|빼|필요|더)|이?[요고]요?(?![가-힣])|이?에요|예요|입니다/y;
const WORD = /[^\s.!?。？！~,\uE100-\uF8FF]+/y, STOP = /[.!?。？！~\n]/;
/* 센 말에서 수만 뗀다. 「열 세트」는 13이 아니라 10이고, 「둘이서」는 2다 */
const ALONE = /혼자|[저나]만/, COUNTED = new RegExp(`^(${NUMBER})\\s*(?:${COUNTER}|${MEASURE}|명|사람|인|분)|^((?:하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열))`);
/* 조사까지 떼어 보는 종류 */
const LINKED = new Set(['tag', 'mark', 'part', 'fee', 'num', 'heads', 'who', 'qty', 'when', 'slot']);
/* 마디가 끝나는 말 */
const ENDS = /(?:[요네죠고며]|니다|[는은인한던]데|서|니까|거든|지만)$/;

const whole = t => t.s + (t.josa || ''), wordsIn = list => list.map(whole).join(' '), any = list => list.map(spaced).join('|');
const grouped = (list, key) => list.reduce((map, t) => { if (map.has(key(t))) map.get(key(t)).push(t); else map.set(key(t), [t]); return map; }, new Map()), byPiece = list => grouped(list, t => t.piece);
/* 손님 글 하나를 낱말로 끊는다. parts는 상품 이름의 낱말과 그것이 든 상품들, extras는 더하는 것의 이름들이다.
   낱말은 { k 종류, s 글, josa 조사, line 몇째 문장, piece 몇째 마디, q 물으신 마디인지, ask 「있어요?」처럼 맺은 말에 물음표가 붙었는지, n 수, rows 그 말이 이르는 상품들 }이고, line(n)은 n째 문장의 글이다 */
function lex(ctx, menu, text, parts, extras) {
  const seen = [], plain = settle(ctx, menu, text), said = named(callings(menu), plain, (row, n, all) => { if (!row) return all; seen.push(row); return String.fromCharCode(0xE100 + seen.length - 1); }).rest;
  // 「2호선」, 「2호실」의 2호는 크기가 아니다
  const pieces = [...parts.keys()].sort((a, b) => b.length - a.length).map(w => spaced(w) + (SIZE.test(w) ? '(?!선|실|점|차|텔)' : w.length < 2 ? '(?=$|[^가-힣]|으로|[은을도만요]|이요|이랑|하[고려]|할|했)' : '')).join('|');
  const own = [...extras.length ? [['fee', new RegExp(any(extras), 'iy')]] : [], ...pieces ? [['part', new RegExp(`(?<![가-힣a-z0-9])(?:${pieces})(?![a-z0-9])`, 'iy')]] : []];
  const at = KINDS.findIndex(([k]) => k === 'mark') + 1, kinds = [...KINDS.slice(0, at), ...own, ...KINDS.slice(at)], list = [];
  const read = (re, i) => { re.lastIndex = i; return re.exec(said)?.[0] || ''; };
  for (let i = 0, line = 0, piece = 0; i < said.length;) {
    const c = said[i];
    if (STOP.test(c)) { if (/[?？]/.test(c)) for (const t of list) if (t.piece === piece || t === list.at(-1)) t[t.piece === piece ? 'q' : 'ask'] = true; line++; piece++; i++; continue; }
    if (/[\s,]/.test(c)) { if (c === ',') piece++; i++; continue; }
    let k = 'word', s = '';
    for (const [kind, re] of kinds) if ((s = read(re, i))) { k = kind; break; }
    s ||= read(WORD, i);
    if (!s) { i++; continue; }
    i += s.length;
    const t = { k, s, josa: '', line, piece, q: false };
    if (k === 'mark') t.rows = seen[s.charCodeAt(0) - 0xE100].of;
    if (k === 'part') t.rows = parts.get(flat(s)) || [];
    if (k === 'num' || k === 'heads') t.n = ALONE.test(s) ? 1 : valueOf((COUNTED.exec(s) || []).slice(1).find(Boolean) || s);
    if (LINKED.has(k)) { t.josa = read(JOSA, i); i += t.josa.length; }
    list.push(t);
    if (/요$/.test(t.josa) || k !== 'mark' && ENDS.test(whole(t)) && !['이랑', '하고', '이고'].includes(t.josa) && !WITH_ME.test(t.s)) piece++;
  }
  // 「동생 하나요」의 「나요」는 물으신 말이 아니다
  for (const mine of byPiece(list).values()) if (!mine[0].q && QUERY.test(mine.map(t => (t.k === 'num' ? t.s : whole(t))).join(' '))) for (const t of mine) t.q = true;
  const lines = plain.split(STOP), given = String(text).normalize('NFKC').split(STOP);
  return { list, line: n => ((given.length === lines.length ? given : lines)[n] || '').trim().replace(/\s+/g, ' ') };
}

/* ── 셈에 넣었는지 짚기 ── */
const GOODS = new Set(['mark', 'part', 'fee', 'num', 'qty']), CHOICE = new Set(['mark', 'part', 'fee', 'num']), COUNTABLE = new Set([...GOODS, 'heads', 'who']), LETTER = ['레터링', '문구', '글씨', '글자', '메시지'];
/* 무엇에 걸린 말인지 찾을 때 지나가는 말: 토를 다는 말과 주문 그 자체를 이르는 말, 풀이말 */
const PASS = new RegExp(`^(?:${[
  '안녕|혹시|그냥|일단|우선|이번|지금|현재|당분간|아예|굳이|따로|역시|아마|아무래|아무튼|어쨌든|암튼|좀|조금|꼭|정말|진짜|너무|아주|결국|차라리|오히려|도저히|도무지|솔직|사실|실은|별로|전혀|절대|영|이제|아직|안|못',
  '근데|그런데|그러면|그럼|그리고|그래도|그래서|그렇|이렇|하지만|아니|아쉽|아쉬|죄송|미안|네|넵|넹|아|앗|음|어|저|저는|전|저희|저희는|제가|저도|나|나는|본인|사장님|선생님',
  '주문|예약|구매|구입|신청|이용|진행|시술|촬영|제작|작업|수업|레슨|클래스|관리|서비스|옵션|추가|것|거|건|걸|게|받는|하는|찍는|총|모두|전부|다|합쳐|합해|각각|각자|짜리|가능|필요|부탁',
  '생각|고민|결정|할지|말지|될지|할까|말까|수|리|거기|여기|이거|그거|저거'].join('|')})(?:[은는이가을를도만요에로엔]|에는|에다가?|으로|이나)*$`);
const VERB = /(?:[아어여해라워와돼려져]서|니까|므로|면|데|지만|고|며|려고|[아어해여워와돼려져게께래대까나가지군네세]요|니다|네|죠|게|때문에|거든|거든요|[을할갈받]지|겠[가-힣]*|[았었했였갔왔][가-힣]*|[싶있없같][가-힣]*|[할될날질릴킬올])$/;
const TOPIC = /[은는을를도만]$/, TOLD_AS = /[은는이가을를도만]$/, PRICED = /얼마|가격|비용|단가|요금|금액/, ASK_CUT = /빼|뺄|제외|말고|없이|대신/, FOLK = /^(?:둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열)$/, LASTS = /(?:시간|박)$/;
const REASON = /(?:서|서요|니까|라서|이라|거든요?|때문에요?)$/;
/* 요일을 떼고 견주는 이름. 「주말 가족사진」과 「가족사진」은 같은 것을 이르신 말이다 */
const bare = s => flat(s).replace(/주말|평일|공휴일|[월화수목금토일]요일/g, '');
const noun = t => t.k === 'word' && !PASS.test(t.s) && !VERB.test(t.s) && (t.s.length > 1 || SOLO.test(t.s));
/* 손님 자신을 이르는 말(「저희 둘 다」). 사람을 이르는 「둘 다」 뒤의 상품이 좋아하신다는 이야기이면 셈과 상관없다 */
const US = /^(?:저|나|저희|우리|본인)(?:네|들)?(?:이?랑|하고|까지|[은는이가도])?$/, LIKED = /좋아|싫어|못\s*먹|잘\s*먹|알레르기|알러지/;
const human = t => t.k === 'who' || t.k === 'heads', pastTold = t => t.k === 'word' && /[았었했였갔왔봤샀됐렸졌](?!던)/.test(t.s);
/* 함께 찾으신다는 말과, 앞의 것 대신 이것이라는 말 */
const ALSO = /도|까지|랑|하고|^[와과]/, INSTEAD = /^(?:으?로|만|이(?!랑)|가)/, TOGETHER = /^(?:같이|함께|그리고|또한?|추가)/, CORRECT = /^(?:그냥|아니|아냐|잘못|다시|차라리|바꿔|바꿀|바꾸|변경|교체|정정|수정)/;
const ABSENT = /^(?:못|안)|빠[지질져졌진]|불참/, JOINS = /^(?:같이|함께|갈|가[요고겠려]|올|오[고려]|할|하[고려]|해|받|예약|추가)/;

/* 빼거나 미루는 말이 걸린 것. 같은 마디에서 가장 가까운 것이고, 없으면 앞 마디의 이야깃거리다(「손 케어는 비싸서 안 할게요」, 「견과류 알레르기가 있는데 빼 주실 수 있나요?」). 아무것도 없으면 주문 전체다(null) */
function holder(list, t) {
  let j = list.indexOf(t) - 1, spare = null;
  for (const last = j; j >= 0 && list[j].piece === t.piece; j--) {
    const x = list[j], thing = noun(x) || human(x);
    if (GOODS.has(x.k) || x.k === 'slot' || x.k === 'when' && /[은는]/.test(x.josa) || thing && (TOPIC.test(whole(x)) || j === last)) return x;
    if (thing) spare ||= x;
  }
  if (spare) return spare;
  for (let piece = t.piece; j >= 0; j--) {
    const x = list[j];
    if (x.piece !== piece && /(?:[요죠네]|니다)$/.test(whole(x))) break;
    piece = x.piece;
    if (GOODS.has(x.k) || (noun(x) || x.k === 'slot') && TOPIC.test(whole(x))) return x;
    if (noun(x) && ASK_CUT.test(t.s)) spare ||= x;
  }
  return spare;
}
/* 수가 어느 것의 수인지. 「초는 3개」의 3은 초의 것이다. 물건일 수 없는 말(「답례품으로 20개」, 「어머니 생신이라 20개」)은 읽는 쪽과 똑같이 지나간다(passing) */
function owner(list, t) {
  const i = list.indexOf(t), here = list.some((x, j) => j < i && x.piece === t.piece && ['mark', 'part'].includes(x.k));
  for (let j = i - 1, after = ''; j >= 0 && list[j].piece === t.piece; j--) {
    const x = list[j], kind = x.k === 'word' ? passing(x.s, { after, here, before: list[j - 1]?.s }) : x.k === 'who' ? 'noun' : '';
    if (['mark', 'part', 'fee'].includes(x.k) || x.k === 'who' && (j === i - 1 || /(?:것|거|꺼|몫)$/.test(x.s) || /^[은는도]/.test(x.josa))) return x;
    if (!kind && noun(x) && (TOLD_AS.test(x.s) || j === i - 1)) return x;
    after = kind;
  }
  return null;
}

/* 앞에서 다른 상품을 말씀하신 뒤에 처음 부르신 상품이 그것 대신인지. 함께 찾으신다는 말(「손 케어도요」, 「마카롱 5개요」)이 없으면 바꾸신 말일 수 있다(「손 케어로 할게요」, 「안 되면 초코 케이크로요」) */
function swapped(t, { mine, q, seen }) {
  const at = q.at(t), before = t.fresh ? seen.goods.filter(x => q.at(x) !== at) : [], rest = mine.filter(x => x !== t);
  seen.goods.push(t);
  if (!before.length) return false;
  const changed = rest.some(x => CORRECT.test(x.s));
  if (before.some(x => mine.includes(x))) return changed;
  // 「친구는 손 케어 할게요」의 손 케어는 친구 것이라 앞의 것과 함께다
  if (q.people === 1 && rest.some(x => x.k === 'who' && /^[은는이가도]/.test(x.josa))) return false;
  if (ALSO.test(t.josa) || rest.some(x => x.k === 'more' || TOGETHER.test(x.s))) return false;
  // 「쿠키 10개요. 마카롱 5개요」는 둘 다 찾으시는 말이고, 줄마다 이름만 적으신 것도 그렇다
  return INSTEAD.test(t.josa) || changed || !rest.some(x => x.k === 'num' || x.k === 'heads') && seen.ended;
}

/* 견적을 보는 눈. quote의 칸은 이렇다.
   rows    상품마다 부르신 이름들(names)과 수(count). 재어 파는 것이면 그 양(amount)과 세는 말(unit)도 있다
   fees    값을 더한 것의 이름과 수   others 더하는 것 가운데 셈에 넣지 않은 것의 이름   letter 문구를 넣거나 문구의 값을 알려 드리는지
   cost    상품 하나의 값과 더한 것의 값. 사장님이 값을 적어 주셨으면 없다. base는 재어 파는 것의 가격표에 적힌 값
   free    값만 물으셨거나 바꾸시거나 빼신 상품의 이름   people 몇 분의 값인지(사람 수로 셈하지 않는 가게면 0)   told 셈에 넣지 않았다고 이미 알린 수 */
const SHORT = /^(?:펌|컷|떡|빵|꽃|술|잼|죽|탕|찜|전|회)$/, PLAIN_WORD = /^(?:[가-힣]?(?:하|되|크|작|달|맵|좋|많)[고면게]|더하고|함께하고)$/, COMMON = /^(?:제작|대여|세트|이름|추가|기본|서비스|작업|인쇄|비용|요금|상품|옵션|배송|배달|택배|주말|평일|야간|심야|새벽|휴일|공휴일|명절|연휴|당일|크리스마스|연말|연초|성수기|주중|오전|오후|저녁|시간|인원|사람|직원|개별|단체|가격|수량|주문|예약|문의|상담|결제|구매|제품|금액|기준|시작|포함|제외|별도|기타|선택|이용|사용|진행|가능|촬영|시술)$/;
/* 더 받는 값의 이름을 붙여 적으셨으면(「선물포장」, 「이니셜각인」) 줄여 부르신 말(「포장」, 「각인」, 「보자기」)도 그 이름으로 본다 */
const JOINED = /^(.{2,})(포장|상자|박스|각인|토퍼|케이스|봉투|쇼핑백|카드|리본|자수|코팅|인쇄|액자|앨범|장식|보자기|제거|연장|시럽|토핑)$/, bitsOf = name => name.split(/\s+/).map(flat).flatMap(w => [w, ...(JOINED.exec(w) || []).slice(1)]);
function viewOf(menu, quote) {
  const names = quote.rows.map(r => new Set(r.names.filter(Boolean).map(bare))), free = new Set(quote.free.map(bare)), parts = new Map();
  const part = w => SIZE.test(w) || /^\d+(?:분|컷|구|회)$/.test(w) || !/^\d/.test(w) && (w.length > 1 ? !NOT_NAME.test(w) || /[가-힣][고면과도게]$/.test(w) && !PLAIN_WORD.test(w) : SHORT.test(w));
  for (const row of menu) for (const w of row.item.split(/\s+/).map(flat).filter(part)) parts.set(w, [...parts.get(w) || [], row]);
  const stems = quote.rows.flatMap(r => r.names.filter(Boolean).flatMap(n => n.split(/\s+/).map(flat))).filter(w => w.length > 1 && !NOT_NAME.test(w)), sides = new Set([...quote.fees.map(x => x.name), ...quote.others].map(flat));
  for (const name of (quote.addable || []).filter(name => !sides.has(flat(name)))) for (const w of bitsOf(name).filter(w => part(w) && !COMMON.test(w) && !stems.some(x => x.includes(w)))) parts.set(w, [...parts.get(w) || [], { item: name, add: true }]);
  const q = {
    ...quote, parts, stems, abbr: w => [...parts].some(([name, rows]) => name.length > w.length && name.startsWith(w) && rows.every(row => q.at({ rows: [row] }) < 0 && !free.has(bare(row.item)))),
    // 떼거나 지우는 값을 따로 받는데 견적에는 없는지
    strips: [...menu.map(row => row.item), ...quote.addable || []].some(name => STRIPS.test(name)) && ![...quote.rows.flatMap(r => r.names.filter(Boolean)), ...sides].some(name => STRIPS.test(name)),
    counts: quote.rows.map(r => r.count), extras: [...sides, ...quote.letter ? LETTER : []],
    costs: quote.rows.flatMap(x => (x.cost > 0 ? [x.cost, x.base] : [])).filter(Boolean),
    many: quote.rows.length + quote.fees.length + (quote.letter ? 1 : 0) > 1, measured: quote.rows.some(r => r.unit),
    // 견적의 몇째 상품을 이르는 말인지. 견적에 없으면 -1이다
    at: t => (t?.rows?.length ? names.findIndex(set => t.rows.some(row => set.has(bare(row.item)))) : -1),
    fee: t => quote.fees.find(x => flat(t.s) === flat(x.name)),
    has: t => (t.k === 'fee' ? !!q.fee(t) || quote.letter && LETTER.includes(flat(t.s)) : q.at(t) >= 0),
    isFree: t => t.rows.some(row => free.has(bare(row.item))),
    // 「A도시락 15개」의 A도시락은 가격표의 「도시락 A」다
    akin: t => stems.some(w => flat(t.s).includes(w)),
    fits: (t, r) => (r.unit?.some(u => flat(t.s).toLowerCase().endsWith(u)) ? r.amount : r.count) === t.n,
  };
  return q;
}

/* 「친구도 같이 가도 되나요?」는 따라오셔도 되는지 물으신 말이고, 「동생 두 명이 함께 가요」는 오신다는 말이다 */
const asksAlong = mine => { const s = wordsIn(mine); return ALONG.test(s) && /되|될|돼|괜찮|가능|있[나을]/.test(s); };
/* 낱말의 종류마다 규칙 하나. 셈에 넣지 못한 말이면 까닭을 돌려준다. list는 그 문장의 낱말들, mine은 같은 마디의 낱말들, seen은 글을 다 보고 나서 따질 것이다 */
const RULES = {
  // 빼고, 따로 챙기고, 미루신 것이 견적에 들어 있으면 의심한다. 무엇을 빼시는지 없으면 주문을 그만두신다는 말일 수 있다
  no(t, c) {
    // 「손 케어는 안 하시나요?」는 물으신 말이다. 빼면 되는지 물으신 것은 빼는 말이다
    return t.q && !ASK_CUT.test(t.s) ? '' : RULES.later(t, c);
  },
  later(t, { list, q }) {
    const x = holder(list, t);
    if (!x || x.k === 'qty') return 'off';
    const mine = x.k === 'num' ? owner(list, x)?.k !== 'word' : human(x) ? q.people > 1 : GOODS.has(x.k) && q.has(x);
    return mine ? 'off' : '';
  },
  self(t, { list, q }) {
    const x = holder(list, t);
    // 「케이크는 제가 직접 가져갈게요」는 찾으러 오신다는 말이다. 「토퍼는 제가 가져갈게요」는 손수 챙기신다는 말이다
    return x && GOODS.has(x.k) && q.has(x) && (x.k === 'fee' || !/가져\s*[가갈]/.test(t.s)) ? 'off' : '';
  },
  // 더하거나 줄이시는 말. 가장 가까운 것에 걸린다
  more(t, { list, mine, q }) {
    const i = mine.indexOf(t), what = [...mine.slice(0, i).reverse(), ...mine.slice(i + 1)].find(x => COUNTABLE.has(x.k) || noun(x));
    // 「1월 3일에도 또 주문할 것 같아요」는 다음 이야기다
    if (!what) return /^또/.test(t.s) ? '' : 'more';
    // 「조식 8명 추가해 주세요」는 조식을 더하시는 말이다
    const held = human(what) ? owner(list, what) : null, its = held?.k === 'fee' || what.k === 'num' ? held || owner(list, what) : what;
    if (human(what) && its === what) return q.people ? 'who' : '';
    if (what.k === 'word' || its?.k === 'word') return '';
    // 처음 부르신 것을 추가하시는 말은 셈에 들었고, 견적에 없는 상품은 mark가 본다
    const counted = its && (its.k === 'fee' ? its.fresh : ['mark', 'part'].includes(its.k) && (q.at(its) < 0 || its.fresh));
    return counted ? '' : 'more';
  },
  // 상품을 이르시는 말
  mark(t, { list, mine, q, seen }) {
    const at = q.at(t), i = list.indexOf(t), gone = mine.some(x => x.k === 'ago') && mine.some(pastTold);
    if (at >= 0) {
      // 「손 케어는 지난번에 받았어요」의 손 케어는 이번에 찾으시는 것이 아니다
      if (gone && !/도/.test(t.josa) && list.findIndex(x => x.k === 'ago' && x.piece === t.piece) > i) return 'past';
      (gone ? seen.gone : seen.wanted).add(at);
      if (/만/.test(t.josa) && q.many && !t.fresh) return 'only';
      return !gone && swapped(t, { mine, q, seen }) && !t.q ? 'swap' : '';
    }
    // 「제거랑 젤네일 한다고 했었는데 제거는 빼주세요」처럼 뒤에서 빼신 것은 앞에서 부르셨어도 빼신 것이다
    if (q.isFree(t) || gone || list.some((x, j) => j > i && ['no', 'later', 'self'].includes(x.k) && ((h, same) => h === t || same)(holder(list, x), holder(list, x)?.rows?.some(row => t.rows?.includes(row))))) return '';
    // 견적에 없는 상품. 이름의 한 낱말뿐이면(「초코로 해 주세요」) 수나 조사가 붙었을 때만 그 상품으로 본다. 물으신 말이면 수나 더하는 말이 있을 때만 그렇게 본다
    const rest = mine.slice(mine.indexOf(t) + 1), next = rest[0]?.s || '', add = t.rows.length > 0 && t.rows.every(row => row.add);
    if (t.q) return rest.some(x => x.k === 'num' || x.k === 'more') ? 'out' : '';
    // 더 받는 값이 있는 것을 줄여 부르셨다(「케이스 하나요」, 「급행으로 부탁드려요」, 「각인 J 넣어 주세요」, 「SUV인데 손세차요」). 얼마를 더할지 정하지 않고 넘어가지 않는다.
    // 「카드로 결제할게요」, 「포장은 괜찮아요」, 「지명은 없어요」, 「시안은 저희가 드릴게요」와 뒤에서 빼신 것은 더하는 말이 아니다
    if (add) return /^(?:결제|계산|괜찮|(?:(?:따로|딱히)\s*)?없[어습고는네])/.test(wordsIn(rest)) || /^[은는]/.test(t.josa) && /(?:제가|저희가)\s*(?:[가-힣]+\s+)?(?:드[리릴립려]|보내|보낼|제공)/.test(wordsIn(mine)) || q.cuts.some(x => x.i > t.i && x.rows.some(row => t.rows.includes(row))) ? '' : 'out';
    return t.k === 'mark' || SIZE.test(flat(t.s)) || /^(?:도|으?로|만|가|이(?!랑)|요|이?랑|하고|와|과|까지)/.test(t.josa) || rest[0]?.k === 'num' || !t.josa && /^(?:할|해|주[세시]|부탁|예약|주문|추가|넣)/.test(next) ? 'out' : '';
  },
  // 수와 양
  num(t, { list, mine, q, seen }) {
    const own = owner(list, t), at = q.at(own);
    t.other = own?.k === 'word' && !q.akin(own);
    if (/만/.test(t.josa) && q.rows.length > 1 && !own) return 'only';
    // 읽지 못한 수, 이미 알린 수, 「2개면 얼마예요?」의 수, 빌리는 시간이 아닌 시간은 여기서 보지 않는다
    if (/쌍$/.test(t.s) && !q.rows.some(r => r.unit?.includes('쌍'))) return 'count';
    if (!own && /^하나$/.test(t.s) && /만/.test(t.josa) && q.rows.length === 1 && (q.rows[0].amount || 1) * q.rows[0].count !== 1) return 'count';
    if (!t.n || q.told.includes(t.n) && !(q.people && FOLK.test(t.s)) && !/마리$/.test(t.s) || t.q && PRICED.test(wordsIn(mine))) return '';
    if (LASTS.test(t.s) && !q.rows.some(r => r.unit?.some(u => t.s.endsWith(u)))) return '';
    // 「토퍼도 하나씩」은 케이크마다 하나다
    if (own?.k === 'fee') return q.fee(own) && q.fee(own).count !== t.n * (/씩/.test(t.josa) && q.rows.length === 1 ? q.rows[0].count : 1) ? 'count' : '';
    // 사람 수로 셈하지 않는 가게에서 「아이가 둘이에요」는 몇 분인지고, 「친구 것도 하나요」는 물건의 수다
    if (own?.k === 'who') return q.people ? (t.n > q.people ? 'who' : '') : FOLK.test(t.s) ? '' : 'count';
    // 한 분씩 받는 가게에서 「저희 둘이요」의 둘은 상품의 수가 아니라 오시는 분의 수다
    if (q.people && (!own || US.test(own.s)) && FOLK.test(t.s)) return t.n === q.people ? '' : 'who';
    // 다른 물건의 수와, 견적에 없는 상품의 수(mark가 본다)
    if (own && at < 0 || q.people && t.n === q.people) return '';
    // 「장미 하나, 튤립 하나요. 화병 하나씩 넣어 주세요」의 하나는 앞의 것마다 하나다. 「쿠키랑 마카롱 5개씩」처럼 이름을 이어 부르신 것은 저마다의 수다
    if (at >= 0 && !/씩/.test(t.josa)) seen.single.add(at);
    else if (at >= 0 && [...seen.single].some(x => x !== at)) {
      const mate = list.slice(0, list.indexOf(own)).findLast(x => x.k === 'num' || ['mark', 'part'].includes(x.k) && q.at(x) !== at);
      if (!mate || mate.k === 'num') return 'count';
    }
    const fits = at >= 0 ? q.fits(t, q.rows[at]) : q.rows.some(r => q.fits(t, r)) || !q.measured && t.n === q.counts.reduce((a, b) => a + b, 0);
    if (!fits) seen.missed ||= t;
    // 「3kg로 할게요」처럼 고쳐 말씀하신 수가 견적의 수면 앞에서 하신 수는 지나간 말이다
    else if (/^(?:으?로|이?면|[만이가])/.test(t.josa) || /^(?:아니|그냥)/.test(list[list.indexOf(t) - 1]?.s || '')) seen.missed = null;
    return '';
  },
  // 「젤네일이랑 손 케어 둘 다 할게요」. 앞에서 이르신 것이 모두 셈에 들었는지 본다. 「친구랑 저 둘 다요」는 두 분이고, 「초랑 폭죽 둘 다 주세요」는 다른 물건이다
  both(t, { list, mine, q }) {
    const own = owner(list, t), n = valueOf(t.s[0]), prev = mine[mine.indexOf(t) - 1];
    // 바로 앞이 사람이면 그분들을 이른 말이다. 한 분씩 받는 가게면 몇 분인지 보고, 아니면 그분들이 저마다 찾으시는지만 본다
    if (prev && (human(prev) || US.test(prev.s))) return q.people ? (q.people === n ? '' : 'who') : mine.some(x => GOODS.has(x.k)) && !LIKED.test(wordsIn(mine)) ? 'count' : '';
    if (t.q || own?.k === 'word' && !q.akin(own) || [q.rows.length, q.fees.length + (q.letter ? 1 : 0), q.people].includes(n)) return '';
    return q.people ? 'who' : 'count';
  },
  // 몇 분
  heads(t, { list, mine, q }) {
    const alone = ALONE.test(t.s), own = owner(list, t);
    // 「조식 8명분 넣어 주세요」의 여덟은 조식의 수고, 「서빙 직원 2명」의 둘은 직원의 수다
    if (own?.k === 'fee' && q.fee(own)?.count === t.n) return '';
    if (!q.people || t.q && asksAlong(mine)) return '';
    // 두 분으로 셈했는데 「한 분은 못 오세요」
    if (q.people > 1 && mine.some(x => ABSENT.test(x.s))) return 'who';
    // 「친구 한 명이랑 갈게요」, 「친구들 두 명도요」는 본인이 빠진 수다
    if (/^(?:이?랑|하고|와|과|도|까지)/.test(t.josa) && !mine.some(x => x.k === 'heads' && x !== t && x.n === q.people && x.n > t.n)) return 'who';
    if (alone || t.n === 1) return q.people > 1 && (alone || /만/.test(t.josa)) ? 'who' : '';
    return t.n === q.people || q.counts.includes(t.n) && q.rows.length > 1 ? '' : 'who';
  },
  // 함께 오시는 분. 「친구랑 약속이 있어서요」는 까닭이고, 「친구도 같이 가도 되나요?」는 따로 물으신 말이다
  who(t, { mine, q }) {
    if (!q.people || REASON.test(whole(mine.at(-1))) || t.q && asksAlong(mine)) return '';
    // 두 분 이상으로 셈했으면 못 오신다는 말과 한 분 더 오신다는 말만 본다
    if (q.people > 1) return mine.some(x => ABSENT.test(x.s)) || /^도/.test(t.josa) && mine.some(x => JOINS.test(x.s)) ? 'who' : '';
    // 「저랑 엄마 젤네일이요」는 두 분이고, 「저랑 남자친구 기념일이에요」는 까닭이다
    const at = mine.indexOf(t), pair = WITH_ME.test(mine[at - 1]?.s || '') && !(mine[at + 1] && noun(mine[at + 1]));
    return pair || /^(?:도|이?랑|하고|까지|와|과|이?요)/.test(t.josa) || PAIR.test(t.s) && (/^(?:으?로|이?에요|예요|입니다)/.test(t.josa) || ['mark', 'part'].includes(mine[at + 1]?.k)) || /(?:것|거|꺼|몫)$/.test(t.s) || mine.some(x => /^(?:같이|함께|모시)/.test(x.s) || x.k === 'more') ? 'who' : '';
  },
};
RULES.part = RULES.mark;
/* 「쿠키랑 마카롱 몇 개씩 섞어 주세요」, 「브랜드 2종의 로고」. 몇 개를 셈할지 정해지지 않은 말이다 */
RULES.qty = (t, { q }) => (/^몇\s*개/.test(t.s) && !t.q || /^몇\s*명/.test(t.s) && !t.q && q.people > 0 ? 'count' : '');
RULES.sorts = (t, { q }) => (valueOf(t.s.replace(/\s*종류?$/, '')) > q.counts.reduce((a, b) => a + b, 0) && !t.q ? 'count' : '');
/* 「연장 하려다가 그냥 펌으로 할게요」의 연장은 그만두신 것이다. 「프로필 4시 예약하려다가 5시가 나을 것 같아요」는 때를 바꾸신 말이다 */
RULES.meant = (t, { list, q }) => { const x = holder(list, t); return x && GOODS.has(x.k) && x.k !== 'num' && x.k !== 'qty' && q.has(x) && !list.slice(list.indexOf(x) + 1, list.indexOf(t)).some(y => y.k === 'when') ? 'off' : ''; };
/* 「지금 있는 젤 떼고 새로 할게요」. 떼거나 지우는 값을 따로 받는 가게에서 그 값이 견적에 없으면 비운다.
   「젤네일에 파츠 올리면 총 얼마예요?」처럼 모르는 것까지 더한 값을 물으신 말과, 「페디도 같이요」처럼 견적에 없는 상품을 줄여 부르신 말도 그렇다 */
const UNDO = /^(?:떼(?=[고는어야서려]|$)|뗄|뗀|지우(?=[고는])|지워|지울|제거|오프|쏙오프)/, STRIPS = /제거|오프|리무브/, PUTS = /^(?:넣|올리|올려|얹|추가|포함|붙이|붙여|더하|더해)/;
RULES.word = (t, { list, mine, q }) => {
  const next = mine[mine.indexOf(t) + 1], cut = list.slice(list.indexOf(t) + 1).some(x => ['no', 'later', 'self'].includes(x.k) && x.piece === t.piece);
  // 「집에서 떼고 갈게요」는 떼어 달라는 말이 아니다
  if (UNDO.test(t.s) && q.strips && !cut && !t.q && !/^(?:갈|가|왔|올|오)/.test(list[list.indexOf(t) + 1]?.s || '')) return 'out';
  // 「저번에 맞춘 그대로 2개 더요」는 지난번 것을 보아야 아는 말이다
  if (/^(?:그대로|똑같)/.test(t.s) && list.some(x => x.k === 'ago')) return 'past';
  // 「댄스실이랑 합주실 중에 고민인데」는 아직 고르지 않으셨다는 말이고, 「스틱까지 필요해요」는 그것까지 더한 견적을 바라시는 말이다
  if (/^중(?:에|에서)?[는만]?$/.test(t.s) && mine.slice(0, mine.indexOf(t)).some(x => /(?:이?랑|하고|[와과나])$/.test(whole(x))) && list.slice(list.indexOf(t) + 1).some(x => x.line === t.line && /^(?:고민|고르|골라|뭐|뭘|무엇|무슨|어느|어떤|어디|추천)/.test(x.s))) return 'or';
  if (noun(t) && !t.q && /까지$/.test(t.s) && !NOT_NAME.test(t.s.replace(/까지$/, '')) && !/^(?:영수증|계산서|세금계산서|견적서?|포장|설명)까지$/.test(t.s) && /^(?:필요|빌[릴려]|대여)/.test(next?.s || '')) return 'out';
  if (noun(t) && PUTS.test(next?.s || '') && PRICED.test(wordsIn(mine)) && mine.some(x => q.has(x) || /^(?:총|모두|전부|합)/.test(x.s))) return 'out';
  const short = /^([가-힣]{2,})(?:도|으?로|만|이?요|이?랑|하고|와|과|까지)?$/.exec(t.s)?.slice(1).map(w => w.replace(/(?:도|으?로|만|이?요|이?랑|하고|와|과|까지)$/, ''))[0] || '';
  // 「리프팅 받고 앰플 포함해서 얼마예요?」는 둘을 더한 값을 물으신 말이다
  return (!t.q || /포함|합쳐|합해|더해|까지\s*(?:해서|하면)/.test(wordsIn(mine))) && !cut && short.length > 1 && !NOT_NAME.test(short) && !PASS.test(short) && !q.stems.some(w => w.startsWith(short)) && q.abbr(short) && (short !== t.s || next?.k === 'num' || /^(?:할|해|주[세시]|부탁|예약|주문|한대|하고|같이|함께|추가|받)/.test(next?.s || '')) ? 'out' : '';
};
/* 「5만원짜리 꽃다발이요」처럼 값을 정해 부르셨는데 상품 하나의 값과 다르면, 그 값에 맞추실지는 사장님이 정하신다. 「꽃다발 2개요. 7만원짜리로요」의 7만 원도 하나의 값이라 합계와 견주지 않는다.
   다른 물건의 값(「3천원짜리 초도 하나요」), 내실 돈(「5만원짜리로 낼게요」, 「만원짜리 상품권 쓸게요」), 지난번에 사셨다는 말, 셈이 맞는지 물으신 말(「만원짜리 맞죠?」)은 그 상품의 값이 아니다 */
const PAYS = /^(?:내(?:$|[고면려야도요])|낼|냈|결제|계산|지불|거스름|잔돈|지폐|현금|상품권|쿠폰|기프[트티]|[입송]금|이체|있어요?$|있는데)|맞[죠지나]/;
/* 그 값이 걸린 것. 뒤에 이어진 상품이 먼저고(「5만원짜리 예쁜 꽃다발」) 없으면 앞의 상품이다(「쿠키 10개 2천원짜리로요」). 「쿠키 10개랑 3천원짜리 …」처럼 이어 붙이신 앞의 것은 따로 세신 것이다.
   꾸미는 말과 풀이말(「5만원짜리로 만들어 주세요」)은 지나가고, 모르는 이름씨를 만나면 그 물건의 값으로 본다 */
const SOLD = new Set(['mark', 'part', 'fee']), LISTS = /^(?:도|까지|이?랑|하고|와|과)/, AUX = /^(?:주[세시실셔신]|줄|줘|드[릴리려]|볼|보[고려]|놓|둘)/, ENDED = /(?:도|이?랑|하고|[와과을를은는이가])$/;
function costOf(mine, i) {
  let thing = null;
  for (let j = i + 1; j < mine.length; j++) {
    const x = mine[j], next = mine[j + 1];
    if (SOLD.has(x.k)) return x;
    if (x.k !== 'word') break;
    if (/로$/.test(mine[i].josa) || VERB.test(x.s) || AUX.test(next?.s || '') || passing(x.s, { after: 'noun', here: true }) || SOLD.has(next?.k) && !ENDED.test(x.s)) continue;
    thing = x; break;
  }
  for (let j = i - 1; j >= 0 && !LISTS.test(mine[j].josa); j--) {
    const x = mine[j];
    if (SOLD.has(x.k)) return !thing || j === i - 1 ? x : thing;
    if (x.k === 'word' && !VERB.test(x.s) && !passing(x.s, { after: 'noun', here: true })) return thing || x;
  }
  return thing;
}
RULES.tag = (t, { mine, q }) => {
  const n = tagOf(t.s), i = mine.indexOf(t);
  if (!n || !q.costs.length || mine.some((x, j) => pastTold(x) && !mine.slice(j + 1).some(y => ['mark', 'part', 'num', 'tag'].includes(y.k)))) return '';
  const own = costOf(mine, i), at = own && own.k !== 'word' && own.k !== 'fee' ? q.at(own) : -1, costs = at < 0 ? q.costs : q.rows[at].cost > 0 ? [q.rows[at].cost, q.rows[at].base] : [];
  if (own?.k === 'fee') return q.fee(own)?.cost > 0 && q.fee(own).cost !== n ? 'count' : '';
  // 견적에 없는 상품은 mark가 본다
  if (own && (own.k === 'word' ? !q.akin(own) : at < 0) || !costs.length || costs.includes(n)) return '';
  return !own && (mine.slice(i + 1, i + 3).some(x => PAYS.test(x.s) && !((t.q || x.ask) && /^있/.test(x.s))) || mine.some(x => x.k === 'ago')) ? '' : 'tag';
};
/* 「28일에도 쿠키 10개요」는 다른 날에 한 번 더 찾으신다는 말이다 */
RULES.when = (t, { mine }) => (/도/.test(t.josa) && !t.q && mine.some(x => ['mark', 'part', 'num'].includes(x.k)) ? 'more' : '');
/* 둘 가운데 하나를 고르시는 말. 「젤네일이나 손 케어요」, 「2개 아니면 3개요」, 「딸기 케이크 안 되면 초코 케이크로요」 */
const eitherAt = (t, next) => CHOICE.has(next?.k) && (t.k === 'or' || /^이?나$/.test(t.josa) && CHOICE.has(t.k));

/* 견적에 적은 수마다 손님 말에 근거가 있어야 한다. 「옷은 두 벌 가져갈게요」의 두 벌로 두 건을 셈하지 않는다. 「5명한테 2개씩」, 「친구 2명이랑 저요」처럼 셈해서 나온 수는 그 셈이 맞으면 된다 */
function baseless(q, all) {
  const numbers = all.filter(t => (t.k === 'num' || t.k === 'heads') && t.n > 0);
  const made = n => numbers.some((a, i) => a.k === 'heads' && a.n + 1 === n || numbers.some((b, j) => i !== j && (a.n * b.n === n || a.n + b.n === n)));
  const odd = q.rows.find(r => { const same = numbers.filter(t => t.n === r.count); return r.count > 1 && (same.length ? same.every(t => t.other) : !made(r.count)); });
  return odd ? numbers.find(t => t.n === odd.count) || all[0] : null;
}

/* 달거나 재어 파는 것에 곱한 수는 그 양에 바로 붙은 말이거나(「1kg 두 팩」) 「수량」이라고 적으신 말이어야 한다. 아니면 무엇의 수인지 알 수 없다(「두 되요. 50개 될까요?」) */
function loose(q, all) {
  const r = q.rows.find(x => x.unit && !x.unit.includes('명') && x.count > 1), list = all.filter(t => t.k !== 'word' || /[가-힣a-z]/i.test(t.s) && !PASS.test(t.s) && !/^(?:방|객실|룸)[은는을를]?$/.test(t.s)), amount = t => t?.k === 'mark' && q.rows[q.at(t)] === r || t?.k === 'num' && t.n === r.amount && r.unit.some(u => flat(t.s).toLowerCase().endsWith(u));
  return !r || list.some((t, i) => t.k === 'num' && t.n === r.count && (amount(list[i - 1]) || amount(list[i + 1]) || list[i - 1]?.k === 'qty')) ? null : list.find(t => t.k === 'num' && t.n === r.count) || all[0];
}

/* 「엄마 한 명 딸 한 명이요」, 「소형견 한 마리 중형견 한 마리요」처럼 나누어 세신 수는 더한 것이 견적의 수여야 한다. 모두 몇인지도 적으셨으면(「두 명이요. 엄마 한 명 딸 한 명」) 그 수를 본다 */
const KIN = /^(?:성인|어른|아이|아기|유아|어린이|초등|중학|고등|학생|남자|여자|남성|여성)/;
function apiece(q, said) {
  const total = q.counts.reduce((a, b) => a + b, 0);
  for (const { list } of said) {
    const pets = list.filter(t => t.k === 'num' && /마리$/.test(t.s) && !t.q), who = new Map();
    if (pets.length > 1 && !pets.some(t => t.n === total)) return pets[1];
    for (const [i, t] of list.entries()) {
      const prev = list[i - 1];
      if (q.people && (t.k === 'heads' || t.k === 'num') && t.n > 0 && !t.q && prev?.line === t.line && (prev.k === 'who' || US.test(prev.s) || KIN.test(prev.s))) who.set(flat(prev.s), t);
    }
    const n = [...who.values()].reduce((a, t) => a + t.n, 0);
    if (who.size > 1 && n !== q.people && !list.some(t => t.k === 'heads' && t.n === q.people && ![...who.values()].includes(t))) return [...who.values()][1];
  }
  return null;
}

/* 의심스러운 말을 하나 찾아 { why, word, say }로 돌려준다. word는 그 말이고 say는 그 말이 든 문장이다. 없으면 null이다 */
function doubt(ctx, menu, texts, quote) {
  const q = viewOf(menu, quote), said = texts.map(text => lex(ctx, menu, text, q.parts, q.extras)), all = said.flatMap(x => x.list);
  const tell = (why, t) => ({ why, word: t?.s || '', say: t ? said.find(x => x.list.includes(t)).line(t.line) : '' });
  // 빼거나 미루거나 따로 챙기신다고 하신 것과 그 자리
  for (const [i, t] of all.entries()) t.i = i;
  q.cuts = said.flatMap(({ list }) => list.filter(t => ['no', 'later', 'self'].includes(t.k)).map(t => ({ i: t.i, rows: holder(list, t)?.rows || [] }))).filter(x => x.rows.some(row => row.add));
  // 같은 것을 처음 부르신 자리인지(fresh). 견적에 없는 것은 언제나 처음이 아니다
  const first = new Set(), seen = { gone: new Set(), wanted: new Set(), goods: [], single: new Set(), ended: false, missed: null };
  for (const t of all) if (['mark', 'part', 'fee'].includes(t.k)) { const key = t.k === 'fee' ? flat(t.s) : q.at(t); t.fresh = key !== -1 && !first.has(key); first.add(key); }
  for (const { list: tokens } of said) for (const list of grouped(tokens, t => t.line).values()) {
    const pieces = byPiece(list);
    for (const [i, t] of list.entries()) {
      const why = eitherAt(t, list[i + 1]) ? 'or' : RULES[t.k]?.(t, { list, mine: pieces.get(t.piece), q, seen });
      if (why) return tell(why, t);
      // 상품을 부르신 뒤에 말을 맺으셨는지. 그 뒤에 부르시는 상품은 이어 적으신 목록이 아니다
      if (seen.goods.length && /(?:[요죠네]|니다)$/.test(whole(t))) seen.ended = true;
    }
  }
  if (seen.missed) return tell('count', seen.missed);
  const split = apiece(q, said);
  if (split) return tell(/마리$/.test(split.s) ? 'count' : 'who', split);
  if ([...seen.gone].some(i => !seen.wanted.has(i))) return tell('past');
  // 「리프팅 받고 앰플도 넣고 싶어요」, 「토퍼 추가요」처럼 덧붙이신 것만 견적에 있으면 본디 찾으시는 것을 읽지 못한 것이다. 다른 물건 이야기 없이 「쿠키도 10개 주문할게요」라고 하신 것은 그 주문이다
  const calls = q.rows.length === 1 ? all.filter(t => ['mark', 'part'].includes(t.k) && q.at(t) === 0) : [], next = (t, n) => all[t.i + n]?.s || '';
  if (calls.length && calls.every(t => /^도/.test(t.josa) && !t.q || /^추가(?! ?(?:금|비|요금))/.test(next(t, 1)) && !/^(?:주문|구매|예약|금액|비용|요금)/.test(next(t, 2)) || /[+＋]$/.test(next(t, -1))) && (calls.some(t => /[+＋]$/.test(next(t, -1))) || all.some(t => noun(t) && !passing(t.s, { after: 'noun', here: true })) || !/주문|예약|구매|구입|신청/.test(texts.join(' ')))) return tell('more', calls[0]);
  const odd = baseless(q, all) || loose(q, all);
  return odd ? tell('base', odd) : null;
}

module.exports = { lex, doubt };
