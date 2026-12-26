import { cleanSheet, sheetTo, sureSheet, openNames, namesIn } from '../sheet/shop-sheet.mjs?v=20261226a';
import { deskTerms, loadSheet } from '../sheet/store.mjs';

const TASKS = {
  order: {
    id: 'order',
    title: '주문 수량 확인',
    summary: '하루 준비 한도에서 확정 수량을 빼고 남은 수량과 안내 답장을 바로 계산합니다.'
  },
  profile: {
    id: 'profile',
    title: '가게 비서 설정',
    summary: '가격과 영업시간, 매장 규칙을 저장해 자주 오는 문의에 맞춤 답장을 만듭니다.'
  },
  leads: {
    id: 'leads',
    title: '문의 고객 관리',
    summary: '상담한 손님과 다시 연락할 날짜를 한곳에 모아 놓치지 않고 챙깁니다.'
  },
  quote: {
    id: 'quote',
    title: '견적서 작성',
    summary: '품목별 단가와 수량을 정확히 계산해 손님에게 보낼 견적 안내문을 정리합니다.'
  },
  cash: {
    id: 'cash',
    title: '수입 지출 정리',
    summary: '들어온 돈과 나간 돈을 기록해 이번 달 자금 흐름을 한눈에 살핍니다.'
  },
  promo: {
    id: 'promo',
    title: '홍보 글 작성',
    summary: '새 메뉴나 계절 소식을 손님이 읽기 편한 안내 글로 빠르게 다듬습니다.'
  },
  site: {
    id: 'site',
    title: '가게 소개 페이지',
    summary: '찾아오는 길과 대표 상품, 이용 방법을 한 화면 안내로 정돈합니다.'
  },
  grants: {
    id: 'grants',
    title: '지원사업 확인',
    summary: '우리 가게 조건에 맞는 소상공인 지원 공고와 준비 항목을 차근차근 대조합니다.'
  },
  reviews: {
    id: 'reviews',
    title: '후기 답글 작성',
    summary: '손님 후기에 감사 인사와 다음 방문 안내를 담은 자연스러운 답글을 만듭니다.'
  },
  guide: {
    id: 'guide',
    title: '직원 교육 매뉴얼',
    summary: '매장 업무 순서와 손님 응대 기준을 직원이 차근차근 따라 할 수 있게 정리합니다.'
  }
};

const TASK_ORDER = ['order', 'profile', 'leads', 'quote', 'cash', 'promo', 'site', 'grants', 'reviews'];

const HOME_QUESTIONS = [
  {
    key: 'industry',
    id: 'home-q-industry',
    label: '어떤 업종을 운영하시나요',
    options: [
      { value: '음식점', label: '음식점과 카페', short: '음식점' },
      { value: '꽃집', label: '꽃집과 예약 공방', short: '꽃집' },
      { value: '소매', label: '소매와 동네 판매점', short: '소매점' },
      { value: '서비스', label: '미용 수선 등 서비스업', short: '서비스업' },
      { value: '제조', label: '소규모 제조와 납품', short: '제조업' },
      { value: '기타', label: '기타 동네 매장', short: '동네매장' }
    ]
  },
  {
    key: 'busy',
    id: 'home-q-busy',
    label: '시간을 가장 많이 쓰는 일은 무엇인가요',
    options: [
      { value: 'order_check', label: '주문과 예약 수량 확인', short: '주문 수량 확인' },
      { value: 'faq_reply', label: '비슷한 문의 답장 쓰기', short: '문의 답장' },
      { value: 'quote_calc', label: '견적 계산과 금액 안내', short: '견적 안내' },
      { value: 'promo_write', label: '홍보 글과 후기 답글', short: '홍보와 후기' },
      { value: 'cash_admin', label: '정산과 지원사업 찾기', short: '정산과 지원금' }
    ]
  },
  {
    key: 'channel',
    id: 'home-q-channel',
    label: '손님 문의가 주로 어디로 오나요',
    options: [
      { value: 'chat', label: '문자나 메신저 채팅', short: '채팅' },
      { value: 'phone', label: '전화와 구두 메모', short: '전화' },
      { value: 'sns', label: 'SNS 댓글과 메시지', short: 'SNS' },
      { value: 'platform', label: '배달이나 예약 앱', short: '예약앱' },
      { value: 'visit', label: '매장 방문과 단골 문의', short: '방문' }
    ]
  },
  {
    key: 'repeat',
    id: 'home-q-repeat',
    label: '매일 반복해서 손이 가는 일은 무엇인가요',
    options: [
      { value: 'limit_count', label: '남은 수량 세고 마감 알리기', short: '마감 수량 계산' },
      { value: 'rule_explain', label: '가격과 영업시간 규칙 안내', short: '규칙 안내' },
      { value: 'followup', label: '상담 손님 다시 챙겨 연락하기', short: '상담 후속 연락' },
      { value: 'doc_price', label: '품목별 단가 맞추고 내역 적기', short: '단가 정리' },
      { value: 'notice_post', label: '새 소식과 매장 소개 올리기', short: '소식 안내' }
    ]
  },
  {
    key: 'goal',
    id: 'home-q-goal',
    label: '이번 달 가장 먼저 해결할 목표는 무엇인가요',
    options: [
      { value: 'no_mistake', label: '초과 예약과 주문 누락 막기', short: '초과 예약 방지' },
      { value: 'fast_reply', label: '문의 응대 시간 줄이기', short: '응대 시간 단축' },
      { value: 'more_sales', label: '상담을 실제 매출로 잇기', short: '매출 연결' },
      { value: 'clear_money', label: '돈 흐름 정리와 지원금 챙기기', short: '자금과 지원금 정리' },
      { value: 'steady_brand', label: '가게 소개와 단골 소통 정돈', short: '단골 소통 정돈' }
    ]
  }
];

const WEIGHTS = {
  industry: {
    음식점: { order: 4, reviews: 3, promo: 2, cash: 2, profile: 2 },
    꽃집: { order: 4, profile: 4, leads: 3, promo: 2, site: 2 },
    소매: { promo: 3, profile: 3, cash: 3, site: 2, leads: 2 },
    서비스: { profile: 4, leads: 3, reviews: 3, site: 3, quote: 2 },
    제조: { quote: 5, leads: 4, order: 3, cash: 3, grants: 2 },
    기타: { profile: 3, cash: 3, site: 2, promo: 2, grants: 2 }
  },
  busy: {
    order_check: { order: 7, profile: 3, leads: 2 },
    faq_reply: { profile: 7, site: 3, reviews: 2 },
    quote_calc: { quote: 7, leads: 4, cash: 2 },
    promo_write: { promo: 6, reviews: 5, site: 3 },
    cash_admin: { cash: 6, grants: 6 }
  },
  channel: {
    chat: { profile: 5, order: 3, quote: 3, leads: 3 },
    phone: { leads: 5, order: 4, quote: 3 },
    sns: { promo: 5, profile: 4, site: 3 },
    platform: { reviews: 6, order: 4, promo: 2 },
    visit: { site: 4, cash: 3, promo: 3, leads: 3 }
  },
  repeat: {
    limit_count: { order: 6, profile: 2, cash: 2 },
    rule_explain: { profile: 6, site: 4 },
    followup: { leads: 6, quote: 3, promo: 2 },
    doc_price: { quote: 6, cash: 4 },
    notice_post: { promo: 5, site: 5, reviews: 3 }
  },
  goal: {
    no_mistake: { order: 6, leads: 4, quote: 3 },
    fast_reply: { profile: 6, reviews: 4, order: 3 },
    more_sales: { leads: 5, quote: 5, promo: 4, site: 3 },
    clear_money: { cash: 6, grants: 6, quote: 2 },
    steady_brand: { site: 5, promo: 5, reviews: 5, profile: 2 }
  }
};

const INDUSTRY_EXAMPLES = {
  order: {
    음식점: '음식점 활용 예시로 하루 단체 도시락 30개 중 확정 수량을 빼고 초과 주문 시 분할 수령 답장을 바로 만듭니다.',
    꽃집: '꽃집 활용 예시로 졸업식 날 당일 제작 가능한 꽃다발 수량을 정해 두고 남은 예약 가능 건수만 정확히 받습니다.',
    소매: '소매점 활용 예시로 한정 입고된 선물 세트 재고에서 예약분을 제외해 현장 판매 가능 수량을 바로 안내합니다.',
    서비스: '서비스업 활용 예시로 하루 시술이나 수선 가능 건수를 넘기지 않게 남은 예약 칸과 마감 답장을 계산합니다.',
    제조: '제조업 활용 예시로 일일 생산 한도에서 거래처 확정 물량을 빼고 추가 발주 수용 가능 수량을 즉시 회신합니다.',
    기타: '매장 활용 예시로 하루 처리 가능한 예약 한도를 정해 두고 새 요청이 들어올 때 남은 여유분을 바로 확인합니다.'
  },
  profile: {
    음식점: '음식점 활용 예시로 브레이크타임과 포장 가능 메뉴, 단체 예약 규칙을 저장해 두고 문의마다 바로 답장합니다.',
    꽃집: '꽃집 활용 예시로 픽업 가능 시간과 꽃 구성 변동 안내, 배송비 기준을 저장해 채팅 문의에 즉시 초안을 만듭니다.',
    소매: '소매점 활용 예시로 교환 가능 기한과 택배 마감 시간, 주차 안내를 저장해 반복 질문에 일관되게 답합니다.',
    서비스: '서비스업 활용 예시로 기본 소요 시간과 예약 변경 기한, 사전 준비 사항을 저장해 상담 답장 시간을 줄입니다.',
    제조: '제조업 활용 예시로 최소 주문 수량과 평균 제작 기간, 납품 조건을 저장해 신규 거래 문의에 정확히 응대합니다.',
    기타: '매장 활용 예시로 영업시간과 대표 가격, 취소 기준을 저장해 손님 질문마다 빠짐없는 답장 초안을 준비합니다.'
  },
  leads: {
    음식점: '음식점 활용 예시로 회식이나 단체 도시락을 문의한 손님의 희망 날짜를 적어 두고 확정 연락을 챙깁니다.',
    꽃집: '꽃집 활용 예시로 기념일 예약 상담 손님과 수령 예정일을 기록해 샘플 안내와 최종 확인 연락을 이어갑니다.',
    소매: '소매점 활용 예시로 재입고 알림을 요청한 단골 손님을 모아 입고 당일 빠짐없이 안내 연락을 보냅니다.',
    서비스: '서비스업 활용 예시로 가격 상담 뒤 일정을 고민 중인 손님을 정리해 원하는 요일에 다시 안내합니다.',
    제조: '제조업 활용 예시로 샘플을 받아 간 거래처 담당자와 다음 확인 일정을 기록해 본 발주로 연결합니다.',
    기타: '매장 활용 예시로 전화나 채팅으로 상담한 손님 목록과 후속 연락 날짜를 한곳에 모아 놓치지 않습니다.'
  },
  quote: {
    음식점: '음식점 활용 예시로 행사 케이터링이나 답례 도시락 품목별 단가와 수량을 계산해 깔끔한 금액 안내문을 보냅니다.',
    꽃집: '꽃집 활용 예시로 화환이나 공간 장식 구성품과 배송비를 항목별로 합산해 명확한 견적 내역을 전달합니다.',
    소매: '소매점 활용 예시로 단체 선물 세트 수량별 금액과 포장 비용을 안전하게 합산해 구매 담당자에게 안내합니다.',
    서비스: '서비스업 활용 예시로 기본 작업비와 추가 옵션 금액을 항목별로 정리해 작업 전 손님과 분명하게 확인합니다.',
    제조: '제조업 활용 예시로 품목별 단가와 수량, 부가 조건을 정확히 계산해 거래처 회신용 견적서를 작성합니다.',
    기타: '매장 활용 예시로 여러 품목이 섞인 주문의 합계 금액을 실수 없이 계산해 안내 문구로 바로 복사합니다.'
  },
  cash: {
    음식점: '음식점 활용 예시로 식자재 지출과 홀 및 포장 매출을 날짜별로 적어 이번 주 남는 금액을 확인합니다.',
    꽃집: '꽃집 활용 예시로 꽃 시장 사입비와 예약 입금액을 정리해 성수기 전후 현금 흐름을 한눈에 봅니다.',
    소매: '소매점 활용 예시로 물품 매입 대금과 일일 판매 수입을 기록해 다음 발주 예산을 무리 없이 잡습니다.',
    서비스: '서비스업 활용 예시로 소모품 구입비와 예약 결제 내역을 모아 월말 정산 시간을 가볍게 줄입니다.',
    제조: '제조업 활용 예시로 원자재 매입비와 거래처 수금 내역을 맞춰 미수금과 운영 자금을 차분히 점검합니다.',
    기타: '매장 활용 예시로 매일 들어온 돈과 나간 돈을 간단히 적어 이번 달 자금 흐름을 선명하게 파악합니다.'
  },
  promo: {
    음식점: '음식점 활용 예시로 제철 신메뉴 출시나 단체 주문 할인 소식을 손님이 바로 읽고 예약할 글로 작성합니다.',
    꽃집: '꽃집 활용 예시로 어버이날이나 졸업 시즌 사전 예약 안내 글을 다정한 매장 말투로 빠르게 완성합니다.',
    소매: '소매점 활용 예시로 새로 들어온 상품 특징과 주말 행사 소식을 단골에게 알릴 짧은 홍보 글로 만듭니다.',
    서비스: '서비스업 활용 예시로 계절 맞춤 관리 프로그램이나 평일 빈 시간대 예약 혜택을 깔끔한 안내문으로 알립니다.',
    제조: '제조업 활용 예시로 신규 생산 품목이나 소량 주문 제작 소식을 거래처와 고객에게 알릴 소개 글로 다듬습니다.',
    기타: '매장 활용 예시로 이번 주 매장 소식과 혜택 안내를 과장 없이 읽기 편한 홍보 초안으로 정리합니다.'
  },
  site: {
    음식점: '음식점 활용 예시로 대표 메뉴와 영업시간, 주차 및 포장 안내를 한 화면 소개 페이지로 깔끔히 묶습니다.',
    꽃집: '꽃집 활용 예시로 꽃다발 크기별 안내와 예약 순서, 매장 수령 위치를 손님이 보기 쉽게 정리합니다.',
    소매: '소매점 활용 예시로 취급 품목과 찾아오는 길, 교환 기준을 한눈에 보이는 매장 소개로 구성합니다.',
    서비스: '서비스업 활용 예시로 시술이나 작업 과정, 가격표, 예약 전 확인 사항을 한 페이지에 정돈합니다.',
    제조: '제조업 활용 예시로 제작 가능 품목과 납품 절차, 문의 방법을 신규 거래처가 이해하기 쉽게 소개합니다.',
    기타: '매장 활용 예시로 손님이 방문 전에 꼭 알아야 할 위치와 대표 서비스 안내를 한 화면으로 만듭니다.'
  },
  grants: {
    음식점: '음식점 활용 예시로 주방 설비 교체나 배달 수수료 경감 등 음식점 대상 지원 공고 요건을 대조합니다.',
    꽃집: '꽃집 활용 예시로 소규모 공방 환경 개선이나 홍보 지원사업 신청 조건과 준비 서류를 미리 확인합니다.',
    소매: '소매점 활용 예시로 스마트 상점 기기 도입이나 동네 상권 활성화 지원금 대상 여부를 차근차근 살핍니다.',
    서비스: '서비스업 활용 예시로 1인 매장 설비 지원이나 경영 개선 교육 연계 지원사업 일정을 놓치지 않고 챙깁니다.',
    제조: '제조업 활용 예시로 소공인 작업장 안전 설비나 시제품 제작, 판로 개척 지원 공고를 조건별로 비교합니다.',
    기타: '매장 활용 예시로 지역과 업력 조건에 맞는 소상공인 지원사업을 찾아 필요한 서류부터 차례로 준비합니다.'
  },
  reviews: {
    음식점: '음식점 활용 예시로 배달 앱과 지도 후기에 메뉴 이야기와 재방문 인사를 담은 따뜻한 답글을 남깁니다.',
    꽃집: '꽃집 활용 예시로 기념일 꽃다발 후기에 축하 인사와 꽃 오래 보는 팁을 덧붙인 정성스러운 답글을 씁니다.',
    소매: '소매점 활용 예시로 구매 후기에 상품 활용 팁과 감사 인사를 담아 단골 신뢰를 차곡차곡 쌓습니다.',
    서비스: '서비스업 활용 예시로 방문 후기에 다음 관리 주기 안내와 감사 마음을 담은 차분한 답글을 작성합니다.',
    제조: '제조업 활용 예시로 납품 품질 후기에 검수 기준과 지속적인 거래 감사 인사를 정중하게 전합니다.',
    기타: '매장 활용 예시로 손님이 남긴 좋은 후기와 아쉬운 의견 모두에 성의 있고 차분한 답글 초안을 만듭니다.'
  }
};

