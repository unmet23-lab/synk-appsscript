/* 60초 AI·마케팅 진단(사장님 사다리 입구): 확정 문구표(2026-12-07)와 결정 규칙 · 실물 준비서 틀.
   화면에 보이는 확정 문구는 원문 그대로 둔다. 바꿀 때는 확정 문구표부터 고친다. */

export const STORE_KEY = 'synk.bossDiagnosis.v1';
/** 같은 탭에서 다음 화면(/studio/fit/ 등)이 읽는 이어받기 기록 */
export const HANDOFF_SESSION_KEY = 'synk.handoff.v1';
export const HANDOFF_ENDPOINT = 'https://workspace.synk.im/api/public/handoff';
/** /studio/fit/이 같은 탭에 남기는 고른 값(철회하면 함께 지운다) */
export const STUDIO_FIT_STORE_KEY = 'synk.studioFit.v1';
/** /ai/ 와 /shift/solio/ 가 같은 탭에 남기는 이어받은 진단 조건(철회하면 함께 지운다) */
export const AI_HANDOFF_STORE_KEY = 'synk.aiHandoff.v1';
export const SOLIO_HANDOFF_STORE_KEY = 'synk.solioHandoff.v1';
export const CONSENT_VERSION = '2026-12-07-v1';
export const SOURCE_SERVICE = 'boss-diagnosis';
export const HANDOFF_DAYS = 7;

/** 이어받기 코드를 실제로 꺼내 쓰는 화면 */
export const HANDOFF_TARGETS = { academy: '/ai/', shift: '/shift/solio/', marketing: '/studio/fit/' };

/** 언어 화면마다 다른 흐름 값(app.js와 handoff-client.mjs는 두 화면이 같다) */
export const FLOW = {
  /** 철회할 때 지우는 견적 값. keepOwnFit이면 철회한 코드로 채운 것만 지운다 */
  fitStoreKeys: [STUDIO_FIT_STORE_KEY],
  keepOwnFit: false,
  /** true면 진행 중 문구를 #handoff-status 한 곳에만 쓰고 지난 안내를 비운다 */
  singleStatus: false,
  /** 되찾기 요청이 4xx로 거절되면 모두 「서버에 기록 없음」으로 본다 */
  anyRejectIsGone: true,
};

