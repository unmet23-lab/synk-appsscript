// SYNK HANGUL 365 — 일곱째 거리, 지하철역 (Day 43~49) (2026-12-19)
//
// 늘 안내받던 내가 이번에는 겁 많은 모루를 데리고 지하철을 탄다. 날마다 자리가 하나씩 바뀐다: 역 앞과 첫 열차, 갈아타는 곳, 시계탑 아래, 쉬는 날의 박물관, 잠든 열차 안, 몽골 거리, 그리고 유실물센터.
// 가는 곳에는 에(Day 43), 무엇을 하는 곳에는 에서(Day 44), 시작에는 부터, 끝에는 까지(Day 46)를 붙인다. 몽골어는 -д, -т 하나가 에와 에서를 함께 맡아 「도서관에 공부해요」처럼 바꿔 쓰기 쉽다.
// 시는 한, 두, 세로 세고 분은 일, 이, 삼으로 센다. 이 거리에서는 정각과 반만 말한다(Day 45). 요일은 두 나라 모두 해, 달, 다섯 별의 차례다(Day 46).
// 안내 방송의 입니다(Day 47)와 안내판의 (으)십시오(Day 47)는 듣고 읽기만 한다. 스스로 짓지 않는다.
// 이어지는 이야기: 2호선은 둥글어 시청에서 강남까지 한쪽은 21 정거장, 다른 쪽은 22 정거장이라 어느 쪽으로 타도 닿는다. 모루는 늘 너무 일찍 오고, Day 48에는 혼자 지하철을 타고 먼저 와 있다. Day 49에는 내가 가방을 두고 내려 이번에는 모루가 앞장선다.
// 역의 차례와 호선과 내리는 문(시청 2호선은 가운데 승강장이라 왼쪽)은 실제와 같다. 박물관과 몽골 식당의 여는 시각과 값은 이야기의 것이고 실제 가게 이름은 쓰지 않는다.
//
// 짧은 하루(앞의 세 거리와 같다): 닫는 몫은 열 걸음 안, 숙제는 문자 답 하나, 밤 정리는 more의 첫 줄이다. 이레째(Day 49)는 새 낱말이 없고, 이 주에 배운 말로 잃어버린 가방을 찾는다(작은 모의시험은 사람 시험 뒤로 미루었다).
// 이 거리에서 새로 지은 걸음: 노선도(map), 시계(clock), 처음과 끝 긋기(span), 정거장마다 내릴지 정하기(ride), 길 묻고 갈림길 가기(way).
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 값은 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다. 이 파일은 자료뿐이라 아무것도 부르지 않는다.
// 설계: docs/디자인/몽글앱_지하철거리_20261219/README.md

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 시각만 말하는 말(「열 시예요」, 「두 시 반이에요」)은 street-days.mjs의 clockMean이 짓는다. 나머지는 문장째 여기에 적는다
export const RAIL_MEAN = {
  // Day 43
  지하철: ['метро', 'subway'], 역: ['метроны буудал', 'station'], 가요: ['явна', 'go'], 타요: ['унаанд сууна', 'take, ride'], '2호선': ['2-р шугам', 'Line 2'], 노선도: ['метроны шугамын зураг', 'subway map'],
  시청: ['Шичон, хотын захиргаа', 'City Hall'], 왕십리: ['Ваншимни', 'Wangsimni'], 신촌: ['Шинчон', 'Sinchon'], 잠실: ['Чамшил', 'Jamsil'],
  '저는 모루예요': ['Намайг Мору гэдэг.', 'I’m Moru.'], '강남에 가요': ['Каннам руу явна.', 'I’m going to Gangnam.'], '저는 강남에 가요': ['Би Каннам руу явна.', 'I’m going to Gangnam.'], '저도 강남에 가요': ['Би ч бас Каннам руу явна.', 'I’m going to Gangnam, too.'], '강남에 저도 가요': ['Каннам руу би ч бас явна.', 'I’m going to Gangnam, too.'], '저도 가요': ['Би ч бас явна.', 'I’m going, too.'],
  '노선도 여기 있어요': ['Метроны шугамын зураг энэ байна.', 'Here’s a subway map.'], '여기는 시청역이에요': ['Энэ бол Шичон буудал.', 'This is City Hall Station.'], '어디에 가요?': ['Хаашаа явах вэ?', 'Where are you going?'], '지하철을 타요': ['Метронд сууна.', 'I take the subway.'],
  '강남은 2호선이에요': ['Каннам 2-р шугамд байдаг.', 'Gangnam is on Line 2.'], '네, 가요': ['Тийм, явна.', 'Yes, it does.'], '네, 가요!': ['Тийм, явна!', 'Yes, it does!'],
  '이거 강남에 가요?': ['Энэ метро Каннам руу явах уу?', 'Does this go to Gangnam?'], '이거 강남 가요?': ['Энэ метро Каннам явах уу?', 'Does this go to Gangnam?'], '강남에 가요?': ['Каннам руу явах уу?', 'Going to Gangnam?'], '강남 가요?': ['Каннам явах уу?', 'Going to Gangnam?'],
  '네, 강남에 가요': ['Тийм, Каннам руу явна.', 'Yes, it goes to Gangnam.'], '아니요, 부산에 가요': ['Үгүй, Пусан руу явна.', 'No, it goes to Busan.'],
  '모루하고 강남에 가요': ['Морутай Каннам руу явна.', 'I’m going to Gangnam with Moru.'], '강남에 모루하고 가요': ['Каннам руу Морутай явна.', 'I’m going to Gangnam with Moru.'],
  '저도 지하철을 타요': ['Би ч бас метронд сууна.', 'I take the subway, too.'], '저도 가요! 가방 안에 있어요': ['Би ч бас явна! Цүнхэн дотор байна.', 'I’m going, too! I’m in the bag.'], '저는 시청에 가요': ['Би Шичон руу явна.', 'I’m going to City Hall.'], '저는 잠실에 가요': ['Би Чамшил руу явна.', 'I’m going to Jamsil.'], '저는 잠실에 가요. 어디에 가요?': ['Би Чамшил руу явна. Та хаашаа явах вэ?', 'I’m going to Jamsil. Where are you going?'],
  // Day 44
  '타는 곳': ['метронд суух тавцан', 'platform'], 교통카드: ['нийтийн тээврийн карт', 'transit card'], 내려요: ['бууна', 'get off'], 갈아타요: ['метро сольж сууна', 'change trains'], 만나요: ['уулзана', 'meet'], '1호선': ['1-р шугам', 'Line 1'], 서울역: ['Сөүл буудал', 'Seoul Station'],
  '제 가방이 아니에요': ['Миний цүнх биш.', 'They’re not my bags.'], '교통카드 있어요?': ['Тээврийн карт байна уу?', 'Do you have a transit card?'],
  '서울역에 가요': ['Сөүл буудал руу явна.', 'I’m going to Seoul Station.'], '모루하고 서울역에 가요': ['Морутай Сөүл буудал руу явна.', 'I’m going to Seoul Station with Moru.'], '서울역에 모루하고 가요': ['Сөүл буудал руу Морутай явна.', 'I’m going to Seoul Station with Moru.'],
  '서울역은 1호선이에요': ['Сөүл буудал 1-р шугамд байдаг.', 'Seoul Station is on Line 1.'], '시청에서 갈아타요': ['Шичон дээр метро сольж сууна.', 'I change at City Hall.'], '여기에서 내려요?': ['Энд буух уу?', 'Do we get off here?'], '네, 내려요': ['Тийм, бууна.', 'Yes, we do.'],
  이대: ['Ихва их сургууль', 'Ewha Womans Univ.'], 아현: ['Ахён', 'Ahyeon'], 충정로: ['Чүнжонно', 'Chungjeongno'],
  '어디에서 만나요?': ['Хаана уулзах вэ?', 'Where shall we meet?'], '시청역에서 만나요': ['Шичон буудал дээр уулзъя.', 'Let’s meet at City Hall Station.'], '네, 시청역에서 만나요': ['За, Шичон буудал дээр уулзъя.', 'Okay, let’s meet at City Hall Station.'], '네, 감사합니다': ['За, баярлалаа.', 'Okay, thank you.'],
  '어디에서 갈아타요?': ['Хаана метро сольж суух вэ?', 'Where do I change trains?'], '이거 서울역에 가요?': ['Энэ метро Сөүл буудал руу явах уу?', 'Does this go to Seoul Station?'], '서울역은 1호선이에요?': ['Сөүл буудал 1-р шугамд байдаг уу?', 'Is Seoul Station on Line 1?'], '네, 1호선이에요': ['Тийм, 1-р шугамд байдаг.', 'Yes, it’s on Line 1.'], '아니요, 시청에서 갈아타요': ['Үгүй, Шичон дээр метро сольж сууна.', 'No, change at City Hall.'],
  // Day 45
  시청역: ['Шичон буудал', 'City Hall Station'], 시: ['цаг', 'o’clock'], 반: ['хагас', 'half past'], 지금: ['одоо', 'now'], 다섯: ['тав', 'five'], 여섯: ['зургаа', 'six'], 일곱: ['долоо', 'seven'], 여덟: ['найм', 'eight'], 아홉: ['ес', 'nine'], 열: ['арав', 'ten'],
  '지금 몇 시예요?': ['Одоо хэдэн цаг болж байна вэ?', 'What time is it now?'], '몇 시예요?': ['Хэдэн цаг болж байна вэ?', 'What time is it?'], '두 시에 만나요': ['2 цагт уулзъя.', 'Let’s meet at 2:00.'], '열 시에 만나요': ['10 цагт уулзъя.', 'Let’s meet at 10:00.'], '몇 시에 만나요?': ['Хэдэн цагт уулзах вэ?', 'What time shall we meet?'],
  '저는 일곱 시에 가요': ['Би 7 цагт очно.', 'I’ll be there at 7:00.'], '다섯 시에 만나요': ['5 цагт уулзъя.', 'Let’s meet at 5:00.'], '여섯 시 반에 만나요': ['6 цаг хагаст уулзъя.', 'Let’s meet at 6:30.'], '시청역에서 만나요?': ['Шичон буудал дээр уулзах уу?', 'Shall we meet at City Hall Station?'],
  // Day 46
  박물관: ['музей', 'museum'], 쉬어요: ['амарна', 'be closed, rest'], 휴관: ['амарна', 'closed'], '월요일 휴관': ['Даваа гарагт амарна', 'Closed Mondays'], 월요일: ['Даваа гараг', 'Monday'], 화요일: ['Мягмар гараг', 'Tuesday'], 수요일: ['Лхагва гараг', 'Wednesday'], 목요일: ['Пүрэв гараг', 'Thursday'], 금요일: ['Баасан гараг', 'Friday'], 토요일: ['Бямба гараг', 'Saturday'], 일요일: ['Ням гараг', 'Sunday'],
  '박물관은 월요일에 쉬어요': ['Музей Даваа гарагт амардаг.', 'The museum is closed on Mondays.'], '월요일에 쉬어요': ['Даваа гарагт амардаг.', 'It’s closed on Mondays.'],
  '화요일부터 일요일까지예요': ['Мягмараас Ням гараг хүртэл ажилладаг.', 'It’s from Tuesday to Sunday.'], '박물관은 화요일부터 일요일까지예요': ['Музей Мягмараас Ням гараг хүртэл ажилладаг.', 'The museum is open from Tuesday to Sunday.'], '서점은 월요일부터 토요일까지예요': ['Номын дэлгүүр Даваагаас Бямба гараг хүртэл ажилладаг.', 'The bookstore is open from Monday to Saturday.'],
  '몇 시부터 몇 시까지예요?': ['Хэдэн цагаас хэдэн цаг хүртэл вэ?', 'What time is it open from and until?'], '열 시부터 여섯 시까지예요': ['10 цагаас 6 цаг хүртэл.', 'It’s from 10:00 to 6:00.'], '월요일에 만나요?': ['Даваа гарагт уулзах уу?', 'Shall we meet on Monday?'], '토요일에 만나요': ['Бямба гарагт уулзъя.', 'Let’s meet on Saturday.'], '아니요, 토요일에 만나요': ['Үгүй, Бямба гарагт уулзъя.', 'No, let’s meet on Saturday.'], '저는 금요일에 가요': ['Би Баасан гарагт очно.', 'I’ll go on Friday.'],
  '월요일에 쉬어요?': ['Даваа гарагт амардаг уу?', 'Is it closed on Mondays?'], '네, 월요일에 쉬어요': ['Тийм, Даваа гарагт амардаг.', 'Yes, it’s closed on Mondays.'],
  // Day 47
  '이번 역': ['энэ буудал', 'this stop'], 이번: ['энэ удаагийн', 'this'], 다음: ['дараагийн', 'next'], 왼쪽: ['зүүн гар тал', 'left'], 오른쪽: ['баруун гар тал', 'right'], 자요: ['унтаж байна', 'sleep'], '나가는 곳': ['гарц', 'exit'],
  '모루가 자요': ['Мору унтаж байна.', 'Moru is sleeping.'], '다음 역이에요?': ['Дараагийн буудал уу?', 'Is it the next stop?'], '아니요, 시청역에서 내려요': ['Үгүй, Шичон буудал дээр бууна.', 'No, we get off at City Hall Station.'], '이번 역이에요': ['Энэ буудал.', 'It’s this stop.'], '어디에서 내려요?': ['Хаана буух вэ?', 'Where do we get off?'], '시청역에서 내려요': ['Шичон буудал дээр бууна.', 'We get off at City Hall Station.'],
  '이번 역은 이대, 이대역입니다': ['Энэ буудал: Ихва их сургууль.', 'This stop is Ewha Womans University.'], '이번 역은 아현, 아현역입니다': ['Энэ буудал: Ахён.', 'This stop is Ahyeon.'], '이번 역은 충정로, 충정로역입니다': ['Энэ буудал: Чүнжонно.', 'This stop is Chungjeongno.'], '이번 역은 시청, 시청역입니다': ['Энэ буудал: Шичон.', 'This stop is City Hall.'], '내리실 문은 왼쪽입니다': ['Буух хаалга зүүн гар талд байна.', 'The doors are on your left.'],
  '여기 어디예요?': ['Энэ хаана вэ?', 'Where are we?'], 시청역이에요: ['Шичон буудал.', 'It’s City Hall Station.'], '여기는 시청이에요': ['Энэ бол Шичон.', 'This is City Hall.'], '시청이에요': ['Шичон.', 'It’s City Hall.'], '나가는 곳이 어디 있어요?': ['Гарц хаана байна вэ?', 'Where’s the exit?'], '오른쪽에 있어요': ['Баруун гар талд байна.', 'It’s on the right.'], '나가는 곳은 오른쪽에 있어요': ['Гарц баруун гар талд байна.', 'The exit is on the right.'], '나가는 곳이 오른쪽에 있어요': ['Гарц баруун гар талд байна.', 'The exit is on the right.'],
  '기대지 마십시오': ['Хаалга түшиж болохгүй.', 'Please don’t lean on the doors.'],
  '박물관은 몇 시부터 몇 시까지예요?': ['Музей хэдээс хэдэн цаг хүртэл ажилладаг вэ?', 'What hours is the museum open?'], '박물관은 열 시부터 여섯 시까지예요': ['Музей 10 цагаас 6 цаг хүртэл ажилладаг.', 'The museum is open from 10:00 to 6:00.'], '지금 다섯 시 반이에요': ['Одоо 5 цаг хагас болж байна.', 'It’s 5:30 now.'],
  '화장실이 어디 있어요?': ['Ариун цэврийн өрөө хаана байна вэ?', 'Where’s the restroom?'], '왼쪽에 있어요': ['Зүүн гар талд байна.', 'It’s on the left.'], '나가는 곳은요?': ['Харин гарц хаана байна вэ?', 'And the exit?'],
  // Day 48
  '몽골 거리': ['Монгол гудамж', 'Mongolian street'], 거리: ['гудамж', 'street'], 고향: ['төрсөн нутаг', 'hometown'], 혼자: ['ганцаараа', 'alone'], 음식: ['хоол', 'food'], 양고기: ['хонины мах', 'lamb'], 호쇼르: ['хуушуур', 'khuushuur, meat pie'], 보즈: ['бууз', 'buuz, dumpling'], 초이왕: ['цуйван', 'tsuivan, noodles'], 수태차: ['сүүтэй цай', 'Mongolian milk tea'],
  동대문역사문화공원: ['Тундэмүний түүх, соёлын парк', 'Dongdaemun History & Culture Park'], 을지로3가: ['Ылжиро-самга', 'Euljiro 3-ga'], 을지로4가: ['Ылжиро-сага', 'Euljiro 4-ga'],
  '이번 역은 을지로삼가, 을지로삼가역입니다': ['Энэ буудал: Ылжиро-самга.', 'This stop is Euljiro 3-ga.'], '이번 역은 을지로사가, 을지로사가역입니다': ['Энэ буудал: Ылжиро-сага.', 'This stop is Euljiro 4-ga.'], '이번 역은 동대문역사문화공원, 동대문역사문화공원역입니다': ['Энэ буудал: Тундэмүний түүх, соёлын парк.', 'This stop is Dongdaemun History & Culture Park.'],
  '저는 혼자 지하철을 타요': ['Би ганцаараа метронд суудаг.', 'I ride the subway alone.'], '몽골 거리에 가요': ['Монгол гудамж руу явна.', 'I’m going to the Mongolian street.'],
  '혼자세요?': ['Ганцаараа юу?', 'Just one?'], '네, 혼자예요': ['Тийм, ганцаараа.', 'Yes, just me.'], '아니요, 친구하고 같이 먹어요': ['Үгүй, найзтайгаа хамт иднэ.', 'No, I’m eating with a friend.'], '호쇼르는 양고기예요': ['Хуушуур хонины махтай.', 'The khuushuur has lamb in it.'],
  '고향 음식이에요': ['Төрсөн нутгийн хоол.', 'It’s food from home.'], '고향 음식이에요! 맛있어요?': ['Төрсөн нутгийн хоол! Амттай юу?', 'It’s food from home! Is it good?'], '네, 아주 맛있어요': ['Тийм, маш амттай.', 'Yes, it’s very good.'], '아주 맛있어요': ['Маш амттай.', 'It’s very good.'], '네, 맛있어요': ['Тийм, амттай байна.', 'Yes, it’s good.'],
  '몽골 거리에서 만나요': ['Монгол гудамжинд уулзъя.', 'Let’s meet on the Mongolian street.'], '일곱 시에 만나요': ['7 цагт уулзъя.', 'Let’s meet at 7:00.'],
  '여기에서 같이 먹어요': ['Энд хамт хооллоё.', 'Let’s eat here together.'], '같이 여기에서 먹어요': ['Энд хамт хооллоё.', 'Let’s eat here together.'],
  '열한 시부터 아홉 시까지예요': ['11 цагаас оройн 9 цаг хүртэл.', 'It’s from 11 a.m. to 9 p.m.'], '저도 지금 가요': ['Би ч бас одоо очлоо.', 'I’m on my way now, too.'],
  // Day 49
  유실물센터: ['гээсэн эд зүйлийн төв', 'Lost and Found'],
  '가방이 어디 있어요?': ['Цүнх тань хаана байна вэ?', 'Where’s your bag?'],
  '지하철 안에 있어요': ['Метрон дотор байна.', 'It’s on the subway.'], '가방은 지하철 안에 있어요': ['Цүнх метрон дотор байна.', 'My bag is on the subway.'], '지하철에 있어요': ['Метронд байна.', 'It’s on the subway.'], '가방은 지하철에 있어요': ['Цүнх метронд байна.', 'My bag is on the subway.'],
  '괜찮아요! 저하고 같이 가요': ['Зүгээр ээ! Надтай хамт явъя.', 'It’s okay! Come with me.'],
  '유실물센터가 어디 있어요?': ['Гээсэн эд зүйлийн төв хаана байдаг вэ?', 'Where’s the Lost and Found?'], '유실물센터 어디 있어요?': ['Гээсэн эд зүйлийн төв хаана байдаг вэ?', 'Where’s the Lost and Found?'],
  '가방을 찾아요': ['Цүнхээ хайж байна.', 'I’m looking for my bag.'],
  '가방 안에 뭐가 있어요?': ['Цүнхэн дотор юу байгаа вэ?', 'What’s inside the bag?'],
  '노선도하고 물이 있어요': ['Метроны шугамын зураг, ус байгаа.', 'A subway map and some water.'], '물하고 노선도가 있어요': ['Ус, метроны шугамын зураг байгаа.', 'Some water and a subway map.'], '노선도하고 물 있어요': ['Метроны шугамын зураг, ус байгаа.', 'A subway map and some water.'], '물하고 노선도 있어요': ['Ус, метроны шугамын зураг байгаа.', 'Some water and a subway map.'],
  '네, 여기 있어요!': ['Тийм ээ, энэ байна!', 'Yes, here it is!'],
  '제 친구예요': ['Миний найз.', 'That’s my friend.'],
  '가방이 유실물센터에 있어요': ['Цүнх тань гээсэн эд зүйлийн төвд байна.', 'Your bag is at the Lost and Found.'],
  '저도 지금 유실물센터에 있어요': ['Би ч бас одоо гээсэн эд зүйлийн төвд байна.', 'I’m at the Lost and Found now, too.'], '저도 유실물센터에 있어요': ['Би ч бас гээсэн эд зүйлийн төвд байна.', 'I’m at the Lost and Found, too.'], '지금 유실물센터에 있어요': ['Одоо гээсэн эд зүйлийн төвд байна.', 'I’m at the Lost and Found now.'], '유실물센터에 있어요': ['Гээсэн эд зүйлийн төвд байна.', 'I’m at the Lost and Found.'],
  '가방 안에 몽글이 있어요!': ['Цүнхэн дотор Монгль байна!', 'Mongle is in the bag!'],
  '아래에 있어요': ['Доор байна.', 'It’s down below.'], '지금 저도 유실물센터에 있어요': ['Одоо би ч бас гээсэн эд зүйлийн төвд байна.', 'I’m at the Lost and Found now, too.'],
};
// 가는 곳과 하는 곳의 이름. 조사 에와 에서, 부터와 까지를 뗀 앞말이 여기 있으면 그 문법으로 센다(street-days.mjs unitsFor)
export const RAIL_PLACE = new Set(['지하철', '역', '시청', '시청역', '강남', '강남역', '잠실', '신촌', '신촌역', '왕십리', '서울역', '부산', '박물관', '타는 곳', '나가는 곳', '왼쪽', '오른쪽', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일', '시', '거리', '여기', '어디', '모루', '양고기', '음식', '노선도', '호쇼르']);
// 받침이 넘어가거나 닮아 가는 말: 부르는 소리가 글자와 달라진다
export const RAIL_SAID = { 갈아타요: '가라타요', 박물관: '방물관', 월요일: '워료일', 목요일: '모교일', 금요일: '그묘일', 일요일: '이료일', 여덟: '여덜', '타는 곳': '타는 곧', '나가는 곳': '나가는 곧', 음식: '음식' };

/* ── 늘 쓰는 차례와 글 ── */
const GO_IN = (mn, en) => [`${mn}\nСамбарыг уншаарай.`, `${en}\nRead the sign.`];
const READ_OUT = (mn, en) => [`${mn}\nЭхлээд чанга уншаарай.`, `${en}\nRead this out loud first.`];
const PAY = (others) => ({ pick: ['여기 있어요', ...others], right: '여기 있어요', goal: [['card', 1]], text: ['Картаа өгөөрэй.', 'Hand over your card.'] });
// 노선도의 길(그림의 %): 시청에서 강남까지 두 반 바퀴, 신촌에서 시청, 시청에서 서울역
const EAST = [[50, 18.2], [75, 18.2], [82, 22.5], [82, 50], [74.5, 54.2]], WEST = [[50, 18.2], [24, 18.2], [17.5, 22.5], [17.5, 50], [25.5, 54.2]];
const TO_CITY = [[17.5, 35.5], [17.5, 22.5], [24, 18.2], [28, 18.2]], TO_SEOUL = [[50, 21.4], [50, 24.4]];

export const RAIL_DAYS = {
  /* ── 43: 에 가요. 강남에 가는 모루를 데리고 처음 지하철을 탄다. 거꾸로 탄 줄 알았는데 둥근 2호선이라 그래도 닿는다 ── */
  43: {
    sign: '지하철', street: 7, who: 'beomsu', parts: [1, 3, 3, 2], mins: 7,
    words: ['지하철', '역', '가요', '타요', '2호선', '노선도', '시청'],
    says: ['강남에 가요', '어디에 가요?', '지하철을 타요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign43', word: '지하철', text: GO_IN('Анх удаа метронд сууна.', 'It’s your first subway ride.') }],
      ['talk', { pic: 'entry43', who: 'beomsu', turns: [
        { line: '저는 모루예요. 강남에 가요.', face: 'moru' },
        { tell: [['가요 нь «явна»', '가요 means “go”'], ['Явах газрын нэрийн ард ч бас 에 залгана. Монгол хэлний «руу, рүү»-тэй адил.', 'You know 에 from “in the room.” It also marks where you’re going.']] },
        { build: '저도 강남에 가요', also: ['강남에 저도 가요', '강남에 가요', '저도 가요'], tiles: ['저도', '강남', '부산', '에', '가요', '있어요'], text: ['Та ч бас Каннам руу явна.\nМоруд хэлээрэй.', 'You’re going to Gangnam, too.\nTell Moru.'] },
        { s: '노선도 여기 있어요.', wait: true }, { put: [['mapfold', 1]] },
        { tell: [['노선도: метроны\nшугамын зураг', '노선도 means\n“subway map”'], ['Буудлын ажилтан танд нэгийг өглөө.', 'The station clerk hands you one.']] },
      ] }],
      ['map', { pic: 'map43', cards: ['시청', '왕십리', '신촌', '잠실', '강남'], text: ['Буудлуудын нэрийг\nдарж уншаарай.', 'Tap each station\nand read its name.'], ask: ['Сонсоод\nбуудлыг нь дараарай.', 'Listen,\nthen tap the station.'],
        rounds: [{ who: 'beomsu', say: '여기는 시청역이에요.', right: 0 }, { who: 'beomsu', say: '강남에 가요?', right: 4 }],
        ride: { text: ['Каннам руу явъя.\nХүссэн талаа дараарай.', 'Off to Gangnam.\nTap either side.'], ways: [{ at: 1, legs: [{ ob: 'train', path: EAST }] }, { at: 2, legs: [{ ob: 'train', path: WEST }] }], end: 4, done: [['Аль ч талаар явсан ч\nКаннамд хүрнэ', 'Either way gets you\nto Gangnam'], ['2-р шугам бол тойрог шугам. Нэг талаараа 21, нөгөө талаараа 22 буудал.', 'Line 2 is a loop: 21 stops one way, 22 the other.']] } }],
      ['say', { pic: 'platform43', text: '지하철을 타요', intro: READ_OUT('Та тавцан дээр ирлээ.', 'You’re on the platform.'), note: ['Суух унааны нэрийн ард\n을, 를 залгана.', 'What you ride takes\n을 or 를.'] }],
      ['talk', { pic: 'platform43', who: 'beomsu', turns: [
        { s: '어디에 가요?' },
        { build: '강남에 가요', also: ['저는 강남에 가요'], tiles: ['저는', '강남', '시청', '에', '가요', '타요'], text: ['Ажилтан асууж байна.\nКаннам руу явна гэж хэлээрэй.', 'A station worker is asking.\nSay you’re going to Gangnam.'] },
        { s: '강남은 2호선이에요.', wait: true },
        { tell: [['2호선 нь\n«2-р шугам»', '2호선 is Line 2'], ['이 호선 гэж уншина. Давхар, өрөөний дугаарт хэрэглэдэг 이. 2-р шугам зураг дээр ногоон өнгөтэй.', 'You read it 이 호선, with the 이 from floors and room numbers. Line 2 is green on the map.']] },
        { build: '이거 강남에 가요?', also: ['강남에 가요?', '이거 강남 가요?', '강남 가요?'], tiles: ['이거', '강남', '에', '하고', '가요?', '사요?'], text: ['Метро ирлээ! Каннам руу\nявах эсэхийг асуугаарай.', 'A train is here!\nAsk if it goes to Gangnam.'] },
        { s: '네, 가요!', wait: true },
      ] }],
      ['talk', { pic: 'train43', turns: [
        { line: '이거 강남에 가요?', face: 'moru' },
        { pick: ['네, 강남에 가요', '아니요, 부산에 가요'], right: '네, 강남에 가요', text: ['Мору буруу суучихлаа гэж\nайж байна. Тайвшруулаарай.', 'Moru thinks you took the wrong\ntrain. Calm Moru down.'] },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '어디에 가요?' }], reply: { build: '강남에 가요', also: ['모루하고 강남에 가요', '강남에 모루하고 가요'], tiles: ['모루', '하고', '강남', '부산', '에', '가요', '있어요'], text: ['Монгль хаашаа явахыг асуув.\nКаннам руу явна гэж бичээрэй.', 'Mongle asks where you’re going.\nSay you’re going to Gangnam.'] }, after: [{ who: 'mongle', text: '저도 가요! 가방 안에 있어요.' }], done: ['Монгль цүнхэнд тань\nсуучихсан явж байжээ.', 'Mongle was in your bag\nthe whole time.'] }],
      ['finish', { says: ['강남에 가요', '어디에 가요?', '지하철을 타요'] }],
    ],
    more: [
      ['night', { list: ['강남에 가요', '어디에 가요?', '노선도', '타요'] }],
      ['listen', { pic: 'platform43', id: 'd43-where', talk: [{ w: 'beomsu', t: '어디에 가요?' }, { w: 'jinhee', t: '저는 잠실에 가요. 어디에 가요?' }, { w: 'beomsu', t: '저는 시청에 가요. 지하철을 타요.' }, { w: 'jinhee', t: '저도 지하철을 타요.' }], text: ['Эмэгтэй хаашаа явах вэ?', 'Where is the woman going?'], opts: [{ ko: '시청' }, { ko: '잠실' }, { ko: '강남' }, { ko: '신촌' }], right: 1 }],
      ['write', { word: '지하철을 타요', say: 'dictate' }],
      ['voice', { pic: 'platform43', who: 'beomsu', talk: [{ t: '어디에 가요?' }, { me: true, t: '강남에 가요.' }, { t: '강남은 2호선이에요.' }, { me: true, t: '이거 강남에 가요?' }, { t: '네, 가요!' }, { me: true, t: '감사합니다.' }] }],
    ],
  },

  /* ── 44: 에서. 남의 가방을 떠안은 모루와 서울역까지 돌려주러 간다. 시청에서 한 번 갈아탄다 ── */
  44: {
    sign: '타는 곳', street: 7, who: 'jinhee', parts: [1, 3, 2, 2], mins: 7,
    words: ['타는 곳', '교통카드', '내려요', '갈아타요', '만나요', '1호선', '서울역'],
    says: ['서울역에 가요', '시청에서 갈아타요', '시청역에서 만나요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign44', word: '타는 곳', text: GO_IN('Шинчон буудлаас хөдөлнө.', 'You’re at Sinchon Station today.') }],
      ['talk', { pic: 'gate44a', who: 'jinhee', turns: [
        { line: '제 가방이 아니에요.', face: 'moru' },
        { tell: [['Мору «үгүй» гэж\nхэлж чаддаггүй', 'Moru can’t say no'], ['Хүмүүс Моруд цүнхээ түр бариулаад 서울역 (Сөүл буудал) руу явчихжээ.', 'People asked Moru to hold their bags, then left for 서울역, Seoul Station.']] },
        { s: '교통카드 있어요?' }, { pick: ['네, 여기 있어요', '아니요, 없어요'], right: '네, 여기 있어요', goal: [['transit', 1]], text: ['교통카드: нийтийн тээврийн\nкарт. Танд байгаа.', '교통카드 is a transit card.\nYou have one.'] },
        { put: [['transit', 1]], on: '카드' },
        { pic: 'gate44b' },
        { tell: [['Мору хаалганд\nгацчихлаа!', 'Moru is stuck\nin the gate!'], ['Хэтэрхий олон цүнх барьжээ.', 'That’s a few bags too many.']] },
        { s: '어디에 가요?' },
        { build: '서울역에 가요', also: ['모루하고 서울역에 가요', '서울역에 모루하고 가요'], tiles: ['모루', '하고', '서울역', '강남', '에', '가요', '타요'], text: ['Цүнхнүүдийг буцааж өгнө.\nСөүл буудал руу явна гэж хэлээрэй.', 'You’re returning the bags.\nSay you’re going to Seoul Station.'] },
        { s: '서울역은 1호선이에요. 시청에서 갈아타요.', wait: true },
        { tell: [['갈아타요: метро\nсольж сууна', '갈아타요 means\n“change trains”'], ['에서-г юм хийх газрын нэрийн ард залгана. 시청에서: Шичон дээр.', '에서 marks the place where you do something.']] },
      ] }],
      ['map', { pic: 'map44', read: false, cards: ['시청', '왕십리', '신촌', '잠실', '강남', '서울역'], ask: ['Ажилтан зам зааж байна.\nСонсоод буудлыг нь дараарай.', 'The clerk shows you the way.\nListen, then tap the station.'],
        rounds: [{ who: 'jinhee', say: '시청에서 갈아타요.', right: 0 }, { who: 'jinhee', say: '서울역은 1호선이에요.', right: 5 }],
        ride: { text: ['Явах замаа харъя.\n신촌 дээр дараарай.', 'Let’s check the route.\nTap 신촌.'], ways: [{ at: 2, legs: [{ ob: 'train', path: TO_CITY, to: 0 }, { ob: 'train1', path: TO_SEOUL }] }], end: 5 } }],
      ['say', { pic: 'train44', text: '시청에서 갈아타요', intro: READ_OUT('Мору суудалтай боллоо.', 'Moru got a seat, bags and all.'), note: ['에: очих, байх газар.\n에서: юм хийх газар.', '에: where you go or are.\n에서: where you do something.'] }],
      ['ride', { pic: 'train44', face: 'moru', first: [['내려요 нь «бууна»', '내려요 means “get off”'], ['Шичон дээр буух ёстой. Цонхоор буудлын нэрийг хараарай.', 'You get off at City Hall. Watch the signs outside the window.']], text: ['«여기에서 내려요?»\nЭнд буух уу?', '“여기에서 내려요?”\nDo we get off here?'],
        stay: '아니요', off: '네, 내려요', stops: [{ show: '아현' }, { show: '충정로' }, { show: '시청', off: true }],
        done: [['Цүнхнүүд эзнээ оллоо', 'The bags are back\nwith their owners'], ['Сөүл буудал дээр Мору бүгдийг нь буцааж өгөв.', 'Moru handed back every one at Seoul Station.']] }],
      ['chat', { msgs: [{ who: 'solio', text: '저도 지하철을 타요.' }, { who: 'solio', text: '어디에서 만나요?' }], reply: { build: '시청역에서 만나요', tiles: ['시청역', '신촌역', '에서', '에', '만나요', '내려요'], text: ['Солио хаана уулзахыг асуув.\nШичон буудал гэж бичээрэй.', 'Solio asks where to meet.\nMeet at City Hall Station.'] }, after: [{ who: 'moru', text: '저도 가요. 가방은 없어요!' }], done: ['Мору ийм хөнгөн\nяваагүй удсан байна.', 'Moru hasn’t traveled\nthis light in a while.'] }],
      ['finish', { says: ['서울역에 가요', '시청에서 갈아타요', '시청역에서 만나요'] }],
    ],
    more: [
      ['night', { list: ['시청에서 갈아타요', '시청역에서 만나요', '교통카드', '내려요'] }],
      ['listen', { pic: 'platform43', id: 'd44-change', talk: [{ w: 'jaeyoung', t: '이거 서울역에 가요?' }, { w: 'jinhee', t: '아니요, 시청에서 갈아타요.' }, { w: 'jaeyoung', t: '서울역은 1호선이에요?' }, { w: 'jinhee', t: '네, 1호선이에요.' }], text: ['Эрэгтэй яах ёстой вэ?', 'What should the man do?'], opts: [['Шичон дээр 1-р шугамд сольж суух', 'Change to Line 1 at City Hall'], ['Сөүл буудал дээр 2-р шугамд сольж суух', 'Change to Line 2 at Seoul Station'], ['Энэ метрогоороо цааш явах', 'Stay on this train'], ['Автобусанд суух', 'Take the bus']], right: 0 }],
      ['write', { word: '교통카드', say: 'dictate' }],
      ['voice', { pic: 'gate44b', who: 'jinhee', talk: [{ t: '어디에 가요?' }, { me: true, t: '서울역에 가요.' }, { t: '서울역은 1호선이에요.' }, { me: true, t: '어디에서 갈아타요?' }, { t: '시청에서 갈아타요.' }, { me: true, t: '네, 감사합니다.' }] }],
    ],
  },

  /* ── 45: 몇 시. 두 시에 만나기로 했는데 모루는 네 시간 전부터 와 있고 노야는 삼십 분 늦는다 ── */
  45: {
    sign: '시청역', street: 7, who: 'beomsu', parts: [1, 3, 2, 2], mins: 5,
    words: ['시', '반', '지금', '다섯', '여섯', '일곱', '여덟', '아홉', '열'],
    says: ['지금 몇 시예요?', '두 시에 만나요', '두 시 반이에요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign45', word: '시청역', text: GO_IN('2 цагт уулзахаар болсон.', 'You’re meeting friends at 2:00.') }],
      ['say', { pic: 'sign45', text: '두 시에 만나요', intro: READ_OUT('Уулзах цагаа хэлье.', 'Set the time to meet.'), note: ['시 нь «цаг». 두 시에: 2 цагт.\nЦагийн ард ч бас 에 залгана.', '시 is “o’clock.” 두 시에: at 2:00.\nTimes take 에, too.'] }],
      ['clock', { pic: 'clock45a', hours: [5, 12], text: ['1–4 цаг: 한, 두, 세, 네.\nҮлдсэн 8-ыг дарж уншаарай.', 'Hours 1 to 4: 한, 두, 세, 네.\nTap and read the other eight.'] }],
      ['talk', { pic: 'desk45', who: 'beomsu', turns: [
        { hear: '열 시예요.', opts: ['2:00', '9:00', '10:00', '11:00'], right: 2, text: ['Мору цаг асууж байна.\nСонсоод сонгоорой.', 'Moru asks the time.\nListen and choose.'] },
        { tell: [['10 цаг болж байна', 'It’s 10:00']] },
        { pic: 'clock45a', hands: [10, 0], low: true },
        { clock: [2, 0] },
        { pic: 'clock45c', hands: [2, 0], low: true },
        { s: '두 시예요.', wait: true },
        { tell: [['Мору бүтэн 4 цагаар\nэрт ирчихжээ', 'Moru came\nfour hours early'], ['Хүлээж байхад нь цүнх нь улам олширчээ.', 'The pile of bags grew while Moru waited.']] },
      ] }],
      ['talk', { pic: 'plaza45', turns: [
        { clock: [2, 30] },
        { line: '지금 몇 시예요?', face: 'noya' },
        { tell: [['Ноя хагас цаг\nхоцорчээ', 'Noya turns up\nhalf an hour late'], ['반 нь «хагас». 두 시 반: 2 цаг хагас.', '반 means “half.” 두 시 반 is half past two.']] },
        { build: '두 시 반이에요', tiles: ['한', '두', '시', '반', '이에요', '예요', '개'], text: ['Цаг харчихаад\nНояд хэлээрэй.', 'Look at the clock\nand tell Noya.'] },
      ] }],
      ['chat', { msgs: [{ who: 'solio', text: '저도 가요! 몇 시에 만나요?' }], reply: { build: '열 시에 만나요', tiles: ['열', '다섯', '시', '개', '에', '에서', '만나요'], text: ['Маргааш музей үзнэ.\n10 цагт уулзъя гэж бичээрэй.', 'You’re off to a museum tomorrow.\nSay you’ll meet at 10:00.'] }, after: [{ who: 'moru', text: '저는 일곱 시에 가요!' }], done: ['Мору бас л\nэрт ирэх нь.', 'Moru is going to be\nearly again.'] }],
      ['finish', { says: ['지금 몇 시예요?', '두 시에 만나요', '두 시 반이에요'] }],
    ],
    more: [
      ['night', { list: ['지금 몇 시예요?', '두 시에 만나요', '두 시 반이에요', '일곱'] }],
      ['listen', { pic: 'entry43', id: 'd45-when', talk: [{ w: 'jaeyoung', t: '몇 시에 만나요?' }, { w: 'jinhee', t: '여섯 시 반에 만나요.' }, { w: 'jaeyoung', t: '시청역에서 만나요?' }, { w: 'jinhee', t: '네, 시청역에서 만나요.' }], text: ['Тэд хэдэн цагт уулзах вэ?', 'What time are they meeting?'], opts: ['5:30', '6:00', '6:30', '7:30'], right: 2 }],
      ['write', { word: '두 시에 만나요', say: 'dictate' }],
      ['voice', { pic: 'clock45c', who: 'jinhee', talk: [{ me: true, t: '지금 몇 시예요?' }, { t: '두 시예요.' }, { me: true, t: '몇 시에 만나요?' }, { t: '다섯 시에 만나요.' }, { me: true, t: '네, 시청역에서 만나요.' }] }],
    ],
  },

  /* ── 46: 부터와 까지, 요일. 박물관은 월요일에 쉰다. 힘센 모루가 문손잡이를 뽑아 버린다 ── */
  46: {
    sign: '박물관', street: 7, who: 'jaeyoung', parts: [1, 3, 3, 2], mins: 7,
    words: ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일', '박물관', '쉬어요'],
    says: ['월요일에 쉬어요', '화요일부터 일요일까지예요', '몇 시부터 몇 시까지예요?'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign46', word: '박물관', text: GO_IN('Морутай музей үзнэ.', 'You’re at a museum with Moru.') }],
      ['talk', { pic: 'door46a', who: 'jaeyoung', turns: [
        { open: 'door46b', zone: '문', plain: true, text: ['Хаалга онгойхгүй байна.\nХаалгыг дарж Моруд туслаарай.', 'The door won’t open.\nTap it to help Moru.'] },
        { tell: [['Бариул нь\nсугарчихлаа!', 'The handle\ncame right off!'], ['Мору өөрөө ч хүчээ мэддэггүй.', 'Some friends don’t know their own strength.']] },
        { s: '괜찮아요. 박물관은 월요일에 쉬어요.', wait: true },
        { tell: [['월요일에 쉬어요:\nДаваа гарагт амардаг', '월요일에 쉬어요:\nclosed on Mondays'], ['Гарагийн ард ч бас 에 залгана.', 'Days of the week take 에, too.']] },
      ] }],
      ['menu', { pic: 'hours46', rows: [['월요일', '휴관', { say: '월요일 휴관' }], ['화요일', '10:00–18:00'], ['수요일', '10:00–18:00'], ['목요일', '10:00–18:00'], ['금요일', '10:00–18:00'], ['토요일', '10:00–18:00'], ['일요일', '10:00–18:00']], text: ['Гараг бүрийг\nдарж уншаарай.', 'Tap each day\nand read it.'],
        finds: [{ q: ['Музей аль өдөр\nамардаг вэ?', 'Which day is\nthe museum closed?'], right: '월요일' }] }],
      ['say', { pic: 'door46b', who: 'jaeyoung', text: '화요일부터 일요일까지예요', intro: READ_OUT('Музей хэзээ ажилладаг вэ?', 'When is the museum open?'), note: ['부터 нь «-аас», 까지 нь «хүртэл».\nСүүлийн өдөр нь ч орно.', '부터 is “from,” 까지 is “until.”\nThe last day counts, too.'] }],
      ['span', { pic: 'hours46', who: 'jaeyoung', rows: [['월요일'], ['화요일'], ['수요일'], ['목요일'], ['금요일'], ['토요일'], ['일요일']], text: ['Сонсоод, ажилладаг өдрүүдийг\nэхнээс нь дуустал чирээрэй.', 'Listen, then drag from the first\nopen day to the last.'],
        rounds: [{ say: '박물관은 화요일부터 일요일까지예요.', from: 1, to: 6 }, { say: '서점은 월요일부터 토요일까지예요.', from: 0, to: 5 }] }],
      ['talk', { pic: 'door46b', who: 'jaeyoung', turns: [
        { build: '몇 시부터 몇 시까지예요?', tiles: ['몇 시', '부터', '몇 시', '까지', '예요?', '에'], text: ['Ажиллах цагийг нь\nасуугаарай.', 'Ask what hours it’s open.'] },
        { hear: '열 시부터 여섯 시까지예요.', opts: ['10:00–17:00', '9:00–18:00', '10:00–18:00', '18:00–22:00'], right: 2, text: ['Музей хэдээс хэд хүртэл\nажилладаг вэ?', 'When is the museum open?'] },
        { line: '박물관은 월요일에 쉬어요.', face: 'solio' },
        { tell: [['Одоо л хэлэх юм аа', 'A little late, Solio'], ['Солио бүхнийг мэддэг. Харин үргэлж хожуу хэлдэг.', 'Solio knows everything, and always tells you after.']] },
      ] }],
      ['chat', { msgs: [{ who: 'noya', text: '박물관이 좋아요! 월요일에 만나요?' }], reply: { build: '아니요, 토요일에 만나요', also: ['토요일에 만나요'], tiles: ['아니요,', '네,', '월요일', '토요일', '에', '에서', '만나요'], text: ['Тэр өдөр музей амарна.\nБямба гарагт уулзъя гэж бичээрэй.', 'It’s closed that day.\nSay you’ll meet on Saturday.'] }, after: [{ who: 'noya', text: '네! 저도 토요일에 가요.' }, { who: 'moru', text: '저는 금요일에 가요!' }], done: ['Мору бүр нэг өдрийн\nөмнө очно.', 'Moru will be there\na whole day early.'] }],
      ['finish', { says: ['월요일에 쉬어요', '화요일부터 일요일까지예요', '몇 시부터 몇 시까지예요?'] }],
    ],
    more: [
      ['night', { list: ['월요일에 쉬어요', '화요일부터 일요일까지예요', '몇 시부터 몇 시까지예요?', '토요일'] }],
      ['listen', { pic: 'door46b', id: 'd46-open', talk: [{ w: 'hana', t: '월요일에 쉬어요?' }, { w: 'jaeyoung', t: '네, 월요일에 쉬어요. 화요일부터 일요일까지예요.' }, { w: 'hana', t: '몇 시부터 몇 시까지예요?' }, { w: 'jaeyoung', t: '열 시부터 여섯 시까지예요.' }], text: ['Музейд хэзээ очвол болох вэ?', 'When can you visit the museum?'], opts: [['Даваа гарагийн 15:00', 'Monday, 3 p.m.'], ['Мягмар гарагийн 9:00', 'Tuesday, 9 a.m.'], ['Бямба гарагийн 11:00', 'Saturday, 11 a.m.'], ['Ням гарагийн 20:00', 'Sunday, 8 p.m.']], right: 2 }],
      ['write', { word: '월요일에 쉬어요', say: 'dictate' }],
      ['voice', { pic: 'door46b', who: 'jaeyoung', talk: [{ me: true, t: '몇 시부터 몇 시까지예요?' }, { t: '열 시부터 여섯 시까지예요.' }, { me: true, t: '월요일에 쉬어요?' }, { t: '네, 월요일에 쉬어요. 화요일부터 일요일까지예요.' }, { me: true, t: '네, 감사합니다.' }] }],
    ],
  },

  /* ── 47: 방송을 듣고 내린다. 잠든 모루의 어깨 곁에서 눈을 감고 내릴 역을 가린다. 입니다와 십시오는 듣고 읽기만 한다 ── */
  47: {
    sign: '이번 역', street: 7, who: 'jinhee', parts: [1, 3, 3, 2], mins: 7,
    words: ['이번', '다음', '왼쪽', '오른쪽', '자요', '나가는 곳'],
    says: ['시청역에서 내려요', '모루가 자요', '오른쪽에 있어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign47', word: '이번 역', text: GO_IN('Метрогоор харьж байна.', 'You’re taking the subway home.') }],
      ['talk', { pic: 'train47', turns: [
        { line: '모루가 자요. 다음 역이에요?', face: 'solio' },
        { build: '아니요, 시청역에서 내려요', also: ['시청역에서 내려요'], tiles: ['아니요,', '네,', '시청역', '신촌역', '에서', '하고', '내려요', '자요'], text: ['Дараагийн буудал биш.\nШичон дээр бууна гэж хэлээрэй.', 'It’s not the next stop.\nSay you get off at City Hall.'] },
      ] }],
      ['say', { pic: 'train47', who: 'jinhee', text: '이번 역은 이대, 이대역입니다.', intro: READ_OUT('Буудал зарлаж эхэллээ.', 'Here comes the announcement.'), note: ['이번: энэ, энэ удаагийн. 다음: дараагийн.\nБуудал зарлахдаа 이에요-г 입니다 гэнэ.', '이번 is “this,” 다음 is “next.”\nAnnouncements use 입니다 for 이에요.'] }],
      ['ride', { pic: 'train47', who: 'jinhee', eyes: true, text: ['Нүдээ аниад сонсоорой.\nШичон дээр бууна.', 'Close your eyes and listen.\nYou get off at City Hall.'], stay: '자요', off: '내려요',
        stops: [{ show: '아현', say: '이번 역은 아현, 아현역입니다.' }, { show: '충정로', say: '이번 역은 충정로, 충정로역입니다.' }, { show: '시청', say: '이번 역은 시청, 시청역입니다.', off: true }],
        door: { say: '내리실 문은 왼쪽입니다.', right: '왼쪽', text: ['Буух хаалгаа\nдараарай.', 'Tap the door\nthat opens.'], note: ['내리실 문: буух хаалга.\n왼쪽: зүүн, 오른쪽: баруун.', '내리실 문: your exit door.\n왼쪽: left, 오른쪽: right.'] } }],
      ['talk', { pic: 'platform47', turns: [
        { line: '여기 어디예요?', face: 'moru' },
        { build: '시청역이에요', also: ['여기는 시청역이에요', '시청이에요', '여기는 시청이에요'], tiles: ['여기는', '시청', '시청역', '이에요', '예요', '에'], text: ['Мору сэрлээ.\nХаана байгаагаа хэлж өгөөрэй.', 'Moru is awake.\nSay where you are.'] },
        { line: '나가는 곳이 어디 있어요?', face: 'moru' },
        { build: '오른쪽에 있어요', also: ['나가는 곳은 오른쪽에 있어요'], tiles: ['나가는 곳은', '왼쪽', '오른쪽', '에', '에서', '있어요'], text: ['Гарц баруун гар талд.\nМоруд хэлээрэй.', 'The exit is on the right.\nTell Moru.'] },
      ] }],
      ['menu', { pic: 'plates47', rows: [['나가는 곳', '', { mid: true }], ['타는 곳', '', { mid: true }], ['기대지 마십시오', '', { mid: true }]], text: ['Буудлын самбаруудыг\nдарж уншаарай.', 'Tap the signs in the station\nand read them.'],
        finds: [{ q: ['Гадаа гарах гэж байна.\nАль самбарыг дагах вэ?', 'You want to go outside.\nWhich sign do you follow?'], right: '나가는 곳' }, { q: ['Мору хаалга түшжээ.\nАль самбарыг унших вэ?', 'Moru is leaning on the door.\nWhich sign should Moru read?'], right: '기대지 마십시오' }] }],
      ['chat', { msgs: [{ who: 'noya', text: '박물관은 몇 시부터 몇 시까지예요?' }], reply: { build: '열 시부터 여섯 시까지예요', also: ['박물관은 열 시부터 여섯 시까지예요'], tiles: ['박물관은', '열 시', '여섯 시', '부터', '까지', '예요', '에'], text: ['Музей 10:00–18:00 цагт ажилладаг.\nНояд хэлээрэй.', 'Open 10 a.m. to 6 p.m.\nTell Noya.'] }, after: [{ who: 'noya', text: '지금 다섯 시 반이에요!' }], done: ['Ноя музей рүү\nодоо л гарч байна.', 'Noya is only now\nleaving for the museum.'] }],
      ['finish', { says: ['시청역에서 내려요', '모루가 자요', '오른쪽에 있어요'] }],
    ],
    more: [
      ['night', { list: ['시청역에서 내려요', '모루가 자요', '오른쪽에 있어요', '나가는 곳'] }],
      ['listen', { pic: 'platform47', id: 'd47-way', talk: [{ w: 'hana', t: '나가는 곳이 어디 있어요?' }, { w: 'beomsu', t: '오른쪽에 있어요.' }, { w: 'hana', t: '화장실이 어디 있어요?' }, { w: 'beomsu', t: '왼쪽에 있어요.' }], text: ['Ариун цэврийн өрөө хаана байна вэ?', 'Where is the restroom?'], opts: [['Зүүн гар талд', 'On the left'], ['Баруун гар талд', 'On the right'], ['Доод давхарт', 'Downstairs'], ['Энд байхгүй', 'There isn’t one']], right: 0 }],
      ['write', { word: '오른쪽에 있어요', say: 'dictate' }],
      ['voice', { pic: 'train47', who: 'beomsu', talk: [{ t: '어디에서 내려요?' }, { me: true, t: '시청역에서 내려요.' }, { t: '이번 역이에요.' }, { me: true, t: '나가는 곳이 어디 있어요?' }, { t: '오른쪽에 있어요.' }, { me: true, t: '네, 감사합니다.' }] }],
    ],
  },

  /* ── 48: 혼자 지하철을 탄다. 겁 많던 모루가 먼저 혼자 와서 몽골 거리 앞에 서 있다 ── */
  48: {
    sign: '몽골 거리', street: 7, who: 'jaeyoung', parts: [1, 3, 3, 2], mins: 7,
    words: ['거리', '고향', '혼자', '음식', '양고기', '호쇼르', '보즈', '초이왕', '수태차'],
    says: ['저는 혼자 지하철을 타요', '친구하고 같이 먹어요', '여기에서 같이 먹어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign48', word: '몽골 거리', text: GO_IN('Мору зураг явуулжээ.', 'Moru sent you a photo.') }],
      ['ride', { pic: 'sign47', who: 'jinhee', text: ['Ганцаараа явж байна.\nСонсож байгаад буугаарай.', 'You’re riding alone today.\nListen for your stop.'], stay: '기다려요', off: '내려요',
        first: [['Энэ буудал дээр\nбууна.', 'This is where\nyou get off.'], ['Метроны хамгийн урт нэртэй буудлуудын нэг. 역사: түүх, 문화: соёл, 공원: парк.', 'One of the longest names on the map. 역사: history, 문화: culture, 공원: park.'], '동대문역사문화공원'],
        stops: [{ show: '을지로3가', say: '이번 역은 을지로삼가, 을지로삼가역입니다.' }, { show: '을지로4가', say: '이번 역은 을지로사가, 을지로사가역입니다.' }, { show: '동대문역사문화공원', say: '이번 역은 동대문역사문화공원, 동대문역사문화공원역입니다.', off: true }],
        done: [['Ганцаараа\nирж чадлаа!', 'You made it here\non your own!'], ['Монгол гудамжны албан ёсны нэр нь 중앙아시아 거리 (Төв Азийн гудамж).', 'The Mongolian street’s official name is 중앙아시아 거리, “Central Asia Street.”']] }],
      ['talk', { pic: 'street48', turns: [
        { line: '저는 혼자 지하철을 타요!', face: 'moru' },
        { tell: [['Мору ганцаараа\nирчихэж!', 'Moru came all alone!'], ['혼자 нь «ганцаараа». Аль ч талаар явсан хүрдгийг Мору одоо мэддэг болжээ.', '혼자 means “alone.” Moru knows now that either way gets you there.']] },
        { build: '여기에서 같이 먹어요', also: ['같이 여기에서 먹어요'], tiles: ['여기', '에서', '에', '같이', '먹어요', '자요'], text: ['Өлсөж байна. Энд хамт\nхооллоё гэж хэлээрэй.', 'You’re hungry.\nSay, “Let’s eat here together.”'] },
      ] }],
      ['menu', { pic: 'menu48', rows: [['호쇼르', '3,500'], ['보즈', '2,500'], ['초이왕', '12,000'], ['수태차', '3,000']], text: ['Танил хоолнууд байна.\nБүгдийг нь дарж уншаарай.', 'Food from Mongolia!\nRead and tap them all.'],
        finds: [{ q: ['Хуушуур идмээр байна.\nЦэснээс олж дараарай.', 'You’d like khuushuur, fried\nmeat pies. Tap it on the menu.'], right: '호쇼르' }] }],
      ['talk', { pic: 'counter48', who: 'jaeyoung', turns: [
        { s: '어서 오세요. 혼자세요?' }, { pick: ['네, 혼자예요', '아니요, 친구하고 같이 먹어요'], right: '아니요, 친구하고 같이 먹어요', text: ['Мору ард тань нуугдчихжээ.\nХариулаарай.', 'Moru is hiding behind you.\nWhat do you say?'] },
        { s: '호쇼르는 양고기예요.', wait: true }, { tell: [['양고기 нь\n«хонины мах»', '양고기 means “lamb”'], ['고기: мах. Урд нь «хонь» гэсэн утгатай 양-ыг залгасан.', '고기 is “meat,” and 양 is “sheep.”']] },
        { order: '호쇼르 두 개하고 수태차 두 잔 주세요', goal: [['khuushuur1', 2], ['suutei', 2]], tiles: ['호쇼르', '보즈', '두 개', '두 잔', '하고', '수태차', '주세요'], text: ['Хуушуур 2, сүүтэй цай 2-ыг\nзахиалаарай.', 'Order two khuushuur\nand two milk teas.'], stay: true },
        { s: '모두 만 삼천 원이에요.' }, { price: 13000, opts: [3000, 10300, 13000, 30000] },
      ] }],
      ['talk', { pic: 'table48', turns: [
        { line: '고향 음식이에요! 맛있어요?', face: 'mongle' },
        { build: '네, 아주 맛있어요', also: ['네, 맛있어요', '아주 맛있어요', '맛있어요'], tiles: ['네,', '아주', '맛있어요', '작아요', '혼자'], text: ['Нутгийн тань амт мөн үү?\nМонгль хариуг тань хүлээж байна.', 'It’s really good.\nTell Mongle.'] },
      ] }],
      ['chat', { msgs: [{ who: 'noya', text: '몇 시부터 몇 시까지예요?' }], reply: [
        { build: '열한 시부터 아홉 시까지예요', tiles: ['열한 시', '아홉 시', '부터', '까지', '예요', '에'], text: ['Хоолны газар 11:00–21:00\nцагт ажилладаг.', 'The restaurant is open\n11 a.m. to 9 p.m.'] },
      ], after: [{ who: 'noya', text: '저도 지금 가요!' }], done: ['Ноя энэ удаа\nхоцрохгүй нь.', 'This time, Noya\nwon’t be late.'] }],
      ['finish', { says: ['저는 혼자 지하철을 타요', '친구하고 같이 먹어요', '여기에서 같이 먹어요'] }],
    ],
    more: [
      ['night', { list: ['저는 혼자 지하철을 타요', '친구하고 같이 먹어요', '여기에서 같이 먹어요', '고향'] }],
      ['listen', { pic: 'street48', id: 'd48-plan', talk: [{ w: 'jinhee', t: '어디에서 만나요?' }, { w: 'jaeyoung', t: '몽골 거리에서 만나요.' }, { w: 'jinhee', t: '몇 시에 만나요?' }, { w: 'jaeyoung', t: '일곱 시에 만나요.' }], text: ['Тэд хаана, хэдэн цагт уулзах вэ?', 'Where and when are they meeting?'], opts: [['Монгол гудамж, 6:00', 'Mongolian street, 6:00'], ['Монгол гудамж, 7:00', 'Mongolian street, 7:00'], ['Метроны буудал, 6:00', 'Subway station, 6:00'], ['Метроны буудал, 7:00', 'Subway station, 7:00']], right: 1 }],
      ['write', { word: '고향 음식이에요', say: 'dictate' }],
      ['voice', { pic: 'counter48', who: 'jaeyoung', talk: [{ t: '어서 오세요. 혼자세요?' }, { me: true, t: '아니요, 친구하고 같이 먹어요.' }, { t: '네. 뭐 드릴까요?' }, { me: true, t: '호쇼르 두 개하고 수태차 두 잔 주세요.' }, { t: '모두 만 삼천 원이에요.' }, { me: true, t: '여기 있어요.' }] }],
    ],
  },

  /* ── 49: 새 말 없이. 가방을 두고 내렸다. 이번에는 모루가 길을 안내하고, 가방 안에서 몽글이 잔다 ── */
  49: {
    sign: '유실물센터', street: 7, who: 'jinhee', parts: [1, 3, 2, 2], mins: 8,
    words: [], says: [],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign49', word: '유실물센터', text: ['Цүнхээ метронд орхижээ.\nЭнэ самбарыг уншаарай.', 'You left your bag on the train.\nThis is the sign to find.\nRead it.'] }],
      ['talk', { pic: 'platform49', turns: [
        { line: '가방이 어디 있어요?', face: 'moru' },
        { build: '지하철 안에 있어요', also: ['가방은 지하철 안에 있어요', '지하철에 있어요', '가방은 지하철에 있어요'], tiles: ['가방은', '지하철', '안', '앞', '에', '에서', '있어요'], text: ['Метрон дотор үлдсэн байх.\nМоруд хэлээрэй.', 'It must still be on the train.\nTell Moru.'] },
        { line: '괜찮아요! 저하고 같이 가요.', face: 'moru' },
        { tell: [['Энэ удаа\nМору замчилна', 'This time,\nMoru leads the way'], ['Эхний өдөр Мору таныг дагаж явсан.', 'On the first day, Moru followed you.']] },
      ] }],
      ['reading', { pic: 'hours49', id: 'd49-open', rows: [['유실물센터', '', { mid: true }], ['월요일부터 금요일까지', '', { mid: true }], ['9:00–18:00', '', { mid: true, say: '아홉 시부터 여섯 시까지' }]], text: ['Одоо Баасан гарагийн 17:30.\nТөв нээлттэй байгаа юу?', 'It’s 5:30 p.m. on Friday.\nIs it open?'],
        opts: [['Тийм, 18:00 хүртэл', 'Yes, until 6 p.m.'], ['Тийм, 21:00 хүртэл', 'Yes, until 9 p.m.'], ['Үгүй, 17:00-д хаасан', 'No, it closed at 5'], ['Үгүй, Баасан гарагт амардаг', 'No, closed on Fridays']], right: 0 }],
      ['way', { pic: 'hall49', who: 'beomsu', ask: { build: '유실물센터가 어디 있어요?', also: ['유실물센터 어디 있어요?'], tiles: ['유실물센터', '가', '이', '어디', '누구', '있어요?'], text: ['Гурван зам байна.\nАжилтнаас асуугаарай.', 'There are three ways to go.\nAsk the station staff.'] },
        legs: [{ say: '왼쪽에 있어요.', right: '왼쪽' }, { pic: 'stairs49', say: '아래에 있어요.', right: '아래', text: ['Сонсоод өгсөх эсвэл\nуруудах шатыг дараарай.', 'Listen, then tap the stairs\ngoing up or down.'] }], text: ['Сонсоод гурван замын\nнэгийг дараарай.', 'Listen, then tap one\nof the three hallways.'] }],
      ['talk', { pic: 'desk49', who: 'jinhee', turns: [
        { s: '뭐 찾으세요?', wait: true },
        { build: '가방을 찾아요', tiles: ['가방', '지하철', '을', '를', '찾아요', '타요'], text: ['Юу хайж\nбайгаагаа хэлээрэй.', 'Say what you’re looking for.'] },
        { s: '가방 안에 뭐가 있어요?', wait: true },
        { build: '노선도하고 물이 있어요', also: ['물하고 노선도가 있어요', '노선도하고 물 있어요', '물하고 노선도 있어요'], tiles: ['노선도', '물', '하고', '이', '가', '있어요', '없어요'], text: ['Метроны шугамын зураг, ус бий.\nАжилтанд хэлээрэй.', 'There’s a subway map and water.\nTell the clerk.'] },
        { s: '네, 여기 있어요!', wait: true },
        { put: [['tote', 1]] },
        { open: 'bag49', zone: '가방', plain: true, text: ['Яг мөн байна!\nЦүнхээ дарж нээгээрэй.', 'That’s the one!\nTap your bag to open it.'] },
        { s: '이거 뭐예요?', wait: true },
        { build: '제 친구예요', also: ['친구예요'], tiles: ['제', '저', '친구', '누구', '예요', '이에요'], text: ['Ажилтан Монглийг олжээ.\nХэн болохыг нь хэлээрэй.', 'The clerk found Mongle.\nSay who that is.'] },
        { line: '여기 어디예요?', face: 'mongle' },
      ] }],
      ['chat', { msgs: [{ who: 'solio', text: '가방이 유실물센터에 있어요.' }], reply: { build: '저도 지금 유실물센터에 있어요', also: ['저도 유실물센터에 있어요', '지금 유실물센터에 있어요', '지금 저도 유실물센터에 있어요', '유실물센터에 있어요'], tiles: ['저도', '지금', '유실물센터', '에', '에서', '있어요', '없어요'], text: ['Солио дахиад л хожуу хэллээ.\nОдоо хаана байгаагаа бичээрэй.', 'Solio is late again.\nText where you are right now.'] }, after: [{ who: 'solio', text: '가방 안에 몽글이 있어요!' }], done: ['Үүнийг ч бас\nхожуу хэллээ.', 'Late with that one, too.'] }],
      ['finish', { says: ['지하철 안에 있어요', '유실물센터가 어디 있어요?', '제 친구예요'] }],
    ],
    // TOPIK I에서 같은 꼴: 듣기 7~10번(어디인지), 읽기 40~42번(글과 다른 것). 이 거리에서 배운 말로 새로 썼다
    more: [
      ['night', { list: ['강남에 가요', '시청에서 갈아타요', '두 시에 만나요', '오른쪽에 있어요'] }],
      ['quiz', { items: [
        { id: 'd49-l1', topik: [7, 10], talk: [{ w: 'jaeyoung', t: '가방을 찾아요.' }, { w: 'jinhee', t: '가방 안에 뭐가 있어요?' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['박물관', '유실물센터', '식당', '서점'], right: 1 },
        { id: 'd49-r1', topik: [40, 42], pic: 'hours49', rows: [['유실물센터', '', { mid: true }], ['월요일부터 금요일까지', '', { mid: true }], ['9:00–18:00', '', { mid: true }]], text: ['Самбартай таарахгүй нь аль вэ?', 'Which one doesn’t match the sign?'], opts: ['유실물센터예요.', '금요일까지예요.', '토요일에 쉬어요.', '여덟 시부터예요.'], right: 3 },
      ] }],
      ['voice', { pic: 'desk49', who: 'jinhee', talk: [{ t: '뭐 찾으세요?' }, { me: true, t: '가방을 찾아요.' }, { t: '가방 안에 뭐가 있어요?' }, { me: true, t: '노선도하고 물이 있어요.' }, { t: '네, 여기 있어요!' }, { me: true, t: '감사합니다.' }] }],
    ],
  },
};
