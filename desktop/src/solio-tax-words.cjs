'use strict';
// 솔리오 장부의 낱말: 가맹점과 카드사, 은행이 줄여 적는 말로 그 줄이 무엇인지 가르고, 두 이름이 같은 곳인지 견준다. 셈은 하지 않는다.
// 이름 하나로 매출이 사라지지 않게, 들어온 돈 쪽은 늘 더 좁게 본다.

const CAR = /주유|충전소|오일뱅크|에쓰오일|s-?oil|sk에너지|칼텍스|주차|파킹|세차|정비|모터스|타이어|카센터|카오디오|블루핸즈|오토큐/i;
const ROAD = /하이패스|도로공사|톨게이트|(?<!평)택시|카카오\s*t(?![a-z])|카카오모빌리티|코레일|한국철도|srt|고속버스|시외버스|버스공제|지하철|교통공사|티머니|항공|에어부산|제주에어/i;
const FOOD = /식당|이자카야|김밥|치킨|피자|커피|카페|스타벅스|투썸|이디야|메가엠지씨|메가mgc|컴포즈|빽다방|배달의민족|우아한\s*형제|배민|요기요|쿠팡이츠|맥도날드|버거|롯데리아|베이커리|파리바게|뚜레쥬르|고기|갈비|국밥|분식|초밥|횟집|주점|호프|포차|반점|짬뽕|족발|보쌈|곱창|냉면|돈[가까]스|칼국수|떡볶이|한식|일식|중식/i;
const MALL = [['쿠팡', /쿠팡|쿠페이/], ['네이버페이', /네이버\s*(?:페이|파이낸셜)|스마트스토어/], ['11번가', /11번가|십일번가/], ['G마켓', /g\s*마켓|지마켓|옥션/i], ['이마트', /(?<!하)이마트(?!24)|트레이더스|ssg/i], ['홈플러스', /홈플러스/], ['롯데마트', /롯데마트|롯데쇼핑|롯데온/], ['코스트코', /코스트코/], ['다이소', /다이소/], ['이케아', /이케아|ikea/i], ['무신사', /무신사/], ['올리브영', /올리브영/], ['알리익스프레스', /알리\s*익스프레스|aliexpress/i], ['테무', /테무|temu/i], ['당근', /당근/], ['오늘의집', /오늘의\s*집|버킷플레이스/], ['하이마트', /하이마트/], ['편의점', /gs25|지에스25|\bcu\b|씨유|세븐일레븐|이마트24|미니스톱/i]];
const PLACES = [
  ['광고', /광고|네이버\s*검색|구글\s*애즈|google\s*\*?\s*ads|facebk|메타\s*플랫폼|카카오\s*모먼트/i],
  ['통신', /^\s*kt(?![a-z&])|케이티|skt|sk\s*텔레콤|sk\s*브로드밴드|lg\s*u|유플러스|통신|인터넷|알뜰폰/i],
  ['배송', /택배|우체국|우편|대한통운|한진|로젠|퀵(?![가-힣])|퀵(?:서비스|배송|배달)/i],
  ['보험', /보험|화재|손해|생명|국민연금|연금공단/],
  ['전기와 수도', /한국전력|한전|전력공사|도시가스|(?<!돈|까)가스|수도(?!권)/],
  ['월세', /월세|임대료|임차료|관리비|빌딩|부동산|상가/],
  ['수수료', /수수료|세무|회계법인|법무|노무/],
  ['소프트웨어', /adobe|어도비|google|구글|microsoft|마이크로소프트|openai|anthropic|notion|figma|canva|캔바|호스팅|가비아|카페24|소프트/i],
];
const UNTAXED = /수도(?!권)|아리수|우체국|우편/;
/* 카드사와 결제 대행. 은행은 「신한카드」「BC0123456」「토스페이먼츠」처럼 줄여 적는다 */
const CARD_CO = /카드(?![가-힣])|카드(?:매출|대금|입금|정산|결제|승인|사(?![가-힣]))|(?<![가-힣])비씨(?:매출|대금|입금|정산|결제|승인)*(?![가-힣])|^bc(?![a-z가-힣])|(?<![a-z])(?:nhn)?kcp(?![a-z])|케이씨피|한국사이버결제|토스페이|토스플레이스|네이버\s*(?:페이|파이낸셜)|카카오페이|제로페이|페이코|kicc|이니시스|나이스페이|나이스정보|스마트로|ksnet|케이에스넷|다날/i;
const CARD_NO = /^(?:bc|비씨|신한|국민|kb|삼성|현대|롯데|하나|nh|농협|우리|씨티)\s*\d{5,}/i;
/* 「케이택스세무회계」는 세무서가 아니라 거래처다 */
const OFFICE = /(?:^|[^가-힣])국세|인터넷국세|국세(?:청|환급|납부)|세무서(?![가-힣])|홈택스|지방세|(?:^|[^가-힣]|시)(?:위택스|이택스)/;
const TAXES = /부가세|부가가치세|종소세|종합소득세|원천세|주민세|재산세|등록면허세/g, TAX_REST = /예정|부과|고지|확정|신고|납부|분납|환급금?|세금|이체|인터넷|모바일|뱅킹|자동|전자|사업자|[\s\d년월일분기차제()[\]\-_.,/]/g;
const told = b => b.name + ' ' + (b.memo || '');
/* 세금을 내거나 돌려받은 줄인가. 세무서나 지방세라고 적혔거나 세금 이름만 적힌 것이다. 물건값에 붙은 「부가세포함」과 「알파상사 부가세」는 세금이 아니라 거래다.
   들어온 돈은 손님이 세액만 따로 보내며 「부가세」라고 적거나 관공서가 물건값을 보내기도 해서, 돌려받았다는 말까지 있어야 한다 */
