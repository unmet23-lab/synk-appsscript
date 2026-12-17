// 미리 서울 — 화면 글 두 벌 (영어, 몽골어) (2026-12-10)
//
// 영어는 승인된 첫 시안(docs/디자인/몽글앱_첫시안_20261204)의 글을 이었고, 몽골어의 새 화면 다섯은 12-09에 검수한
// 시안(docs/디자인/몽글앱_하루짜임시안_20261208)의 글이다. 한 자리에는 한 언어만 쓰고, 배우는 글자와 낱말은 한국어 그대로 둔다. 몽골어 문장 속 몽글은 10-19 결정의 「Монгль」로 쓴다.
// 튜터의 말은 여기에 두지 않는다(tutor/lines.json). 두 벌의 열쇠가 같은지는 시험이 지킨다.

const en = {
  brand: 'SYNK HANGUL 365', close: 'Close', next: 'Next', day: n => `Day ${n}`, min: n => `${n} min`,
  // 첫 화면
  titleSay: 'You just landed in Seoul. Read your first sign today.', tapStart: 'Tap to start', cueSub: 'Day 1, 20 min', start: n => `Start Day ${n}`,
  // 길
  places: ['Bag shop', 'Bakery', 'Flower shop', 'Café', 'Ramen shop', 'Bookshop', 'School'],
  goTo: ['To the bag shop', 'To the bakery', 'To the flower shop'], resume: 'Continue', evening: 'Evening review', readMore: 'Read more signs',
  opensOn: n => `Opens on Day ${n}.`, tomorrow: 'Tomorrow', soon: 'The next shops are still being built.',
  mapSay: ['One sign a day.\nThe whole street in a week.', 'You can read 가 now.', 'It smells like bread.', 'You can read 빵 and 가방 now.', 'The tulips just came in.', 'You can read 꽃 now.'],
  dayDone: n => `Day ${n} done`, settings: 'Settings',
  // 오늘 한 장
  cSay: { 1: ['Today, read the first letter of this sign.', 'You read the first letter, 가.', 'Now you can read this whole sign.'], 2: ['Today, read this whole sign.', 'You read this whole sign.'], 3: ['Today, read this whole sign.', 'You read this whole sign.'] },
  replay: n => `Replay Day ${n}`, street: 'Back to the street',
  // 차례 이름
  order: { morning: 'Morning walk', scene: 'Today’s scene', homework: 'Homework', night: 'Evening review', more: 'More signs', return: 'Welcome back' },
  later: 'Continue later',
  // 간판 읽기
  how: 'Listen to both sounds, then pick one', ear: n => `Sound ${n}`, earOk: 'Pick a sound', earIs: n => `It’s Sound ${n}`, earNo: x => `That was ${x}. Try the other one.`,
  why: { 나: 'That was 나. It has ㄴ, but the sign doesn’t.', 방: 'That was 방. It has one ㅂ, but the sign has two.', 공: 'That was 공. It has ㅇ, but the sign doesn’t.' },
  notYet: 'Not yet. Find 가 first.',
  // 첫날
  introSay: 'Mongle can’t read this sign yet.', introBody: 'Tap the glowing letter to learn it.',
  listen: 'Listen', newLetter: 'New letter', aSay: 'This is ㅏ. It sounds like a.', aBody: 'Like the a in father. Its short stroke points right.',
  gSay: 'This is ㄱ. It sounds like g.', gBody: 'Its shape is a street lamp, 가로등 in Korean.',
  build: 'Build a letter', buildWord: 'Build a word', gaSay: 'Drag ㄱ next to ㅏ.', gaBody: 'It’s the same ㄱ. Beside ㅏ, it leans a little.', gaDone: 'You made 가.',
  naSay: 'Tap ㄴ to join ㅏ.', naDone: 'You made 나.', naBody: 'ㄴ sounds like n. Its shape is a laptop, 노트북 in Korean.',
  write: 'Write', trSay: 'Trace 가 with your finger.', clear: 'Clear', trDone: 'That’s 가. Nicely done.',
  hear: 'Listen', liSay: 'Which one did you hear?', again: 'Play again', right: x => `Yes, that’s ${x}.`, wrong: x => `That one is ${x}. Listen again.`,
  slip: 'Order slip', yourSlip: 'Your order', askSay: 'Order a bag. One piece is missing.', askFix: 'Which piece makes it 가방?', askRight: 'Now it says 가방. Here is your bag.', askWrong: 'That’s ㄴ. It sounds like n.', bag: 'bag',
  fixedLbl: 'All set', fixDone: 'Hear the new word.', oneMore: 'Good. One more piece.',
  sgAsk: ['How do you read this letter?', 'How do you read this sign?'], sgSay: 'You read the first letter, 가.', sgBody: '가방 means bag. Tomorrow you read the whole sign.',
  // 둘째 날
  bSay: 'This is ㅂ. It sounds like b.', bBody: 'Its shape is a basket, 바구니 in Korean.',
  ngSay: 'At the bottom, ㅇ sounds like ng.', ngBody: 'Its shape is a ball, 공 in Korean. Listen to how 공 ends.',
  bangSay: 'Put ㅂ beside ㅏ, and ㅇ below.', bangGloss: '방 means room.', ppSay: 'Add one more ㅂ.', ppGloss: '빵 means bread.', ppNote: 'Side by side, each ㅂ gets slimmer.',
  puffLbl: 'Listen and look', puffSay: 'Tap both. Watch the tissue.', puffDone: '방 moves the tissue. 빵 keeps it still.', puffTip: 'Try it with a hand in front of your mouth.', room: 'room', bread: 'bread',
  teach: 'Fix the note', wrote: 'Mongle’s note', te2Say: 'Mongle asked for bread and got a\u00a0room\u00a0key.', fix2: 'Which piece makes it 빵?', te2Right: 'Now it says 빵. Mongle gets its bread.', te2Wrong: 'ㄴ doesn’t fit here. Add the same letter again.',
  sg2Say: 'You read the whole sign, 빵.', sg2Body: '빵 means bread.',
  // 셋째 날
  oAsk: 'Tap ㅏ to lay it down.', oSay: 'This is ㅗ. It sounds like o.', oBody: 'Like the o in go, but keep your lips still. Its short stroke points up.',
  chSay: 'At the bottom, ㅊ sounds like t.', chBody: 'Its shape is two flowers hung up to dry. Listen to how 꽃 ends.',
  gongSay: 'Slide ㅗ in under ㄱ.', gongGloss: '공 means ball.', gongNote: 'ㅗ goes below, not beside.',
  kkotSay: 'Add one more ㄱ. Swap ㅇ for ㅊ.', kkotGloss: '꽃 means flower.', kkotNote: 'Say ㄲ tight, with no puff, like the ㅃ in 빵.',
  text: 'Your message', yourText: 'To the flower shop', ask3Say: 'Text the shop for flowers.', fix3: 'Which two pieces make it 꽃?', ask3Right: 'Now it says 꽃. The\u00a0flowers are here.', ask3Wrong: 'There’s no ㄴ in 꽃. Listen again.', flower: 'flower',
  sg3Say: 'You read the whole sign, 꽃.', sg3Body: '꽃 means flower. It even looks like one.',
  // 읽을 곳마다 할 일 한 줄
  read: {
    sign1a: 'Read the first letter of the bag shop sign.', sign1: 'Read the whole bag shop sign.', sign2: 'Read the bakery sign.', sign3: 'Read the flower shop sign.',
    choco: 'Read the name on the chocolate.', exit: 'Read the first two letters on the door.', phone: 'A message for Mongle. Read the first letter.', twosigns: 'Two shop signs start with the same letter. Read it.',
    fruit: 'Read the price card at the fruit shop.', route: 'Read the first letter of this bus stop.', window: 'Read the first word on the window notice.', breadbag: 'Read the word on the bread bag.',
    menu: 'Read this item on the bakery menu.', workshop: 'Read the sign of the workshop in the alley.', ballcase: 'Read the price card at the sports shop.', flowersign: 'Read the sign with the flower.',
  },
  // 읽은 뒤의 뜻
  mean: {
    가: '가게 is a shop and 가구 is furniture. Both start with 가.', 나: '나 means I or me.', 가나: '가나 is how Korean writes Ghana.', 나가: 'It’s the start of 나가는 곳, the way out.',
    가방: '가방 means bag.', 바나나: '바나나 means banana.', 강: '강 means river.', 방: '방 means room.', 빵: '빵 means bread.',
    꽃빵: '꽃빵 is a soft steamed bun shaped like a flower.', 바나나빵: '바나나빵 means banana bread.', 공방: '공방 is a small workshop where things are made by hand.', 공: '공 means ball.', 꽃: '꽃 means flower.',
  },
  youRead: x => `You read it: ${x}.`,
  // 밤 정리
  nightAsk: 'Read today’s missed word once more.', nightClear: 'That’s everything for today.', today: 'Today', finish: 'Finish the day',
  preview: { 2: 'Tomorrow, the bakery. 빵.', 3: 'Tomorrow, the flower shop. 꽃.', 4: 'Next, the café. 커피.' },
  // 하루 끝
  canReadNow: 'You can read now', closedDays: n => (n === 1 ? 'Day done' : 'Days done'), week: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], studied: 'studied',
  // 튜터 고르기
  tutorAsk: 'Who will help you from tomorrow?', tutorReads: 'Your tutor reads your practice record and suggests what to do today.', tutorChange: 'You can change your tutor any time in Settings.',
  tutors: { noya: ['A cat who grades every sign on the street.', '“Tomorrow: 방, 빵. One stroke apart. …You’ll like them.”'], yuzu: ['A tea maker who never rushes you.', '“Tomorrow: 방, 빵. Two words, slowly. I’ll be beside you.”'] },
  // 돌아온 날
  backSay: 'About 10 minutes today', backSteps: n => ['A quick look at the story so far', 'Start with the words you know', `Then Day ${n} opens`], begin: 'Start', storySay: 'The story so far',
  // 설정
  set: { language: 'Language', tutor: 'Tutor', talk: 'When your tutor talks', talkBoth: 'Morning, evening', talkNight: 'Evening only', finger: 'Finger guide', on: 'On', off: 'Off', motion: 'Motion', motionDevice: 'Device setting', motionLess: 'Reduced', calendar: 'Seven-day calendar', show: 'Show', hide: 'Hide', clear: 'Clear practice records', clearAsk: 'This clears your progress and practice records on this device. You start again from Day 1.', clearYes: 'Clear', keep: 'Keep', clearFail: 'Couldn’t clear everything. Please try again.' },
};