const INDUSTRY_HINTS = {
  음식점: {
    shop: '예 정성 도시락',
    region: '예 마포구 망원역 2번 출구 도보 3분, 매장 앞 잠시 정차 가능',
    hours: '예 평일 10시부터 20시까지, 브레이크타임 15시부터 16시, 일요일 휴무',
    service: '예 수제 한식 도시락, 단체 행사 도시락, 제철 반찬 포장',
    price: '예 기본 한식 도시락 11000원, 특선 도시락 15000원, 국 추가 1500원',
    rules: '예 10개 이상 단체 주문은 이틀 전 예약, 당일 취소 불가, 매장 수령 및 인근 퀵 가능',
    checks: [
      { label: '포장이나 배달 가능 여부', pattern: /포장|배달|퀵|매장|식사|수령|픽업/ },
      { label: '단체 예약 마감 기한', pattern: /예약|전날|이틀|당일|마감|최소/ },
      { label: '재료 소진이나 알레르기 안내', pattern: /소진|조기|알레르기|변경|재료/ }
    ]
  },
  꽃집: {
    shop: '예 봄날 꽃방',
    region: '예 성동구 성수역 인근, 매장 앞 픽업 가능',
    hours: '예 화요일부터 일요일 11시부터 19시까지, 월요일 정기 휴무',
    service: '예 기념일 꽃다발, 꽃바구니, 화분 심기, 예약 맞춤 제작',
    price: '예 미니 꽃다발 25000원, 기본 꽃다발 45000원, 대형 꽃바구니 80000원부터',
    rules: '예 당일 픽업은 3시간 전 예약 필수, 시장 상황에 따라 꽃 구성 일부 변동 가능, 매장 수령 기본',
    checks: [
      { label: '당일 예약 가능 시간 기준', pattern: /당일|시간|예약|사전|전날/ },
      { label: '계절과 시장에 따른 꽃 구성 변동 안내', pattern: /계절|시장|구성|변동|대체|색감/ },
      { label: '매장 수령이나 배송 방식', pattern: /수령|픽업|배송|퀵|배달/ }
    ]
  },
  소매: {
    shop: '예 동네 생활상점',
    region: '예 종로구 서촌 골목, 인근 공영주차장 이용',
    hours: '예 매일 11시부터 20시까지, 매월 첫째 월요일 휴무',
    service: '예 주방 생활용품, 답례 선물 세트, 포장 서비스',
    price: '예 머그컵 세트 22000원, 집들이 선물 세트 38000원, 선물 포장 2000원',
    rules: '예 구매 후 7일 이내 영수증 지참 시 교환 가능, 오후 2시 이전 주문 당일 택배 출고',
    checks: [
      { label: '교환 및 환불 가능 기한', pattern: /교환|환불|반품|영수증|이내|기한/ },
      { label: '택배 발송 마감이나 매장 수령 안내', pattern: /택배|발송|출고|수령|픽업|배송/ },
      { label: '재고 보관이나 예약 홀딩 기준', pattern: /재고|보관|예약|입고/ }
    ]
  },
  서비스: {
    shop: '예 바른 수선실',
    region: '예 강남구 역삼동 상가 1층, 건물 뒤 주차 30분 무료',
    hours: '예 평일 10시부터 19시까지, 토요일 10시부터 16시까지, 일요일 휴무',
    service: '예 정장 기장 수선, 겨울 코트 수선, 가방 지퍼 수리',
    price: '예 바지 기장 수선 8000원, 자켓 소매 수선 25000원, 상태 확인 후 상세 안내',
    rules: '예 100퍼센트 사전 예약제 운영, 일정 변경은 하루 전까지 연락, 완성 후 30일 보관',
    checks: [
      { label: '사전 예약 필수 여부와 변경 기한', pattern: /예약|변경|취소|노쇼|전날|하루/ },
      { label: '평균 작업이나 시술 소요 시간', pattern: /소요|시간|일|기간|완성/ },
      { label: '방문 주차나 수령 보관 안내', pattern: /주차|보관|방문|수령/ }
    ]
  },
  제조: {
    shop: '예 한결 식품공방',
    region: '예 경기 성남시 작업장, 택배 출고 및 현장 상차 가능',
    hours: '예 평일 09시부터 18시까지 상담 가능, 주말 및 공휴일 휴무',
    service: '예 수제 청 및 답례품 소량 OEM 제작, 기업 행사 납품',
    price: '예 답례용 250ml 개당 7500원, 100개 이상 단가 별도 안내',
    rules: '예 최소 주문 수량 30개, 확정 입금 후 제작 기간 영업일 5일 소요, 세금계산서 발행 가능',
    checks: [
      { label: '최소 주문 수량 기준', pattern: /최소|수량|개 이상|단위/ },
      { label: '제작 소요 기간과 납기 안내', pattern: /기간|소요|영업일|납기|출고/ },
      { label: '결제 조건이나 세금계산서 발행 여부', pattern: /입금|결제|계산서|선결제|납품/ }
    ]
  },
  기타: {
    shop: '예 우리동네 가게',
    region: '예 동네 역 근처 도보 5분, 방문 전 위치 안내 가능',
    hours: '예 평일 10시부터 19시까지, 일요일 휴무',
    service: '예 매장 대표 상품 판매 및 맞춤 예약 상담',
    price: '예 기본 상품 15000원부터, 상세 구성별 금액 안내',
    rules: '예 매장 수령만 가능합니다. 예약 변경은 하루 전까지 말씀해 주세요.',
    checks: [
      { label: '예약 및 방문 이용 방법', pattern: /예약|방문|수령|픽업|배송/ },
      { label: '취소 및 일정 변경 기준', pattern: /취소|변경|환불|전날|기한/ }
    ]
  }
};

const TONE_OPTIONS = [
  '친절하고 다정한 존댓말',
  '간결하고 명확한 안내체',
  '정중하고 차분한 높임말'
];

const FOLLOWUP_MAP = {
  order: ['profile', 'cash', 'leads'],
  profile: ['leads', 'reviews', 'order'],
  leads: ['quote', 'promo', 'profile'],
  quote: ['leads', 'cash', 'profile'],
  cash: ['grants', 'quote', 'order'],
  promo: ['site', 'reviews', 'leads'],
  site: ['promo', 'profile', 'reviews'],
  grants: ['cash', 'profile', 'site'],
  reviews: ['promo', 'profile', 'site']
};

function hasBatchim(word) {
  const s = String(word || '').trim();
  if (!s) return { any: false, rieul: false };
  const ch = s.charCodeAt(s.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) {
    const jong = (ch - 0xac00) % 28;
    return { any: jong !== 0, rieul: jong === 8 };
  }
  if (/[013678lmnrLMNR]$/.test(s)) {
    const rieul = /[178lrLR]$/.test(s);
    return { any: true, rieul };
  }
  return { any: false, rieul: false };
}

function josa(word, kind) {
  const b = hasBatchim(word);
  if (kind === '을/를') return `${word}${b.any ? '을' : '를'}`;
  if (kind === '과/와') return `${word}${b.any ? '과' : '와'}`;
  if (kind === '이/가') return `${word}${b.any ? '이' : '가'}`;
  if (kind === '은/는') return `${word}${b.any ? '은' : '는'}`;
  if (kind === '으로/로') return `${word}${!b.any || b.rieul ? '로' : '으로'}`;
  if (kind === '에') return `${word}에`;
  return word;
}

function parseSafeInt(raw, min, max) {
  const s = String(raw ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < min || n > max) return null;
  return n;
}

function parseYmd(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt.getTime();
}

