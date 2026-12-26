// 찾아오는 친구들의 부탁과 말, 두 주 뒤와 4급의 문장. 녹음 계획과 자막과 로봇 시험이 함께 읽는다.
// 말 한 줄: [목소리, 한국어, 몽골어, 영어, (녹음 대신 내는 효과음)]
import { WORDS } from './words.mjs';
import { josa } from './lines.mjs';

export const SAID = {
  'm-cold': ['mongle', '으으… 추워.', 'Өө… даарч байна.', 'Brr… so cold.'], 'm-wow': ['mongle', '우와!', 'Хөөх!', 'Wow!'], 'm-warm': ['mongle', '아, 따뜻해!', 'Аа, дулаахан!', 'Ah, so warm!'], 'm-bag': ['mongle', '앗, 내 가방!', 'Ээ, миний цүнх!', 'Oh no, my bag!'],
  'm-phew': ['mongle', '휴…', 'Өөх…', 'Phew…'], 'm-huh': ['mongle', '어?', 'Аа?', 'Huh?'], 'm-door': ['mongle', '문이다!', 'Хаалга байна!', 'A door!'], 'm-gasp': ['mongle', '헉!', 'Хөөе!', 'Gasp!'], 'm-bear': ['mongle', '고, 곰이다!', 'Ба, баавгай!', 'A b-bear!'], 'm-haha': ['mongle', '헤헤!', 'Хэ хэ!', 'Hehe!'], 'm-ball': ['mongle', '공이다!', 'Бөмбөг байна!', 'A ball!'], 'm-again': ['mongle', '또!', 'Дахиад!', 'Again!'],
  'm-new': ['mongle', '새 말이다!', 'Шинэ үг!', 'A new word!'], 'm-what': ['mongle', '뭐 만들까?', 'Юу хийх вэ?', 'What shall we make?'], 'm-oops': ['mongle', '앗!', 'Ээ!', 'Oops!'], 'm-tasty': ['mongle', '맛있겠다!', 'Амттай юм шиг байна!', 'Looks tasty!'],
  'm-sleepy': ['mongle', '졸려요. 자고 싶어요.', 'Нойр хүрч байна. Унтмаар байна.', 'I’m sleepy. I want to sleep.'], 'm-nosleep': ['mongle', '잠이 안 와요.', 'Нойр хүрэхгүй байна.', 'I can’t fall asleep.'], 'm-night': ['mongle', '잘 자요…', 'Сайхан амраарай…', 'Good night…'], 'm-morning': ['mongle', '잘 잤다!', 'Сайхан унтлаа!', 'I slept so well!'],
  'n-ask': ['noya', '너무 추워요.', 'Маш их даарч байна.', 'I’m so cold.'], 'n-no': ['noya', '안 따뜻해요.', 'Дулаан биш байна.', 'That’s not warm.'], 'n-yes': ['noya', '따뜻해요. 고마워요.', 'Дулаахан байна. Баярлалаа.', 'That’s warm. Thank you.'],
  'b-ask': ['bito', '배고파요!', 'Өлсөж байна!', 'I’m hungry!'], 'b-more': ['bito', '아주 조금만 배고파요.', 'Ердөө жаахан л өлсөж байна.', 'Only a tiny bit hungry.'], 'b-no': ['bito', '이거 말고요!', 'Үүнийг биш!', 'Not this!'], 'b-yes': ['bito', '맛있어요! 하나 더요!', 'Амттай байна! Дахиад нэгийг!', 'Yum! One more!'], 'b-full': ['bito', '배불러요!', 'Цадлаа!', 'I’m full!', 'bear'],
  'y-ask': ['yuzu', '심심해요. 재미있는 거 주세요.', 'Уйтгартай байна. Сонирхолтой юм өгөөч.', 'I’m bored. Give me something fun.'], 'y-no': ['yuzu', '재미없어요. 다른 거요.', 'Сонирхолгүй байна. Өөрийг.', 'Not fun. Something else.'], 'y-yes': ['yuzu', '재미있어요! 또 해 주세요!', 'Сонирхолтой байна! Дахиад хийгээч!', 'That’s fun! Do it again!'],
  's-ask': ['solio', '너무 어두워요. 안 보여요.', 'Хэтэрхий харанхуй байна. Юу ч харагдахгүй байна.', 'It’s too dark. I can’t see.'], 's-no': ['solio', '아직 어두워요.', 'Харанхуй хэвээр байна.', 'It’s still dark.'], 's-yes': ['solio', '밝아요. 이제 보여요.', 'Гэрэлтэй боллоо. Одоо харагдаж байна.', 'It’s bright. Now I can see.'],
  'b-did': ['bito', '일부러 그랬어요!', 'Зориуд тэгсэн юм!', 'I did it on purpose!'], 'b-almost': ['bito', '휴! 안 넘어졌어요!', 'Өөх! Унаагүй!', 'Phew! I didn’t fall!'], 'b-sham': ['bito', '속았죠?', 'Хууртсан биз?', 'Got you!'],
};

