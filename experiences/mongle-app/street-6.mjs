// SYNK HANGUL 365 — 여섯째 거리, 고시원과 내 방 (Day 36~42) (2026-12-19)
//
// 방을 구해 살림을 놓고, 이웃을 만나고, 친구를 부른다. 날마다 자리가 하나씩 바뀐다: 고시원 관리실, 내 방, 밤의 화장실, 부엌, 떡집, 부동산, 집들이.
// 어디에 있는지는 이름씨 뒤에 에를 붙여 말한다(방에, 책상 위에). 위, 아래, 안, 옆, 앞, 뒤도 이름씨라 앞말의 꼴이 바뀌지 않는다(Day 36~38).
// 누구의 것인지는 의로 말한다(몽글의 우유, Day 39). 저의는 제로 줄고, 사람 뒤의 의는 에로 소리 난다.
// 이어지는 이야기: 친구 다섯이 모두 이 고시원에 산다(몽글은 내 가방 안에). Day 36에 연 창문 앞은 벽이고, Day 42에 몽글이 그 벽에 초원 그림을 건다.
// Day 37에 내가 놓은 살림은 Day 40에 유주가 놀러 왔을 때 그대로 있다. 앞 두 거리에서 사라지던 몽글의 우유는 Day 39에 노야의 컵에서 나온다.
//
// 짧은 하루(앞의 두 거리와 같다): 닫는 몫은 열 걸음 안, 숙제는 문자 답이나 받아쓰기 하나, 밤 정리는 more의 첫 줄이다.
// 날마다 손짓을 다르게 짠다: 사진 속 자리 누르기(spot), 살림 놓기(place), 블라인드 걷기(talk의 open), 문 두드리기(spot의 knock)는 이 거리에서 새로 지은 걸음이다.
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 값은 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다. 이 파일은 자료뿐이라 아무것도 부르지 않는다.
// 설계: docs/디자인/몽글앱_고시원거리_20261219/README.md

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 자리를 말하는 말(「책은 침대 위에 있어요」, 「방에 침대가 있어요」, 「화장실은 어디 있어요?」)은 street-days.mjs의 placeMean이 아래의 두 표로 짓는다. 여기에는 그렇게 나오지 않는 말만 적는다
export const HOME_MEAN = {
  // Day 36
  고시원: ['жижиг өрөөтэй байр', 'building of tiny rooms'], 층: ['давхар', 'floor'], 침대: ['ор', 'bed'], 책상: ['бичгийн ширээ', 'desk'], 창문: ['цонх', 'window'], '한 달': ['нэг сар', 'one month'],
  '일 층 편의점': ['1 давхар: 24 цагийн дэлгүүр', '1st floor: convenience store'], '이 층 서점': ['2 давхар: номын дэлгүүр', '2nd floor: bookstore'], '삼 층 고시원': ['3 давхар: гошивон', '3rd floor: goshiwon'], '사 층 고시원': ['4 давхар: гошивон', '4th floor: goshiwon'],
  '방 있어요?': ['Сул өрөө байна уу?', 'Do you have a room?'], '방이 있어요?': ['Сул өрөө байна уу?', 'Do you have a room?'], '저기 뭐가 있어요?': ['Тэнд юу байна вэ?', 'What’s over there?'], '저기 뭐 있어요?': ['Тэнд юу байна вэ?', 'What’s over there?'],
  '창문이 있어요': ['Цонх байна.', 'There’s a window.'], '방에 뭐가 있어요?': ['Өрөөнд юу байна вэ?', 'What’s in the room?'], '저도 방에 있어요': ['Би ч бас өрөөнд байна.', 'I’m in the room, too.'],
  // Day 37
  호: ['тоот', 'room number'], 열쇠: ['түлхүүр', 'key'], 의자: ['сандал', 'chair'], 가방: ['цүнх', 'bag'], 위: ['дээр', 'on, above'], 아래: ['доор', 'under, below'], 안: ['дотор', 'inside'],
  '방은 삼백이 호예요': ['Таны өрөө 302 тоот.', 'Your room is 302.'], '솔리오는 사백이 호예요': ['Солио 402 тоотод байдаг.', 'Solio is in room 402.'], '의자가 없어요': ['Сандал алга.', 'There’s no chair.'], '의자 없어요': ['Сандал алга.', 'There’s no chair.'], '의자 여기 있어요': ['Сандал энд байна.', 'Here’s a chair.'],
  '저도 열쇠 있어요': ['Надад ч бас түлхүүр бий.', 'I have a key, too.'], '가방 안에 뭐가 있어요?': ['Цүнхэн дотор тань юу байна вэ?', 'What’s in your bag?'], '몽글은 없어요?': ['Монгль алга уу?', 'Isn’t Mongle in there?'],
  // Day 38
  부엌: ['гал тогоо', 'kitchen'], 옆: ['хажууд', 'next to'], 거울: ['толь', 'mirror'], 세탁기: ['угаалгын машин', 'washing machine'], 앞: ['өмнө', 'in front of'], 뒤: ['ард', 'behind'],
  '저는 뒤에 있어요': ['Би ард тань байна.', 'I’m behind you.'], '노야는 뒤에 있어요': ['Ноя миний ард байна.', 'Noya is behind me.'], '뒤에 있어요': ['Миний ард байна.', 'Behind me.'],
  // 내 자리를 문자로 답하는 말: 주어가 없으니 영어도 자리만 적는다
  '거울 앞에 있어요': ['Толины өмнө байна.', 'In front of the mirror.'], '화장실에 있어요': ['Ариун цэврийн өрөөнд байна.', 'In the restroom.'], '화장실 거울 앞에 있어요': ['Ариун цэврийн өрөөний толины өмнө байна.', 'In front of the restroom mirror.'],
  '세탁기도 화장실에 있어요?': ['Угаалгын машин ч бас ариун цэврийн өрөөнд байгаа юу?', 'Is the washing machine in the restroom, too?'], '열쇠도 침대 아래에 있어요?': ['Түлхүүр ч бас орон доор байгаа юу?', 'Is the key under the bed, too?'],
  // Day 39
  냉장고: ['хөргөгч', 'refrigerator'], 컵: ['аяга', 'cup'], 식탁: ['хоолны ширээ', 'dining table'], 누구: ['хэн', 'who'], 제: ['миний', 'my'], '제 거': ['минийх', 'mine'], 몽글: ['Монгль', 'Mongle'], 유주: ['Южү', 'Yuzu'], 비토: ['Бито', 'Bito'],
  '이거 누구 거예요?': ['Энэ хэнийх вэ?', 'Whose is this?'], '제 거예요': ['Минийх.', 'It’s mine.'], '우유가 없어요': ['Сүү алга.', 'The milk is gone.'], '우유는 누구 거예요?': ['Сүү хэнийх вэ?', 'Whose is the milk?'],
  '사과는 비토 거예요': ['Алим Битогийнх.', 'The apple is Bito’s.'], '배도 비토 거예요?': ['Лийр ч бас Битогийнх уу?', 'Is the pear Bito’s, too?'], '배는 제 거예요': ['Лийр минийх.', 'The pear is mine.'], '제 우유 어디 있어요?': ['Миний сүү хаана байна вэ?', 'Where’s my milk?'],
  // Day 40
  떡집: ['будааны бялууны дэлгүүр', 'rice cake shop'], 선물: ['бэлэг', 'gift'], 이사: ['нүүх, нүүдэл', 'moving'], 똑똑: ['тог тог', 'knock, knock'], '누구세요?': ['Хэн бэ?', 'Who is it?'], 드세요: ['зооглоорой', 'please have some'], 들어오세요: ['ороорой', 'come in'],
  '선물이에요?': ['Бэлэг үү?', 'Is it a gift?'], 선물이에요: ['Бэлэг.', 'It’s a gift.'], '이사 떡이에요': ['Нүүдлийн будааны бялуу.', 'They’re moving-in rice cakes.'], '이사 선물이에요': ['Нүүдлийн бэлэг.', 'It’s a moving-in gift.'], '이거 선물이에요': ['Энэ бол бэлэг.', 'This is a gift.'], '이거 선물이에요?': ['Энэ бэлэг үү?', 'Is this a gift?'],
  '누구 거예요?': ['Хэнийх вэ?', 'Whose is it?'], '유주예요': ['Би Южү байна.', 'It’s Yuzu.'], '와! 창문이 있어요': ['Хөөх! Цонхтой юм байна!', 'Wow! You have a window!'], '떡 드세요': ['Будааны бялуу зооглоорой.', 'Have some rice cake.'], '이거 드세요': ['Үүнийг зооглоорой.', 'Have some of this.'],
  '김치는 누구 거예요?': ['Кимчи хэнийх вэ?', 'Whose kimchi is it?'], '제 떡이 없어요': ['Миний будааны бялуу алга.', 'There’s no rice cake for me.'], '삼백이 호예요': ['Би 302 тоотынх.', 'I’m from room 302.'], '몇 개 드릴까요?': ['Хэдийг өгөх вэ?', 'How many would you like?'],
  // Day 41
  부동산: ['байр зуучлал', 'real estate office'], 커요: ['том', 'it’s big'], 작아요: ['жижиг', 'it’s small'], 조용해요: ['чимээгүй', 'it’s quiet'], 깨끗해요: ['цэвэрхэн', 'it’s clean'], 아주: ['маш', 'very'], 좋아요: ['сайн', 'it’s good'],
  '방이 커요': ['Өрөө нь том.', 'The room is big.'], '방이 커요?': ['Өрөө нь том уу?', 'Is the room big?'], '방이 조용해요': ['Өрөө нь чимээгүй.', 'The room is quiet.'], '방이 조용해요?': ['Өрөө нь чимээгүй юү?', 'Is the room quiet?'], '방이 아주 조용해요': ['Өрөө нь маш чимээгүй.', 'The room is very quiet.'], '방이 깨끗해요': ['Өрөө нь цэвэрхэн.', 'The room is clean.'], '방이 작아요': ['Өрөө нь жижиг.', 'The room is small.'],
  '아주 조용해요': ['Маш чимээгүй.', 'It’s very quiet.'], '그리고 깨끗해요': ['Бас цэвэрхэн.', 'And it’s clean.'], '그리고 조용해요': ['Бас чимээгүй.', 'And it’s quiet.'], '그리고 창문도 있어요': ['Бас цонхтой.', 'And there’s a window, too.'], '창문도 작아요': ['Цонх нь ч бас жижиг.', 'The window is small, too.'],
  '저도 작아요': ['Би ч бас жижигхэн.', 'I’m small, too.'], '와이파이 있어요?': ['Wi-Fi байна уу?', 'Is there Wi-Fi?'], '와이파이가 있어요?': ['Wi-Fi байна уу?', 'Is there Wi-Fi?'], '와이파이가 아주 좋아요': ['Wi-Fi маш сайн.', 'The Wi-Fi is very good.'], '솔리오의 방 커요?': ['Солиогийн өрөө том уу?', 'Is Solio’s room big?'], '방이 아주 작아요': ['Өрөө нь маш жижиг.', 'The room is very small.'], '아주 작아요': ['Маш жижиг.', 'It’s very small.'], '솔리오의 방이 작아요': ['Солиогийн өрөө жижиг.', 'Solio’s room is small.'], '솔리오의 방이 아주 작아요': ['Солиогийн өрөө маш жижиг.', 'Solio’s room is very small.'],
  '한 달에 얼마예요?': ['Сард хэд вэ?', 'How much is it a month?'],
  // Day 42
  파티: ['үдэшлэг', 'party'], '방이 어디 있어요?': ['Өрөө тань хаана байна вэ?', 'Where’s your room?'], '비토예요': ['Би Бито байна.', 'It’s Bito.'], '선물이 있어요': ['Надад бэлэг байна.', 'I have a gift.'], '누구의 선물이에요?': ['Хэний бэлэг вэ?', 'Whose gift is it?'], '창문에 몽골이 있어요': ['Цонхонд Монгол нутаг байна.', 'Mongolia is in the window.'], '몽골이 창문에 있어요': ['Монгол нутаг цонхонд байна.', 'Mongolia is in the window.'], '몽골이 있어요': ['Монгол нутаг байна.', 'It’s Mongolia.'],
};
// 있는 것의 이름(은, 는, 이, 가를 뗀 말): [몽골어, 영어, 처음 말할 때의 영어]. 저는 「Би」, 「I’m」으로 짓는다
export const HOME_THING = {
  방: ['өрөө', 'the room', 'a room'], '제 방': ['миний өрөө', 'my room', 'my room'], 부엌: ['гал тогоо', 'the kitchen', 'a kitchen'], 화장실: ['ариун цэврийн өрөө', 'the restroom', 'a restroom'], 스위치: ['унтраалга', 'the light switch', 'a light switch'], 세탁기: ['угаалгын машин', 'the washing machine', 'a washing machine'],
  침대: ['ор', 'the bed', 'a bed'], 책상: ['ширээ', 'the desk', 'a desk'], 창문: ['цонх', 'the window', 'a window'], 의자: ['сандал', 'the chair', 'a chair'], 열쇠: ['түлхүүр', 'the key', 'a key'], 가방: ['цүнх', 'the bag', 'a bag'], 컵: ['аяга', 'the cup', 'a cup'], 우유: ['сүү', 'the milk', 'milk'],
  책: ['ном', 'the book', 'a book'], 우산: ['шүхэр', 'the umbrella', 'an umbrella'], 수건: ['алчуур', 'the towel', 'a towel'], 컵라면: ['аягатай гоймон', 'the cup noodles', 'cup noodles'], 노야: ['Ноя', 'Noya', 'Noya'], 유주: ['Южү', 'Yuzu', 'Yuzu'],
  '침대하고 책상': ['ор, ширээ хоёр', 'the bed and the desk', 'a bed and a desk'], '책상하고 침대': ['ширээ, ор хоёр', 'the desk and the bed', 'a desk and a bed'], '책하고 수건': ['ном, алчуур хоёр', 'the book and the towel', 'a book and a towel'], '수건하고 책': ['алчуур, ном хоёр', 'the towel and the book', 'a towel and a book'],
  서점: ['номын дэлгүүр', 'the bookstore', 'a bookstore'], 편의점: ['24 цагийн дэлгүүр', 'the convenience store', 'a convenience store'], 고시원: ['гошивон', 'the goshiwon', 'a goshiwon'],
};
// 자리(에를 뗀 말): [몽골어, 영어]
export const HOME_PLACE = {
  '일 층': ['1 давхарт', 'on the 1st floor'], '이 층': ['2 давхарт', 'on the 2nd floor'], '삼 층': ['3 давхарт', 'on the 3rd floor'], '사 층': ['4 давхарт', 'on the 4th floor'], '삼 층 부엌 옆': ['3 давхарт, гал тогооны хажууд', 'on the 3rd floor, next to the kitchen'],
  방: ['өрөөнд', 'in the room'], '방 안': ['өрөөн дотор', 'inside the room'], 부엌: ['гал тогоонд', 'in the kitchen'], '부엌 안': ['гал тогоон дотор', 'inside the kitchen'], 화장실: ['ариун цэврийн өрөөнд', 'in the restroom'], '화장실 안': ['ариун цэврийн өрөөн дотор', 'inside the restroom'], '화장실 거울 앞': ['ариун цэврийн өрөөний толины өмнө', 'in front of the restroom mirror'],
  '침대 위': ['орон дээр', 'on the bed'], '침대 아래': ['орон доор', 'under the bed'], '책상 위': ['ширээн дээр', 'on the desk'], '책상 아래': ['ширээн доор', 'under the desk'], '가방 안': ['цүнхэн дотор', 'in the bag'], '식탁 위': ['хоолны ширээн дээр', 'on the table'],
  '부엌 옆': ['гал тогооны хажууд', 'next to the kitchen'], '부엌 위': ['гал тогооны дээр', 'above the kitchen'], '화장실 위': ['ариун цэврийн өрөөний дээр', 'above the restroom'], '솔리오의 방 옆': ['Солиогийн өрөөний хажууд', 'next to Solio’s room'],
  '침대 옆': ['орны хажууд', 'next to the bed'], '거울 앞': ['толины өмнө', 'in front of the mirror'], '거울 옆': ['толины хажууд', 'next to the mirror'], '창문 앞': ['цонхны өмнө', 'in front of the window'], '의자 뒤': ['сандлын ард', 'behind the chair'],
  '노야의 컵': ['Ноягийн аяганд', 'in Noya’s cup'], '노야의 컵 안': ['Ноягийн аяган дотор', 'inside Noya’s cup'],
};
// 누구의(의를 뗀 이름): [몽골어, 영어]. 「몽글의 우유예요」, 「유주의 선물이에요」, 「노야의 컵이에요」를 짓는다
export const HOME_OWNER = { 몽글: ['Монглийн', 'Mongle’s'], 유주: ['Южүгийн', 'Yuzu’s'], 비토: ['Битогийн', 'Bito’s'], 노야: ['Ноягийн', 'Noya’s'], 솔리오: ['Солиогийн', 'Solio’s'] };
// 받침이 넘어가거나 닮아 가는 말: 부르는 소리가 글자와 달라진다
export const HOME_SAID = { 책상: '책쌍', 부엌: '부억', 옆: '엽', 앞: '압', 떡집: '떡찝', 작아요: '자가요', 깨끗해요: '깨끄태요', 좋아요: '조아요', 들어오세요: '드러오세요' };

