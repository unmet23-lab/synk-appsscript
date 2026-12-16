// 미리 서울 — 셋째 거리, 새 친구 거리 (Day 15~21) (2026-12-16)
//
// 언어 교환 모임에서 나를 소개한다. 이름, 나라, 하는 일, 나도, 나이를 하루에 하나씩 말하고, Day 20에는 모임 단체방에 내 소개 네 줄을 써 보낸다.
// Day 21은 확인하는 날이다. 아침 길, 장면, 숙제, 밤 정리 없이 간판과 메뉴판을 읽고, 주문하고, 처음 만난 사람에게 나를 소개한 뒤 TOPIK I 꼴 문항 넷을 푼다.
// 모임 사람(목소리는 lib/voice-key.mjs의 셋): 진희(한국, 회사원, 서른두 살, 취미 음악), 재영(한국, 학생, 스물두 살, 취미 여행), 범수(한국, 한국어 선생님, 서른네 살, 취미 음악).
// 글과 남의 말로만 나오는 사람: 린(베트남, 학생, 스물세 살, 취미 요가), 톰(미국, 선생님, 취미 음악), 볼드(몽골). 다섯 친구는 문자에만 나온다.
// 손님의 이름은 조각 '@'다. 기기의 이름 카드(state.name)가 있으면 그 한글 이름을, 없으면 연습 이름 「사라」를 쓴다.
//   이름이 든 말은 소리를 굽지도 부르지도 않고, 기록에는 이름 대신 ○○를 적는다(street-steps.mjs의 mine).
// 손님의 나라, 하는 일, 나이는 묻지 않는다. 고르는 조각으로 아무것이나 지어도 받고(also), 기록에는 ○○로 적으며(hidden) 지은 말을 남기지 않는다.
// 글은 [몽골어, 영어]다. 뜻을 짓는 셈(소개 말의 뜻)은 street-days.mjs의 introMean에 있고, 사람과 나라, 하는 일, 취미, 나이의 표는 여기 있다.

/* ── 사람과 나라, 하는 일, 취미, 나이: 소개 말의 뜻을 짓는 표 ── */
// 이름: [몽골어, 영어, 몽골어 소유격, 영어 소유격]
export const PEOPLE = {
  진희: ['Жинхи', 'Jinhee', 'Жинхигийн', 'Jinhee’s'], 재영: ['Жэён', 'Jaeyoung', 'Жэёны', 'Jaeyoung’s'], 범수: ['Бөмсү', 'Beomsu', 'Бөмсүгийн', 'Beomsu’s'],
  린: ['Линь', 'Linh', 'Линийн', 'Linh’s'], 톰: ['Том', 'Tom', 'Томын', 'Tom’s'], 볼드: ['Болд', 'Bold', 'Болдын', 'Bold’s'], 사라: ['Сараа', 'Sarah', 'Сараагийн', 'Sarah’s'],
};
// 이름 카드가 없는 손님이 오늘 연습할 이름
export const STAND_IN = '사라';
// 나라 사람: [몽골어(문장 가운데), 영어]
export const COUNTRY = { 몽골: ['монгол', 'Mongolian'], 한국: ['солонгос', 'Korean'], 베트남: ['вьетнам', 'Vietnamese'], 미국: ['америк', 'American'] };
// 하는 일: [몽골어, 영어, 몽골어 물음 꼬리]
export const JOB = { 학생: ['оюутан', 'a student', 'уу'], 회사원: ['компанийн ажилтан', 'an office worker', 'уу'], 선생님: ['багш', 'a teacher', 'уу'], 의사: ['эмч', 'a doctor', 'үү'] };
// 취미
// 셋째 칸은 취미를 말하는 문장에서 쓰는 꼴(넷째는 그 영어): 몽골어는 취미를 명사보다 하는 일로 말한다(카본 1회차)
export const HOBBY = { 음악: ['хөгжим', 'music', 'хөгжим сонсох'], 여행: ['аялал', 'travel', 'аялах'], 한국어: ['солонгос хэл', 'Korean', 'солонгос хэл сурах', 'learning Korean'], 테니스: ['теннис', 'tennis'], 요가: ['йог', 'yoga'], 노래: ['дуу дуулах', 'singing'] };
// 나이(살 앞의 말)
export const AGE = { 스물한: 21, 스물두: 22, 스물세: 23, 스물네: 24, 서른: 30, 서른한: 31, 서른두: 32, 서른세: 33, 서른네: 34 };