/** 부탁 다섯: 누가, 무엇이 필요한가, 무엇을 만들어 주면 되는가. 답은 말의 뜻에서만 나온다 */
export const ASKS = [
  { who: 'noya', mood: 'cold', ask: 'n-ask', no: 'n-no', yes: 'n-yes', want: ['불', '옷', '솜', '국', '봄', '방', '곰', '굴'], hint: '불' },
  { who: 'bito', mood: 'hungry', ask: 'b-ask', more: 'b-more', no: 'b-no', yes: 'b-full', want: ['밥', '국', '감', '밤', '무', '알'], hint: '밥' },
  { who: 'yuzu', mood: 'bored', ask: 'y-ask', no: 'y-no', yes: 'y-yes', want: ['공', '북', '말', '눈', '붓', '곰', '소'], hint: '북' },
  { who: 'solio', mood: 'dim', ask: 's-ask', no: 's-no', yes: 's-yes', want: ['달', '불'], hint: '달' },
  { who: 'mongle', mood: 'sleepy', ask: 'm-sleepy', no: 'm-nosleep', yes: 'm-night', want: ['방', '솜', '밤', '달', '굴'], hint: '방' },
];

/** 두 주 뒤의 힘: 이름씨 여섯, 하는 말 둘. 조사를 맞바꾸면 하는 쪽이 뒤집힌다 */
export const NOUNS = { 곰: 'w_gom', 물고기: 'w_fish', 무: 'w_mu', 달: 'w_dal', 소: 'w_so', 감: 'w_gam' }, VERBS = { 먹어요: 'v_eat', 업어요: 'v_carry' };
export const EXTRA = { 물고기: { set: 'fish', mn: 'загас', en: 'fish', jaw: [-0.02, 0.33, 1.0, true], seat: [0.32, 0.60], left: true, size: 1 } };
/** flip이면 앞의 이름씨가 당하는 쪽이다 */
export const sentence = (x, y, verb, flip) => `${josa(x, flip ? '을' : '이')} ${josa(y, flip ? '이' : '을')} ${verb}`;
export const VERB_GLOSS = { 먹어요: ['идэж байна', 'eats'], 업어요: ['үүрч байна', 'carries on its back'] };
export const nounGloss = (n) => { const w = EXTRA[n] ?? WORDS[n]; return [w.mn, w.en]; };
const OBJ = { 곰: 'баавгайг', 물고기: 'загасыг', 무: 'цагаан манжинг', 달: 'сарыг', 소: 'үхрийг', 감: 'илжгэн чихийг' }, cap = (t) => t[0].toUpperCase() + t.slice(1);
/** 문장 한 줄의 뜻 [몽골어, 영어] */
export const means = (x, y, verb, flip) => { const [s, o] = flip ? [y, x] : [x, y], [smn, sen] = nounGloss(s), oen = nounGloss(o)[1]; return verb === '먹어요' ? [`${cap(smn)} ${OBJ[o]} идэж байна.`, `The ${sen} eats the ${oen}.`] : [`${cap(smn)} ${OBJ[o]} үүрч байна.`, `The ${sen} carries the ${oen} on its back.`]; };
export const swaps = () => { const out = [], N = Object.keys(NOUNS); for (const x of N) for (const y of N) if (x !== y) for (const v of Object.keys(VERBS)) for (const f of [false, true]) out.push(sentence(x, y, v, f)); return out; };

/** 4급의 힘: 꼬리만 바꾸면 일이 달라진다 */
export const TAILS = {
  졌어요: { tile: 'e_did', text: '비토가 넘어졌어요.', mn: 'Бито уначихлаа.', en: 'Bito fell down.', then: 'b-did' },
  '질 뻔했어요': { tile: 'e_almost', text: '비토가 넘어질 뻔했어요.', mn: 'Бито унах шахлаа.', en: 'Bito almost fell.', then: 'b-almost' },
  '진 척했어요': { tile: 'e_sham', text: '비토가 넘어진 척했어요.', mn: 'Бито унасан дүр үзүүллээ.', en: 'Bito pretended to fall.', then: 'b-sham' },
};
