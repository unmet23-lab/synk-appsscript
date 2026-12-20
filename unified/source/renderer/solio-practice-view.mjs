import { mountExamples, mountJourney } from './solio-journey-view.mjs';

const PRACTICE_CSS = `#solio-starter [data-desk],#portal-entry .room-design #solio-starter [data-desk]{min-width:0;max-width:100%;word-break:keep-all;overflow-wrap:anywhere}
#solio-starter details.sst-desk-fold,#portal-entry .room-design #solio-starter details.sst-desk-fold{padding:0;background:var(--st-sub);border:1px solid var(--st-bd)}
#solio-starter details.sst-desk-fold>summary,#portal-entry .room-design #solio-starter details.sst-desk-fold>summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;margin:0;padding:8px 10px;cursor:pointer;user-select:none;font-weight:600;list-style:none;background:var(--st-sub);color:var(--st-fg)}
#solio-starter details.sst-desk-fold>summary::-webkit-details-marker,#portal-entry .room-design #solio-starter details.sst-desk-fold>summary::-webkit-details-marker{display:none}
#solio-starter details.sst-desk-fold>summary::marker,#portal-entry .room-design #solio-starter details.sst-desk-fold>summary::marker{content:""}
#solio-starter details.sst-desk-fold[open]>summary,#portal-entry .room-design #solio-starter details.sst-desk-fold[open]>summary{border-bottom:1px solid var(--st-bd)}
#solio-starter details.sst-desk-fold:not([open])>:not(summary),#portal-entry .room-design #solio-starter details.sst-desk-fold:not([open])>:not(summary){display:none!important}
#solio-starter .sst-fold-body,#portal-entry .room-design #solio-starter .sst-fold-body{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;padding:10px}
#solio-starter .sst-task-list,#portal-entry .room-design #solio-starter .sst-task-list{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0}
#solio-starter .sst-task-card,#portal-entry .room-design #solio-starter .sst-task-card{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;padding:8px;border:1px solid var(--st-bd);background:var(--st-bg)}
#solio-starter .sst-meta-row,#portal-entry .room-design #solio-starter .sst-meta-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;width:100%;min-width:0;font-size:12px;color:var(--st-mu)}
#solio-starter .sst-pill,#portal-entry .room-design #solio-starter .sst-pill{display:inline-flex;align-items:center;max-width:100%;padding:1px 6px;border:1px solid var(--st-bd);background:var(--st-sub);color:var(--st-fg);font-size:12px;line-height:1.4}
#solio-starter .sst-pill[data-stage="overdue"],#portal-entry .room-design #solio-starter .sst-pill[data-stage="overdue"]{border-color:var(--st-er);color:var(--st-er);font-weight:600}
#solio-starter .sst-pill[data-stage="today"],#portal-entry .room-design #solio-starter .sst-pill[data-stage="today"]{border-color:var(--st-ac);color:var(--st-fg);font-weight:600}
#solio-starter details.sst-desk-fold>summary:focus-visible,#portal-entry .room-design #solio-starter details.sst-desk-fold>summary:focus-visible{outline:2px solid var(--st-ac);outline-offset:-2px}`;

export const NEON_COPY = {
  importSetup: {
    guide: '홈페이지 소개글이나 선택한 텍스트 파일은 이 기기에서만 분석하며 본문 속 링크나 명령은 실행하지 않습니다.',
    confirmNotice: '채워진 품목 이름과 단가를 직접 확인하신 뒤 저장해 주세요.',
    buttons: {
      loadFile: '텍스트 파일 불러오기',
      analyze: '품목과 단가 분석하기',
      save: '확인 후 설정 저장',
    },
  },
  unitPreview: {
    guide: '입력을 고치면 이전 미리보기는 숨겨집니다.',
    unclassifiedNotice: '업종이 정해지지 않았다면 미분류 질문으로 핵심 조건만 먼저 확인합니다.',
    buttons: {
      changeUnit: '기본 단위 바꾸기',
      preview: '견적 미리보기',
    },
  },
  inquiryDraft: {
    guide: '작성된 견적과 답장은 참고용 초안이며 발송이나 매출 확정으로 처리되지 않습니다.',
    unconfirmedNotice: '확정되지 않은 수량, 일정, 수정 조건은 약속하지 않고 확인 질문으로만 남깁니다.',
    priceGuardNotice: '문의 속 금액이 등록 단가와 다르면 자동으로 덮어쓰지 않고 다시 확인합니다.',
    buttons: {
      generate: '초안 만들기',
      copyAfterReview: '내용 확인 후 복사',
    },
  },
  businessMemory: {
    guide: '동의하신 경우에만 이 기기의 현재 사업과 주문 범위 안에서 가격, 단위, 어조, 진행 조건을 기억합니다.',
    conflictNotice: '사업 정보가 바뀌었으므로 이전 기준 가격을 자동으로 덮어쓰지 않습니다. 새 기준을 확인해 주세요.',
    buttons: {
      remember: '이 사업 기준 기억하기',
      forget: '기억 해제하기',
    },
  },
  taskBoard: {
    guide: '등록한 미처리 문의와 기한 임박 일정만 이 기기에서 확인하며 문의 원문은 저장하지 않습니다.',
    completeNotice: '완료 처리는 본인 확인으로만 종료되며 고객이나 외부 서버로 전송되지 않습니다.',
    buttons: {
      addTask: '할 일 등록',
      markDone: '확인 후 완료',
      deleteTask: '기록 삭제',
      resetAll: '기기 기록 초기화',
    },
  },
  monthlyReport: {
    guide: '직접 완료 표시한 작업과 입력하신 소요 시간 차이만 집계하며 실제 매출이나 거래 성과와는 별개입니다.',
    sampleNotice: '집계 기간과 표본 수를 함께 표시하며 시간이 늘어난 음수 결과도 숨기지 않습니다.',
    buttons: {
      viewReport: '월간 기록 보기',
      recordTime: '소요 시간 기록',
    },
  },
  selfCheck: {
    guide: '필수 항목 누락, 기한 초과, 가격 충돌과 읽기 오류를 점검하며 일시적 조회 오류만 한 차례 다시 시도합니다.',
    monitorNotice: '상태 점검은 읽기 전용으로 동작하며 실패나 미확인 상태를 정상으로 바꾸지 않습니다.',
    buttons: {
      runCheck: '셀프 점검 실행',
      recheck: '상태 다시 조회',
    },
  },
  paymentGuard: {
    guide: '사업자 등록과 가맹 절차 전에는 실제 결제와 환불 실행이 닫혀 있으며 안내된 금액은 예상 참고치입니다.',
    buttons: {
      checkStatus: '이용 가능 범위 확인',
    },
  },
};

export const INDUSTRY_SPECS = [
  { industry: '제과점', product: '기념일 케이크', unit: '개', price: 42000, keywords: '케이크|베이커리|제과|디저트', check: '수령 희망일과 문구, 알레르기 여부 확인' },
  { industry: '영어 학원', product: '영어 회화 수업', unit: '회', price: 50000, keywords: '영어|어학원|학원', check: '수업 횟수와 회당 시간, 수강 일정 확인' },
  { industry: '광고 영상', product: '브랜드 영상 제작', unit: '편', price: 350000, keywords: '영상|숏폼|촬영편집', check: '영상 길이와 촬영 포함 범위, 수정 횟수 확인' },
  { industry: '소매점', product: '에코백', unit: '개', price: 18000, keywords: '소매|잡화|문구점', check: '주문 수량과 포장 방식, 수령 일정 확인' },
  { industry: '컨설팅', product: '창업 상담', unit: '시간', price: 120000, keywords: '컨설팅|경영 자문|사업 자문', check: '자문 시간과 진행 방식, 사전 자료 범위 확인' },
  { industry: '출판업', product: '그림책', unit: '권', price: 22000, keywords: '출판|서점|독립 서적', check: '주문 권수와 판형, 납품 희망일 확인' },
  { industry: '사진관', product: '제품 사진', unit: '장', price: 25000, keywords: '사진|스튜디오', check: '보정 포함 장수와 촬영 컷 범위, 원본 제공 여부 확인' },
  { industry: '번역', product: '기술 문서 번역', unit: '쪽', price: 31000, keywords: '번역', check: '언어 방향과 기준 쪽수, 감수 횟수 확인' },
  { industry: '웹 제작', product: '홍보 사이트 제작', unit: '건', price: 600000, keywords: '홈페이지|웹사이트|웹 제작|웹 개발', check: '화면 구성 범위와 수정 횟수, 도메인 준비 여부 확인' },
  { industry: '로고 디자인', product: '상표 시안', unit: '종', price: 150000, keywords: '로고|브랜딩|그래픽', check: '초기 시안 종수와 수정 횟수, 원본 파일 범위 확인' },
  { industry: '꽃집', product: '계절 꽃다발', unit: '다발', price: 45000, keywords: '꽃집|플로리스트|꽃다발', check: '수령 시각과 선호 색상, 포장 구성 확인' },
  { industry: '카페', product: '콜드브루', unit: '잔', price: 5500, keywords: '커피|카페', check: '단체 주문 잔수와 용기 형태, 픽업 시각 확인' },
  { industry: '도시락', product: '회의 도시락', unit: '인분', price: 12500, keywords: '도시락|케이터링', check: '인분 수와 메뉴 구성, 도착 희망 시각 확인' },
  { industry: '공방', product: '도자기 체험', unit: '명', price: 37000, keywords: '공방|체험 수업', check: '참여 인원과 체험 시간, 완성품 수령 방법 확인' },
  { industry: '공간 대여', product: '세미나실 대관', unit: '시간', price: 45000, keywords: '공간 대여|대관|회의실', check: '이용 시간과 참석 인원, 장비 사용 범위 확인' },
  { industry: '숙박', product: '독채 숙소', unit: '박', price: 165000, keywords: '숙박|숙소|펜션|게스트하우스', check: '숙박 박수와 입실 인원, 입퇴실 시각 확인' },
  { industry: '청소', product: '입주 청소', unit: '평', price: 15000, keywords: '청소', check: '작업 평수와 오염 상태, 희망 작업일 확인' },
  { industry: '세탁', product: '겨울 코트', unit: '벌', price: 19000, keywords: '세탁', check: '의류 벌수와 소재 상태, 완성 희망일 확인' },
  { industry: '미용실', product: '헤어 스타일링', unit: '명', price: 65000, keywords: '미용실|헤어', check: '시술 인원과 모발 길이, 예약 희망 시각 확인' },
  { industry: '반려동물 돌봄', product: '방문 돌봄', unit: '회', price: 32000, keywords: '반려동물|펫시터', check: '방문 횟수와 반려동물 특성, 돌봄 일정 확인' },
  { industry: '운동 지도', product: '개인 운동 수업', unit: '회', price: 73000, keywords: '필라테스|트레이닝|요가|운동 지도', check: '수업 횟수와 목표, 가능 요일과 시간 확인' },
  { industry: '인쇄', product: '홍보 전단', unit: '장', price: 250, keywords: '인쇄|전단', check: '인쇄 매수와 용지 규격, 인쇄 데이터 유무 확인' },
  { industry: '온라인 쇼핑몰', product: '선물 상자', unit: '세트', price: 28000, keywords: '쇼핑몰|스마트스토어', check: '주문 세트 수와 구성품, 출고 희망일 확인' },
  { industry: '행사 기획', product: '기업 행사 진행', unit: '건', price: 700000, keywords: '행사 기획|이벤트 대행', check: '행사 일시와 참석 규모, 현장 운영 범위 확인' },
  { industry: '음악 제작', product: '배경 음악', unit: '곡', price: 240000, keywords: '음악 제작|작곡|음원', check: '제작 곡수와 재생 길이, 사용 범위와 수정 횟수 확인' },
  { industry: '원고 작성', product: '블로그 원고', unit: '편', price: 95000, keywords: '원고 작성|작가|카피라이팅', check: '원고 편수와 분량, 참고 자료와 수정 횟수 확인' },
  { industry: '장비 대여', product: '카메라 대여', unit: '일', price: 64000, keywords: '장비 대여|렌탈', check: '대여 일수와 구성 장비, 반납 시각 확인' },
  { industry: '가구 제작', product: '원목 책상', unit: '점', price: 310000, keywords: '가구|목공', check: '제작 점수와 가로세로 규격, 마감재와 납기 확인' },
  { industry: '컴퓨터 수리', product: '노트북 점검', unit: '대', price: 30000, keywords: '컴퓨터 수리|피시 수리|PC 수리', check: '점검 대수와 증상, 부품 교체 별도 여부 확인' },
  { industry: '통역', product: '행사 통역', unit: '시간', price: 135000, keywords: '통역', check: '통역 시간과 언어, 동시 또는 순차 방식 확인' },
];

export const UNCLASSIFIED_SPEC = {
  industry: '',
  product: '맞춤 품목',
  unit: '',
  price: null,
  check: '품목 범위와 기준 단위, 희망 수량과 일정, 수정 조건 확인',
};

const MISSING = '[확인 필요]';
const SINGLE_INVIS_RE = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/;
const MULTI_INVIS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const SINGLE_INVIS_G = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/g;

const PROFILE_LABELS = {
  brand: '상호 또는 브랜드명',
  industry: '업종',
  product: '대표 상품 또는 서비스',
  price: '대표 가격(원)',
  target: '주요 고객층',
};
const PROFILE_KEYS = ['brand', 'industry', 'product', 'price', 'target'];

const TONE_OPTIONS = [
  ['polite', '정중한 말투'],
  ['plain', '담백한 말투'],
  ['warm', '따뜻한 말투'],
];
const TONE_SET = new Set(['plain', 'polite', 'warm']);

const TASK_KINDS = [
  ['inquiry', '미처리 문의'],
  ['quote', '보낸 견적 후속'],
  ['delivery', '납기 일정'],
];
const TASK_KIND_LABELS = {
  inquiry: '미처리 문의',
  quote: '보낸 견적 후속',
  delivery: '납기 일정',
};
const TASK_STAGE_LABELS = {
  overdue: '기한 지남',
  today: '오늘 기한',
  soon: '기한 임박',
  later: '예정 일정',
};
const TASK_STAGE_ORDER = {
  overdue: 0,
  today: 1,
  soon: 2,
  later: 3,
};

let deskUid = 0;
function nextDeskId(prefix) {
  deskUid += 1;
  return `sst-desk-${prefix}-${deskUid}`;
}

export function matchIndustrySpec(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const exact = INDUSTRY_SPECS.find((item) => item.industry === s);
  return exact || null;
}

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function detachNode(node) {
  if (node && node.parentNode && node.parentNode.removeChild) {
    node.parentNode.removeChild(node);
  }
}

function ensurePracticeStyle(doc) {
  if (!doc || doc.getElementById?.('solio-practice-style')) return;
  const target = doc.head || doc.documentElement;
  if (!target?.appendChild) return;
  const st = el(doc, 'style');
  st.id = 'solio-practice-style';
  st.textContent = PRACTICE_CSS;
  target.appendChild(st);
}

function hasBrokenSurrogates(s) {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function stripBrokenSurrogates(s) {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += s[i] + s[i + 1];
        i += 1;
      }
    } else if (!(c >= 0xdc00 && c <= 0xdfff)) {
      out += s[i];
    }
  }
  return out;
}

function hasSingleBadChars(s) {
  return SINGLE_INVIS_RE.test(s) || hasBrokenSurrogates(s);
}

function hasMultiBadChars(s) {
  return MULTI_INVIS_RE.test(s) || hasBrokenSurrogates(s);
}

function cleanServerLine(raw, maxLen = 64) {
  if (typeof raw !== 'string') return '';
  const s = stripBrokenSurrogates(raw.replace(SINGLE_INVIS_G, ' ')).trim();
  if (s.length <= maxLen) return s;
  const end = s.charCodeAt(maxLen - 1) >= 0xd800 && s.charCodeAt(maxLen - 1) <= 0xdbff ? maxLen - 1 : maxLen;
  return s.slice(0, end).trim();
}

function pickSafeText64(raw) {
  if (typeof raw !== 'string' || hasSingleBadChars(raw)) return '';
  const t = raw.trim();
  return t.length >= 1 && t.length <= 64 ? t : '';
}

function checkNameInput(raw, allowEmpty, label = '상품 이름') {
  const s = String(raw ?? '');
  if (hasSingleBadChars(s)) {
    return {
      ok: false,
      val: '',
      msg: `${label} 항목에는 줄바꿈이나 보이지 않는 제어 문자를 사용할 수 없습니다. 일반 문자로 64자 이내로 입력해 주세요.`,
    };
  }
  const t = s.trim();
  if (!t) {
    return allowEmpty
      ? { ok: true, val: '', msg: '' }
      : { ok: false, val: '', msg: `${label} 항목을 1자부터 64자까지 입력해 주세요.` };
  }
  if (s.length > 64 || t.length > 64) {
    return { ok: false, val: '', msg: `${label} 항목은 64자 이내로 입력해 주세요.` };
  }
  return { ok: true, val: t, msg: '' };
}

function checkUnitInput(raw, allowEmpty) {
  const s = String(raw ?? '');
  if (hasSingleBadChars(s)) {
    return { ok: false, val: '', msg: '단위는 한글 또는 영문 1자부터 8자까지로 입력해 주세요.' };
  }
  const t = s.trim();
  if (!t) {
    return allowEmpty
      ? { ok: true, val: '', msg: '' }
      : { ok: false, val: '', msg: '기억할 단위를 한글 또는 영문 1자부터 8자까지로 입력해 주세요.' };
  }
  if (!/^[A-Za-z가-힣]{1,8}$/.test(t)) {
    return { ok: false, val: '', msg: '단위는 숫자나 기호 없이 한글 또는 영문 1자부터 8자까지로 입력해 주세요.' };
  }
  return { ok: true, val: t, msg: '' };
}

function checkTermsInput(raw) {
  const s = String(raw ?? '').replace(/\p{Cf}/gu, '').replace(/[\r\n\t]+/g, ' ');
  if (hasMultiBadChars(s)) {
    return { ok: false, val: '', msg: '진행 조건에 사용할 수 없는 제어 문자가 포함되어 있습니다.' };
  }
  const t = s.trim();
  if (t.length > 240 || s.length > 240) {
    return { ok: false, val: '', msg: '진행 조건은 240자 이내로 입력해 주세요.' };
  }
  return { ok: true, val: t, msg: '' };
}

function checkInquiryInput(raw) {
  const s = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (hasMultiBadChars(s)) {
    return { ok: false, val: '', msg: '문의 원문에 사용할 수 없는 제어 문자가 포함되어 있습니다.' };
  }
  const t = s.trim();
  if (t.length > 1200 || s.length > 1200) {
    return { ok: false, val: '', msg: '받은 문의 원문은 1200자 이내로 입력해 주세요.' };
  }
  return { ok: true, val: t, msg: '' };
}

function parseStrictInt(raw, max) {
  const s = String(raw ?? '').trim();
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : null;
}

function parseOptionalInt(raw, max, label, maxText) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: true, val: null, msg: '' };
  if (!/^[1-9]\d{0,9}$/.test(s)) {
    return { ok: false, val: null, msg: `${label} 항목은 비워 두거나 1부터 ${maxText}까지의 정수로 입력해 주세요.` };
  }
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < 1 || n > max) {
    return { ok: false, val: null, msg: `${label} 항목은 1부터 ${maxText}까지의 정수로 입력해 주세요.` };
  }
  return { ok: true, val: n, msg: '' };
}

function parseSingleWonPrice(raw) {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 1 && raw <= 1000000000 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  if (raw.length > 64 || hasSingleBadChars(raw)) return null;
  const s = raw.trim();
  if (!s) return null;
  const m = /^([1-9]\d{0,9}|[1-9]\d{0,2}(?:,\d{3})+)\s*원?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isSafeInteger(n) && n >= 1 && n <= 1000000000 ? n : null;
}

function parseMinutePair(rawBefore, rawAfter) {
  const bStr = String(rawBefore ?? '').trim();
  const aStr = String(rawAfter ?? '').trim();
  if (!bStr && !aStr) return { ok: true, before: null, after: null, msg: '' };
  if (!bStr || !aStr) {
    return {
      ok: false,
      before: null,
      after: null,
      msg: '소요 시간을 기록하려면 이전 시간과 이번 시간을 모두 입력하거나 두 칸을 모두 비워 주세요.',
    };
  }
  const bOk = /^(?:0|[1-9]\d{0,3})$/.test(bStr);
  const aOk = /^(?:0|[1-9]\d{0,3})$/.test(aStr);
  const bNum = bOk ? Number(bStr) : NaN;
  const aNum = aOk ? Number(aStr) : NaN;
  if (!Number.isInteger(bNum) || bNum < 0 || bNum > 1440 || !Number.isInteger(aNum) || aNum < 0 || aNum > 1440) {
    return {
      ok: false,
      before: null,
      after: null,
      msg: '소요 시간은 0분부터 1440분까지의 정수로 입력해 주세요.',
    };
  }
  return { ok: true, before: bNum, after: aNum, msg: '' };
}

function fmtWon(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function setInvalid(inp, bad) {
  if (!inp) return;
  if (bad) inp.setAttribute?.('aria-invalid', 'true');
  else if (inp.removeAttribute) inp.removeAttribute('aria-invalid');
  else inp.setAttribute?.('aria-invalid', 'false');
}

function getTodayKst() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
}

function isValidIsoDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const parts = str.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function addOneYearIso(iso) {
  if (!isValidIsoDate(iso)) return '';
  const parts = iso.split('-');
  const y = Number(parts[0]) + 1;
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const pad = (n) => String(n).padStart(2, '0');
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) {
    const last = new Date(Date.UTC(y, m, 0));
    return `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}`;
  }
  return `${y}-${pad(m)}-${pad(d)}`;
}

