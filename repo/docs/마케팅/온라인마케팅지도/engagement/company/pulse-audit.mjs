import {createHash,randomUUID} from 'node:crypto'; import {gunzipSync,inflateSync,brotliDecompressSync} from 'node:zlib';
import {lookup as dnsLookup} from 'node:dns';
import {isIP} from 'node:net';
import http from 'node:http';
import https from 'node:https';

// 「내 제품 광고 진단서 1장」(2026-12-07 Track 1 아이디어 ①).
// 1) buildProductAudit: 외부 AI 키 없이 제품 이름 · 설명 · 페이지 글에서 강점 셋, 업종별로 조심할 표현, 첫 3초 도입부 세 가지를 0.1초 안에 만든다(순수 함수).
// 2) fetchPublicPageText: 손님이 적은 공개 상품 페이지를 SSRF 없이 읽는다 — http(s)만, 계정 정보가 든 주소 거절, 해석된 모든 IP가 공인 주소일 때만,
//    연결도 검사를 통과한 그 IP로만 한다(DNS 재바인딩 방지). 리다이렉트는 손으로 세 홉까지 같은 검사, 5초 · 1MB 상한. 차단(403 · 429 · 시간 초과)은 던지지 않고 note로 돌린다.
// 3) createPulseAuditService: 공개 무료 진단 POST /pulse/api/free-audit의 몸통(문턱 · 허니팟 · 동의한 연락처만 90일 보관). 결과는 화면으로만 돌려주고 공개 경로는 메일을 보내지 않는다.
// 서버 모듈이라 public/pulse-app을 가져오지 않는다(deploy-static-swap.test.mjs).

export const AUDIT_DISCLAIMER='이 진단서는 광고 기획을 돕기 위한 사전 참고용이며 법률 자문이 아닙니다.';
export const AUDIT_FETCH_NOTE='페이지 자동 읽기가 제한되어 입력하신 설명 기준으로 진단했습니다.';
// 페이지는 열렸지만(HTTP 200) 글을 하나도 읽지 못했고 손님 설명도 없을 때(GB2): 「주의 표현이 없었다」는 거짓 안심 대신 이 안내를 붙인다.
export const AUDIT_UNREAD_NOTE='판매 페이지를 자동으로 읽지 못해 표현 점검을 마치지 못했습니다. 제품 설명 3~5줄을 함께 넣어 다시 확인해 주세요.';
/* GC5(v3): 페이지가 커서 일부만 읽었을 때. */ export const AUDIT_PARTIAL_NOTE='페이지 일부만 읽어 표현 점검을 마치지 못했습니다. 제품 설명 3~5줄을 아래 칸에 붙여 넣어 다시 확인해 주세요.';
export const AUDIT_LIMITS=Object.freeze({perHour:10,perDay:30,allPerDay:1500,mailsPerDay:20,leadDays:90,leads:2000,leadsPerDay:100,fetchMs:5000,dnsMs:5000,fetchBytes:1024*1024,redirects:3,textChars:20000});
export const AUDIT_INDUSTRIES=Object.freeze({beauty:'화장품',food:'식품',health:'건강기능식품',living:'생활용품',digital:'책 · 강의 · 디지털 상품',fashion:'패션',app:'앱 · 서비스',place:'매장',brand:'브랜드'});
const INDUSTRY_ALIAS={책:'digital',전자책:'digital',강의:'digital','디지털 상품':'digital','책 · 강의 · 디지털 상품':'digital',화장품:'beauty',뷰티:'beauty',식품:'food',음식:'food',건기식:'health',건강기능식품:'health',생활:'living',생활용품:'living',패션:'fashion',의류:'fashion',옷:'fashion',앱:'app',서비스:'app',매장:'place',가게:'place',브랜드:'brand'};
export const HOOK_TYPES=Object.freeze(['empathy','visual','twist']);
export const HOOK_LABELS=Object.freeze({empathy:'공감형',visual:'시각 임팩트형',twist:'호기심 반전형'});

const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean=(value,max)=>typeof value==='string'?value.replace(CONTROL,' ').replace(/\s+/g,' ').trim().slice(0,max).trim():'';
// 줄은 남기는 다듬기(설명 · 페이지 글 — 줄이 문장 경계라 강점을 고를 때 쓴다).
const cleanLines=(value,max)=>typeof value==='string'?value.replace(CONTROL,' ').replace(/\r\n?/g,'\n').replace(/[^\S\n]+/g,' ').replace(/ *\n[\s]*/g,'\n').trim().slice(0,max).trim():'';
/* 별칭은 자기 칸만 읽는다(CC2) — 「constructor」 · 「__proto__」 같은 이름이 함수 · 객체로 빠지지 않고 brand로 떨어진다. */ export const auditIndustry=value=>{const raw=clean(value,20);return Object.hasOwn(AUDIT_INDUSTRIES,raw)?raw:Object.hasOwn(INDUSTRY_ALIAS,raw)?INDUSTRY_ALIAS[raw]:'brand';};

