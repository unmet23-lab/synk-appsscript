// SYNK HANGUL 365 — 다섯째 거리, 분식집 거리 (Day 29~35) (2026-12-19)
//
// 먹고 마시는 하루를 말한다. 날마다 끼니와 가게가 하나씩 바뀐다: 분식, 아침 김밥, 점심 국수, 저녁 치킨, 식당, 빙수, 밤의 포장마차.
// 먹어요와 마셔요를 먼저 덩이로 쓰고(Day 29), 아요와 어요를 고르는 법은 동사를 여럿 만난 뒤에 짚는다(Day 31). 만은 주문을 줄이는 말로 배운다(김밥만 주세요, Day 30).
// Day 35는 새 낱말 없이 친구 넷의 글을 읽고 시키고 나눠 주고, 하루 세 끼를 적어 보낸다.
// 이어지는 장난 하나: Day 29에 몽글에게 사다 준 우유를 내가 마셔 버리고, Day 35까지 몽글은 우유를 찾는다.
//
// 짧은 하루(편의점 골목과 같다): 닫는 몫은 열 걸음 안, 숙제는 문자 답과 받아쓰기를 날마다 번갈아 하나, 밤 정리는 more의 첫 줄이다.
// 날마다 손짓을 다르게 짠다: 벽의 차림표, 키오스크, 먹기, 꼬리 고르기, 친구에게 접시 건네기(kiosk, share, talk의 eat은 이 거리에서 새로 지은 걸음이다).
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 값은 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다. 이 파일은 자료뿐이라 아무것도 부르지 않는다.
// 설계: docs/디자인/몽글앱_분식집거리_20261219/README.md

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 시키고 먹고 마시는 말(「○○을 먹어요」, 「○○하고 ○○ 주세요」, 「○○만 주세요」)은 street-days.mjs의 shopMean과 orderMean이 조각으로 짓는다. 여기에는 그렇게 나오지 않는 말만 적는다
export const MEAL_MEAN = {
  // Day 29
  분식: ['солонгос зууш', 'Korean snacks'], 어묵: ['омүг, загасан зууш', 'fish cake'], 튀김: ['шарсан зууш', 'fried snacks'],
  먹어요: ['иднэ', 'eat'], 마셔요: ['ууна', 'drink'], 맛있어요: ['амттай байна', 'it’s delicious'], 매워요: ['халуун ногоотой байна', 'it’s spicy'],
  '맛있어요?': ['Амттай юу?', 'Is it good?'], '네, 맛있어요!': ['Тийм, амттай байна!', 'Yes, it’s delicious!'], '매워요?': ['Халуун ногоотой юу?', 'Is it spicy?'], '네, 매워요!': ['Тийм, халуун ногоотой байна!', 'Yes, it’s spicy!'],
  '뭐 먹어요?': ['Юу идэж байна вэ?', 'What are you eating?'], '뭐 마셔요?': ['Юу ууж байна вэ?', 'What are you drinking?'], '물 여기 있어요': ['Ус энд байна.', 'Here’s some water.'], '네, 여기 있어요': ['За, энэ байна.', 'Here you are.'],
  // Day 30
  아침: ['өглөө, өглөөний цай', 'morning, breakfast'], 만두: ['бууз, банш', 'dumplings'], 매장: ['энд идэх', 'eat in'], 포장: ['авч явах', 'to go'], 주문: ['захиалга', 'order'], 결제: ['төлбөр төлөх', 'payment'],
  '아침을 먹어요': ['Өглөөний цайгаа ууж байна.', 'I’m having breakfast.'], '아침 먹어요?': ['Өглөөний цайгаа ууж байна уу?', 'Are you having breakfast?'], '네, 김밥만 먹어요': ['Тийм, зөвхөн кимбап идэж байна.', 'Yes, just gimbap.'], 김밥만: ['зөвхөн кимбап', 'just gimbap'],
  // Day 31
  점심: ['өдрийн хоол', 'lunch'], 국수: ['гоймон', 'noodles'], 친구: ['найз', 'friend'], 기다려요: ['хүлээнэ', 'wait'], 와요: ['ирнэ', 'come'], 봐요: ['үзнэ', 'watch'], 셀프: ['өөртөө үйлчлэх', 'self-serve'],
  '친구를 기다려요?': ['Найзаа хүлээж байна уу?', 'Are you waiting for a friend?'], '네, 친구를 기다려요': ['Тийм, найзаа хүлээж байна.', 'Yes, I’m waiting for a friend.'], '네, 기다려요': ['Тийм, хүлээж байна.', 'Yes, I’m waiting.'], '친구를 기다려요': ['Найзаа хүлээж байна.', 'I’m waiting for a friend.'],
  '저기 와요!': ['Тэр ирж явна!', 'Here they come!'], '아, 저기 와요!': ['Өө, тэр ирж явна!', 'Oh, here they come!'], '네, 주세요': ['Тийм, авъя.', 'Yes, please.'], '네. 아, 저기 와요': ['Тийм. Өө, тэр ирж явна!', 'Yes. Oh, here they come!'], '점심은 뭐 먹어요?': ['Өдрийн хоолонд юу идэх вэ?', 'What are you having for lunch?'], '점심 먹어요?': ['Өдрийн хоолоо идэж байна уу?', 'Are you having lunch?'],
  '김치도 맛있어요!': ['Кимчи ч бас амттай байна!', 'The kimchi is good, too!'], '물은 셀프예요': ['Усаа өөрөө авна уу.', 'Water is self-serve.'],
  // Day 32
  저녁: ['орой, оройн хоол', 'evening, dinner'], 치킨: ['шарсан тахиа', 'fried chicken'], 양념: ['соустай', 'with sweet chili sauce'], 후라이드: ['соусгүй', 'plain fried'], 반반: ['хагас хагас', 'half and half'], 좋아해요: ['дуртай', 'like'],
  '저녁은 치킨이에요': ['Оройн хоол бол шарсан тахиа.', 'It’s fried chicken for dinner.'], '뭐 드릴까요?': ['Танд юу өгөх вэ?', 'What can I get you?'], '야구를 좋아해요?': ['Бейсболд дуртай юу?', 'Do you like baseball?'],
  '네, 야구를 좋아해요': ['Тийм, бейсболд дуртай.', 'Yes, I like baseball.'], '네, 좋아해요': ['Тийм, дуртай.', 'Yes, I do.'], '야구를 좋아해요': ['Бейсболд дуртай.', 'I like baseball.'], '치킨을 좋아해요': ['Шарсан тахианд дуртай.', 'I like fried chicken.'],
  '저녁 먹어요?': ['Оройн хоолоо идэж байна уу?', 'Are you having dinner?'],
  '반반 하나 주세요': ['Хагас хагасаар нэгийг авъя.', 'One half and half, please.'], '네, 콜라도 하나 주세요': ['Тийм, нэг кола ч бас авъя.', 'Yes, and one cola, please.'],
  '저는 양념을 좋아해요': ['Би соустайд нь дуртай.', 'I like the one in sauce.'], '저는 양념하고 후라이드를 좋아해요': ['Би соустай, соусгүй хоёуланд нь дуртай.', 'I like both, in sauce and plain.'], '양념은 매워요': ['Соустай нь халуун ногоотой.', 'The one in sauce is spicy.'],
  // Day 33
  식당: ['хоолны газар', 'restaurant'], '한 명': ['нэг хүн', 'one person'], 비빔밥: ['бибимбап', 'bibimbap'], 밥: ['будаа, хоол', 'rice, a meal'], 국: ['шөл', 'soup'], 반찬: ['хачир', 'side dishes'], 숟가락: ['халбага', 'spoon'], 젓가락: ['савх', 'chopsticks'], 더: ['нэмж', 'more'],
  '몇 분이세요?': ['Хэдүүлээ вэ?', 'How many people?'], '한 명이에요': ['Ганцаараа.', 'Just one.'], '이거 반찬이에요. 맛있어요!': ['Энэ бол хачир. Амттай шүү!', 'These are side dishes. They’re good!'], '식당이에요?': ['Та хоолны газарт байна уу?', 'Are you at a restaurant?'],
  '반찬 더 주세요': ['Хачир нэмж өгнө үү.', 'More side dishes, please.'], '더 주세요': ['Нэмж өгнө үү.', 'More, please.'], '밥만 더 주세요': ['Зөвхөн будаа нэмж өгнө үү.', 'Just more rice, please.'], '반찬만 더 주세요': ['Зөвхөн хачир нэмж өгнө үү.', 'Just more side dishes, please.'], '네, 국 하나 더 주세요': ['Тийм, нэг шөл нэмж өгнө үү.', 'Yes, one more soup, please.'],
  // Day 34
  빙수: ['бинсү', 'bingsu'], 얼음: ['мөс', 'ice'], 달아요: ['чихэрлэг байна', 'it’s sweet'], 시원해요: ['сэрүүн сайхан байна', 'it’s refreshing'], 같이: ['хамт', 'together'], 배불러요: ['цадсан', 'I’m full'],
  '빙수가 뭐예요?': ['Бинсү гэж юу вэ?', 'What is bingsu?'], '얼음하고 우유예요. 시원해요!': ['Мөс, сүү хоёр. Сэрүүн сайхан!', 'It’s ice and milk. It’s refreshing!'],
  '빙수 네 개예요?': ['Бинсү дөрөв үү?', 'Four bingsu?'], '네, 네 개예요': ['Тийм, дөрөв.', 'Yes, four.'], '빙수 하나를 네 명이 같이 먹어요': ['Нэг бинсүг дөрвүүлээ хамт иддэг.', 'Four people share one bingsu.'],
  '같이 먹어요': ['Хамт идье.', 'Let’s eat together.'], '달아요?': ['Чихэрлэг үү?', 'Is it sweet?'], '네, 달아요!': ['Тийм, чихэрлэг байна!', 'Yes, it’s sweet!'], '더 드릴까요?': ['Нэмж өгөх үү?', 'Would you like more?'], '아니요, 배불러요': ['Үгүй, цадсан.', 'No, I’m full.'],
  '하나만 주세요': ['Зөвхөн нэгийг авъя.', 'Just one, please.'], '친구하고 같이 빙수를 먹어요': ['Найзтайгаа хамт бинсү идэж байна.', 'I’m having bingsu with a friend.'], '친구하고 빙수를 같이 먹어요': ['Найзтайгаа бинсүг хамт идэж байна.', 'I’m having bingsu with a friend.'], '빙수를 친구하고 같이 먹어요': ['Бинсүг найзтайгаа хамт идэж байна.', 'I’m having bingsu with a friend.'],
  '친구하고 빙수를 먹어요': ['Найзтайгаа бинсү идэж байна.', 'I’m having bingsu with a friend.'], '빙수를 친구하고 먹어요': ['Бинсүг найзтайгаа идэж байна.', 'I’m having bingsu with a friend.'], '같이 빙수를 먹어요': ['Хамт бинсү идэж байна.', 'We’re having bingsu together.'], '빙수를 같이 먹어요': ['Бинсүг хамт идэж байна.', 'We’re having bingsu together.'],
  '친구하고 같이 먹어요': ['Найзтайгаа хамт идэж байна.', 'I’m eating with a friend.'], '친구하고 먹어요': ['Найзтайгаа идэж байна.', 'I’m eating with a friend.'],
  // Day 35
  '어묵 맛있어요!': ['Омүг амттай байна!', 'The fish cake is delicious!'], '떡볶이는 매워요': ['Токпокки халуун ногоотой.', 'The tteokbokki is spicy.'], '저는 떡볶이를 좋아해요': ['Би токпоккид дуртай.', 'I like tteokbokki.'],
};
// 받침이 넘어가거나 닮아 가는 말: 부르는 소리가 글자와 달라진다
export const MEAL_SAID = { 먹어요: '머거요', 맛있어요: '마시써요', 식당: '식땅', 국수: '국쑤', 숟가락: '숟까락', 젓가락: '젇까락', 비빔밥: '비빔빱', 좋아해요: '조아해요', 같이: '가치', 얼음: '어름', 김밥만: '김밤만', 달아요: '다라요' };