function humanizeProfileToken(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = stripBrokenSurrogates(raw).trim();
  if (!trimmed) return '';
  const direct = PROFILE_LABELS[trimmed.toLowerCase()];
  if (direct) return direct;
  return trimmed
    .replace(/\b(brand|industry|product|price|target)\b/gi, (m) => PROFILE_LABELS[m.toLowerCase()] || m)
    .replace(/[:;·•ㆍ—–_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function utf8ByteLength(str) {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(str).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

async function readUtf8TextFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, text: '', msg: '선택된 파일을 확인할 수 없습니다. 파일을 다시 골라 주세요.' };
  }
  const name = typeof file.name === 'string' ? file.name.trim() : '';
  if (!/\.(txt|csv|md)$/i.test(name)) {
    return { ok: false, text: '', msg: '텍스트 파일은 txt, csv, md 형식만 불러올 수 있습니다.' };
  }
  if (typeof file.size === 'number') {
    if (file.size <= 0) {
      return { ok: false, text: '', msg: '선택한 파일이 비어 있습니다. 내용이 담긴 파일을 골라 주세요.' };
    }
    if (file.size > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
  }

  let bytes = null;
  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      bytes = new Uint8Array(buf);
    } catch {
      return { ok: false, text: '', msg: '파일을 읽는 중 오류가 발생했습니다. 파일 상태를 확인하거나 내용을 직접 붙여넣어 주세요.' };
    }
  } else if (typeof globalThis.FileReader === 'function') {
    try {
      const buf = await new Promise((resolve, reject) => {
        const reader = new globalThis.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('READ_ERR'));
        reader.readAsArrayBuffer(file);
      });
      bytes = new Uint8Array(buf);
    } catch {
      bytes = null;
    }
  }

  let decoded = '';
  if (bytes) {
    if (bytes.byteLength <= 0) {
      return { ok: false, text: '', msg: '선택한 파일이 비어 있습니다. 내용이 담긴 파일을 골라 주세요.' };
    }
    if (bytes.byteLength > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
    for (let i = 0; i < bytes.byteLength; i += 1) {
      if (bytes[i] === 0) {
        return { ok: false, text: '', msg: 'UTF 8 텍스트 파일이 아니거나 이진 데이터가 포함되어 읽을 수 없습니다.' };
      }
    }
    if (typeof TextDecoder === 'function') {
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        return { ok: false, text: '', msg: 'UTF 8 인코딩 파일만 읽을 수 있습니다. 파일을 UTF 8로 저장하거나 본문을 직접 복사해 붙여넣어 주세요.' };
      }
    } else {
      return { ok: false, text: '', msg: '이 환경에서 파일 인코딩 확인 도구를 열 수 없습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
    }
  } else if (typeof file.text === 'function') {
    try {
      decoded = await file.text();
    } catch {
      return { ok: false, text: '', msg: '파일을 읽는 중 오류가 발생했습니다. 내용을 직접 복사해 붙여넣어 주세요.' };
    }
    if (typeof decoded !== 'string' || decoded.includes('\ufffd') || decoded.includes('\u0000') || hasBrokenSurrogates(decoded)) {
      return { ok: false, text: '', msg: 'UTF 8 인코딩 파일만 읽을 수 있습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
    }
    if (utf8ByteLength(decoded) > 32000) {
      return { ok: false, text: '', msg: '파일 크기는 32000바이트 이하만 읽을 수 있습니다. 필요한 소개 부분만 복사해 붙여넣어 주세요.' };
    }
  } else {
    return { ok: false, text: '', msg: '선택한 파일을 읽을 수 없습니다. 본문을 직접 복사해 붙여넣어 주세요.' };
  }

  const normalized = decoded.replace(/^\ufeff/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (hasMultiBadChars(normalized)) {
    return { ok: false, text: '', msg: '파일 안에 허용되지 않는 제어 문자가 있어 읽기를 중단했습니다.' };
  }
  if (!normalized.trim()) {
    return { ok: false, text: '', msg: '파일 안에 분석할 글자가 없습니다. 내용을 확인한 뒤 다시 시도해 주세요.' };
  }
  if (normalized.length > 8000) {
    return { ok: false, text: '', msg: '분석할 텍스트는 8000자 이하만 불러올 수 있습니다. 핵심 소개와 단가표만 남겨 주세요.' };
  }
  return { ok: true, text: normalized, msg: '' };
}

function getApiRunner(api) {
  if (typeof api?.run === 'function') return (req) => api.run(req);
  if (typeof api?.solioStarter?.run === 'function') return (req) => api.solioStarter.run(req);
  return null;
}

async function callDesk(api, { stamp, version, cmd }) {
  const runner = getApiRunner(api);
  if (!runner) return { ok: false, code: 'UNAVAILABLE', transient: false };
  if (!stamp) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
  let payload = '';
  try {
    payload = JSON.stringify(cmd);
  } catch {
    return { ok: false, code: 'VALUE', transient: false };
  }
  if (!payload || payload.length > 24000) {
    return { ok: false, code: 'PAYLOAD_LIMIT', transient: false };
  }
  let res;
  try {
    res = await runner({ action: 'desk', stamp, version, payload });
  } catch {
    return { ok: false, code: 'UNAVAILABLE', transient: true };
  }
  if (!res || typeof res !== 'object') {
    return { ok: false, code: 'UNAVAILABLE', transient: true };
  }
  if (res.ok === true && res.desk && typeof res.desk === 'object' && !Array.isArray(res.desk)) {
    return { ok: true, desk: res.desk };
  }
  const code = typeof res.code === 'string' && res.code ? res.code.toUpperCase() : 'UNAVAILABLE';
  const transient = code === 'BUSY' || code === 'UNAVAILABLE' || code === 'TIMEOUT' || code === 'NET_ERR';
  return { ok: false, code, transient };
}

function mapDeskError(code, context = '') {
  const c = String(code || '').toUpperCase();
  if (c === 'PAYLOAD_LIMIT') return '입력한 내용이 허용 길이 24000자를 넘었습니다. 문구를 줄인 뒤 다시 시도해 주세요.';
  if (c === 'VALUE') return '입력 항목의 형식이나 허용 범위를 다시 확인해 주세요.';
  if (c === 'SECRET_DETECTED') {
    return '비밀번호나 인증 정보, 민감한 개인 식별 정보로 보이는 문구가 감지되어 분석을 멈췄습니다. 민감한 내용을 지운 뒤 다시 시도해 주세요.';
  }
  if (c === 'ACCOUNT_CHANGED') return '로그인 계정 상태가 바뀌어 이전 요청을 중단했습니다. 화면을 새로 확인한 뒤 이용해 주세요.';
  if (c === 'VERSION_CONFLICT') return '사업 정보가 변경되었습니다. 재조회를 눌러 최신 사업 정보를 먼저 반영해 주세요.';
  if (c === 'NOT_READY') return '초기 설정이 완료된 유효한 결제 주문 상태에서 이용할 수 있습니다.';
  if (c === 'STALE') return '저장 순서가 바뀌어 최신 기록을 다시 불러옵니다. 목록을 확인한 뒤 다시 진행해 주세요.';
  if (c === 'CORRUPT') return '이 기기의 보조 기록 파일이 손상되어 덮어쓰기를 막았습니다. 기기 기록 초기화 또는 상태 확인 후 이용해 주세요.';
  if (c === 'BUSY') return '다른 요청을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.';
  if (c === 'FULL') return '등록 가능한 할 일 300건 한도에 도달했습니다. 완료했거나 불필요한 항목을 정리한 뒤 다시 등록해 주세요.';
  if (context === 'quote') {
    return '현재 맞춤 견적 분석 응답을 받지 못해 임의 금액이나 고정 단위로 계산하지 않았습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (context === 'parse') {
    return '현재 텍스트 분석 기능을 불러오지 못했습니다. 아래 5개 입력칸에 직접 입력하거나 잠시 후 다시 시도해 주세요.';
  }
  return '기기 기록 상태를 확인하지 못했습니다. 상태 다시 조회를 눌러 확인해 주세요.';
}

function makeTextInput(doc, { label, help, maxLen, numeric, dataAttr, deskId, initVal = '', inputType = 'text' }) {
  const id = nextDeskId('inp');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const inp = el(doc, 'input', 'sdz-input');
  inp.type = inputType;
  inp.setAttribute?.('type', inputType);
  inp.id = id;
  inp.setAttribute('id', id);
  inp.setAttribute('aria-label', label);
  if (maxLen > 0) {
    inp.maxLength = maxLen;
    inp.setAttribute('maxlength', String(maxLen));
  }
  if (numeric) {
    inp.inputMode = 'numeric';
    inp.setAttribute('inputmode', 'numeric');
  }
  if (dataAttr) inp.setAttribute(dataAttr, '');
  if (deskId) inp.setAttribute('data-desk', deskId);
  inp.value = initVal;
  wrap.appendChild(inp);
  if (help) {
    const hint = el(doc, 'span', 'sst-hint', help);
    hint.setAttribute('id', `${id}-hint`);
    inp.setAttribute('aria-describedby', `${id}-hint`);
    wrap.appendChild(hint);
  }
  return { wrap, inp };
}

function makeTextArea(doc, { label, help, maxLen, rows = 3, deskId, placeholder = '' }) {
  const id = nextDeskId('ta');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const area = el(doc, 'textarea', 'sdz-input');
  area.id = id;
  area.setAttribute('id', id);
  area.setAttribute('aria-label', label);
  area.rows = rows;
  area.setAttribute?.('rows', String(rows));
  if (maxLen > 0) {
    area.maxLength = maxLen;
    area.setAttribute('maxlength', String(maxLen));
  }
  if (placeholder) area.placeholder = placeholder;
  if (deskId) area.setAttribute('data-desk', deskId);
  area.value = '';
  wrap.appendChild(area);
  if (help) {
    const hint = el(doc, 'span', 'sst-hint', help);
    hint.setAttribute('id', `${id}-hint`);
    area.setAttribute('aria-describedby', `${id}-hint`);
    wrap.appendChild(hint);
  }
  return { wrap, area };
}

function makeSelect(doc, { label, deskId, options, initVal = '' }) {
  const id = nextDeskId('sel');
  const wrap = el(doc, 'label', 'sst-field');
  wrap.setAttribute('for', id);
  wrap.appendChild(el(doc, 'span', '', label));
  const sel = el(doc, 'select', 'sdz-select');
  sel.id = id;
  sel.setAttribute('id', id);
  sel.setAttribute('aria-label', label);
  if (deskId) sel.setAttribute('data-desk', deskId);
  options.forEach(([val, txt]) => {
    const opt = el(doc, 'option', '', txt);
    opt.value = val;
    opt.setAttribute('value', val);
    sel.appendChild(opt);
  });
  sel.value = initVal;
  wrap.appendChild(sel);
  return { wrap, sel };
}

function createCopyCard(doc, { title, bodyText, btnLabel, jobCopyKind, deskKind, canCopyNow, onStale }) {
  const card = el(doc, 'div', 'sst-draft');
  if (deskKind) card.setAttribute('data-desk', `draft-${deskKind}`);
  card.appendChild(el(doc, 'strong', '', title));
  const bodyNode = el(doc, 'textarea', 'sdz-note sst-draft-body', bodyText);
  bodyNode.value = bodyText;
  bodyNode.readOnly = true;
  bodyNode.rows = 1;
  bodyNode.setAttribute?.('rows', '1');
  bodyNode.setAttribute?.('readonly', '');
  bodyNode.setAttribute?.('aria-label', title);
  bodyNode.setAttribute?.('style', 'user-select:text;-webkit-user-select:text;field-sizing:content;min-height:1.5em;resize:vertical');
  if (bodyNode.style && typeof bodyNode.style === 'object') {
    bodyNode.style.userSelect = 'text';
    bodyNode.style.webkitUserSelect = 'text';
    bodyNode.style.fieldSizing = 'content';
    bodyNode.style.minHeight = '1.5em';
    bodyNode.style.resize = 'vertical';
  }
  card.appendChild(bodyNode);

  const bRow = el(doc, 'div', 'sdz-actions');
  const cBtn = el(doc, 'button', 'sdz-btn', btnLabel);
  cBtn.type = 'button';
  cBtn.setAttribute('type', 'button');
  if (jobCopyKind) cBtn.setAttribute('data-job-copy', jobCopyKind);
  if (deskKind) cBtn.setAttribute('data-desk', `copy-${deskKind}`);

  const fb = el(doc, 'p', 'sdz-note sst-fb', '');
  fb.hidden = true;
  fb.setAttribute?.('aria-live', 'polite');

  const selectBody = () => {
    if (bodyNode.value !== bodyText) bodyNode.value = bodyText;
    try {
      bodyNode.focus?.();
    } catch {}
    let selected = false;
    try {
      if (typeof bodyNode.select === 'function') {
        bodyNode.select();
        selected = true;
      }
      if (typeof bodyNode.setSelectionRange === 'function') {
        bodyNode.setSelectionRange(0, bodyText.length);
        selected = true;
      }
    } catch {}
    if (!selected) {
      try {
        const win = doc.defaultView || globalThis;
        const sel = doc.getSelection?.() || win?.getSelection?.();
        if (sel && typeof doc.createRange === 'function' && typeof sel.removeAllRanges === 'function' && typeof sel.addRange === 'function') {
          const range = doc.createRange();
          if (typeof range.selectNodeContents === 'function') {
            range.selectNodeContents(bodyNode);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      } catch {}
    }
  };

  cBtn.addEventListener('click', async () => {
    if (!canCopyNow()) {
      onStale?.();
      return;
    }
    selectBody();
    const hasExec = typeof doc.execCommand === 'function';
    let ok = false;
    if (hasExec) {
      try {
        ok = doc.execCommand('copy') === true;
      } catch {
        ok = false;
      }
    }
    const clip = !ok
      ? (globalThis.navigator?.clipboard?.writeText
          ? globalThis.navigator.clipboard
          : doc.defaultView?.navigator?.clipboard?.writeText
            ? doc.defaultView.navigator.clipboard
            : null)
      : null;
    if (!ok && clip) {
      try {
        await clip.writeText(bodyText);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!canCopyNow()) {
      onStale?.();
      return;
    }
    if (!ok) selectBody();
    fb.hidden = false;
    fb.setAttribute('data-tone', ok ? 'ok' : 'err');
    fb.textContent = ok
      ? '내용을 복사했습니다. 전달하기 전에 금액과 조건을 다시 확인해 주세요.'
      : !hasExec && !clip
        ? '클립보드 복사를 사용할 수 없습니다. 선택된 문구를 Ctrl+C 또는 Command+C로 복사해 주세요.'
        : '클립보드 복사에 실패했습니다. 선택된 문구를 Ctrl+C 또는 Command+C로 복사해 주세요.';
  });

  bRow.appendChild(cBtn);
  card.appendChild(bRow);
  card.appendChild(fb);
  return { card, btn: cBtn };
}

function isUrlOnlyText(raw) {
  const t = String(raw || '').trim();
  if (!t || /\s/.test(t)) return false;
  return /^(?:https?:\/\/|www\.)\S+$/i.test(t);
}

const paidReloadByApi = new Map();
const FATAL_DESK_CODES = new Set([
  'ACCOUNT_CHANGED',
  'ACCOUNT_MISMATCH',
  'ACCOUNT_LOCKED',
  'STAMP_CHANGED',
  'STAMP_MISMATCH',
  'USER_CHANGED',
  'SESSION_CHANGED',
  'SESSION_EXPIRED',
  'VERSION_MISMATCH',
  'VERSION_CHANGED',
  'PROFILE_VERSION_MISMATCH',
  'BIZ_VERSION_MISMATCH',
  'BUSINESS_VERSION_MISMATCH',
  'DESK_VERSION_MISMATCH',
  'UNAUTHENTICATED',
  'UNAUTHORIZED',
  'AUTH_REQUIRED',
  'LOGIN_REQUIRED',
  'NOT_SIGNED_IN',
  'SIGNED_OUT',
  'FORBIDDEN',
  'ACCESS_DENIED',
  'PERMISSION_DENIED',
  'NO_PERMISSION',
  'NOT_ALLOWED',
  'NOT_PERMITTED',
  'NOT_ENTITLED',
  'NO_ENTITLEMENT',
  'ENTITLEMENT_REQUIRED',
  'ENTITLEMENT_CHANGED',
  'ENTITLEMENT_MISMATCH',
  'NOT_PAID',
  'LOCKED',
  'DESK_LOCKED',
  'REFUNDED',
  'REFUND_PENDING',
  'ORDER_CHANGED',
  'ORDER_MISMATCH',
  'PHASE_MISMATCH',
  'SETUP_REQUIRED',
  'NEEDS_SETUP',
]);
function isFatalDeskCode(code) {
  return FATAL_DESK_CODES.has(String(code || '').toUpperCase());
}

const SETUP_UNIT_MEMO = new WeakMap();
const SETUP_UNIT_TTL_MS = 15 * 60 * 1000;
const SETUP_MEMO_SALT = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const SHA256_H = [];
const SHA256_K = [];
(() => {
  let n = 2;
  while (SHA256_K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d += 1) {
      if (n % d === 0) {
        prime = false;
        break;
      }
    }
    if (prime) {
      if (SHA256_H.length < 8) SHA256_H.push(((Math.sqrt(n) % 1) * 4294967296) >>> 0);
      SHA256_K.push(((Math.cbrt(n) % 1) * 4294967296) >>> 0);
    }
    n += 1;
  }
})();

function digestOneWay(tag, parts) {
  const src = `${SETUP_MEMO_SALT}|${tag}|${parts.map((p) => `${p.length}:${p}`).join('|')}`;
  const bytes = [];
  for (let i = 0; i < src.length; i += 1) {
    let c = src.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < src.length) {
      const lo = src.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        c = ((c - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 4294967296) >>> 0;
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  let [a, b, c, d, e, f, g, h] = SHA256_H;
  const w = new Uint32Array(64);
  const rotr = (v, s) => (v >>> s) | (v << (32 - s));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let j = 0; j < 16; j += 1) {
      const k = off + j * 4;
      w[j] = ((bytes[k] << 24) | (bytes[k + 1] << 16) | (bytes[k + 2] << 8) | bytes[k + 3]) >>> 0;
    }
    for (let j = 16; j < 64; j += 1) {
      const s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
      const s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
      w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
    }
    let [t0, t1, t2, t3, t4, t5, t6, t7] = [a, b, c, d, e, f, g, h];
    for (let j = 0; j < 64; j += 1) {
      const s1 = rotr(t4, 6) ^ rotr(t4, 11) ^ rotr(t4, 25);
      const ch = (t4 & t5) ^ (~t4 & t6);
      const tmp1 = (t7 + s1 + ch + SHA256_K[j] + w[j]) >>> 0;
      const s0 = rotr(t0, 2) ^ rotr(t0, 13) ^ rotr(t0, 22);
      const maj = (t0 & t1) ^ (t0 & t2) ^ (t1 & t2);
      const tmp2 = (s0 + maj) >>> 0;
      t7 = t6;
      t6 = t5;
      t5 = t4;
      t4 = (t3 + tmp1) >>> 0;
      t3 = t2;
      t2 = t1;
      t1 = t0;
      t0 = (tmp1 + tmp2) >>> 0;
    }
    a = (a + t0) >>> 0;
    b = (b + t1) >>> 0;
    c = (c + t2) >>> 0;
    d = (d + t3) >>> 0;
    e = (e + t4) >>> 0;
    f = (f + t5) >>> 0;
    g = (g + t6) >>> 0;
    h = (h + t7) >>> 0;
  }
  return [a, b, c, d, e, f, g, h].map((v) => v.toString(16).padStart(8, '0')).join('');
}

function normalizeFiveProfile(src, strictLen = false) {
  if (!src || typeof src !== 'object') return null;
  const out = {};
  for (const key of ['product', 'brand', 'industry', 'target']) {
    if (typeof src[key] !== 'string') return null;
    if (strictLen && src[key].trim().length > 64) return null;
    const clean = cleanServerLine(src[key], 64);
    if (!clean || hasSingleBadChars(clean)) return null;
    out[key] = clean;
  }
  const num = parseSingleWonPrice(src.price);
  if (!Number.isSafeInteger(num) || num < 1 || num > 1000000000) return null;
  out.price = String(num);
  return out;
}

function clearSetupUnitMemo(doc) {
  if (doc && (typeof doc === 'object' || typeof doc === 'function')) {
    SETUP_UNIT_MEMO.delete(doc);
  }
}

function pruneSetupUnitMemo(doc, st) {
  if (!doc || (typeof doc !== 'object' && typeof doc !== 'function')) return;
  const entry = SETUP_UNIT_MEMO.get(doc);
  if (!entry) return;
  const now = Date.now();
  const ord = st && typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  if (
    !st ||
    !st.active ||
    typeof st.stamp !== 'string' ||
    !st.stamp ||
    now > entry.expiresAt ||
    now < entry.createdAt ||
    digestOneWay('stamp', [st.stamp]) !== entry.stampDigest ||
    (entry.hasOrder && (!ord || digestOneWay('order', [ord]) !== entry.orderDigest))
  ) {
    SETUP_UNIT_MEMO.delete(doc);
  }
}

function sanitizeParsedUnit(rawUnit) {
  if (typeof rawUnit !== 'string') return '';
  const clean = cleanServerLine(rawUnit, 16);
  if (!clean || hasSingleBadChars(clean)) return '';
  const chk = checkUnitInput(clean, true);
  return chk && chk.ok && chk.val ? chk.val : '';
}

function rememberSetupUnit(doc, st, prof, rawUnit) {
  clearSetupUnitMemo(doc);
  if (!doc || !st || !st.active || typeof st.stamp !== 'string' || !st.stamp) return '';
  const unit = sanitizeParsedUnit(rawUnit);
  if (!unit) return '';
  const five = normalizeFiveProfile(prof, false);
  if (!five) return '';
  const ord = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  const now = Date.now();
  SETUP_UNIT_MEMO.set(doc, {
    stampDigest: digestOneWay('stamp', [st.stamp]),
    hasOrder: Boolean(ord),
    orderDigest: ord ? digestOneWay('order', [ord]) : '',
    profileDigest: digestOneWay('profile', [five.product, five.brand, five.industry, five.price, five.target]),
    unit,
    createdAt: now,
    expiresAt: now + SETUP_UNIT_TTL_MS,
  });
  return unit;
}

function resolveSetupUnit(doc, st) {
  if (!doc || (typeof doc !== 'object' && typeof doc !== 'function')) return '';
  const entry = SETUP_UNIT_MEMO.get(doc);
  if (!entry) return '';
  const now = Date.now();
  if (!st || !st.active || typeof st.stamp !== 'string' || !st.stamp || now > entry.expiresAt || now < entry.createdAt) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  if (digestOneWay('stamp', [st.stamp]) !== entry.stampDigest) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  const ord = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
  if (entry.hasOrder && (!ord || digestOneWay('order', [ord]) !== entry.orderDigest)) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  const five = normalizeFiveProfile(st.firstJob, true);
  if (!five || digestOneWay('profile', [five.product, five.brand, five.industry, five.price, five.target]) !== entry.profileDigest) {
    SETUP_UNIT_MEMO.delete(doc);
    return '';
  }
  if (!entry.hasOrder && ord) {
    entry.hasOrder = true;
    entry.orderDigest = digestOneWay('order', [ord]);
  }
  return entry.unit;
}

export function createSetupImport({ doc, api, get, getInputs } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, detach() {}, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, textArea = null, fileInput = null, loadBtn = null, runBtn = null, cancelBtn = null;
  let statusEl = null, conflictEl = null, host = null, curVer;
  let curStamp = '', epoch = 0, reqSeq = 0, busy = false;

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function setStatus(tone, text) {
    if (!statusEl) return;
    statusEl.hidden = !text;
    statusEl.textContent = text || '';
    if (tone) statusEl.setAttribute('data-tone', tone);
    else statusEl.removeAttribute?.('data-tone');
  }

  function setConflict(text) {
    if (!conflictEl) return;
    conflictEl.hidden = !text;
    conflictEl.textContent = text || '';
    if (text) conflictEl.setAttribute('data-tone', 'err');
    else conflictEl.removeAttribute?.('data-tone');
  }

  function syncControls(st = readState()) {
    pruneSetupUnitMemo(doc, st);
    const dis = Boolean(!st.active || !st.stamp || !st.needsSetup || st.locked || busy);
    if (textArea) textArea.disabled = dis;
    if (fileInput) fileInput.disabled = dis;
    if (loadBtn) loadBtn.disabled = dis;
    if (runBtn) runBtn.disabled = dis;
    if (cancelBtn) {
      cancelBtn.hidden = !busy;
      cancelBtn.disabled = !busy || !st.active;
    }
  }

  function cancelPending(msg = '분석 요청을 취소했습니다. 내용을 확인하거나 아래 칸에 직접 입력해 주세요.') {
    if (!busy) return;
    reqSeq += 1;
    busy = false;
    setStatus('', msg);
    syncControls();
  }

  function build() {
    ensurePracticeStyle(doc);
    const box = el(doc, 'details', 'sst-box sst-desk-fold');
    box.open = true;
    box.setAttribute?.('open', '');
    box.setAttribute('data-desk', 'import-panel');

    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', '소개글과 가격표 텍스트로 빈칸 채우기'));
    sum.appendChild(el(doc, 'span', 'sst-pill', '빈칸만 자동 입력'));
    box.appendChild(sum);

    const body = el(doc, 'div', 'sst-fold-body');
    body.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.importSetup.guide));
    body.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '홈페이지 주소는 직접 열어 수집하지 않으니 홈페이지 본문이나 가격표 글을 복사해 붙여넣어 주세요. 이미 수동으로 입력한 칸은 덮어쓰지 않고 빈칸만 채웁니다.',
      ),
    );
    const exNote = el(
      doc,
      'p',
      'sdz-note sst-fb',
      '상호: 솔리오 베이커리 / 업종: 제과점 / 상품: 기념일 케이크 / 가격: 42000원 / 고객: 가족 기념일 고객',
    );
    exNote.style.userSelect = 'text';
    exNote.setAttribute('data-desk', 'import-example');
    body.appendChild(exNote);

    const fText = makeTextArea(doc, {
      label: '사업 소개글 또는 가격표 본문',
      help: '1자부터 8000자까지, txt csv md 파일 32000바이트 이하',
      maxLen: 8000,
      rows: 3,
      deskId: 'import-text',
      placeholder: '상호:, 업종: 같은 이름표가 필요합니다. 상호, 업종, 대표 상품, 원 단위 단가, 주요 고객이 담긴 소개글을 붙여넣어 주세요',
    });
    textArea = fText.area;
    body.appendChild(fText.wrap);

    fileInput = el(doc, 'input');
    fileInput.type = 'file';
    fileInput.setAttribute?.('type', 'file');
    fileInput.accept = '.txt,.csv,.md,text/plain,text/csv,text/markdown';
    fileInput.setAttribute?.('accept', '.txt,.csv,.md,text/plain,text/csv,text/markdown');
    fileInput.setAttribute('data-desk', 'import-file');
    fileInput.hidden = true;
    body.appendChild(fileInput);

    const actRow = el(doc, 'div', 'sdz-actions');
    loadBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.importSetup.buttons.loadFile);
    loadBtn.type = 'button';
    loadBtn.setAttribute('type', 'button');
    loadBtn.setAttribute('data-desk', 'import-load');

    runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.importSetup.buttons.analyze);
    runBtn.type = 'button';
    runBtn.setAttribute('type', 'button');
    runBtn.setAttribute('data-desk', 'import-run');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'import-cancel');
    cancelBtn.hidden = true;

    actRow.appendChild(runBtn);
    actRow.appendChild(loadBtn);
    actRow.appendChild(cancelBtn);
    body.appendChild(actRow);

    statusEl = el(doc, 'p', 'sdz-note sst-fb', '');
    statusEl.hidden = true;
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    statusEl.setAttribute('data-desk', 'import-status');
    body.appendChild(statusEl);

    conflictEl = el(doc, 'p', 'sdz-note sst-fb', '');
    conflictEl.hidden = true;
    conflictEl.setAttribute('role', 'status');
    conflictEl.setAttribute('aria-live', 'polite');
    conflictEl.setAttribute('data-desk', 'import-conflict');
    body.appendChild(conflictEl);

    box.appendChild(body);

    textArea.addEventListener('input', () => {
      if (!busy) {
        setConflict('');
      }
    });

    cancelBtn.addEventListener('click', () => {
      cancelPending();
    });

    loadBtn.addEventListener('click', () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      try {
        fileInput.value = '';
      } catch {}
      fileInput.click?.();
    });

    fileInput.addEventListener('change', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const myStamp = st.stamp;
      busy = true;
      setConflict('');
      setStatus('', '선택한 텍스트 파일을 확인하고 있습니다.');
      syncControls(st);

      const parsed = await readUtf8TextFile(file);
      try {
        fileInput.value = '';
      } catch {}
      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || after.stamp !== myStamp || !after.needsSetup) {
        syncControls(after);
        return;
      }
      if (!parsed.ok) {
        setStatus('err', parsed.msg);
        syncControls(after);
        return;
      }
      textArea.value = parsed.text;
      setStatus('ok', '파일 내용을 불러왔습니다. 품목과 단가 분석하기를 눌러 빈칸을 채워 보세요.');
      syncControls(after);
    });

    runBtn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.needsSetup || st.locked) return;
      clearSetupUnitMemo(doc);
      const reqOrder = typeof st.orderRef === 'string' ? st.orderRef.trim() : '';
      setConflict('');
      const raw = String(textArea.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, '');
      const trimmed = raw.trim();
      if (!trimmed) {
        setStatus('err', '소개글이나 가격표 본문을 1자 이상 붙여넣거나 텍스트 파일을 불러와 주세요.');
        return;
      }
      if (isUrlOnlyText(trimmed)) {
        setStatus('err', '홈페이지 주소는 직접 열어 수집하지 않습니다. 홈페이지 화면의 소개글이나 가격표 본문을 복사해 붙여넣어 주세요.');
        return;
      }
      if (hasMultiBadChars(raw)) {
        setStatus('err', '본문에 허용되지 않는 제어 문자가 포함되어 있습니다. 일반 텍스트만 남겨 다시 시도해 주세요.');
        return;
      }
      if (raw.length > 8000 || utf8ByteLength(raw) > 32000) {
        setStatus('err', '분석할 글은 8000자 이하, 32000바이트 이하로 줄여 주세요.');
        return;
      }

      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setStatus('', '소개글에서 품목과 단가를 분석하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'parse', text: raw },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || after.stamp !== reqStamp || after.version !== reqVer || !after.needsSetup || after.locked) {
        if (!after.active || after.stamp !== reqStamp || after.version !== reqVer || !after.needsSetup) sync();
        else syncControls(after);
        return;
      }
      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          reset();
          return;
        }
        setStatus('err', mapDeskError(res.code, 'parse'));
        syncControls(after);
        return;
      }

      const desk = res.desk || {};
      const prof = desk.profile && typeof desk.profile === 'object' ? desk.profile : {};
      const inputs = typeof getInputs === 'function' ? getInputs() || {} : {};
      const filled = [];
      const preserved = [];

      PROFILE_KEYS.forEach((key) => {
        const inp = inputs[key];
        if (!inp) return;
        const existing = String(inp.value ?? '').trim();
        if (existing) {
          preserved.push(PROFILE_LABELS[key]);
          return;
        }
        if (key === 'price') {
          const p = prof.price;
          const num = typeof p === 'number' ? p : (typeof p === 'string' && /^[1-9]\d{0,9}$/.test(p.trim()) ? Number(p.trim()) : NaN);
          if (Number.isSafeInteger(num) && num >= 1 && num <= 1000000000) {
            inp.value = String(num);
            filled.push(PROFILE_LABELS[key]);
          }
        } else if (typeof prof[key] === 'string') {
          const clean = cleanServerLine(prof[key], 64);
          if (clean && !hasSingleBadChars(clean)) {
            inp.value = clean;
            filled.push(PROFILE_LABELS[key]);
          }
        }
      });

      const missingSet = new Set();
      if (Array.isArray(desk.missing)) {
        desk.missing.forEach((m) => {
          const label = humanizeProfileToken(m);
          if (label) missingSet.add(label);
        });
      }
      PROFILE_KEYS.forEach((key) => {
        const inp = inputs[key];
        if (inp && !String(inp.value ?? '').trim()) {
          missingSet.add(PROFILE_LABELS[key]);
        }
      });
      const stillMissing = [...missingSet].filter((lbl) => {
        const matchedKey = PROFILE_KEYS.find((k) => PROFILE_LABELS[k] === lbl);
        if (!matchedKey) return true;
        return !String(inputs[matchedKey]?.value ?? '').trim();
      });

      const afterOrder = typeof after.orderRef === 'string' ? after.orderRef.trim() : '';
      const profFive = normalizeFiveProfile(prof, false);
      const hasInputMismatch = Boolean(
        profFive &&
          ['product', 'brand', 'industry', 'target', 'price'].some((key) => {
            const inp = inputs[key];
            if (!inp) return false;
            const curVal = String(inp.value ?? '').trim();
            if (!curVal) return true;
            if (key === 'price') return curVal !== profFive.price;
            return cleanServerLine(curVal, 64) !== profFive[key];
          }),
      );
      const memoUnit =
        reqOrder === afterOrder && profFive && !hasInputMismatch && !stillMissing.length
          ? rememberSetupUnit(doc, after, prof, desk.unit)
          : (clearSetupUnitMemo(doc), '');

      const msgParts = [];
      if (filled.length) {
        msgParts.push(`빈칸에 ${filled.join(', ')} 항목을 채웠습니다.`);
        msgParts.push(NEON_COPY.importSetup.confirmNotice);
      } else if (preserved.length === PROFILE_KEYS.length) {
        msgParts.push('이미 5개 항목이 모두 입력되어 있어 기존 입력값을 그대로 유지했습니다.');
        if (memoUnit) msgParts.push(NEON_COPY.importSetup.confirmNotice);
      } else {
        msgParts.push('본문에서 자동으로 확정할 수 있는 새 항목이 없었습니다.');
      }
      if (preserved.length && filled.length) {
        msgParts.push(`이미 입력된 ${preserved.join(', ')} 항목은 덮어쓰지 않았습니다.`);
      }
      if (memoUnit) {
        msgParts.push(`소개글에서 확인한 단위(${memoUnit})는 따로 저장하지 않으며, 입력 내용을 확인한 뒤 그대로 저장하면 첫 업무 기본 단위로 제안됩니다.`);
      }
      if (stillMissing.length) {
        msgParts.push(`아직 비어 있는 ${stillMissing.join(', ')} 항목을 직접 입력한 뒤 초기 사업 정보 확정을 눌러 저장해 주세요.`);
      } else {
        msgParts.push('내용을 확인하신 뒤 아래 초기 사업 정보 확정 버튼으로 저장해 주세요.');
      }
      setStatus(stillMissing.length && !filled.length ? 'err' : 'ok', msgParts.join(' '));

      if (Array.isArray(desk.conflicts) && desk.conflicts.length > 0) {
        const conflictItems = desk.conflicts.map(humanizeProfileToken).filter(Boolean);
        if (conflictItems.length) {
          setConflict(`금액이나 설명 충돌 확인이 필요합니다. ${conflictItems.join(', ')} 항목이 실제 기준과 맞는지 직접 확인해 주세요.`);
        }
      }
      syncControls(after);
    });

    root = box;
  }

  function detach() {
    if (busy) {
      reqSeq += 1;
      busy = false;
    }
    host = null;
    reset();
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    curStamp = '';
    detachNode(root);
    root = null;
    textArea = null;
    fileInput = null;
    loadBtn = null;
    runBtn = null;
    cancelBtn = null;
    statusEl = null;
    conflictEl = null;
    curVer = undefined;
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !st.stamp || !st.needsSetup) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      reset();
      curStamp = st.stamp;
      curVer = st.version;
      build();
    }
    if (!root || curStamp !== st.stamp) {
      reset();
      curStamp = st.stamp;
      build();
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
  }

  function sync() {
    const st = readState();
    if (!st.active || !st.stamp || !st.needsSetup) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
  }

  return { mount, detach, sync, reset, dispose: detach };
}

