'use strict';
/**
 * 몽골 이름 → 한글 표기(무의존 순수 모듈) — 09시 「손글씨이름」 편의 댓글 이름 답글과 다음 편 소재 순환에 쓴다.
 *
 *   const { 변환하기, 이름뽑기, 답글문구, 안전검사 } = require('./몽골이름한글');
 *   변환하기('Анужин бичиж өгөөч')
 *     // → { 허용: true, 원래이름: 'Анужин', 이름: 'Анужин', 한글: '아누진', 후보: ['아누진'], 음절: ['아','누','진'], 음절분해: [...], 출처: '사전' }
 *   변환하기('@someone 99112233')   // → { 허용: false, 사유: '연락처 · 핸들 · 주소' }
 *   답글문구(결과)                    // → 'Анужин → 아누진 ✍️'  (후보가 둘이면 'Наран → 나란 / 나랑 ✍️')
 *   변환하기('Hongorzul ❤️', { 이름게시물: true })   // 이름 게시물 댓글 — 라틴 단독 1어절도 받는다(→ Хонгорзул · 홍고르줄). 'Nice' · 'Queen' 같은 영어 일반 낱말은 거절
 *   안전검사(글, { 이름게시물 })          // 옵션은 변환하기와 같다. 기본({ 이름게시물: false })은 예전 동작 그대로
 *
 * 안전 규칙(docs/마케팅/기획장부/LAB.md 43줄 「이름 답글」): 자기 이름 하나를 적은 댓글에만 답한다.
 *   남의 이름(가족 · 친구 속격 포함) · 유명인 · 전체 이름(채움말을 뺀 뒤 2어절 이상 — 부칭 · 성 · 머리글자) · 욕설 · 연락처(숫자(전각 포함) · 전화 · 메일 · 주소 · @핸들)
 *   · 일반 감상 댓글(「Гоё бичлэг байна」 · 「Nice video!」)은 건너뛴다. 유명인 · 금지어는 라틴→키릴 변환과 장모음 축약 뒤의 이름에도 다시 본다.
 *   라틴 글자만으로 쓴 이름은 정본 사전에 있거나 이름 요청 신호어(name · ner · neriig · bichij · write · call)가 있을 때만 받는다(korean · solongos 같은 화제어는 신호가 아니다).
 *   (기본 모드의 「정본 사전」은 2026-12-08 확장 전 77종 — 확장 이름은 이름게시물 모드 · 신호어가 있을 때 라틴으로 받는다.)
 *   이름게시물 모드는 라틴 단독 1어절을 신호어 없이 받되 영어비이름 낱말은 거절하고, 사전은 하이픈 무시(Nandinerdene) · 너그러운 꼴(Odzaya · Temuujin)까지 찾는다.
 *   요청 신호어가 없는 두 어절 이상의 키릴 감상 문장에서 남은 미등록 낱말도 일반 감상 댓글로 건너뛴다.
 * 표기: 정본 사전(실제 편 · 관례 표기)이 먼저, 없으면 국립국어원 외래어 표기 원칙(몽골어 표기 시안)을 따른 규칙 변환기.
 *   - 하이픈 이름은 부분마다 바꿔 붙인다(Бат-Эрдэнэ → 바트 + 에르데네).
 *   - 장모음(аа · ээ · ий · оо · уу · өө · үү)은 하나로 줄인다(Болормаа → 볼로르마).
 *   - 받침: н → ㄴ(г · х · к 앞은 ㅇ) · м → ㅁ · л → ㄹ · нг+모음 → ㅇ + ㄱ(Солонго → 솔롱고). 그 밖의 자음 끝은 「ㅡ」를 붙인다
 *     (т → 트 · р → 르 · х → 흐 · г → 그), ж · ч · ш 끝은 「ㅣ」(지 · 치 · 시).
 *   - 모음 사이 · 자음 뒤의 л은 앞 음절에 ㄹ 받침을 더한다(Хулан → 훌란 · Хүслэн → 후슬렌).
 *   - ө · ү → ㅜ(Төгөлдөр → 투굴두르), о → ㅗ, у → ㅜ, ы · й(모음 뒤) → ㅣ, я · е · ё · ю → ㅑ · ㅖ · ㅛ · ㅠ, ш+모음은 반모음(Мишээл → 미셸).
 */

// ─────────────────────────────── 한글 조합 ───────────────────────────────
const 초성 = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const 중성 = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const 종성 = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

function 조합(초, 중, 종 = '') {
  const a = 초성.indexOf(초), b = 중성.indexOf(중), c = 종성.indexOf(종);
  if (a < 0 || b < 0 || c < 0) throw new Error(`한글 조합 불가: ${초}${중}${종}`);
  return String.fromCharCode(0xac00 + (a * 21 + b) * 28 + c);
}

/** 완성형 음절 하나를 { 음절, 초성, 중성, 종성 }으로 나눈다(한글이 아니면 null) */
function 음절풀기(글자) {
  const c = String(글자).codePointAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return null;
  return { 음절: 글자, 초성: 초성[Math.floor(c / 588)], 중성: 중성[Math.floor((c % 588) / 28)], 종성: 종성[c % 28] };
}
const 음절분해 = (한글) => Array.from(String(한글 || '')).map(음절풀기).filter(Boolean);

