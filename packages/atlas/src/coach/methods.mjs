// 코치 메서드 이름(설계 §8의 표). 입구(loader/loader.js)의 METHODS와 같아야 한다(시험이 두 목록을 견준다).
// 의존이 없는 잎 파일이라 unit 시험이 부른다 — 코치 본체(index.mjs)는 두뇌(ts-fsrs)를 부른다.
// 결과의 why · idle · none은 메서드가 아니라 결과의 칸이다. 없애는 것(followups · syncPort · memoryPort · mapVersion 비교)은 두지 않는다.
export const COACH_METHODS = Object.freeze([
  // 그대로
  'recommend',
  'present',
  'help',
  'delivery',
  'answer',
  'exclude',
  'recheck',
  'summary',
  'exposure',
  'finishSet',
  'feedback',
  'live',
  'today',
  'presentation',
  'reset',
  'dispose',
  // 더함
  'plan',
  'due',
  'tell',
  'synced', // 첫 받기의 결과를 한도 안에서(단계 4 계획 §18-5-5 G4 — 처음인 기기의 판 정하기)
  'guestRecords', // 손님 → 계정 옮기기(단계 4 계획 §18-5-3 — 경계 표지 · 다섯 걸음)
  'itemUnits', // 지도 문항의 단위(단계 4 계획 §19-3 — 생활 복습 → 생활 단위, 제품이 단위를 짓지 않는다)
  'exposures', // 묶음 만남 — 여러 문항의 exposure()를 한 번에(단계 4 계획 §21-3 — 판을 여는 진단 · 시작점 고르기)
  'lookback', // 30일째 문장의 수 — 손님과 동의를 끈 계정(단계 4 계획 §21-7, 서버 길 계정은 null)
  'watch', // 받기 알림 — 문서 밖의 답이 들어왔다(receive · refresh만, 단계 4 계획 §21-20)
  'pull', // 지금 받기 — 서버 길 계정만, 학습일 답보다 기기가 뒤처졌을 때 셸이 그 답의 자리마다 한 번(단계 4 계획 §21-22)
  'firstAnswers', // 예상 급수의 근거 수 — 손님과 동의를 끈 계정(단계 4 계획 §21-23의 2, 서버 길 계정은 null)
  'excludeResponse', // 판 응답을 빼는 문 — 판 응답(feedback.given)만 받는다(단계 4 계획 §22-5)
  'responses', // 판 응답 목록 — 「내가 남긴 응답」 · 짧은 연습 길이(단계 4 계획 §22-5)
  'untell', // 본인 말 되돌리기 — { event, stored }, 본인 말 사건만 받는다(단계 4 계획 §22-6 · 4-5 끝 판 GPT GB4)
  'startSet', // 판 열기 — recommend 없이 present만 하는 판의 길이(단계 4 계획 §23-6 · 설계 주인 11-19 밤)
  'capabilities', // 이 개정을 아는 코치인가(미리 서울 기록 약속 개정안 5-1) — { setVariants, appTag, appReset, appMove }
  'clearPoint', // 이 앱의 비운 자리 { gen, turn }(개정안 5-2) — 꼬리를 읽은 뒤, 손님 appTag 코치만
  'completeSet', // 갚을 마침 { ok, completionId }(개정안 5-1) — 문서가 닫혀 마침을 못 쓴 판, setVariants 코치만
  'answerLog', // 놓침 기록 — 이 기기의 2판 제시와 첫 판정 답, 창 경계 floor(단계 4 계획 §25-5 — 놓친 곳 카드, 게임 겉에는 주지 않는다)
  'setBook', // 지금 책 이름 — 체험 표시 게임의 손님 코치(계정 잇기 설계 5절 · D5)
  'books', // 책 읽기 — 지금 손님 책과 옮김 표지마다의 사건 수 · 마지막 번호(D5 요약과 결정 전 다시 확인)
  'moveBook', // 옮김 표지 쓰기 — 표지 한 줄이 결정이다(D5 옮기기 4, 계정 코치는 곧 넣기까지)
  'takeMoved', // 옮긴 책 넣기 — 계정 코치(D5 옮기기 6)
  'dropBooks', // 옮긴 책의 낮은 세대 사본 지우기 — 손님 코치(D7 · D4 계정에 남은 이 앱 기록 지우기)
]);
