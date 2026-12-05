// 오늘의 하루 입체판의 순수한 부분: 구운 문장 찾기, 들린 말을 글자에 맞추기, 자막 글.
// 화면과 소리는 today.mjs가 맡는다. 여기는 DOM 없이 시험한다(today3d/today.test.mjs).
import {josa} from '../josa.mjs';

const t = (ko, en, mn) => ({ko, en, mn});

/** 한글 음절만(띄어쓰기와 문장부호를 뺀 글자 줄). 입체 글자 하나가 음절 하나다. */
export const sylOf = text => [...String(text ?? '')].filter(c => c >= '가' && c <= '힣');

/** 문장을 찾을 때 쓰는 열쇠: 앞뒤 빈칸, 겹친 빈칸, 끝 문장부호를 고른다. */
export const keyOf = text => String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.?!。？！]+$/u, '');

/** 구운 팩 목록에서 오늘의 문장을 찾는다. 없으면 null(학교는 종이 책상을 그린다). */
export function packOf(index, sentence) {
  const packs = index?.packs; if (!packs || !sentence) return null;
  const want = keyOf(sentence); if (!want) return null;
  for (const [text, row] of Object.entries(packs)) {
    if (keyOf(text) !== want || !row || typeof row.id !== 'string' || !/^[a-z0-9-]+$/.test(row.id)) continue;
    const syl = Array.isArray(row.syl) ? row.syl.map(String) : sylOf(text);
    if (!syl.length || syl.join('') !== sylOf(text).join('')) return null;
    const groups = (Array.isArray(row.groups) ? row.groups : []).map(g => ({
      rule: String(g?.rule || ''), written: String(g?.written || ''), sound: String(g?.sound || ''),
      cells: (Array.isArray(g?.cells) ? g.cells : []).filter(c => Number.isInteger(c?.i) && c.i >= 0 && c.i < syl.length && typeof c.to === 'string' && sylOf(c.to).length === 1).map(c => ({i: c.i, to: c.to})),
    })).filter(g => g.cells.length && g.written && g.sound);
    return {text, id: row.id, syl, groups};
  }
  return null;
}

// 숫자로 받아 적힌 말(「3시」「2잔」)도 그 자리 글자로 받는다.
const DIGITS = {'1': ['한', '일', '하'], '2': ['두', '이', '둘'], '3': ['세', '삼', '셋'], '4': ['네', '사', '넷'], '5': ['다', '오'], '6': ['여', '육'], '7': ['일', '칠'], '8': ['여', '팔'], '9': ['아', '구'], '0': ['영', '공']};
// 두 글자 고유어 수(「봉투 하나」를 「봉투 1」로 받아 적는 때): 숫자 하나가 두 글자를 다 켠다
const PAIRS = {'하나': '1', '다섯': '5', '여섯': '6', '일곱': '7', '여덟': '8', '아홉': '9'};

/** 글자마다 들렸다고 볼 소리: 그 글자, 소리 바뀐 글자(정류장 → 정뉴장의 「뉴」), 숫자. */
export function acceptOf(syl, groups = []) {
  const out = syl.map(c => new Set([c]));
  for (const g of groups) for (const c of g.cells) out[c.i]?.add(c.to);
  for (const [d, words] of Object.entries(DIGITS)) for (let i = 0; i < syl.length; i++) if (words.includes(syl[i])) out[i].add(d);
  out.pair = {}; for (let i = 0; i + 1 < syl.length; i++) { const d = PAIRS[syl[i] + syl[i + 1]]; if (d) out.pair[i] = d; }
  return out;
}

/** 들린 글 → 차례대로 들린 글자 번호. 못 들은 글자는 건너뛰고 뒤 글자는 계속 찾는다(사이에 낀 소리는 세 칸까지 봐준다). */
export function matchHeard(accept, text) {
  const t = [...String(text ?? '')].filter(c => (c >= '가' && c <= '힣') || (c >= '0' && c <= '9'));
  const got = []; let j = 0;
  for (let i = 0; i < accept.length; i++) {
    let k = -1;
    for (let n = j; n < t.length && n - j <= 3; n++) if (accept[i].has(t[n])) { k = n; break; }
    if (k < 0) continue;
    j = k + 1; got.push(i);
    if (accept.pair?.[i] === t[k]) got.push(++i);   // 「1」 하나로 「하나」 두 글자가 들렸다
  }
  return got;
}