const mn = {
  brand: 'SYNK HANGUL 365', close: 'Хаах', next: 'Дараагийнх', day: n => `${n}-р өдөр`, min: n => `${n} мин`,
  titleSay: 'Та Сөүлд дөнгөж ирлээ. Өнөөдөр анхны хаяг самбараа уншаарай.', tapStart: 'Дарж эхлээрэй', cueSub: '1-р өдөр, 20 мин', start: n => `${n}-р өдрийг эхлэх`,
  places: ['Цүнхний дэлгүүр', 'Талхны дэлгүүр', 'Цэцгийн дэлгүүр', 'Кофе шоп', 'Рамёны газар', 'Номын дэлгүүр', 'Сургууль'],
  goTo: ['Цүнхний дэлгүүр лүү', 'Талхны дэлгүүр лүү', 'Цэцгийн дэлгүүр лүү'], resume: 'Үргэлжлүүлэх', evening: 'Оройн давталт', readMore: 'Нэмж унших',
  opensOn: n => `${n}-р өдөр нээгдэнэ.`, tomorrow: 'Маргааш', soon: 'Дараагийн дэлгүүрүүд бэлтгэгдэж байна.',
  mapSay: ['Өдөрт нэг хаяг самбар.\nДолоо хоногт бүтэн гудамж.', 'Одоо та 가 гэж уншиж чадна.', 'Талхны үнэр ханхалж байна.', 'Одоо та 빵 болон 가방 гэж уншиж чадна.', 'Алтанзул цэцэг дөнгөж ирлээ.', 'Одоо та 꽃 гэж уншиж чадна.'],
  dayDone: n => `${n}-р өдөр дууслаа`, settings: 'Тохиргоо',
  cSay: { 1: ['Өнөөдөр энэ хаягийн эхний үсгийг уншина.', 'Та эхний үсэг болох 가-г уншлаа.', 'Одоо та энэ хаягийг бүтнээр нь уншиж чадна.'], 2: ['Өнөөдөр энэ хаягийг бүтнээр нь уншина.', 'Та энэ хаягийг бүтнээр нь уншлаа.'], 3: ['Өнөөдөр энэ хаягийг бүтнээр нь уншина.', 'Та энэ хаягийг бүтнээр нь уншлаа.'] },
  replay: n => `${n}-р өдрийг давтах`, street: 'Гудамж руу буцах',
  order: { morning: 'Өглөөний зам', scene: 'Өнөөдрийн үзэгдэл', homework: 'Гэрийн даалгавар', night: 'Оройн давталт', more: 'Нэмж унших', return: 'Дахин ирсэн өдөр' },
  later: 'Дараа үргэлжлүүлэх',
  how: 'Хоёр дууг сонсоод нэгийг нь сонгоорой', ear: n => `Дуу ${n}`, earOk: 'Дуу сонгоорой', earIs: n => `Дуу ${n === 2 ? '2-ыг' : '1-ийг'} сонгох`, earNo: x => `Тэр бол ${x}. Нөгөөг нь сонгоод үзээрэй.`,
  why: { 나: 'Тэр бол 나. Түүнд ㄴ байгаа, харин хаяг дээр алга.', 방: 'Тэр бол 방. Түүнд нэг ㅂ байгаа, харин хаяг дээр хоёр ㅂ байна.', 공: 'Тэр бол 공. Түүнд ㅇ байгаа, харин хаяг дээр алга.' },
  notYet: 'Арай болоогүй. Эхлээд 가-г олоорой.',
  introSay: 'Монгль энэ хаягийг хараахан уншиж чадахгүй байна.', introBody: 'Гэрэлтэж буй үсэг дээр дарж сурна.',
  listen: 'Сонсох', newLetter: 'Шинэ үсэг', aSay: 'Энэ бол ㅏ. «а» гэж дуудна.', aBody: 'Монгол хэлний «а»-тай төстэй. Богино зураас нь баруун тийш харна.',
  gSay: 'Энэ бол ㄱ. «г» гэж дуудна.', gBody: 'Хэлбэр нь гудамжны гэрэлтэй адил. Солонгосоор 가로등 гэнэ.',
  build: 'Үсэг бүтээх', buildWord: 'Үг бүтээх', gaSay: 'ㄱ-г ㅏ-гийн хажууд чирж тавиарай.', gaBody: 'Энэ бол нөгөө ㄱ. ㅏ-гийн хажууд бага зэрэг налдаг.', gaDone: 'Та 가 бүтээлээ.',
  naSay: 'ㄴ дээр дарж ㅏ-тай нийлүүлээрэй.', naDone: 'Та 나 бүтээлээ.', naBody: 'ㄴ-г «н» гэж дуудна. Хэлбэр нь зөөврийн компьютертэй адил. Солонгосоор 노트북 гэнэ.',
  write: 'Бичих', trSay: '가-г хуруугаараа дагаж зураарай.', clear: 'Арилгах', trDone: 'Энэ бол 가. Сайхан бичлээ.',
  hear: 'Сонсох', liSay: 'Алийг нь сонссон бэ?', again: 'Дахин сонсох', right: x => `Тийм, энэ бол ${x}.`, wrong: x => `Тэр бол ${x}. Дахин сонсоорой.`,
  slip: 'Захиалгын хуудас', yourSlip: 'Таны захиалга', askSay: 'Цүнх захиалъя. Нэг хэсэг нь дутуу байна.', askFix: 'Аль хэсгийг тавибал 가방 болох вэ?', askRight: 'Одоо 가방 боллоо. Таны цүнх энэ байна.', askWrong: 'Энэ бол ㄴ. «н» гэж дуудна.', bag: 'цүнх',
  fixedLbl: 'Болсон', fixDone: 'Шинэ үгийг сонсоорой.', oneMore: 'Сайн байна. Дахиад нэг хэсэг.',
  sgAsk: ['Энэ үсгийг яаж унших вэ?', 'Энэ хаягийг яаж унших вэ?'], sgSay: 'Та эхний үсэг болох 가-г уншлаа.', sgBody: '가방 гэдэг нь цүнх гэсэн үг. Маргааш хаягийг бүтнээр нь уншина.',
  bSay: 'Энэ бол ㅂ. «б» гэж дуудна.', bBody: 'Хэлбэр нь сагстай адил. Солонгосоор 바구니 гэнэ.',
  ngSay: 'Доор байвал ㅇ-г «нг» гэж дуудна.', ngBody: 'Хэлбэр нь бөмбөгтэй адил. Солонгосоор 공 гэнэ. 공 яаж төгсөж байгааг сонсоорой.',
  bangSay: 'ㅂ-г ㅏ-гийн хажууд, ㅇ-г доор нь тавиарай.', bangGloss: '방 гэдэг нь өрөө гэсэн үг.', ppSay: 'Дахиад нэг ㅂ нэмээрэй.', ppGloss: '빵 гэдэг нь талх гэсэн үг.', ppNote: 'Зэрэгцэхээрээ ㅂ тус бүр нарийсдаг.',
  puffLbl: 'Сонсож, хараарай', puffSay: 'Хоёуланг нь дараарай. Цаасыг ажиглаарай.', puffDone: '방 гэхэд цаас хөдөлнө. 빵 гэхэд хөдлөхгүй.', puffTip: 'Амныхаа өмнө гараа бариад хэлж үзээрэй.', room: 'өрөө', bread: 'талх',
  teach: 'Тэмдэглэлийг засах', wrote: 'Монглийн тэмдэглэл', te2Say: 'Монгль талх захиалсан боловч өрөөний түлхүүр авчихлаа.', fix2: 'Аль хэсгийг тавибал 빵 болох вэ?', te2Right: 'Одоо 빵 боллоо. Монгль талхаа авлаа.', te2Wrong: 'ㄴ энд таарахгүй. Ижил үсгийг нь дахин нэмээрэй.',
  sg2Say: 'Та хаягийг бүтнээр нь уншлаа. 빵.', sg2Body: '빵 гэдэг нь талх гэсэн үг.',
  oAsk: 'ㅏ дээр дарж хэвтүүлээрэй.', oSay: 'Энэ бол ㅗ. «о» гэж дуудна.', oBody: 'Уруулаа дугуйлж «о» гэж хэлнэ. Богино зураас нь дээш харна.',
  chSay: 'Доор байвал ㅊ-г «т» гэж дуудна.', chBody: 'Хэлбэр нь хатаахаар өлгөсөн хоёр цэцэгтэй адил. 꽃 яаж төгсөж байгааг сонсоорой.',
  gongSay: 'ㅗ-г ㄱ-ийн доор оруулаарай.', gongGloss: '공 гэдэг нь бөмбөг гэсэн үг.', gongNote: 'ㅗ хажууд биш, доор байрлана.',
  kkotSay: 'Дахиад нэг ㄱ нэмээрэй. ㅇ-г ㅊ-ээр солиорой.', kkotGloss: '꽃 гэдэг нь цэцэг гэсэн үг.', kkotNote: 'ㄲ-г 빵 үгийн ㅃ шиг амьсгал гаргалгүй чанга хэлнэ.',
  text: 'Таны мессеж', yourText: 'Цэцгийн дэлгүүрт', ask3Say: 'Дэлгүүр лүү мессеж бичиж цэцэг захиалъя.', fix3: 'Аль хоёр хэсгийг тавибал 꽃 болох вэ?', ask3Right: 'Одоо 꽃 боллоо. Цэцэг тань ирлээ.', ask3Wrong: '꽃 үгэнд ㄴ байхгүй. Дахин сонсоорой.', flower: 'цэцэг',
  sg3Say: 'Та хаягийг бүтнээр нь уншлаа. 꽃.', sg3Body: '꽃 гэдэг нь цэцэг гэсэн үг. Хэлбэр нь ч цэцэгтэй төстэй.',
  read: {
    sign1a: 'Цүнхний дэлгүүрийн хаягийн эхний үсгийг уншаарай', sign1: 'Цүнхний дэлгүүрийн хаягийг бүтнээр нь уншаарай', sign2: 'Талхны дэлгүүрийн хаяг самбарыг уншаарай', sign3: 'Цэцгийн дэлгүүрийн хаяг самбарыг уншаарай',
    choco: 'Шоколад дээрх нэрийг уншаарай', exit: 'Хаалган дээрх эхний хоёр үсгийг уншаарай', phone: 'Монгльд мессеж ирлээ. Эхний үсгийг нь уншаарай', twosigns: 'Хоёр дэлгүүрийн хаяг ижил үсгээр эхэлж байна. Уншаарай',
    fruit: 'Жимсний дэлгүүрийн үнийн шошгыг уншаарай', route: 'Автобусны буудлын нэрийн эхний үсгийг уншаарай', window: 'Цонхонд наасан зарын эхний үгийг уншаарай', breadbag: 'Талхны уутан дээрх үгийг уншаарай',
    menu: 'Хоолны цэсийн самбараас энэ үгийг уншаарай', workshop: 'Гудамжны урлангийн хаягийг уншаарай', ballcase: 'Спорт барааны дэлгүүрийн үнийн шошгыг уншаарай', flowersign: 'Цэцэгтэй хаягийг уншаарай',
  },
  mean: {
    가: '가게 гэдэг нь дэлгүүр, 가구 гэдэг нь тавилга гэсэн үг. Хоёулаа «가»-гаар эхэлдэг.', 나: '나 гэдэг нь би гэсэн үг.', 가나: 'Солонгосоор Гана улсыг 가나 гэж бичдэг.', 나가: 'Энэ бол 나가는 곳 буюу гарах хаалга гэсэн үгийн эхлэл.',
    가방: '가방 гэдэг нь цүнх гэсэн үг.', 바나나: '바나나 гэдэг нь банан гэсэн үг.', 강: '강 гэдэг нь гол мөрөн гэсэн үг.', 방: '방 гэдэг нь өрөө гэсэн үг.', 빵: '빵 гэдэг нь талх гэсэн үг.',
    꽃빵: '꽃빵 бол цэцэг хэлбэртэй, уураар жигнэсэн зөөлөн мантуу.', 바나나빵: '바나나빵 гэдэг нь банантай талх гэсэн үг.', 공방: '공방 бол гараар юм урладаг жижиг урлан.', 공: '공 гэдэг нь бөмбөг гэсэн үг.', 꽃: '꽃 гэдэг нь цэцэг гэсэн үг.',
  },
  youRead: x => `Та уншлаа: ${x}.`,
  nightAsk: 'Өнөөдөр алдсан үгээ дахин нэг уншаарай', nightClear: 'Өнөөдрийнх ингээд боллоо.', today: 'Өнөөдөр', finish: 'Өдрөө дуусгах',
  preview: { 2: 'Маргааш талхны дэлгүүр. 빵.', 3: 'Маргааш цэцгийн дэлгүүр. 꽃.', 4: 'Дараа нь кофе шоп. 커피.' },
  canReadNow: 'Одоо та уншиж чадна', closedDays: () => 'Дуусгасан өдөр', week: ['Ня', 'Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя'], studied: 'хичээллэсэн',
  tutorAsk: 'Маргаашаас хэн танд туслах вэ?', tutorReads: 'Багш таны дасгалын тэмдэглэлийг уншаад өнөөдөр юу хийхийг санал болгоно.', tutorChange: 'Тохиргоо хэсгээс хүссэн үедээ сольж болно.',
  tutors: { noya: ['Гудамжны хаягийн самбар бүрд дүн тавьдаг муур.', '«Маргааш “방”, “빵” хоёрыг үзнэ. Ганц зураасаар л ялгаатай. …Чамд таалагдана.»'], yuzu: ['Цай чанадаг, хэзээ ч шавдуулдаггүй.', '«Маргааш “방”, “빵” гэсэн хоёр үгийг аажуухан уншъя. Би хажууд тань байна.»'] },
  backSay: 'Өнөөдөр 10 орчим минут', backSteps: n => ['Өмнөх түүхийг товчхон харна', 'Мэддэг үгсээсээ эхэлнэ', `Дараа нь ${n}-р өдөр нээгдэнэ`], begin: 'Эхлэх', storySay: 'Өмнөх түүх',
  set: { language: 'Хэл', tutor: 'Багш', talk: 'Багш хэзээ ярих вэ', talkBoth: 'Өглөө, орой', talkNight: 'Зөвхөн орой', finger: 'Хуруугаар заах', on: 'Асаах', off: 'Унтраах', motion: 'Хөдөлгөөн', motionDevice: 'Төхөөрөмжийн тохиргоогоор', motionLess: 'Багасгах', calendar: 'Долоо хоногийн хуанли', show: 'Харуулах', hide: 'Нуух', clear: 'Дасгалын тэмдэглэл арилгах', clearAsk: 'Энэ төхөөрөмж дээрх ахиц болон дасгалын тэмдэглэл арилна. 1-р өдрөөс дахин эхэлнэ.', clearYes: 'Арилгах', keep: 'Үлдээх', clearFail: 'Бүгдийг арилгаж чадсангүй. Дахин оролдоорой.' },
};

export const COPY = Object.freeze({ en, mn });
// 조각 아래에 적는 소리. 몽골어 화면에서는 키릴 글자로 적는다.
export const SOUND_TEXT = Object.freeze({
  en: { g: 'g', a: 'a', n: 'n', ga: 'ga', na: 'na', b: 'b', bb: 'bb', ang: 'ng', bang: 'bang', bbang: 'bbang', o: 'o', gong: 'gong', kk: 'kk', at: 't', kkot: 'kkot' },
  mn: { g: 'г', a: 'а', n: 'н', ga: 'га', na: 'на', b: 'б', bb: 'бб', ang: 'нг', bang: 'банг', bbang: 'ббанг', o: 'о', gong: 'гонг', kk: 'гг', at: 'т', kkot: 'ггот' },
});
