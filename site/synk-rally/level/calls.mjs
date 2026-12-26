// SYNK LEVEL의 길. 문장 하나가 길 한 조각이다. 「왼쪽」 한 마디만 주워들어서는 모자라고, 문형까지 알아들어야 길이 맞게 온다.
//   hit 이 문장에서 문형이 선 자리 · hear 답을 알 수 있는 낱말 · sign 알아들으면 길 위의 전광판에 찍히는 짧은 말 · who 누가 말하나(navi 길 안내, radio 교통 방송)
import { rng } from '../road.mjs';

/** 두 단원의 문형. 뜻은 앱이 준 묶음에 있으면 그것을 쓴다 */
export const FORMS = {
  'u13.g01': { ko: '-고자', easy: '하려고', mn: '-хын тулд, -хаар', en: 'in order to' }, 'u13.g02': { ko: '-는 대로', easy: '그러면 바로', mn: '-магц, -нгуут', en: 'as soon as' }, 'u13.g03': { ko: '-으며', easy: '그리고', mn: 'бөгөөд', en: 'and' },
  'u14.g01': { ko: '에 비하여', easy: '견주어 보면', mn: '-тай харьцуулахад', en: 'compared with' }, 'u14.g02': { ko: '에 따르면', easy: '이야기로는', mn: '-ийн мэдээлснээр', en: 'according to' }, 'u14.g03': { ko: '-는 반면', easy: '그런데 반대로', mn: 'харин эсрэгээрээ', en: 'whereas' }, 'u14.g04': { ko: '-은 결과', easy: '해 보니', mn: '-сны үр дүнд', en: 'as a result of' },
};
const T = (turn) => [{ turn, n: 2, sized: false }], F = (dir, a = '', b = '') => [{ do: 'fork', dir, signs: [a, b] }], D = (what, dir) => [{ do: what, dir }];
export const SAY = {
  turnL: { form: 'u14.g04', ko: '길을 다시 찾아본 결과, 왼쪽으로 도는 편이 더 빠릅니다.', hit: '찾아본 결과', hear: '왼쪽으로', sign: '왼쪽으로 돎', pieces: T('L') },
  turnR: { form: 'u13.g03', ko: '이 앞은 길이 좁으며 오른쪽으로 굽어 있습니다.', hit: '좁으며', hear: '오른쪽으로', sign: '오른쪽 굽은 길', pieces: T('R') },
  steep: { form: 'u13.g03', ko: '산길이 가파르며 왼쪽으로 크게 굽어 있습니다.', hit: '가파르며', hear: '왼쪽으로', sign: '왼쪽 급커브', pieces: T('L') },
  map: { form: 'u14.g02', ko: '지도에 따르면 이 앞에서 길이 오른쪽으로 꺾입니다.', hit: '지도에 따르면', hear: '오른쪽으로', sign: '오른쪽 급커브', pieces: T('R') },
  here: { form: 'u13.g01', ko: '시청에 가고자 하시면 이 앞에서 왼쪽으로 도셔야 합니다.', hit: '가고자', hear: '왼쪽으로', sign: '시청 왼쪽', pieces: T('L') },
  over: { form: 'u13.g02', ko: '다리를 건너는 대로 오른쪽으로 도세요.', hit: '건너는 대로', hear: '오른쪽으로', sign: '오른쪽으로 돎', pieces: T('R') },
  dead: { form: 'u14.g03', ko: '오른쪽은 막다른 길인 반면 왼쪽은 큰길로 이어집니다.', hit: '길인 반면', hear: '큰길로', sign: '왼쪽 큰길', pieces: T('L') },
  fog: { form: 'u13.g03', ko: '안개가 짙으며 길이 매우 미끄럽습니다.', hit: '짙으며', hear: '미끄럽습니다', sign: '미끄럼 주의', pieces: D('slow') },
  ice: { form: 'u14.g02', ko: '기상청에 따르면 이 앞은 길이 얼어 있다고 합니다.', hit: '기상청에 따르면', hear: '얼어', sign: '빙판 주의', pieces: D('slow') },
  limit: { form: 'u13.g01', ko: '사고를 막고자 이 구간은 속도를 제한하고 있습니다.', hit: '막고자', hear: '제한하고', sign: '속도 제한', pieces: D('slow') },
  risk: { form: 'u14.g01', ko: '이 길은 다른 길에 비하여 사고가 자주 납니다.', hit: '다른 길에 비하여', hear: '사고가', sign: '사고 잦은 곳', pieces: D('slow') },
  watch: { form: 'u14.g04', ko: '확인해 본 결과, 이 앞은 사람들이 많이 다니는 길입니다.', hit: '확인해 본 결과', hear: '많이', sign: '보행자 주의', pieces: D('slow') },
  cross: { form: 'u13.g03', ko: '앞에 횡단보도가 있으며 사람들이 건너고 있습니다.', hit: '있으며', hear: '건너고', sign: '횡단보도', pieces: D('slow') },
  tunL: { form: 'u13.g02', ko: '터널을 나오는 대로 왼쪽으로 붙으세요.', hit: '나오는 대로', hear: '왼쪽으로', sign: '왼쪽 차로', pieces: D('after', 'L') },
  tunR: { form: 'u13.g02', ko: '터널을 빠져나가는 대로 오른쪽 차로로 옮기세요.', hit: '빠져나가는 대로', hear: '오른쪽', sign: '오른쪽 차로', pieces: D('after', 'R') },
  clear: { form: 'u14.g03', ko: '터널을 나가면 왼쪽 차로는 막히는 반면 오른쪽은 비어 있습니다.', hit: '막히는 반면', hear: '오른쪽은', sign: '오른쪽 차로 원활', pieces: D('after', 'R') },
  block: { form: 'u14.g02', ko: '교통 방송에 따르면 터널 밖은 오른쪽 차로가 막힌다고 합니다.', hit: '교통 방송에 따르면', hear: '막힌다고', sign: '왼쪽 차로 원활', pieces: D('after', 'L') },
  time: { form: 'u13.g01', ko: '제시간에 도착하고자 하시면 조금 더 서두르셔야 합니다.', hit: '도착하고자', hear: '서두르셔야', sign: '정시 도착', pieces: D('fast') },
  empty: { form: 'u13.g03', ko: '다리 위는 차가 거의 없으며 제한 속도도 높습니다.', hit: '없으며', hear: '없으며', sign: '다리 위 한산', pieces: D('fast') },
  open: { form: 'u14.g02', ko: '교통 방송에 따르면 다리 위는 시원하게 뚫렸다고 합니다.', hit: '교통 방송에 따르면', hear: '시원하게', sign: '다리 위 원활', pieces: D('fast') },
  late: { form: 'u14.g01', ko: '다른 차에 비하여 속도가 너무 느립니다.', hit: '다른 차에 비하여', hear: '느립니다', sign: '속도 회복', pieces: D('fast') },
  river: { form: 'u14.g03', who: 'radio', ko: '강변북로는 사고로 막히는 반면 올림픽대로는 시원하게 뚫렸습니다.', hit: '막히는 반면', hear: '시원하게', sign: '올림픽대로 원활', pieces: F('R', '강변북로', '올림픽대로') },
  jam: { form: 'u13.g03', who: 'radio', ko: '강변북로는 공사로 막히고 있으며 올림픽대로는 차가 잘 빠집니다.', hit: '막히고 있으며', hear: '막히고', sign: '올림픽대로 원활', pieces: F('L', '올림픽대로', '강변북로') },
  soon: { form: 'u13.g02', ko: '공사 구간이 끝나는 대로 오른쪽 차로로 옮기세요.', hit: '끝나는 대로', hear: '오른쪽', sign: '오른쪽 차로', pieces: D('after', 'R') },
  mess: { form: 'u13.g03', ko: '왼쪽 길은 복잡하며 공사도 하고 있습니다.', hit: '복잡하며', hear: '복잡하며', sign: '왼쪽 길 공사 중', pieces: F('R') },
  bridge: { form: 'u14.g01', ko: '지금은 반포대교에 비하여 한남대교가 훨씬 빠릅니다.', hit: '반포대교에 비하여', hear: '빠릅니다', sign: '한남대교 원활', pieces: F('L', '한남대교', '반포대교') },
  twice: { form: 'u14.g01', ko: '오른쪽 길은 왼쪽 길에 비하여 시간이 두 배나 걸립니다.', hit: '왼쪽 길에 비하여', hear: '배나', sign: '왼쪽 길 원활', pieces: F('L') },
  police: { form: 'u14.g02', who: 'radio', ko: '경찰에 따르면 오른쪽 길에서 사고가 났다고 합니다.', hit: '경찰에 따르면', hear: '사고가', sign: '오른쪽 길 사고', pieces: F('L') },
  works: { form: 'u14.g04', ko: '알아본 결과, 왼쪽 길은 아직 공사가 안 끝났다고 합니다.', hit: '알아본 결과', hear: '안', sign: '왼쪽 길 공사 중', pieces: F('R') },
  airport: { form: 'u13.g01', ko: '공항으로 가고자 하시는 분은 왼쪽 길로 가시기 바랍니다.', hit: '가고자', hear: '왼쪽', sign: '시청 방면', pieces: F('R') },
  hall: { form: 'u13.g01', ko: '시청으로 가고자 하시는 분은 왼쪽 길로 가시기 바랍니다.', hit: '가고자', hear: '왼쪽', sign: '시청 방면', pieces: F('L') },
  split: { form: 'u14.g03', ko: '왼쪽 길은 공항으로 가는 반면 오른쪽 길은 시청으로 이어집니다.', hit: '가는 반면', hear: '공항으로', sign: '시청 방면', pieces: F('R') },
};
for (const [id, c] of Object.entries(SAY)) { c.id = id; c.who ??= 'navi'; for (const p of c.pieces) p.ids = [c.form]; }

