// 둘이 만나면: 서른 낱말의 모든 짝(435)과 같은 것 둘(30)에 문장 하나와 움직임 하나씩.
// 녹음 계획, 자막, 움직임, 시험이 이 표 하나를 함께 읽는다. 틀의 $a $b는 낱말이고 뒤에 붙은 조사는 받침에 맞춰 바뀐다.
import { WORDS, LIST } from './words.mjs';
import { closed, split } from './hangul.mjs';

/** 받침에 맞춘 조사 */
const JOSA = { 이: ['이', '가'], 을: ['을', '를'], 은: ['은', '는'], 과: ['과', '와'], 로: ['으로', '로'] };
export function josa(word, j) {
  if (!JOSA[j]) return word + j; const end = split(word.at(-1))?.[2]; return word + JOSA[j][j === '로' && end === 'ㄹ' ? 1 : closed(word) ? 0 : 1];
}

/** 짝의 이름: 늘 같은 차례로 */
export const pair = (a, b) => (LIST.indexOf(a) <= LIST.indexOf(b) ? a + b : b + a);
const TABLE = new Map();
/** 앞의 낱말들과 뒤의 낱말들이 만나면. made는 둘이 붙어 생긴 새말 */
const put = (as, bs, line, act, made = null) => { for (const a of as.split(' ')) for (const b of bs.split(' ')) { const k = pair(a, b); if (TABLE.has(k)) throw new Error(`겹친 짝: ${k}`); TABLE.set(k, { a, b, line, act, made }); } };

