// 화면 글(영어, 한국어, 몽골어). 내용의 글은 core/content.mjs에 있고, 여기에는 화면 틀의 글만 둔다.
// 쉬운 말 표(설계 8-6)를 따른다. 가운뎃점, 줄표, 내부 조어를 쓰지 않는다(시험이 막는다).
// 몽골어는 현지어 절차(역번역, 교정, 카본)를 거친다. 검문 기록은 ../qa/mn-check-20261205/README.md에 있다.
const T = (en, ko, mn) => ({ en, ko, mn });

const NUM_KO = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

/** 몽골어 서수 꼬리. 숫자를 읽는 말의 모음에 맞춘다(1 нэг, 4 дөрөв, 9 ес, 40 дөч, 90 ер는 дэх, 나머지는 дахь). */
const mnOrd = (n) => ([1, 4, 9].includes(n % 10) || [40, 90].includes(n % 100) ? 'дэх' : 'дахь');

export const UI = {
  title: T('Campus Cafe', '캠퍼스 카페', 'Кампус кафе'),
  dayN: (n) => T(`Day ${n}`, `${n}일째`, `${n} ${mnOrd(n)} өдөр`),
  tagStudent: T('International student', '유학생', 'Гадаад оюутан'),
  tagShift: T('Cafe shift', '카페 당번', 'Ээлжийн ажилтан'),
  notebook: T('Regulars', '단골 수첩', 'Байнгын үйлчлүүлэгчид'),
  sound: T('Sound', '소리', 'Дуу'),
  soundOn: T('Sound on', '소리 켬', 'Дуутай'),
  soundOff: T('Sound off', '소리 끔', 'Дуугүй'),
  langLabel: T('Screen language', '화면 언어', 'Дэлгэцийн хэл'),

  // 문 열기
  openTitle: T('Opening', '문 열기', 'Кафе нээх'),
  newsTitle: T('Today’s news', '오늘 소식', 'Өнөөдрийн мэдээ'),
  infoKinds: {
    notice: T('Campus notice', '학사 공지', 'Сургуулийн мэдэгдэл'),
    board: T('Student board', '학생 게시판', 'Оюутны самбар'),
    weather: T('Weather', '날씨', 'Цаг агаар'),
    survey: T('Club survey', '동아리 설문', 'Клубийн судалгаа'),
    text: T('Text message', '문자', 'Мессеж'),
  },
  showMeaning: T('Meaning', '뜻 보기', 'Утгыг харах'),
  hideMeaning: T('Hide meaning', '뜻 접기', 'Утгыг нуух'),
  pickMenu: T('Today’s menu, pick two', '오늘의 메뉴 두 가지', 'Өнөөдрийн цэс, хоёр ундаа'),
  pickMenuNote: T('Tap a drink to fill an empty spot.', '음료를 누르면 빈 자리에 들어가요.', 'Ундаан дээр дарвал хоосон нүдэнд орно.'),
  emptySlot: T('Empty', '빈 자리', 'Хоосон'),
  takeOut: (m) => T(`Take ${m.en} off the menu`, `${m.ko} 빼기`, `Цэснээс ${m.mn ?? m.en} хасах`),
  pickPromo: T('One line for the door', '문에 붙일 홍보 한 줄', 'Хаалган дээр наах нэг мөр зар'),
  pickSeat: T('Window seats today', '오늘 창가 자리', 'Өнөөдрийн цонхны дэргэдэх суудал'),
  pickMode: T('How you answer today', '오늘 말하기 방식', 'Өнөөдрийн хариулах арга'),
  modeNote: T('On days you can’t speak aloud, pick Tap to build.', '소리 내기 어려운 날에는 눌러서 만들기를 골라요.', 'Чанга ярих боломжгүй өдөр «Үг дарж өгүүлбэр зохиох» гэснийг сонгоно.'),
  openShop: T('Open the cafe', '가게 열기', 'Кафегаа нээх'),
  openNeeds: T('Pick two drinks, one line, a seat and a way to answer.', '음료 둘, 홍보 한 줄, 자리, 말하기 방식을 골라요.', 'Хоёр ундаа, нэг мөр зар, суудал болон хариулах аргаа сонгоно.'),

  // 가게 안
  inside: T('Inside the cafe', '가게 안', 'Кафе дотор'),
  insideTag: 'INSIDE',
  hallSoon: T('A regular will come up to the counter soon.', '곧 단골을 맞이할 차례예요.', 'Удахгүй байнгын үйлчлүүлэгчээ угтана.'),
  hallClosing: T('The last guests are heading out.', '마지막 손님들이 나가고 있어요.', 'Сүүлчийн үйлчлүүлэгчид гарч байна.'),
  todayMenu: T('Today’s menu', '오늘의 메뉴', 'Өнөөдрийн цэс'),
  todayPromo: T('On the door', '문에 붙인 말', 'Хаалган дээрх бичиг'),
  // 주어를 사람이 아니라 주문으로 둔다(높일 분도 오는 자리라 「들렀어요」로 쓰면 앱이 안 높이는 셈이다)
  bonusCame: (who) => T(`An order came in from ${who.en} too.`, `${who.ko} 주문도 들어왔어요.`, `${who.mn ?? who.en} бас захиалга өглөө.`),

  // 내 차례
  greet: T('Greet', '맞이하기', 'Угтах'),
  pairTitle: T('Two guests are at the counter', '두 손님 차례예요', 'Лангуун дээр хоёр үйлчлүүлэгч байна'),
  pairNote: T('Pick who to greet first. The other one waits a little.', '먼저 맞이할 사람을 골라요. 다른 한 사람은 조금 기다려요.', 'Хэнийг түрүүлж угтахаа сонгоно. Нөгөө нь жаахан хүлээнэ.'),

  // 카운터
  counterTag: 'COUNTER',
  afterTag: 'AFTER CLOSING',
  hint: T('Coach tip', '코치 힌트', 'Зөвлөгөө'),
  coachTag: 'COACH',
  modelLabel: T('Try it like this', '이렇게 말해 보세요', 'Ингэж хэлээд үзээрэй'),
  buildSubmit: T('Say this', '이렇게 말할게요', 'Ингэж хэлье'),
  writeSubmit: T('Write this', '이렇게 쓸게요', 'Ингэж бичье'),
  buildClear: T('Start over', '다시 놓기', 'Дахин өрөх'),
  buildEmpty: T('Tap the pieces in order.', '조각을 차례대로 눌러요.', 'Хэсгүүдийг дарааллаар нь дарна.'),
  sayPrompt: T('Say it aloud once. Nothing is recorded.', '한 번 소리 내어 말해 보세요. 녹음하지 않아요.', 'Нэг удаа чанга хэлээд үзээрэй. Бичлэг хийхгүй.'),
  said: T('I said it', '말했어요', 'Хэллээ'),
  skipSay: T('Skip this time', '이번엔 넘길게요', 'Энэ удаад алгасъя'),
  backToHall: T('Back to the cafe', '가게로 돌아가기', 'Кафе руу буцах'),
  afterDone: T('Head home', '집에 가기', 'Гэр лүүгээ харих'),
  chromeChip: T('You got through', '말이 통했어요', 'Ойлголцлоо'),
  tasteNote: T('Any answer is fine here.', '여기서는 무엇을 골라도 괜찮아요.', 'Энд юуг ч сонгосон болно.'),

  // 마감
  reviewsTitle: T('Guest notes', '손님 후기', 'Үйлчлүүлэгчдийн сэтгэгдэл'),
  aGuest: T('A guest', '손님', 'Үйлчлүүлэгч'),
  next: T('Next', '다음', 'Дараах'),
  writingTitle: T('Something to put up', '가게에 붙일 글', 'Кафед наах бичиг'),
  writingPick: T('Your call', '내가 고르는 칸', 'Таны сонголт'),
  writingPut: T('Put it up', '붙이기', 'Наах'),
  writingSubmit: T('Hand in the form', '신청서 내기', 'Өргөдлөө өгөх'),
  writingDone: T('All filled in.', '다 채웠어요.', 'Бүгдийг нөхлөө.'),
  grantTitle: T('Grant application', '지원금 신청', 'Тэтгэлгийн өргөдөл'),
  terraceOpen: T('The terrace is open.', '테라스가 열렸어요.', 'Террас нээгдлээ.'),
  ledgerTitle: T('Seoha’s books', '서하의 장부', 'Сөхагийн тооцооны дэвтэр'),
  todayMoney: T('Came in today', '오늘 모인 돈', 'Өнөөдрийн орлого'),
  account: T('Club account', '동아리 통장', 'Клубийн данс'),
  won: T('won', '원', 'вон'),

  // 꾸미기
  shopTitle: T('Decorate and grow', '꾸미기와 넓히기', 'Чимэглэж, өргөжүүлэх'),
  shopNote: T('What you buy is yours. Swapping is free.', '한 번 산 것은 내 것이라 바꿔 달아도 돈이 들지 않아요.', 'Нэг удаа авсан зүйл таных тул сольж тавихад мөнгө төлөхгүй.'),
  buy: T('Buy', '사기', 'Авах'),
  use: T('Use', '달기', 'Тавих'),
  inUse: T('In place', '달려 있어요', 'Тавьсан'),
  starter: T('Starter', '처음 물건', 'Анхны зүйл'),
  notYet: T('A little more and you can get it.', '조금 더 모이면 살 수 있어요.', 'Дахиад жаахан цуглуулбал авч болно.'),
  tomorrow: T('Tomorrow', '내일', 'Маргааш'),
  endDay: T('End the day', '하루 마치기', 'Өдрөө дуусгах'),
  endWeek: T('Finish the week', '한 주 마치기', 'Долоо хоногоо дуусгах'),

  // 한 주 마무리
  firstDay: T('Day 1', '첫날', 'Эхний өдөр'),
  nowShop: T('Now', '지금', 'Одоо'),
  weekChanged: T('Since day 1:', '첫날과 달라진 것:', 'Эхний өдрөөс өөрчлөгдсөн нь:'),
  weekTerrace: T('Terrace opened', '테라스 열림', 'Террас нээгдсэн'),
  weekSame: T('The cafe looks the same as on day 1.', '첫날과 같은 모습이에요.', 'Кафе эхний өдрийнхтэйгээ адилхан харагдаж байна.'),
  weekNotes: T('From the regulars’ notebook', '단골 수첩에서', 'Байнгын үйлчлүүлэгчдийн дэвтрээс'),
  weekPracticed: T('What you practiced this week', '이번 주에 연습한 말', 'Энэ долоо хоногт дадлага хийсэн үгс'),
  weekAgain: T('Phrases that will come back', '다시 만날 말', 'Дахин тааралдах үгс'),
  stageLabel: T('Cafe scene', '카페 장면', 'Кафены дүр зураг'),
  blankNow: T('blank to fill now', '지금 채울 빈칸', 'одоо нөхөх хоосон зай'),
  blankLater: T('blank', '빈칸', 'хоосон зай'),
  weekAgainNote: T('Start over and you will meet these again.', '처음부터 다시 하면 이 말을 다시 만나요.', 'Эхнээс нь дахин тогловол эдгээр үгтэй дахин тааралдана.'),
  restart: T('Play again from day 1', '처음부터 다시 하기', 'Эхний өдрөөс дахин тоглох'),
  restartAsk: T('Start over? The week starts again from day 1.', '처음부터 다시 할까요? 1일째부터 새로 시작해요.', 'Эхнээс нь дахин эхлэх үү? 1 дэх өдрөөс шинээр эхэлнэ.'),
  restartYes: T('Start over', '다시 하기', 'Дахин эхлэх'),

  // 단골 수첩
  notebookTitle: T('Regulars’ notebook', '단골 수첩', 'Байнгын үйлчлүүлэгчдийн дэвтэр'),
  notebookNote: T('This is what your regulars remember. You can erase it any time.', '단골의 기억에 남은 일이에요. 언제든 지울 수 있어요.', 'Байнгын үйлчлүүлэгчдийн санаж буй зүйлс энд байна. Хүссэн үедээ устгаж болно.'),
  notebookEmpty: T('You haven’t met any regulars yet.', '아직 만난 단골이 없어요.', 'Одоогоор байнгын үйлчлүүлэгчтэй уулзаагүй байна.'),
  visits: (n) => T(n === 1 ? 'Talked once' : `Talked ${n} times`, `대화 ${NUM_KO[n] || n} 번`, `${n} удаа ярилцсан`),
  erase: T('Forget', '기억 지우기', 'Дурсамжийг устгах'),
  eraseAsk: T('Forget for real?', '정말 지울까요?', 'Үнэхээр устгах уу?'),
  eraseYes: T('Forget', '지우기', 'Устгах'),
  eraseAll: T('Forget everyone', '모두 지우기', 'Бүгдийг устгах'),
  cancel: T('Keep', '그대로 두기', 'Хэвээр үлдээх'),
  close: T('Close', '닫기', 'Хаах'),

  // 알림
  saveOff: T('Saving is off in this window. Your progress lasts until you close it.', '이 창에서는 저장이 꺼져 있어요. 창을 닫기 전까지만 이어져요.', 'Энэ цонхонд хадгалалт унтраалттай байна. Цонхоо хаах хүртэл л үргэлжилнэ.'),
  repaired: T('The cafe got an update, so today starts again from opening.', '가게 내용이 새로 바뀌어서 오늘은 문 열기부터 다시 해요.', 'Кафены агуулга шинэчлэгдсэн тул өнөөдөр нээлтээс нь дахин эхэлнэ.'),
  fromBackup: T('Your last save couldn’t be read, so we picked up from the one before.', '마지막 저장을 읽지 못해서 그 앞 저장에서 이어 가요.', 'Сүүлийн хадгалалтыг уншиж чадаагүй тул түүний өмнөх хадгалалтаас үргэлжлүүлнэ.'),
  dismiss: T('Okay', '알겠어요', 'Ойлголоо'),
};

