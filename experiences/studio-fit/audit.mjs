/* 내 제품 광고 진단서 한 장: 서버(POST /pulse/api/free-audit)에 보낼 값 정리, 받은 답 다듬기, 서버가 닿지 않을 때 이 화면에서 바로 짓는 진단서.
   이 화면의 규칙 표는 서버 진단(engagement/company/pulse-audit.mjs의 buildProductAudit)과 같은 표를 옮겨 왔다. 서버가 막혀도 같은 입력이면 같은 꼴의 진단서가 나온다.
   서버가 받는 칸은 일곱 개뿐이다(모르는 칸이 있으면 서버가 거절한다): productName · industry · pageUrl · productText · email · marketingConsent · website(사람에게 보이지 않는 칸). */

export const AUDIT_URL = 'https://workspace.synk.im/pulse/api/free-audit';
export const AUDIT_TIMEOUT_MS = 8000;
export const AUDIT_DISCLAIMER = '이 진단서는 광고 기획을 돕기 위한 사전 참고용이며 법률 자문이 아닙니다.';
export const AUDIT_FETCH_NOTE = '페이지 자동 읽기가 제한되어 입력하신 설명 기준으로 진단했습니다.';
/** 주소만 적고 설명이 비어 이 화면에서 진단할 때: 표현 점검을 하지 못했다는 사실을 그대로 알린다 */
export const AUDIT_UNREAD_NOTE = '판매 페이지를 자동으로 읽지 못해 표현 점검을 마치지 못했습니다. 제품 설명 3~5줄을 아래 칸에 붙여 넣어 다시 확인해 주세요.';
export const AUDIT_UNCHECKED_LINE = '설명이 비어 있어 표현 점검을 진행하지 못했습니다.';
export const AUDIT_NONE_LINE = '주의할 광고 표현은 발견되지 않았습니다.';
export const AUDIT_MAIL_FAILED = '메일을 보내지 못했습니다. 아래 복사하기로 진단서를 보관해 주세요.';
export const AUDIT_FIELDS = ['productName', 'industry', 'pageUrl', 'productText', 'email', 'marketingConsent', 'website'];
export const AUDIT_INDUSTRIES = { beauty: '화장품', food: '식품', health: '건강기능식품', living: '생활용품', fashion: '패션', app: '앱 · 서비스', place: '매장', brand: '브랜드' };
export const HOOK_TYPES = ['empathy', 'visual', 'twist'];
export const HOOK_LABELS = { empathy: '공감형', visual: '시각 임팩트형', twist: '호기심 반전형' };
export const AUDIT_LIMITS = { name: 60, url: 1000, text: 4000, email: 254 };

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (value, max) => (typeof value === 'string' ? value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/* 업종별로 광고에서 주의할 표현(식품표시광고법 · 화장품법 · 표시광고법이 문제 삼는 꼴). 근거가 있으면 쓸 수 있는 말도 있어 「조심」으로만 알린다. */
const COMMON_RISKS = [
  [/최고|최상급|최강|넘버\s?원|no\.?\s?1|1위/i, '최고 · 1위', '순위나 최상급 표현은 객관적인 근거(조사 기관 · 기간)를 함께 밝혀야 합니다.', '「많이 찾는」, 「다시 찾는」처럼 근거 없이도 맞는 말로 바꿔 보세요.'],
  [/최초|유일|세계\s?최초|국내\s?최초|단\s?하나/, '최초 · 유일', '최초 · 유일은 사실이어도 근거를 요구받기 쉽습니다.', '무엇이 다른지 구체적으로 보여 주는 장면으로 대신해 보세요.'],
  [/100\s?%|백\s?퍼센트|완벽|무조건|절대/, '100% · 완벽', '단정하는 표현은 소비자를 오인하게 한다고 볼 수 있습니다.', '「꼼꼼하게」, 「한 번 더 확인한」처럼 과정을 말해 보세요.'],
  [/보장|보증|책임\s?환불/, '보장', '효과를 보장한다는 말은 조건과 근거를 함께 밝혀야 합니다.', '보장 대신 실제 사용 장면을 보여 주세요.'],
  [/부작용\s?(없|0)|무해|전혀\s?해롭지/, '부작용 없음', '부작용이 없다는 말은 근거가 있어도 쓰기 어려운 표현입니다.', '성분이나 만드는 과정을 사실대로 보여 주세요.'],
];
const INDUSTRY_RISKS = {
  beauty: [
    [/치료|치유|완치|처방/, '치료 · 처방', '화장품은 질병을 치료한다고 광고할 수 없습니다.', '「촉촉하게」, 「매끈하게」처럼 사용감을 말해 보세요.'],
    [/재생|세포|줄기\s?세포|dna/i, '재생 · 세포', '피부 재생 · 세포 표현은 의약품처럼 보일 수 있습니다.', '바르는 순간의 질감과 마무리를 보여 주세요.'],
    [/아토피|여드름|염증|피부염|탈모\s?(치료|방지)/, '피부 질환 이름', '질환 이름을 넣으면 의약품 오인 광고가 될 수 있습니다.', '질환 대신 「민감한 날에도 순하게」처럼 써 보세요.'],
    [/미백|주름\s?개선|자외선\s?차단/, '기능성 표현', '미백 · 주름 개선은 기능성 화장품 심사를 받은 제품만 쓸 수 있습니다.', '심사를 받았다면 그 내용 그대로, 아니라면 빼 주세요.'],
    [/항균|살균|소독/, '항균 · 살균', '화장품에 항균 · 살균을 내세우면 의약외품처럼 보일 수 있습니다.', '깨끗한 사용감을 장면으로 보여 주세요.'],
  ],
  food: [
    [/치료|예방|완치|항암|처방/, '질병 예방 · 치료', '일반 식품은 질병을 예방하거나 고친다고 광고할 수 없습니다.', '맛, 식감, 먹는 상황을 보여 주세요.'],
    [/다이어트|살\s?빠|체지방|칼로리\s?(태|연소)|붓기\s?(빠|제거)/, '다이어트 효과', '일반 식품의 체중 감량 표현은 허위 · 과장 광고로 볼 수 있습니다.', '「가볍게 한 끼」처럼 먹는 방식을 말해 보세요.'],
    [/면역|혈당|혈압|콜레스테롤|간\s?건강|장\s?건강/, '건강 기능 표현', '건강 기능은 인정받은 건강기능식품만 말할 수 있습니다.', '원재료와 만드는 과정을 보여 주세요.'],
    [/디톡스|해독|독소|숙취\s?해소/, '해독 · 숙취', '해독 · 숙취 해소는 근거 자료가 있어야 쓸 수 있습니다.', '근거가 없으면 빼고 맛과 상황으로 이어 가세요.'],
  ],
  health: [
    [/치료|예방|완치|특효|기적|즉효/, '치료 · 특효', '건강기능식품도 질병을 예방하거나 고친다고 광고할 수 없습니다.', '인정받은 기능성 문구 그대로만 써 주세요.'],
    [/의사|약사|전문가|교수|박사/, '전문가 추천', '전문가가 추천하는 것처럼 보이는 연출은 쓸 수 없습니다.', '실제 섭취 장면과 인정받은 문구로 대신해 보세요.'],
    [/약효|의약품|약처럼|먹는\s?약/, '의약품 오인', '의약품처럼 보이는 표현은 쓸 수 없습니다.', '「건강기능식품」임을 분명히 보여 주세요.'],
    [/심의|인증/, '심의 · 인증', '심의를 받은 문구만 써야 하고, 인증 표시는 사실 그대로여야 합니다.', '심의 결과서 문구와 똑같이 맞춰 주세요.'],
  ],
  living: [
    [/99\.9\s?%|항균|살균|바이러스|세균\s?(제거|차단)/, '살균 · 항균 수치', '살균 · 항균 수치는 시험 성적서와 조건을 함께 밝혀야 합니다.', '시험 조건을 자막으로 붙이거나 사용 장면으로 대신해 보세요.'],
    [/무독성|무해|인체\s?무해|유해\s?물질\s?(0|제로|없)/, '무독성 · 무해', '무독성 · 무해는 근거가 있어도 오해를 사기 쉬운 표현입니다.', '어떤 성분을 뺐는지 사실대로 말해 보세요.'],
    [/친환경|에코|탄소\s?중립/, '친환경', '친환경 표현은 어떤 점이 친환경인지 구체적인 근거가 필요합니다.', '재질이나 포장을 구체적으로 보여 주세요.'],
  ],
  fashion: [
    [/명품\s?(급|스타일)|하이엔드\s?급|정품\s?급|레플리카/, '명품 · 정품급', '다른 브랜드를 떠올리게 하는 표현은 상표 문제가 생길 수 있습니다.', '소재와 만듦새를 가까이서 보여 주세요.'],
    [/최저가|역대\s?최저/, '최저가', '최저가는 비교 기준이 분명해야 합니다.', '가격 대신 입는 상황을 보여 주세요.'],
    [/체형\s?보정|키\s?(커|크)|날씬해/, '체형 효과', '체형이 바뀐다는 말은 과장으로 볼 수 있습니다.', '입은 실루엣을 그대로 보여 주세요.'],
  ],
  app: [
    [/수익\s?보장|원금\s?보장|확정\s?수익|무조건\s?수익|자동\s?수익/, '수익 보장', '수익을 보장하는 표현은 금융 광고 규제에 걸릴 수 있습니다.', '기능을 쓰는 화면을 그대로 보여 주세요.'],
    [/평생\s?무료|완전\s?무료/, '무료 조건', '무료라면 조건(기간 · 유료 전환)을 함께 밝혀야 합니다.', '무료 범위를 자막으로 정확히 적어 주세요.'],
    [/다운로드\s?1위|앱\s?1위/, '다운로드 순위', '순위는 기준(스토어 · 날짜)을 함께 밝혀야 합니다.', '순위 대신 쓰는 장면을 보여 주세요.'],
  ],
  place: [
    [/원조|맛집\s?1위|최고\s?맛집/, '원조 · 1위', '원조나 순위는 근거가 없으면 과장 광고가 될 수 있습니다.', '대표 메뉴가 나오는 순간을 보여 주세요.'],
    [/최저가|가장\s?싼/, '최저가', '최저가는 비교 기준이 분명해야 합니다.', '가격보다 분위기와 메뉴로 이어 가세요.'],
    [/미쉐린|블루\s?리본/, '외부 평가', '외부 평가는 받은 해와 이름을 정확히 밝혀야 합니다.', '사실 그대로만 자막으로 넣어 주세요.'],
  ],
  brand: [
    [/업계\s?1위|국가\s?대표|공식\s?(지정|인증)/, '1위 · 공식', '순위 · 공식 표현은 근거를 밝혀야 합니다.', '브랜드가 지켜 온 기준을 장면으로 보여 주세요.'],
  ],
};
/* 업종마다 첫 3초에 꺼낼 고민 · 보여 줄 장면 · 뒤집을 생각 */
const HOOK_SEEDS = {
  beauty: { pain: '오후만 되면 무너지는 화장', show: '손등에 바르는 순간의 질감', myth: '순하면 오래 안 간다' },
  food: { pain: '오늘도 뭐 먹을지 고민되는 저녁', show: '한입 베어 무는 순간의 소리', myth: '간편하면 맛이 덜하다' },
  health: { pain: '챙겨 먹으려다 매번 잊는 아침', show: '하루 루틴 속 한 장면', myth: '챙겨 먹기는 번거롭다' },
  living: { pain: '매일 하는데 늘 귀찮은 집안일', show: '전과 후가 한 화면에 갈리는 순간', myth: '좋은 건 다 비싸다' },
  fashion: { pain: '옷장 앞에서 10분째 고민하는 아침', show: '걸음마다 흔들리는 실루엣', myth: '편한 옷은 멋이 없다' },
  app: { pain: '할 일은 많은데 손이 모자란 하루', show: '버튼 하나로 끝나는 화면', myth: '새 앱은 배우기 어렵다' },
  place: { pain: '어디 갈지 정하지 못한 주말', show: '문을 여는 순간 보이는 풍경', myth: '근처엔 갈 데가 없다' },
  brand: { pain: '비슷비슷해서 고르기 어려운 순간', show: '브랜드가 지켜 온 기준이 한눈에 드러나는 첫 장면', myth: '다 거기서 거기라' },
};
const STRENGTH_DEFAULTS = {
  beauty: ['바르는 순간의 질감을 가까이서 보여 줄 수 있습니다', '하루 중 쓰는 때(아침 · 외출 전)를 정해 이야기로 만들기 좋습니다', '패키지와 색을 첫 화면에 크게 걸 수 있습니다'],
  food: ['먹는 순간의 소리와 김으로 맛을 전할 수 있습니다', '먹는 상황(혼밥 · 야식 · 캠핑)을 하나 정해 공감을 끌어낼 수 있습니다', '원재료와 만드는 과정을 짧게 보여 주기 좋습니다'],
  health: ['매일 챙기는 루틴 한 장면으로 꾸준함을 보여 줄 수 있습니다', '먹는 방법이 간단하면 그 자체가 장면이 됩니다', '인정받은 기능성 문구를 자막으로 정확히 넣을 수 있습니다'],
  living: ['쓰기 전과 뒤를 한 화면에 나란히 보여 주기 좋습니다', '손이 덜 가는 순간을 장면으로 보여 줄 수 있습니다', '집 안 어디에 두는지 자연스럽게 보여 줄 수 있습니다'],
  fashion: ['걷고 앉는 움직임으로 핏을 보여 줄 수 있습니다', '소재를 가까이 비춰 만듦새를 전할 수 있습니다', '하나로 여러 차림을 만드는 구성을 보여 주기 좋습니다'],
  app: ['핵심 기능을 화면 녹화 한 컷으로 보여 줄 수 있습니다', '쓰기 전 불편과 쓴 뒤의 편함을 대비하기 좋습니다', '처음 켜서 끝내기까지의 짧은 시간을 숫자로 보여 줄 수 있습니다'],
  place: ['문을 열고 들어서는 첫 장면으로 분위기를 전할 수 있습니다', '대표 메뉴나 서비스가 나오는 순간을 보여 주기 좋습니다', '찾아오는 길과 시간대를 이야기로 만들 수 있습니다'],
  brand: ['브랜드가 지켜 온 기준 하나를 장면으로 만들 수 있습니다', '같은 모델과 색으로 이어 가면 기억에 남기 쉽습니다', '마지막 화면의 로고와 한 줄로 정리하기 좋습니다'],
};
const BENEFIT = /편하|간편|빠르|빨리|오래|가볍|부드럽|촉촉|바삭|쫄깃|신선|국내산|수제|유기농|무첨가|저당|한\s?번에|간단|깔끔|산뜻|든든|고소|진한|은은|넉넉|튼튼|가성비|휴대|접이|세척|분리|대용량|소량|맞춤|직접|당일|매일|하루|초간단|1분|3분|5분|\d+\s?(?:g|kg|ml|L|개|겹|시간|분|일|가지|%|도|cm|mm)/i;
/* 문장 나누기: 문장 끝(마침표 · 느낌표 · 물음표 · 맺음말) 뒤의 빈칸을 줄바꿈으로 바꾼 다음 줄과 구분 기호로 자른다.
   「마다 · 보다 · 주요 · 필요」 같은 말이 중간에서 잘리지 않게 맺음말만 고르고, 뒤돌아보기 정규식을 쓰지 않아 구형 iOS 사파리에서도 그대로 열린다 */
const splitSentences = (text) => String(text || '')
  .replace(/([.!?\u3002…]|(?:습니다|니다|어요|아요|해요|이에요|예요|돼요|줘요|나요|가요|래요|네요|군요|지요|세요|죠))[ \t\u00a0\u3000]+/g, '$1\n')
  .split(/[\n\r]+|\s*[·\u2022|/]\s*/)
  .map((item) => clean(item, 120)).filter((item) => item.length >= 6 && item.length <= 90);

/** 받침에 맞는 조사(을/를, 으로/로 따위). 「으로/로」는 ㄹ 받침(올리브 오일 · 1 · 7 · 8 · l)에도 「로」를 쓴다 */
export function josa(word, pair) {
  const last = String(word).trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const hangul = code >= 0 && code <= 11171;
  const batchim = hangul ? code % 28 !== 0 : /[0-9a-zA-Z]/.test(last) ? /[013678lmnr]$/i.test(last) : false;
  if (batchim && pair[0] === '으로' && pair[1] === '로') {
    const rieul = hangul ? code % 28 === 8 : /[178l]$/i.test(last);
    if (rieul) return pair[1];
  }
  return batchim ? pair[0] : pair[1];
}

function risksIn(text, industry) {
  const out = []; const seen = new Set();
  for (const [pattern, word, why, suggest] of [...(INDUSTRY_RISKS[industry] || []), ...COMMON_RISKS]) {
    const match = text.match(pattern);
    if (!match || seen.has(word)) continue;
    seen.add(word);
    out.push({ word, found: clean(match[0], 30), why, suggest });
    if (out.length >= 5) break;
  }
  return out;
}

function strengthsIn(texts, industry) {
  const scored = [];
  for (const sentence of texts.flatMap(splitSentences)) {
    if (INDUSTRY_RISKS[industry]?.some(([pattern]) => pattern.test(sentence)) || COMMON_RISKS.some(([pattern]) => pattern.test(sentence))) continue;
    let score = 0;
    if (BENEFIT.test(sentence)) score += 3;
    if (/\d/.test(sentence)) score += 1;
    if (sentence.length >= 12 && sentence.length <= 60) score += 1;
    if (/[?\uFF1F]$/.test(sentence)) score -= 2;
    if (score > 0 && !scored.some((item) => item.text === sentence)) scored.push({ text: sentence, score });
  }
  const own = scored.sort((a, b) => b.score - a.score).slice(0, 3).map((item) => item.text);
  const picked = [...own];
  for (const line of STRENGTH_DEFAULTS[industry] || STRENGTH_DEFAULTS.brand) {
    if (picked.length >= 3) break;
    if (!picked.includes(line)) picked.push(line);
  }
  return { list: picked.slice(0, 3), own: own.length };
}

/** 첫 3초 세 갈래. 자막 인용은 손님 글에서 뽑은 매력 문장(ownFirst)일 때만 얹고, 기본 문장은 인용하지 않는다 */
function hooksFor(product, industry, ownFirst) {
  const seed = HOOK_SEEDS[industry] || HOOK_SEEDS.brand;
  const name = product || '이 제품';
  const first = clean(ownFirst || '', 60).replace(/[.!\u3002]+$/, '');
  const point = first.length <= 32 ? first : '';
  return [
    { type: 'empathy', line: `「${seed.pain}, 저만 그런가요?」 공감하는 한마디로 시작해 ${name}${josa(name, ['을', '를'])} 꺼냅니다.` },
    { type: 'visual', line: `${seed.show}${josa(seed.show, ['을', '를'])} 화면 가득 말없이 보여 주고${point ? `, 「${point}」 한 줄을 자막으로 얹습니다.` : ' 제품 이름은 마지막에 얹습니다.'}` },
    { type: 'twist', line: `「${seed.myth}고 생각했다면, 3초만요.」 짧게 뒤집고 ${name}${josa(name, ['으로', '로'])} 답합니다.` },
  ];
}

const HEALTH_WORD = /건강\s?기능\s?식품|건기식/;
/* 「건강기능식품이 아닙니다」 · 「건기식 아님」처럼 아니라고 밝힌 말은 건강기능식품으로 보지 않는다 */
const HEALTH_DENIED = /(?:건강\s?기능\s?식품|건기식)\s?(?:이|가|은|는)?\s?아[니닙님닌]/g;
const FASHION_WORD = /옷|의류|원피스|코트|바지|티셔츠|셔츠|신발|가방|패션|체형\s?보정|재킷|자켓|니트|스커트|치마|운동화|구두|레깅스|청바지|블라우스|후드|맨투맨/;

/** 진단 화면에서 고른 갈래와 업종(그리고 적은 글)으로 서버 업종 이름을 정한다.
    식품 가운데 건강기능식품은 글에서 알아보고(아니라고 밝힌 글은 식품 그대로), 「기타」 제품이 옷 · 신발 · 가방이면 패션으로 본다. */
export function auditIndustryOf(pick = {}, text = '') {
  const t = String(text || '');
  if (pick.cat === 'space') return 'place';
  if (pick.cat === 'app') return 'app';
  if (pick.cat === 'brand') return 'brand';
  if (pick.cat === 'product') {
    if (pick.ind === 'food') return HEALTH_WORD.test(t.replace(HEALTH_DENIED, ' ')) ? 'health' : 'food';
    if (pick.ind === 'beauty') return 'beauty';
    if (pick.ind === 'living') return 'living';
    if (FASHION_WORD.test(t)) return 'fashion';
  }
  return 'brand';
}

/** 서버가 닿지 않을 때 이 화면에서 바로 짓는 진단서. 서버 진단과 같은 꼴이고, 같은 입력이면 늘 같은 결과다. */
export function buildLocalAudit({ productName = '', industry = '', productText = '', pageUrl = '' } = {}) {
  const product = clean(productName, AUDIT_LIMITS.name);
  const kind = own(AUDIT_INDUSTRIES, industry) ? industry : 'brand';
  // 줄바꿈을 지우기 전에 줄 · 문장부터 나눈다(「제품 특징 3~5줄」이 한 덩이로 붙어 버려지지 않게). 조각마다 clean은 splitSentences가 한다
  const lines = typeof productText === 'string' ? productText.replace(CONTROL, ' ').slice(0, AUDIT_LIMITS.text) : '';
  const text = clean(productText, AUDIT_LIMITS.text);
  const unchecked = !text;
  const risks = unchecked ? [] : risksIn(`${product}\n${text}`, kind);
  const found = strengthsIn([lines], kind);
  const strengths = found.list;
  const hooks = hooksFor(product, kind, found.own ? strengths[0] : '');
  const summary = unchecked
    ? `기본 핵심 매력 ${strengths.length}가지를 담았습니다. ${AUDIT_UNCHECKED_LINE} 첫 3초는 세 가지 방향으로 시작할 수 있습니다.`
    : risks.length
      ? `핵심 매력 ${strengths.length}가지와 주의할 광고 표현 ${risks.length}가지를 찾았습니다. 첫 3초는 세 가지 방향으로 시작할 수 있습니다.`
      : `핵심 매력 ${strengths.length}가지를 찾았고 ${AUDIT_NONE_LINE} 첫 3초는 세 가지 방향으로 시작할 수 있습니다.`;
  const audit = { version: 1, source: 'local', productName: product, industry: kind, industryLabel: AUDIT_INDUSTRIES[kind], strengths, risks, hooks, summary, disclaimer: AUDIT_DISCLAIMER };
  // 설명이 비면 표현 점검을 하지 않았다(점검하지 않은 글에 「없었어요」라고 말하지 않는다)
  if (unchecked) audit.unchecked = true;
  // 이 화면은 페이지를 읽지 않는다. 주소만 적고 설명이 없으면 그 사실과 할 일을 알린다
  if (clean(pageUrl, AUDIT_LIMITS.url) && unchecked) audit.fetchNote = AUDIT_UNREAD_NOTE;
  return audit;
}

const EMAIL = /^[^\s@,;<>"'()[\]\\]+@[^\s@,;<>"'()[\]\\]+\.[^\s@,;<>"'()[\]\\]+$/;

/** 주소 칸: 비면 ''. 「www.…」처럼 앞머리가 없으면 https://를 붙이고, http(s)가 아니거나 계정 정보가 들었으면 null. */
export function cleanPageUrl(raw) {
  const v = clean(raw, AUDIT_LIMITS.url);
  if (!v) return '';
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(candidate);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || !u.hostname.includes('.')) return null;
    return u.href;
  } catch { return null; }
}