const taxLine = b => { const w = told(b); if (OFFICE.test(w)) return b.dir === 'out' || /환급|반환/.test(w); const rest = w.replace(TAXES, ''); return rest !== w && !rest.replace(TAX_REST, '') && (b.dir === 'out' || /환급/.test(w)); };
/* 카드사가 빼 간 카드값. 「카드단말기관리비」「티머니카드」와 체크카드로 바로 나간 돈은 카드값이 아니다 */
const NOT_BILL = /수수료|단말|티머니|캐시비|교통|기프트|상품권|체크|직불|선불|명함/;
const billLine = b => !NOT_BILL.test(b.name) && !/수수료|단말|체크|직불|선불/.test(b.memo || '') && (/카드/.test(strip(b.name)) || CARD_NO.test(strip(b.name)));
/* 「일본인쇄」의 본인, 「견적금액」의 적금, 「저축은행」의 저축은 내 돈을 옮긴다는 말이 아니다 */
const OWN_MOVE = /(?<![가-힣])(?:본인|내\s*(?:계좌|통장)|옮김(?![가-힣]))|생활비|저축(?!은행)|(?<![견누선])적금(?!액)|예금(?!주)|청약|증권|투자|비상금|용돈/;
/* 들어온 돈은 묻지 않고 매출에서 빼는 자리라 더 좁게 본다. 「한국투자파트너스」와 「예금보험공사」는 거래처의 이름일 수 있고, 「본인부담금」은 손님이 내신 돈이고, 「보통예금」은 계좌의 종류라 여쭙는다. 「판매실적금」과 「김용돈」처럼 다른 말의 뒤에 붙은 것도 여쭙는다 */
const MINE_IN = /(?<![가-힣])(?:본인(?=$|[^가-힣]|계좌|통장|이체|입금|출금|송금|명의|자금)|내\s*(?:계좌|통장)|옮김(?![가-힣]))|(?<![가-힣])(?:정기|자유|적립식?|청년|주택|청약|종합)*(?:생활비|저축|적금|(?<=정기)예금|예금(?=\s*(?:중도해지|해지|만기|이자))|청약|비상금|용돈)(?:\s*(?:중도해지금?|해지금?|만기금?|이자|입금|이체|인출|출금|통장|계좌))*(?![가-힣])/;
/* 「현대출판사」의 대출은 빌린 돈이 아니다 */
const LOAN = /대출(?!판|력)|원금상환|마이너스통장/;
/* 「이자영」이나 「이자카야」는 이자가 아니다 */
const INTEREST = /이자(?![가-힣])|이자(?:입금|지급|세후|소득|수입|납입|출금)|결산(?![가-힣])/;
const MAN = /^[가-힣][가-힣*○]{1,3}$/;
/* 「결제선생」과 「체크인」은 이름이라, 「결제」와 「체크」는 띄어 적었을 때만 은행이 붙인 말로 본다 */
const strip = name => String(name || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)/g, ' ').trim().replace(/^(?:(?:이체|타행이체|인터넷이체|모바일|폰뱅킹|오픈뱅킹|체크카드)\s*|(?:체크|결제)(?:\s+|$))/, '').replace(/\s+/g, ' ').trim();
const mallOf = name => MALL.find(([, re]) => re.test(name))?.[0] || '';
/* 이름 그대로의 열쇠. 「편의점」처럼 여러 곳을 한 이름으로 묶지 않는다 */
const bareOf = name => strip(name).replace(/[\s\d\-_.,()]+$/g, '').replace(/\s/g, '').toLowerCase();
const KEYS = new Map(), keyOf = name => mallOf(name) || bareOf(name) || String(name || '').toLowerCase();
const placeKey = name => { let k = KEYS.get(name); if (k === undefined) { k = keyOf(name); if (KEYS.size > 20000) KEYS.clear(); KEYS.set(name, k); } return k; };
/* 카드사 묶음. 비씨망을 함께 쓰는 은행 카드는 비씨로 들어오기도 해 한 묶음으로 본다. 카드번호나 「신용」「체크」 같은 말은 카드사가 아니다 */
const BANKS = [['비씨', /^비씨|^bc(?![a-z])/], ['우리', /우리/], ['하나', /하나|외환/], ['농협', /농협|^nh(?!n)/], ['기업', /기업|^ibk/], ...['수협', '광주', '전북', '제주', '신협', '우체국', '케이뱅크', '대구', '부산', '경남', '씨티', '제일'].map(v => [v, new RegExp(v)])];
const COS = [['신한', /신한/], ['삼성', /삼성/], ['현대', /현대/], ['롯데', /롯데/], ['국민', /국민|^kb|케이비/], ['비씨', new RegExp(BANKS.map(x => x[1].source).join('|'))]], CO_NAMES = new Set(COS.map(x => x[0]));
/* 저마다 따로 파는 곳의 결제 수단. 여기서 들어온 돈은 단말기로 긁은 카드 매출이 아니다 */
const STORES = [['네이버페이', /네이버/], ['카카오페이', /카카오(?:페이|머니)/], ['토스페이', /^토스$|토스(?:페이(?!먼츠)|머니)/], ['페이코', /페이코/], ['제로페이', /제로페이/]], STORE_NAMES = new Set(STORES.map(x => x[0]));
const storeOf = v => { const s = String(v || '').replace(/\s/g, ''); return STORES.find(([, re]) => re.test(s))?.[0] || ''; };
/* 카드사 대신 넣어 주는 곳. 이름만 보고는 어느 카드의 매출인지 모른다. 「정산대금」만 적힌 것도 마찬가지지만, 「삼성카드정산대금」은 삼성이다 */
/* 주문을 대신 받아 주는 곳. 여기서 들어온 돈은 단말기로 긁은 카드 매출이 아니라, 판매대행 자료에 적힌 매출이다. 물건을 산 곳이 돌려준 돈일 수도 있어, 맞는 매출이 없으면 여쭙는다 */
const MARKETS = [['배달의민족', /우아한형제들|배달의민족|배민/], ['쿠팡', /쿠팡(?!파트너스)/], ['요기요', /위대한상상|요기요/], ['11번가', /11번가|십일번가/], ['G마켓', /^g마켓|지마켓|^옥션/], ['무신사', /무신사/], ['오늘의집', /오늘의집|버킷플레이스/], ['에이블리', /에이블리/], ['지그재그', /지그재그|카카오스타일/], ['야놀자', /야놀자/], ['여기어때', /여기어때/], ['아이디어스', /아이디어스|^백패커$/], ['크몽', /크몽/], ['숨고', /^숨고|브레이브모바일/]];
const marketOf = v => { const s = strip(v).toLowerCase().replace(/\s/g, ''); return MARKETS.find(([, re]) => re.test(s))?.[0] || ''; };
for (const [name] of MARKETS) STORE_NAMES.add(name);
/* 「토스카드」「쿠팡와우카드」「네이버페이 머니카드」는 간편결제나 오픈마켓이 아니라 다른 카드사가 내준 카드의 이름이다. 「카카오페이 신용카드」와 「쿠팡이츠 카드」는 그곳에서 카드로 냈다는 뜻일 수 있어 넣지 않는다 */
const OWN_CARD = /^(?:체크|신용|체크신용)?(?:토스|카카오페이|네이버페이|페이코|쿠팡|배민)(?!페이|이츠|.*신용)[가-힣a-z]*카드$/i, cardName = v => strip(v).replace(/\([^)]*\)|\[[^\]]*\]|[\s\d*-]/g, '');
const VAN = /토스페이먼츠|토스플레이스|kicc|kcp|케이씨피|한국사이버결제|이니시스|나이스|스마트로|ksnet|케이에스넷|다날/, PAID = /정산대금|결제대행/;
const CO = new Map(), coOf = v => { const k = String(v || ''); let c = CO.get(k); if (c === undefined) { c = company(k); if (CO.size > 5000) CO.clear(); CO.set(k, c); } return c; };
// 은행이 앞에 붙인 「타행이체」 같은 말은 이름이 아니다
const coWord = v => strip(v).toLowerCase().replace(/카드|[\s\d*\-()[\]]/g, '').replace(/^(?:신용|체크|직불|선불|기명|무기명|법인|개인|일반|전체|합계|국내|해외|기타|대금|매출|입금)+/, '');
const company = v => {
  const s = coWord(v);
  return !s ? '' : VAN.test(s) ? storeOf(s) : COS.find(([, re]) => re.test(s))?.[0] || (OWN_CARD.test(cardName(v)) ? s + '카드' : storeOf(s) || marketOf(s) || marketOf(v)) || (PAID.test(s) ? '' : s);
};
/* 카드사 칸이 없는 파일의 제목이나 이름에 하나만 적힌 카드사. 카드사 누리집에서 받은 매출은 카드사를 제목에만 적는다. 「우리 카드 매출」은 카드사의 이름이 아니다 */
const coTold = v => { const all = new Set([...String(v || '').matchAll(/(우리(?=카드)|신한|삼성|현대|롯데|하나|국민|kb|비씨|bc|농협|nh|기업|ibk|씨티)\s*(?:은행\s*)?카드/gi)].map(m => m[1].toUpperCase())), one = new Set([...all].map(v => ({KB: '국민', BC: '비씨', NH: '농협', IBK: '기업'}[v] || v))); return one.size === 1 ? [...one][0] + '카드' : ''; };
const sureCo = v => { const c = coOf(v); return CO_NAMES.has(c) || STORE_NAMES.has(c) ? c : ''; };
/* 매출이 어느 카드사의 것인가. 우리카드와 하나카드는 같은 비씨망으로 들어와도 서로 다른 매출이다. 비씨라고만 적힌 것은 그 망의 어느 카드인지 모른다 */
const issuerOf = v => { const c = sureCo(v); return c === '비씨' ? BANKS.slice(1).find(([, re]) => re.test(coWord(v)))?.[0] || c : c; };
const apart = (a, b) => !!a && !!b && a !== b && !([a, b].includes('비씨') && [a, b].every(v => BANKS.some(x => x[0] === v)));
/* 줄에 적힌 아는 카드사. 가게가 카드로 산 것(biz)의 카드 이름은 간편결제나 오픈마켓일 수 없다. 카드사 파일에는 카드의 상품 이름이 적히기도 한다 */
const sureOf = r => { const c = sureCo(r.card); return r.kind === 'biz' && STORE_NAMES.has(c) ? '' : c; };
const apKey = v => String(v || '').replace(/^0+(?=\d)/, '');
/* 줄이나 거래에 적힌 근거: 승인번호, 사업자번호, 아는 카드사. 거래는 붙은 줄 모두의 것을 모은다. 세금계산서의 승인번호는 카드 승인번호와 다른 번호라 보지 않는다 */
const factsOf = x => { const ap = new Set(), no = new Set(), co = new Set(); for (const r of x.raws || [x]) { if (r.ap && r.kind !== 'io' && r.kind !== 'ii') ap.add(apKey(r.ap)); if (r.no) no.add(r.no); const c = sureOf(r); if (c) co.add(c); } return [ap, no, co]; };
/* 같은 칸에 양쪽 다 적힌 것이 있는데 겹치지 않으면 다른 거래다. 혼자 합치는 자리는 모두 여기부터 지난다. loose: 취소 전표는 새 승인번호를 받기도 해서, 승인번호만 다른 것은 어긋난 것으로 보지 않는다 */
const clash = (a, b, loose = false) => { const y = factsOf(b); return factsOf(a).some((x, i) => !(loose && !i) && x.size && y[i].size && ![...x].some(v => y[i].has(v))); };
/* 번호와 금액이 같아도 서로 다른 거래인가. 어긋남(clash)에 더해, 우리카드와 하나카드처럼 같은 비씨망의 다른 카드도 가른다 */
const issuerIn = x => { const r = x.raws ? x.raws[0] : x; return sureOf(r) ? issuerOf(r.card) : ''; };
const differs = (a, b, loose = false) => clash(a, b, loose) || apart(issuerIn(a), issuerIn(b));
/* 카드사가 얼마나 흐리게 적혔는가: 0 발급사까지, 1 비씨라고만, 2 모름. 한 거래의 줄을 합칠 때는 또렷한 쪽의 카드사를 남긴다. 흐린 것을 남기면 뒤에 온 다른 카드의 거래까지 같은 것으로 본다 */
const vague = r => (!coOf(r.card) ? 2 : issuerOf(r.card) === '비씨' ? 1 : 0);
/* 그 매출이 이 입금으로 들어올 수 있는가. 아는 이름끼리 다르면 아니다. 네이버페이처럼 따로 파는 곳의 입금은 그 이름이 적힌 매출이나 결제대행이 든 자료에만 맞추고, 결제대행만 담은 자료는 카드사 입금에 맞추지 않는다 */
const pays = (b, e) => {
  const c = e.raws.map(r => issuerOf(r.card)).find(Boolean) || '', d = issuerOf(b.name), via = e.raws.find(r => r.via)?.via || '';
  // 네이버페이처럼 따로 넣어 주는 곳의 매출은 그 이름의 입금에만 맞춘다. 단말기 회사나 카드사가 넣은 돈은 다른 매출이다
  const own = [c, via].find(v => STORE_NAMES.has(v));
  if (own) return d === own;
  // 카드사가 적힌 매출은 네이버페이의 입금일 수 없다
  if (STORE_NAMES.has(d)) return !c && (via === '모두' || via === '대행');
  return via && via !== '모두' ? !d : !apart(c, d);
};
/* 이름 앞에 붙는 법인의 종류 */
const FIRM = /^(?:유한책임회사|(?:농업|어업)회사법인|영농조합법인|(?:법무|세무|회계|노무|특허|사단|재단|의료|학교|사회복지)법인|(?:사회적)?협동조합)/;
/* 이름에서 뽑아 견주는 것. 같은 이름을 수천 번 견주기도 해서 한 번 뽑은 것을 쥐고 있는다 */
const PARTS = new Map(), partsOf = name => { let p = PARTS.get(name); if (!p) { p = {mall: mallOf(name), bare: bareOf(name), place: placeKey(name), nums: /[\s\d\-_.,()]+$/.exec(strip(name))?.[0].match(/\d+/g) || []}; if (PARTS.size > 20000) PARTS.clear(); PARTS.set(name, p); } return p; };
/* 이름이 서로 닿는가(「앨범공방」과 「(주)앨범공방 서울」). whole: 들어온 돈처럼 잘못 붙이면 매출이 사라지는 자리에서는 한쪽 이름이 다른 쪽에 통째로 들어 있어야 한다 */
function near(a, b, whole = false) {
  const p1 = partsOf(a), p2 = partsOf(b), [x, y] = [p1, p2].map(v => (whole || v.mall === '편의점' ? v.bare : v.place)), m1 = p1.mall, m2 = p2.mall;
  // 「이마트24」와 「이마트」는 다른 곳이다
  if (m1 && m2 && m1 !== m2) return false;
  // 「스튜디오101」과 「스튜디오202」는 다른 곳이다. 은행이 한쪽에만 붙인 번호는 봐준다
  if (whole) { const m = p1.nums, n = p2.nums; if (m.length && n.length && !m.some(v => n.includes(v))) return false; const [s, l] = x.length < y.length ? [x, y] : [y, x]; return s.length > 1 && (s === l || (s.length > 2 && l.includes(s))); }
  // 「세무법인 가」와 「세무법인 나」는 다른 곳이다
  const [p, q] = [x, y].map(v => v.replace(FIRM, '')), same = (s, t) => s.length > 3 && t.length > 3 && s.slice(0, 3) === t.slice(0, 3);
  return x.length > 1 && y.length > 1 && (x.includes(y) || y.includes(x) || (p.length > 1 && q.length > 1 && (p.includes(q) || q.includes(p) || same(p, q))));
}
/* 거래의 이름. 「편의점」으로 묶어 보여 주는 거래는 파일에 적힌 상호로 견준다 */
const calledOf = e => { const n = e.raws[0]?.name; return n && partsOf(n).mall === '편의점' ? n : e.name; };