/* ── 새 말의 뜻(소개 꼴의 말은 introMean이 짓는다) ── */
export const MEETUP_MEAN = {
  // 점원이 받아 묻는 「네」는 맞장구라 대답의 Тийм(LEAD 네)이 아니라 За로 따로 적는다
  '네, 여기서 드세요?': ['За, энд идэх үү?', 'Okay, for here?'],
  // 간판
  모임: ['уулзалт', 'meetup'], 게스트하우스: ['гэстхаус', 'guesthouse'], 도서관: ['номын сан', 'library'], 노래방: ['караоке', 'karaoke'], 헬스장: ['фитнес', 'gym'], 한옥: ['солонгос уламжлалт байшин', 'hanok'],
  // 새 낱말
  이름: ['нэр', 'name'], '뭐예요?': ['юу вэ?', 'what is it?'], 저: ['би', 'I'], 저는: ['би', 'I'], 반가워요: ['Танилцсандаа баяртай байна.', 'Nice to meet you.'],
  나라: ['улс', 'country'], 사람: ['хүн', 'person'], 어느: ['аль', 'which'], 몽골: ['Монгол', 'Mongolia'], 한국: ['Солонгос', 'Korea'], 베트남: ['Вьетнам', 'Vietnam'], 미국: ['Америк', 'the US'],
  학생: ['оюутан', 'student'], 회사원: ['компанийн ажилтан', 'office worker'], 선생님: ['багш', 'teacher'], 의사: ['эмч', 'doctor'], 아니에요: ['биш', 'it’s not'],
  취미: ['хобби', 'hobby'], 여행: ['аялал', 'travel'], 음악: ['хөгжим', 'music'], 한국어: ['солонгос хэл', 'Korean language'], 테니스: ['теннис', 'tennis'], 요가: ['йог', 'yoga'], 저도: ['би ч бас', 'me too'], '저도!': ['Би ч бас!', 'Me too!'],
  살: ['нас', 'years old'], 몇: ['хэд', 'how many'], 스물: ['хорь', 'twenty'], 서른: ['гуч', 'thirty'], 번호: ['дугаар', 'number'],
  '잘 부탁해요': ['Сайн найзууд болцгооё.', 'I look forward to getting to know you.'], // 사귀는 자리의 인사(카본: харилцаатай байя는 외교 문구처럼 들린다)
  // 묻는 말
  '이름이 뭐예요?': ['Таныг хэн гэдэг вэ?', 'What’s your name?'], '어느 나라 사람이에요?': ['Та аль улсын хүн бэ?', 'Where are you from?'],
  '취미가 뭐예요?': ['Таны хобби юу вэ?', 'What’s your hobby?'], '몇 살이에요?': ['Хэдэн настай вэ?', 'How old are you?'],
  '번호가 몇 번이에요?': ['Хэдэн дугаартай вэ?', 'What’s your number?'], '몇 번이에요?': ['Хэдэн дугаар вэ?', 'What number?'], '노래 번호가 몇 번이에요?': ['Дууны дугаар хэд вэ?', 'What’s the song number?'],
  '한국어 선생님이에요': ['Солонгос хэлний багш.', 'I teach Korean.'], '네, 한국어 선생님이에요': ['Тийм, солонгос хэлний багш.', 'Yes, I teach Korean.'],
  // 확인하는 날의 안내문
  '한국어 모임': ['Солонгос хэлний уулзалт', 'Korean language meetup'], '한강 카페': ['Хан мөрний кафе', 'Hangang Café'], '만 원': ['10,000 вон', '10,000 won'],
};

/* ── 늘 쓰는 차례와 글 ── */
const HELLO = { s: '안녕하세요' };
const HI = (pick = ['안녕하세요', '감사합니다', '이거 주세요']) => ({ pick, right: '안녕하세요', text: ['Хариу мэндлээрэй.', 'Say hello back.'] });
const SIGN_IN = ['Самбарыг уншаад дотогш ороорой.', 'Read the sign and go in.'];
const NAME_ASK = ['Нэрээ хэлээрэй.', 'Tell them your name.'];
const COUNTRY_ANY = ['Аль улсын хүн гэдгээ хэлээрэй.\nАль нь ч болно.', 'Say where you’re from.\nAny of these is fine.'];
const JOB_ANY = ['Юу хийдгээ хэлээрэй.\nАль нь ч болно.', 'Say what you do.\nAny of these is fine.'];
const AGE_ANY = ['Насаа хэлээрэй.\nЯмар ч нас сонгож болно.', 'Say how old you are.\nAny age is fine here.'];
const HOBBY_ANY = ['Хоббигоо хэлээрэй.\nАль нь ч болно.', 'Say your hobby.\nAny of these is fine.'];
const SAY_BACK = ['Юу гэж хариулах вэ?', 'What do you say back?'];
const CHECK_HEARD = ['Сонссоноо дахин асууж лавлаарай.', 'Ask back to check what you heard.'];
const TAIL_RULE = ['Доор нь дэвсгэр үсэгтэй бол 이에요,\nүгүй бол 예요 гэж хэлнэ.', 'With a bottom letter: 이에요.\nWithout one: 예요.'];
const NOT_RULE = ['Дэвсгэр үсэгтэй бол 이 아니에요,\nүгүй бол 가 아니에요.', 'With a bottom letter: 이 아니에요.\nWithout one: 가 아니에요.'];

/* ── 아무것이나 지어도 받는 말: 나라, 하는 일, 취미, 나이 ── */
const COUNTRIES = Object.keys(COUNTRY);
const FROM = COUNTRIES.flatMap((c) => [`저는 ${c} 사람이에요`, `${c} 사람이에요`]);
const DOING = ['학생이에요', '회사원이에요', '선생님이에요', '의사예요'];
const LIKES = ['음악이에요', '여행이에요', '한국어예요', '노래예요'];
const LIKES_ALL = [...LIKES.map((x) => `취미가 ${x}`), ...LIKES];
const AGES = ['스물한', '스물두', '서른', '서른두'];
const OLD = AGES.map((a) => `${a} 살이에요`);
// 이름: 받침이 있으면 이에요, 없으면 예요(지은 조각이 그 이름의 꼬리와 맞아야 받는다)
const MY_NAME = (tiles, text = NAME_ASK) => ({ build: '저는 @이에요', mine: true, tiles, text });
const MY_COUNTRY = (text = COUNTRY_ANY) => ({ build: '저는 몽골 사람이에요', also: FROM, hidden: '저는 ○○ 사람이에요', tiles: ['저는', '몽골', '한국', '베트남', '미국', '사람이에요'], text });
const MY_JOB = (text = JOB_ANY) => ({ build: '네, 학생이에요', also: ['아니요, 학생이 아니에요', '아니요, 회사원이에요', '아니요, 선생님이에요', '학생이에요', '회사원이에요', '선생님이에요', '학생이 아니에요'], hidden: '○○이에요', tiles: ['네,', '아니요,', '학생이에요', '학생이', '아니에요', '회사원이에요', '선생님이에요'], text });
const MY_AGE = (text = AGE_ANY) => ({ build: '스물두 살이에요', also: OLD, hidden: '○○ 살이에요', tiles: [...AGES, '살이에요'], text });