/** 진단서 칸 정리와 검사. 문제가 있으면 { ok:false, field, message }, 아니면 { ok:true, form }. */
export function checkAuditForm(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const productName = clean(r.productName, AUDIT_LIMITS.name);
  const productText = typeof r.productText === 'string' ? r.productText.replace(CONTROL, ' ').trim().slice(0, AUDIT_LIMITS.text) : '';
  const pageUrl = cleanPageUrl(r.pageUrl);
  const email = clean(r.email, AUDIT_LIMITS.email);
  const marketingConsent = r.marketingConsent === true;
  const website = clean(r.website, 200);
  if (!productName) return { ok: false, field: 'productName', message: '제품이나 매장 이름을 적어 주세요.' };
  if (pageUrl === null) return { ok: false, field: 'pageUrl', message: '판매 페이지 주소를 다시 확인해 주세요. https://로 시작하는 주소를 그대로 붙여 넣으시면 됩니다.' };
  if (!pageUrl && !productText) return { ok: false, field: 'productText', message: '판매 페이지 주소나 제품 설명 가운데 하나는 적어 주세요.' };
  if (marketingConsent && !EMAIL.test(email)) return { ok: false, field: 'email', message: '진단서를 받으실 이메일 주소를 다시 확인해 주세요.' };
  if (email && !marketingConsent) return { ok: false, field: 'consent', message: '메일로 받으시려면 아래 선택 칸에 체크해 주세요. 메일 없이 보시려면 이메일 칸을 비워 주세요.' };
  return { ok: true, form: { productName, productText, pageUrl, email: marketingConsent ? email : '', marketingConsent, website } };
}