export const COPY = {
  brand: 'synk',
  homeHref: '/',
  quoteLink: '광고 견적만 바로 보기',
  quoteHref: '/studio/fit/',
  langLink: 'EN',
  langHref: '/en/diagnosis/',
  langCode: 'en',
  title: '60초 AI·마케팅 진단 | SYNK',
  description: '네 가지 질문에 답하면 지금 사업에 가장 맞는 실행 경로와 바로 쓸 수 있는 실물 준비서 1장을 60초 안에 받아 볼 수 있습니다.',
  h1: '지금 사업에 맞는 실행 경로를 60초 안에 찾습니다',
  lead: '로그인 없이 네 가지만 선택하면, 직접 배울지·도구로 돌릴지·전문가에게 맡길지 기준과 함께 바로 쓸 수 있는 실물 문서 1장을 만들어 드립니다.',
  prev: '이전',
  next: '다음',
  finish: '진단 결과 보기',
  restart: '처음부터 다시 고르기',
  progress: '진행',
  topPick: '1순위',
  ladderTitle: 'SYNK 사장님 사다리 — 다음 단계까지 한 번에 이어집니다',
  deliverableTitle: '지금 바로 쓰는 실물 준비서 1장',
  copyAll: '문서 전체 복사',
  copied: '복사 완료',
  print: '인쇄·PDF 저장',
  handoffTitle: '이 진단 결과를 다음 화면으로 그대로 이어받기',
  handoffLead: '같은 내용을 다시 입력하지 않도록 일회용 이어받기 코드를 발급합니다. 아래에 표시된 항목만 전송되며, 7일 뒤 자동 만료됩니다.',
  previewTitle: '전송되는 항목 미리보기',
  noPersonal: '이메일, 전화번호, 이름 등 개인식별정보는 포함되지 않습니다.',
  consent: '위 항목을 선택한 SYNK 서비스로 1회 전달하고 7일간 보관하는 데 동의합니다.',
  issue: '일회용 이어받기 코드 받기',
  codeLabel: '이어받기 코드',
  copyCode: '코드 복사',
  goWithCode: '이 코드로 바로 이동',
  withdraw: '동의 철회 및 즉시 삭제',
  withdrawn: '동의가 철회되었고 전송된 진단 데이터가 즉시 삭제되었습니다.',
  localSaved: '현재 서버와 연결되지 않아 이 브라우저에 임시 이어받기 기록을 안전하게 저장했습니다. 다시 접속하거나 아래 버튼으로 이동해도 입력한 내용이 그대로 유지됩니다.',
  localOpen: '저장된 내용으로 바로 이어서 열기',
  /* 아래는 확정 문구표에 없는 보조 안내(합니다체로 짧게) */
  issuing: '이어받기 코드를 발급하는 중입니다.',
  withdrawFailed: '서버와 연결되지 않아 철회 요청을 보내지 못했습니다. 연결된 뒤 한 번 더 눌러 주시기 바랍니다.',
  withdrawRetryLater: '서버 연결이 복구되면 다시 철회해 주시기 바랍니다. 이 브라우저의 기록은 지웠지만 서버 기록은 아직 확인하지 못했습니다.',
  alreadyGone: '이 코드는 서버에 이미 남아 있지 않습니다(만료 · 철회 · 사용 완료). 이 브라우저에 남은 기록도 모두 지웠습니다.',
  memoryOnly: '브라우저 저장이 제한되어 이 화면을 닫으면 내용이 사라집니다. 준비서를 복사해 두시기 바랍니다.',
  sessionBlocked: '브라우저 임시 저장이 차단되어 다음 화면으로 자동 전달되지 않습니다. 위 준비서를 복사해 두시기 바랍니다.',
  localOpenAcademy: '아카데미 안내 페이지 열기',
  localOpenShift: '솔리오 안내 바로가기',
  /** 서버 장애와 sessionStorage 차단이 겹쳐 코드 없이 빈 /studio/fit/을 열 때(「이어서 넣기」로 오해하지 않게) */
  localOpenMarketingFallback: '60초 광고 견적 진단 열기',
  withdrawRetry: '동의 철회 다시 시도',
  withdrawing: '철회를 요청하는 중입니다.',
  withdrawForbidden: '서버가 철회 확인 값을 받아들이지 않아 서버 기록을 삭제 여부를 확인하지 못했습니다. 이 코드로는 이동하지 마시고 다시 시도해 주시기 바랍니다.',
  withdrawPending: '철회를 마치기 전까지 이 코드로 이동할 수 없습니다. 아래 「동의 철회 다시 시도」를 눌러 주시기 바랍니다.',
  usedNote: '이 코드는 이미 다음 화면으로 전달되었습니다. 다시 이어받으려면 동의한 뒤 새 코드를 받아 주시기 바랍니다.',
  issueAgain: '새 이어받기 코드 발급하기',
  withdrawnPick: '동의를 철회해 이전 답변과 이어받기 기록을 모두 지웠습니다. 필요하면 처음부터 다시 고르실 수 있습니다.',
  needConsent: '아래 전송 항목을 확인하고 동의한 뒤 코드를 받으면, 다시 입력하지 않고 다음 화면으로 이어집니다.',
  codeHint: '아래 버튼으로 이동하면 이 코드가 자동으로 전달되어 진단 조건이 바로 반영됩니다. 상담 메일에 붙여 넣으실 수도 있습니다.',
  mailDeliverable: '준비서로 상담 메일 쓰기',
  /* 결과 카드 PNG(2026-12-09 확정 문구). 카드는 이 브라우저에서만 그리고 서버로 보내지 않는다 */
  saveCard: '결과 카드 저장하기',
  cardSaved: '진단 결과 카드(PNG)를 저장했습니다.',
  cardShared: '진단 결과 카드를 공유했습니다.',
  cardFailed: '이 브라우저에서는 카드 이미지를 저장하지 못했습니다. 위 문서 전체 복사를 이용해 주시기 바랍니다.',
  auditLink: '무료 광고 진단서 메일로 받기',
  auditHref: '/studio/fit/#audit',
  expires: '사용 기한',
  secondPrefix: '2순위',
  secondSep: ' · ',
  whyPrefix: '이렇게 판단한 이유',
};

