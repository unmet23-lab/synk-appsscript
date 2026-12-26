// 부엌에서 쓰는 말. 앱이 준 묶음(deck)에 같은 말이 있으면 그 뜻과 소리를 쓰고, 없으면 여기 뜻을 쓴다.
export const WORDS = {
  떡: { mn: 'дог, будааны бялуу', en: 'rice cake' }, 어묵: { mn: 'омүг, загасан зууш', en: 'fish cake' }, 계란: { mn: 'өндөг', en: 'egg' }, 라면: { mn: 'рамён', en: 'ramyeon' }, 만두: { mn: 'бууз, банш', en: 'dumplings' },
  파: { mn: 'ногоон сонгино', en: 'green onion' }, 고추장: { mn: 'гучужан, халуун чинжүүний жан', en: 'red chili paste' }, 물: { mn: 'ус', en: 'water' }, 불: { mn: 'гал', en: 'fire' },
  하나: { mn: 'нэг', en: 'one' }, 둘: { mn: 'хоёр', en: 'two' }, 셋: { mn: 'гурав', en: 'three' }, 넷: { mn: 'дөрөв', en: 'four' }, '한 개': { mn: 'нэг ширхэг', en: 'one piece' }, '두 개': { mn: 'хоёр ширхэг', en: 'two pieces' }, '세 개': { mn: 'гурван ширхэг', en: 'three pieces' }, '네 개': { mn: 'дөрвөн ширхэг', en: 'four pieces' }, '다섯 개': { mn: 'таван ширхэг', en: 'five pieces' },
  다섯: { mn: 'тав', en: 'five' }, 여섯: { mn: 'зургаа', en: 'six' }, 일곱: { mn: 'долоо', en: 'seven' }, 여덟: { mn: 'найм', en: 'eight' }, 제: { mn: 'миний', en: 'my' }, 저: { mn: 'би', en: 'I' },
  많이: { mn: 'их', en: 'a lot' }, 조금: { mn: 'бага зэрэг', en: 'a little' }, 조금만: { mn: 'жаахан л', en: 'just a little' }, 더: { mn: 'нэмж', en: 'more' }, 너무: { mn: 'хэтэрхий', en: 'too' }, 빼고: { mn: 'хийхгүйгээр', en: 'without' }, 말고: { mn: 'биш', en: 'not this, but' }, 아무거나: { mn: 'юу ч хамаагүй', en: 'anything' },
  주세요: { mn: 'өгнө үү', en: 'please give me' }, 매워요: { mn: 'халуун ногоотой байна', en: 'it’s spicy' }, '안 매워요': { mn: 'халуун ногоотой биш', en: 'it’s not spicy' }, 맛있어요: { mn: 'амттай байна', en: 'it’s delicious' }, 많아요: { mn: 'их байна', en: 'it’s a lot' }, 빨리: { mn: 'хурдан', en: 'quickly' }, 좋아요: { mn: 'гоё байна', en: 'it’s good' },
  안녕하세요: { mn: 'сайн байна уу', en: 'hello' }, 감사합니다: { mn: 'баярлалаа', en: 'thank you' }, 이거: { mn: 'энэ', en: 'this' }, 뭐예요: { mn: 'юу вэ?', en: 'what is it?' }, 안녕: { mn: 'баяртай', en: 'bye' }, '또 만나요': { mn: 'дараа уулзъя', en: 'see you again' }, 괜찮아요: { mn: 'зүгээр, хэрэггүй', en: 'no, thank you' }, 없어요: { mn: 'байхгүй', en: 'there isn’t any' },
  // 3급과 4급의 말(전화 주문)
  포장하다: { mn: 'авч явахаар савлах', en: 'to pack to go' }, 국물: { mn: 'шөл', en: 'broth' }, 숟갈: { mn: 'халбага', en: 'spoonful' }, 따로: { mn: 'тусад нь', en: 'separately' }, 같이: { mn: 'хамт', en: 'together' }, 대신: { mn: 'оронд нь', en: 'instead of' }, 절반: { mn: 'хагас', en: 'half' }, '두 배': { mn: 'хоёр дахин их', en: 'twice as many' }, '사람 수': { mn: 'хүний тоо', en: 'the number of people' }, 몫: { mn: 'хувь, хэсэг', en: 'share' }, '한 명': { mn: 'нэг хүн', en: 'one person' },
  맵다: { mn: 'халуун ногоотой', en: 'spicy' }, 못: { mn: 'чадахгүй', en: 'can’t' }, 모자라다: { mn: 'дутах', en: 'to be short, not enough' }, 남다: { mn: 'үлдэх', en: 'to be left over' }, 가져가다: { mn: 'авч явах', en: 'to take away' }, 담다: { mn: 'савлах, хийх', en: 'to put in a container' }, 찾다: { mn: 'авах', en: 'to pick up' }, 시키다: { mn: 'захиалах', en: 'to order' }, 주문하다: { mn: 'захиалах', en: 'to order' }, 불: { mn: 'гал', en: 'the stove, fire' }, 불다: { mn: 'зөөлөрч хөөх', en: 'to get soggy' },
  넣다: { mn: 'хийх, нэмэх', en: 'to put in' }, 빼다: { mn: 'хасах', en: 'to leave out' }, 먹다: { mn: 'идэх', en: 'to eat' }, 좋아하다: { mn: 'дуртай байх', en: 'to like' }, 물어보다: { mn: 'асуух', en: 'to ask' }, 부탁하다: { mn: 'гуйх, хүсэх', en: 'to ask for' }, 끝나다: { mn: 'дуусах', en: 'to end' }, 여보세요: { mn: 'байна уу', en: 'hello (on the phone)' }, 떡볶이: { mn: 'топокки', en: 'tteokbokki' }, 어제: { mn: 'өчигдөр', en: 'yesterday' }, 오늘: { mn: 'өнөөдөр', en: 'today' }, 친구: { mn: 'найз', en: 'friend' }, 보통: { mn: 'ихэвчлэн', en: 'usually' }, 걸어서: { mn: 'алхаж', en: 'on foot' }, '이십 분': { mn: 'хорин минут', en: 'twenty minutes' }, '바로 앞': { mn: 'яг урд', en: 'right nearby' }, 그러니까: { mn: 'тиймээс', en: 'so' }, 잠깐만요: { mn: 'түр хүлээгээрэй', en: 'just a moment' }, 둘이: { mn: 'хоёулаа', en: 'the two of us' }, 셋이: { mn: 'гурвуулаа', en: 'the three of us' }, '조금도 못': { mn: 'огт чадахгүй', en: 'can’t at all' },
  한: { mn: 'нэг', en: 'one' }, 두: { mn: 'хоёр', en: 'two' }, 세: { mn: 'гурав', en: 'three' }, 하나도: { mn: 'огт, нэг ч', en: 'not at all, not one' }, 안: { mn: 'үгүй, -гүй', en: 'not' }, 잘: { mn: 'сайн', en: 'well' }, 사람: { mn: 'хүн', en: 'person' }, 저희: { mn: 'бид', en: 'we' }, 다들: { mn: 'бүгдээрээ', en: 'everyone' }, 조교: { mn: 'тэнхимийн туслах', en: 'department assistant' }, 회의: { mn: 'хурал', en: 'meeting' }, 그리고: { mn: 'мөн, бас', en: 'and' }, 되다: { mn: 'болох', en: 'to be fine, to be enough' }, 가다: { mn: 'явах', en: 'to go' }, 오다: { mn: 'ирэх', en: 'to come' }, 남기다: { mn: 'үлдээх', en: 'to leave some' }, '-는 대로': { mn: '-магц, -мэгц', en: 'as soon as' }, '-는 반면': { mn: 'харин', en: 'while, whereas' },
  켜: { mn: 'асаах', en: 'turn on' }, 음: null, 아: null, 와: null, 우아: null, 어: null, 삐빅: null,
};