function addDaysYmd(ymd, days) {
  const base = parseYmd(ymd);
  if (base === null) return '';
  const dt = new Date(base + days * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDaysYmd(fromYmd, toYmd) {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / 86400000);
}

function formatKoreanDate(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return '';
  return `${Number(m[1])}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

function compactYmd(ymd) {
  return String(ymd || '').replace(/-/g, '');
}

function formatMinutes(totalMin) {
  const abs = Math.abs(totalMin);
  if (abs < 60) return `${abs}분`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

function sanitizeCsvCell(val) {
  let s = val == null ? '' : String(val).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\r\n ]*[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function hasPersonalInfo(text) {
  const s = String(text || '');
  if (/(?:(?:\+\s*82|\(\+?\s*82\)|(?:^|\D)82[\s.-])[\s.-]*(?:\(0\)|0)?(?:1[016789]|2|[3-6][1-5]|70|50\d)|0(?:1[016789]|2|[3-6][1-5]|70|50\d))[\s.-]?\d{3,4}[\s.-]?\d{4}/.test(s)) return true;
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(s)) return true;
  if (/\d{6}[\s-]?[1-4]\d{6}/.test(s)) return true;
  return false;
}

function showMsg(el, text) {
  if (!el) return;
  if (!text) {
    el.textContent = '';
    el.hidden = true;
    return;
  }
  el.textContent = text;
  el.hidden = false;
}

function copySafe(ctx, root, guard, btn, text, okToast, errEl) {
  const seq = ++guard.seq;
  if (btn) btn.disabled = true;
  showMsg(errEl, '');
  Promise.resolve()
    .then(() => ctx.copy(text))
    .then((res) => {
      if (!root.isConnected || seq !== guard.seq) return;
      if (res === false) throw new Error('copy_failed');
      ctx.toast(okToast);
    })
    .catch(() => {
      if (!root.isConnected || seq !== guard.seq) return;
      showMsg(errEl, '클립보드 복사에 실패했습니다. 화면에 표시된 글을 직접 선택해 복사해 주세요.');
    })
    .finally(() => {
      if (root.isConnected && btn) btn.disabled = false;
    });
}

function findQuestionOption(qKey, val) {
  const q = HOME_QUESTIONS.find((item) => item.key === qKey);
  if (!q) return null;
  return q.options.find((opt) => opt.value === val) || null;
}

function hasCompleteAnswers(ans) {
  if (!ans || typeof ans !== 'object') return false;
  return HOME_QUESTIONS.every((q) => Boolean(findQuestionOption(q.key, ans[q.key])));
}

function scoreHomeRecommendations(ans) {
  const scores = {};
  for (const id of TASK_ORDER) scores[id] = 0;
  for (const q of HOME_QUESTIONS) {
    const map = WEIGHTS[q.key]?.[ans[q.key]] || {};
    for (const [taskId, pts] of Object.entries(map)) {
      if (taskId in scores) scores[taskId] += pts;
    }
  }
  const ranked = TASK_ORDER.slice().sort((a, b) => {
    if (scores[b] !== scores[a]) return scores[b] - scores[a];
    return TASK_ORDER.indexOf(a) - TASK_ORDER.indexOf(b);
  });
  return ranked.slice(0, 3).map((id, idx) => ({
    rank: idx + 1,
    id,
    score: scores[id],
    title: TASKS[id].title,
    summary: TASKS[id].summary,
    reason: buildRecommendationReason(id, idx, ans),
    example: INDUSTRY_EXAMPLES[id]?.[ans.industry] || INDUSTRY_EXAMPLES[id].기타
  }));
}

function buildRecommendationReason(taskId, idx, ans) {
  const hasPts = (key) => (WEIGHTS[key]?.[ans[key]]?.[taskId] || 0) > 0;
  const ind = hasPts('industry') ? findQuestionOption('industry', ans.industry)?.short || '' : '';
  const ch = hasPts('channel') ? findQuestionOption('channel', ans.channel)?.label || '' : '';
  const busy = hasPts('busy') ? findQuestionOption('busy', ans.busy)?.label || '' : '';
  const rep = hasPts('repeat') ? findQuestionOption('repeat', ans.repeat)?.label || '' : '';
  const goal = hasPts('goal') ? findQuestionOption('goal', ans.goal)?.label || '' : '';
  const base = TASKS[taskId].summary;

  const factors = [];
  if (ind) factors.push(`${ind} 운영 환경`);
  if (ch) factors.push(`${ch} 응대`);
  if (busy) factors.push(`${josa(busy, '에')} 드는 시간`);
  if (rep) factors.push(`반복되는 ${rep}`);

  let joined = '';
  if (factors.length === 1) {
    joined = josa(factors[0], '을/를');
  } else if (factors.length === 2) {
    joined = `${josa(factors[0], '과/와')} ${josa(factors[1], '을/를')}`;
  } else if (factors.length >= 3) {
    joined = `${factors.slice(0, -2).join(', ')}, ${josa(factors[factors.length - 2], '과/와')} ${josa(factors[factors.length - 1], '을/를')}`;
  }

  if (joined && goal) {
    const goalTail =
      idx === 0
        ? `${goal} 목표에 가장 먼저 닿도록 돕습니다.`
        : idx === 1
          ? `${goal} 목표에 실질적인 힘을 보탭니다.`
          : `${goal} 목표를 안정적으로 뒷받침합니다.`;
    return `${base} ${joined} 고려해 ${goalTail}`;
  }
  if (joined) {
    return `${base} ${joined} 고려해 매장 실무 흐름을 수월하게 정돈합니다.`;
  }
  if (goal) {
    return `${base} 선택하신 ${goal} 목표에 직접 힘을 보탭니다.`;
  }
  return `${base} 매장 기본 운영을 차근차근 정돈할 때 함께 활용하기 좋습니다.`;
}

function buildClassTaskSummary(ans) {
  const ind = findQuestionOption('industry', ans.industry)?.short || '';
  const busy = findQuestionOption('busy', ans.busy)?.short || '';
  const ch = findQuestionOption('channel', ans.channel)?.short || '';
  const rep = findQuestionOption('repeat', ans.repeat)?.short || '';
  const goal = findQuestionOption('goal', ans.goal)?.short || '';
  const full = `${ind}에서 ${josa(ch, '으로/로')} 오는 ${josa(busy, '과/와')} ${josa(rep, '을/를')} 줄여 ${goal} 과제를 해결하고 싶습니다.`;
  return full.length <= 79 ? full : `${ind} ${ch} 문의의 ${busy} ${rep} 부담을 줄여 ${goal} 과제를 해결하고 싶습니다.`.slice(0, 79);
}

function buildLunchboxSvg(confirmed, limit, newQty) {
  const remain = limit - confirmed;
  const totalW = 360;
  const confW = Math.round((confirmed / limit) * totalW);
  const fitQty = Math.min(Math.max(newQty, 0), remain);
  const fitW = Math.round((fitQty / limit) * totalW);
  const overQty = Math.max(0, newQty - remain);
  const newColor = overQty > 0 ? '#ff5d4f' : '#fed027';
  const freeW = Math.max(0, totalW - confW - fitW);
  return `
    <svg viewBox="0 0 360 40" width="100%" height="40" role="img" aria-label="하루 30개 기준 도시락 주문 잔량 그래프">
      <rect x="0" y="4" width="${totalW}" height="12" fill="#262626"></rect>
      <rect x="0" y="4" width="${confW}" height="12" fill="#8a8a8a"></rect>
      ${fitW > 0 ? `<rect x="${confW}" y="4" width="${fitW}" height="12" fill="${newColor}"></rect>` : ''}
      ${overQty > 0 ? `<rect x="${totalW - 3}" y="0" width="3" height="20" fill="#ff5d4f"></rect>` : ''}
      <text x="0" y="36" font-size="11" fill="#a3a3a3">확정 ${confirmed}개</text>
      <text x="180" y="36" font-size="11" text-anchor="middle" fill="${overQty > 0 ? '#ff5d4f' : '#f2f2f2'}">${overQty > 0 ? `남은 ${remain}개보다 ${overQty}개 많음` : `손님 주문 ${newQty}개`}</text>
      <text x="360" y="36" font-size="11" text-anchor="end" fill="#a3a3a3">${overQty > 0 ? `준비 ${limit}개` : `잔량 ${Math.round((freeW / totalW) * limit)}개`}</text>
    </svg>
  `;
}

function calcLunchboxDemo(newQty) {
  const limit = 30;
  const confirmed = 22;
  const avail = limit - confirmed;
  const afterRemain = avail - newQty;
  if (newQty === 0) {
    return {
      headline: '8개 남음',
      detail: '하루 준비 30개 중 22개가 확정되어 지금 8개 더 받을 수 있습니다.',
      reply: '문의 주셔서 감사합니다. 오늘 도시락은 현재 8개까지 주문 가능합니다. 원하시는 수량과 희망 시간을 알려주시면 가능 여부를 확인해 안내해 드리겠습니다.',
      svg: buildLunchboxSvg(confirmed, limit, 0)
    };
  }
  if (afterRemain > 0) {
    return {
      headline: `${afterRemain}개 남음`,
      detail: `남은 8개에서 새 주문 ${newQty}개를 받으면 ${afterRemain}개 남습니다.`,
      reply: `문의 주셔서 감사합니다. 현재 잔량이 남아 오늘 도시락 ${newQty}개 주문 가능합니다. 희망하시는 시간과 성함을 남겨 주시면 일정을 확인해 안내해 드리겠습니다.`,
      svg: buildLunchboxSvg(confirmed, limit, newQty)
    };
  }
  if (afterRemain === 0) {
    return {
      headline: '오늘 물량 딱 맞게 마감',
      detail: '남은 8개에 새 주문 8개를 받으면 오늘 준비한 30개가 모두 채워집니다.',
      reply: '문의 주셔서 감사합니다. 현재 남은 수량이 8개여서 요청하신 8개까지 접수 가능합니다. 희망하시는 시간과 성함을 남겨 주시면 조리 일정을 확인해 안내해 드리겠습니다.',
      svg: buildLunchboxSvg(confirmed, limit, newQty)
    };
  }
  const over = Math.abs(afterRemain);
  return {
    headline: `${over}개 초과`,
    detail: `현재 8개 남았는데 새 주문 ${newQty}개는 남은 8개보다 ${over}개 많습니다.`,
    reply: `문의 주셔서 감사합니다. 현재 남은 도시락이 8개여서 요청하신 ${newQty}개는 남은 8개보다 ${over}개 많습니다. 가능한 8개만 먼저 접수하실지 일정 조정을 원하시는지 알려주시면 확인해 안내해 드리겠습니다.`,
    svg: buildLunchboxSvg(confirmed, limit, newQty)
  };
}

export function home(ctx) {
  const { root, esc } = ctx;
  const guard = { seq: 0 };
  let isSample = false;
  let demoQty = 0;

  const savedAns = hasCompleteAnswers(ctx.state?.answers) ? { ...ctx.state.answers } : null;

  const renderSelect = (q) => `
    <div class="home-q-row">
      <label for="${q.id}">${esc(q.label)}</label>
      <select id="${q.id}">
        <option value="">${esc(q.options[0]?.label ? '예) ' + q.options[0].label : '항목 선택')}</option>
        ${q.options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
      </select>
    </div>
  `;

  root.innerHTML = `
    <div class="home-board">
      <section class="result home-today" id="home-right" tabindex="-1" aria-label="오늘 할 일"></section>
      <section class="stack home-diag" aria-labelledby="home-diag-title">
        <div class="home-diag-head">
          <h2 id="home-diag-title">내 가게에 맞는 업무 찾기</h2>
          <p class="lead">다섯 가지에 답하면 먼저 쓸 업무 세 가지를 골라 드립니다.</p>
        </div>
        <div id="home-sample-note" class="note" hidden>
          예시로 채운 답입니다. 저장되지 않으며 새로 쓰기를 누르면 직접 고를 수 있습니다.
        </div>
        <form id="home-form" class="stack home-form" novalidate>
          <div class="home-q-list">
            ${HOME_QUESTIONS.map(renderSelect).join('')}
          </div>
          <p id="home-err" class="error" hidden></p>
          <div class="actions home-form-actions">
            <button type="button" class="primary" id="home-submit">맞춤 업무 3가지 보기</button>
            <button type="button" id="home-sample">예시 채우기</button>
            <button type="button" id="home-clear" hidden>새로 쓰기</button>
          </div>
        </form>
      </section>
    </div>
  `;

  const form = root.querySelector('#home-form');
  const errEl = root.querySelector('#home-err');
  const sampleNote = root.querySelector('#home-sample-note');
  const clearBtn = root.querySelector('#home-clear');
  const rightEl = root.querySelector('#home-right');

  form.addEventListener('submit', (e) => e.preventDefault());

  const readFormAnswers = () => {
    const out = {};
    for (const q of HOME_QUESTIONS) {
      out[q.key] = root.querySelector(`#${q.id}`).value;
    }
    return out;
  };

  const writeFormAnswers = (ans) => {
    for (const q of HOME_QUESTIONS) {
      const el = root.querySelector(`#${q.id}`);
      el.value = ans && findQuestionOption(q.key, ans[q.key]) ? ans[q.key] : '';
    }
  };

  const syncSampleUi = () => {
    sampleNote.hidden = !isSample;
    clearBtn.hidden = !isSample;
  };

  function renderDemoPanel() {
    const info = calcLunchboxDemo(demoQty);
    rightEl.innerHTML = `
      <div class="today home-demo">
        <figure class="today-photo">
          <img src="/assets/v13/img/path-cafe-vr.webp" alt="카운터에서 손님 주문을 받는 가게" width="1920" height="1080" decoding="sync">
        </figure>
        <div class="today-body">
          <p class="today-kicker"><span class="today-dot" aria-hidden="true"></span>오늘 할 일 예시, 도시락집</p>
          <h2 class="today-title">손님이 도시락을 더 주문할 수 있는지 묻습니다.<b>몇 개를 더 받을 수 있을까요?</b></h2>
          <div class="today-ask home-demo-controls">
            <label for="home-demo-qty">손님이 원하는 개수</label>
            <div class="today-ask-row">
              <input id="home-demo-qty" type="number" min="0" max="99" step="1" inputmode="numeric" value="${esc(String(demoQty))}">
              <div class="today-quick" role="group" aria-label="빠른 입력">
                <button type="button" class="demo-quick-btn" data-demo-qty="0">0개</button>
                <button type="button" class="demo-quick-btn" data-demo-qty="5">5개</button>
                <button type="button" class="demo-quick-btn" data-demo-qty="8">8개</button>
                <button type="button" class="demo-quick-btn" data-demo-qty="12">12개</button>
              </div>
            </div>
          </div>
          <p id="home-demo-err" class="error" hidden></p>
          <div id="home-demo-live" class="today-live">
            <div class="today-answer">
              <div class="big" id="home-demo-big">${esc(info.headline)}</div>
              <p id="home-demo-detail">${esc(info.detail)}</p>
            </div>
            <div id="home-demo-svg" class="today-meter">${info.svg}</div>
            <div class="today-reply">
              <p class="today-reply-label">손님께 보낼 답장</p>
              <div class="output" id="home-demo-reply">${esc(info.reply)}</div>
            </div>
            <div class="today-actions">
              <button type="button" class="primary today-go" id="home-demo-copy">답장 복사</button>
              <button type="button" class="today-sub" id="home-demo-open">내 가게 숫자로 계산하기</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const qtyInput = rightEl.querySelector('#home-demo-qty');
    const demoErr = rightEl.querySelector('#home-demo-err');
    const liveBox = rightEl.querySelector('#home-demo-live');
    const bigEl = rightEl.querySelector('#home-demo-big');
    const detailEl = rightEl.querySelector('#home-demo-detail');
    const svgEl = rightEl.querySelector('#home-demo-svg');
    const replyEl = rightEl.querySelector('#home-demo-reply');
    const copyBtn = rightEl.querySelector('#home-demo-copy');

    const markQuick = () => {
      rightEl.querySelectorAll('[data-demo-qty]').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.getAttribute('data-demo-qty') === String(demoQty) ? 'true' : 'false');
      });
    };
    markQuick();

    const updateDemo = (raw) => {
      guard.seq++;
      const parsed = parseSafeInt(raw, 0, 99);
      if (parsed === null) {
        liveBox.hidden = true;
        showMsg(demoErr, '손님이 원하는 개수는 0에서 99 사이의 정수로 입력해 주세요.');
        return;
      }
      demoQty = parsed;
      markQuick();
      showMsg(demoErr, '');
      liveBox.hidden = false;
      const next = calcLunchboxDemo(parsed);
      bigEl.textContent = next.headline;
      detailEl.textContent = next.detail;
      svgEl.innerHTML = next.svg;
      replyEl.textContent = next.reply;
    };

    qtyInput.addEventListener('input', () => updateDemo(qtyInput.value));
    rightEl.querySelectorAll('[data-demo-qty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-demo-qty');
        qtyInput.value = v;
        updateDemo(v);
      });
    });
    copyBtn.addEventListener('click', () => {
      copySafe(ctx, root, guard, copyBtn, replyEl.textContent, '체험 답장을 복사했습니다.', demoErr);
    });
    rightEl.querySelector('#home-demo-open').addEventListener('click', () => ctx.go('order'));
  }

  function renderDiagnosisPanel(ans, scrollMobile) {
    const recs = scoreHomeRecommendations(ans);
    const summaryText = buildClassTaskSummary(ans);
    const [first, ...rest] = recs;
    rightEl.innerHTML = `
      <div class="today today-plan">
        <div class="today-body">
          <p class="today-kicker"><span class="today-dot" aria-hidden="true"></span>${isSample ? '예시 답으로 고른 첫 업무' : '오늘 먼저 할 일'}</p>
          <h2 class="today-title"><b>${esc(first.title)}</b></h2>
          <p class="today-why">${esc(first.reason)}</p>
          <p class="today-example">${esc(first.example)}</p>
          <div class="today-actions">
            <button type="button" class="primary today-go" data-go-task="${esc(first.id)}">이 업무 바로 시작</button>
          </div>
          <ol class="today-next" aria-label="다음 업무">
            ${rest
              .map(
                (r) => `
              <li class="today-next-row">
                <span class="today-next-rank">${r.rank}</span>
                <span class="today-next-text"><strong>${esc(r.title)}</strong><span>${esc(r.reason)}</span></span>
                <button type="button" class="today-sub" data-go-task="${esc(r.id)}">열기</button>
              </li>
            `
              )
              .join('')}
          </ol>
          <div class="today-class">
            <p class="today-reply-label">수업 신청서에 붙일 한 문장 <span class="today-count">${summaryText.length}자</span></p>
            <div class="output" id="home-summary-out">${esc(summaryText)}</div>
            <p class="today-note">무료 실습은 지금 사전 신청을 받고, 유료 맞춤 출강은 2027년 2월 1일부터 신청을 받습니다.</p>
            <p id="home-res-err" class="error" hidden></p>
            <div class="today-actions">
              <button type="button" class="today-sub is-strong" id="home-copy-summary">한 문장 복사</button>
              <a class="today-link" href="/ai/owners/">수업 신청 열기</a>
            </div>
          </div>
          <div class="today-tools">
            <button type="button" id="home-save-ans">진단 저장</button>
            <button type="button" id="home-reset-ans">다시 진단</button>
            <button type="button" id="home-clear-saved" ${Object.keys(ctx.state?.answers || {}).length > 0 ? '' : 'hidden'}>저장된 진단 삭제</button>
            <button type="button" id="home-show-demo">도시락집 예시 보기</button>
          </div>
        </div>
      </div>
    `;

    const resErr = rightEl.querySelector('#home-res-err');
    rightEl.querySelectorAll('[data-go-task]').forEach((btn) => {
      btn.addEventListener('click', () => ctx.go(btn.getAttribute('data-go-task')));
    });

    const copySummaryBtn = rightEl.querySelector('#home-copy-summary');
    copySummaryBtn.addEventListener('click', () => {
      copySafe(ctx, root, guard, copySummaryBtn, summaryText, '수업 과제 한 문장을 복사했습니다.', resErr);
    });

    rightEl.querySelector('#home-save-ans').addEventListener('click', () => {
      showMsg(resErr, '');
      if (isSample) {
        showMsg(resErr, '예시 화면에서는 저장할 수 없습니다. 새로 쓰기를 누른 뒤 직접 선택해 주세요.');
        ctx.toast('예시 자료는 저장되지 않습니다.');
        return;
      }
      const ok = ctx.save({
        answers: {
          industry: ans.industry,
          busy: ans.busy,
          channel: ans.channel,
          repeat: ans.repeat,
          goal: ans.goal,
          savedAt: ctx.today()
        }
      });
      if (!ok) {
        showMsg(resErr, '진단 결과 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }
      rightEl.querySelector('#home-clear-saved').hidden = false;
      syncSampleUi();
      ctx.toast('진단 결과를 저장했습니다.');
    });

    rightEl.querySelector('#home-clear-saved').addEventListener('click', () => {
      showMsg(resErr, '');
      const ok = ctx.save({ answers: {} });
      if (!ok) {
        showMsg(resErr, '저장된 진단을 비우지 못했습니다. 다시 시도해 주세요.');
        return;
      }
      rightEl.querySelector('#home-clear-saved').hidden = true;
      syncSampleUi();
      ctx.toast('저장된 진단을 삭제했습니다.');
    });

    rightEl.querySelector('#home-reset-ans').addEventListener('click', () => {
      guard.seq++;
      showMsg(errEl, '');
      isSample = false;
      syncSampleUi();
      writeFormAnswers(null);
      renderDemoPanel();
    });

    rightEl.querySelector('#home-show-demo').addEventListener('click', () => {
      guard.seq++;
      renderDemoPanel();
    });

    if (scrollMobile) {
      rightEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      rightEl.focus({ preventScroll: true });
      // 두 번 누르면 둘째 누름이 방금 손 밑으로 온 「다시 진단」에 닿아 고른 답이 지워졌다. 잠깐 누름을 받지 않는다.
      rightEl.style.pointerEvents = 'none';
      setTimeout(() => { rightEl.style.pointerEvents = ''; }, 600);
    }
  }

  HOME_QUESTIONS.forEach((q) => {
    root.querySelector(`#${q.id}`).addEventListener('change', () => {
      guard.seq++;
      showMsg(errEl, '');
      const current = readFormAnswers();
      if (hasCompleteAnswers(current)) {
        renderDiagnosisPanel(current, false);
      } else {
        renderDemoPanel();
      }
    });
  });

  root.querySelector('#home-submit').addEventListener('click', () => {
    guard.seq++;
    showMsg(errEl, '');
    const current = readFormAnswers();
    const missing = HOME_QUESTIONS.find((q) => !findQuestionOption(q.key, current[q.key]));
    if (missing) {
      showMsg(errEl, `${missing.label} 항목을 선택해 주세요.`);
      root.querySelector(`#${missing.id}`).focus();
      return;
    }
    renderDiagnosisPanel(current, true);
  });

  root.querySelector('#home-sample').addEventListener('click', () => {
    guard.seq++;
    isSample = true;
    syncSampleUi();
    showMsg(errEl, '');
    const sample = {
      industry: '꽃집',
      busy: 'faq_reply',
      channel: 'chat',
      repeat: 'rule_explain',
      goal: 'fast_reply'
    };
    writeFormAnswers(sample);
    renderDiagnosisPanel(sample, true);
  });

  clearBtn.addEventListener('click', () => {
    guard.seq++;
    isSample = false;
    syncSampleUi();
    showMsg(errEl, '');
    writeFormAnswers(null);
    renderDemoPanel();
  });

  if (savedAns) {
    writeFormAnswers(savedAns);
    renderDiagnosisPanel(savedAns, false);
  } else {
    renderDemoPanel();
  }
}