export const QUESTIONS = [
  {
    key: 'role', no: 'Q1', title: '어떤 일을 운영하고 계십니까?', short: '업종',
    list: [
      { id: 'store', label: '매장·오프라인 사업', sub: '식당, 카페, 병원, 학원, 소매점 등' },
      { id: 'brand', label: '제품·커머스 브랜드', sub: '식품, 뷰티, 생활용품, 온라인 스토어' },
      { id: 'solo', label: '1인 기업·프리랜서·대표', sub: '컨설팅, 강의, 개발, 디자인, 소규모 팀' },
      { id: 'org', label: '기업·기관 실무 팀', sub: '마케팅, 기획, 운영, 교육 담당 부서' },
    ],
  },
  {
    key: 'bottleneck', no: 'Q2', title: '지금 가장 먼저 풀고 싶은 병목은 무엇입니까?', short: '핵심 병목',
    list: [
      { id: 'ad', label: '광고와 홍보 콘텐츠 제작', sub: '숏폼, 제품 사진, 브랜드 영상이 시급함' },
      { id: 'workflow', label: '반복 업무와 고객 응대 자동화', sub: '매일 반복되는 조사, 문서, 응대 시간 단축' },
      { id: 'skill', label: '본인과 팀의 AI 실무 역량 강화', sub: '단순 입문이 아닌 현업 자동화 체계 구축' },
      { id: 'growth', label: '유입 구조와 판매 전환 개선', sub: '검색 노출, 리드 수집, 자동 후속 제안 설계' },
    ],
  },
  {
    key: 'mode', no: 'Q3', title: '어떤 방식으로 진행하는 편이 맞습니까?', short: '선호 방식',
    list: [
      { id: 'learn', label: '직접 배워서 내부 역량으로 남기기', sub: '아카데미 실무 교육·출강 중심' },
      { id: 'diy', label: 'AI 도구로 직접 빠르게 돌리기', sub: 'SHIFT 솔리오와 실전 AI 매뉴얼 중심' },
      { id: 'delegate', label: '전문가 팀에 맡겨 완성품 받기', sub: '마케팅 광고·브랜딩 납품 중심' },
      { id: 'recommend', label: '현재 상황에 맞춰 추천받기', sub: '비용과 시간 기준으로 1순위 자동 판정' },
    ],
  },
  {
    key: 'budget', no: 'Q4', title: '현재 예산과 착수 일정은 어느 정도입니까?', short: '예산 범위',
    list: [
      { id: 'zero', label: '월 10만원 미만 · 바로 시작', sub: '무료 체험·셀프 도구 우선' },
      { id: 'mid', label: '10만~150만원 미만 · 이번 달 착수', sub: '실무 워크숍·15~30초 광고·도구 도입' },
      { id: 'high', label: '150만원 이상 · 집중 구축', sub: '기관 맞춤 과정·브랜드 필름·전사 자동화' },
      { id: 'undecided', label: '아직 정하지 않음', sub: '범위별 예상 기준 함께 확인' },
    ],
  },
];

export const PATHS = {
  academy: {
    badge: '1순위 추천 · 배우기 (SYNK 아카데미)',
    title: '현업에 바로 적용하는 AI 실무 교육부터 시작합니다',
    desc: '가벼운 입문 설명을 건너뛰고, 실제 업무 문서·조사·자동화 흐름을 직접 구축하는 심화 과정입니다. 수강 7일 뒤 실무 적용률과 수정 시간을 포함한 절감 효과를 기준으로 설계합니다.',
    cta: { label: '아카데미 커리큘럼 보기', href: '/ai/' },
    sub: null,
    short: '배우기 (SYNK 아카데미)',
    target: 'academy', purpose: 'training-match', nextStep: 'academy-curriculum',
    nextLabel: '아카데미 커리큘럼 확인',
  },
  shift: {
    badge: '1순위 추천 · 직접 하기 (SYNK SHIFT)',
    title: '솔리오로 매일 반복되는 일을 직접 줄입니다',
    desc: 'PC 앱 솔리오로 손님 문의에 보낼 답장 초안과 견적을 만들고, 주문과 받은 돈을 한곳에 적어 둡니다.',
    cta: { label: '솔리오 안내와 내려받기', href: '/shift/solio/' },
    sub: { label: '실전 AI 매뉴얼 보기', href: '/ai/book/' },
    short: '직접 하기 (SYNK SHIFT)',
    target: 'shift', purpose: 'solio-setup', nextStep: 'solio-setup',
    nextLabel: '솔리오 미리보기 설치와 첫 연결',
  },
  marketing: {
    badge: '1순위 추천 · 맡기기 (SYNK 마케팅)',
    title: '검증된 PULSE 제작 체계로 완성된 광고와 전환 구조를 납품받습니다',
    desc: '제품 사진 9.9만원부터 15초·30초 광고, 브랜드 필름까지 목적과 예산에 맞는 정가로 진행하며, 진행 단계는 24시간 확인하실 수 있습니다.',
    cta: { label: '60초 광고 견적·구성에 이어서 넣기', href: '/studio/fit/' },
    sub: { label: '광고 포트폴리오 보기', href: '/studio/' },
    short: '맡기기 (SYNK 마케팅)',
    target: 'studio-fit', purpose: 'quote-prefill', nextStep: 'studio-fit-quote',
    nextLabel: '광고 견적·구성 이어서 넣기',
  },
};

