/* 화면에 나오는 모든 말. 고칠 때는 여기만 고친다 */
import { PLACE } from './places.mjs';
import { DO, FOOD, SUB, WHO, AREA, AVOID, cuisine } from './engine.mjs';
import { holiday, weekday } from './calendar.mjs';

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
/* 왜 이곳인가. 가장 크게 작용한 까닭부터 둘까지. 고르신 말을 그대로 쓴다 */
export function because(stop, t, light) {
  const p = PLACE[stop.id], w = stop.why || {}, food = cuisine(p), out = [];
  if (stop.far && (w.sub > 0 || w.food > 0 || w.do > 0)) out.push(`고르신 동네에 맞는 곳이 없어 가장 가까운 ${AREA[p.area]}에서 찾았습니다`);
  if (w.must) out.push('꼭 가고 싶다고 하신 곳입니다');
  else if (t.area?.[p.area] && !stop.go) out.push(`${josa(AREA[p.area], '을')} 고르셔서 여기서 시작합니다`);
  if (p.when === '노을' && stop.arrive <= light.set + 5 && stop.leave >= light.set - 25) out.push(`해가 지는 ${clock(light.set)}에 맞췄습니다`);
  if (w.sub > 0) out.push(`${josa(nameOf[p.sub], '을')} 고르셔서 넣었습니다`);
  else if (w.food > 0) out.push(`${josa(MEAL[food], '을')} 고르셔서 넣었습니다`);
  if (w.do > 0) out.push(t.do[p.kind] ? `${josa(DO[p.kind], '을')} 고르셔서 넣었습니다` : ALSO[p.also]);
  if (w.mood > .2) out.push(t.mood < .5 ? '조용한 곳이라 골랐습니다' : '활기찬 곳이라 골랐습니다');
  if (w.sky > 0) out.push('비를 피할 수 있는 곳입니다');
  if (t.who === 'kid' && w.who > 0) out.push('아이와 함께 가기 좋습니다');
  if (t.who === 'one' && w.who > 0 && food) out.push('혼자 먹기 좋습니다');
  if (!out.length && stop.go) out.push(`앞 장소에서 ${GO[stop.go.how]} ${stop.go.min}분입니다`);
  return out.slice(0, 2);
}
/* 좋은 말만 하지 않는다. 고른 것과 어긋나는 점도 말한다 */
export function but(stop, t) {
  const p = PLACE[stop.id];
  if (stop.late === 'closed') return '이대로면 문을 닫은 뒤에 도착합니다';
  if (stop.late === 'last') return p.kind === 'eat' || p.kind === 'cafe' ? '이대로면 마지막 주문을 넘깁니다' : '이대로면 마지막 입장을 넘깁니다';
  if (stop.late === 'over') return `이대로면 정하신 ${josa(clock(t.to), '을')} 넘깁니다`;
  if (p.booking === 'must') return '예약해야 들어갈 수 있습니다';
  if (t.mood !== null && t.mood < .35 && p.quiet < .35) return '다만 사람이 많은 편입니다';
  if (p.kind !== 'eat' && p.kind !== 'cafe' && p.price >= 20000) return `입장료가 ${won(p.price)}입니다`;
  if (t.rain && !p.inside) return '비가 오면 우산이 필요합니다';
  if (p.booking === 'good') return '예약하고 가면 좋습니다';
  return '';
}