// 업종별로 광고에서 조심할 표현(식품표시광고법 · 화장품법 · 표시광고법이 문제 삼는 꼴). 근거가 있으면 쓸 수 있는 말도 있어 「조심」으로만 알린다.
const COMMON_RISKS=[
  [/최고|최상급|최강|넘버\s?원|(?<![a-z0-9])no\.?\s?1(?!\d)|(?<!\d)1위/i,'최고 · 1위','순위나 최상급 표현은 객관적인 근거(조사 기관 · 기간)를 함께 밝혀야 합니다.','「많이 찾는」, 「다시 찾는」처럼 근거 없이도 맞는 말로 바꿔 보세요.'],
  [/최초|유일|세계\s?최초|국내\s?최초|단\s?하나/,'최초 · 유일','최초 · 유일은 사실이어도 근거를 요구받기 쉽습니다.','무엇이 다른지 구체적으로 보여 주는 장면으로 대신해 보세요.'],
  [/100\s?%|백\s?퍼센트|완벽|무조건|절대/,'100% · 완벽','단정하는 표현은 소비자를 오인하게 한다고 볼 수 있습니다.','「꼼꼼하게」, 「한 번 더 확인한」처럼 과정을 말해 보세요.'],
  [/보장|보증|책임\s?환불/,'보장','효과를 보장한다는 말은 조건과 근거를 함께 밝혀야 합니다.','보장 대신 실제 사용 장면을 보여 주세요.'],
  [/부작용\s?(없|0)|무해|전혀\s?해롭지/,'부작용 없음','부작용이 없다는 말은 근거가 있어도 쓰기 어려운 표현입니다.','성분이나 만드는 과정을 사실대로 보여 주세요.'],
];
const INDUSTRY_RISKS={
  beauty:[
    [/치료|치유|완치|처방/,'치료 · 처방','화장품은 질병을 치료한다고 광고할 수 없습니다.','「촉촉하게」, 「매끈하게」처럼 사용감을 말해 보세요.'],
    [/재생|세포|줄기\s?세포|dna/i,'재생 · 세포','피부 재생 · 세포 표현은 의약품처럼 보일 수 있습니다.','바르는 순간의 질감과 마무리를 보여 주세요.'],
    [/아토피|여드름|염증|피부염|탈모\s?(치료|방지)/,'피부 질환 이름','질환 이름을 넣으면 의약품 오인 광고가 될 수 있습니다.','질환 대신 「민감한 날에도 순하게」처럼 써 보세요.'],
    [/미백|주름\s?(개선|제거)|자외선\s?차단/,'기능성 표현','미백 · 주름 개선은 기능성 화장품 심사 또는 보고를 마친 제품만 쓸 수 있습니다.','심사를 받았다면 그 내용 그대로, 아니라면 빼 주세요.'],
    [/항균|살균|소독/,'항균 · 살균','화장품에 항균 · 살균을 내세우면 의약외품처럼 보일 수 있습니다.','깨끗한 사용감을 장면으로 보여 주세요.'],
    [/피부과\s?(추천|전문의|의사)|피부\s?전문의/,'피부과 추천','의사 · 병원이 추천하는 것처럼 보이는 표현은 화장품 광고에 쓸 수 없습니다.','실제 사용 장면과 사용감으로 대신해 보세요.'],
  ],
  food:[
    [/치료|예방|완치|항암|처방/,'질병 예방 · 치료','일반 식품은 질병을 예방하거나 고친다고 광고할 수 없습니다.','맛, 식감, 먹는 상황을 보여 주세요.'],
    [/다이어트|살\s?빠|체지방|칼로리\s?(태|연소)|붓기\s?(빠|제거)/,'다이어트 효과','일반 식품의 체중 감량 표현은 허위 · 과장 광고로 볼 수 있습니다.','「가볍게 한 끼」처럼 먹는 방식을 말해 보세요.'],
    [/면역|혈당|혈압|콜레스테롤|간\s?건강|장\s?건강/,'건강 기능 표현','건강 기능은 인정받은 건강기능식품만 말할 수 있습니다.','원재료와 만드는 과정을 보여 주세요.'],
    [/디톡스|해독|독소|숙취\s?해소/,'해독 · 숙취','해독 · 숙취 해소는 근거 자료가 있어야 쓸 수 있습니다.','근거가 없으면 빼고 맛과 상황으로 이어 가세요.'],
    [/피로\s?(회복|해소|개선)|갈증\s?해소|원기\s?회복|활력\s?(증진|회복)/,'피로 회복 · 갈증 해소','피로 회복 · 갈증 해소 같은 효능은 일반 식품이 내세우기 어려운 표현입니다.','마시는 순간의 시원함이나 먹는 상황으로 보여 주세요.'],
  ],
  health:[
    [/치료|예방|완치|특효|기적|즉효/,'치료 · 특효','건강기능식품도 질병을 예방하거나 고친다고 광고할 수 없습니다.','인정받은 기능성 문구 그대로만 써 주세요.'],
    [/의사|약사|전문가|교수|박사/,'전문가 추천','전문가가 추천하는 것처럼 보이는 연출은 쓸 수 없습니다.','실제 섭취 장면과 인정받은 문구로 대신해 보세요.'],
    [/약효|의약품|약처럼|먹는\s?약/,'의약품 오인','의약품처럼 보이는 표현은 쓸 수 없습니다.','「건강기능식품」임을 분명히 보여 주세요.'],
    [/심의|인증/,'심의 · 인증','심의를 받은 문구만 써야 하고, 인증 표시는 사실 그대로여야 합니다.','심의 결과서 문구와 똑같이 맞춰 주세요.'],
  ],
  living:[
    [/99\.9\s?%|항균|살균|바이러스|세균\s?(제거|차단)/,'살균 · 항균 수치','살균 · 항균 수치는 시험 성적서와 조건을 함께 밝혀야 합니다.','시험 조건을 자막으로 붙이거나 사용 장면으로 대신해 보세요.'],
    [/무독성|무해|인체\s?무해|유해\s?물질\s?(0|제로|없)/,'무독성 · 무해','무독성 · 무해는 근거가 있어도 오해를 사기 쉬운 표현입니다.','어떤 성분을 뺐는지 사실대로 말해 보세요.'],
    [/친환경|에코|탄소\s?중립/,'친환경','친환경 표현은 어떤 점이 친환경인지 구체적인 근거가 필요합니다.','재질이나 포장을 구체적으로 보여 주세요.'],
  ],
  fashion:[
    [/명품\s?(급|스타일)|하이엔드\s?급|정품\s?급|레플리카/,'명품 · 정품급','다른 브랜드를 떠올리게 하는 표현은 상표 문제가 생길 수 있습니다.','소재와 만듦새를 가까이서 보여 주세요.'],
    [/최저가|역대\s?최저/,'최저가','최저가는 비교 기준이 분명해야 합니다.','가격 대신 입는 상황을 보여 주세요.'],
    [/체형\s?보정|키\s?(커|크)|날씬해/,'체형 효과','체형이 바뀐다는 말은 과장으로 볼 수 있습니다.','입은 실루엣을 그대로 보여 주세요.'],
  ],
  digital:[
    [/합격\s?보장|(점수|성적)\s?(보장|상승\s?보장)|100\s?%\s?합격/,'합격 보장','합격이나 성적을 보장한다는 말은 객관적인 근거가 없으면 과장 광고로 볼 수 있습니다.','배우는 과정과 만든 결과물을 그대로 보여 주세요.'],
    [/수익\s?보장|원금\s?보장|확정\s?수익|무조건\s?수익|자동\s?수익|월\s?[\d,]+\s?만\s?원\s?(수익|벌|보장)/,'수익 보장','얼마를 벌게 된다는 말은 근거를 요구받기 쉽습니다.','보고 나서 무엇을 할 수 있게 되는지 보여 주세요.'],
    [/베스트\s?셀러|판매\s?1위/,'베스트셀러','베스트셀러와 판매 순위는 기준(서점 · 기간)을 함께 밝혀야 합니다.','실제 쪽을 넘겨 보이는 장면으로 대신해 보세요.'],
    [/평생\s?(소장|이용|수강|무료)/,'평생 이용','평생이라는 말은 이용 조건을 함께 밝혀야 합니다.','이용 기간을 자막으로 정확히 적어 주세요.'],
  ],
  app:[
    [/수익\s?보장|원금\s?보장|확정\s?수익|무조건\s?수익|자동\s?수익/,'수익 보장','수익을 보장하는 표현은 금융 광고 규제에 걸릴 수 있습니다.','기능을 쓰는 화면을 그대로 보여 주세요.'],
    [/평생\s?무료|완전\s?무료/,'무료 조건','무료라면 조건(기간 · 유료 전환)을 함께 밝혀야 합니다.','무료 범위를 자막으로 정확히 적어 주세요.'],
    [/다운로드\s?1위|앱\s?1위/,'다운로드 순위','순위는 기준(스토어 · 날짜)을 함께 밝혀야 합니다.','순위 대신 쓰는 장면을 보여 주세요.'],
  ],
  place:[
    [/원조|맛집\s?1위|최고\s?맛집|예약\s?1위/,'원조 · 1위','원조나 순위는 근거가 없으면 과장 광고가 될 수 있습니다.','대표 메뉴가 나오는 순간을 보여 주세요.'],
    [/최저가|가장\s?싼/,'최저가','최저가는 비교 기준이 분명해야 합니다.','가격보다 분위기와 메뉴로 이어 가세요.'],
    [/미쉐린|블루\s?리본/,'외부 평가','외부 평가는 받은 해와 이름을 정확히 밝혀야 합니다.','사실 그대로만 자막으로 넣어 주세요.'],
  ],
  brand:[
    [/업계\s?1위|국가\s?대표|공식\s?(지정|인증)/,'1위 · 공식','순위 · 공식 표현은 근거를 밝혀야 합니다.','브랜드가 지켜 온 기준을 장면으로 보여 주세요.'],
  ],
};
// 업종마다 첫 3초에 꺼낼 고민 · 보여 줄 장면 · 뒤집을 생각.
const HOOK_SEEDS={
  beauty:{pain:'오후만 되면 무너지는 화장',show:'손등에 바르는 순간의 질감',myth:'순하면 오래 안 간다'},
  food:{pain:'오늘도 뭐 먹을지 고민되는 저녁',show:'한입 베어 무는 순간의 소리',myth:'간편하면 맛이 덜하다'},
  health:{pain:'챙겨 먹으려다 매번 잊는 아침',show:'하루 루틴 속 한 장면',myth:'챙겨 먹기는 번거롭다'},
  living:{pain:'매일 하는데 늘 귀찮은 집안일',show:'전과 후가 한 화면에 갈리는 순간',myth:'좋은 건 다 비싸다'},
  fashion:{pain:'옷장 앞에서 10분째 고민하는 아침',show:'걸음마다 흔들리는 실루엣',myth:'편한 옷은 멋이 없다'},
  digital:{pain:'사 두고 몇 장 못 넘긴 책',show:'쪽을 넘기자마자 그대로 따라 하는 손',myth:'혼자 배우면 오래 걸린다'},
  app:{pain:'할 일은 많은데 손이 모자란 하루',show:'버튼 하나로 끝나는 화면',myth:'새 앱은 배우기 어렵다'},
  place:{pain:'어디 갈지 정하지 못한 주말',show:'문을 여는 순간 보이는 풍경',myth:'근처엔 갈 데가 없다'},
  brand:{pain:'비슷비슷해서 고르기 어려운 순간',show:'로고가 드러나는 마지막 한 컷',myth:'다 거기서 거기다'},
};
const STRENGTH_DEFAULTS={
  beauty:['바르는 순간의 질감을 가까이서 보여 줄 수 있습니다','하루 중 쓰는 때(아침 · 외출 전)를 정해 이야기로 만들기 좋습니다','패키지와 색을 첫 화면에 크게 걸 수 있습니다'],
  food:['먹는 순간의 소리와 김으로 맛을 전할 수 있습니다','먹는 상황(혼밥 · 야식 · 캠핑)을 하나 정해 공감을 끌어낼 수 있습니다','원재료와 만드는 과정을 짧게 보여 주기 좋습니다'],
  health:['매일 챙기는 루틴 한 장면으로 꾸준함을 보여 줄 수 있습니다','먹는 방법이 간단하면 그 자체가 장면이 됩니다','인정받은 기능성 문구를 자막으로 정확히 넣을 수 있습니다'],
  living:['쓰기 전과 뒤를 한 화면에 나란히 보여 주기 좋습니다','손이 덜 가는 순간을 장면으로 보여 줄 수 있습니다','집 안 어디에 두는지 자연스럽게 보여 줄 수 있습니다'],
  fashion:['걷고 앉는 움직임으로 핏을 보여 줄 수 있습니다','소재를 가까이 비춰 만듦새를 전할 수 있습니다','하나로 여러 차림을 만드는 구성을 보여 주기 좋습니다'],
  digital:['실제 쪽이나 강의 화면을 그대로 보여 줄 수 있습니다','보기 전과 해 본 뒤의 차이를 장면으로 만들기 좋습니다','어디서든 바로 펴 보는 순간을 보여 줄 수 있습니다'],
  app:['핵심 기능을 화면 녹화 한 컷으로 보여 줄 수 있습니다','쓰기 전 불편과 쓴 뒤의 편함을 대비하기 좋습니다','처음 켜서 끝내기까지의 짧은 시간을 숫자로 보여 줄 수 있습니다'],
  place:['문을 열고 들어서는 첫 장면으로 분위기를 전할 수 있습니다','대표 메뉴나 서비스가 나오는 순간을 보여 주기 좋습니다','찾아오는 길과 시간대를 이야기로 만들 수 있습니다'],
  brand:['브랜드가 지켜 온 기준 하나를 장면으로 만들 수 있습니다','같은 모델과 색으로 이어 가면 기억에 남기 쉽습니다','마지막 화면의 로고와 한 줄로 정리하기 좋습니다'],
};
const BENEFIT=/편하|간편|빠르|빨리|오래|가볍|부드럽|촉촉|바삭|쫄깃|신선|국내산|수제|유기농|무첨가|저당|한\s?번에|간단|깔끔|산뜻|든든|고소|진한|은은|넉넉|튼튼|가성비|휴대|접이|세척|분리|대용량|소량|맞춤|직접|당일|매일|하루|초간단|1분|3분|5분|\d+\s?(?:g|kg|ml|L|개|겹|시간|분|일|가지|%|도|cm|mm)/i;
/* 불편 · 단점을 말하는 문장(GC9)은 강점 후보에서 뺀다 — 「세척이 불편하고 오래 걸려요」가 「세척 · 오래」로 강점이 되지 않게. */ /* 사용상 주의 · 손상 문맥(GC7 v3)도 뺀다. */ const NEGATIVE=/주의|피해|금지|휘어|변형|손상|파손|고장|불편|어렵|오래\s*걸|아쉽|별로|단점|안\s*좋|힘들|복잡|부족|느리|비싸|무겁|최악|실망|하지\s*마|마세요|삼가|피하(?!지방)|넣지\s*마|사용\s*금지|불가(?!리아|피)|주의사항/; /* GA9(v4-r2): 「불가리아산」 · 「피하지방」은 금지 · 단점이 아니다. */ /* 메타 문장(GC6 v4) — 리뷰 수 · 할부 · 배송 · 날짜만 있는 줄은 강점이 아니다. */ const META_NOISE=/(?:리뷰|후기|평점|할부|무이자|택배|영업일|고객센터|교환|반품|환불|20\d{2}년\s*\d{1,2}월\s*\d{1,2}일)/; const splitSentences=text=>String(text||'').split(/(?<=[.!?。…])\s+|[\n\r]+|\s*[·•|/]\s*|(?<=요)\s+|(?<=다)\s+/).map(item=>clean(item,120)).filter(item=>item.length>=6&&item.length<=90);
// 받침에 맞는 조사. 「으로/로」는 ㄹ 받침(가 · 숫자 1 · 7 · 8 · 영문 l)에도 「로」를 쓴다(CB4: 올리브 오일로).
const josa=(word,pair)=>{const last=String(word).trim().slice(-1),code=last.charCodeAt(0)-0xac00,hangul=code>=0&&code<=11171;const batchim=hangul?code%28!==0:/[0-9a-zA-Z]/.test(last)?/[013678lmnr]$/i.test(last):false;
  if(pair[0]==='으로'&&batchim&&(hangul?code%28===8:/[178l]$/i.test(last)))return pair[1];return batchim?pair[0]:pair[1];};

