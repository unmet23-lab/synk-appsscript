/* AI 매뉴얼 라이브 웹북 — 화면 글과 고정 값.
 * 원본: SYNK-appsscript/experiences/synk-ai-manual/src/copy.js (설계: ../설계.md)
 * 정한 까닭과 검토 기록은 설계.md에 있다.
 * 책 본문(지휘 스위치 열둘 · 점검표 넷 · 킷 안내)은 여기 두지 않는다. src/data/book.json에 있고 빌드가 쪽에 넣는다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SynkManualCopy = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 책 제목은 인계문(11-30, 가장 최근 말씀)의 것이다. 책 플랜(11-24)은 『자동 모드를 꺼라: AI 실전 매뉴얼』이라 바뀌면 여기 한 곳만 고친다.
  const BOOK = { title: '실전 AI & 바이브 코딩 매뉴얼', edition: 'v1.2' };

  // 사전예약 판(2026-12-01 유호님 「아직 준비가 안됐어 예시로 만들어서 만들어봐. 그림 그려놓고 흐리게 처리하고 (2027.2 출시, 현재 사전예약중)」).
  // 켜져 있으면 build.mjs가 index.html의 PRE 표식만 남긴 정적 쪽을 짓는다. 열람 코드 칸 · 책 본문 · 자료 파일은 싣지 않는다.
  // 책이 나와 실제 자료(src/data · src/kit)를 받으면 끈다.
  const PREORDER = { on: true, release: '2027-02' };

  // 열람 코드. 평문은 공개 저장소에 두지 않는다(저장소 밖 SYNK-보관함/AI매뉴얼/열람코드.txt).
  // 해시 = SHA-256(salt + 대문자로 바꾸고 0-9A-Z 밖 글자를 뺀 코드). 판이 바뀌어 새 코드를 쓰면 목록에 더한다.
  const READER = {
    salt: 'synk-ai-manual-v1:',
    alphabet: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
    length: 12,
    hashes: ['a0f820ca2e314e85abec78342b1f3df5481fbed6bc4fbc497c3dfab27895bc4e'],
  };

  // 이 브라우저에 남기는 것. 이메일은 남기지 않는다.
  const STORE = { reader: 'synk.ai-manual.reader.v1', checklist: 'synk.ai-manual.checklist.v1' };

  // 주간 요약 메일. Phase 1은 꺼서 낸다(설계 「주간 메일 신청」 — 보내는 도구 · 매주 발송 허락 · 서버 한 줄과 처리방침 절이 서면 켠다).
  // 폼은 사전예약 · 웹 문의와 같은 구글 폼이다. 고정 값은 폼의 선택지 글과 한 글자도 다르면 안 된다(app.test.js가 사전예약 copy.js와 견준다).
  const MAIL = { open: false };
  const FORM = {
    action: 'https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse',
    email: 'emailAddress',
    type: 'entry.1425474537',
    body: 'entry.1372278933',
    consent: 'entry.1000387687',
    typeValue: '출시 소식 문의',
    consentValue: '위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',
    marker: '[AI 매뉴얼 주간 요약]',
    consentLine: '동의: 주간 요약 메일 수신(웹북 안내 v1)',
  };

  // 구매처. 주소가 정해지고, 크몽 독자에게 다른 판매처 링크를 보여도 되는지 유호님께 여쭌 뒤에 켠다(설계 D3).
  const BUY = { open: false, links: [] };

  const KIT = { file: 'assets/harness-starter-kit-v1.2.zip', downloadName: '하네스_스타터킷_v1.2.zip' };

  const LIGHTS = {
    keep: { label: '그대로 두세요' },
    watch: { label: '지켜보세요' },
    change: { label: '바꾸세요' },
  };

  const T = {
    pageTitle: '독자 전용 웹북 · 실전 AI & 바이브 코딩 매뉴얼 · SYNK',
    tag: '실전 AI & 바이브 코딩 매뉴얼 · 독자 전용',
    toc: '이 쪽 차례',
    tocItems: [['week', '이번 주'], ['archive', '지난 주'], ['kit', '스타터 킷'], ['switches', '지휘 스위치'], ['check', '발행 전 점검']],

    gateTitle: ['책은 그대로 두고', '바뀐 것만 여기서 봅니다'],
    gateLead: 'AI 도구는 매주 바뀝니다. 이번 주에 작업실을 바꿀지, 어디에 돈을 쓰지 않아도 되는지 매주 월요일에 알려 드립니다.',
    codeLabel: '열람 코드',
    codePlaceholder: 'XXXX-XXXX-XXXX',
    open: '열기',
    opening: '확인하는 중',
    codeHint: '코드는 책 부록 2에 있습니다. 코드에는 0 · O · 1 · I · L이 없어요.',
    inApp: '카카오톡이나 네이버 앱 안에서 열었다면, 다른 브라우저에서는 코드를 한 번 더 넣어요.',
    codeShort: '코드는 12자예요. 지금 {n}자를 넣으셨어요.',
    codeBadChar: '코드에 쓰지 않는 글자({ch})가 있어요. 0은 없고, 비슷한 글자는 8이나 2일 수 있어요.',
    codeWrong: '코드가 맞지 않아요. 부록 2의 코드를 다시 확인해 주세요.',
    noCrypto: '이 브라우저에서는 코드를 확인할 수 없어요. 크롬이나 사파리에서 열어 주세요.',
    noStore: '이 브라우저는 코드를 기억하지 못해서 다음에 다시 물어요.',
    aiLine: 'SYNK는 이 책의 방법으로 AI 강의도 합니다.',
    aiLink: 'AI 강의 둘러보기',
    buyTitle: '책 구매처',

    weekTitle: '{m}월 {n}주차 업데이트',
    slideAll: '한눈에',
    screenTag: 'AI 매뉴얼 · 독자 전용',
    updated: '마지막 갱신 {date}',
    countAll: '지금까지 {n}회',
    countSeason: '{name} {promised}회 가운데 {k}회',
    countPreseason: '{name} 시작 전',
    revised: '고침 {date}',
    waste: '헛돈 경보',
    wasteWhy: '까닭',
    wasteInstead: '대신',
    recipe: '이번 주 레시피',
    recipeWhen: '이럴 때',
    stale: '최신 판을 불러오지 못했어요. 잠시 뒤 새로 고쳐 주세요.',
    empty: '아직 올라온 주가 없어요.',

    archive: '지난 주',
    archiveLead: '지난 판결과 레시피를 낱말로 찾습니다.',
    search: '지난 주에서 찾기',
    searchPlaceholder: '예: 요금제, 래퍼, 상세페이지',
    weeksCount: '{n}주',
    noMatch: '맞는 주가 없어요.',
    openWeek: '펼치기',
    closeWeek: '접기',

    kit: '스타터 킷',
    kitLead: '책 8장의 하네스 파일 여섯 개입니다. 아래에서 바로 읽고 복사할 수도 있습니다.',
    zip: 'ZIP 받기',
    zipMobile: 'ZIP은 컴퓨터에서 받으세요. 휴대폰에서는 아래에서 바로 읽고 복사할 수 있어요.',
    kitTabs: '킷 파일',
    kitLoading: '파일을 불러오는 중이에요.',
    kitFail: '킷 파일을 불러오지 못했어요. 잠시 뒤 새로 고쳐 주세요.',

    switches: '지휘 스위치',
    switchesLead: '책 부록 1 · 5장 · 6장의 지시문 열두 개입니다. 누르면 바로 복사됩니다.',
    switchWhen: '이럴 때 켭니다',

    check: '발행 3분 전 점검',
    checkLead: '올리기 직전에 하나씩 확인합니다. 이 브라우저가 체크를 기억합니다.',
    remaining: '남은 것 {n}',
    allDone: '네 가지 모두 확인했어요.',
    reset: '다시 하기',

    copy: '복사하기',
    copied: '복사했어요',
    copyFail: '길게 눌러 복사해 주세요',

    mail: '주간 요약 메일',
    mailOff: '주간 요약 메일은 준비 중입니다. 이 쪽은 매주 월요일에 바뀝니다.',
    mailLead: '매주 월요일 아침, 바뀐 것만 세 줄로 받아 보세요. 원하시는 분만 신청합니다.',
    email: '이메일',
    emailPlaceholder: 'name@example.com',
    mailPrivacy: '모으는 것은 이메일과 신청 표시, 신청 시각입니다. 매주 월요일 매뉴얼 3줄 요약과 웹북 링크를 보내는 데만 쓰고, 광고 메일은 보내지 않습니다. 언제든 hello@synk.im으로 수신 거부와 삭제를 요청할 수 있습니다. Google Forms로 접수 · 보관됩니다.',
    privacyLink: '개인정보 처리방침',
    consent: '위 안내를 읽고, 주간 요약 메일을 받기 위한 개인정보 수집 · 이용에 동의합니다.',
    send: '신청하기',
    sending: '보내는 중',
    errEmail: '이메일 주소를 다시 확인해 주세요.',
    errConsent: '동의해 주셔야 신청할 수 있어요.',
    errSend: '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',
    done: '신청했어요. 다음 월요일부터 {email}로 보내 드립니다.',

    bridges: 'SYNK의 다른 일',
    bridge1Tag: '01 SHIFT',
    bridge1Title: '실전 AI 특강과 출강',
    bridge1Body: 'AI로 회사를 운영하는 강사진이 회사와 학교로 찾아가 가르칩니다.',
    bridge1Href: '/ai/',
    bridge2Tag: '02 솔리오',
    bridge2Title: '1인 기업 AI 업무 앱',
    bridge2Body: '2027년 2월에 출시합니다. 지금 사전예약을 받고 있습니다.',
    bridge2Href: '/reserve/solio/?lang=ko&from=ai-manual',
    look: '둘러보기',

    noscript: '이 쪽은 자바스크립트가 켜져 있어야 열립니다.',
  };

  return { BOOK, PREORDER, READER, STORE, MAIL, FORM, BUY, KIT, LIGHTS, T };
});