// 처음 달리는 길. 자리마다 쓸 수 있는 문장이고 앞의 것이 먼저다
const WAY = [['namsan', ['turnL', 'turnR', 'steep', 'map']], ['namsan', ['fog', 'ice', 'limit', 'risk']], ['tunnel', ['tunL', 'tunR', 'clear', 'block']], ['bridge', ['open', 'late', 'time', 'empty']],
  ['river', ['river', 'jam', 'police', 'over']], ['river', ['bridge', 'soon', 'twice', 'mess']], ['town', ['turnR', 'dead', 'cross', 'here', 'watch']], ['town', ['airport', 'works', 'hall', 'split']]];
const RADIOS = ['river', 'jam', 'police'];
/** 처음 달리는 길. 앱이 준 묶음에 든 문형으로 고르고, 같은 문장이 두 번 나오지 않는다 */
function first({ weak, forms }) {
  const used = new Set(), met = {}, out = [];
  for (const [slot, [, list]] of WAY.entries()) {
    const pool = slot === 5 && !out.some((k) => SAY[k].who === 'radio') ? RADIOS : list;          // 교통 방송은 한 바퀴에 한 번은 들린다. 강변의 둘째 자리까지 없었으면 그 자리가 방송이다
    const score = (id, i) => (forms?.has(SAY[id].form) ? 6 : 0) + (weak.includes(SAY[id].form) ? 3 : 0) - 0.5 * (met[SAY[id].form] ?? 0) - i * 0.3 + (SAY[id].who === 'radio' ? 1.5 : 0);
    const id = pool.map((k, i) => [k, used.has(k) ? -9 : score(k, i)]).sort((a, b) => b[1] - a[1])[0][0]; used.add(id); met[SAY[id].form] = (met[SAY[id].form] ?? 0) + 1; out.push(id);
  }
  return out;
}