export const LADDER = [
  { id: 'academy', label: '1단계 · 배우기 (아카데미)', text: '고밀도 AI 실무 교육과 출강으로 내부 기준을 세웁니다.' },
  { id: 'shift', label: '2단계 · 직접 하기 (SHIFT)', text: '솔리오의 답장 초안, 견적, 주문과 받은 돈 정리 기능으로 직접 운영합니다.' },
  { id: 'marketing', label: '3단계 · 맡기기 (마케팅)', text: '핵심 캠페인과 브랜딩은 PULSE 모델 최상급 제작으로 맡깁니다.' },
];

/** 전송 항목: 서버에 보내는 칸 이름(영문)과 미리보기 이름(확정 문구) */
export const HANDOFF_FIELDS = [
  { key: 'role', label: '업종' },
  { key: 'bottleneck', label: '핵심 병목' },
  { key: 'mode', label: '선호 방식' },
  { key: 'budget', label: '예산 범위' },
  { key: 'path', label: '추천 경로' },
  { key: 'nextStep', label: '다음 단계' },
];

/** 추천 까닭 한 줄(합니다체). 열쇠는 core.mjs의 결정 규칙이 고른다 */
export const REASONS = {
  chosenLearn: '내부 역량으로 남기는 방식을 직접 고르셨으므로 실무 교육을 1순위로 두었습니다.',
  chosenDiy: 'AI 도구로 직접 돌리는 방식을 고르셨으므로 솔리오를 1순위로 두었습니다.',
  chosenDelegate: '완성품을 맡기는 방식을 고르셨으므로 마케팅 납품을 1순위로 두었습니다.',
  skill: '팀의 실무 역량이 병목이면 도구나 외주보다 내부 기준을 먼저 세우는 편이 수정 시간이 가장 많이 줄어듭니다.',
  workflow: '매일 반복되는 일은 도구로 직접 돌릴 때 비용 대비 절감 시간이 가장 큽니다.',
  orgWorkflow: '기관과 실무 팀의 반복 업무는 담당자가 같은 기준으로 돌릴 수 있게 교육부터 맞추는 편이 빠릅니다.',
  adLow: '홍보 예산이 작을 때는 AI 도구로 짧은 글과 사진을 직접 만들어 꾸준히 올리는 편이 비용이 적게 듭니다.',
  adPaid: '광고 제작 예산이 있으면 완성된 광고를 정가로 받는 편이 시간과 결과 모두 안정적입니다.',
  adUndecided: '바로 매출과 문의에 연결할 광고 제작이 목적이면, 가장 가벼운 15초 광고부터 정가로 받아 반응을 보는 편이 시간과 결과 모두 안정적입니다.',
  growthHigh: '유입과 전환을 한 번에 손보려면 광고와 전환 구조를 함께 설계해 납품받는 편이 빠릅니다.',
  growthOrg: '기관과 실무 팀의 유입 개선은 담당자가 직접 검색어와 후속 안내를 다룰 수 있어야 오래 갑니다.',
  growthLow: '예산이 크지 않으면 검색어 정리와 후속 안내부터 도구로 직접 돌리는 편이 먼저입니다.',
  growthUndecided: '예산을 아직 정하지 않으셨다면 부담이 적은 시작점부터 단계별로 확장하는 구성을 먼저 검토합니다.',
};

/** 2순위 까닭(경로별) */
export const SECOND_REASONS = {
  academy: '도구와 외주를 오래 쓰려면 팀 안에 판단 기준이 있어야 하므로 실무 교육을 다음 단계로 둡니다.',
  shift: '배운 내용과 받은 결과물을 매일 돌리는 일은 솔리오로 직접 이어 갑니다.',
  marketing: '핵심 캠페인과 브랜딩 한 편은 전문 제작으로 맡기면 나머지 운영이 가벼워집니다.',
};

