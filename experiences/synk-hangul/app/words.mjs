// 이 골목이 아는 말. 말마다 눈앞에 나타날 것, 그 물건에서 남이 닿는 자리, 배우는 사람의 말로 적은 뜻(국립국어원 한국어기초사전의 대역).
// seat 남이 올라앉는 자리, head 모자가 앉는 자리[가로, 세로, 크기], jaw 입[가로, 세로, 크기, 옆을 보는 턱인가(자리는 턱의 경첩)], body 저고리[가로, 세로, 크기], inn 안에 들어가 서는 자리[가로, 세로, 크기]
// kin: beast 짐승, food 먹을 것, prop 물건, hand 손발, place 들어가고 올라가는 곳, sky 하늘과 철
import { isVowel, split } from './hangul.mjs';

const W = (set, kin, mn, en, o = {}) => ({ set, kin, mn, en, seat: [0.22, 0.4], size: 1, ...o });
export const WORDS = {
  불: W('fire', 'heat', 'гал', 'fire', { seat: [0.22, 0.42] }),
  물: W('water', 'water', 'ус', 'water', { seat: [0.22, 0.05] }),
  문: W('door', 'door', 'хаалга', 'door', { seat: [0.2, 1.06], size: 0.94 }),
  곰: W('bear', 'beast', 'баавгай', 'bear', { seat: [0.224, 0.90], head: [0.224, 0.875, 0.62], jaw: [0.224, 0.535, 1.0], body: [0.224, 0.36, 0.78], size: 0.94 }),
  공: W('ball', 'prop', 'бөмбөг', 'ball', { seat: [0.22, 0.52], round: true, mid: [0.22, 0.27] }),
  국: W('guk', 'food', 'шөл', 'soup', { seat: [0.215, 0.27] }),
  밥: W('bap', 'food', 'будаа', 'rice', { seat: [0.22, 0.43] }),
  감: W('gam', 'food', 'илжгэн чих', 'persimmon', { seat: [0.22, 0.40], round: true, mid: [0.22, 0.2] }),
  밤: W('bam', 'food', 'туулайн бөөр', 'chestnut', { seat: [0.224, 0.36], round: true, mid: [0.26, 0.18] }),
  무: W('mu', 'food', 'цагаан манжин', 'radish', { seat: [0.22, 0.98], size: 0.86, mid: [0.22, 0.42] }),
  눈: W('nun', 'sky', 'цас', 'snow', { seat: [0.16, 0.46], head: [0.16, 0.44, 0.66], white: true }),
  달: W('dal', 'sky', 'сар', 'moon', { seat: [0.13, 0.36], hang: true, size: 0.92 }),
  봄: W('bom', 'sky', 'хавар', 'spring', { seat: [0.22, 0.24], as: '꽃' }),
  산: W('san', 'place', 'уул', 'mountain', { seat: [0.19, 0.89], size: 0.84 }),
  돌: W('dol', 'prop', 'чулуу', 'stone', { seat: [0.22, 0.38], round: true, mid: [0.24, 0.2], heavy: true }),
  북: W('buk', 'prop', 'бөмбөр', 'drum', { seat: [0.22, 0.70], mid: [0.22, 0.38] }),
  손: W('son', 'hand', 'гар', 'hand', { seat: [0.2, 0.79], mid: [0.19, 0.42] }),
  발: W('bal', 'hand', 'хөл', 'foot', { seat: [0.36, 0.76], size: 0.98, mid: [0.2, 0.3], left: true }),
  붓: W('but', 'prop', 'бийр', 'brush', { seat: [0.22, 1.15], size: 0.78, mid: [0.22, 0.6] }),
  갓: W('gat', 'prop', 'гад малгай', 'gat, a Korean hat', { seat: [0.22, 0.31], mid: [0.22, 0.12] }),
  옷: W('ot', 'prop', 'хувцас', 'clothes', { seat: [0.22, 0.92], size: 0.86, mid: [0.22, 0.6] }),
  솜: W('som', 'prop', 'хөвөн', 'cotton', { seat: [0.22, 0.56], white: true, mid: [0.22, 0.32] }),
  말: W('mal', 'beast', 'морь', 'horse', { seat: [0.32, 0.575], head: [-0.03, 0.83, 0.48], jaw: [-0.12, 0.585, 1.05, true], body: [0.27, 0.36, 0.70], left: true, size: 0.94 }),
  소: W('so', 'beast', 'үхэр', 'cow', { seat: [0.42, 0.555], head: [0.03, 0.585, 0.50], jaw: [0.03, 0.325, 0.78], body: [0.36, 0.36, 0.70], left: true }),
  알: W('al', 'food', 'өндөг', 'egg', { seat: [0.22, 0.53], round: true, mid: [0.22, 0.3] }),
  방: W('bang', 'place', 'өрөө', 'room', { seat: [0.22, 0.74], inn: [0.22, 0.085, 0.44], size: 1.0 }),
  상: W('sang', 'place', 'ширээ', 'table', { seat: [0.22, 0.345] }),
  돈: W('don', 'prop', 'мөнгө', 'money', { seat: [0.24, 0.53], round: true, mid: [0.24, 0.28] }),
  굴: W('gul', 'place', 'агуй', 'cave', { seat: [0.22, 0.66], inn: [0.22, 0.02, 0.40], size: 1.14 }),
  논: W('non', 'place', 'тутарганы талбай', 'rice paddy', { seat: [0.22, 0.13], inn: [0.22, 0.12, 0.8] }),
};
export const LIST = Object.keys(WORDS);
export const known = (w) => Boolean(w && Object.hasOwn(WORDS, w));

