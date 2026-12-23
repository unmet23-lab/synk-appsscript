const CARE_CSS = `#solio-starter details.sst-care,#portal-entry .room-design #solio-starter details.sst-care{display:block;width:100%;min-width:0;margin:0;padding:0;border:1px solid var(--st-bd);background:var(--st-bg);color:var(--st-fg)}
#solio-starter details.sst-care:not([open])>:not(summary),#portal-entry .room-design #solio-starter details.sst-care:not([open])>:not(summary){display:none!important}
#solio-starter details.sst-care>summary,#portal-entry .room-design #solio-starter details.sst-care>summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;margin:0;padding:10px 12px;border:0;background:var(--st-bg);color:var(--st-fg);font-size:13px;font-weight:600;line-height:1.45;cursor:pointer;user-select:none;list-style:none;word-break:keep-all;overflow-wrap:anywhere}
#solio-starter details.sst-care>summary::-webkit-details-marker,#portal-entry .room-design #solio-starter details.sst-care>summary::-webkit-details-marker{display:none}
#solio-starter details.sst-care>summary::marker,#portal-entry .room-design #solio-starter details.sst-care>summary::marker{content:""}
#solio-starter details.sst-care[open]>summary,#portal-entry .room-design #solio-starter details.sst-care[open]>summary{border-bottom:1px solid var(--st-bd);background:var(--st-sub)}
#solio-starter details.sst-care>summary:focus-visible,#portal-entry .room-design #solio-starter details.sst-care>summary:focus-visible{outline:2px solid var(--st-ac);outline-offset:-2px}
#solio-starter .sst-care-body,#portal-entry .room-design #solio-starter .sst-care-body{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;padding:10px;background:var(--st-bg);color:var(--st-fg)}`;

const HELP_ANSWERS = {
  purchase: '솔리오 AI 업무 환경 세팅은 월 결제 없이 1회 490,000원 기준 구성입니다. 판매가 열려 있을 때 이 화면에서 결제할 수 있으며 가맹 준비나 점검으로 판매가 중지된 기간에는 실제 결제가 진행되지 않습니다. 무료 공고 대조와 사업 정보 편집은 판매 여부와 관계없이 그대로 이용할 수 있습니다.',
  payment: '결제 확인이 늦어질 때는 중복으로 다시 주문하지 말고 주문 영역의 재조회 단추로 최신 결제 상태를 먼저 확인해 주세요. 초기 확인 중이어서 단추가 아직 보이지 않으면 잠시 기다리거나 화면을 다시 열어 확인하고, 결제 확인 중이나 보류 상태에서 거듭 주문을 열지 않도록 주의해 주세요.',
  refund: '환불 신청 접수는 요청을 등록한 단계로 취소 처리, 결제사 확인, 카드 반영과 구별되며 즉시 입금이 보장되지 않습니다. 자동 취소 지원이 열린 상태의 허용 거래는 전액 취소를 자동 요청하며 자동 취소가 닫혀 있거나 확인이 필요한 건은 검토 후 처리합니다. 약관 기준 외 별도 금액이나 추가 보상은 보장하지 않습니다.',
  setup: '초기 설정은 상호 또는 브랜드명, 업종, 대표 상품 또는 서비스, 대표 가격, 주요 고객층 등 5개 항목을 등록합니다. 재조회를 누르거나 아래 편집기에서 정보를 고쳐도 이미 입력해 저장한 업무 자료는 그대로 유지됩니다.',
  backup: '백업 복구는 같은 회원 계정으로 로그인한 빈 목록에서만 진행할 수 있습니다. 백업할 때 저장한 암호화 파일과 백업 당시 직접 정한 비밀문구가 모두 일치해야 복구되며 기존 자료를 자동으로 덮어쓰지 않습니다.',
  notice: '공고 검토 기능에서는 최근 공고를 검색해 불러오거나 공고 내용을 직접 입력해 내 사업 조건과 대조할 수 있습니다. 세부 자격 요건과 제출 마감일은 반드시 공고 원문에서 최종 확인해 주세요.',
  profit: '손익 계산은 단위 원가와 예상 수량, 월 고정비를 바탕으로 남는 금액과 손익 기준을 기기 안에서 계산합니다. 실제 수익을 약속하는 수치가 아니므로 본인 사업의 실제 비용을 넣어 점검해 주세요.',
  account: '결제 권한은 결제 당시 로그인한 같은 계정에 연결되며 작성한 업무 자료는 현재 기기에만 저장됩니다. 구매 상태가 보이지 않으면 처음 이용한 같은 계정으로 로그인했는지 먼저 확인해 주세요.',
  error: '일시적인 연결 지연이나 화면 정보 갱신 충돌로 오류가 표시될 수 있습니다. 잠시 기다린 뒤 화면에 재조회 단추가 있으면 눌러 최신 상태를 먼저 불러오고 단추가 보이지 않는 화면에서는 사업 정보 화면을 다시 열어 진행해 주세요.',
  report: '결제 완료와 초기 설정을 모두 마치면 아래 활동 요약 및 보고서 영역에서 업종별 실행 제안과 저장 업무 수, 서류 준비 현황을 확인할 수 있습니다. 최신 집계가 필요하면 보고서 새로 보기를 눌러 주세요.',
  unknown: '입력하신 질문만으로는 정확한 항목을 단정하기 어려워 판단을 보류했습니다. 결제, 환불, 초기 설정, 백업, 공고 검토, 손익 계산, 활동 보고서 가운데 궁금한 주제를 넣어 한 문장으로 다시 질문해 주세요.',
  private: '질문에 개인정보나 주문번호, 계좌번호, 암호로 보이는 민감정보가 포함되어 안내를 멈추었습니다. 민감정보를 모두 제거한 뒤 일반적인 질문 문장으로 다시 입력해 주세요.',
};

// 결제를 받지 않거나 아직 상태를 못 읽었을 때 값과 사는 법을 물으면 홈페이지와 같은 상담을 알린다
const CONSULT_ANSWER = '담당자와 Windows PC 1대에서 주문 업무 하나를 맞춥니다. 유료 맞춤 설정은 1회 49만 원이며, 지금은 결제 없이 상담만 받습니다. 이 화면 위쪽의 ‘유료 맞춤 설정 상담’을 누르면 상담을 신청할 수 있습니다. 무료 공고 대조와 가게 정보 편집은 그대로 이용할 수 있습니다.';

const FAQS = [
  ['결제 확인과 재조회', '결제 확인이 늦어질 때 중복 주문 없이 어떻게 확인하나요'],
  ['환불과 취소 확정 구분', '환불 신청 접수와 취소 처리 그리고 결제사 확인과 카드 반영은 어떻게 구별하나요'],
  ['백업과 복구 조건', '백업 암호화 파일은 어떤 조건에서 복구할 수 있나요'],
];

const SEGMENTS = new Set(['cake', 'lesson', 'video', 'shop', 'service', 'general']);
const SIGNALS = new Set(['new', 'resume', 'week', 'month', 'recovery']);