// ── 불 ──
put('물', '불', '$a이 $b을 꺼요', 'douse');
put('불', '문 공 밥 북 붓 갓 옷 솜 상 돈', '$b이 타요', 'burn');
put('불', '국', '$b이 끓어요', 'boil');
put('불', '감 밤 무', '$b을 구워요', 'roast');
put('불', '눈', '$b이 녹아요', 'melt');
put('불', '달 굴', '$b이 밝아요', 'glow');
put('불', '방', '$b이 따뜻해요', 'glow');
put('불', '봄', '따뜻한 봄이에요', 'glow');
put('불', '돌 손 발', '$b이 뜨거워요', 'hot');
put('불', '말 소', '$b이 놀라요', 'startle');
put('불', '알', '$b에서< 병아리가 나와요', 'hatch');
put('불', '논', '$b이 말라요', 'dryup');
put('불', '산', '산불이 났어요', 'wildfire', '산불');
put('불', '곰', '불곰이 됐어요', 'firebear', '불곰');
// ── 물 ──
put('물', '문 북 갓 돈', '$b이 젖어요', 'soak');
put('물', '옷', '$b을 빨아요', 'wash');
put('물', '밤 무 손 발 붓', '$b을 씻어요', 'wash');
put('물', '상', '$b을 닦아요', 'wash');
put('물', '공 달', '$b이 $a에 떠요', 'floaty');
put('물', '밥', '$b을 $a에 말아요', 'dunk');
put('물', '봄', '꽃에 $a을 줘요', 'sprinkle');
put('물', '논', '$b에 $a을 줘요', 'sprinkle');
put('물', '산 굴', '$b에서< $a이 나와요', 'flow');
put('물', '돌 알', '$b이 $a에 빠져요', 'sink');
put('물', '솜', '$b이 무거워요', 'heavy');
put('물', '방', '$b에 $a이 들어와요', 'flood');
put('물', '감', '물감이 됐어요', 'dye', '물감');
put('물', '소', '물소가 됐어요', 'waterox', '물소');
put('물', '국', '국물이 많아요', 'soupy', '국물');
put('물', '눈', '눈물이 나요', 'cry', '눈물');
put('곰 말', '물', '$a이 $b을 마셔요', 'drink');
// ── 문 ──
put('곰 말 소', '문', '$a이 $b을 열어요', 'opendoor');
put('손', '문', '$a로 $b을 열어요', 'opendoor');
put('발', '문', '$a로 $b을 차요', 'kick');
put('공', '문', '$a이 $b에 맞아요', 'bump');
put('달', '문', '$b 위에 $a이 떠요#rise', 'moonrise');
put('봄', '문', '$b 앞에 꽃이 피어요', 'bloom');
put('눈', '문', '$b 앞에 $a이 와요', 'snowon');
put('붓', '문', '$a로 $b을 칠해요', 'paint');
put('산', '문', '$b 뒤에 $a이 있어요', 'behind');
put('방 굴', '문', '$b을 열면 $a이 있어요', 'doorto');
put('돌', '문', '$a이 $b을 막아요', 'block');
put('북', '문', '$b 앞에서 $a을 쳐요', 'beatself');
put('갓 옷', '문', '$b에 $a을 걸어요', 'hang');
put('국 밥 감 밤 무 알 돈 솜 상 논', '문', '$b 앞에 $a이 있어요', 'front');
// ── 곰, 말, 소 ──
put('곰 말 소', '국 밥 감 밤 무 알', '$a이 $b을 먹어요', 'eat');
put('곰', '돈', '$a이 $b을 먹어요', 'eat');
put('말 소', '봄', '$a이 꽃을 먹어요', 'eat');
put('곰', '공', '$a이 $b을 굴려요', 'push');
put('말', '공', '$a이 $b을 차요', 'kick');
put('소', '공', '$a이 $b을 밀어요', 'push');
put('곰', '말 소', '$a이 $b을 타요#ride', 'ride');
put('말', '소', '$a하고 $b이 놀아요', 'playmate');
put('곰', '방 굴', '$a이 $b에서 자요', 'sleepin');
put('말 소', '방 굴', '$a이 $b에 들어가요', 'goin');
put('곰 말 소', '산 상', '$a이 $b에 올라가요', 'climb');
put('소', '논', '$a이 $b에서 일해요', 'workin');
put('말', '논', '$a이 $b에서 뛰어요#run', 'workin');
put('곰', '논 눈', '$a이 $b에서 놀아요', 'workin');
put('말 소', '눈', '$a이 추워요', 'chill');
put('곰', '돌', '$a이 $b을 들어요', 'liftup');
put('말', '돌', '$a이 $b을 넘어요', 'over');
put('소', '돌', '$a이 $b을 밀어요', 'push');
put('곰', '봄', '$a이 꽃을 봐요', 'look');
put('곰 말 소', '달', '$a이 $b을 봐요', 'look');
put('곰', '북', '$a이 $b을 쳐요', 'beat');
put('말 소', '북', '$a이 춤을 춰요', 'dance');
put('손', '곰 말 소', '$a로 $b을 만져요', 'touch');
put('곰 말 소', '발', '$a이 $b을 밟아요', 'tread');
put('붓', '곰 말 소', '$a로 $b을 칠해요', 'paint');
put('곰 말 소', '갓', '$a이 $b을 써요', 'hat');
put('곰 말 소', '옷', '$a이 $b을 입어요', 'dress');
put('곰 말 소', '솜', '$a이 $b 위에서 뛰어요', 'bouncy');
put('돈', '말 소', '$a로 $b을 사요', 'buy');
// ── 손 ──
put('손', '공 돌', '$a로 $b을 던져요', 'throwit');
put('손', '북', '$a로 $b을 쳐요', 'beat');
put('손', '상', '$a로 $b을 두드려요', 'beat');
put('손', '국', '$b이 뜨거워요', 'hotsoup');
put('손', '밥 알', '$a로 $b을 만져요', 'touch');
put('손', '감', '$b을 따요', 'pick');
put('손', '봄', '꽃을 따요', 'pick');
put('손', '밤', '$b을 주워요', 'pick');
put('손', '무', '$b을 뽑아요', 'pick');
put('손', '눈', '$a이 차가워요', 'chill');
put('손', '달', '$a로 $b을 잡아요', 'pick');
put('손', '산', '$a이 $b보다 커요', 'bigger');
put('손', '붓', '$b로 글씨를 써요#write', 'write');
put('손', '갓', '$a이 $b을 써요', 'hat');
put('손', '옷 솜', '$b이 부드러워요', 'touch');
put('손', '굴', '$b에 $a을 넣어요', 'inn');
put('손', '방 논', '$b에 $a이 있어요', 'inn');
put('손', '돈', '$a에 $b이 있어요', 'onhand');
put('손', '발', '손발이 맞아요#fit', 'sync', '손발');
// ── 발 ──
put('발', '공 북', '$a로 $b을 차요', 'kick');
put('발', '돌 밤', '$a이 아파요', 'ouch');
put('발', '국 밥 감 무 붓 갓 옷 솜 돈 눈 달', '$b을 밟아요', 'tread');
put('발', '봄', '꽃을 밟아요', 'tread');
put('발', '알', '$b이 깨졌어요', 'crack');
put('발', '산', '$b에 올라가요', 'climb');
put('발', '방 굴 논', '$b에 들어가요', 'goin');
put('발', '상', '$b에 $a을 올려요', 'on');
// ── 붓 ──
put('붓', '공 밥 감 밤 무 돌 북 갓 옷 솜 알 방 상 돈 굴', '$a로 $b을 칠해요', 'paint');
put('붓', '국', '$a로 $b을 저어요', 'stir');
put('붓', '눈 달 산 논', '$a로 $b을 그려요', 'paint');
put('붓', '봄', '$a로 꽃을 그려요', 'paint');
// ── 갓 ──
put('공 밥 감 밤 무 눈 달 산 돌 북 솜 알 돈', '갓', '$a이 $b을 써요', 'hat');
put('갓', '국', '$a이 $b에 빠져요', 'sink');
put('봄', '갓', '$b에 꽃이 피어요', 'bloom');
put('갓', '방 굴 논', '$b에 $a이 있어요', 'inn');
put('갓', '상', '$b 위에 $a이 있어요', 'on');
put('갓', '옷', '$a하고 $b이 잘 어울려요', 'match');
// ── 북 ──
put('공 국 밥 감 밤 무 눈 달 산 돌 솜 알 옷 돈', '북', '$a이 춤을 춰요', 'dance');
put('봄', '북', '꽃이 춤을 춰요', 'dance');
put('북', '방 굴 논', '$b에서 $a을 쳐요', 'beatin');
put('북', '상', '$b 위에서 $a을 쳐요', 'beatin');
// ── 돈 ──
put('돈', '공 국 밥 감 밤 무 돌 옷 솜 알 상 달 산 방 굴 논', '$a로 $b을 사요', 'buy');
put('돈', '봄', '$a로 꽃을 사요', 'buy');
put('눈', '돈', '$b 위에 $a이 와요', 'snowon');
// ── 솜 ──
put('공 감 밤 무 돌 알', '솜', '$a이 $b 위에서 뛰어요', 'bouncy');
put('솜', '밥 눈', '$a하고 $b이 하얘요', 'match');
put('달', '솜', '$a이 $b 위에서 자요', 'sleepon');
put('봄', '솜', '$b이 날아가요', 'flyaway');
put('솜', '산 방 상 굴', '$b이 폭신해요', 'soft');
put('솜', '국', '$a이 $b에 빠져요', 'sink');
put('솜', '논', '$b에 $a이 있어요', 'inn');
put('솜', '옷', '솜옷이 됐어요', 'fluffy', '솜옷');
// ── 옷 ──
put('공 밥 감 밤 무 눈 달 산 돌 알', '옷', '$a이 $b을 입어요', 'dress');
put('국', '옷', '$b에 $a을 쏟았어요', 'spill');
put('봄', '옷', '봄옷이 됐어요', 'bloom', '봄옷');
put('옷', '방', '$b에 $a을 걸어요', 'inn');
put('옷', '상', '$b 위에 $a이 있어요', 'on');
put('옷', '굴', '$b에 $a이 있어요', 'inn');
put('옷', '논', '$b에 허수아비가 있어요', 'inn');
// ── 공 ──
put('공', '국 논 눈', '$a이 $b에 빠져요', 'sink');
put('공', '밥 감 밤 무 달 돌', '$b이 $a에 맞아요#hit', 'bump');
put('공', '봄', '꽃이 $a에 맞아요#hit', 'bump');
put('공', '알', '$b이 깨졌어요', 'crack');
put('공', '산', '$a이 $b에서 굴러요', 'rolldown');
put('공', '상', '$b 위에 $a이 있어요', 'on');
put('공', '굴', '$a이 $b에 들어가요', 'goin');
put('공', '방', '공방이 열렸어요', 'workshop', '공방');
// ── 돌 ──
put('돌', '밥 감 무', '$a이 $b을 눌러요', 'press');
put('돌', '밤 알', '$a로 $b을 깨요', 'crack');
put('돌', '국', '$a이 $b에 빠져요', 'sink');
put('눈', '돌', '$b 위에 $a이 와요', 'snowon');
put('달', '돌', '$b 위에 $a이 떠요#rise', 'moonrise');
put('봄', '돌', '$b에 꽃이 피어요', 'bloom');
put('돌', '상', '$b 위에 $a이 있어요', 'on');
put('돌', '방 논', '$b에 $a이 있어요', 'inn');
put('돌', '굴', '$a이 $b을 막아요', 'block');
put('돌', '산', '돌산이 됐어요', 'rocky', '돌산');
// ── 달, 봄, 눈 ──
put('달', '국', '$b에 $a이 떠요#rise', 'moonrise');
put('달', '밥 감 무 눈 산 알 상 논', '$b 위에 $a이 떠요#rise', 'moonrise');
put('달', '봄', '꽃 위에 $a이 떠요#rise', 'moonrise');
put('달', '방', '$b에 달빛이 들어와요', 'glow');
put('달', '굴', '$b에서< $a이 나와요', 'comeout');
put('달', '밤', '달밤이에요', 'night', '달밤');
put('봄', '국 밥 감 무 산 알 방 상 굴 논', '$b에 꽃이 피어요', 'bloom');
put('눈', '봄', '봄눈이 와요', 'snowon', '봄눈');
put('봄', '밤', '봄밤이에요', 'night', '봄밤');
put('눈', '밥 감 밤 무 산 알 방 상 굴 논', '$b에 $a이 와요', 'snowon');
put('눈', '국', '$b이 식어요', 'snowon');
// ── 자리와 물건 ──
put('밥', '상', '밥상이에요', 'on', '밥상');
put('국 감 밤 무 알', '상', '$b 위에 $a이 있어요', 'on');
put('상', '방 굴 논', '$b에 $a이 있어요', 'inn');
put('상', '산', '$b 위에 $a이 있어요', 'on');
put('국 밥 감 밤 무 알 산 굴 논', '방', '$b에 $a이 있어요', 'inn');
put('국 밥 감 밤 무 알', '굴', '$b에 $a이 있어요', 'inn');
put('굴', '산 논', '$b에 $a이 있어요', 'inn');
put('국 밥 감 밤 무 알', '산', '$b에 $a이 있어요', 'on');
put('논', '산', '$b 아래에 $a이 있어요', 'front');
put('국 감 밤 무 알', '논', '$b에 $a이 있어요', 'inn');
put('밥', '논', '$b에서< $a이 나와요', 'comeout');
// ── 먹을 것끼리 ──
put('밥', '국', '국밥이 됐어요', 'intosoup', '국밥');
put('무', '국', '뭇국이 됐어요', 'intosoup', '뭇국');
put('감 밤 알', '국', '$b에 $a을 넣어요', 'intosoup');
put('밤', '밥', '밤밥이 됐어요', 'merge', '밤밥');
put('무', '밥', '무밥이 됐어요', 'merge', '무밥');
put('알', '밥', '알밥이 됐어요', 'merge', '알밥');
put('알', '밤', '알밤이 됐어요', 'merge', '알밤');
put('감', '밥 밤 무 알', '$a하고 $b이 맛있어요', 'yum');
put('무', '밤 알', '$a하고 $b이 맛있어요', 'yum');
// ── 같은 것 둘 ──
const SAME = { 불: ['$a이 커졌어요', 'bigfire'], 봄: ['꽃이 많아요', 'twin'] }, MANY = [...'물국밥눈솜돈'];
for (const w of LIST) TABLE.set(w + w, { a: w, b: w, line: SAME[w]?.[0] ?? (MANY.includes(w) ? '$a이 많아요' : '$a이 둘이에요'), act: SAME[w]?.[1] ?? 'twin', made: null });

