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

// 줄 끝에서 갈라지면 안 되는 자리: 토픽 II, 10분 확인, 쓸 수 있어요, 「안건」은, Level 4, 72 hours, 4-р түвшин, 72 цаг. 글은 그대로 두고 화면에 낼 때만 붙인다
// 「-고자 합니다」처럼 인용한 짧은 한국어는 어느 말에서나 한 덩어리로 둔다. 「우리 카페를」의 꾸미는 말도 뒷말과 붙인다
const QUOTED = [/「([^」]{1,14})」/g, (all, x) => `「${x.replaceAll(' ', '\u00a0').replaceAll('-', '-\u2060')}」`];
const GLUE = {
  ko: [QUOTED, [/(^|[\s「(])(우리|이|그|저|한|두|세|네|몇|첫|새|각|매|여러|모든|어느|무슨|어떤) (?=[가-힣])/g, '$1$2\u00a0'], [/-(?=[가-힣])/g, '-\u2060'], [/토픽 (?=I)/g, '토픽\u00a0'], [/(\d분) (?=확인)/g, '$1\u00a0'], [/ 수 (?=있|없)/g, '\u00a0수\u00a0'], [/(들어|준비|다른|실전|찾는|몇) (?=있|중이|기기|모의|거예|[분점])/g, '$1\u00a0'], [/점 더 /g, '점\u00a0더\u00a0'], [/」(?=[가-힣])/g, '」\u2060']],
  en: [QUOTED, [/(TOPIK|Level) (?=[I\d])/g, '$1\u00a0'], [/(\d) (?=hours|min|points|questions)/g, '$1\u00a0'], [/(\d)-(?=\w)/g, '$1\u2011']],
  mn: [QUOTED, [/TOPIK (?=I)/g, 'TOPIK\u00a0'], [/(\d) (?=цаг|минут|оноо)/g, '$1\u00a0'], [/(\d-р) (?=\p{L})/gu, '$1\u00a0'], [/ ч (?=\p{L})/gu, '\u00a0ч '], [/-(?=[\p{L}\d])/gu, '\u2011']],
};
export const glue = (lang, text) => GLUE[lang].reduce((s, [find, to]) => s.replace(find, to), text);

/** 나중에 받는 화면의 글을 더한다. 공부 화면은 단원이 열렸을 때만 받으니 그 글도 그때 함께 온다 */
const MORE = { ko: {}, en: {}, mn: {} };
export const addCopy = (table) => { for (const lang of LANGS) Object.assign(MORE[lang], table[lang]); };
const lineOf = (lang, id) => COPY[lang]?.[id] ?? MORE[lang]?.[id];

/** 글 하나. {n} 같은 자리는 vars로 채운다. {s}는 영어의 여럿 표시라 n으로 셈한다 */
export function t(lang, id, vars = {}) {
  const line = lineOf(lang, id) ?? lineOf('ko', id);
  if (line === undefined) throw new Error(`없는 글: ${id}`);
  const all = { s: vars.n === 1 ? '' : 's', ...vars };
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
