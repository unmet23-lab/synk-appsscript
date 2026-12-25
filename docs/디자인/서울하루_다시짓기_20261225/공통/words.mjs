/* 화면에 나오는 말. 고칠 때는 여기만 고친다 */
import { PLACE } from './places.mjs';
import { DO, FOOD, SUB, WHO, AREA, cuisine } from './engine.mjs';
export const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
export const span = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? `${h}시간${r ? ` ${r}분` : ''}` : `${r}분`; };
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']; export const count = n => COUNT[n] || String(n);
export const josa = (w, pair) => { const c = w.charCodeAt(w.length - 1) - 0xac00, has = c >= 0 && c < 11172 && c % 28 > 0; const [a, b] = { 을: ['을', '를'], 은: ['은', '는'], 이: ['이', '가'], 과: ['과', '와'] }[pair]; return w + (has ? a : b); };
export const won = n => n ? `${n.toLocaleString('ko-KR')}원` : '무료';
/* 문장마다 한 덩이로 묶어, 좁은 화면에서 끝 낱말만 다음 줄로 떨어지지 않게 한다 */
export const bits = (...a) => a.filter(Boolean).map(t => `<span class="phrase">${t}</span>`).join(' ');
export const GO = { walk: '걸어서', bus: '버스로', metro: '지하철로' };
export const nameOf = { ...AREA, ...DO, ...FOOD, ...WHO, ...Object.assign({}, ...Object.values(SUB)), quiet: '조용함', lively: '북적임' };

const MEAL = { ...FOOD, a: '아시아 음식' };
/* 왜 이곳인가. 가장 크게 작용한 까닭부터 둘까지 */
export function because(stop, t, light) {
  const p = PLACE[stop.id], w = stop.why || {}, food = cuisine(p), out = [];
  if (stop.far && (w.sub > 0 || w.food > 0 || w.do > 0)) out.push(`고르신 동네에 맞는 곳이 없어 가장 가까운 ${AREA[p.area]}에서 찾았습니다`);
  if (w.must) out.push('꼭 가고 싶다고 하신 곳입니다'); else if (t.area?.[p.area] && stop.first) out.push(`${josa(AREA[p.area], '을')} 고르셔서 여기서 시작합니다`);
  if (p.when === '노을' && stop.arrive <= light.set + 5 && stop.leave >= light.set - 25) out.push(`해가 지는 ${clock(light.set)}에 맞췄습니다`);
  if (w.sub > 0) out.push(`${josa(nameOf[p.sub], '을')} 고르셔서 넣었습니다`); else if (w.food > 0) out.push(`${josa(MEAL[food], '을')} 고르셔서 넣었습니다`);
  if (w.do > 0) out.push(`${josa(DO[t.do[p.kind] ? p.kind : p.also], '을')} 고르셔서 넣었습니다`);
  if (w.mood > .2) out.push(t.mood < .5 ? '조용한 곳이라 골랐습니다' : '활기찬 곳이라 골랐습니다');
  if (w.sky > 0) out.push('비를 피할 수 있는 곳입니다');
  if (t.who === 'kid' && w.who > 0) out.push('아이와 함께 가기 좋습니다');
  if (!out.length && stop.go) out.push(`앞 장소에서 ${GO[stop.go.how]} ${stop.go.min}분입니다`);
  return out.slice(0, 2);
}
/* 좋은 말만 하지 않는다. 고른 것과 어긋나는 점도 말한다 */
export function but(stop, t) {
  const p = PLACE[stop.id]; if (stop.late) return '이대로면 문 닫는 시각을 넘깁니다'; if (t.mood !== null && t.mood < .35 && p.quiet < .35) return '다만 사람이 많은 편입니다'; if (p.kind !== 'eat' && p.kind !== 'cafe' && p.price >= 20000) return `입장료가 ${won(p.price)}입니다`; if (t.rain && !p.inside) return '비가 오면 우산이 필요합니다'; return '';
}
export const SHORT = { jongno: '종로', seochon: '서촌', euljiro: '을지로', seongsu: '성수', hongdae: '연남', hannam: '한남', gangnam: '강남', jamsil: '잠실', yeouido: '여의도' };
/* 하루의 이름. 고른 것 가운데 지금 하루에 정말 들어 있는 것으로만 짓는다. 동네를 하나만 골랐고 길지 않으면 동네 이름으로 시작한다 */
const CAFE = { cafe: '카페에 들르', 'cf-coffee': '커피를 마시', 'cf-bread': '빵을 먹', 'cf-cake': '케이크를 먹', 'cf-tea': '차를 마시' };
export function title(t, stops = []) {
  const here = stops.filter(s => s.id).map(s => PLACE[s.id]), any = test => !here.length || here.some(test), top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const d = top(t.do).filter(k => any(p => p.kind === k || p.also === k)), sub = top(t.sub).find(k => any(p => p.sub === k)), f = top(t.food).find(k => k !== 'cafe' && any(p => cuisine(p) === k)), rest = t.food.cafe && any(p => p.kind === 'cafe');
  const VERB = { walk: '걷고', art: '전시를 보고', market: '시장을 돌고', river: '강가에 앉고', shop: '가게를 구경하고', view: '높은 데 오르고' }, END = { walk: '걷는 하루', art: '전시를 보는 하루', market: '시장을 도는 하루', river: '강가에 앉는 하루', shop: '가게를 구경하는 하루', view: '높은 데 오르는 하루' };
  const eat = sub ? CAFE[sub] || `${josa(nameOf[sub], '을')} 먹` : f ? `${josa(MEAL[f], '을')} 먹` : rest ? CAFE.cafe : ''; const mood = t.mood === null ? '' : t.mood < .4 ? '조용히 ' : t.mood > .6 ? '활기차게 ' : '';
  const own = Object.keys(t.area).filter(k => any(p => p.area === k)), two = own.length === 2, spot = own.length === 1 ? `${SHORT[own[0]]}에서` : two ? `${josa(SHORT[own[0]], '과')} ${SHORT[own[1]]}에서` : '', size = x => x.replace(/\s/g, '').length;
  /* 앞줄에 다 들어가면 동네와 할 일을 함께, 넘치면 동네만 앞줄에, 그래도 넘치면 동네를 뺀다. 앞줄에 낱말 하나만 남기지 않는다 */
  const say = (head, tail, soft) => { const one = `${spot} ${head}`.trim(), far = `서울에서 ${head}`.trim(); if (spot && !two && one.length <= 13) return [one, tail]; if (spot && size(head + tail) <= 10) return [spot, `${head} ${tail}`.trim()]; if (soft) return [spot || far, tail]; return [(!spot && far.length <= 13) || size(head) < 4 ? far : head, tail]; };
  if (eat && d[0]) return say(`${mood}${VERB[d[0]]}`, `${eat}는 하루`); if (d[1]) return say(`${mood}${VERB[d[0]]}`, END[d[1]]); if (d[0]) return say(mood.trim(), END[d[0]], true); if (eat) return say(mood.trim(), `${eat}는 하루`, true); return [spot || '서울의', mood ? `${mood.trim() === '조용히' ? '조용한' : '활기찬'} 하루` : spot ? '보내는 하루' : '하루'];
}