/* ── 실물 준비서 틀 ── */

export const DELIVERABLE_TITLES = {
  academy: '우리 팀 7일 AI 실무 전환 실행표 + 첫 자동화 프롬프트 1세트',
  shift: '솔리오 첫 설정 체크리스트 + 하루 사용 순서와 답장 기준 메모 1장',
  marketing: '광고·마케팅 제작 준비 메모 + 예상 정가·전환 퍼널 점검표 1장',
};

// 앞말 끝 글자의 받침에 맞춰 「을」과 「를」을 고른다. 끝 글자가 한글이 아니면 둘을 함께 적는다.
export function objectParticle(word) {
  const c = String(word).trim().slice(-1).charCodeAt(0) - 0xAC00;
  if (!(c >= 0 && c <= 11171)) return '을(를)';
  return c % 28 ? '을' : '를';
}

/** 준비서와 상담 메일의 칸 이름, 섹션 제목, 문장 틀(core.mjs가 채운다) */
export const DOC = {
  facts: { role: '업종', bottleneck: '핵심 병목', mode: '선호 방식', budget: '예산 범위', path: '추천 경로' },
  pathLine: (first, second) => `${first}, 다음 단계는 ${second}`,
  nextStep: '다음 단계',
  headings: {
    days: '1일차~7일차 적용 체크리스트', metrics: '측정 지표', prompt: '바로 붙여 쓰는 첫 자동화 프롬프트',
    setup: '솔리오 설치와 연결 점검', voice: '솔리오 하루 사용 순서', mascot: '답장과 견적 기준 메모',
    product: '추천 상품과 예상 정가', materials: '필수 준비물 3종', funnel: '전환 퍼널 점검표', twoWeeks: '첫 14일 전환 확인 체크리스트',
  },
  dayLine: (n, text) => `${n}일차: ${text}`,
  targetsHeading: (role) => `${role}의 첫 자동화 대상 3개`,
  prompt: (role, t) => [
    `너는 ${role}의 실무 담당자다. 아래 자료로 ${t.task}${objectParticle(t.task)} 만든다.`,
    '자료: (여기에 원문을 붙여 넣는다)',
    `결과 모양: ${t.shape}`,
    '점검 기준: 사실이 아닌 내용과 과장 표현은 쓰지 않는다. 자료에 없는 내용은 「확인 필요」로 남긴다.',
    '마지막 줄: 사람이 고쳐야 할 곳 3개를 짧게 적는다.',
  ],
  main: '추천',
  alt: '대안',
  mail: {
    subject: '60초 진단 상담 문의', code: '이어받기 코드', summary: '준비서 요약',
    cutTail: '(이하 생략: 전체 준비서는 화면에서 복사해 붙여 넣어 주시기 바랍니다)',
  },
};

/** 결과 카드(PNG)의 파일 이름, 라벨, 주소와 준비서 제목 줄 수 */
export const CARD = { fileName: 'synk-diagnosis-result.png', label: 'SYNK 60초 맞춤 진단', url: 'synk.im/diagnosis/', secondSep: ' ', docLines: 1 };

export const ROLE_WORDS = { store: '매장', brand: '브랜드', solo: '1인 사업', org: '실무 팀' };