/** 서버에 보낼 몸통: 서버가 받는 일곱 칸만. 이메일은 체크했을 때만 싣는다. */
export function auditRequestBody(form, pick = {}) {
  return {
    productName: form.productName,
    industry: auditIndustryOf(pick, `${form.productName}\n${form.productText}`),
    pageUrl: form.pageUrl,
    productText: form.productText,
    email: form.marketingConsent ? form.email : '',
    marketingConsent: form.marketingConsent === true,
    website: form.website || '',
  };
}

/** 서버 답 다듬기: 강점 · 조심할 표현 · 첫 3초가 갖춰졌을 때만 쓰고, 아니면 null(이 화면의 진단서로 대신한다). 면책 고지는 늘 이 화면의 문장이다. */
export function normalizeServerAudit(json) {
  if (!json || typeof json !== 'object' || json.ok !== true) return null;
  const a = json.audit;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const strengths = (Array.isArray(a.strengths) ? a.strengths : [])
    .map((s) => clean(typeof s === 'string' ? s : s?.text, 160)).filter(Boolean).slice(0, 3);
  const risks = (Array.isArray(a.risks) ? a.risks : [])
    .map((x) => (typeof x === 'string' ? { word: clean(x, 40), found: '', why: '', suggest: '' }
      : { word: clean(x?.word, 40), found: clean(x?.found, 30), why: clean(x?.why, 200), suggest: clean(x?.suggest, 200) }))
    .filter((x) => x.word).slice(0, 5);
  const hooks = (Array.isArray(a.hooks) ? a.hooks : [])
    .map((x, i) => (typeof x === 'string' ? { type: HOOK_TYPES[i] || 'empathy', line: clean(x, 200) }
      : { type: HOOK_TYPES.includes(x?.type) ? x.type : HOOK_TYPES[i] || 'empathy', line: clean(x?.line, 200) }))
    .filter((x) => x.line).slice(0, 3);
  if (strengths.length < 1 || hooks.length < 1) return null;
  const kind = own(AUDIT_INDUSTRIES, a.industry) ? a.industry : 'brand';
  const out = {
    version: 1, source: 'server', productName: clean(a.productName, AUDIT_LIMITS.name), industry: kind, industryLabel: AUDIT_INDUSTRIES[kind],
    strengths, risks, hooks, summary: clean(a.summary, 300), disclaimer: AUDIT_DISCLAIMER,
  };
  if (clean(a.fetchNote, 200)) out.fetchNote = clean(a.fetchNote, 200);
  if (a.unchecked === true) out.unchecked = true;
  if (json.mailed === true) out.mailed = true;
  return out;
}