/** 둘이 붙어 생긴 새말의 뜻 */
export const MADE = {
  국밥: ['будаатай шөл', 'rice in soup'], 국물: ['шөлний шүүс', 'broth'], 눈물: ['нулимс', 'tears'], 물감: ['будаг', 'paint'], 산불: ['уулын түймэр', 'wildfire'], 불곰: ['хүрэн баавгай', 'brown bear'], 물소: ['одос үхэр', 'water buffalo'], 밥상: ['хоолны ширээ', 'a set table'],
  솜옷: ['хөвөнтэй хувцас', 'padded clothes'], 봄옷: ['хаврын хувцас', 'spring clothes'], 공방: ['урлан', 'workshop'], 알밤: ['цөмсөн туулайн бөөр', 'shelled chestnut'], 손발: ['гар хөл', 'hands and feet'], 봄눈: ['хаврын цас', 'spring snow'], 봄밤: ['хаврын шөнө', 'spring night'], 달밤: ['сартай шөнө', 'moonlit night'],
  돌산: ['хадан уул', 'rocky mountain'], 뭇국: ['манжинтай шөл', 'radish soup'], 밤밥: ['туулайн бөөртэй будаа', 'chestnut rice'], 무밥: ['манжинтай будаа', 'radish rice'], 알밥: ['түрстэй будаа', 'rice with roe'],
};

