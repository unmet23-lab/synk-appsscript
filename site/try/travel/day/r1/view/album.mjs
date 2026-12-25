/* 어디에 어떤 그림을 거는지. 그곳을 찍은 사진이 있으면 그 사진을, 없으면 갈래의 그림을 쓴다 */
import { PHOTO } from './photos.mjs';
import { PLACE } from '../core/places.mjs';

/* 그곳에 맞춰 만든 그림. 앞의 것부터 쓴다 */
const OWN = {
  /* 궁궐과 옛집 */
  gbg: 'p-palace', cdg: 'p-garden', cgg: 'p-palace', dks: 'p-seokjo', ngh: 'p-hanok', uhg: 'p-hanok', sjl: 'p-seonjeong', bes: 'p-bongeun', mdc: 'p-cathedral',
  jmy: 'p-garden', ghg: 'p-palace', jgy: 'p-bongeun',
  /* 전시 */
  mca: 'p-mmca', cft: 'p-craft', lee: 'p-leeum', nmk: 'p-nmk', nhm: 'p-nmk', apm: 'p-apm', gpm: 'p-apm', wmk: 'p-war', ddp: 'p-ddp',
  kuk: 'p-gallery', dlm: 'p-gallery', gsw: 'p-gallery', dmu: 'p-gallery', pik: 'p-gallery', ltm: 'do-art', sma: 'do-art', pom: 'do-art',
  sgm: 'do-art', sng: 'do-art', nfm: 'p-hanok', mbg: 'p-yeonmu',
  /* 골목과 가게 */
  sca: 'p-seochon', yng: 'p-seochon', iks: 'p-ikseon', bkc: 'do-walk', hng: 'p-hannam', usd: 'p-hannam', dsp: 'p-dosan', hbk: 'p-yeonmu', isd: 'do-shop',
  ymj: 'p-yeonmu', lcd: 'p-yeonmu', tbk: 'p-books', sbg: 'p-books', sfd: 'p-library', hcm: 'p-vinyl', thd: 'p-hyundai', lwm: 'p-hyundai', ifc: 'p-hyundai',
  mds: 'mood-lively', grs: 'p-dosan', srg: 'p-gyeongui',
  /* 숲과 강과 전망 */
  ssp: 'p-forest', nsp: 'p-namsan', ydp: 'p-forest', sdg: 'p-suseong', gyl: 'p-gyeongui', olp: 'p-olympic', som: 'p-olympic', sha: 'p-olympic', scp: 'p-namsan',
  ygp: 'p-olympic', nsg: 'p-namsan', sgp: 'p-haneul', cgc: 'p-cheonggye', ydh: 'p-hangang', mwh: 'p-mangwon', tsh: 'p-mangwon', bpo: 'p-banpo', bbt: 'do-river',
  jdm: 'do-river', syd: 'do-river', ndl: 'p-nodeul', djv: 'p-nodeul', nst: 'p-tower', sck: 'p-lotte', sky: 'p-lotte', dal: 'p-balloon', hne: 'p-haneul',
  nks: 'p-naksan', ebs: 'p-eungbong', poe: 'p-poet', bgd: 'p-poet', dms: 'p-namsan', gwp: 'p-gwanghwamun', srr: 'p-seoullo',
};
const SUB = {
  'k-table': 'food-korean', 'k-soup': 'k-soup', 'k-bbq': 'k-bbq', 'k-noodle': 'k-noodle',
  'j-sushi': 'food-japanese', 'j-ramen': 'j-ramen', 'j-tonkatsu': 'j-tonkatsu', 'j-noodle': 'j-soba', 'j-table': 'j-table',
  'w-pasta': 'food-western', 'w-pizza': 'w-pizza', 'w-steak': 'w-steak', 'w-burger': 'w-burger',
  'c-dimsum': 'food-chinese', 'c-noodle': 'c-noodle', 'c-meat': 'c-tangsuyuk', 'a-noodle': 'food-asian', 'a-thai': 'a-thai', 'a-curry': 'a-curry',
  'cf-coffee': 'food-cafe', 'cf-bread': 'cf-bread', 'cf-cake': 'cf-cake', 'cf-tea': 'cf-tea',
};
const ANSWER = {
  jongno: 'p-palace', seochon: 'p-seochon', euljiro: 'p-cheonggye', seongsu: 'p-yeonmu', hongdae: 'p-gyeongui',
  hannam: 'p-hannam', gangnam: 'p-dosan', jamsil: 'p-lotte', yeouido: 'p-hangang',
  walk: 'do-walk', art: 'p-gallery', market: 'do-market', river: 'do-river', shop: 'do-shop', view: 'do-view',
  k: 'food-korean', j: 'food-japanese', w: 'food-western', c: 'food-chinese', a: 'food-asian', cafe: 'food-cafe',
  quiet: 'mood-quiet', lively: 'mood-lively', one: 'with-one', two: 'with-two', friends: 'with-friends', kid: 'with-kid', ...SUB,
};
/* 같은 갈래가 하루에 둘 들었을 때 대신 거는 그림. 어느 곳에 걸어도 거짓이 되지 않는 것만 적는다 */
const MORE = {
  art: ['p-gallery', 'do-art'], market: ['do-market', 'mood-lively'], shop: ['do-shop', 'p-yeonmu', 'p-dosan'], walk: ['p-forest', 'p-gyeongui', 'p-namsan'],
  river: ['do-river', 'p-nodeul', 'p-mangwon'], view: ['do-view', 'p-nodeul'], cafe: ['with-two', 'with-one', 'cf-cake'], eat: ['with-friends'],
};
const shot = name => (PHOTO[`r-${name}`] ? `r-${name}` : '');
const choices = p => [shot(p.id), OWN[p.id], shot(p.sub), SUB[p.sub], ...(MORE[p.kind] || []), ANSWER[p.kind]].filter(Boolean);
export const pictureOf = p => choices(p)[0];
/* 하루 안에서는 같은 그림을 두 번 걸지 않는다. 앞에 가는 곳이 먼저 고른다 */
export function pictureIn(stops, id) {
  const used = new Set();
  for (const s of stops) {
    const list = choices(PLACE[s.id]), name = list.find(x => !used.has(x)) || list[0];
    if (s.id === id) return name;
    used.add(name);
  }
  return pictureOf(PLACE[id]);
}
/* 묻는 낱말에 거는 그림 */
export const pictureFor = word => shot(`do-${word}`) || shot(`area-${word}`) || shot(word) || ANSWER[word];
/* 그곳에서 찍은 사진이면 찍은 사람과 이용 조건을 돌려준다 */
export const taken = p => PHOTO[shot(p.id)] || null;