// ─────────────────────────────── 정본 사전 ───────────────────────────────
// 값이 배열이면 둘로 갈리는 표기(답글은 「한글1 / 한글2」). 첫째가 1순위.
const 기본사전 = Object.freeze({
  'Бат-Эрдэнэ': '바트에르데네',
  'Анужин': '아누진',
  'Тэмүүлэн': '테물렌',
  'Хулан': '훌란',
  'Энхжин': '엥흐진',
  'Номин': '노민',
  'Мөнх-Эрдэнэ': '뭉흐에르데네',
  'Солонго': '솔롱고',
  'Болормаа': '볼로르마',
  'Төгөлдөр': '투굴두르',
  'Мишээл': '미셸',
  'Гантулга': '간툴가',
  'Билгүүн': '빌군',
  'Уянга': '오양가',
  'Хүслэн': '후슬렌',
  'Амина': '아미나',
  'Эгшиглэн': '에그시글렌',
  'Намуун': '나문',
  'Тэнгис': '텡기스',
  'Чингүүн': '칭군',
  'Батбаяр': '바트바야르',
  'Цэцэг': '체첵',
  'Наран': ['나란', '나랑'],
  'Сарнай': '사르나이',
  'Оюун': '오윤',
  'Оюунчимэг': '오윤치메그',
  'Оюунаа': '오유나',
  'Мөнхбат': '뭉흐바트',
  'Ганбаатар': '간바타르',
  'Сүхбаатар': '수흐바타르',
  'Батзориг': '바트조리그',
  'Ганзориг': '간조리그',
  'Энхбаяр': '엥흐바야르',
  'Энхтуяа': '엥흐투야',
  'Нармандах': '나르만다흐',
  'Отгонбаяр': '오트곤바야르',
  'Ариунаа': '아리우나',
  'Хонгор': '홍고르',
  'Сэлэнгэ': '셀렝게',
  'Цолмон': '촐몬',
  'Эрдэнэ': '에르데네',
  'Баярмаа': '바야르마',
  'Алтанцэцэг': '알탄체첵',
  'Золбоо': '졸보',
  'Мөнхзул': '뭉흐줄',
  'Дорж': '도르지',
  'Ганбат': '간바트',
  'Тэмүүжин': '테무진',
  'Төмөр': '투무르',
  'Батцэцэг': '바트체첵',
  'Сувд': '수브드',
  'Ану': '아누',
  'Марал': '마랄',
  'Гэрэл': '게렐',
  'Сайнбаяр': '사인바야르',
  'Анхбаяр': '앙흐바야르',
  'Мандах': '만다흐',
  'Нандин': '난딘',
  'Одгэрэл': '오드게렐',
  'Энхбат': '엥흐바트',
  'Дэлгэр': '델게르',
  'Хангай': '항가이',
  'Алтай': '알타이',
  'Ундрах': '운드라흐',
  'Сэцэн': '세첸',
  'Отгон': '오트곤',
  'Түвшин': '투브신',
  'Мөнхжин': '뭉흐진',
  'Даваа': '다바',
  'Пүрэв': '푸레브',
  'Энхмаа': '엥흐마',
  'Ганчимэг': '간치메그',
  'Баатар': '바타르',
  'Наранцэцэг': '나란체첵',
  'Анар': '아나르',
  'Түшиг': '투시그',
  'Энхсайхан': '엥흐사이한',
  'Номин-Эрдэнэ': '노민에르데네',
});
// 2026-12-08 확장 — SNS 이름 게시물 댓글에서 실제로 받은 이름들(관례 표기). Нарангэрэл은 규칙(나랑게렐) 대신 관례 「나란게렐」.
const 확장사전 = Object.freeze({
  'Нандин-Эрдэнэ': '난딘에르데네',
  'Халиун': '할리운',
  'Дөлгөөн': '둘군',
  'Анир': '아니르',
  'Нарангэрэл': '나란게렐',
  'Одзаяа': '오드자야',
  'Алтанчимэг': '알탄치메그',
  'Номингэрэл': '노민게렐',
  'Отгонцэцэг': '오트곤체첵',
  'Маргад': '마르가드',
  'Ундрам': '운드람',
  'Хонгорзул': '홍고르줄',
  'Ариунзаяа': '아리운자야',
  'Мичидмаа': '미치드마',
  'Аминзаяа': '아민자야',
  'Энхлэн': '엥흘렌',
  'Байгал': '바이갈',
  'Цолмонбаатар': '촐몬바타르',
  'Амарбат': '아마르바트',
  'Анударь': '아누다리',
  'Ялгуун': '얄군',
  'Дэлгэрмаа': '델게르마',
  'Огторгуй': '오그토르고이',
  'Бөхбат': '부흐바트',
  'Амингоо': '아민고',
  'Эсүй': '에수이',
  'Гантөр': '간투르',
  'Амирлан': '아미를란',
  'Агиймаа': '아기마',
  'Гоомарал': '고마랄',
  'Шинэбаяр': '시네바야르',
  'Анхилуун': '앙힐룬',
  'Ангараг': '앙가락',
  'Сүндэръяа': '순데르야',
  'Цэвэгдорж': '체베그도르지',
  'Баярцэцэг': '바야르체첵',
  'Дүүрэнбаяр': '두렌바야르',
  'Дорждэрэм': '도르지데렘',
  'Мөнхномин': '뭉흐노민',
  'Нарансолонго': '나란솔롱고',
  'Цэлмэгнаран': '첼메그나란',
  'Есөн-Эрдэнэ': '예순에르데네',
  'Будханд': '부드한드',
  'Бүжинлхам': '부진르함',
  'Туул': '툴',
  'Улсболд': '울스볼드',
  'Номинзул': '노민줄',
  'Анирлан': '아니를란',
  'Нандинсувд': '난딘수브드',
  'Энхмөрөн': '엥흐무룬',
  'Анунгоо': '아눙고',
  'Цэрмаа': '체르마',
  'Энхрийлэн': '엥흐릴렌',
  'Сувд-Эрдэнэ': '수브드에르데네',
  'Должинсүрэн': '돌진수렌',
  'Оюунтунгалаг': '오윤퉁갈락',
});
const 정본사전 = Object.freeze({ ...기본사전, ...확장사전 });
// 기본 사전(확장 전 정본 77종) 키 — 기본 모드(이름게시물:false)에서 요청 신호어 없는 라틴 단독 낱말과
// 키릴 2어절 감상 문장 차단을 무력화할 수 있는 사전 범위(GC10 — 확장사전 일치는 「Огторгуй гоё байна」를 통과시키지 못한다)
const 기본사전키 =new Set(Object.keys(기본사전).map((k) => k.toLowerCase().replace(/ё/g, 'е')));

// ─────────────────────────────── 안전 필터 ───────────────────────────────
// 욕설 · 비하(몽골어 · 러시아어 · 영어 · 한국어 줄기) — 낱말 줄기가 어디든 들어 있으면 거절
const 금지어 = ['хуй', 'пизд', 'бляд', 'блят', 'сука', 'ёба', 'еба', 'ебл', 'залуп', 'мудак', 'гичий', 'новш', 'пизда', 'өлөгч', 'тэнэг', 'золиг', 'хогийн', 'fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'nigg', 'whore', 'slut', 'porn', 'sex', 'секс', 'порн', '씨발', '시발', '병신', '개새', '좆', '존나', '섹스'];
// 유명인 · 정치인 · 역사 인물 · 아이돌(낱말 단위 — 앞머리가 같으면 거절. 짧은 이름은 낱말 전체가 같을 때만)
const 유명인 = ['чингис', 'чингисхаан', 'хубилай', 'өгэдэй', 'путин', 'трамп', 'байден', 'обама', 'сталин', 'ленин', 'гитлер', 'хүрэлсүх', 'оюун-эрдэнэ', 'элбэгдорж', 'баттулга', 'зеленский', 'си', 'жинпин', 'ким', 'чонын',
  'chinggis', 'genghis', 'putin', 'trump', 'biden', 'obama', 'stalin', 'hitler', 'khurelsukh', 'xi', 'jinping', 'zelensky',
  'bts', 'blackpink', 'jungkook', 'jimin', 'taehyung', 'jennie', 'jisoo', 'чонгук', 'чимин', 'тэхён', 'жэнни', 'жису', 'бтс', 'блэкпинк', 'messi', 'ronaldo', 'месси', 'роналдо'];
const 유명인앞머리 = 유명인.filter((x) => x.length >= 5);
// 남의 이름을 묻는 말(친구 · 가족 · 연인)
const 남의이름말 = ['найз', 'ээж', 'аав', 'эгч', 'ах', 'дүү', 'хүү', 'охин', 'хайрт', 'нөхөр', 'эхнэр', 'өвөө', 'эмээ', 'хүүхэд',
  // 속격 · 소유격 · 공동격(「Миний аавын нэр …」 꼴)
  'аавын', 'ээжийн', 'эгчийн', 'ахын', 'дүүгийн', 'найзын', 'найзтай', 'охины', 'охиных', 'хүүгийн', 'нөхрийн', 'эхнэрийн', 'хайртын', 'хайртай', 'өвөөгийн', 'эмээгийн', 'багшийн', 'багш', 'хүүхдийн', 'аавынх', 'ээжийнх',
  'aaviin', 'eejiin', 'naiziin', 'naizin', 'egchiin', 'friend', 'mom', 'dad', 'sister', 'brother', 'son', 'daughter', 'wife', 'husband', 'girlfriend', 'boyfriend', 'мама', 'папа', 'друг', 'подруг'];

const 최대길이 = 24;
const 최소길이 = 2;

// 이모지 · 그림 기호 · 변형 선택자 · ZWJ
const 이모지 = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0F}\u{200D}\u{20E3}]/gu;

const 키릴 = 'а-яёөүА-ЯЁӨҮ';
const 라틴 = 'A-Za-zÖöÜü';
const 이름낱말꼴 = new RegExp(`^(?:[${키릴}]+(?:-[${키릴}]+)*|[${라틴}]+(?:-[${라틴}]+)*)$`);
const 라틴글자 = new RegExp(`[${라틴}]`);

/** 댓글 원문 단계의 연락처 · 핸들 · 주소 · 숫자 · 욕설 · 남의 이름 검사(정규화 전) */
function 원문검사(글) {
  const s = String(글 ?? '');
  if (!s.trim()) return { 허용: false, 사유: '빈 글' };
  // GC2 — 전각(＠) · 글자에 붙은(hi@Anujin) @핸들도 거절한다(NFKC 정규화본도 함께 본다)
  const 호환 = s.normalize('NFKC');
  if ([s, 호환].some((x) => /[@＠][\p{L}\p{N}_.]+/u.test(x))) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i.test(s)) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(s)) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/(^|[^\w])@[\p{L}\p{N}_.]+/u.test(s)) return { 허용: false, 사유: '연락처 · 핸들 · 주소' };
  if (/\p{Nd}/u.test(s)) return { 허용: false, 사유: '숫자 · 전화번호' };
  const 낮춤 = s.toLowerCase();
  if (금지어.some((w) => 낮춤.includes(w))) return { 허용: false, 사유: '금지어 · 욕설' };
  const 낱말들 = 낮춤.replace(이모지, ' ').split(/[^\p{L}-]+/u).filter(Boolean);
  if (낱말들.some((w) => 남의이름말.includes(w) || /^найз/.test(w) || 가족속격.test(w))) return { 허용: false, 사유: '남의 이름' };
  return { 허용: true, 사유: null };
}