const RECOVERY_GUIDE = '이 기기의 저장 자료 두 개 중 한쪽에서 손상이 감지되었으나 다른 한쪽의 마지막 정상 사본이 남아 있습니다. 복구를 마치기 전에는 편집과 새 저장, 백업 파일 복구가 잠기므로 목록을 비우거나 옛 백업 파일을 덮어쓰지 마세요. 위 업무 도구의 자료 손상 감지 및 정상 사본 복구 안내와 저장 목록에서 남아 있는 정상 사본을 먼저 확인한 뒤 정상 사본 확인 완료, 복구 준비 단추와 복구 확정 단추를 차례로 눌러 복구를 마무리해 주세요.';

const SIGNAL_GUIDES = {
  new: '아직 저장된 첫 업무가 없습니다. 오늘 검토할 업무 한 건을 먼저 저장하고 준비 서류 항목을 하나씩 체크해 시작해 보세요.',
  resume: '최근 저장한 업무 흐름이 이어지고 있습니다. 진행 중인 업무와 미완료 서류 목록을 열어 다음 제출 단계와 원가 항목을 바로 점검해 보세요.',
  week: '마지막 저장 후 7일 이상 저장 공백이 있습니다. 저장 기록 기준 공백이므로 미방문이나 실제 이탈로 단정하지 않으며 진행 중이던 업무 일정과 원가 변동부터 가볍게 다시 저장해 이어가 보세요.',
  month: '마지막 저장 후 30일 이상 저장 공백이 있습니다. 저장 기록만의 공백일 뿐 방문 여부나 이용 중단으로 단정하지 않습니다. 아래 사업 정보와 고정비 변동을 먼저 살핀 뒤 우선 업무 한 건부터 다시 시작해 보세요.',
  recovery: RECOVERY_GUIDE,
};

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function toCount(raw) {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : 0;
}

function isPositiveDigits(raw) {
  return /^[1-9]\d*$/.test(String(raw ?? '').trim());
}