/** 진단서 신청 결과 정리: 서버 답이 없으면 이 화면의 진단서로 대신하고, 메일을 신청했는데 보내지 못했으면 그 사실을 표시한다 */
export function settleAudit(server, form = {}, pick = {}) {
  const result = server || buildLocalAudit({ ...form, industry: auditIndustryOf(pick, `${form.productName || ''}\n${form.productText || ''}`) });
  if (form.marketingConsent === true && result.mailed !== true) return { ...result, mailFailed: true };
  return result;
}

/** 진단서 칸의 처음 값(처음부터를 누르면 이 값으로 모두 비운다) */
export function freshAuditState() {
  return { draft: { productName: '', pageUrl: '', productText: '', email: '', marketingConsent: false, website: '' }, result: null, busy: false, error: null };
}

/** 갈래나 업종이 바뀌면 받은 진단서와 오류를 지운다(이전 업종의 진단서가 새 업종 준비 메모와 섞이지 않게). 적던 칸은 그대로 둔다 */
export function auditAfterPick(audit, before = {}, after = {}) {
  if (before.cat === after.cat && before.ind === after.ind) return { audit, reset: false };
  return { audit: { ...audit, result: null, error: null, busy: false }, reset: true };
}

/** 주의할 광고 표현 칸의 글 줄: 점검하지 않았으면 그렇다고, 찾지 못했으면 없었다고 */
export function auditRiskLines(audit) {
  if (audit.risks.length) return audit.risks.map((r) => `- ${r.word}${r.found && r.found !== r.word ? `(적힌 말: ${r.found})` : ''}: ${[r.why, r.suggest].filter(Boolean).join(' ')}`);
  return [`- ${audit.unchecked ? AUDIT_UNCHECKED_LINE : AUDIT_NONE_LINE}`];
}

/** 복사해 쓰는 진단서 글 */
export function auditText(audit) {
  const title = audit.productName ? `${audit.productName} 광고 진단서` : '광고 진단서';
  const lines = [
    title,
    ...(audit.summary ? [audit.summary] : []),
    '',
    '소비자가 끌릴 핵심 매력',
    ...audit.strengths.map((s, i) => `${i + 1}. ${s}`),
    '',
    '주의할 광고 표현 점검',
    ...auditRiskLines(audit),
    '',
    '첫 3초 도입부',
    ...audit.hooks.map((h) => `- ${HOOK_LABELS[h.type] || '도입부'}: ${h.line}`),
    ...(audit.fetchNote ? ['', audit.fetchNote] : []),
    '',
    audit.disclaimer,
  ];
  return lines.join('\n');
}
