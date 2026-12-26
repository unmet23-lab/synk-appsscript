// 손님과 주문. 말은 자연스러운 한 덩이로 녹음하고(assets/vo), 여기에는 글과 조건만 적는다.
// beats: 말하는 차례. when이 없으면 앞말에 바로 잇고, 'idle'이면 내 손이 쉴 때, 'boil'이면 끓을 때, 'first'면 첫 재료를 넣은 뒤에 말한다.
// ask: 그 말이 알려 주는 조건(want의 자리). drop: 그 말이 지우는 조건
import { CALL_LINES, CALLS } from './calls.mjs';
import { finder, wordsOf } from './words.mjs';

const P = { 떡: '이', 어묵: '이', 계란: '이', 라면: '이', 파: '가' }, KO = { tteok: '떡', eomuk: '어묵', egg: '계란', ramyeon: '라면', pa: '파' };
/** 담아 낸 뒤의 말(모자람, 없음, 많음)을 손님의 말버릇대로 재료마다 짓는다. 그래도 한 문장씩 통째로 녹음한다 */
const fix = (f) => Object.fromEntries(Object.entries(KO).flatMap(([k, x]) => Object.entries(f(x, x + P[x], k)).filter(([, t]) => t).map(([how, t]) => [`${k}-${how}`, t])));

