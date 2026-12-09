// SYNK Think 확정 문구표
// 정본: docs/SHIFT/신규5종_20261209/WaveA_정밀계약_20261209.md 3.2절 (변형 금지)
// 화면에 나가는 확정 문구는 모두 이 한 곳에서만 꺼내 쓴다.

export const COPY = Object.freeze({
  title: 'AI에게 묻기 전, 90초만 먼저 생각해 보세요.',
  subtitle: '두서없이 말하거나 짧게 적어도 괜찮습니다. 답을 대신 써 주지 않고, 내 생각이 또렷해지는 질문 두 가지만 돌려드립니다.',
  presets: Object.freeze([
    Object.freeze({ id: 'free', label: '자유 정리' }),
    Object.freeze({ id: 'plan', label: '새 기획 세우기' }),
    Object.freeze({ id: 'decision', label: '어려운 결정 내리기' }),
    Object.freeze({ id: 'talk', label: '대화나 발표 준비' }),
  ]),
  buttons: Object.freeze({
    writeText: '글로 짧게 적기',
    speakVoice: '음성으로 말하기',
    finishSpeaking: '말하기 마치기',
    getQuestions: '질문 두 가지 받기',
    makeCard: '1장 생각 카드 만들기',
    copyBrief: 'AI에 넘길 브리프 복사',
    saveTemp: '이 기기에 임시 저장',
    clearAll: '기록 모두 지우기',
    newThought: '새 생각 시작',
  }),
  forkOptions: Object.freeze({
    A: '선택 A',
    B: '선택 B',
    custom: '직접 적기',
  }),
  notices: Object.freeze({
    voiceExternal: '음성 인식은 브라우저 제조사 서버로 목소리가 전달될 수 있습니다. 건강, 돈, 가족 같은 민감한 고민은 이 기기에서만 처리되는 글로 적기를 권장합니다.',
    noRawAudio: '음성 파일은 따로 녹음하거나 저장하지 않습니다.',
    voiceFallback: '마이크를 쓸 수 없거나 음성 인식이 끊겼습니다. 지금까지 적힌 내용부터 글로 이어서 정리할 수 있습니다.',
    quietPlace: '마이크를 쓸 수 없는 자리라면 글로 짧게 적어도 똑같이 정리됩니다.',
    sensitiveLock: '민감한 개인 내용이 감지되어 이 기기 저장소에 남기지 않습니다. 탭을 닫으면 바로 사라집니다.',
    sensitiveBanner: '민감한 개인 내용이 포함되어 있습니다. 외부 AI에 붙여 넣기 전에 실명이나 민감한 숫자를 지워 주세요.',
    antiSpoiler: '해답을 대신 쓰지 않고 판단 기준만 정리했습니다.',
  }),
  cardTitles: Object.freeze({
    coreJudgment: '내 핵심 판단',
    chosenTradeoffs: '내가 세운 기준과 포기한 것',
    openAssumptions: '아직 확인이 필요한 가정',
    aiPromptBrief: 'AI에게 바로 넘길 실행 브리프',
  }),
  // 3.2절 밖, 네온 확정 상태 알림 문구(복사, 임시 저장 결과를 화면 낭독기와 눈으로 함께 알린다)
  status: Object.freeze({
    copied: '브리프를 복사했습니다.',
    copyFailed: '복사하지 못했습니다. 아래 브리프를 직접 복사해 주세요.',
    saved: '이 기기에 임시 저장했습니다.',
  }),
  // 3.2절 밖, 네온 확정 보조 단추 문구(갈림길 화면에서 확인 칸으로 돌아간다)
  actions: Object.freeze({
    editThought: '내 생각 고치기',
  }),
  // 3.2절 밖, 네온 확정 남은 시간 알림 문구(시각 링 대신 화면 낭독기로만 알린다)
  timeAlerts: Object.freeze({
    left30: '남은 시간 30초입니다.',
    left10: '남은 시간 10초입니다.',
    expired: '90초가 끝나 글 확인 화면으로 옮겼습니다.',
  }),
  weeklyTemplate: '이번 주 내 생각을 먼저 정리한 작업 {sessions}회, 스스로 좁힌 결정 갈림길 {forks}건',
});

export function formatWeekly({ sessions = 0, forks = 0 } = {}) {
  const s = Number.isFinite(sessions) && sessions >= 0 ? Math.floor(sessions) : 0;
  const f = Number.isFinite(forks) && forks >= 0 ? Math.floor(forks) : 0;
  return COPY.weeklyTemplate.replace('{sessions}', String(s)).replace('{forks}', String(f));
}

// 1.5단계 보조 문구(3.2절 밖, 확정 문구표에 없는 새 라벨). 담백한 명사형 최소 문구로 두고 보고에 따로 적는다.
export const MICROCOPY = Object.freeze({
  // 구조도 카드 내려받기(이 브라우저 안에서 만들어 이 기기에만 저장한다)
  exportImage: '카드 이미지 저장',
  exportMarkdown: '마크다운 저장',
  exportImageDone: '카드 이미지를 저장했습니다.',
  exportMarkdownDone: '마크다운 파일을 저장했습니다.',
  exportFailed: '파일을 만들지 못했습니다.',
  // 민감 내용이 든 카드를 파일로 남기기 전 확인
  guardTitle: '민감한 내용이 든 카드',
  guardBody: '파일에는 적은 내용이 그대로 들어갑니다. 저장한 파일은 이 기기에만 남습니다.',
  guardConfirm: '그대로 저장',
  guardCancel: '취소',
  // 카드 이미지와 마크다운의 칸 이름(앱 카드 칸과 같은 말)
  chosen: '고른 기준',
  gaveUp: '포기한 것',
  gaveUpCustom: '직접 적은 기준 밖의 나머지',
  // 음성에서 글로 넘어온 까닭(폴백 안내 위의 작은 표지)
  fallbackReasons: Object.freeze({
    permission: '마이크 권한 꺼짐',
    unsupported: '음성 인식을 지원하지 않는 브라우저',
    device: '마이크 연결 안 됨',
    quiet: '목소리 감지 안 됨',
    network: '음성 인식 연결 끊김',
    other: '음성 인식 끊김',
  }),
});

// 음성 폴백 코드 → 표지 열쇠
export function fallbackReasonLabel(code) {
  const r = MICROCOPY.fallbackReasons;
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed': return r.permission;
    case 'unsupported': return r.unsupported;
    case 'audio-capture': return r.device;
    case 'no-speech': return r.quiet;
    case 'network': return r.network;
    default: return code ? r.other : '';
  }
}