const OUT_CATS = Object.freeze(['월세', '재료와 상품', '장비와 소품', '광고', '통신', '배송', '차량', '교통', '외주', '급여', '보험', '수수료', '전기와 수도', '소프트웨어', '식사', '접대', '그 밖에']);
/* 간편장부의 계정과목 이름 */
const ACCOUNT = Object.freeze({'월세': '지급임차료', '재료와 상품': '재료비', '장비와 소품': '소모품비', '광고': '광고선전비', '통신': '통신비', '배송': '운반비', '차량': '차량유지비', '교통': '여비교통비', '외주': '외주비', '급여': '급료', '보험': '보험료', '수수료': '지급수수료', '전기와 수도': '수도광열비', '소프트웨어': '지급수수료', '식사': '복리후생비', '접대': '기업업무추진비', '그 밖에': '기타비용'});
const catOf = (name, item = '') => { const s = name + ' ' + item; return CAR.test(s) ? '차량' : ROAD.test(s) ? '교통' : PLACES.find(([, re]) => re.test(s))?.[0] || (FOOD.test(s) ? '식사' : mallOf(s) ? '장비와 소품' : ''); };


/* ── 통장 줄을 가르는 말 ── */
/* 내 계좌끼리 옮긴 돈이라고 볼 근거: 한쪽에 내 이름이나 저축처럼 내 돈을 옮기는 말이 있고 다른 쪽에 남의 이름이 없다(은행 이름만 적힌 것은 남의 이름이 아니다). 양쪽에 같은 이름이 적힌 것만으로는 그 손님에게 받고 돌려준 돈과 가르지 못한다 */
const DULL = /인터넷|모바일|스마트|텔레|오픈|전자금융|타은행|타행|당행|자행|자동|실시간|즉시|예약|일반|계좌|현금|창구|영업점|내용없음|[폰펌]?뱅킹|이체|입금|출금|송금|대체|지급|건별|atm|(?<![a-z])(?:cd|fb|pc)(?![a-z])/gi;
/* 이름에서 은행이 붙이는 말을 뺀 나머지. quiet: 상대의 이름이 적혀 있지 않은 줄. 「이영희(입금)」에는 이름이 있다. calm: 메모에도 남의 이름이 없는 줄 */
const bare = v => strip(v).replace(DULL, '').replace(/[\s\d\-_.,()/*]+/g, ''), quiet = b => !bare(b.name), calm = b => [b.name, b.memo].every(v => /^(?:[가-힣a-z]*(?:은행|뱅크|금고|증권|신협|우체국))?$/i.test(bare(v)));
/* 사장님의 이름이 따로 적혀 있는가. 「이진영」에는 「이진」이 들어 있지만 다른 분이다. 이름 앞뒤에 은행이 붙인 말은 봐준다 */
const NAMED = new Map(), nameOf = v => {
  const n = strip(v).replace(/\s/g, '');
  if (!NAMED.has(n)) { if (NAMED.size > 50) NAMED.clear(); NAMED.set(n, n.length > 1 ? new RegExp([...n].map(c => c.replace(/[^\p{L}\p{N}]/u, '\\$&')).join('\\s*'), 'gi') : null); }
  return NAMED.get(n);
};
const saysMe = (b, re) => !!re && [b.name, b.memo].some(v => strip(v).replace(re, '\u0001').replace(DULL, ' ').split(/[^\u0001\p{L}\p{N}]+/u).some(w => /^\u0001+$/.test(w)));
const ownMove = (a, b, me) => { const re = nameOf(me.boss), [x, y] = [a, b].map(v => saysMe(v, re) || MINE_IN.test(told(v))); return (x && (y || calm(b))) || (y && calm(a)); };
/* 쓴 돈이 되돌아온 입금. 카드사 이름이 적혀 있어도 카드 매출이 아니다. 「반품배송비」나 「반품비입금」은 손님이 내신 돈이다 */
const isBack = b => b.dir === 'in' && /(?:취소|환불|반품)(?!\s*(?:배송|택배|운임|운송|수수료|위약금|비용|비(?:$|[^가-힣]|입금|이체|송금|결제|지급)))|캐시백|페이백/.test(told(b));
/* 카드사나 결제 대행의 이름인가. 「정산대금」만 적힌 것과 「신한정산대금」은 카드 매출이지만, 「현대백화점정산대금」은 그 거래처가 보낸 돈이다 */
const PAID_BY = /^(?:신한|삼성|현대|롯데|국민|kb|비씨|bc|하나|외환|농협|nh|우리|기업|ibk|수협|광주|전북|제주|씨티)?$/i;
const isCo = name => [name, strip(name)].some(v => CARD_CO.test(v) || CARD_NO.test(v)) || (PAID.test(name) && PAID_BY.test(bare(strip(name).replace(/정산대금|결제대행|수수료/g, ''))));
/* 카드 매출이나 판매대행의 매출이 들어온 돈일 수 있는가 */
const isCard = b => !LOAN.test(b.name) && (isCo(b.name) || !!marketOf(b.name));

module.exports = {CAR, UNTAXED, OWN_MOVE, MINE_IN, LOAN, INTEREST, MAN, OUT_CATS, ACCOUNT, strip, mallOf, placeKey, coOf, coTold, sureCo, issuerOf, issuerIn, vague, apart, differs, sureOf, storeOf, marketOf, isCo, clash, pays, near, calledOf, catOf, told, quiet, ownMove, isBack, isCard, taxLine, billLine, apKey};