/** 여러 받아쓰기 후보 가운데 가장 많이 맞는 것. */
export function bestHeard(accept, texts) {
  let best = [];
  for (const text of texts) { const got = matchHeard(accept, text); if (got.length > best.length) best = got; }
  return best;
}

/** 문장을 띄어쓰기대로 나눈 낱말 → 낱말마다 [첫 글자 번호, 끝 글자 번호+1]. */
export function wordSpans(text) {
  const spans = []; let i = 0;
  for (const w of String(text ?? '').split(/\s+/)) { const n = sylOf(w).length; if (n) { spans.push([i, i + n]); i += n; } }
  return spans;
}

/** 0..upto 글자까지를 띄어쓰기를 살려 적는다(들린 데까지 보여 주기). */
export function sayUpTo(text, upto) {
  const syl = sylOf(text);
  return wordSpans(text).filter(([a]) => a <= upto).map(([a, b]) => syl.slice(a, Math.min(b, upto + 1)).join('')).join(' ');
}

/** 소리 묶음 한 개에서 바뀐 글자들: 쓴 글자 줄과 소리 글자 줄(붙은 칸끼리). */
export function changeOf(syl, group) {
  const cells = [...group.cells].sort((a, b) => a.i - b.i);
  return {from: cells.map(c => syl[c.i]).join(''), to: cells.map(c => c.to).join('')};
}

