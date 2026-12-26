/* 곳과 하루를 두고 만들어 내는 말. 한 장면에서만 쓰는 말은 그 장면이나 종이 파일에 있다 */
import { PLACES, PLACE } from './places.mjs';
import { DO, FOOD, SUB, WHO, AREA, AVOID, cuisine } from './engine.mjs';
import { holiday, weekday } from './calendar.mjs';
import { openings, rest, unsure } from './hours.mjs';

/* ---------- 수와 때 ---------- */
export const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m) % 60).padStart(2, '0')}`;
export const span = m => {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h ? `${h}시간${r ? ` ${r}분` : ''}` : `${r}분`;
};
/* 화면 읽기에는 숫자 대신 말로 */
export const hour = m => {
  const h = Math.floor(m / 60) % 24, r = Math.floor(m) % 60;
  return `${m >= 1440 ? '다음 날 ' : ''}${h}시${r ? ` ${r}분` : ''}`;
};
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
export const count = n => COUNT[n] || String(n);
const COMMA = new Intl.NumberFormat('ko-KR');
export const won = n => n ? `${COMMA.format(n)}원` : '무료';
const meters = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : `${(m / 1000).toFixed(1)}km`;
const YOIL = '일월화수목금토';
const parts = date => date.split('-').map(Number);
export const yoil = date => `${YOIL[weekday(date)]}요일`;
export const day = date => `${parts(date)[1]}월 ${parts(date)[2]}일`;
export const dayFull = date => `${day(date)} ${yoil(date)}`;
/* 오늘이면 오늘, 내일이면 내일을 앞에 붙인다 */
export const dayNear = (date, today, tomorrow) => `${date === today ? '오늘 ' : date === tomorrow ? '내일 ' : ''}${dayFull(date)}`;

const last = w => {
  const c = w.charCodeAt(w.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28;
  if (/[0-9]$/.test(w)) return '013678'.includes(w.at(-1)) ? (w.at(-1) === '1' || w.at(-1) === '7' || w.at(-1) === '8' ? 8 : 1) : 0;
  return /[lmnLMN]$/.test(w) ? 1 : 0;
};
const PAIR = { 을: ['을', '를'], 은: ['은', '는'], 이: ['이', '가'], 과: ['과', '와'], 으로: ['으로', '로'], 이나: ['이나', '나'] };
export const josa = (w, pair) => {
  const end = last(w), [a, b] = PAIR[pair];
  return w + (pair === '으로' && end === 8 ? b : end ? a : b);
};
/* 이름 여럿을 자연스럽게 잇는다. 「종로와 북촌」처럼 이름 안에 벌써 이은 말이 있으면 둘도 쉼표로 가른다 */
export const list = names => {
  if (names.length !== 2 || names.some(n => /[와과] /.test(n))) return names.join(', ');
  return `${josa(names[0], '과')} ${names[1]}`;
};
/* 빼고 맞춘 곳들. 셋부터는 이름을 늘어놓지 않고 수로 적는다 */
export const without = ids => !ids.length ? '' : `${ids.length > 2 ? `${count(ids.length)} 곳을` : josa(list(ids.map(id => PLACE[id].name)), '을')} 빼고 `;
/* 문장마다 한 덩이로 묶어, 좁은 화면에서 끝 낱말만 다음 줄로 떨어지지 않게 한다 */
export const bits = (...a) => a.filter(Boolean).map(t => `<span class="phrase">${t}</span>`).join(' ');
export const num = s => `<span class="num">${s}</span>`;
export const safe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* ---------- 이름 ---------- */
export const nameOf = { ...AREA, ...DO, ...FOOD, ...WHO, ...Object.assign({}, ...Object.values(SUB)), quiet: '조용함', lively: '북적임' };
/* 한식에도 중식에도 「면」이 있다. 물음 밖에서 여럿을 늘어놓을 때는 어느 쪽인지 함께 적는다 */
export const cuisineOf = sub => FOOD[Object.keys(FOOD).find(k => sub in (SUB[k] || {}))];
export const dishes = subs => {
  const keys = Object.keys(subs), many = new Set(keys.map(cuisineOf)).size > 1;
  return list(keys.map(k => many && !k.startsWith('cf-') ? `${cuisineOf(k)} ${nameOf[k]}` : nameOf[k]));
};
export const SHORT = { jongno: '종로', seochon: '서촌', euljiro: '을지로', seongsu: '성수', hongdae: '연남', hannam: '한남', gangnam: '강남', jamsil: '잠실', yeouido: '여의도' };
export const GO = { walk: '걸어서', bus: '버스로', subway: '지하철로' };
const MEAL = { ...FOOD, a: '아시아 음식' };
/* 그 음식을 내는 집과 그 일을 하는 곳의 이름. 단추의 짧은 낱말에 「집」을 그대로 붙이면 어색한 것이 많아 따로 적는다 */
const HOUSE = {
  k: '한식집', j: '일식집', w: '양식집', c: '중식집', a: '아시아 음식점', cafe: '카페',
  'k-table': '밥집', 'k-soup': '국물 요릿집', 'k-bbq': '고깃집', 'k-noodle': '국숫집',
  'j-sushi': '초밥집', 'j-ramen': '라멘집', 'j-tonkatsu': '돈카츠집', 'j-noodle': '우동집', 'j-table': '일본 가정식집',
  'w-pasta': '파스타집', 'w-pizza': '피자집', 'w-steak': '스테이크집', 'w-burger': '버거집',
  'c-dimsum': '딤섬집', 'c-noodle': '중식 면 요릿집', 'c-meat': '중식 고기 요릿집',
  'a-noodle': '쌀국숫집', 'a-thai': '태국 음식점', 'a-curry': '커리집',
  'cf-coffee': '커피집', 'cf-bread': '빵집', 'cf-cake': '케이크 카페', 'cf-tea': '찻집',
};
const SPOT = { walk: '걷기 좋은 곳', art: '전시', market: '시장', river: '강이나 공원', shop: '가게', view: '전망 좋은 곳' };
/* 그날을 부르는 말. 명절이면 그 이름, 아니면 요일이다 */
const dayName = date => holiday(date)?.name || yoil(date);
export const MOOD = ['아주 조용한', '조용한', '적당히 붐비는', '북적이는', '아주 북적이는'];
export const mood5 = m => Math.max(0, Math.min(4, Math.floor(m * 5)));
export const GROUP = { area: '가고 싶은 곳', do: '하고 싶은 것', food: '먹고 싶은 것', sub: '먹고 싶은 것', mood: '분위기', who: '함께할 사람', avoid: '못 드시는 것' };

/* ---------- 물음 ---------- */
export const ASK = {
  area: ['어느 동네가', '좋으세요'], do: ['무엇을', '하고 싶으세요'], food: ['무엇을', '먹고 싶으세요'],
  sub: ['', '무엇이 좋으세요'], mood: ['어떤 하루가', '좋으세요'], who: ['누구와', '함께 가세요'],
};
export const HINT = {
  area: '끌리는 동네를 누르세요. 여러 곳도 됩니다.',
  do: [`맞는 곳이 많은 동네일수록 밝아집니다.`, `한 번 더 누르면 하루에 더 많이 넣습니다.`],
  mood: '가운데 선을 옆으로 밀어 고르세요.',
  before: '지난번 답을 미리 골라 놓았습니다. 그대로 두거나 바꾸면 됩니다.',
};

/* ---------- 까닭 ---------- */
/* 고르신 것이 그곳의 으뜸가는 일은 아닐 때. 성당에 「전시를 고르셔서」라고 하면 엉뚱하게 들린다 */
const ALSO = {
  walk: '걷기에도 좋아 넣었습니다', art: '전시도 볼 수 있어 넣었습니다', market: '시장도 들를 수 있어 넣었습니다',
  river: '강이나 공원도 함께 볼 수 있어 넣었습니다', shop: '가게도 구경할 수 있어 넣었습니다', view: '전망도 볼 수 있어 넣었습니다',
};
/* 고르신 동네에 두지 못하고 다른 동네로 간 까닭. 그 동네에 아예 없는지, 있는데 그날 쉬는지 가려 말한다 */
function strayed(p, t, w) {
  const act = t.do[p.kind] ? p.kind : p.also, towns = Object.keys(t.area), where = towns.length === 1 ? AREA[towns[0]] : '고르신 동네';
  const [what, same] = w.sub > 0 ? [HOUSE[p.sub], q => q.sub === p.sub] : w.food > 0 ? [HOUSE[cuisine(p)], q => cuisine(q) === cuisine(p)]
    : [SPOT[act], q => q.kind === act || q.also === act];
  const own = PLACES.filter(q => t.area[q.area] && same(q)), there = `${AREA[p.area]}에서 찾았습니다`;
  if (own.length && own.every(q => rest(q, t.date))) return `${where}의 ${josa(what, '은')} ${dayName(t.date)}에 쉬어 ${there}`;
  return `${where}에는 맞는 ${josa(what, '이')} 없어 ${there}`;
}
/* 누구와 가시는지에 꼭 맞는 곳에만 적는다. 둘이 못 갈 곳은 거의 없어, 모두에 적으면 하나 마나 한 말이 된다 */
function together(p, who, food) {
  if (who === 'kid') return '아이와 함께 가기 좋습니다';
  if (who === 'one') return food ? '혼자 먹기 좋습니다' : '';
  if (who === 'two') return p.who.includes('친') ? '' : '둘이 가기 좋습니다';
  return p.who.includes('혼') ? '' : '여럿이 가기 좋습니다';
}
/* 고르신 답과 바로 이어지지 않는 자리도 왜 거기 있는지는 말한다 */
const CLOSE = 15;
function seat({ id, role, go, arrive, why }, t, light, prev) {
  const near = go && go.min <= CLOSE, p = PLACE[id];
  if (role === 'lunch') return near ? '점심때에 맞춘 가까운 집입니다' : '점심때에 맞춰 넣었습니다';
  if (role === 'dinner') return near ? '저녁때에 맞춘 가까운 집입니다' : '저녁때에 맞춰 넣었습니다';
  if (p.kind === 'cafe') return '다니다가 쉬어 가는 자리입니다';
  if (p.kind === 'eat') return '';
  if ((p.when === '밤' || p.when === '저녁') && arrive >= light.set) return '해가 진 뒤에 더 좋은 곳입니다';
  if (p.when === '아침' && arrive < 660) return '아침에 가기 좋은 곳입니다';
  if (near && prev) return `${josa(PLACE[prev.id].name, '과')} 가까워 함께 넣었습니다`;
  if (why?.known > 0) return '서울 하면 먼저 떠오르는 곳입니다';
  return t.area?.[p.area] ? `고르신 ${AREA[p.area]}에 있는 곳입니다` : '';
}
/* 첫 곳. 꼭 갈 곳을 담으면 그 동네에도 불이 켜지므로, 그때는 동네를 고르셨다고 하지 않는다 */
function began(p, t) {
  const must = (t.must || []).map(id => PLACE[id]).find(x => x.area === p.area);
  return must ? `${josa(must.name, '과')} 같은 동네라 여기서 시작합니다` : `${josa(AREA[p.area], '을')} 고르셔서 여기서 시작합니다`;
}
/* 왜 이곳인가. 가장 크게 작용한 까닭부터 둘까지. 고르신 말을 그대로 쓴다. prev는 바로 앞에 들르는 곳이다 */
export function because(stop, t, light, prev) {
  const p = PLACE[stop.id], w = stop.why || {}, food = cuisine(p), out = [];
  if (stop.far && (w.sub > 0 || w.food > 0 || w.do > 0)) out.push(strayed(p, t, w));
  if (w.must) out.push('꼭 가고 싶다고 하신 곳입니다');
  else if (t.must?.includes(p.id)) out.push('직접 넣으신 곳입니다');
  else if (t.area?.[p.area] && !stop.go) out.push(began(p, t));
  /* 해가 지는 그 순간에 그곳에 있을 때만 말한다 */
  if (p.when === '노을' && !t.rain && stop.arrive <= light.set && stop.leave >= light.set) out.push(`해가 지는 ${clock(light.set)}에 맞췄습니다`);
  if (w.sub > 0) out.push(`${josa(nameOf[p.sub], '을')} 고르셔서 넣었습니다`);
  else if (w.food > 0) out.push(`${josa(MEAL[food], '을')} 고르셔서 넣었습니다`);
  if (w.do > 0) out.push(t.do[p.kind] ? `${josa(DO[p.kind], '을')} 고르셔서 넣었습니다` : ALSO[p.also]);
  /* 물음에서 「조용함」과 「북적임」의 보기로 드는 곳과 같은 잣대다 */
  if (w.mood > .2 && t.mood < .4 && p.quiet >= .65) out.push('조용한 곳이라 골랐습니다');
  if (w.mood > .2 && t.mood > .6 && p.quiet <= .35) out.push('활기찬 곳이라 골랐습니다');
  if (w.sky > 0) out.push('실내에서 보내는 곳입니다');
  if (w.who > 0) out.push(together(p, t.who, food));
  const said = out.filter(Boolean);
  return said.length ? said.slice(0, 2) : [seat(stop, t, light, prev)].filter(Boolean);
}
/* 이대로는 제때에 들어가거나 다 머물 수 없는 까닭 */
function clash(stop, p, t) {
  if (stop.late === 'over') return `이대로면 정하신 ${clock(t.to)}보다 늦게 끝납니다`;
  if (rest(p, t.date)) return `${dayName(t.date)}에는 쉽니다. 다른 곳으로 바꾸거나 빼 주세요`;
  if (stop.late === 'last') return `이대로면 마지막 ${cuisine(p) ? '주문' : '입장'} 시각을 넘깁니다`;
  const [, until = 0] = openings(p, t.date).findLast(([from]) => from <= stop.arrive) || [];
  return stop.arrive < until ? `이대로면 문을 닫는 ${clock(until)}까지 다 머물 수 없습니다` : '이대로면 문을 닫은 뒤에 도착합니다';
}
/* 이곳을 부른 답을 한 낱말로. 사진 칸의 시각 아래와 하루의 첫 줄에 쓴다 */
const MUST = '꼭 갈 곳', WISH = { walk: '걷기', art: '전시', market: '시장', river: '강가', shop: '가게', view: '전망' };
export function wish(stop, t) {
  const p = PLACE[stop.id], w = stop.why || {};
  if (w.must) return MUST;
  if (w.sub > 0) return nameOf[p.sub];
  if (w.food > 0) return MEAL[cuisine(p)];
  return w.do > 0 ? WISH[t.do[p.kind] ? p.kind : p.also] : '';
}
export function wishes(stops, t) {
  const n = new Map();
  for (const s of stops) {
    const k = wish(s, t);
    if (k) n.set(k, (n.get(k) || 0) + 1);
  }
  const who = t.who && `${nameOf[t.who]} 가시기 좋게`;
  if (!n.size) return who ? `${who} 짰습니다.` : '';
  const said = [...n].map(([k, v]) => `<span class="phrase">${k === MUST ? '담으신' : k} ${count(v)} 곳`).join(',</span> ');
  return `${who || '고르신 대로'} ${said}을</span> 넣었습니다.`;
}
/* 좋은 말만 하지 않는다. 고른 것과 어긋나는 점도 말한다 */
export function but(stop, t) {
  const p = PLACE[stop.id], food = cuisine(p);
  if (stop.late) return clash(stop, p, t);
  if (unsure(p, t.date)) return `${dayName(t.date)}에 여는지 확인하지 못했습니다`;
  const cost = food ? p.price >= 40000 && `한 사람 ${won(p.price)}쯤` : p.price >= 20000 && `입장료가 ${won(p.price)}`;
  if (p.booking === 'must') return cost ? `예약해야 들어갈 수 있고, ${cost}입니다` : '예약해야 들어갈 수 있습니다';
  if (t.mood !== null && t.mood < .35 && p.quiet < .35) return '다만 사람이 많은 편입니다';
  if (cost) return `${cost}입니다`;
  if (t.rain && !p.inside) return '바깥에 있는 곳입니다';
  return p.booking === 'good' ? '예약하고 가면 좋습니다' : '';
}

/* ---------- 하루의 이름 ---------- */
/* 단추의 짧은 낱말에 「먹는」을 그대로 붙이면 어색한 것은 하루의 이름에 쓸 말을 따로 둔다 */
const DINE = {
  cafe: '카페에 들르', 'cf-coffee': '커피를 마시', 'cf-bread': '빵을 먹', 'cf-cake': '케이크를 먹', 'cf-tea': '차를 마시',
  'k-table': '한식 밥상을 받', 'k-soup': '국물 요리를 먹', 'k-noodle': '국수와 냉면을 먹',
  'c-noodle': '중식 면 요리를 먹', 'c-meat': '중식 고기 요리를 먹',
};
const VERB = { walk: '걷고', art: '전시를 보고', market: '시장을 돌고', river: '강과 공원을 걷고', shop: '가게를 구경하고', view: '전망을 보고' };
const END = {
  walk: '걷는 하루', art: '전시를 보는 하루', market: '시장을 도는 하루', river: '강과 공원을 걷는 하루',
  shop: '가게를 구경하는 하루', view: '전망을 보는 하루',
};
const suits = (p, k) => p.kind === k || p.also === k;
/* 비를 피해 실내로 바꾼 하루를 걷는 하루라고 부르지 않는다 */
const OPEN = ['walk', 'river'];
/* 고른 것 가운데 지금 하루에 정말 들어 있는 것으로만 짓는다. 동네 이름은 말하는 것이 모두 그 동네에 있을 때만 앞에 세운다 */
export function title(t, stops = []) {
  const here = stops.map(s => PLACE[s.id]).filter(Boolean), any = test => !here.length || here.some(test);
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(x => x[0]), doing = k => p => suits(p, k);
  const d = top(t.do).filter(k => !(t.rain && OPEN.includes(k)) && any(doing(k))), sub = top(t.sub).find(k => any(p => p.sub === k));
  const f = top(t.food).find(k => k !== 'cafe' && any(p => cuisine(p) === k)), cafe = t.food.cafe && any(p => p.kind === 'cafe');
  const eat = sub ? DINE[sub] || `${josa(nameOf[sub], '을')} 먹` : f ? `${josa(MEAL[f], '을')} 먹` : cafe ? DINE.cafe : '';
  const eating = p => sub ? p.sub === sub : f ? cuisine(p) === f : p.kind === 'cafe';
  const said = eat ? [...d.slice(0, 1).map(doing), eating] : d.slice(0, 2).map(doing), home = said.every(test => any(p => t.area[p.area] && test(p)));
  const mood = t.mood === null ? '' : t.mood < .4 ? '조용히 ' : t.mood > .6 ? '활기차게 ' : '';
  const own = home ? Object.keys(t.area).filter(k => any(p => p.area === k)) : [], two = own.length === 2;
  const spot = own.length === 1 ? `${SHORT[own[0]]}에서` : two ? `${josa(SHORT[own[0]], '과')} ${SHORT[own[1]]}에서` : '';
  const size = x => x.replace(/\s/g, '').length;
  /* 앞줄에 다 들어가면 동네와 할 일을 함께, 넘치면 동네만 앞줄에, 그래도 넘치면 동네를 뺀다. 앞줄에 낱말 하나만 남기지 않는다 */
  const put = (head, tail, loose) => {
    const one = `${spot} ${head}`.trim(), far = `서울에서 ${head}`.trim();
    if (spot && !two && one.length <= 13) return [one, tail];
    if (spot && size(head + tail) <= 10) return [spot, `${head} ${tail}`.trim()];
    if (loose) return [spot || far, tail];
    return [(!spot && far.length <= 13) || size(head) < 4 ? far : head, tail];
  };
  if (eat && d[0]) return put(`${mood}${VERB[d[0]]}`, `${eat}는 하루`);
  if (d[1]) return put(`${mood}${VERB[d[0]]}`, END[d[1]]);
  if (d[0]) return put(mood.trim(), END[d[0]], true);
  if (eat) return put(mood.trim(), `${eat}는 하루`, true);
  if (t.rain) return put(mood.trim(), '비를 피하는 하루', true);
  /* 답은 없이 꼭 갈 곳만 고르셨으면 그곳의 이름으로. 짠 뒤에 직접 넣으신 곳은 치지 않는다 */
  const [must] = stops.filter(s => s.why?.must).map(s => PLACE[s.id]).filter(p => size(p.name) <= 9);
  if (must && !mood) return [`${must.name}에`, '가는 하루'];
  return [spot || '서울의', mood ? `${mood.trim() === '조용히' ? '조용한' : '활기찬'} 하루` : spot ? '보내는 하루' : '하루'];
}
export const titleText = (t, stops) => title(t, stops).join(' ');

/* 걷고 타는 시간 */
export function legs(stops) {
  const sum = walk => stops.reduce((n, s) => n + (s.go && (s.go.how === 'walk') === walk ? s.go.min : 0), 0), walk = sum(true), ride = sum(false);
  const said = [walk && `걷는 시간 ${span(walk)}`, ride && `타는 시간 ${span(ride)}`].filter(Boolean).join(', ');
  return said && `${said}입니다.`;
}
/* 걷고 타는 시간을 한데 모아. 좁은 화면의 첫 줄에 쓴다 */
export function moving(stops) {
  const sum = stops.reduce((n, s) => n + (s.go?.min || 0), 0);
  return sum ? `옮기는 데 모두 ${span(sum)}입니다` : '';
}
/* 앞뒤 곳 사이에 비는 때. 옮기는 시간을 빼고도 반 시간 넘게 남을 때만 말한다 */
const HOLE = 30;
export function hole(stops) {
  const i = stops.reduce((a, s, k) => k && s.wait >= HOLE && s.wait > (stops[a]?.wait || 0) ? k : a, 0);
  if (!i) return null;
  const from = stops[i - 1].leave, { wait } = stops[i];
  return { i, from, min: wait, text: `${clock(from)}부터 ${span(wait)}이 빕니다.` };
}
/* 가는 길의 한 다리를 [무엇으로 얼마나, 어디서 어떻게]로. 앞뒤 다리(all)를 보고 갈아타는지, 정류장으로 가는지 안다 */
const station = name => name.endsWith('역') ? name : `${name}역`;
const halt = name => `${name.replace(/역(\d+)번출구/, '역 $1번 출구')} 정류장`;
const door = (name, no) => `${name} ${no === 'E' ? '엘리베이터' : `${no}번 출구`}`;
export function leg(l, i, all) {
  const time = `${l.minutes}분`, again = all[i - 1]?.kind === 'subway', off = `${count(l.stops)} 정거장 뒤`;
  if (l.kind === 'subway') {
    const loop = l.toward?.endsWith('순환'), train = !l.toward ? '' : loop ? `${l.toward} 열차${again ? '로' : '를'} ` : `${l.toward} 방면으로 `;
    return [`${l.line} ${time}`, `${station(l.from)}에서 ${train}${again ? '갈아타고' : '타고'} ${off} ${station(l.to)}에서 내립니다`];
  }
  if (l.kind === 'bus') {
    if (!l.line) return [`버스나 택시로 ${time}`, ''];
    const name = [l.line, ...(l.lines || []).filter(x => x !== l.line).slice(0, 2)].map(x => `${x}번`).join('이나 ');
    return [`${name} 버스 ${time}`, `${halt(l.from)}에서 타고 ${off} ${halt(l.to)}에서 내립니다`];
  }
  const far = [l.meters && meters(l.meters), l.stairs && '계단 있음'].filter(Boolean).join(', '), bus = all[i + 1]?.kind === 'bus';
  const to = l.exit && l.to.endsWith('역') ? door(l.to, l.exit) : bus ? halt(l.to) : '', from = !to && l.exit ? door(l.from, l.exit) : '';
  return [`걸어서 ${time}`, `${to ? `${to}까지 ` : from ? `${from}에서 ` : ''}${far}`];
}
/* 타는 길을 한 문장으로. 걷기만 하면 빈 글이다 */
export function ride(legs = []) {
  const [a, b] = legs.filter(l => l.kind !== 'walk' && l.line);
  if (!a) return '';
  const rail = a.kind === 'subway', stop = rail ? station : halt, line = l => l.kind === 'bus' ? `${l.line}번 버스` : l.line;
  const toward = rail && a.toward && !a.toward.endsWith('순환') ? `${a.toward} 방면 ` : '', change = b && `${josa(line(b), '으로')} 갈아탑니다`;
  return `${stop(a.from)}에서 ${toward}${josa(line(a), '을')} 타고 ${count(a.stops)} 정거장 뒤 ${stop(a.to)}에서 ${change || '내립니다'}.`;
}
/* 방금 답으로 새로 들어온 곳 */
export function news(names) {
  const last = names.at(-1), more = names.length > 2 ? ` 등 ${count(names.length)} 곳이` : josa(last, '이').slice(last.length);
  return `방금 답으로 ${names.slice(0, 2).map(n => `<em>${n}</em>`).join(', ')}${more} 들어왔습니다.`;
}
/* 답 하나를 바꾸면 어디가 들어오고 어디가 빠지는지 */
export function differ(from, to) {
  const a = from.map(s => s.id), b = to.map(s => s.id), put = b.filter(x => !a.includes(x)), out = a.filter(x => !b.includes(x));
  const names = l => {
    const n = l.map(id => PLACE[id].name);
    return n.length > 2 ? `${n[0]} 등 ${count(n.length)} 곳이` : josa(list(n), '이');
  };
  if (put.length === b.length) return `${count(b.length)} 곳이 모두 바뀝니다.`;
  if (put.length && out.length) return `${names(put)} 들어오고 ${names(out)} 빠집니다.`;
  if (put.length) return `${names(put)} 들어옵니다.`;
  return out.length ? `${names(out)} 빠집니다.` : '가는 곳은 같고 순서와 시각이 달라집니다.';
}

/* 고치신 답이 하루에 어떻게 닿았는지 */
export function fitted(q, t, n) {
  const how = {
    who: () => t.who ? `${nameOf[t.who]} 가시기 좋게` : '바꾸신 답에 맞춰',
    mood: () => t.mood === null ? '바꾸신 답에 맞춰' : `${MOOD[mood5(t.mood)]} 하루로`,
    time: () => '바꾸신 시각에 맞춰',
  }[q] || (() => `${list(Object.keys(t[q]).map(k => nameOf[k])) || '바꾸신 답'}에 맞춰`);
  return `${how()} ${count(n)} 곳을 바꿨습니다.`;
}
/* ---------- 넣지 못한 것 ---------- */
/* 무엇을 왜 못 넣었는지 */
const thing = ({ ask, what }) => ask === 'must' ? PLACE[what]?.name : ask === 'area' ? AREA[what] : ask === 'do' ? SPOT[what] : HOUSE[what];
const fewer = avoid => Object.keys(avoid).filter(k => avoid[k]).map(k => k === 'veg' ? '고기와 해산물' : AVOID[k]);
export function missing(m, t) {
  const w = thing(m), when = dayName(t.date), out = fewer(t.avoid);
  if (!w) return null;
  if (m.ask === 'must') {
    if (m.because === 'veg') return `${josa(w, '은')} 고기나 해산물 없는 메뉴가 없어 넣지 않았습니다.`;
    if (m.because) return `${josa(w, '은')} ${josa(HAS[m.because], '이')} 든 음식이 대표 메뉴라 넣지 않았습니다.`;
    if (m.why === 'closed' && PLACE[m.what].until < t.date) return `${josa(w, '은')} 지금 전시가 끝난 뒤라 넣지 못했습니다.`;
    if (m.why === 'closed') return `${josa(w, '은')} ${when}에 쉬어서 넣지 못했습니다.`;
    if (m.why === 'hours') return `${josa(w, '은')} 이 시간에 열지 않아 넣지 못했습니다.`;
    if (m.why === 'far') return `${josa(w, '은')} 다른 곳과 멀어서 넣지 못했습니다.`;
    return `시간이 모자라 ${josa(w, '을')} 넣지 못했습니다.`;
  }
  if (m.ask === 'area') return m.why === 'time' ? `시간이 모자라 ${josa(w, '은')} 들르지 못합니다.` : `${w}에는 이 시간에 갈 만한 곳이 없습니다.`;
  if (m.because in HAS && out.length < 4) return `${josa(list(out), '을')} 빼면 맞는 ${josa(w, '이')} 없습니다.`;
  if (m.because) return `${m.because in HAS ? '못 드시는' : '늘 피하시는'} 것을 빼면 맞는 ${josa(w, '이')} 없습니다.`;
  if (m.why === 'closed') return `${when}에 여는 ${josa(w, '이')} 없어 넣지 못했습니다.`;
  if (m.why === 'hours') return `이 시간에 여는 ${josa(w, '이')} 없어 넣지 못했습니다.`;
  if (m.why === 'time') return `시간이 모자라 ${josa(w, '을')} 넣지 못했습니다.`;
  if (m.why === 'far') return `가까운 ${josa(w, '이')} 없어 넣지 못했습니다.`;
  return `맞는 ${josa(w, '을')} 찾지 못했습니다.`;
}
/* 이렇게 바꾸면 들어간다 */
export function fixText(fix, t) {
  if (!fix) return '';
  if (fix.date) return `${fix.date.slice(0, 7) === t.date.slice(0, 7) ? `${parts(fix.date)[2]}일` : day(fix.date)} ${yoil(fix.date)}에 가기`;
  if (fix.from !== undefined) return `${clock(fix.from)}에 시작하기`;
  if (fix.to !== undefined) return `${clock(fix.to)}까지 늘리기`;
  if (fix.drop) return `${PLACE[fix.drop]?.name || nameOf[fix.drop]} 빼기`;
  return '';
}

/* ---------- 바꾼 뒤 ---------- */
export function fixed(fix) {
  if (fix.drop) return `${josa(PLACE[fix.drop]?.name || nameOf[fix.drop], '을')} 뺐습니다.`;
  if (fix.date) return `${dayFull(fix.date)}로 옮겼습니다.`;
  return fix.from !== undefined ? `${clock(fix.from)}에 시작하도록 바꿨습니다.` : `${clock(fix.to)}까지 늘렸습니다.`;
}
/* 답 하나를 바꾼 다른 하루의 이름과, 그 하루로 바꾼 뒤의 말. say는 지금 답과 바꾼 답이다 */
export function trade({ ask, say }) {
  const [from, to] = say.map(x => x === FOOD.a ? MEAL.a : x);
  if (ask === 'who') return { name: [`${from} 말고`, to], done: `${to} 가는 하루로 바꿨습니다.` };
  if (ask === 'mood') return { name: [`${from} 대신`, to], done: `${to === nameOf.quiet ? '조용한' : '북적이는'} 하루로 바꿨습니다.` };
  if (from === '상관없음') return { name: ['답을 고르면', to], done: `${josa(to, '을')} 고른 하루로 바꿨습니다.` };
  return { name: [`${from} 대신`, to], done: `${from} 대신 ${josa(to, '으로')} 바꿨습니다.` };
}
/* 못 드시는 것을 고친 뒤. more는 새로 고르신 것, less는 푸신 것이다 */
export function avoided(more, less) {
  const [out, back] = [more, less].map(l => list(fewer(Object.fromEntries(l.map(k => [k, 1])))));
  return out ? `${josa(out, '을')} 빼고 다시 짰습니다.` : `${back}도 넣어 다시 짰습니다.`;
}
export const untouched = more => `지금 하루에는 ${josa(list(fewer(Object.fromEntries(more.map(k => [k, 1])))), '이')} 든 곳이 없어 그대로 두었습니다.`;
/* 「16:30」 뒤의 말은 읽는 소리를 따른다 */
const toward = m => josa(hour(m), '으로').slice(hour(m).length);
/* 켜 둔 채 두신 사이에 지난 날짜나 시작 시각을 옮겼을 때 */
export function forwarded(was, t, today) {
  const why = t.date === was.date ? '시작 시각이 지나' : was.date === today ? '오늘 남은 시간이 짧아' : '날짜가 지나';
  const to = [t.date !== was.date && dayFull(t.date), t.from !== was.from && num(clock(t.from))].filter(Boolean).join(' ');
  return `${why} ${to}${t.from === was.from ? '로' : toward(t.from)} 옮겼습니다.`;
}
/* 첫 곳에 가기로 한 때가 지났을 때, 그리고 오늘은 더 갈 시간이 없을 때 */
export const passed = m => `첫 곳에 가기로 한 ${josa(hour(m), '이')} 지났습니다.`;
export const OVER = '오늘 남은 시간이 한 시간이 안 됩니다.';
/* 날짜를 옮긴 하루에서 쉬는 곳을 바꾸거나(swap은 [원래 곳, 바꾼 곳]) 뺐을 때(cut), 시간이 맞지 않아 뺐을 때(lost) */
export function shifted({ swap, cut, lost }, t) {
  const n = swap.length + cut.length, [id] = [...swap.map(x => x[0]), ...cut], out = [];
  if (n > 1) {
    out.push(`그날 쉬는 ${count(n)} 곳은 ${swap.length ? cut.length ? '바꾸거나 뺐습니다' : '다른 곳으로 바꿨습니다' : '뺐습니다'}.`);
  } else if (n) {
    const why = rest(PLACE[id], t.date)?.why === 'over' ? '전시가 끝나' : `${dayName(t.date)}에 쉬어`;
    out.push(`${josa(PLACE[id].name, '은')} ${why} ${swap.length ? `${josa(PLACE[swap[0][1]].name, '으로')} 바꿨습니다` : '뺐습니다'}.`);
  }
  if (lost.length) out.push(`시간이 맞지 않아 ${josa(list(lost.map(k => PLACE[k].name)), '을')} 뺐습니다.`);
  return out.join(' ');
}

/* ---------- 비를 피해 바꾼 뒤 ---------- */
export function dried(swap) {
  if (swap.length > 1) return `${count(swap.length)} 곳을 실내로 바꿨습니다.`;
  const [{ from, to }] = swap;
  return `${josa(PLACE[from].name, '을')} ${josa(PLACE[to].name, '으로')} 바꿨습니다.`;
}

/* ---------- 알아챈 것 ---------- */
export function hunch(h) {
  const n = count(h.times || 2), { saw, want } = h, name = nameOf[want] || nameOf[saw] || '';
  if (want === 'quiet') return [`붐비는 곳을 ${n} 번 바꾸셨습니다.`, '조용한 곳으로 다시 짤까요?'];
  if (want === 'lively') return [`조용한 곳을 ${n} 번 바꾸셨습니다.`, '활기찬 곳으로 다시 짤까요?'];
  if (want === 'less' || want === 'no') return [`${josa(nameOf[saw], '을')} ${n} 번 빼셨습니다.`, `${josa(nameOf[saw], '은')} 빼고 다시 짤까요?`];
  return [`${josa(name, '을')} ${n} 번 고르셨습니다.`, `${josa(name, '을')} 더 넣어 다시 짤까요?`];
}

/* ---------- 여는 시각 ---------- */
const until = m => m === 1440 ? '24:00' : `${m > 1440 ? '다음 날 ' : ''}${clock(m)}`;
export const hoursText = list => list.map(([a, b]) => a === 0 && b >= 1440 ? '하루 종일' : `${clock(a)}~${until(b)}`).join(', ') || '쉼';
export const BOOK = { none: '', good: '예약 권장', must: '예약 필수' };
export const HAS = { ...AVOID, veg: '고기와 해산물 모두' };
export const avoidText = avoid => {
  const names = fewer(avoid);
  return names.length ? `${josa(list(names), '은')} 빼고 짭니다.` : '';
};
export const SKY = { clear: '맑음', cloud: '흐림', rain: '비', snow: '눈' };