const 가족속격 = /^(ээж|аав|эгч|ах|дүү|хүү|багш|эмээ|өвөө)(ийн|ын|гийн|ийнх|ынх)$/;
/** 이름(하이픈 조각 포함)이 가족 · 친구 말인지 — GC8 라틴→키릴 재검사용 */
function 남의이름낱말인가(이름) {
  const l = String(이름).toLowerCase();
  const 붙임 = l.replace(/-/g, '');
  return [l, 붙임, ...l.split('-')].filter(Boolean).some((w) => 남의이름말.includes(w) || /^найз/.test(w) || 가족속격.test(w));
}

/** 낱말들(소문자)에 유명인 · 금지어가 있는지 — 있으면 사유, 없으면 null */
const 라틴중복축약 = (s) => String(s).toLowerCase().replace(/([a-z])\1+/g, '$1');
const 유명인정규화 = Object.freeze([...new Set(유명인.flatMap((x) => { const n = x.replace(/-/g, ''); return [x, n, 라틴중복축약(x), 라틴중복축약(n)]; }))]);
const 유명인앞머리정규화 = Object.freeze(유명인정규화.filter((x) => x.length >= 5));
function 유명인금지(낱말들) {
  // CC3 — 하이픈을 뺀 붙임 꼴(Пу-тин → путин) · GC7 — 라틴 중복 글자 축약(Truump → trump, Jiisoo → jiso)까지 본다
  const 낮춤들 = 낱말들.flatMap((w) => {
    const l = String(w).toLowerCase();
    // 붙여 쓰는 일반 합성 이름만 허용하고 하이픈 표기와 그 변형은 계속 검사한다.
    if (l === 'оюунэрдэнэ') return [];
    const 붙임 = l.replace(/-/g, '');
    return [l, 붙임, ...l.split('-'), 라틴중복축약(l), 라틴중복축약(붙임), ...l.split('-').map(라틴중복축약)];
  }).filter(Boolean);
  if (낮춤들.some((w) => 유명인정규화.includes(w) || 유명인앞머리정규화.some((c) => w.startsWith(c)))) return '유명인 · 정치인';
  if (낮춤들.some((w) => 금지어.some((x) => w.includes(x)))) return '금지어 · 욕설';
  return null;
}

/** 장모음 · 긴 이를 하나로 줄인 키릴 꼴(유명인 · 금지어 재검사용) */
const 장모음축약 = (s) => String(s).toLowerCase().replace(/аа/g, 'а').replace(/ээ/g, 'э').replace(/оо/g, 'о').replace(/уу/g, 'у').replace(/өө/g, 'ө').replace(/үү/g, 'ү').replace(/ий/g, 'и').replace(/ии/g, 'и').replace(/ый/g, 'ы');

/** 이름 하나(정규화 뒤) 단계의 검사 — 유명인 · 어절 · 길이 · 문자 꼴 */
function 이름검사(이름) {
  const s = String(이름 ?? '').trim();
  if (!s) return { 허용: false, 사유: '이름 없음' };
  const 낱말들 = s.split(/\s+/);
  const 먼저 = 유명인금지(낱말들);
  if (먼저 === '유명인 · 정치인') return { 허용: false, 사유: 먼저 };
  // 채움말을 뺀 뒤 두 어절 이상이면 부칭 · 성 · 머리글자가 붙은 전체 이름이거나 이름이 아닌 문장이다(하이픈으로 붙여 쓴 한 낱말만 받는다)
  if (낱말들.length >= 2) return { 허용: false, 사유: '전체 이름(부칭 · 2어절 이상)' };
  const 붙임 = 낱말들[0];
  if (붙임.length > 최대길이) return { 허용: false, 사유: `너무 김(${최대길이}자 초과)` };
  if (붙임.replace(/-/g, '').length < 최소길이) return { 허용: false, 사유: `너무 짧음(${최소길이}자 미만)` };
  if (!이름낱말꼴.test(붙임)) return { 허용: false, 사유: '이름 꼴 아님(키릴 · 라틴 글자만)' };
  if (/(.)\1\1/iu.test(붙임.replace(/-/g, ''))) return { 허용: false, 사유: '이름 꼴 아님(같은 글자 되풀이)' };
  // GD3 — 라틴 이름은 라틴→키릴 변환 규칙과 맞춰 본다(자음 사이 v · vv는 ү · үү 모음: Svkh → Сүх)
  const 모음있음 = /[аэиоуөүыяеёюaeiouyöü]/i.test(붙임) || (라틴글자.test(붙임) && /[аэиоуөүыяеёю]/i.test(붙임.split('-').map(라틴을키릴로).join('-')));
  if (!모음있음) return { 허용: false, 사유: '이름 꼴 아님(모음 없음)' };
  if (먼저) return { 허용: false, 사유: 먼저 };
  return { 허용: true, 사유: null };
}

/**
 * 원문 하나를 끝까지 판정한다 — 원문 검사 → 이름 뽑기 → 이름 검사 → 라틴→키릴 · 장모음 축약 뒤 유명인 · 금지어 재검사 → 라틴 단독 낱말 거절.
 * 성공 { 허용: true, 뽑은, 키릴이름, 사전이름 } / 실패 { 허용: false, 사유 }
 */
