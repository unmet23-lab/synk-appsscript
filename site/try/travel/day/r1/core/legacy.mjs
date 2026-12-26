/* 옛 서울 여행 앱이 이 기기에 남긴 기록을 읽는다. 읽기만 하고 고치거나 지우지 않는다 */
import { isObject, DATE } from './keep.mjs';
import { LEAN } from './taste.mjs';
import { now as seoul } from './calendar.mjs';

const KEY = 'synk-path-travel-planner-v4';

/* 옛 번호와 새 번호. 새 앱에 없는 박물관 하나와 호텔 둘은 옮기지 않는다 */
const MOVED = {
  gyeongbokgung: 'gbg', 'mmca-seoul': 'mca', 'seoul-museum-craft-art': 'cft', 'national-museum-contemporary-history': 'nhm',
  changgyeonggung: 'cgg', unhyeongung: 'uhg', 'bukchon-hanok': 'bkc', 'tongin-market': 'tnm',
  hwangsaengga: 'hwg', 'gwanghwamun-mijin': 'mjn', 'gaeseong-mandu-koong': 'gmk', 'imun-seolnongtang': 'ims', tosokchon: 'tsc', 'balwoo-gongyang': 'bwy',
  'onion-anguk': 'onA', 'fritz-wonseo': 'fri', 'osulloc-bukchon': 'osl', 'kyungin-traditional-teahouse': 'kyi',
  'national-folk-museum': 'nfm', 'seoul-history-museum': 'smh', gyeonghuigung: 'ghg', jogyesa: 'jgy',
};

/* 옛 취향을 새 낱말로. 여기에 없는 것은 새 앱에 같은 뜻의 낱말이 없다. 옛 앱에서 국수를 내던 세 집은 모두 한식당이다.
   일식과 중식의 면까지 켜면 하루 세 끼가 모두 면이 된다 */
const LIKES = {
  walk: { do: ['walk'] }, art: { do: ['art'] }, culture: { do: ['art'] }, marketFood: { do: ['market'] },
  noodles: { sub: ['k-noodle'] }, dumplings: { sub: ['c-dimsum'] }, soup: { sub: ['k-soup'] },
  tea: { food: ['cafe'] }, coffee: { food: ['cafe'], sub: ['cf-coffee'] }, bakery: { food: ['cafe'], sub: ['cf-bread'] },
  traditionalTea: { food: ['cafe'], sub: ['cf-tea'] },
};

const dayOf = at => Date.parse(at) ? seoul(Date.parse(at)).date : '';

/* 기억해도 된다고 하신 기록만 쓴다. been은 다녀온 곳과 그 날짜, likes는 답지와 같은 꼴이다. 채식은 못 드시는 것이라 avoid로 간다 */
export function read({ store }) {
  let old = null;
  try { old = JSON.parse(store.getItem(KEY)); } catch { return null; }
  const wrote = dayOf(old?.updatedAt);
  if (!wrote || old.format !== 'synk-path-travel' || old.consent !== true) return null;
  const list = x => Array.isArray(x) ? x.filter(isObject) : [], { visits, progress, query } = old;

  const been = {};
  for (const { placeId, at = progress?.date } of [...list(visits), ...list(progress?.completed)]) {
    if (Object.hasOwn(MOVED, placeId)) been[MOVED[placeId]] = dayOf(at) || wrote;
  }
  const likes = { do: {}, food: {}, sub: {}, mood: null }, said = list(old.confirmedPreferences).filter(p => p.value === true).map(p => p.key);
  for (const key of said) {
    for (const [group, words] of Object.entries(Object.hasOwn(LIKES, key) ? LIKES[key] : {})) for (const word of words) likes[group][word] = 1;
  }
  if (said.includes('quiet')) likes.mood = LEAN.quiet;
  /* 날짜 칸은 처음부터 그날로 채워져 있으므로, 적은 날보다 뒤인 것만 고르신 날이다 */
  const date = DATE.test(query?.date) && query.date > wrote ? query.date : null;
  return { been, likes, avoid: said.includes('vegetarian') ? { veg: 1 } : {}, date };
}