/* ── 늘 쓰는 차례와 글 ── */
const WELCOME = { s: '어서 오세요.', wait: true };
const GO_IN = (mn, en) => [`${mn}\nСамбарыг уншаарай.`, `${en}\nRead the sign.`];
const READ_OUT = (mn, en) => [`${mn}\nЭхлээд чанга уншаарай.`, `${en}\nRead this out loud first.`];
const PAY = (others) => ({ pick: ['여기 있어요', ...others], right: '여기 있어요', goal: [['card', 1]], text: ['Картаа өгөөрэй.', 'Hand over your card.'] });
const NAMES = ['Нэрийг нь уншаад\nбүгдийг нь дараарай.', 'Read each name\nand tap them all.'];
// 줄기의 끝 홀소리를 보고 고르는 꼬리: 아요와 어요
const VERB_RULE = ['Сүүлийн эгшгийг хараарай.\nㅏ, ㅗ бол 아요,\nбусад нь бол 어요.', 'Look at the last vowel.\nㅏ or ㅗ: 아요.\nAnything else: 어요.'];

/* ── 하루들 ── */
const FEAST = [['kimchidish', 1], ['radish', 1], ['soup', 1], ['banchan', 1], ['bibim', 1]]; // 비빔밥 하나를 시켰는데 나온 상(Day 33)
export const MEAL = {
  /* ── 29: 먹어요, 마셔요. 매운 떡볶이에 몽글 줄 우유를 마셔 버린다 ── */
  29: {
    sign: '분식', street: 5, who: 'jinhee', parts: [1, 3, 2, 2], mins: 7,
    words: ['분식', '어묵', '튀김', '먹어요', '마셔요', '맛있어요', '매워요'],
    says: ['떡볶이하고 튀김 주세요', '떡볶이를 먹어요', '네, 맛있어요!'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign29', word: '분식', text: GO_IN('Өлсөж байна.', 'You’re hungry.') }],
      ['menu', { pic: 'menu29', rows: [['떡볶이', '4,000'], ['튀김', '4,000'], ['어묵', '1,000'], ['김밥', '3,500'], ['라면', '4,500']], text: ['Хананд цэс байна.\nМөр бүрийг дарж уншаарай.', 'Here’s the menu.\nTap each line and read it.'],
        finds: [{ q: ['Хамгийн хямд нь аль вэ?', 'Which one costs the least?'], right: '어묵' }, { q: ['Шарсан зууш аль вэ?', 'Which one is fried snacks?'], right: '튀김' }] }],
      ['talk', { pic: 'counter29', who: 'jinhee', turns: [
        WELCOME, { order: '떡볶이하고 튀김 주세요', goal: [['tteok', 1], ['twigim', 1]], tiles: ['떡볶이', '튀김', '어묵', '하고', '주세요'], text: ['Токпокки, шарсан зууш\nхоёрыг авъя.', 'Get tteokbokki\nand fried snacks.'], stay: true },
        { s: '여기서 드세요?' }, { pick: ['네', '포장이에요', '얼마예요?'], right: '네', text: ['Та энд иднэ.\nЮу гэж хариулах вэ?', 'You’re eating here.\nWhat do you say?'] },
        { s: '팔천 원이에요.' }, { price: 8000, opts: [4000, 8000, 8400, 18000] }, PAY(['어서 오세요', '포장이에요']),
      ] }],
      ['say', { pic: 'counter29', text: '떡볶이를 먹어요', ob: [['tteok', 1]], intro: READ_OUT('Токпокки ирлээ.', 'Your tteokbokki is here.'), note: ['먹어요 нь «иднэ».\nИдэх юмны нэрд 을, 를 залгана.', '먹어요 means “eat.”\nAdd 을 or 를 to what you eat.'] }],
      ['talk', { pic: 'counter29', who: 'jinhee', turns: [
        { put: [['tteok', 1], ['twigim', 1]] }, { eat: ['tteok', 'tteok0'], text: ['Токпокки дээр дарж\nидээрэй.', 'Tap the tteokbokki\nto eat it.'] },
        { s: '맛있어요?', wait: true }, { tell: [['Амттай юу?', 'Is it good?'], ['맛 нь «амт», 있어요 нь «байна». Монголоор ч «амттай» гэдэг шүү дээ.', '맛 is “taste” and 있어요 is “there is.”']] },
        { pick: ['네, 맛있어요!', '아니요, 없어요', '포장이에요'], right: '네, 맛있어요!', text: ['Амттай гэж хариулаарай.', 'Say it’s delicious.'] },
        { s: '매워요?', wait: true, heat: true }, { tell: [['Халуун ногоотой юу?', 'Is it spicy?'], ['Нүүр тань улайчихжээ.', 'Your face has gone red.']] },
        { pick: ['네, 매워요!', '네, 있어요', '얼마예요?'], right: '네, 매워요!', text: ['Ам халуу оргиж байна.\nЮу гэж хариулах вэ?', 'Your mouth is on fire.\nWhat do you say?'] },
        { put: [['waterjug', 1]] }, { s: '물 여기 있어요.', wait: true }, { tell: [['Ус тус болсонгүй.', 'Water doesn’t help.'], ['Харин цүнхэнд тань Монгль найздаа авсан сүү бий.', 'But the milk you bought for Mongle is in your bag.']] },
        { put: [['milk', 1]] }, { s: '뭐 마셔요?', wait: true }, { tell: [['Юу ууж байна вэ?', 'What are you drinking?'], ['마셔요 нь «ууна».', '마셔요 means “drink.”']] },
        { build: '우유를 마셔요', tiles: ['우유', '물', '을', '를', '마셔요', '사요'], goal: [['milk', 1]], text: ['Монглийн сүүг ууж байна.\nҮнэнээ хэлээрэй.', 'You’re drinking Mongle’s milk.\nTell the truth.'], cool: true }, { put: [['milk0', 1]], stay: 1300 },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '뭐 먹어요?' }], reply: { build: '떡볶이하고 튀김을 먹어요', also: ['튀김하고 떡볶이를 먹어요'], tiles: ['떡볶이', '튀김', '하고', '을', '를', '먹어요'], goal: [['tteok', 1], ['twigim', 1]], text: ['Токпокки, шарсан зууш\nидэж байгаагаа бичээрэй.', 'Tell Mongle you’re having\ntteokbokki and fried snacks.'] }, after: [{ who: 'mongle', text: '매워요?' }, { who: 'mongle', text: '우유 있어요?' }], done: ['Сүүг нь та уучихсаныг\nМонгль мэдэхгүй байна.', 'Mongle doesn’t know\nyou drank the milk.'] }],
      ['finish', { says: ['떡볶이하고 튀김 주세요', '떡볶이를 먹어요', '네, 맛있어요!'] }],
    ],
    more: [
      ['night', { list: ['떡볶이를 먹어요', '우유를 마셔요', '맛있어요', '튀김'] }],
      ['listen', { pic: 'counter29', id: 'd29-two', talk: [{ w: 'jaeyoung', t: '튀김 있어요?' }, { w: 'jinhee', t: '아니요, 없어요. 어묵은 있어요.' }, { w: 'jaeyoung', t: '어묵 두 개하고 김밥 하나 주세요.' }], text: ['Жэён юу авсан бэ?', 'What did Jaeyoung get?'], opts: [[['eomuk', 2], ['gimbap', 1]], [['eomuk', 1], ['gimbap', 2]], [['twigim', 1], ['gimbap', 1]], [['eomuk', 1], ['gimbap', 1]]], right: 0 }],
      ['write', { word: '맛있어요', say: 'dictate' }],
      ['voice', { pic: 'counter29', who: 'jinhee', talk: [{ t: '어서 오세요.' }, { me: true, t: '떡볶이하고 튀김 주세요' }, { t: '여기서 드세요?' }, { me: true, t: '네' }, { t: '맛있어요?' }, { me: true, t: '네, 맛있어요!' }] }],
    ],
  },

  /* ── 30: 만. 키오스크가 세 번을 더 권해도 김밥만 ── */
  30: {
    sign: '김밥', street: 5, who: 'jaeyoung', parts: [1, 3, 3, 2], mins: 6,
    words: ['아침', '만두', '김밥만', '매장', '포장', '주문', '결제'],
    says: ['아침을 먹어요', '김밥만 주세요', '만두는 괜찮아요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign30', word: '김밥', text: GO_IN('Өглөө эрт байна.', 'It’s early in the morning.') }],
      ['say', { pic: 'counter30', text: '아침을 먹어요', ob: [['gimbap', 1]], intro: READ_OUT('Өглөөний цайгаа ууя.', 'Time for breakfast.'), note: ['아침 нь «өглөө», бас «өглөөний цай».\nСолонгосоор «ууна» биш, «иднэ» гэдэг.', '아침 is “morning” and also “breakfast.”\nIn Korean, you “eat morning.”'] }],
      ['kiosk', { pic: 'kiosk30', who: 'jinhee', where: ['매장', '포장'], here: '매장', list: [['김밥', 'gimbap', 3500], ['참치김밥', 'tunagim', 5000], ['만두', 'mandu', 4500], ['라면', 'ramenpot', 4500]], order: [['김밥', 1]],
        push: ['만두도 드릴까요?', '라면도 드릴까요?', '콜라도 드릴까요?'], pay: 'card',
        text: {
          where: ['Та 포장 гэдгийг мэднэ.\nЭнд идэх нь аль вэ?', 'You already know 포장.\nWhich one is “eat here”?'], list: ['Энгийн кимбап нэгийг\nсонгоорой.', 'You want one gimbap,\nthe plain one.'],
          push: [['Танд өөр юм хэрэггүй.\nЮу гэж хариулах вэ?', 'You don’t need anything else.\nWhat’s your answer?'], ['Дахиад асуулаа.', 'It’s asking again.'], ['Энэ киоск бууж өгөхгүй нь!', 'It just won’t give up!']],
          send: ['주문 нь «захиалга».\nДарж захиалаарай.', '주문 means “order.”\nTap it to order.'], pay: ['결제 нь «төлбөр төлөх».\nДарж төлөөрэй.', '결제 means “payment.”\nTap it to pay.'],
        } }],
      ['say', { pic: 'counter30', text: '김밥만 주세요', ob: [['gimbap', 1]], intro: READ_OUT('Лангуун дээр очлоо.', 'Now you’re at the counter.'), note: ['만 нь «зөвхөн».\nҮгийнхээ ард шууд залгана.', '만 means “only” or “just.”\nIt goes right after the word.'] }],
      ['talk', { pic: 'counter30', who: 'jaeyoung', turns: [
        { s: '만두도 드릴까요?' }, { build: '김밥만 주세요', also: ['아니요, 김밥만 주세요'], tiles: ['아니요,', '김밥', '만두', '만', '도', '주세요'], goal: [['gimbap', 1]], text: ['Ажилтан ч бас асуулаа!\nЗөвхөн кимбап гэж хэлээрэй.', 'Now the clerk is asking, too!\nSay you just want gimbap.'] },
        { s: '네, 여기 있어요.', wait: true }, { put: [['gimbap', 1]] }, { eat: ['gimbap', 'gimbap0'], text: ['Өглөөний цай бэлэн!\nКимбапаа идээрэй.', 'Breakfast at last!\nTap to eat.'] },
        { tell: [['만 хоёр утгатай', '만 means two things'], ['Юмны нэрийн ард залгавал «зөвхөн»: 김밥만. Тоо бол «арван мянга»: 만 원, 이만 원.', 'Right after a thing, it’s “only”: 김밥만. As a number, it’s ten thousand: 만 원, 이만 원.']] },
      ] }],
      ['serve', { pic: 'counter30', shelf: ['gimbap', 'tunagim', 'mandu', 'ramenpot', 'twigim', 'eomuk'], text: ['Та одоо энд ажиллаж байна.\nСонсоод гаргаж өгөөрэй.', 'Now you work here.\nListen and serve.'],
        rounds: [['beomsu', '만두는 괜찮아요. 김밥만 주세요', [['gimbap', 1]]], ['jinhee', '라면하고 만두 주세요', [['ramenpot', 1], ['mandu', 1]]]] }],
      ['write', { word: '김밥만 주세요', say: 'dictate' }],
      ['finish', { says: ['아침을 먹어요', '김밥만 주세요', '만두는 괜찮아요'] }],
    ],
    more: [
      ['night', { list: ['김밥만 주세요', '아침을 먹어요', '만두', '주문'] }],
      ['reading', { pic: 'receipt', id: 'd30-receipt', rows: [['김밥 두 개', '7,000'], ['만두', '4,500'], ['콜라', '2,000'], ['모두', '13,500']], text: ['Баримтыг уншаарай.\nНэг кимбап хэд вэ?', 'Read the receipt.\nHow much is one gimbap?'], opts: ['2,000', '3,500', '4,500', '7,000'], right: 1 }],
      ['chat', { msgs: [{ who: 'noya', text: '아침 먹어요?' }], reply: { build: '네, 김밥만 먹어요', also: ['김밥만 먹어요'], tiles: ['네,', '아니요,', '김밥', '만', '도', '먹어요'], goal: [['gimbap', 1]], text: ['Зөвхөн кимбап\nидэж байгаагаа бичээрэй.', 'Say you’re just\nhaving gimbap.'] }, after: [{ who: 'noya', text: '저는 우유만 마셔요.' }] }],
    ],
  },

  /* ── 31: 아요, 어요. 친구를 기다려 국수를 먹는다. 물은 셀프다 ── */
  31: {
    sign: '국수', street: 5, who: 'beomsu', parts: [1, 3, 2, 2], mins: 7,
    words: ['점심', '국수', '친구', '기다려요', '와요', '봐요', '셀프'],
    says: ['친구를 기다려요', '점심은 뭐 먹어요?', '물 주세요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign31', word: '국수', text: GO_IN('Найзтайгаа энд уулзана.', 'You’re meeting a friend here.') }],
      ['talk', { pic: 'counter31', who: 'beomsu', turns: [
        WELCOME, { s: '친구를 기다려요?', wait: true }, { tell: [['Найзаа хүлээж байна уу?', 'Are you waiting\nfor a friend?'], ['친구 нь «найз», 기다려요 нь «хүлээнэ».', '친구 is “friend.” 기다려요 is “wait.”']] },
        { build: '네, 친구를 기다려요', also: ['친구를 기다려요', '네, 기다려요', '기다려요'], tiles: ['네,', '친구', '을', '를', '기다려요', '찾아요'], text: ['Найз тань ирээгүй байна.\nЮу гэж хариулах вэ?', 'Your friend isn’t here yet.\nWhat do you say?'] },
        { s: '저기 와요!', wait: true }, { tell: [['Тэр ирж явна!', 'Here they come!'], ['와요 нь «ирнэ».', '와요 means “come.”']] },
        { who: 'jinhee' }, { s: '점심은 뭐 먹어요?', wait: true }, { tell: [['Өдрийн хоолонд\nюу идэх вэ?', 'What are you having\nfor lunch?'], ['Найз тань суугаад асуулаа. 점심 нь «өдрийн хоол».', 'Your friend sits down and asks. 점심 means “lunch.”']] },
        { build: '국수를 먹어요', tiles: ['국수', '을', '를', '먹어요', '마셔요'], goal: [['noodle', 1]], text: ['Гоймон иднэ гэж хэлээрэй.', 'Say you’re having noodles.'] },
        { who: 'beomsu' }, { order: '국수 두 개 주세요', also: ['두 개 주세요'], goal: [['noodle', 2]], tiles: ['국수', '만두', '한 개', '두 개', '주세요'], text: ['Найздаа ч бас\nзахиалаарай.', 'Order for your friend, too.'] },
      ] }],
      ['talk', { pic: 'counter31', who: 'jinhee', turns: [
        { put: [['noodle', 1], ['kimchidish', 1]] }, { eat: ['noodle', 'noodle0'], text: ['Гоймон дээр дарж\nидээрэй.', 'Tap the noodles\nto eat them.'] },
        { s: '김치도 맛있어요!', wait: true }, { who: 'beomsu' }, { build: '물 주세요', tiles: ['물', '국수', '주세요', '먹어요'], goal: [['waterjug', 1]], text: ['Кимчи амссан чинь\nам халуу оргилоо.', 'You try the kimchi.\nYour mouth is on fire.'], heat: true },
        { s: '물은 셀프예요.', wait: true }, { tell: [['Усаа өөрөө авна', 'Help yourself to water'], ['셀프 нь англи хэлний self гэдэг үг. Ус, салфетка, заримдаа хачраа ч өөрөө авдаг.', '셀프 is “self.” You get your own water, napkins, and sometimes side dishes.']] },
      ] }],
      ['tags', { pic: 'self31', title: '셀프', cards: ['물', '김치', '휴지', '커피'], text: ['Өөртөө үйлчлэх булан.\nБүгдийг нь дарж уншаарай.', 'The self-serve corner.\nRead and tap them all.'], ask: ['Юу хайж байгааг нь сонсоод\nшошгыг нь дараарай.', 'What are they looking for?\nTap that label.'],
        rounds: [{ who: 'jinhee', say: '물 어디 있어요?', right: 0 }, { who: 'jaeyoung', say: '휴지도 있어요?', right: 2 }] }],
      ['ending', { pair: ['아요', '어요'], rule: { show: [['오', '아요', '', '와요'], ['먹', '어요', '', '먹어요']], text: VERB_RULE },
        items: [['마시', '어요', ['ууна', 'drink'], '', '마셔요'], ['사', '아요', ['авна', 'buy'], '', '사요'], ['기다리', '어요', ['хүлээнэ', 'wait'], '', '기다려요'], ['보', '아요', ['үзнэ', 'watch'], '', '봐요']],
        done: [['Зөвхөн сүүлийн эгшиг', 'Only the last vowel counts'], ['Эгшиг зохицохтой төстэй, гэхдээ сүүлийн эгшгийг нь харна. Харин 하 бол 해요 болно: 잘 부탁해요.', 'The vowels often merge: 오 + 아요 is 와요. 하 is special and becomes 해요, as in 잘 부탁해요.']] }],
      ['chat', { msgs: [{ who: 'solio', text: '점심 먹어요?' }, { who: 'solio', text: '뭐 먹어요?' }], reply: { build: '국수하고 김치를 먹어요', also: ['김치하고 국수를 먹어요'], tiles: ['국수', '김치', '하고', '을', '를', '먹어요'], goal: [['noodle', 1], ['kimchidish', 1]], text: ['Гоймон, кимчи\nидэж байгаагаа бичээрэй.', 'Tell Solio you’re having\nnoodles and kimchi.'] }, after: [{ who: 'solio', text: '저는 친구를 기다려요.' }] }],
      ['finish', { says: ['친구를 기다려요', '점심은 뭐 먹어요?', '물 주세요'] }],
    ],
    more: [
      ['night', { list: ['친구를 기다려요', '점심은 뭐 먹어요?', '국수', '셀프'] }],
      ['listen', { pic: 'counter31', id: 'd31-order', talk: [{ w: 'beomsu', t: '친구를 기다려요?' }, { w: 'jaeyoung', t: '네. 아, 저기 와요!' }, { w: 'jaeyoung', t: '국수 두 개하고 만두 하나 주세요.' }], text: ['Тэд юу захиалсан бэ?', 'What did they order?'], opts: [[['noodle', 2], ['mandu', 1]], [['noodle', 1], ['mandu', 2]], [['noodle', 1], ['mandu', 1]], [['ramenpot', 2], ['mandu', 1]]], right: 0 }],
      ['write', { word: '기다려요', say: 'dictate' }],
      ['voice', { pic: 'counter31', who: 'beomsu', talk: [{ t: '어서 오세요.' }, { me: true, t: '친구를 기다려요' }, { t: '저기 와요!' }, { me: true, t: '국수 두 개 주세요' }, { t: '네, 여기 있어요.' }, { me: true, t: '물 주세요' }] }],
    ],
  },

  /* ── 32: 좋아해요. 치킨은 반반, 친구마다 좋아하는 조각을 건넨다 ── */
  32: {
    sign: '치킨', street: 5, who: 'jaeyoung', parts: [1, 3, 2, 2], mins: 7,
    words: ['저녁', '치킨', '양념', '후라이드', '반반', '좋아해요'],
    says: ['저녁은 치킨이에요', '반반 하나 주세요', '치킨을 좋아해요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign32', word: '치킨', text: GO_IN('Найзууд тань дотор байна.', 'Your friends are inside.') }],
      ['say', { pic: 'friends32', text: '저녁은 치킨이에요', ob: [['goldchick', 1]], intro: READ_OUT('Найзуудтайгаа суулаа.', 'You sit down with your friends.'), note: ['저녁 нь «орой», бас «оройн хоол».\n아침 ч бас ийм хоёр утгатай.', '저녁 is “evening” and also “dinner.”\n아침 works the same way.'] }],
      ['meet', { pic: 'friends32', words: [['양념', 'redchick'], ['후라이드', 'goldchick'], ['반반', 'halfchick']], text: ['Тахиа гурван янз байна.\nБүгдийг нь дарж уншаарай.', 'Three ways to have it.\nRead and tap them all.'], done: [['반 нь «хагас»', '반 means “half”'], ['반반 гэвэл хоёр амт хагас хагасаараа ирнэ.', '반반 gets you half of each.'], '반반'] }],
      ['talk', { pic: 'friends32', who: 'jaeyoung', turns: [
        { s: '뭐 드릴까요?', wait: true }, { tell: [['Танд юу өгөх вэ?', 'What can I get you?'], ['영수증 드릴까요? гэдэг шиг эелдэг асуулт.', 'It’s polite, like 영수증 드릴까요?']] },
        { order: '반반 하나 주세요', also: ['반반 주세요', '양념 후라이드 반반 하나 주세요', '양념 후라이드 반반 주세요', '후라이드 양념 반반 하나 주세요', '후라이드 양념 반반 주세요'], goal: [['halfchick', 1]], tiles: ['반반', '양념', '후라이드', '하나', '주세요'], text: ['Хүн бүрийн дуртай амт өөр.\nХагас хагасаар авъя.', 'Everyone likes something different.\nGet half and half.'], stay: true },
        { s: '콜라도 드릴까요?' }, { build: '네, 콜라도 주세요', also: ['콜라도 주세요', '콜라 주세요', '네, 콜라 주세요', '네, 주세요'], tiles: ['네,', '아니요,', '콜라', '도', '주세요'], goal: [['cola', 1]], text: ['Кола ч бас авъя.', 'Get a cola, too.'] },
        { put: [['halfchick', 1], ['cola', 1]] }, { s: '모두 이만 이천 원이에요.' }, { price: 22000, opts: [2200, 12000, 20200, 22000] }, PAY(['뭐 드릴까요?', '네, 맛있어요!']),
        { s: '야구를 좋아해요?', wait: true }, { tell: [['Бейсболд дуртай юу?', 'Do you like baseball?'], ['좋아해요 нь «дуртай». Солонгост бейсбол үзэнгээ тахиа иддэг.', '좋아해요 means “like.” Fried chicken and baseball go together in Korea.']] },
        { build: '네, 야구를 좋아해요', also: ['야구를 좋아해요', '네, 좋아해요', '좋아해요'], tiles: ['네,', '야구', '을', '를', '좋아해요', '먹어요'], text: ['Дуртай зүйлд 을, 를 залгана.\nДуртай гэж хариулаарай.', 'Add 을 or 를 to what you like.\nSay that you do.'] },
      ] }],
      ['share', { pic: 'friends32', foods: ['redchick', 'goldchick', 'halfchick', 'cola', 'radish', 'water'], text: ['Тахиагаа хуваацгаая.\nХүссэнийг нь өгөөрэй.', 'Share the half and half.\nGive them what they want.'],
        rounds: [['solio', '저는 양념을 좋아해요.', 'redchick'], ['noya', '저는 후라이드만 먹어요.', 'goldchick'], ['yuzu', '저는 콜라만 마셔요.', 'cola'], ['bito', '저는 양념하고 후라이드를 좋아해요.', 'halfchick']] }],
      ['write', { word: '치킨을 좋아해요', say: 'dictate' }],
      ['finish', { says: ['저녁은 치킨이에요', '반반 하나 주세요', '치킨을 좋아해요'] }],
    ],
    more: [
      ['night', { list: ['치킨을 좋아해요', '저녁은 치킨이에요', '반반', '후라이드'] }],
      ['listen', { pic: 'friends32', id: 'd32-plain', talk: [{ w: 'jaeyoung', t: '뭐 드릴까요?' }, { w: 'beomsu', t: '양념은 매워요. 후라이드만 주세요.' }, { w: 'jaeyoung', t: '콜라도 드릴까요?' }, { w: 'beomsu', t: '네, 콜라도 하나 주세요.' }], text: ['Бөмсү юу авсан бэ?', 'What did Beomsu get?'], opts: [[['goldchick', 1], ['cola', 1]], [['redchick', 1], ['cola', 1]], [['halfchick', 1], ['cola', 1]], [['goldchick', 1]]], right: 0 }],
      ['chat', { msgs: [{ who: 'mongle', text: '저녁 먹어요?' }, { who: 'mongle', text: '뭐 먹어요?' }], reply: { build: '치킨을 먹어요', tiles: ['치킨', '콜라', '을', '를', '먹어요', '마셔요'], goal: [['halfchick', 1]], text: ['Юу идэж байгаагаа\nМонгльд бичээрэй.', 'Tell Mongle\nwhat you’re eating.'] }, after: [{ who: 'mongle', text: '저도 치킨을 좋아해요!' }] }],
    ],
  },

  /* ── 33: 더. 혼자 식당에 갔는데 시키지 않은 접시가 줄줄이 나온다 ── */
  33: {
    sign: '식당', street: 5, who: 'beomsu', parts: [1, 3, 2, 2], mins: 7,
    words: ['식당', '한 명', '비빔밥', '밥', '국', '반찬', '숟가락', '젓가락', '더'],
    says: ['한 명이에요', '비빔밥 하나 주세요', '반찬 더 주세요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign33', word: '식당', text: GO_IN('Өнөөдөр ганцаараа хооллоно.', 'You’re eating on your own today.') }],
      ['menu', { pic: 'menu33', rows: [['아침', '국하고 밥', { say: '국하고 밥' }], ['점심', '비빔밥', { say: '비빔밥' }], ['저녁', '고기하고 밥', { say: '고기하고 밥' }]], text: ['Өглөө, өдөр, орой өөр өөр.\nМөр бүрийг дарж уншаарай.', 'A different dish each time of day.\nTap each line and read it.'],
        finds: [{ q: ['Одоо үдийн 12 цаг.\nАль мөрийг харах вэ?', 'It’s noon.\nWhich line do you need?'], right: '점심' }, { q: ['Шөл аль мөрөнд байна вэ?', 'Which line has soup?'], right: '아침' }] }],
      ['meet', { pic: 'counter33', words: [['밥', 'rice'], ['국', 'soup'], ['숟가락', 'spoon'], ['젓가락', 'chopsticks']], text: NAMES, done: [['밥 нь «будаа», бас «хоол»', '밥 is “rice” and also “a meal”'], ['밥 먹어요 гэвэл «хоолоо идэж байна» гэсэн үг.', '밥 먹어요 means “I’m having a meal.”'], '밥'] }],
      ['talk', { pic: 'counter33', who: 'beomsu', turns: [
        WELCOME, { s: '몇 분이세요?', wait: true }, { tell: [['Хэдүүлээ вэ?', 'How many people?'], ['Хүнийг 명 гэж тоолно. 분 нь түүний хүндэтгэлийн үг тул хариулахдаа 명 гэнэ.', 'You count people with 명. 분 is the polite word for it, so answer with 명.']] },
        { build: '한 명이에요', tiles: ['한', '두', '명', '개', '이에요'], text: ['Та ганцаараа.', 'It’s just you.'] },
        { order: '비빔밥 하나 주세요', also: ['비빔밥 주세요', '하나 주세요'], goal: [['bibim', 1]], tiles: ['비빔밥', '밥', '국', '하나', '주세요'], text: ['Бибимбап нэгийг авъя.', 'Order one bibimbap.'] },
        { put: FEAST, at: [20, 41, 82, 28, 58], lift: [7, 7, 5, 0, 0] }, { tell: [['Захиалаагүй хоол ирлээ!', 'You didn’t order\nall of this!'], ''] },
        { build: '비빔밥만 주세요', tiles: ['비빔밥', '반찬', '만', '도', '주세요'], goal: [['bibim', 1]], text: ['Зөвхөн бибимбап\nгэж хэлээрэй.', 'Say you just want\nthe bibimbap.'] },
        { s: '이거 반찬이에요. 맛있어요!', wait: true }, { tell: [['Хачир үнэгүй', 'Side dishes are free'], ['반찬 хоолтой хамт ирдэг. Дууссан бол нэмж авч болно.', '반찬 comes with your meal. You can ask for more.']] },
        { eat: ['banchan', 'banchan0'], text: ['Хачраа амсаарай.', 'Try the side dishes.'] },
        { build: '반찬 더 주세요', also: ['더 주세요', '반찬만 더 주세요'], tiles: ['반찬', '비빔밥', '더', '만', '주세요'], goal: [['banchan', 1]], text: ['Дуусчихлаа. 더 нь «нэмж».\nДахиад авъя.', 'All gone. 더 means “more.”\nAsk for more.'] },
        { s: '네, 여기 있어요.', wait: true }, { put: FEAST, at: [20, 41, 82, 28, 58], lift: [7, 7, 5, 0, 0], stay: 1200 },
      ] }],
      ['serve', { pic: 'counter33', shelf: ['spoon', 'chopsticks', 'rice', 'soup', 'banchan', 'waterjug'], text: ['Та одоо тогоочид тусалж байна.\nСонсоод гаргаж өгөөрэй.', 'Now you’re helping out.\nListen and serve.'],
        rounds: [['jinhee', '숟가락 하나하고 젓가락 두 개 주세요', [['spoon', 1], ['chopsticks', 2]]], ['jaeyoung', '국은 괜찮아요. 밥만 더 주세요', [['rice', 1]]]] }],
      ['chat', { msgs: [{ who: 'yuzu', text: '식당이에요?' }, { who: 'yuzu', text: '뭐 먹어요?' }], reply: { build: '비빔밥을 먹어요', also: ['비빔밥하고 반찬을 먹어요', '반찬하고 비빔밥을 먹어요'], tiles: ['비빔밥', '반찬', '하고', '을', '를', '먹어요'], goal: [['bibim', 1]], text: ['Юу идэж байгаагаа\nЮжүд бичээрэй.', 'Tell Yuzu\nwhat you’re eating.'] }, after: [{ who: 'yuzu', text: '저는 반찬만 먹어요!' }] }],
      ['finish', { says: ['한 명이에요', '비빔밥 하나 주세요', '반찬 더 주세요'] }],
    ],
    more: [
      ['night', { list: ['반찬 더 주세요', '한 명이에요', '비빔밥만 주세요', '젓가락'] }],
      ['listen', { pic: 'counter33', id: 'd33-more', talk: [{ w: 'beomsu', t: '더 드릴까요?' }, { w: 'jinhee', t: '네, 국 하나 더 주세요.' }, { w: 'beomsu', t: '밥도 드릴까요?' }, { w: 'jinhee', t: '밥은 괜찮아요. 반찬 더 주세요.' }], text: ['Жинхи юу нэмж авсан бэ?', 'What did Jinhee get more of?'], opts: [[['soup', 1], ['banchan', 1]], [['soup', 1], ['rice', 1]], [['rice', 1], ['banchan', 1]], [['soup', 2], ['banchan', 1]]], right: 0 }],
      ['write', { word: '더 주세요', say: 'dictate' }],
      ['voice', { pic: 'counter33', who: 'beomsu', talk: [{ t: '몇 분이세요?' }, { me: true, t: '한 명이에요' }, { t: '뭐 드릴까요?' }, { me: true, t: '비빔밥 하나 주세요' }, { t: '네, 여기 있어요.' }, { me: true, t: '반찬 더 주세요' }] }],
    ],
  },

  /* ── 34: 같이. 넷이라 네 개를 시켰더니 대야만 한 빙수가 나온다 ── */
  34: {
    sign: '빙수', street: 5, who: 'jinhee', parts: [1, 3, 2, 2], mins: 6,
    words: ['빙수', '얼음', '달아요', '시원해요', '같이', '배불러요'],
    says: ['빙수가 뭐예요?', '하나만 주세요', '같이 먹어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign34', word: '빙수', text: GO_IN('Гадаа аагим халуун байна.', 'It’s boiling hot outside.') }],
      ['talk', { pic: 'counter34', who: 'jinhee', turns: [
        WELCOME, { build: '빙수가 뭐예요?', tiles: ['빙수', '이', '가', '뭐예요?', '얼마예요?'], text: ['빙수 гэж юу вэ?\nАсуугаарай.', 'What’s 빙수?\nAsk them.'] },
        { s: '얼음하고 우유예요. 시원해요!', wait: true }, { tell: [['Мөс, сүү хоёр', 'Ice and milk'], ['얼음 нь «мөс», 시원해요 нь «сэрүүн сайхан байна».', '얼음 is “ice.” 시원해요 is “it’s refreshing.”']] },
      ] }],
      ['kiosk', { pic: 'kiosk34', who: 'jinhee', where: ['포장', '매장'], here: '매장', list: [['딸기 빙수', 'bingsuberry', 14000], ['빙수', 'bingsu', 12000], ['커피', 'hotame', 3000], ['주스', 'straw', 5000]], order: [['빙수', 4]],
        text: { where: ['Найзуудтайгаа энд иднэ.\nАль нь вэ?', 'You’re all eating here.\nWhich one is it?'], list: ['Та нар дөрвүүлээ.\nХүн бүрд энгийн бинсү авъя.', 'There are four of you.\nGet one plain bingsu each.'], send: ['Захиалгаа илгээгээрэй.', 'Place your order.'] } }],
      ['talk', { pic: 'counter34', who: 'jinhee', turns: [
        { s: '빙수 네 개예요?' }, { pick: ['네, 네 개예요', '아니요, 없어요', '네, 맛있어요!'], right: '네, 네 개예요', text: ['«Тийм» ч 네,\n«дөрөв» ч 네.', '네 is “yes.”\n네 is also “four.”'] },
        { put: [['bingsu', 1]] }, { s: '빙수 하나를 네 명이 같이 먹어요.', wait: true }, { tell: [['Нэгийг нь\nдөрвүүлээ иддэг', 'One bowl\nis for four people'], ['Аяга нь асар том. 같이 нь «хамт», 가치 гэж дуудна.', 'The bowls are huge. 같이 means “together” and sounds like 가치.']] },
        { build: '하나만 주세요', tiles: ['하나', '네 개', '만', '도', '주세요'], goal: [['bingsu', 1]], text: ['Нэг байхад л хангалттай.\nЗөвхөн нэгийг авъя.', 'Then one is plenty.\nAsk for just one.'] },
        { s: '만 이천 원이에요.' }, { price: 12000, opts: [2000, 12000, 12200, 20000] }, PAY(['네, 네 개예요', '같이 먹어요']),
      ] }],
      ['talk', { pic: 'counter34', who: 'jinhee', turns: [
        { put: [['bingsu', 1]] }, { eat: ['bingsu', 'bingsu0'], taps: 4, text: ['Дөрвүүлээ хамт\nидээрэй.', 'Dig in,\nall four of you.'] },
        { s: '달아요?', wait: true }, { tell: [['Чихэрлэг үү?', 'Is it sweet?'], ['달아요 нь «чихэрлэг», 매워요 нь «халуун ногоотой».', '달아요 is “sweet.” 매워요 is “spicy.”']] }, { pick: ['네, 달아요!', '네, 매워요!', '네, 없어요'], right: '네, 달아요!', text: ['Бинсү ямар амттай вэ?', 'How does it taste?'] },
        { s: '커피도 드릴까요?' }, { pick: ['아니요, 배불러요', '네, 주세요'], text: ['배불러요 нь «цадсан».\nАль нь ч болно.', '배불러요 means “I’m full.”\nEither answer is fine.'] },
      ] }],
      ['write', { word: '같이 먹어요', say: 'dictate' }],
      ['finish', { says: ['빙수가 뭐예요?', '하나만 주세요', '같이 먹어요'] }],
    ],
    more: [
      ['night', { list: ['하나만 주세요', '같이 먹어요', '아니요, 배불러요', '얼음'] }],
      ['reading', { pic: 'receipt', id: 'd34-receipt', rows: [['딸기 빙수', '14,000'], ['커피 두 잔', '6,000'], ['모두', '20,000']], text: ['Баримтыг уншаарай.\nНэг аяга кофе хэд вэ?', 'Read the receipt.\nHow much is one coffee?'], opts: ['3,000', '6,000', '14,000', '20,000'], right: 0 }],
      ['chat', { msgs: [{ who: 'bito', text: '뭐 먹어요?' }], reply: { build: '친구하고 같이 빙수를 먹어요', also: ['친구하고 빙수를 같이 먹어요', '빙수를 친구하고 같이 먹어요', '친구하고 같이 먹어요', '친구하고 빙수를 먹어요', '빙수를 친구하고 먹어요', '친구하고 먹어요', '같이 빙수를 먹어요', '빙수를 같이 먹어요'], tiles: ['친구', '하고', '같이', '빙수', '을', '를', '먹어요'], goal: [['bingsu', 1]], text: ['Найзтайгаа хамт\nидэж байгаагаа бичээрэй.', 'Say you’re having it\nwith a friend.'] }, after: [{ who: 'bito', text: '저도 빙수를 좋아해요!' }] }],
    ],
  },

  /* ── 35: 하루 세 끼. 새 낱말 없이 친구 넷과 포장마차에 앉는다 ── */
  35: {
    sign: '떡볶이', street: 5, who: 'beomsu', parts: [1, 3, 2, 2], mins: 7,
    words: [],
    says: [],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign35', word: '떡볶이', text: ['Найзууд тань цуглажээ.\nӨнөөдөр шинэ үг байхгүй.', 'All your friends are here.\nNo new words today.'] }],
      ['chat', { msgs: [{ who: 'solio', text: '저는 어묵 두 개!' }, { who: 'yuzu', text: '저는 떡볶이!' }, { who: 'bito', text: '저는 김밥을 좋아해요.' }, { who: 'noya', text: '저는 콜라만 마셔요.' }],
        asks: [{ id: 'd35-drink', text: ['Юу ч идэхгүй нь хэн бэ?', 'Who isn’t eating anything?'], opts: ['solio', 'yuzu', 'bito', 'noya'], right: 3 }] }],
      ['talk', { pic: 'friends35', who: 'beomsu', turns: [
        WELCOME, { order: '떡볶이 하나하고 어묵 두 개 주세요', goal: [['tteok', 1], ['eomuk', 2]], hide: true, tiles: ['떡볶이', '어묵', '하나', '두 개', '하고', '주세요'], text: ['Солио, Южү хоёрынхыг\nсанаж хэлээрэй.', 'Order for Solio and Yuzu.\nDo you remember?'] },
        { order: '김밥하고 콜라 주세요', goal: [['gimbap', 1], ['cola', 1]], hide: true, tiles: ['김밥', '콜라', '튀김', '하고', '주세요'], text: ['Одоо Бито, Ноя хоёрынх.', 'Now for Bito and Noya.'] },
        { put: [['eomuk', 2], ['cola', 1], ['tteok', 1], ['gimbap', 1]], at: [8.5, 20, 37.5, 60.5, 84], tall: .82 }, { s: '모두 만 천오백 원이에요.' }, { price: 11500, opts: [1500, 11500, 15100, 21500] }, PAY(['네, 맛있어요!', '뭐 드릴까요?']),
      ] }],
      ['share', { pic: 'friends35', foods: ['tteok', 'eomuk', 'gimbap', 'cola', 'waterjug', 'twigim'], text: ['Найзууд бодлоо өөрчилжээ.\nХүссэнийг нь өгөөрэй.', 'They’ve changed their minds.\nGive them what they want.'],
        rounds: [['solio', '어묵 맛있어요! 더 주세요!', 'eomuk'], ['noya', '콜라는 괜찮아요. 물만 주세요.', 'waterjug'], ['yuzu', '떡볶이는 매워요. 저는 김밥을 먹어요.', 'gimbap'], ['bito', '저는 떡볶이를 좋아해요!', 'tteok']] }],
      ['talk', { pic: 'friends35', who: 'beomsu', turns: [
        { put: [['tteok', 1]] }, { eat: ['tteok', 'tteok0'], text: ['Бито тантай хуваалцлаа.\nОдоо таны ээлж.', 'Bito shares the tteokbokki.\nNow it’s your turn.'] },
        { s: '매워요?', heat: true }, { pick: ['네, 매워요!', '아니요, 맛있어요!'], text: ['Аль нь ч болно.\nНүүр тань улайчихсан байна.', 'Either answer is fine.\nYour face is red.'] },
        { put: [['milk', 1]] }, { s: '뭐 마셔요?' }, { build: '우유를 마셔요', tiles: ['우유', '물', '을', '를', '마셔요', '사요'], goal: [['milk', 1]], text: ['Монгльд өгөх шинэ сүү!\nЮу ууж байгаагаа хэлээрэй.', 'That’s Mongle’s new milk!\nSay what you’re drinking.'], cool: true }, { put: [['milk0', 1]], stay: 1300 },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '아침은 뭐 먹어요?' }, { who: 'mongle', text: '점심은? 저녁은?' }], reply: [
        { build: '아침은 김밥을 먹어요', also: ['아침은 만두를 먹어요', '김밥을 먹어요', '만두를 먹어요'], tiles: ['아침은', '김밥', '만두', '을', '를', '먹어요'], text: ['Та өглөө юу иддэг вэ?\nДуртайгаа сонгоорой.', 'What do you have for breakfast?\nPick what you like.'] },
        { build: '점심은 국수를 먹어요', also: ['점심은 비빔밥을 먹어요', '국수를 먹어요', '비빔밥을 먹어요'], tiles: ['점심은', '국수', '비빔밥', '을', '를', '먹어요'], text: ['Өдөр юу иддэг вэ?', 'And for lunch?'] },
        { build: '저녁은 떡볶이를 먹어요', also: ['저녁은 치킨을 먹어요', '떡볶이를 먹어요', '치킨을 먹어요'], tiles: ['저녁은', '떡볶이', '치킨', '을', '를', '먹어요'], text: ['Орой юу иддэг вэ?', 'And for dinner?'] },
      ], after: [{ who: 'mongle', text: '우유는 어디 있어요?' }], done: ['Монгль одоо ч гэсэн\nсүүгээ хайж байна.', 'Mongle is still\nlooking for the milk.'] }],
      ['finish', { says: ['아침은 김밥을 먹어요', '점심은 국수를 먹어요', '저녁은 떡볶이를 먹어요'] }],
    ],
    // TOPIK I에서 같은 꼴: 듣기 7~10번(어디인지), 읽기 40~42번(글과 다른 것). 문항은 이 거리에서 배운 말로 새로 썼다(기출 문항, 지문, 음원을 쓰지 않았다)
    more: [
      ['night', { list: ['김밥만 주세요', '치킨을 좋아해요', '반찬 더 주세요', '친구를 기다려요'] }],
      ['quiz', { items: [
        { id: 'd35-l1', topik: [7, 10], talk: [{ w: 'beomsu', t: '어서 오세요. 몇 분이세요?' }, { w: 'jinhee', t: '두 명이에요. 비빔밥 두 개 주세요.' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['식당', '서점', '병원', '문구점'], right: 0 },
        { id: 'd35-r1', topik: [40, 42], pic: 'menu33', rows: [['아침', '김밥'], ['점심', '국수'], ['저녁', '치킨']], text: ['Цэстэй таарахгүй нь аль вэ?', 'Which one doesn’t match the menu?'], opts: ['아침은 김밥이에요.', '점심은 비빔밥이에요.', '점심은 국수예요.', '저녁은 치킨이에요.'], right: 1 },
      ] }],
    ],
  },
};