export const LINES = {
  yuzu: {
    1: '안녕하세요! 떡 주세요! 네 개요!', 2: '어묵도 주세요. 두 개요!', 3: '파 주세요! 많이요, 많이!', 4: '고추장은… 조금만 주세요!', 5: '불! 불 켜 주세요!', 6: '우아! 빨리 주세요!',
    a1: '안녕하세요! 떡 하나 주세요!', a2: '라면도 하나 주세요!', b1: '안녕하세요! 계란 두 개 주세요!', b2: '떡도 두 개 주세요!', b3: '고추장 많이 주세요! 많이요, 많이!', c1: '안녕하세요! 라면 하나 주세요!', c2: '어묵 세 개하고 계란 하나 주세요!', c3: '파는 조금만 주세요! 고추장도 조금만요!',
    ok: '음! 맛있어요!', bye: '감사합니다! 안녕!', hot: '아, 매워요! 물! 물 주세요!', tears: '아, 매워요! 물! 물 주세요!', extra: '어? 이거 뭐예요?', water: '우아! 좋아요!',
    ...fix((x, s, k) => ({ 'less-1': k !== 'pa' && `${x} 하나 더 주세요!`, less: `${x} 더 주세요!`, none: `${s} 없어요! ${x} 주세요!`, more: `${s} 너무 많아요!` })), 'gochu-less': '안 매워요! 고추장 더 주세요!',
    n1: '하나!', n2: '둘!', n3: '셋!', n4: '넷!', n5: '다섯!', n6: '여섯!', n7: '일곱!', n8: '여덟!',
  },
  solio: {
    1: '떡 세 개, 어묵 세 개 주세요. 세 개요, 세 개.', 2: '고추장은 빼고 주세요.',
    a1: '떡 세 개 주세요. 세 개요, 세 개.', b1: '계란 세 개, 어묵 세 개 주세요. 세 개요, 세 개.', b2: '파는 빼고 주세요.', c1: '라면 세 개, 떡 세 개 주세요. 세 개요, 세 개.', c2: '파는 조금만 주세요.',
    ok: '하나, 둘, 셋. 좋아요. 맛있어요.', bye: '감사합니다.', hot: '매워요. 고추장은 빼고요. 물 주세요.', extra: '이거 뭐예요?', water: '감사합니다.',
    ...fix((x, s, k) => (k === 'pa' ? { less: '파 주세요. 조금만요.', none: '파가 없어요. 파 주세요.', more: '파가 너무 많아요.', gone: '파는 빼고요. 파는 괜찮아요.' } : { 'less-1': `${x} 하나 더 주세요.`, less: `${x} 두 개 더 주세요.`, none: `${s} 없어요. 세 개 주세요.`, more: `${s} 너무 많아요. 세 개요.` })), 'gochu-less': '고추장 주세요. 조금만요.',
    n1: '하나.', n2: '둘.', n3: '셋.', n4: '넷.', n5: '다섯.', n6: '여섯.', n7: '일곱.', n8: '여덟.',
  },
  moru: {
    1: '떡 많이 주세요', 2: '파도 많이 주세요', 3: '고추장은 조금만',
    a1: '라면 두 개 주세요', d1: '어묵 네 개 주세요', e1: '떡 다섯 개, 계란 한 개 주세요', b1: '어묵 많이 주세요', b2: '계란도 많이 주세요', c1: '라면 많이 주세요', c2: '떡은 조금만', c3: '파는 많이 주세요',
    ok: '맛있어요', bye: '감사합니다', hot: '매워요 물 주세요', extra: '이거 뭐예요?', water: '감사합니다',
    ...fix((x, s, k) => ({ 'less-1': k !== 'pa' && `${x} 하나 더 주세요`, less: `${x} 더 주세요`, none: `${x} 주세요`, more: `${s} 너무 많아요` })), 'gochu-less': '고추장 주세요',
  },
  mongle: {
    1: '라면 하나 주세요! 어묵도 하나 주세요!', 2: '아! 어묵 말고 계란! 계란 하나 주세요!', 3: '파는 조금만 주세요!',
    a1: '계란 하나 주세요! 떡도 두 개 주세요!', b1: '떡 두 개 주세요! 파도 많이 주세요!', b2: '아! 두 개 말고 네 개! 떡 네 개 주세요!', b3: '고추장은 조금만 주세요!', c1: '계란 세 개 주세요! 어묵도 두 개 주세요!', c2: '아! 계란 말고 떡! 떡 세 개 주세요!', c3: '파는 빼고 주세요!',
    ok: '와! 맛있어요, 맛있어요!', bye: '안녕! 또 만나요!', hot: '아, 매워요, 매워요! 물 주세요!', extra: '어? 이거 뭐예요?', water: '와, 좋아요!',
    ...fix((x, s, k) => ({ 'less-1': k !== 'pa' && `${x}! ${x} 하나 더 주세요!`, less: `${x}! ${x} 더 주세요!`, none: `어? ${s} 없어요! ${x} 주세요!`, more: `우아, ${s} 너무 많아요!` })), 'gochu-less': '고추장! 고추장 조금만 주세요!',
    'eomuk-gone': '어묵 말고요! 어묵은 괜찮아요!', 'egg-gone': '계란 말고요! 계란은 괜찮아요!', 'pa-gone': '파는 빼고요! 파는 괜찮아요!',
  },
  bito: {
    1: '삐빅! 라면 하나, 떡 두 개 주세요!', 2: '고추장 많이 주세요! 저는 안 매워요!', 3: '어? 제 계란이 없어요! 계란 하나 주세요!',
    a1: '삐빅! 어묵 두 개 주세요!', b1: '삐빅! 어묵 네 개, 떡 하나 주세요!', b3: '어? 제 라면이 없어요! 라면 하나 주세요!', c1: '삐빅! 떡 네 개, 어묵 두 개 주세요!', c2: '고추장은… 조금만 주세요!', c3: '어? 제 파가 없어요! 파 많이 주세요!',
    ok: '삐빅! 맛있어요!', bye: '삐빅! 감사합니다!', tears: '안… 안 매워요… 물… 물 주세요…', hot: '안… 안 매워요… 물… 물 주세요…', extra: '삐빅? 이거 뭐예요?', water: '삐빅! 안 매워요!',
    ...fix((x, s, k) => ({ 'less-1': k !== 'pa' && `${x} 하나 더 주세요!`, less: `${x} 더 주세요! 더요, 더!`, none: `제 ${s} 없어요! ${x} 주세요!`, more: `삐빅! ${s} 너무 많아요!` })), 'gochu-less': '안 매워요! 고추장 더 주세요! 더!',
  },
  noya: {
    1: '음… 아무거나 주세요.', 2: '아… 고추장은 빼고요.',
    a1: '음… 떡 하나, 계란 하나 주세요.', d1: '음… 계란 두 개 주세요.', e1: '음… 라면 하나, 떡 두 개 주세요.', b2: '아… 파는 빼고요.', c1: '음… 아무거나 많이 주세요.', c2: '아… 고추장도 많이요.',
    ok: '음… 맛있어요….', bye: '안녕….', hot: '매워요… 물 주세요….', tears: '매워요… 물 주세요….', extra: '이거 뭐예요…?', water: '음… 좋아요….', 'any-less': '음… 떡 주세요.',
    ...fix((x, s, k) => (['tteok', 'egg', 'ramyeon'].includes(k) ? { less: `음… ${x} 주세요.`, more: `${s}… 너무 많아요….` } : k === 'pa' ? { gone: '파는… 빼고요….' } : {})), 'gochu-less': '음… 안 매워요….',
  },
};
Object.assign(LINES, CALL_LINES);
/** 먹고 나서 우기는 말. 주문하는 말과 같은 꼴로 쓴다 */
export const later = (o) => ({ line: o.after.line, ask: o.after.want.map((_, i) => i) });
/** 그 조건을 알려 준 손님의 말 */
export const toldBy = (who, beats, i) => beats.filter((b) => b.ask?.includes(i)).map((b) => LINES[who][b.line]).join(' ');