export const ACADEMY_DAYS = {
  ad: [
    '지난 한 달 홍보물 제작에 든 시간과 수정 횟수를 기록합니다.',
    '제품이나 매장 소개 원문을 한 장으로 정리하고 지시문 기본형을 만듭니다.',
    '숏폼 대본 3건을 지시문으로 만들고 사람이 고친 시간을 잽니다.',
    '제품 사진 설명과 상세페이지 문구 초안을 같은 지시문으로 뽑습니다.',
    '과장, 비교, 효능 표현을 거르는 점검 목록을 지시문에 붙입니다.',
    '초안부터 게시까지 한 번에 도는 순서를 문서 한 장으로 고정합니다.',
    '1일차 기록과 비교해 절감 시간과 남은 병목을 적습니다.',
  ],
  workflow: [
    '매일 반복하는 일 5가지와 한 번에 걸리는 시간을 적습니다.',
    '가장 오래 걸리는 1가지를 골라 넣을 자료와 받을 결과물 모양을 정합니다.',
    '첫 지시문으로 결과물 3건을 만들고 수정 시간을 잽니다.',
    '자주 받는 문의 10개의 답변 초안을 만듭니다.',
    '조사나 문서 작업 1건을 지시문 순서로 바꿔 동료가 따라 하게 합니다.',
    '실패한 결과와 고친 지시문을 한 장에 모읍니다.',
    '절감 시간, 수정 시간, 다음 자동화 후보 2개를 정리합니다.',
  ],
  skill: [
    '팀원별 반복 업무와 AI 사용 수준을 한 표로 적습니다.',
    '공통 지시문 형식(역할, 자료, 결과 모양, 점검 기준)을 정합니다.',
    '팀원마다 실제 업무 1건을 지시문으로 처리합니다.',
    '결과물을 서로 바꿔 보고 수정 시간을 기록합니다.',
    '잘 된 지시문을 팀 공용 문서에 모읍니다.',
    '자료 조사에서 보고서 초안까지 잇는 흐름 하나를 만듭니다.',
    '실무 적용률(실제로 쓴 사람 비율)과 절감 시간을 정리합니다.',
  ],
  growth: [
    '지난 한 달 유입 경로와 문의 수를 한 표로 적습니다.',
    '고객이 검색할 말 20개를 지시문으로 뽑고 사람이 고릅니다.',
    '소개 글과 자주 묻는 질문을 고른 검색어에 맞춰 다시 씁니다.',
    '문의 뒤 보낼 후속 안내 3단계 문안을 만듭니다.',
    '문의 양식 항목을 5개 이하로 줄입니다.',
    '후속 안내를 실제 문의 3건에 보내고 답을 기록합니다.',
    '유입, 문의, 답장 수를 1일차와 비교합니다.',
  ],
};

export const ACADEMY_METRICS = [
  '작업 1건당 걸린 시간: 1일차와 7일차 비교',
  'AI 초안을 사람이 고친 시간: 결과물마다 기록',
  '전후 절감 시간 = (이전 작업 시간) - (새 작업 시간 + 수정 시간)',
  '7일 동안 실제 업무에 쓴 건수와 쓴 사람 수',
];

export const ACADEMY_PROMPT_TASKS = {
  ad: { task: '15초 세로 광고 대본 3안', shape: '장면 번호, 화면, 자막, 길이(초)를 표로 정리' },
  workflow: { task: '반복 업무 처리 순서 문서 1장', shape: '단계, 넣을 자료, 결과, 걸리는 시간을 표로 정리' },
  skill: { task: '팀 공용 업무 지시문 1건', shape: '역할, 자료, 결과 모양, 점검 기준 네 칸으로 정리' },
  growth: { task: '고객 검색어 20개와 소개 글 1편', shape: '검색어 목록과 300자 안팎의 소개 글' },
};

export const SHIFT_TARGETS = {
  store: ['예약과 문의 답장 초안', '오늘의 메뉴나 공지 글', '주문과 받은 돈 정리'],
  brand: ['상세페이지 문구 초안', '고객 후기 정리와 답글', '주문 견적과 날짜 안내 글'],
  solo: ['제안서와 견적서 초안', '상담 기록 정리', '받은 돈과 남은 돈 정리'],
  org: ['회의록과 할 일 정리', '자료 조사 요약 보고', '사내 공지와 교육 안내 글'],
};

// 「직접 하기」 준비서는 솔리오 미리보기판에서 지금 되는 일만 적는다. 음성 대화, SYNK 모티프, 가게 짧은 영상은 아직 쓸 수 없다(2026-12-25).
// 이름의 VOICE와 MASCOT은 옛 구성에서 왔다. 이름을 바꾸면 브라우저에 남은 옛 core.mjs와 엇갈려 화면이 안 열리므로 그대로 둔다.
export const SHIFT_VOICE = [
  '업무 시작: 오늘 할 일을 급한 순서로 봅니다.',
  '응대 사이: 받은 문의를 붙여 넣어 답장 초안을 받고 확인한 뒤 직접 보냅니다.',
  '마감 전: 새 주문과 받은 돈을 적고 남은 돈을 봅니다.',
];

export const SHIFT_SETUP = [
  'PC에 솔리오 미리보기를 내려받아 설치합니다.',
  '솔리오에 업종과 소개 글을 한 번 입력합니다.',
  '자주 받는 손님 문의 하나를 붙여 넣어 답장 초안을 받아 봅니다.',
  '첫 자동화 대상 1개로 결과물 1건을 만들어 저장합니다.',
  '견적 1건을 만들어 금액과 날짜를 직접 확인합니다.',
];

