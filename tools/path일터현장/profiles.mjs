// 일터 체험 현장 데이터(reality/<id>.json)를 모으고 셀 때 쓰는 직종별 틀.
// 검색어, 공고에서 셀 신호(정규식), 현직자 영상을 찾을 검색어를 한곳에 둔다.
// hotel-front, trade-office는 2026-12-06 파일럿에서 실제로 쓴 완전한 틀이고,
// 나머지 넷은 같은 꼴로 늘릴 수 있게 검색어와 기본 신호만 둔 뼈대다(status: 'skeleton').

/** 공고 본문에서 세는 신호. id는 집계 열쇠, label은 사람이 읽는 이름, re는 본문에 대는 정규식이다. */
const signal = (id, label, re) => Object.freeze({ id, label, re });

const HOTEL_FRONT = Object.freeze({
  id: 'hotel-front',
  title: '호텔 프런트',
  role: '호텔 접수사무원',
  status: 'pilot',
  visa: 'E-7-2 호텔 접수사무원(직종 3922), 문화체육관광부 고용추천 구조',
  queries: { saramin: ['호텔 프런트', '호텔프런트 신입', '프론트 데스크 호텔'], wanted: [] },
  ytQueries: ['호텔 프런트 현실', '호텔리어 브이로그 프론트', '호텔 프런트 신입 실수', '호텔 컴플레인 대처'],
  signals: Object.freeze([
    signal('CLAIM_CS', '고객 응대와 클레임 처리', /고객\s*응대|컴플레인|클레임|불만\s*(처리|접수|사항)|민원|VOC|고객\s*문의/i),
    signal('FOREIGN_LANG_ANY', '외국어 능력 요구나 우대', /영어|일본어|일어\s*가능|중국어|외국어|English|JLPT|JPT|HSK|TOEIC|토익|OPIc|오픽/i),
    signal('ENGLISH', '영어', /영어|English|TOEIC|토익|OPIc|오픽/i),
    signal('JAPANESE', '일본어', /일본어|일어\s*가능|JLPT|JPT/),
    signal('CHINESE', '중국어', /중국어|HSK|TSC/),
    signal('SHIFT_ROTATION', '교대, 야간, 스케줄 근무', /교대|야간|나이트|스케줄\s*근무|시프트|shift|주말\s*(및|·|,)?\s*공휴일|당직|주\s*6\s*일/i),
    signal('NIGHT_AUDIT_SETTLE', '야간 감사와 마감 정산', /나이트\s*오디트|night\s*audit|야간\s*(정산|마감|감사)/i),
    signal('OTA_BOOKING', 'OTA와 예약 채널 관리', /OTA|아고다|agoda|부킹닷컴|booking\.com|익스피디아|expedia|야놀자|여기어때|트립닷컴|예약\s*채널|채널\s*매니저/i),
    signal('DEPOSIT_BILLING', '결제, 정산, 보증금, 시재', /정산|결제|보증금|시재|디파짓|deposit|빌링|billing|마감\s*업무/i),
    signal('PMS_ANY', '객실 관리 프로그램(PMS)', /PMS|OPERA|오페라|WINGS|윙스|객실\s*관리\s*(프로그램|시스템)|호텔\s*프로그램/i),
    signal('OPERA', 'OPERA PMS', /OPERA|오페라/i),
    signal('WINGS_PMS', '국산 PMS WINGS', /WINGS|윙스/i),
    signal('HOUSEKEEPING_COORD', '하우스키핑과의 조율', /하우스키핑|객실\s*정비|housekeeping/i),
    signal('FOREIGNER_OR_VISA', '외국인이나 비자 언급', /외국인|비자|E-?7|유학생|체류\s*자격/i),
    signal('HOTEL_MAJOR_CERT', '호텔·관광 전공이나 자격 우대', /호텔\s*경영|관광\s*(경영|학과|전공)|호텔\s*관련\s*(전공|학과)|호텔서비스사|호텔관리사|호텔경영사|관광통역/),
    signal('NEWBIE_OPEN', '신입이나 경력무관 지원 가능', /신입|경력\s*무관|초보\s*가능/),
  ]),
});