function detectInquiryTopics(inquiry) {
  const s = String(inquiry || '').trim();
  if (!s) return [];
  const topics = [];
  if (/가격|값|얼마|비용|금액|단가|할인|추가|원|결제|카드|계좌|입금/.test(s)) topics.push('가격');
  if (/시간|언제|몇\s*시|영업|휴무|오픈|마감|오늘|내일|주말|평일|일요일|토요일|오전|오후/.test(s)) topics.push('시간');
  if (/메뉴|상품|종류|가능|제작|주문|예약|포장|구성|사이즈|추천|있나요|되나요/.test(s)) topics.push('서비스');
  if (/배송|배달|택배|수령|픽업|취소|환불|변경|교환|주차|보관|알레르기|당일|규정|규칙|최소/.test(s)) topics.push('규칙');
  if (/위치|어디|주소|주차|찾아|방문|수령|픽업|길/.test(s)) topics.push('위치');
  if (topics.length === 0) topics.push('서비스', '시간');
  return topics;
}

function checkProfileGaps(prof, topics) {
  const ind = INDUSTRY_HINTS[prof.industry] ? prof.industry : '기타';
  const hint = INDUSTRY_HINTS[ind];
  const gaps = [];
  if (!prof.shop) gaps.push('가게 이름이 비어 있어 인사말에 상호를 넣지 못했습니다.');
  if (!prof.industry) gaps.push('업종을 선택하면 업종에 맞는 세부 점검을 받을 수 있습니다.');
  if (!prof.hours) {
    gaps.push(topics.includes('시간') ? '손님이 시간을 물었는데 영업시간과 휴무일 칸이 비어 있습니다.' : '영업시간과 휴무일을 적어 두면 방문 시간 문의에 바로 답할 수 있습니다.');
  }
  if (!prof.service) {
    gaps.push(topics.includes('서비스') ? '손님이 상품이나 가능 여부를 물었는데 주요 상품과 서비스 칸이 비어 있습니다.' : '주요 상품과 서비스를 적어 두면 가능한 품목을 정확히 안내합니다.');
  }
  if (!prof.price) {
    gaps.push(topics.includes('가격') ? '손님이 금액을 물었는데 대표 가격 안내 칸이 비어 있습니다.' : '대표 가격대를 적어 두면 반복되는 금액 문의를 빠르게 줄입니다.');
  }
  if (!prof.rules) {
    gaps.push(topics.includes('규칙') ? '손님이 수령이나 예약 기준을 물었는데 매장 규칙 칸이 비어 있습니다.' : '예약과 배송, 취소 규칙을 적어 두면 오해를 미리 줄일 수 있습니다.');
  }
  if (!prof.region && topics.includes('위치')) {
    gaps.push('손님이 위치나 방문 정보를 물었는데 지역과 위치 안내 칸이 비어 있습니다.');
  }
  const combined = `${prof.service} ${prof.hours} ${prof.price} ${prof.rules} ${prof.region}`;
  for (const chk of hint.checks) {
    if (!chk.pattern.test(combined)) {
      gaps.push(`${ind} 업종에서 자주 묻는 ${chk.label} 내용이 아직 보이지 않습니다.`);
    }
  }
  return gaps;
}

function buildFaqDraft(prof, inquiry, topics, later = false) {
  const name = prof.shop || '저희 매장';
  const tone = prof.tone || TONE_OPTIONS[0];
  const isConcise = tone.includes('간결');
  const isFormal = tone.includes('정중');

  const lines = [];
  if (isFormal) {
    lines.push(`안녕하십니까, ${name}입니다. 문의해 주신 내용 안내해 드립니다.`);
  } else if (isConcise) {
    lines.push(`안녕하세요, ${name} 안내드립니다.`);
  } else {
    lines.push(`안녕하세요, ${name}입니다. 문의 주셔서 감사합니다.`);
  }

  const isCompleteSentence = (s) =>
    /(?:니다|는다|란다|된다|한다|있다|없다|어렵다|가능하다|불가하다|세요|셔요|해요|돼요|되요|어요|아요|여요|예요|이에요|네요|군요|나요|까요|지요|죠|십시오|시오)[.!?]?$/.test(s);
  const formatLine = (prefix, raw) => {
    const parts = String(raw || '').split('\n').map((s) => s.trim()).filter(Boolean);
    if (parts.some(isCompleteSentence)) {
      return parts
        .map((p) => (isCompleteSentence(p) ? (/[.!?]$/.test(p) ? p : `${p}.`) : `${p.replace(/[.]+$/, '')}입니다.`))
        .join(' ');
    }
    return `${prefix} ${parts.map((p) => p.replace(/[.]+$/, '')).join(', ')}입니다.`;
  };

  if (topics.includes('서비스')) {
    lines.push(
      prof.service
        ? formatLine('현재 이용 가능한 주요 상품과 서비스는', prof.service)
        : '문의하신 상품의 당일 준비 가능 여부는 매장 재고를 확인해 바로 안내해 드리겠습니다.'
    );
  }
  if (topics.includes('시간')) {
    lines.push(
      prof.hours
        ? formatLine('영업시간은', prof.hours)
        : '원하시는 방문이나 수령 시간대를 알려주시면 가능한 일정을 확인해 말씀드리겠습니다.'
    );
  }
  if (topics.includes('가격')) {
    lines.push(
      prof.price
        ? formatLine('대표 가격 기준은', prof.price)
        : '정확한 금액은 선택하시는 품목과 구성을 확인한 뒤 안내해 드리겠습니다.'
    );
  }
  if (topics.includes('규칙')) {
    lines.push(
      prof.rules
        ? formatLine('이용 및 수령 기준은', prof.rules)
        : '수령 방식과 예약 변경 기준은 원하시는 일정을 말씀해 주시면 함께 안내해 드리겠습니다.'
    );
  }
  if (topics.includes('위치')) {
    lines.push(
      prof.region
        ? formatLine('매장 위치는', prof.region)
        : '방문하실 매장 주소와 찾아오시는 길은 확인 후 바로 함께 안내해 드리겠습니다.'
    );
  }
  if (later) lines.push('문의하신 나머지 부분은 확인한 뒤 마저 안내해 드리겠습니다.');

  if (isFormal) {
    lines.push('원하시는 일정이나 세부 내용을 남겨 주시면 확인 후 정성껏 도와드리겠습니다. 감사합니다.');
  } else if (isConcise) {
    lines.push('희망하시는 날짜와 수령 방법을 남겨 주시면 바로 확인해 드리겠습니다.');
  } else {
    lines.push('원하시는 날짜나 더 궁금한 점을 편하게 남겨 주시면 맞춰서 챙겨 드리겠습니다. 좋은 하루 보내세요.');
  }
  return lines.join('\n\n');
}

function buildSolioStoreRows(prof, todayStr) {
  const rows = [];
  if (!prof) return rows;
  const seen = new Set();
  const pushRow = (item, value) => {
    if (!item || !value || seen.has(item)) return;
    seen.add(item);
    rows.push(['기준', item, value, todayStr]);
  };
  const hours = String(prof.hours || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(', ');
  if (hours) pushRow('영업시간', hours);
  if (prof.price) {
    for (const raw of String(prof.price).split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line || /[~∼]|(?:^|\s)-\d/.test(line)) continue;
      if (/(?:^|\s)\d[\d,]*\s*원?\s*-\s*\d[\d,]*\s*원?/.test(line)) continue;
      if (/(?:^|\s)(?:약|대략|평균|최소|최대|전후|내외)\s*\d[\d,]*\s*원?$/.test(line)) continue;
      const only = line.match(/^(\d{1,3}(?:,\d{3})+|\d+)\s*원?$/);
      if (only) {
        const num = only[1].replace(/,/g, '');
        if (/^[1-9]\d*$/.test(num) && Number.isSafeInteger(Number(num))) pushRow('가격', num);
        continue;
      }
      const m = line.match(/^(.+?)(?:\s*:\s*|\s+-\s+|\s+)(\d{1,3}(?:,\d{3})+|\d+)\s*원?$/);
      if (!m) continue;
      const name = m[1].trim();
      const num = m[2].replace(/,/g, '');
      if (!/^[1-9]\d*$/.test(num) || !Number.isSafeInteger(Number(num))) continue;
      if (!/^[가-힣a-zA-Z0-9 -]{1,40}$/.test(name) || !/[가-힣a-zA-Z]/.test(name)) continue;
      if (/^-|-$/.test(name) || /\d\s*원|\s\d{4,}$/.test(name)) continue;
      pushRow(`가격/${name}`, num);
    }
  }
  if (prof.rules) {
    const buckets = { 배송: [], 예약안내: [], 환불: [], 주차: [] };
    for (const raw of String(prof.rules).split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line || /비공개|대외비|내부용|내부\s*메모|(?:공개|노출|안내)\s*금지/.test(line)) continue;
      if (/배송|배달|택배|발송|수령|픽업|퀵/.test(line)) buckets.배송.push(line);
      else if (/예약|마감/.test(line)) buckets.예약안내.push(line);
      else if (/취소|환불|변경|교환|반품/.test(line)) buckets.환불.push(line);
      else if (/주차|발렛/.test(line)) buckets.주차.push(line);
    }
    for (const key of ['배송', '예약안내', '환불', '주차']) {
      if (buckets[key].length) pushRow(key, [...new Set(buckets[key])].join(', '));
    }
  }
  return rows;
}

