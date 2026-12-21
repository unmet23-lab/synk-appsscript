// SYNK HANGUL 365 — 여덟째 거리, 시장 (Day 50~56) (2026-12-20)
//
// 유주가 웃으면서 접힌 장보기 목록을 건넨다. 하루에 한 줄씩만 펴진다: 과일, 고추, 만두, 생선, 양말 일곱, 호떡, 반찬. 먹을 것 사이의 양말은 마지막 날에 까닭이 풀린다.
// 시장의 말은 이랑과 랑(Day 50), 아니라고 하는 안(Day 51), 먹고 싶어요(Day 52) 셋이다. 안은 Day 37에 배운 「안쪽」과 글자가 같다. 뒤에 에나 에서가 오면 안쪽이고, 바로 뒤에 움직임이나 모습이 오면 아니다.
// 몽골어는 -гүй, биш, үгүй가 저마다 다른 자리에 붙는데 한국말은 모두 「안」으로 옮기기 쉽다. 있어요의 반대는 없어요, 맛있어요의 반대는 맛없어요라 「안 있어요」, 「안 맛있어요」를 보기로 두지 않는다.
// 값은 「세 개에 오천 원이에요」처럼 부른다. 깎아 달라는 흥정은 가르치지 않는다(요즘 시장은 값표대로 팔고 덤을 준다).
// 이 거리의 새 걸음: 접힌 목록(memo), 수레 밀기(cart), 권하는 것을 듣고 받거나 사양하기(offer), 김 서린 유리 닦기(wipe), 때맞춰 누르기(press), 가게 골라 다니기(errand).
// 가게 이름과 값과 닫는 시각은 이야기의 것이다. 실제 시장과 가게 이름은 쓰지 않는다.
//
// 짧은 하루(앞의 거리와 같다): 닫는 몫은 열 걸음 안, 숙제는 하나, 밤 정리는 more의 첫 줄이다. 이레째(Day 56)는 새 낱말이 없다.
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 값은 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다. 이 파일은 자료뿐이라 아무것도 부르지 않는다.
// 설계: docs/디자인/몽글앱_시장거리_20261220/README.md

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 과일 셋을 늘어놓는 말(「사과랑 배랑 귤이 있어요」)의 뜻. 첫 줄이 보기로 드는 말이다
const FRUITS = [['사과', '랑', '가', 'алим', 'apples'], ['배', '랑', '가', 'лийр', 'pears'], ['귤', '이랑', '이', 'мандарин', 'tangerines']];
const FRUIT_LINES = Object.fromEntries(['이', '', '랑'].flatMap((end) => [[0, 1, 2], [1, 0, 2], [0, 2, 1], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map((order) => {
  const [a, b, c] = order.map((i) => FRUITS[i]);
  return [`${a[0]}${a[1]} ${b[0]}${b[1]} ${c[0]}${end === '이' ? c[2] : end ? c[1] : ''} 있어요`, [`${a[3][0].toUpperCase()}${a[3].slice(1)}, ${b[3]}, ${c[3]} байна.`, `I have ${a[4]}, ${b[4]} and ${c[4]}.`]];
})));
export const STALL_MEAN = {
  ...FRUIT_LINES,
  // Day 50
  시장: ['зах', 'market'], 오늘: ['өнөөдөр', 'today'], 비싸요: ['үнэтэй байна', 'it’s expensive'], 너무: ['хэтэрхий', 'too'], 많이: ['их, олон', 'a lot'], 많아요: ['их байна', 'there are a lot'], 이랑: ['ба (ярианд)', 'and (casual)'], 랑: ['ба (ярианд)', 'and (casual)'],
  '사과 세 개에 오천 원이에요': ['3 алим 5,000 вон.', 'Three apples for 5,000 won.'], '사과 세 개에 사천 원이에요': ['3 алим 4,000 вон.', 'Three apples for 4,000 won.'], '배 두 개에 육천 원이에요': ['2 лийр 6,000 вон.', 'Two pears for 6,000 won.'], '배 두 개에 팔천 원이에요': ['2 лийр 8,000 вон.', 'Two pears for 8,000 won.'],
  '사과랑 배 주세요': ['Алим, лийр хоёрыг авъя.', 'Apples and pears, please.'],
  '귤이랑 배': ['мандарин, лийр хоёр', 'tangerines and pears'], '사과랑 배': ['алим, лийр хоёр', 'apples and pears'], '포도랑 귤': ['усан үзэм, мандарин хоёр', 'grapes and tangerines'], '수박이랑 귤': ['тарвас, мандарин хоёр', 'a watermelon and tangerines'], '배랑 귤': ['лийр, мандарин хоёр', 'pears and tangerines'], '과일이랑 채소': ['жимс, хүнсний ногоо хоёр', 'fruit and vegetables'],
  '오늘은 귤이 많아요': ['Өнөөдөр мандарин их байна.', 'We have lots of tangerines today.'], '많이 드세요!': ['Их идээрэй!', 'Have plenty!'], '오늘은 귤이 많아요. 많이 드세요': ['Өнөөдөр мандарин их байна. Их идээрэй!', 'We have lots of tangerines today. Help yourself!'], '이거 제 거 아니에요': ['Энэ минийх биш.', 'This isn’t mine.'], '너무 많아요': ['Хэтэрхий их байна.', 'That’s too many.'],
  '뭐가 있어요?': ['Юу байна вэ?', 'What is there?'], '귤이 너무 많아요': ['Мандарин хэтэрхий их байна.', 'There are too many tangerines.'],
  '배가 비싸요. 사과는 얼마예요?': ['Лийр үнэтэй байна. Алим ямар үнэтэй вэ?', 'Pears are expensive. How much are the apples?'], '사과는 싸요. 네 개에 오천 원이에요': ['Алим хямд. 4 ширхэг 5,000 вон.', 'Apples are cheap. Four for 5,000 won.'], '배가 얼마예요?': ['Лийр ямар үнэтэй вэ?', 'How much are the pears?'], '배 세 개에 만 원이에요': ['3 лийр 10,000 вон.', 'Three pears for 10,000 won.'], '사과랑 귤 주세요': ['Алим, мандарин хоёрыг авъя.', 'Apples and tangerines, please.'],
  '사과 세 개랑 배 두 개 주세요': ['3 алим, 2 лийр авъя.', 'Three apples and two pears, please.'], '배 두 개랑 사과 세 개 주세요': ['2 лийр, 3 алим авъя.', 'Two pears and three apples, please.'], '괜찮아요! 더 드세요': ['Зүгээр ээ! Дахиад аваарай!', 'It’s fine! Have some more!'],
  // Day 51
  고추: ['чинжүү', 'chili pepper'], 오이: ['өргөст хэмх', 'cucumber'], 당근: ['лууван', 'carrot'], 감자: ['төмс', 'potato'], 양파: ['сонгино', 'onion'], 조금: ['бага зэрэг', 'a little'], '안 매워요': ['халуун ногоотой биш', 'it’s not spicy'],
  '이거 안 매워요': ['Энэ халуун ногоотой биш.', 'This isn’t spicy.'], '안 매워요! 물 있어요?': ['Халуун ногоотой биш! Ус байна уу?', 'It’s not spicy! Do you have water?'], '아주 매워요': ['Маш халуун ногоотой.', 'It’s very spicy.'], '조금 매워요': ['Бага зэрэг халуун ногоотой.', 'It’s a little spicy.'],
  '오이랑 감자 주세요': ['Өргөст хэмх, төмс хоёрыг авъя.', 'Cucumbers and potatoes, please.'], '감자랑 오이 주세요': ['Төмс, өргөст хэмх хоёрыг авъя.', 'Potatoes and cucumbers, please.'], '비싸요?': ['Үнэтэй юү?', 'Is it expensive?'], '아니요, 안 비싸요': ['Үгүй ээ, үнэтэй биш.', 'No, it’s not expensive.'], '안 비싸요': ['Үнэтэй биш.', 'It’s not expensive.'],
  '고추가 매워요?': ['Чинжүү халуун ногоотой юу?', 'Are the peppers spicy?'], '아니요, 안 매워요': ['Үгүй ээ, халуун ногоотой биш.', 'No, they’re not spicy.'], '네! 비토는 물을 마셔요': ['Тийм! Бито ус ууж байна.', 'Great! Bito is drinking water.'],
  '이거 매워요?': ['Энэ халуун ногоотой юу?', 'Is this spicy?'], '네, 조금 매워요. 오이는 안 매워요': ['Тийм, бага зэрэг халуун ногоотой. Өргөст хэмх халуун ногоотой биш.', 'Yes, a little spicy. The cucumbers aren’t.'], '오이 주세요': ['Өргөст хэмх авъя.', 'Cucumbers, please.'], '당근이랑 양파 주세요': ['Лууван, сонгино хоёрыг авъя.', 'Carrots and onions, please.'],
  '작아요?': ['Жижиг үү?', 'Is it small?'], '양파 어디 있어요?': ['Сонгино хаана байна вэ?', 'Where are the onions?'], '고추가 안 매워요': ['Чинжүү халуун ногоотой биш.', 'The peppers aren’t spicy.'], '아니요, 고추가 안 매워요': ['Үгүй ээ, чинжүү халуун ногоотой биш.', 'No, the peppers aren’t spicy.'],
  // Day 52
  고기만두: ['махтай бууз', 'meat dumplings'], 김치만두: ['кимчитэй бууз', 'kimchi dumplings'], 채소만두: ['ногоотой бууз', 'vegetable dumplings'], 뜨거워요: ['халуун байна (гар түлэхээр)', 'it’s hot (it burns)'], 배고파요: ['өлсөж байна', 'I’m hungry'], '먹고 싶어요': ['идмээр байна', 'I want to eat'], 무슨: ['ямар', 'what kind of'],
  '만두를 먹고 싶어요': ['Бууз идмээр байна.', 'I want to eat dumplings.'], '김치만두를 먹고 싶어요': ['Кимчитэй бууз идмээр байна.', 'I want kimchi dumplings.'], '고기만두를 먹고 싶어요': ['Махтай бууз идмээр байна.', 'I want meat dumplings.'], '채소만두를 먹고 싶어요': ['Ногоотой бууз идмээр байна.', 'I want vegetable dumplings.'],
  '무슨 만두 드릴까요?': ['Ямар бууз авах вэ?', 'What kind of dumplings would you like?'], '뜨거워요! 조금만 기다리세요': ['Халуун байна! Жаахан хүлээгээрэй.', 'It’s hot! Please wait a little.'], '이거 만두가 아니에요': ['Энэ бууз биш.', 'This isn’t a dumpling.'], '저는 만두가 아니에요!': ['Би бууз биш ээ!', 'I’m not a dumpling!'], '이거 무슨 만두예요?': ['Энэ ямар бууз вэ?', 'What kind of dumpling is this?'], '만두가 아니에요': ['Бууз биш.', 'That’s not a dumpling.'],
  '김밥을 먹고 싶어요': ['Кимбап идмээр байна.', 'I want to eat gimbap.'], '라면을 먹고 싶어요': ['Рамён идмээр байна.', 'I want to eat ramyeon.'], '비빔밥을 먹고 싶어요': ['Бибимбап идмээр байна.', 'I want to eat bibimbap.'], '떡볶이를 먹고 싶어요': ['Токбокки идмээр байна.', 'I want to eat tteokbokki.'],
  '무슨 만두를 먹고 싶어요?': ['Ямар бууз идмээр байна вэ?', 'What kind of dumplings do you want?'], '고기만두랑 김치만두를 먹고 싶어요!': ['Махтай, кимчитэй хоёуланг нь идмээр байна!', 'I want meat and kimchi dumplings!'], '고기만두랑 김치만두 주세요': ['Махтай бууз, кимчитэй бууз хоёрыг авъя.', 'Meat and kimchi dumplings, please.'], '김치만두가 매워요?': ['Кимчитэй бууз халуун ногоотой юу?', 'Are the kimchi dumplings spicy?'], '네, 조금 매워요': ['Тийм, бага зэрэг халуун ногоотой.', 'Yes, a little spicy.'],
  '고기만두 주세요': ['Махтай бууз авъя.', 'Meat dumplings, please.'], '무슨 만두 먹고 싶어요?': ['Ямар бууз идмээр байна вэ?', 'What kind of dumplings do you want?'],
  // Day 53
  생선: ['загас', 'fish'], 고등어: ['макрель загас', 'mackerel'], 마리: ['амьтан, загас тоолох үг', 'counter for animals and fish'], 고양이: ['муур', 'cat'], 팔아요: ['зарна', 'sell'], 일찍: ['эрт', 'early'],
  '고등어 한 마리에 사천 원이에요': ['1 макрель 4,000 вон.', 'One mackerel is 4,000 won.'], '고등어 두 마리 주세요': ['Хоёр макрель авъя.', 'Two mackerel, please.'], '고등어 팔아요?': ['Макрель зардаг уу?', 'Do you sell mackerel?'], '고양이도 팔아요?': ['Муур ч бас зардаг уу?', 'Do you sell the cat, too?'], '네, 팔아요': ['Тийм, зардаг.', 'Yes, we do.'], '아니요, 안 팔아요': ['Үгүй ээ, зардаггүй.', 'No, we don’t.'], '안 팔아요': ['Зардаггүй.', 'Not for sale.'],
  '저는 여기 일찍 와요. 생선을 좋아해요': ['Би энд эрт ирдэг. Загасанд дуртай.', 'I come here early. I like fish.'], '고등어를 먹고 싶어요?': ['Макрель идмээр байна уу?', 'Do you want to eat mackerel?'], '네! 같이 먹어요': ['Тийм! Хамт идье.', 'Yes! Let’s eat together.'],
  '고등어가 얼마예요?': ['Макрель ямар үнэтэй вэ?', 'How much is the mackerel?'], '한 마리에 사천 원이에요. 두 마리에 칠천 원이에요': ['Нэг нь 4,000 вон. Хоёр нь 7,000 вон.', 'One is 4,000 won. Two are 7,000 won.'],
  '두 마리 주세요': ['Хоёрыг авъя.', 'Two, please.'], '두 마리에 칠천 원이에요': ['Хоёр нь 7,000 вон.', 'Two are 7,000 won.'], '생선을 사요?': ['Загас авч байна уу?', 'Are you buying fish?'], '고양이는 안 사요?': ['Муур авахгүй юү?', 'Not buying a cat?'], '네, 고등어를 사요': ['Тийм, макрель авч байна.', 'Yes, I’m buying mackerel.'], '고등어를 사요': ['Макрель авч байна.', 'I’m buying mackerel.'], '네, 고등어 두 마리를 사요': ['Тийм, хоёр макрель авч байна.', 'Yes, I’m buying two mackerel.'], '고등어 두 마리를 사요': ['Хоёр макрель авч байна.', 'I’m buying two mackerel.'], '네, 고등어를 두 마리 사요': ['Тийм, хоёр макрель авч байна.', 'Yes, I’m buying two mackerel.'], '고등어를 두 마리 사요': ['Хоёр макрель авч байна.', 'I’m buying two mackerel.'],
  // Day 54
  양말: ['оймс', 'socks'], 신발: ['гутал', 'shoes'], 신어요: ['өмсөнө (хөлд)', 'wear (on your feet)'], 발: ['хөл', 'foot'], 색: ['өнгө', 'color'], 노란색: ['шар өнгө', 'yellow'], 빨간색: ['улаан өнгө', 'red'], 파란색: ['цэнхэр өнгө', 'blue'], 검은색: ['хар өнгө', 'black'],
  '이거 뭐예요?': ['Энэ юу вэ?', 'What’s this?'], '드릴까요?': ['Өгөх үү?', 'Would you like it?'],
  '저는 검은색': ['Надад хар нь!', 'Black for me!'], '저는 빨간색을 좋아해요': ['Би улаан өнгөнд дуртай.', 'I like red.'], '모두 노란색을 신어요': ['Бүгдээрээ шарыг өмсөнө!', 'Everyone wears yellow!'], '저는 발이 없어요': ['Надад хөл байхгүй.', 'I don’t have feet.'],
  '양말을 신어요': ['Оймс өмсөнө.', 'I put on socks.'], '양말이 너무 작아요': ['Оймс хэтэрхий жижиг байна.', 'The sock is too small.'], '안 작아요. 발이 너무 커요': ['Жижиг биш. Хөл чинь хэтэрхий том!', 'It’s not small. Your feet are too big!'],
  '무슨 색 드릴까요?': ['Ямар өнгө авах вэ?', 'What color would you like?'], '노란색 양말 일곱 개 주세요': ['Долоон шар оймс авъя.', 'Seven yellow ones, please.'],
  '양말이 무슨 색이에요?': ['Оймс ямар өнгөтэй вэ?', 'What color are the socks?'], '무슨 색이에요?': ['Ямар өнгөтэй вэ?', 'What color is it?'], '노란색이에요': ['Шар өнгөтэй.', 'They’re yellow.'], '저는 양말을 안 신어요': ['Би оймс өмсдөггүй.', 'I don’t wear socks.'],
  '검은색 양말 있어요?': ['Хар оймс байна уу?', 'Do you have black socks?'], '아니요, 검은색은 없어요. 파란색이 있어요': ['Үгүй ээ, хар нь байхгүй. Цэнхэр нь байна.', 'No, no black. We have blue.'],
  '저도 발이 커요': ['Миний хөл ч бас том.', 'My feet are big, too.'], '저도 커요': ['Минийх ч бас том.', 'Mine are big, too.'], '저도 발이 안 작아요': ['Миний хөл ч бас жижиг биш.', 'My feet aren’t small, either.'], '저도 안 작아요': ['Минийх ч бас жижиг биш.', 'Mine aren’t small, either.'], '노란색 일곱 개 주세요': ['Шараас нь долоог авъя.', 'Seven yellow ones, please.'], '양말 노란색 일곱 개 주세요': ['Долоон шар оймс авъя.', 'Seven yellow ones, please.'], '하나는 아주 커요!': ['Нэг нь маш том!', 'One of them is very big!'], '안 작아요! 감사합니다': ['Жижиг биш байна! Баярлалаа!', 'It’s not small! Thank you!'], '양말이 노란색이에요': ['Оймс шар өнгөтэй.', 'The socks are yellow.'], '파란색은 커요?': ['Цэнхэр нь том уу?', 'Is the blue one big?'], '아니요, 안 커요. 작아요': ['Үгүй ээ, том биш. Жижиг.', 'No, it’s not big. It’s small.'],
  '양말 일곱 개': ['долоон оймс', 'seven socks'],
  // Day 55
  호떡: ['хотток (элсэн чихэртэй бин)', 'hotteok (sweet pancake)'], 설탕: ['элсэн чихэр', 'sugar'], 빨리: ['хурдан', 'quickly'], 천천히: ['аажуухан', 'slowly'], 마지막: ['сүүлчийн', 'last'], 끝나요: ['дуусна', 'it ends'],
  '한 개에 이천 원': ['1 ширхэг 2,000 вон', 'one for 2,000 won'],
  '안에 설탕이 있어요. 뜨거워요': ['Дотор нь элсэн чихэр бий. Халуун шүү!', 'There’s sugar inside. It’s hot!'], '천천히, 천천히!': ['Аажуухан, аажуухан!', 'Slowly, slowly!'], '빨리! 지금이에요': ['Хурдал! Одоо!', 'Quick! Now!'], '지금이에요!': ['Одоо!', 'Now!'],
  '호떡을 먹고 싶어요': ['Хотток идмээр байна.', 'I want to eat hotteok.'], '저도 호떡을 먹고 싶어요': ['Би ч бас хотток идмээр байна.', 'I want to eat hotteok, too.'], '호떡이 없어요. 지금 여섯 시예요': ['Хотток байхгүй. Одоо 6 цаг болж байна.', 'No more hotteok. It’s 6 o’clock now.'], '천천히 먹어요': ['Аажуухан идээрэй.', 'Eat slowly.'],
  '호떡집이 몇 시에 끝나요?': ['Хоттокийн газар хэдэн цагт хаадаг вэ?', 'What time does the hotteok stall close?'], '여섯 시에 끝나요': ['6 цагт хаадаг.', 'It closes at 6.'], '네! 저는 다섯 시에 가요': ['За! Би 5 цагт очно.', 'Okay! I’ll be there at 5.'], '몇 시에 끝나요?': ['Хэдэн цагт хаадаг вэ?', 'What time do you close?'], '호떡 두 개 주세요': ['Хоёр хотток авъя.', 'Two hotteok, please.'],
  '조금만 기다리세요': ['Жаахан хүлээгээрэй.', 'Please wait a little.'], '이거 마지막이에요!': ['Энэ сүүлчийнх нь!', 'This is the last one!'], '이거 같이 먹어요': ['Үүнийг хамт идье.', 'Let’s share this.'], '호떡을 같이 먹어요': ['Хоттокоо хамт идье.', 'Let’s share the hotteok.'], '같이 이거 먹어요': ['Үүнийг хамт идье.', 'Let’s share this.'], '호떡집은 여섯 시에 끝나요': ['Хоттокийн газар 6 цагт хаадаг.', 'The hotteok stall closes at 6.'], '같이 호떡을 먹어요': ['Хоттокоо хамт идье.', 'Let’s share the hotteok.'], '저는 빨리 안 먹어요': ['Би хурдан иддэггүй.', 'I don’t eat fast.'], '네! 조금만 기다리세요': ['За! Жаахан хүлээгээрэй.', 'Sure! Just a moment.'], '뜨거워요! 천천히 드세요': ['Халуун шүү! Аажуухан идээрэй.', 'It’s hot! Take your time.'],
 
  // Day 56
  '양파랑 당근 주세요': ['Сонгино, лууван хоёрыг авъя.', 'Onions and carrots, please.'], '양파랑 당근이랑 주세요': ['Сонгино, лууван хоёрыг авъя.', 'Onions and carrots, please.'], '당근이랑 양파랑 주세요': ['Лууван, сонгино хоёрыг авъя.', 'Carrots and onions, please.'], '고등어 한 마리 주세요': ['Нэг макрель авъя.', 'One mackerel, please.'], '고등어 주세요': ['Макрель авъя.', 'Mackerel, please.'], '방 안에서 신발을 안 신어요!': ['Өрөөн дотор гутал өмсдөггүй!', 'We don’t wear shoes inside!'], '고등어를 먹고 싶어요': ['Макрель идмээр байна.', 'I want the mackerel.'],
  '방 안에서 신발을 안 신어요': ['Өрөөн дотор гутал өмсдөггүй.', 'You don’t wear shoes inside a room.'],
  '무슨 반찬 드릴까요?': ['Ямар хачир авах вэ?', 'Which side dishes would you like?'], '김치랑 어묵 주세요': ['Кимчи, омүг хоёрыг авъя.', 'Kimchi and fish cake, please.'], '어묵이랑 김치 주세요': ['Омүг, кимчи хоёрыг авъя.', 'Fish cake and kimchi, please.'], '김치랑 어묵을 주세요': ['Кимчи, омүг хоёрыг авъя.', 'Kimchi and fish cake, please.'], '어묵이랑 김치를 주세요': ['Омүг, кимчи хоёрыг авъя.', 'Fish cake and kimchi, please.'], '김치랑 어묵이랑 주세요': ['Кимчи, омүг хоёрыг авъя.', 'Kimchi and fish cake, please.'], '어묵이랑 김치랑 주세요': ['Омүг, кимчи хоёрыг авъя.', 'Fish cake and kimchi, please.'], '김치가 아주 매워요!': ['Кимчи маш халуун ногоотой шүү!', 'The kimchi is very spicy!'], '조금만 주세요': ['Жаахан л өгөөрэй.', 'Just a little, please.'], '김치는 조금만 주세요': ['Кимчи жаахан л өгөөрэй.', 'Just a little kimchi, please.'], '고등어가 없어요!': ['Макрель алга!', 'The mackerel is gone!'], '한 마리 주세요': ['Нэгийг авъя.', 'One, please.'], '고양이도 드릴까요?': ['Муурыг ч бас авах уу?', 'Would you like the cat, too?'], '아니요, 제 친구예요': ['Үгүй ээ, миний найз.', 'No, that’s my friend.'], '친구예요': ['Манай найз.', 'That’s a friend.'], '아니요, 친구예요': ['Үгүй ээ, манай найз.', 'No, that’s a friend.'], '양파랑 당근도 없어요': ['Сонгино, лууван ч бас алга.', 'No onions or carrots, either.'], '고추도 드릴까요?': ['Чинжүү ч бас авах уу?', 'Would you like peppers, too?'], '아니요, 고추는 괜찮아요': ['Үгүй ээ, чинжүү хэрэггүй.', 'No peppers for me, thanks.'], '고추는 괜찮아요': ['Чинжүү хэрэггүй.', 'No peppers for me, thanks.'], '아니요, 안 먹어요': ['Үгүй ээ, идэхгүй.', 'No, I don’t eat them.'], '안 먹어요': ['Идэхгүй.', 'I don’t eat them.'], '아니요, 고추는 안 먹어요': ['Үгүй ээ, чинжүү иддэггүй.', 'No, I don’t eat peppers.'], '고추는 안 먹어요': ['Чинжүү иддэггүй.', 'I don’t eat peppers.'], '많이 드세요': ['Их идээрэй.', 'Have plenty.'], '반찬 많이 드세요': ['Хачраас их идээрэй.', 'Have plenty of side dishes.'], '또 뭐 먹고 싶어요?': ['Өөр юу идмээр байна вэ?', 'What else do you want to eat?'], '저도 먹고 싶어요!': ['Би ч бас идмээр байна!', 'I want some, too!'], '저는 생선을 안 좋아해요': ['Би загасанд дургүй.', 'I don’t like fish.'], '네, 아주 매워요': ['Тийм, маш халуун ногоотой.', 'Yes, very spicy.'], '오늘은 감자가 많아요. 많이 드세요': ['Өнөөдөр төмс их байна. Их идээрэй!', 'We have lots of potatoes today. Help yourself!'],
};
// 조사 앞에 서지만 엔진에 낱말이 없는 이름
export const STALL_PLACE = new Set(['고기만두', '김치만두', '채소만두', '고등어', '호떡', '호떡집', '반찬', '유실물센터']);
// 받침이 넘어가거나 닮아 가는 말: 부르는 소리가 글자와 달라진다
export const STALL_SAID = { 많아요: '마나요', 많이: '마니', '먹고 싶어요': '먹꼬 시퍼요', 신어요: '시너요', 검은색: '거믄색', 끝나요: '끈나요' };
// 유주의 장보기 목록: 하루에 한 줄
export const MEMO = ['과일', '고추', '만두', '생선', '양말 일곱 개', '호떡', '반찬'];

/* ── 늘 쓰는 차례와 글 ── */
const WELCOME = { s: '어서 오세요.', wait: true };
const GO_IN = (mn, en) => [`${mn}\nСамбарыг уншаарай.`, `${en}\nRead the sign.`];
const READ_OUT = (mn, en) => [`${mn}\nЭхлээд чанга уншаарай.`, `${en}\nRead this out loud first.`];
const PAY = (others) => ({ pick: ['여기 있어요', ...others], right: '여기 있어요', goal: [['card', 1]], text: ['Картаа өгөөрэй.', 'Hand over your card.'] });
const UNFOLD = ['Өнөөдөр юу авах вэ?\nНугалсан хэсгийг дараарай.', 'What’s on the list today?\nTap the folded part.'];
const FLYER = [['호떡', '', { mid: true, big: 1.4 }], ['한 개', '2,000'], ['세 개', '5,000'], ['여섯 시에 끝나요', '', { mid: true }]];
// 과일 셋을 늘어놓는 말. 차례를 바꾸어도, 끝의 이와 가를 빼도, 끝까지 이랑과 랑으로 이어도 맞는 말이다
const FRUIT_SAYS = Object.keys(FRUIT_LINES);
const SOCKS = [['노란색', 'sockyellow'], ['빨간색', 'sockred'], ['파란색', 'sockblue'], ['검은색', 'sockblack']];

export const STALL_DAYS = {
  /* ── 50: 이랑, 랑. 싼 쪽에서 과일을 샀는데, 솔리오가 덤을 돌려줄 때마다 귤이 늘어난다 ── */
  50: {
    sign: '시장', street: 8, who: 'beomsu', parts: [1, 3, 3, 2], mins: 8,
    words: ['시장', '오늘', '이랑', '비싸요', '너무', '많이', '많아요'],
    says: ['사과랑 배 주세요', '사과랑 배랑 귤이 있어요', '너무 많아요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign50', word: '시장', text: GO_IN('Ойролцоох зах дээр ирлээ.', 'You’re at a neighborhood market.') }],
      ['memo', { n: 1, text: ['Южүгийн өгсөн жагсаалт.\nНугалсан цаасыг дараарай.', 'A shopping list from Yuzu.\nTap the folded paper.'], done: [['Өнөөдөр жимс авна', 'Today, it’s fruit'], ['오늘: «өнөөдөр». Жагсаалт өдөрт нэг мөрөөр нээгдэнэ.', '오늘 means “today.” The list opens one line a day.']] }],
      ['cart', { pic: 'cart50', who: ['beomsu', 'jinhee'], text: ['Хоёр дэлгүүр үнэ хэлж байна.\nХямдыг нь дараарай.', 'Two stalls call out their prices.\nTap the cheaper one.'],
        rounds: [
          { ob: ['apple', 3], say: ['사과 세 개에 오천 원이에요!', '사과 세 개에 사천 원이에요!'], cost: [5000, 4000] },
          { ob: ['pear', 2], say: ['배 두 개에 육천 원이에요!', '배 두 개에 팔천 원이에요!'], cost: [6000, 8000] },
        ] }],
      ['say', { pic: 'fruit50', text: '사과랑 배 주세요', ob: [['apple', 1], ['pear', 1]], intro: READ_OUT('Одоо алим, лийр авъя.', 'Now get some apples and pears.'), note: ['이랑, 랑 нь 하고-той адил.\nНайзуудын дунд их хэлдэг.', '이랑 and 랑 mean “and,” like 하고.\nThey sound a bit more casual.'] }],
      ['ending', { pair: ['이랑', '랑'], rule: { show: [['귤', '이랑', ' 배'], ['사과', '랑', ' 배']], text: ['Хоёр зүйлийг холбоно.\nДэвсгэр үсэгтэй (귤: ㄹ) бол 이랑,\nүгүй бол 랑.', 'These join two things.\nBottom letter (귤: ㄹ): 이랑.\nNone (사과): 랑.'] },
        items: [['포도', '랑', ['усан үзэм, мандарин хоёр', 'grapes and tangerines'], ' 귤'], ['수박', '이랑', ['тарвас, мандарин хоёр', 'a watermelon and tangerines'], ' 귤'], ['배', '랑', ['лийр, мандарин хоёр', 'pears and tangerines'], ' 귤'], ['과일', '이랑', ['жимс, хүнсний ногоо хоёр', 'fruit and vegetables'], ' 채소']] }],
      ['talk', { pic: 'fruit50', who: 'beomsu', turns: [
        WELCOME,
        { build: '사과 세 개랑 배 두 개 주세요', also: ['배 두 개랑 사과 세 개 주세요'], tiles: ['사과', '배', '세 개', '두 개', '랑', '이랑', '주세요'], goal: [['apple', 3], ['pear', 2]], text: ['3 алим, 2 лийр авъя.', 'Get three apples\nand two pears.'] },
        { put: [['apple', 3], ['pear', 2]] }, { s: '오늘은 귤이 많아요. 많이 드세요!', wait: true }, { put: [['tangerine', 2]] },
        { tell: [['Дээр нь нэмж өглөө', 'A little something extra'], ['많아요: «их байна». 많이: «их». Худалдагчийн нэмж өгсөн юмыг 덤 гэдэг.', '많아요: “there’s a lot.” 많이: “a lot.” The extra a seller gives you is called 덤.']] },
        { line: '이거 제 거 아니에요.', face: 'solio' }, { put: [['tangerine', 4]] }, { s: '괜찮아요! 더 드세요!', wait: true }, { put: [['tangerine', 8]] },
        { build: '너무 많아요', tiles: ['너무', '많이', '많아요', '비싸요', '없어요'], text: ['Буцаах тусам нэмэгдэх юм.\n«Хэтэрхий (너무) их» гээрэй.', 'The more you return, the more\nyou get. Say it’s 너무 (too) many.'] },
      ] }],
      ['chat', { msgs: [{ who: 'yuzu', text: '뭐가 있어요?' }], reply: { build: '사과랑 배랑 귤이 있어요', also: FRUIT_SAYS.slice(1), tiles: ['사과', '배', '귤', '랑', '랑', '이랑', '이', '가', '있어요'], goal: [['apple', 1], ['pear', 1], ['tangerine', 1]], text: ['Юу авснаа\nЮжүд бичээрэй.', 'Tell Yuzu what you’ve got.'] }, after: [{ who: 'yuzu', text: '귤이 너무 많아요.' }], done: ['Южү яаж мэдсэн бэ?\nХэдийг авснаа хэлээгүй.', 'How does Yuzu know?\nYou never said how many.'] }],
      ['finish', { says: ['사과랑 배 주세요', '사과랑 배랑 귤이 있어요', '너무 많아요'] }],
    ],
    more: [
      ['night', { list: ['사과랑 배 주세요', '너무 많아요', '비싸요', '시장'] }],
      ['listen', { pic: 'fruit50', id: 'd50-cheap', talk: [{ w: 'jinhee', t: '배가 얼마예요?' }, { w: 'beomsu', t: '배 세 개에 만 원이에요.' }, { w: 'jinhee', t: '배가 비싸요. 사과는 얼마예요?' }, { w: 'beomsu', t: '사과는 싸요. 네 개에 오천 원이에요.' }], text: ['Аль нь хямд байна вэ?', 'Which one is cheap?'], opts: [[['pear', 3]], [['apple', 4]], [['tangerine', 4]], [['grapes', 1]]], right: 1 }],
      ['write', { word: '너무 많아요', say: 'dictate' }],
      ['voice', { pic: 'fruit50', who: 'beomsu', talk: [{ t: '어서 오세요.' }, { me: true, t: '배가 얼마예요?' }, { t: '배 세 개에 만 원이에요.' }, { me: true, t: '배가 비싸요. 사과는 얼마예요?' }, { t: '사과는 싸요. 네 개에 오천 원이에요.' }, { me: true, t: '사과랑 귤 주세요' }] }],
    ],
  },

  /* ── 51: 안. 비토가 안 맵다고 우기고, 고추는 색이 아니라 점원의 말로 고른다 ── */
  51: {
    sign: '채소', street: 8, who: 'beomsu', parts: [1, 3, 3, 2], mins: 8,
    words: ['고추', '오이', '당근', '감자', '양파', '안 매워요', '조금'],
    says: ['오이랑 감자 주세요', '아니요, 안 비싸요', '아니요, 안 매워요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign51', word: '채소', text: GO_IN('Дараагийнх нь ногооны дэлгүүр.', 'Next stop: the vegetable stall.') }],
      ['memo', { n: 2, text: UNFOLD }],
      ['talk', { pic: 'bito51a', who: null, turns: [
        { line: '이거 안 매워요!', face: 'bito' },
        { tell: [['«Халуун ногоотой биш!» гэнэ', '“It’s not spicy!”'], ['매워요 гэх мэт үгийн өмнө 안 тавихад «биш, -гүй» гэсэн утгатай болно.', 'Put 안 right before a word like 매워요 and it means “not.”']] },
        { pick: ['매워요?', '비싸요?', '작아요?'], right: '매워요?', text: ['Үнэхээр халуун ногоотой биш үү?\nДахин асуугаарай.', 'Is it really not spicy?\nAsk again.'] },
        { pic: 'bito51b' }, { heat: true },
        { line: '안 매워요! 물 있어요?', face: 'bito' },
        { pick: ['여기 있어요', '괜찮아요', '안 매워요'], right: '여기 있어요', goal: [['water', 1]], text: ['Битод ус өгөөрэй.', 'Give Bito some water.'] }, { cool: true },
        { line: '조금 매워요.', face: 'bito' },
        { tell: [['Арай гэж хүлээн\nзөвшөөрлөө', 'Bito finally\nadmits it'], ['조금 нь «бага зэрэг».', '조금 means “a little.”']] },
      ] }],
      ['spot', { pic: 'stall51', words: ['고추', '오이', '당근', '감자', '양파'], text: ['Ногооны нэрсийг суръя.\nБүгдийг нь дараарай.', 'Learn the vegetables.\nTap them all.'], finds: [
        { who: 'jaeyoung', say: '양파 어디 있어요?', right: '양파', text: ['Юу хайж байна вэ?\nСонсоод дараарай.', 'What does this shopper need?\nListen, then tap it.'] },
      ] }],
      ['offer', { pic: 'stall51', who: 'beomsu', answers: ['네, 주세요', '아니요, 괜찮아요'], text: ['Битод халуун нь болохгүй.\nСонсоод хариулаарай.', 'Nothing spicy for Bito.\nListen and reply.'], rounds: [
        { ob: 'peppergreen', tall: .95, say: '작아요. 아주 매워요. 드릴까요?', note: ['Солонгост «жижиг чинжүү илүү халуун» гэдэг үг бий.', 'Koreans say, “The smaller the pepper, the hotter it is.”'] },
        { ob: 'pepperred', tall: 1.7, say: '커요. 안 매워요. 드릴까요?', take: true, note: ['Өнгөөр нь мэдэх аргагүй!', 'You can’t tell by color!'] },
      ] }],
      ['talk', { pic: 'stall51', who: 'beomsu', turns: [
        { build: '오이랑 감자 주세요', also: ['감자랑 오이 주세요'], tiles: ['오이', '감자', '당근', '랑', '이랑', '주세요'], goal: [['cucumber', 1], ['potato', 1]], text: ['Өргөст хэмх, төмс\nхоёрыг ч бас авъя.', 'Get a cucumber\nand a potato, too.'] },
        { put: [['cucumber', 1], ['potato', 1]] }, { s: '모두 천팔백 원이에요.' }, { price: 1800, opts: [1800, 2800, 8100, 10800] },
        { line: '비싸요?', face: 'bito' },
        { build: '아니요, 안 비싸요', also: ['안 비싸요'], tiles: ['네,', '아니요,', '안', '조금', '비싸요', '매워요'], text: ['Хямдхан байлаа.\nБитод хариулаарай.', 'It was cheap.\nAnswer Bito.'] },
      ] }],
      ['chat', { msgs: [{ who: 'yuzu', text: '고추가 매워요?' }], reply: { build: '아니요, 안 매워요', also: ['안 매워요', '고추가 안 매워요', '아니요, 고추가 안 매워요'], tiles: ['네,', '아니요,', '고추가', '안', '조금', '매워요', '비싸요'], text: ['Та халуун биш чинжүү авсан.\nЮжүд бичээрэй.', 'You got the ones that\naren’t spicy. Tell Yuzu.'] }, after: [{ who: 'yuzu', text: '네! 비토는 물을 마셔요.' }], done: ['Бито гурав дахь\nшилээ ууж байна.', 'That’s bottle\nnumber three.'] }],
      ['finish', { says: ['오이랑 감자 주세요', '아니요, 안 비싸요', '아니요, 안 매워요'] }],
    ],
    more: [
      ['night', { list: ['안 매워요', '조금 매워요', '오이랑 감자 주세요', '당근'] }],
      ['listen', { pic: 'stall51', id: 'd51-mild', talk: [{ w: 'jaeyoung', t: '이거 매워요?' }, { w: 'beomsu', t: '네, 조금 매워요. 오이는 안 매워요.' }, { w: 'jaeyoung', t: '오이 주세요.' }], text: ['Худалдан авагч юу авсан бэ?', 'What did the customer get?'], opts: [[['pepperred', 1]], [['carrot', 1]], [['cucumber', 1]], [['onion', 1]]], right: 2 }],
      ['write', { word: '안 매워요', say: 'dictate' }],
      ['voice', { pic: 'stall51', who: 'beomsu', talk: [{ t: '어서 오세요.' }, { me: true, t: '이거 매워요?' }, { t: '네, 조금 매워요. 오이는 안 매워요.' }, { me: true, t: '오이랑 감자 주세요' }, { t: '모두 천팔백 원이에요.' }, { me: true, t: '안 비싸요' }] }],
    ],
  },

  /* ── 52: 고 싶어요. 김 서린 유리를 닦아 만두 이름을 읽고, 찜기를 열었더니 만두 하나가 말을 한다 ── */
  52: {
    sign: '만두', street: 8, who: 'jinhee', parts: [1, 3, 3, 2], mins: 7,
    words: ['고기만두', '김치만두', '먹고 싶어요', '무슨', '뜨거워요', '배고파요'],
    says: ['만두를 먹고 싶어요', '고기만두를 먹고 싶어요', '무슨 만두를 먹고 싶어요?'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign52', word: '만두', text: GO_IN('Уур савсаж байна.', 'Something is steaming.') }],
      ['memo', { n: 3, text: UNFOLD }],
      ['say', { pic: 'glass52', text: '만두를 먹고 싶어요', intro: READ_OUT('Амттай үнэртэж байна.', 'It smells delicious.'), note: ['먹어요 «иднэ»\n먹고 싶어요 «идмээр байна»\n어요-гийн оронд 고 싶어요 тавина.', '먹어요 “eat”\n먹고 싶어요 “want to eat”\nTake off 어요 and add 고 싶어요.'] }],
      ['wipe', { pic: 'glass52', cards: ['고기만두', '김치만두', '채소만두'], text: ['Уур шилийг бүрхжээ.\nХуруугаараа арчаарай.', 'The glass has steamed up.\nWipe it with your finger.'], ask: ['Хүссэн буузыг нь олоод\nнэрийг нь дараарай.', 'Find the dumplings\nand tap the name.'],
        rounds: [{ face: 'solio', say: '김치만두를 먹고 싶어요.', right: '김치만두' }, { face: 'yuzu', say: '채소만두를 먹고 싶어요.', right: '채소만두' }] }],
      ['talk', { pic: 'glass52', who: 'jinhee', cards: ['고기만두', '김치만두', '채소만두'], turns: [
        { line: '무슨 만두를 먹고 싶어요?', face: 'yuzu' }, { tell: [['무슨 нь «ямар»', '무슨 means\n“what kind of”'], ['Ард нь нэр үг ирнэ: 무슨 만두.', 'A noun comes right after it: 무슨 만두.']] },
        { build: '고기만두를 먹고 싶어요', also: ['김치만두를 먹고 싶어요', '채소만두를 먹고 싶어요'], tiles: ['고기만두', '김치만두', '채소만두', '를', '을', '먹고 싶어요'], text: ['Дуртайгаа сонгоод\nЮжүд хэлээрэй.', 'Pick the one you like\nand tell Yuzu.'] },
        { s: '뜨거워요! 조금만 기다리세요.', wait: true }, { tell: [['Халуун байна!', 'It’s hot!'], ['Гар түлэхээр халууныг 뜨거워요, халуун ногоотойг 매워요 гэнэ.', '뜨거워요: hot enough to burn. 매워요: spicy.']] },
        { pic: 'steam52' },
        { line: '저는 만두가 아니에요!', face: 'mongle' }, { s: '이거 무슨 만두예요?', wait: true },
        { build: '만두가 아니에요', also: ['이거 만두가 아니에요'], tiles: ['이거', '만두가', '만두를', '아니에요', '있어요'], text: ['Энэ чинь бууз биш шүү дээ.\nХудалдагчид хэлээрэй.', 'That’s no dumpling.\nTell the shopkeeper.'] },
      ] }],
      ['frame', { quick: true, chunks: ['만두를', '먹고 싶어요'], gloss: [['бууз', 'dumplings'], ['идмээр байна', 'want to eat']], whole: ['Бууз идмээр байна.', 'I want to eat dumplings.'], swap: { at: 0, words: ['김밥을', '라면을', '비빔밥을', '떡볶이를'] } }],
      ['chat', { msgs: [{ who: 'bito', text: '배고파요!' }], reply: { build: '무슨 만두를 먹고 싶어요?', also: ['무슨 만두 먹고 싶어요?'], tiles: ['무슨', '누구', '만두', '를', '을', '먹고 싶어요?', '있어요?'], text: ['배고파요: «өлсөж байна».\nБитогоос ямар бууз идмээр\nбайгааг нь асуугаарай.', '배고파요: “I’m hungry.”\nWhat kind of dumplings\ndoes Bito want? Ask.'] }, after: [{ who: 'bito', text: '고기만두랑 김치만두를 먹고 싶어요!' }], done: ['Битод «эсвэл»\nгэж байдаггүй.', 'Bito doesn’t do\n“or.”'] }],
      ['finish', { says: ['만두를 먹고 싶어요', '고기만두를 먹고 싶어요', '무슨 만두를 먹고 싶어요?'] }],
    ],
    more: [
      ['night', { list: ['만두를 먹고 싶어요', '배고파요', '뜨거워요', '김치만두'] }],
      ['listen', { pic: 'glass52', id: 'd52-mild', cards: ['고기만두', '김치만두', '채소만두'], talk: [{ w: 'jinhee', t: '무슨 만두 드릴까요?' }, { w: 'jaeyoung', t: '김치만두가 매워요?' }, { w: 'jinhee', t: '네, 조금 매워요.' }, { w: 'jaeyoung', t: '고기만두 주세요.' }], text: ['Худалдан авагч юу авсан бэ?', 'What did the customer get?'], opts: [{ ko: '김치만두' }, { ko: '고기만두' }, { ko: '채소만두' }, { ko: '김밥' }], right: 1 }],
      ['write', { word: '먹고 싶어요', say: 'dictate' }],
      ['voice', { pic: 'glass52', who: 'jinhee', talk: [{ t: '무슨 만두 드릴까요?' }, { me: true, t: '김치만두가 매워요?' }, { t: '네, 조금 매워요.' }, { me: true, t: '고기만두랑 김치만두 주세요' }, { t: '뜨거워요! 조금만 기다리세요.' }, { me: true, t: '배고파요!' }] }],
    ],
  },

  /* ── 53: 팔아요, 안 팔아요. 잠깐 생선 가게를 보는데, 얼음 위의 고등어 하나가 노야다 ── */
  53: {
    sign: '생선', street: 8, who: 'jaeyoung', parts: [1, 3, 2, 2], mins: 6,
    words: ['생선', '고등어', '마리', '고양이', '팔아요', '일찍'],
    says: ['고등어 두 마리 주세요', '고등어를 먹고 싶어요?', '안 팔아요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign53', word: '생선', text: GO_IN('Өглөө эрт зах дээр ирлээ.', 'You’re at the market early.') }],
      ['memo', { n: 4, text: UNFOLD }],
      ['talk', { pic: 'fish53', who: 'jaeyoung', turns: [
        { s: '고등어 한 마리에 사천 원이에요.' }, { price: 4000, opts: [1000, 4000, 14000, 40000] },
        { tell: [['한 마리: нэг загас', '한 마리: one fish'], ['마리-гаар амьтан, загас тоолно. Өмнө нь 한, 두, 세 ирнэ.', '마리 counts animals and fish. Say 한, 두 or 세 before it.']] },
        { build: '고등어 두 마리 주세요', also: ['두 마리 주세요'], tiles: ['고등어', '우유', '두', '세', '마리', '주세요'], goal: [['mackerel', 2]], text: ['Хоёрыг авъя.', 'Get two of them.'] },
        { put: [['mackerel', 2]] }, { s: '두 마리에 칠천 원이에요.' }, { price: 7000, opts: [4000, 7000, 8000, 17000] }, PAY(['배고파요', '안 매워요']),
        { tell: [['Дунд талын загас\nчихтэй юм байна', 'The fish in the middle\nhas ears'], ['고양이 нь «муур». Энэ чинь Ноя байна!', '고양이 means “cat.” It’s Noya!']] },
        { tell: [['Худалдагч түр гарлаа', 'The seller steps out'], ['Түүнийг иртэл лангууг нь харж байгаарай.', 'Please mind the stall for a minute.']] },
      ] }],
      ['have', { pic: 'fish53', shelf: [], answers: ['네, 팔아요', '아니요, 안 팔아요'], text: ['Энд зардаг уу? Худалдагчийн\nоронд хариулаарай.', 'Is it for sale here?\nAnswer for the seller.'],
        rounds: [['beomsu', '고등어 팔아요?', null, '네, 팔아요'], ['beomsu', '고양이도 팔아요?', null, '아니요, 안 팔아요']] }],
      ['talk', { pic: 'fish53', who: null, turns: [
        { line: '저는 여기 일찍 와요. 생선을 좋아해요.', face: 'noya' },
        { build: '고등어를 먹고 싶어요?', tiles: ['고등어', '생선', '를', '을', '먹고 싶어요?', '팔아요?'], text: ['Макрель идмээр байгаа\nэсэхийг нь асуугаарай.', 'Ask if Noya wants\nto eat mackerel.'] },
        { line: '네! 같이 먹어요.', face: 'noya' },
      ] }],
      ['write', { pic: 'fish53', word: '안 팔아요', say: 'dictate' }],
      ['finish', { says: ['고등어 두 마리 주세요', '고등어를 먹고 싶어요?', '안 팔아요'] }],
    ],
    more: [
      ['night', { list: ['고등어 두 마리 주세요', '안 팔아요', '고양이', '일찍'] }],
      ['listen', { pic: 'fish53', id: 'd53-two', talk: [{ w: 'jinhee', t: '고등어가 얼마예요?' }, { w: 'jaeyoung', t: '한 마리에 사천 원이에요. 두 마리에 칠천 원이에요.' }, { w: 'jinhee', t: '두 마리 주세요.' }], text: ['Худалдан авагч хэдэн вон\nтөлөх вэ?', 'How much will\nthe customer pay?'], opts: ['4,000', '7,000', '8,000', '11,000'], right: 1 }],
      ['chat', { msgs: [{ who: 'solio', text: '생선을 사요?' }], reply: { build: '네, 고등어를 사요', also: ['고등어를 사요', '네, 고등어 두 마리를 사요', '고등어 두 마리를 사요', '네, 고등어를 두 마리 사요', '고등어를 두 마리 사요'], tiles: ['네,', '고등어', '두 마리', '를', '을', '사요'], goal: [['mackerel', 2]], text: ['Ямар загас авч\nбайгаагаа бичээрэй.', 'Say which fish\nyou’re buying.'] }, after: [{ who: 'solio', text: '고양이는 안 사요?' }] }],
      ['voice', { pic: 'fish53', who: 'jaeyoung', talk: [{ me: true, t: '고등어 팔아요?' }, { t: '네, 팔아요.' }, { me: true, t: '고등어가 얼마예요?' }, { t: '한 마리에 사천 원이에요. 두 마리에 칠천 원이에요.' }, { me: true, t: '고등어 두 마리 주세요' }] }],
    ],
  },

  /* ── 54: 색, 신어요. 먹을 것 사이에 낀 양말 일곱. 모루의 발에는 하나도 안 맞는다 ── */
  54: {
    sign: '양말', street: 8, who: 'jinhee', parts: [1, 3, 2, 2], mins: 6,
    words: ['양말', '신발', '신어요', '발', '색', '노란색', '빨간색', '파란색', '검은색'],
    says: ['저도 발이 커요', '노란색 양말 일곱 개 주세요', '노란색이에요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign54', word: '양말', text: GO_IN('Өнгө өнгийн юм өлгөжээ.', 'So many colors on display.') }],
      ['memo', { n: 5, text: UNFOLD, done: [['Оймс? Долоог?', 'Socks? Seven of them?'], ['Идэх юм биш шүү дээ. Учрыг нь Южү хэлсэнгүй.', 'You can’t eat those. Yuzu won’t say why.']] }],
      ['meet', { pic: 'sock54', words: SOCKS, text: ['색 нь «өнгө».\nӨнгө бүрийг дарж сонсоорой.', '색 means “color.”\nTap each one and listen.'] }],
      ['chat', { msgs: [{ who: 'bito', text: '저는 검은색!' }, { who: 'mongle', text: '저는 빨간색을 좋아해요!' }, { who: 'noya', text: '저는 양말을 안 신어요.' }, { who: 'yuzu', text: '모두 노란색을 신어요!' }], asks: [
        { id: 'd54-who', text: ['Оймс өмсдөггүй нь хэн бэ?', 'Who doesn’t wear socks?'], opts: ['bito', 'mongle', 'noya', 'yuzu'], right: 2 },
        { id: 'd54-pick', text: ['Жагсаалт Южүгийнх.\nЯмар өнгийг авах вэ?', 'It’s Yuzu’s list.\nWhich color do you buy?'], opts: [['Хар', 'Black'], ['Улаан', 'Red'], ['Цэнхэр', 'Blue'], ['Шар', 'Yellow']], right: 3 },
      ] }],
      ['talk', { pic: 'moru54', who: 'jinhee', turns: [
        { line: '양말을 신어요. 양말이 너무 작아요.', face: 'moru' },
        { line: '안 작아요. 발이 너무 커요!', face: 'bito' },
        { tell: [['Мору ичиж байна', 'Moru is embarrassed'], ['발: «хөл». 신발: «гутал».', '발 means “foot.” 신발 means “shoes.”']] },
        { build: '저도 발이 커요', also: ['저도 커요', '저도 발이 안 작아요', '저도 안 작아요'], tiles: ['저도', '발이', '양말이', '안', '커요', '작아요'], text: ['Таны хөл ч бас том.\nМоруд хэлээрэй.', 'Your feet are big, too.\nTell Moru.'] },
        { s: '무슨 색 드릴까요?', wait: true },
        { build: '노란색 양말 일곱 개 주세요', also: ['노란색 일곱 개 주세요', '양말 노란색 일곱 개 주세요'], tiles: ['노란색', '검은색', '양말', '신발', '일곱 개', '여덟 개', '주세요'], goal: [['sockyellow', 1]], text: ['Южүгийн сонгосон өнгийг авъя.\nЖагсаалтад долоо гэсэн.', 'Get the color Yuzu picked.\nThe list says seven.'] },
        { s: '네, 여기 있어요!', wait: true }, { tell: [['Долоон хос оймс', 'Seven pairs of socks'], ['Оймс, гутлыг 켤레 гэж тоолдог. 개 гэсэн ч ойлгоно.', 'Socks and shoes come in 켤레, or pairs. People understand 개, too.']] },
        { s: '하나는 아주 커요!', wait: true }, { line: '안 작아요! 감사합니다!', face: 'moru' },
      ] }],
      ['chat', { msgs: [{ who: 'solio', text: '양말이 무슨 색이에요?' }], reply: { build: '노란색이에요', also: ['양말이 노란색이에요'], tiles: ['양말이', '노란색', '커요', '이에요', '예요'], text: ['Солио дандаа хоцордог.\nХариу бичиж өгөөрэй.', 'Solio’s late, as always.\nText back.'] }, after: [{ who: 'solio', text: '저는 발이 없어요.' }], done: ['Тэгвэл яагаад долоо вэ?\nСүүлчийн мөр хэлнэ.', 'Then why seven?\nThe last line will tell.'] }],
      ['finish', { says: ['저도 발이 커요', '노란색 양말 일곱 개 주세요', '노란색이에요'] }],
    ],
    more: [
      ['night', { list: ['노란색', '무슨 색이에요?', '양말이 너무 작아요', '신발'] }],
      ['listen', { pic: 'moru54', id: 'd54-color', talk: [{ w: 'jaeyoung', t: '검은색 양말 있어요?' }, { w: 'jinhee', t: '아니요, 검은색은 없어요. 파란색이 있어요.' }, { w: 'jaeyoung', t: '파란색은 커요?' }, { w: 'jinhee', t: '아니요, 안 커요. 작아요.' }], text: ['Дэлгүүрт аль нь байна вэ?', 'Which one does the shop have?'], opts: [['Том, хар', 'Big and black'], ['Жижиг, хар', 'Small and black'], ['Том, цэнхэр', 'Big and blue'], ['Жижиг, цэнхэр', 'Small and blue']], right: 3 }],
      ['write', { word: '양말을 신어요', say: 'dictate' }],
      ['voice', { pic: 'moru54', who: 'jinhee', talk: [{ t: '무슨 색 드릴까요?' }, { me: true, t: '검은색 양말 있어요?' }, { t: '아니요, 검은색은 없어요. 파란색이 있어요.' }, { me: true, t: '파란색은 커요?' }, { t: '아니요, 안 커요. 작아요.' }, { me: true, t: '노란색 양말 일곱 개 주세요' }] }],
    ],
  },

  /* ── 55: 끝나요, 빨리, 천천히. 때맞춰 호떡을 뒤집고, 늦게 온 노야와 마지막 하나를 나눈다 ── */
  55: {
    sign: '호떡', street: 8, who: 'beomsu', parts: [1, 3, 2, 2], mins: 8,
    words: ['호떡', '끝나요', '설탕', '천천히', '빨리', '마지막'],
    says: ['같이 먹어요', '천천히 먹어요', '여섯 시에 끝나요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign55', word: '호떡', text: GO_IN('Чихэрлэг үнэр ханхалж байна.', 'Something smells sweet.') }],
      ['memo', { n: 6, text: UNFOLD }],
      ['reading', { pic: 'flyer55', id: 'd55-flyer', rows: FLYER, text: ['Танд 5,000 вон бий.\nХэдэн хотток авч чадах вэ?', 'You have 5,000 won.\nHow many hotteok can you get?'], opts: ['1', '2', '3', '5'], right: 2, done: [['끝나요: дуусна, хаагдана', '끝나요: it ends, it closes'], ['Оройн 6 цагт хаадаг. Амжаарай!', 'They close at 6. Don’t be late!']] }],
      ['press', { pic: 'pan55', who: 'beomsu', first: { say: '안에 설탕이 있어요. 뜨거워요!', tell: [['Дотор нь элсэн чихэр бий.\nХалуун шүү!', 'There’s sugar inside.\nIt’s hot!'], ['설탕 нь «элсэн чихэр».', '설탕 means “sugar.”']] },
        learn: [{ say: '천천히', slow: true, text: ['Гурилыг хавтгай болтол нь\nудаан дараарай.', 'Press and hold the dough\nuntil it’s flat.'] }, { say: '빨리', text: ['Нэг удаа хурдан товшоорой.', 'Give it one quick tap.'] }],
        text: ['Одоо зөвхөн сонсоно.\nХэлсэн хурдаар нь дараарай.', 'Now just listen.\nPress at the speed you hear.'],
        rounds: [{ say: '빨리! 지금이에요!' }, { say: '천천히, 천천히!', slow: true }],
        done: [['Хоёр нь бэлэн,\nнэг нь үлдлээ!', 'Two down,\none to go!'], ['빨리빨리 бол Солонгост байнга сонсох үг.', 'You’ll hear 빨리빨리 all the time in Korea.']] }],
      ['talk', { pic: 'late55', who: 'beomsu', turns: [
        { s: '이거 마지막이에요!', wait: true }, { tell: [['Сүүлчийнх нь', 'It’s the last one'], ['마지막 нь «сүүлчийн». Худалдагч сүүлчийнхийг нь танд өглөө.', '마지막 means “last.” The seller gives it to you.']] },
        { line: '저도 호떡을 먹고 싶어요.', face: 'noya' }, { s: '호떡이 없어요. 지금 여섯 시예요.', wait: true },
        { build: '같이 먹어요', also: ['이거 같이 먹어요', '호떡을 같이 먹어요', '같이 호떡을 먹어요', '같이 이거 먹어요'], tiles: ['이거', '호떡을', '같이', '빨리', '먹어요', '팔아요'], text: ['Ноя хоцорчихжээ.\nХоттокоо хувааж идээрэй.', 'Noya came too late.\nShare your hotteok.'] },
        { s: '뜨거워요!', wait: true },
        { build: '천천히 먹어요', tiles: ['천천히', '빨리', '일찍', '먹어요', '신어요'], text: ['Дотор нь халуун чихэр бий.\nНояд анхааруулаарай.', 'The sugar inside is melted.\nWarn Noya.'] },
        { line: '저는 빨리 안 먹어요.', face: 'noya' },
      ] }],
      ['chat', { msgs: [{ who: 'moru', text: '호떡집이 몇 시에 끝나요?' }], reply: { build: '여섯 시에 끝나요', also: ['호떡집은 여섯 시에 끝나요'], tiles: ['호떡집은', '다섯 시', '여섯 시', '에', '에서', '끝나요', '가요'], text: ['Зар дээр хэдэн цаг гэсэн бэ?\nМоруд бичээрэй.', 'What time did the flyer say?\nTell Moru.'] }, after: [{ who: 'moru', text: '네! 저는 다섯 시에 가요.' }], done: ['Мору хэзээ ч\nхоцордоггүй.', 'Moru is never late.'] }],
      ['finish', { says: ['같이 먹어요', '천천히 먹어요', '여섯 시에 끝나요'] }],
    ],
    more: [
      ['night', { list: ['여섯 시에 끝나요', '천천히 먹어요', '빨리', '마지막'] }],
      ['listen', { pic: 'pan55', id: 'd55-close', talk: [{ w: 'jinhee', t: '지금 몇 시예요?' }, { w: 'beomsu', t: '다섯 시 반이에요.' }, { w: 'jinhee', t: '몇 시에 끝나요?' }, { w: 'beomsu', t: '여섯 시에 끝나요.' }], text: ['Хаахад хэдэн минут\nүлдсэн бэ?', 'How many minutes are left\nbefore it closes?'], opts: ['5', '15', '30', '60'], right: 2 }],
      ['write', { word: '여섯 시에 끝나요', say: 'dictate' }],
      ['voice', { pic: 'pan55', who: 'beomsu', talk: [{ me: true, t: '호떡 두 개 주세요' }, { t: '네! 조금만 기다리세요.' }, { me: true, t: '몇 시에 끝나요?' }, { t: '여섯 시에 끝나요.' }, { me: true, t: '호떡을 먹고 싶어요' }, { t: '뜨거워요! 천천히 드세요.' }] }],
    ],
  },

  /* ── 56: 새 말 없이. 남은 것을 사 와서 여섯 친구와 저녁을 먹는다. 양말 일곱의 까닭이 풀리고, 고등어가 또 없다 ── */
  56: {
    sign: '반찬', street: 8, who: 'jinhee', parts: [1, 3, 2, 2], mins: 8,
    words: [], says: [],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign56', word: '반찬', text: GO_IN('Өнөөдөр шинэ үг байхгүй.', 'No new words today.') }],
      ['memo', { n: 7, text: ['Сүүлчийн мөр үлдлээ.\nНугалсан хэсгийг дараарай.', 'One last line.\nTap the folded part.'], done: [['Өнөө орой хамт хооллоно', 'Dinner together tonight'], ['Найзууд тань өрөөнд тань цуглана.', 'Everyone is coming to your room.']] }],
      ['talk', { pic: 'shop56', who: 'jinhee', turns: [
        { s: '무슨 반찬 드릴까요?', wait: true },
        { build: '김치랑 어묵 주세요', also: ['어묵이랑 김치 주세요', '김치랑 어묵을 주세요', '어묵이랑 김치를 주세요', '김치랑 어묵이랑 주세요', '어묵이랑 김치랑 주세요'], tiles: ['김치', '어묵', '계란', '랑', '이랑', '을', '를', '주세요'], goal: [['kimchidish', 1], ['eomukdish', 1]], text: ['Кимчи, омүг\nхоёрыг авъя.', 'Get kimchi\nand fish cake.'] },
        { s: '김치가 아주 매워요!', wait: true },
        { build: '조금만 주세요', also: ['김치는 조금만 주세요'], tiles: ['김치는', '조금만', '많이', '주세요', '매워요'], text: ['«Жаахан л» гэж хэлээрэй.', 'Ask for just a little.'] },
        { s: '네! 많이 드세요!', wait: true }, { put: [['kimchidish', 5]] }, { tell: [['Жаахан гэсэн ч\nих өгчихлөө', 'So much for\n“a little”'], ['Та зөв хэлсэн. Захын худалдагчид нэмж өгөх дуртай.', 'You said it right. Market sellers love to give extra.']] },
      ] }],
      ['errand', { pic: 'lane56', signs: ['양말', '생선', '채소', '호떡'], text: ['Юу дутсан бэ?\nОчих дэлгүүрээ дараарай.', 'What’s missing?\nTap the sign you need.'], stops: [
        { face: 'yuzu', line: '고등어가 없어요!', at: '생선', pic: 'fish53', who: 'jaeyoung', turns: [
          { build: '고등어 한 마리 주세요', also: ['고등어 주세요', '고등어 두 마리 주세요', '한 마리 주세요', '두 마리 주세요'], tiles: ['고등어', '고양이', '한 마리', '두 마리', '주세요'], goal: [['mackerel', 1]], text: ['Загасаа дахин авъя.', 'Buy the fish again.'] },
          { s: '고양이도 드릴까요?', wait: true },
          { build: '제 친구예요', also: ['아니요, 제 친구예요', '친구예요', '아니요, 친구예요'], tiles: ['아니요,', '제', '저', '친구', '예요', '이에요'], text: ['Ноя одоо ч эндээ байна!\nХэн болохыг нь хэлээрэй.', 'Noya is here again!\nSay who that is.'] },
        ] },
        { face: 'yuzu', line: '양파랑 당근도 없어요.', at: '채소', pic: 'stall51', who: 'beomsu', turns: [
          { build: '양파랑 당근 주세요', also: ['당근이랑 양파 주세요', '양파랑 당근이랑 주세요', '당근이랑 양파랑 주세요'], tiles: ['양파', '당근', '고추', '랑', '이랑', '주세요'], goal: [['onion', 1], ['carrot', 1]], text: ['Сонгино, лууван\nхоёрыг авъя.', 'Get onions and carrots.'] },
          { s: '고추도 드릴까요?', wait: true },
          { build: '아니요, 고추는 안 먹어요', also: ['고추는 안 먹어요', '아니요, 안 먹어요', '안 먹어요', '아니요, 괜찮아요', '괜찮아요', '아니요, 고추는 괜찮아요', '고추는 괜찮아요'], tiles: ['네,', '아니요,', '고추는', '안', '먹어요', '괜찮아요'], text: ['Битог бодоод\nчинжүүнээс татгалзаарай.', 'Remember Bito?\nSay no to the peppers.'] },
        ] },
      ] }],
      ['talk', { pic: 'room56', who: null, turns: [
        { line: '방 안에서 신발을 안 신어요!', face: 'yuzu' },
        { tell: [['Долоон хос оймсны\nучир энэ байжээ!', 'So that’s why:\nseven pairs!'], ['Солонгост гэрт орохдоо гутлаа тайлдаг. 방 안: «өрөөн дотор». 안 신어요: «өмсдөггүй».', 'In Korean homes, shoes come off at the door. 방 안: inside the room. 안 신어요: don’t wear.']] },
        { build: '많이 드세요', also: ['반찬 많이 드세요'], tiles: ['반찬', '많이', '조금', '드세요', '주세요'], text: ['Та гэрийн эзэн. Бүгдэд нь\n«Их идээрэй» гээрэй.', 'You’re the host. Tell everyone\nto have plenty.'] },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '또 뭐 먹고 싶어요?' }], reply: { build: '호떡을 먹고 싶어요', also: ['만두를 먹고 싶어요', '고등어를 먹고 싶어요'], tiles: ['호떡', '만두', '고등어', '을', '를', '먹고 싶어요'], text: ['Орой Монгль бичжээ.\nНэгийг сонгож хариулаарай.', 'Later, Mongle texts you.\nPick one and text back.'] }, after: [{ who: 'mongle', text: '저도 먹고 싶어요!' }, { who: 'noya', text: '저는 생선을 안 좋아해요.' }], done: ['Үлдсэн загас\nалга болчихжээ.', 'The leftover fish\nis gone.'] }],
      ['finish', { says: ['김치랑 어묵 주세요', '조금만 주세요', '아니요, 고추는 안 먹어요'] }],
    ],
    // TOPIK I에서 같은 꼴: 듣기 1~4번(맞는 대답), 읽기 40~42번(글과 다른 것). 문항은 이 거리에서 배운 말로 새로 썼다(기출 문항, 지문, 음원을 쓰지 않았다)
    more: [
      ['night', { list: ['사과랑 배 주세요', '안 매워요', '만두를 먹고 싶어요', '양말을 신어요'] }],
      ['quiz', { items: [
        { id: 'd56-l1', topik: [1, 4], talk: [{ w: 'jinhee', t: '고추가 매워요?' }], text: ['Зөв хариулт нь аль вэ?', 'Which is the right answer?'], opts: ['네, 안 매워요.', '아니요, 고추예요.', '아니요, 안 매워요.', '네, 고추가 없어요.'], right: 2 },
        { id: 'd56-r1', topik: [40, 42], pic: 'flyer55', rows: FLYER, text: ['Зартай таарахгүй нь аль вэ?', 'Which one doesn’t match the flyer?'], opts: ['한 개에 이천 원이에요.', '세 개에 육천 원이에요.', '호떡을 팔아요.', '여섯 시에 끝나요.'], right: 1 },
      ] }],
      ['voice', { pic: 'stall51', who: 'beomsu', talk: [{ me: true, t: '고추가 매워요?' }, { t: '네, 아주 매워요.' }, { me: true, t: '오이랑 감자 주세요' }, { t: '오늘은 감자가 많아요. 많이 드세요!' }, { me: true, t: '너무 많아요' }] }],
    ],
  },
};