/** 재료: 부르는 말, 세는 말, 「많이」와 「조금」이 되는 개수, 그릇에 담을 수 있는 한계 */
export const ITEMS = {
  tteok: { ko: '떡', count: true, few: 2, many: 6, max: 14 },
  eomuk: { ko: '어묵', count: true, few: 1, many: 5, max: 9 },
  egg: { ko: '계란', count: true, few: 1, many: 3, max: 5 },
  mandu: { ko: '만두', count: true, few: 1, many: 5, max: 7 },
  ramyeon: { ko: '라면', count: true, few: 1, many: 3, max: 3 },
  pa: { ko: '파', few: 6, many: 14, max: 24 },            // 썬 조각. 한 번 누르면 두 조각씩 썰린다
  gochu: { ko: '고추장', few: 1, many: 3, max: 5 },        // 숟갈
};
const NATIVE = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'], UNIT = ['', '한 개', '두 개', '세 개', '네 개', '다섯 개', '여섯 개', '일곱 개', '여덟 개'];
export const numberWords = (n) => [UNIT[n], NATIVE[n]].filter(Boolean);
const AMT = { many: ['많이'], few: ['조금', '조금만'], none: ['빼고', '말고', '괜찮아요'], more: ['더'] };

/** 이 조건을 맞추려면 알아들어야 했던 말들. text(손님이 한 말)를 주면 그 속에 정말로 든 말만 고른다. 까닭을 알아들어야 하는 조건(by)은 적어 둔 대로 쓴다 */
export const wordsOf = (w, text = null) => { const said = (l) => (text == null ? l : l.filter((ko) => text.includes(ko))); return { item: w.item === 'soup' ? [] : said([ITEMS[w.item].ko]), amount: w.by ?? said(w.n != null ? numberWords(w.n) : (AMT[w.amt] ?? [])) }; };

/** 묶음에서 이 말의 자리를 찾는다. 글자가 꼭 같은 낱말이 먼저다 */
export const finder = (deck) => { const m = new Map(); for (const it of deck?.items ?? []) if (it.kind !== 'letter' && !m.has(it.ko)) m.set(it.ko, it); return (ko) => m.get(ko) ?? null; };

/** 뜻: 묶음의 뜻, 없으면 부엌의 뜻 */
export const meaning = (ko, lang, find) => find?.(ko)?.mean?.[lang] ?? WORDS[ko]?.[lang] ?? '';
