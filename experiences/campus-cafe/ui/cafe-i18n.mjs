// 화면 글(영어, 한국어). 내용의 글은 core/content.mjs에 있고, 여기에는 화면 틀의 글만 둔다.
// 쉬운 말 표(설계 8-6)를 따른다. 가운뎃점, 줄표, 내부 조어를 쓰지 않는다(시험이 막는다).
const T = (en, ko) => ({ en, ko });

const NUM_KO = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

export const UI = {
  title: T('Campus Cafe', '캠퍼스 카페'),
  dayN: (n) => T(`Day ${n}`, `${n}일째`),
  tagStudent: T('International student', '유학생'),
  tagShift: T('Cafe shift', '카페 당번'),
  notebook: T('Regulars', '단골 수첩'),
  sound: T('Sound', '소리'),
  soundOn: T('Sound on', '소리 켬'),
  soundOff: T('Sound off', '소리 끔'),
  langLabel: T('Screen language', '화면 언어'),

  // 문 열기
  openTitle: T('Opening', '문 열기'),
  newsTitle: T('Today’s news', '오늘 소식'),
  infoKinds: {
    notice: T('Campus notice', '학사 공지'),
    board: T('Student board', '학생 게시판'),
    weather: T('Weather', '날씨'),
    survey: T('Club survey', '동아리 설문'),
    text: T('Text message', '문자'),
  },
  showMeaning: T('Meaning', '뜻 보기'),
  hideMeaning: T('Hide meaning', '뜻 접기'),
  pickMenu: T('Today’s menu, pick two', '오늘의 메뉴 두 가지'),
  pickMenuNote: T('Tap a drink to fill an empty spot.', '음료를 누르면 빈 자리에 들어가요.'),
  emptySlot: T('Empty', '빈 자리'),
  takeOut: (m) => T(`Take ${m.en} off the menu`, `${m.ko} 빼기`),
  pickPromo: T('One line for the door', '문에 붙일 홍보 한 줄'),
  pickSeat: T('Window seats today', '오늘 창가 자리'),
  pickMode: T('How you answer today', '오늘 말하기 방식'),
  modeNote: T('On days you can’t speak aloud, pick Tap to build.', '소리 내기 어려운 날에는 눌러서 만들기를 골라요.'),
  openShop: T('Open the cafe', '가게 열기'),
  openNeeds: T('Pick two drinks, one line, a seat and a way to answer.', '음료 둘, 홍보 한 줄, 자리, 말하기 방식을 골라요.'),

  // 가게 안
  inside: T('Inside the cafe', '가게 안'),
  insideTag: 'INSIDE',
  hallSoon: T('A regular will come up to the counter soon.', '곧 단골을 맞이할 차례예요.'),
  hallClosing: T('The last guests are heading out.', '마지막 손님들이 나가고 있어요.'),
  todayMenu: T('Today’s menu', '오늘의 메뉴'),
  todayPromo: T('On the door', '문에 붙인 말'),
  // 주어를 사람이 아니라 주문으로 둔다(높일 분도 오는 자리라 「들렀어요」로 쓰면 앱이 안 높이는 셈이다)
  bonusCame: (who) => T(`An order came in from ${who.en} too.`, `${who.ko} 주문도 들어왔어요.`),

  // 내 차례
  greet: T('Greet', '맞이하기'),
  pairTitle: T('Two guests are at the counter', '두 손님 차례예요'),
  pairNote: T('Pick who to greet first. The other one waits a little.', '먼저 맞이할 사람을 골라요. 다른 한 사람은 조금 기다려요.'),

  // 카운터
  counterTag: 'COUNTER',
  afterTag: 'AFTER CLOSING',
  hint: T('Coach tip', '코치 힌트'),
  coachTag: 'COACH',
  modelLabel: T('Try it like this', '이렇게 말해 보세요'),
  buildSubmit: T('Say this', '이렇게 말할게요'),
  writeSubmit: T('Write this', '이렇게 쓸게요'),
  buildClear: T('Start over', '다시 놓기'),
  buildEmpty: T('Tap the pieces in order.', '조각을 차례대로 눌러요.'),
  sayPrompt: T('Say it aloud once. Nothing is recorded.', '한 번 소리 내어 말해 보세요. 녹음하지 않아요.'),
  said: T('I said it', '말했어요'),
  skipSay: T('Skip this time', '이번엔 넘길게요'),
  backToHall: T('Back to the cafe', '가게로 돌아가기'),
  afterDone: T('Head home', '집에 가기'),
  chromeChip: T('You got through', '말이 통했어요'),
  tasteNote: T('Any answer is fine here.', '여기서는 무엇을 골라도 괜찮아요.'),

  // 마감
  reviewsTitle: T('Guest notes', '손님 후기'),
  aGuest: T('A guest', '손님'),
  next: T('Next', '다음'),
  writingTitle: T('Something to put up', '가게에 붙일 글'),
  writingPick: T('Your call', '내가 고르는 칸'),
  writingPut: T('Put it up', '붙이기'),
  writingSubmit: T('Hand in the form', '신청서 내기'),
  writingDone: T('All filled in.', '다 채웠어요.'),
  grantTitle: T('Grant application', '지원금 신청'),
  terraceOpen: T('The terrace is open.', '테라스가 열렸어요.'),
  ledgerTitle: T('Seoha’s books', '서하의 장부'),
  todayMoney: T('Came in today', '오늘 모인 돈'),
  account: T('Club account', '동아리 통장'),
  won: T('won', '원'),

  // 꾸미기
  shopTitle: T('Decorate and grow', '꾸미기와 넓히기'),
  shopNote: T('What you buy is yours. Swapping is free.', '한 번 산 것은 내 것이라 바꿔 달아도 돈이 들지 않아요.'),
  buy: T('Buy', '사기'),
  use: T('Use', '달기'),
  inUse: T('In place', '달려 있어요'),
  starter: T('Starter', '처음 물건'),
  notYet: T('A little more and you can get it.', '조금 더 모이면 살 수 있어요.'),
  tomorrow: T('Tomorrow', '내일'),
  endDay: T('End the day', '하루 마치기'),
  endWeek: T('Finish the week', '한 주 마치기'),

  // 한 주 마무리
  firstDay: T('Day 1', '첫날'),
  nowShop: T('Now', '지금'),
  weekChanged: T('Since day 1:', '첫날과 달라진 것:'),
  weekTerrace: T('Terrace opened', '테라스 열림'),
  weekSame: T('The cafe looks the same as on day 1.', '첫날과 같은 모습이에요.'),
  weekNotes: T('From the regulars’ notebook', '단골 수첩에서'),
  weekPracticed: T('What you practiced this week', '이번 주에 연습한 말'),
  weekAgain: T('Phrases that will come back', '다시 만날 말'),
  stageLabel: T('Cafe scene', '카페 장면'),
  blankNow: T('blank to fill now', '지금 채울 빈칸'),
  blankLater: T('blank', '빈칸'),
  weekAgainNote: T('Start over and you will meet these again.', '처음부터 다시 하면 이 말을 다시 만나요.'),
  restart: T('Play again from day 1', '처음부터 다시 하기'),
  restartAsk: T('Start over? The week starts again from day 1.', '처음부터 다시 할까요? 1일째부터 새로 시작해요.'),
  restartYes: T('Start over', '다시 하기'),

  // 단골 수첩
  notebookTitle: T('Regulars’ notebook', '단골 수첩'),
  notebookNote: T('This is what your regulars remember. You can erase it any time.', '단골의 기억에 남은 일이에요. 언제든 지울 수 있어요.'),
  notebookEmpty: T('You haven’t met any regulars yet.', '아직 만난 단골이 없어요.'),
  visits: (n) => T(n === 1 ? 'Talked once' : `Talked ${n} times`, `대화 ${NUM_KO[n] || n} 번`),
  erase: T('Forget', '기억 지우기'),
  eraseAsk: T('Forget for real?', '정말 지울까요?'),
  eraseYes: T('Forget', '지우기'),
  eraseAll: T('Forget everyone', '모두 지우기'),
  cancel: T('Keep', '그대로 두기'),
  close: T('Close', '닫기'),

  // 알림
  saveOff: T('Saving is off in this window. Your progress lasts until you close it.', '이 창에서는 저장이 꺼져 있어요. 창을 닫기 전까지만 이어져요.'),
  repaired: T('The cafe got an update, so today starts again from opening.', '가게 내용이 새로 바뀌어서 오늘은 문 열기부터 다시 해요.'),
  fromBackup: T('Your last save couldn’t be read, so we picked up from the one before.', '마지막 저장을 읽지 못해서 그 앞 저장에서 이어 가요.'),
  dismiss: T('Okay', '알겠어요'),
};

/** 화면 글 하나를 고른다. 한국어 줄({ko, en})을 넘기면 화면 언어 쪽을 고른다. */
export function tx(obj, lang) {
  if (obj == null) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] ?? obj.en ?? obj.ko ?? '';
}

/** 돈: 숫자는 고정폭, 원은 한국어 글꼴(설계 8-2). */
export function money(n, lang) {
  const num = new Intl.NumberFormat(lang === 'ko' ? 'ko-KR' : 'en-US').format(n);
  return { num, unit: lang === 'ko' ? '원' : ' won' };
}