// 이름게시물 모드 — 라틴 1어절이 영어 일반 낱말(인사 · 감상 · 화제 · SNS 말)이면 이름이 아니다
const 영어비이름 = new Set(['hello', 'hi', 'hey', 'nice', 'good', 'great', 'cool', 'cute', 'pretty', 'beautiful', 'awesome', 'amazing', 'wonderful', 'best', 'super', 'love', 'like', 'wow', 'omg',
  'haha', 'hahaha', 'lol', 'lmao', 'yes', 'no', 'ok', 'okay', 'thanks', 'thank', 'please', 'pls', 'plz', 'sorry', 'help', 'more', 'next', 'part', 'wait', 'what', 'why', 'how', 'who', 'where', 'when',
  'really', 'true', 'false', 'very', 'much', 'this', 'that', 'here', 'there', 'mine', 'korean', 'hangul', 'korea', 'mongolia', 'mongolian', 'video', 'reel', 'reels', 'music', 'song', 'drama', 'kpop',
  'fire', 'lit', 'bro', 'sis', 'girl', 'boy', 'man', 'woman', 'friend', 'baby', 'queen', 'king', 'angel', 'heart', 'follow', 'subscribe', 'comment', 'share', 'save', 'check', 'link', 'bio', 'profile',
  'name', 'write', 'read', 'learn', 'study', 'teacher', 'class', 'word', 'words', 'letter', 'letters',
  'thx', 'yay', 'yeah', 'yep', 'nope', 'idk', 'perfect', 'lovely', 'sweet', 'again', 'bye', 'welcome',
  // 이름 게시물에 달리는 짧은 감사와 확인 대댓글
  'bayrloo', 'bayarloo', 'bayrlo', 'bayarlo', 'bayrla', 'bayrlla', 'byarla', 'byarlaa', 'byrla', 'byrlaa', 'byrllaa', 'byrlalaa', 'byrloo',
  'za', 'zaa', 'oilgoloo', 'tegye', 'medlee', 'tnx', 'tq', 'ty', 'oki', 'okie',
  // GB8 — 라틴 자판 몽골어 감상 · 인사 · 조사어와 SNS · 화제 영어 낱말(「I love this tutorial!」의 tutorial)
  'goy', 'goyo', 'bayarlalaa', 'bayarlaa', 'hairtai', 'saikhan', 'saihan', 'mundag', 'zuger', 'zugeer', 'tiim', 'ugui', 'baina', 'shuu', 'shdee', 'hoorhon', 'huurhun', 'amjilt',
  'sainuu', 'bainuu', 'sn', 'snuu', 'ym', 'yum', 'bas', 'bol', 'gej', 'yu', 'yuu', 'hen', 'hehe', 'kaka', 'tutorial', 'example', 'test', 'comment', 'reply', 'post',
  // GC9 — 축하 · 감탄 · SNS 말과 한국어 · 일본어 · 외국어 로마자 감상 낱말(「Congrats!」 → 총라츠 방지)
  'congrats', 'congratulations', 'congratulation', 'bravo', 'cheers', 'respect', 'genius', 'legend', 'master', 'slay', 'vibe', 'vibes', 'mood', 'same', 'facts', 'valid', 'based', 'cringe',
  'goat', 'peak', 'bruh', 'dude', 'mate', 'boss', 'sir', 'madam', 'miss', 'goodbye', 'morning', 'night', 'today', 'tomorrow', 'yesterday', 'maybe', 'never', 'always', 'already', 'still',
  'soon', 'later', 'first', 'second', 'third', 'last', 'real', 'fake', 'free', 'price', 'money', 'order', 'shop', 'store', 'info', 'guide', 'tip', 'tips', 'idea', 'dream', 'hope', 'wish',
  'luck', 'goodluck', 'fighting', 'hwaiting', 'daebak', 'saranghae', 'annyeong', 'gamsahamnida', 'kamsahamnida', 'oppa', 'unnie', 'noona', 'hyung', 'chingu', 'jinjja', 'omo', 'aigo',
  'aigoo', 'kawaii', 'sugoi', 'arigato', 'bonjour', 'merci', 'hola', 'gracias', 'privet', 'spasibo', 'fantastic', 'incredible', 'gorgeous', 'stunning', 'adorable', 'precious', 'talented',
  'creative', 'brilliant', 'excellent', 'fabulous', 'sweetheart', 'darling', 'honey', 'smile', 'happy', 'proud', 'blessed', 'grateful', 'thankful', 'helpful', 'useful', 'interesting',
  'boring', 'funny', 'hilarious', 'crazy', 'insane', 'wild', 'epic', 'iconic', 'classic', 'random', 'normal', 'special', 'unique', 'simple', 'easy', 'hard', 'fast', 'slow', 'short',
  'shorts', 'clip', 'episode', 'series', 'channel', 'account', 'page', 'story', 'live', 'audio', 'voice', 'sound', 'dance', 'movie', 'film', 'show', 'game', 'play', 'food', 'coffee', 'cafe',
  'school', 'work', 'home', 'house', 'city', 'world', 'life', 'time', 'seoul', 'tokyo', 'english', 'russian', 'chinese', 'french', 'spanish', 'japanese', 'german', 'grammar', 'vocab',
  'vocabulary', 'lesson', 'practice', 'review', 'question', 'answer', 'repost', 'following', 'follower', 'followers', 'subscriber', 'likes', 'saved', 'bookmark', 'click', 'watch',
  'watching', 'waiting', 'coming', 'going', 'learning', 'studying', 'teaching', 'writing', 'reading', 'speaking', 'working', 'playing', 'looking', 'feeling', 'thinking', 'loving', 'missing',
  'okay', 'okey', 'alright', 'goodnight', 'goodmorning', 'thankyou', 'iloveyou', 'loveyou', 'missyou', 'seeyou', 'excuse', 'pardon', 'woah', 'whoa', 'damn', 'dang', 'oops', 'ouch', 'phew',
  'sheesh', 'period', 'literally', 'actually', 'honestly', 'seriously', 'definitely', 'absolutely', 'totally', 'exactly', 'obviously', 'probably', 'finally', 'applause', 'kudos', 'props',
  'salute', 'approved', 'verified', 'confirmed', 'official', 'update', 'updated', 'upload', 'uploaded', 'creator', 'artist', 'author', 'editor', 'admin', 'owner', 'brand', 'studio', 'team',
  'crew', 'group', 'family', 'friends', 'everyone', 'everybody', 'someone', 'nobody', 'nothing', 'something', 'everything', 'forever', 'together', 'better', 'worse', 'worst', 'young',
  'excited', 'impressed', 'inspired', 'motivated',
  'app', 'taiwan', 'japan', 'china', 'russia', 'america', 'usa', 'mongol', 'batman', 'superman', 'spiderman', 'ironman',
  'hvselt', 'huselt', 'khuselt', 'ecy', 'chekist', 'tiimee', 'yaaj', 'yaj', 'hezee', 'haana', 'ovs',
  // GD2 — 라틴 자판 몽골어 감상어(「Taalagdlaa!」 · 「Gaihaltai!」 · 「Bayrlalaa!」) · GE8 감탄어(「Aww」 · 「Cooll」)
  'taalagdlaa', 'taalagdla', 'bayrllaa', 'bayrlalaa', 'gaihaltai', 'gaikhaltai', 'unheer', 'uneheer', 'mash', 'ih', 'ikh', 'durtai', 'bolloo',
  'aww', 'aw', 'ooh', 'ooo', 'yey', 'uwu', 'owo', 'nah', 'meh', 'hmm', 'hm', 'aha', 'uhh', 'huh', 'eww', 'ew', 'oof']);
const 영어비이름축약 = new Set([...영어비이름].map(라틴중복축약).filter((w) => w.length >= 3));
// GC9 — 몽골어 라틴 이름에 쓰이지 않는 영어 어두 자음군 · 파생 어미 · 철자(몽골어 kh · ts · ch · sh · zh · tv(Tvmen)는 건드리지 않는다)
const 영어어두자음군 = /^(?:br|cr|dr|fr|gr|pr|tr|bl|cl|fl|gl|pl|sl|sc|sk|sm|sn|sp|st|sw|tw|wr|kn|qu|ph|th|wh|congr)/i;
const 영어어미 = /(?:tion|sion|ment|ness|less|able|ible|ious|eous|ical|ally|grats|tory|rial|ship|hood|ful|ght|dge|tch|qu)$/i;
const 영어철자 = /(?:tion|sion|ment|ness|able|ible|ght|dge|tch|qu)/i;
const 영어꼴인가 = (w) => 영어어두자음군.test(w) || 영어어미.test(w) || 영어철자.test(w) || (w.length >= 6 && /ing$/i.test(w));

/**
 * 옵션 { 이름게시물 } — true면 이름 게시물(「이름 적어 주세요」 편) 댓글로 본다:
 *   라틴 단독 1어절 이름도 요청 신호어 없이 받고(영어비이름이면 거절), 사전은 하이픈 무시 · 너그러운 꼴까지 찾는다.
 */
