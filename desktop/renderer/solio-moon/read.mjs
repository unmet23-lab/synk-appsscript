/* 저녁에 한 말을 약속, 손님이 한 말, 하루 이야기로 나누는 규칙. AI를 부르지 않고, 화면도 본체도 모른다.
   read(글, {today, names}) -> 조각들. 날짜는 모두 그 PC의 자정(Date)이고 시각은 하루의 분이다.
   차례: 문장 -> 때(날짜와 시각)가 새로 나오는 자리에서 마디로 자른다(clauses) -> 마디마다 약속인지 가른다(read).
   모르는 것은 지어내지 않는다. 시각이 없으면 at이 null이고, 지난 일이나 없다는 말로 들리면 약속으로 잡지 않는다 */
const DOW = '일월화수목금토';
export const next = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dowOf = d => DOW[d.getDay()];
export const day = d => `${d.getMonth() + 1}월 ${d.getDate()}일 ${dowOf(d)}요일`;
export const clock = m => { const h = Math.floor(m / 60), r = m % 60; return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${r ? ` ${r}분` : ''}`; };
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const from = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const minuteOf = d => d.getHours() * 60 + d.getMinutes();
export const atOf = (d, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60).getTime();
export const call = who => (!who || /(?:상점|가게|유치원|어린이집|학교|학원|회사|상사|식당|카페|공방|병원|님)$/.test(who) ? who : `${who} 님`);
/* 받침에 맞춰 토씨를 고른다. 「로」는 ㄹ 받침 뒤에서도 「로」다 */
const tail = c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? n % 28 : 0; };
export const josa = (w, a, b) => { const z = tail(w.at(-1) ?? ''); return w + (z && !(a === '으로' && z === 8) ? a : b); };

/* ── 때: 날짜 ── */
const NUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 }, num = w => (/^\d/.test(w) ? +w : NUM[w.replace(/ /g, '')]);
const NEAR = { 지지난: -2, 지난: -1, 저번: -1, 이번: 0, 다음: 1, 담: 1, 다음다음: 2, 다다음: 2 }, REL = '지지난|지난|저번|이번|다음 ?다음|다다음|다음|담', near = w => NEAR[w.replace(/ /g, '')];
const SPAN = { 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 일주일: 7, 열흘: 10, 보름: 15 }, WORD = { 오늘: 0, 내일: 1, 낼: 1, 내일모레: 2, 낼모레: 2, 모레: 2, 글피: 3, 어제: -1, 그제: -2, 그저께: -2, 엊그제: -2, 엊그저께: -2 };
const DAY = new RegExp([
  `(?:(?<w>${REL}) ?주? ?|(?<nw>\\d{1,2}|한|두|세|네) ?주일? ?(?:뒤|후)(?:에|의)? ?|(?<every>매주|격주|매달) ?)?(?<dow>[월화수목금토일])(?:요일|욜)(?<each>마다)?`,
  `(?<!\\d)(?:(?<mw>${REL}) ?달 ?|(?:(?<yr>올해|내년|내후년|작년|재작년|(?<!\\d)(?:20)?\\d{2}년) ?)?(?<mo>\\d{1,2})월 ?)?(?<dd>\\d{1,2})일(?! ?(?:동안|간|전|뒤|후|째|치|분|차|정도))`,
  '(?<![\\d/])(?<sm>\\d{1,2})/(?<sd>\\d{1,2})(?![\\d/])',
  '(?:(?<nd>\\d{1,3})일|(?<word>이틀|사흘|나흘|닷새|일주일|열흘|보름)|(?<nw2>\\d{1,2}|한|두|세|네) ?주일?) ?(?<way>뒤|후|전)',
  '오늘|내일 ?모레|(?<![가-힣])낼 ?모레|내일|(?<![가-힣])낼(?=은|도|까| (?!수|거|것))|모레|글피|엊그저께|엊그제|그저께|그제(?!야|서)|어제',
].join('|'), 'g');
/* past는 지난 날, sure는 틀림없이 앞날인 말(내일, 다음 주), roll은 이미 지나 다음 달이나 해로 넘겨 읽은 날 */
function days(t, today) {
  const out = [], mon = next(today, -((today.getDay() + 6) % 7));
  for (const m of t.matchAll(DAY)) {
    const g = m.groups; let d, roll = false, sure = false;
    if (g.dow) {
      const week = g.w ? near(g.w) : g.nw ? num(g.nw) : null; d = next(mon, (DOW.indexOf(g.dow) + 6) % 7 + 7 * (week ?? 0)); if (week === null && d <= today) d = next(d, 7); sure = week > 0;
    } else if (g.dd || g.sd) {
      const n = +(g.dd ?? g.sd), mo = g.mo ?? g.sm, y = /^\d/.test(g.yr ?? '') ? 2000 + parseInt(g.yr, 10) % 100 : today.getFullYear() + ({ 내년: 1, 내후년: 2, 작년: -1, 재작년: -2 }[g.yr] ?? 0), at = mo ? mo - 1 : today.getMonth() + (g.mw ? near(g.mw) : 0); d = new Date(y, at, n); if (d.getDate() !== n || (mo && (mo < 1 || mo > 12))) continue;
      /* 「12월 1일」이 이미 지났으면 다음 해지만, 아홉 달 넘게 남으면 지난 날을 말한 것이다 */
      if (d < today && !g.yr && !g.mw) { const z = mo ? new Date(y + 1, at, n) : new Date(y, at + 1, n); if (z.getDate() !== n) continue; if (z - today < 270 * 864e5) { d = z; roll = true; } }
    } else if (g.way) { const n = g.nd ? +g.nd : g.word ? SPAN[g.word] : 7 * num(g.nw2); d = next(today, g.way === '전' ? -n : n); sure = true; }
    else { d = next(today, WORD[m[0].replace(/ /g, '')]); sure = d > today; }
    const it = { d, start: m.index, end: m.index + m[0].length, roll, sure, now: m[0] === '오늘', past: d < today || !!(g.every || g.each) || /(?:지난|저번)\s*$/.test(t.slice(0, m.index)) }, last = out.at(-1);
    if (last && /^[\s(]*$/.test(t.slice(last.end, it.start)) && g.dow && !g.w) { last.end = it.end; continue; }    // 「12월 25일 금요일」은 한 날이다
    out.push(it);
  }
  return out;
}
/* ── 때: 시각. 받아쓰기는 「세 시 반」처럼 말로 적기도 한다. 「3~4시」는 앞의 것이다 ── */
const PART = '오전|아침|새벽|오후|낮|점심|저녁|밤', HOUR = '열 ?한|열 ?두|다섯|여섯|일곱|여덟|아홉|열|한|두|세|네';
const TIME = new RegExp(`(?:(?<p>${PART})(?:에)? ?)?(?:(?<![\\d:/.])(?<n>\\d{1,2})|(?<=^|[^가-힣]|${PART})(?<h>${HOUR}))(?: ?[~\\-–] ?(?:\\d{1,2}|${HOUR}))?(?: ?시(?!간|작|장|절|험|내|골|선|즌|리|적|끄|점)(?: ?(?:(?<half>반)(?!죽|찬|장|드|납|품)|(?<m>\\d{1,2})분))?|:(?<c>\\d{2}))`, 'g');
/* 「오전에」, 「저녁에」처럼 때만 말하면 시각은 모르는 채(loose) 어림만 준다 */
const LOOSE = /(?<![가-힣])(오전|오후|아침|점심|저녁|밤|새벽)(?: ?중)?(?:에는|에|엔|까지|쯤|으로|로|(?= ?말고))(?![가-힣])/g, ABOUT = { 새벽: 360, 아침: 540, 오전: 600, 점심: 720, 오후: 840, 저녁: 1080, 밤: 1200 };
function times(t) {
  /* 가게를 여는 일은 다섯 시부터, 배달과 납품은 일곱 시부터 아침으로 읽는다. 나머지는 아홉 시 전이면 오후다 */
  const early = /일찍|출근|오픈|(?:문|가게) ?(?:열|여)/.test(t) ? 5 : /배달|배송|납품|입고|검진|공사|출장/.test(t) ? 7 : 9, out = [];
  for (const m of t.matchAll(TIME)) {
    const g = m.groups, p = g.p ?? '', min = g.half ? 30 : +(g.m ?? g.c ?? 0), put = m_ => out.push({ m: m_, start: m.index, end: m.index + m[0].length }); let h = num(g.n ?? g.h); if (h > 24 || min > 59) continue;
    if (h === 24 || (h === 12 && /밤|저녁/.test(p))) { put(1439); continue; }    // 「오늘 밤 12시」는 오늘의 끝이다
    if (p === '밤' && h < 5) continue;
    if (h < 12 && (/오후|낮|저녁|밤/.test(p) || (p === '점심' && h < 10) || (!p && h > 0 && h < early && !/^0/.test(g.n ?? '')))) h += 12; else if (h === 12 && /오전|새벽/.test(p)) h = 0;
    put(h * 60 + min);
  }
  for (const m of t.matchAll(LOOSE)) if (!out.some(x => m.index < x.end && x.start < m.index + m[0].length)) out.push({ m: ABOUT[m[1]], loose: true, start: m.index, end: m.index + m[1].length });
  return out.sort((a, b) => a.start - b.start);
}

/* ── 말투 ── */
const JOBS = '미팅|회의|상담|배달|배송|납품|발주|촬영|면접|면담|전화|통화|방문|수업|강의|교육|입금|주문|예약|검진|검사|점검|계약|모임|행사|결혼식|잔치|시험|픽업|마감|공사|수리|출장|약속', NOUN = new RegExp(`${JOBS}|병원|치과|은행`);
/* 만나는 말. 「어제 만난 손님」은 지난 일이라 들지 않는다 */
const MEETS = '만나|만난[다대]|만납|뵙|뵌다';
const ACT = new RegExp(`${NOUN.source}|보재|보자|${MEETS}|오신|오기로|오겠|온대|온다|올 수|가기로|간다|찾으러|찾아가|미루|미뤄|옮기|옮겨|바꾸|바꿔|야 ?(?:해|한|돼|된|하|겠)|기로 ?(?:했|하|함)|까지|잡았|잡아|잡혔`);
const HAPPENS = /(?<!(?:시간|여유|자신|걱정|고민|생각|수|재미)(?:이|가|은|는|도)? ?)있(?:다|어|어요|음|대|대요|습니다|고|는데|네)[\s.!]*$/;
const NOTE = /단가|가격|금액|할인|깎|알레르기|알러지|수량|추가|빼 ?달|넣어 ?달|달라|달래|원하|원한|좋아하|싫어하|부탁|못 ?드|안 ?드|선물|생일/;
/* 사장님 본인이나 식구, 직원이 가진 알레르기. 앞에서 부른 손님의 것이 아니다. 「이지은 님이 우리 직원한테 알레르기가 있다고」처럼 말을 들은 사람은 아니다 */
const OWN = /(?<![가-힣])(?:나(?:는|도)?|난|내가|저(?:는|도)?|제가|우리 ?(?:애|아이|아들|딸|가족|식구|남편|아내|엄마|아빠|직원|알바)(?:들)?(?:이|가|은|는|도|한테는|에게는)?) (?:(?!\S*(?:님|는데|에|길) )\S+ ){0,2}\S*(?:알레르기|알러지)\S* ?(?:\S+ )?(?:있|심)/;
/* 앞에서 부른 손님이 아닌 다른 손님 */
const OTHER = /(?<![가-힣])(?:(?:다른|다음|앞|뒤|옆|옆집|또 다른) ?분|(?:다른|다음|앞|뒤|뒷|옆|옆집|또|새|새로 온|처음 온|첫|마지막|어떤|어느|한|단골|아까|어제|방금|오전|오후|아침|점심|저녁) ?(?:온 |오신 |왔던 )?(?:테이블 |자리 )?(?:손님|고객))/;
/* 알레르기가 없다는 말 */
const NONE = /(?:알레르기|알러지)(?:가|는|도|은|이)? ?(?:(?:전혀|하나도|따로|딱히|아예|특별히|아무것도) ?)*(?:없|아니|있는 ?(?:건|거|것)(?:은|는|이)? ?아니|있(?:냐|는지|나)[^.]*없)/g;
const MOVE = /미루|미뤄|미뤘|옮기|옮겨|옮겼|바꾸|바꿔|바꿨|바뀌|당기|당겨|당겼/;
/* 남의 말을 옮기는 말투. 앞 문장에서 부른 손님이 이어서 하는 말로 본다 */
const SAID = /(?:[보하루꾸기]재|온대|오신대|오겠대|간대|가신대|한대|하신대|된대|싶대|있대|없대|준대|주신대|달래|달라|볼래)/;
/* 묻거나 아직 정하지 않은 말. 잡았다는 말이 함께 있으면 정한 것이다 */
const MAYBE = /가능(?:할까|한지|하냐|하신지|하세요|해요\?|할지)|수 ?있(?:냐|나요|을까|는지|을지)|[가-힣]까(?:요|\?|$| ?(?:말까|하|해|고민|생각))|[가-힣]지(?:는|도)? ?(?:말지|고민|문의|물어|여쭤|아직|봐야|정해야|모르)|미정|확정 ?(?:전|안|이 ?아니|은 ?아니)|안 ?정[했해]|못 ?정[했해]|고민 ?중|문의(?:만|가|를)? ?(?:왔|받|들어|하셨|주셨)|것 ?같|(?:듯|듯이) ?(?:하|해|싶)|지도 ?모르|수도 ?있|려나|모르겠|면 ?좋겠|고 ?싶(?:다|어|네)/, FIXED = /잡았|잡혔|잡아 ?(?:뒀|놨|줬|드렸)|기로 ?(?:했|하)|된다고|그러자고|좋다고|확정(?:했|됐|이)/, CROWD = /많|꽉 ?[차찼]|몰리|몰려|바쁘|바쁠|바빠|한가하/;
const SKY = /(?<![가-힣])(?:비|눈|첫눈|소나기|태풍|장마|우박)(?:가|이|도|는|은)? ?(?:많이 |좀 |또 |엄청 )?(?:온|오|와|올|내리|내린|쏟)[가-힣]*/g;
const CANCEL = /(?:취소|캔슬|파토|무산|엎어졌|없던 ?일|지워 ?(?:줘|주|달|버)|삭제|금지)\S*/g, NOPE = /(?<=예약|약속) ?(?:없이|필요 ?없)\S*|(?:(?<![가-힣])|(?<=미팅|약속|회의|상담|예약|배달|수업|일정))없(?!이|애)\S*|(?<![가-힣])(?:안|못) ?(?:가|간|갈|갔|오|온|올|와|왔|하|한|할|해|했|되|된|될|돼|됐|잡|받|만나|만난|보|본|봐|봤|열|연|나가|나온|나와|들르)\S*|(?<!잊|늦|놓치|빠뜨리|빼먹|까먹|걱정하|걱정 하|염려하)지(?:는|도|를)? ?(?:않|못|말|마(?!감|무))\S*/g;
const DOES = /야 ?(?:해|한|돼|된|하|겠)|기로 ?(?:했|하|함)|잡았|잡아/, GOES = new RegExp(`${DOES.source}|[보하]재|온대|오신대|온다|오신다|있어|있다|있대|달래`);
/* 취소나 없다는 말. 그 뒤에 할 일이나 새 때가 이어지면 그 말은 까닭일 뿐이다 */
function off(t, slots = []) {
  const free = (m, more) => { const z = m.index + m[0].length; return !slots.some(s => s.start >= z) && !more.test(t.slice(z)); };
  return [...t.matchAll(CANCEL)].some(m => free(m, DOES)) || [...t.matchAll(NOPE)].some(m => !/면$/.test(m[0]) && free(m, GOES));
}
/* 지난 일인지는 마지막 말로 안다. 「하기로 했다」, 「잡았다」, 「온다고 했다」는 앞날의 약속이다 */
const past = w => [...w].some(c => tail(c) === 20 && !'있겠밌'.includes(c)), lastWord = t => t.replace(/[\s.!?…,~]+$/, '').split(/\s+/).at(-1) ?? '';
const PLAN = /(?:기로|잡아|잡혀|[다라자냐]고|달라|달라고|예약(?:을|이|도)?|약속(?:을|도)?|신청(?:을)?|접수(?:를)?) ?(?:(?:연락|전화|말씀|얘기|톡|문자)(?:이|가|을|를)? ?)?[가-힣]*(?:했|하셨|됐|되었|뒀|두었|놨|놓았|왔|주셨|받았|그랬|들었|걸었)[가-힣]*$|(?:잡았|잡혔|미뤘|미뤄졌|미루셨|옮겼|옮기셨|바꿨|바꾸셨|바뀌었|당겼|당겨졌|정했|정해졌)[가-힣]*$/;
const ended = t => past(lastWord(t)) && !PLAN.test(t.replace(/[\s.!?…,~]+$/, ''));
const WHAT = [[new RegExp(`미팅|보재|보자|${MEETS}`), '미팅'], [/회의/, '회의'], [/상담/, '상담'], [/찾으러|픽업|찾아가/, '찾아가기'], [/배달|배송/, '배달'], [/납품/, '납품'], [/발주/, '발주'], [/촬영/, '촬영'], [/면접/, '면접'], [/전화|통화/, '전화'], [/방문|오신|오기로|온대|오겠|온다|올 수/, '방문']], whatOf = t => WHAT.find(([r]) => r.test(t))?.[1] ?? '';

/* ── 누구 ── */
const NOT = /^(?:우리|저희|손|선생|사장|대표|원장|실장|팀장|과장|고객|단골|부모|어머|아버|할머|할아버|시어머|시아버|아주머|장모|형|누|하느|하나|기사|택배|그|이|저|또|새|아까|방금|처음|마지막|다른|모든|여러|어떤|무슨|옆집|앞집|윗집|아랫집|뒷집|건물|거래처|빵집|꽃집|밥집|동네|시장|본사|지점|업체|공장|그쪽|거기|저쪽|여기|남자|여자|젊은|예약|단체)$|^(?:오늘|내일|모레|어제|오전|오후|아침|점심|저녁|주말|평일|이번|다음|지난|요즘|나중)|(?:요일|에|에는|엔|에서|부터|까지|하고|해서|와서|가서|한테|께서|\d시|\d일)$/;
const JOB = /^(?:세무사|회계사|변호사|노무사|법무사|건축사|교수|매니저|점장|회장|부장|차장|소장|목사|신부)$/, SHOP = /^.{2,}(?:상점|가게|유치원|어린이집|학교|학원|회사|상사|식당|카페|공방)$/;
/* 「이지은 손님」의 이지은은 이름이지만 「예약한 손님」, 「오늘은 손님」은 아니다. 성으로 시작하는 석 자이고 토씨로 끝나지 않을 때만 이름이다 */
const FAMILY = '김이박최정강조윤장임한오서신권황안송류유홍전고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용';
const NAME = w => FAMILY.includes(w[0]) && /^[가-힣]{3}$/.test(w) && !/[에엔는한던된린할인로도만의을를가이와과랑서며고지째운온간]$/.test(w) && !/^(?:여러|유모|노부|어르|외국|신혼|주문|방문|전화|남은|이런|저런|그런|같은|이번|한참|정작|전부|오늘|내일)/.test(w);
/* 「한빛 유치원」처럼 두 낱말인 곳의 이름은 통째로 부른다 */
const PLACE = /(?:([가-힣A-Za-z0-9]{2,8}) ?)(유치원|어린이집|상점|상사|식당|카페|학원|학교|회사|공방)(?= ?(?:사장님|대표님|원장님|실장님|선생님|담당자|에서|이|은|는|과|와|랑|하고|에|미팅|상담|방문|배달|납품|$))/;
const TITLE = '사장|대표|원장|실장|팀장|과장|부장|차장|점장|선생|고객|손', NIM = new RegExp(`(?<![가-힣])([가-힣A-Za-z0-9]{1,10}?) ?(${TITLE})?님(?=이|은|께|하고|과|한테|에게|도|의|만|네|,|\\s|\\.|$)`, 'g'), CALLED = new RegExp(`^ ?(?:(?:${TITLE})?님|씨)`), SSI = /(?<![가-힣])([가-힣]{2,4}) ?씨(?=가|는|를|랑|하고|한테|의|도|,|\s|$)/g;
/* {n: 부르는 이름, at: 자리, person: 답장을 드릴 사람이나 가게인지}. 일정에서 배운 이름은 약속을 찾는 데 쓰고, 사람으로 부르신 때만 답장을 짓는다 */
function named(t, names) {
  const got = [];
  for (const n of names) { const at = t.indexOf(n); if (at >= 0 && !/[가-힣]/.test(t[at - 1] ?? '')) got.push({ n, at, person: CALLED.test(t.slice(at + n.length)) || SHOP.test(n) || (NAME(n) && SAID.test(t)) }); }
  const m = PLACE.exec(t); if (m && !NOT.test(m[1]) && !/(?:은|는|이|가|시|반|일|주)$/.test(m[1])) got.push({ n: m[0].trim(), at: m.index, person: true });
  for (const { 0: all, 1: w, 2: role, index: at } of t.matchAll(NIM)) if (JOB.test(w)) got.push({ n: `${w}님`, at, person: true }); else if (all && w.length > 1 && !NOT.test(w) && (!/^(?:손|고객)$/.test(role ?? '') || NAME(w))) got.push({ n: w, at, person: true });
  for (const { 1: w, index: at } of t.matchAll(SSI)) if (!NOT.test(w) && !/^(?:아저|아가|마음|솜)$/.test(w)) got.push({ n: w, at, person: true });
  return got.sort((a, b) => a.at - b.at || b.n.length - a.n.length)[0] ?? null;
}

/* ── 마디 나누기 ── */
/* 붙어 있는 날짜와 시각을 한 자리(slot)로 묶는다. tight는 「화요일 4시」처럼 둘이 붙어 있다는 뜻이다 */
function slotsOf(t, today) {
  const out = [], glue = /^(?:\s|에|에는|엔|은|는|의|날|쯤|\))*$/;
  for (const it of [...days(t, today).map(x => ({ day: x })), ...times(t).map(x => ({ time: x }))].sort((a, b) => (a.day ?? a.time).start - (b.day ?? b.time).start)) {
    const x = it.day ?? it.time, s = out.at(-1); if (s && x.start < s.end) continue;
    if (s && it.time && s.day && !s.time && glue.test(t.slice(s.end, x.start))) { s.time = x; s.end = x.end; s.tight = true; } else out.push({ day: it.day ?? null, time: it.time ?? null, start: x.start, end: x.end, tight: false });
  }
  return out;
}
const LINK = /(?:(?<=[가-힣])(?<!말|아니|님하|[^가-힣]하)고|며|면서|(?:해|와|가|어|아|여|돼|라|려|워|쳐|져|셔)서|니까|지만|(?:는|은|인|한|운)데)(?=\s)/g, AND = new RegExp(`(?:${JOBS}) ?하고$`), WORK = new RegExp(`(?:${NOUN.source})\\S*`, 'g'), TO = /^(?:으로|로)(?![가-힣])/;
/* 앞자리 a와 뒷자리 b가 한 약속의 두 때인지(join, range), 옛 때와 새 때인지(swap), 다른 약속인지(자를 자리의 수)를 가른다 */
function between(t, begin, a, b, z, names) {
  const g = t.slice(a.end, b.start), after = t.slice(b.end, z), both = (a.day && b.day) || (a.time && b.time);
  if (/^\s*(?:부터|에서)?\s*[~\-–]?\s*$/.test(g) && (/부터|[~\-–]/.test(g) || (/에서/.test(g) && /^\s*(?:까지|사이)/.test(after)))) return 'range';
  if (/^\S{0,2}\s?(?:말고|아니고|아니라|대신)|^에서\s|^(?:이었|였)(?:는데|던)/.test(g) || (both && TO.test(after)) || (a.day && b.day && !NOUN.test(after) && NOUN.test(g) && /^\S*\s*[보하](?:재|자)/.test(after))) return 'swap';
  const link = [...g.matchAll(LINK)].at(-1);
  if (link) { const cut = a.end + link.index + link[0].length, l = t.slice(begin, cut); if ((!/하고$/.test(l) || AND.test(l)) && (ACT.test(l) || HAPPENS.test(l) || past(lastWord(l)) || off(l))) return cut; }
  if (!both) return 'join';
  const who = named(g, names); if (who && a.day && b.day && (a.day.past || (a.day.now && !a.time) || named(t.slice(begin, a.end), names))) return a.end + who.at;
  if (a.day && a.time && b.day && b.time) return b.start;
  const work = [...g.matchAll(WORK)].at(-1); return work && (ACT.test(after) || HAPPENS.test(after)) ? a.end + work.index + work[0].length : 'rest';
}
/* 한 문장을 마디로 자른다. 마디마다 옛 때(old)와 새 때(now)를 쥔다 */
function clauses(t, today, names) {
  const slots = slotsOf(t, today), out = []; let begin = 0, now = null, old = null; const push = z => { out.push({ start: begin, end: z, now, old }); begin = z; now = old = null; };
  slots.forEach((b, i) => {
    if (!now) {
      const l = [...t.slice(begin, b.start).matchAll(LINK)].at(-1); if (l) { const cut = begin + l.index + l[0].length, s = t.slice(begin, cut); if (off(s) || past(lastWord(s))) push(cut); } now = b; return;
    }
    const how = between(t, begin, now, b, slots[i + 1]?.start ?? t.length, names);
    if (how === 'range') now = { ...now, end: b.end }; else if (how === 'swap') { old = now; now = b; } else if (how === 'join') now = { day: now.day ?? b.day, time: now.time ?? b.time, start: now.start, end: b.end, tight: false };
    else if (how === 'rest') now = now.day?.past || (now.day?.now && !now.time) || (now.day && b.day && DONE.test(t.slice(now.end))) ? b : { ...now, end: b.end }; else { push(how); now = b; }
  });
  push(t.length); return out.filter(c => /[가-힣A-Za-z0-9]/.test(t.slice(c.start, c.end)));
}
/* 「택배가 온대」, 「엄마가 오신대」처럼 이 마디에서 오는 이. 앞에서 부른 손님이 아니라 딴 사람이나 물건이다. 「어머니가 대신 오신대」는 그 손님의 약속이다 */
const COMES = /(?:온대|오신대|오겠대|온다|오신다|오기로|들른대|들르신대|간대|가신대|도착)/, THING = /(?:택배|배달|배송|화물차|화물|트럭|물건|재료|짐|가구|기계|오븐|냉장고|자재|상품|소포|차)$/;
const COMER = new RegExp(`(?<![가-힣A-Za-z0-9])((?:[${FAMILY}] )?[가-힣A-Za-z0-9]{1,10}?)(이|가|께서)(?=\\s)`, 'g');
const KIN = /(?<![가-힣])(?:엄마|아빠|어머니|아버지|친구|기사님|직원|알바|남편|아내|와이프|동생|언니|오빠|형|누나|이모|삼촌|장모님|시어머니|택배|거래처|업체)(?:이|가|께서|는|은)(?=\s)/;
function comer(say) {
  if (!COMES.test(say) || /대신|본인|직접/.test(say)) return ''; const t = [DAY, TIME, LOOSE].reduce((s, x) => s.replace(x, ' '), say);
  const m = [...t.matchAll(COMER)].find(x => !/^(?:그분|이분|그쪽|저쪽|거기|시간|자리|날|때|비|눈|손님|고객)$/.test(x[1])); return m ? m[1] : '';
}
const JOBLIKE = new RegExp(`(?:${JOBS}|찾아가기|도착)`);
/* 약속의 이름. 날짜와 시각과 풀이말을 덜어 낸 나머지다 */
const TOLD = /(?<=[다라자]고) ?(?:연락|전화|말씀|얘기|톡|문자|했|하셨|그랬)[^,]*$/, FILL = /(?:^|\s)(?:은|는|으로|로|에는|에도|에서|에|쯤에?|사이에?|까지는?|부터|말고|전에|후에|날|나는|나|내가|저는|꼭|또|좀|이제|그리고|근데|그런데|(?:잊|늦|빠뜨리|놓치|까먹)지 ?(?:않게|않고|말고|말자|마세요|마요|마)?|[가-힣]+던|[가-힣]+까 하다가?)(?=\s|$)/g;
const TAILS = [new RegExp(`(?<=${JOBS})(?:(?:이니까?|인데|이라서?|이야|이에요|입니다|이래요?)(?: .*)?| ?(?:가능|할 ?수) ?.*|(?:이|가) ?(?:들어)?(?:온다|온대|오신)\\S*)$`), /(?:(?:를|을|가|이|에|은|는)?\s*(?:가|하|해|보내|사|챙겨|내|맡기|준비해|끝내|넣어)야\s*(?:해요?|한다|돼요?|된다|하는데|겠다|지)|하기로\s*(?:했다|했어요?|함)|(?:이|가)?\s*있(?:다|어요?|음|는데|고)|(?:을|를)?\s*잡(?:았|혔)(?:다|어요?|음)|예정(?:이다|이에요)?|하고|이고)$/, /(?:^|\s)(?:다시 )?(?:(?:보|오|가|만나|먹)기로\s*\S*|[보하]재요?|온대요?|오신대요?|온다고?|오신다고?|간다|가신대요?)$/, /(?<=\S)\s*예약(?:했|하셨|됐|들어왔|잡)\S*$/, /(?:을|를)?\s*(?:옮기|옮겨|옮겼|미루|미뤄|미뤘|바꾸|바꿔|바꿨|당기|당겨|당겼)(?!기$)\S*(?:\s?(?:줘|주|달|놔|뒀|놨|했)\S*)?$/];
/* 만나기로 한 말에서 풀이말을 덜어 내면 「김대표」만 남거나 「거래처 만나」처럼 말끝이 남는다. 일로 만나는 분은 「김대표 미팅」, 나머지는 「친구 만나기」로 적는다 */
const OFFICE = /(?:대표|사장|실장|팀장|부장|과장|차장|대리|이사|원장|점장|소장|국장|담당자?|매니저|거래처|업체|고객|바이어|세무사|법무사|변호사|노무사|회계사|중개사|설계사|건축사)(?:님)?$/;
/* 이름 뒤의 토씨만 뗀다. 받침에 맞지 않으면 이름의 일부다(「사진작가」의 가, 「예비신랑」의 랑). 「해돋이」와 「불꽃놀이」의 이도 토씨가 아니다 */
const TAIL = /(?:(?<=[가-힣])(?:하고|한테|에게|께서?|이랑)|(?<=[가-힣]{2})(?:(?<![놀맞돋들볶])이|과|을|랑|가|와|를))$/;
const noTail = t => t.replace(TAIL, (m, i) => (/^[이과을]/.test(m) && !tail(t[i - 1])) || (/^[랑가와를]/.test(m) && tail(t[i - 1])) ? m : '');
/* 만나는 분은 만난다는 말의 앞에서 찾고, 없으면 「만나기로 했어 김대표랑」처럼 뒤에서 찾는다. 말끝을 다듬다가 지워진 이름은 하신 말씀(say) 그대로에서 다시 찾는다. 앞에 끼는 말(ASIDE)은 그 말만 덜어 낸다. 뒤에 다른 일이 이어지면 이름을 새로 짓지 않는다 */
const MET = new RegExp(`${MEETS}|만날|뵐`), ASIDE = /(?<!\S)(?:한 ?번|다시|같이|함께|잠깐|잠시|서로)(?!\S)/g, clear = t => t.replace(ASIDE, ' ').replace(/\s+/g, ' ').trim();
const ENDS = /^(?:거(?:야|예요|에요|든|임)|하(?:자|재|기로|려고)|할(?:게|게요|래)|해|해요|해서|함|한다|합니다|돼|돼요|된다|만나\S*)$/;
function lateWho(t) {
  const w = t.replace(/[.!?…,~]/g, ' ').trim().split(/\s+/), i = w.findIndex((x, k) => /(?:랑|하고|[과와])$/.test(x) && (OFFICE.test(noTail(x)) || k === w.length - 1)); if (i < 0) return '';
  const who = noTail(w[i]), by = w[i - 1] ?? ''; return by.length > 1 && !past(by) && !ENDS.test(by) && OFFICE.test(who) ? `${by} ${who}` : who;
}
function meetOf(t, say) {
  const m = new RegExp(`(?:^|\\s)(?:${MET.source}|보[재자])\\S*`).exec(t), late = m ? t.slice(m.index + m[0].length).trim() : '', who = noTail(clear(m ? t.slice(0, m.index) : t)) || lateWho(late) || lateWho(say.slice(Math.max(0, say.search(MET))));
  if (JOBLIKE.test(late) || (JOBLIKE.test(who) && !OFFICE.test(who))) return '';
  return who ? `${who} ${OFFICE.test(who) ? '미팅' : '만나기'}` : '';
}
function titleOf(say, what) {
  const guest = /(?:^|\s)(단골 ?|단체 ?)?손님/.exec(say); if (guest) return `${(guest[1] ?? '').trim()}손님 ${what || '방문'}`;
  const by = comer(say); if (by && !JOBLIKE.test(by)) return `${by} ${THING.test(by) ? '도착' : '방문'}`;
  let t = [DAY, TIME, LOOSE, FILL, FILL].reduce((s, x) => s.replace(x, ' '), say.replace(TOLD, '').replace(/[.!?…,~]/g, ' ')).replace(/\s+/g, ' ').trim(); if (!NOUN.test(t)) t = t.replace(/\s(?:바꾸|바꿔|바꿨)\S*(?:\s\S+)?$/, ' 바꾸기').replace(/\s(?:옮기|옮겨|옮겼)\S*(?:\s\S+)?$/, ' 옮기기'); for (let k = 0; k < 3; k++) for (const x of TAILS) t = t.replace(x, '').trim(); t = t.replace(/찾으러$/, '찾아가기');
  // 보자는 말은 「김대표가 보재」처럼 누가 한 말일 때만 만나는 일로 적는다. 「영화 보자고」와 「영화를 보재」는 그대로 둔다
  const near = clear(t.replace(/\s*보[재자]\S*$/, ''));
  if ((what === '미팅' || (!what && /보기로|만날|뵐/.test(say))) && (MET.test(say) || (!/[을를]$/.test(near) && noTail(near) !== near) || /^한 ?번 보[재자]/.test(t))) t = meetOf(near, say) || (JOBLIKE.test(t) ? t : '');
  return (t.length >= 2 ? t : what || '약속').slice(0, 40);
}
/* 「1일에 촬영한 거 입금해야 해」의 1일은 지난 일을 꾸미는 말이다 */
const DONE = /^(?:에|날|날에)?\s*(?:\S+\s+){0,2}?(?:(?:예약|주문|촬영|납품|배달|배송|발주|상담|구매|결제|계약|문의|전화|통화|방문|회의|미팅|말씀|말|얘기|부탁|신청|접수)(?:했던|한|하신)|온|왔던|다녀간|찾아간|나간|들어온|맡긴|보낸|받은|만난|만든|했던)\s+[가-힣]/;

export function read(text, { today, names = [] }) {
  const out = [], rows = text.split(/(?<=[.!?…])(?!\d)\s*|(?<!말고|아니고|대신|에서|부터),(?!\d)\s*|\n+/).map(s => s.trim()).filter(s => /[가-힣A-Za-z0-9]/.test(s)); let who = null, prev = null;
  const cut = rows.flatMap((t, row) => clauses(t, today, names).map(c => ({ ...c, row, say: t.slice(c.start, c.end).trim(), rest: t.slice(c.now?.end ?? c.end, c.end) })));
  cut.forEach((c, i) => {
    const t = c.say, n = named(t, names), sky = t.replace(SKY, ' '), act = ACT.test(sky) || HAPPENS.test(sky), move = MOVE.test(t), more = cut[i + 1]; let what = whatOf(sky.replace(TOLD, '')), { now, old } = c;
    if (now?.day?.past || (now?.day?.roll && DONE.test(c.rest)) || (now?.day?.now && !(now.time && act))) now = null; if (old?.day?.past) old = { ...old, day: null };
    let to = now ? now.day?.d ?? old?.day?.d ?? null : null; const time = now?.time ?? null, at = time && !time.loose ? time.m : null, wild = off(t, slotsOf(t, today)), over = ended(t) && !(now?.day?.sure && at !== null && NOUN.test(t));
    if (n) who = n; const other = !n && !/대신/.test(t) && (!!comer(t) || KIN.test(t)), apart = !n && OTHER.test(t), mine = n ?? (who && !other && !apart && (SAID.test(t) || move) && !/손님|고객/.test(t) ? who : null);
    /* 날짜 없이 이어 말한 시각은 바로 앞 약속의 날이다. 옮기자는 말이면 그 약속의 날을 그대로 쓴다(to가 null) */
    if (!to && time && act && !move && prev?.to && (prev.row === c.row || prev.cal)) to = prev.to;
    const keep = !to && time && move && !!(mine || what), lend = !!to && !!n && !act && more?.row === c.row && ACT.test(more.say); if (lend) what = whatOf(more.say);
    const bare = !t.replace(DAY, '').replace(TIME, '').replace(LOOSE, '').replace(n?.n ?? '\0', '').replace(/사장|대표|원장|고객|손|님|은|는|이|가|에|도|[,.\s]/g, '');
    const cal = !!(to || keep) && !over && !wild && !(MAYBE.test(t) && !FIXED.test(t)) && !(CROWD.test(t) && at === null) && (act || lend || (bare && (!!n || at !== null)) || (at !== null && sky === t)), key = !cal && OWN.test(t) ? null : mine ?? (who && !other && !apart && NOTE.test(t) && !over ? who : null);
    const kind = cal ? 'cal' : key && (NOTE.test(t) || (n && !over)) ? 'note' : 'day', last = out.at(-1), missed = prev?.wild && prev.to && !n && mine ? prev.to : null, gone = wild && !!(n || what);    // 「정신이 없었다」는 없어진 약속이 아니라 하루 이야기다
    prev = { to, cal, wild, row: c.row }; if ((other && cal) || (apart && (NOTE.test(t) || SAID.test(t)))) who = null;
    if (last && !gone && !last.off && last.kind === kind && !cal && (kind === 'day' || last.key === key.n)) { last.say += ` ${t}`; return; }
    const p = { id: `p${out.length}`, say: t, kind, who: kind !== 'day' && key?.person ? key.n : '', key: kind === 'day' && !gone ? '' : (key ?? n)?.n ?? '', from: old?.day?.d ?? missed, fromAt: old?.time?.m ?? null, to, at, about: time?.loose ? time.m : null, what, off: gone };
    if (cal) Object.assign(p, { title: key?.person ? `${key.n} ${what || '약속'}` : ended(t) ? what || titleOf(t, what) : titleOf(t, what), move: move || !!old || !!missed, dest: TO.test(c.rest) && !!now?.day && (!now.time || now.tight), set: TO.test(c.rest) && !!time && !now.tight });
    out.push(p);
  });
  return out;
}

/* ── 이미 잡힌 약속과 견주기 ── */
const on = (e, d) => same(new Date(e.start), d), atE = e => minuteOf(new Date(e.start));
/* 약속 이름에 그 손님이나 가게가 통째로 들어 있는지. 「새한빛상사」는 「한빛상사」가 아니다. 두 글자 이름은 성을 빼고 부른 것일 수 있다(지은 님, 이지은) */
export const has = (title, name) => new RegExp(`(?<![가-힣A-Za-z0-9])${/^[가-힣]{2}$/.test(name) ? `[${FAMILY}]?` : ''}${[...name.replace(/ /g, '')].map(c => c.replace(/[^가-힣A-Za-z0-9]/, '\\$&')).join(' ?')}(?=$|[^가-힣A-Za-z0-9]|님|씨|네|${TITLE}|${JOBS}|찾아가기)`).test(title);
/* 일의 이름 앞에 붙은 말. 「우유 납품」의 우유다. 「잡았던 회의」처럼 풀어 쓴 말은 세지 않는다 */
const core = s => { const m = JOBLIKE.exec(s); return (m ? s.slice(0, m.index) : s).split(/\s+/).filter(w => w && !/^(?:그|이|저|그때|아까|원래|우리|오늘|내일|첫|다음|단골)$|(?:던|하는|있는|잡은|잡힌|한|된|로|에|의|은|는)$/.test(w)); };
/* 이름 없이 부른 일이 그 약속인지. 종류가 같아도 앞에 붙은 말이 다르면 다른 일이다 */
const alike = (p, title) => { const a = core(p.title ?? titleOf(p.say, p.what)), b = core(title); return whatOf(title) === p.what && (!a.length || !b.length || b.every(w => p.say.includes(w)) || a.every(w => title.includes(w))); };
const mineOf = p => events => (p.key || p.what ? events.filter(e => (p.key ? has(e.title, p.key) : alike(p, e.title))).sort((a, b) => a.start - b.start) : []);
/* 이미 잡힌 약속을 옮기자는 말이면 그 약속. 옛 날을 말하셨으면 그날의 것만 옮기고, 이름 없이 부른 일은 그날의 것만 옮긴다 */
export function oldOf(p, events) {
  if (!p.move) return null; const all = mineOf(p)(events), pick = list => list.find(e => p.fromAt !== null && atE(e) === p.fromAt) ?? list[0] ?? null, when = p.from ?? p.to; if (!all.length) return null;
  if (p.from) return pick(all.filter(e => on(e, p.from))); if (!p.key) return when ? pick(all.filter(e => on(e, when))) : all.length === 1 ? all[0] : null; if (!p.to) return pick(all);
  const there = all.filter(e => on(e, p.to)); if (!p.dest && there.length) return pick(there); return !p.dest && p.set ? null : pick(all.filter(e => !on(e, p.to)));
}
/* 같은 약속을 다시 말한 것이면 그 약속 */
export function twinOf(p, events) {
  if (!p.to) return null; const near_ = events.filter(e => on(e, p.to)), it = e => e.title === p.title || (!!p.what && alike(p, e.title));
  if (p.at !== null) return near_.find(e => atE(e) === p.at && (p.key ? has(e.title, p.key) : it(e) || e.title.includes(p.title))) ?? null;
  return near_.find(e => (p.key ? has(e.title, p.key) && (!p.what || p.what === '방문' || whatOf(e.title) === p.what) : it(e))) ?? null;
}
/* 없던 일이 되었다고 말한 약속이 아직 일정에 있으면 그 약속 */
export const leftOf = (p, events) => { const all = p.off ? mineOf(p)(events) : []; return (p.to ? all.find(e => on(e, p.to)) : all.length === 1 ? all[0] : null) ?? null; };
/* 일정에서 배우는 이름. 사람이나 가게를 만나는 약속에서만 배우고 「크림 발주」, 「월세 입금」에서는 배우지 않는다 */
export const namesOf = events => [...new Set(events.map(e => (/^(.+?)\s*(?:(?:사장|대표|원장|선생)?님)?\s*(?:미팅|회의|상담|찾아가기|방문|면접|배달|납품|전화|약속|픽업)/.exec(e.title) ?? /^(.+?)\s*(?:사장|대표|원장|선생)?님$/.exec(e.title))?.[1].trim() ?? '').filter(n => n.length >= 2 && n.length <= 12 && !NOT.test(n)))].sort((a, b) => b.length - a.length);
/* 그날 비어 있는 시각. 바라던 시각에서 가까운 것부터 */
export function freeOn(events, d, want, minutes, skip) {
  const busy = events.filter(e => e.id !== skip).map(e => [e.start - (e.before || 0) * 6e4, e.start + ((e.minutes || 60) + (e.after || 0)) * 6e4]), out = [];
  for (let m = 9 * 60; m + minutes <= 21 * 60; m += 30) { const a = atOf(d, m); if (m !== want && !busy.some(([s, z]) => a < z && s < a + minutes * 6e4)) out.push(m); }
  return out.sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
}
/* 아침에 보낼 답장 한 통. 정해진 날과 시각, 들은 말만 적는다. 바라던 시각을 못 드렸거나 시각을 앱이 골랐으면(guess) 여쭙는다 */
export function letter({ who, title, start, moved, asked = null, note = '', guess = false }) {
  const d = new Date(start), when = `${day(d)} ${clock(minuteOf(d))}`, what = /단가|가격|금액|할인|깎/.test(note) ? ' 말씀하신 금액은 그날 자료로 함께 말씀드리겠습니다.' : /알레르기|알러지/.test(note.replace(NONE, '')) ? ' 알레르기도 꼭 챙기겠습니다.' : '';
  const main = asked !== null && asked !== minuteOf(d) ? `말씀하신 ${clock(asked)}에는 먼저 잡힌 약속이 있어 ${josa(when, '으로', '로')} 비워 두었습니다. 괜찮으실까요?`
    : guess ? `${josa(when, '은', '는')} 어떠실까요? 편하신 시각을 알려 주시면 맞춰 두겠습니다.`
    : /찾아가기/.test(title) ? `${when}에 맞춰 준비해 두겠습니다.` : moved ? `약속은 ${josa(when, '으로', '로')} 옮겨 두었습니다. 그때 뵙겠습니다.` : /전화/.test(title) ? `${when}에 전화드리겠습니다.` : `${when}에 뵙겠습니다.`;
  return `${call(who)}, 안녕하세요. ${main}${what}`;
}
export const tired = t => /힘들|지쳤|지친|피곤|쉬고 싶|녹초|버겁|버거[웠워운]|죽겠/.test(t.replace(/(?<![가-힣])안 ?(?:힘들|피곤|지[치쳤])\S*|(?:힘들|피곤하|지치|버겁)지(?:는|도)? ?않\S*/g, ''));