export function createEraseDesk({ doc, api, get, onErased } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, reset() {}, dispose() {} };
  }

  const isEraseTicket = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

  let root = null, chk1 = null, step1Btn = null, step2Wrap = null, chk2 = null, confirmBtn = null, cancelBtn = null, noteEl = null;
  let curStamp = '', curVer, host = null, epoch = 0, reqSeq = 0, busy = false, step2Open = false, eraseTicket = '';

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function setNote(tone, text) {
    if (!noteEl) return;
    noteEl.hidden = !text;
    noteEl.textContent = text || '';
    if (tone) noteEl.setAttribute('data-tone', tone);
    else noteEl.removeAttribute?.('data-tone');
  }

  function closeStep2() {
    step2Open = false;
    eraseTicket = '';
    if (chk2) chk2.checked = false;
    if (step2Wrap) step2Wrap.hidden = true;
  }

  function syncControls(st = readState()) {
    const dis = Boolean(!st.active || !st.stamp || !st.visible || st.locked || busy);
    const ready2 = step2Open && isEraseTicket(eraseTicket);
    if (chk1) chk1.disabled = dis;
    if (step1Btn) step1Btn.disabled = dis;
    if (chk2) chk2.disabled = dis || !ready2;
    if (confirmBtn) confirmBtn.disabled = dis || !ready2;
    if (cancelBtn) cancelBtn.disabled = !st.active || (!ready2 && !busy);
    if (step2Wrap) step2Wrap.hidden = !ready2;
  }

  function failErase(res, after) {
    closeStep2();
    if (!res?.ok && isFatalDeskCode(res?.code)) {
      reset();
      return;
    }
    if (res?.transient || res?.ok || res?.code === 'STALE' || res?.code === 'VERSION_CONFLICT') {
      paidReloadByApi.get(api)?.();
    }
    const base = mapDeskError(res?.code, 'erase');
    const guide = '처음부터 다시 확인한 뒤 진행해 주세요.';
    setNote('err', base ? (base.includes('처음부터') ? base : `${base} ${guide}`) : guide);
    syncControls(after);
  }

  function build() {
    ensurePracticeStyle(doc);
    const box = el(doc, 'details', 'sst-box sst-desk-fold');
    box.open = false;
    box.setAttribute('data-desk', 'erase-section');

    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', NEON_COPY.taskBoard.buttons.resetAll));
    sum.appendChild(el(doc, 'span', 'sst-pill', '이중 확인'));
    box.appendChild(sum);

    const body = el(doc, 'div', 'sst-fold-body');
    body.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '환불 이후에도 로그인한 본인이 이 기기에 저장한 모든 주문의 기억 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록만 복구할 수 없게 삭제할 수 있습니다. 지우기 전에 필요한 거래는 먼저 백업해 두시기를 권장하며 사업 정보와 결제 원거래 기록은 바뀌지 않습니다.',
      ),
    );

    const c1Id = nextDeskId('ec1');
    const c1Row = el(doc, 'label', 'sst-check');
    c1Row.setAttribute('for', c1Id);
    chk1 = el(doc, 'input');
    chk1.type = 'checkbox';
    chk1.setAttribute('type', 'checkbox');
    chk1.id = c1Id;
    chk1.setAttribute('id', c1Id);
    chk1.setAttribute('data-desk', 'erase-check-1');
    c1Row.appendChild(chk1);
    c1Row.appendChild(el(doc, 'span', '', '이 기기에 저장된 본인 계정의 모든 주문 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록을 복구할 수 없게 초기화하며 백업 권장 안내와 사업 정보 및 원거래가 유지됨을 확인했습니다.'));
    body.appendChild(c1Row);

    const row1 = el(doc, 'div', 'sdz-actions');
    step1Btn = el(doc, 'button', 'sdz-btn', NEON_COPY.taskBoard.buttons.resetAll);
    step1Btn.type = 'button';
    step1Btn.setAttribute('type', 'button');
    step1Btn.setAttribute('data-desk', 'erase-step1');
    row1.appendChild(step1Btn);
    body.appendChild(row1);

    step2Wrap = el(doc, 'div', 'sst-box');
    step2Wrap.hidden = true;
    step2Wrap.setAttribute('data-desk', 'erase-step2');

    const c2Id = nextDeskId('ec2');
    const c2Row = el(doc, 'label', 'sst-check');
    c2Row.setAttribute('for', c2Id);
    chk2 = el(doc, 'input');
    chk2.type = 'checkbox';
    chk2.setAttribute('type', 'checkbox');
    chk2.id = c2Id;
    chk2.setAttribute('id', c2Id);
    chk2.setAttribute('data-desk', 'erase-check-2');
    c2Row.appendChild(chk2);
    c2Row.appendChild(el(doc, 'span', '', '고객 코드별 거래, 변경 전 사본, 완료 집계를 포함해 삭제한 기기 보조 기록은 복구할 수 없고 되돌릴 수 없음을 두 번째로 확인했으며 지금 초기화를 실행합니다.'));
    step2Wrap.appendChild(c2Row);

    const row2 = el(doc, 'div', 'sdz-actions');
    confirmBtn = el(doc, 'button', 'sdz-btn sdz-main', '초기화 최종 실행');
    confirmBtn.type = 'button';
    confirmBtn.setAttribute('type', 'button');
    confirmBtn.setAttribute('data-desk', 'erase-confirm');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'erase-cancel');

    row2.appendChild(confirmBtn);
    row2.appendChild(cancelBtn);
    step2Wrap.appendChild(row2);
    body.appendChild(step2Wrap);

    noteEl = el(doc, 'p', 'sdz-note sst-fb', '');
    noteEl.hidden = true;
    noteEl.setAttribute('role', 'status');
    noteEl.setAttribute('aria-live', 'polite');
    noteEl.setAttribute('data-desk', 'erase-status');
    body.appendChild(noteEl);

    box.appendChild(body);

    chk1.addEventListener('change', () => {
      if (!chk1.checked) {
        if (busy && !step2Open) {
          reqSeq += 1;
          busy = false;
        }
        closeStep2();
      }
      setNote('', '');
      syncControls();
    });

    step1Btn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.visible || st.locked) return;
      if (!chk1.checked) {
        closeStep2();
        setNote('err', '먼저 첫 번째 확인 안내에 체크한 뒤 눌러 주세요.');
        syncControls(st);
        return;
      }
      closeStep2();
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setNote('', '초기화 대상을 확인하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'planErase' },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.stamp || after.stamp !== reqStamp) {
        reset();
        return;
      }
      if (!after.active || !after.visible || after.version !== reqVer) {
        closeStep2();
        sync();
        return;
      }
      if (after.locked || !chk1 || !chk1.checked) {
        closeStep2();
        if (!after.locked) setNote('err', '먼저 첫 번째 확인 안내에 체크한 뒤 눌러 주세요.');
        else setNote('', '');
        syncControls(after);
        return;
      }
      const ticket = res?.desk?.ticket;
      if (!res?.ok || !isEraseTicket(ticket)) {
        failErase(res, after);
        return;
      }
      eraseTicket = ticket;
      step2Open = true;
      if (chk2) chk2.checked = false;
      setNote('', '아래 두 번째 최종 확인에 체크한 뒤 초기화 최종 실행을 눌러 주세요.');
      syncControls(after);
    });

    cancelBtn.addEventListener('click', () => {
      if (busy) {
        reqSeq += 1;
        busy = false;
        closeStep2();
        if (chk1) chk1.checked = false;
        setNote('', '초기화 대기를 취소했습니다. 실제 반영 여부는 상태 다시 조회로 확인해 주세요.');
        syncControls();
        return;
      }
      closeStep2();
      setNote('', '기기 기록 초기화를 취소했습니다.');
      syncControls();
    });

    confirmBtn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !step2Open || !st.active || !st.stamp || !st.visible || st.locked) return;
      if (!isEraseTicket(eraseTicket)) {
        closeStep2();
        setNote('err', '초기화 확인 정보가 없습니다. 처음부터 다시 확인한 뒤 진행해 주세요.');
        syncControls(st);
        return;
      }
      if (!chk1.checked || !chk2.checked) {
        if (!chk1.checked) closeStep2();
        setNote('err', '두 가지 확인 항목에 모두 체크한 뒤 초기화 최종 실행을 눌러 주세요.');
        syncControls(st);
        return;
      }
      const ticket = eraseTicket;
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setNote('', '이 기기의 보조 기록을 초기화하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'erase', confirm: true, scope: 'allCases', ticket },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.stamp || after.stamp !== reqStamp) {
        reset();
        return;
      }
      if (!after.active || !after.visible || after.version !== reqVer) {
        closeStep2();
        sync();
        return;
      }
      if (!res?.ok || res.desk?.erased !== true) {
        failErase(res, after);
        return;
      }
      if (chk1) chk1.checked = false;
      closeStep2();
      setNote('ok', '이 기기에 저장된 모든 주문의 기억 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록을 삭제하고 화면을 갱신했습니다.');
      onErased?.();
      syncControls(after);
    });

    root = box;
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    step2Open = false;
    eraseTicket = '';
    curStamp = '';
    curVer = undefined;
    detachNode(root);
    root = null;
    chk1 = null;
    step1Btn = null;
    step2Wrap = null;
    chk2 = null;
    confirmBtn = null;
    cancelBtn = null;
    noteEl = null;
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !st.stamp || !st.visible) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      reset();
      curStamp = st.stamp;
      curVer = st.version;
      build();
    }
    if (!root || curStamp !== st.stamp) {
      reset();
      curStamp = st.stamp;
      build();
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
  }

  function sync() {
    const st = readState();
    if (!st.active || !st.stamp || !st.visible) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
  }

  return {
    mount,
    sync,
    reset,
    dispose() {
      host = null;
      reset();
    },
  };
}