const n = (item, k) => ({ item, n: k }), amt = (item, a) => ({ item, amt: a }), say = (...beats) => ({ beats }), GO = [{ line: 5, when: 'idle', fire: true }, { line: 6, when: 'boil' }];

/** 말의 사다리. EASY: 이름과 개수. NIGHTS: 「빼고, 많이, 조금, 더, 말고」. 같은 손님이 밤마다 다른 것을 시킨다 */
export const FIRST = [
  { id: 'yuzu-a', who: 'yuzu', level: 1, dish: '떡라면', count: true, say: say({ line: 'a1', ask: [0] }, { line: 'a2', ask: [1], when: 'idle' }, ...GO), want: [n('tteok', 1), n('ramyeon', 1)] },
  { id: 'solio-a', who: 'solio', level: 1, dish: '떡국', count: true, say: say({ line: 'a1', ask: [0] }), want: [n('tteok', 3)] },
  { id: 'moru-a', who: 'moru', level: 1, dish: '라면 둘', read: true, say: say({ line: 'a1', ask: [0] }), want: [n('ramyeon', 2)] },
  { id: 'mongle-a', who: 'mongle', level: 1, dish: '계란 떡국', say: say({ line: 'a1', ask: [0, 1] }), want: [n('egg', 1), n('tteok', 2)] },
  { id: 'bito-a', who: 'bito', level: 1, dish: '어묵탕', say: say({ line: 'a1', ask: [0] }), want: [n('eomuk', 2)], after: { line: 3, want: [n('egg', 1)] } },
  { id: 'noya-a', who: 'noya', level: 1, dish: '떡 하나 계란 하나', say: say({ line: 'a1', ask: [0, 1] }), want: [n('tteok', 1), n('egg', 1)] },
];
export const EASY = [
  FIRST,
  [
    { id: 'yuzu-d', who: 'yuzu', level: 1, dish: '계란 떡국', count: true, say: say({ line: 'b1', ask: [0] }, { line: 'b2', ask: [1], when: 'idle' }, ...GO), want: [n('egg', 2), n('tteok', 2)] },
    { id: 'solio-d', who: 'solio', level: 1, dish: '떡 어묵탕', count: true, say: say({ line: 1, ask: [0, 1] }), want: [n('tteok', 3), n('eomuk', 3)] },
    { id: 'moru-d', who: 'moru', level: 1, dish: '어묵 넷', read: true, say: say({ line: 'd1', ask: [0] }), want: [n('eomuk', 4)] },
    { id: 'mongle-d', who: 'mongle', level: 1, dish: '계란 어묵탕', say: say({ line: 'c1', ask: [0, 1] }), want: [n('egg', 3), n('eomuk', 2)] },
    { id: 'bito-d', who: 'bito', level: 1, dish: '떡라면', say: say({ line: 1, ask: [0, 1] }), want: [n('ramyeon', 1), n('tteok', 2)], after: { line: 3, want: [n('egg', 1)] } },
    { id: 'noya-d', who: 'noya', level: 1, dish: '계란 둘', say: say({ line: 'd1', ask: [0] }), want: [n('egg', 2)] },
  ],
  [
    { id: 'yuzu-e', who: 'yuzu', level: 1, dish: '어묵 라면', count: true, say: say({ line: 'c1', ask: [0] }, { line: 'c2', ask: [1, 2], when: 'idle' }, ...GO), want: [n('ramyeon', 1), n('eomuk', 3), n('egg', 1)] },
    { id: 'solio-e', who: 'solio', level: 1, dish: '계란 어묵탕', count: true, say: say({ line: 'b1', ask: [0, 1] }), want: [n('egg', 3), n('eomuk', 3)] },
    { id: 'moru-e', who: 'moru', level: 1, dish: '떡 다섯 계란 하나', read: true, say: say({ line: 'e1', ask: [0, 1] }), want: [n('tteok', 5), n('egg', 1)] },
    { id: 'bito-e', who: 'bito', level: 1, dish: '떡 하나 어묵탕', say: say({ line: 'b1', ask: [0, 1] }), want: [n('eomuk', 4), n('tteok', 1)], after: { line: 'b3', want: [n('ramyeon', 1)] } },
    { id: 'mongle-e', who: 'mongle', level: 1, dish: '어묵 하나 라면', say: say({ line: 1, ask: [0, 1] }), want: [n('ramyeon', 1), n('eomuk', 1)] },
    { id: 'noya-e', who: 'noya', level: 1, dish: '떡 둘 라면', say: say({ line: 'e1', ask: [0, 1] }), want: [n('ramyeon', 1), n('tteok', 2)] },
  ],
];
export const NIGHTS = [
  [
    { id: 'yuzu-1', who: 'yuzu', level: 1, dish: '떡볶이', count: true, say: say({ line: 1, ask: [0] }, { line: 2, ask: [1], when: 'idle' }, { line: 3, ask: [2], when: 'idle' }, { line: 4, ask: [3], when: 'idle' }, ...GO), want: [n('tteok', 4), n('eomuk', 2), amt('pa', 'many'), amt('gochu', 'few')] },
    { id: 'solio-1', who: 'solio', level: 2, dish: '맑은 어묵탕', count: true, say: say({ line: 1, ask: [0, 1] }, { line: 2, ask: [2] }), want: [n('tteok', 3), n('eomuk', 3), amt('gochu', 'none')] },
    { id: 'moru-1', who: 'moru', level: 2, dish: '곱빼기 떡볶이', read: true, say: say({ line: 1, ask: [0] }, { line: 2, ask: [1], when: 'idle' }, { line: 3, ask: [2], when: 'idle' }), want: [amt('tteok', 'many'), amt('pa', 'many'), amt('gochu', 'few')] },
    { id: 'mongle-1', who: 'mongle', level: 2, dish: '계란 라면', say: say({ line: 1, ask: [0, 1] }, { line: 2, ask: [2, 3], drop: [1], when: 'first' }, { line: 3, ask: [4] }), want: [n('ramyeon', 1), n('eomuk', 1), amt('eomuk', 'none'), n('egg', 1), amt('pa', 'few')] },
    { id: 'bito-1', who: 'bito', level: 3, dish: '매운 라볶이', say: say({ line: 1, ask: [0, 1] }, { line: 2, ask: [2] }), want: [n('ramyeon', 1), n('tteok', 2), amt('gochu', 'many')], after: { line: 3, want: [n('egg', 1)] } },
    { id: 'noya-1', who: 'noya', level: 3, dish: '아무거나', free: true, say: say({ line: 1, ask: [-1] }, { line: 2, ask: [0] }), want: [amt('gochu', 'none')] },
  ],
  [
    { id: 'yuzu-2', who: 'yuzu', level: 2, dish: '계란 떡볶이', count: true, say: say({ line: 'b1', ask: [0] }, { line: 'b2', ask: [1], when: 'idle' }, { line: 'b3', ask: [2], when: 'idle' }, ...GO), want: [n('egg', 2), n('tteok', 2), amt('gochu', 'many')] },
    { id: 'mongle-2', who: 'mongle', level: 2, dish: '파 떡볶이', say: say({ line: 'b1', ask: [0, 1] }, { line: 'b2', ask: [2], drop: [0], when: 'first' }, { line: 'b3', ask: [3] }), want: [n('tteok', 2), amt('pa', 'many'), n('tteok', 4), amt('gochu', 'few')] },
    { id: 'moru-2', who: 'moru', level: 2, dish: '어묵 산', read: true, say: say({ line: 'b1', ask: [0] }, { line: 'b2', ask: [1], when: 'idle' }, { line: 3, ask: [2], when: 'idle' }), want: [amt('eomuk', 'many'), amt('egg', 'many'), amt('gochu', 'few')] },
    { id: 'solio-2', who: 'solio', level: 2, dish: '계란 어묵탕', count: true, say: say({ line: 'b1', ask: [0, 1] }, { line: 2, ask: [2] }, { line: 'b2', ask: [3] }), want: [n('egg', 3), n('eomuk', 3), amt('gochu', 'none'), amt('pa', 'none')] },
    { id: 'noya-2', who: 'noya', level: 3, dish: '아무거나', free: true, say: say({ line: 1, ask: [-1] }, { line: 'b2', ask: [0] }), want: [amt('pa', 'none')] },
    { id: 'bito-2', who: 'bito', level: 3, dish: '매운 어묵', say: say({ line: 'b1', ask: [0, 1] }, { line: 2, ask: [2] }), want: [n('eomuk', 4), n('tteok', 1), amt('gochu', 'many')], after: { line: 'b3', want: [n('ramyeon', 1)] } },
  ],
  [
    { id: 'yuzu-3', who: 'yuzu', level: 2, dish: '라볶이', count: true, say: say({ line: 'c1', ask: [0] }, { line: 'c2', ask: [1, 2], when: 'idle' }, { line: 'c3', ask: [3, 4], when: 'idle' }, ...GO), want: [n('ramyeon', 1), n('eomuk', 3), n('egg', 1), amt('pa', 'few'), amt('gochu', 'few')] },
    { id: 'bito-3', who: 'bito', level: 3, dish: '파 떡볶이', say: say({ line: 'c1', ask: [0, 1] }, { line: 'c2', ask: [2] }), want: [n('tteok', 4), n('eomuk', 2), amt('gochu', 'few')], after: { line: 'c3', want: [amt('pa', 'many')] } },
    { id: 'solio-3', who: 'solio', level: 2, dish: '떡라면', count: true, say: say({ line: 'c1', ask: [0, 1] }, { line: 'c2', ask: [2] }, { line: 2, ask: [3] }), want: [n('ramyeon', 3), n('tteok', 3), amt('pa', 'few'), amt('gochu', 'none')] },
    { id: 'moru-3', who: 'moru', level: 2, dish: '라면 산', read: true, say: say({ line: 'c1', ask: [0] }, { line: 'c2', ask: [1], when: 'idle' }, { line: 'c3', ask: [2], when: 'idle' }), want: [amt('ramyeon', 'many'), amt('tteok', 'few'), amt('pa', 'many')] },
    { id: 'mongle-3', who: 'mongle', level: 2, dish: '떡 어묵탕', say: say({ line: 'c1', ask: [0, 1] }, { line: 'c2', ask: [2, 3], drop: [0], when: 'first' }, { line: 'c3', ask: [4] }), want: [n('egg', 3), n('eomuk', 2), amt('egg', 'none'), n('tteok', 3), amt('pa', 'none')] },
    { id: 'noya-3', who: 'noya', level: 3, dish: '아무거나', free: 6, say: say({ line: 'c1', ask: [-1] }, { line: 'c2', ask: [0] }), want: [amt('gochu', 'many')] },
  ],
];
/** 첫 밤 */
export const ORDERS = NIGHTS[0];
export const ALL = [...EASY.flat(), ...NIGHTS.flat(), ...CALLS];
export const byId = (id) => ALL.find((o) => o.id === id);

