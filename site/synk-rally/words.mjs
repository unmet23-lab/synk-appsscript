// 길 위의 낱말. 화면에 뜻을 보일 때와, 얼마나 익었는지 셀 때 쓴다.
// 뜻은 앱이 준 묶음(deck)에 있으면 그것을 쓰고, 없으면 여기 것을 쓴다.
export const WORDS = {
  L: { ko: '왼쪽', mn: 'зүүн гар тал', en: 'left' }, R: { ko: '오른쪽', mn: 'баруун гар тал', en: 'right' },
  slow: { ko: '천천히', mn: 'аажуухан', en: 'slowly' }, fast: { ko: '빨리', mn: 'хурдан', en: 'quickly' },
  1: { ko: '하나', mn: 'нэг, хамгийн огцом', en: 'one, the sharpest' }, 2: { ko: '둘', mn: 'хоёр, дунд зэрэг', en: 'two, in the middle' }, 3: { ko: '셋', mn: 'гурав, бага зэрэг', en: 'three, just a little' },
  50: { ko: '오십', mn: 'тавь', en: 'fifty' }, 100: { ko: '백', mn: 'зуу', en: 'a hundred' },          // 두 커브 사이의 거리. 화면에는 띄우지 않고 결과에만 적는다
  서울역: { ko: '서울역', mn: 'Сөүл буудал', en: 'Seoul Station' }, 시청: { ko: '시청', mn: 'хотын захиргаа', en: 'City Hall' }, 시장: { ko: '시장', mn: 'зах', en: 'market' }, 박물관: { ko: '박물관', mn: 'музей', en: 'museum' },
};
/** 이 자리에서 알아들어야 하는 낱말들 */
export const keysOf = (p) => (p.kind === 'turn' ? [p.dir < 0 ? 'L' : 'R', ...(p.sized ? [String(p.n)] : [])] : p.kind === 'fork' ? [p.ids[0]] : [p.kind]);

/** 이 자리 앞에서 함께 들린 거리 */
export const farOf = (p) => ['50', '100'].filter((k) => p.kind === 'turn' && p.ids.includes(WORDS[k].ko));

/**
 * 도움은 익은 만큼 걷힌다. 2 처음 만난 말: 화살표와 뜻까지 바로 / 1 한두 번 맞힌 말: 손이 머뭇거릴 때만 한글을 / 0 익은 말: 목소리만
 * known은 { 낱말: 이어서 맞힌 수 }이고 앱의 keep에 담겨 다음 판으로 이어진다.
 */
export const help = (known, key) => { const n = known[key] ?? 0; return n < 1 ? 2 : n < 3 ? 1 : 0; };
export const learn = (known, key, ok) => { const n = known[key] ?? 0; known[key] = ok ? Math.min(6, n + 1) : Math.max(0, Math.min(n, 3) - 2); };

/** 말 묶음에서 이 낱말을 찾는다 */
export function dictionary(deck, lang) {
  const by = new Map((deck?.items ?? []).map((i) => [i.ko, i]));
  return { item: (ko) => by.get(ko) ?? null, mean: (key) => { const w = WORDS[key]; if (!w || lang === 'ko') return ''; return (/^\d$/.test(key) ? null : by.get(w.ko)?.mean?.[lang]) ?? w[lang] ?? w.en; } };
}

// 화면에 나오는 말. 몽골어와 영어가 먼저고 한국어도 갖춘다
const T = {
  title: { ko: '말이 켜는 길', mn: 'Үг асаадаг зам', en: 'The road that words light up' }, go: { ko: '눌러서 출발해요', mn: 'Дараад хөдөлье', en: 'Tap to set off' }, wait: { ko: '목소리를 받고 있어요', mn: 'Дуу хоолойг татаж байна', en: 'Getting the voice' }, wake: { ko: '톡 치면 소리가 나요', mn: 'Нэг товшвол дуу гарна', en: 'Tap once for sound' },
  drag: { ko: '손가락으로 끌어요', mn: 'Хуруугаараа чирээрэй', en: 'Drag with your finger' }, keys: { ko: '마우스로 끌거나 화살표 키', mn: 'Хулганаар чирэх эсвэл сумтай товч', en: 'Drag, or use the arrow keys' },
  pause: { ko: '잠깐 쉬어요', mn: 'Түр амаръя', en: 'Taking a break' }, resume: { ko: '계속 달리기', mn: 'Үргэлжлүүлэх', en: 'Keep driving' }, restart: { ko: '처음부터', mn: 'Эхнээс нь', en: 'Start over' }, leave: { ko: '나가기', mn: 'Гарах', en: 'Leave' }, sound: { ko: '소리', mn: 'Дуу', en: 'Sound' }, on: { ko: '켬', mn: 'Асаалттай', en: 'On' }, off: { ko: '끔', mn: 'Унтраалттай', en: 'Off' },
  speed: { ko: '빠르기', mn: 'Хурд', en: 'Pace' }, easy: { ko: '느긋하게', mn: 'Тайван', en: 'Easy' }, normal: { ko: '보통', mn: 'Энгийн', en: 'Normal' }, fast: { ko: '빠르게', mn: 'Хурдан', en: 'Fast' },
  again: { ko: '한 번 더', mn: 'Дахиад нэг', en: 'One more lap' }, next: { ko: '다음 밤으로', mn: 'Дараагийн шөнө рүү', en: 'On to the next night' }, full: { ko: '온 동네에 불이 켜졌어요', mn: 'Бүх гудамж гэрэлтлээ', en: 'Every light in town is on' }, dark: { ko: '아직 깜깜한 곳', mn: 'Харанхуй хэвээр', en: 'Still dark' }, tap: { ko: '꺼진 등을 눌러 다시 들어 보세요', mn: 'Унтарсан дэнлүүг дарж дахин сонсоорой', en: 'Tap a dark lantern to hear it again' }, last: { ko: '지난번', mn: 'Өмнөх', en: 'Last time' }, time: { ko: '이번', mn: 'Энэ удаа', en: 'This time' },
};
export const text = (lang) => (key) => T[key][lang] ?? T[key].en;