function risksIn(text,industry){
  const out=[],seen=new Set();
  for(const [pattern,word,why,suggest] of [...(INDUSTRY_RISKS[industry]||[]),...COMMON_RISKS]){
    const match=text.match(pattern);if(!match||seen.has(word))continue;
    seen.add(word);out.push({word,found:clean(match[0],30),why,suggest});
    if(out.length>=5)break;
  }
  return out;
}
function strengthsIn(texts,industry,riskWords){
  const scored=[];
  for(const sentence of texts.flatMap(splitSentences)){
    if(NEGATIVE.test(sentence)||META_NOISE.test(sentence)||INDUSTRY_RISKS[industry]?.some(([pattern])=>pattern.test(sentence))||COMMON_RISKS.some(([pattern])=>pattern.test(sentence)))continue;
    let score=0;if(BENEFIT.test(sentence))score+=3;if(/\d/.test(sentence))score+=1;if(sentence.length>=12&&sentence.length<=60)score+=1;if(/[?？]$/.test(sentence))score-=2;
    /* 긍정 표현(BENEFIT)이 있는 문장만 강점 후보다(GC7 v3) — 길이 · 숫자 점수만으로 뽑히지 않게. */ if(score>=3&&!scored.some(item=>item.text===sentence))scored.push({text:sentence,score});
  }
  const picked=scored.sort((a,b)=>b.score-a.score).slice(0,3).map(item=>item.text),found=picked.length;
  for(const line of STRENGTH_DEFAULTS[industry]||STRENGTH_DEFAULTS.brand){if(picked.length>=3)break;if(!picked.includes(line))picked.push(line);}
  return {strengths:picked.slice(0,3),found:picked.slice(0,Math.min(found,3))};
}
// found: 손님 글 · 페이지에서 실제로 뽑은 강점만(업종 기본 문장은 자막 인용에 쓰지 않는다 — CB5).
function hooksFor(product,industry,found){
  const seed=HOOK_SEEDS[industry]||HOOK_SEEDS.brand,name=product||'이 제품';
  const first=clean(found[0]||'',60).replace(/[.!。]+$/,''),point=first.length<=32?first:'';
  return [
    {type:'empathy',line:`「${seed.pain}, 저만 그런가요?」 공감하는 한마디로 시작해 ${name}${josa(name,['을','를'])} 꺼냅니다.`},
    {type:'visual',line:`${seed.show}${josa(seed.show,['을','를'])} 화면 가득 말없이 보여 주고${point?`, 「${point}」 한 줄을 자막으로 얹습니다.`:' 제품 이름은 마지막에 얹습니다.'}`},
    {type:'twist',line:`「${seed.myth}고 생각했다면, 3초만요.」 짧게 뒤집고 ${name}${josa(name,['으로','로'])} 답합니다.`},
  ];
}
// 제품 이름 · 업종 · 설명 · 페이지 글로 진단서 한 장. 같은 입력이면 늘 같은 결과다(시험 · 캐시 가능).
// 점검할 글(손님 설명 · 페이지 글)이 하나도 없으면 unchecked — 「조심할 표현이 없었다」고 하지 않고, 업종 기본 문장을 찾은 강점처럼 내지 않는다(GB2).
export function buildProductAudit({productName='',industry='',productText='',pageText='',pageUrl='',fetchNote='',unchecked=false,partial=false}={}){
  const product=clean(productName,60),kind=auditIndustry(industry),own=cleanLines(productText,4000),rawPage=cleanLines(pageText,Infinity),pageOver=rawPage.length>AUDIT_LIMITS.textChars,page=rawPage.slice(0,AUDIT_LIMITS.textChars).trim(),isPartial=partial===true||pageOver,note=clean(fetchNote,200)||(isPartial?AUDIT_PARTIAL_NOTE:''),all=`${product}\n${own}\n${page}`;
  const empty=unchecked===true||!own&&!page;
  const risks=risksIn(all,kind),picked=strengthsIn([own,page],kind,risks.map(item=>item.word)),strengths=empty?[]:picked.strengths,hooks=hooksFor(product,kind,empty?[]:picked.found);
  const summary=empty?(risks.length?`제품 이름에서 주의할 광고 표현 ${risks.length}가지가 확인되었지만, 설명 글이 없어 표현 점검을 마치지 못했습니다. 제품 설명 3~5줄을 붙여 넣으면 전체를 함께 확인합니다.`:'설명이 비어 있어 표현 점검을 진행하지 못했습니다. 제품 설명 3~5줄을 붙여 넣어 다시 확인해 주세요.'):isPartial?(risks.length?`핵심 매력 ${strengths.length}가지와 주의할 광고 표현 ${risks.length}가지를 찾았습니다. 페이지 일부만 읽어 다른 표현이 더 있을 수 있습니다.`:`핵심 매력 ${strengths.length}가지를 찾았습니다. 페이지 일부만 읽어 표현 점검을 마치지 못했습니다.`):risks.length?`핵심 매력 ${strengths.length}가지와 주의할 광고 표현 ${risks.length}가지를 찾았습니다. 첫 3초는 세 가지 방향으로 시작할 수 있습니다.`:`핵심 매력 ${strengths.length}가지를 찾았고 주의할 광고 표현은 발견되지 않았습니다. 첫 3초는 세 가지 방향으로 시작할 수 있습니다.`;
  let url='';try{const parsed=new URL(clean(pageUrl,1000));if(['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password)url=parsed.href;}catch{}
  return {version:1,source:'auto',productName:product,industry:kind,industryLabel:AUDIT_INDUSTRIES[kind],strengths,risks,hooks,summary,disclaimer:AUDIT_DISCLAIMER,...(url?{pageUrl:url}:{}),...(note?{fetchNote:note}:{}),...(empty||isPartial?{unchecked:true}:{})};
}
// 직원 · 자동화가 올린 진단서(request_audit — AI 정밀판). 강점 셋 · 주의 다섯 · 첫 3초 셋, 면책 고지는 늘 서버 문장.
/* GA27 · GA28 · GA4 · GA11(v4-r2): 손님 방에 보이는 칸이라 서버도 tools/PULSE의뢰.js 진단서만과 같은 기준으로 연락처를 지우고 단정을 거른다(신뢰 경계).
   대표번호(1588-1234)는 숫자 바로 뒤에 붙은 단위만 수치로 보고, risks.why는 문장마다 인용 부호 밖의 안전 · 합법 단정만 버린다. */
const AUDIT_ASSERT=/법적\s*(으로)?\s*(문제[가은는도]?\s*(없|안\s*됨|되지\s*않)|안전|괜찮)|100\s*%\s*(보장|안전|합법)|완벽(하게|히)?\s*(보장|합법)|무조건\s*(안전|합법|통과)|심의\s*(통과\s*)?보장|100%\s*guarante|legally\s*safe|guaranteed\s*results/i;
const AUDIT_SAFE_ASSERT=/법적\s*(으로)?\s*(문제[가은는도]?\s*(없|안\s*됨|되지\s*않)|안전|괜찮)|완벽(하게|히)?\s*합법|무조건\s*(안전|합법|통과)|심의\s*(통과\s*)?보장|legally\s*safe|guaranteed\s*results/i,AUDIT_WARN=/단정하면\s*안|단정하지\s*마|라고\s*쓰지\s*마|다고\s*쓰지\s*마/,AUDIT_QUOTED=/[「"'‘“][^」"'’”]{1,40}[」"'’”]/g;
const AUDIT_PHONE=/(?<!\d)(?:\+?82[\s.-]*\(?0?\)?|\(?0)(?:1[016789]|2|[3-6]\d|50\d?|70|80)\)?[\s.-]*\d{3,4}[\s.-]*\d{4}(?!\d)|(?<!\d)\+[1-9]\d{0,2}[\s.-]*(?:\(\d{1,4}\)|\d{1,4})[\s.-]*\d{2,4}[\s.-]*\d{3,4}(?!\d)|(?<!\d)1[568]\d{2}[\s.-]\d{4}(?!\d|\s*(?:mAh|Wh|kW|mL|ml|mg|kg|cm|mm|km|Hz|[WVAgL])(?![A-Za-z])|(?:시간|개월|원|개|장|명|건|회|년|월(?!요일)|일(?!요일)|시|분|초|%|배))|(?<!\d)1[568]\d{2}\d{4}(?!\d|\s*(?:mAh|Wh|kW|mL|ml|mg|kg|cm|mm|km|Hz|[WVAgL])(?![A-Za-z])|\s*(?:시간|개월|원|개|장|명|건|회|년|월(?!요일)|일(?!요일)|시|분|초|%|배))/g;
const withoutContact=value=>typeof value==='string'?value.replace(/[‐-―−﹘﹣－]/g,'-').replace(/[０-９]/g,digit=>String.fromCharCode(digit.charCodeAt(0)-0xFEE0)).replace(/\S*@\S*/g,' ').replace(/(?:https?:\/\/|www\.)\S*/gi,' ').replace(/[A-Za-z0-9][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)*\.(?:kr|com|net|org|co|io|me|shop|store|site|xyz|kim)\b\S*/gi,' ').replace(AUDIT_PHONE,' '):value;
const auditText=(value,max)=>clean(withoutContact(value),max),auditLine=(value,max)=>{const line=auditText(value,max);return AUDIT_ASSERT.test(line)?'':line;};
const auditWhy=(value,max)=>auditText(value,max).split(/(?<=[.!?。])\s+/).filter(sentence=>sentence&&!(AUDIT_SAFE_ASSERT.test(sentence.replace(AUDIT_QUOTED,' '))&&!AUDIT_WARN.test(sentence))).join(' ').trim();
export function normalizeAuditCard(input,{source='ai',at='',by='',manual=false}={}){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Object.assign(new Error('진단서 항목을 확인해 주세요.'),{status:400});
  const list=(value,max)=>{if(value===undefined)return [];if(!Array.isArray(value)||value.length>max*2)throw Object.assign(new Error('진단서 항목을 확인해 주세요.'),{status:400});return value;};
  const strengths=list(input.strengths,3).map(item=>auditLine(typeof item==='string'?item:item?.text,160)).filter(Boolean).slice(0,3);
  const risks=list(input.risks,5).map(item=>typeof item==='string'?{word:auditText(item,40),why:'',suggest:''}:{word:auditText(item?.word,40),...(auditText(item?.found,30)?{found:auditText(item.found,30)}:{}),why:auditWhy(item?.why,200),suggest:auditLine(item?.suggest,200)}).filter(item=>item.word).slice(0,5);
  const hooks=list(input.hooks,3).map((item,index)=>typeof item==='string'?{type:HOOK_TYPES[index]||'empathy',line:auditLine(item,200)}:{type:HOOK_TYPES.includes(item?.type)?item.type:HOOK_TYPES[index]||'empathy',line:auditLine(item?.line,200)}).filter(item=>item.line).slice(0,3);
  if(!strengths.length&&!risks.length&&!hooks.length)throw Object.assign(new Error('진단서에 핵심 매력 · 주의할 광고 표현 · 첫 3초 가운데 하나는 있어야 합니다.'),{status:400});
  const kind=input.industry?auditIndustry(input.industry):'';
  return {version:1,source,...(manual===true?{manual:true}:{}),...(clean(input.productName,60)?{productName:clean(input.productName,60)}:{}),...(kind?{industry:kind,industryLabel:AUDIT_INDUSTRIES[kind]}:{}),strengths,risks,hooks,summary:auditLine(input.summary,300),disclaimer:AUDIT_DISCLAIMER,...(at?{at}:{}),...(by?{by:clean(by,40)}:{})};
}
// 의뢰서 답에서 자동 진단서(접수 직후 작업방에 바로 보이는 1차판).
// 진단 핵심 입력 지문(GD6 · GE1 v3): 제품 이름 · 업종 · 강조점 · 사실 · 페이지 주소. 진단서가 어느 입력으로 만든 것인지 가린다.
/* GC3 · GE5(v4): 진단에 쓰는 아홉 칸 전부를 JSON 배열로 묶어 지문한다(「|」가 든 값이 칸 경계를 흐리지 않게). tools/PULSE의뢰.js 핵심지문과 바이트까지 같다. */ export const AUDIT_CORE_FIELDS=Object.freeze(['name','kind','oneThing','audience','facts','screenText','useNote','size','pageUrl']);
export const auditCoreHash=(answers={})=>createHash('sha256').update(JSON.stringify(AUDIT_CORE_FIELDS.map(key=>typeof answers?.[key]==='string'?answers[key]:''))).digest('hex').slice(0,16);
export function auditFromAnswers(answers={},at=''){
  const text=[answers.oneThing,answers.audience,answers.facts,answers.screenText,answers.useNote,answers.size].filter(value=>typeof value==='string'&&value.trim()).join('\n');
  return {...buildProductAudit({productName:answers.name,industry:answers.kind,productText:text,pageUrl:answers.pageUrl}),...(at?{at}:{}),coreHash:auditCoreHash(answers)};
}

// ── 공개 주소 안전 읽기 ──
const v4Number=ip=>ip.split('.').reduce((sum,part)=>sum*256+Number(part),0);
const V4_BLOCKS=[['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]].map(([base,bits])=>[v4Number(base),bits]);
function publicV4(ip){const n=v4Number(ip);return V4_BLOCKS.every(([base,bits])=>Math.floor(n/2**(32-bits))!==Math.floor(base/2**(32-bits)));}
function v6Groups(ip){
  let text=ip.toLowerCase().split('%')[0];
  const tail=text.match(/(\d+\.\d+\.\d+\.\d+)$/);if(tail){const n=v4Number(tail[1]);text=text.slice(0,-tail[1].length)+`${(n>>>16).toString(16)}:${(n&0xffff).toString(16)}`;}
  const [head,rest]=text.split('::'),left=head?head.split(':'):[],right=rest!==undefined&&rest?rest.split(':'):[];
  const fill=rest!==undefined?Array(8-left.length-right.length).fill('0'):[];
  return [...left,...fill,...right].map(part=>parseInt(part||'0',16));
}
function publicV6(ip){
  const g=v6Groups(ip);if(g.length!==8||g.some(value=>!Number.isInteger(value)||value<0||value>0xffff))return false;
  if(g.every(value=>value===0))return false;                                   // ::
  if(g.slice(0,7).every(value=>value===0)&&g[7]===1)return false;              // ::1
  if(g.slice(0,5).every(value=>value===0)&&(g[5]===0xffff||g[5]===0))return false; // ::ffff:0:0/96 IPv4-mapped · ::/96 IPv4-compatible
  if((g[0]&0xfe00)===0xfc00)return false;                                      // fc00::/7
  if((g[0]&0xffc0)===0xfe80||(g[0]&0xffc0)===0xfec0)return false;              // fe80::/10 · fec0::/10
  if((g[0]&0xff00)===0xff00)return false;                                      // ff00::/8
  if(g[0]===0x64&&g[1]===0xff9b)return false;                                  // 64:ff9b::/96 NAT64
  if(g[0]===0x2001&&g[1]===0x0db8)return false;                                // 문서용
  if(g[0]===0x2002)return false;                                               // 6to4(안에 사설 IPv4가 숨을 수 있다)
  if(g[0]===0x2001&&g[1]===0)return false;                                     // Teredo
  return true;
}
export function isPublicAddress(ip){const kind=isIP(String(ip||''));return kind===4?publicV4(ip):kind===6?publicV6(ip):false;}
const lookupAll=host=>new Promise((resolve,reject)=>dnsLookup(host,{all:true,verbatim:true},(error,list)=>error?reject(error):resolve(list)));
// 주소 검사: http(s) · 계정 정보 없음 · 포트는 기본 또는 80 · 443 · 8080 · 8443. 통과하면 연결할 IP 하나(검사한 그 값)를 돌려준다.
// DNS가 느려도 요청을 붙잡지 않도록 남은 시간(최대 5초) 안에 끝나지 않으면 dns로 본다(GB6).
const withTimeout=(promise,ms)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('DNS timeout'),{code:'ETIMEOUT'})),Math.max(0,ms));timer.unref?.();})]).finally(()=>clearTimeout(timer));};
export async function checkPublicUrl(raw,{lookup=lookupAll,timeoutMs=AUDIT_LIMITS.dnsMs}={}){
  let url;try{url=new URL(String(raw||''));}catch{return {ok:false,reason:'url'};}
  if(!['http:','https:'].includes(url.protocol))return {ok:false,reason:'protocol'};
  if(url.username||url.password)return {ok:false,reason:'credentials'};
  if(url.port&&!['80','443','8080','8443'].includes(url.port))return {ok:false,reason:'port'};
  const host=url.hostname.replace(/^\[|\]$/g,'');
  if(!host||/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host))return {ok:false,reason:'private'};
  let list;
  if(isIP(host))list=[{address:host,family:isIP(host)}];
  else{try{list=await withTimeout(Promise.resolve().then(()=>lookup(host)),Math.min(timeoutMs,AUDIT_LIMITS.dnsMs));}catch{return {ok:false,reason:'dns'};}}
  if(!Array.isArray(list)||!list.length)return {ok:false,reason:'dns'};
  if(list.some(item=>!isPublicAddress(item?.address)))return {ok:false,reason:'private'};
  return {ok:true,url,address:list[0].address,family:isIP(list[0].address)};
}
// 검사한 IP로만 연결한다(lookup 고정). TLS 이름 확인은 원래 이름(servername)으로 한다.
// Node가 부르는 lookup 콜백 두 꼴(all:true면 목록, 아니면 주소 · 가족)을 모두 검사한 그 IP로만 답한다.
export const pinnedLookup=(address,family)=>(host,options,callback)=>{if(typeof options==='function'){callback=options;options={};}if(options?.all)callback(null,[{address,family}]);else callback(null,address,family);};
export function pinnedGet(url,{address,family,signal}){
  return new Promise((resolve,reject)=>{
    const lib=url.protocol==='https:'?https:http;
    const req=lib.request(url,{method:'GET',signal,headers:{'user-agent':'Mozilla/5.0 (compatible; SYNK-PULSE-Audit/1.0)','accept':'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5','accept-language':'ko-KR,ko;q=0.9,en;q=0.5','accept-encoding':'identity'},lookup:pinnedLookup(address,family),servername:url.hostname.replace(/^\[|\]$/g,''),agent:false},res=>resolve({status:res.statusCode||0,headers:res.headers,body:res}));
    req.on('error',reject);req.end();
  });
}
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',middot:'·',hellip:'…'};
const decode=text=>text.replace(/&(#x[0-9a-f]{1,8}|#\d{1,8}|[a-z]{1,12});/gi,(all,code)=>{if(code[0]==='#'){const n=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):parseInt(code.slice(1),10);return Number.isFinite(n)&&n>0&&n<0x110000?String.fromCodePoint(n):' ';}return entities[code.toLowerCase()]??all;});
// HTML 글 뽑기(CB1): 정규식 역추적 없이 한 번만 훑는다(O(n)). 태그 이름만 읽고, script · style 같은 날글 칸은 닫는 태그까지 건너뛰며,
// 닫는 「>」가 더 없으면 나머지를 글로 본다(같은 자리를 다시 훑지 않는다). meta는 속성만 손으로 읽는다.
/* 머리 · 메뉴 · 바닥(GC4 v3)도 본문이 아니라 건너뛴다 — 로그인 · 장바구니 · 배송 메뉴 글만 있는 빈 페이지를 본문으로 읽지 않게. */ const RAW_TAGS=new Set(['script','style','noscript','svg','template','iframe','title','textarea','nav','footer']); /* GC9(v4): header는 본문(article · main) 밖에서만 건너뛰고, 안에서는 제목 블록으로 읽는다. */
/* 글 안 꾸밈 태그(GC6 v3)는 띄우지 않고 잇는다 — 「업계 <b>1</b>위」가 「업계 1위」로 읽히게. */ const INLINE_TAGS=new Set(['b','strong','span','em','i','u','small','mark','a','sub','sup']);
/* GA18(v4-r2): section 안의 header도 본문 제목으로 읽는다 — 사이트 맨 위 머리(메뉴)만 건너뛴다. */ const CONTENT_CONTAINERS=new Set(['article','main','section']);
const BLOCK_TAGS=new Set(['br','p','div','li','h1','h2','h3','h4','h5','h6','tr','section','article','header']);
const isNameStart=code=>code>=65&&code<=90||code>=97&&code<=122;
const isNameChar=code=>isNameStart(code)||code>=48&&code<=57||code===45||code===58;
const isSpace=code=>code===32||code===9||code===10||code===12||code===13;
function tagAttributes(tag,start){
  const out={};let i=start;const n=tag.length;
  while(i<n){
    while(i<n&&(isSpace(tag.charCodeAt(i))||tag[i]==='/'))i++;
    const nameAt=i;while(i<n&&!isSpace(tag.charCodeAt(i))&&tag[i]!=='='&&tag[i]!=='/')i++;
    const name=tag.slice(nameAt,i).toLowerCase();while(i<n&&isSpace(tag.charCodeAt(i)))i++;
    let value='';
    if(tag[i]==='='){i++;while(i<n&&isSpace(tag.charCodeAt(i)))i++;const quote=tag[i];
      if(quote==='"'||quote==="'"){const end=tag.indexOf(quote,i+1);value=tag.slice(i+1,end<0?n:end);i=end<0?n:end+1;}
      else{const at=i;while(i<n&&!isSpace(tag.charCodeAt(i)))i++;value=tag.slice(at,i);}}
    if(name&&!Object.hasOwn(out,name))out[name]=value;
    if(i===nameAt)i++;
  }
  return out;
}
// 닫는 태그(</name) 찾기 — 대소문자를 가리지 않고 앞으로만 간다.
function closingTag(source,name,from){
  let at=from;
  while(true){const lt=source.indexOf('</',at);if(lt<0)return -1;if(source.slice(lt+2,lt+2+name.length).toLowerCase()===name&&!isNameChar(source.charCodeAt(lt+2+name.length)||0))return lt;at=lt+2;}
}
/* GC8(v4): 따옴표 안의 「>」를 건너뛰어 태그 끝을 찾는다(앞으로만 한 번). 닫히지 않은 따옴표로 끝까지 가면 state.broken을 세워 그 뒤로는 단순 「>」 찾기로 돌린다(반복 끝까지 훑기로 O(n²)이 되지 않게). */
function tagEnd(source,from,state={}){
  /* GA10(v4-r2): 따옴표는 「=」 바로 뒤(빈칸 허용)에 올 때만 속성값을 연다 — 「O'Reilly」 속 '는 따옴표가 아니다. */ if(!state.broken){let quote=0,prev=0;for(let k=from,n=source.length;k<n;k++){const c=source.charCodeAt(k);if(quote){if(c===quote)quote=0;continue;}if((c===34||c===39)&&prev===61)quote=c;else if(c===62)return k;if(!isSpace(c))prev=c;}if(!quote)return -1;state.broken=true;}
  return source.indexOf('>',from);
}
// 의뢰서 주소 읽기(12-14 B판)만 {assets:true}로 부른다: 상품 메타(og · product · twitter · theme-color)와 JSON-LD 덩어리를 함께 돌려준다.
// 진단은 지금처럼 글만 받는다(assets 없이 부르면 결과 꼴이 그대로다).
const ASSET_METAS=new Set(['og:image','og:image:secure_url','og:image:url','og:title','og:site_name','og:description','og:type','og:locale','product:price:amount','product:price:currency','og:price:amount','og:price:currency','twitter:image','twitter:image:src','twitter:title','theme-color']);
const LD_BLOCKS=4,LD_CHARS=100000;
export function extractPageText(html,{assets=false}={}){
  const source=String(html||''),n=source.length,parts=[],metas={},ends={},ld=[];let title='',i=0,mainDepth=0;
  while(i<n){
    const lt=source.indexOf('<',i);
    if(lt<0){parts.push(source.slice(i));break;}
    if(lt>i)parts.push(source.slice(i,lt));
    if(source.startsWith('<!--',lt)){const end=source.indexOf('-->',lt+4);parts.push(' ');if(end<0)break;i=end+3;continue;}
    const next=source.charCodeAt(lt+1)||0,closing=next===47,first=closing?source.charCodeAt(lt+2)||0:next;
    // 「<」 뒤가 글자 · ! · ? 가 아니면 태그가 아니라 글이다(a < b).
    if(!isNameStart(first)&&next!==33&&next!==63){parts.push('<');i=lt+1;continue;}
    const gt=tagEnd(source,lt+1,ends);
    if(gt<0){parts.push(' ');break;} // 닫히지 않은 태그 — 나머지는 태그 조각이라 버린다(뒤에 「>」가 없으니 더 볼 것이 없다).
    let nameEnd=lt+(closing?2:1);while(nameEnd<gt&&isNameChar(source.charCodeAt(nameEnd)))nameEnd++;
    const name=source.slice(lt+(closing?2:1),nameEnd).toLowerCase();
    i=gt+1;
    if(CONTENT_CONTAINERS.has(name)&&source[gt-1]!=='/')mainDepth=closing?Math.max(0,mainDepth-1):mainDepth+1;
    if(!closing&&(RAW_TAGS.has(name)||name==='header'&&mainDepth===0)&&source[gt-1]!=='/'){
      const end=closingTag(source,name,i),inner=source.slice(i,end<0?n:end);
      if(name==='title'&&!title)title=inner;
      if(assets&&name==='script'&&ld.length<LD_BLOCKS&&inner.length<=LD_CHARS&&/ld\+json/i.test(tagAttributes(source.slice(nameEnd,gt),0).type||''))ld.push(inner.trim());
      parts.push(' ');if(end<0)break;
      const close=source.indexOf('>',end+2);i=close<0?n:close+1;continue;
    }
    if(!closing&&name==='meta'){const attrs=tagAttributes(source.slice(nameEnd,gt),0),key=String(attrs.name||attrs.property||'').toLowerCase();if(key&&!Object.hasOwn(metas,key)&&Object.hasOwn(attrs,'content'))metas[key]=attrs.content;}
    parts.push(BLOCK_TAGS.has(name)?'\n':INLINE_TAGS.has(name)?'':' ');
  }
  const meta=name=>clean(decode(metas[name]||''),400);
  const all=cleanLines(decode(parts.join('')),Infinity),text=all.slice(0,AUDIT_LIMITS.textChars).trim();
  const page={title:clean(decode(title.split('<').join(' ')),200),description:meta('description')||meta('og:description'),text,...(all.length>AUDIT_LIMITS.textChars?{truncated:true}:{})};
  if(!assets)return page;
  const picked={};for(const key of ASSET_METAS)if(Object.hasOwn(metas,key)){const value=decode(String(metas[key])).replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,1000);if(value)picked[key]=value;}
  return {...page,metas:picked,ld};
}
// 글자 인코딩(GB4): Content-Type의 charset(따옴표 있어도) → 문서 앞 4KB의 <meta charset> · http-equiv → utf-8.
export function charsetOf(type,bytes){
  const fromHeader=String(type||'').match(/charset\s*=\s*["']?\s*([\w.:-]{1,40})/i)?.[1];
  if(fromHeader)return fromHeader.toLowerCase();
  const head=Buffer.from(bytes||[]).subarray(0,4096).toString('latin1');
  const fromMeta=head.match(/<meta\b[^>]{0,300}?charset\s*=\s*["']?\s*([\w.:-]{1,40})/i)?.[1];
  return fromMeta?fromMeta.toLowerCase():'utf-8';
}
async function readBody(body,maxBytes){
  const chunks=[];let size=0;
  for await(const chunk of body){size+=chunk.length;if(size>maxBytes){chunks.push(chunk.subarray(0,chunk.length-(size-maxBytes)));body.destroy?.();break;}chunks.push(chunk);}
  /* 상한에서 잘랐는지(GC5 v3). */ const out=Buffer.concat(chunks);out.cut=size>maxBytes;return out;
}
// 공개 페이지 글 읽기. 실패해도 던지지 않는다 — {ok:false, reason, note}로 돌려 진단은 손님이 적은 설명으로 이어 간다.
export async function fetchPublicPageText(raw,{lookup=lookupAll,get=pinnedGet,timeoutMs=AUDIT_LIMITS.fetchMs,maxBytes=AUDIT_LIMITS.fetchBytes,redirects=AUDIT_LIMITS.redirects,assets=false}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs),deadline=Date.now()+timeoutMs;timer.unref?.();
  const blocked=reason=>({ok:false,reason,note:AUDIT_FETCH_NOTE});
  try{
    let target=String(raw||'');
    for(let hop=0;hop<=redirects;hop++){
      const checked=await checkPublicUrl(target,{lookup,timeoutMs:deadline-Date.now()});if(!checked.ok)return blocked(controller.signal.aborted?'timeout':checked.reason);
      let response;try{response=await get(checked.url,{address:checked.address,family:checked.family,signal:controller.signal});}catch{return blocked(controller.signal.aborted?'timeout':'network');}
      if([301,302,303,307,308].includes(response.status)){
        response.body?.destroy?.();
        const location=response.headers?.location;if(!location)return blocked('redirect');
        try{target=new URL(String(location),checked.url).href;}catch{return blocked('redirect');}
        continue;
      }
      if(response.status<200||response.status>=300){response.body?.destroy?.();return blocked(`http_${response.status}`);}
      const type=String(response.headers?.['content-type']||'').toLowerCase();
      if(type&&!/text\/html|application\/xhtml|text\/plain/.test(type)){response.body?.destroy?.();return blocked('type');}
      let bytes;try{bytes=await readBody(response.body,maxBytes);}catch{return blocked(controller.signal.aborted?'timeout':'network');}
      /* identity를 부탁해도 압축해 보내는 서버가 있다(GC7): gzip · deflate · br만 상한 안에서 풀고, 풀지 못하거나 상한을 넘으면 읽기 실패로 둔다. */ const encoding=String(response.headers?.['content-encoding']||'').trim().toLowerCase(); if(encoding&&encoding!=='identity'){const unzip={gzip:gunzipSync,'x-gzip':gunzipSync,deflate:inflateSync,br:brotliDecompressSync}[encoding];if(!unzip)return blocked('encoding');try{bytes=unzip(bytes,{maxOutputLength:maxBytes});}catch{return blocked('encoding');}} const label=charsetOf(type,bytes);let html;
      try{html=new TextDecoder(label,{fatal:false}).decode(bytes);}catch{html=new TextDecoder('utf-8').decode(bytes);}
      const page=extractPageText(type.includes('text/plain')?html.replace(/</g,' '):html,{assets});
      return {ok:true,url:checked.url.href,...page,...(bytes.cut||page.truncated?{truncated:true}:{})};
    }
    return blocked('redirects');
  }finally{clearTimeout(timer);}
}

// ── 공개 무료 진단(POST /pulse/api/free-audit) ──
const EMAIL=/^[^\s@,;<>"'()[\]\\]+@[^\s@,;<>"'()[\]\\]+\.[^\s@,;<>"'()[\]\\]+$/;
const FIELDS=['productName','industry','pageUrl','productText','email','marketingConsent','website'];
const fail=(message,status=400,code='')=>Object.assign(new Error(message),{status,...(code?{code}:{})});
export const AUDIT_LEADS='pulseAuditLeads';
const digest=value=>createHash('sha256').update(String(value)).digest('hex');
export function createPulseAuditService({store,clock=()=>new Date().toISOString(),fetchPage=fetchPublicPageText}={}){
  if(!store)throw new TypeError('진단서 설정이 이상해요.');
  const counters=new Map(),now=()=>Date.parse(clock());
  function count(key,max,windowMs){
    const stamp=now();for(const [name,row]of counters)if(row.until<=stamp)counters.delete(name);
    if(counters.size>20000)throw fail('지금 진단 요청이 많습니다. 잠시 뒤에 다시 시도해 주세요.',429,'SYNK_PULSE_AUDIT_BUSY');
    const row=counters.get(key)||{until:stamp+windowMs,value:0};
    if(row.value>=max)throw fail('진단 요청이 많았습니다. 한 시간쯤 뒤에 다시 시도해 주세요.',429,'SYNK_PULSE_AUDIT_BUSY');
    row.value++;counters.set(key,row);
  }
  function pruneLeads(){
    const stamp=now(),rows=store.all(AUDIT_LEADS);let removed=0;
    for(const row of rows)if(!(stamp-Date.parse(row.updatedAt||row.createdAt)<AUDIT_LIMITS.leadDays*86400000)){store.remove(AUDIT_LEADS,row.id);removed++;}
    const left=store.all(AUDIT_LEADS).sort((a,b)=>String(a.updatedAt).localeCompare(String(b.updatedAt)));
    for(const row of left.slice(0,Math.max(0,left.length-AUDIT_LIMITS.leads))){store.remove(AUDIT_LEADS,row.id);removed++;}
    return removed;
  }
  async function run(input,{client=''}={}){
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!FIELDS.includes(key)))throw fail('진단 요청 항목을 확인해 주세요.');
    // 허니팟: 사람에게 보이지 않는 칸이 차 있으면 아무것도 하지 않고 빈 성공으로 답한다(봇이 다르게 시도할 단서를 주지 않는다).
    if(typeof input.website==='string'&&input.website.trim())return {ok:true,audit:null};
    const productName=clean(input.productName,60),productText=cleanLines(input.productText,4000),pageUrl=clean(input.pageUrl,1000),industry=auditIndustry(input.industry);
    if(!pageUrl&&!productText)throw fail('상품 페이지 주소나 제품 설명 중 하나는 적어 주세요.',400,'SYNK_PULSE_AUDIT_EMPTY');
    const who=digest(client||'unknown');
    count('hour:'+who,AUDIT_LIMITS.perHour,3600000);count('day:'+who,AUDIT_LIMITS.perDay,86400000);count('all',AUDIT_LIMITS.allPerDay,86400000);
    let pageText='',fetchNote='',unreadable=false,partial=false;
    if(pageUrl){
      const candidate=/^[a-z][a-z0-9+.-]*:/i.test(pageUrl)?pageUrl:'https://'+pageUrl;
      const page=await fetchPage(candidate).catch(()=>({ok:false,note:AUDIT_FETCH_NOTE}));
      if(page?.ok)pageText=[page.title,page.description,page.text].map(value=>typeof value==='string'?value.trim():'').filter(Boolean).join('\n');else fetchNote=page?.note||AUDIT_FETCH_NOTE;
      // 열렸지만(자바스크립트로 그리는 페이지 등) 읽은 글이 없거나 읽지 못했는데 손님 설명도 없으면 점검을 못 한 것이다(GB2).
      /* 제목만 있거나(설명 · 본문 없음) 읽은 글이 25자도 안 되면(GC8) 본문을 읽지 못한 것으로 본다 — 「조심할 표현이 없었다」 · 강점 셋을 단정하지 않는다. */ /* GC4(v3): 주소만 냈으면 설명 · 본문을 합쳐 공백 빼고 60자 미만이거나 읽을 만한 문장이 없으면 본문을 못 읽은 것으로 본다(제목은 세지 않는다). */ const body=[page?.description,page?.text].map(value=>typeof value==='string'?value:'').join('\n'),thin=!!page?.ok&&(body.replace(/\s/g,'').length<60||!splitSentences(body).length); if(!pageText||thin){if(!productText){fetchNote=AUDIT_UNREAD_NOTE;unreadable=true;}else if(!fetchNote){/* GC5(v4): 제목만 읽혔으면 손님 설명만 점검했다고 알린다. */fetchNote=AUDIT_FETCH_NOTE;}}
      /* GC5(v3): 일부만 읽었으면 「조심할 표현이 없다」고 단정하지 않는다. */ else if(page?.ok&&(page.truncated===true||cleanLines(pageText,Infinity).length>AUDIT_LIMITS.textChars)){fetchNote=AUDIT_PARTIAL_NOTE;partial=true;}
    }
    const audit=buildProductAudit({productName,industry,productText,pageText,pageUrl,fetchNote,unchecked:unreadable,partial});
    const email=clean(input.email,254).toLowerCase(),consent=input.marketingConsent===true,lead=consent&&EMAIL.test(email);
    // 공개 경로는 주소 주인 확인이 없다(GB1 · CB3): 남의 주소로 손님이 적은 글이 실린 메일을 보내지 않는다 — 결과는 이 응답으로 화면에 바로 보이고 손님이 복사해 둔다.
    /* 리드(GC1 · GC6): 주소 주인 확인 전이라 verified:false로, 신청마다 따로(주소 해시 + 무작위) 적는다 — 남이 한 번 넣은 주소가 그 주소를 영구히 차지하거나 덮지 못하게. */ /* 같은 주소는 24시간에 한 건, 90일이 지난 같은 주소 기록은 지우고 새로 적는다. 하루 저장 상한 · 전체 상한에 닿으면 새 미확인 신청은 적지 않는다(있던 기록을 밀어내지 않는다). */ let saved=false;
    if(lead){
      const at=clock(),stamp=now(),hash=digest(email),alive=row=>stamp-Date.parse(row.createdAt)<AUDIT_LIMITS.leadDays*86400000; saved=store.transaction(()=>{ const rows=store.all(AUDIT_LEADS); for(const row of rows.filter(row=>row.hash===hash&&!alive(row)))store.remove(AUDIT_LEADS,row.id); if(rows.some(row=>row.hash===hash&&alive(row)&&stamp-Date.parse(row.createdAt)<86400000))return false; if(rows.filter(row=>stamp-Date.parse(row.createdAt)<86400000).length>=AUDIT_LIMITS.leadsPerDay||rows.filter(alive).length>=AUDIT_LIMITS.leads)return false; const id=`${hash}:${randomUUID()}`; store.put(AUDIT_LEADS,id,{id,hash,email,verified:false,industry,productName,summary:audit.summary,risks:audit.risks.map(item=>item.word),consentAt:at,createdAt:at,updatedAt:at}); return true;
      });
      try{pruneLeads();}catch{}
    }
    /* GC1 · GE2(v3): 인증 없는 공개 응답이라 저장 여부(saved)를 싣지 않는다 — 남의 주소가 최근에 등록됐는지 드러나지 않게. 저장 · 중복 방지 · 만료는 서버 안에서만. */ void saved;
    return {ok:true,audit,mailed:false};
  }
  // 정기 정리(GB7): 요청이 없어도 지난 문턱 세기와 90일 지난 리드를 지운다(server.mjs가 시간마다 부른다).
  function prune(){const stamp=now();for(const [name,row]of counters)if(row.until<=stamp)counters.delete(name);return pruneLeads();}
  return {run,pruneLeads,prune};
}