function buildProfileAiPrompt(prof, alias, inquiry, topics, draft, gaps) {
  const lines = [
    '사장님 가게 비서로서 아래 가게 기준 정보만 사용해 손님 문의에 보낼 답장을 자연스럽게 다듬어 주세요.',
    '가게 기준 정보에 없는 사실은 추측하지 말고 금액이나 수량 등 숫자를 임의로 계산하거나 바꾸지 마세요.',
    '비어 있는 정보가 필요한 질문이라면 매장 확인 후 안내하겠다는 문장으로 정중히 적어 주세요.',
    '',
    '[가게 기준 정보]',
    `상호 ${prof.shop || '미입력'}`,
    `업종 ${prof.industry || '미입력'}`,
    `위치 ${prof.region || '미입력'}`,
    `영업시간 ${prof.hours || '미입력'}`,
    `주요 서비스 ${prof.service || '미입력'}`,
    `대표 가격 ${prof.price || '미입력'}`,
    `운영 규칙 ${prof.rules || '미입력'}`,
    `원하는 말투 ${prof.tone || TONE_OPTIONS[0]}`,
    '',
    '[손님 문의 원문]',
    `고객 별칭 ${alias}`,
    `질문 분류 ${topics.join(', ')}`,
    inquiry,
    '',
    '[먼저 작성한 1차 초안]',
    draft,
    '',
    '[점검에서 확인된 빠진 항목]',
    gaps.length > 0 ? gaps.join('\n') : '핵심 항목 모두 입력됨',
    '',
    '[작성 요청]',
    '1. 선택한 말투를 살려 바로 복사해 보낼 수 있는 최종 답장 1개를 작성해 주세요.',
    '2. 가게 정보에 적어 두면 다음 문의부터 더 빨라질 규칙 한 줄을 마지막에 제안해 주세요.'
  ];
  return lines.join('\n');
}

/* 「우리 가게 한 장」(../sheet/)에 적은 글을 이 화면의 칸으로 옮긴다.
 * 운영 조건 한 줄에는 여는 시간과 예약 규칙이 함께 적힌다. 「영업시간:」, 「위치:」로 시작하는 줄은 그 칸으로 통째로 보낸다.
 * 「영업시간:」 줄이 없으면 쉼표로 나눈 토막 가운데 요일과 시각, 연다거나 쉰다는 말로만 된 토막을 영업시간 칸으로 보낸다.
 * 다른 말이 섞인 토막(「평일 10% 할인」, 「저녁 6시 마감」)은 규칙 칸에 남고, 요일만 있는 토막(「매주 월, 화 휴무」의 「매주 월」)은 이어지는 토막과 함께 움직인다. */
const SHEET_FIELDS = { shop: '가게 이름', region: '지역과 위치 안내', hours: '영업시간과 휴무일', service: '주요 상품과 서비스', price: '대표 가격 안내', rules: '예약과 배송 및 매장 규칙' };
const CLOCK = /\d{1,2}\s*시(?!간)|\d{1,2}:\d{2}|24\s*시간|정오|자정|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*시(?!간)/;
const CLOSED = /휴[무일업]|무휴|쉬는\s*날|쉽니다|쉬[어고며]|쉼|닫[아고습]/;
const DAY = /[월화수목금토일]요일|평일|주말|주중|매일|매주|매달|매월|격주|(?:첫|둘|셋|넷|다섯)째|마지막|공휴일|명절|설날?|추석|연휴|신정|구정|성탄절|크리스마스|어린이날|당일|[월화수목금토일]/g;
const OPEN_WORDS = /영업\s*시간|운영\s*시간|오픈\s*시간|여는\s*시간|점심\s*시간|쉬는\s*(?:날|시간)|브레이크\s*타임|라스트\s*오더|24\s*시간|정기|임시|연중|무휴|휴[무일업]일?|쉽니다|쉬[어고며]요?|쉼|문을?|엽니다|열[어고며]요?|닫습니다|닫[아고]요?|영업|운영|오픈|오전|오후|아침|점심|낮|저녁|밤|새벽|정오|자정/g;
const TIMES = /\d{1,2}:\d{2}|\d{1,2}\s*시(?!간)(?:\s*\d{1,2}\s*분|\s*반)?|(?:열한|열두|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)\s*시(?!간)(?:\s*반)?|\d{1,2}(?=\s*[~∼～\-–—])/g;
const JOINTS = /부터|까지|에서|에는|에만|번째|합니다|입니다|이에요|예요|이고|이며|하고|하며|해요|제외|빼고|모두|그리고|또는|이나|[은는이가을를에도만과와및주\s~∼～\-–—:：.·()[\]/]/g;
/** 쉼표로 나눈 토막이 무엇을 말하는가: 'hours' 여닫는 때, 'day' 요일뿐, 'rule' 그 밖의 약속 */
function bitKind(bit) {
  const left = bit.replace(OPEN_WORDS, ' ').replace(TIMES, ' ').replace(DAY, ' ').replace(JOINTS, '');
  if (left) return 'rule';
  return CLOCK.test(bit) || CLOSED.test(bit) ? 'hours' : 'day';
}
const DAY_END = /(?:[월화수목금토일](?:요일)?|평일|주말|공휴일|명절|설날?|추석|(?:첫|둘|셋|넷|다섯)째)\s*$/;
/** 운영 조건 한 줄을 여는 시간과 나머지 약속으로 나눈다. 앞의 약속에 기대는 말(「단,」)이 있으면 나누지 않는다 */
function splitHours(row) {
  const bits = row.split(/,(?!\d{3}(?!\d))\s*/).filter((s) => s.trim()), hours = [], rules = [];
  if (bits.some((s) => /^(?:단|다만|대신|그\s*외|이\s*외|나머지)(?=\s|$)/.test(s.trim()))) return ['', row];
  let to = null, wait = [];
  bits.forEach((bit, i) => {
    const kind = bitKind(bit);
    // 「쉬는 날: 토요일, 일요일」처럼 요일을 잇달아 적은 것은 앞 토막에 붙인다
    if (kind === 'day' && !wait.length && to && DAY_END.test(bits[i - 1])) { to.push(bit); return; }
    wait.push(bit);
    if (kind === 'day') return;
    to = kind === 'hours' ? hours : rules; to.push(...wait); wait = [];
  });
  rules.push(...wait);
  return hours.length ? (rules.length ? [hours.join(', '), rules.join(', ')] : [row, '']) : ['', row];
}
/** 한 줄 칸으로 가는 글은 줄바꿈이 사라져 앞뒤 낱말이 붙는다. 쉼표로 잇는다 */
const oneRow = (s) => String(s || '').split('\n').map((r) => r.replace(/^\s*[-•*·]\s+/, '').replace(/[\s,，、/]+$/, '').trim()).filter(Boolean)
  .reduce((a, r) => (a ? a + (/[.!?]$/.test(a) ? ' ' : ', ') + r : r), '');
/** 운영 조건을 영업시간, 위치, 규칙으로 나눈다 */
function splitTerms(terms) {
  const hours = [], region = [];
  let rows = (terms || '').split('\n');
  // 그 이름으로 시작하는 줄을 제 칸으로 보낸다
  const pick = (name, to) => { rows = rows.filter((row) => { const m = name.exec(row); if (m) to.push(m[1]); return !m; }); };
  pick(/^영업\s*시간\s*[:：]\s*(\S.*)$/u, hours);
  pick(/^위치\s*[:：]\s*(\S.*)$/u, region);
  if (hours.length) pick(/^((?:쉬는\s*날|휴무일?|영업일)\s*[:：]\s*\S.*)$/u, hours);
  else rows = rows.map((row) => { const [open, rest] = splitHours(row); if (open) hours.push(open); return rest; });
  return { rules: rows.filter(Boolean).join('\n'), hours: hours.join(', '), region: region.join(', ') };
}
export function profileFromSheet(sheet) {
  const prof = sheetTo('desk', sheet), terms = prof.rules || '', sure = (s) => sureSheet({ terms: s }).terms || '';
  Object.assign(prof, splitTerms(terms));
  // 「9시~19시, 확인 필요」를 나누면 표시가 규칙 칸으로 떨어져 9시~19시가 아는 시간처럼 선다. 나눈 칸이 확인이 끝난 말만 나눈 것과 다르면 나누지 않는다
  if (sure(terms) !== terms) { const known = splitTerms(sure(terms)); if (['hours', 'region', 'rules'].some((k) => sure(prof[k]) !== known[k])) Object.assign(prof, { hours: '', region: '', rules: terms }); }
  for (const k of ['shop', 'service']) if (prof[k]) prof[k] = oneRow(prof[k]);
  return prof;
}
/* 아직 모르는 것은 「지퍼 갈기 확인 필요」처럼 적어 둔다. 칸에는 적은 그대로 두고, 손님께 드리는 글과 파일에는 확인이 끝난 말만 쓴다 */
const SURE_AS = { shop: 'name', region: 'way', hours: 'terms', service: 'goods', price: 'price', rules: 'terms' };
// 상품 칸에 「펌(값 확인 필요)」이라고 적으셨으면 값 칸의 이름 없는 값도 펌의 값이 아니니 값은 상품과 함께 본다
const asSheet = (prof, k) => ({ [SURE_AS[k]]: prof[k], ...(k === 'price' && { goods: prof.service }) });
export function sureProfile(prof) {
  const out = { ...prof };
  for (const [k, id] of Object.entries(SURE_AS)) {
    const said = asSheet(prof, k), sure = sureSheet(said)[id];
    if (sure !== cleanSheet(said)[id]) out[k] = sure || '';
  }
  return out;
}
// 「주말」을 모르는데 토요일을 물으셨다면 모르는 것을 물으신 것이다
const KIN = [['주말', /토요일|일요일|토욜|일욜/], ['평일', /[월화수목금]요일/], ['공휴일', /휴일|명절|연휴|설날|추석/]];
/** 손님이 물은 것 가운데 아직 모른다고 적은 것이 있는가. 띄어쓰기는 보지 않고, 「펌」 같은 한 글자는 낱말이 똑같을 때만 본다 */
export function askedUnsure(prof, sure, inquiry) {
  const said = inquiry.replace(/\s+/g, ''), asked = namesIn(inquiry);
  const about = (w) => (w.length < 2 ? asked.includes(w) : /^\d/.test(w) ? new RegExp(`(?:^|\\D)${w.replace(/\s/g, '')}`).test(said)
    : said.includes(w) || asked.some((a) => a.length > 1 && w.startsWith(a)) || KIN.some(([all, one]) => (w === all && one.test(said)) || (one.test(w) && said.includes(all))));
  return Object.entries(SURE_AS).some(([k, id]) => {
    const known = namesIn(sure[k]);
    return (openNames(asSheet(prof, k))[id] || []).some((w) => !known.includes(w) && about(w));
  });
}

