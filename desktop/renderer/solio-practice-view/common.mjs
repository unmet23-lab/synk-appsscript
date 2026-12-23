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

export const MISSING = '[확인 필요]';
const SINGLE_INVIS_RE = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/;
const MULTI_INVIS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
export const SINGLE_INVIS_G = /[\u0000-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]/g;

export const PROFILE_LABELS = {
  brand: '상호 또는 브랜드명',
  industry: '업종',
  product: '대표 상품 또는 서비스',
  price: '대표 가격(원)',
  target: '주요 고객층',
};
export const PROFILE_KEYS = ['brand', 'industry', 'product', 'price', 'target'];

export const TONE_OPTIONS = [
  ['polite', '정중한 말투'],
  ['plain', '담백한 말투'],
  ['warm', '따뜻한 말투'],
];
export const TONE_SET = new Set(['plain', 'polite', 'warm']);

export const TASK_KINDS = [
  ['inquiry', '미처리 문의'],
  ['quote', '보낸 견적 후속'],
  ['delivery', '납기 일정'],
];
export const TASK_KIND_LABELS = {
  inquiry: '미처리 문의',
  quote: '보낸 견적 후속',
  delivery: '납기 일정',
};
export const TASK_STAGE_LABELS = {
  overdue: '기한 지남',
  today: '오늘 기한',
  soon: '기한 임박',
  later: '예정 일정',
};
export const TASK_STAGE_ORDER = {
  overdue: 0,
  today: 1,
  soon: 2,
  later: 3,
};

let deskUid = 0;
export function nextDeskId(prefix) {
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

export function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

export function detachNode(node) {
  if (node && node.parentNode && node.parentNode.removeChild) {
    node.parentNode.removeChild(node);
  }
}

export function ensurePracticeStyle(doc) {
  if (!doc || doc.getElementById?.('solio-practice-style')) return;
  const target = doc.head || doc.documentElement;
  if (!target?.appendChild) return;
  const st = el(doc, 'style');
  st.id = 'solio-practice-style';
  st.textContent = PRACTICE_CSS;
  target.appendChild(st);
}

export function hasBrokenSurrogates(s) {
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

export function stripBrokenSurrogates(s) {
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

export function hasSingleBadChars(s) {
  return SINGLE_INVIS_RE.test(s) || hasBrokenSurrogates(s);
}

export function hasMultiBadChars(s) {
  return MULTI_INVIS_RE.test(s) || hasBrokenSurrogates(s);
}

export function cleanServerLine(raw, maxLen = 64) {
  if (typeof raw !== 'string') return '';
  const s = stripBrokenSurrogates(raw.replace(SINGLE_INVIS_G, ' ')).trim();
  if (s.length <= maxLen) return s;
  const end = s.charCodeAt(maxLen - 1) >= 0xd800 && s.charCodeAt(maxLen - 1) <= 0xdbff ? maxLen - 1 : maxLen;
  return s.slice(0, end).trim();
}

export function pickSafeText64(raw) {
  if (typeof raw !== 'string' || hasSingleBadChars(raw)) return '';
  const t = raw.trim();
  return t.length >= 1 && t.length <= 64 ? t : '';
}

export function checkNameInput(raw, allowEmpty, label = '상품 이름') {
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

export function checkUnitInput(raw, allowEmpty) {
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

export function checkTermsInput(raw) {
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

export function checkInquiryInput(raw) {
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

export function parseStrictInt(raw, max) {
  const s = String(raw ?? '').trim();
  if (!/^[1-9]\d{0,9}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= 1 && n <= max ? n : null;
}

export function parseOptionalInt(raw, max, label, maxText) {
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

export function parseSingleWonPrice(raw) {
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

export function parseMinutePair(rawBefore, rawAfter) {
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

export function fmtWon(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function setInvalid(inp, bad) {
  if (!inp) return;
  if (bad) inp.setAttribute?.('aria-invalid', 'true');
  else if (inp.removeAttribute) inp.removeAttribute('aria-invalid');
  else inp.setAttribute?.('aria-invalid', 'false');
}

export function getTodayKst() {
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

export function isValidIsoDate(str) {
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

export function addOneYearIso(iso) {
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

export function humanizeProfileToken(raw) {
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
