'use strict';

/* 복사해 두신 글이 손님께 새로 받은 문의인지 가린다(2026-12-24). 이 PC 안에서만 보고 바깥에 묻지 않는다. 순수 함수뿐이다.
   먼저 재어 보지 않아도 아는 글(알림 문자, 코드, 값만 늘어놓은 글, 여럿이 나눈 대화)을 거르고, 남은 글은 점수로 잰다.
   점수의 재료는 둘이다: 글의 토막(글자 한 개에서 네 개)과, 손으로 짠 표시(MARKS). 무게는 지어낸 글 묶음에서 배운다(solio-copy-model.json, tools/solio-copy-learn.cjs).
   낱말마다 점수를 손으로 매기지 않는다. 업종과 말투가 너무 많아, 그렇게 지은 규칙은 처음 보는 문의의 셋 중 하나를 놓쳤다.
   놓치는 말이 나오면 여기를 고치지 말고 글 묶음(tests/fixtures/solio-copy-texts.json)에 비슷한 글을 지어 더하고 다시 배우게 한다.
   누구의 말인지, 새 문의인지 분명하지 않으면 고르지 않고 버린다. 버려도 사장님이 직접 붙여 넣으실 수 있다 */
const WHOLE = 2000, LONG = 1500, LINES = 40, OWN = 0.8, OWN_MAX = 2, MARK = 0.5;
const str = v => (typeof v === 'string' ? v : '');
/* 전각 글자와 기호는 보통 글자로 맞추되 「ㄱㄴ」, 「ㅎㅎ」의 낱자는 그대로 둔다. 함께 바꾸면 낱자를 찾는 규칙이 하나도 맞지 않는다 */
const plain = t => str(t).replace(/[^\u3131-\u318e]+/g, s => s.normalize('NFKC'));
const flat = t => plain(t).replace(/\s+/g, ' ').trim();

/* ── 누가 한 말인지 ── 카카오톡에서 여러 말풍선을 복사하면 말마다 이름과 시각이 붙는다: 「[이름] [오후 3:02] 말」, 「2026년 12월 24일 오후 3:02, 이름 : 말」 */
const BUBBLE = /^[ \t]*(?:\[([^\]\n]{1,40})\][ \t]*\[(?:오전|오후)\s*\d{1,2}:\d{2}\]|20\d\d(?:년|\.)\s*\d{1,2}(?:월|\.)\s*\d{1,2}(?:일|\.)?\s*(?:오전|오후)\s*\d{1,2}:\d{2},[ \t]*([^:\n]{1,40}?)[ \t]*:)/;
const DAY_LINE = /^[ \t]*-*[ \t]*20\d\d년\s*\d{1,2}월\s*\d{1,2}일\s*[일월화수목금토]요일[ \t]*-*[ \t]*$/;
/* 이름만으로 손님이 아닌 줄 아는 사람. 둘 가운데 한 사람이라도 그러면 가게와 손님이 나눈 말이 아니다(세무사께 여쭌 말, 담임 선생님께 드린 말) */
const KIN = /엄마|아빠|여보|자기|남편|아내|와이프|언니|오빠|누나|이모|삼촌|할머니|할아버지|과장|팀장|부장|차장|실장|본부장|매니저|세무|거래처|건물주|관리(?:실|소|사무|인)|자재|택배|알바|본사|은행|동창|담임|알림장/;