function 판정(원문, { 이름게시물 = false } = {}) {
  const 원 = 원문검사(원문);
  if (!원.허용) return 원;
  const 뽑은 = 이름뽑기(원문);
  if (한국이름인가(원문) || 한국이름인가(뽑은)) return { 허용: false, 사유: '한국 이름(몽골 이름 변환 제외)' };
  if (!뽑은) return { 허용: false, 사유: 감상댓글인가(원문) ? '일반 감상 댓글' : '이름을 찾지 못함' };
  const 검사 = 이름검사(뽑은);
  if (!검사.허용) return 검사;
  const 라틴이름 = 라틴글자.test(뽑은);
  const 키릴이름 = 이름꼴(라틴이름 ? 뽑은.split('-').map(라틴을키릴로).join('-') : 뽑은);
  const 재검사 = 유명인금지([키릴이름, 장모음축약(키릴이름)]);
  if (재검사) return { 허용: false, 사유: 재검사 };
  // GC8 — 라틴→키릴 뒤의 이름도 가족 · 친구 말(minii eej → ээж)인지 다시 본다
  if (남의이름낱말인가(키릴이름) || 남의이름낱말인가(장모음축약(키릴이름))) return { 허용: false, 사유: '남의 이름' };
  // GC11 — 영어비이름 · 영어꼴 검사는 요청 신호어가 없을 때만(「minii ner Saikhan」은 명시적 자기 이름 요청)
  const 라틴신호 = 라틴이름 && 라틴요청신호있음(원문);
  const 라틴낱말들 = 뽑은.toLowerCase().split('-');
  if (이름게시물 && 라틴이름 && !라틴신호 && 라틴낱말들.some((w) => { const c = 라틴중복축약(w); return 영어비이름.has(w) || 영어비이름.has(c) || (c.length >= 3 && 영어비이름축약.has(c)); })) return { 허용: false, 사유: '영어 일반 낱말(이름 아님)' };
  // GD2 — 신호어 없는 라틴 이름은 키릴로 옮긴 꼴(Taalagdlaa → Таалагдлаа)이 몽골어 감상말 · 채움말이면 이름이 아니다
  if (라틴이름 && !라틴신호 && 키릴비이름인가(키릴이름)) return { 허용: false, 사유: '일반 감상 댓글' };
  // 짧은 일반어는 장모음이 있는 이름과 구분한다(тул과 Туул). 라틴 표기의 느슨한 사전 검색보다 먼저 본다.
  if ((키릴비이름단어.has(키릴이름.toLowerCase()) || 일반어축약.has(비이름열쇠(키릴이름))) && !자기소개있음(원문)) return { 허용: false, 사유: '일반 감상 댓글' };
  const 사전이름 = 사전찾기(키릴이름, { 이름게시물, 라틴: 라틴이름 })
    || (/[~～〜·•‧・∙]/u.test(원문) && 뽑은.includes('-') ? 붙임색인.get(붙임키(키릴이름)) : null);
  if (!사전이름) {
    if (키릴이름.length >= 5 && 동사어미.test(키릴이름)) return { 허용: false, 사유: '일반 감상 댓글' };
    if (라틴이름 && (/^[A-Z]{2,3}$/.test(뽑은) || /[бвгджзклмнпрстфхцчшщ]{4}/iu.test(키릴이름))) return { 허용: false, 사유: '이름 꼴 아님(약어 또는 자음 연속)' };
  }
  // GC9 — 사전에 없는 신호어 없는 라틴 1어절이 영어 꼴(Bravo · Brilliant · Fighting)이면 이름이 아니다
  if (이름게시물 && 라틴이름 && !사전이름 && !라틴신호 && 라틴낱말들.some(영어꼴인가)) return { 허용: false, 사유: '영어 일반 낱말(이름 아님)' };
  // GB8 — 이름게시물 모드의 신호어 없는 라틴 이름은 정규화한 원문 자체가 1어절일 때만(「Hongorzul ❤️」 · 「Nandin-Erdene」).
  // 두 어절 이상 문장(「I love this tutorial!」)은 채움말 · 감상말을 빼고 한 낱말만 남아도 신호어나 정본 사전 일치가 있어야 한다.
  const 원문한어절 = 정규화(원문).split(' ').filter(Boolean).length === 1;
  // GD1 — 이름게시물 모드라도 사전 일치만으로 여러 어절 문장(「I love Hongorzul ❤️」)을 받지 않는다
  const 단독허용 = 이름게시물 ? 원문한어절 : Boolean(사전이름 && 기본사전키.has(사전키(사전이름)));
  if (라틴이름 && !단독허용 && !라틴신호) return { 허용: false, 사유: '이름 요청 아님(라틴 낱말 단독)' };
  // CC1 · GC4 — 요청 신호어가 없는 두 어절 이상 키릴 문장에서 채움말 · 감상말을 빼고 남은 미등록 낱말은 일반 감상 댓글로 본다
  // GC10 — 기본 모드에서는 기본 사전 일치만 이 차단을 무력화한다(확장사전의 Огторгуй는 「Огторгуй гоё байна」를 통과시키지 못한다)
  // GD1 — 이름게시물 모드도 확장사전 일치로는 이 차단을 풀지 않는다(「Огторгуй гоё байна」 거절)
  const 키릴사전허용 = Boolean(사전이름 && 기본사전키.has(사전키(사전이름)));
  const 여러어절 = 정규화(원문).split(' ').filter(Boolean).length >= 2;
  if (!라틴이름 && !키릴사전허용 && !키릴요청신호있음(원문) && 여러어절) return { 허용: false, 사유: '일반 감상 댓글' };
  // GD1 — 이름게시물 모드에서 신호어 없이 감상말이 섞인 여러 어절 문장은 라틴 · 키릴 모두 이름 답글 대상이 아니다
  if (이름게시물 && 여러어절 && !(라틴이름 ? 라틴신호 : 키릴요청신호있음(원문)) && 감상댓글인가(원문)) return { 허용: false, 사유: '일반 감상 댓글' };
  return { 허용: true, 뽑은, 키릴이름, 사전이름 };
}

/** 원문(댓글 글 또는 이름)이 답글해도 되는 「자기 이름 하나」인지 — { 허용, 사유 } */
function 안전검사(글, 옵션 = {}) {
  const r = 판정(글, 옵션);
  return r.허용 ? { 허용: true, 사유: null } : { 허용: false, 사유: r.사유 };
}