/** 낱말 밑에 놓는 뜻: [몽골어, 영어] */
const G = {
  꺼요: ['унтрааж байна', 'puts out'], 타요: ['шатаж байна', 'burns'], '타요#ride': ['унаж байна', 'rides'], 끓어요: ['буцалж байна', 'boils'], 구워요: ['шарж байна', 'roast'], 녹아요: ['хайлж байна', 'melts'], 밝아요: ['гэрэлтэй байна', 'is bright'], 따뜻해요: ['дулаан байна', 'is warm'], 따뜻한: ['дулаан', 'warm'], 봄이에요: ['хавар', 'it’s spring'],
  뜨거워요: ['халуун байна', 'is hot'], 놀라요: ['цочиж байна', 'is startled'], 병아리가: ['дэгдээхэй', 'chick'], 나와요: ['гарч ирж байна', 'comes out'], 말라요: ['хатаж байна', 'dries up'], 났어요: ['гарлаа', 'broke out'], 됐어요: ['боллоо', 'it became'], 젖어요: ['норж байна', 'gets wet'], 빨아요: ['угааж байна', 'wash'], 씻어요: ['угааж байна', 'wash'], 닦아요: ['арчиж байна', 'wipe'],
  떠요: ['хөвж байна', 'floats'], '떠요#rise': ['мандаж байна', 'rises'], 말아요: ['холиж байна', 'mix in'], 줘요: ['өгч байна', 'give'], 빠져요: ['унаж байна', 'falls in'], 무거워요: ['хүнд байна', 'is heavy'], 들어와요: ['орж ирж байна', 'comes in'], 많아요: ['их байна', 'a lot'], 나요: ['гарч байна', 'come out'], 마셔요: ['ууж байна', 'drinks'],
  열어요: ['онгойлгож байна', 'opens'], 열면: ['онгойлговол', 'if you open'], 열렸어요: ['нээгдлээ', 'opened'], 차요: ['өшиглөж байна', 'kicks'], 맞아요: ['онож байна', 'hits'], '맞아요#hit': ['цохиулж байна', 'gets hit'], '맞아요#fit': ['таарч байна', 'work together'], 피어요: ['дэлгэрч байна', 'bloom'], 와요: ['орж байна', 'falls'], 칠해요: ['будаж байна', 'paint'], 막아요: ['хааж байна', 'blocks'], 쳐요: ['цохиж байна', 'beat'], 걸어요: ['өлгөж байна', 'hang'], 있어요: ['байна', 'there is'],
  먹어요: ['идэж байна', 'eats'], 굴려요: ['өнхрүүлж байна', 'rolls'], 굴러요: ['өнхөрч байна', 'rolls'], 밀어요: ['түлхэж байна', 'pushes'], 놀아요: ['тоглож байна', 'plays'], 자요: ['унтаж байна', 'sleeps'], 들어가요: ['орж байна', 'goes in'], 올라가요: ['дээр гарч байна', 'climbs up'], 일해요: ['ажиллаж байна', 'works'], 뛰어요: ['дэвхцэж байна', 'jumps'], '뛰어요#run': ['давхиж байна', 'runs'], 추워요: ['даарч байна', 'is cold'], 차가워요: ['хүйтэн байна', 'is cold'], 들어요: ['өргөж байна', 'lifts'], 넘어요: ['давж байна', 'jumps over'], 봐요: ['харж байна', 'looks at'], 춤을: ['бүжиг', 'a dance'], 춰요: ['бүжиглэж байна', 'dances'], 만져요: ['барьж үзэж байна', 'touches'], 밟아요: ['гишгэж байна', 'steps on'], 써요: ['өмсөж байна', 'puts on'], '써요#write': ['бичиж байна', 'write'], 입어요: ['өмсөж байна', 'puts on'], 사요: ['худалдаж авч байна', 'buy'],
  던져요: ['шидэж байна', 'throw'], 두드려요: ['тогшиж байна', 'knock on'], 따요: ['түүж байна', 'pick'], 주워요: ['түүж байна', 'pick up'], 뽑아요: ['сугалж байна', 'pull out'], 잡아요: ['барьж байна', 'catch'], 커요: ['том байна', 'is bigger'], 글씨를: ['үсэг', 'letters'], 부드러워요: ['зөөлөн байна', 'is soft'], 폭신해요: ['сэвсгэр байна', 'is fluffy'], 넣어요: ['хийж байна', 'put in'], 아파요: ['өвдөж байна', 'hurts'], 깨졌어요: ['хагарлаа', 'broke'], 깨요: ['хагалж байна', 'crack'], 올려요: ['тавьж байна', 'put up'], 저어요: ['хутгаж байна', 'stir'], 그려요: ['зурж байна', 'draw'], 잘: ['сайн', 'well'], 어울려요: ['зохиж байна', 'go together'], 하얘요: ['цагаан байна', 'are white'], 날아가요: ['нисэж байна', 'flies away'], 쏟았어요: ['асгалаа', 'spilled'], 눌러요: ['дарж байна', 'presses'], 식어요: ['хөрч байна', 'cools down'], 맛있어요: ['амттай байна', 'taste good'], 커졌어요: ['том боллоо', 'got bigger'], 둘이에요: ['хоёр байна', 'there are two'],
  위에: ['дээр', 'on top of'], 위에서: ['дээр', 'on top of'], 앞에: ['өмнө', 'in front of'], 앞에서: ['өмнө', 'in front of'], 뒤에: ['ард', 'behind'], 아래에: ['доор', 'below'], 꽃: ['цэцэг', 'flowers'], 꽃이: ['цэцэг', 'flowers'], 꽃을: ['цэцэг', 'flowers'], 꽃에: ['цэцгэнд', 'to the flowers'], 달빛이: ['сарны гэрэл', 'moonlight'], 허수아비가: ['мануухай', 'scarecrow'], 산불이: ['уулын түймэр', 'wildfire'], 손발이: ['гар хөл', 'hands and feet'], 국물이: ['шөлний шүүс', 'broth'], 눈물이: ['нулимс', 'tears'], 공방이: ['урлан', 'workshop'], 봄눈이: ['хаврын цас', 'spring snow'], 달밤이에요: ['сартай шөнө', 'a moonlit night'], 봄밤이에요: ['хаврын шөнө', 'a spring night'], 밥상이에요: ['хоолны ширээ', 'the table is set'],
};
/** 조사에 뜻이 실리는 자리: -로(그것으로), -에(거기에), -에서(거기에서), 나오는 -에서 */
const BY = { 손: 'гараар', 발: 'хөлөөр', 붓: 'бийрээр', 돈: 'мөнгөөр', 돌: 'чулуугаар' };
const AT = { 물: 'усанд', 문: 'хаалганд', 방: 'өрөөнд', 굴: 'агуйд', 산: 'ууланд', 논: 'талбайд', 국: 'шөлөнд', 상: 'ширээнд', 눈: 'цасанд', 공: 'бөмбөгт', 밥: 'будаанд', 감: 'илжгэн чихэнд', 밤: 'туулайн бөөрөнд', 무: 'манжинд', 알: 'өндгөнд', 돌: 'чулуунд', 갓: 'малгайд', 옷: 'хувцсанд', 손: 'гарт' };
const FROM = { 알: 'өндөгнөөс', 산: 'уулнаас', 굴: 'агуйгаас', 논: 'талбайгаас' };
const AT_EN = { 물: 'in the water', 문: 'on the door', 공: 'by the ball', 산: 'on the mountain', 상: 'on the table', 갓: 'on the hat', 옷: 'on the clothes', 밥: 'on the rice', 감: 'on the persimmon', 밤: 'on the chestnut', 무: 'on the radish', 알: 'on the egg', 돌: 'on the stone' };

