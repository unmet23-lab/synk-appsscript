// SYNK HANGUL 365 — 넷째 거리, 편의점 골목 (Day 22~28) (2026-12-19)
//
// 혼자 장을 본다. 있는지 묻고(있어요, 없어요), 무엇을 사는지 말하고(을, 를), 둘을 한꺼번에 시키고(하고), 어디 있는지 묻고(여기, 저기),
// 안내판의 과와 와를 읽고, 찾는 것을 말한다(찾아요). Day 28은 새 낱말 없이 친구들의 장보기를 혼자 한다.
// 값은 여기서부터 백 원 단위다(천이백 원, 만 이천사백 원).
//
// 짧은 하루: 앞의 세 거리를 시험관 셋이 길다고 해서, 이 거리부터 Day를 닫는 몫은 열 걸음 안이다(아침 길 다섯, 간판 하나, 장면 다섯 안팎, 숙제 하나와 마침).
//   숙제는 문자 답과 받아쓰기를 날마다 번갈아 하나만 낸다. 밤 정리는 more의 첫 줄이다. 엔진은 여섯 시간 안에 같은 말을 다시 맞혀도 한 번으로 치므로, 배운 자리에서 바로 묻지 않고 자기 전에 따로 연다.
//   더 듣고 읽고 말해 보는 걸음도 more에 따로 두고, Day를 닫은 뒤 하고 싶은 사람만 고른다(week.mjs extras). 하지 않은 것은 어디에도 적지 않는다.
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 값은 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다. 이 파일은 자료뿐이라 아무것도 부르지 않는다.
// 설계: docs/디자인/몽글앱_편의점골목_20261219/README.md

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 물건을 묻고 찾고 사는 말(「○○ 있어요?」, 「○○을 사요」, 「○○하고 ○○」, 「모두 ○○ 원이에요」)은 street-days.mjs의 shopMean이 조각으로 짓는다. 여기에는 그렇게 나오지 않는 말만 적는다
export const MARKET_MEAN = {
  // Day 22
  '어서 오세요': ['тавтай морилно уу', 'welcome'], 있어요: ['байна', 'there is'], 없어요: ['байхгүй', 'there isn’t any'],
  '여기 있어요': ['Энэ байна.', 'Here you are.'], '아니요, 없어요': ['Үгүй, байхгүй.', 'No, there isn’t.'], '네, 있어요': ['Тийм, байна.', 'Yes, there is.'],
  '삼각김밥은 있어요?': ['Тэгвэл гурвалжин кимбап байна уу?', 'How about triangle gimbap?'], '할인 카드 있어요?': ['Хөнгөлөлтийн карт бий юү?', 'Do you have a discount card?'], '편의점이에요?': ['Та 24 цагийн дэлгүүрт байна уу?', 'Are you at the convenience store?'],
  // Day 23
  마트: ['супермаркет', 'supermarket'], 채소: ['хүнсний ногоо', 'vegetables'], 사요: ['авна', 'buy'], 또: ['бас, дахин', 'also, again'], 모두: ['бүгд', 'all together'], 백: ['зуу', 'hundred'], 뭐: ['юу', 'what'],
  '뭐 사요?': ['Юу авч байна вэ?', 'What are you buying?'], '또 뭐 사요?': ['Бас юу авах вэ?', 'What else are you buying?'], '모두 얼마예요?': ['Нийт хэд вэ?', 'How much is it all together?'], '이거 모두 얼마예요?': ['Энэ бүгд хэд вэ?', 'How much is all of this?'],
  '영수증 여기 있어요': ['Баримт энэ байна.', 'Here’s your receipt.'],
  // Day 24
  과일: ['жимс', 'fruit'], 하고: ['ба', 'and'], '이거 사과예요?': ['Энэ алим уу?', 'Is this an apple?'], '사과예요?': ['Алим уу?', 'Is it an apple?'], '아니요, 배예요': ['Үгүй, лийр.', 'No, it’s a pear.'], '이거 서비스예요': ['Үүнийг үнэгүй өгье.', 'This one’s on the house.'],
  // Day 25
  문구점: ['бичиг хэргийн дэлгүүр', 'stationery store'], 저기: ['тэнд', 'over there'], 여기: ['энд', 'here'], '저기 있어요': ['Тэнд байна.', 'It’s over there.'], '저기 없어요': ['Тэнд алга.', 'It’s not over there.'], '여기 없어요': ['Энд алга.', 'It’s not here.'], '아, 여기 있어요': ['Өө, энд байна.', 'Oh, it’s right here.'],
  '볼펜 여기 있어요': ['Үзэг энд байна.', 'The pens are here.'], '여기 볼펜 있어요': ['Энд үзэг байна.', 'There are pens here.'],
  // Day 26
  화장품: ['гоо сайхны бүтээгдэхүүн', 'cosmetics'], '원 플러스 원': ['нэгийг авбал нэг үнэгүй', 'buy one, get one free'], 싸요: ['хямд байна', 'it’s cheap'], '싸요!': ['Хямд байна!', 'It’s cheap!'], '네, 싸요!': ['Тийм, хямд байна!', 'Yes, it’s cheap!'],
  '이거 원 플러스 원이에요': ['Үүнээс нэгийг авбал нэг үнэгүй.', 'These are buy one, get one free.'], '원 플러스 원이에요?': ['Нэгийг авбал нэг үнэгүй юү?', 'Is it buy one, get one free?'],
  '여기 있어요. 이거 원 플러스 원이에요': ['Энд байна. Үүнээс нэгийг авбал нэг үнэгүй.', 'It’s right here. These are buy one, get one free.'], // 「비누 어디 있어요?」에 답하는 「여기 있어요」는 건네는 말이 아니라 자리를 알리는 말이다
  // Day 27
  서점: ['номын дэлгүүр', 'bookstore'], 책: ['ном', 'book'], 찾아요: ['хайж байна', 'I’m looking for'], '뭐 찾으세요?': ['Та юу хайж байна вэ?', 'What are you looking for?'], '필요하세요?': ['хэрэгтэй юү?', 'do you need it?'],
  '봉투 필요하세요?': ['Уут хэрэгтэй юү?', 'Do you need a bag?'], 괜찮아요: ['зүгээр', 'it’s okay'], '아니요, 괜찮아요': ['Үгүй, зүгээр.', 'No, I’m fine.'], '영수증 드릴까요?': ['Баримт өгөх үү?', 'Would you like a receipt?'], '네, 주세요': ['Тийм, өгнө үү.', 'Yes, please.'],
  '봉투도 주세요': ['Бас уут өгнө үү.', 'A bag too, please.'],
};
// 받침이 넘어가거나 닮아 가는 말: 부르는 소리가 글자와 달라진다
export const MARKET_SAID = { 있어요: '이써요', 없어요: '업써요', 괜찮아요: '괜차나요', 찾아요: '차자요', 필요하세요: '피료하세요', 칫솔: '치쏠', 컵라면: '컴나면', 삼각김밥: '삼각낌밥' };