export const SHIFT_MASCOT_BRIEF = [
  '대표 상품과 가격 한 줄',
  '손님이 자주 묻는 것 3가지와 답',
  '답장에 꼭 넣을 말 1개와 쓰지 않을 말 1개',
];

/** 광고 상품 정가(2026-12-07 판매가 「부터」 다섯 가지, /studio/fit/과 같은 값) */
export const PRODUCTS = {
  photo: { name: '제품 광고 사진 5장', price: '9.9만원부터' },
  s15: { name: '15초 세로 광고', price: '29만원부터' },
  d30: { name: '30초 광고와 편집본', price: '59만원부터' },
  p60: { name: '브랜드 필름 60초 또는 30초 시리즈 3편', price: '129만원부터' },
  corp: { name: '기업 캠페인 30~60초와 편집본', price: '250만원부터' },
};

export const BUDGET_NOTES = {
  zero: '월 10만원 미만이라면 일상 홍보는 셀프 도구로 돌리고, 핵심 1편만 맡기는 방식을 권합니다.',
  mid: '이번 달 착수 기준으로 15초 광고 한 편부터 시작해 반응을 본 뒤 30초로 넓힙니다.',
  high: '집중 구축 예산이면 대표 영상 한 편과 짧은 편집본을 함께 만들어 채널마다 나눠 씁니다.',
  undecided: '범위별 기준: 사진 9.9만원부터, 15초 29만원부터, 30초 59만원부터, 브랜드 필름 129만원부터, 기업 캠페인 250만원부터.',
};

export const MARKETING_MATERIALS = {
  store: ['매장 외관과 내부 사진 5장 이상', '대표 메뉴나 서비스 3가지와 가격', '로고 파일과 위치, 영업시간'],
  brand: ['제품 실물이나 고해상도 제품 사진', '제품 핵심 장점 3가지와 성분, 규격 자료', '로고 파일과 판매 페이지 주소'],
  solo: ['대표 사진이나 작업물 5개', '서비스 소개 3줄과 가격 범위', '로고나 이름 표기 방식'],
  org: ['회사나 기관 소개 자료 한 부', '알릴 사업이나 행사 개요', '로고 파일과 사용 규정'],
};

export const MARKETING_FUNNEL = [
  '노출: 올릴 채널과 채널별 예산',
  '관심: 첫 3초 장면과 첫 문장',
  '행동: 문의나 구매 버튼 위치와 누르는 단계 수',
  '재방문: 후속 안내와 재구매 제안',
];

export const MARKETING_14_DAYS = [
  '1~3일차: 채널별 조회 수와 문의 수 기준값을 적습니다.',
  '4~7일차: 첫 3초 이탈이 큰 편을 골라 첫 장면만 바꿉니다.',
  '8~10일차: 광고에서 문의나 구매까지 가는 경로를 직접 눌러 확인합니다.',
  '11~14일차: 문의 수와 쓴 비용을 나눠 1건당 비용을 계산합니다.',
];

/** /studio/fit/ 고른 값으로 옮길 때 쓰는 대응(그쪽 칸 이름 그대로).
    /studio/fit/handoff.mjs에 같은 표가 있다(서버가 돌려준 진단 값을 그쪽에서 바꿀 때). 바꿀 때는 두 곳을 함께 고친다(테스트가 대조). */
export const FIT_CAT = { store: 'space', brand: 'product', solo: 'brand', org: 'brand' };
/** 병목 → 올릴 곳. 네 병목 모두 정해 두어야 예산 미정일 때도 준비서와 견적 화면의 1순위가 같다 */
export const FIT_PLACE = { ad: 'short', growth: 'multi', workflow: 'short', skill: 'short' };
/** 예산 → 견적 화면의 예산 칸. 월 10만원 미만은 가장 가벼운 칸(제품은 사진 9.9만원, 그 밖은 15초 29만원) */
export const FIT_BUDGET = { zero: 'b29', mid: 'b29', high: 'b149', undecided: 'unknown' };
/** 업종마다 예산 칸을 따로 정하는 곳(기본값 위에 얹는다) */
export const FIT_BUDGET_BY_ROLE = { zero: { brand: 'b99' }, high: { org: 'b250' } };