// ─────────────────────────────── 이름 뽑기 ───────────────────────────────
// 요청 문장의 채움말(이름이 아닌 낱말) — 소문자 비교
const 채움말 = new Set([
  'миний', 'минийх', 'нэр', 'нэрийг', 'нэрээ', 'нэрээр', 'нэрэн', 'нэрийн', 'минь', 'намайг', 'гэдэг', 'гэдэг.', 'гэж', 'гээд', 'юм', 'байна', 'байгаа', 'би', 'бол', 'вэ', 'уу', 'үү',
  'бичиж', 'бичээд', 'бичээч', 'бичээрэй', 'бичнэ', 'бичихээр', 'бичих', 'бичвэл', 'өгөөч', 'өгөөрэй', 'өгнө', 'өгнөө', 'өгөх', 'өгч', 'өгөөдөх', 'өгөөдөхгүй', 'өгөөдөхөөч', 'туслаач',
  'солонгос', 'солонгосоор', 'үсгээр', 'хэлээр', 'хангылаар', 'хангыл', 'хангуль', 'хангылаар', 'үсгийг', 'үсэг', 'бас', 'тэгвэл', 'гуйя', 'гуйж', 'гуйна', 'плиз', 'пилз', 'плз', 'пожалуйста', 'меня', 'зовут', 'моё', 'мое', 'имя',
  'сайн', 'сайнуу', 'сайнуу', 'байнуу', 'байна', 'мэнд', 'сайхан', 'баярлалаа', 'баярлаа', 'хөөрхөн', 'гоё', 'гоё', 'гоёо', 'ээ', 'аа', 'хэ', 'за', 'тэгээд', 'энэ', 'надад', 'надаа', 'миний',
  'my', 'name', 'is', 'im', 'i', 'am', 'me', 'please', 'pls', 'plz', 'write', 'in', 'korean', 'hangul', 'hi', 'hello', 'hey', 'mine', 'call', 'and', 'the', 'do', 'mine', 'thanks', 'thank', 'you',
  // 라틴 자판으로 친 몽골어 채움말
  'minii', 'minii', 'ner', 'neriig', 'nereer', 'bichij', 'bichij', 'bicheech', 'bichne', 'ogooch', 'ugooch', 'ögööch', 'solongos', 'solongosoor', 'usgeer', 'hangul', 'hangyl', 'sain', 'sainuu', 'baina', 'bainuu', 'bayarlalaa', 'goy', 'goyo', 'bichleg', 'gej', 'gedeg', 'namaig', 'bi',
]);
// 일반 감상 · 인사 · 비이름 낱말 — 이름이 아니므로 뺀다(이것만 남은 댓글은 「일반 감상 댓글」로 건너뛴다)
const 감상말 = new Set([
  'бичлэг', 'бичлэгээ', 'видео', 'хэл', 'хэлийг', 'сурмаар', 'сурах', 'сурч', 'амжилт', 'амжилттай', 'мундаг', 'үнэхээр', 'их', 'маш', 'гоё', 'сайхан', 'хөөрхөн', 'таалагдлаа', 'гайхалтай', 'хэлэх', 'дуртай',
  // CC1 · GC4 — 조사 · 감탄사 · 감상어(「Маш гоё байна шүү!」 · 「Аймар гоё」)
  'шүү', 'даа', 'дээ', 'доо', 'дөө', 'юмаа', 'аймар', 'хаха', 'хэхэ', 'супер', 'вау', 'гоёо', 'үнэн', 'тийм', 'үгүй', 'боллоо', 'баярлалаа', 'багш', 'солонгос',
  // 영어 일반명사 · 감상어(「I love Korean food」)
  'food', 'language', 'korean', 'music', 'song', 'drama', 'kpop', 'pretty', 'omg', 'thank', 'please', 'much', 'really', 'too', 'that', 'i', 'you', 'love', 'the', 'is', 'a',
  'video', 'nice', 'good', 'great', 'cool', 'love', 'cute', 'wow', 'amazing', 'awesome', 'subscribe', 'follow', 'like', 'thanks', 'hello', 'hi', 'ok', 'okay', 'yes', 'no', 'lol', 'haha', 'hahaha', 'beautiful', 'so', 'very', 'this', 'it', 'its', 'wonderful', 'best', 'super', 'learn', 'want', 'to',
]);
// 이름을 적어 달라는 신호어 — 라틴 단독 낱말은 이것이 있거나 사전에 있을 때만 이름으로 받는다
// CC1 · GC4 — 일반 화제어(korean · solongos · hangul)는 신호어가 아니다(「I love Korean food」는 이름 요청이 아니다)
const 라틴요청신호어 = new Set(['name', 'ner', 'neriig', 'nereer', 'bichij', 'bicheech', 'write', 'call']);
// CE1 · GE16 — 일반 화제어(солонгос)는 이름 요청 신호에서 뺀다(「Солонгос явмаар байна」 · 「Солонгос хоол」 차단)
const 키릴요청신호어 = new Set(['нэр', 'нэрийг', 'нэрээ', 'намайг', 'гэдэг', 'бичиж', 'бичээрэй', 'бичээч', 'бичээд', 'үсгээр', 'хангыл', 'хангуль', 'имя', 'зовут']);
// GC5 — 자기소개 · 이름 요청 구문이 있으면 형용사로도 쓰이는 실명(Төгс · Сайхан · Баяр)을 감상말로 지우지 않는다
const 실명겸감상 = new Set(['төгс', 'сайхан', 'баяр', 'saikhan', 'saihan', 'bayar', 'tugs']);
const 원문낱말 = (글) => 정규화(글).toLowerCase().split(/[\s-]+/).filter(Boolean);
// 라틴 이름에는 화제어(солонгос · үсгээр)를 뺀 키릴 이름 요청어(「Миний нэр Tamir」)도 신호로 친다
const 키릴화제어 = new Set(['солонгос', 'солонгосоор', 'үсгээр', 'хангыл', 'хангуль']);
const 라틴요청신호있음 = (글) => 원문낱말(글).some((w) => 라틴요청신호어.has(w) || (키릴요청신호어.has(w) && !키릴화제어.has(w)));
// GE16 — 키릴 이름에도 명시적 영어/라틴 자기소개 신호(「my name is Төгс」)를 인정한다
const 키릴요청신호있음 = (글) => 원문낱말(글).some((w) => 키릴요청신호어.has(w) || 라틴요청신호어.has(w));
function 자기소개있음(글) {
  const w = 정규화(글).toLowerCase().split(' ');
  const 이어짐 = (...xs) => w.some((_, i) => xs.every((x, j) => w[i + j] === x));
  return 이어짐('миний', 'нэр') || (w.includes('намайг') && w.includes('гэдэг')) || 이어짐('бичиж', 'өгөөч') || 이어짐('my', 'name', 'is') || 이어짐('minii', 'ner');
}
const 감상댓글인가 = (글) => 원문낱말(글).some((w) => 감상말.has(w));
// GD2 — 라틴→키릴로 옮긴 이름이 감상말 · 채움말(장모음 축약 꼴 포함)인지
// 라틴 자판은 й를 i로 치므로(Gaihaltai → Гаихалтаи) 비교 열쇠에서 й도 и로 맞춘다
const 비이름열쇠 = (w) => 장모음축약(w).replace(/й/g, 'и');
const 키릴비이름단어 = new Set([
  'ок', 'оке', 'окей', 'за', 'заа', 'тэгье', 'баярлалаа', 'баярлаа', 'баярлоо', 'баярллоо', 'баярлалоо',
  'тийм', 'тиймээ', 'үгүй', 'яаж', 'яагаад', 'яах', 'ямар', 'юу', 'юун', 'хэзээ', 'хаана', 'хаашаа', 'хаанаас', 'хэд', 'хэдэн', 'хэн', 'хэний',
  'өвс', 'ус', 'хоол', 'ном', 'гэр', 'цаг', 'өдөр', 'шөнө', 'өглөө', 'орой', 'мөнгө', 'ажил', 'сургууль', 'оюутан', 'хүн', 'хүмүүс', 'дуу',
  'кино', 'зураг', 'үг', 'орон', 'улс', 'хот', 'газар', 'зам', 'машин', 'утас', 'чат', 'хүсэлт', 'санал', 'хариу', 'асуулт', 'тусламж',
  'ойлголоо', 'мэдлээ', 'мэдэхгүй', 'чадахгүй', 'болно', 'болохгүй', 'байхгүй', 'биш', 'мөн', 'харин', 'гэхдээ', 'учир', 'тул', 'чекист',
]);
const 일반어축약 = new Set([...키릴비이름단어].filter((w) => w.length >= 4).map(비이름열쇠));
const 동사어미 = /(?:аад|ээд|оод|өөд|аач|ээч|ооч|өөч|маар|мээр|моор|мөөр|аарай|ээрэй|оорой|өөрэй|хгүй)$/iu;
const 키릴비이름축약 = new Set([...감상말, ...채움말].filter((w) => /[а-яёөү]/i.test(w)).map(비이름열쇠));
function 키릴비이름인가(키릴이름) {
  const l = String(키릴이름).toLowerCase();
  return [l, ...l.split('-')].filter(Boolean).some((w) => 감상말.has(w) || 채움말.has(w) || 키릴비이름축약.has(비이름열쇠(w)));
}

// 성만 같으면 몽골 이름도 많아, 성과 뒤 이름이 모두 맞는 경우에만 구분한다.
const 한국성명키릴 = /^(?:ким|пак|чой|и|хан|сө|со|жо|кан|юн|жон|чон|им|шин|сон|квон)\s*(?:жиан|суа|сүа|юна|сөюн|сөюүн|союн|минжэ|жиү|жиу|жихо|южин|дохён|шиү|шиу|соён|сөён|хаюн|хаён|жуй|жуи|минсу|жун|жимин|соа|сөа|харин|хаын|даын|ерин|ежин|хён|соо|сужин|минжи|жиён)$/iu;
const 한국성명라틴 = /^(?:hayeoni?|(?:kim|park|choi|lee|han|seo|jo|kang|yoon|jung|jeon|im|shin|song|kwon)\s*(?:jian|sua|yuna|seoyoon|seoyun|minjae|jiwoo|jiu|jiho|yujin|dohyeon|siwoo|seoyeon|hayun|hayeon|minsu|jun|jimin|soa|harin|haeun|daeun|yerin|yejin|sujin|minji|jiyeon))$/i;
const 한국성명한글 = /^(?:김|이|박|최|정|강|조|윤|장|임|한|오|서|신|권|황|안|송|류|전|홍)\s*(?:지안|수아|유나|서윤|민재|지우|도현|시우|지호|유진|서연|하윤|하연|민수|지민|서아|하린|하은|다은|예린|예진|수진|민지|지연|주이|주원|서준|은우|윤서|채원|소율|건우|현우|시윤|아린|지유|수빈|지훈|민준|서현|예은|유주|소연|나연|다연|예준|도윤|하준|선우|우진|유준|연우|이준|지아|시아|지윤|채아|다인|수현|태윤|민서|소윤|예서|시연|다온|로아|아윤|은서|지율|태양|하늘|현서|재원|정우|승우|민성|준서|예나|수연|혜원|지원|세아|유리|가은|윤아|서우|해인|채윤)$/u;
function 한국이름인가(글) {
  const s = String(글 ?? '').normalize('NFC').replace(이모지, ' ').trim().replace(/[.!?]+$/, '').trim();
  return 한국성명한글.test(s) || 한국성명키릴.test(s) || 한국성명라틴.test(s);
}