/* ── 늘 쓰는 차례와 글 ── */
const WELCOME = { s: '어서 오세요.', wait: true };
const GO_IN = (mn, en) => [`${mn}\nСамбарыг уншаарай.`, `${en}\nRead the sign.`];
const READ_OUT = (mn, en) => [`${mn}\nЭхлээд чанга уншаарай.`, `${en}\nRead this out loud first.`];
const PAY = (others) => ({ pick: ['여기 있어요', ...others], right: '여기 있어요', goal: [['card', 1]], text: ['Картаа өгөөрэй.', 'Hand over your card.'] });
// 새 물건 넷: 가게에 놓인 것이 아니라 이름부터 익히는 자리임을 글로 밝힌다
const NAMES = ['Нэрийг нь уншаад\nбүгдийг нь дараарай.', 'Read each name\nand tap them all.'], NAMES_FIRST = ['Эхлээд нэрийг нь суръя.\nБүгдийг нь дарж уншаарай.', 'Learn the names first.\nRead and tap them all.'];
// 받침을 보고 고르는 조사 둘: 을과 를, 과와 와
const OBJECT_RULE = ['Авах, хайх зүйлийн\nнэрд залгана.\nДэвсгэр үсэгтэй бол 을,\nүгүй бол 를.', 'Add it to what you buy or look for.\nBottom letter: 을. None: 를.'];
const AND_RULE = ['Хоёр зүйлийг холбоно.\nДэвсгэр үсэгтэй бол 과,\nүгүй бол 와.', 'These join two things.\nBottom letter: 과. None: 와.'];

const CVS = ['milk', 'snack', 'water', 'banana', 'trigim'], MART = ['ramen', 'milk', 'kimchi', 'eggs'];

