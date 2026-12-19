// 미리 서울 — 둘째 거리, 카페 골목: Day 8 ~ Day 14 (2026-12-15)
//
// 하루에 말 하나가 붙는다. 가리키기 → 무엇 → 몇 잔 → 얼마 → 여기서, 가져가요 → 친구 것까지 → 혼자.
// 하루의 차례: 아침 길(recall) → 장면 → 숙제(write, serve, listen, chat) → 밤 정리(night) → 오늘 할 수 있게 된 말(finish)
// 걸음의 꼴은 street-steps.mjs, 그림과 물건과 뜻표는 street-days.mjs에 있다. 글은 [몽골어, 영어]로 적는다.
// 이 파일은 자료뿐이라 아무것도 부르지 않는다. parts는 맨 위 줄의 칸(아침 길 | 장면 앞 | 장면 뒤 | 숙제 | 밤)마다 걸음이 몇인지다.

const HELLO = { s: '안녕하세요' };

/* ── 이 거리에서 처음 만나는 말의 뜻 ── */
// 「물 주세요」처럼 조각으로 짓는 주문과 「삼천 원이에요」 같은 값은 street-days.mjs가 뜻을 지어 낸다. 여기에는 그렇게 나오지 않는 말만 적는다
export const CAFE_MEAN = {
  // Day 8
  안녕하세요: ['сайн байна уу', 'hello'], 이거: ['энэ', 'this one'], 주세요: ['өгнө үү', 'please give me'], '이거 주세요': ['Үүнийг авъя.', 'This one, please.'], '이거요?': ['Энэ үү?', 'This one?'],
  아니요: ['үгүй', 'no'], 감사합니다: ['баярлалаа', 'thank you'], '네?': ['Юу гэсэн бэ?', 'Sorry?'], '네!': ['За!', 'Sure!'], '네, 이거요.': ['За, үүнийг авъя.', 'Sure, this one.'], '샌드위치?': ['Сэндвич үү?', 'A sandwich?'], '빵?': ['Талх уу?', 'Bread?'],
  // Day 9
  아이스: ['мөстэй', 'iced'], 따뜻한: ['халуун', 'hot'],
  '따뜻한 아메리카노요?': ['Халуун американо юу?', 'A hot americano?'], '아, 아이스요!': ['Өө, мөстэй!', 'Oh, iced!'], '아이스요?': ['Мөстэй юү?', 'Iced?'],
  '아니요, 아이스 아메리카노 주세요': ['Үгүй, мөстэй американо авъя.', 'No, an iced americano, please.'], '아니요, 따뜻한 라테 주세요': ['Үгүй, халуун латте авъя.', 'No, a hot latte, please.'], '커피? 주스?': ['Кофе юу? Жүүс үү?', 'Coffee? Juice?'],
  // Day 10
  하나: ['нэг', 'one'], 셋: ['гурав', 'three'], 넷: ['дөрөв', 'four'], 잔: ['аяга', 'cup'], 개: ['ширхэг', 'piece'],
  '한 잔': ['нэг аяга', 'one cup'], '두 잔': ['хоёр аяга', 'two cups'], '세 잔': ['гурван аяга', 'three cups'], '네 잔': ['дөрвөн аяга', 'four cups'],
  '한 개': ['нэг ширхэг', 'one (piece)'], '두 개': ['хоёр ширхэг', 'two (pieces)'], '세 개': ['гурван ширхэг', 'three (pieces)'],
  // Day 11
  '이거 얼마예요?': ['Энэ ямар үнэтэй вэ?', 'How much is this?'], '두 개 주세요': ['Хоёрыг авъя.', 'Two, please.'], '얼마예요?': ['Ямар үнэтэй вэ?', 'How much is it?'], 얼마예요: ['ямар үнэтэй вэ', 'how much is it'], 카드: ['карт', 'card'], 천: ['мянга', 'thousand'], 원: ['вон', 'won'],
  '카드예요?': ['Картаар уу?', 'By card?'], 카드예요: ['Картаар.', 'By card.'], '네, 카드예요': ['Тийм, картаар.', 'Yes, by card.'], '네, 카드예요.': ['Тийм, картаар.', 'Yes, by card.'], '빵 얼마예요?': ['Талх ямар үнэтэй вэ?', 'How much is the bread?'],
  // Day 12
  '여기서 드세요?': ['Энд идэх үү?', 'For here?'], 포장이에요: ['Авч явна.', 'To go, please.'], '아니요, 포장이에요': ['Үгүй, авч явна.', 'No, to go.'], '아니요, 포장이에요.': ['Үгүй, авч явна.', 'No, to go.'],
  '포장이에요!': ['Авч явна!', 'To go!'], '물은 셀프': ['Усаа өөрөө авна', 'Water: help yourself'],
  // Day 13
  그리고: ['бас', 'and'], 만: ['арван мянга', 'ten thousand'], '케이크 하나': ['нэг бялуу', 'one cake'], '초코 케이크요?': ['Шоколадтай бялуу юу?', 'Chocolate cake?'], '아니요, 치즈 케이크 주세요': ['Үгүй, бяслагтай бялуу авъя.', 'No, cheesecake, please.'],
  // Day 14
  '한강 카페': ['Хан мөрний кафе', 'Hangang café'], '한강 카페예요': ['Хан мөрний кафед байна.', 'I’m at the Hangang café.'],
};
// 부르는 소리가 글자와 달라지는 말(받침이 넘어가거나 닮아 가는 것)
export const CAFE_SAID = { 감사합니다: '감사함니다', 따뜻한: '따뜨탄' };

const CASE8 = ['cream', 'cake', 'sandwich'], BAKERY = ['bread', 'cream', 'sandwich', 'cake'], TAGS = [2000, 3000, 4000, 5000];