const TRADE_OFFICE = Object.freeze({
  id: 'trade-office',
  title: '해외영업·무역 사무',
  role: '해외영업원·무역 사무원',
  status: 'pilot',
  visa: 'E-7-1 해외영업원(직종 2742), 전공 연관성 입증',
  queries: { saramin: ['해외영업 신입', '무역사무', '수출입 사무'], wanted: ['해외영업', '무역'] },
  ytQueries: ['해외영업 현실', '무역회사 신입 브이로그', '무역사무 실수', '포워더 해외영업 일상'],
  signals: Object.freeze([
    signal('ENGLISH', '영어 활용 요구나 우대', /영어|English|비즈니스\s*영어|TOEIC|토익|OPIc|오픽|영문/i),
    signal('BUYER_SALES', '바이어 관리, 견적, 수주, 실적 영업', /바이어|buyer|견적|수주|발주|거래처\s*관리|매출|영업\s*(실적|목표|관리)|신규\s*(고객|거래처)\s*(발굴|개척)/i),
    signal('FORWARDER_LOGISTICS', '포워더, 물류, 선적, 출고 일정', /포워더|포워딩|forward|물류|선적|출고|부킹|booking|컨테이너|해상\s*운송|항공\s*운송/i),
    signal('TRADE_DOCS', '수출입 선적 서류(C/I, P/L, B/L, 원산지, 통관)', /C\/?I\b|P\/?L\b|B\/?L\b|인보이스|invoice|패킹\s*리스트|packing\s*list|선하증권|원산지|통관|수출입\s*서류|무역\s*서류|L\/?C\b|신용장/i),
    signal('INCOTERMS_LC', '인코텀즈와 신용장 결제조건', /인코텀즈|incoterms|FOB|CIF|EXW|DDP|CFR|신용장|L\/?C\b|T\/?T\b/i),
    signal('SECOND_LANG', '제2외국어 우대나 필수', /중국어|일본어|베트남어|러시아어|스페인어|독일어|프랑스어|아랍어|태국어|인도네시아어|HSK|JLPT/),
    signal('EXHIBITION_TRIP', '해외 출장, 전시회, 박람회', /출장|전시회|박람회|expo|fair|트레이드\s*쇼/i),
    signal('CLAIM_CS', '클레임, 납기 지연, 품질 이슈, 미수금', /클레임|claim|납기|품질\s*(이슈|문제|대응)|미수금|채권\s*관리|불량/i),
    signal('ERP_EXCEL', 'ERP, SAP, 오라클, 엑셀', /ERP|SAP|오라클|oracle|엑셀|excel|더존|영림원/i),
    signal('FOREIGNER_OR_VISA', '외국인, 원어민, 유학생, 비자 언급', /외국인|원어민|native|유학생|비자|E-?7|체류\s*자격/i),
    signal('TRADE_CERT', '무역 자격증 우대', /국제무역사|무역영어|원산지관리사|관세사|보세사|국제물류사|무역\s*관련\s*자격/),
    signal('NEWBIE_OPEN', '신입이나 경력무관 지원 가능', /신입|경력\s*무관|초보\s*가능/),
  ]),
});

/** 뼈대 직종: 검색어와 기본 신호만 있다. 현장 데이터를 채울 때 신호를 늘리고 status를 'pilot'으로 올린다. */
const skeleton = (id, title, role, saramin, ytQueries, extra = []) => Object.freeze({
  id, title, role, status: 'skeleton', visa: '체류자격과 직종 코드는 채울 때 출입국 고시로 다시 확인한다',
  queries: { saramin, wanted: [] }, ytQueries,
  signals: Object.freeze([
    signal('CLAIM_CS', '고객 응대와 불만 처리', /고객\s*응대|컴플레인|클레임|불만|민원/),
    signal('SHIFT_ROTATION', '교대, 야간, 주말 근무', /교대|야간|나이트|스케줄\s*근무|주말|공휴일|당직/),
    signal('FOREIGNER_OR_VISA', '외국인이나 비자 언급', /외국인|비자|E-?7|E-?9|유학생|체류\s*자격/i),
    signal('NEWBIE_OPEN', '신입이나 경력무관 지원 가능', /신입|경력\s*무관|초보\s*가능/),
    ...extra,
  ]),
});