function parseMinutes(raw) {
  const s = String(raw ?? '').trim();
  if (!/^[1-9]\d{0,4}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 1 && n <= 43200 ? n : null;
}

function hasBatchim(text) {
  const clean = String(text || '').replace(/[\s'\u0022)\]}>]+$/, '');
  if (!clean) return true;
  const ch = clean[clean.length - 1];
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if ('013678'.includes(ch)) return true;
  if ('2459'.includes(ch)) return false;
  if (/[lmnrLMNR]/.test(ch)) return true;
  if (/[a-zA-Z]/.test(ch)) return false;
  return true;
}

function josa(word, withBatchim, withoutBatchim) {
  return `${word}${hasBatchim(word) ? withBatchim : withoutBatchim}`;
}

function buildSegmentGuide(rawSeg, rawProduct, rawTarget) {
  const seg = SEGMENTS.has(rawSeg) ? rawSeg : 'general';
  const p = typeof rawProduct === 'string' && rawProduct.trim() ? rawProduct.trim().slice(0, 64) : '대표 상품';
  const t = typeof rawTarget === 'string' && rawTarget.trim() ? rawTarget.trim().slice(0, 64) : '주요 고객';
  const guides = {
    cake: {
      label: '주문제작 베이커리 및 케이크',
      week: `${p} 예약 상담에 바로 쓸 수 있도록 픽업 가능 요일과 디자인 선택 기준을 한 장으로 정리해 이번 주 문의부터 적용해 보세요.`,
      cost: '식재료비와 케이크 상자, 보냉 포장재, 문구 및 디자인 작업 시간을 합산해 제작 1건당 실제 원가와 하루 제작 가능 수량을 점검해 보세요.',
      reply: `안녕하세요. ${t} 일정에 맞춘 ${p} 예약 문의를 확인했습니다. 희망 픽업 일시와 문구, 알레르기 유의 식재료를 알려 주시면 제작 가능 여부를 안내해 드리겠습니다.`,
      promo: `${t} 기념일 준비에 참고할 수 있도록 ${p} 포장 구성과 예약 마감 기준, 실제 작업 과정을 담백하게 소개하는 게시물을 준비해 보세요.`,
    },
    lesson: {
      label: '수업 및 교육 클래스',
      week: `${t} 눈높이에 맞춰 ${p} 첫 회차 진행 순서와 사전 준비물을 짧은 안내문으로 정리해 이번 주 수강 상담에 활용해 보세요.`,
      cost: '공간 대관료와 교재 및 교구 소모품, 수업 전후 피드백 시간을 모두 더해 반별 최소 운영 인원과 월 고정비를 점검해 보세요.',
      reply: `안녕하세요. ${t} 대상 ${p} 수업 문의를 주셔서 감사합니다. 현재 경험 수준과 희망 시간대를 알려 주시면 적합한 과정과 준비 사항을 안내해 드리겠습니다.`,
      promo: `${p} 수강 전에 자주 막히는 기초 고민과 실제 실습 순서를 차분히 정리한 과정 소개 카드를 마련해 보세요.`,
    },
    video: {
      label: '영상 촬영 및 편집 제작',
      week: `${p} 착수 전 참고 자료 확인부터 초안 전달과 수정 횟수 기준까지 진행 단계표를 정리해 이번 주 의뢰 상담에 적용해 보세요.`,
      cost: '촬영 장비와 음원 및 글꼴 이용권, 편집과 수정 소요 시간을 나누어 작업 1건당 실제 투입 시간과 월 고정비를 점검해 보세요.',
      reply: `안녕하세요. ${t} 목적에 맞춘 ${p} 제작 문의를 확인했습니다. 활용 매체와 희망 분량, 납품 희망일을 알려 주시면 제작 일정과 포함 범위를 안내해 드리겠습니다.`,
      promo: `${t} 채널 특성에 어울리는 ${p} 기획 순서와 촬영 전 점검 항목, 수정 반영 절차를 정리한 포트폴리오 소개글을 구성해 보세요.`,
    },
    shop: {
      label: '상품 판매 및 스토어',
      week: `${t} 문의가 잦은 ${p} 규격 비교와 출고 및 교환 기준을 상단 공지로 정리해 이번 주 상품 안내에 반영해 보세요.`,
      cost: '상품 매입 원가와 택배 상자 및 완충재, 결제 수수료, 반품 처리 비용을 합산해 판매 1건당 남는 금액과 재고 고정비를 점검해 보세요.',
      reply: `안녕하세요. ${p} 문의를 주셔서 감사합니다. ${t} 용도에 맞는 옵션과 수량, 출고 가능 일정을 확인해 차례대로 안내해 드리겠습니다.`,
      promo: `${t} 일상에서 ${p} 활용 방법과 보관 요령, 실물 크기 비교 사진을 함께 담은 상세 소개 게시물을 준비해 보세요.`,
    },
    service: {
      label: '전문 서비스 및 용역',
      week: `${t} 요청이 많은 ${p} 기본 제공 범위와 사전 확인 항목을 점검표로 나누어 이번 주 초기 상담에 바로 써 보세요.`,
      cost: '현장 이동과 사전 진단 시간, 소모 자재, 사후 확인 시간을 모두 포함해 건당 실제 투입 원가와 월 고정비를 점검해 보세요.',
      reply: `안녕하세요. ${t} 환경에 맞춘 ${p} 상담 문의를 확인했습니다. 현재 상황과 희망 일정을 알려 주시면 작업 범위와 진행 순서를 안내해 드리겠습니다.`,
      promo: `${p} 이용 전 스스로 확인해 볼 항목과 실제 작업 단계, 사후 관리 원칙을 알기 쉽게 설명하는 안내 글을 작성해 보세요.`,
    },
    general: {
      label: '일반 사업 맞춤형',
      week: `${t}에게 제공하는 ${p} 핵심 진행 순서와 자주 받는 질문 세 가지를 정리해 이번 주 기본 업무 지침으로 고정해 보세요.`,
      cost: '상품이나 서비스 1건당 직접 들어가는 재료비와 외주비, 포장 및 수수료, 월 고정비를 나누어 손익 기준을 점검해 보세요.',
      reply: `안녕하세요. ${josa(t, '을', '를')} 위한 ${p} 문의를 확인했습니다. 필요한 항목과 희망 일정을 알려 주시면 제공 범위와 진행 절차를 안내해 드리겠습니다.`,
      promo: `${josa(t, '이', '가')} ${p} 이용 전에 알아두면 좋은 준비 사항과 실제 진행 순서를 사실 위주로 정리한 소개 글을 마련해 보세요.`,
    },
  };
  return guides[seg];
}

const CARE_FIELDS = [
  'segment',
  'product',
  'target',
  'total',
  'recent',
  'active',
  'prepared',
  'remaining',
  'lastDay',
  'gap',
  'signal',
  'recovery',
  'alerts',
];

function normalizeCare(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!CARE_FIELDS.some((k) => Object.prototype.hasOwnProperty.call(raw, k))) return null;
  const recovery = Boolean(raw.recovery);
  const signal = SIGNALS.has(raw.signal) ? raw.signal : (recovery ? 'recovery' : 'new');
  const lastDay = typeof raw.lastDay === 'string' && raw.lastDay.trim() ? raw.lastDay.trim().slice(0, 32) : null;
  const gap = typeof raw.gap === 'number' && Number.isFinite(raw.gap) && raw.gap >= 0 ? Math.trunc(raw.gap) : null;
  const alerts = Array.isArray(raw.alerts)
    ? raw.alerts.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()).slice(0, 3)
    : [];
  return {
    segment: SEGMENTS.has(raw.segment) ? raw.segment : 'general',
    product: typeof raw.product === 'string' ? raw.product.trim().slice(0, 64) : '',
    target: typeof raw.target === 'string' ? raw.target.trim().slice(0, 64) : '',
    total: toCount(raw.total),
    recent: toCount(raw.recent),
    active: toCount(raw.active),
    prepared: toCount(raw.prepared),
    remaining: toCount(raw.remaining),
    lastDay,
    gap,
    signal,
    recovery,
    alerts,
  };
}

export function createCare({ doc, api, get } = {}) {
  if (!doc || typeof api?.run !== 'function') {
    return { mount() {}, sync() {}, invalidateReport() {}, reset() {}, dispose() {} };
  }

  const DEFAULT_HELP_ANSWER = '질문을 입력하거나 자주 묻는 질문을 선택하면 이곳에 안내가 표시됩니다.';
  let epoch = 0, mountSeq = 0, helpSeq = 0, careSeq = 0;
  let helpBusy = false, careBusy = false;
  let hasContext = false, curStamp = '', curVersion = '', curOrderRef = '', curCancelled = false;
  let triedKey = '', cachedKey = '', cachedCare = null, careErr = '';
  let helpRoot = null, questionInput = null, askBtn = null, answerEl = null, faqBtns = [];
  let ctxBox = null, ctxTextEl = null, ctxBtn = null, ctxSigPrev = '', ctxErrPrev = '', ctxFlag = '';
  const CTX_COPY = {
    setup: '사업 정보 입력이 아직 끝나지 않았습니다. 남은 항목을 채우시면 첫 업무 초안을 바로 확인하실 수 있습니다.',
    refund: '환불 접수가 확인되었습니다. 정해진 절차에 따라 확인해 드리며 동의 없이 자동 재결제나 자동 복원을 진행하지 않습니다.',
    cancelled: '결제 취소 상태가 확인되었습니다. 동의 없이 자동 재결제나 자동 복원을 진행하지 않습니다.',
    err: '최근 오류가 확인되었거나 현재 정보만으로 정확한 판단이 어려운 문의입니다. 임의로 단정하거나 동의 없이 외부 전송하지 않으니 상태를 다시 확인한 뒤 문의해 주세요.',
  };
  const consultOnly = (st) => !st.phase || st.phase === 'closed';
  const pickWhyQuestion = (st) => {
    if (st.errText) return '화면에 오류가 표시될 때 어떻게 확인하나요';
    if (st.refundReceipt || st.refundStatus || st.phase === 'cancelled') return '환불 신청 접수와 취소 처리 그리고 결제사 확인과 카드 반영은 어떻게 구별하나요';
    if (st.phase === 'paid' && st.needsSetup) return '초기 설정을 마치기 전에는 왜 첫 업무 초안이 열리지 않나요';
    if (st.phase === 'pending' || st.phase === 'hold') return '결제 확인이 늦어질 때 중복 주문 없이 어떻게 확인하나요';
    if (consultOnly(st)) return '유료 맞춤 설정은 무엇을 도와주고 어떻게 신청하나요';
    return '결제 상태와 초기 설정에 따른 다음 행동은 무엇인가요';
  };
  const describeContext = (st, flag) => {
    const hasRefund = Boolean(st.refundReceipt || st.refundStatus);
    if (st.errText || flag === 'err' || flag === 'unknown') {
      let tail = '서버 지연이나 갱신 충돌 시 중복 결제나 중복 취소를 진행하지 마시고 잠시 후 재조회 단추로 현재 상태를 먼저 확인해 주세요.';
      if (st.phase === 'cancelled' || hasRefund) tail = '현재 취소 또는 환불 확인 단계이므로 새로 결제하거나 취소 신청을 거듭 누르지 마시고 잠시 후 재조회 단추로 반영 상태만 확인해 주세요.';
      else if (st.phase === 'hold' || st.phase === 'pending') tail = '결제 확인 중이거나 보류 상태이므로 추가 결제를 열지 마시고 잠시 후 재조회 단추로 최신 상태만 확인해 주세요.';
      else if (st.needsSetup) tail = `${CTX_COPY.setup} ${st.editing ? '아래 편집기 저장이나 취소를 먼저 마친 뒤 초기 5가지 항목과 정수 가격을 입력해 확정해 주세요.' : '상호, 업종, 대표 상품, 대표 가격 정수, 주요 고객층 5가지 항목을 입력한 뒤 초기 사업 정보 확정을 눌러 주세요.'}`;
      else if (st.errKey === 'order' || st.errKey === 'terms') tail = !st.termsReady ? '약관 기준을 아직 불러오지 못해 신청이 잠겨 있으니 재조회 단추로 최신 상태를 먼저 불러와 주세요.' : '이용과 취소 및 환불 안내를 확인하고 동의란에 체크한 뒤 진행해 주세요.';
      return { mode: 'error', tone: 'err', text: `${CTX_COPY.err} ${tail}` };
    }
    if (hasRefund || st.phase === 'cancelled') {
      const tail = st.phase === 'cancelled'
        ? (st.refundStatus === 'partial' ? '일부 금액만 취소된 부분 취소 내역이므로 재결제나 중복 취소 요청 없이 이용한 결제 수단에서 실제 취소 범위를 확인해 주세요.' : '취소 상태가 반영되었으므로 중복 취소 신청 없이 이용한 결제 수단에서 실제 환급 일정을 확인해 주세요.')
        : '이미 환불 접수가 등록되어 처리 단계를 확인 중이므로 중복 취소를 요청하거나 새로 결제하지 마시고 잠시 후 재조회 단추로 반영 상태를 확인해 주세요.';
      const lead = hasRefund ? CTX_COPY.refund : CTX_COPY.cancelled;
      return { mode: hasRefund ? 'refund' : 'cancelled', tone: '', text: `${lead} ${tail}` };
    }
    if (st.phase === 'paid' && st.needsSetup) {
      const tail = st.editing
        ? '아래 사업 정보 편집기에서 수정 중이어서 초기 설정 칸이 잠시 잠겨 있습니다. 먼저 저장이나 취소를 마친 뒤 5가지 항목을 입력해 확정해 주세요.'
        : '초기 설정 5가지 항목을 확정하기 전에는 첫 업무 초안과 활동 보고서가 열리지 않으니 상호, 업종, 대표 상품, 대표 가격, 주요 고객층을 입력해 확정해 주세요.';
      return { mode: 'setup', tone: '', text: `${CTX_COPY.setup} ${tail}` };
    }
    if (st.phase === 'hold') return { mode: 'hold', tone: '', text: '결제 내역 확인이 보류되어 신청과 재결제가 잠겨 있습니다. 중복 결제를 시도하지 마시고 잠시 후 재조회 단추로 확인 결과를 조회해 주세요.' };
    if (st.phase === 'pending') return { mode: 'pending', tone: '', text: '결제 결과를 확인하는 중입니다. 중복 주문을 막기 위해 바로 다시 결제하지 마시고 재조회 단추로 반영 여부를 먼저 확인해 주세요.' };
    if (st.phase === 'failed') return { mode: 'failed', tone: '', text: '이전 결제가 완료되지 않았습니다. 결제 수단과 안내 동의 체크 여부를 확인하거나 재조회 단추로 최신 상태를 먼저 확인해 주세요.' };
    if (st.phase === 'closed') return { mode: 'closed', tone: '', text: '유료 맞춤 설정은 현재 결제 없이 상담으로 받고 있습니다. 위의 무료 견적 예시와 아래의 무료 공고 대조, 가게 정보 편집은 지금 바로 이용할 수 있습니다.' };
    if (st.phase === 'offer') return { mode: 'offer', tone: '', text: !st.termsReady ? '결제 전 안내 기준을 아직 확인하지 못해 신청 단추가 잠겨 있습니다. 재조회 단추로 최신 안내 기준을 먼저 불러와 주세요.' : '상단 무료 견적 예시로 먼저 체험할 수 있으며 신청할 때는 이용과 취소 및 환불 안내를 확인하고 동의란에 체크한 뒤 진행해 주세요.' };
    if (st.phase === 'paid') {
      if (!st.canReport) {
        return { mode: 'paid', tone: '', text: '사업 정보가 변경되었거나 최신 세팅 자료를 확인하는 중입니다. 재조회 단추를 눌러 현재 사업 정보 기준 상태를 먼저 불러와 주세요.' };
      }
      const hasDraft = Boolean(st.canUseJob !== false && st.firstJob && typeof st.firstJob === 'object' && !Array.isArray(st.firstJob));
      if (!hasDraft) {
        return { mode: 'paid', tone: 'ok', text: '결제와 초기 설정이 완료되었습니다. 맞춤 업무 지침과 아래 활동 보고서 새로 보기, 셀프 점검을 차례로 이용하거나 재조회 단추로 최신 상태를 확인해 보세요.' };
      }
      return { mode: 'paid', tone: 'ok', text: '결제와 초기 설정이 완료되었습니다. 상단 첫 업무 초안을 수정해 복사하거나 아래 활동 보고서 새로 보기와 셀프 점검을 차례로 이용해 보세요.' };
    }
    return { mode: 'loading', tone: '', text: '현재 주문과 설정 상태를 확인하고 있습니다. 잠시 기다리거나 재조회 단추로 최신 상태를 불러와 주세요.' };
  };
  const updateCareContext = (st = readState()) => {
    const hasDraft = Boolean(st.canReport && st.canUseJob !== false && st.firstJob && typeof st.firstJob === 'object' && !Array.isArray(st.firstJob));
    const sig = `${st.stamp || ''}|${String(st.version)}|${st.orderRef || ''}|${st.phase || ''}|${st.needsSetup ? 1 : 0}|${st.canReport ? 1 : 0}|${hasDraft ? 1 : 0}|${st.refundReceipt || ''}|${st.refundStatus || ''}|${st.canReorder ? 1 : 0}|${st.termsReady ? 1 : 0}|${st.editing ? 1 : 0}|${st.errKey || ''}|${st.errText || ''}`;
    if (sig !== ctxSigPrev) { ctxSigPrev = sig; ctxFlag = ''; }
    const errNow = String(st.errText || '');
    if (errNow && errNow !== ctxErrPrev && helpRoot) helpRoot.open = true;
    ctxErrPrev = errNow;
    if (!ctxBox || !ctxTextEl) return;
    const info = describeContext(st, ctxFlag);
    ctxBox.setAttribute('data-care-context', info.mode);
    if (info.tone) ctxTextEl.setAttribute('data-tone', info.tone);
    else ctxTextEl.removeAttribute?.('data-tone');
    ctxTextEl.textContent = info.text;
  };
  let reportRoot = null, reportBadgeEl = null, reportContentEl = null, refreshBtn = null;
  let resetTimeDiff = null;

  const readState = () => (typeof get === 'function' ? get() || {} : {});
  const makeKey = (st) => `${st.stamp}|${String(st.version)}|${st.orderRef || ''}`;

  function ensureStyle() {
    if (doc.getElementById?.('solio-care-style')) return;
    const target = doc.head || doc.documentElement;
    if (!target?.appendChild) return;
    const st = el(doc, 'style');
    st.id = 'solio-care-style';
    st.textContent = CARE_CSS;
    target.appendChild(st);
  }

  function syncHelpControls(st = readState()) {
    const locked = Boolean(helpBusy || !st.active || !st.stamp);
    if (askBtn) askBtn.disabled = locked;
    if (questionInput) questionInput.disabled = Boolean(!st.stamp);
    if (ctxBtn) ctxBtn.disabled = locked;
    updateCareContext(st);
    faqBtns.forEach((b) => {
      if (b) b.disabled = locked;
    });
  }

  function syncReportControls(st = readState()) {
    if (refreshBtn) refreshBtn.disabled = Boolean(careBusy || !st.active || !st.canReport);
  }

  function clearReportState() {
    careSeq += 1;
    careBusy = false;
    triedKey = '';
    cachedKey = '';
    cachedCare = null;
    careErr = '';
  }

  function detachNode(node) {
    if (node?.parentNode?.removeChild) {
      node.parentNode.removeChild(node);
    }
  }

  function isSameContext(st) {
    if (!hasContext || !st.stamp) return false;
    return (
      st.stamp === curStamp &&
      String(st.version) === curVersion &&
      (st.orderRef || '') === curOrderRef &&
      (st.phase === 'cancelled') === curCancelled
    );
  }

  function resetHelpState() {
    helpSeq += 1;
    helpBusy = false;
    if (helpRoot) helpRoot.open = false;
    if (questionInput) questionInput.value = '';
    if (answerEl) {
      answerEl.removeAttribute?.('data-tone');
      ctxFlag = '';
      ctxErrPrev = '';
      answerEl.textContent = DEFAULT_HELP_ANSWER;
    }
  }

  function destroyReportMount() {
    clearReportState();
    detachNode(reportRoot);
    reportRoot = null;
    reportBadgeEl = null;
    reportContentEl = null;
    refreshBtn = null;
    resetTimeDiff = null;
  }

  function dropMount() {
    mountSeq += 1;
    helpSeq += 1;
    careSeq += 1;
    helpBusy = false;
    careBusy = false;
    triedKey = cachedKey;
    detachNode(helpRoot);
    detachNode(reportRoot);
    helpRoot = null;
    questionInput = null;
    askBtn = null;
    answerEl = null;
    faqBtns = [];
    ctxBox = null;
    ctxTextEl = null;
    ctxBtn = null;
    ctxSigPrev = '';
    ctxErrPrev = '';
    ctxFlag = '';
    reportRoot = null;
    reportBadgeEl = null;
    reportContentEl = null;
    refreshBtn = null;
    resetTimeDiff = null;
  }

  async function askHelp(presetText) {
    if (helpBusy) return;
    const st = readState();
    if (!st.stamp || !st.active || !helpRoot || !questionInput || !answerEl) return;
    if (typeof presetText === 'string') {
      questionInput.value = presetText;
    }
    const raw = String(questionInput.value ?? '');
    const question = raw.trim();
    if (!question) {
      answerEl.setAttribute('data-tone', 'err');
      answerEl.textContent = '궁금한 내용을 한 문장 이상 입력한 뒤 질문하기를 눌러 주세요.';
      return;
    }
    if (raw.length > 240 || question.length > 240) {
      answerEl.setAttribute('data-tone', 'err');
      answerEl.textContent = '질문은 240자 이내로 줄여서 입력해 주세요.';
      return;
    }
    const myEpoch = epoch, myMount = mountSeq, mySeq = ++helpSeq;
    const reqStamp = st.stamp;
    const reqVersion = st.version;
    const reqOrderRef = st.orderRef || '';
    const reqCancelled = st.phase === 'cancelled';
    const targetAnswer = answerEl;
    helpBusy = true;
    targetAnswer.removeAttribute?.('data-tone');
    targetAnswer.textContent = '질문 주제를 기기 안에서 확인하고 있습니다.';
    syncHelpControls(st);
    let res;
    try {
      res = await api.run({ action: 'help', stamp: reqStamp, version: reqVersion, question });
    } catch {
      res = { ok: false, code: 'HELP_ERR' };
    }
    if (myEpoch !== epoch || myMount !== mountSeq || mySeq !== helpSeq) return;
    helpBusy = false;
    if (targetAnswer !== answerEl || targetAnswer.isConnected === false) return;
    const after = readState();
    if (
      !after.stamp ||
      after.stamp !== reqStamp ||
      String(after.version) !== String(reqVersion) ||
      (after.orderRef || '') !== reqOrderRef ||
      (after.phase === 'cancelled') !== reqCancelled
    ) {
      sync();
      return;
    }
    if (!res?.ok) {
      ctxFlag = 'err';
    } else {
      const nextIntent = typeof res.intent === 'string' && Object.prototype.hasOwnProperty.call(HELP_ANSWERS, res.intent) ? res.intent : 'unknown';
      ctxFlag = nextIntent === 'unknown' || nextIntent === 'error' ? 'unknown' : '';
    }
    syncHelpControls(after);
    if (!res?.ok) {
      const code = String(res?.code || '').toLowerCase();
      targetAnswer.setAttribute('data-tone', 'err');
      targetAnswer.textContent = /auth|login|session|stamp/.test(code)
        ? '로그인 연결을 다시 확인한 뒤 질문하기를 눌러 주세요.'
        : '도움말 안내를 불러오지 못했습니다. 잠시 후 다시 시도하거나 재조회로 화면 상태를 확인해 주세요.';
      return;
    }
    const intent = typeof res.intent === 'string' && Object.prototype.hasOwnProperty.call(HELP_ANSWERS, res.intent)
      ? res.intent
      : 'unknown';
    targetAnswer.setAttribute('data-tone', intent === 'private' ? 'err' : 'ok');
    targetAnswer.textContent = intent === 'purchase' && consultOnly(after) ? CONSULT_ANSWER : HELP_ANSWERS[intent];
  }

  function paintReportContent() {
    if (!reportContentEl || !reportBadgeEl) return;
    clearNode(reportContentEl);
    if (careBusy && !cachedCare) {
      reportBadgeEl.textContent = '조회 중';
      reportContentEl.appendChild(el(doc, 'p', 'sdz-note', '업종 맞춤 제안과 저장 활동 요약을 불러오고 있습니다.'));
      return;
    }
    if (careErr && !cachedCare) {
      reportBadgeEl.textContent = '조회 필요';
      const errP = el(doc, 'p', 'sdz-note sst-fb', careErr);
      errP.setAttribute('data-tone', 'err');
      reportContentEl.appendChild(errP);
      return;
    }
    if (!cachedCare) {
      reportBadgeEl.textContent = '대기 중';
      reportContentEl.appendChild(el(doc, 'p', 'sdz-note', '보고서 새로 보기를 눌러 업종 맞춤 제안과 활동 요약을 확인해 주세요.'));
      return;
    }
    const c = cachedCare;
    const g = buildSegmentGuide(c.segment, c.product, c.target);
    reportBadgeEl.textContent = careBusy ? '갱신 중' : g.label;

    if (careErr) {
      const warnP = el(doc, 'p', 'sdz-note sst-fb', careErr);
      warnP.setAttribute('data-tone', 'err');
      reportContentEl.appendChild(warnP);
    }

    const nextBox = el(doc, 'div', 'sst-box');
    nextBox.appendChild(el(doc, 'strong', '', '다시 시작 및 다음 행동 안내'));
    if (c.recovery && c.signal !== 'recovery') {
      nextBox.appendChild(el(doc, 'p', 'sdz-note', RECOVERY_GUIDE));
    }
    nextBox.appendChild(el(doc, 'p', 'sdz-note', SIGNAL_GUIDES[c.signal] || SIGNAL_GUIDES.new));
    c.alerts.forEach((msg) => {
      nextBox.appendChild(el(doc, 'p', 'sdz-note', msg));
    });
    reportContentEl.appendChild(nextBox);

    const sumBox = el(doc, 'div', 'sst-box');
    sumBox.appendChild(el(doc, 'strong', '', '기기 저장 활동 요약'));
    if (c.product || c.target) {
      const pText = c.product || '미지정 상품';
      const tText = c.target || '미지정 고객층';
      sumBox.appendChild(el(doc, 'p', 'sdz-note', `기준 상품은 ${pText}, 주요 고객층은 ${tText}입니다.`));
    }
    sumBox.appendChild(
      el(doc, 'p', 'sdz-note', `저장 업무 ${c.total}건, 최근 30일 수정 업무 ${c.recent}건, 진행 업무 ${c.active}건입니다.`),
    );
    sumBox.appendChild(
      el(doc, 'p', 'sdz-note', `체크한 서류 ${c.prepared}건, 미완료 서류 ${c.remaining}건입니다.`),
    );
    const dayInfo = c.lastDay ? `마지막 저장일 ${c.lastDay} (한국 표준시)` : '마지막 저장일 기록 없음';
    const gapInfo = c.gap !== null
      ? `저장 후 ${c.gap}일 경과 (저장 기록 기준 공백이며 방문이나 실제 이탈 여부가 아님)`
      : '저장 후 경과일 기록 없음';
    sumBox.appendChild(el(doc, 'p', 'sdz-note', `${dayInfo}, ${gapInfo}입니다.`));
    reportContentEl.appendChild(sumBox);

    const segBox = el(doc, 'div', 'sst-box');
    segBox.appendChild(el(doc, 'strong', '', '업종 맞춤 1주 실행 제안과 원가 점검'));
    segBox.appendChild(el(doc, 'p', 'sdz-note', `1주 실행 제안으로 ${g.week}`));
    segBox.appendChild(el(doc, 'p', 'sdz-note', `원가 점검에서는 ${g.cost}`));
    segBox.appendChild(el(doc, 'p', 'sdz-note', `고객 응대 초안 예시로 ${g.reply}`));
    segBox.appendChild(el(doc, 'p', 'sdz-note', `마케팅 소재 예시로 ${g.promo}`));
    reportContentEl.appendChild(segBox);
  }

  let busyCtx = null;

  async function fetchCare(manual) {
    let st;
    try {
      st = readState();
    } catch (err) {
      if (careBusy) {
        careSeq += 1;
        careBusy = false;
        busyCtx = null;
      }
      throw err;
    }
    if (careBusy) {
      const sameMount = Boolean(
        busyCtx &&
        busyCtx.epoch === epoch &&
        busyCtx.mount === mountSeq &&
        busyCtx.target &&
        busyCtx.target === reportContentEl &&
        busyCtx.target.isConnected !== false
      );
      const sameActiveOrder = Boolean(
        sameMount &&
        st &&
        st.canReport &&
        st.active &&
        st.phase !== 'cancelled' &&
        st.stamp &&
        st.stamp === busyCtx.stamp &&
        (st.orderRef || '') === busyCtx.orderRef
      );
      if (sameActiveOrder) return;
      careSeq += 1;
      careBusy = false;
      if (busyCtx && triedKey === busyCtx.key && cachedKey !== busyCtx.key) {
        triedKey = cachedKey;
      }
      busyCtx = null;
      if (reportRoot && reportContentEl && reportContentEl.isConnected !== false && st) {
        paintReportContent();
        syncReportControls(st);
      }
    }
    if (!st || !st.canReport || !st.active || !st.stamp || st.syncing || !reportRoot || !reportContentEl) return;
    const key = makeKey(st);
    if (!manual) {
      if (!reportRoot.open || triedKey === key) return;
    }
    triedKey = key;
    const myEpoch = epoch, myMount = mountSeq, mySeq = ++careSeq;
    const reqStamp = st.stamp, reqVersion = st.version, reqOrderRef = st.orderRef || '';
    const targetContent = reportContentEl;
    const canKeepTrying = () => {
      if (myEpoch !== epoch || myMount !== mountSeq || mySeq !== careSeq) return false;
      if (!reportRoot || targetContent !== reportContentEl || targetContent.isConnected === false) return false;
      if (!manual && !reportRoot.open) return false;
      const cur = readState();
      return Boolean(
        cur &&
        cur.canReport &&
        cur.active &&
        !cur.syncing &&
        cur.phase !== 'cancelled' &&
        cur.stamp === reqStamp &&
        String(cur.version) === String(reqVersion) &&
        (cur.orderRef || '') === reqOrderRef
      );
    };
    careBusy = true;
    busyCtx = { epoch: myEpoch, mount: myMount, target: targetContent, stamp: reqStamp, orderRef: reqOrderRef, key };
    careErr = '';
    let res;
    try {
      paintReportContent();
      syncReportControls(st);
      const retryDelays = [100, 180, 300];
      for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
        try {
          res = await api.run({ action: 'care', stamp: reqStamp, version: reqVersion, orderRef: reqOrderRef });
        } catch {
          res = { ok: false, code: 'CARE_ERR' };
        }
        const isBusyRes = !res?.ok && /^(?:care_)?busy$/i.test(String(res?.code || '').trim());
        if (!isBusyRes || attempt >= retryDelays.length) break;
        if (!canKeepTrying()) {
          res = null;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
        if (!canKeepTrying()) {
          res = null;
          break;
        }
      }
      if (mySeq !== careSeq) return;
      careBusy = false;
      busyCtx = null;
      if (myEpoch !== epoch || myMount !== mountSeq) {
        if (triedKey === key && cachedKey !== key) triedKey = cachedKey;
        if (reportRoot && reportContentEl && reportContentEl.isConnected !== false) sync();
        return;
      }
      if (!reportRoot || targetContent !== reportContentEl || targetContent.isConnected === false) {
        if (triedKey === key && cachedKey !== key) triedKey = cachedKey;
        return;
      }
      const after = readState();
      if (
        !after.canReport ||
        after.stamp !== reqStamp ||
        String(after.version) !== String(reqVersion) ||
        (after.orderRef || '') !== reqOrderRef ||
        after.phase === 'cancelled'
      ) {
        if (triedKey === key && cachedKey !== key) triedKey = cachedKey;
        sync();
        return;
      }
      if (!res) {
        if (triedKey === key && cachedKey !== key) triedKey = cachedKey;
        paintReportContent();
        syncReportControls(after);
        return;
      }
      syncReportControls(after);
      const parsed = res?.ok ? normalizeCare(res.care) : null;
      if (!parsed) {
        if (!after.active) {
          triedKey = cachedKey;
          paintReportContent();
          return;
        }
        const code = String(res?.code || '').toLowerCase();
        careErr = /auth|login|session|stamp/.test(code)
          ? '로그인 연결을 다시 확인한 뒤 보고서 새로 보기를 눌러 주세요.'
          : '활동 보고서를 불러오지 못했습니다. 잠시 후 보고서 새로 보기를 눌러 다시 확인해 주세요.';
        paintReportContent();
        return;
      }
      cachedKey = key;
      cachedCare = parsed;
      careErr = '';
      paintReportContent();
    } finally {
      if (mySeq === careSeq && careBusy) {
        careBusy = false;
        busyCtx = null;
        if (triedKey === key && cachedKey !== key) triedKey = cachedKey;
        try {
          if (reportRoot && reportContentEl && reportContentEl.isConnected !== false) {
            paintReportContent();
            syncReportControls(readState());
          }
        } catch {}
      }
    }
  }

  function buildHelpDetails(st) {
    const det = el(doc, 'details', 'sst-care');
    det.open = false;
    det.setAttribute('data-care-help', '');
    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', '기기 내 AI 도움말 고객센터'));
    sum.appendChild(el(doc, 'span', 'sst-badge', '외부 전송 없음'));
    det.appendChild(sum);

    const body = el(doc, 'div', 'sst-care-body');
    const guideBox = el(doc, 'div', 'sst-box');
    guideBox.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '궁금한 점을 문장으로 입력해 주세요. 이름이나 연락처 같은 개인정보, 주문번호, 암호나 비밀문구, 로그인 비밀번호는 절대 입력하지 마세요. 질문은 외부로 전송되지 않으며 AI 도움말은 안내만 제공할 뿐 결제 금액이나 저장된 자료를 바꾸지 않습니다.',
      ),
    );
    const faqRow = el(doc, 'div', 'sdz-actions');
    faqBtns = FAQS.map(([label, q], idx) => {
      const b = el(doc, 'button', 'sdz-btn', label);
      b.type = 'button';
      b.setAttribute('data-care-faq', String(idx));
      b.addEventListener('click', () => askHelp(q));
      faqRow.appendChild(b);
      return b;
    });
    ctxBtn = el(doc, 'button', 'sdz-btn', '현재 화면 진행 안내');
    ctxBtn.type = 'button';
    ctxBtn.setAttribute('data-care-why', '');
    ctxBtn.addEventListener('click', () => {
      const cur = readState();
      updateCareContext(cur);
      askHelp(pickWhyQuestion(cur));
    });
    faqRow.appendChild(ctxBtn);
    guideBox.appendChild(faqRow);

    const field = el(doc, 'label', 'sst-field');
    field.appendChild(el(doc, 'span', '', '질문 문장 입력 (최대 240자)'));
    questionInput = el(doc, 'textarea', 'sdz-input');
    questionInput.rows = 3;
    questionInput.maxLength = 240;
    questionInput.placeholder = '개인정보, 주문번호, 비밀문구나 암호를 빼고 궁금한 내용을 문장으로 적어 주세요.';
    questionInput.setAttribute('data-care-question', '');
    questionInput.setAttribute('aria-label', '질문 문장 입력');
    field.appendChild(questionInput);
    guideBox.appendChild(field);

    const act = el(doc, 'div', 'sst-act');
    const actRow = el(doc, 'div', 'sdz-actions');
    askBtn = el(doc, 'button', 'sdz-btn sdz-main', '질문하기');
    askBtn.type = 'button';
    askBtn.setAttribute('data-care-ask', '');
    askBtn.addEventListener('click', () => askHelp());
    actRow.appendChild(askBtn);
    act.appendChild(actRow);

    answerEl = el(doc, 'p', 'sdz-note sst-fb', '질문을 입력하거나 자주 묻는 질문을 선택하면 이곳에 안내가 표시됩니다.');
    answerEl.setAttribute('role', 'status');
    answerEl.setAttribute('aria-live', 'polite');
    answerEl.setAttribute('data-care-answer', '');
    act.appendChild(answerEl);
    guideBox.appendChild(act);
    ctxBox = el(doc, 'div', 'sst-box');
    ctxBox.setAttribute('data-care-context', 'loading');
    ctxBox.setAttribute('role', 'status');
    ctxBox.setAttribute('aria-live', 'polite');
    ctxBox.appendChild(el(doc, 'strong', '', '현재 상태 맞춤 다음 행동'));
    ctxTextEl = el(doc, 'p', 'sdz-note sst-fb', '');
    ctxBox.appendChild(ctxTextEl);
    guideBox.appendChild(ctxBox);

    body.appendChild(guideBox);
    det.appendChild(body);
    helpRoot = det;
    syncHelpControls(st);
    return det;
  }

  function buildTimeDiffBox() {
    const box = el(doc, 'div', 'sst-box');
    box.appendChild(el(doc, 'strong', '', '본인 소요 시간 차이 계산'));
    box.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '본인이 입력한 평소 소요 분과 이번 소요 분의 단순 차이만 이 기기에서 계산합니다. 1분부터 최대 43,200분(30일)까지 자연수로 입력할 수 있으며 금액이나 예상 매출로 환산하지 않고 입력값이 바뀌면 이전 결과를 지웁니다.',
      ),
    );
    const grid = el(doc, 'div', 'sst-grid');
    const usualField = el(doc, 'label', 'sst-field');
    usualField.appendChild(el(doc, 'span', '', '평소 소요 시간 (분, 최대 43,200분)'));
    const usualInp = el(doc, 'input', 'sdz-input');
    usualInp.type = 'text';
    usualInp.inputMode = 'numeric';
    usualInp.maxLength = 5;
    usualInp.placeholder = '1부터 43200까지 자연수 분 입력';
    usualInp.setAttribute('data-care-usual', '');
    usualField.appendChild(usualInp);

    const currField = el(doc, 'label', 'sst-field');
    currField.appendChild(el(doc, 'span', '', '이번 소요 시간 (분, 최대 43,200분)'));
    const currInp = el(doc, 'input', 'sdz-input');
    currInp.type = 'text';
    currInp.inputMode = 'numeric';
    currInp.maxLength = 5;
    currInp.placeholder = '1부터 43200까지 자연수 분 입력';
    currInp.setAttribute('data-care-current', '');
    currField.appendChild(currInp);

    grid.appendChild(usualField);
    grid.appendChild(currField);
    box.appendChild(grid);

    const diffOut = el(doc, 'p', 'sdz-note sst-fb', '');
    diffOut.hidden = true;
    diffOut.setAttribute('role', 'status');
    diffOut.setAttribute('aria-live', 'polite');
    diffOut.setAttribute('data-care-diff', '');
    box.appendChild(diffOut);

    const markInvalid = (inp, invalid) => {
      if (invalid) inp.setAttribute('aria-invalid', 'true');
      else inp.removeAttribute?.('aria-invalid');
    };

    resetTimeDiff = () => {
      usualInp.value = '';
      currInp.value = '';
      markInvalid(usualInp, false);
      markInvalid(currInp, false);
      diffOut.textContent = '';
      diffOut.hidden = true;
      diffOut.removeAttribute?.('data-tone');
    };

    const recalc = () => {
      diffOut.textContent = '';
      diffOut.hidden = true;
      diffOut.removeAttribute?.('data-tone');
      const uRaw = String(usualInp.value ?? '').trim();
      const cRaw = String(currInp.value ?? '').trim();
      const uMin = parseMinutes(uRaw);
      const cMin = parseMinutes(cRaw);
      markInvalid(usualInp, Boolean(uRaw && uMin === null));
      markInvalid(currInp, Boolean(cRaw && cMin === null));
      if (!uRaw || !cRaw) return;
      if (uMin === null || cMin === null) {
        diffOut.hidden = false;
        diffOut.setAttribute('data-tone', 'err');
        const onlyOverLimit = (uMin !== null || isPositiveDigits(uRaw)) && (cMin !== null || isPositiveDigits(cRaw));
        diffOut.textContent = onlyOverLimit
          ? '입력 가능한 상한인 43,200분(30일)을 넘었습니다. 1분부터 43,200분 사이의 자연수 분 단위로 입력해 주세요.'
          : '소수나 음수, 0 또는 43,200분을 넘는 비정상 입력은 계산에서 제외됩니다. 1분부터 43,200분 사이의 자연수 분 단위로만 입력해 주세요.';
        return;
      }
      const diff = uMin - cMin;
      diffOut.hidden = false;
      diffOut.setAttribute('data-tone', 'ok');
      if (diff > 0) {
        diffOut.textContent = `소요 시간 차이 ${diff}분 (평소보다 ${diff}분 줄었습니다)`;
      } else if (diff < 0) {
        diffOut.textContent = `소요 시간 차이 ${diff}분 (평소보다 ${Math.abs(diff)}분 더 걸렸습니다)`;
      } else {
        diffOut.textContent = '소요 시간 차이 0분 (평소와 이번 소요 시간이 같습니다)';
      }
    };

    ['input', 'change'].forEach((ev) => {
      usualInp.addEventListener(ev, recalc);
      currInp.addEventListener(ev, recalc);
    });

    return box;
  }

  function buildReportDetails(st) {
    const key = makeKey(st);
    if (cachedKey && cachedKey !== key) {
      cachedKey = '';
      cachedCare = null;
      careErr = '';
    }
    const det = el(doc, 'details', 'sst-care');
    det.open = true;
    det.setAttribute('data-care-report', '');
    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', '업종 맞춤 제안 및 활동 보고서'));
    reportBadgeEl = el(doc, 'span', 'sst-badge', '대기 중');
    sum.appendChild(reportBadgeEl);
    det.appendChild(sum);

    const body = el(doc, 'div', 'sst-care-body');
    const act = el(doc, 'div', 'sst-act');
    const actRow = el(doc, 'div', 'sdz-actions');
    refreshBtn = el(doc, 'button', 'sdz-btn', '보고서 새로 보기');
    refreshBtn.type = 'button';
    refreshBtn.setAttribute('data-care-refresh', '');
    refreshBtn.addEventListener('click', () => fetchCare(true));
    actRow.appendChild(refreshBtn);
    act.appendChild(actRow);
    body.appendChild(act);

    reportContentEl = el(doc, 'div', 'sst-act');
    body.appendChild(reportContentEl);
    body.appendChild(buildTimeDiffBox());
    det.appendChild(body);

    det.addEventListener?.('toggle', () => {
      if (det === reportRoot && det.open) fetchCare(false);
    });

    reportRoot = det;
    paintReportContent();
    syncReportControls(st);
    return det;
  }

  function mount(container) {
    const st = readState();
    if (!container || !st.stamp) {
      reset();
      return;
    }
    ensureStyle();
    if (!isSameContext(st)) {
      epoch += 1;
      dropMount();
      clearReportState();
      hasContext = true;
      curStamp = st.stamp;
      curVersion = String(st.version);
      curOrderRef = st.orderRef || '';
      curCancelled = st.phase === 'cancelled';
    }
    if (!helpRoot) {
      buildHelpDetails(st);
    } else {
      syncHelpControls(st);
    }
    detachNode(helpRoot);
    container.appendChild(helpRoot);

    if (st.canReport) {
      if (!reportRoot) {
        buildReportDetails(st);
      } else {
        reportRoot.hidden = false;
        const key = makeKey(st);
        if (cachedKey && cachedKey !== key) {
          cachedKey = '';
          cachedCare = null;
          careErr = '';
          paintReportContent();
        } else if (!careBusy) {
          paintReportContent();
        }
        syncReportControls(st);
      }
      detachNode(reportRoot);
      container.appendChild(reportRoot);
      if (reportRoot?.open && st.active && !st.syncing && !careBusy && triedKey !== makeKey(st)) {
        fetchCare(false);
      }
    } else {
      destroyReportMount();
    }
  }

  function sync() {
    const st = readState();
    if (!st.stamp) {
      if (hasContext || curStamp || helpRoot || reportRoot) reset();
      return;
    }
    if (curStamp && st.stamp !== curStamp) {
      reset();
      return;
    }
    if (hasContext && !isSameContext(st)) {
      epoch += 1;
      curVersion = String(st.version);
      curOrderRef = st.orderRef || '';
      curCancelled = st.phase === 'cancelled';
      resetHelpState();
      clearReportState();
      if (resetTimeDiff) resetTimeDiff();
      if (reportRoot) reportRoot.open = true;
      paintReportContent();
    }
    syncHelpControls(st);
    if (!st.canReport) {
      if (reportRoot || cachedCare || careBusy || triedKey) {
        clearReportState();
        if (resetTimeDiff) resetTimeDiff();
        if (reportRoot) {
          paintReportContent();
          reportRoot.hidden = true;
        }
      }
      return;
    }
    if (reportRoot) {
      reportRoot.hidden = false;
      const key = makeKey(st);
      if (cachedKey && cachedKey !== key) {
        cachedKey = '';
        cachedCare = null;
        careErr = '';
        paintReportContent();
      }
      syncReportControls(st);
      if (reportRoot.open && st.active && !st.syncing && triedKey !== key && !careBusy) {
        fetchCare(false);
      }
    }
  }

  function invalidateReport() {
    clearReportState();
    if (reportContentEl && reportBadgeEl) paintReportContent();
    syncReportControls();
  }

  function reset() {
    epoch += 1;
    hasContext = false;
    curStamp = '';
    curVersion = '';
    curOrderRef = '';
    curCancelled = false;
    dropMount();
    clearReportState();
  }

  return { mount, sync, invalidateReport, reset, dispose: reset };
}