export function createTrialDesk({ doc, api, get } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, host = null, curStamp = '', curVer, epoch = 0, reqSeq = 0, busy = false;
  let controls = [], runBtn = null, cancelBtn = null, guardBtn = null, examplesCtl = null;

  const readState = () => (typeof get === 'function' ? get() || {} : {});
  const canShow = (st) => Boolean(st && st.stamp && (st.phase === 'closed' || st.phase === 'offer'));

  function syncControls(st = readState()) {
    const dis = Boolean(!st.active || !canShow(st) || busy);
    controls.forEach((c) => {
      if (c) c.disabled = dis;
    });
    if (runBtn) runBtn.disabled = dis;
    if (guardBtn) guardBtn.disabled = Boolean(!st.active || !canShow(st));
    if (cancelBtn) {
      cancelBtn.hidden = !busy;
      cancelBtn.disabled = !busy || !st.active;
    }
  }

  function build(st) {
    ensurePracticeStyle(doc);
    const myEpoch = ++epoch;
    const box = el(doc, 'div', 'sst-box');
    box.setAttribute('data-outcome', 'trial');
    box.setAttribute('data-desk', 'trial-panel');

    const head = el(doc, 'div', 'sst-line');
    head.appendChild(el(doc, 'strong', '', '솔리오 무료 견적 예시와 첫 업무 준비'));
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '업종과 상품, 단가, 수량을 넣고 견적 미리보기를 누르면 결제나 발송 없이 견적이 바로 나옵니다. 설정 제안가는 한 번 49만원이고 월 구독과 따로입니다.',
      ),
    );
    head.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.unitPreview.guide));
    if (st.phase === 'closed') {
      head.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.paymentGuard.guide));
      const gRow = el(doc, 'div', 'sdz-actions');
      guardBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.paymentGuard.buttons.checkStatus);
      guardBtn.type = 'button';
      guardBtn.setAttribute('type', 'button');
      guardBtn.setAttribute('data-desk', 'payment-guard-btn');
      const gNote = el(doc, 'p', 'sdz-note sst-fb', '');
      gNote.hidden = true;
      gNote.setAttribute('data-desk', 'payment-guard-note');
      guardBtn.addEventListener('click', () => {
        gNote.hidden = !gNote.hidden;
        gNote.textContent = gNote.hidden
          ? ''
          : '현재 사업자 등록과 가맹 절차 전이므로 실제 결제와 환불 실행은 닫혀 있으며 이 화면의 무료 견적 미리보기만 저장 없이 확인할 수 있습니다.';
      });
      gRow.appendChild(guardBtn);
      head.appendChild(gRow);
      head.appendChild(gNote);
    }
    box.appendChild(head);

    const industryOptions = [
      ['', '미분류 직접 확인'],
      ...INDUSTRY_SPECS.map((sp) => [sp.industry, `${sp.industry} (권장 단위 ${sp.unit})`]),
    ];

    const grid = el(doc, 'div', 'sst-grid');
    const fInd = makeSelect(doc, { label: '업종', deskId: 'free-industry', options: industryOptions, initVal: '' });
    const fMeasure = makeTextInput(doc, {
      label: '적용 단위',
      help: '비우면 자동, 8자까지',
      maxLen: 8,
      numeric: false,
      deskId: 'free-unit',
      initVal: '개',
    });
    const fProd = makeTextInput(doc, {
      label: '상품명',
      help: '견적에 담을 이름',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-product',
      initVal: '맞춤 제작 답례품 세트',
    });
    const fPrice = makeTextInput(doc, {
      label: '단가',
      help: '원 단위 숫자',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-unit',
      initVal: '25000',
    });
    const fQty = makeTextInput(doc, {
      label: '수량',
      help: '1부터 1000까지',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-qty',
      initVal: '10',
    });
    const fBrand = makeTextInput(doc, {
      label: '상호(선택)',
      help: '견적에 넣을 가게 이름',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-brand',
      initVal: '',
    });

    grid.appendChild(fInd.wrap);
    grid.appendChild(fMeasure.wrap);
    let freeAutoProd = fProd.inp.value;
    let freeAutoPrice = fPrice.inp.value;
    let freeProdEdited = false;
    let freePriceEdited = false;
    ['input', 'change'].forEach((ev) => {
      fProd.inp.addEventListener(ev, () => {
        if (fProd.inp.value.trim() !== freeAutoProd) freeProdEdited = true;
      });
      fPrice.inp.addEventListener(ev, () => {
        if (fPrice.inp.value.trim() !== freeAutoPrice) freePriceEdited = true;
      });
    });
    grid.appendChild(fProd.wrap);
    grid.appendChild(fPrice.wrap);
    grid.appendChild(fQty.wrap);
    grid.appendChild(fBrand.wrap);
    box.appendChild(grid);

    const indGuideEl = el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.unitPreview.unclassifiedNotice);
    indGuideEl.setAttribute('data-desk', 'free-industry-guide');
    box.appendChild(indGuideEl);

    const act = el(doc, 'div', 'sst-act');
    const row = el(doc, 'div', 'sdz-actions');
    runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.unitPreview.buttons.preview);
    runBtn.type = 'button';
    runBtn.setAttribute('type', 'button');
    runBtn.setAttribute('data-job-run', '');
    runBtn.setAttribute('data-desk', 'free-quote-run');

    const unitFocusBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.unitPreview.buttons.changeUnit);
    unitFocusBtn.type = 'button';
    unitFocusBtn.setAttribute('type', 'button');
    unitFocusBtn.setAttribute('data-desk', 'free-unit-change');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'free-quote-cancel');
    cancelBtn.hidden = true;

    row.appendChild(runBtn);
    row.appendChild(unitFocusBtn);
    row.appendChild(cancelBtn);
    act.appendChild(row);

    const hintEl = el(doc, 'p', 'sdz-note sst-fb', '');
    hintEl.hidden = true;
    act.appendChild(hintEl);
    box.appendChild(act);

    const resultEl = el(doc, 'div', 'sst-act');
    resultEl.setAttribute('data-job-result', '');
    resultEl.setAttribute('data-desk', 'free-quote-result');
    resultEl.setAttribute('role', 'status');
    resultEl.setAttribute('aria-live', 'polite');
    resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '견적 미리보기를 누르면 여기에 결과가 나옵니다.'));
    box.appendChild(resultEl);

    const examplesHost = el(doc, 'div');
    examplesHost.setAttribute('data-desk', 'free-examples-host');
    box.appendChild(examplesHost);

    const invalidate = () => {
      if (busy) {
        reqSeq += 1;
        busy = false;
        syncControls();
      }
      clearNode(resultEl);
      resultEl.hidden = true;
      hintEl.hidden = false;
      hintEl.textContent = NEON_COPY.unitPreview.guide;
    };

    fInd.sel.addEventListener('change', () => {
      const spec = matchIndustrySpec(fInd.sel.value);
      if (spec) {
        fMeasure.inp.value = spec.unit;
        if (!freeProdEdited && fProd.inp.value.trim() === freeAutoProd && spec.product) {
          freeAutoProd = String(spec.product).trim();
          fProd.inp.value = freeAutoProd;
        }
        const nextSpecPrice = spec.price != null ? String(spec.price).replace(/[^0-9]/g, '') : '';
        if (!freePriceEdited && fPrice.inp.value.trim() === freeAutoPrice && nextSpecPrice) {
          freeAutoPrice = nextSpecPrice;
          fPrice.inp.value = freeAutoPrice;
        }
        indGuideEl.textContent = `${spec.industry} 권장 단위는 ${spec.unit}이며 예시 품목은 ${spec.product}, 주요 확인 사항은 ${spec.check}입니다.`;
      } else {
        indGuideEl.textContent = NEON_COPY.unitPreview.unclassifiedNotice;
      }
      invalidate();
    });

    unitFocusBtn.addEventListener('click', () => {
      const cur = readState();
      if (busy || !cur.active || !canShow(cur)) return;
      const spec = matchIndustrySpec(fInd.sel.value);
      if (spec && !fMeasure.inp.value.trim()) {
        fMeasure.inp.value = spec.unit;
      }
      try {
        fMeasure.inp.focus?.();
        fMeasure.inp.select?.();
      } catch {}
    });

    [fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp].forEach((inp) => {
      ['input', 'change'].forEach((ev) => inp.addEventListener(ev, invalidate));
    });

    cancelBtn.addEventListener('click', () => {
      if (!busy) return;
      reqSeq += 1;
      busy = false;
      clearNode(resultEl);
      hintEl.hidden = false;
      hintEl.textContent = '견적 미리보기를 취소했습니다.';
      syncControls();
    });

    runBtn.addEventListener('click', async () => {
      const cur = readState();
      if (busy || myEpoch !== epoch || !cur.active || !canShow(cur) || cur.stamp !== curStamp || cur.version !== curVer) {
        sync();
        return;
      }
      hintEl.hidden = true;
      hintEl.textContent = '';
      clearNode(resultEl);
      resultEl.hidden = false;

      const pChk = checkNameInput(fProd.inp.value, false, '상품명');
      const bChk = checkNameInput(fBrand.inp.value, true, '상호');
      const mChk = checkUnitInput(fMeasure.inp.value, true);
      const uVal = parseStrictInt(fPrice.inp.value, 1000000000);
      const qVal = parseStrictInt(fQty.inp.value, 1000);

      setInvalid(fProd.inp, !pChk.ok);
      setInvalid(fBrand.inp, !bChk.ok);
      setInvalid(fMeasure.inp, !mChk.ok);
      setInvalid(fPrice.inp, uVal === null);
      setInvalid(fQty.inp, qVal === null);

      if (uVal === null || qVal === null) {
        const errP = el(doc, 'p', 'sdz-note sst-fb', '수량은 1부터 1000까지, 단가는 1원부터 10억원까지 정수만 계산할 수 있습니다.');
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }
      if (!pChk.ok || !bChk.ok || !mChk.ok) {
        const msg = !pChk.ok ? pChk.msg : !bChk.ok ? bChk.msg : mChk.msg;
        const errP = el(doc, 'p', 'sdz-note sst-fb', msg);
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }

      const mySeq = ++reqSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      busy = true;
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '맞춤 견적 미리보기를 계산하고 있습니다.'));
      syncControls(cur);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: {
          op: 'quote',
          brand: bChk.val,
          industry: cleanServerLine(fInd.sel.value, 64),
          product: pChk.val,
          price: uVal,
          qty: qVal,
          unit: mChk.val,
          tone: 'polite',
          terms: '',
          inquiry: '',
        },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || !canShow(after) || after.stamp !== reqStamp || after.version !== reqVer) {
        sync();
        return;
      }
      clearNode(resultEl);
      resultEl.hidden = false;
      syncControls(after);

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          reset();
          return;
        }
        const errP = el(doc, 'p', 'sdz-note sst-fb', mapDeskError(res.code, 'quote'));
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }

      const d = res.desk;
      const ready = d.ready === true && typeof d.total === 'number' && Number.isFinite(d.total);
      const unitStr = typeof d.unit === 'string' ? cleanServerLine(d.unit, 16) : '';
      const priceTxt = typeof d.price === 'number' && Number.isFinite(d.price) ? `${fmtWon(d.price)}원` : MISSING;
      const qtyTxt = typeof d.qty === 'number' && Number.isFinite(d.qty) ? `${fmtWon(d.qty)}${unitStr}` : MISSING;
      const sumTxt = ready ? `예상 합계 금액 ${fmtWon(d.total)}원 (단가 ${priceTxt}, 수량 ${qtyTxt})` : `예상 합계 금액 ${MISSING}`;
      resultEl.appendChild(el(doc, 'strong', '', sumTxt));

      if (!ready) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.unconfirmedNotice));
      }
      if (typeof d.quote === 'string' && d.quote.trim()) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', stripBrokenSurrogates(d.quote.trim())));
      }
      if (typeof d.reply === 'string' && d.reply.trim() && d.reply.trim() !== String(d.quote || '').trim()) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', stripBrokenSurrogates(d.reply.trim())));
      }
      if (Array.isArray(d.flags) && d.flags.length) {
        d.flags.forEach((flag) => {
          const txt = typeof flag === 'string' ? stripBrokenSurrogates(flag).trim() : '';
          if (txt) {
            const fp = el(doc, 'p', 'sdz-note sst-fb', txt);
            fp.setAttribute('data-tone', 'err');
            resultEl.appendChild(fp);
          }
        });
      }
      if (Array.isArray(d.questions) && d.questions.length) {
        d.questions.forEach((q) => {
          const txt = typeof q === 'string' ? stripBrokenSurrogates(q).trim() : '';
          if (txt) resultEl.appendChild(el(doc, 'p', 'sdz-note', `확인 질문   ${txt}`));
        });
      }
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
    });

    const myStamp = st.stamp;
    const myVer = st.version;
    curStamp = myStamp;
    curVer = myVer;
    root = box;
    controls = [fInd.sel, fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp, unitFocusBtn];
    const isTrialLive = () => {
      const cur = readState();
      return Boolean(
        myEpoch === epoch &&
        root === box &&
        cur &&
        cur.active &&
        canShow(cur) &&
        cur.stamp === myStamp &&
        cur.version === myVer &&
        curStamp === myStamp &&
        curVer === myVer,
      );
    };
    examplesCtl = mountExamples({
      doc,
      host: examplesHost,
      live: isTrialLive,
      sources: [fInd.sel, fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp],
      fields: () => {
        const indChk = checkNameInput(fInd.sel.value, true, '업종');
        const bChk = checkNameInput(fBrand.inp.value, true, '상호');
        const pChk = checkNameInput(fProd.inp.value, false, '상품명');
        const mChk = checkUnitInput(fMeasure.inp.value, true);
        const uVal = parseStrictInt(fPrice.inp.value, 1000000000);
        const rawQty = String(fQty.inp.value ?? '').trim();
        const qVal = rawQty ? parseStrictInt(rawQty, 1000) : null;
        if (!indChk.ok || !bChk.ok || !pChk.ok || !mChk.ok || uVal === null || (rawQty && qVal === null)) {
          return null;
        }
        return {
          op: 'quote',
          industry: indChk.val,
          brand: bChk.val,
          product: pChk.val,
          price: uVal,
          unit: mChk.val,
          qty: qVal,
          terms: '',
          tone: 'polite',
          inquiry: '',
        };
      },
      ask: async (cmd) => {
        if (!isTrialLive()) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
        if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) {
          return { ok: false, code: 'VALUE', transient: false };
        }
        const res = await callDesk(api, {
          stamp: myStamp,
          version: myVer,
          cmd: { ...cmd },
        });
        if (!isTrialLive()) {
          sync();
          return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
        }
        if (!res.ok && isFatalDeskCode(res.code)) {
          reset();
          return { ok: false, code: res.code, transient: false };
        }
        return res;
      },
    });
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    const prevExamples = examplesCtl;
    examplesCtl = null;
    detachNode(root);
    curStamp = '';
    root = null;
    controls = [];
    runBtn = null;
    cancelBtn = null;
    guardBtn = null;
    curVer = undefined;
    prevExamples?.reset?.();
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !canShow(st)) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      reset();
      curVer = st.version;
      build(st);
    }
    if (!root || curStamp !== st.stamp) {
      reset();
      build(st);
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
    examplesCtl?.update?.();
  }

  function sync() {
    const st = readState();
    if (!st.active || !canShow(st)) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
    examplesCtl?.update?.();
  }

  return {
    mount,
    sync,
    reset,
    dispose() {
      host = null;
      reset();
    },
  };
}

