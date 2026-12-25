/* 고를 수 있는 것의 열쇠와 말, 빈 답지. 셈하는 모듈이 함께 본다 */
import { AREAS } from './places.mjs';

export const DO = { walk: '걷기', art: '전시', market: '시장', river: '강과 공원', shop: '가게 구경', view: '전망' };
export const FOOD = { k: '한식', j: '일식', w: '양식', c: '중식', a: '아시아', cafe: '카페' };
export const SUB = {
  k: { 'k-table': '밥상', 'k-soup': '국물', 'k-bbq': '고기', 'k-noodle': '면' },
  j: { 'j-sushi': '초밥', 'j-ramen': '라멘', 'j-tonkatsu': '돈카츠', 'j-noodle': '우동과 메밀', 'j-table': '가정식' },
  w: { 'w-pasta': '파스타', 'w-pizza': '피자', 'w-steak': '스테이크', 'w-burger': '버거' },
  c: { 'c-dimsum': '딤섬과 만두', 'c-noodle': '면', 'c-meat': '고기 요리' },
  a: { 'a-noodle': '쌀국수', 'a-thai': '태국 요리', 'a-curry': '커리' },
  cafe: { 'cf-coffee': '커피', 'cf-bread': '빵', 'cf-cake': '케이크', 'cf-tea': '차' },
};
export const WHO = { one: '혼자', two: '둘이', friends: '친구들과', kid: '아이와' };
export const AVOID = {
  pork: '돼지고기', beef: '소고기', seafood: '해산물', spicy: '매운 것', nuts: '견과', milk: '우유', egg: '달걀', alcohol: '술', veg: '고기와 해산물 모두',
};
export const AREA = Object.fromEntries(Object.entries(AREAS).map(([k, a]) => [k, a.name]));

/* 음식의 갈래. 먹는 곳이 아니면 null */
export const cuisine = p => p.kind === 'cafe' ? 'cafe' : p.kind === 'eat' ? p.sub[0] : null;
export const chosen = o => Object.keys(o || {}).filter(k => o[k]);
export const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];

export const blank = (date, from = 600, to = 1260) => ({
  date, from, to, area: {}, do: {}, food: {}, sub: {}, mood: null, who: null, must: [], skip: [], avoid: {}, hide: {}, been: [], rain: false, seen: [],
});
/* 옛 하루나 링크로 온 답지에 빠진 칸이나 이제 없는 낱말이 있어도 셈이 멈추지 않게 한다. 껐다는 뜻의 0은 지운다 */
const SUBS = Object.assign({}, ...Object.values(SUB));
const known = (o, table) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => v && k in table));
export const sheet = t => ({
  ...blank(t.date, t.from, t.to), ...t, area: known(t.area, AREA), do: known(t.do, DO), food: known(t.food, FOOD), sub: known(t.sub, SUBS),
  mood: Number.isFinite(t.mood) ? Math.min(1, Math.max(0, t.mood)) : null,
});