// ── 자막과 단추 이름 ── 큰 줄은 늘 한국어(배우는 말), 작은 줄은 화면 언어다.
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두', '열세', '열네', '열다섯', '열여섯'];
export const T3 = {
  wait: t('서울 거리를 여는 중이에요', 'Opening a Seoul street', 'Сөүлийн гудамжийг нээж байна'),
  today: t('오늘의 문장이에요', 'Today’s sentence', 'Өнөөдрийн өгүүлбэр'),
  hint: t('소리 내어 말하면 한 글자씩 켜져요', 'Say it aloud and each letter lights up', 'Чангаар хэлэхэд үсэг бүр асна'),
  listen: t('잘 들어 보세요', 'Listen closely', 'Сайн сонсоорой'),
  first: name => t(`${name.ko}${josa(name.ko, '이', '가')} 먼저 말해요`, `${name.en} says it first`, `${name.mn} эхлээд хэлнэ`),
  turn: t('이제 내 차례예요', 'Your turn', 'Одоо таны ээлж'),
  like: name => t(`${name.ko}처럼 소리 내어 말해요`, `Say it aloud like ${name.en}`, `${name.mn} шиг чангаар хэлээрэй`),
  speak: t('이제 말해 보세요', 'Now say it', 'Одоо хэлээрэй'),
  opening: t('마이크를 여는 중이에요', 'Opening the microphone', 'Микрофоныг нээж байна'),
  cloud: t('목소리는 브라우저 음성 인식 서비스로 가요', 'Your voice goes to your browser’s speech service', 'Таны дуу хоолой хөтчийн яриа таних үйлчилгээ рүү очно'),
  local: t('목소리는 이 기기 안에서만 글자로 바뀌어요', 'Your voice becomes text on this device only', 'Таны дуу хоолой зөвхөн энэ төхөөрөмж дээр бичвэр болно'),
  hearing: t('들은 글자부터 켜고 있어요', 'Lighting the letters I heard', 'Сонссон үсгүүдийг асааж байна'),
  left: n => t(`${COUNT[n] || n} 글자 남았어요`, `${n} more to go`, `${n} үсэг үлдлээ`),
  more: t('한 번 더 말하면 마저 켜져요', 'Say it once more to light the rest', 'Дахин нэг хэлэхэд үлдсэн нь асна'),
  follow: name => t(`${name.ko}${josa(name.ko, '을', '를')} 따라 말해요`, `Say it along with ${name.en}`, `${name.mn}г дагаж хэлээрэй`),
  noMic: t('마이크를 쓸 수 없어 목소리에 맞춰 켜요', 'No microphone here, so the letters follow her voice', 'Микрофон ашиглах боломжгүй тул дуунд нь тааруулж асаана'),
  done: t('한 문장을 끝까지 말했어요', 'You said the whole sentence', 'Та өгүүлбэрийг бүтэн хэллээ'),
  again: t('구를 다시 누르면 한 번 더 말할 수 있어요', 'Tap the orb to say it again', 'Дахин хэлэх бол бөмбөлгийг дарна уу'),
  cut: t('마이크가 잠시 끊겼어요', 'The microphone stopped', 'Микрофон түр тасарлаа'),
  retry: t('다시 눌러 이어서 말해요', 'Tap again to keep going', 'Дахин дарж үргэлжлүүлээрэй'),
  cutFollow: t('다시 누르면 목소리에 맞춰 켜져요', 'Tap again and the letters follow her voice', 'Дахин дарвал үсгүүд дуунд нь тааруулж асна'),
  busy: t('마이크가 잠시 바빠요', 'The microphone is busy', 'Микрофон түр ашиглагдаж байна'),
  later: t('조금 뒤에 다시 눌러 주세요', 'Please try again in a moment', 'Түр хүлээгээд дахин дарна уу'),
  loading: name => t(`${name.ko} 목소리를 받는 중이에요`, `Loading ${name.en}’s voice`, `${name.mn}гийн дуу хоолойг ачаалж байна`),
  noVoice: t('목소리를 받지 못해 빛으로만 보여 드려요', 'Couldn’t load the voice, so only the lights will show', 'Дуу хоолойг ачаалж чадсангүй тул зөвхөн гэрлээр харуулна'),
  changes: (from, to) => `「${from}」${josa(from, '이', '가')} 「${to}」${josa(to, '으로', '로')} 바뀌어요`,
  soundsLike: (word, sound) => t(`「${word}」${josa(word, '은', '는')} 「${sound}」${josa(sound, '으로', '로')} 소리 나요`, `“${word}” sounds like “${sound}”`, `“${word}” нь “${sound}” гэж дуудагдана`),
  // 단추 이름
  ear: t('먼저 듣기', 'Listen first', 'Эхлээд сонсох'), earOn: t('듣는 중', 'Listening', 'Сонсож байна'), earAgain: t('다시 듣기', 'Listen again', 'Дахин сонсох'),
  earAria: name => t(`${name.ko} 목소리로 먼저 듣기`, `Hear ${name.en} say it first`, `${name.mn}гийн дуугаар эхлээд сонсох`),
  orb: t('말해서 켜기', 'Say it to light up', 'Хэлж асаах'), orbOn: t('듣고 있어요', 'I’m listening', 'Сонсож байна'), orbEnd: t('마무리하는 중', 'Finishing', 'Дуусгаж байна'),
  orbFollow: t('따라 말하는 중', 'Saying it along', 'Дагаж хэлж байна'), orbAgain: t('다시 말하기', 'Say it again', 'Дахин хэлэх'),
  orbStop: t('그만 말하기', 'Stop speaking', 'Ярихаа зогсоох'),
  scene: sentence => t(`저녁 서울 거리에 「${sentence}」${josa(sentence, '이', '가')} 커다란 입체 글자로 서 있어요`, `“${sentence}” stands in big 3D letters on a Seoul street at dusk`, `Оройн Сөүлийн гудамжинд “${sentence}” гэсэн бичвэр том гурван хэмжээст үсгээр байрлаж байна`),
};

/** 자막 한 벌: 큰 줄(한국어)과 작은 줄(화면 언어). */
export const caption = (big, small, lang) => ({big: typeof big === 'string' ? big : big.ko, small: small ? (small[lang] || small.ko) : '', smallLang: small && small[lang] ? lang : 'ko'});
