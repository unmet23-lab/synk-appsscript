/* 어디에 어떤 그림을 거는지. 그곳을 찍은 사진이 있으면 그 사진을, 없으면 그곳에서 보거나 먹는 것의 그림을 쓴다 */
import { PHOTO } from './photos.mjs';
import { PLACE } from '../core/places.mjs';

/* 그림 하나와 그것을 거는 곳들의 번호. 여기에 없는 곳은 아래 갈래의 그림을 쓴다 */
export const HANG = {
  /* 궁궐과 옛집, 절 */
  'p-palace': 'gbg cgg ghg', 'p-garden': 'cdg', 'p-jongmyo': 'jmy', 'p-seokjo': 'dks', 'p-hanok': 'ngh uhg nfm', 'p-seonjeong': 'sjl',
  'p-bongeun': 'bes', 'p-jogyesa': 'jgy', 'p-cathedral': 'mdc', 'p-cliff': 'jdm', 'p-gwanghwamun': 'gwp nhm',
  /* 전시 */
  'p-mmca': 'mca', 'p-craft': 'cft', 'p-leeum': 'lee', 'p-nmk': 'nmk', 'p-apm': 'apm', 'p-royal': 'gpm', 'p-war': 'wmk', 'p-ddp': 'ddp', 'p-tube': 'jbl',
  'p-gallery': 'kuk', 'p-photoshow': 'dlm pik dmu', 'p-sculpture': 'sng', 'do-art': 'sma ltm sgm pom', 'p-citymodel': 'smh', 'p-watertank': 'ydj',
  'p-earthwall': 'hsb', 'p-aquarium': 'cxa lwa',
  /* 골목과 가게와 시장 */
  'p-seochon': 'sca', 'p-ikseon': 'iks', 'do-walk': 'bkc', 'p-hannam': 'hng', 'p-smallshops': 'hbk yng srg', 'p-dosan': 'dsp grs', 'p-yeonmu': 'ymj lcd',
  'do-shop': 'isd', 'mood-lively': 'mds', 'p-books': 'tbk sbg', 'p-library': 'sfd', 'p-vinyl': 'hcm', 'p-hyundai': 'thd', 'p-mall': 'lwm ifc',
  'do-market': 'gjm ndm', 'p-alleymarket': 'tnm sjs tdm mwm shm yjm bsm', 'p-fishmarket': 'nrj',
  /* 숲과 강 */
  'p-forest': 'ssp ydp', 'p-namsan': 'nsp nsg scp dms', 'p-suseong': 'sdg', 'p-gyeongui': 'gyl', 'p-olympic': 'olp som ygp', 'p-willow': 'sgp', 'p-tank': 'mbg',
  'p-cheonggye': 'cgc', 'p-hangang': 'ydh', 'p-mangwon': 'mwh', 'p-ttukseom': 'tsh', 'p-banpo': 'bpo', 'do-river': 'syd',
  /* 내려다보는 자리 */
  'p-tower': 'nst', 'p-lotte': 'sck', 'p-sky': 'sky', 'p-balloon': 'dal', 'p-haneul': 'hne', 'p-naksan': 'nks', 'p-eungbong': 'ebs', 'p-poet': 'poe bgd',
  'p-nodeul': 'djv', 'p-seoullo': 'srr', 'do-view': 'sbs',
  /* 한식 */
  'k-mandu': 'gmk', 'k-temple': 'bwy', 'k-bibim': 'msj', 'k-gejang': 'hhd', 'k-samgye': 'tsc',
  'k-gomtang': 'hdg okd', 'k-gamja': 'smn', 'k-bugeo': 'bju', 'k-budae': 'bad',
  'k-samgyeop': 'btj gdj gdo', 'k-galbi': 'dsg swg bpy', 'k-straw': 'mon', 'k-naengmyeon': 'woo jmp jim',
  /* 일식 */
  'j-counter': 'ogw smt smi', 'j-paitan': 'ore orh', 'j-maze': 'kds', 'j-donkas': 'mid kjs kmn', 'j-udon': 'dkw udk uky apg', 'j-don': 'dtr tok',
  /* 양식 */
  'w-ragu': 'orj lac mgn', 'w-vongole': 'zio ony els', 'w-lasagna': 'ssm', 'w-thin': 'prc brk',
  'w-churrasco': 'bra txb', 'w-tapas': 'vsk', 'w-shrimp': 'zes', 'w-avocado': 'dtn',
  /* 중식과 동남아와 인도 */
  'c-xlb': 'cjd din dtj', 'c-guotie': 'bzp yky joh', 'c-niurou': 'jjw mna', 'c-jjamppong': 'and',
  'c-dongpo': 'dry ysh', 'c-guobao': 'jgs jja', 'c-menbosha': 'jin',
  'c-roast': 'ggk', 'c-ohyang': 'seo', 'a-boat': 'soi', 'a-spicypho': 'ttm', 'a-tomyum': 'bkk kap hrp', 'a-greencurry': 'mhc lnt', 'a-momo': 'ptl',
  /* 카페 */
  'cf-hanok': 'fri stf', 'cf-cream': 'akv fto tay', 'cf-nacre': 'chb', 'cf-books': 'csb ter cof',
  'cf-espresso': 'cpe cpi tng lcb chl', 'cf-drip': 'low lbr dbl blu',
  'cf-ware': 'antH dae', 'cf-chairs': 'mk2', 'cf-plants': 'max', 'cf-river': 'trj', 'w-brunch': 'lvr',
  'cf-pandoro': 'onA onS', 'cf-bagel': 'lbm', 'cf-monaka': 'tgd', 'cf-loaf': 'mld sgb uff brf', 'cf-sour': 'tar bkt',
  'cf-tart': 'opv ps5', 'cf-honey': 'rsc', 'cf-carrot': 'ccs', 'cf-donut': 'ntd', 'cf-black': 'nud', 'cf-pudding': 'khr',
  'cf-patjuk': 'djj', 'cf-yanggaeng': 'jkd', 'cf-ssanghwa': 'ejd', 'cf-blacktea': 'twg',
};
const OWN = Object.fromEntries(Object.entries(HANG).flatMap(([pic, ids]) => ids.split(' ').map(id => [id, pic])));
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
/* 같은 그림이 하루에 둘 걸리게 되면 대신 거는 그림. 어느 곳에 걸어도 거짓이 되지 않는 것만 적는다 */
const MORE = {
  art: ['p-gallery', 'do-art'], market: ['p-alleymarket', 'do-market', 'mood-lively'],
  shop: ['do-shop', 'p-smallshops'], walk: ['p-forest', 'p-gyeongui', 'p-namsan'],
  river: ['do-river', 'p-nodeul', 'p-mangwon'], view: ['do-view', 'p-nodeul'], cafe: ['food-cafe', 'cf-drip', 'with-two', 'with-one'], eat: ['with-friends'],
};
const shot = name => (PHOTO[`r-${name}`] ? `r-${name}` : '');
export const choices = p => [shot(p.id), OWN[p.id], shot(p.sub), SUB[p.sub], ...(MORE[p.kind] || []), ANSWER[p.kind]].filter(Boolean);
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