/* ── 하루들 ── */
export const MARKET = {
  /* ── 22: 있어요, 없어요. 비가 쏟아져 편의점에 들어갔는데 우산이 없다 ── */
  22: {
    sign: '편의점', street: 4, who: 'jaeyoung', parts: [1, 3, 3, 2], mins: 8,
    words: ['어서 오세요', '있어요', '없어요', '우유', '과자', '컵라면', '삼각김밥'],
    says: ['우산 있어요?', '아니요, 없어요', '여기 있어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign22', word: '편의점', text: GO_IN('Бороо асгарч байна.', 'It’s pouring.') }],
      ['say', { pic: 'counter22', text: '우산 있어요?', intro: READ_OUT('Танд шүхэр хэрэгтэй байна.', 'You need an umbrella.'), note: ['있어요 нь «байна» гэсэн үг.\nАсуухдаа төгсгөлийг нь өргөж хэлнэ.', '있어요: “there is” or “I have.”\nLet your voice rise to ask.'] }],
      ['talk', { pic: 'counter22', who: 'jaeyoung', turns: [
        WELCOME, { tell: [['Тавтай морилно уу', 'Welcome'], ['Дэлгүүрт ороход ингэж угтдаг. Хариулахгүй байсан ч болно.', 'Shops say this as you walk in. You don’t have to answer.']] },
        { build: '우산 있어요?', tiles: ['있어요?', '우산', '주세요'], goal: [['umbrella', 1]], text: ['Шүхэр байгаа эсэхийг асуугаарай.', 'Ask if they have umbrellas.'] },
        { s: '아니요, 없어요.', wait: true }, { tell: [['Байхгүй', 'There isn’t any'], ['없어요 нь 있어요 гэдгийн эсрэг үг.', '없어요 is the opposite of 있어요.']] },
      ] }],
      ['meet', { pic: 'counter22', words: [['우유', 'milk'], ['과자', 'snack'], ['컵라면', 'cupnoodle'], ['삼각김밥', 'trigim']], text: ['Энд юу зардаг вэ?\nБүгдийг нь дарж уншаарай.', 'What do they sell here?\nRead and tap them all.'], done: [['컵 нь «аяга»,\n삼각 нь «гурвалжин».', '컵 is a cup,\n삼각 is a triangle.'], ['Аягатай гоймон, гурвалжин кимбап.', 'Ramyeon in a cup, gimbap in a triangle.']] }],
      ['have', { pic: 'shelf22', shelf: CVS, answers: ['있어요', '없어요'], text: ['Ажилтан түр гарчихлаа.\nТавиурыг хараад та хариулаарай.', 'The clerk stepped out.\nCheck the shelf and answer.'],
        rounds: [['jinhee', '삼각김밥 있어요?', 'trigim'], ['beomsu', '콜라 있어요?', 'cola'], ['beomsu', '삼각김밥은 있어요?', 'trigim']] }],
      ['talk', { pic: 'counter22', who: 'jaeyoung', turns: [
        { build: '컵라면 있어요?', tiles: ['컵라면', '있어요?', '없어요', '주세요'], goal: [['cupnoodle', 1]], text: ['Бороо зогстол юм идье.\nАягатай гоймон байгаа юу?', 'Eat while you wait out the rain.\nDo they have cup noodles?'] },
        { s: '네, 있어요.', wait: true }, { put: [['cupnoodle', 1]] },
        { s: '할인 카드 있어요?' }, { pick: ['아니요, 없어요', '여기서 드세요?', '우산 있어요?'], right: '아니요, 없어요', text: ['Танд хөнгөлөлтийн карт байхгүй.', 'You don’t have a discount card.'] },
        { s: '이천 원이에요.' }, { price: 2000 }, { ...PAY(['어서 오세요', '없어요']), text: ['Картаа өгөхдөө\n«энэ байна» гэж хэлээрэй.', 'Hand over your card\nand say “here you are.”'] }, // 처음 만나는 말이라 뜻부터 알린다
        { tell: [['Энэ байна', 'Here you are'], ['Юм өгөхдөө ингэж хэлдэг.', 'Say it when you hand something over.']] },
        { pic: 'counter22b' }, { tell: [['Идэж дууссан чинь\nбороо зогсчихжээ.', 'By the time you finish,\nthe rain has stopped.'], ''] },
      ] }],
      ['chat', { msgs: [{ who: 'bito', text: '편의점이에요?' }, { who: 'bito', text: '컵라면 있어요?' }], reply: { build: '네, 있어요', also: ['있어요'], tiles: ['네,', '아니요,', '있어요', '없어요'], text: ['Бито аягатай гоймон\nбайна уу гэж асууж байна.\nБайгаа гэж бичээрэй.', 'Bito is asking about cup noodles.\nTell him they have them.'] }, after: [{ who: 'bito', text: '두 개 주세요!' }] }],
      ['finish', { says: ['우산 있어요?', '아니요, 없어요', '여기 있어요'] }],
    ],
    more: [
      ['night', { list: ['우산 있어요?', '아니요, 없어요', '여기 있어요', '컵라면'] }],
      ['listen', { pic: 'counter22', id: 'd22-drink', talk: [{ w: 'jinhee', t: '우유 있어요?' }, { w: 'jaeyoung', t: '아니요, 없어요. 주스는 있어요.' }, { w: 'jinhee', t: '주스 하나 주세요.' }], text: ['Жинхи юу авсан бэ?', 'What did Jinhee get?'], opts: [[['straw', 1]], [['milk', 1]], [['water', 1]], [['cola', 1]]], right: 0 }],
      ['write', { word: '있어요', say: 'dictate' }],
      ['voice', { pic: 'counter22', who: 'jaeyoung', talk: [{ t: '어서 오세요.' }, { me: true, t: '우산 있어요?' }, { t: '아니요, 없어요.' }, { me: true, t: '컵라면 있어요?' }, { t: '네, 있어요.' }, { me: true, t: '감사합니다' }] }],
    ],
  },

  /* ── 23: 을, 를. 우유만 사러 왔는데 카트가 가득 찼다. 백 원 단위의 값 ── */
  23: {
    sign: '마트', street: 4, who: 'beomsu', parts: [1, 4, 3, 2], mins: 8,
    words: ['마트', '사요', '계란', '고기', '채소', '또', '모두', '백'],
    says: ['뭐 사요?', '우유를 사요', '모두 얼마예요?'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign23', word: '마트', text: GO_IN('Танд зөвхөн сүү хэрэгтэй.', 'All you need is milk.') }],
      ['tags', { pic: 'aisles23', cards: ['우유', '고기', '계란', '채소'], text: ['Юу хаана байгааг бичжээ.\nБүгдийг нь дарж уншаарай.', 'The boards say what’s where.\nRead and tap them all.'], ask: ['Юу асууж байна вэ?\nСамбарыг нь дараарай.', 'What are they asking for?\nTap that board.'],
        rounds: [{ who: 'jaeyoung', say: '계란 있어요?', right: 2 }, { who: 'jaeyoung', say: '채소 있어요?', right: 3 }] }],
      ['say', { pic: 'shelf23', who: 'jinhee', shelf: MART, text: '뭐 사요?', intro: READ_OUT('Дэлгүүрт Жинхитэй тааралдлаа.', 'You run into Jinhee.'), note: ['뭐 нь «юу», 사요 нь «авна».\nДэлгүүрт найзаасаа ингэж асууна.', '뭐 is “what,” 사요 is “buy.”\nAsk a friend this at the store.'] }],
      ['ending', { pair: ['을', '를'], after: ' 사요', rule: { show: [['계란', '을'], ['우유', '를']], text: OBJECT_RULE },
        items: [['고기', '를', ['Мах авч байна.', 'I’m buying meat.']], ['라면', '을', ['Рамён авч байна.', 'I’m buying ramyeon.']], ['김치', '를', ['Кимчи авч байна.', 'I’m buying kimchi.']], ['빵', '을', ['Талх авч байна.', 'I’m buying bread.']]],
        done: [['Монгол хэлний -ыг, -ийг шиг', 'They mark what you buy'], ['Эгшгийг нь биш, зөвхөн дэвсгэр үсгийг нь харна.', 'Just check for a bottom letter. Nothing else matters.']] }],
      ['talk', { pic: 'shelf23', who: 'jinhee', shelf: MART, turns: [
        { s: '뭐 사요?' }, { build: '우유를 사요', tiles: ['우유', '을', '를', '사요'], goal: [['milk', 1]], text: ['Танд сүү хэрэгтэй.\nЮу авахаа хэлээрэй.', 'You need milk.\nSay what you’re buying.'] },
        { s: '또 뭐 사요?', wait: true }, { tell: [['Бас юу авах вэ?', 'What else?'], ['또 нь «бас, дахин» гэсэн үг.', '또 means “also” or “again.”']] },
        { build: '계란을 사요', tiles: ['계란', '을', '를', '사요'], goal: [['eggs', 1]], text: ['Өндөг ч бас авъя.', 'Get some eggs, too.'] },
        { s: '저도 계란을 사요.', wait: true },
      ] }],
      ['cards', { pic: 'shelf23', shelf: MART, cards: [900, 1200, 3500, 6800], rounds: 2, text: ['백 нь «зуу».\nҮнэ бүрийг дарж уншаарай.', '백 is “hundred.”\nTap each price and read it.'] }],
      ['talk', { pic: 'counter23', who: 'beomsu', turns: [
        { put: [['ramen', 1], ['milk', 1], ['kimchi', 1], ['eggs', 1]] },
        { build: '모두 얼마예요?', also: ['이거 모두 얼마예요?'], tiles: ['이거', '모두', '얼마예요?', '주세요'], text: ['Тэрэг дүүрчихлээ. 모두 нь «бүгд».\nНийт хэд болохыг асуугаарай.', 'Your cart is full. 모두 means “all.”\nAsk for the total.'] },
        { s: '만 이천사백 원이에요.' }, { price: 12400, opts: [2400, 12400, 12900, 21400] },
        { s: '영수증 여기 있어요.', wait: true }, { tell: [['Сүү л авах гэж\nирсэн шүү дээ.', 'You only came\nfor milk.'], ''] },
      ] }],
      ['write', { word: '우유를 사요', say: 'dictate' }],
      ['finish', { says: ['뭐 사요?', '우유를 사요', '모두 얼마예요?'] }],
    ],
    more: [
      ['night', { list: ['뭐 사요?', '우유를 사요', '모두 얼마예요?', '채소'] }],
      ['reading', { pic: 'receipt', id: 'd23-receipt', rows: [['우유', '1,200'], ['라면 두 개', '1,800'], ['김치', '3,500'], ['모두', '6,500']], text: ['Баримтыг уншаарай.\nАль нь хоёр ширхэг вэ?', 'Read the receipt.\nWhat did they get two of?'], opts: [[['ramen', 1]], [['milk', 1]], [['kimchi', 1]], [['eggs', 1]]], right: 0 }],
      ['chat', { msgs: [{ who: 'noya', text: '마트예요?' }, { who: 'noya', text: '뭐 사요?' }], reply: { build: '고기를 사요', tiles: ['고기', '을', '를', '사요', '뭐'], goal: [['meat', 1]], text: ['Ноя таныг юу авч байгааг\nасууж байна.', 'Noya is asking\nwhat you’re buying.'] }, after: [{ who: 'noya', text: '저도 주세요!' }] }],
    ],
  },

  /* ── 24: 하고. 과일 가게에서 둘을 한꺼번에 시킨다. 배는 배가 아니다 ── */
  24: {
    sign: '과일', street: 4, who: 'beomsu', parts: [1, 4, 2, 2], mins: 7,
    words: ['과일', '하고', '사과', '배', '포도', '수박', '귤'],
    says: ['사과하고 배 주세요', '이거 사과예요?', '배 하나 주세요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign24', word: '과일', text: GO_IN('Сайхан үнэртэж байна.', 'Something smells good.') }],
      ['meet', { pic: 'counter24', words: [['사과', 'apple'], ['포도', 'grapes'], ['수박', 'melon'], ['귤', 'tangerine']], text: NAMES }],
      ['talk', { pic: 'counter24', who: 'beomsu', turns: [
        WELCOME, { put: [['pear', 1]] },
        { build: '이거 사과예요?', also: ['사과예요?'], tiles: ['사과예요?', '이거', '얼마예요?'], goal: [['pear', 1]], text: ['Дугуй жимс байна.\nАлим мөн үү гэж асуугаарай.', 'It’s round.\nAsk if it’s an apple.'] },
        { s: '아니요, 배예요.', wait: true }, { tell: [['Лийр', 'It’s a pear'], ['Солонгос лийр алим шиг дугуй. 배 гэдэг үгэнд «усан онгоц» гэсэн утга ч бий.', 'Korean pears are round like apples. 배 can also mean “ship.”']] },
        { order: '배 하나 주세요', also: ['하나 주세요'], goal: [['pear', 1]], tiles: ['배', '사과', '하나', '둘', '주세요'], text: ['Нэг лийр аваад үзье.', 'Try one pear.'] },
      ] }],
      ['say', { pic: 'counter24', text: '사과하고 배 주세요', ob: [['apple', 1], ['pear', 1]], intro: READ_OUT('Хоёуланг нь авъя.', 'Let’s get both.'), note: ['하고 нь «ба», 그리고-той адил.\nӨмнөх үгэндээ залгаж хэлнэ.', '하고 means “and,” like 그리고.\nIt attaches to the word before it.'] }],
      ['talk', { pic: 'counter24', who: 'beomsu', turns: [
        { order: '사과하고 포도 주세요', goal: [['apple', 1], ['grapes', 1]], tiles: ['사과', '포도', '배', '하고', '주세요'], text: ['Алим, усан үзэм\nхоёрыг нэг дор авъя.', 'Now an apple and grapes.\nAsk for both at once.'] },
        { free: true, save: 'fruit', walk: '포도하고 배 주세요', tiles: ['사과', '배', '포도', '하고', '하고', '주세요'], fits: (items) => items.length > 1, text: ['Одоо авах жимсээ сонгоод\n하고-гоор холбоорой.', 'Now choose the fruit you’ll buy.\nJoin them with 하고.'], miss: ['Дор хаяж хоёр төрлийн\nжимс сонгоорой.', 'Pick at least two kinds.'], stay: true }, { total: true },
        { put: [['tangerine', 2]] }, { s: '이거 서비스예요.', wait: true }, { tell: [['Үнэгүй бэлэг', 'It’s on the house'], ['Дэлгүүрийн эзэн үнэгүй нэмж өгөхдөө 서비스 гэж хэлдэг.', 'Shopkeepers say 서비스 when they throw in something for free.']] },
        { pick: ['감사합니다', '얼마예요?', '없어요'], right: '감사합니다', text: ['Юу гэж хэлэх вэ?', 'What do you say?'] },
      ] }],
      ['serve', { pic: 'counter24', shelf: ['apple', 'pear', 'grapes', 'melon', 'tangerine', 'banana'], text: ['Та одоо жимсний худалдагч.\nСонсоод гаргаж өгөөрэй.', 'Now you run the fruit shop.\nListen and serve.'],
        rounds: [['jaeyoung', '포도하고 수박 주세요', [['grapes', 1], ['melon', 1]]], ['jinhee', '배 두 개하고 사과 하나 주세요', [['pear', 2], ['apple', 1]]]] }],
      ['chat', { msgs: [{ who: 'mongle', text: '과일 사요?' }, { who: 'mongle', text: '뭐 사요?' }], reply: { build: '사과하고 배를 사요', also: ['배하고 사과를 사요'], tiles: ['사과', '배', '하고', '을', '를', '사요'], goal: [['apple', 1], ['pear', 1]], text: ['Алим, лийр авч байгаагаа\nМонгльд бичээрэй.', 'Tell Mongle you’re buying\nan apple and a pear.'] }, after: [{ who: 'mongle', text: '배? 한강 배?' }], done: ['Монгль үүнийг усан онгоц\nгэж бодож байна.', 'Mongle thinks\nyou’re buying a ship.'] }],
      ['finish', { says: ['사과하고 배 주세요', '이거 사과예요?', '배 하나 주세요'] }],
    ],
    more: [
      ['night', { list: ['사과하고 배 주세요', '이거 사과예요?', '과일', '귤'] }],
      ['listen', { pic: 'counter24', id: 'd24-two', talk: [{ w: 'beomsu', t: '어서 오세요.' }, { w: 'jinhee', t: '수박 하나하고 귤 세 개 주세요.' }, { w: 'beomsu', t: '모두 만 팔천 원이에요.' }], text: ['Жинхи юу авсан бэ?', 'What did Jinhee get?'], opts: [[['melon', 1], ['tangerine', 3]], [['melon', 1], ['tangerine', 1]], [['melon', 3], ['tangerine', 1]], [['apple', 1], ['tangerine', 3]]], right: 0 }],
      ['write', { word: '사과하고 배', say: 'dictate' }],
      ['voice', { pic: 'counter24', who: 'beomsu', talk: [{ t: '어서 오세요.' }, { me: true, t: '이거 사과예요?' }, { t: '아니요, 배예요.' }, { me: true, t: '사과하고 배 주세요' }, { t: '이거 서비스예요.' }, { me: true, t: '감사합니다' }] }],
    ],
  },

  /* ── 25: 어디 있어요, 여기, 저기. 문구점 사장이 찾던 가위를 손에 쥐고 있다 ── */
  25: {
    sign: '문구점', street: 4, who: 'jinhee', parts: [1, 4, 2, 2], mins: 7,
    words: ['문구점', '공책', '볼펜', '지우개', '가위', '저기', '여기'],
    says: ['가위 어디 있어요?', '저기 있어요', '지우개하고 공책 주세요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign25', word: '문구점', text: GO_IN('Маргааш солонгос хэлний хичээлтэй.', 'You have Korean class tomorrow.') }],
      ['meet', { pic: 'counter25', words: [['공책', 'notebook'], ['볼펜', 'pen'], ['지우개', 'eraser'], ['가위', 'scissors']], text: NAMES_FIRST }],
      ['say', { pic: 'counter25', text: '가위 어디 있어요?', intro: READ_OUT('Хайч олдохгүй байна.', 'You can’t find the scissors.'), note: ['«Байгаа юу» гэвэл 있어요?\n«Хаана вэ» гэвэл 어디 있어요?', 'Do they have it? 있어요?\nWhere is it? 어디 있어요?'] }],
      ['talk', { pic: 'counter25', who: 'jinhee', turns: [
        WELCOME, { build: '가위 어디 있어요?', tiles: ['어디', '가위', '있어요?', '얼마예요?'], goal: [['scissors', 1]], text: ['Хайч хаана байгааг асуугаарай.', 'Ask where the scissors are.'] },
        { s: '저기 있어요.', wait: true }, { tell: [['Тэнд байна', 'Over there'], ['여기 нь «энд», 저기 нь «тэнд».', '여기 is “here.” 저기 is “over there.”']] },
        { build: '저기 없어요', also: ['여기 없어요', '없어요'], tiles: ['여기', '저기', '있어요', '없어요'], text: ['Очоод үзсэн чинь тэнд алга.\nХудалдагчид хэлээрэй.', 'You look, but they’re not there.\nTell the shopkeeper.'] },
        { s: '아, 여기 있어요.', wait: true }, { put: [['scissors', 1]] }, { tell: [['Худалдагч өөрөө\nхэрэглэж байжээ.', 'The shopkeeper\nwas using them.'], ''] },
      ] }],
      ['have', { pic: 'shelf25', shelf: ['eraser', 'pencil'], near: ['pen', 'notebook'], answers: ['여기 있어요', '저기 있어요', '없어요'], text: ['Худалдагч завгүй байна.\nОронд нь хариулаарай.', 'The shopkeeper is busy.\nTell people where things are.'],
        rounds: [['beomsu', '볼펜 있어요?', 'pen'], ['jaeyoung', '지우개 어디 있어요?', 'eraser'], ['beomsu', '우유 있어요?', 'milk']] }],
      ['talk', { pic: 'counter25', who: 'jinhee', turns: [
        { order: '지우개하고 공책 주세요', goal: [['eraser', 1], ['notebook', 1]], tiles: ['지우개', '공책', '볼펜', '하고', '주세요'], text: ['Бас баллуур, дэвтэр\nхоёрыг авъя.', 'Get an eraser\nand a notebook, too.'], stay: true },
        { put: [['scissors', 1], ['eraser', 1], ['notebook', 1]] }, { s: '모두 오천삼백 원이에요.' }, { price: 5300, opts: [2300, 3500, 5300, 5800] }, PAY(['저기 있어요', '없어요']),
      ] }],
      ['write', { word: '저기 있어요', say: 'dictate' }],
      ['finish', { says: ['가위 어디 있어요?', '저기 있어요', '지우개하고 공책 주세요'] }],
    ],
    more: [
      ['night', { list: ['저기 있어요', '가위 어디 있어요?', '지우개', '볼펜'] }],
      ['reading', { pic: 'receipt', id: 'd25-prices', rows: [['공책', '1,500'], ['볼펜', '1,200'], ['지우개', '800'], ['가위', '3,000']], text: ['Үнийн жагсаалт.\nДэвтэр, баллуур хоёр\nнийт хэд вэ?', 'A price list. How much are\na notebook and an eraser together?'], opts: ['2,000', '2,300', '2,700', '3,800'], right: 1 }],
      ['chat', { msgs: [{ who: 'solio', text: '문구점이에요?' }, { who: 'solio', text: '저는 볼펜이 없어요.' }], reply: { build: '볼펜 여기 있어요', also: ['여기 볼펜 있어요', '여기 있어요'], tiles: ['볼펜', '공책', '여기', '저기', '있어요', '없어요'], goal: [['pen', 1]], text: ['Солио үзэггүй байна.\nТаны урд үзэг байна.', 'Solio has no pen.\nThere are pens right here.'] }, after: [{ who: 'solio', text: '하나 주세요!' }] }],
    ],
  },

  /* ── 26: 과, 와. 칫솔을 사러 갔다가 원 플러스 원을 만난다 ── */
  26: {
    sign: '화장품', street: 4, who: 'jinhee', parts: [1, 3, 2, 2], mins: 7,
    words: ['화장품', '치약', '칫솔', '수건', '원 플러스 원', '싸요'],
    says: ['칫솔하고 치약 어디 있어요?', '칫솔과 치약을 사요', '싸요!'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign26', word: '화장품', text: ['Сойзоо мартжээ. Энд зардаг.\nСамбарыг уншаарай.', 'You forgot your toothbrush.\nThey sell them here. Read the sign.'] }],
      ['meet', { pic: 'counter26', words: [['칫솔', 'toothbrush'], ['치약', 'toothpaste'], ['수건', 'towel'], ['비누', 'soap']], text: NAMES }],
      ['ending', { pair: ['과', '와'], rule: { show: [['칫솔', '과', ' 치약'], ['비누', '와', ' 수건']], text: AND_RULE },
        items: [['수건', '과', ['алчуур, саван хоёр', 'a towel and soap'], ' 비누'], ['샴푸', '와', ['шампунь, алчуур хоёр', 'shampoo and a towel'], ' 수건'], ['커피', '와', ['кофе, сүү хоёр', 'coffee and milk'], ' 우유'], ['빵', '과', ['талх, сүү хоёр', 'bread and milk'], ' 우유']],
        done: [['하고-той адил утгатай', 'Same meaning as 하고'], ['Ярианд 하고, бичгийн хэлэнд 과, 와 их хэрэглэдэг.', 'People say 하고. In writing, 과 and 와 are common, too.']] }],
      ['menu', { pic: 'flyer26', rows: [['원 플러스 원', '', { mid: true, big: 1.3, color: '#FFF4E0', lit: 'butter' }], ['칫솔과 치약', '4,900'], ['비누와 수건', '6,500'], ['샴푸', '8,900']], text: ['Хямдралын зар.\nМөр бүрийг дарж уншаарай.', 'A sale flyer.\nTap each line and read it.'], finds: [{ q: ['Алчуур аль мөрөнд байна вэ?', 'Which line has a towel?'], right: '비누와 수건' }, { q: ['5,000 воноос хямд нь аль вэ?', 'Which one is under 5,000 won?'], right: '칫솔과 치약' }] }],
      ['talk', { pic: 'counter26', who: 'jinhee', turns: [
        WELCOME, { build: '칫솔하고 치약 어디 있어요?', also: ['치약하고 칫솔 어디 있어요?'], tiles: ['치약', '칫솔', '하고', '어디', '있어요?'], goal: [['toothbrush', 1], ['toothpaste', 1]], text: ['Сойз, оо хоёр хаана байгааг\nасуугаарай.', 'Ask where the toothbrushes\nand toothpaste are.'] },
        { s: '저기 있어요.', wait: true }, { put: [['toothbrush', 1], ['toothpaste', 1]] },
        { s: '이거 원 플러스 원이에요.', wait: true }, { put: [['toothbrush', 2], ['toothpaste', 2]] }, { s: '싸요!', wait: true }, { tell: [['Нэгийг авбал\nнэг үнэгүй', 'Buy one,\nget one free'], ['Дэлгүүрт 1+1 гэж бичдэг. 싸요 нь «хямд» гэсэн үг.', 'Stores write it as 1+1. 싸요 means “it’s cheap.”']] },
        { pick: ['네, 싸요!', '아니요, 없어요', '얼마예요?'], right: '네, 싸요!', text: ['Та ч бас «хямд» гэж хэлээрэй.', 'You think so, too. Say so.'] },
        { s: '사천구백 원이에요.' }, { price: 4900, opts: [4500, 4900, 9400, 14900] }, PAY(['저기 있어요', '뭐 사요?']),
      ] }],
      ['chat', { msgs: [{ who: 'yuzu', text: '뭐 사요?' }], reply: { build: '칫솔과 치약을 사요', also: ['치약과 칫솔을 사요'], tiles: ['칫솔', '치약', '과', '와', '을', '를', '사요'], goal: [['toothbrush', 1], ['toothpaste', 1]], text: ['Сойз, оо авч байгаагаа\nЮжүд бичээрэй.', 'Tell Yuzu you’re buying\na toothbrush and toothpaste.'] }, after: [{ who: 'yuzu', text: '원 플러스 원이에요?' }, { who: 'yuzu', text: '싸요!' }] }],
      ['finish', { says: ['칫솔하고 치약 어디 있어요?', '칫솔과 치약을 사요', '싸요!'] }],
    ],
    more: [
      ['night', { list: ['칫솔과 치약', '원 플러스 원', '싸요', '화장품'] }],
      ['listen', { pic: 'counter26', id: 'd26-soap', talk: [{ w: 'jaeyoung', t: '비누 어디 있어요?' }, { w: 'jinhee', t: '여기 있어요. 이거 원 플러스 원이에요.' }, { w: 'jaeyoung', t: '싸요! 비누하고 수건 주세요.' }], text: ['Жэён юу авсан бэ?', 'What did Jaeyoung get?'], opts: [[['soap', 1], ['towel', 1]], [['toothbrush', 1], ['towel', 1]], [['soap', 1], ['toothpaste', 1]], [['shampoo', 1], ['towel', 1]]], right: 0 }],
      ['write', { word: '칫솔과 치약', say: 'dictate' }],
    ],
  },

  /* ── 27: 찾아요, 괜찮아요. 한국어 책 한 권만 찾으러 갔다가 만화책도 산다 ── */
  27: {
    sign: '서점', street: 4, who: 'jaeyoung', parts: [1, 3, 2, 2], mins: 6,
    words: ['서점', '만화책', '사전', '찾아요', '봉투', '필요하세요?', '괜찮아요'],
    says: ['한국어 책을 찾아요', '만화책도 있어요?', '아니요, 괜찮아요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign27', word: '서점', text: GO_IN('Солонгос хэлний ном хэрэгтэй.', 'You need a Korean textbook.') }],
      ['meet', { pic: 'counter27', words: [['한국어 책', 'textbook'], ['만화책', 'comic'], ['사전', 'dictionary']], text: NAMES_FIRST }],
      ['say', { pic: 'counter27', text: '한국어 책을 찾아요', note: ['찾아요 нь «хайж байна» гэсэн үг.\nЮу хайж байгаагаа ингэж хэлнэ.', '찾아요 means “I’m looking for.”\nSay it when you can’t find something.'] }],
      ['talk', { pic: 'counter27', who: 'jaeyoung', turns: [
        { s: '뭐 찾으세요?', wait: true }, { tell: [['Та юу хайж байна вэ?', 'What are you looking for?'], ['Ажилтнууд үйлчлүүлэгчээс ингэж эелдгээр асуудаг.', 'Staff ask it this way to be polite.']] },
        { build: '한국어 책을 찾아요', tiles: ['한국어', '책', '을', '를', '찾아요'], goal: [['textbook', 1]], text: ['Юу хайж байгаагаа хэлээрэй.', 'Say what you’re looking for.'] },
        { s: '네, 여기 있어요.', wait: true }, { put: [['textbook', 1]] },
        { build: '만화책도 있어요?', also: ['만화책 있어요?'], tiles: ['만화책', '도', '을', '있어요?'], goal: [['comic', 1]], text: ['Комик ном ч бас\nбайгаа эсэхийг асуугаарай.', 'Ask if they have\ncomic books, too.'] },
        { s: '네, 저기 있어요.', wait: true },
      ] }],
      ['talk', { pic: 'counter27', who: 'jinhee', turns: [
        { put: [['textbook', 1], ['comic', 1]] },
        { s: '봉투 필요하세요?', wait: true }, { tell: [['Уут хэрэгтэй юү?', 'Do you need a bag?'], ['Уут ихэвчлэн төлбөртэй, 100 вон орчим. Хэрэггүй бол 괜찮아요 гэж хэлнэ.', 'Bags usually cost about 100 won. If you don’t need one, say 괜찮아요.']] },
        { pick: ['아니요, 괜찮아요', '네, 주세요', '뭐 찾으세요?'], right: '아니요, 괜찮아요', text: ['Танд цүнх бий.\nУут хэрэггүй гэж хэлээрэй.', 'You have your own bag.\nSay you don’t need one.'] },
        { s: '만 칠천오백 원이에요.' }, { price: 17500, opts: [7500, 15700, 17500, 17900] },
        { s: '영수증 드릴까요?' }, { pick: ['네, 주세요', '아니요, 괜찮아요'], text: ['Баримт авах уу гэж асууж байна.\nАль нь ч болно.', 'They’re offering you a receipt.\nEither answer is fine.'] },
        { tell: [['Нэг ном авах гэсэн чинь\nхоёр болчихлоо.', 'You came for one book.\nYou left with two.'], ''] },
      ] }],
      ['write', { word: '괜찮아요', say: 'dictate' }],
      ['finish', { says: ['한국어 책을 찾아요', '만화책도 있어요?', '아니요, 괜찮아요'] }],
    ],
    more: [
      ['night', { list: ['한국어 책을 찾아요', '아니요, 괜찮아요', '봉투 필요하세요?', '서점'] }],
      ['listen', { pic: 'counter27', id: 'd27-notebook', talk: [{ w: 'jaeyoung', t: '뭐 찾으세요?' }, { w: 'beomsu', t: '공책을 찾아요.' }, { w: 'jaeyoung', t: '공책은 없어요. 한국어 책은 있어요.' }], text: ['Дэлгүүрт юу байхгүй вэ?', 'What doesn’t the store have?'], opts: [[['notebook', 1]], [['textbook', 1]], [['comic', 1]], [['dictionary', 1]]], right: 0 }],
      ['chat', { msgs: [{ who: 'solio', text: '한국어 책을 사요?' }], reply: { build: '네, 만화책도 사요', also: ['만화책도 사요'], tiles: ['네,', '아니요,', '만화책', '도', '을', '사요'], goal: [['comic', 1]], text: ['Комик ном ч бас\nавч байгаагаа бичээрэй.', 'Say you’re getting\na comic book, too.'] }, after: [{ who: 'solio', text: '만화책?' }, { who: 'solio', text: '서점 어디 있어요?' }] }],
      ['voice', { pic: 'counter27', who: 'jaeyoung', talk: [{ t: '뭐 찾으세요?' }, { me: true, t: '한국어 책을 찾아요' }, { t: '네, 여기 있어요.' }, { me: true, t: '만화책도 있어요?' }, { t: '네, 여기 있어요. 봉투 필요하세요?' }, { me: true, t: '아니요, 괜찮아요' }] }],
    ],
  },

  /* ── 28: 혼자 장보기. 새 낱말 없이, 친구 셋의 부탁을 읽고 슈퍼에서 혼자 산다 ── */
  28: {
    sign: '슈퍼', street: 4, who: 'beomsu', parts: [1, 3, 2, 2], mins: 6,
    words: [],
    says: [],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign28', word: '슈퍼', text: ['Найзууд тань захиас ирүүлжээ.\nӨнөөдөр шинэ үг байхгүй.', 'Your friends sent you a list.\nNo new words today.'] }],
      ['chat', { msgs: [{ who: 'mongle', text: '우유 주세요!' }, { who: 'yuzu', text: '저는 과자!' }, { who: 'bito', text: '저는 컵라면 두 개!' }],
        asks: [{ id: 'd28-snack', text: ['Жигнэмэг хүссэн нь хэн бэ?', 'Who wants snacks?'], opts: ['mongle', 'yuzu', 'bito', 'noya'], right: 1 }, { id: 'd28-bito', text: ['Бито юу захисан бэ?', 'What did Bito ask for?'], opts: [[['cupnoodle', 2]], [['cupnoodle', 1]], [['snack', 2]], [['trigim', 2]]], right: 0 }] }],
      ['talk', { pic: 'counter28', who: 'beomsu', turns: [
        WELCOME, { order: '우유하고 과자 주세요', goal: [['milk', 1], ['snack', 1]], hide: true, tiles: ['우유', '과자', '컵라면', '하고', '주세요'], text: ['Монгль, Южү хоёрын захиасыг\nнэг дор хэлээрэй.', 'Ask for what Mongle and Yuzu\nwant, both at once.'] },
        { build: '컵라면 있어요?', tiles: ['있어요?', '컵라면', '어디', '얼마예요?'], text: ['Битогийнх бас байгаа юу?\nАсуугаарай.', 'Now Bito’s.\nAsk if they have it.'] },
        { s: '아니요, 없어요. 라면은 있어요.', wait: true }, { order: '라면 두 개 주세요', also: ['두 개 주세요'], goal: [['ramen', 2]], tiles: ['라면', '컵라면', '한 개', '두 개', '주세요'], text: ['Тэгвэл оронд нь\nхоёр рамён авъя.', 'Then get two packs\nof ramyeon instead.'] },
        { build: '봉투도 주세요', also: ['봉투 주세요', '봉투 있어요?', '봉투도 있어요?'], tiles: ['봉투', '도', '주세요', '있어요?'], goal: [['pouch', 1]], text: ['Бас уут хэрэгтэй.', 'You need a bag, too.'] },
        { put: [['milk', 1], ['snack', 1], ['ramen', 2], ['pouch', 1]] }, { s: '모두 사천육백 원이에요.' }, { price: 4600, opts: [4100, 4600, 5600, 6400] }, PAY(['저기 있어요', '괜찮아요']),
      ] }],
      ['reading', { pic: 'receipt', id: 'd28-receipt', rows: [['우유', '1,200'], ['과자', '1,500'], ['라면 두 개', '1,800'], ['봉투', '100'], ['모두', '4,600']], text: ['Баримтаа шалгаарай.\nАль нь зөв бэ?', 'Check your receipt.\nWhich one is right?'], opts: [['Рамён 2 ширхэг', 'Two packs of ramyeon'], ['Сүү 2 ширхэг', 'Two milks'], ['Уут үнэгүй', 'The bag was free'], ['Нийт 1,800 вон', '1,800 won in all']], right: 0 }],
      ['talk', { pic: 'counter28', who: 'beomsu', turns: [
        { tell: [['Одоо өөртөө\nюм аваарай.', 'Now get something\nfor yourself.'], ''] },
        { free: true, save: 'super', walk: '사과하고 라면 주세요', tiles: ['우유', '과자', '라면', '사과', '하고', '하고', '하고', '주세요'], text: ['Авах юмаа сонгоод\n하고-гоор холбоорой.', 'Choose what you want.\nJoin them with 하고.'], stay: true }, { total: true },
      ] }],
      ['table', { pic: 'table28', from: 'super', or: '우유하고 과자 주세요', text: ['Энэ бүгдийг та өөрөө авлаа.', 'You bought it all yourself.'] }],
      ['finish', { says: ['우유하고 과자 주세요', '컵라면 있어요?', '봉투도 주세요'] }],
    ],
    // TOPIK I에서 같은 꼴: 듣기 7~10번(어디인지), 읽기 40~42번(글과 다른 것). 문항은 이 거리에서 배운 말로 새로 썼다(기출 문항, 지문, 음원을 쓰지 않았다)
    more: [
      ['night', { list: ['우산 있어요?', '모두 얼마예요?', '가위 어디 있어요?', '아니요, 괜찮아요'] }],
      ['quiz', { items: [
        { id: 'd28-l1', topik: [7, 10], talk: [{ w: 'beomsu', t: '사전 있어요?' }, { w: 'jaeyoung', t: '네, 저기 있어요. 만화책도 저기 있어요.' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['서점', '병원', '편의점', '카페'], right: 0 },
        { id: 'd28-r1', topik: [40, 42], pic: 'receipt', rows: [['칫솔', '2,900'], ['비누 두 개', '3,000'], ['수건', '5,000'], ['모두', '10,900']], text: ['Баримттай таарахгүй нь аль вэ?', 'Which one doesn’t match the receipt?'], opts: ['비누는 두 개예요.', '칫솔은 이천구백 원이에요.', '모두 만 구백 원이에요.', '수건은 두 개예요.'], right: 3 },
      ] }],
    ],
  },
};