/** 오늘 밤의 손님들. SYNK LEVEL 묶음이면 전화로 받는 포장 주문이고, 낮은 묶음에는 이름과 개수만 나온다. 지난번에 남긴 것(best)이 있으면 아직 안 해 본 밤으로 이어 간다 */
export function nightFor(deck, best) {
  const at = Math.max(0, Math.floor(Number(best?.night)) || 0), sets = deck?.app === 'level' ? [CALLS] : /^hangul-w[1-4]$/.test(deck?.id ?? '') ? EASY : NIGHTS, find = finder(deck), weak = new Set(deck?.weak ?? []), done = Array.isArray(best?.menu) && new Set(best.menu);
  const load = (o) => { const ids = new Set(), add = (want, beats) => want.forEach((w, i) => { const x = wordsOf(w, toldBy(o.who, beats, i)); for (const ko of [...x.item, ...x.amount]) { const id = find(ko)?.id; if (weak.has(id)) ids.add(id); } }); add(o.want, o.say.beats); if (o.after) add(o.after.want, [later(o)]);
    // 「사람 수대로」 「두 배로」 「따로」처럼 양을 재거나 담는 법을 이르는 말도 그 말을 정말로 하는 손님을 찾는다
    const text = ' ' + [...o.say.beats, ...(o.after ? [later(o)] : [])].map((b) => LINES[o.who][b.line]).join(' '); for (const w of deck?.items ?? []) if (weak.has(w.id) && w.ko && text.includes(' ' + w.ko)) ids.add(w.id); return ids.size; };
  // 세 밤을 다 해 본 뒤에는 차례로 다시 돌고, 약한 말이 있으면 그 말이 가장 많은 밤을 고른다
  const fresh = done ? sets.findIndex((s) => !s.every((o) => done.has(o.id))) : at < sets.length ? at : -1; let orders = sets[fresh < 0 ? at % sets.length : fresh]; if (weak.size && fresh < 0) { const n = sets.map((s) => s.reduce((a, o) => a + load(o), 0)), top = Math.max(...n); if (n[at % sets.length] < top) orders = sets[n.indexOf(top)]; }
  // 첫 손님은 그대로 두어 손이 먼저 풀리게 하고, 그다음부터 약한 말이 많은 손님이 앞선다
  if (weak.size) orders = [orders[0], ...orders.slice(1).map((o, i) => ({ o, i, k: load(o) })).sort((a, b) => b.k - a.k || a.i - b.i).map((x) => x.o)]; return { at, orders };
}

/** 이 말이 실제로 나올 수 있는가: 주문과 어긋난 갈래에서 쓰는 말만 모은다(녹음과 시험이 쓴다) */
export function linesOf(who, orders = ALL) {
  const L = LINES[who], out = new Set(['ok', 'thanks', 'bye', 'hot', 'water', 'extra']); for (const k in L) if (/^n\d$/.test(k)) out.add(k);
  for (const o of orders) if (o.who === who) { for (const b of o.say.beats) out.add(String(b.line)); if (o.after) out.add(String(o.after.line)); if (o.free) out.add('any-less');
    for (const w of [...o.want, ...(o.after?.want ?? [])]) { const k = (...h) => h.forEach((x) => out.add(`${w.item}-${x}`)); if (w.item === 'soup') k(w.amt === 'apart' ? 'mixed' : 'apart'); else if (w.item === 'gochu') { if (w.amt !== 'none') k('less'); if (w.amt === 'many') out.add('tears'); } else if (w.n != null) k('less-1', 'less', 'none', 'more'); else if (w.amt === 'none') k('gone'); else if (w.amt === 'few') k('none', 'more'); else k('less', 'none'); } }
  return [...out].filter((k) => L[k]);
}