/* ── 늘 쓰는 차례와 글 ── */
const WELCOME = { s: '어서 오세요.', wait: true };
const GO_IN = (mn, en) => [`${mn}\nСамбарыг уншаарай.`, `${en}\nRead the sign.`];
const READ_OUT = (mn, en) => [`${mn}\nЭхлээд чанга уншаарай.`, `${en}\nRead this out loud first.`];
const PAY = (others) => ({ pick: ['여기 있어요', ...others], right: '여기 있어요', goal: [['card', 1]], text: ['Картаа өгөөрэй.', 'Hand over your card.'] });
// 고시원의 두 층. 위층 셋은 친구들의 방, 아래층은 내 방과 부엌과 화장실이다(Day 38과 40의 사진, Day 37의 열쇠 칸과 같은 방 번호)
const DOORS = { '401호': '401호', '402호': '402호', '403호': '403호', '302호': '302호', 부엌: '부엌', 화장실: '화장실' };
const NEXT_WHO = ['Харин одоо хэн бэ?\nУншаад дараарай.', 'And now who?\nRead, then tap.'];

export const HOME_DAYS = {
  /* ── 36: 에 있어요. 방은 구했는데 창문을 열면 바로 벽이다 ── */
  36: {
    sign: '고시원', street: 6, who: 'beomsu', parts: [1, 3, 3, 2], mins: 7,
    words: ['고시원', '층', '침대', '책상', '창문', '한 달'],
    says: ['방 있어요?', '방에 침대가 있어요', '방에 침대하고 책상이 있어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign36', word: '고시원', text: GO_IN('Өнөөдөр өрөө хайна.', 'You’re looking for a room.') }],
      ['menu', { pic: 'floors36', rows: [['4층', '고시원', { say: '사 층 고시원' }], ['3층', '고시원', { say: '삼 층 고시원' }], ['2층', '서점', { say: '이 층 서점' }], ['1층', '편의점', { say: '일 층 편의점' }]], text: ['Аль давхарт юу байна вэ?\nМөр бүрийг дарж уншаарай.', 'What’s on each floor?\nTap each line and read it.'],
        finds: [{ q: ['Ном авъя.\nАль давхарт очих вэ?', 'You want a book.\nWhich floor is it?'], right: '2층' }, { q: ['Сүү авъя.\nАль давхарт очих вэ?', 'You want some milk.\nWhich floor is it?'], right: '1층' }] }],
      ['talk', { pic: 'counter36', who: 'beomsu', turns: [
        WELCOME,
        { build: '방 있어요?', also: ['방이 있어요?'], tiles: ['방', '책', '이', '있어요?', '얼마예요?'], text: ['Сул өрөө байгаа эсэхийг\nасуугаарай.', 'Ask if they have a room.'] },
        { s: '네, 있어요. 방은 삼 층에 있어요.', wait: true },
        { tell: [['Өрөө 3 давхарт байна', 'The room is on\nthe 3rd floor'], ['에 нь монгол хэлний -д, -т нөхцөлтэй адил. Юм байгаа газрын нэрийн ард залгана.', '에 goes after the place where something is, like “in,” “on” or “at.”']] },
        { s: '한 달에 사십만 원이에요.' }, { price: 400000, opts: [40000, 140000, 400000, 450000], text: ['Сард хэдэн вон бэ?\n한 달: нэг сар, 십만: 100,000', 'How much is it a month?\n한 달: one month, 십만: 100,000'] },
      ] }],
      ['spot', { pic: 'room36', words: ['침대', '책상'], text: ['Энэ таны өрөө.\nЮу байгааг дарж үзээрэй.', 'This is the room.\nTap each thing in it.'] }],
      ['say', { pic: 'room36', text: '방에 침대가 있어요', intro: READ_OUT('Өрөөгөө тойруулж харна.', 'You look around the room.'), note: ['Газрын нэрийн ард 에,\nюмны нэрийн ард 이, 가 залгана.', '에 goes after the place,\n이 or 가 after what’s there.'] }],
      ['talk', { pic: 'window36a', who: 'beomsu', turns: [
        { build: '저기 뭐가 있어요?', also: ['저기 뭐 있어요?', '뭐가 있어요?', '뭐 있어요?'], tiles: ['저기', '어디', '뭐', '가', '있어요?', '사요?'], text: ['Хөшигний цаана юу байгааг\nасуугаарай.', 'Ask what’s behind the blind.'] },
        { s: '창문이 있어요!', wait: true },
        { open: 'window36b', zone: '창문', text: ['창문 нь «цонх».\nХөшгийг дарж нээгээрэй.', '창문 means “window.”\nTap the blind to open it.'] },
        { tell: [['Энэ чинь хана байна!', 'It’s a wall!'], ['Гэсэн ч цонхтой өрөө юм.', 'Still, the room does have a window.']] },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '방에 뭐가 있어요?' }], reply: { build: '방에 침대하고 책상이 있어요', also: ['방에 책상하고 침대가 있어요', '침대하고 책상이 있어요', '책상하고 침대가 있어요', '방에 침대하고 책상 있어요', '방에 책상하고 침대 있어요', '침대하고 책상 있어요', '책상하고 침대 있어요'], tiles: ['방', '에', '침대', '책상', '하고', '이', '가', '있어요'], text: ['Өрөө тань ор, ширээтэй.\nМонгльд бичээрэй.', 'Your room has a bed\nand a desk. Tell Mongle.'] }, after: [{ who: 'mongle', text: '저도 방에 있어요!' }], done: ['Монгль аль хэдийн\nтаны өрөөнд орчихжээ.', 'Mongle has already\nmoved in with you.'] }],
      ['finish', { says: ['방 있어요?', '방에 침대가 있어요', '방에 침대하고 책상이 있어요'] }],
    ],
    more: [
      ['night', { list: ['방 있어요?', '방에 침대가 있어요', '창문', '한 달'] }],
      ['reading', { pic: 'notice21', id: 'd36-ad', rows: [['방', '2층'], ['침대', '있어요'], ['책상', '있어요'], ['창문', '없어요']], text: ['Өөр нэг өрөөний зар.\nЭнд юу байхгүй вэ?', 'An ad for another room.\nWhat doesn’t it have?'], opts: [['Ор', 'A bed'], ['Ширээ', 'A desk'], ['Цонх', 'A window'], ['Бүгд бий', 'It has it all']], right: 2 }],
      ['write', { word: '창문이 있어요', say: 'dictate' }],
      ['voice', { pic: 'counter36', who: 'beomsu', talk: [{ t: '어서 오세요.' }, { me: true, t: '방 있어요?' }, { t: '네, 있어요. 방은 삼 층에 있어요.' }, { me: true, t: '방에 뭐가 있어요?' }, { t: '방에 침대하고 책상이 있어요.' }, { me: true, t: '한 달에 얼마예요?' }, { t: '한 달에 사십만 원이에요.' }] }],
    ],
  },

  /* ── 37: 위, 아래, 안. 살림을 내 마음대로 놓았더니 열쇠를 방 안에 두고 나왔다 ── */
  37: {
    sign: '방', street: 6, who: 'beomsu', parts: [1, 3, 3, 2], mins: 8,
    words: ['호', '열쇠', '의자', '가방', '위', '아래', '안'],
    says: ['의자가 없어요', '컵라면은 책상 위에 있어요', '열쇠는 방 안에 있어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign37', word: '방', text: ['Өнөөдөр өрөөндөө орно.\nСамбарыг уншаарай.', 'It’s moving-in day.\nRead the word on the door.'] }],
      ['tags', { pic: 'keys37', title: '열쇠', cards: ['302호', '401호', '402호', '403호'], text: ['호 нь «тоот», 열쇠 нь «түлхүүр».\nБүгдийг нь дарж уншаарай.', '호 is “room number,” 열쇠 is “key.”\nRead and tap them all.'], ask: ['Сонсоод түлхүүрийг нь\nолоорой.', 'Listen and find\nthe right key.'],
        rounds: [{ who: 'beomsu', say: '방은 삼백이 호예요.', right: 0 }, { who: 'beomsu', say: '솔리오는 사백이 호예요.', right: 2 }] }],
      ['talk', { pic: 'room36', who: 'beomsu', turns: [
        { build: '의자가 없어요', also: ['의자 없어요'], tiles: ['의자', '침대', '이', '가', '있어요', '없어요'], text: ['의자 нь «сандал».\nСандал алга. Хэлээрэй.', '의자 means “chair.”\nThere isn’t one. Say so.'] },
        { s: '의자 여기 있어요.', wait: true }, { put: [['chair', 1]], on: '책상 앞', stay: 900 },
      ] }],
      ['say', { pic: 'room36', text: '컵라면은 책상 위에 있어요', fixed: [['의자', 'chair', '책상 앞']], ob: [['cupnoodle', 1]], on: '책상 위', intro: READ_OUT('Ачаагаа задалж байна.', 'You’re unpacking.'), note: ['위 нь «дээр». Ард нь 에 залгана.\n책상 위에: «ширээн дээр».', '위 means “top.” Add 에:\n책상 위에, “on the desk.”'] }],
      ['place', { pic: 'room36', fixed: [['의자', 'chair', '책상 앞'], ['컵라면', 'cupnoodle', '책상 위']], things: [['책', 'textbook'], ['우산', 'umbrella'], ['수건', 'towel']], spots: ['침대 위', '침대 아래', '책상 아래', '가방 안'], keep: 'room', text: ['Бусдыг нь хүссэн газраа\nтавиарай.', 'Put the rest\nwherever you like.'],
        hint: ['가방 нь «цүнх», 아래 нь «доор»,\n안 нь «дотор».', '가방 is “bag,” 아래 is “under,”\nand 안 is “inside.”'], asks: ['우산', '수건'], ask: ['Хаана тавьснаа санаж байна уу?', 'Do you remember\nwhere you put it?'], tiles: ['침대', '책상', '가방', '위', '아래', '안', '에', '있어요'] }],
      ['talk', { pic: 'door37', who: 'beomsu', turns: [
        { tell: [['Хаалга түгжигдчихлээ!', 'You’re locked out!'], ['Түлхүүр өрөөнд үлджээ. Азаар жижүүр ирж явна.', 'Your key is still in the room. Luckily, here comes the manager.']] },
        { s: '열쇠 어디 있어요?', wait: true },
        { build: '열쇠는 방 안에 있어요', also: ['열쇠는 방에 있어요', '방 안에 있어요', '방에 있어요', '안에 있어요', '열쇠는 안에 있어요', '열쇠 방 안에 있어요', '열쇠 방에 있어요'], tiles: ['열쇠', '는', '방', '안', '위', '에', '있어요'], text: ['안 нь «дотор».\nТүлхүүр тань хаана байна вэ?', '안 means “inside.”\nWhere’s your key?'] },
        { s: '괜찮아요. 저도 열쇠 있어요!', wait: true }, { put: [['key', 1]], stay: 1000 },
      ] }],
      ['write', { word: '방 안에 있어요', say: 'dictate' }],
      ['finish', { says: ['의자가 없어요', '컵라면은 책상 위에 있어요', '열쇠는 방 안에 있어요'] }],
    ],
    more: [
      ['night', { list: ['의자가 없어요', '열쇠는 방 안에 있어요', '가방', '책상 위에 있어요'] }],
      ['listen', { pic: 'door37', id: 'd37-more', talk: [{ w: 'beomsu', t: '가방 어디 있어요?' }, { w: 'jinhee', t: '침대 아래에 있어요.' }, { w: 'beomsu', t: '열쇠도 침대 아래에 있어요?' }, { w: 'jinhee', t: '아니요, 열쇠는 책상 위에 있어요.' }], text: ['Түлхүүр хаана байна вэ?', 'Where’s the key?'], opts: [{ ko: '침대 아래' }, { ko: '책상 위' }, { ko: '가방 안' }, { ko: '침대 위' }], right: 1 }],
      ['chat', { msgs: [{ who: 'yuzu', text: '가방 안에 뭐가 있어요?' }], reply: { build: '책하고 수건이 있어요', also: ['수건하고 책이 있어요', '가방 안에 책하고 수건이 있어요', '가방 안에 수건하고 책이 있어요', '책하고 수건 있어요', '수건하고 책 있어요', '가방 안에 책하고 수건 있어요', '가방 안에 수건하고 책 있어요'], tiles: ['가방 안에', '책', '수건', '하고', '이', '가', '있어요'], goal: [['textbook', 1], ['towel', 1]], text: ['Цүнхэнд тань ном, алчуур байна.\nЮжүд бичээрэй.', 'There’s a book and a towel\nin your bag. Tell Yuzu.'] }, after: [{ who: 'yuzu', text: '몽글은 없어요?' }] }],
      ['voice', { pic: 'door37', who: 'beomsu', talk: [{ t: '열쇠 어디 있어요?' }, { me: true, t: '열쇠는 방 안에 있어요' }, { t: '괜찮아요. 저도 열쇠 있어요!' }, { me: true, t: '감사합니다' }] }],
    ],
  },

  /* ── 38: 옆, 앞, 뒤. 밤의 화장실에서 불을 켰더니 거울 속에 눈이 둘 있다 ── */
  38: {
    sign: '화장실', street: 6, who: 'jinhee', parts: [1, 3, 2, 2], mins: 7,
    words: ['부엌', '옆', '거울', '세탁기', '앞', '뒤'],
    says: ['화장실 어디 있어요?', '부엌 옆에 있어요', '거울 앞에 있어요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign38', word: '화장실', text: GO_IN('Шөнө дунд сэрчихлээ.', 'You wake up in the night.') }],
      ['talk', { pic: 'floors40', cards: { ...DOORS, 화장실: '' }, who: 'jinhee', turns: [
        { build: '화장실 어디 있어요?', also: ['화장실은 어디 있어요?'], tiles: ['화장실', '방', '은', '어디', '뭐', '있어요?'], text: ['Ариун цэврийн өрөөг\nхөршөөсөө асуугаарай.', 'Ask your neighbor\nwhere the restroom is.'] },
        { s: '저기 있어요. 부엌 옆에 있어요.', wait: true },
        { tell: [['Гал тогооны хажууд', 'Next to the kitchen'], ['부엌 нь «гал тогоо», 옆 нь «хажуу».\nЭнд ч бас 에 залгана.', '부엌 is “kitchen,” and 옆 is “side.”\n에 goes here, too.']] },
      ] }],
      ['spot', { pic: 'floors40', cards: { ...DOORS, 화장실: '' }, finds: [
        { who: 'jinhee', say: '부엌은 삼 층에 있어요.', right: '부엌', text: ['Гал тогоо аль нь вэ?\nСонсоод хаалгыг нь дараарай.', 'Which one is the kitchen?\nListen, then tap the door.'] },
        { who: 'jinhee', say: '화장실은 부엌 옆에 있어요.', right: '화장실', label: '화장실', text: ['Ариун цэврийн өрөө аль нь вэ?\nСонсоод дараарай.', 'Now, which is the restroom?\nListen and tap it.'] },
      ] }],
      ['spot', { pic: 'bath38', dark: true, words: ['거울', '세탁기'], text: ['Гэрэл унтраастай байна.\nХарагдаж байгааг нь дараарай.', 'The light is off.\nTap what you can see.'], finds: [
        { who: 'jinhee', say: '스위치는 거울 옆에 있어요.', right: '스위치', text: ['스위치 нь «унтраалга».\nСонсоод олоорой.', '스위치 is the light switch.\nListen and find it.'] },
      ] }],
      ['chat', { msgs: [{ who: 'noya', text: '어디 있어요?' }], reply: { build: '거울 앞에 있어요', also: ['화장실에 있어요', '화장실 거울 앞에 있어요', '저는 거울 앞에 있어요', '저는 화장실에 있어요', '저는 화장실 거울 앞에 있어요'], tiles: ['저는', '화장실', '거울', '앞', '옆', '에', '있어요'], text: ['앞 нь «өмнө».\nТа толины өмнө байна.', '앞 means “front.”\nYou’re in front of the mirror.'] }, after: [{ who: 'noya', text: '저는 뒤에 있어요.' }] }],
      ['talk', { pic: 'bath38', who: null, turns: [
        { put: [['noyamirror', 1]], on: '거울', stay: 900 },
        { tell: [['Ард тань Ноя байна!', 'Noya is right behind you!'], ['뒤 нь «ард».', '뒤 means “behind.”']] },
        { build: '노야는 뒤에 있어요', also: ['뒤에 있어요'], tiles: ['노야', '는', '앞', '뒤', '에', '있어요'], text: ['Ноя хаана байна вэ?', 'So where is Noya?'] },
      ] }],
      ['finish', { says: ['화장실 어디 있어요?', '부엌 옆에 있어요', '거울 앞에 있어요'] }],
    ],
    more: [
      ['night', { list: ['화장실 어디 있어요?', '부엌 옆에 있어요', '거울', '세탁기'] }],
      ['listen', { pic: 'bath38', id: 'd38-more', talk: [{ w: 'jaeyoung', t: '세탁기 어디 있어요?' }, { w: 'jinhee', t: '화장실 안에 있어요.' }, { w: 'jaeyoung', t: '화장실은 어디 있어요?' }, { w: 'jinhee', t: '부엌 옆에 있어요.' }], text: ['Угаалгын машин хаана байна вэ?', 'Where’s the washing machine?'], opts: [{ ko: '화장실 안' }, { ko: '부엌 안' }, { ko: '방 안' }, { ko: '침대 옆' }], right: 0 }],
      ['write', { word: '부엌 옆에 있어요', say: 'dictate' }],
      ['voice', { pic: 'door37', who: 'jinhee', talk: [{ me: true, t: '화장실 어디 있어요?' }, { t: '저기 있어요. 부엌 옆에 있어요.' }, { me: true, t: '세탁기도 화장실에 있어요?' }, { t: '네, 거울 옆에 있어요.' }] }],
    ],
  },

  /* ── 39: 의. 냉장고에 이름표를 붙였는데 몽글의 우유가 또 없다. 이번에는 내가 아니다 ── */
  39: {
    sign: '부엌', street: 6, who: 'jinhee', parts: [1, 3, 1, 2], mins: 6,
    words: ['냉장고', '식탁', '컵', '누구', '제', '제 거'],
    says: ['몽글의 우유예요', '이거 누구 거예요?', '제 거예요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign39', word: '부엌', text: GO_IN('Өглөө болж, өлсөж байна.', 'It’s morning and you’re hungry.') }],
      ['tags', { pic: 'fridge39', title: '냉장고', cards: ['몽글', '유주', '비토', '@'], text: ['냉장고 нь «хөргөгч».\nНэрсийг дарж уншаарай.', '냉장고 is “refrigerator.”\nTap each owner’s name.'], ask: ['의 нь эзнийг заана.\nСонсоод нэрийг нь дараарай.', '의 tells you the owner.\nListen, then tap the name.'],
        rounds: [{ who: 'jinhee', say: '몽글의 우유예요.', right: 0 }, { who: 'jinhee', say: '유주의 김치예요.', right: 1 }] }],
      ['say', { pic: 'counter39', text: '몽글의 우유예요', ob: [['milk', 1]], intro: READ_OUT('Хөргөгчөөс сүү гаргалаа.', 'You take out some milk.'), note: ['Эзний нэрийн ард 의 залгана.\nИйм үед 의-г 에 гэж дууддаг.', 'Put 의 after the owner’s name.\nHere it sounds like 에.'] }],
      ['talk', { pic: 'counter39', who: 'jinhee', turns: [
        { put: [['eggs', 1]] }, { s: '이거 누구 거예요?', wait: true },
        { tell: [['Энэ хэнийх вэ?', 'Whose is this?'], ['누구 нь «хэн», 거 нь «юм».', '누구 means “who,” and 거 means “thing.”']] },
        { build: '제 거예요', tiles: ['제', '저는', '몽글의', '거', '예요'], text: ['제 нь «миний».\nӨндөг таных.', '제 means “my.”\nThe eggs are yours.'] },
        { put: [['milk', 1]] }, { s: '이거 누구 거예요?', wait: true },
        { build: '몽글의 우유예요', also: ['몽글의 거예요'], tiles: ['몽글', '유주', '의', '우유', '거', '예요'], text: ['Монглийн сүү. Хэлээрэй.', 'It’s Mongle’s milk. Say so.'] },
        { put: [['milk0', 1]] }, { s: '우유가 없어요!', wait: true },
        { s: '식탁 위에 컵이 있어요.', wait: true },
        { tell: [['Ширээн дээр аяга байна', 'There’s a cup\non the table'], ['식탁 нь «хоолны ширээ», 컵 нь «аяга».', '식탁 is “dining table,” and 컵 is “cup.”']] },
        { put: [['catcup', 1]] },
        { build: '이거 누구 거예요?', also: ['누구 거예요?'], tiles: ['이거', '저기', '누구', '거예요?', '뭐예요?'], text: ['Хэнийх болохыг\nасуугаарай.', 'Ask whose it is.'] },
        { s: '노야의 컵이에요!', wait: true },
        { tell: [['Энэ удаа та биш!', 'It wasn’t you this time!'], ['Монглийн сүүг Ноя авчихжээ.', 'Noya took Mongle’s milk.']] },
      ] }],
      ['write', { word: '제 거예요', say: 'dictate' }],
      ['finish', { says: ['몽글의 우유예요', '이거 누구 거예요?', '제 거예요'] }],
    ],
    more: [
      ['night', { list: ['이거 누구 거예요?', '제 거예요', '냉장고', '식탁'] }],
      ['chat', { msgs: [{ who: 'mongle', text: '제 우유 어디 있어요?' }], reply: { build: '노야의 컵 안에 있어요', also: ['우유는 노야의 컵 안에 있어요', '노야의 컵에 있어요', '우유는 노야의 컵에 있어요'], tiles: ['우유는', '노야', '의', '컵', '안', '에', '있어요'], text: ['Сүү хэний аяганд байна вэ?\nМонгльд бичээрэй.', 'Whose cup is the milk in?\nTell Mongle.'] }, after: [{ who: 'noya', text: '맛있어요.' }] }],
      ['listen', { pic: 'counter39', id: 'd39-more', talk: [{ w: 'jaeyoung', t: '이거 누구 거예요?' }, { w: 'jinhee', t: '사과는 비토 거예요.' }, { w: 'jaeyoung', t: '배도 비토 거예요?' }, { w: 'jinhee', t: '아니요, 배는 제 거예요.' }], text: ['Жинхигийнх аль нь вэ?', 'Which one is Jinhee’s?'], opts: [[['apple', 1]], [['pear', 1]], [['apple', 1], ['pear', 1]], [['milk', 1]]], right: 1 }],
      ['voice', { pic: 'counter39', who: 'jinhee', talk: [{ t: '이거 누구 거예요?' }, { me: true, t: '제 거예요' }, { t: '우유는 누구 거예요?' }, { me: true, t: '몽글의 우유예요' }, { t: '우유가 없어요!' }, { me: true, t: '노야의 컵 안에 있어요' }] }],
    ],
  },

  /* ── 40: 똑똑. 이사 떡을 들고 이웃의 문을 두드렸더니 이웃이 내 문을 두드린다 ── */
  40: {
    sign: '떡집', street: 6, who: 'jaeyoung', parts: [1, 3, 2, 2], mins: 8,
    words: ['떡집', '선물', '이사', '똑똑', '누구세요?', '드세요', '들어오세요'],
    says: ['떡 네 개 주세요', '이사 떡이에요', '들어오세요'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign40', word: '떡집', text: GO_IN('Хөршүүдтэйгээ танилцъя.', 'Time to meet the neighbors.') }],
      ['talk', { pic: 'counter40', who: 'jaeyoung', turns: [
        WELCOME,
        { order: '떡 네 개 주세요', goal: [['tteokbox', 4]], tiles: ['떡', '빵', '두', '네', '개', '주세요'], text: ['Дөрвөн хөршдөө\nавч өгье.', 'One each for your\nfour neighbors.'] },
        { s: '선물이에요?', wait: true }, { tell: [['Бэлэг үү?', 'Is it a gift?'], ['Шинэ байранд орсон хүн хөршүүддээ будааны бялуу өгдөг нь солонгос заншил. 이사 нь «нүүх».', 'It’s an old custom: when you move in, you share rice cakes with your neighbors. 이사 means “moving.”']] },
        { build: '이사 떡이에요', also: ['이사 선물이에요', '선물이에요'], tiles: ['이사', '선물', '떡', '빵', '이에요', '예요'], goal: [['tteokbox', 1]], text: ['Нүүдлийн бялуу\nгэж хариулаарай.', 'Tell him they’re\nmoving-in rice cakes.'] },
        { s: '만 이천 원이에요.' }, { price: 12000, opts: [1200, 10200, 12000, 20000] }, PAY(['방 있어요?', '누구 거예요?']),
        { put: [['tteokbox', 1]] }, { s: '이거 서비스예요!', wait: true }, { tell: [['Нэгийг нэмж өглөө!', 'One more, on the house!'], ['Үүнийг та өөрөө идээрэй.', 'This one is for you to eat.']] },
      ] }],
      ['spot', { pic: 'floors40', cards: DOORS, finds: [
        { who: 'solio', read: true, say: '제 방은 사 층에 있어요. 부엌 위에 있어요.', right: '402호', knock: true, gift: '삼백이 호예요. 이사 떡이에요!', text: ['Хаалган дээр нэр алга.\nУншаад, олоод тогшоорой.', 'There are no names on the doors.\nRead, then knock on one.'] },
        { who: 'yuzu', read: true, say: '제 방은 솔리오의 방 옆에 있어요. 화장실 위에 있어요.', right: '403호', knock: true },
        { who: 'bito', read: true, say: '제 방은 사백일 호예요.', right: '401호', knock: true, asks: '선물이에요?', gift: '네, 이사 떡이에요!', pass: true, give: ['«Бэлэг үү?» гэж асуулаа.\nХариулаарай.', 'They ask, “Is it a gift?”\nAnswer them.'] },
        { who: 'noya', read: true, say: '저는 부엌에 있어요.', right: '부엌', gift: '떡 드세요!', give: ['Ноя гал тогоонд байна.\nБудааны бялуугаа өгөөрэй.', 'Noya is in the kitchen.\nOffer a rice cake.'] },
      ] }],
      ['talk', { pic: 'door37', who: null, turns: [
        { knock: true, line: '똑똑', stay: 500 },
        { pick: ['누구세요?', '들어오세요', '어디 있어요?'], right: '누구세요?', text: ['Хэн нэгэн хаалга тогшиж байна!\nХэн болохыг асуугаарай.', 'Now someone’s knocking on yours!\nAsk who it is.'] },
        { line: '유주예요!', by: 'yuzu' },
        { pick: ['들어오세요', '누구세요?', '괜찮아요'], right: '들어오세요', text: ['들어오세요 нь «ороорой».\nЮжүг урьж оруулаарай.', '들어오세요 means “come in.”\nInvite Yuzu in.'] },
      ] }],
      ['talk', { pic: 'room36', who: null, keep: 'room', turns: [
        { put: [['tteokhalf', 1]], on: '책상 가운데' },
        { build: '떡 드세요', also: ['드세요', '이거 드세요'], tiles: ['떡', '이거', '창문', '드세요', '주세요'], goal: [['tteokhalf', 1]], text: ['Будааны бялуугаар\nЮжүг дайлаарай.', 'Offer Yuzu\nsome rice cake.'] },
        { put: [['kimchi', 1]], on: '책상 끝' }, { line: '맛있어요! 이거 선물이에요!', face: 'yuzu' },
      ] }],
      ['chat', { msgs: [{ who: 'mongle', text: '김치는 누구 거예요?' }], reply: { build: '유주의 선물이에요', also: ['유주의 김치예요'], tiles: ['유주', '비토', '의', '선물', '김치', '이에요', '예요'], goal: [['kimchi', 1]], text: ['Хэний бэлэг болохыг\nбичээрэй.', 'Tell Mongle\nwhose gift it is.'] }, after: [{ who: 'mongle', text: '제 떡이 없어요!' }], done: ['Дараагийн удаа\nтавыг авъя.', 'Next time,\nbuy five.'] }],
      ['finish', { says: ['떡 네 개 주세요', '이사 떡이에요', '들어오세요'] }],
    ],
    more: [
      ['night', { list: ['이사 떡이에요', '누구세요?', '들어오세요', '선물'] }],
      ['write', { word: '들어오세요', say: 'dictate' }],
      ['listen', { pic: 'counter40', id: 'd40-more', talk: [{ w: 'jaeyoung', t: '이거 선물이에요?' }, { w: 'jinhee', t: '네, 이사 떡이에요.' }, { w: 'jaeyoung', t: '몇 개 드릴까요?' }, { w: 'jinhee', t: '두 개 주세요.' }], text: ['Будааны бялууг юунд\nзориулж авч байна вэ?', 'What are the\nrice cakes for?'], opts: [['Шинэ хөршүүдэд', 'Her new neighbors'], ['Төрсөн өдөрт', 'A birthday'], ['Өөрөө идэх', 'Eating by herself'], ['Өглөөний цайнд', 'Breakfast']], right: 0 }],
      ['voice', { pic: 'door37', who: 'jinhee', talk: [{ t: '똑똑!' }, { me: true, t: '누구세요?' }, { t: '안녕하세요! 진희예요.' }, { me: true, t: '들어오세요' }, { t: '와! 창문이 있어요!' }, { me: true, t: '떡 드세요' }] }],
    ],
  },

  /* ── 41: 아주 조용해요. 시끄러운 것을 싫어하는 솔리오의 새 방을 같이 보러 간다 ── */
  41: {
    sign: '부동산', street: 6, who: 'jaeyoung', parts: [1, 3, 2, 2], mins: 7,
    words: ['부동산', '커요', '조용해요', '깨끗해요', '아주', '작아요', '좋아요'],
    says: ['방이 조용해요?', '방이 아주 조용해요', '와이파이 있어요?'],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign41', word: '부동산', text: GO_IN('Солио өрөө хайж байна.', 'Solio is looking for a room.') }],
      ['menu', { pic: 'ads41', two: true, rows: [['방이 커요', '한 달 600,000', { say: '방이 커요' }], ['방이 조용해요', '한 달 450,000', { say: '방이 조용해요' }], ['방이 깨끗해요', '한 달 350,000', { say: '방이 깨끗해요' }]], text: ['Өрөөний зарууд байна.\nБүгдийг нь дарж уншаарай.', 'Here are the rooms.\nTap each ad and read it.'],
        finds: [{ q: ['Солио чимээнд дургүй.\nАль өрөө тохирох вэ?', 'Solio can’t stand noise.\nWhich room is right?'], right: '방이 조용해요' }, { q: ['Хамгийн үнэтэй нь\nаль өрөө вэ?', 'Which room\ncosts the most?'], right: '방이 커요' }] }],
      ['listen', { pic: 'counter41', id: 'd41-room', talk: [{ w: 'jinhee', t: '방이 커요?' }, { w: 'jaeyoung', t: '네, 방이 커요. 그리고 창문도 있어요.' }, { w: 'jinhee', t: '한 달에 얼마예요?' }, { w: 'jaeyoung', t: '한 달에 육십만 원이에요.' }], text: ['Жинхи ямар өрөө\nсонирхож байна вэ?', 'What kind of room\nis Jinhee asking about?'], opts: [['Том өрөө', 'A big room'], ['Чимээгүй өрөө', 'A quiet room'], ['Цэвэрхэн өрөө', 'A clean room'], ['Жижиг өрөө', 'A small room']], right: 0 }],
      ['say', { pic: 'counter41', text: '방이 아주 조용해요', intro: READ_OUT('Зуучлагч нэг өрөөг магтлаа.', 'The agent praises a room.'), note: ['아주 нь «маш». Монгол хэл шиг\nтэмдэг нэрийн өмнө ирнэ.', '아주 means “very.”\nIt goes right before 조용해요.'] }],
      ['talk', { pic: 'counter41', who: 'jaeyoung', turns: [
        { build: '방이 조용해요?', also: ['방 조용해요?', '방이 아주 조용해요?', '방 아주 조용해요?', '조용해요?', '아주 조용해요?'], tiles: ['방', '창문', '이', '가', '아주', '조용해요?', '커요?'], text: ['Чимээгүй эсэхийг нь\nСолиогийн өмнөөс асуугаарай.', 'Ask for Solio:\nis the room quiet?'] },
        { s: '네, 아주 조용해요. 그리고 깨끗해요.', wait: true },
        { s: '방이 작아요. 창문도 작아요.', wait: true }, { tell: [['Өрөө нь ч, цонх нь ч\nжижиг юм байна', 'The room is small,\nand so is the window'], ['작아요 нь «жижиг», 커요 нь «том».', '작아요 is “small,” and 커요 is “big.”']] },
        { line: '괜찮아요. 저도 작아요!', face: 'solio' },
        { build: '와이파이 있어요?', also: ['와이파이가 있어요?'], tiles: ['와이파이', '화장실', '가', '이', '있어요?', '얼마예요?'], text: ['Солиогийн хувьд Wi-Fi чухал.\nБайгаа эсэхийг нь асуугаарай.', 'Solio only cares about one thing.\nAsk if there’s Wi-Fi.'] },
        { s: '네, 와이파이가 아주 좋아요!', wait: true }, { tell: [['Солио энэ өрөөг авлаа!', 'Solio takes the room!'], ['좋아요 нь «сайн».', '좋아요 means “it’s good.”']] },
      ] }],
      ['write', { word: '아주 조용해요', say: 'dictate' }],
      ['finish', { says: ['방이 조용해요?', '방이 아주 조용해요', '와이파이 있어요?'] }],
    ],
    more: [
      ['night', { list: ['방이 조용해요?', '커요', '작아요', '깨끗해요'] }],
      ['chat', { msgs: [{ who: 'bito', text: '솔리오의 방 커요?' }], reply: { build: '방이 아주 작아요', also: ['아주 작아요', '작아요', '방이 작아요', '솔리오의 방이 아주 작아요', '솔리오의 방이 작아요'], tiles: ['솔리오의', '방이', '아주', '작아요', '커요', '조용해요'], text: ['Солиогийн өрөө том уу?\nБитод бичээрэй.', 'Is Solio’s new room big?\nTell Bito.'] }, after: [{ who: 'solio', text: '와이파이가 아주 좋아요!' }] }],
      ['reading', { pic: 'notice21', id: 'd41-ad', rows: [['방', '작아요'], ['화장실', '깨끗해요'], ['창문', '커요'], ['한 달', '500,000']], text: ['Өөр нэг өрөөний зар.\nАль нь зөв бэ?', 'One more ad.\nWhich one is right?'], opts: [['Өрөө нь том', 'The room is big'], ['Цонх нь том', 'The window is big'], ['Цонхгүй', 'There’s no window'], ['Чимээгүй', 'It’s quiet']], right: 1 }],
      ['voice', { pic: 'counter41', who: 'jaeyoung', talk: [{ t: '어서 오세요.' }, { me: true, t: '방이 조용해요?' }, { t: '네, 아주 조용해요. 그리고 깨끗해요.' }, { me: true, t: '와이파이 있어요?' }, { t: '네, 와이파이가 아주 좋아요!' }, { me: true, t: '한 달에 얼마예요?' }, { t: '한 달에 사십오만 원이에요.' }] }],
    ],
  },

  /* ── 42: 새 말 없이. 친구들이 내 방에 모이고, 벽뿐이던 창문 앞에 초원이 걸린다 ── */
  42: {
    sign: '파티', street: 6, who: 'jinhee', parts: [1, 3, 2, 1], mins: 7,
    words: [], says: [],
    steps: [
      ['recall', { n: 5 }],
      ['sign', { pic: 'sign42', word: '파티', text: GO_IN('Өнөөдөр шинэ үг байхгүй.', 'No new words today.') }],
      ['chat', { msgs: [{ who: 'bito', text: '방이 어디 있어요?' }], reply: { build: '삼 층 부엌 옆에 있어요', also: ['부엌 옆에 있어요', '삼 층에 있어요', '방은 부엌 옆에 있어요', '방은 삼 층에 있어요', '방은 삼 층 부엌 옆에 있어요'], tiles: ['방은', '삼 층', '사 층', '부엌', '옆', '에', '있어요'], text: ['Найзууд тань ирж явна.\nӨрөөгөө зааж өгөөрэй.', 'Your friends are coming over.\nTell them where your room is.'] }, after: [{ who: 'bito', text: '똑똑!' }] }],
      ['talk', { pic: 'door37', who: null, turns: [
        { knock: true, line: '똑똑', stay: 500 },
        { pick: ['누구세요?', '괜찮아요', '어디 있어요?'], right: '누구세요?', text: ['Хаалга тогшиж байна.\nХэн болохыг асуугаарай.', 'Someone’s at the door.\nAsk who it is.'] },
        { line: '비토예요! 선물이 있어요!', face: 'bito' },
        { pick: ['들어오세요', '누구 거예요?', '여기 있어요'], right: '들어오세요', text: ['Битог урьж оруулаарай.', 'Invite Bito in.'] },
      ] }],
      ['spot', { pic: 'friends42', done: [['Дөрвөн найз ирчихжээ!', 'Four friends are here!'], ['Монгль анхнаасаа эндээ байжээ.', 'Mongle was here all along.']], finds: [
        { who: 'bito', read: true, face: false, say: '저는 침대 위에 있어요.', right: '비토', text: ['Хэн хэлснийг таагаарай.\nУншаад дараарай.', 'Guess who said it.\nRead, then tap.'] },
        { who: 'noya', read: true, face: false, say: '저는 창문 앞에 있어요.', right: '노야', text: NEXT_WHO },
        { who: 'solio', read: true, face: false, say: '저는 책상 위에 있어요.', right: '솔리오', text: NEXT_WHO },
        { who: 'mongle', read: true, face: false, say: '저는 가방 안에 있어요!', right: '몽글', text: NEXT_WHO },
      ] }],
      ['talk', { pic: 'friends42', who: null, turns: [
        { build: '유주는 의자 뒤에 있어요', also: ['의자 뒤에 있어요', '유주는 뒤에 있어요', '뒤에 있어요'], tiles: ['유주는', '의자', '세탁기', '앞', '뒤', '에', '있어요'], text: ['Нэг найз дутуу байна.\nЮжү хаана байна вэ?', 'One friend is missing.\nWhere’s Yuzu?'] },
        { line: '이거 선물이에요!', face: 'bito' },
        { put: [['steppe', 1]], on: '선물', stay: 1100 },
        { build: '누구의 선물이에요?', also: ['이거 누구의 선물이에요?'], tiles: ['이거', '누구', '의', '선물이에요?', '어디 있어요?'], text: ['Хэний бэлэг болохыг\nасуугаарай.', 'Ask whose gift it is.'] },
        { line: '몽글의 선물이에요!', face: 'bito' },
        { pic: 'window42' },
        { build: '창문에 몽골이 있어요', also: ['몽골이 창문에 있어요', '몽골이 있어요'], tiles: ['창문', '의자', '에', '몽골이', '있어요', '없어요'], text: ['Монгль хананд зураг өлгөжээ.\nЦонхонд тань одоо юу байна вэ?', 'Mongle hung it on the wall.\nWhat’s in your window now?'] },
        { tell: [['Энэ чинь 집들이!', 'This is a 집들이!'], ['Шинэ байрандаа найзуудаа урьдаг үдэшлэгийг солонгосчууд ингэж нэрлэдэг.', 'That’s what Koreans call a housewarming party.']] },
      ] }],
      ['finish', { says: ['방에 침대하고 책상이 있어요', '부엌 옆에 있어요', '유주는 의자 뒤에 있어요'] }],
    ],
    // TOPIK I에서 같은 꼴: 듣기 7~10번(어디인지), 읽기 40~42번(글과 다른 것). 문항은 이 거리에서 배운 말로 새로 썼다(기출 문항, 지문, 음원을 쓰지 않았다)
    more: [
      ['night', { list: ['이거 누구 거예요?', '열쇠는 방 안에 있어요', '들어오세요', '방이 아주 조용해요'] }],
      ['quiz', { items: [
        { id: 'd42-l1', topik: [7, 10], talk: [{ w: 'jinhee', t: '방 있어요?' }, { w: 'jaeyoung', t: '네, 있어요. 방이 커요. 그리고 조용해요.' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['떡집', '부동산', '화장실', '서점'], right: 1 },
        { id: 'd42-r1', topik: [40, 42], pic: 'floors36', rows: [['4층', '고시원'], ['3층', '고시원'], ['2층', '서점'], ['1층', '편의점']], text: ['Самбартай таарахгүй нь аль вэ?', 'Which one doesn’t match the sign?'], opts: ['서점은 이 층에 있어요.', '편의점은 일 층에 있어요.', '고시원은 삼 층에 있어요.', '서점은 사 층에 있어요.'], right: 3 },
      ] }],
      ['voice', { pic: 'door37', who: 'jinhee', talk: [{ t: '방이 어디 있어요?' }, { me: true, t: '부엌 옆에 있어요' }, { t: '똑똑!' }, { me: true, t: '누구세요?' }, { t: '진희예요. 이거 선물이에요!' }, { me: true, t: '들어오세요' }] }],
    ],
  },
};