/* ---------- 하루의 이름 ---------- */
const CAFE = { cafe: '카페에 들르', 'cf-coffee': '커피를 마시', 'cf-bread': '빵을 먹', 'cf-cake': '케이크를 먹', 'cf-tea': '차를 마시' };
const VERB = { walk: '걷고', art: '전시를 보고', market: '시장을 돌고', river: '강가에 앉고', shop: '가게를 구경하고', view: '높은 데 오르고' };
const END = { walk: '걷는 하루', art: '전시를 보는 하루', market: '시장을 도는 하루', river: '강가에 앉는 하루', shop: '가게를 구경하는 하루', view: '높은 데 오르는 하루' };
/* 비를 피해 실내로 바꾼 하루에서는 걷기도 하는 전시관을 걷는 곳으로 치지 않는다 */
const suits = (p, k, rain) => p.kind === k || p.also === k && !(rain && p.inside && (k === 'walk' || k === 'river'));
/* 고른 것 가운데 지금 하루에 정말 들어 있는 것으로만 짓는다. 동네를 하나만 골랐고 길지 않으면 동네 이름으로 시작한다 */
export function title(t, stops = []) {
  const here = stops.map(s => PLACE[s.id]).filter(Boolean), any = test => !here.length || here.some(test);
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const d = top(t.do).filter(k => any(p => suits(p, k, t.rain))), sub = top(t.sub).find(k => any(p => p.sub === k));
  const f = top(t.food).find(k => k !== 'cafe' && any(p => cuisine(p) === k)), rest = t.food.cafe && any(p => p.kind === 'cafe');
  const eat = sub ? CAFE[sub] || `${josa(nameOf[sub], '을')} 먹` : f ? `${josa(MEAL[f], '을')} 먹` : rest ? CAFE.cafe : '';
  const mood = t.mood === null ? '' : t.mood < .4 ? '조용히 ' : t.mood > .6 ? '활기차게 ' : '';
  const own = Object.keys(t.area).filter(k => any(p => p.area === k)), two = own.length === 2;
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
  return [spot || '서울의', mood ? `${mood.trim() === '조용히' ? '조용한' : '활기찬'} 하루` : spot ? '보내는 하루' : '하루'];
}
export const titleText = (t, stops) => title(t, stops).join(' ');

/* 걷고 타는 시간 */
export function legs(stops) {
  const sum = walk => stops.reduce((n, s) => n + (s.go && (s.go.how === 'walk') === walk ? s.go.min : 0), 0), walk = sum(true), ride = sum(false);
  return walk || ride ? `${walk ? `걸어서 ${span(walk)}` : ''}${walk && ride ? ', ' : ''}${ride ? `대중교통 ${span(ride)}` : ''}입니다.` : '';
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

/* ---------- 넣지 못한 것 ---------- */
/* 무엇을 왜 못 넣었는지. 뒤의 짧은 말은 휴대폰에 쓴다 */
const CLASS = {
  do: { walk: '걷기 좋은 곳', art: '전시', market: '시장', river: '강가', shop: '가게', view: '전망 좋은 곳' },
  food: { k: '한식집', j: '일식집', w: '양식집', c: '중식집', a: '아시아 음식점', cafe: '카페' },
};
const thing = ({ ask, what }) => {
  if (ask === 'must') return PLACE[what]?.name;
  if (ask === 'area') return AREA[what];
  return ask === 'sub' ? `${nameOf[what]}${what.startsWith('cf-') ? ' 카페' : '집'}` : CLASS[ask][what];
};
export function missing(m, t) {
  const w = thing(m), feast = holiday(t.date), when = feast ? feast.name : yoil(t.date);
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
  if (fix.date) return `${fix.date.slice(0, 7) === t.date.slice(0, 7) ? `${parts(fix.date)[2]}일` : day(fix.date)} ${yoil(fix.date)}로`;
  if (fix.from !== undefined) return `${clock(fix.from)} 시작으로`;
  if (fix.to !== undefined) return `${clock(fix.to)}까지로`;
  if (fix.drop) return `${PLACE[fix.drop]?.name || nameOf[fix.drop]} 빼기`;
  return '';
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
  const names = Object.keys(avoid).filter(k => avoid[k]).map(k => k === 'veg' ? '고기와 해산물' : AVOID[k]);
  return names.length ? `${josa(list(names), '은')} 빼고 짭니다.` : '';
};
export const SKY = { clear: '맑음', cloud: '흐림', rain: '비', snow: '눈' };