export const JOB_PROFILES = Object.freeze({
  'hotel-front': HOTEL_FRONT,
  'trade-office': TRADE_OFFICE,
  'care-home': skeleton('care-home', '요양보호사', '요양보호사', ['요양보호사 신입', '요양원 요양보호사'], ['요양보호사 현실', '요양원 신입 하루'], [
    signal('CERT', '요양보호사 자격증 소지', /요양보호사\s*(자격|자격증)/),
    signal('BODY_CARE', '신체 돌봄(목욕, 배설, 이동)', /목욕|배설|기저귀|이동\s*보조|체위\s*변경/),
  ]),
  'duty-free': skeleton('duty-free', '면세점 판매', '면세점 판매원', ['면세점 판매 신입', '면세점 중국어 판매'], ['면세점 판매직 현실', '면세점 브랜드 매니저 브이로그'], [
    signal('CHINESE', '중국어', /중국어|HSK|TSC/),
    signal('SALES_TARGET', '매출 목표와 실적', /매출|실적|목표|인센티브/),
  ]),
  'medical-coordinator': skeleton('medical-coordinator', '국제 의료 코디네이터', '국제 의료 코디네이터', ['국제 의료 코디네이터', '외국인 환자 코디네이터'], ['의료관광 코디네이터 현실', '외국인 환자 유치 코디네이터 하루'], [
    signal('MEDICAL_TERMS', '의료 용어와 통역', /의료\s*(용어|통역)|진료\s*통역|국제의료관광코디네이터/),
  ]),
  'customer-care': skeleton('customer-care', '외국어 고객 상담', '고객 상담원', ['외국어 고객상담', '다국어 콜센터 상담'], ['콜센터 상담원 현실', '외국어 상담사 하루'], [
    signal('CALL_TARGET', '콜 수와 응대 시간 목표', /콜\s*수|인바운드|아웃바운드|응대\s*(시간|율)|KPI/i),
  ]),
});

export const PILOT_JOBS = Object.freeze(Object.values(JOB_PROFILES).filter((profile) => profile.status === 'pilot').map((profile) => profile.id));

/**
 * 공고나 자막에서 뽑은 짧은 글을 공개 저장소에 둘 수 있는 꼴로 바꾼다.
 * 이메일, 전화번호, 주소창 링크, 맨 앞의 [사명] 꼬리표, (주)·㈜ 상호를 가리고, names로 받은 상호도 가린다.
 * 원문 복제를 막으려고 maxLength(기본 160자)를 넘으면 자른다.
 */
export function sanitizeSnippet(text, { names = [], maxLength = 160 } = {}) {
  if (typeof text !== 'string') return '';
  let out = text.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[이메일]');
  out = out.replace(/https?:\/\/\S+|www\.\S+/gi, '[주소]');
  out = out.replace(/(?<![\d-])(?:\+82[-.\s]?)?0\d{1,2}[-.\s)]?\d{3,4}[-.\s]?\d{4}(?![\d-])/g, '[전화번호]');
  out = out.replace(/(?<![\d-])1[5-9]\d{2}-\d{4}(?![\d-])/g, '[전화번호]');
  out = out.replace(/\[[^\]\n]{1,40}\]/g, (tag) => (/^\[(이메일|주소|전화번호|사명)\]$/.test(tag) ? tag : '[사명]'));
  // 「가나무역㈜」처럼 뒤에 붙은 표기를 먼저 가려야, 앞에 붙는 규칙이 뒤 낱말을 상호로 잘못 먹지 않는다.
  out = out.replace(/[^\s,.(\[]+\s*(?:\(주\)|㈜)/g, '[사명]');
  out = out.replace(/(?:\(주\)|㈜|주식회사)\s*[^\s,.)\]]+/g, '[사명]');
  for (const name of names) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (clean.length >= 2) out = out.split(clean).join('[사명]');
  }
  if (out.length > maxLength) out = `${out.slice(0, maxLength - 1)}…`;
  return out;
}
