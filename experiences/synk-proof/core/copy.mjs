// SYNK Proof 확정 문구표(정본 계약 v3.1 2.2절). 한 글자도 바꾸지 않는다.

export const COPY = Object.freeze({
  title: 'AI가 쓴 티를 지우고, 틀린 사실을 잡습니다.',
  subtitle: '초안을 붙여 넣으면 문체는 자연스럽게 다듬고, 숫자, 날짜, 출처의 빈틈만 10초 안에 짚어 드립니다.',
  personas: Object.freeze(['거래처 대표', '상사와 동료', '고객과 구독자', '심사위원과 면접관', '일반 독자']),
  buttons: Object.freeze({
    start: '마감 점검 시작',
    keep: '원문 유지',
    apply: '이 제안 적용',
    applyAll: '전체 제안 적용',
    checkSource: '출처 직접 확인',
    copyFinal: '마감본 복사',
    clear: '초안 비우기',
    sample: '샘플 제안서 넣어 보기',
  }),
  maskToggle: Object.freeze({ preview: '가림 결과 미리 보기', original: '원문으로 보기' }),
  badges: Object.freeze({
    factLocked: '숫자, 날짜, 주요 표기 확인됨',
    factRestored: '사실 변경 감지로 원문 복구됨',
    slop: 'AI 말투 감지',
    verified: '출처 확인됨',
    unverified: '출처 확인 필요',
    contradicted: '출처와 불일치',
    readerStop: '독자가 멈출 문장',
    piiActive: '개인정보 패턴 자동 가림 적용 중',
  }),
  empty: '메일, 제안서, 블로그, 보고서 초안을 여기에 붙여 넣어 주세요. 샘플 초안으로 바로 체험해 볼 수도 있습니다.',
  privacy: '입력하신 글은 SYNK 서버에 저장하지 않으며 이 화면을 닫으면 바로 사라집니다.',
  adapterNotice: '연결한 외부 AI 제공자에는 감지된 개인정보 패턴을 가린 본문만 전달되며, 해당 제공자의 보관 정책에 따라 처리됩니다.',
});

/* 계약 문구표 밖 보조 문구(보고서에 따로 기재) */
export const MICROCOPY = Object.freeze({
  brand: 'SYNK Proof',
  personaGroup: '읽을 사람',
  draftLabel: '초안',
  resultsLabel: '점검 결과',
  finalLabel: '마감본',
  maskedLabel: '외부로 나갈 때의 모습',
  copied: '복사했습니다.',
  copyFailed: '복사하지 못했습니다. 마감본을 직접 선택해 복사해 주세요.',
  applied: '적용됨',
  kept: '원문 유지됨',
  noFindings: '고칠 문장을 찾지 못했습니다.',
  stale: '초안이 바뀌었습니다. 마감 점검을 다시 시작해 주세요.',
  tooLong: '초안은 2만 자까지 점검합니다.',
  suggestionLabel: '제안',
  originalLabel: '원문',
  emptyDraft: '먼저 점검할 초안을 붙여 넣어 주세요.',
  sampleSwapped: '샘플 초안으로 바꿨습니다.',
  restoreDraft: '내 초안 되돌리기',
  /** 카드 머리 표기: 초안에 나온 순번(문장 1, 문장 2) */
  sentenceNo: (n) => `문장 ${n}`,
  removalSuggestion: '이 문장은 지우는 편이 자연스럽습니다.',
});