function gloss(token, word, tail) {
  if (!word) return G[token] ?? null; const { mn, en } = WORDS[word];
  if (tail === '로') return [BY[word], `with the ${en}`]; if (tail === '에서<') return [FROM[word], `from the ${en}`]; if (tail === '에' || tail === '에서') return [AT[word], AT_EN[word] ?? `in the ${en}`]; if (tail === '보다') return ['уулнаас', 'than the mountain'];
  return [mn, en === 'gat, a Korean hat' ? 'gat hat' : en];
}
/** 틀을 풀어 [한국어, 몽골어, 영어]의 목록으로 */
export function spell(line, a, b) {
  return line.split(' ').map((t) => {
    const m = t.match(/^\$([ab])(.*)$/); if (!m) { const g = gloss(t) ?? madeGloss(t); return [t.replace(/#.*/, ''), g?.[0] ?? '', g?.[1] ?? '']; }
    const w = m[1] === 'a' ? a : b, tail = m[2], g = gloss(t, w, tail) ?? ['', '']; return [tail ? josa(w, tail.replace('<', '')) : w, g[0] ?? '', g[1]];
  });
}
/** 「국밥이 됐어요」의 국밥이처럼 새말이 그대로 나오는 자리 */
const madeGloss = (t) => { const w = Object.keys(MADE).find((k) => t.startsWith(k)); return w ? MADE[w] : null; };

/** 둘이 만나면: { key, text, parts, act, a, b, made } */
export function meet(x, y) {
  const q = TABLE.get(pair(x, y)); if (!q) return null; const parts = spell(q.line, q.a, q.b);
  return { key: pair(x, y), a: q.a, b: q.b, act: q.act, made: q.made, parts, text: parts.map((p) => p[0]).join(' ') };
}
export const PAIRS = [...TABLE.keys()];
/** 문장마다 늘 같은 이름. 녹음 파일의 이름이다(sound/talk/<이름>.mp3) */
export const idOf = (text) => { const t = /[.!?…]$/.test(text) ? text : `${text}.`; let h = 0x811c9dc5; for (const c of t) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return `x${h.toString(36)}`; };
/** 녹음할 문장(겹친 것은 한 번) */
export const texts = () => [...new Set([...TABLE.values()].map((q) => spell(q.line, q.a, q.b).map((p) => p[0]).join(' ')))];