export const CAFE = {
  /* ── 8: 이름을 몰라도 가리키면 된다 ── */
  8: {
    sign: '카페', street: 2, who: 'jinhee', parts: [1, 8, 5, 4, 2],
    words: ['안녕하세요', '이거', '주세요', '네', '아니요', '감사합니다'],
    says: ['안녕하세요', '이거 주세요', '감사합니다'],
    steps: [
      ['recall', { n: 8 }],
      ['sign', { pic: 'sign8', word: '카페' }],
      ['say', { pic: 'counter8', who: 'jinhee', text: '안녕하세요', note: ['Хэнтэй ч ингэж мэндэлнэ.\n안녕 бол найзууддаа хэлэх үг.', 'Say it to anyone.\n안녕 is for friends.'] }],
      ['talk', { pic: 'case8', who: 'jinhee', shelf: CASE8, turns: [
        HELLO, { pick: ['안녕하세요', '네', '왜?'], right: '안녕하세요', text: ['Хариу мэндлээрэй.', 'Say hello back.'] },
        { clear: true }, { tap: 'learn', text: ['Нэрийг нь мэдэхгүй байсан ч болно.\nХүссэнээ заагаарай.', 'You don’t need its name.\nPoint at the one you want.'] },
      ] }],
      ['say', { pic: 'case8', text: '이거 주세요', shelf: CASE8, note: ['«주세요» гэвэл юуг ч\nэелдгээр гуйж болно.', 'Add 주세요 and you can ask\nfor anything, politely.'] }],
      ['talk', { pic: 'case8', who: 'jinhee', shelf: CASE8, turns: [
        { tap: 'again', text: ['Аль нь вэ? Заагаарай.', 'Which one? Point.'] }, { order: '이거 주세요', goal: 'point', tiles: ['이거', '네', '주세요', '아니요'] }, { clear: true },
        { tap: 'again', text: ['Одоо өөр нэгийг заагаарай.', 'Now point at another one.'] }, { order: '이거 주세요', goal: 'point', tiles: ['주세요', '안녕하세요', '이거', '네'] },
      ] }],
      ['frame', { chunks: ['이거', '주세요'], gloss: [['энэ', 'this one'], ['өгнө үү', 'please give']], whole: ['Үүнийг авъя.', 'This one, please.'], note: [['Үгийн дараалал нь\nмонгол хэлтэй адилхан.', 'The asking part always\ncomes last.'], ''], swap: { at: 0, words: ['물', '빵', '커피', '콜라', '주스', '김밥'] } }],
      ['talk', { pic: 'counter8', who: 'jinhee', turns: [
        HELLO, { order: '물 주세요', goal: [['water', 1]], tiles: ['빵', '물', '주세요', '커피'] },
        { order: '커피 주세요', goal: [['hotame', 1]], tiles: ['주세요', '콜라', '커피', '물'] },
        { free: true, tiles: ['물', '빵', '커피', '콜라', '주스', '주세요'] },
      ] }],
      ['rest', { left: 14 }],
      ['say', { pic: 'case8', who: 'jinhee', text: '이거요?', shelf: CASE8, note: ['Ард нь 요 залгавал\nасуулт ч эелдэг болно.', 'A 요 at the end keeps\nyour question polite.'] }],
      ['talk', { pic: 'case8', who: 'jinhee', shelf: CASE8, turns: [{ yn: ['cake', 'cream', 'sandwich'], want: 'sandwich' }, { clear: true }, { yn: ['sandwich', 'cream'], want: 'cream' }] }],
      ['say', { pic: 'counter8', text: '감사합니다', note: ['Бичихдээ 합니다,\nхэлэхдээ «хамнида».', 'Written 합니다,\nsaid “hamnida”.'] }],
      ['talk', { pic: 'case8', who: 'jinhee', shelf: CASE8, turns: [
        HELLO, { pick: ['감사합니다', '안녕하세요', '아니요'], right: '안녕하세요', text: ['Бүгдийг өөрөө хэлээрэй.', 'Now the whole thing, on your own.'] },
        { tap: 'again', text: ['Хүссэнээ заагаарай.', 'Point at the one you want.'] }, { order: '이거 주세요', goal: 'point', tiles: ['네', '주세요', '감사합니다', '이거'], stay: true },
        { s: '네, 이거요.' }, { pick: ['감사합니다', '안녕하세요', '이거요?'], right: '감사합니다', text: ['Захиалга бэлэн.\nЮу гэж хэлэх вэ?', 'Here it is.\nWhat do you say?'] },
      ] }],
      ['voice', { pic: 'counter8', who: 'jinhee', talk: [{ t: '안녕하세요' }, { me: true, t: '안녕하세요' }, { me: true, t: '이거 주세요' }, { t: '네, 이거요.' }, { me: true, t: '감사합니다' }] }],
      ['write', { word: '주세요', say: 'dictate' }],
      ['write', { word: '감사합니다', say: 'dictate' }],
      ['serve', { pic: 'counter8', shelf: ['water', 'bread', 'hotame', 'cola', 'straw', 'sandwich'], rounds: [['jaeyoung', '물 주세요', [['water', 1]]], ['jinhee', '빵 주세요', [['bread', 1]]], ['beomsu', '콜라 주세요', [['cola', 1]]], ['jinhee', '샌드위치 주세요', [['sandwich', 1]]], ['jaeyoung', '커피 주세요', [['hotame', 1]]]] }],
      ['chat', { msgs: [{ who: 'noya', text: '안녕' }, { who: 'noya', text: '빵? 샌드위치?' }], reply: { build: '샌드위치 주세요', also: ['빵 주세요'], tiles: ['빵', '주세요', '샌드위치', '안녕'], text: ['Ноя кафед байна.\nЮу авахаа хэлээрэй.', 'Noya is at the café.\nSay what you want.'] }, after: [{ who: 'noya', text: '응' }] }],
      ['night', { list: ['안녕하세요', '이거 주세요', '감사합니다', '네', '아니요', '물 주세요', '이거', '커피 주세요'] }],
      ['finish', { says: ['안녕하세요', '이거 주세요', '감사합니다'] }],
    ],
  },

  /* ── 9: 무엇을, 차갑게 또는 따뜻하게. 점원이 잘못 알아들으면 고쳐 말한다 ── */
  9: {
    sign: '커피', street: 2, who: 'jaeyoung', parts: [1, 8, 2, 5, 2],
    words: ['아메리카노', '라테', '아이스', '따뜻한', '아아'],
    says: ['아이스 아메리카노 주세요', '따뜻한 라테 주세요', '아아 주세요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign9', word: '커피' }],
      ['menu', { pic: 'menu9', rows: [['아메리카노'], ['라테'], ['주스'], ['콜라'], ['물']], text: ['Цэсийг уншаад\nмөр бүр дээр дараарай.', 'Read the menu.\nTap each line.'],
        finds: [{ q: ['Сүүтэй кофе аль нь вэ?', 'Which coffee has milk?'], right: '라테' }, { q: ['Сүүгүй кофе аль нь вэ?', 'Which coffee has no milk?'], right: '아메리카노' }] }],
      ['meet', { pic: 'counter9', words: [['아이스', 'iceame'], ['따뜻한', 'hotame']], done: [['Бичихдээ 따뜻한,\nхэлэхдээ «ддаддытан».', 'Written 따뜻한,\nsaid “ttatteutan”.'], '', '따뜻한'] }],
      ['frame', { chunks: ['아이스', '아메리카노', '주세요'], gloss: [['мөстэй', 'iced'], ['американо', 'americano'], ['өгнө үү', 'please give']], whole: ['Мөстэй американо авъя.', 'An iced americano, please.'], note: [['Мөстэй юү, халуун уу гэдгээ\nхамгийн түрүүнд хэлнэ.', 'Iced or hot\nalways comes first.'], ''],
        swap: [{ at: 0, words: ['따뜻한', '아이스'] }, { at: 1, words: ['라테', '커피', '아메리카노'] }] }],
      ['talk', { pic: 'counter9', who: 'jaeyoung', turns: [
        HELLO, { order: '아이스 아메리카노 주세요', goal: [['iceame', 1]], tiles: ['아메리카노', '주세요', '아이스', '따뜻한'] },
        { order: '따뜻한 라테 주세요', goal: [['hotlatte', 1]], tiles: ['아이스', '라테', '따뜻한', '아메리카노', '주세요'] },
        { order: '아이스 라테 주세요', goal: [['icelatte', 1]], tiles: ['주세요', '따뜻한', '라테', '아이스', '주스'] },
      ] }],
      ['talk', { pic: 'counter9', who: 'jaeyoung', turns: [
        { build: '아이스 아메리카노 주세요', goal: [['iceame', 1]], tiles: ['따뜻한', '아이스', '아메리카노', '주세요'], text: ['Үүнийг захиалаарай.', 'Order this.'] },
        { put: [['hotame', 1]], stay: 420 }, { s: '따뜻한 아메리카노요?' }, { pick: ['네', '아니요', '감사합니다'], right: '아니요', text: ['Халуун уу гэж асуулаа.\nТа мөстэйг захиалсан.', 'Hot? That’s not\nwhat you ordered.'] },
        { build: '아니요, 아이스 아메리카노 주세요', goal: [['iceame', 1]], tiles: ['네,', '아이스', '아니요,', '따뜻한', '아메리카노', '주세요'], text: ['Захиалгаа дахин\nтодорхой хэлээрэй.', 'Now say it again,\nclearly.'] },
        { s: '아, 아이스요!', wait: true }, { put: [['iceame', 1]], stay: 900 },
      ] }],
      ['say', { pic: 'counter9', text: '아아 주세요', word: '아아', ob: [['iceame', 1]], intro: ['Кафед өдөр бүр\nсонсогддог үг. Уншаарай.', 'You’ll hear this one at every café.\nRead it out loud.'], note: ['«아이스 아메리카노» гэсэн үгийн товчлол.\nИнгэж хэлбэл солонгос хүн шиг сонсогдоно.', 'Short for 아이스 아메리카노.\nSay it and you’ll sound like a local.'] }],
      ['rest', { left: 14 }],
      ['talk', { pic: 'counter9', who: 'jaeyoung', turns: [
        HELLO, { free: true, save: 'drink', tiles: ['아이스', '따뜻한', '아메리카노', '라테', '주스', '물', '주세요'], text: ['Та юу уух вэ?\nЗахиалаарай.', 'What would you like?\nOrder it.'], stay: true },
        { pick: ['이거요?', '감사합니다', '아니요'], right: '감사합니다', text: ['Уух юм тань бэлэн.\nЮу гэж хэлэх вэ?', 'Here’s your drink.\nWhat do you say?'] },
      ] }],
      ['voice', { pic: 'counter9', who: 'jaeyoung', talk: [{ t: '안녕하세요' }, { me: true, t: '아이스 아메리카노 주세요' }, { t: '따뜻한 아메리카노요?' }, { me: true, t: '아니요, 아이스 아메리카노 주세요' }, { me: true, t: '감사합니다' }] }],
      ['write', { word: '아이스', say: 'dictate' }],
      ['write', { word: '따뜻한', say: 'dictate' }],
      ['serve', { pic: 'counter9', shelf: ['iceame', 'hotame', 'icelatte', 'hotlatte', 'straw', 'water'], rounds: [['jinhee', '아이스 라테 주세요', [['icelatte', 1]]], ['beomsu', '따뜻한 아메리카노 주세요', [['hotame', 1]]], ['jaeyoung', '주스 주세요', [['straw', 1]]], ['jinhee', '아아 주세요', [['iceame', 1]]], ['beomsu', '따뜻한 라테 주세요', [['hotlatte', 1]]]] }],
      ['listen', { pic: 'counter9', id: 'd9-latte', talk: [{ w: 'jinhee', t: '라테 주세요' }, { w: 'jaeyoung', t: '아이스요?' }, { w: 'jinhee', t: '아니요, 따뜻한 라테 주세요' }], text: ['Үйлчлүүлэгч эцэст нь\nюу авах вэ?', 'What does the customer\nend up with?'], opts: [[['icelatte', 1]], [['hotlatte', 1]], [['iceame', 1]], [['hotame', 1]]], right: 1 }],
      ['chat', { msgs: [{ who: 'bito', text: '안녕!' }, { who: 'bito', text: '커피? 주스?' }], reply: { free: true, build: '커피 주세요', tiles: ['커피', '주스', '아이스', '따뜻한', '주세요'], text: ['Бито уух юм авч өгнө гэнэ.\nЮу уухаа бичээрэй.', 'Bito is buying.\nText back what you want.'] }, after: [{ who: 'bito', text: '응!' }] }],
      ['night', { list: ['아이스 아메리카노 주세요', '따뜻한 라테 주세요', '아이스', '따뜻한', '아아', '아메리카노', '아니요', '이거 주세요'] }],
      ['finish', { says: ['아이스 아메리카노 주세요', '따뜻한 라테 주세요', '아아 주세요'] }],
    ],
  },

  /* ── 10: 몇 잔. 「빵 두 잔」이라고 하면 빵이 잔에 담겨 나온다 ── */
  10: {
    sign: '주스', street: 2, who: 'jinhee', parts: [1, 8, 3, 5, 2],
    words: ['하나', '셋', '넷', '한 잔', '두 잔', '세 잔', '네 잔', '두 개', '세 개'],
    says: ['망고 주스 두 잔 주세요', '빵 두 개 주세요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign10', word: '주스' }],
      ['meet', { pic: 'counter10', words: [['딸기 주스', 'straw'], ['망고 주스', 'mango'], ['키위 주스', 'kiwi']], text: ['Гурвууланг нь уншиж чадна.\nДарж үзээрэй.', 'You can already read all three.\nTap them.'] }],
      ['count', { pic: 'counter10', ob: 'mango', first: ['하나', '둘', '셋', '넷'], then: ['한 잔', '두 잔', '세 잔', '네 잔'], note: ['Ард нь 잔 («аяга») орвол\nтоог өөрөөр хэлнэ. Дахин тоолоорой.', '잔 means “cup.” Before it,\nthe numbers change. Count again.'] }],
      ['frame', { chunks: ['망고 주스', '두 잔', '주세요'], gloss: [['мангоны жүүс', 'mango juice'], ['хоёр аяга', 'two cups'], ['өгнө үү', 'please give']], whole: ['Хоёр аяга мангоны жүүс авъя.', 'Two mango juices, please.'], note: [['Монгол хэлэнд тоо нь урдаа,\nсолонгос хэлэнд ардаа орно.', 'In English the number comes first.\nIn Korean it comes after.'], ''], swap: { at: 1, words: ['한 잔', '세 잔', '네 잔', '두 잔'] } }],
      ['talk', { pic: 'counter10', who: 'jinhee', turns: [
        HELLO, { order: '망고 주스 두 잔 주세요', goal: [['mango', 2]], tiles: ['두 잔', '주세요', '망고 주스', '한 잔'] },
        { order: '딸기 주스 세 잔 주세요', goal: [['straw', 3]], tiles: ['세', '딸기 주스', '두', '잔', '주세요'] },
        { order: '키위 주스 한 잔 주세요', goal: [['kiwi', 1]], tiles: ['네', '잔', '키위 주스', '주세요', '한', '망고 주스'] },
      ] }],
      ['say', { pic: 'counter10', text: '빵 두 개 주세요', ob: [['bread', 2]], note: ['개 нь «нохой» гэсэн үг.\nГэхдээ тооны ард «ширхэг» болно.', '개 means “dog.” After a number,\nit counts things.'] }],
      ['talk', { pic: 'counter10', who: 'jinhee', turns: [
        { line: '빵 두 잔 주세요', put: [['breadcup', 2]] }, { order: '빵 두 개 주세요', goal: [['bread', 2]], tiles: ['빵', '두', '잔', '개', '주세요'], text: ['Бито 빵 두 잔 гэжээ.\nЗасаж захиалаарай.', 'Bito asked for 빵 두 잔.\nFix the order.'] },
      ] }],
      ['rest', { left: 13 }],
      ['talk', { pic: 'counter10', who: 'jinhee', turns: [
        HELLO, { order: '크림빵 세 개 주세요', goal: [['cream', 3]], tiles: ['잔', '세', '크림빵', '개', '두', '주세요'] },
        { order: '샌드위치 하나 주세요', goal: [['sandwich', 1]], tiles: ['하나', '샌드위치', '주세요', '둘', '빵'] },
        { free: true, save: 'juice', tiles: ['딸기 주스', '망고 주스', '키위 주스', '한 잔', '두 잔', '주세요'], text: ['Одоо найздаа ч бас\nавч өгөөрэй.', 'Now get some\nfor a friend, too.'] },
      ] }],
      ['reading', { pic: 'aboard', id: 'd10-oneplusone', rows: [['딸기 주스', '', { mid: true, color: '#F7C948' }], ['한 잔', '', { mid: true }], ['+', '', { mid: true }], ['한 잔', '', { mid: true }]], text: ['Нэг аяга авбал\nхэдэн аяга өгөх вэ?', 'Buy one cup.\nHow many do you get?'], opts: [['Нэг', 'One'], ['Хоёр', 'Two'], ['Гурав', 'Three'], ['Дөрөв', 'Four']], right: 1, done: [['Дэлгүүрт 1+1 гэж бичсэн нь\nяг ийм утгатай.', 'In shops you’ll see 1+1.\nIt means the same thing.'], ''] }],
      ['voice', { pic: 'counter10', who: 'jinhee', talk: [{ t: '안녕하세요' }, { me: true, t: '망고 주스 두 잔 주세요' }, { me: true, t: '빵 두 개 주세요' }, { t: '네!' }, { me: true, t: '감사합니다' }] }],
      ['write', { word: '하나', say: 'dictate' }],
      ['write', { word: '두 잔', say: 'dictate' }],
      ['serve', { pic: 'counter10', shelf: ['straw', 'mango', 'kiwi', 'bread', 'cream', 'water'], rounds: [['beomsu', '망고 주스 두 잔 주세요', [['mango', 2]]], ['jinhee', '빵 세 개 주세요', [['bread', 3]]], ['jaeyoung', '물 한 잔 주세요', [['water', 1]]], ['jinhee', '딸기 주스 네 잔 주세요', [['straw', 4]]], ['beomsu', '크림빵 하나 주세요', [['cream', 1]]]] }],
      ['listen', { pic: 'counter10', id: 'd10-tray', talk: [{ w: 'jaeyoung', t: '딸기 주스 한 잔, 망고 주스 두 잔 주세요' }, { w: 'jinhee', t: '네!' }], text: ['Тавиур дээр юу тавих вэ?', 'What goes on the tray?'], opts: [[['straw', 2], ['mango', 1]], [['straw', 1], ['mango', 2]], [['straw', 1], ['mango', 1]], [['straw', 2], ['mango', 2]]], right: 1 }],
      ['chat', { msgs: [{ who: 'noya', text: '딸기 주스 한 잔' }, { who: 'bito', text: '망고 주스 두 잔!' }, { who: 'noya', text: '딸기 주스 두 잔' }], asks: [{ id: 'd10-chat', text: ['Ноя бодлоо өөрчилжээ.\nТэгвэл аль нь зөв бэ?', 'Noya changed the order.\nWhich one is right now?'], opts: [[['straw', 1], ['mango', 2]], [['straw', 2], ['mango', 2]], [['straw', 2], ['mango', 1]], [['straw', 1], ['mango', 1]]], right: 1 }],
        reply: { build: '빵 세 개 주세요', goal: [['bread', 3]], tiles: ['세', '빵', '개', '잔', '주세요'], text: ['Бито талхны дэлгүүрт байна.\nҮүнийг захиалаарай.', 'Bito is at the bakery.\nAsk for these.'] }, after: [{ who: 'bito', text: '응!' }] }],
      ['night', { list: ['하나', '셋', '넷', '두 잔', '세 개', '망고 주스 두 잔 주세요', '빵 두 개 주세요', '아이스 라테 한 잔 주세요'] }],
      ['finish', { says: ['망고 주스 두 잔 주세요', '빵 두 개 주세요', '샌드위치 하나 주세요'] }],
    ],
  },

  /* ── 11: 얼마예요. 빈 값표를 채우고, 값을 답하는 쪽에도 서 본다 ── */
  11: {
    sign: '빵집', street: 2, who: 'beomsu', parts: [1, 7, 3, 5, 2],
    words: ['이거 얼마예요?', '카드', '천', '원'],
    says: ['이거 얼마예요?', '사천 원이에요', '네, 카드예요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign11', word: '빵집' }],
      ['digits', { pic: 'terminal', keys: [2, 3, 4, 5], rounds: 5, text: ['Үнэ хэлэх тоо нь өөр байдаг.\nТовч бүрийг дарж сонсоорой.', 'Prices use a second set of numbers.\nTap each key and listen.'] }],
      ['cards', { pic: 'counter11', shelf: BAKERY, cards: TAGS, rounds: 4, done: [['천 нь «мянга» гэсэн үг.\nУрд нь тоогоо хэлээрэй.', '천 is “thousand.”\nSay the number before it.'], ''] }],
      ['say', { pic: 'counter11', shelf: BAKERY, text: '이거 얼마예요?', note: ['Заагаад ингэж асуугаарай.\nХаана ч болно.', 'Point and ask.\nIt works anywhere.'] }],
      ['asks', { pic: 'counter11', who: 'beomsu', shelf: ['cream', 'cake', 'bread', 'sandwich'], prices: [3000, 5000, 2000, 4000], rounds: 3 }],
      ['ending', { pair: ['이에요', '예요'], rule: { show: [['빵', '이에요'], ['카드', '예요']], text: ['Гийгүүлэгчээр төгсвөл 이에요,\nэгшгээр төгсвөл 예요 гэж хэлнэ.', 'With a bottom letter: 이에요.\nWithout one: 예요.'] },
        items: [['커피', '예요', ['Энэ бол кофе.', 'It’s coffee.']], ['물', '이에요', ['Энэ бол ус.', 'It’s water.']], ['주스', '예요', ['Энэ бол жүүс.', 'It’s juice.']], ['삼천 원', '이에요', ['3,000 вон.', 'It’s 3,000 won.']]] }],
      ['rest', { left: 13 }],
      ['talk', { pic: 'counter11', who: 'beomsu', shelf: BAKERY, prices: TAGS, turns: [
        HELLO, { order: '빵 두 개 주세요', goal: [['bread', 2]], tiles: ['두', '빵', '크림빵', '개', '주세요'], stay: true }, { pick: ['얼마예요?', '이거요?', '감사합니다'], right: '얼마예요?', text: ['Үнийг нь мэдмээр байна.\nЮу гэж хэлэх вэ?', 'You want to know the price.\nWhat do you say?'] },
        { s: '사천 원이에요.' }, { price: 4000 }, { s: '카드예요?' }, { pick: ['아니요', '네, 카드예요', '이거 주세요'], right: '네, 카드예요', goal: [['card', 1]], text: ['Та картаар төлнө.', 'You’re paying by card.'] },
        { put: [['card', 1], ['bread', 2]], stay: 500 }, { s: '감사합니다' }, { pick: ['얼마예요?', '네?', '감사합니다'], right: '감사합니다', text: ['Талхаа авлаа.\nЮу гэж хэлэх вэ?', 'You have your bread.\nWhat do you say?'] },
      ] }],
      ['reading', { pic: 'receipt', id: 'd11-receipt', tapRow: true, rows: [['빵집', '', { mid: true, big: 1.3 }], ['빵 두 개', '4,000'], ['케이크 하나', '5,000'], ['물 한 잔', '1,000']], text: ['Та «빵 두 개», «물 한 잔» авсан.\nАль мөр нь илүүдсэн бэ?', 'You got 빵 두 개 and 물 한 잔.\nWhich line shouldn’t be there?'], right: 2 }],
      ['voice', { pic: 'counter11', who: 'beomsu', talk: [{ me: true, t: '이거 얼마예요?' }, { t: '사천 원이에요.' }, { me: true, t: '두 개 주세요' }, { t: '카드예요?' }, { me: true, t: '네, 카드예요' }] }],
      ['write', { word: '얼마예요', say: 'dictate' }],
      ['write', { word: '사천 원', say: 'dictate' }],
      ['talk', { pic: 'counter11', who: 'jinhee', shelf: BAKERY, prices: TAGS, turns: [
        { tell: [['Та одоо талхны дэлгүүрийн\nажилтан боллоо.', 'Now you’re the one\nbehind the counter.'], ''] },
        { s: '이거 얼마예요?', at: 'cream' }, { build: '삼천 원이에요', tiles: ['이천 원', '삼천 원', '오천 원', '이에요', '예요'], text: ['Шошгыг хараад\nүнийг нь хэлээрэй.', 'Check the tag\nand say the price.'] },
        { who: 'jaeyoung' }, { s: '이거 얼마예요?', at: 'cake' }, { build: '오천 원이에요', tiles: ['예요', '사천 원', '오천 원', '이에요', '삼천 원'], text: ['Шошгыг хараад\nүнийг нь хэлээрэй.', 'Check the tag\nand say the price.'] },
        { who: 'jinhee' }, { s: '이거 얼마예요?', at: 'sandwich' }, { build: '사천 원이에요', tiles: ['사천 원', '이에요', '이천 원', '예요', '오천 원'], text: ['Шошгыг хараад\nүнийг нь хэлээрэй.', 'Check the tag\nand say the price.'] },
      ] }],
      ['listen', { pic: 'counter11', id: 'd11-total', talk: [{ w: 'jinhee', t: '이거 얼마예요?' }, { w: 'beomsu', t: '삼천 원이에요.' }, { w: 'jinhee', t: '두 개 주세요' }], text: ['Нийт хэдэн вон төлөх вэ?', 'How much is it altogether?'], opts: ['2,000', '3,000', '5,000', '6,000'], right: 3 }],
      ['chat', { msgs: [{ who: 'yuzu', text: '빵 얼마예요?' }], reply: { build: '이천 원이에요', tiles: ['이천 원', '삼천 원', '이에요', '예요', '주세요'], text: ['Шошгон дээр 2,000 гэжээ.\nЮжүд хариулаарай.', 'The tag says 2,000.\nAnswer Yuzu.'] }, after: [{ who: 'yuzu', text: '네 개 주세요' }] }],
      ['night', { list: ['이거 얼마예요?', '이천 원이에요', '오천 원이에요', '네, 카드예요', '카드', '천', '두 개 주세요', '넷'] }],
      ['finish', { says: ['이거 얼마예요?', '사천 원이에요', '네, 카드예요'] }],
    ],
  },

  /* ── 12: 여기서, 가져가요. 빠진 것을 달라고 하고, 내 번호를 알아듣는다 ── */
  12: {
    sign: '버거', street: 2, who: 'jaeyoung', parts: [1, 8, 5, 5, 2],
    words: ['여기서 드세요?', '포장이에요', '빨대', '휴지', '영수증'],
    says: ['버거 하나, 콜라 하나 주세요', '포장이에요', '영수증 주세요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign12', word: '버거' }],
      ['talk', { pic: 'counter12', who: 'jaeyoung', turns: [
        HELLO, { order: '버거 하나 콜라 하나 주세요', goal: [['burger', 1], ['cola', 1]], tiles: ['하나', '버거', '주세요', '콜라', '하나'], text: ['Хоёр зүйлийг нэг дор\nзахиалаарай.', 'Order both\nat once.'] },
        { order: '버거 두 개 콜라 두 잔 주세요', goal: [['burger', 2], ['cola', 2]], tiles: ['두 잔', '콜라', '두 개', '버거', '주세요'], text: ['Найздаа ч бас аваарай.', 'Get the same for a friend.'] },
      ] }],
      ['say', { pic: 'counter12', who: 'jaeyoung', text: '여기서 드세요?', note: ['Захиалсны дараа\nингэж асууна.', 'They’ll ask this\nafter you order.'] }],
      ['say', { pic: 'counter12', text: '포장이에요', ob: [['bag', 1]], note: ['Ингэвэл уутанд\nхийж өгнө.', 'Say it and it goes\nin a bag.'] }],
      ['talk', { pic: 'counter12', who: 'jaeyoung', turns: [
        { s: '여기서 드세요?' }, { pick: ['네', '아니요, 포장이에요', '이거 주세요'], right: '아니요, 포장이에요', goal: [['bag', 1]], text: ['Та авч явна.', 'You’re taking it with you.'] }, { put: [['bag', 1]], stay: 900 }, { clear: true },
        { s: '여기서 드세요?' }, { pick: ['네', '아니요, 포장이에요', '감사합니다'], right: '네', goal: [['tray', 1]], text: ['Та энд сууж иднэ.', 'You’re eating here.'] }, { put: [['tray', 1]], stay: 900 },
      ] }],
      ['meet', { pic: 'counter12', words: [['빨대', 'tube'], ['휴지', 'napkin'], ['영수증', 'slip']] }],
      ['talk', { pic: 'counter12', who: 'jaeyoung', turns: [
        { put: [['cola', 1]], stay: 500 }, { order: '빨대 주세요', goal: [['tube', 1]], tiles: ['휴지', '빨대', '주세요', '영수증'], text: ['Кола нь соруулгүй байна.', 'The cola came without a straw.'], bare: true },
        { put: [['burger', 1]], stay: 500 }, { order: '휴지 주세요', goal: [['napkin', 1]], tiles: ['주세요', '영수증', '빨대', '휴지'], text: ['Гар тань тостой болчихлоо.', 'Your fingers are greasy.'], bare: true },
        { put: [['card', 1]], stay: 500 }, { order: '영수증 주세요', goal: [['slip', 1]], tiles: ['영수증', '주세요', '휴지', '카드'], text: ['Хэдийг төлснөө\nшалгамаар байна.', 'You want to check\nwhat you paid.'], bare: true },
      ] }],
      ['rest', { left: 14 }],
      ['digits', { pic: 'terminal', keys: [1, 6, 7, 8, 9], old: [2, 3, 4, 5], rounds: 5, text: ['Үлдсэн тоонууд.\nТовч бүрийг дарж сонсоорой.', 'Here are the rest.\nTap each key and listen.'] }],
      ['say', { pic: 'pickup', who: 'jaeyoung', text: '이십칠 번', note: ['십 бол «арав» гэсэн үг.\n«이, 십, 칠» гэж холбож хэлбэл 27 болно.', '십 is “ten.”\nTwo, ten, seven: 27.'], alone: true }],
      ['call', { pic: 'pickup', who: 'jaeyoung', rounds: [{ mine: 27, calls: [{ n: 25, say: '이십오 번' }, { n: 72, say: '칠십이 번' }, { n: 27, say: '이십칠 번' }] }, { mine: 68, calls: [{ n: 86, say: '팔십육 번' }, { n: 63, say: '육십삼 번' }, { n: 68, say: '육십팔 번' }] }, { mine: 94, calls: [{ n: 49, say: '사십구 번' }, { n: 94, say: '구십사 번' }, { n: 91, say: '구십일 번' }] }] }],
      ['reading', { pic: 'aboard', id: 'd12-self', rows: [['물은', '', { mid: true }], ['셀프', '', { mid: true, color: '#F7C948' }]], text: ['Ус уумаар байна.\nЯах вэ?', 'You want some water.\nWhat do you do?'], opts: [['Өөрөө авна', 'Get it yourself'], ['Ажилтнаас гуйна', 'Ask the staff'], ['Эхлээд төлнө', 'Pay first'], ['Суугаад хүлээнэ', 'Sit and wait']], right: 0, done: [['Солонгост ус ихэвчлэн үнэгүй.\nОчоод өөрөө авна.', 'Water is usually free in Korea.\nYou just help yourself.'], ''] }],
      ['voice', { pic: 'counter12', who: 'jaeyoung', talk: [{ me: true, t: '버거 하나, 콜라 하나 주세요' }, { t: '여기서 드세요?' }, { me: true, t: '아니요, 포장이에요' }, { t: '네!' }, { me: true, t: '영수증 주세요' }] }],
      ['write', { word: '포장이에요', say: 'dictate' }],
      ['write', { word: '영수증', say: 'dictate' }],
      ['serve', { pic: 'counter12', shelf: ['burger', 'sandwich', 'cola', 'water', 'tube', 'napkin'], rounds: [['jinhee', '버거 하나, 콜라 하나 주세요', [['burger', 1], ['cola', 1]]], ['beomsu', '빨대 두 개 주세요', [['tube', 2]]], ['jinhee', '샌드위치 하나, 물 한 잔 주세요', [['sandwich', 1], ['water', 1]]], ['jaeyoung', '휴지 주세요', [['napkin', 1]]], ['beomsu', '버거 두 개, 콜라 두 잔 주세요', [['burger', 2], ['cola', 2]]]] }],
      ['listen', { pic: 'counter12', id: 'd12-togo', talk: [{ w: 'jaeyoung', t: '여기서 드세요?' }, { w: 'jinhee', t: '아니요, 포장이에요.' }, { w: 'jinhee', t: '빨대 두 개 주세요' }], text: ['Энэ захиалга аль нь вэ?', 'Which one is this order?'], opts: [[['tray', 1], ['tube', 2]], [['bag', 1], ['tube', 1]], [['bag', 1], ['tube', 2]], [['tray', 1], ['napkin', 2]]], right: 2 }],
      ['chat', { msgs: [{ who: 'solio', text: '버거 하나 주세요.' }, { who: 'solio', text: '포장이에요.' }, { who: 'solio', text: '휴지 두 개.' }], asks: [{ id: 'd12-chat', text: ['Солиогийн захиалга аль нь вэ?', 'What do you bring Solio?'], opts: [[['bag', 1], ['napkin', 1]], [['bag', 1], ['napkin', 2]], [['tray', 1], ['napkin', 2]], [['bag', 1], ['tube', 2]]], right: 1 }],
        reply: { free: true, build: '버거 하나 콜라 하나 주세요', tiles: ['버거', '콜라', '샌드위치', '하나', '하나', '주세요'], text: ['Монгль танаас юу идэх вэ гэж\nасууж байна. Бичээрэй.', 'Mongle asks what you’ll have.\nText back.'] }, after: [{ who: 'mongle', text: '네!' }] }],
      ['night', { list: ['여기서 드세요?', '포장이에요', '빨대 주세요', '휴지', '영수증 주세요', '아니요, 포장이에요', '버거 두 개 주세요', '이십칠 번'] }],
      ['finish', { says: ['버거 하나, 콜라 하나 주세요', '포장이에요', '영수증 주세요'] }],
    ],
  },

  /* ── 13: 친구 것까지. 친구들의 글을 읽고 대신 주문한다 ── */
  13: {
    sign: '케이크', street: 2, who: 'jinhee', parts: [1, 6, 4, 5, 2],
    words: ['그리고', '딸기 케이크', '초코 케이크', '치즈 케이크', '만'],
    says: ['커피 두 잔 그리고 케이크 하나 주세요', '만 천 원이에요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign13', word: '케이크' }],
      ['meet', { pic: 'counter13', words: [['딸기 케이크', 'cake'], ['초코 케이크', 'choco'], ['치즈 케이크', 'cheese']] }],
      ['say', { pic: 'counter13', text: '커피 두 잔 그리고 케이크 하나 주세요', word: '그리고', ob: [['hotame', 2], ['cake', 1]], note: ['Хоёр зүйлийг холбоно.\n그리고 гээд нэмж хэлээрэй.', 'It joins two things.\nSay 그리고 and add one more.'] }],
      ['chat', { msgs: [{ who: 'bito', text: '아아 두 잔!' }, { who: 'yuzu', text: '따뜻한 라테 한 잔.' }, { who: 'mongle', text: '초코 케이크!' }], asks: [
        { id: 'd13-cake', text: ['Бялууг хэн захиалсан бэ?', 'Who wants cake?'], opts: ['bito', 'yuzu', 'mongle'], right: 2 },
        { id: 'd13-all', text: ['Гурвуулангийн захиалга\nаль нь вэ?', 'Which order is for\nall three?'], opts: [[['iceame', 2], ['hotlatte', 1], ['choco', 1]], [['hotame', 2], ['hotlatte', 1], ['choco', 1]], [['iceame', 2], ['icelatte', 1], ['choco', 1]], [['iceame', 1], ['hotlatte', 2], ['cake', 1]]], right: 0 }] }],
      ['talk', { pic: 'counter13', who: 'jinhee', shelf: ['cake', 'choco', 'cheese'], turns: [
        HELLO, { order: '아아 두 잔 그리고 초코 케이크 하나 주세요', goal: [['iceame', 2], ['choco', 1]], hide: true, tiles: ['초코 케이크', '아아', '그리고', '두 잔', '하나', '주세요', '치즈 케이크'], text: ['Бито: 아아 두 잔!\nМонгль: 초코 케이크!', 'Bito: 아아 두 잔!\nMongle: 초코 케이크!'] },
        { order: '따뜻한 라테 한 잔 주세요', goal: [['hotlatte', 1]], hide: true, tiles: ['한 잔', '아이스', '라테', '따뜻한', '주세요'], text: ['Южү: 따뜻한 라테 한 잔.', 'Yuzu: 따뜻한 라테 한 잔.'] },
      ] }],
      ['rest', { left: 13 }],
      ['say', { pic: 'counter13', who: 'jinhee', text: '만 천 원이에요', word: '만', note: ['만 бол «арван мянга» гэсэн үг.\nДараа нь үлдсэнийг нь хэлнэ: 11,000.', '만 is ten thousand.\nThen comes the rest: 11,000.'] }],
      ['talk', { pic: 'counter13', who: 'jinhee', turns: [
        { s: '만 오천 원이에요.' }, { price: 15000, opts: [5000, 10000, 12000, 15000] }, { s: '만 원이에요.' }, { price: 10000, opts: [4000, 10000, 11000, 14000] },
        { s: '여기서 드세요?' }, { pick: ['네', '아니요, 포장이에요', '얼마예요?'], right: '아니요, 포장이에요', goal: [['bag', 1]], text: ['Найзууд тань гадаа\nхүлээж байна.', 'Your friends are\nwaiting outside.'] },
        { put: [['bag', 1]], stay: 600 }, { s: '카드예요?' }, { pick: ['네, 카드예요', '네?', '아니요'], right: '네, 카드예요', goal: [['card', 1]], text: ['Та картаар төлнө.', 'You’re paying by card.'] },
      ] }],
      ['reading', { pic: 'aboard', id: 'd13-set', tapRow: true, rows: [['커피 + 빵', '4,000'], ['커피 + 케이크', '7,000'], ['라테 + 케이크', '8,000']], text: ['Танд 7,000 вон байна.\nБялуу идмээр байвал алийг нь авах вэ?', 'You have 7,000 won\nand you want cake. Which set?'], right: 1 }],
      ['voice', { pic: 'counter13', who: 'jinhee', talk: [{ t: '안녕하세요' }, { me: true, t: '커피 두 잔 그리고 케이크 하나 주세요' }, { t: '만 천 원이에요.' }, { me: true, t: '네, 카드예요' }, { me: true, t: '감사합니다' }] }],
      ['write', { word: '그리고', say: 'dictate' }],
      ['write', { word: '케이크 하나', say: 'dictate' }],
      ['serve', { pic: 'counter13', shelf: ['cake', 'choco', 'cheese', 'iceame', 'hotlatte', 'water'], rounds: [['jaeyoung', '초코 케이크 하나 그리고 물 한 잔 주세요', [['choco', 1], ['water', 1]]], ['beomsu', '딸기 케이크 두 개 주세요', [['cake', 2]]], ['jinhee', '아아 한 잔 그리고 치즈 케이크 하나 주세요', [['iceame', 1], ['cheese', 1]]], ['jaeyoung', '따뜻한 라테 두 잔 주세요', [['hotlatte', 2]]], ['beomsu', '아아 두 잔 그리고 초코 케이크 두 개 주세요', [['iceame', 2], ['choco', 2]]]] }],
      ['listen', { pic: 'counter13', id: 'd13-cheese', talk: [{ w: 'beomsu', t: '라테 두 잔 그리고 케이크 하나 주세요' }, { w: 'jinhee', t: '초코 케이크요?' }, { w: 'beomsu', t: '아니요, 치즈 케이크 주세요' }], text: ['Үйлчлүүлэгч юу авах вэ?', 'What does the customer get?'], opts: [[['hotlatte', 2], ['choco', 1]], [['hotlatte', 1], ['cheese', 2]], [['hotlatte', 2], ['cheese', 1]], [['hotlatte', 1], ['cheese', 1]]], right: 2 }],
      ['chat', { msgs: [{ who: 'mongle', text: '감사합니다!' }, { who: 'yuzu', text: '얼마예요?' }], reply: { build: '만 오천 원이에요', tiles: ['만', '오천 원', '이에요', '예요', '천 원'], text: ['Нийт 15,000 вон болсон.\nЮжүд хариулаарай.', 'It came to 15,000 won.\nAnswer Yuzu.'] }, after: [{ who: 'yuzu', text: '네?' }, { who: 'mongle', text: '네!' }] }],
      ['night', { list: ['커피 두 잔 그리고 케이크 하나 주세요', '만 천 원이에요', '만 원이에요', '그리고', '치즈 케이크', '아니요, 포장이에요', '이거 얼마예요?', '따뜻한 라테 한 잔 주세요'] }],
      ['finish', { says: ['커피 두 잔 그리고 케이크 하나 주세요', '만 천 원이에요', '아니요, 포장이에요'] }],
    ],
  },

  /* ── 14: 새 말 없이 혼자. 한 번은 그림을 보고, 한 번은 내가 먹고 싶은 대로 ── */
  14: {
    sign: '한강 카페', street: 2, who: 'jaeyoung', parts: [1, 4, 3, 5, 2],
    words: [],
    says: ['안녕하세요', '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', '네, 카드예요', '감사합니다'],
    steps: [
      ['recall', { n: 12 }],
      ['sign', { pic: 'sign14', word: '한강 카페', text: ['Өнөөдөр шинэ үг байхгүй.\nБүгдийг өөрөө хэлнэ.', 'No new words today.\nYou do all the talking.'] }],
      ['reading', { pic: 'menu9', id: 'd14-menu', tapRow: true, rows: [['아메리카노', '3,000'], ['라테', '4,000'], ['주스', '5,000'], ['케이크', '5,000'], ['물', '1,000']], text: ['Та 3,000 воноор\nкофе ууна. Аль нь вэ?', 'You have 3,000 won\nfor a coffee. Which one?'], right: 0 }],
      ['talk', { pic: 'counter14', who: 'jaeyoung', turns: [
        HELLO, { pick: ['감사합니다', '네?', '안녕하세요'], right: '안녕하세요', text: ['Эхлээд мэндлээрэй.', 'Say hello first.'] },
        { order: '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', goal: [['icelatte', 1], ['choco', 1]], tiles: ['한 잔', '초코 케이크', '아이스', '주세요', '그리고', '라테', '하나'], stay: true },
        { s: '여기서 드세요?' }, { pick: ['아니요, 포장이에요', '네', '얼마예요?'], right: '네', goal: [['tray', 1]], text: ['Та энд сууж иднэ.', 'You’re eating here.'] },
        { s: '구천 원이에요.' }, { price: 9000, opts: [4000, 5000, 8000, 9000] }, { s: '카드예요?' }, { pick: ['이거요?', '아니요', '네, 카드예요'], right: '네, 카드예요', goal: [['card', 1]], text: ['Та картаар төлнө.', 'You’re paying by card.'] },
        { pick: ['얼마예요?', '감사합니다', '안녕하세요'], right: '감사합니다', text: ['Бүгд бэлэн боллоо.\nЮу гэж хэлэх вэ?', 'It’s all ready.\nWhat do you say?'] },
      ] }],
      ['rest', { left: 15 }],
      ['talk', { pic: 'counter14', who: 'jaeyoung', turns: [
        { tell: [['Одоо юу идэж уухаа\nта өөрөө шийднэ.', 'This time it’s\nall up to you.'], ''] }, HELLO,
        { free: true, save: 'table', tiles: ['아이스', '따뜻한', '아메리카노', '라테', '한 잔', '두 잔', '그리고', '초코 케이크', '하나', '주세요'], text: ['Хүссэнээ захиалаарай.', 'Order anything you like.'], stay: true, walk: '따뜻한 라테 두 잔 그리고 초코 케이크 하나 주세요' },
        { total: true }, { s: '카드예요?' }, { pick: ['네, 카드예요', '이거요?', '아니요'], right: '네, 카드예요', goal: [['card', 1]], text: ['Та картаар төлнө.', 'You’re paying by card.'] }, { s: '감사합니다' }, { pick: ['네?', '얼마예요?', '감사합니다'], right: '감사합니다', text: ['Захиалга тань бэлэн.\nЮу гэж хэлэх вэ?', 'Your order is ready.\nWhat do you say?'] },
      ] }],
      ['table', { pic: 'table14', from: 'table', or: '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', text: ['Энэ ширээн дээрхийг та\nсолонгосоор өөрөө захиалсан.', 'You ordered this table\nin Korean, by yourself.'] }],
      ['voice', { pic: 'counter14', who: 'jaeyoung', talk: [{ t: '안녕하세요' }, { me: true, t: '안녕하세요' }, { me: true, t: '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요' }, { t: '구천 원이에요.' }, { me: true, t: '네, 카드예요' }, { me: true, t: '감사합니다' }] }],
      ['write', { word: '라테 한 잔 주세요', say: 'dictate' }],
      ['serve', { pic: 'counter14', shelf: ['iceame', 'icelatte', 'hotlatte', 'choco', 'cheese', 'water'], rounds: [['jinhee', '아이스 라테 두 잔 주세요', [['icelatte', 2]]], ['beomsu', '아아 한 잔 그리고 치즈 케이크 하나 주세요', [['iceame', 1], ['cheese', 1]]], ['jinhee', '따뜻한 라테 세 잔 주세요', [['hotlatte', 3]]], ['jaeyoung', '초코 케이크 두 개 그리고 물 두 잔 주세요', [['choco', 2], ['water', 2]]], ['beomsu', '아아 두 잔, 아이스 라테 한 잔 주세요', [['iceame', 2], ['icelatte', 1]]]] }],
      ['reading', { pic: 'receipt', id: 'd14-receipt', rows: [['한강 카페', '', { mid: true, big: 1.3 }], ['라테 두 잔', '8,000'], ['케이크 하나', '5,000'], ['포장', '']], text: ['Энэ баримтаас\nюуг мэдэж болох вэ?', 'What does this\nreceipt tell you?'], opts: [['Хоёр бялуу авсан', 'They got two cakes'], ['Нэг латте авсан', 'They got one latte'], ['Авч явсан', 'It was to go'], ['Энд сууж идсэн', 'They ate there']], right: 2 }],
      ['listen', { pic: 'counter14', id: 'd14-whole', talk: [{ w: 'jinhee', t: '아이스 라테 두 잔 주세요' }, { w: 'jaeyoung', t: '여기서 드세요?' }, { w: 'jinhee', t: '네.' }, { w: 'jaeyoung', t: '팔천 원이에요.' }], text: ['Аль нь зөв бэ?', 'Which one is right?'], opts: [['Авч явна', 'It’s to go'], ['Энд сууж ууна', 'It’s for here'], ['Халуун латте', 'Hot lattes'], ['Гурван аяга', 'Three cups']], right: 1 }],
      ['chat', { msgs: [{ who: 'mongle', text: '안녕!' }, { who: 'mongle', text: '어디?' }], reply: { build: '한강 카페예요', tiles: ['한강', '카페', '예요', '이에요', '주세요'], text: ['Та одоо хаана байна вэ?\nМонгль руу хариу бичээрэй.', 'Where are you right now?\nAnswer Mongle.'] }, after: [{ who: 'mongle', text: '아아 주세요!' }] }],
      ['night', { list: ['이거 얼마예요?', '여기서 드세요?', '포장이에요', '커피 두 잔 그리고 케이크 하나 주세요', '만 천 원이에요', '빨대 주세요', '네, 카드예요', '감사합니다'] }],
      ['finish', { says: ['안녕하세요', '아이스 라테 한 잔 그리고 초코 케이크 하나 주세요', '네, 카드예요', '감사합니다'] }],
    ],
  },
};