/** 화면 언어. 카페가 받는 값은 이 셋뿐이고, 그 밖의 값은 받지 않는다. */
export const LANGS = ['en', 'mn', 'ko'];

/** 화면 글 하나를 고른다. 한국어 줄({ko, en, mn})을 넘기면 화면 언어 쪽을 고른다. 몽골어가 없는 글은 영어로 둔다. */
export function tx(obj, lang) {
  if (obj == null) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] ?? obj.en ?? obj.ko ?? '';
}

/** 뜻 풀이의 언어: 몽골어 화면은 몽골어, 그 밖에는 영어다(한국어 화면에서 펼치는 뜻도 지금처럼 영어). */
export const meanLang = (lang) => (lang === 'mn' ? 'mn' : 'en');

/**
 * 한국어 줄의 뜻 하나와 그 글의 언어. 몽골어 화면인데 몽골어 뜻이 없는 줄(몽골어를 붙이기 전의 저장)은 영어로 보인다.
 * @returns {{ text: string, lang: 'en'|'mn' }}
 */
export function meaning(line, lang) {
  if (meanLang(lang) === 'mn' && line?.mn) return { text: line.mn, lang: 'mn' };
  return { text: line?.en ?? '', lang: 'en' };
}

/** 돈: 숫자는 고정폭, 원은 한국어 글꼴(설계 8-2). */
export function money(n, lang) {
  const num = new Intl.NumberFormat(lang === 'ko' ? 'ko-KR' : lang === 'mn' ? 'mn-MN' : 'en-US').format(n);
  return { num, unit: lang === 'ko' ? '원' : lang === 'mn' ? ' вон' : ' won' };
}