/** 그 말을 이루는 그림: 덩이에서 물건으로 가는 한 벌 [벌, 처음 장, 끝 장]. 첫 1분에 지은 다섯은 이미 있는 변신을 쓴다 */
const BORN = { 불: ['fire_in', 0, 6], 물: ['fire_water', 7, 11], 문: ['water_door', 7, 13], 곰: ['bear_ball', 5, 0], 공: ['bear_ball', 6, 10] };
export const born = (w) => BORN[w] ?? [`${WORDS[w]?.set ?? SCENES[w][0]}_in`, 0, 6];
/** 까닭이 몸으로 보이는 네 변신 [벌, 처음, 끝, 되감기] */
export const TURNS = { 불물: ['fire_water', 0, 11], 물문: ['water_door', 0, 13], 문곰: ['door_bear', 0, 16], 곰공: ['bear_ball', 0, 10], 공곰: ['bear_ball', 10, 0] };

/** 가방 속에 놓이는 차례: 첫 1분에 만나는 다섯, 귀띔이 권하는 말, 스스로 찾아낼 말 */
export const SHELF = [...'불물문곰공발밥국달소봄손북눈산말옷방감돌굴밤무붓갓솜알상돈논'];
/** 낱자 열하나 */
export const JAMO = [...'ㅂㅁㄴㄹㄱㅇㅅㄷㅏㅜㅗ'];
/** 받침으로만 쓰이는 낱자(ㄹ). 맨 먼저 눌러도 아래에 앉아야 갈 길이 열린다 */
export const TAILS_ONLY = new Set(JAMO.filter((ch) => !isVowel(ch) && !LIST.some((w) => split(w)[0] === ch)));
/** 나중에 들어오는 글자: 첫 1분의 다섯 말고 새 말을 몇 개 만들면 걸리는가 */
export const LATER = [['ㅅ', 4], ['ㄷ', 8]];
/** 짝도 부탁도 없지만 진짜 있는 말. 제 그림(SCENES)이 있으면 그 모습으로 서서 한 번 놀고, 없으면 덩이가 몸으로 보인다. 뜻은 국립국어원 한국어기초사전의 대역 */
export const REAL = {
  강: ['мөрөн', 'river'], 곳: ['газар', 'place'], 궁: ['хааны ордон', 'palace'], 곡: ['хөгжмийн зохиол', 'piece of music'], 각: ['өнцөг', 'corner'], 날: ['өдөр', 'day'], 낫: ['хадуур', 'sickle'], 나: ['би', 'I'], 녹: ['зэв', 'rust'],
  담: ['хашаа', 'wall'], 답: ['хариу', 'answer'], 몸: ['бие', 'body'], 만: ['арван мянга', 'ten thousand'], 박: ['хулуу', 'gourd'], 반: ['хагас', 'half'], 복: ['буян, заяа', 'luck'], 속: ['дотор', 'inside'], 솔: ['нарс мод', 'pine tree'], 숨: ['амьсгал', 'breath'], 사: ['дөрөв', 'four'], 수: ['тоо', 'number'], 안: ['дотор', 'inside'],
  둘: ['хоёр', 'two'], 삼: ['гурав', 'three'], 오: ['тав', 'five'], 구: ['ес', 'nine'], 목: ['хүзүү', 'neck'], 볼: ['хацар', 'cheek'], 골: ['гоол', 'goal'], 맛: ['амт', 'taste'], 가: ['яв', 'go'], 묵: ['мүг, царцаамаг', 'muk, jelly'],
};
/** 제 그림이 있는 말: [벌, 크기, 가운데] */
export const SCENES = { 박: ['bak', 0.92, [0.22, 0.34]], 강: ['gang', 0.92, [0.22, 0.25]], 궁: ['gung', 0.92, [0.22, 0.40]], 복: ['bok', 0.96, [0.22, 0.30]], 골: ['gol', 0.92, [0.22, 0.30]], 담: ['dam', 0.92, [0.22, 0.29]], 솔: ['sol', 0.88, [0.22, 0.45]], 묵: ['muk', 0.98, [0.22, 0.24]], 낫: ['nat', 0.92, [0.22, 0.34]] };
/** 줄마다 걸리는 글자: 휴대폰은 아래 두 줄, 넓은 화면은 왼쪽 두 줄에 닿소리, 오른쪽 한 줄에 홀소리 */
export const HANG = { tall: ['ㅂㅁㄴㄹㄱㅇ', 'ㅅㄷㅜㅗㅏ'], side: ['ㅂㅁㄴㄹ', 'ㅏㅜㅗ', 'ㄱㅇㅅㄷ'] };