/* ── 하루들 ── */
export const MEETUP = {
  /* ── 15: 이름. 모임에 들어가 이름을 묻고 말한다 ── */
  15: {
    sign: '모임', street: 3, who: 'jinhee', parts: [1, 8, 2, 4, 2],
    words: ['이름', '뭐예요?', '저', '저는', '반가워요'],
    says: ['이름이 뭐예요?', '저는 진희예요', '반가워요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign15', word: '모임', text: SIGN_IN }],
      ['tags', { pic: 'mytag', cards: ['@'], text: ['Үүдэнд танд нэрийн пайз өгсөн.\nДарж нэрээ уншаарай.', 'They gave you a name tag at the door.\nTap it to read your name.'] }],
      ['say', { pic: 'room15', who: 'jinhee', text: '이름이 뭐예요?', note: ['이름 нь «нэр», 뭐예요 нь «юу вэ».\nАнх танилцахдаа ингэж асууна.', '이름 is “name,” 뭐예요 is “what is it.”\nAsk this when you first meet someone.'] }],
      ['frame', { chunks: ['저는', '진희', '예요'], gloss: [['би', 'I'], ['Жинхи', 'Jinhee'], ['мөн', 'am']], whole: ['Би Жинхи.', 'I’m Jinhee.'], note: [['저 нь «би». Ард нь 는 залгавал\n«би бол» гэсэн утгатай.', '저 means “I.” With 는 after it,\nit means “as for me.”'], ''], swap: { at: 1, words: ['범수', '사라', '진희'] } }],
      ['ending', { pair: ['이에요', '예요'], rule: { show: [['재영', '이에요'], ['진희', '예요']], text: TAIL_RULE },
        items: [['범수', '예요', ['Намайг Бөмсү гэдэг.', 'I’m Beomsu.']], ['톰', '이에요', ['Намайг Том гэдэг.', 'I’m Tom.']], ['사라', '예요', ['Намайг Сараа гэдэг.', 'I’m Sarah.']], ['린', '이에요', ['Намайг Линь гэдэг.', 'I’m Linh.']]] }],
      ['talk', { pic: 'room15', who: 'jinhee', turns: [
        HELLO, HI(),
        { s: '저는 진희예요.', wait: true }, { s: '이름이 뭐예요?' },
        MY_NAME(['저는', '@', '이에요', '예요', '이름']),
        { s: '반가워요.' },
      ] }],
      ['say', { pic: 'room15', who: 'jinhee', text: '반가워요', note: ['Анх танилцахдаа хэлнэ.\nНайзууддаа 반가워 гэдэг.', 'Say it when you meet someone new.\nWith friends, just 반가워.'] }],
      ['rest', { left: 12 }],
      ['tags', { pic: 'nametags', cards: ['진희', '재영', '범수', '@'], text: ['Өнөөдөр ирсэн хүмүүсийн нэр.\nНэг бүрчлэн дарж уншаарай.', 'Everyone who’s here today.\nTap each name and read it.'], ask: ['Хэн өөрийгөө танилцуулж байна вэ?\nНэрийг нь дараарай.', 'Who’s introducing themselves?\nTap their name.'],
        rounds: [{ who: 'jaeyoung', say: '저는 재영이에요.', right: 1 }, { who: 'beomsu', say: '저는 범수예요.', right: 2 }, { who: 'jinhee', say: '저는 진희예요.', right: 0 }] }],
      ['talk', { pic: 'room15', who: 'jaeyoung', turns: [
        { s: '안녕하세요. 저는 재영이에요.', wait: true }, HI(['감사합니다', '안녕하세요', '이거 주세요']),
        { s: '이름이 뭐예요?' }, MY_NAME(['@', '저는', '예요', '이에요', '뭐예요?']),
        { s: '반가워요.' }, { pick: ['반가워요', '이름이 뭐예요?', '감사합니다'], right: '반가워요', text: SAY_BACK },
      ] }],
      ['write', { word: '이름', say: 'dictate' }],
      ['write', { word: '반가워요', say: 'dictate' }],
      ['listen', { pic: 'room15', id: 'd15-names', talk: [{ w: 'jaeyoung', t: '이름이 뭐예요?' }, { w: 'jinhee', t: '저는 진희예요.' }, { w: 'jaeyoung', t: '반가워요. 저는 재영이에요.' }], text: ['Хэн нэр асуусан бэ?', 'Who asked for a name?'], opts: [{ ko: '재영' }, { ko: '진희' }, { ko: '범수' }, { ko: '사라' }], right: 0 }],
      ['chat', { msgs: [{ who: '범수', text: '안녕하세요.' }, { who: '범수', text: '저는 범수예요. 이름이 뭐예요?' }], reply: MY_NAME(['저는', '@', '이에요', '예요', '이름'], ['Бөмсү таны нэрийг асууж байна.', 'Beomsu is asking your name.']), after: [{ who: '범수', text: '반가워요.' }] }],
      ['night', { list: ['이름이 뭐예요?', '반가워요', '이름', '저', '뭐예요?', '저는 진희예요', '저는 재영이에요', '저는 범수예요'] }],
      ['finish', { says: ['이름이 뭐예요?', '저는 @이에요', '반가워요'] }],
    ],
  },

  /* ── 16: 나라. 게스트하우스에서 어느 나라 사람인지 묻고 말한다 ── */
  16: {
    sign: '게스트하우스', street: 3, who: 'beomsu', parts: [1, 6, 2, 5, 2],
    words: ['나라', '사람', '어느', '몽골', '한국', '베트남', '미국'],
    says: ['어느 나라 사람이에요?', '저는 몽골 사람이에요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign16', word: '게스트하우스', text: SIGN_IN }],
      ['say', { pic: 'lounge16', who: 'beomsu', text: '어느 나라 사람이에요?', note: ['나라 нь «улс», 사람 нь «хүн»,\n어느 нь «аль».', '나라 is “country,” 사람 is “person,”\nand 어느 is “which.”'] }],
      ['frame', { chunks: ['저는', '몽골', '사람이에요'], gloss: [['би', 'I'], ['Монгол', 'Mongolia'], ['хүн', 'person']], whole: ['Би монгол хүн.', 'I’m Mongolian.'], note: [['Улсын нэрийн ард 사람 гэвэл\nтэр улсын хүн гэсэн үг.', 'A country + 사람\nmeans someone from there.'], ''], swap: { at: 1, words: ['한국', '베트남', '미국'] } }],
      ['talk', { pic: 'lounge16', who: 'beomsu', turns: [
        HELLO, HI(),
        { s: '어느 나라 사람이에요?' }, MY_COUNTRY(),
        { s: '아, 반가워요.' },
      ] }],
      ['talk', { pic: 'lounge16', who: 'jaeyoung', turns: [
        { tell: [['Өөр нэг зочин ирлээ.', 'Another guest just arrived.'], ''] },
        { s: '안녕하세요.', wait: true }, HI(['안녕하세요', '포장이에요', '감사합니다']),
        { build: '어느 나라 사람이에요?', tiles: ['어느', '나라', '사람이에요?', '이름이', '뭐예요?'], text: ['Аль улсын хүн бэ гэж асуугаарай.', 'Ask where he’s from.'] },
        { s: '한국 사람이에요. 이름이 뭐예요?' }, MY_NAME(['저는', '@', '이에요', '예요', '사람']),
        { s: '저는 재영이에요. 반가워요.' }, { pick: ['반가워요', '안녕하세요', '이거 주세요'], right: '반가워요', text: SAY_BACK },
      ] }],
      ['rest', { left: 11 }],
      ['frame', { chunks: ['진희는', '한국', '사람이에요'], gloss: [['Жинхи', 'Jinhee'], ['Солонгос', 'Korea'], ['хүн', 'person']], whole: ['Жинхи солонгос хүн.', 'Jinhee is Korean.'], note: [['Дэвсгэр үсэгтэй үгийн ард 은,\nүгүй бол 는.', 'A word with a bottom letter takes 은.\nWithout one, 는.'], ''], swap: { at: 0, words: ['재영은', '범수는', '진희는'] } }],
      ['tags', { pic: 'luggage', cards: ['몽골', '한국', '베트남', '미국'], text: ['Зочдын ачаа.\nШошго бүр дээр дарж уншаарай.', 'The guests’ bags.\nTap each tag and read it.'], ask: ['Хэний ачаа вэ?\nСонсоод чемоданыг нь дараарай.', 'Whose bag is it?\nListen, then tap the suitcase.'],
        rounds: [{ who: 'beomsu', say: '린은 베트남 사람이에요.', right: 2 }, { who: 'beomsu', say: '톰은 미국 사람이에요.', right: 3 }, { who: 'beomsu', say: '볼드는 몽골 사람이에요.', right: 0 }] }],
      ['write', { word: '나라', say: 'dictate' }],
      ['write', { word: '사람', say: 'dictate' }],
      ['reading', { pic: 'lounge16', id: 'd16-guests', tapRow: true, rows: [['재영', '한국'], ['린', '베트남'], ['톰', '미국'], ['볼드', '몽골']], text: ['Зочдын жагсаалт.\nВьетнам хүн хэн бэ?', 'The guest list.\nWho’s from Vietnam?'], right: 1 }],
      ['listen', { pic: 'lounge16', id: 'd16-bold', talk: [{ w: 'jinhee', t: '볼드는 미국 사람이에요?' }, { w: 'beomsu', t: '아니요, 볼드는 몽골 사람이에요.' }], text: ['Болд аль улсын хүн бэ?', 'Where is Bold from?'], opts: [['Монгол', 'Mongolia'], ['Америк', 'The US'], ['Солонгос', 'Korea'], ['Вьетнам', 'Vietnam']], right: 0 }],
      ['chat', { msgs: [{ who: 'noya', text: '린은 어느 나라 사람?' }], reply: { build: '린은 베트남 사람이에요', also: ['베트남 사람이에요'], tiles: ['린은', '베트남', '미국', '사람이에요', '어느'], text: ['Ноя Линийн тухай асууж байна.', 'Noya is asking about Linh.'], mean: ['Линь вьетнам хүн.', 'Linh is Vietnamese.'] }, after: [{ who: 'noya', text: '응' }] }],
      ['night', { list: ['어느 나라 사람이에요?', '저는 몽골 사람이에요', '나라', '사람', '어느', '진희는 한국 사람이에요', '베트남', '미국'] }],
      ['finish', { says: ['어느 나라 사람이에요?', '저는 몽골 사람이에요'] }],
    ],
  },

  /* ── 17: 하는 일. 도서관 모임에서 학생인지 묻고, 아니라고 말한다 ── */
  17: {
    sign: '도서관', street: 3, who: 'jaeyoung', parts: [1, 6, 1, 5, 2],
    words: ['학생', '회사원', '선생님', '아니에요'],
    says: ['학생이 아니에요', '회사원이에요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign17', word: '도서관', text: SIGN_IN }],
      ['meet', { pic: 'desk17', words: [['학생', 'student'], ['회사원', 'worker'], ['선생님', 'teacher']] }],
      ['frame', { chunks: ['학생이', '아니에요'], gloss: [['оюутан', 'a student'], ['биш', 'not']], whole: ['Оюутан биш.', 'I’m not a student.'], note: [NOT_RULE, ''], swap: { at: 0, words: ['회사원이', '선생님이', '의사가'] } }],
      ['ending', { pair: ['이', '가'], after: ' 아니에요', rule: { show: [['학생', '이'], ['의사', '가']], text: NOT_RULE },
        items: [['선생님', '이', ['Багш биш.', 'I’m not a teacher.']], ['커피', '가', ['Кофе биш.', 'It’s not coffee.']], ['회사원', '이', ['Компанийн ажилтан биш.', 'I’m not an office worker.']], ['주스', '가', ['Жүүс биш.', 'It’s not juice.']]] }],
      ['talk', { pic: 'desk17', who: 'jaeyoung', turns: [
        HELLO, HI(),
        { s: '학생이에요?' },
        { build: '아니요, 학생이 아니에요', tiles: ['네,', '아니요,', '학생이', '회사원이', '아니에요'], goal: [['worker', 1]], text: ['Та компанийн ажилтан.\nОюутан биш гэж хэлээрэй.', 'You work at a company.\nSay you’re not a student.'] },
        { s: '아, 회사원이에요?' }, { pick: ['네, 회사원이에요', '아니요, 회사원이 아니에요', '반가워요'], right: '네, 회사원이에요', goal: [['worker', 1]], text: SAY_BACK },
        { s: '저는 학생이에요.' },
      ] }],
      ['rest', { left: 12 }],
      ['talk', { pic: 'desk17', who: 'beomsu', turns: [
        { s: '안녕하세요. 저는 범수예요.', wait: true }, { pick: ['반가워요', '감사합니다', '이거 주세요'], right: '반가워요', text: SAY_BACK },
        { build: '학생이에요?', tiles: ['회사원이에요?', '학생이에요?', '아니에요', '네,'], text: ['Оюутан уу гэж асуугаарай.', 'Ask if he’s a student.'] },
        { s: '아니요, 학생이 아니에요. 선생님이에요.' }, { pick: ['아, 선생님이에요?', '아, 학생이에요?', '아, 회사원이에요?'], right: '아, 선생님이에요?', text: CHECK_HEARD },
        { s: '네, 한국어 선생님이에요.' },
      ] }],
      ['write', { word: '학생', say: 'dictate' }],
      ['write', { word: '회사원', say: 'dictate' }],
      ['reading', { pic: 'form17', id: 'd17-form', rows: [['이름', '재영'], ['나라', '한국'], ['학생', '네'], ['회사원', '아니요']], text: ['Жэёны бүртгэлийн хуудас.\nАль нь зөв бэ?', 'Jaeyoung’s sign-up form.\nWhich one is right?'], opts: [['Жэён оюутан', 'Jaeyoung is a student'], ['Жэён багш', 'Jaeyoung is a teacher'], ['Жэён компанийн ажилтан', 'Jaeyoung works at a company'], ['Жэён монгол хүн', 'Jaeyoung is Mongolian']], right: 0 }],
      ['listen', { pic: 'desk17', id: 'd17-job', talk: [{ w: 'jaeyoung', t: '진희는 학생이에요?' }, { w: 'beomsu', t: '아니요, 진희는 회사원이에요.' }], text: ['Жинхи юу хийдэг вэ?', 'What does Jinhee do?'], opts: [[['worker', 1]], [['student', 1]], [['teacher', 1]], [['doctor', 1]]], right: 0 }],
      ['chat', { msgs: [{ who: 'yuzu', text: '재영은 회사원이에요?' }], reply: { build: '아니요, 학생이에요', tiles: ['아니요,', '네,', '학생이에요', '회사원이에요'], text: ['Южү Жэёны тухай асууж байна.', 'Yuzu is asking about Jaeyoung.'], mean: ['Үгүй, Жэён оюутан.', 'No, Jaeyoung is a student.'] }, after: [{ who: 'yuzu', text: '아, 학생이에요' }] }],
      ['night', { list: ['학생', '회사원', '선생님', '학생이 아니에요', '회사원이에요', '의사가 아니에요', '아니에요', '어느 나라 사람이에요?'] }],
      ['finish', { says: ['학생이 아니에요', '회사원이에요'] }],
    ],
  },

  /* ── 18: 나도. 노래방에서 취미를 묻고, 같으면 「저도」 ── */
  18: {
    sign: '노래방', street: 3, who: 'jinhee', parts: [1, 6, 2, 5, 2],
    words: ['취미', '여행', '저도', '음악', '한국어'],
    says: ['취미가 뭐예요?', '저도 취미가 음악이에요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign18', word: '노래방', text: SIGN_IN }],
      ['say', { pic: 'karaoke', who: 'jinhee', text: '취미가 뭐예요?', note: ['취미 нь «хобби».\nДуртай зүйлийг нь ингэж асууна.', '취미 means “hobby.”\nAsk this to find out what someone likes.'] }],
      ['meet', { pic: 'karaoke', words: [['음악', 'guitar'], ['여행', 'suitcase']] }],
      ['frame', { chunks: ['취미가', '음악이에요'], gloss: [['хобби', 'hobby'], ['хөгжим', 'music']], whole: ['Миний хобби бол хөгжим сонсох.', 'My hobby is music.'], note: [['Дэвсгэр үсэггүй үгийн ард 가,\nдэвсгэр үсэгтэй бол 이.', 'No bottom letter: 가.\nWith one: 이.'], ''], swap: { at: 1, words: ['여행이에요', '한국어예요', '테니스예요', '요가예요'] } }],
      ['talk', { pic: 'karaoke', who: 'jinhee', turns: [
        HELLO, HI(),
        { s: '취미가 뭐예요?' },
        { build: '취미가 음악이에요', also: LIKES_ALL, hidden: '취미가 ○○이에요', tiles: ['취미가', ...LIKES], text: HOBBY_ANY },
        { s: '저는 취미가 음악이에요.' },
      ] }],
      ['rest', { left: 12 }],
      ['frame', { chunks: ['저도', '취미가', '음악이에요'], gloss: [['би ч бас', 'me too'], ['хобби', 'hobby'], ['хөгжим', 'music']], whole: ['Миний хобби ч бас хөгжим сонсох.', 'My hobby is music, too.'], note: [['Ард нь 도 залгавал\n«ч бас» гэсэн утгатай.', 'Add 도 to mean\n“too” or “also.”'], ''], swap: { at: 0, words: ['진희도', '재영도', '범수도'] } }],
      ['talk', { pic: 'karaoke', who: 'jaeyoung', turns: [
        { s: '안녕하세요. 저는 재영이에요.', wait: true }, { pick: ['반가워요', '감사합니다', '포장이에요'], right: '반가워요', text: SAY_BACK },
        { s: '저는 취미가 여행이에요.' },
        { build: '저도 취미가 여행이에요', tiles: ['저도', '저는', '취미가', '여행이에요', '음악이에요'], goal: [['suitcase', 1]], text: ['Таны хобби ч бас аялах.\n«Би ч бас» гэж эхлээд хоббигоо хэлээрэй.', 'Your hobby is travel too.\nStart with “me too” and say your hobby.'] },
        { s: '아, 반가워요.' },
      ] }],
      ['write', { word: '취미', say: 'dictate' }],
      ['write', { word: '여행', say: 'dictate' }],
      ['reading', { pic: 'nametags', id: 'd18-likes', tapRow: true, rows: [['진희', '음악'], ['재영', '여행'], ['린', '요가'], ['톰', '음악']], text: ['Жинхитэй ижил хоббитой\nхүн хэн бэ?', 'Who has the same hobby\nas Jinhee?'], right: 3 }],
      ['listen', { pic: 'karaoke', id: 'd18-too', talk: [{ w: 'jaeyoung', t: '취미가 뭐예요?' }, { w: 'jinhee', t: '음악이에요.' }, { w: 'beomsu', t: '저도 취미가 음악이에요.' }], text: ['Бөмсүгийн хобби юу вэ?', 'What’s Beomsu’s hobby?'], opts: [['Хөгжим', 'Music'], ['Аялал', 'Travel'], ['Теннис', 'Tennis'], ['Йог', 'Yoga']], right: 0 }],
      ['chat', { msgs: [{ who: 'bito', text: '취미가 뭐예요?' }], reply: { build: '취미가 음악이에요', also: LIKES_ALL, hidden: '취미가 ○○이에요', tiles: ['취미가', ...LIKES], text: ['Бито таны хоббиг асууж байна.', 'Bito is asking about your hobby.'] }, after: [{ who: 'bito', text: '저도!' }] }],
      ['night', { list: ['취미가 뭐예요?', '저도 취미가 음악이에요', '취미', '여행', '저도', '취미가 여행이에요', '음악', '진희도 취미가 음악이에요'] }],
      ['finish', { says: ['취미가 뭐예요?', '저도 취미가 음악이에요'] }],
    ],
  },

  /* ── 19: 나이와 번호. 헬스장 안내대에서 나이를 묻고, 사물함 번호를 듣는다 ── */
  19: {
    sign: '헬스장', street: 3, who: 'jaeyoung', parts: [1, 5, 2, 5, 2],
    words: ['살', '몇', '스물', '서른', '번호'],
    says: ['몇 살이에요?', '스물두 살이에요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign19', word: '헬스장', text: SIGN_IN }],
      ['say', { pic: 'counter19', who: 'jinhee', text: '몇 살이에요?', note: ['몇 нь «хэд», 살 нь «нас».\nНасыг ингэж асууна.', '몇 means “how many,” 살 means “years old.”\nThis is how you ask someone’s age.'] }],
      ['frame', { chunks: ['스물두', '살이에요'], gloss: [['хорин хоёр', 'twenty-two'], ['настай', 'years old']], whole: ['22 настай.', 'I’m 22.'], note: [['Насыг 하나, 둘 гэдэг тоогоор хэлнэ.\n스물 нь 20, 서른 нь 30.', 'Ages use the 하나, 둘 numbers.\n스물 is 20, 서른 is 30.'], ''], swap: { at: 0, words: ['스물한', '스물세', '서른', '서른두'] } }],
      ['talk', { pic: 'counter19', who: 'jaeyoung', turns: [
        { tell: [['Өнөөдөр та фитнесийн\nхүлээн авах ажилтан.', 'Today you work at\nthe gym front desk.'], ''] },
        HELLO, HI(['안녕하세요', '포장이에요', '감사합니다']),
        { build: '몇 살이에요?', tiles: ['몇', '살이에요?', '이름이', '뭐예요?'], text: ['Бүртгэлд нас хэрэгтэй.\nНасыг нь асуугаарай.', 'The form needs an age.\nAsk how old he is.'] },
        { s: '스물두 살이에요.' }, { pick: ['스물두 살이에요?', '서른두 살이에요?', '스물세 살이에요?'], right: '스물두 살이에요?', text: CHECK_HEARD }, { s: '네.', wait: true },
        { who: 'jinhee' }, HELLO, HI(['안녕하세요', '포장이에요', '얼마예요?']),
        { build: '몇 살이에요?', tiles: ['살이에요?', '몇', '뭐예요?', '번호가'], text: ['Энэ хүний насыг ч бас асуугаарай.', 'Ask her age too.'] },
        { s: '서른두 살이에요.' }, { pick: ['스물두 살이에요?', '서른두 살이에요?', '서른 살이에요?'], right: '서른두 살이에요?', text: CHECK_HEARD }, { s: '네.' },
      ] }],
      ['rest', { left: 11 }],
      ['say', { pic: 'counter19', who: 'jinhee', text: '번호가 몇 번이에요?', note: ['번호 нь «дугаар».\nДугаарыг 일, 이, 삼 гэдэг тоогоор хэлнэ.', '번호 means “number.”\nNumbers like this use 일, 이, 삼.'] }],
      ['tags', { pic: 'lockers', cards: [12, 21, 27, 34], text: ['Шүүгээний дугаарууд.\nНэг бүрчлэн дарж сонсоорой.', 'Locker numbers.\nTap each one and listen.'], ask: ['Ямар дугаар гэсэн бэ?\nТэр шүүгээг дараарай.', 'Which number did you hear?\nTap that locker.'],
        rounds: [{ who: 'jaeyoung', say: '이십일 번이에요.', right: 1 }, { who: 'jinhee', say: '삼십사 번이에요.', right: 3 }, { who: 'beomsu', say: '십이 번이에요.', right: 0 }] }],
      ['write', { word: '스물', say: 'dictate' }],
      ['write', { word: '번호', say: 'dictate' }],
      ['reading', { pic: 'counter19', id: 'd19-ages', tapRow: true, rows: [['진희', '서른두 살'], ['재영', '스물두 살'], ['범수', '서른네 살']], text: ['Өнөөдөр бүртгүүлсэн хүмүүс.\nХамгийн залуу нь хэн бэ?', 'Today’s new members.\nWho’s the youngest?'], right: 1 }],
      ['listen', { pic: 'counter19', id: 'd19-age', talk: [{ w: 'jaeyoung', t: '범수는 몇 살이에요?' }, { w: 'jinhee', t: '범수는 서른네 살이에요.' }], text: ['Бөмсү хэдэн настай вэ?', 'How old is Beomsu?'], opts: ['24', '30', '34', '43'], right: 2 }],
      ['chat', { msgs: [{ who: 'solio', text: '몇 번이에요?' }], reply: { build: '이십칠 번이에요', tiles: ['이십칠', '칠십이', '번이에요', '살이에요'], text: ['Таны шүүгээ 27 дугаартай.\nХариу бичээрэй.', 'Your locker is number 27.\nWrite back.'] }, after: [{ who: 'solio', text: '감사합니다.' }] }],
      ['night', { list: ['몇 살이에요?', '스물두 살이에요', '서른두 살이에요', '번호', '몇', '살', '스물', '서른'] }],
      ['finish', { says: ['몇 살이에요?', '스물두 살이에요'] }],
    ],
  },

  /* ── 20: 내 소개. 린의 소개 글을 읽고, 이름과 나라, 하는 일, 나이 네 줄을 지어 단체방에 보낸다 ── */
  20: {
    sign: '한옥', street: 3, who: 'jinhee', parts: [1, 5, 1, 3, 2],
    words: ['잘 부탁해요'],
    says: ['잘 부탁해요'],
    steps: [
      ['recall', { n: 10 }],
      ['sign', { pic: 'sign20', word: '한옥', text: SIGN_IN }],
      ['say', { pic: 'room15', who: 'jinhee', text: '잘 부탁해요', note: ['Танилцуулгынхаа сүүлд хэлнэ.\n«Сайн найзууд болцгооё» гэсэн утгатай.', 'Say it at the end of an introduction.\nIt means “I look forward to getting to know you.”'] }],
      ['reading', { pic: 'porch20', id: 'd20-linh', rows: [['린', '', { mid: true, big: 1.3 }], ['베트남 사람이에요.'], ['학생이에요.'], ['스물세 살이에요.'], ['잘 부탁해요.']], text: ['Линь танилцуулгаа бичжээ.\nТаарахгүй нь аль вэ?', 'Linh posted an introduction.\nWhich one doesn’t match?'], opts: [['Вьетнам хүн', 'From Vietnam'], ['Оюутан', 'A student'], ['23 настай', '23 years old'], ['Багш', 'A teacher']], right: 3 }],
      ['talk', { pic: 'room15', who: 'jaeyoung', turns: [
        { tell: [['Шинэ хүмүүс ирлээ.\nӨөрийгөө танилцуулаарай.', 'Some new people are here.\nIntroduce yourself.'], ''] },
        { s: '안녕하세요. 이름이 뭐예요?' }, MY_NAME(['저는', '@', '이에요', '예요']),
        { s: '어느 나라 사람이에요?' }, MY_COUNTRY(),
        { s: '학생이에요?' }, MY_JOB(),
        { s: '몇 살이에요?' }, MY_AGE(),
        { s: '반가워요.' }, { pick: ['잘 부탁해요', '포장이에요', '얼마예요?'], right: '잘 부탁해요', text: ['Танилцуулгаа юугаар дуусгах вэ?', 'How do you finish?'] },
      ] }],
      ['rest', { left: 8 }],
      ['chat', { msgs: [{ who: '톰', text: '안녕하세요. 저는 톰이에요.' }, { who: '톰', text: '미국 사람이에요. 선생님이에요.' }, { who: '톰', text: '잘 부탁해요.' }],
        reply: [
          MY_NAME(['저는', '@', '이에요', '예요'], ['Одоо таны ээлж.\nЭхлээд нэрээ бичээрэй.', 'Now it’s your turn.\nFirst, your name.']),
          { build: '몽골 사람이에요', also: FROM, hidden: '○○ 사람이에요', tiles: ['저는', '몽골', '한국', '베트남', '미국', '사람이에요'], text: ['Дараа нь улсаа бичээрэй.\nАль нь ч болно.', 'Next, where you’re from.\nAny of these is fine.'] },
          { build: '학생이에요', also: DOING, hidden: '○○이에요', tiles: ['학생', '회사원', '선생님', '의사', '이에요', '예요'], text: ['Юу хийдгээ бичээрэй.\nАль нь ч болно.', 'Then what you do.\nAny of these is fine.'] },
          { build: '스물두 살이에요', also: OLD, hidden: '○○ 살이에요', tiles: [...AGES, '살이에요'], text: ['Сүүлд нь насаа бичээрэй.\nХэд ч байсан болно.', 'Last, your age.\nAny age is fine here.'] },
        ],
        after: [{ who: '진희', text: '반가워요.' }, { who: '톰', text: '잘 부탁해요.' }], done: ['Та өөрийгөө солонгосоор\nтанилцууллаа.', 'You introduced yourself\nin Korean.'] }],
      ['write', { word: '잘 부탁해요', say: 'dictate' }],
      ['listen', { pic: 'room15', id: 'd20-jaeyoung', talk: [{ w: 'jaeyoung', t: '안녕하세요. 저는 재영이에요.' }, { w: 'jaeyoung', t: '한국 사람이에요. 학생이에요.' }, { w: 'jaeyoung', t: '스물두 살이에요. 잘 부탁해요.' }], text: ['Жэён юуны тухай хэлээгүй вэ?', 'What didn’t Jaeyoung mention?'], opts: [['Нэр', 'His name'], ['Нас', 'His age'], ['Хобби', 'His hobby'], ['Улс', 'His country']], right: 2 }],
      ['chat', { msgs: [{ who: 'mongle', text: '린은 몇 살이에요?' }], reply: { build: '스물세 살이에요', tiles: ['스물세', '스물두', '살이에요', '번이에요'], text: ['Линийн танилцуулгыг санаарай.', 'Think back to Linh’s introduction.'], mean: ['Линь 23 настай.', 'Linh is 23.'] }, after: [{ who: 'mongle', text: '네!' }] }],
      ['night', { list: ['잘 부탁해요', '반가워요', '이름이 뭐예요?', '어느 나라 사람이에요?', '몇 살이에요?', '취미가 뭐예요?', '저는 몽골 사람이에요', '학생이 아니에요'] }],
      ['finish', { says: ['저는 @이에요', '저는 몽골 사람이에요', '잘 부탁해요'] }],
    ],
  },

  /* ── 21: 확인하는 날. 간판과 메뉴판을 읽고, 주문하고, 나를 소개한 뒤 TOPIK I 꼴 문항 넷 ── */
  // 문항은 Day 20까지 나온 낱말로만 새로 썼다(기출 문항, 지문, 음원을 쓰지 않았다). topik은 TOPIK I에서 같은 꼴인 문항 번호다.
  //   듣기 둘: 7~10번 꼴(짧은 대화를 듣고 어디인지 고른다). 읽기 둘: 40~42번 꼴(안내문이나 광고를 읽고 맞지 않는 것을 고른다)을 메뉴판과 모임 안내문으로 옮겼다.
  21: {
    sign: '집', street: 3, who: 'jaeyoung', set: 'check', parts: [3, 1, 1],
    words: [],
    says: [],
    steps: [
      ['sign', { pic: 'sign21', word: '집', text: ['Өнөөдөр сурснаа шалгана.\nБүгдийг өөрөө хийнэ.', 'Today you check what you know.\nYou do it all yourself.'] }],
      ['reading', { pic: 'menu9', id: 'd21-menu', tapRow: true, rows: [['아메리카노', '3,000'], ['라테', '4,000'], ['주스', '5,000'], ['케이크', '5,000'], ['물', '1,000']], text: ['Латте хэдэн вон бэ?\nТохирох мөрийг дараарай.', 'How much is a latte?\nTap that line.'], right: 1 }],
      ['talk', { pic: 'counter14', who: 'jaeyoung', turns: [
        HELLO, { pick: ['감사합니다', '안녕하세요', '포장이에요'], right: '안녕하세요', text: ['Эхлээд мэндлээрэй.', 'Say hello first.'] },
        { order: '따뜻한 라테 한 잔 주세요', goal: [['hotlatte', 1]], tiles: ['라테', '아이스', '따뜻한', '한 잔', '두 잔', '주세요'], stay: true },
        { s: '여기서 드세요?' }, { pick: ['아니요, 포장이에요', '네', '카드예요'], right: '아니요, 포장이에요', goal: [['bag', 1]], text: ['Та авч явна.', 'You’re taking it to go.'] },
        { s: '사천 원이에요.' }, { price: 4000, opts: [3000, 4000, 5000, 14000] },
        { s: '카드예요?' }, { pick: ['네, 카드예요', '아니요', '이거요?'], right: '네, 카드예요', goal: [['card', 1]], text: ['Та картаар төлнө.', 'You’re paying by card.'] },
        { pick: ['얼마예요?', '감사합니다', '안녕하세요'], right: '감사합니다', text: ['Бүгд бэлэн боллоо.\nЮу гэх вэ?', 'It’s all ready.\nWhat do you say?'] },
      ] }],
      ['talk', { pic: 'room15', who: 'beomsu', turns: [
        { tell: [['Шинэ хүнтэй уулзлаа.\nӨөрийгөө танилцуулаарай.', 'You just met someone new.\nIntroduce yourself.'], ''] },
        { s: '안녕하세요.', wait: true }, HI(['안녕하세요', '감사합니다', '포장이에요']),
        { s: '이름이 뭐예요?' }, MY_NAME(['저는', '@', '이에요', '예요', '나라']),
        { s: '어느 나라 사람이에요?' }, MY_COUNTRY(),
        { s: '학생이에요?' }, MY_JOB(),
        { s: '몇 살이에요?' }, MY_AGE(),
        { s: '반가워요. 잘 부탁해요.' }, { pick: ['잘 부탁해요', '이거 주세요', '아니요'], right: '잘 부탁해요', text: SAY_BACK },
      ] }],
      ['quiz', { items: [
        { id: 'd21-l1', topik: [7, 10], talk: [{ w: 'beomsu', t: '아메리카노 한 잔 주세요.' }, { w: 'jinhee', t: '네, 여기서 드세요?' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['카페', '도서관', '헬스장', '노래방'], right: 0 },
        { id: 'd21-l2', topik: [7, 10], talk: [{ w: 'jaeyoung', t: '노래 번호가 몇 번이에요?' }, { w: 'jinhee', t: '이십칠 번이에요.' }], text: ['Тэд хаана байна вэ?', 'Where are they?'], opts: ['빵집', '노래방', '도서관', '헬스장'], right: 1 },
        { id: 'd21-r1', topik: [40, 42], pic: 'menu9', rows: [['아메리카노', '3,000'], ['라테', '4,000'], ['주스', '5,000'], ['케이크', '5,000'], ['물', '1,000']], text: ['Цэстэй таарахгүй нь аль вэ?', 'Which one doesn’t match the menu?'], opts: ['라테는 사천 원이에요.', '케이크는 오천 원이에요.', '물은 천 원이에요.', '주스는 삼천 원이에요.'], right: 3 },
        { id: 'd21-r2', topik: [40, 42], pic: 'notice21', rows: [['한국어 모임', '', { mid: true, big: 1.3 }], ['한강 카페', '', { mid: true }], ['선생님', '범수'], ['만 원', '', { mid: true }]], text: ['Зартай таарахгүй нь аль вэ?', 'Which one doesn’t match the notice?'], opts: ['한국어 모임이에요.', '한강 카페예요.', '선생님은 범수예요.', '모임은 오천 원이에요.'], right: 3 },
      ] }],
    ],
  },
};
