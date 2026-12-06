/* AI 매뉴얼 라이브 웹북 — 화면 글과 고정 값.
 * 원본: SYNK-appsscript/experiences/synk-ai-manual/src/copy.js (설계: ../설계.md)
 * 정한 까닭과 검토 기록은 설계.md에 있다.
 * 책 본문(요청문 열둘 · 점검표 넷 · 킷 안내 · 실습 칸의 직무와 일)은 여기 두지 않는다. src/data/book.json에 있고 빌드가 쪽에 넣는다.
 * 쪽 제목 · 차례 · 구역 제목처럼 index.html에 바로 적힌 글은 여기 겹쳐 두지 않는다(설계 E21). 여기에는 manual.js가 그리는 글만 둔다.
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
  // 책이 나와 공개할 때 끈다. 본편은 켠 채로 node build.mjs --책판 으로 qa/build-book/에 지어 확인한다(설계 E4).
  const PREORDER = { on: true, release: '2027-02' };

  // 열람 코드. 평문은 공개 저장소에 두지 않는다(저장소 밖 SYNK-보관함/AI매뉴얼/열람코드.txt).
  // 해시 = SHA-256(salt + 대문자로 바꾸고 0-9A-Z 밖 글자를 뺀 코드). 판이 바뀌어 새 코드를 쓰면 목록에 더한다.
  const READER = {
    salt: 'synk-ai-manual-v1:',
    alphabet: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
    length: 12,
    hashes: ['a0f820ca2e314e85abec78342b1f3df5481fbed6bc4fbc497c3dfab27895bc4e'],
  };

  // 이 브라우저에 남기는 것(열쇠 셋, 설계 E10). 이메일은 남기지 않는다.
  // lab: 실습 칸에서 고른 직무와 일, 적던 칸, 할 순서 체크, 저장한 요청문 여섯까지. 어디로도 보내지 않는다.
  const STORE = { reader: 'synk.ai-manual.reader.v1', checklist: 'synk.ai-manual.checklist.v1', lab: 'synk.ai-manual.lab.v1' };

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

  // 사전예약 판의 이메일 접수(12-07). 폼 · 고정 값은 위 FORM을 그대로 쓰고, 문의 내용 첫 줄의 표시와 동의 줄만 다르다.
  // 사전예약 판 빌드는 copy.js를 싣지 않는다(열람 코드 해시가 사전예약 판에 실리지 않게). build.mjs가 FORM과 이 묶음만 골라 쪽에 넣는다.
  const PRE_FORM = {
    marker: '[AI 매뉴얼 시즌 1 사전예약]',
    consentLine: '동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)',
    T: {
      sending: '보내는 중',
      send: '시즌 1 사전예약 신청하기',
      errEmail: '이메일 주소를 다시 확인해 주세요.',
      errConsent: '개인정보 수집과 이용에 동의해 주셔야 신청할 수 있어요.',
      errSend: '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. 계속 안 되면 hello@synk.im으로 메일을 보내 주세요.',
      done: '신청했습니다. 출시와 시즌 1 시작 소식을 {email} 주소로 가장 먼저 보내 드립니다.',
    },
  };

  // 구매처. 주소가 정해지고, 크몽 독자에게 다른 판매처 링크를 보여도 되는지 유호님께 여쭌 뒤에 켠다(설계 D3).
  const BUY = { open: false, links: [] };

  // 받는 파일 이름의 「하네스」는 책 부록 2가 부르는 이름이라 그대로 둔다. 화면 제목과 안내 글에는 쓰지 않는다(설계 E21, DESIGN 5).
  const KIT = { file: 'assets/harness-starter-kit-v1.2.zip', downloadName: '하네스_스타터킷_v1.2.zip' };

  const LIGHTS = {
    keep: { label: '그대로 두세요' },
    watch: { label: '지켜보세요' },
    change: { label: '바꾸세요' },
  };

  const T = {
    // 문턱
    open: '열기',
    opening: '확인하는 중',
    codeShort: '코드는 12자예요. 지금 {n}자를 넣으셨어요.',
    codeBadChar: '코드에 쓰지 않는 글자({ch})가 있어요. 0은 없고, 비슷한 글자는 8이나 2일 수 있어요.',
    codeWrong: '코드가 맞지 않아요. 부록 2의 코드를 다시 확인해 주세요.',
    noCrypto: '이 브라우저에서는 코드를 확인할 수 없어요. 크롬이나 사파리에서 열어 주세요.',
    noStore: '이 브라우저는 코드를 기억하지 못해서 다음에 다시 물어요.',

    // 이번 주 · 지난 주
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
    weeksCount: '{n}주',
    noMatch: '맞는 주가 없어요.',

    // 내 일에 바로 써 보기(실습 칸)
    labRole: '직무',
    labTask: '오늘 줄이고 싶은 일',
    labHint: '예: {hint}',
    labFieldsNote: '비워 둔 칸은 요청문에 [{empty}]으로 들어가고, AI가 만들기 전에 먼저 물어봐요.',
    labPrompt: 'AI에게 보낼 요청문',
    labSave: '이 브라우저에 저장하기',
    labSaved: '저장했어요. 아래 「저장한 요청문」에서 언제든 다시 불러올 수 있어요.',
    labSavedDropped: '저장했어요. 여섯 개가 넘어서 가장 오래된 하나는 빠졌어요.',
    labSaveFail: '이 브라우저에 저장하지 못했어요.',
    labSteps: '할 순서',
    labAllDone: '순서를 모두 마쳤어요.',
    labSavedTitle: '저장한 요청문',
    labEmptySaved: '아직 저장한 요청문이 없어요.',
    labFull: '여섯 개까지 저장돼요. 더 저장하면 가장 오래된 것이 빠져요.',
    labLoad: '불러오기',
    labLoadConfirm: '한 번 더 누르면 불러와요',
    labLoadAsk: '「{name}」에 아직 저장하지 않은 내용이 있어요. 한 번 더 누르면 그 대신 저장한 요청문을 불러와요.',
    labDelete: '지우기',
    labDeleteConfirm: '한 번 더 누르면 지워져요',
    labDeleteAsk: '한 번 더 누르면 이 저장본이 지워져요. 지운 것은 되돌릴 수 없어요.',
    labDeleteFail: '이 화면에서는 지웠지만 브라우저에 저장하지 못해서, 새로 고치면 다시 보일 수 있어요.',
    labLoaded: '「{name}」 요청문을 불러왔어요.',
    labDeleted: '지웠어요.',
    labLocal: '적은 내용과 저장한 요청문은 이 브라우저에만 남고, 어디로도 보내지 않아요. 여럿이 쓰는 컴퓨터라면 나갈 때 모두 지워 주세요.',
    labNoStore: '이 브라우저에는 저장되지 않아요. 새로 고치면 적은 것이 사라지니 요청문을 복사해 두세요.',
    labWipe: '적은 것 모두 지우기',
    labWipeConfirm: '한 번 더 누르면 모두 지워져요',
    labWiped: '적은 것과 저장한 요청문을 모두 지웠어요.',
    labSeeSwitch: '「{name}」 요청문 보기',
    labSeeCheck: '「{name}」 점검표 보기',
    labRolePicked: '{role}의 일 네 가지가 나왔어요. 「{task}」부터 골라 두었어요.',

    // 스타터 킷
    kitTabs: '킷 파일',
    kitLoading: '파일을 불러오는 중이에요.',
    kitFail: '킷 파일을 불러오지 못했어요. 잠시 뒤 새로 고쳐 주세요.',

    // 바로 쓰는 요청문
    switchWhen: '이럴 때',
    switchReady: '먼저 준비',
    switchGuard: '조심할 것',

    // 작업 전후 점검표
    checkTabs: '점검표',
    remaining: '남은 것 {n}',
    allDone: '{name} 점검을 모두 마쳤어요.',
    reset: '이 목록 다시 하기',

    copy: '복사하기',
    copied: '복사했어요',
    copyFail: '길게 눌러 복사해 주세요',

    // 주간 요약 메일(꺼 둠)
    mailOff: '주간 요약 메일은 준비 중입니다. 이 쪽은 매주 월요일에 바뀝니다.',
    mailLead: '매주 월요일 아침, 바뀐 것만 세 줄로 받아 보세요. 원하시는 분만 신청합니다.',
    email: '이메일',
    emailPlaceholder: 'name@example.com',
    mailPrivacy: '모으는 것은 이메일과 신청 표시, 신청 시각입니다. 매주 월요일 매뉴얼 3줄 요약과 웹북 링크를 보내는 데만 쓰고, 광고 메일은 보내지 않습니다. 언제든 hello@synk.im으로 수신 거부와 삭제를 요청할 수 있습니다. Google Forms로 접수 · 보관됩니다.',
    privacyLink: '개인정보처리방침',
    consent: '위 안내를 읽고, 주간 요약 메일을 받기 위한 개인정보 수집 · 이용에 동의합니다.',
    send: '신청하기',
    sending: '보내는 중',
    errEmail: '이메일 주소를 다시 확인해 주세요.',
    errConsent: '동의해 주셔야 신청할 수 있어요.',
    errSend: '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',
    done: '신청했어요. 다음 월요일부터 {email}로 보내 드립니다.',
  };

  return { BOOK, PREORDER, READER, STORE, MAIL, FORM, PRE_FORM, BUY, KIT, LIGHTS, T };
});