/* ── 재어 보지 않아도 아는 글 ── */
const ALERTS = /\(광고\)|무료\s*(?:수신\s*)?거부|수신거부|Web발신|인증\s*번호|승인\s*번호|운송장|송장\s*번호|잔액\s*[\d,]+\s*원|일시불/;
/* 비밀값이 적힌 글은 문의처럼 보여도 넣지 않는다: 비밀번호 뒤의 글자, 주민등록번호, 카드번호. 「와이파이 비밀번호 알려 주세요」는 문의다 */
const SECRET = /(?:비밀\s*번호|비번|패스워드|암호|pass(?:word|wd)|(?<![a-z])(?:pw|otp|pin))[^\n]{0,12}?[a-z0-9!@#$%^&*._-]{4}|(?<!\d)\d{6}\s*-\s*[1-8]\d{6}(?!\d)|(?<!\d)\d{4}([\s-])\d{4}\1\d{4}\1\d{4}(?!\d)/i;
/* 가게가 손님께 하는 말. 앱이 지은 답장과 견적, 사장님이 대화창에서 다시 복사하신 우리 쪽 말이 여기서 걸린다 */
const OURS = /문의\s*(?:해\s*)?(?:주셔서|주신\s*것|감사)|문의하신(?!\s*(?:분|사람|손님|고객))|수신\s*동의해\s*주신|(?:확인(?:해|하고)?|안내해?|회신|준비해)\s*드리겠|synk\.im\/shift\/solio\//;
/* 둘이 나눈 말에서 가게 쪽을 알아보는 말. 손님께 고르시게 하거나 되묻는 말이다. 파는말(MARKS)과 함께 본다 */
const BACK = /(?:찾으세|찾으시|필요하세|필요하시|원하세|원하시|생각하세|생각하시|드릴까|오실|오시|보내\s*드|준비해\s*드|안내해?\s*드)[가-힣]*/;
/* 가게가 이미 받아 준 말. 그 앞에 오간 말은 새로 받은 문의가 아니다 */
const DONE = /입금\s*(?:확인|되었|됐|받)|확정|접수\s*(?:되|됐|했|해\s*드)|발송|잡아\s*(?:두|놓|뒀|드렸)|예약\s*(?:되었|되셨|됐|완료|해\s*드렸)|주문\s*(?:되었|됐|완료)/;
const CODE = /[{};]\s*(?:\n|$)|=>|<\/?[a-z][^>]*>|^\s*(?:import|const|def|class|SELECT)\s/m;
/* 값을 둘 넘게 늘어놓고 묻지 않는 글은 값을 알려 주는 글이다 */
const lists = t => (t.match(/\d,\d{3}(?!\d)|\d\s*만\s*원/g) || []).length > 1 && !/[?？]|까[요용여]|나[요용여]/.test(t);

/* ── 표시 ── 글에 이런 말이 있는지만 본다. 있는 것이 문의 쪽인지 아닌지는 배운 무게가 정한다 */
const MARKS = Object.freeze({
  값: /얼마|가격|값[이은도을]|비용|단가|견적(?!서\s*(?:보내|드))|요금|추가금|출장비|예산|어느\s*정도|[가-힣](?:비|료)(?:는|가|용|[요용]|\s|\?|$)|\d\s*만\s*원?\s*(?:대|선|정도|안|이하|미만)/,
  맡김: /주문|예약|구매|구입|픽업|찾으러|찾아갈|수령|배송|배달|포장|맞[추출춤]|제작|의뢰|맡[기길겨]|대여|대관|렌탈|출장|수선|수리|고[치쳐칠]|교체|설치|작업|시안|방문|견학|체험|신청|발행|재고|빌리|구합니다|구해요/,
  문의: /문의\s*(?:드|요|합|좀|할|남|$)|여쭤|여쭙|여쭈|궁금|상담|알아보|알고\s*싶|알려\s*주(?:세|시|실|심|셨)|소개\s*(?:받|로)/,
  부탁: /부탁|주세[요용여]|주십|주실|주시|[가-힣]고\s*싶|원해요|원합니다|필요(?:해|합|한데)|요청/,
  되나: /가능|[되돼]\s*(?:나|까|는지|[요용여]\s*[?？])|될까|될지|되는지|ㄱㄴ|하시[나는]|하신지|해\s*주[시실심]|주실\s*수|주시[나는]|받[으아]\s*(?:시|주)|있나[요용여]|있을까|있는지|있어[요용여]\s*[?？]|있으[신실세]|하나[요용여]|할\s*수\s*있|받을\s*수|비[는시었]|남[았은]/,
  물음: /(?:까|나|가|지|죠|세|셔|어|아|해|돼|여)[요용여유]\s*[~.!ㅠㅜㅎㅋ]*\s*[?？]|까[요용여유]|나[요용여]|[은는인한런]가[요용여]|니까(?![가-힣])|(?:는|은|신|한|인|던|만|될|할|올|갈)지[요용]?(?![가-힣])/,
  물음표: /[?？]/,
  때: /오늘|당일|내일|낼\s|모레|주말|평일|[월화수목금토일](?:요일|욜)|(?:이번|다음|담)\s*주|\d\s*월|\d\s*일|크리스마스|명절|설날|추석|연말|\d\s*시/,
  수: /\d\s*(?:명|인|분|개|장|벌|대|병|판|되|부|권|마리|평|시간|kg|키로|박스|곡|편|줄|상자|매|단|호)(?!월|보험|째|년)|(?:한|두|세|네|다섯|여섯|열|스무)\s*(?:개|장|벌|대|명|분|병|마리|되|판|짝|세트|박스|상자|송이|가지)/,
  부름: /안녕하|저기요|실례|처음|(?:사장|대표|선생|원장|작가|기사|강사)님|쌤|샘\s/,
  파는말: /가능(?:하세요|하십니다|합니다|해요|하시고요)(?!\s*[?？])|드릴까요|드릴게요|(?<!(?:문의|연락|의뢰|부탁|상담|주문|질문|신청|요청)\s?)드(?:려요(?!\s*[?？])|립니다)|해\s*드리|드리겠|오실까요|하실까요|오시나요|[오하]시겠어요|원하시는|말씀해\s*주|말씀\s*주시|안내\s*드|받고\s*있어요|나왔어요|들어왔어요|챙겨\s*주세요|보내\s*주(?:세요|시면)/,
  맺음: /기준으로|잡아\s*두|감사(?:합니다|했|해요)|마감\s*되|마감입니다|확정|쉽니다|휴무|들러\s*주|정상\s*영업|양해|공지|안내(?!\s*(?:부탁|해\s*주|받))/,
  일터: /회의(?!\s*(?:때|용|에서?\s*(?:쓸|먹))|실\s*대관)|미팅|보고서|이력서|결재|컨펌|발주|출고|입고|거래\s*명세|인건비|4대\s*보험|정산|근무|출근|퇴근|휴가|연차|신고|관리비|고지서|월세|세금\s*계산서|납품|알바|대타|(?:대리|과장|차장|부장|팀장|실장|본부장|교수)님/,
  권유: /협찬|체험단|상위|제휴|제안|무료로|팔로워|대출|한도|보험|광고|홍보|입점|투자|컨설팅/,
  집안: /엄마|아빠|여보|자기야|오빠|언니|누나|형\s|형님|딸|아들|이모|삼촌|할머니|애들|동창/,
  반말: /(?:어때|할래|갈래|올래|줄래|하자|먹자|보자|가자|했어|됐어|알지|맞지|거야|뭐해|있어|없어|가능해|갈게|할게|줘|해|냐|니|다|ㄱㄱ?)\s*[?!ㅋㅎㅠㅜ~.]*\s*(?:$|\n)/,
  시키기: /(?:해|줄여|바꿔|만들어|써|찾아|정리해|뽑아|고쳐|요약해|번역해)\s*(?:줘|줄래|봐)/,
  말끝없음: /^(?![\s\S]*(?:[?？]|요|니다|까|죠|용|여))/,
  돈: /\d,\d{3}|\d\s*(?:만|천)\s*원|\d원/,
});

/* 보낸 사람과 시각을 걷은 말 */
const words = t => plain(str(t).split('\n').map(line => line.replace(BUBBLE, '')).join('\n'));
/* 숫자와 주소, 되풀이한 글자는 모양만 남긴다 */
const shape = t => ` ${t.toLowerCase().replace(/https?:\/\/\S+|www\.\S+/g, ' @ ').replace(/\d+/g, n => (n.length > 1 ? '00' : '0')).replace(/([^0])\1{2,}/g, '$1$1').replace(/\s+/g, ' ').trim()} `;
function readText(text) {
  const t = words(text), chars = [...shape(t)], pieces = new Set();
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= chars.length; i++) pieces.add(chars.slice(i, i + n).join(''));
  pieces.delete(' ');
  return { pieces: [...pieces], marks: Object.keys(MARKS).filter(k => MARKS[k].test(t)) };
}
/* model = { cut, bias, marks: { 표시: 무게 }, w: { 토막: 무게 } }. 무게는 100을 곱한 정수다. 점수가 cut보다 크면 받은 문의다 */
function createCopyReader(model) {
  function score(text) {
    const { pieces, marks } = readText(text);
    let sum = 0, n = 0, more = 0;
    for (const p of pieces) { const w = model.w[p]; if (w !== undefined) { sum += w; n++; } }
    for (const k of marks) more += model.marks[k] || 0;
    return (n ? sum / Math.sqrt(n) : 0) / 100 + more * MARK / 100 + model.bias;
  }
  /* 우리 가게의 상품을 말했어도 모자랄 글인지(may), 상품 이름 없이도 문의로 볼 글인지(is) */
  const may = n => n + OWN * OWN_MAX > model.cut, is = n => n > model.cut;
  /* 둘 가운데 손님. 한쪽만 문의처럼 말했으면 그 사람이다. 둘 다 그렇거나 둘 다 모자라면 가게 쪽이 누구인지 말에서 드러날 때만 고른다(「두 개 맞나요?」, 「한 개요. 배송비는요?」) */
  function guestOf(people) {
    const seen = people.map(p => ({ ...p, n: score(p.raw) })), sure = seen.filter(p => is(p.n)), likely = seen.filter(p => may(p.n)), from = sure.length ? sure : likely;
    if (from.length < 2) return from[0] || null;
    const shop = from.filter(p => { const t = words(p.raw); return OURS.test(t) || MARKS.파는말.test(t) || BACK.test(t); });
    return shop.length === 1 ? from.find(p => p !== shop[0]) : null;
  }
  /* 복사한 글에서 받은 문의일 수 있는 손님의 말만 돌려준다. 아니면 빈 글이다. 둘이 나눈 말이면 손님 쪽만 남기고, 셋이 넘게 나눈 말이면 넣지 않는다.
     가게가 이미 받아 준 말(DONE)이 있으면 그 뒤에 하신 말만 본다 */
  function guestAsk(text) {
    // 표나 문서를 통째로 복사하신 것은 나누어 보지 않는다
    if (str(text).length > WHOLE) return '';
    const lines = str(text).split(/\r?\n/), after = [], turns = [];
    // 줄마다 그 뒤에 처음 나오는 빈 줄 아닌 줄
    for (let i = lines.length - 1, next = ''; i >= 0; i--) { after[i] = next; if (lines[i].trim()) next = lines[i]; }
    lines.forEach((line, i) => {
      const m = BUBBLE.exec(line);
      if (m) return turns.push({ name: (m[1] || m[2]).trim(), own: [line] });
      // 날이 바뀐 자리의 날짜 줄은 누구의 말도 아니다
      if (DAY_LINE.test(line) && (!after[i] || BUBBLE.test(after[i]))) return;
      if (!turns.length) turns.push({ name: '', own: [] });
      turns.at(-1).own.push(line);
    });
    // 이름이 붙기 전의 줄은 바로 뒤 사람의 말이 잘린 것이다
    if (turns.length > 1 && !turns[0].name) turns[0].name = turns[1].name;
    const names = [...new Set(turns.map(x => x.name))], said = (name, from) => turns.slice(from).filter(x => x.name === name).map(x => x.own.join('\n')).join('\n');
    if (names.length > 2 || names.some(name => KIN.test(name))) return '';
    let guest = guestOf(names.map(name => ({ name, raw: said(name, 0) })));
    const done = guest && names.length > 1 ? turns.findLastIndex(x => x.name !== guest.name && DONE.test(words(x.own.join('\n')))) : -1;
    if (done >= 0) { const raw = said(guest.name, done), n = score(raw); guest = may(n) ? { raw, n } : null; }
    if (!guest) return '';
    // 말풍선의 이름과 시각을 걷은 말만 본다
    const t = words(guest.raw);
    if (!/[가-힣ㄱ-ㅎ]{2}/.test(t) || t.length > LONG || t.split('\n').length > LINES || ALERTS.test(t) || SECRET.test(t) || OURS.test(t) || CODE.test(t) || lists(t)) return '';
    return guest.raw;
  }
  /* note는 본체가 읽은 답(solio-studio-orders.cjs의 parse), menu는 이 가게가 파는 것의 이름들이다. 우리 가게의 상품을 말했으면 그만큼 더 문의에 가깝다 */
  function looksAsk(text, note, menu = []) {
    if (!note || note.stop) return false;
    const t = flat(text), own = new Set(menu.flatMap(x => flat(x).split(/[\s,/()]+/)).filter(x => /^[가-힣A-Za-z]{2,12}$/.test(x) && t.includes(x))).size;
    return is(score(text) + OWN * Math.min(OWN_MAX, note.fields?.item ? OWN_MAX : own));
  }
  return { score, guestAsk, looksAsk };
}

/* 글에 그 표시(때, 수 들)가 있는지. 메일로 온 글이 가게에 부탁하는 글인지 볼 때도 같은 표시를 쓴다(estimate-outbox.cjs) */
const says = (text, mark) => MARKS[mark].test(words(text));

module.exports = { ...createCopyReader(require('./solio-copy-model.json')), createCopyReader, readText, says, MARK };