// 둘째 길부터는 「천천히」(s)와 「빨리」(f)가 서는 자리가 판마다 옮겨 다닌다. 차례를 외워서는 알 수 없고 들어야 안다. -는 왼쪽과 오른쪽이다. 굴로 들어가기 바로 앞에는 건널목을 두지 않고, 다리 위는 굽지 않는다
const SHAPES = ['-s-f----', '---s--fs', 's--f---f', 'f--s-s--', '---f-s-s', '-s-sf---', '---f--sf', 's--s-f--'], TRIES = 260;
const SLOW = ['fog', 'ice', 'limit', 'risk'], FAST = ['late', 'time'], WALK = ['watch', 'cross'];          // 어느 구간에나 어울리는 말과, 사람이 다니는 데서만 하는 말
const EITHER = [['turnL', 'turnR', 'steep', 'map'], ['turnL', 'turnR', 'steep', 'map'], ['tunL', 'tunR', 'clear', 'block'], [], [...RADIOS, 'over', 'soon', 'bridge', 'twice', 'mess', 'works'], [...RADIOS, 'soon', 'bridge', 'twice', 'mess', 'works'], ['turnL', 'turnR', 'dead', 'here', 'map'], ['airport', 'hall', 'works', 'split', 'twice', 'mess']];
const pool = (slot, what) => (what === 's' ? [...SLOW, ...(slot > 3 ? WALK : [])] : what === 'f' ? [...FAST, ...(slot === 3 ? ['open', 'empty'] : [])] : EITHER[slot]);
const answer = (id) => { const q = SAY[id].pieces[0]; return q.turn ?? q.dir ?? q.do; };
/** 「왼쪽」 한 마디만 주워들어도 맞는 문장인가. 처음 나온 쪽이 그대로 답인 문장이다 */
const plain = (id) => ({ 왼쪽: 'L', 오른쪽: 'R' })[/왼쪽|오른쪽/.exec(SAY[id].ko)?.[0]] === answer(id);
/** 여덟 판 한 묶음. 앞 판들에서 그 자리에 나온 답과 문장을 되도록 피해 한 판씩 고른다. 그래서 여덟 판을 모아 보면 차례를 다 외운 손도 절반을 못 맞힌다. 한 마디만 주워들어도 맞는 문장은 한 판에 둘까지만 거저 준다 */
function eight(block, { weak, forms }) {
  const r = rng(block * 7919 + 31), shapes = SHAPES.slice(block ? 0 : 1), seen = Array.from({ length: 8 }, () => ({})), said = {}, out = [], pick = (list) => list[Math.floor(r() * list.length)];
  for (let i = shapes.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [shapes[i], shapes[j]] = [shapes[j], shapes[i]]; }
  const keep = (ids) => { out.push(ids); ids.forEach((id, slot) => { const a = answer(id); seen[slot][a] = (seen[slot][a] ?? 0) + 1; said[id] = (said[id] ?? 0) + 1; }); }; if (!block) keep(first({ weak, forms }));
  for (const shape of shapes) {
    let best = null, top = -Infinity; const all = [...shape].map((what, slot) => pool(slot, what)), mine = all.map((list) => { const own = list.filter((id) => forms?.has(SAY[id].form)); return own.length ? own : list; });
    for (const loose of [0, 0.3, 0.6]) {          // 묶음의 문형만으로 다 채우지 못하면 다른 문형도 섞는다
      for (let n = 0; n < TRIES; n++) {
        const ids = mine.map((list, slot) => pick(loose && r() < loose ? all[slot] : list)); if (new Set(ids).size < 8 || !ids.some((id) => SAY[id].who === 'radio')) continue; const met = {}; let score = 0, side = 0;
        for (const [slot, id] of ids.entries()) { const a = answer(id), f = SAY[id].form; score += (forms?.has(f) ? 6 : 0) + (weak.includes(f) ? 3 : 0) - 1.3 * (seen[slot][a] ?? 0) - 0.35 * (said[id] ?? 0) - 0.5 * (met[f] ?? 0); met[f] = (met[f] ?? 0) + 1; side += a === 'L' ? 1 : a === 'R' ? -1 : 0; }
        score -= 0.8 * Math.max(0, Math.abs(side) - 1) + 1.6 * Math.max(0, ids.filter(plain).length - 2); if (score > top) { top = score; best = ids; }
      }
      if (best) break;
    }
    keep(best);
  }
  return out;
}
const laid = new Map();
/** 시청까지 가는 길. 앱이 준 묶음에 든 문형으로 고르고, 같은 문장이 두 번 나오지 않으며, 교통 방송이 한 번은 들리게 한다 */
export function plan({ seed = 1, weak = [], forms = null } = {}) {
  const n = Math.max(0, Math.floor(seed) - 1), block = Math.floor(n / 8), key = `${block} ${weak} ${forms ? [...forms] : ''}`; if (!laid.has(key)) { if (laid.size > 7) laid.clear(); laid.set(key, eight(block, { weak, forms })); }
  return laid.get(key)[n % 8].map((id, slot) => ({ zone: WAY[slot][0], call: SAY[id], ...(slot === 2 ? { gap: 122 } : id === 'soon' ? { gap: 140 } : {}) }));          // 굴속은 문장 하나를 듣고 나올 만큼만 길다. 공사 구간도 다 듣고 나면 곧 끝이 보인다
}