export function profile(ctx) {
  const { root, esc } = ctx;
  const guard = { seq: 0 };
  let isSample = false;

  const savedProf = ctx.state?.profile || {};
  const initialIndustry = savedProf.industry || (INDUSTRY_HINTS[ctx.state?.answers?.industry] ? ctx.state.answers.industry : '');

  root.innerHTML = `
    <h2>가게 비서 설정과 맞춤 답장</h2>
    <p class="lead">가게 정보와 규칙, 말투를 저장해 두고 실제 문의가 오면 맞춤 답장 초안과 솔리오 업무 폴더용 파일을 바로 준비합니다.</p>
    <div class="split">
      <section class="stack">
        <div id="prof-sample-note" class="note" hidden>
          예시 가게 정보가 채워진 화면입니다. 실제 자료와 섞이지 않도록 저장은 잠겨 있으며 새로 쓰기를 누르면 직접 입력할 수 있습니다.
        </div>
        <form id="prof-form" class="stack" novalidate>
          <div class="actions">
            <a class="go" data-sheet-go href="../sheet/?from=desk" hidden>가게 이야기 먼저 적기</a>
            <button type="button" id="prof-sample">예시 채우기</button>
            <button type="button" id="prof-clear">새로 쓰기</button>
            <button type="button" id="prof-restore" hidden>저장된 내 정보 불러오기</button>
            <button type="button" id="prof-sheet-get" hidden>우리 가게 한 장 가져오기</button>
          </div>
          <div id="prof-sheet" class="stack" role="status" hidden></div>
          <p class="muted" data-sheet-go hidden>여섯 줄을 먼저 적으면 빈칸이 한 번에 채워지고 광고 대본도 무료로 드립니다.</p>
          <div class="pair">
            <div>
              <label for="prof-industry">업종</label>
              <select id="prof-industry">
                <option value="">선택해 주세요</option>
                ${Object.keys(INDUSTRY_HINTS)
                  .map((k) => `<option value="${esc(k)}">${esc(k)}</option>`)
                  .join('')}
              </select>
            </div>
            <div>
              <label for="prof-shop">가게 이름</label>
              <input id="prof-shop" type="text" maxlength="80">
            </div>
          </div>
          <div class="pair">
            <div>
              <label for="prof-region">지역과 위치 안내</label>
              <input id="prof-region" type="text" maxlength="160">
            </div>
            <div>
              <label for="prof-tone">응대 말투</label>
              <select id="prof-tone">
                ${TONE_OPTIONS.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div>
            <label for="prof-hours">영업시간과 휴무일</label>
            <input id="prof-hours" type="text" maxlength="200">
          </div>
          <div>
            <label for="prof-service">주요 상품과 서비스</label>
            <input id="prof-service" type="text" maxlength="240">
          </div>
          <div>
            <label for="prof-price">대표 가격 안내</label>
            <textarea id="prof-price" rows="2" maxlength="500"></textarea>
          </div>
          <div>
            <label for="prof-rules">예약과 배송 및 매장 규칙</label>
            <textarea id="prof-rules" rows="3" maxlength="800"></textarea>
          </div>
          <div class="actions">
            <button type="button" id="prof-save">가게 정보 저장</button>
          </div>
          <p id="prof-unsure" class="muted" role="status" hidden></p>
          <div class="item stack">
            <strong>실제 문의 넣어 맞춤 답장 만들기</strong>
            <p class="muted">손님 이름이나 연락처 같은 고객정보를 제외하고 별칭과 업무용 문의 요약만 입력해 주세요. 파일을 내려받으면 안내된 기록 항목이 기기에 파일로 저장됩니다.</p>
            <div>
              <label for="prof-alias">고객 별칭</label>
              <input id="prof-alias" type="text" maxlength="40" value="연습가">
            </div>
            <div>
              <label for="prof-inquiry">손님 문의 내용</label>
              <textarea id="prof-inquiry" rows="3" maxlength="1000" placeholder="예 내일 오후 수령 가능한가요? 대표 가격과 예약 기준도 궁금합니다."></textarea>
            </div>
            <div class="actions">
              <button type="button" class="primary" id="prof-run">답장 초안과 파일 준비</button>
            </div>
          </div>
          <p id="prof-err" class="error" hidden></p>
        </form>
      </section>
      <section class="result stack">
        <div id="prof-stale" class="muted">
          가게 정보와 손님 문의를 입력한 뒤 답장 초안과 파일 준비 버튼을 눌러 주세요.
        </div>
        <div id="prof-out" class="stack" hidden></div>
        <div id="prof-ai"></div>
      </section>
    </div>
  `;

  const form = root.querySelector('#prof-form');
  const sampleNote = root.querySelector('#prof-sample-note');
  const restoreBtn = root.querySelector('#prof-restore');
  const errEl = root.querySelector('#prof-err');
  const unsureEl = root.querySelector('#prof-unsure');
  const staleEl = root.querySelector('#prof-stale');
  const outEl = root.querySelector('#prof-out');
  const aiEl = root.querySelector('#prof-ai');

  form.addEventListener('submit', (e) => e.preventDefault());

  const fields = {
    industry: root.querySelector('#prof-industry'),
    shop: root.querySelector('#prof-shop'),
    region: root.querySelector('#prof-region'),
    tone: root.querySelector('#prof-tone'),
    hours: root.querySelector('#prof-hours'),
    service: root.querySelector('#prof-service'),
    price: root.querySelector('#prof-price'),
    rules: root.querySelector('#prof-rules'),
    alias: root.querySelector('#prof-alias'),
    inquiry: root.querySelector('#prof-inquiry')
  };

  const hasSavedData = () => {
    const p = ctx.state?.profile || {};
    return Boolean(p.shop || p.industry || p.hours || p.service || p.price || p.region || p.rules);
  };

  const applyPlaceholders = (indKey) => {
    const hint = INDUSTRY_HINTS[indKey] || INDUSTRY_HINTS.기타;
    fields.shop.placeholder = hint.shop;
    fields.region.placeholder = hint.region;
    fields.hours.placeholder = hint.hours;
    fields.service.placeholder = hint.service;
    fields.price.placeholder = hint.price;
    fields.rules.placeholder = hint.rules;
  };

  const readProfileInputs = () => ({
    shop: fields.shop.value.trim(),
    industry: fields.industry.value.trim(),
    hours: fields.hours.value.trim(),
    service: fields.service.value.trim(),
    price: fields.price.value.trim(),
    tone: fields.tone.value.trim() || TONE_OPTIONS[0],
    region: fields.region.value.trim(),
    rules: fields.rules.value.trim()
  });

  const writeProfileInputs = (p) => {
    fields.industry.value = p.industry && INDUSTRY_HINTS[p.industry] ? p.industry : '';
    fields.shop.value = p.shop || '';
    fields.region.value = p.region || '';
    fields.tone.value = TONE_OPTIONS.includes(p.tone) ? p.tone : TONE_OPTIONS[0];
    fields.hours.value = p.hours || '';
    fields.service.value = p.service || '';
    fields.price.value = p.price || '';
    fields.rules.value = p.rules || '';
    applyPlaceholders(fields.industry.value);
    showMsg(unsureEl, '');
  };

  // 빈 칸만 채운다. 다르게 적힌 칸은 한 장의 글을 보여 주고 사장님이 고른다. 저장도 사장님이 누른다
  const sheet = loadSheet()?.sheet;
  const sheetProf = profileFromSheet(sheet);
  const sheetKeys = Object.keys(SHEET_FIELDS).filter((k) => sheetProf[k]);
  const sheetEl = root.querySelector('#prof-sheet');
  const sheetBtn = root.querySelector('#prof-sheet-get');
  for (const el of root.querySelectorAll('[data-sheet-go]')) el.hidden = sheetKeys.length > 0; // 아직 적은 한 장이 없는 분께만 적는 자리를 알린다
  const plain = (s) => String(s || '').replace(/\s+/g, '');
  // 한 장이 이 화면의 글로 만들어졌으면 세 칸을 이은 글이 운영 조건과 같다. 그때는 나눠 읽은 꼴이 달라도 다른 글이 아니다
  const sheetLeft = () => {
    const same = plain(deskTerms(readProfileInputs())) === plain(sheet?.terms);
    return sheetKeys.filter((k) => !(same && ['hours', 'rules', 'region'].includes(k)) && plain(fields[k].value) !== plain(sheetProf[k]));
  };
  // 단추는 아직 보여 주지 않은 다른 칸이 있을 때만 둔다
  const drawSheetBtn = () => {
    const shown = sheetEl.hidden ? [] : [...sheetEl.querySelectorAll('[data-from-sheet]')].map((b) => b.dataset.fromSheet);
    sheetBtn.hidden = (isSample ? sheetKeys : sheetLeft()).every((k) => shown.includes(k));
  };
  const takeSheet = () => {
    const filled = sheetLeft().filter((k) => !fields[k].value.trim());
    for (const k of filled) fields[k].value = sheetProf[k];
    const other = sheetLeft();
    sheetEl.innerHTML = `
      ${filled.length ? `<p class="note">우리 가게 한 장에서 ${filled.length === 1 ? esc(SHEET_FIELDS[filled[0]]) : `${['', '', '두', '세', '네', '다섯', '여섯'][filled.length]}`} 칸을 채웠습니다. 저장해 두면 다른 업무에서도 그대로 씁니다.</p>` : ''}
      ${other.length ? `<p class="note">우리 가게 한 장과 다른 칸이 있습니다.</p>${other.map((k) => `
        <div class="item stack">
          <strong>${esc(SHEET_FIELDS[k])}</strong>
          <p>${esc(sheetProf[k]).replace(/\n/g, '<br>')}</p>
          <div class="actions"><button type="button" data-from-sheet="${k}">가져온 글로 바꾸기</button></div>
        </div>`).join('')}` : ''}`;
    sheetEl.hidden = !(filled.length || other.length);
    drawSheetBtn();
    return filled.length > 0;
  };
  sheetEl.addEventListener('click', (e) => {
    const key = e.target.closest('[data-from-sheet]')?.dataset.fromSheet;
    if (!key) return;
    fields[key].value = sheetProf[key];
    showMsg(unsureEl, '');
    takeSheet();
    clearGenerated('가져온 글로 바꿨습니다. 답장 초안과 파일 준비 버튼을 눌러 최신 결과를 확인해 주세요.');
    fields[key].focus();
  });
  const hideSheet = () => { sheetEl.hidden = true; drawSheetBtn(); };

  const clearGenerated = (noticeText) => {
    guard.seq++;
    outEl.innerHTML = '';
    outEl.hidden = true;
    aiEl.replaceChildren();
    staleEl.textContent = noticeText;
    staleEl.hidden = false;
  };

  const syncUi = () => {
    sampleNote.hidden = !isSample;
    restoreBtn.hidden = isSample || !hasSavedData();
  };

  Object.entries(fields).forEach(([key, el]) => {
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      showMsg(errEl, '');
      if (key === 'industry') applyPlaceholders(fields.industry.value);
      if (SHEET_FIELDS[key]) showMsg(unsureEl, '');
      drawSheetBtn();
      clearGenerated('입력 내용이 바뀌었습니다. 답장 초안과 파일 준비 버튼을 눌러 최신 결과를 확인해 주세요.');
    });
  });

  // 「확인 필요」라고 적어 손님 글에서 빠지는 칸의 이름
  const unsureFields = (prof, sure) => Object.keys(SHEET_FIELDS).filter((k) => sure[k] !== prof[k]).map((k) => SHEET_FIELDS[k]).join(', ');

  function renderProfileResult() {
    showMsg(errEl, '');
    const prof = readProfileInputs();
    const sure = sureProfile(prof);
    const unsure = unsureFields(prof, sure);
    const alias = fields.alias.value.trim() || '연습가';
    const inquiry = fields.inquiry.value.trim();
    const todayStr = ctx.today();
    const storeRows = buildSolioStoreRows(sure, todayStr);
    const hasProfInfo = Boolean(
      prof.shop || prof.industry || prof.region || prof.hours || prof.service || prof.price || prof.rules
    );
    if (!hasProfInfo && !inquiry) {
      showMsg(errEl, '가게 정보나 손님 문의를 하나 이상 입력해 주세요.');
      return;
    }
    if (hasPersonalInfo(alias) || hasPersonalInfo(inquiry)) {
      showMsg(errEl, '고객 별칭과 손님 문의에는 연락처나 이메일 같은 개인정보를 적을 수 없습니다. 고객정보를 제외하고 업무용 요약만 입력해 주세요.');
      return;
    }

    const topics = detectInquiryTopics(inquiry);
    const gaps = checkProfileGaps(prof, topics);
    if (unsure) gaps.unshift(`${unsure} 칸에 「확인 필요」라고 적어 둔 내용은 손님 답장에서 빼 두었습니다. 확인한 값으로 고쳐 적으면 답장에 들어갑니다.`);
    const draft = inquiry ? buildFaqDraft(sure, inquiry, topics, askedUnsure(prof, sure, inquiry)) : '';

    staleEl.hidden = true;
    outEl.hidden = false;
    outEl.innerHTML = `
      <div class="item stack">
        <strong>빠진 내용 확인 (${esc(prof.industry || '기본')} 기준)</strong>
        ${
          gaps.length > 0
            ? `<ul>${gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`
            : '<p>선택하신 업종에서 자주 묻는 핵심 안내 항목이 고루 채워져 있습니다.</p>'
        }
      </div>
      ${
        inquiry
          ? `
        <div class="item stack">
          <div class="row">
            <strong>맞춤 응답 초안</strong>
            <span class="muted">질문 항목 ${esc(topics.join(', '))}</span>
          </div>
          <div class="output" id="prof-draft-text">${esc(draft)}</div>
          <div class="actions">
            <button type="button" class="primary" id="prof-copy-draft">답장 초안 복사</button>
          </div>
        </div>
      `
          : '<p class="note">손님 문의 내용을 함께 적으면 맞춤 응답 초안과 개인화된 AI 다듬기 요청, 문의.csv 파일까지 바로 준비됩니다.</p>'
      }
      <div class="item stack">
        <div class="row">
          <strong>솔리오 업무 폴더용 파일 내려받기</strong>
          <a class="link" href="/shift/solio/">솔리오 업무 폴더 열기</a>
        </div>
        <p class="muted">내보낼 내용이 있는 파일만 내려받을 수 있으며, 솔리오 업무 폴더에 넣어 이어서 쓸 수 있습니다. 가게정보.csv에는 솔리오에서 지원하는 영업시간과 확인 가능한 정수 가격, 배송, 예약안내, 환불, 주차 규칙만, 문의.csv에는 별칭과 날짜, 질문 주제만 기기에 내보내며 문의 원문은 포함하지 않습니다.</p>
        <p id="prof-dl-err" class="error" hidden></p>
        <div class="actions">
          <button type="button" id="prof-dl-store" ${storeRows.length ? '' : 'disabled'}>가게정보.csv 다운로드</button>
          <button type="button" id="prof-dl-inq" ${inquiry ? '' : 'disabled'}>문의.csv 다운로드</button>
        </div>
      </div>
    `;

    const dlErr = outEl.querySelector('#prof-dl-err');

    if (inquiry) {
      const copyDraftBtn = outEl.querySelector('#prof-copy-draft');
      copyDraftBtn.addEventListener('click', () => {
        copySafe(ctx, root, guard, copyDraftBtn, draft, '맞춤 답장 초안을 복사했습니다.', dlErr);
      });
    }

    outEl.querySelector('#prof-dl-store').addEventListener('click', () => {
      showMsg(dlErr, '');
      const hasContent = Array.isArray(storeRows) && storeRows.length > 0;
      if (!hasContent) {
        showMsg(dlErr, '솔리오에서 지원하는 영업시간이나 확인 가능한 정수 가격, 안내 규칙을 한 항목 이상 입력한 뒤 내려받아 주세요.');
        return;
      }
      try {
        const csv = buildCsv(['출처', '항목', '내용', '확인일'], storeRows);
        ctx.download('가게정보.csv', csv, 'text/csv;charset=utf-8');
        ctx.toast('가게정보.csv 파일을 내려받았습니다.');
      } catch {
        showMsg(dlErr, '파일 내려받기에 실패했습니다. 다시 시도해 주세요.');
      }
    });

    outEl.querySelector('#prof-dl-inq').addEventListener('click', () => {
      showMsg(dlErr, '');
      if (!inquiry) {
        showMsg(dlErr, '손님 문의 내용을 입력한 뒤 문의.csv를 내려받아 주세요.');
        return;
      }
      const liveAlias = fields.alias.value.trim() || '연습가';
      const liveInq = fields.inquiry.value.trim();
      if (hasPersonalInfo(liveAlias) || hasPersonalInfo(liveInq) || hasPersonalInfo(alias) || hasPersonalInfo(inquiry)) {
        showMsg(dlErr, '고객 개인정보가 포함되어 있어 파일을 내려받을 수 없습니다. 고객정보를 제외하고 업무용 요약만 입력해 주세요.');
        return;
      }
      try {
        const summaryText = `${topics.join(', ') || '일반'} 문의 요약`;
        const inqRows = [['F01', alias, todayStr, '수신', summaryText, '', 'F1']];
        const csv = buildCsv(['문의번호', '고객', '날짜', '방향', '내용', '동의', '건번호'], inqRows);
        ctx.download('문의.csv', csv, 'text/csv;charset=utf-8');
        ctx.toast('문의.csv 파일을 내려받았습니다.');
      } catch {
        showMsg(dlErr, '파일 내려받기에 실패했습니다. 다시 시도해 주세요.');
      }
    });

    aiEl.replaceChildren();
    if (inquiry) {
      try {
        const promptText = buildProfileAiPrompt(sure, alias, inquiry, topics, draft, gaps);
        ctx.ai(aiEl, promptText);
      } catch {
        showMsg(dlErr, 'AI 다듬기 도구를 불러오지 못했습니다. 위의 답장 초안은 바로 복사해 쓸 수 있습니다.');
      }
    }
  }

  root.querySelector('#prof-save').addEventListener('click', () => {
    showMsg(errEl, '');
    if (isSample) {
      showMsg(errEl, '예시 화면에서는 저장할 수 없습니다. 새로 쓰기를 누른 뒤 실제 가게 정보를 입력해 주세요.');
      ctx.toast('예시 자료는 저장되지 않습니다.');
      return;
    }
    const prof = readProfileInputs();
    if (!prof.shop && !prof.industry && !prof.hours && !prof.service && !prof.price && !prof.rules && !prof.region) {
      showMsg(errEl, '저장할 가게 정보를 한 항목 이상 입력해 주세요.');
      return;
    }
    const ok = ctx.save({ profile: prof });
    if (!ok) {
      showMsg(errEl, '가게 정보 저장에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
    syncUi();
    hideSheet();
    const unsure = unsureFields(prof, sureProfile(prof));
    showMsg(unsureEl, unsure && `${unsure} 칸에 「확인 필요」라고 적어 둔 내용은 그대로 저장하고 답장, 견적서, 홍보글에서는 빼 두었습니다. 확인한 값으로 고쳐 적으면 들어갑니다.`);
    if (unsure) unsureEl.scrollIntoView({ block: 'nearest' });
    ctx.toast('가게 정보를 저장했습니다.');
  });

  root.querySelector('#prof-run').addEventListener('click', () => {
    renderProfileResult();
  });

  root.querySelector('#prof-sample').addEventListener('click', () => {
    isSample = true;
    syncUi();
    hideSheet();
    showMsg(errEl, '');
    const chosenInd = fields.industry.value && INDUSTRY_HINTS[fields.industry.value] ? fields.industry.value : '꽃집';
    const samples = {
      음식점: {
        industry: '음식점',
        shop: '정성 도시락',
        region: '마포구 망원역 2번 출구 도보 3분',
        tone: TONE_OPTIONS[0],
        hours: '평일 10시부터 20시까지, 일요일 휴무',
        service: '수제 한식 도시락과 단체 회의 도시락 포장',
        price: '기본 한식 도시락 11000원, 특선 도시락 15000원',
        rules: '매장 수령만 가능합니다.\n10개 이상 단체 주문은 이틀 전까지 예약해 주세요.',
        inquiry: '내일 점심에 특선 도시락 12개 수령 가능한가요? 가격과 배달 여부도 궁금합니다.'
      },
      꽃집: {
        industry: '꽃집',
        shop: '봄날 꽃방',
        region: '성동구 성수역 1번 출구 인근 1층',
        tone: TONE_OPTIONS[0],
        hours: '화요일부터 일요일 11시부터 19시까지, 월요일 휴무',
        service: '기념일 꽃다발과 꽃바구니 맞춤 예약 제작',
        price: '미니 꽃다발 25000원, 기본 꽃다발 45000원',
        rules: '매장 수령만 가능합니다.\n당일 수령은 최소 3시간 전 예약해 주세요.',
        inquiry: '내일 수령 가능한가요? 기본 꽃다발 가격이랑 배송 되는지도 알려주세요.'
      }
    };
    const pick = samples[chosenInd] || {
      industry: chosenInd,
      shop: INDUSTRY_HINTS[chosenInd].shop.replace(/^예\s*/, ''),
      region: INDUSTRY_HINTS[chosenInd].region.replace(/^예\s*/, ''),
      tone: TONE_OPTIONS[0],
      hours: INDUSTRY_HINTS[chosenInd].hours.replace(/^예\s*/, ''),
      service: INDUSTRY_HINTS[chosenInd].service.replace(/^예\s*/, ''),
      price: INDUSTRY_HINTS[chosenInd].price.replace(/^예\s*/, ''),
      rules: '매장 수령만 가능합니다.\n예약 변경은 하루 전까지 말씀해 주세요.',
      inquiry: '내일 수령 가능한가요? 대표 가격과 예약 방법도 함께 알려주세요.'
    };
    writeProfileInputs(pick);
    fields.alias.value = '연습가';
    fields.inquiry.value = pick.inquiry;
    renderProfileResult();
  });

  root.querySelector('#prof-clear').addEventListener('click', () => {
    isSample = false;
    syncUi();
    showMsg(errEl, '');
    writeProfileInputs({});
    hideSheet();
    fields.alias.value = '연습가';
    fields.inquiry.value = '';
    clearGenerated('내용을 비웠습니다. 실제 가게 정보와 손님 문의를 입력해 주세요.');
  });

  restoreBtn.addEventListener('click', () => {
    isSample = false;
    syncUi();
    showMsg(errEl, '');
    writeProfileInputs(ctx.state?.profile || {});
    fields.alias.value = '연습가';
    fields.inquiry.value = '';
    clearGenerated('저장된 가게 정보를 불러왔습니다. 손님 문의를 넣고 답장 초안과 파일 준비를 눌러 보세요.');
    takeSheet();
  });

  sheetBtn.addEventListener('click', () => {
    const wasSample = isSample;
    if (isSample) { isSample = false; writeProfileInputs(ctx.state?.profile || {}); fields.inquiry.value = ''; }
    syncUi();
    showMsg(errEl, '');
    // 예시로 만든 결과는 내 가게의 것이 아니니, 새로 채운 칸이 없어도 치운다
    if (takeSheet()) clearGenerated('우리 가게 한 장을 가져왔습니다. 손님 문의를 넣고 답장 초안과 파일 준비를 눌러 보세요.');
    else if (wasSample) clearGenerated('저장된 가게 정보를 불러왔습니다. 손님 문의를 넣고 답장 초안과 파일 준비를 눌러 보세요.');
  });

  writeProfileInputs({ ...savedProf, industry: initialIndustry });
  syncUi();
  takeSheet();
  if (hasSavedData()) {
    renderProfileResult();
  }
}

function getMilestoneStatus(todayStr, targetStr, nextStr) {
  const diff = diffDaysYmd(todayStr, targetStr);
  if (diff > 3) return `예정 (${diff}일 남음)`;
  if (diff >= 1) return `곧 도래 (${diff}일 남음)`;
  if (diff === 0) return '오늘 점검일';
  const untilNext = nextStr ? diffDaysYmd(todayStr, nextStr) : -1;
  if (untilNext > 0) return `지금 점검 기간 (${Math.abs(diff)}일 경과)`;
  return `일정 지남 (${Math.abs(diff)}일 경과)`;
}

function getDeskBaseUrl() {
  if (typeof location === 'object' && location && /^https?:\/\//.test(location.origin || '')) {
    return `${location.origin}/ai/owners/desk/`;
  }
  return 'https://synk.im/ai/owners/desk/';
}

function buildCareIcs(classDate, todayStr) {
  const url = getDeskBaseUrl();
  const stamp = `${compactYmd(todayStr)}T000000Z`;
  const baseCompact = compactYmd(classDate);
  const milestones = [
    { offset: 7, title: '사장님 AI 업무실 7일째 수정 문의 점검' },
    { offset: 14, title: '사장님 AI 업무실 14일째 혼자 실행 점검' },
    { offset: 30, title: '사장님 AI 업무실 30일째 다음 업무 점검' }
  ];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SYNK//OwnersDesk//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH'
  ];
  for (const m of milestones) {
    const startYmd = addDaysYmd(classDate, m.offset);
    const endYmd = addDaysYmd(startYmd, 1);
    lines.push(
      'BEGIN:VEVENT',
      `UID:synk-owners-desk-${baseCompact}-d${m.offset}@synk.im`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactYmd(startYmd)}`,
      `DTEND;VALUE=DATE:${compactYmd(endYmd)}`,
      `SUMMARY:${m.title}`,
      `DESCRIPTION:${m.title} ${url}`,
      `URL:${url}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${m.title}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

function pickFollowupTasks(usedTask, count, perDiff, state) {
  const answers = state?.answers || {};
  const hasDiag = hasCompleteAnswers(answers);
  const diagRecs = hasDiag ? scoreHomeRecommendations(answers).map((r) => r.id) : [];

  if (count === 0 || perDiff < 0) {
    const first = usedTask === 'profile' ? 'order' : 'profile';
    const second = [...diagRecs, ...(FOLLOWUP_MAP[usedTask] || []), 'order', 'leads', 'cash'].find((id) => id !== usedTask && id !== first);
    return [
      {
        id: first,
        title: TASKS[first].title,
        why:
          usedTask === 'profile'
            ? (perDiff < 0
              ? '설정을 길게 다듬느라 시간이 더 걸리고 있으니 자주 쓰는 주문 업무에 바로 적용해 보며 필요한 항목만 간단히 정리해 보세요.'
              : '아직 혼자 실행한 횟수가 없으므로 매장에서 자주 쓰는 주문 업무부터 한 건씩 가볍게 손에 익혀 보세요.')
            : (perDiff < 0
              ? '지금 업무에서 시간이 더 걸리고 있어 자주 쓰는 기준 문구와 순서를 먼저 다듬으면 실행 시간이 빠르게 줄어듭니다.'
              : '아직 혼자 실행한 횟수가 없으므로 가장 부담 없는 기본 설정부터 한 건씩 손에 익혀 보세요.')
      },
      {
        id: second,
        title: TASKS[second].title,
        why: hasDiag
          ? '첫 화면 진단에서 우선순위가 높았던 업무로 현재 업무가 익숙해진 뒤 바로 이어서 쓰기 좋습니다.'
          : '현재 선택한 업무와 자주 연결되는 다음 단계 업무입니다.'
      }
    ];
  }

  const pairList = FOLLOWUP_MAP[usedTask] || ['profile', 'cash'];
  const candidates = [...new Set([...diagRecs, ...pairList])].filter((id) => id !== usedTask);
  const pickA = candidates[0] || 'profile';
  const pickB = candidates[1] || 'grants';

  return [
    {
      id: pickA,
      title: TASKS[pickA].title,
      why: hasDiag
        ? `혼자 ${count}회 실행하며 자리를 잡으셨으니 첫 화면 진단 목표와 맞닿아 있는 ${TASKS[pickA].title} 업무로 넓혀 보세요.`
        : `${TASKS[usedTask].title} 결과를 그대로 이어받아 다음 실무 시간을 줄여 주는 연계 업무입니다.`
    },
    {
      id: pickB,
      title: TASKS[pickB].title,
      why: `${TASKS[usedTask].title} 업무가 손에 익은 30일째 시점에 함께 쓰면 매장 운영 기록이 한결 정돈됩니다.`
    }
  ];
}

function buildDay7InquiryDraft(careData, reason) {
  const taskTitle = TASKS[careData.task]?.title || careData.task;
  return [
    '안녕하세요, 사장님 AI 업무실 수업 후 7일째 수정 한번 문의드립니다.',
    '',
    `[수업일] ${formatKoreanDate(careData.classDate)}`,
    `[사용한 업무] ${taskTitle}`,
    `[혼자 실행한 횟수] ${careData.count}회`,
    `[건당 소요 시간 변화] 수업 전 ${careData.beforeMin}분에서 현재 ${careData.afterMin}분`,
    '',
    '[막히는 지점과 수정 요청 사유]',
    reason,
    '',
    '검토 부탁드립니다.'
  ].join('\n');
}

export function care(ctx) {
  const { root, esc } = ctx;
  const guard = { seq: 0 };
  let isSample = false;

  const savedCare = ctx.state?.care || {};

  root.innerHTML = `
    <h2>수업 후 30일 혼자 쓰기 점검</h2>
    <p class="lead">수업 뒤 혼자 실행한 횟수와 걸린 시간을 기록하고 7일째 수정 문의, 14일째 절약 시간, 30일째 다음 업무를 차례대로 점검합니다.</p>
    <div class="split">
      <section class="stack">
        <div id="care-sample-note" class="note" hidden>
          예시 점검 기록이 채워진 화면입니다. 실제 기록과 섞이지 않도록 저장은 잠겨 있으며 새로 쓰기를 누르면 직접 입력할 수 있습니다.
        </div>
        <form id="care-form" class="stack" novalidate>
          <div class="actions">
            <button type="button" id="care-sample">예시 채우기</button>
            <button type="button" id="care-clear">새로 쓰기</button>
            <button type="button" id="care-restore" hidden>저장된 기록 불러오기</button>
          </div>
          <div class="pair">
            <div>
              <label for="care-date">수업일</label>
              <input id="care-date" type="date">
            </div>
            <div class="stack">
              <span class="muted">빠른 날짜 선택</span>
              <div class="actions">
                <button type="button" id="care-today">오늘 날짜 넣기</button>
              </div>
            </div>
          </div>
          <div>
            <label for="care-task">사용한 업무</label>
            <select id="care-task">
              <option value="">선택해 주세요</option>
              ${TASK_ORDER.map((id) => `<option value="${esc(id)}">${esc(TASKS[id].title)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="care-count">혼자 처리한 횟수 (회)</label>
            <input id="care-count" type="number" min="0" max="100000" step="1" inputmode="numeric" placeholder="예 9">
          </div>
          <div class="pair">
            <div>
              <label for="care-before">이전 건당 시간 (분)</label>
              <input id="care-before" type="number" min="0" max="1440" step="1" inputmode="numeric" placeholder="예 15">
            </div>
            <div>
              <label for="care-after">지금 건당 시간 (분)</label>
              <input id="care-after" type="number" min="0" max="1440" step="1" inputmode="numeric" placeholder="예 6">
            </div>
          </div>
          <div class="actions">
            <button type="button" class="primary" id="care-save">기록 저장하고 점검 보기</button>
            <button type="button" id="care-calc">저장 없이 계산 보기</button>
          </div>
          <div class="item stack">
            <strong>7일째 수정 한번 문의 사유 작성</strong>
            <p class="muted">고객 이름이나 연락처, 실제 주문 원문 없이 막힌 이유만 적어 주세요. 작성한 사유는 기기에 저장되지 않습니다.</p>
            <div>
              <label for="care-reason">수정 요청 사유 (고객 정보 제외)</label>
              <textarea id="care-reason" rows="3" maxlength="800" placeholder="예 단체 주문과 일반 주문을 나눌 때 안내 문구가 길어져 조건을 줄이는 방법을 묻고 싶습니다."></textarea>
            </div>
          </div>
          <p id="care-err" class="error" hidden></p>
        </form>
      </section>
      <section class="result stack">
        <p class="note">별도의 일일 숙제 제출 상품과는 다른 사장님 개인 30일 자가 점검 화면입니다.</p>
        <div id="care-empty" class="muted">
          왼쪽에 수업일과 사용한 업무, 혼자 처리한 횟수, 전후 시간을 입력하면 7일째, 14일째, 30일째 점검 결과와 개인 캘린더 파일이 준비됩니다.
        </div>
        <div id="care-out" class="stack" hidden></div>
      </section>
    </div>
  `;

  const form = root.querySelector('#care-form');
  const sampleNote = root.querySelector('#care-sample-note');
  const restoreBtn = root.querySelector('#care-restore');
  const errEl = root.querySelector('#care-err');
  const emptyEl = root.querySelector('#care-empty');
  const outEl = root.querySelector('#care-out');

  form.addEventListener('submit', (e) => e.preventDefault());

  const els = {
    classDate: root.querySelector('#care-date'),
    task: root.querySelector('#care-task'),
    count: root.querySelector('#care-count'),
    beforeMin: root.querySelector('#care-before'),
    afterMin: root.querySelector('#care-after'),
    reason: root.querySelector('#care-reason')
  };

  const hasSavedCare = () => {
    const c = ctx.state?.care || {};
    return Boolean(c.classDate && TASKS[c.task] && c.count !== undefined);
  };

  const syncUi = () => {
    sampleNote.hidden = !isSample;
    restoreBtn.hidden = isSample || !hasSavedCare();
  };

  const writeCareInputs = (c) => {
    els.classDate.value = parseYmd(c.classDate) !== null ? c.classDate : '';
    els.task.value = TASK_ORDER.includes(c.task) ? c.task : '';
    els.count.value = c.count !== undefined && c.count !== '' ? String(c.count) : '';
    els.beforeMin.value = c.beforeMin !== undefined && c.beforeMin !== '' ? String(c.beforeMin) : '';
    els.afterMin.value = c.afterMin !== undefined && c.afterMin !== '' ? String(c.afterMin) : '';
  };

  const validateCareInputs = (silent) => {
    const classDate = els.classDate.value.trim();
    if (parseYmd(classDate) === null) {
      if (!silent) showMsg(errEl, '올바른 수업일 날짜를 선택해 주세요.');
      return null;
    }
    const task = els.task.value.trim();
    if (!TASK_ORDER.includes(task)) {
      if (!silent) showMsg(errEl, '사용한 업무를 선택해 주세요.');
      return null;
    }
    const count = parseSafeInt(els.count.value, 0, 100000);
    if (count === null) {
      if (!silent) showMsg(errEl, '혼자 처리한 횟수는 0 이상의 정수로 입력해 주세요.');
      return null;
    }
    const beforeMin = parseSafeInt(els.beforeMin.value, 0, 1440);
    if (beforeMin === null) {
      if (!silent) showMsg(errEl, '이전 건당 시간은 0에서 1440 사이의 정수 분으로 입력해 주세요.');
      return null;
    }
    const afterMin = parseSafeInt(els.afterMin.value, 0, 1440);
    if (afterMin === null) {
      if (!silent) showMsg(errEl, '지금 건당 시간은 0에서 1440 사이의 정수 분으로 입력해 주세요.');
      return null;
    }
    return { classDate, task, count, beforeMin, afterMin };
  };

  const clearCareResult = (msg) => {
    guard.seq++;
    outEl.innerHTML = '';
    outEl.hidden = true;
    emptyEl.textContent = msg;
    emptyEl.hidden = false;
  };

  function renderCareResult(data) {
    guard.seq++;
    const todayStr = ctx.today();
    const day7 = addDaysYmd(data.classDate, 7);
    const day14 = addDaysYmd(data.classDate, 14);
    const day30 = addDaysYmd(data.classDate, 30);
    const day45 = addDaysYmd(data.classDate, 45);

    const st7 = getMilestoneStatus(todayStr, day7, day14);
    const st14 = getMilestoneStatus(todayStr, day14, day30);
    const st30 = getMilestoneStatus(todayStr, day30, day45);

    const perDiff = data.beforeMin - data.afterMin;
    const totalDiff = perDiff * data.count;

    let headline14 = '';
    let detail14 = '';
    if (data.count === 0) {
      headline14 = '혼자 실행 0회';
      detail14 = `아직 ${TASKS[data.task].title} 업무를 혼자 실행한 기록이 없습니다. 오늘 실제 업무 한 건만 직접 처리해 보고 걸린 시간을 적어 보세요.`;
    } else if (perDiff > 0) {
      headline14 = `혼자 ${data.count}회 실행, 총 ${formatMinutes(totalDiff)} 절약`;
      detail14 = `건당 ${data.beforeMin}분 걸리던 일을 ${data.afterMin}분으로 줄여 한 건마다 ${perDiff}분씩 총 ${formatMinutes(totalDiff)}을 아꼈습니다.`;
    } else if (perDiff === 0) {
      headline14 = `혼자 ${data.count}회 실행, 소요 시간 동일`;
      detail14 = `수업 전과 지금 모두 건당 ${data.afterMin}분이 걸렸습니다. 자주 반복하는 문구나 항목을 저장해 두면 다음 주부터 시간이 줄어듭니다.`;
    } else {
      const extraPer = Math.abs(perDiff);
      headline14 = `혼자 ${data.count}회 실행, 총 ${formatMinutes(totalDiff)} 더 소요`;
      detail14 = `수업 전 건당 ${data.beforeMin}분보다 현재 ${data.afterMin}분으로 건당 ${extraPer}분씩 총 ${formatMinutes(totalDiff)}이 더 걸렸습니다. 처음 손에 익히는 시기에는 확인 과정 때문에 시간이 늘어날 수 있으니 가장 멈칫했던 한 단계를 아래 7일째 수정 문의로 물어보세요.`;
    }

    const reason = els.reason.value.trim();
    const piiDetected = reason ? hasPersonalInfo(reason) : false;
    const mailDraft = reason && !piiDetected ? buildDay7InquiryDraft(data, reason) : '';
    const followups = pickFollowupTasks(data.task, data.count, perDiff, ctx.state);
    const hasDiag = hasCompleteAnswers(ctx.state?.answers);

    emptyEl.hidden = true;
    outEl.hidden = false;
    outEl.innerHTML = `
      <div class="item stack">
        <div class="row">
          <strong>점검 일정 3가지 (${esc(formatKoreanDate(todayStr))} 기준)</strong>
          <button type="button" id="care-dl-ics">개인 캘린더(.ics) 다운로드</button>
        </div>
        <div class="stack">
          <div class="row">
            <strong>7일째 수정 한번 문의</strong>
            <span>${esc(formatKoreanDate(day7))} (${esc(st7)})</span>
          </div>
          <div class="row">
            <strong>14일째 혼자 실행 점검</strong>
            <span>${esc(formatKoreanDate(day14))} (${esc(st14)})</span>
          </div>
          <div class="row">
            <strong>30일째 다음 업무 추천</strong>
            <span>${esc(formatKoreanDate(day30))} (${esc(st30)})</span>
          </div>
        </div>
        <p class="muted">캘린더 파일에는 하루 종일 일정 3건과 당일 아침 9시 알림이 담기며 가게 정보 없이 공통 제목과 주소만 포함됩니다.</p>
        <p id="care-ics-err" class="error" hidden></p>
      </div>

      <div class="item stack">
        <strong>7일째 수정 한번 문의 요청</strong>
        ${
          !reason
            ? '<p class="muted">왼쪽 수정 요청 사유 칸에 막히는 부분을 적으면 복사할 문의 글이 여기에 표시됩니다.</p>'
            : piiDetected
              ? '<p class="error">전화번호나 이메일, 주민번호처럼 개인정보로 보이는 내용이 있습니다. 고객 정보를 모두 지운 뒤 다시 확인해 주세요.</p>'
              : `
              <div class="output" id="care-mail-out">${esc(mailDraft)}</div>
              <p class="muted">자동으로 전송되지 않습니다. 문의 글을 복사한 뒤 빈 메일을 열어 내용을 직접 검토하고 보내 주세요.</p>
              <p id="care-mail-err" class="error" hidden></p>
              <div class="actions">
                <button type="button" class="primary" id="care-copy-mail">문의 내용 복사</button>
                <a class="link" href="mailto:hello@synk.im">hello@synk.im 빈 메일 열기</a>
              </div>
            `
        }
      </div>

      <div class="item stack">
        <strong>14일째 혼자 실행 횟수와 시간 변화</strong>
        <div class="big">${esc(headline14)}</div>
        <p>${esc(detail14)}</p>
      </div>

      <div class="item stack">
        <strong>30일째 후속 추천 업무</strong>
        ${
          hasDiag
            ? '<p class="muted">저장된 첫 화면 진단과 이번 실행 기록을 함께 반영해 골랐습니다.</p>'
            : '<p class="muted">이번 실행 기록을 바탕으로 다음 단계 업무를 골랐습니다. 첫 화면 진단을 저장하면 목표까지 함께 반영됩니다.</p>'
        }
        <div class="stack">
          ${followups
            .map(
              (f) => `
            <div class="item stack">
              <div class="row">
                <strong>${esc(f.title)}</strong>
                <button type="button" class="primary" data-care-go="${esc(f.id)}">바로가기</button>
              </div>
              <p>${esc(f.why)}</p>
            </div>
          `
            )
            .join('')}
        </div>
        ${hasDiag ? '' : '<div class="actions"><button type="button" id="care-go-home">첫 화면 진단하러 가기</button></div>'}
      </div>
    `;

    const icsErr = outEl.querySelector('#care-ics-err');
    outEl.querySelector('#care-dl-ics').addEventListener('click', () => {
      showMsg(icsErr, '');
      try {
        const ics = buildCareIcs(data.classDate, todayStr);
        ctx.download('수업후30일점검.ics', ics, 'text/calendar;charset=utf-8');
        ctx.toast('개인 캘린더 일정 파일을 내려받았습니다.');
      } catch {
        showMsg(icsErr, '캘린더 파일 생성에 실패했습니다. 다시 시도해 주세요.');
      }
    });

    if (reason && !piiDetected) {
      const copyMailBtn = outEl.querySelector('#care-copy-mail');
      const mailErr = outEl.querySelector('#care-mail-err');
      copyMailBtn.addEventListener('click', () => {
        copySafe(
          ctx,
          root,
          guard,
          copyMailBtn,
          mailDraft,
          '문의 내용을 복사했습니다. 빈 메일에 붙여넣고 검토해 보내 주세요.',
          mailErr
        );
      });
    }

    outEl.querySelectorAll('[data-care-go]').forEach((btn) => {
      btn.addEventListener('click', () => ctx.go(btn.getAttribute('data-care-go')));
    });

    const goHomeBtn = outEl.querySelector('#care-go-home');
    if (goHomeBtn) {
      goHomeBtn.addEventListener('click', () => ctx.go('home'));
    }
  }

  Object.values(els).forEach((el) => {
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      showMsg(errEl, '');
      const valid = validateCareInputs(true);
      if (valid) {
        renderCareResult(valid);
      } else {
        clearCareResult('입력 항목을 모두 올바르게 채우면 점검 일정과 시간 계산 결과가 바로 표시됩니다.');
      }
    });
  });

  root.querySelector('#care-today').addEventListener('click', () => {
    showMsg(errEl, '');
    els.classDate.value = ctx.today();
    const valid = validateCareInputs(true);
    if (valid) renderCareResult(valid);
  });

  root.querySelector('#care-calc').addEventListener('click', () => {
    showMsg(errEl, '');
    const valid = validateCareInputs(false);
    if (valid) renderCareResult(valid);
  });

  root.querySelector('#care-save').addEventListener('click', () => {
    showMsg(errEl, '');
    if (isSample) {
      showMsg(errEl, '예시 화면에서는 저장할 수 없습니다. 새로 쓰기를 누른 뒤 실제 점검 기록을 입력해 주세요.');
      ctx.toast('예시 자료는 저장되지 않습니다.');
      return;
    }
    const valid = validateCareInputs(false);
    if (!valid) return;
    const ok = ctx.save({ care: valid });
    if (!ok) {
      showMsg(errEl, '점검 기록 저장에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
    syncUi();
    renderCareResult(valid);
    ctx.toast('점검 기록을 저장했습니다.');
  });

  root.querySelector('#care-sample').addEventListener('click', () => {
    isSample = true;
    syncUi();
    showMsg(errEl, '');
    const sampleDate = addDaysYmd(ctx.today(), -14);
    const sample = {
      classDate: sampleDate,
      task: 'order',
      count: 11,
      beforeMin: 14,
      afterMin: 5
    };
    writeCareInputs(sample);
    els.reason.value = '단체 예약과 당일 현장 주문을 한 화면에서 나눌 때 마감 수량 기준을 정하는 법을 조언받고 싶습니다.';
    renderCareResult(sample);
  });

  root.querySelector('#care-clear').addEventListener('click', () => {
    isSample = false;
    syncUi();
    showMsg(errEl, '');
    writeCareInputs({});
    els.reason.value = '';
    clearCareResult('내용을 비웠습니다. 실제 수업일과 혼자 실행한 기록을 입력해 주세요.');
  });

  restoreBtn.addEventListener('click', () => {
    isSample = false;
    syncUi();
    showMsg(errEl, '');
    writeCareInputs(ctx.state?.care || {});
    els.reason.value = '';
    const valid = validateCareInputs(true);
    if (valid) {
      renderCareResult(valid);
    } else {
      clearCareResult('저장된 기록을 불러왔습니다. 빠진 항목을 확인해 주세요.');
    }
  });

  writeCareInputs(savedCare);
  syncUi();
  const initialValid = validateCareInputs(true);
  if (initialValid) {
    renderCareResult(initialValid);
  }
}