export function createPaidDesk({ doc, api, get, formatReuseLine } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, clear() {}, onErased() {}, reset() {}, dispose() {} };
  }

  let paidEpoch = 0, quoteSeq = 0, deskSeq = 0, draftSeq = 0;
  let paidKey = '', paidRoot = null, reuseEl = null;
  let quoteBusy = false, deskBusy = '';
  let quoteControls = [], copyButtons = [], boardControls = [];
  let quoteCancelBtn = null, boardCancelBtn = null;
  let reloadFn = null, eraseHandlerFn = null, paidHost = null, journeyCtl = null;
  const triggerReload = () => {
    if (reloadFn && paidRoot) reloadFn();
  };

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function canShowPaid(st) {
    return Boolean(
      st &&
      st.active &&
      st.stamp &&
      st.versionMatch &&
      !st.syncing &&
      st.canUseJob &&
      st.phase === 'paid' &&
      !st.needsSetup &&
      !st.refundReceipt &&
      !st.refundStatus &&
      st.firstJob &&
      typeof st.firstJob === 'object',
    );
  }

  function makeKey(st) {
    return `${st.stamp}|${String(st.version)}|${st.orderRef || ''}`;
  }

  // 방금 비운 가격표(되돌리기용). 다른 화면에 다녀오면 거래 화면이 새로 지어지므로 여기서 계정과 주문에 묶어 들고 있는다.
  // 화면을 접는 동안에는 계정과 주문이 빈 값으로 오니, 다른 값이 온 때만 버린다. 사업 정보를 고쳐 판 번호만 바뀐 때도 남긴다
  let wipedRates = { stamp: '', orderRef: '', value: null };
  function bindWipedRates(st) {
    if (!st.stamp) return;
    if (st.stamp === wipedRates.stamp && (!st.orderRef || st.orderRef === wipedRates.orderRef)) return;
    wipedRates = { stamp: st.stamp, orderRef: st.orderRef || '', value: null };
  }

  let initLoading = false;

  function syncAllControls(st = readState()) {
    if (initLoading && deskBusy !== 'list') initLoading = false;
    const valid = Boolean(st.active && canShowPaid(st) && makeKey(st) === paidKey && paidRoot);
    const qDis = !valid || quoteBusy || initLoading;
    quoteControls.forEach((c) => {
      if (c) c.disabled = qDis;
    });
    copyButtons.forEach((b) => {
      if (b) b.disabled = !valid;
    });
    if (quoteCancelBtn) {
      quoteCancelBtn.hidden = !quoteBusy;
      quoteCancelBtn.disabled = !valid || !quoteBusy;
    }
    const bDis = !valid || Boolean(deskBusy);
    boardControls.forEach((c) => {
      if (c) c.disabled = bDis;
    });
    if (boardCancelBtn) {
      boardCancelBtn.hidden = !deskBusy;
      boardCancelBtn.disabled = !valid || !deskBusy;
    }
  }

  function clear() {
    paidEpoch += 1;
    quoteSeq += 1;
    deskSeq += 1;
    draftSeq += 1;
    quoteBusy = false;
    deskBusy = '';
    const prevJourney = journeyCtl;
    journeyCtl = null;
    detachNode(paidRoot);
    paidKey = '';
    paidRoot = null;
    reuseEl = null;
    quoteControls = [];
    copyButtons = [];
    boardControls = [];
    quoteCancelBtn = null;
    boardCancelBtn = null;
    reloadFn = null;
    eraseHandlerFn = null;
    if (paidReloadByApi.get(api) === triggerReload) paidReloadByApi.delete(api);
    pruneSetupUnitMemo(doc, readState());
    prevJourney?.reset?.();
  }

  function build(st) {
    ensurePracticeStyle(doc);
    const fj = st.firstJob || {};
    const initBrand = pickSafeText64(fj.brand);
    const initProd = pickSafeText64(fj.product);
    const rawProdTrim = typeof fj.product === 'string' ? fj.product.trim() : '';
    const initTarget = cleanServerLine(fj.target, 64);
    const initIndustry = cleanServerLine(fj.industry, 64);
    const rawPriceClean = typeof fj.price === 'number' && Number.isFinite(fj.price)
      ? String(fj.price)
      : typeof fj.price === 'string'
        ? stripBrokenSurrogates(fj.price.replace(SINGLE_INVIS_G, ' ')).trim()
        : '';
    const rawPriceLabel = rawPriceClean.length > 64 ? `${cleanServerLine(rawPriceClean, 64)}…` : rawPriceClean;
    const autoPrice = parseSingleWonPrice(fj.price);
    const initSpec = matchIndustrySpec(initIndustry);
    const importedUnit = resolveSetupUnit(doc, st);
    const initUnit = importedUnit || (initSpec ? initSpec.unit : '');

    const myEpoch = ++paidEpoch;
    const myKey = makeKey(st);
    const dirtyFields = new Set();
    let prefApplied = false;
    let lastQuoteRes = null;
    let deskRecord = null;
    let listLoaded = false;
    let listLoadError = '';
    let paidBooted = false;
    // 지금 초안을 만들 때 대조한 가격표. 장부를 읽지 못한 채 만든 초안은 가격표 없이 계산했으니 빈 표로 적고 그 사실(unread)을 남긴다
    let draftRates = null;
    const ratesSigOf = (rec) => JSON.stringify(rec && Array.isArray(rec.rates) ? rec.rates : []);
    let journeyWriteBusy = 0;
    let journeyWriteGen = 0;
    let unitNoticeActive = Boolean(importedUnit);
    let lastAutoGuideText = '';

    const box = el(doc, 'div', 'sst-box');
    box.setAttribute('data-outcome', 'paid');
    box.setAttribute('data-desk', 'paid-panel');
    const myStamp = st.stamp;
    const myVer = st.version;
    const myOrder = st.orderRef;
    const isPaidLive = () => {
      const cur = readState();
      return Boolean(
        myEpoch === paidEpoch &&
        paidRoot === box &&
        paidKey === myKey &&
        cur &&
        cur.active &&
        canShowPaid(cur) &&
        cur.stamp === myStamp &&
        cur.version === myVer &&
        cur.orderRef === myOrder &&
        makeKey(cur) === myKey,
      );
    };

    const head = el(doc, 'div', 'sst-line');
    head.appendChild(el(doc, 'strong', '', '내 사업 첫 업무 초안'));
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '본인 주문과 이 기기에 저장된 사업 정보에 신규 문의와 진행 조건을 더해 맞춤 견적, 고객 답장, 상품 소개 초안을 만듭니다. 문의 원문과 초안은 저장하거나 외부로 보내지 않으니 확인 후 직접 복사해 사용해 주세요.',
      ),
    );
    head.appendChild(el(doc, 'p', 'sdz-note', '계정이나 주문, 사업 정보가 바뀌면 이전 초안을 즉시 비웁니다.'));
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        `비어 있거나 미확정인 항목은 ${MISSING}로 표시하며 조건이 모두 확인되었을 때만 금액을 약속합니다.`,
      ),
    );
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        `사업 정보 기준 업종은 ${initIndustry || MISSING}, 주요 고객층은 ${initTarget || MISSING}, 등록 가격은 ${rawPriceLabel || MISSING}입니다.`,
      ),
    );
    const reuseText = typeof formatReuseLine === 'function'
      ? formatReuseLine(st.days)
      : '7일과 30일 셀프 점검 재방문 때도 저장된 사업 정보로 초안을 다시 만들 수 있습니다.';
    reuseEl = el(doc, 'p', 'sdz-note sst-fb', reuseText);
    head.appendChild(reuseEl);

    if (!initProd) {
      head.appendChild(
        el(
          doc,
          'p',
          'sdz-note sst-fb',
          rawProdTrim
            ? (rawProdTrim.length > 64
                ? '등록된 상품명이 64자를 넘어 잘라서 자동 채우지 않았습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.'
                : '등록된 상품명에 줄바꿈이나 제어 문자가 있어 자동 채우지 않았습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.')
            : '등록된 상품명이 없어 상품명 칸을 비워 두었습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.',
        ),
      );
    }
    if (autoPrice === null) {
      head.appendChild(
        el(
          doc,
          'p',
          'sdz-note sst-fb',
          rawPriceLabel
            ? '등록 가격이 협의 또는 범위형이거나 단일 원화 정가로 확인되지 않아 단가 칸을 비워 두었습니다. 정가 단가를 입력하거나 미확정 확인 질문 초안을 생성해 보세요.'
            : '등록된 단가 정보가 없어 단가 칸을 비워 두었습니다. 원 단위 정수 단가를 입력하거나 미확정 확인 질문 초안을 생성해 보세요.',
        ),
      );
    }
    box.appendChild(head);

    const industryOpts = [['', '미분류 직접 확인']];
    if (initIndustry && !INDUSTRY_SPECS.some((sp) => sp.industry === initIndustry)) {
      industryOpts.push([initIndustry, `${initIndustry} (등록 업종)`]);
    }
    INDUSTRY_SPECS.forEach((sp) => {
      industryOpts.push([sp.industry, `${sp.industry} (권장 단위 ${sp.unit})`]);
    });

    const grid = el(doc, 'div', 'sst-grid');
    const fInd = makeSelect(doc, { label: '업종', deskId: 'paid-industry', options: industryOpts, initVal: initIndustry });
    const fProd = makeTextInput(doc, {
      label: '상품명',
      help: '1자부터 64자까지',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-product',
      initVal: initProd,
    });
    const fPrice = makeTextInput(doc, {
      label: '단가(원)',
      help: '1원부터 10억원까지 정수, 미확정 시 빈칸',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-unit',
      initVal: autoPrice !== null ? String(autoPrice) : '',
    });
    const fQty = makeTextInput(doc, {
      label: '수량',
      help: '1부터 1000까지 정수, 비우면 문의 원문에서 확인',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-qty',
      initVal: '',
    });
    const fMeasure = makeTextInput(doc, {
      label: '직접 단위',
      help: '비우면 업종 자동 또는 1자부터 8자까지',
      maxLen: 8,
      numeric: false,
      deskId: 'paid-unit',
      initVal: initUnit,
    });
    const fTone = makeSelect(doc, { label: '답장 말투', deskId: 'paid-tone', options: TONE_OPTIONS, initVal: 'polite' });
    const fBrand = makeTextInput(doc, {
      label: '상호(선택)',
      help: '64자 이내',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-brand',
      initVal: initBrand,
    });
    const fTerms = makeTextInput(doc, {
      label: '진행 조건(선택)',
      help: '납품 범위, 수정 횟수, 일정 조건 등 240자 이내',
      maxLen: 240,
      numeric: false,
      deskId: 'paid-terms',
      initVal: '',
    });

    grid.appendChild(fInd.wrap);
    grid.appendChild(fProd.wrap);
    grid.appendChild(fPrice.wrap);
    grid.appendChild(fQty.wrap);
    grid.appendChild(fMeasure.wrap);
    grid.appendChild(fTone.wrap);
    grid.appendChild(fBrand.wrap);
    grid.appendChild(fTerms.wrap);
    box.appendChild(grid);

    const fInquiry = makeTextArea(doc, {
      label: '받은 고객 문의 원문(선택)',
      help: '1200자 이하, 원문만으로 수량과 일정 요청을 확인하며 저장하지 않음',
      maxLen: 1200,
      rows: 3,
      deskId: 'paid-inquiry',
      placeholder: '고객에게 받은 메시지나 문의 글을 붙여넣으면 수량과 요청 일정, 수정 조건을 분석합니다',
    });
    box.appendChild(fInquiry.wrap);

    const act = el(doc, 'div', 'sst-act');
    const actRow = el(doc, 'div', 'sdz-actions');
    const runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.inquiryDraft.buttons.generate);
    runBtn.type = 'button';
    runBtn.setAttribute('type', 'button');
    runBtn.setAttribute('data-job-run', '');
    runBtn.setAttribute('data-desk', 'paid-quote-run');

    quoteCancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    quoteCancelBtn.type = 'button';
    quoteCancelBtn.setAttribute('type', 'button');
    quoteCancelBtn.setAttribute('data-desk', 'paid-quote-cancel');
    quoteCancelBtn.hidden = true;

    actRow.appendChild(runBtn);
    actRow.appendChild(quoteCancelBtn);
    act.appendChild(actRow);

    const quoteHintEl = el(doc, 'p', 'sdz-note sst-fb', '');
    quoteHintEl.hidden = true;
    quoteHintEl.setAttribute('data-desk', 'paid-quote-hint');
    act.appendChild(quoteHintEl);
    box.appendChild(act);

    const resultEl = el(doc, 'div', 'sst-act');
    resultEl.setAttribute('data-job-result', '');
    resultEl.setAttribute('data-desk', 'paid-quote-result');
    resultEl.setAttribute('role', 'status');
    resultEl.setAttribute('aria-live', 'polite');
    box.appendChild(resultEl);

    const journeyHost = el(doc, 'div');
    journeyHost.setAttribute('data-desk', 'paid-journey-host');
    box.appendChild(journeyHost);

    let initialPendingActive = false;
    let initialPendingLead = null;
    let initialPendingSeq = 0;
    let initialPendingText = '';
    const pickResultLead = () =>
      resultEl.firstChild || resultEl.children?.[0] || resultEl.childNodes?.[0] || null;
    const clearInitialPendingState = () => {
      initialPendingActive = false;
      initialPendingLead = null;
    };
    const isInitialPendingVisible = () =>
      Boolean(
        initialPendingActive &&
          resultEl &&
          !resultEl.hidden &&
          !quoteBusy &&
          !lastQuoteRes &&
          copyButtons.length === 0 &&
          draftSeq === initialPendingSeq &&
          resultEl.textContent === initialPendingText &&
          (!initialPendingLead || pickResultLead() === initialPendingLead),
      );

    const renderInitialPendingResult = () => {
      draftSeq += 1;
      copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = false;
      const leadEl = el(doc, 'strong', '', `예상 합계 금액 ${MISSING}`);
      resultEl.appendChild(leadEl);
      resultEl.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          `수량이나 받은 문의 원문을 입력한 뒤 초안 만들기를 눌러 주세요. 미확정 항목은 ${MISSING}로 남겨 두며 확정 전에는 금액을 약속하지 않습니다.`,
        ),
      );
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
      initialPendingActive = true;
      initialPendingLead = pickResultLead() === leadEl ? leadEl : null;
      initialPendingSeq = draftSeq;
      initialPendingText = resultEl.textContent;
    };

    const renderQuoteResponse = (d) => {
      clearInitialPendingState();
      const myDraftSeq = ++draftSeq;
      lastQuoteRes = d;
      copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = false;

      const isReady = d.ready === true && typeof d.total === 'number' && Number.isFinite(d.total);
      const unitStr = typeof d.unit === 'string' ? cleanServerLine(d.unit, 16) : '';
      const priceDisp = typeof d.price === 'number' && Number.isFinite(d.price) ? `${fmtWon(d.price)}원` : MISSING;
      const qtyDisp = typeof d.qty === 'number' && Number.isFinite(d.qty) ? `${fmtWon(d.qty)}${unitStr}` : MISSING;

      const sumLine = el(
        doc,
        'strong',
        '',
        isReady
          ? `예상 합계 금액 ${fmtWon(d.total)}원 (기준 단가 ${priceDisp}, 수량 ${qtyDisp})`
          : `예상 합계 금액 ${MISSING} (기준 단가 ${priceDisp}, 수량 ${qtyDisp})`,
      );
      sumLine.setAttribute('data-desk', 'quote-summary');
      resultEl.appendChild(sumLine);

      const metaBits = [];
      if (typeof d.label === 'string' && d.label.trim()) metaBits.push(cleanServerLine(d.label, 48));
      if (unitStr) metaBits.push(`적용 단위 ${unitStr}`);
      if (typeof d.date === 'string' && d.date.trim()) {
        metaBits.push(`요청 희망일 ${cleanServerLine(d.date, 32)} (일정 확정 전 확인 필요)`);
      }
      if (typeof d.revisions === 'number' && Number.isFinite(d.revisions)) {
        metaBits.push(`확인된 수정 횟수 ${d.revisions}회`);
      }
      if (metaBits.length) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', metaBits.join(', ')));
      }

      if (!isReady) {
        const unconf = el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.unconfirmedNotice);
        unconf.setAttribute('data-tone', 'err');
        resultEl.appendChild(unconf);
      }

      if (Array.isArray(d.flags) && d.flags.length > 0) {
        const flagWrap = el(doc, 'div', 'sst-box');
        flagWrap.setAttribute('data-desk', 'quote-flags');
        flagWrap.appendChild(el(doc, 'strong', '', '확인이 필요한 원인'));
        d.flags.forEach((rawFlag) => {
          const txt = typeof rawFlag === 'string' ? stripBrokenSurrogates(rawFlag).trim() : '';
          if (txt) {
            const p = el(doc, 'p', 'sdz-note sst-fb', txt);
            p.setAttribute('data-tone', 'err');
            flagWrap.appendChild(p);
          }
        });
        flagWrap.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.priceGuardNotice));
        resultEl.appendChild(flagWrap);
      }

      const canCopyNow = () => {
        const cur = readState();
        return Boolean(
          myEpoch === paidEpoch &&
          myDraftSeq === draftSeq &&
          box.parentNode &&
          box.isConnected !== false &&
          cur.active &&
          canShowPaid(cur) &&
          makeKey(cur) === myKey,
        );
      };

      if (Array.isArray(d.questions) && d.questions.length > 0) {
        const qLines = d.questions
          .map((q) => (typeof q === 'string' ? stripBrokenSurrogates(q).trim() : ''))
          .filter(Boolean);
        if (qLines.length) {
          const qCard = createCopyCard(doc, {
            title: '고객에게 보낼 확인 질문',
            bodyText: qLines.join('\n'),
            btnLabel: '확인 질문 복사',
            jobCopyKind: '',
            deskKind: 'questions',
            canCopyNow,
            onStale: () => sync(),
          });
          copyButtons.push(qCard.btn);
          resultEl.appendChild(qCard.card);
        }
      }

      const canFillQty = !fQty.inp.value.trim() && typeof d.qty === 'number' && Number.isSafeInteger(d.qty) && d.qty >= 1 && d.qty <= 1000;
      const canFillUnit = !fMeasure.inp.value.trim() && Boolean(unitStr) && /^[A-Za-z가-힣]{1,8}$/.test(unitStr);
      if (canFillQty || canFillUnit) {
        const fillRow = el(doc, 'div', 'sdz-actions');
        const fillBtn = el(doc, 'button', 'sdz-btn', '확인된 수량과 단위 입력칸에 채우기');
        fillBtn.type = 'button';
        fillBtn.setAttribute('type', 'button');
        fillBtn.setAttribute('data-desk', 'apply-detected');
        const fillNote = el(doc, 'p', 'sdz-note sst-fb', '');
        fillNote.hidden = true;
        fillBtn.addEventListener('click', () => {
          if (!canCopyNow()) {
            sync();
            return;
          }
          if (canFillQty) {
            fQty.inp.value = String(d.qty);
            dirtyFields.add('qty');
          }
          if (canFillUnit) {
            fMeasure.inp.value = unitStr;
            dirtyFields.add('unit');
          }
          fillBtn.hidden = true;
          fillNote.hidden = false;
          fillNote.setAttribute('data-tone', 'ok');
          fillNote.textContent = '문의에서 확인된 수량과 단위를 입력칸에 반영했습니다. 등록 단가는 문의 금액으로 덮어쓰지 않고 그대로 유지했습니다.';
        });
        copyButtons.push(fillBtn);
        fillRow.appendChild(fillBtn);
        resultEl.appendChild(fillRow);
        resultEl.appendChild(fillNote);
      }

      const draftEntries = [
        ['quote', '견적 초안', typeof d.quote === 'string' && d.quote.trim() ? stripBrokenSurrogates(d.quote.trim()) : MISSING, '견적 복사'],
        ['reply', '고객 답장 초안', typeof d.reply === 'string' && d.reply.trim() ? stripBrokenSurrogates(d.reply.trim()) : MISSING, '고객 답장 복사'],
        ['intro', '상품 소개 초안', typeof d.intro === 'string' && d.intro.trim() ? stripBrokenSurrogates(d.intro.trim()) : MISSING, '소개 글 복사'],
      ];
      const unconfirmedDraft =
        d.ready === false ||
        d.confirmed === false ||
        d.unitConfirmed === false ||
        d.qtyConfirmed === false ||
        d.quantityConfirmed === false ||
        d.needsClarification === true ||
        Boolean(typeof d.clarification === 'string' && d.clarification.trim()) ||
        (draftEntries[0][2] !== MISSING && draftEntries[0][2] === draftEntries[2][2]);
      if (unconfirmedDraft && draftEntries[1][2] === MISSING) {
        const clarifyTxt =
          typeof d.clarification === 'string' && d.clarification.trim()
            ? stripBrokenSurrogates(d.clarification.trim())
            : draftEntries[0][2];
        if (clarifyTxt !== MISSING) draftEntries[1][2] = clarifyTxt;
      }
      if (unconfirmedDraft && draftEntries[0][2] !== MISSING && draftEntries[0][2] !== draftEntries[1][2]) {
        const quoteHoldEl = el(doc, 'p', 'sdz-note', draftEntries[0][2]);
        quoteHoldEl.setAttribute('data-desk', 'quote-hold-note');
        quoteHoldEl.setAttribute?.('style', 'white-space:pre-line');
        resultEl.appendChild(quoteHoldEl);
      }
      (unconfirmedDraft ? [draftEntries[1]] : draftEntries).forEach(([kind, title, text, label]) => {
        const built = createCopyCard(doc, {
          title,
          bodyText: text,
          btnLabel: label,
          jobCopyKind: kind,
          deskKind: kind,
          canCopyNow,
          onStale: () => sync(),
        });
        copyButtons.push(built.btn);
        resultEl.appendChild(built.card);
      });

      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
      syncAllControls();
    };

    const invalidatePaidDraft = () => {
      clearInitialPendingState();
      if (quoteBusy) {
        quoteSeq += 1;
        quoteBusy = false;
        syncAllControls();
      }
      lastQuoteRes = null;
      draftRates = null;
      draftSeq += 1;
      copyButtons.forEach((b) => {
        if (b) b.disabled = true;
      });
      copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = true;
      quoteHintEl.hidden = false;
      quoteHintEl.textContent = '입력값이 수정되어 이전 초안을 숨겼습니다. 초안 만들기를 눌러 최신 결과를 확인해 주세요.';
    };

    const memBox = el(doc, 'div', 'sst-box');
    memBox.setAttribute('data-desk', 'memory-panel');
    memBox.appendChild(el(doc, 'strong', '', '현재 사업 기준 기억'));
    memBox.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.businessMemory.guide));

    const memConflictEl = el(doc, 'p', 'sdz-note sst-fb', '');
    memConflictEl.hidden = true;
    memConflictEl.setAttribute('data-tone', 'err');
    memConflictEl.setAttribute('data-desk', 'memory-conflict');
    memBox.appendChild(memConflictEl);

    const memStateEl = el(doc, 'p', 'sdz-note sst-fb', '기억된 사업 기준을 확인하고 있습니다.');
    memStateEl.setAttribute('data-desk', 'memory-state');
    memBox.appendChild(memStateEl);

    const memConsentId = nextDeskId('mc');
    const memConsentRow = el(doc, 'label', 'sst-check');
    memConsentRow.setAttribute('for', memConsentId);
    const memConsentChk = el(doc, 'input');
    memConsentChk.type = 'checkbox';
    memConsentChk.setAttribute('type', 'checkbox');
    memConsentChk.id = memConsentId;
    memConsentChk.setAttribute('id', memConsentId);
    memConsentChk.setAttribute('data-desk', 'memory-consent');
    memConsentRow.appendChild(memConsentChk);
    memConsentRow.appendChild(el(doc, 'span', '', '현재 사업과 주문의 기준 상품에 단가, 단위, 말투, 진행 조건을 이 기기에 저장하는 데 동의합니다.'));
    memBox.appendChild(memConsentRow);

    const memActRow = el(doc, 'div', 'sdz-actions');
    const learnBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.businessMemory.buttons.remember);
    learnBtn.type = 'button';
    learnBtn.setAttribute('type', 'button');
    learnBtn.setAttribute('data-desk', 'memory-learn');

    const forgetBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.businessMemory.buttons.forget);
    forgetBtn.type = 'button';
    forgetBtn.setAttribute('type', 'button');
    forgetBtn.setAttribute('data-desk', 'memory-forget');

    boardCancelBtn = el(doc, 'button', 'sdz-btn', '작업 취소');
    boardCancelBtn.type = 'button';
    boardCancelBtn.setAttribute('type', 'button');
    boardCancelBtn.setAttribute('data-desk', 'desk-cancel');
    boardCancelBtn.hidden = true;

    memActRow.appendChild(learnBtn);
    memActRow.appendChild(forgetBtn);
    memActRow.appendChild(boardCancelBtn);
    memBox.appendChild(memActRow);

    const boardStatusEl = el(doc, 'p', 'sdz-note sst-fb', '');
    boardStatusEl.hidden = true;
    boardStatusEl.setAttribute('role', 'status');
    boardStatusEl.setAttribute('aria-live', 'polite');
    boardStatusEl.setAttribute('data-desk', 'board-status');
    memBox.appendChild(boardStatusEl);
    box.appendChild(memBox);

    const taskSec = el(doc, 'details', 'sst-box sst-desk-fold');
    taskSec.open = true;
    taskSec.setAttribute?.('open', '');
    taskSec.setAttribute('data-desk', 'task-section');
    const taskSum = el(doc, 'summary');
    taskSum.appendChild(el(doc, 'span', '', '미처리 문의와 일정 관리'));
    const taskBadge = el(doc, 'span', 'sst-pill', '조회 대기');
    taskBadge.setAttribute('data-desk', 'task-badge');
    taskSum.appendChild(taskBadge);
    taskSec.appendChild(taskSum);

    const taskBody = el(doc, 'div', 'sst-fold-body');
    taskBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.taskBoard.guide} ${NEON_COPY.taskBoard.completeNotice}`));
    const taskSummaryEl = el(doc, 'p', 'sdz-note sst-fb', '할 일 목록을 확인하고 있습니다.');
    taskSummaryEl.setAttribute('data-desk', 'task-summary');
    taskBody.appendChild(taskSummaryEl);

    const initToday = getTodayKst();
    const taskGrid = el(doc, 'div', 'sst-grid');
    const fTaskTitle = makeTextInput(doc, {
      label: '작업 제목',
      help: '64자 이내 직접 지정, 문의 원문 금지',
      maxLen: 64,
      numeric: false,
      deskId: 'task-title',
      initVal: '',
    });
    const fTaskKind = makeSelect(doc, {
      label: '업무 분류',
      deskId: 'task-kind',
      options: TASK_KINDS,
      initVal: 'inquiry',
    });
    const fTaskDue = makeTextInput(doc, {
      label: '확인 기한',
      help: '오늘부터 1년 이내',
      maxLen: 10,
      numeric: false,
      deskId: 'task-due',
      initVal: initToday,
      inputType: 'date',
    });
    fTaskDue.inp.min = initToday;
    fTaskDue.inp.max = addOneYearIso(initToday);
    fTaskDue.inp.setAttribute?.('min', initToday);
    fTaskDue.inp.setAttribute?.('max', addOneYearIso(initToday));

    taskGrid.appendChild(fTaskTitle.wrap);
    taskGrid.appendChild(fTaskKind.wrap);
    taskGrid.appendChild(fTaskDue.wrap);
    taskBody.appendChild(taskGrid);

    const taskAddRow = el(doc, 'div', 'sdz-actions');
    const taskAddBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.taskBoard.buttons.addTask);
    taskAddBtn.type = 'button';
    taskAddBtn.setAttribute('type', 'button');
    taskAddBtn.setAttribute('data-desk', 'task-add');
    taskAddRow.appendChild(taskAddBtn);
    taskBody.appendChild(taskAddRow);

    const taskFeedbackEl = el(doc, 'p', 'sdz-note sst-fb', '');
    taskFeedbackEl.hidden = true;
    taskFeedbackEl.setAttribute('role', 'status');
    taskFeedbackEl.setAttribute('aria-live', 'polite');
    taskFeedbackEl.setAttribute('data-desk', 'task-feedback');
    taskBody.appendChild(taskFeedbackEl);

    const taskListEl = el(doc, 'div', 'sst-task-list');
    taskListEl.setAttribute('data-desk', 'task-list');
    taskBody.appendChild(taskListEl);
    taskSec.appendChild(taskBody);

    const reportSec = el(doc, 'details', 'sst-box sst-desk-fold');
    reportSec.open = false;
    reportSec.setAttribute('data-desk', 'report-section');
    const reportSum = el(doc, 'summary');
    reportSum.appendChild(el(doc, 'span', '', NEON_COPY.monthlyReport.buttons.viewReport));
    const reportBadge = el(doc, 'span', 'sst-pill', '집계 대기');
    reportBadge.setAttribute('data-desk', 'report-badge');
    reportSum.appendChild(reportBadge);
    reportSec.appendChild(reportSum);

    const reportBody = el(doc, 'div', 'sst-fold-body');
    reportBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.monthlyReport.guide} ${NEON_COPY.monthlyReport.sampleNotice}`));
    const reportDetailEl = el(doc, 'div', 'sst-act');
    reportDetailEl.setAttribute('data-desk', 'report-detail');
    reportBody.appendChild(reportDetailEl);
    reportSec.appendChild(reportBody);

    const checkSec = el(doc, 'details', 'sst-box sst-desk-fold');
    checkSec.open = false;
    checkSec.setAttribute('data-desk', 'check-section');
    const checkSum = el(doc, 'summary');
    checkSum.appendChild(el(doc, 'span', '', '필수 항목과 상태 점검'));
    checkSum.appendChild(el(doc, 'span', 'sst-pill', '읽기 전용'));
    checkSec.appendChild(checkSum);

    const checkBody = el(doc, 'div', 'sst-fold-body');
    checkBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.selfCheck.guide} ${NEON_COPY.selfCheck.monitorNotice}`));
    const checkActRow = el(doc, 'div', 'sdz-actions');
    const runCheckBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.runCheck);
    runCheckBtn.type = 'button';
    runCheckBtn.setAttribute('type', 'button');
    runCheckBtn.setAttribute('data-desk', 'self-check-run');

    const reloadDeskBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.recheck);
    reloadDeskBtn.type = 'button';
    reloadDeskBtn.setAttribute('type', 'button');
    reloadDeskBtn.setAttribute('data-desk', 'desk-reload');

    checkActRow.appendChild(runCheckBtn);
    checkActRow.appendChild(reloadDeskBtn);
    checkBody.appendChild(checkActRow);

    const checkResultEl = el(doc, 'div', 'sst-act');
    checkResultEl.setAttribute('data-desk', 'self-check-result');
    checkResultEl.setAttribute('role', 'status');
    checkResultEl.setAttribute('aria-live', 'polite');
    checkBody.appendChild(checkResultEl);
    checkSec.appendChild(checkBody);

    const foldGroup = [taskSec, reportSec, checkSec];
    foldGroup.forEach((sec) => {
      sec.addEventListener?.('toggle', () => {
        if (!sec.open) return;
        foldGroup.forEach((other) => {
          if (other !== sec && other.open) other.open = false;
        });
      });
      box.appendChild(sec);
    });

    const setBoardStatus = (tone, text) => {
      boardStatusEl.hidden = !text;
      boardStatusEl.textContent = text || '';
      if (tone) boardStatusEl.setAttribute('data-tone', tone);
      else boardStatusEl.removeAttribute?.('data-tone');
    };

    const setTaskFeedback = (tone, text) => {
      taskFeedbackEl.hidden = !text;
      taskFeedbackEl.textContent = text || '';
      if (tone) taskFeedbackEl.setAttribute('data-tone', tone);
      else taskFeedbackEl.removeAttribute?.('data-tone');
    };

    let dynamicTaskControls = [];
    const rebuildBoardControls = () => {
      boardControls = [
        memConsentChk,
        learnBtn,
        forgetBtn,
        fTaskTitle.inp,
        fTaskKind.sel,
        fTaskDue.inp,
        taskAddBtn,
        runCheckBtn,
        reloadDeskBtn,
        ...dynamicTaskControls,
      ];
      syncAllControls();
    };

    const VALID_TASK_KINDS = new Set(['quote', 'inquiry', 'delivery']);
    const VALID_TASK_STAGES = new Set(['today', 'later', 'overdue', 'soon']);
    const isValidDeskRecord = (rec) => {
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
      if (typeof rec.rev !== 'string' || (rec.rev !== '0' && !/^[0-9a-f]{32}$/i.test(rec.rev))) return false;
      if (typeof rec.today !== 'string' || !isValidIsoDate(rec.today)) return false;
      if (!Array.isArray(rec.tasks)) return false;
      for (const t of rec.tasks) {
        if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
        if (typeof t.id !== 'string' || !t.id.trim()) return false;
        if (typeof t.title !== 'string' || !cleanServerLine(t.title, 64)) return false;
        if (typeof t.due !== 'string' || !isValidIsoDate(t.due)) return false;
        if (!VALID_TASK_KINDS.has(t.kind) || !VALID_TASK_STAGES.has(t.stage)) return false;
      }
      if (typeof rec.changed !== 'boolean') return false;
      if (rec.preference !== null && (typeof rec.preference !== 'object' || Array.isArray(rec.preference))) return false;
      if (typeof rec.month !== 'string' || !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(rec.month)) return false;
      if (!Number.isInteger(rec.completed) || rec.completed < 0) return false;
      if (!Number.isInteger(rec.samples) || rec.samples < 0) return false;
      if (typeof rec.savedMinutes !== 'number' || !Number.isFinite(rec.savedMinutes)) return false;
      return true;
    };
    const taskTimeCache = new Map();

    const renderDeskRecordView = () => {
      dynamicTaskControls = [];
      for (const entry of taskTimeCache.values()) {
        entry.timeBox.parentNode?.removeChild?.(entry.timeBox);
      }
      clearNode(taskListEl);
      clearNode(reportDetailEl);

      if (!listLoaded || !isValidDeskRecord(deskRecord)) {
        if (listLoaded || deskRecord) {
          listLoaded = false;
          deskRecord = null;
          if (!listLoadError) listLoadError = mapDeskError('', 'list');
        }
        const msg = listLoadError || '기기 기록을 아직 불러오지 못했습니다. 상태 다시 조회를 눌러 확인해 주세요.';
        memStateEl.textContent = msg;
        taskBadge.textContent = listLoadError ? '조회 실패' : '조회 대기';
        taskSummaryEl.textContent = msg;
        if (!listLoaded && listLoadError) {
          const retryRow = el(doc, 'div', 'sdz-actions');
          const retryBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.recheck);
          retryBtn.type = 'button';
          retryBtn.setAttribute('type', 'button');
          retryBtn.setAttribute('data-desk', 'task-retry-load');
          retryBtn.addEventListener('click', () => {
            loadList(false, false);
          });
          dynamicTaskControls.push(retryBtn);
          retryRow.appendChild(retryBtn);
          taskListEl.appendChild(retryRow);
        }
        reportBadge.textContent = listLoadError ? '조회 실패' : '집계 대기';
        reportDetailEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', msg));
        rebuildBoardControls();
        if (isPaidLive()) journeyCtl?.update?.();
        return;
      }

      const rec = deskRecord;
      memConflictEl.hidden = !rec.changed;
      memConflictEl.textContent = rec.changed ? NEON_COPY.businessMemory.conflictNotice : '';

      if (rec.preference && typeof rec.preference === 'object') {
        const pf = rec.preference;
        const toneTxt = (TONE_OPTIONS.find((t) => t[0] === pf.tone) || ['', '기본 말투'])[1];
        const pTxt = typeof pf.price === 'number' ? `${fmtWon(pf.price)}원` : MISSING;
        const uTxt = cleanServerLine(pf.unit, 16) || MISSING;
        const tmTxt = cleanServerLine(pf.terms, 80);
        memStateEl.textContent = rec.changed
          ? `이전 기준(단가 ${pTxt}, 단위 ${uTxt})은 사업 정보 변경으로 자동 적용이 중지되었습니다.`
          : `기억된 기준은 단가 ${pTxt}, 단위 ${uTxt}, ${toneTxt}${tmTxt ? `, 조건 「${tmTxt}」` : ''}입니다.`;
      } else if (rec.changed) {
        memStateEl.textContent = '이전 사업 기준이 기기에 남아 있으나 사업 정보 변경으로 자동 적용이 중지되었습니다. 동의 후 이 사업 기준 기억하기를 누르면 새 기준으로 저장됩니다.';
      } else {
        memStateEl.textContent = '현재 기억된 사업 기준이 없습니다. 동의 후 이 사업 기준 기억하기를 누르면 다음 방문 때 자동 반영됩니다.';
      }

      if (isValidIsoDate(rec.today)) {
        const maxDue = addOneYearIso(rec.today);
        fTaskDue.inp.min = rec.today;
        fTaskDue.inp.max = maxDue;
        fTaskDue.inp.setAttribute?.('min', rec.today);
        fTaskDue.inp.setAttribute?.('max', maxDue);
        if (!fTaskDue.inp.value || fTaskDue.inp.value < rec.today) {
          fTaskDue.inp.value = rec.today;
        }
      }

      const activeTaskIds = new Set(rec.tasks.map((t) => t.id));
      for (const cachedId of taskTimeCache.keys()) {
        if (!activeTaskIds.has(cachedId)) taskTimeCache.delete(cachedId);
      }
      const mountedTimeIds = new Set();
      const sortedTasks = [...rec.tasks].sort((a, b) => {
        const sa = TASK_STAGE_ORDER[a?.stage] ?? 9;
        const sb = TASK_STAGE_ORDER[b?.stage] ?? 9;
        if (sa !== sb) return sa - sb;
        const da = String(a?.due || '');
        const db = String(b?.due || '');
        return da < db ? -1 : da > db ? 1 : 0;
      });

      let overdueCnt = 0;
      let todayCnt = 0;
      let soonCnt = 0;
      sortedTasks.forEach((t) => {
        if (t?.stage === 'overdue') overdueCnt += 1;
        else if (t?.stage === 'today') todayCnt += 1;
        else if (t?.stage === 'soon') soonCnt += 1;
      });

      taskBadge.textContent = `오늘 ${todayCnt}건, 지남 ${overdueCnt}건`;
      taskSummaryEl.textContent = `오늘 남은 일 ${todayCnt}건, 기한 지난 일 ${overdueCnt}건, 임박 일정 ${soonCnt}건, 전체 남은 일 ${sortedTasks.length}건입니다. 회신이나 계약 완료 여부는 단정하지 않고 직접 확인 후 종료합니다.`;

      if (!sortedTasks.length) {
        taskListEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '현재 등록된 미처리 할 일이 없습니다. 필요한 문의 후속이나 납기 일정을 등록해 두세요.'));
      } else {
        sortedTasks.forEach((item) => {
          const taskId = typeof item?.id === 'string' ? item.id : '';
          if (!taskId) return;
          const card = el(doc, 'div', 'sst-task-card');
          card.setAttribute('data-desk', 'task-item');

          const meta = el(doc, 'div', 'sst-meta-row');
          const stageKey = TASK_STAGE_LABELS[item.stage] ? item.stage : 'later';
          const stagePill = el(doc, 'span', 'sst-pill', TASK_STAGE_LABELS[stageKey]);
          stagePill.setAttribute('data-stage', stageKey);
          meta.appendChild(stagePill);
          meta.appendChild(el(doc, 'span', 'sst-pill', TASK_KIND_LABELS[item.kind] || '업무 확인'));
          meta.appendChild(el(doc, 'span', '', `확인 기한 ${cleanServerLine(item.due, 16) || MISSING}`));
          card.appendChild(meta);

          card.appendChild(el(doc, 'strong', '', cleanServerLine(item.title, 64) || MISSING));

          let timeFields = !mountedTimeIds.has(taskId) ? taskTimeCache.get(taskId) : null;
          if (!timeFields) {
            const nextBox = el(doc, 'div', 'sst-grid');
            nextBox.hidden = true;
            nextBox.setAttribute('data-desk', 'task-time-fields');
            const nextBefore = makeTextInput(doc, {
              label: '이전 소요 시간(분)',
              help: '0부터 1440까지 정수, 비우면 추정 안 함',
              maxLen: 4,
              numeric: true,
              deskId: 'task-before',
              initVal: '',
            });
            const nextAfter = makeTextInput(doc, {
              label: '이번 소요 시간(분)',
              help: '0부터 1440까지 정수, 비우면 추정 안 함',
              maxLen: 4,
              numeric: true,
              deskId: 'task-after',
              initVal: '',
            });
            nextBox.appendChild(nextBefore.wrap);
            nextBox.appendChild(nextAfter.wrap);
            timeFields = { timeBox: nextBox, fBefore: nextBefore, fAfter: nextAfter };
            if (!mountedTimeIds.has(taskId)) taskTimeCache.set(taskId, timeFields);
          }
          mountedTimeIds.add(taskId);
          const { timeBox, fBefore, fAfter } = timeFields;
          card.appendChild(timeBox);

          const btnRow = el(doc, 'div', 'sdz-actions');
          const timeBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.monthlyReport.buttons.recordTime);
          timeBtn.type = 'button';
          timeBtn.setAttribute('type', 'button');
          timeBtn.setAttribute('data-desk', 'task-time-toggle');

          const doneBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.taskBoard.buttons.markDone);
          doneBtn.type = 'button';
          doneBtn.setAttribute('type', 'button');
          doneBtn.setAttribute('data-desk', 'task-finish');

          const delBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.taskBoard.buttons.deleteTask);
          delBtn.type = 'button';
          delBtn.setAttribute('type', 'button');
          delBtn.setAttribute('data-desk', 'task-remove');

          btnRow.appendChild(doneBtn);
          btnRow.appendChild(timeBtn);
          btnRow.appendChild(delBtn);
          card.appendChild(btnRow);

          timeBtn.addEventListener('click', () => {
            timeBox.hidden = !timeBox.hidden;
            if (!timeBox.hidden) {
              try {
                fBefore.inp.focus?.();
              } catch {}
            }
          });

          doneBtn.addEventListener('click', () => {
            const pair = parseMinutePair(fBefore.inp.value, fAfter.inp.value);
            setInvalid(fBefore.inp, !pair.ok);
            setInvalid(fAfter.inp, !pair.ok);
            if (!pair.ok) {
              timeBox.hidden = false;
              setTaskFeedback('err', pair.msg);
              return;
            }
            mutateDesk('finish', {
              op: 'finish',
              id: taskId,
              before: pair.before,
              after: pair.after,
            });
          });

          delBtn.addEventListener('click', () => {
            mutateDesk('remove', {
              op: 'remove',
              id: taskId,
            });
          });

          dynamicTaskControls.push(fBefore.inp, fAfter.inp, timeBtn, doneBtn, delBtn);
          taskListEl.appendChild(card);
        });
      }

      const monthStr = cleanServerLine(rec.month, 16);
      const compCnt = rec.completed;
      const sampCnt = rec.samples;
      const savedMin = rec.savedMinutes;

      reportBadge.textContent = `${monthStr} 완료 ${compCnt}건`;
      reportDetailEl.appendChild(el(doc, 'strong', '', `집계 기간 ${monthStr}, 완료 작업 ${compCnt}건, 시간 기록 표본 ${sampCnt}건`));
      if (sampCnt <= 0) {
        reportDetailEl.appendChild(
          el(
            doc,
            'p',
            'sdz-note',
            '전후 소요 시간을 직접 기록한 표본이 0건이므로 절약 시간을 추정하지 않습니다. 할 일 완료 시 이전 소요 분과 이번 소요 분을 함께 입력하면 집계됩니다.',
          ),
        );
      } else if (savedMin < 0) {
        reportDetailEl.appendChild(
          el(
            doc,
            'p',
            'sdz-note',
            `기록된 ${sampCnt}건 표본 합산 소요 시간 차이는 ${savedMin}분입니다. 이전보다 ${Math.abs(savedMin)}분 더 소요된 음수 결과도 그대로 표시합니다.`,
          ),
        );
      } else {
        reportDetailEl.appendChild(
          el(
            doc,
            'p',
            'sdz-note',
            `기록된 ${sampCnt}건 표본 합산 절약 시간은 ${savedMin}분입니다.`,
          ),
        );
      }

      // 초안을 만들 때의 가격표와 다를 때만 위쪽 초안을 숨긴다. 장부 판(rev)은 거래 저장, 할 일, 기준 기억처럼 가격표와 상관없는 쓰기에도 바뀐다(12-17 재개 화면 검수 Fable F1)
      if (deskRecord && isValidDeskRecord(deskRecord)) dropStaleQuote(ratesSigOf(deskRecord));
      rebuildBoardControls();
      syncPaidGuideNotes();
      if (isPaidLive()) journeyCtl?.update?.();
    };

    const MULTI_RATE_NOTICE = '등록된 가격표가 여러 행일 때는 문의 내용에 상품명을 정확히 명시해야 해당 단가로 계산됩니다.';

    function hasMultiRates() {
      return Boolean(deskRecord && Array.isArray(deskRecord.rates) && deskRecord.rates.length > 1);
    }

    /* ratesSig는 지금 가격표다. 대조할 수 없으면 null을 주고, 그때는 초안을 숨기는 쪽을 고른다 */
    function dropStaleQuote(ratesSig) {
      if (!paidBooted || !draftRates) return;
      if (draftRates.sig === ratesSig) {
        draftRates.unread = false;
        return;
      }
      const { unread } = draftRates;
      draftRates = null;
      const hasStaleResult = Boolean(resultEl && !resultEl.hidden && !isInitialPendingVisible());
      const hadActive = Boolean(quoteBusy || lastQuoteRes || copyButtons.length > 0 || hasStaleResult);
      if (quoteBusy) {
        quoteSeq += 1;
        quoteBusy = false;
      }
      if (hadActive) {
        invalidatePaidDraft();
        // 사람이 입력을 고친 것이 아니니 까닭도 그렇게 적는다(12-17 재개 화면 검수 Fable F1). 장부를 못 읽는 동안 만든 초안이면 가격표가 바뀐 것이 아니라 이제 불러온 것이다(12-19)
        if (quoteHintEl) {
          quoteHintEl.textContent = (unread ? '저장한 가격표를 불러와' : '가격표가 바뀌어')
            + ' 이전 초안을 숨겼습니다. 초안 만들기를 눌러 최신 결과를 확인해 주세요.';
        }
        lastQuoteRes = null;
        if (resultEl && !resultEl.hidden) {
          clearNode(resultEl);
          resultEl.hidden = true;
        }
        syncAllControls();
      }
    }

    function syncPaidGuideNotes() {
      if (!paidBooted || !quoteHintEl || quoteBusy || (resultEl && !resultEl.hidden)) return;
      const unitNotice =
        unitNoticeActive && importedUnit && !dirtyFields.has('unit') && fMeasure?.inp?.value === importedUnit
          ? `소개글에서 불러온 단위(${importedUnit})를 기본값으로 제안했습니다. 단가와 단위 등 입력 내용을 직접 확인해 주세요.`
          : '';
      const parts = [];
      if (unitNotice) parts.push(unitNotice);
      if (hasMultiRates()) parts.push(MULTI_RATE_NOTICE);
      const nextAuto = parts.join(' ');
      const curText = String(quoteHintEl.textContent ?? '').trim();
      if (!curText || curText === lastAutoGuideText) {
        lastAutoGuideText = nextAuto;
        quoteHintEl.hidden = !nextAuto;
        quoteHintEl.textContent = nextAuto;
      } else if (hasMultiRates() && !curText.includes(MULTI_RATE_NOTICE)) {
        quoteHintEl.hidden = false;
        quoteHintEl.textContent = `${curText} ${MULTI_RATE_NOTICE}`;
      } else if (!hasMultiRates() && curText.includes(MULTI_RATE_NOTICE)) {
        const stripped = curText.replace(MULTI_RATE_NOTICE, '').trim();
        quoteHintEl.hidden = !stripped;
        quoteHintEl.textContent = stripped;
      }
    }

    const applyPreferenceIfSafe = (rec) => {
      if (!rec || rec.changed || !rec.preference || typeof rec.preference !== 'object') return;
      const curProd = fProd.inp.value.trim();
      if (!initProd || curProd !== initProd) return;
      const pf = rec.preference;
      let appliedAny = false;
      let valueChanged = false;
      if (!dirtyFields.has('price') && typeof pf.price === 'number' && Number.isSafeInteger(pf.price) && pf.price >= 1 && pf.price <= 1000000000) {
        const next = String(pf.price);
        if (fPrice.inp.value !== next) valueChanged = true;
        fPrice.inp.value = next;
        appliedAny = true;
      }
      if (!dirtyFields.has('unit') && !importedUnit && fMeasure.inp.value === initUnit && typeof pf.unit === 'string' && /^[A-Za-z가-힣]{1,8}$/.test(pf.unit.trim())) {
        const next = pf.unit.trim();
        if (fMeasure.inp.value !== next) valueChanged = true;
        fMeasure.inp.value = next;
        appliedAny = true;
      }
      if (!dirtyFields.has('tone') && TONE_SET.has(pf.tone)) {
        if (fTone.sel.value !== pf.tone) valueChanged = true;
        fTone.sel.value = pf.tone;
        appliedAny = true;
      }
      if (!dirtyFields.has('terms') && typeof pf.terms === 'string' && !hasMultiBadChars(pf.terms) && pf.terms.length <= 240) {
        const next = pf.terms.trim();
        if (fTerms.inp.value !== next) valueChanged = true;
        fTerms.inp.value = next;
        appliedAny = true;
      }
      if (appliedAny) {
        prefApplied = true;
        if (valueChanged && (quoteBusy || lastQuoteRes || copyButtons.length > 0)) {
          invalidatePaidDraft();
        }
      }
    };

    const revertAppliedPref = () => {
      if (!prefApplied) return false;
      prefApplied = false;
      let reverted = false;
      if (!dirtyFields.has('price')) {
        const next = autoPrice !== null ? String(autoPrice) : '';
        if (fPrice.inp.value !== next) reverted = true;
        fPrice.inp.value = next;
      }
      if (!dirtyFields.has('unit')) {
        const spec = matchIndustrySpec(fInd.sel.value);
        const next = dirtyFields.has('industry') ? (spec ? spec.unit : '') : initUnit;
        if (fMeasure.inp.value !== next) reverted = true;
        fMeasure.inp.value = next;
      }
      if (!dirtyFields.has('tone')) {
        if (fTone.sel.value !== 'polite') reverted = true;
        fTone.sel.value = 'polite';
      }
      if (!dirtyFields.has('terms')) {
        if (fTerms.inp.value !== '') reverted = true;
        fTerms.inp.value = '';
      }
      return reverted;
    };

    async function loadList(isInitial, preserveNotice) {
      const cur = readState();
      if (myEpoch !== paidEpoch || !canShowPaid(cur) || makeKey(cur) !== myKey) return;
      if (!cur.orderRef) {
        listLoaded = false;
        listLoadError = '유료 주문 식별 정보를 확인한 뒤 기기 기록을 불러옵니다.';
        renderDeskRecordView();
        return;
      }
      const mySeq = ++deskSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      const reqOrder = cur.orderRef;
      deskBusy = 'list';
      if (!preserveNotice) {
        setBoardStatus('', '기기에 저장된 기준과 할 일 목록을 불러오고 있습니다.');
      }
      syncAllControls(cur);

      let res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'list', orderRef: reqOrder },
      });

      if (!res.ok && res.transient && myEpoch === paidEpoch && mySeq === deskSeq) {
        const mid = readState();
        if (canShowPaid(mid) && mid.stamp === reqStamp && mid.version === reqVer && mid.orderRef === reqOrder) {
          res = await callDesk(api, {
            stamp: reqStamp,
            version: reqVer,
            cmd: { op: 'list', orderRef: reqOrder },
          });
        }
      }
      if (res.ok && !isValidDeskRecord(res.desk)) {
        res = { ok: false, code: '' };
      }

      if (myEpoch !== paidEpoch || mySeq !== deskSeq) return;
      deskBusy = '';
      const after = readState();
      if (!canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
        sync();
        return;
      }

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          clear();
          return;
        }
        listLoaded = false;
        deskRecord = null;
        listLoadError = mapDeskError(res.code, 'list');
        if (!preserveNotice) setBoardStatus('err', listLoadError);
        renderDeskRecordView();
        return;
      }

      deskRecord = res.desk;
      listLoaded = true;
      listLoadError = '';
      if (isInitial) applyPreferenceIfSafe(deskRecord);
      if (!preserveNotice) {
        setBoardStatus(
          deskRecord.changed ? 'err' : 'ok',
          deskRecord.changed
            ? NEON_COPY.businessMemory.conflictNotice
            : isInitial
              ? '기기 기록을 확인했습니다.'
              : '최신 기기 기록을 다시 불러왔습니다.',
        );
      }
      renderDeskRecordView();
      return true;
    }

    async function mutateDesk(kind, extraCmd) {
      const cur = readState();
      if (deskBusy || myEpoch !== paidEpoch || !cur.active || !canShowPaid(cur) || makeKey(cur) !== myKey) {
        sync();
        return;
      }
      if (!cur.orderRef) {
        setBoardStatus('err', '주문 번호가 확인되지 않아 저장할 수 없습니다. 재조회 후 다시 시도해 주세요.');
        return;
      }
      const rev = typeof deskRecord?.rev === 'string' ? deskRecord.rev : '';
      if (!listLoaded || !rev) {
        setBoardStatus('err', '먼저 최신 기록 상태를 불러온 뒤 진행해 주세요. 목록을 다시 조회합니다.');
        await loadList(false, true);
        return;
      }

      const mySeq = ++deskSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      const reqOrder = cur.orderRef;
      deskBusy = kind;
      setBoardStatus('', '요청한 기기 기록을 반영하고 있습니다.');
      if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('', '');
      syncAllControls(cur);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: {
          ...extraCmd,
          orderRef: reqOrder,
          rev,
        },
      });

      if (myEpoch !== paidEpoch || mySeq !== deskSeq) return;
      deskBusy = '';
      const after = readState();
      if (!canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
        sync();
        return;
      }

      if (res.ok && !isValidDeskRecord(res.desk)) {
        listLoaded = false;
        deskRecord = null;
        listLoadError = mapDeskError('', 'list');
        setBoardStatus('err', listLoadError);
        if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('err', listLoadError);
        renderDeskRecordView();
        return;
      }

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          clear();
          return;
        }
        const errMsg = mapDeskError(res.code, kind);
        setBoardStatus('err', errMsg);
        if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('err', errMsg);
        syncAllControls(after);
        if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT' || res.transient) {
          await loadList(false, true);
        }
        return;
      }

      deskRecord = res.desk;
      listLoaded = true;
      listLoadError = '';
      if (kind === 'learn') {
        setBoardStatus('ok', '이 사업 기준을 기기에 기억했습니다. 다음 방문 때 자동으로 반영됩니다.');
      } else if (kind === 'forget') {
        memConsentChk.checked = false;
        if (revertAppliedPref()) invalidatePaidDraft();
        setBoardStatus('ok', '기억된 사업 기준을 해제했습니다.');
      } else if (kind === 'add') {
        fTaskTitle.inp.value = '';
        setBoardStatus('ok', '새 할 일을 기기에 등록했습니다.');
        setTaskFeedback('ok', '할 일을 등록했습니다. 기한순으로 상단에서 바로 확인할 수 있습니다.');
      } else if (kind === 'finish') {
        setBoardStatus('ok', '확인 후 완료 처리를 마쳤습니다. 외부 발송 없이 기기 기록만 갱신되었습니다.');
        setTaskFeedback('ok', '할 일을 완료 처리하고 월간 기록에 반영했습니다.');
      } else if (kind === 'remove') {
        setBoardStatus('ok', '선택한 할 일 기록을 삭제했습니다.');
        setTaskFeedback('ok', '할 일 기록을 삭제했습니다.');
      }
      renderDeskRecordView();
    }

    fInd.sel.addEventListener('change', () => {
      dirtyFields.add('industry');
      if (!dirtyFields.has('unit')) {
        const spec = matchIndustrySpec(fInd.sel.value);
        if (spec) fMeasure.inp.value = spec.unit;
      }
      invalidatePaidDraft();
    });

    const onProdChange = () => {
      dirtyFields.add('product');
      if (prefApplied && fProd.inp.value.trim() !== initProd) {
        revertAppliedPref();
        setBoardStatus('', '기준 상품이 아닌 다른 상품이라, 기준 상품에 기억해 둔 단가와 진행 조건은 이번 견적에 쓰지 않습니다.');
      }
      invalidatePaidDraft();
    };
    fProd.inp.addEventListener('input', onProdChange);
    fProd.inp.addEventListener('change', onProdChange);

    const bindDirty = (ctrl, fieldName) => {
      ['input', 'change'].forEach((ev) => {
        ctrl.addEventListener(ev, () => {
          dirtyFields.add(fieldName);
          invalidatePaidDraft();
        });
      });
    };
    bindDirty(fPrice.inp, 'price');
    bindDirty(fQty.inp, 'qty');
    bindDirty(fMeasure.inp, 'unit');
    bindDirty(fTone.sel, 'tone');
    bindDirty(fBrand.inp, 'brand');
    bindDirty(fTerms.inp, 'terms');
    bindDirty(fInquiry.area, 'inquiry');
    fMeasure.inp.addEventListener('input', () => {
      unitNoticeActive = false;
      syncPaidGuideNotes();
    });
    paidBooted = true;
    syncPaidGuideNotes();

    quoteCancelBtn.addEventListener('click', () => {
      if (!quoteBusy) return;
      quoteSeq += 1;
      quoteBusy = false;
      draftRates = null;
      clearNode(resultEl);
      quoteHintEl.hidden = false;
      quoteHintEl.textContent = '초안 생성을 취소했습니다.';
      syncAllControls();
    });

    boardCancelBtn.addEventListener('click', async () => {
      if (!deskBusy) return;
      const wasWrite = deskBusy !== 'list';
      deskSeq += 1;
      deskBusy = '';
      setBoardStatus('', wasWrite ? '대기를 취소했습니다. 실제 저장 여부를 확인하기 위해 최신 목록을 다시 조회합니다.' : '조회 요청을 취소했습니다.');
      syncAllControls();
      if (wasWrite) {
        await loadList(false, true);
      }
    });

    runBtn.addEventListener('click', async () => {
      const cur = readState();
      if (quoteBusy || myEpoch !== paidEpoch || !cur.active || !canShowPaid(cur) || makeKey(cur) !== myKey) {
        sync();
        return;
      }
      quoteHintEl.hidden = true;
      quoteHintEl.textContent = '';
      draftRates = null;

      const pChk = checkNameInput(fProd.inp.value, true, '상품명');
      const bChk = checkNameInput(fBrand.inp.value, true, '상호');
      const indChk = checkNameInput(fInd.sel.value, true, '업종');
      const mChk = checkUnitInput(fMeasure.inp.value, true);
      const priceChk = parseOptionalInt(fPrice.inp.value, 1000000000, '단가', '10억');
      const qtyChk = parseOptionalInt(fQty.inp.value, 1000, '수량', '1000');
      const termsChk = checkTermsInput(fTerms.inp.value);
      const inqChk = checkInquiryInput(String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''));
      const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';

      setInvalid(fProd.inp, !pChk.ok);
      setInvalid(fBrand.inp, !bChk.ok);
      setInvalid(fMeasure.inp, !mChk.ok);
      setInvalid(fPrice.inp, !priceChk.ok);
      setInvalid(fQty.inp, !qtyChk.ok);
      setInvalid(fTerms.inp, !termsChk.ok);
      setInvalid(fInquiry.area, !inqChk.ok);

      const firstErr = [pChk, bChk, indChk, mChk, priceChk, qtyChk, termsChk, inqChk].find((x) => !x.ok);
      if (firstErr) {
        draftSeq += 1;
        copyButtons = [];
        clearNode(resultEl);
        resultEl.hidden = false;
        const errP = el(doc, 'p', 'sdz-note sst-fb', firstErr.msg);
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }

      const mySeq = ++quoteSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      if (deskBusy || journeyWriteBusy > 0) {
        if (initLoading && deskBusy === 'list') return;
        lastQuoteRes = null;
        draftSeq += 1;
        copyButtons = [];
        clearNode(resultEl);
        resultEl.hidden = true;
        quoteHintEl.hidden = false;
        quoteHintEl.textContent = '가격표나 업무 목록을 저장하거나 불러오는 중입니다. 완료된 뒤 다시 계산해 주세요.';
        syncPaidGuideNotes();
        syncAllControls(cur);
        return;
      }
      const reqOrder = cur.orderRef;
      const reqDeskSeq = deskSeq;
      const reqWriteGen = journeyWriteGen;
      const reqListLoaded = listLoaded;
      const reqDeskRev = deskRecord ? deskRecord.rev : undefined;
      const useRateQuote = Boolean(deskRecord && Array.isArray(deskRecord.rates) && deskRecord.rates.length > 0);
      const validRev = (typeof reqDeskRev === 'number' && Number.isFinite(reqDeskRev)) || (typeof reqDeskRev === 'string' && reqDeskRev !== '');
      if (useRateQuote && (!reqOrder || !validRev)) {
        lastQuoteRes = null;
        draftSeq += 1;
        copyButtons = [];
        clearNode(resultEl);
        resultEl.hidden = true;
        quoteHintEl.hidden = false;
        quoteHintEl.textContent = '가격표의 최신 판 정보를 확인하고 있습니다. 잠시 후 다시 계산해 주세요.';
        syncPaidGuideNotes();
        syncAllControls(cur);
        if (!deskBusy) loadList(false, true);
        return;
      }
      lastQuoteRes = null;
      quoteBusy = true;
      draftRates = { sig: ratesSigOf(deskRecord), unread: !deskRecord };
      clearNode(resultEl);
      resultEl.hidden = false;
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '사업 기준과 문의 내용을 대조해 맞춤 초안을 만들고 있습니다.'));
      syncAllControls(cur);

      const baseQuoteCmd = {
        op: 'quote',
        brand: bChk.val,
        industry: indChk.val,
        product: pChk.val,
        price: priceChk.val,
        qty: qtyChk.val,
        unit: mChk.val,
        tone: toneVal,
        terms: termsChk.val,
        inquiry: inqChk.val,
      };
      const reqCmd = useRateQuote
        ? { op: 'rateQuoteCase', orderRef: reqOrder, rev: reqDeskRev, quote: baseQuoteCmd }
        : baseQuoteCmd;

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: reqCmd,
      });

      if (myEpoch !== paidEpoch || mySeq !== quoteSeq) return;
      quoteBusy = false;
      const after = readState();
      if (!after.active || !canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
        sync();
        return;
      }
      const curDeskRev = deskRecord ? deskRecord.rev : undefined;
      if (
        deskBusy ||
        journeyWriteBusy > 0 ||
        deskSeq !== reqDeskSeq ||
        journeyWriteGen !== reqWriteGen ||
        listLoaded !== reqListLoaded ||
        curDeskRev !== reqDeskRev
      ) {
        lastQuoteRes = null;
        draftSeq += 1;
        copyButtons = [];
        clearNode(resultEl);
        resultEl.hidden = true;
        quoteHintEl.hidden = false;
        quoteHintEl.textContent = '가격표나 업무 목록이 변경되어 이전 계산 결과를 숨겼습니다. 다시 계산해 주세요.';
        syncPaidGuideNotes();
        syncAllControls(after);
        return;
      }
      syncAllControls(after);

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          clearSetupUnitMemo(doc);
          clear();
          return;
        }
        if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT') {
          loadList(false, true);
        }
        draftSeq += 1;
        copyButtons = [];
        clearNode(resultEl);
        resultEl.hidden = false;
        const errP = el(doc, 'p', 'sdz-note sst-fb', mapDeskError(res.code, 'quote'));
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        if (hasMultiRates()) {
          resultEl.appendChild(el(doc, 'p', 'sdz-note', MULTI_RATE_NOTICE));
        }
        return;
      }

      renderQuoteResponse(res.desk);
      if (hasMultiRates() && !resultEl.hidden) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', MULTI_RATE_NOTICE));
      }
    });

    learnBtn.addEventListener('click', () => {
      if (!memConsentChk.checked) {
        setBoardStatus('err', '먼저 기준 저장 동의란에 체크한 뒤 이 사업 기준 기억하기를 눌러 주세요.');
        return;
      }
      const curProd = fProd.inp.value.trim();
      if (!initProd || curProd !== initProd) {
        setBoardStatus('err', '등록된 기준 상품과 다른 상품 이름일 때는 기준이 섞이지 않도록 저장할 수 없습니다. 등록 상품 이름을 확인해 주세요.');
        return;
      }
      const priceVal = parseStrictInt(fPrice.inp.value, 1000000000);
      if (priceVal === null) {
        setInvalid(fPrice.inp, true);
        setBoardStatus('err', '기억할 기준 단가를 1원부터 10억원까지의 양의 정수로 입력해 주세요.');
        return;
      }
      setInvalid(fPrice.inp, false);

      let unitCandidate = fMeasure.inp.value.trim();
      if (!unitCandidate && typeof lastQuoteRes?.unit === 'string' && /^[A-Za-z가-힣]{1,8}$/.test(lastQuoteRes.unit.trim())) {
        unitCandidate = lastQuoteRes.unit.trim();
        fMeasure.inp.value = unitCandidate;
      }
      const unitChk = checkUnitInput(unitCandidate, false);
      setInvalid(fMeasure.inp, !unitChk.ok);
      if (!unitChk.ok) {
        setBoardStatus('err', unitChk.msg);
        return;
      }

      const termsChk = checkTermsInput(fTerms.inp.value);
      setInvalid(fTerms.inp, !termsChk.ok);
      if (!termsChk.ok) {
        setBoardStatus('err', termsChk.msg);
        return;
      }
      const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';

      mutateDesk('learn', {
        op: 'learn',
        consent: true,
        price: priceVal,
        unit: unitChk.val,
        tone: toneVal,
        terms: termsChk.val,
      });
    });

    forgetBtn.addEventListener('click', () => {
      mutateDesk('forget', { op: 'forget' });
    });

    taskAddBtn.addEventListener('click', () => {
      const titleChk = checkNameInput(fTaskTitle.inp.value, false, '작업 제목');
      setInvalid(fTaskTitle.inp, !titleChk.ok);
      if (!titleChk.ok) {
        setTaskFeedback('err', titleChk.msg);
        return;
      }
      const inqText = fInquiry.area.value.trim();
      if (inqText && titleChk.val === inqText) {
        setInvalid(fTaskTitle.inp, true);
        setTaskFeedback('err', '문의 원문은 저장하지 않습니다. 알아보기 쉬운 짧은 작업 제목을 직접 입력해 주세요.');
        return;
      }
      const kindVal = TASK_KIND_LABELS[fTaskKind.sel.value] ? fTaskKind.sel.value : '';
      if (!kindVal) {
        setTaskFeedback('err', '업무 분류를 선택해 주세요.');
        return;
      }
      const baseToday = isValidIsoDate(deskRecord?.today) ? deskRecord.today : getTodayKst();
      const maxDue = addOneYearIso(baseToday);
      const dueVal = String(fTaskDue.inp.value ?? '').trim();
      if (!isValidIsoDate(dueVal) || dueVal < baseToday || dueVal > maxDue) {
        setInvalid(fTaskDue.inp, true);
        setTaskFeedback('err', `확인 기한은 오늘(${baseToday})부터 1년 이내(${maxDue}) 날짜로 입력해 주세요.`);
        return;
      }
      setInvalid(fTaskDue.inp, false);
      if (Array.isArray(deskRecord?.tasks) && deskRecord.tasks.length >= 300) {
        setTaskFeedback('err', '할 일은 최대 300건까지 등록할 수 있습니다. 완료했거나 불필요한 항목을 먼저 정리해 주세요.');
        return;
      }
      mutateDesk('add', {
        op: 'add',
        title: titleChk.val,
        kind: kindVal,
        due: dueVal,
      });
    });

    let checkShown = false;
    const runSelfCheck = () => {
      checkShown = true;
      clearNode(checkResultEl);
      const missingFields = [];
      if (!fInd.sel.value.trim()) missingFields.push('업종');
      if (!fProd.inp.value.trim()) missingFields.push('상품명');
      if (parseStrictInt(fPrice.inp.value, 1000000000) === null) missingFields.push('정수 단가');

      checkResultEl.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          missingFields.length
            ? `필수 항목 점검   ${missingFields.join(', ')} 항목을 확인해 주세요.`
            : '필수 항목 점검   업종, 상품명, 정수 단가가 모두 입력되어 있습니다.',
        ),
      );

      if (!listLoaded || !deskRecord || listLoadError) {
        const p = el(
          doc,
          'p',
          'sdz-note sst-fb',
          `기한 및 읽기 점검   기기 기록 조회가 완료되지 않은 미확인 상태입니다(${listLoadError || '조회 대기'}). 실패나 미확인을 정상 0건으로 처리하지 않으니 상태 다시 조회를 눌러 주세요.`,
        );
        p.setAttribute('data-tone', 'err');
        checkResultEl.appendChild(p);
      } else {
        const list = Array.isArray(deskRecord.tasks) ? deskRecord.tasks : [];
        const over = list.filter((t) => t?.stage === 'overdue').length;
        const tod = list.filter((t) => t?.stage === 'today').length;
        const p = el(
          doc,
          'p',
          'sdz-note',
          over > 0
            ? `기한 점검   기한이 지난 미처리 항목이 ${over}건, 오늘 기한 항목이 ${tod}건 있습니다.`
            : `기한 점검   기한 초과 항목은 없으며 오늘 기한 항목은 ${tod}건입니다.`,
        );
        if (over > 0) p.className = 'sdz-note sst-fb';
        if (over > 0) p.setAttribute('data-tone', 'err');
        checkResultEl.appendChild(p);
        checkResultEl.appendChild(el(doc, 'p', 'sdz-note', '기기 기록 읽기 점검   현재 주문의 보조 기록을 정상으로 읽었습니다.'));
      }

      const conflictNotes = [];
      if (deskRecord?.changed) conflictNotes.push('사업 정보가 변경되어 이전 기억 기준 적용이 중지됨');
      if (!lastQuoteRes) {
        conflictNotes.push('현재 입력에 대한 초안 분석이 완료되지 않은 미확인 상태입니다(초안 만들기를 눌러 확인해 주세요)');
      } else if (Array.isArray(lastQuoteRes.flags) && lastQuoteRes.flags.length) {
        lastQuoteRes.flags.forEach((f) => {
          if (typeof f === 'string' && f.trim()) conflictNotes.push(stripBrokenSurrogates(f.trim()));
        });
      }
      const cLine = el(
        doc,
        'p',
        conflictNotes.length ? 'sdz-note sst-fb' : 'sdz-note',
        conflictNotes.length
          ? `가격 및 조건 충돌 점검   ${conflictNotes.join(', ')}`
          : '가격 및 조건 충돌 점검   현재 감지된 가격 충돌이나 기준 불일치가 없습니다.',
      );
      if (conflictNotes.length) cLine.setAttribute('data-tone', 'err');
      checkResultEl.appendChild(cLine);
    };
    runCheckBtn.addEventListener('click', runSelfCheck);

    const reloadDeskWithCheck = async () => {
      if (checkShown) clearNode(checkResultEl);
      await loadList(false, false);
      if (checkShown && myEpoch === paidEpoch) runSelfCheck();
    };

    reloadDeskBtn.addEventListener('click', reloadDeskWithCheck);

    paidKey = myKey;
    paidRoot = box;
    quoteControls = [
      fInd.sel,
      fProd.inp,
      fPrice.inp,
      fQty.inp,
      fMeasure.inp,
      fTone.sel,
      fBrand.inp,
      fTerms.inp,
      fInquiry.area,
      runBtn,
    ];
    // 조건 변경 견적은 위쪽 견적칸을 잠시 빌려 앞 거래 조건을 채운다. 빌리기 전의 새 거래 칸(값, 직접 고친 표시, 기준 자동 적용)을
    // 맡아 두었다가 「새 건으로 돌아가기」에서 되돌린다. 돌려놓지 않으면 앞 거래의 품목과 단가, 단위가 다음 손님 거래에 남는다(12-17 재개)
    const DRAFT_KEYS = ['product', 'price', 'qty', 'unit', 'terms'];
    const draftInputs = () => ({ product: fProd.inp, price: fPrice.inp, qty: fQty.inp, unit: fMeasure.inp, terms: fTerms.inp });
    const takeDraft = () => {
      const inputs = draftInputs();
      return {
        values: Object.fromEntries(DRAFT_KEYS.map((k) => [k, String(inputs[k].value ?? '')])),
        dirty: DRAFT_KEYS.filter((k) => dirtyFields.has(k)),
        // 문의 본문도 맡아 둔다. 변경 견적에서 적은 앞 손님의 변경 요청 글과 그 날짜가 다음 손님 거래에 남지 않게(12-17 재개 화면 검수 Fable F2)
        inquiry: String(fInquiry.area.value ?? ''),
        prefApplied,
        loaded: loadedRecordVals ? { ...loadedRecordVals } : null,
      };
    };
    const putDraft = (d) => {
      const inputs = draftInputs();
      for (const k of DRAFT_KEYS) {
        inputs[k].value = d.values[k];
        if (d.dirty.includes(k)) dirtyFields.add(k);
        else dirtyFields.delete(k);
        setInvalid(inputs[k], false);
      }
      if (typeof d.inquiry === 'string') {
        fInquiry.area.value = d.inquiry;
        setInvalid(fInquiry.area, false);
      }
      prefApplied = d.prefApplied;
      loadedRecordVals = d.loaded;
      invalidatePaidDraft();
    };
    const holdsLoaded = () =>
      Boolean(loadedRecordVals) &&
      String(fProd.inp.value ?? '') === loadedRecordVals.product &&
      String(fPrice.inp.value ?? '') === loadedRecordVals.price &&
      String(fMeasure.inp.value ?? '') === loadedRecordVals.unit;

    journeyCtl = mountJourney({
      doc,
      host: journeyHost,
      live: isPaidLive,
      wiped: wipedRates,
      sources: [
        fInd.sel,
        fProd.inp,
        fPrice.inp,
        fQty.inp,
        fMeasure.inp,
        fTone.sel,
        fBrand.inp,
        fTerms.inp,
        fInquiry.area,
      ],
      state: () => (isPaidLive() ? deskRecord : null),
      readQuote: (record) => {
        if (!isPaidLive() || !record || typeof record !== 'object') return null;
        const inqChk = checkInquiryInput(
          String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''),
        );
        if (!inqChk.ok) return null;
        const nextProd = cleanServerLine(typeof record.product === 'string' ? record.product : '', 64);
        const pChk = checkNameInput(nextProd, true, '상품명');
        const uChk = checkUnitInput(typeof record.unit === 'string' ? record.unit : '', true);
        const rawTerms = typeof record.terms === 'string' ? record.terms : '';
        const tChk = checkTermsInput(rawTerms);
        return {
          op: 'quote',
          price: parseStrictInt(record.price, 1000000000),
          unit: uChk.ok ? uChk.val : '',
          qty: parseStrictInt(record.qty, 1000),
          product: pChk.ok ? pChk.val : '',
          terms: tChk.ok ? tChk.val : '',
          brand: '',
          industry: '',
          tone: 'plain',
          inquiry: inqChk.val,
        };
      },
      fields: () => {
        const indChk = checkNameInput(fInd.sel.value, true, '업종');
        const bChk = checkNameInput(fBrand.inp.value, true, '상호');
        const pChk = checkNameInput(fProd.inp.value, false, '상품명');
        const mChk = checkUnitInput(fMeasure.inp.value, true);
        const priceVal = parseStrictInt(fPrice.inp.value, 1000000000);
        const rawQty = String(fQty.inp.value ?? '').trim();
        const qtyVal = rawQty ? parseStrictInt(rawQty, 1000) : null;
        const termsChk = checkTermsInput(fTerms.inp.value);
        const inqChk = checkInquiryInput(
          String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''),
        );
        const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';
        if (
          !indChk.ok ||
          !bChk.ok ||
          !pChk.ok ||
          !mChk.ok ||
          priceVal === null ||
          (rawQty && qtyVal === null) ||
          !termsChk.ok ||
          !inqChk.ok
        ) {
          return null;
        }
        return {
          op: 'quote',
          industry: indChk.val,
          brand: bChk.val,
          product: pChk.val,
          price: priceVal,
          unit: mChk.val,
          qty: qtyVal,
          terms: termsChk.val,
          tone: toneVal,
          inquiry: inqChk.val,
        };
      },
      // opts.borrow: 조건 변경 견적을 위해 잠시 빌린다(처음 빌릴 때의 새 거래 칸을 맡아 둔다). 빌리지 않는 불러오기는 사람이 고른 것이라 맡긴 칸을 놓는다
      load: (record, opts) => {
        if (!isPaidLive() || !record || typeof record !== 'object') return;
        if (opts && opts.borrow === true) {
          if (!borrowedDraft) borrowedDraft = takeDraft();
        } else {
          borrowedDraft = null;
        }
        const nextProd = cleanServerLine(typeof record.product === 'string' ? record.product : '', 64);
        const pVal = parseStrictInt(record.price, 1000000000);
        const qVal = parseStrictInt(record.qty, 1000);
        const uChk = checkUnitInput(typeof record.unit === 'string' ? record.unit : '', true);
        const rawTerms = typeof record.terms === 'string' ? record.terms : '';
        const tChk = checkTermsInput(rawTerms);
        fProd.inp.value = nextProd;
        fPrice.inp.value = pVal !== null ? String(pVal) : '';
        fQty.inp.value = qVal !== null ? String(qVal) : '';
        fMeasure.inp.value = uChk.ok ? uChk.val : '';
        fTerms.inp.value = tChk.ok ? tChk.val : cleanServerLine(rawTerms, 240);
        dirtyFields.add('product');
        dirtyFields.add('price');
        dirtyFields.add('qty');
        dirtyFields.add('unit');
        dirtyFields.add('terms');
        loadedRecordVals = {
          product: String(fProd.inp.value ?? ''),
          price: String(fPrice.inp.value ?? ''),
          qty: String(fQty.inp.value ?? ''),
          unit: String(fMeasure.inp.value ?? ''),
          terms: String(fTerms.inp.value ?? ''),
        };
        setInvalid(fProd.inp, false);
        setInvalid(fPrice.inp, false);
        setInvalid(fQty.inp, false);
        setInvalid(fMeasure.inp, false);
        setInvalid(fTerms.inp, false);
        if (prefApplied && fProd.inp.value.trim() !== initProd) {
          prefApplied = false;
        }
        invalidatePaidDraft();
      },
      // 조건 변경 견적에서 나갈 때 부른다. fields는 빌린 견적칸을 되돌린 것, inquiry는 그사이 달라진 문의 본문까지 되돌린 것,
      // loaded는 사람이 직접 불러온 앞 거래 조건이 칸에 그대로 있는 것이다
      release: () => {
        const back = { fields: false, inquiry: false, loaded: false };
        if (!isPaidLive()) return back;
        if (borrowedDraft) {
          const d = borrowedDraft;
          borrowedDraft = null;
          back.fields = true;
          back.inquiry = String(fInquiry.area.value ?? '') !== d.inquiry;
          putDraft(d);
        }
        back.loaded = holdsLoaded();
        return back;
      },
      ...(() => {
        const WRITE_CASE_OPS = new Set(['saveCase', 'markCase', 'undoCase', 'restoreCase', 'deleteCase', 'catalogCase', 'postponeCase']);
        const READ_ONLY_CASE_OPS = new Set(['sheetCase', 'pdfCase', 'rateQuoteCase']);
        const RECEIPT_SLOT = Symbol('deskReceipt');
        const isRevValue = (v) => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string';
        const isSameSession = (st, stamp, ver, order) =>
          Boolean(
            isPaidLive() &&
              myEpoch === paidEpoch &&
              myOrder &&
              st &&
              typeof st === 'object' &&
              canShowPaid(st) &&
              makeKey(st) === myKey &&
              st.stamp === stamp &&
              st.version === ver &&
              st.orderRef === order &&
              stamp === myStamp &&
              ver === myVer &&
              order === myOrder,
          );
        let journeyAskSeq = 0;
        return {
          ask: async (cmd) => {
            if (!isPaidLive()) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
            if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) {
              return { ok: false, code: 'VALUE', transient: false };
            }
            const myAskSeq = ++journeyAskSeq;
            const isWriteOp = !READ_ONLY_CASE_OPS.has(cmd.op) && WRITE_CASE_OPS.has(cmd.op);
            const before = isWriteOp ? readState() : null;
            const reqStamp = before && typeof before === 'object' ? before.stamp : undefined;
            const reqVer = before && typeof before === 'object' ? before.version : undefined;
            const reqOrder = before && typeof before === 'object' ? before.orderRef : undefined;
            const reqDeskSeq = deskSeq;
            const canCapture = Boolean(
              isWriteOp &&
                !deskBusy &&
                listLoaded &&
                isValidDeskRecord(deskRecord) &&
                isRevValue(deskRecord.rev) &&
                isSameSession(before, reqStamp, reqVer, reqOrder),
            );
            const prevRev = canCapture ? deskRecord.rev : undefined;
            const hasCmdRev = isRevValue(cmd.rev) && cmd.rev !== '';
            const curDeskRev = deskRecord && isRevValue(deskRecord.rev) && deskRecord.rev !== '' ? deskRecord.rev : undefined;
            const wireCmd = !hasCmdRev && curDeskRev !== undefined
              ? { ...cmd, rev: curDeskRev, orderRef: myOrder }
              : { ...cmd, orderRef: myOrder };
            if (isWriteOp) journeyWriteBusy += 1;
            let res;
            try {
              res = await callDesk(api, {
                stamp: myStamp,
                version: myVer,
                cmd: wireCmd,
              });
            } finally {
              if (isWriteOp) journeyWriteBusy = Math.max(0, journeyWriteBusy - 1);
            }
            if (!isPaidLive()) {
              sync();
              return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
            }
            if (!res.ok) {
              if (isFatalDeskCode(res.code)) {
                clearSetupUnitMemo(doc);
                clear();
                return { ok: false, code: res.code, transient: false };
              }
              if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT') {
                await loadList(false, true);
                if (!isPaidLive()) {
                  sync();
                  return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
                }
              }
              return res;
            }
            if (isWriteOp) {
              journeyWriteGen += 1;
              if (cmd.op === 'catalogCase') {
                dropStaleQuote(isValidDeskRecord(res.desk) ? ratesSigOf(res.desk) : null);
                syncPaidGuideNotes();
              }
            }
            if (
              canCapture &&
              myAskSeq === journeyAskSeq &&
              deskSeq === reqDeskSeq &&
              !deskBusy &&
              listLoaded &&
              isValidDeskRecord(deskRecord) &&
              deskRecord.rev === prevRev &&
              isSameSession(readState(), reqStamp, reqVer, reqOrder) &&
              isValidDeskRecord(res.desk) &&
              isRevValue(res.desk.rev) &&
              res.desk.rev !== prevRev
            ) {
              const meta = {
                used: false,
                askSeq: myAskSeq,
                deskSeq: reqDeskSeq,
                prevRev,
                stamp: reqStamp,
                version: reqVer,
                orderRef: reqOrder,
                desk: res.desk,
              };
              if (Object.isExtensible(res)) {
                Object.defineProperty(res, RECEIPT_SLOT, { value: meta, configurable: true });
              } else {
                const out = { ...res };
                Object.defineProperty(out, RECEIPT_SLOT, { value: meta, configurable: true });
                return out;
              }
            }
            return res;
          },
          reload: async (receipt) => {
            const meta = receipt && typeof receipt === 'object' ? receipt[RECEIPT_SLOT] : null;
            if (meta) {
              try {
                delete receipt[RECEIPT_SLOT];
              } catch (_) {}
            }
            if (meta && !meta.used) {
              meta.used = true;
              if (
                isPaidLive() &&
                meta.askSeq === journeyAskSeq &&
                deskSeq === meta.deskSeq &&
                !deskBusy &&
                listLoaded &&
                isValidDeskRecord(deskRecord) &&
                deskRecord.rev === meta.prevRev &&
                isSameSession(readState(), meta.stamp, meta.version, meta.orderRef) &&
                isValidDeskRecord(meta.desk) &&
                isRevValue(meta.desk.rev) &&
                meta.desk.rev !== meta.prevRev
              ) {
                deskSeq += 1;
                deskBusy = '';
                deskRecord = meta.desk;
                listLoaded = true;
                listLoadError = '';
                renderDeskRecordView();
                return true;
              }
            }
            if (!isPaidLive()) return false;
            try {
              const ok = await loadList(false, true);
              return Boolean(ok && isPaidLive() && listLoaded && isValidDeskRecord(deskRecord) && !listLoadError);
            } catch (_) {
              return false;
            }
          },
        };
      })(),
    });
    var loadedRecordVals = null;
    var borrowedDraft = null;
    reloadFn = () => reloadDeskWithCheck();
    eraseHandlerFn = () => {
      if (!isPaidLive()) return;
      // 변경 견적으로 빌린 칸이 있으면 먼저 사람이 적던 새 거래 칸으로 되돌린 뒤 초기화한다
      if (borrowedDraft) {
        const d = borrowedDraft;
        borrowedDraft = null;
        putDraft(d);
      }
      deskRecord = null;
      listLoaded = false;
      listLoadError = '';
      prefApplied = false;
      memConsentChk.checked = false;
      checkShown = false;
      journeyCtl?.reset?.();
      invalidatePaidDraft();
      clearNode(checkResultEl);
      if (loadedRecordVals) {
        if (String(fProd.inp.value ?? '') === loadedRecordVals.product) {
          dirtyFields.delete('product');
          setInvalid(fProd.inp, false);
        }
        if (String(fPrice.inp.value ?? '') === loadedRecordVals.price) {
          dirtyFields.delete('price');
          setInvalid(fPrice.inp, false);
        }
        if (String(fQty.inp.value ?? '') === loadedRecordVals.qty) {
          dirtyFields.delete('qty');
          setInvalid(fQty.inp, false);
        }
        if (String(fMeasure.inp.value ?? '') === loadedRecordVals.unit) {
          dirtyFields.delete('unit');
          setInvalid(fMeasure.inp, false);
        }
        if (String(fTerms.inp.value ?? '') === loadedRecordVals.terms) {
          dirtyFields.delete('terms');
          setInvalid(fTerms.inp, false);
        }
        loadedRecordVals = null;
      }
      if (!dirtyFields.has('product')) fProd.inp.value = initProd;
      if (!dirtyFields.has('price')) fPrice.inp.value = autoPrice !== null ? String(autoPrice) : '';
      if (!dirtyFields.has('qty')) fQty.inp.value = '';
      if (!dirtyFields.has('unit')) {
        const spec = matchIndustrySpec(fInd.sel.value);
        fMeasure.inp.value = dirtyFields.has('industry') ? (spec ? spec.unit : '') : initUnit;
      }
      if (!dirtyFields.has('tone')) fTone.sel.value = 'polite';
      if (!dirtyFields.has('terms')) fTerms.inp.value = '';
      setBoardStatus('ok', '기기 기록 초기화가 완료되어 최신 상태를 다시 불러옵니다.');
      renderDeskRecordView();
      loadList(false, true);
    };

    paidReloadByApi.set(api, triggerReload);
    renderInitialPendingResult();
    renderDeskRecordView();
    initLoading = true;
    const prevQuoteHint = quoteHintEl.textContent;
    const prevQuoteHintHidden = quoteHintEl.hidden;
    const initQuoteHint = '기억된 사업 기준을 조회하는 중입니다. 미확정 단가 사용을 막기 위해 첫 조회가 끝날 때까지 견적 입력과 초안 만들기가 잠시 잠깁니다.';
    quoteHintEl.hidden = false;
    quoteHintEl.textContent = initQuoteHint;
    const initLoadP = loadList(true, false);
    syncAllControls();
    Promise.resolve(initLoadP).finally(() => {
      if (myEpoch === paidEpoch) {
        initLoading = false;
        if (quoteHintEl.textContent === initQuoteHint) {
          quoteHintEl.textContent = prevQuoteHint;
          quoteHintEl.hidden = prevQuoteHintHidden;
        }
        syncAllControls();
        if (checkShown) runSelfCheck();
      }
    });
  }

  function mount(container) {
    if (!container) {
      paidHost = null;
      clear();
      return;
    }
    paidHost = container;
    const st = readState();
    bindWipedRates(st);
    if (!canShowPaid(st)) {
      clear();
      return;
    }
    const nextKey = makeKey(st);
    if (!paidRoot || paidKey !== nextKey) {
      clear();
      build(st);
    } else if (reuseEl && typeof formatReuseLine === 'function') {
      reuseEl.textContent = formatReuseLine(st.days);
    }
    syncAllControls(st);
    detachNode(paidRoot);
    container.appendChild(paidRoot);
    journeyCtl?.update?.();
  }

  function sync() {
    const st = readState();
    bindWipedRates(st);
    if (!canShowPaid(st)) {
      if (paidRoot || paidKey) clear();
      return;
    }
    if (!paidRoot || paidKey !== makeKey(st)) {
      if (paidHost) mount(paidHost);
      else if (paidRoot || paidKey) clear();
      return;
    }
    if (reuseEl && typeof formatReuseLine === 'function') {
      reuseEl.textContent = formatReuseLine(st.days);
    }
    syncAllControls(st);
    journeyCtl?.update?.();
  }

  function onErased() {
    wipedRates.value = null;
    if (eraseHandlerFn && paidRoot) {
      eraseHandlerFn();
    } else if (reloadFn && paidRoot) {
      reloadFn();
    }
  }

  return {
    mount,
    sync,
    clear,
    onErased,
    reset: clear,
    dispose() {
      paidHost = null;
      clear();
    },
  };
}