// 그 밖의 말. 손이 머뭇거리면 같은 말을 쉬운 말로 한 번 더 한다
export const EASY = { L: '왼쪽입니다.', R: '오른쪽입니다.', slow: '천천히 가세요.', fast: '속도를 내세요.', afterL: '지금 왼쪽입니다.', afterR: '지금 오른쪽입니다.', forkL: '왼쪽 길입니다.', forkR: '오른쪽 길입니다.' };
export const TALK = { go: '시청까지 안내를 시작합니다.', lost: '경로를 다시 찾겠습니다.', finish: '목적지에 도착했습니다.', all: '시청까지 모든 길이 이어졌습니다.', left: '빈자리를 누르면 다시 들려 드립니다.' }, RADIO = { on: '교통 방송입니다.' };
const NAVI = { id: 'tc_6731b2b2478a48710ecc9158', name: '진희' }, CAST = { id: 'tc_662a05b17419f60500ac5630', name: '이준' };
export function lines() {
  const out = [], put = (id, text, tempo, voice = NAVI) => out.push({ id, text, tempo, voice, ping: false });
  for (const [k, c] of Object.entries(SAY)) { const v = c.who === 'radio' ? CAST : NAVI; put(`${k}.0.calm`, c.ko, 0.95, v); put(`${k}.0.quick`, c.ko, 1.1, v); }
  for (const [k, t] of Object.entries(EASY)) put(`easy-${k}`, t, 1); for (const [k, t] of Object.entries(TALK)) put(k, t, 1); for (const [k, t] of Object.entries(RADIO)) put(`radio-${k}`, t, 1.02, CAST); return out;
}