function 정규화(원문) {
  return String(원문 ?? '')
    .normalize('NFC')
    .replace(/(\p{L}+)[~～〜·•‧・∙](\p{L}+)/gu, (_, 앞, 뒤) => {
      const 연결 = 앞 + '-' + 뒤;
      const 등록 = 사전색인.has(사전키(연결)) || 붙임색인.has(붙임키(연결));
      return 등록 ? 연결 : 앞 + ' ' + 뒤;
    })
    .replace(/[\u2010\u2011]/g, '-')   // CC2 · GC6 — 유니코드 · 비분리 하이픈은 ASCII 하이픈으로(Бат‑Эрдэнэ)
    .replace(/\s+[-–—]\s+|\s+[-–—]|[-–—]\s+/g, ' ')   // 공백이 붙은 대시는 구분 줄표다(「Миний нэр - Анужин」) — 글자 사이에 붙은 하이픈만 이름 연결
    .replace(이모지, ' ')
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\s-]+/gu, ' ')   // 문장부호 · 기호 · 숫자 제거(하이픈은 이름 안 연결로 남긴다)
    .replace(/(^|\s)-+|-+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 댓글 글에서 이름 토큰을 안전하게 뽑는다 — 「Миний нэр Анужин」 · 「Анужин бичиж өгөөч」 · 「Бат-Эрдэнэ」 → 이름(없으면 null). 이름이 셋 이상 남으면 그대로 이어 돌려(검사가 「전체 이름」으로 거절) */
function 이름뽑기(댓글글) {
  const s = 정규화(댓글글);
  if (!s) return null;
  const 낱말들 = s.split(' ');
  let 남은 = 낱말들.filter((w) => !채움말.has(w.toLowerCase()) && !감상말.has(w.toLowerCase()));
  // GC5 — 다 지워졌는데 자기소개 구문이 있으면 실명으로도 쓰는 낱말(Сайхан · Баяр · Төгс)을 이름으로 되살린다
  if (!남은.length && 자기소개있음(댓글글)) 남은 = 낱말들.filter((w) => 실명겸감상.has(w.toLowerCase()));
  if (!남은.length) return null;
  return 남은.join(' ');
}

// ─────────────────────────────── 규칙 변환기 ───────────────────────────────
// 라틴 → 키릴(몽골 라틴 표기 관례). 두 글자 묶음을 먼저 본다.
const 라틴묶음 = [['kh', 'х'], ['ts', 'ц'], ['ch', 'ч'], ['sh', 'ш'], ['zh', 'ж'], ['ya', 'я'], ['yu', 'ю'], ['yo', 'ё'], ['ye', 'е'], ['ue', 'ү'], ['oe', 'ө']];
const 라틴낱 = { a: 'а', b: 'б', c: 'ц', d: 'д', e: 'э', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з', ö: 'ө', ü: 'ү' };
// SNS 라틴 표기 관례 — 「vv」는 үү(Bilgvvn), 자음 뒤 · 자음 앞의 v는 ү(Tvmen), 모음 곁 v는 в(Suvd · Davaa · Tuvshin), w는 в, ii는 ий
const 라틴자음 = new Set('bcdfghjklmnpqrstvwxz');
function 라틴을키릴로(w) {
  const s = w.toLowerCase();
  let out = '';
  for (let i = 0; i < s.length;) {
    const 둘 = s.slice(i, i + 2);
    if (둘 === 'vv') { out += 'үү'; i += 2; continue; }
    if (둘 === 'ii') { out += 'ий'; i += 2; continue; }
    if (s[i] === 'v' && i > 0 && 라틴자음.has(s[i - 1]) && 라틴자음.has(s[i + 1] || '')) { out += 'ү'; i += 1; continue; }
    const 묶음 = 라틴묶음.find(([k]) => k === 둘);
    if (묶음) { out += 묶음[1]; i += 2; continue; }
    if (s[i] === 'y' && (i === 0 || 라틴자음.has(s[i - 1])) && 라틴자음.has(s[i + 1])) { out += 'я'; i += 1; continue; }
    out += 라틴낱[s[i]] ?? s[i];
    i += 1;
  }
  return out;
}

/** 키릴 이름 꼴 정규화 — 하이픈 부분마다 첫 글자만 대문자 */
function 이름꼴(이름) {
  return String(이름).split(' ').map((w) => w.split('-').map((p) => (p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p)).join('-')).join(' ');
}

const 모음표 = { а: 'ㅏ', э: 'ㅔ', и: 'ㅣ', о: 'ㅗ', у: 'ㅜ', ө: 'ㅜ', ү: 'ㅜ', ы: 'ㅣ' };
const 이중모음표 = { я: 'ㅑ', е: 'ㅖ', ё: 'ㅛ', ю: 'ㅠ' };
const 반모음화 = { ㅏ: 'ㅑ', ㅔ: 'ㅖ', ㅗ: 'ㅛ', ㅜ: 'ㅠ', ㅣ: 'ㅣ', ㅑ: 'ㅑ', ㅖ: 'ㅖ', ㅛ: 'ㅛ', ㅠ: 'ㅠ' };
const 자음표 = { б: 'ㅂ', в: 'ㅂ', г: 'ㄱ', д: 'ㄷ', ж: 'ㅈ', з: 'ㅈ', к: 'ㅋ', л: 'ㄹ', м: 'ㅁ', н: 'ㄴ', п: 'ㅍ', р: 'ㄹ', с: 'ㅅ', т: 'ㅌ', ф: 'ㅍ', х: 'ㅎ', ц: 'ㅊ', ч: 'ㅊ', ш: 'ㅅ', щ: 'ㅅ', к_: 'ㅋ' };
// 홀로 남은 자음(음절 끝 · 자음 앞)에 붙이는 모음
const 홀로모음 = (c) => (c === 'ж' || c === 'ч' || c === 'ш' || c === 'щ' ? 'ㅣ' : 'ㅡ');

/** 키릴 낱말 하나(하이픈 없음)를 소리 단위 [{ t:'V', v } | { t:'C', c }]로 */
function 소리로(낱말) {
  let s = 낱말.toLowerCase().replace(/дарь$/, 'дари').replace(/[ьъ]/g, '');
  // 장모음 · 긴 이 줄이기
  s = s.replace(/аа/g, 'а').replace(/ээ/g, 'э').replace(/оо/g, 'о').replace(/уу/g, 'у').replace(/өө/g, 'ө').replace(/үү/g, 'ү').replace(/ий/g, 'и').replace(/ый/g, 'и').replace(/ии/g, 'и')
    .replace(/юу/g, 'ю').replace(/юү/g, 'ю').replace(/яа/g, 'я').replace(/ёо/g, 'ё').replace(/еэ/g, 'е');
  const 소리 = [];
  const 앞모음 = () => 소리.length && 소리[소리.length - 1].t === 'V';
  for (const ch of s) {
    if (모음표[ch]) 소리.push({ t: 'V', v: 모음표[ch] });
    else if (이중모음표[ch]) 소리.push({ t: 'V', v: 이중모음표[ch], y: true });
    else if (ch === 'й') { if (앞모음()) 소리.push({ t: 'V', v: 'ㅣ' }); }
    else if (자음표[ch]) 소리.push({ t: 'C', c: ch });
    // 그 밖의 글자는 버린다(이름 꼴 검사가 먼저 걸러 둔다)
  }
  return 소리;
}

/** 소리 단위를 한글 음절 배열로 */
function 음절로(소리) {
  const 음절 = []; // { 초, 중, 종, 삽입 }
  const 끝 = () => 음절[음절.length - 1];
  const 받침달기 = (j) => { const e = 끝(); if (e && !e.종) { e.종 = j; return true; } return false; };
  for (let i = 0; i < 소리.length; i++) {
    const u = 소리[i];
    const 다음 = 소리[i + 1];
    if (u.t === 'V') {
      // 모음으로 시작하는 음절(앞 자음에 붙지 않은 모음)
      음절.push({ 초: 'ㅇ', 중: u.v, 종: '' });
      continue;
    }
    const c = u.c;
    if (다음 && 다음.t === 'V') {
      // 자음 + 모음 = 새 음절
      if (c === 'л' && 음절.length && !끝().종) 끝().종 = 'ㄹ';           // 모음 사이 · 자음 뒤 л → 앞 음절 ㄹ 받침 + ㄹ 첫소리(훌란 · 후슬렌)
      let 중 = 다음.v;
      if (c === 'ш' || c === 'щ') 중 = 반모음화[중] || 중;                   // 샤 · 셰 · 쇼 · 슈
      if ((c === 'ж' || c === 'ч' || c === 'ц') && 다음.y) 중 = ({ ㅑ: 'ㅏ', ㅖ: 'ㅔ', ㅛ: 'ㅗ', ㅠ: 'ㅜ' })[중] || 중;
      음절.push({ 초: 자음표[c], 중, 종: '' });
      i += 1;
      continue;
    }
    // 홀로 남은 자음(자음 앞 · 낱말 끝)
    const 뒤자음 = 다음 && 다음.t === 'C' ? 다음.c : null;
    const 앞음절 = 끝();
    const 받침가능 = 앞음절 && !앞음절.종 && !앞음절.삽입;
    if (c === 'н' && 받침가능) {
      if (뒤자음 === 'г' && 소리[i + 2] && 소리[i + 2].t === 'V') { 받침달기('ㅇ'); continue; } // нг+모음 → ㅇ + ㄱ(솔롱고 · 텡기스)
      받침달기(뒤자음 === 'г' || 뒤자음 === 'х' || 뒤자음 === 'к' ? 'ㅇ' : 'ㄴ');
      if (뒤자음 === 'г' && !(소리[i + 2] && 소리[i + 2].t === 'V')) i += 1;  // 끝 нг → ㅇ 하나
      continue;
    }
    if (c === 'м' && 받침가능) { 받침달기('ㅁ'); continue; }
    if (c === 'л' && 뒤자음 === 'х' && 소리[i + 2]?.t === 'V' && 소리[i + 2].v === 'ㅏ') { 음절.push({ 초: 'ㄹ', 중: 'ㅡ', 종: '', 삽입: true }); continue; }
    if (c === 'л' && 받침가능) { 받침달기('ㄹ'); continue; }
    if (c === 'л' && 앞음절 && 앞음절.삽입 && !앞음절.종) { 앞음절.종 = 'ㄹ'; continue; } // 스+л 끝 → 슬
    음절.push({ 초: 자음표[c], 중: 홀로모음(c), 종: '', 삽입: true });
  }
  return 음절.map((e) => 조합(e.초, e.중, e.종));
}

function 규칙변환(이름) {
  const 부분들 = 이름.split(/[\s-]+/).filter(Boolean);
  const 음절 = [];
  for (const p of 부분들) 음절.push(...음절로(소리로(라틴글자.test(p) ? 라틴을키릴로(p) : p)));
  return 음절;
}

// 사전 찾기(대소문자 · ё/е 무시, 라틴은 키릴로 바꿔 찾음)
const 사전키 = (s) => s.toLowerCase().replace(/ё/g, 'е');
const 사전색인 = new Map(Object.keys(정본사전).map((k) => [사전키(k), k]));
// 보조 색인(이름게시물 모드) — 둘 이상의 사전 키가 같은 꼴로 모이면 그 꼴은 버린다(애매하면 규칙 변환)
function 유일색인(변환) {
  const m = new Map();
  for (const k of Object.keys(정본사전)) { const x = 변환(k); m.set(x, m.has(x) && m.get(x) !== k ? null : k); }
  for (const [x, k] of m) if (!k) m.delete(x);
  return m;
}
// 하이픈 무시(Nandinerdene → Нандинэрдэнэ → Нандин-Эрдэнэ)
const 붙임키 = (s) => 사전키(s).replace(/-/g, '');
const 붙임색인 = 유일색인(붙임키);
// 너그러운 꼴(라틴 입력) — 장모음 · 긴 이 · яа/юу 축약, о · ө · ү → у(라틴 o/u 혼용) · е→э · й→и, ь · ъ · 하이픈 제거(Odzaya → Одзаяа · Temuujin → Тэмүүжин)
const 느슨키 = (s) => 장모음축약(붙임키(s).replace(/[ьъ]/g, ''))
  .replace(/яа/g, 'я').replace(/юу/g, 'ю').replace(/юү/g, 'ю').replace(/ёо/g, 'ё').replace(/еэ/g, 'е')
  .replace(/[үөо]/g, 'у').replace(/е/g, 'э').replace(/й/g, 'и')
  .replace(/([а-яөү])\1+/g, '$1');
const 느슨색인 = 유일색인(느슨키);

// 경계 양쪽이 모두 알려진 요소일 때만 분리한다. 라틴 표기의 장단음과 o/u 혼용은 사전과 같은 기준으로 본다.
const 앞요소 = new Set([
  'амин', 'ариун', 'оюун', 'энх', 'мөнх', 'бат', 'ган', 'номин', 'нандин', 'наран', 'алтан', 'отгон', 'цэцэг', 'болор', 'сувд',
  'дөлгөөн', 'саран', 'ууган', 'төгс', 'баяр', 'амар', 'есөн', 'анх', 'цолмон', 'гэрэл', 'түвшин', 'билгүүн', 'сүх', 'дорж',
  'сүрэн', 'тунгалаг', 'хүслэн', 'мягмар', 'бямба', 'пүрэв', 'ням', 'лхагва', 'очир',
  ...Object.keys(정본사전).filter((k) => !k.includes('-') && /[бвгджзклмнпрстфхцчшщ]$/.test(k)).map((k) => k.toLowerCase()),
]);
const 뒤요소 = new Set(['эрдэнэ', 'үжин', 'ужин', 'очир', 'амар', 'алдар', 'амгалан', 'оргил', 'эрдэм', 'энх', 'ундрах', 'уянга', 'од']);
const 라틴앞요소 = new Map([...앞요소].map((w) => [느슨키(w), w]));
const 라틴뒤요소 = new Map([...뒤요소].map((w) => [느슨키(w), w]));
function 이름부분(이름, 라틴입력) {
  if (이름.includes('-')) return 이름.split('-');
  const s = 이름.toLowerCase();
  for (let i = 2; i <= s.length - 2; i++) {
    if (!/[аэиоуөүыяеёю]/.test(s[i])) continue;
    const 앞 = s.slice(0, i), 뒤 = s.slice(i);
    if (앞요소.has(앞) && 뒤요소.has(뒤)) return [앞, 뒤];
    if (라틴입력) {
      const a = 라틴앞요소.get(느슨키(앞)), b = 라틴뒤요소.get(느슨키(뒤));
      if (a && b) return [a, b];
    }
  }
  return [이름];
}

/** 키릴 이름 → 정본 사전 키(없으면 null). 기본은 정확한 키만, 이름게시물 모드는 하이픈 무시 · (라틴 입력이면) 너그러운 꼴까지 */
function 사전찾기(키릴이름, { 이름게시물 = false, 라틴 = false } = {}) {
  const 정확 = 사전색인.get(사전키(키릴이름));
  if (정확 || !이름게시물) return 정확 || null;
  return 붙임색인.get(붙임키(키릴이름)) || (라틴 ? 느슨색인.get(느슨키(키릴이름)) : null) || null;
}

/** 원문(댓글 글 · 이름)을 한글로 — 성공 { 허용: true, 원래이름, 이름, 한글, 후보, 음절, 음절분해, 출처 } / 실패 { 허용: false, 사유 } */
function 변환하기(원문, { 이름게시물 = false } = {}) {
  const 판 = 판정(원문, { 이름게시물 });
  if (!판.허용) return { 허용: false, 사유: 판.사유 };
  const { 뽑은, 키릴이름, 사전이름 } = 판;
  const 원래이름 = 뽑은;
  let 후보, 출처;
  if (사전이름) {
    const v = 정본사전[사전이름];
    후보 = Array.isArray(v) ? [...v] : [v];
    출처 = '사전';
  } else {
    // 하이픈 부분이 사전에 있으면 부분 사전값을 이어 붙인다(Бат-Энх 등)
    const 부분 = 이름부분(키릴이름, 라틴글자.test(뽑은)).map((p) => {
      const k = 사전찾기(p, { 이름게시물, 라틴: 라틴글자.test(판.뽑은) });
      if (k) { const v = 정본사전[k]; return Array.isArray(v) ? v[0] : v; }
      return 규칙변환(p).join('');
    });
    후보 = [부분.join('')];
    출처 = '규칙';
  }
  if (!후보[0]) return { 허용: false, 사유: '한글로 바꾸지 못함' };
  const 한글 = 후보[0];
  const 분해 = 음절분해(한글);
  return { 허용: true, 원래이름, 이름: 사전이름 || 키릴이름, 한글, 후보, 음절: 분해.map((x) => x.음절), 음절분해: 분해, 출처 };
}

/** LAB.md 43줄 답글 꼴 — 「{원래이름} → {한글} ✍️」(둘로 갈리면 「{한글1} / {한글2}」) */
function 답글문구(결과) {
  if (!결과 || !결과.허용) throw new Error('허용된 변환 결과만 답글로 만든다');
  const 후보 = Array.isArray(결과.후보) && 결과.후보.length ? 결과.후보 : [결과.한글];
  return `${결과.원래이름} → ${후보.slice(0, 2).join(' / ')} ✍️`;
}

module.exports = { 변환하기, 한국이름인가, 이름뽑기, 답글문구, 안전검사, 정본사전, 음절분해, 규칙변환, 이름꼴, 정규화, 라틴을키릴로, 영어비이름 };
