// 화면 글을 꺼내는 곳. 문의 글은 content/copy.json, 공부 화면의 글은 content/study-copy.json에만 있다.
import COPY from './content/copy.json' with { type: 'json' };

export { COPY };
export const LANGS = Object.freeze(['ko', 'en', 'mn']);
export const LANG_NAMES = Object.freeze({ ko: '한국어', en: 'English', mn: 'Монгол' });
export const LANG_SHORT = Object.freeze({ ko: 'KO', en: 'EN', mn: 'MN' });
export const LANG_KEY = 'synk.level.lang';

/** 주소의 ?lang= → 이 기기에 남은 것 → 기기 언어. 셋 다 아니면 영어 */
export function chooseLang({ search = '', saved = null, nav = '' } = {}) {
  const asked = new URLSearchParams(search).get('lang');
  if (LANGS.includes(asked)) return asked;
  if (LANGS.includes(saved)) return saved;
  const code = String(nav || '').slice(0, 2).toLowerCase();
  return LANGS.includes(code) ? code : 'en';
}

// 줄 끝에서 갈라지면 안 되는 자리: 토픽 II, 10분 확인, 쓸 수 있어요, 「안건」은, Level 4, 72 hours, 4-р түвшин, 72 цаг. 몽골어의 「л(만)」, 「ч(도)」, 「уу·вэ(묻는 끝)」도 앞말을 따라간다. 글은 그대로 두고 화면에 낼 때만 붙인다
// 「-고자 합니다」처럼 인용한 짧은 한국어는 어느 말에서나 한 덩어리로 둔다. 「우리 카페를」의 꾸미는 말도 뒷말과 붙인다
const QUOTED = [/「([^」]{1,14})」/g, (all, x) => `「${x.replaceAll(' ', '\u00a0').replaceAll('-', '-\u2060')}」`];
// 닫는 따옴표와 그 뒤의 조사(‘늦어서’로), % 뒤의 말(36%였고), 숫자를 여는 괄호(샌드위치(50%))는 앞말에서 떨어지지 않는다
const TIES = [[/([’”])(?=[가-힣])/g, '\u2060$1\u2060'], [/%(?=[가-힣])/g, '%\u2060'], [/([가-힣])\((?=\d)/g, '$1\u2060(']];
const run = (rules, text) => rules.reduce((s, [find, to]) => s.replace(find, to), text);
/** 붙인 한국어를 원고의 글로 되돌린다. 근거는 원고의 글에서 찾는다 */
export const untie = (text) => text.replaceAll('\u2060', '').replaceAll('\u00a0', ' ');
/** 앱 이름은 한 덩어리다: SYNK LEVEL, SYNK HANGUL 365 */
const NAMES = [/(SYNK|HANGUL) (?=HANGUL|LEVEL|365)/g, '$1\u00a0'];
const GLUE = {
  ko: [...TIES, QUOTED, NAMES, [/(^|[\s「(])((?:(?:우리|제|내|이|그|저|한|두|세|네|몇|첫|새|각|매|여러|모든|어느|무슨|어떤|이번|지난|다음|못) )+)(?=[가-힣])/g, (all, before, words) => before + words.replaceAll(' ', '\u00a0')], [/([가-힣]) (?=(곳|것|때|적|데|뒤|둘|셋|넷)(이|을|은|는|에|도|과|의|만|로|으로|에서|에는|에도|에서도|에서만|까지|마다)?([\s.,?」]|$))/g, '$1\u00a0'], [/([가-힣]) (?=(앞|옆|위|안|밖)(에|에서|에는|에도|에서는|에서도|에서만)([\s.,?」]|$))/g, '$1\u00a0'], [/([가-힣]) (?=(전|후)(에|까지|부터|에는|에도)([\s.,?」]|$))/g, '$1\u00a0'], [/([가-힣]) (?=씨(가|는|를|도|와|의|에게|한테|께서|하고|만)?([\s.,?」]|$))/g, '$1\u00a0'], [/([일이삼사오육칠팔구십백천만]) (?=(분|원|층|위|퍼센트|월|일|년)(이|가|을|를|은|는|에|의|과|와|로|으로|도|만|까지|부터|쯤|이며|이고|이라고|라고|이었고|였고|이었다|였다|이에요|예요|입니다)?([\s.,?」]|$))/g, '$1\u00a0'], [/(다섯|여섯|일곱|여덟|아홉|열|열한|열두|열세|열네|스무|서른|마흔|쉰) (?=(개|명|번|시|분|잔|가지|장|주|달|곳|사람|권|병|살|자리|줄|건|칸|문장|문제))/g, '$1\u00a0'], [/(석|넉) (?=달|장|잔)/g, '$1\u00a0'], [/([가-힣]지) (?=않|못|말[고아])/g, '$1\u00a0'], [/-(?=[가-힣])/g, '-\u2060'], [/토픽 (?=I)/g, '토픽\u00a0'], [/(봄|여름|가을|겨울) (?=학기|방학)/g, '$1\u00a0'], [/(작년|올해|내년) (?=수[가-힣]?([\s.,?」]|$))/g, '$1\u00a0'], [/([첫둘셋넷]째) (?=주[가-힣]*([\s.,?」]|$))/g, '$1\u00a0'], [/(\d분) (?=확인)/g, '$1\u00a0'], [/ 수 (?=있|없)/g, '\u00a0수\u00a0'], [/문장 (?=끝)/g, '문장\u00a0'], [/([가-힣]) (?=(주시면|주세요)([\s.,?]|$))/g, '$1\u00a0'], [/(들어|준비|다른|실전|찾는|몇) (?=있|중이|기기|모의|거예|[분점])/g, '$1\u00a0'], [/점 더 /g, '점\u00a0더\u00a0'], [/」(?=[가-힣])/g, '」\u2060']],
  en: [QUOTED, NAMES, [/(TOPIK|Level) (?=[I\d])/g, '$1\u00a0'], [/\b(how) (?=long|many|much)/gi, '$1\u00a0'], [/(\d) (?=hours|min|points|questions|days|sessions)/g, '$1\u00a0'], [/(\d)-(?=\w)/g, '$1\u2011'], [/([A-Za-z])-(?=[A-Za-z])/g, '$1\u2011'], [/([A-Za-z])'(?=[A-Za-z])/g, '$1’'], [/(^|[\s(])'([^']+)'(?=[\s.,;:?!)]|$)/g, '$1‘$2’'], [/s'(?=\s)/g, 's’'], [/"([^"]+)"/g, '“$1”']],
  mn: [QUOTED, NAMES, [/TOPIK (?=I)/g, 'TOPIK\u00a0'], [/(хэр) (?=удаан)/gi, '$1\u00a0'], [/(солонгос) (?=хэл)/gi, '$1\u00a0'], [/(\d) (?=цаг|минут|оноо|хоног|хичээл|асуулт)/g, '$1\u00a0'], [/(\d-р) (?=\p{L})/gu, '$1\u00a0'], [/ (л|ч|уу|үү|бэ|вэ|шүү|дээ|даа)(?=[\s.,?;:»)]|$)/g, '\u00a0$1'], [/ (юу|юү)(?=\?)/g, '\u00a0$1'], [/([Дд]ор) (?=хаяж)/g, '$1\u00a0'], [/-(?=[\p{L}\d])/gu, '\u2011']],
};
export const glue = (lang, text) => run(GLUE[lang], text);

/** 나중에 받는 화면의 글을 더한다. 공부 화면은 단원이 열렸을 때만 받으니 그 글도 그때 함께 온다 */
const MORE = { ko: {}, en: {}, mn: {} };
export const addCopy = (table) => { for (const lang of LANGS) Object.assign(MORE[lang], table[lang]); };
const lineOf = (lang, id) => COPY[lang]?.[id] ?? MORE[lang]?.[id];

/** 글 하나. {n} 같은 자리는 vars로 채운다. {s}는 영어의 여럿 표시라 n이나 left가 하나면 뺀다 */
export function t(lang, id, vars = {}) {
  const line = lineOf(lang, id) ?? lineOf('ko', id);
  if (line === undefined) throw new Error(`없는 글: ${id}`);
  const all = { s: (vars.n ?? vars.left) === 1 ? '' : 's', ...vars };
  return glue(lang, line.replace(/\{(\w+)\}/g, (whole, key) => (key in all ? String(all[key]) : whole)));
}

const EN_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY = {
  ko: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  mn: ['Ням гараг', 'Даваа гараг', 'Мягмар гараг', 'Лхагва гараг', 'Пүрэв гараг', 'Баасан гараг', 'Бямба гараг'],
};
const split = (ymd) => ymd.split('-').map(Number);
/** 월과 일: 4월 11일 / April 11 / 4-р сарын 11. 달과 날은 줄 끝에서 갈라지지 않는다 */
export function dayOf(ymd, lang) {
  const [, m, d] = split(ymd);
  return (lang === 'en' ? `${EN_MONTH[m - 1]} ${d}` : lang === 'mn' ? `${m}\u2011р сарын ${d}` : `${m}월 ${d}일`).replace(/ /g, '\u00a0');
}
/** 월과 일과 요일: 4월 11일 일요일 / Sunday, April 11 / 4-р сарын 11, Ням гараг. 좁은 줄에서는 몽골어 요일을 달력처럼 줄여 쓴다(Ням) */
export function dayLong(ymd, lang, narrow = false) {
  const [y, m, d] = split(ymd), w = WEEKDAY[lang][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return lang === 'en' ? `${w}, ${dayOf(ymd, lang)}` : lang === 'mn' ? `${dayOf(ymd, lang)}, ${narrow ? w.split(' ')[0] : w}` : `${dayOf(ymd, lang)} ${w}`;
}
/** 회차의 수: 영어만 차례 꼴이다. 111th, 121st, 122nd */
export const nth = (lang, n) => (lang === 'en' ? `${n}${(n % 100 > 10 && n % 100 < 14 ? '' : ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}` : String(n));
/** 계단 아래 급 이름. 낱말이 긴 말은 숫자와 낱말을 두 줄로 나눈다: Level / 3, 3-р / түвшин. 한국어는 3급 그대로 */
export const stepName = (lang, n) => t(lang, 'lv', { n }).replace('\u00a0', '\n');
/** 숫자가 든 글을 큰 숫자 value와 앞뒤 말로 나눈다: 3 + 급 / Level + 3 / Өдөрт + 60 + минут */
export function around(lang, id, key, value) {
  const [before, after] = t(lang, id, { n: value, s: value === 1 ? '' : 's', [key]: '\0' }).split('\0').map((s) => s.trim());
  return { before: before.replace(/,$/, ''), value, after };
}
