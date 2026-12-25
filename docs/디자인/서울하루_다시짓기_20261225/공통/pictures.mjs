/* 장소마다 거는 그림. 제 그림이 없으면 갈래의 그림을 쓴다. 지금은 모두 자리를 보이려고 그린 그림이다 */
const OWN = {
  gbg: 'p-palace', cdg: 'p-garden', nst: 'p-tower', ddp: 'p-ddp', ydh: 'p-hangang', ssp: 'p-forest', sfd: 'p-library', sck: 'p-lotte', sky: 'p-lotte', mca: 'p-mmca', cft: 'p-craft', sca: 'p-seochon', sdg: 'p-suseong', dks: 'p-seokjo', nsp: 'p-namsan', ngh: 'p-hanok', uhg: 'p-hanok', cgc: 'p-cheonggye', mdc: 'p-cathedral', ymj: 'p-yeonmu', lcd: 'p-yeonmu', gyl: 'p-gyeongui', mwh: 'p-mangwon', tsh: 'p-mangwon', bbt: 'do-river',
  hne: 'p-haneul', lee: 'p-leeum', nmk: 'p-nmk', apm: 'p-apm', wmk: 'p-war', bes: 'p-bongeun', sjl: 'p-seonjeong', olp: 'p-olympic', som: 'p-olympic', thd: 'p-hyundai', dal: 'p-balloon', iks: 'p-ikseon', kuk: 'p-gallery', dlm: 'p-gallery', gsw: 'p-gallery', dmu: 'p-gallery', ltm: 'do-art', sma: 'do-art', pik: 'p-gallery', pom: 'do-art', gpm: 'p-apm', nhm: 'p-nmk', tbk: 'p-books', hcm: 'p-vinyl', hng: 'p-hannam', usd: 'p-hannam', dsp: 'p-dosan', yng: 'p-seochon', hbk: 'do-shop', isd: 'do-shop', bkc: 'do-walk', cgg: 't21-p', jdm: 'do-river', ydp: 'p-namsan', sha: 'p-olympic',
  gwp: 'p-gwanghwamun', nks: 'p-naksan', bpo: 'p-banpo', ebs: 'p-eungbong', ndl: 'p-nodeul', srr: 'p-seoullo', poe: 'p-poet',
};
const SUB = {
  'k-table': 'food-korean', 'k-soup': 'k-soup', 'k-bbq': 'k-bbq', 'k-noodle': 'k-noodle', 'j-sushi': 'food-japanese', 'j-ramen': 'j-ramen', 'j-tonkatsu': 'j-tonkatsu', 'j-noodle': 'j-soba', 'j-table': 'j-table', 'w-pasta': 'food-western', 'w-pizza': 'w-pizza', 'w-steak': 'w-steak', 'w-burger': 'w-burger',
  'c-dimsum': 'food-chinese', 'c-noodle': 'c-noodle', 'c-meat': 'c-tangsuyuk', 'a-noodle': 'food-asian', 'a-thai': 'a-thai', 'a-curry': 'a-curry', 'cf-coffee': 'food-cafe', 'cf-bread': 'cf-bread', 'cf-cake': 'cf-cake', 'cf-tea': 'cf-tea',
};
export const ANSWER = {
  jongno: 'p-palace', seochon: 'p-seochon', euljiro: 'p-cheonggye', seongsu: 'p-yeonmu', hongdae: 'p-gyeongui', hannam: 'p-hannam', gangnam: 'p-dosan', jamsil: 'p-lotte', yeouido: 'p-hangang',
  walk: 'do-walk', art: 'p-gallery', market: 'do-market', river: 'do-river', shop: 'do-shop', view: 'do-view',
  k: 'food-korean', j: 'food-japanese', w: 'food-western', c: 'food-chinese', a: 'food-asian', cafe: 'food-cafe',
  quiet: 'mood-quiet', lively: 'mood-lively', one: 'with-one', two: 'with-two', friends: 'with-friends', kid: 'with-kid', ...SUB,
};
export const pictureOf = p => OWN[p.id] || SUB[p.sub] || ANSWER[p.kind];
const base = new URL('../그림/', import.meta.url), kept = new Map();
export const src = name => new URL(`${name}.webp`, base).href;
/* 한 번 부른 그림은 다시 부르지 않는다 */
export function picture(name) {
  if (kept.has(name)) return kept.get(name); const img = new Image(), pic = { name, img, w: 0, h: 0, ready: false }; kept.set(name, pic);
  pic.done = new Promise(ok => { img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => { pic.w = img.naturalWidth; pic.h = img.naturalHeight; pic.ready = true; ok(pic); }); }; img.onerror = () => ok(pic); }); img.src = src(name); return pic;
}
