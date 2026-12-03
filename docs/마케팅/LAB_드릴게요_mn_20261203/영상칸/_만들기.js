// M97 「드릴게요」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_드릴게요_mn_20261203/영상칸/_만들기.js [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT · 940×1672)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판 = process.argv[2] || 'a';
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const KD = " KKAMONG is the small chocolate-brown fluffy felt baby dragon-bat with two pointed ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes and round glossy black eyes with a thin lime-green felt rim, wearing a tiny navy felt bow tie and a small flat navy felt square academic cap with a short navy tassel: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body.";
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and the scalloped bottom edge of its felt hem stays resting on the round stool the whole time, with nothing ever showing under it.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const BX = ' The gift box stays one plain mustard-yellow felt cube with a sky-blue felt ribbon and bow, nothing written on it.';
const ST = ' The dark-green chalkboard stays completely blank. No signs, no screens, no writing, no numbers anywhere. No fire, no sparks. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), a 글, a key, b 글, b key, 몽글 몸 규칙, 까몽이 나오나]
const clips = [
  ['s1', 3,
    'Wide shot of the felt lecture room from the start frame. ACTION: From 0 to 1.5 s Mongle, on the round stool on the left, bounces once cheerfully and says a few bright casual words, beaming at Kkamong; at 0.6 s Kkamong, standing on the desk on the right, jerks its head further away in an offended huff, its pointed ears pressed flat back and its eyes shut, its tail hanging limp over the desk edge; from 1.5 to 3 s Kkamong stays turned away with its chin up while Mongle tilts its dome to one side, puzzled.',
    'jerks its head further away in an offended huff',
    'Wide shot of the felt lecture room from the start frame. ACTION: From 0 to 1.5 s Mongle, on the round stool on the left, bounces once cheerfully and says a few bright casual words, beaming at Kkamong; at 0.6 s Kkamong, standing on the desk on the right, snaps its head further away with a sulky huff, its pointed ears pressed flat back and its eyes shut, its tail hanging limp over the desk edge; from 1.5 to 3 s Kkamong stays turned away with its chin up while Mongle tilts its dome to one side, puzzled.',
    'snaps its head further away with a sulky huff', MB, true],
  ['s2', 3,
    'Medium two-shot at desk height from the start frame. ACTION: From 0 to 1.4 s Mongle on the stool on the left tips its whole dome slightly forward in a small polite nod and says a few careful words; from 0.8 to 3 s Kkamong on the desk on the right slowly turns back halfway toward Mongle, peeking sideways with one eye open while the other stays shut, one ear rising halfway and its tail lifting halfway, still not convinced.',
    'slowly turns back halfway toward Mongle, peeking sideways with one eye open',
    'Medium two-shot at desk height from the start frame. ACTION: From 0 to 1.4 s Mongle on the stool on the left tips its whole dome slightly forward in a small polite nod and says a few careful words; from 0.8 to 3 s Kkamong on the desk on the right slowly swivels back halfway toward Mongle, glancing sideways with one eye open while the other stays shut, one ear rising halfway and its tail lifting halfway, still not convinced.',
    'slowly swivels back halfway toward Mongle, glancing sideways with one eye open', MB, true],
  ['s3', 3,
    'Close-up on Mongle from the start frame. ACTION: From 0 to 1.4 s Mongle bows its whole soft dome deeply forward, eyes closed in calm polite curved arcs, warm blush, and says a few polite words; as it bows, the front of its dome gently nudges the mustard-yellow gift box a little further to the right along the desk; from 1.4 to 3 s Mongle stays bowed low and still. Kkamong is not in this shot.',
    'gently nudges the mustard-yellow gift box a little further to the right',
    'Close-up on Mongle from the start frame. ACTION: From 0 to 1.4 s Mongle bows its whole soft dome deeply forward, eyes closed in calm polite curved arcs, warm blush, and says a few polite words; as it bows, the front of its dome softly pushes the mustard-yellow gift box a little further to the right along the desk; from 1.4 to 3 s Mongle stays bowed low and still. Kkamong is not in this shot.',
    'softly pushes the mustard-yellow gift box a little further to the right', MB, false],
  ['s3w', 4,
    'Medium two-shot at desk height from the start frame. ACTION: From 0 to 4 s Mongle on the stool on the left stays bowed deeply toward Kkamong, still, eyes closed in polite arcs, and at 1 s it says a few polite words slowly; on the desk on the right Kkamong, its eyes shining with delight, slowly puffs up rounder and rounder with pride, chest pushing out, its wings opening wider and its spiky tail starting to wag from side to side, its proud open grin growing.',
    'slowly puffs up rounder and rounder with pride, chest pushing out',
    // 판 b(12-04 01:55 — 첫 컷 판정 「이 칸만 벽이 어두운 회녹색」): 앞뒤 칸과 같은 빛으로 다시 구운 시작 그림 s3w2
    'Medium two-shot at desk height from the start frame, keeping exactly the same warm bright light and wall colour as the start frame. ACTION: From 0 to 4 s Mongle on the stool on the left stays bowed deeply toward Kkamong, eyes closed in polite arcs, and at 1 s it says a few polite words slowly; on the desk on the right Kkamong, its eyes shining with delight, gently swells a little rounder with pride, its chest pushing out, its ears perking up, its wings opening wider and its spiky tail beginning to wag, its proud open grin growing.',
    'gently swells a little rounder with pride, its chest pushing out, its ears perking up', MB, true],
  ['s4', 4,
    'Wide low-angle shot of Kkamong on the desk from the start frame. ACTION: From 0 to 2 s Kkamong swells up even rounder and bigger with pride like a balloon slowly filling, chest pushed out, its small wings spread wide and flapping twice, its spiky tail wagging fast from side to side, its proud open grin growing; from 2 to 4 s it stays puffed up big, bouncing gently on the desk with its wings open. In the bottom-left corner Mongle on its stool looks up and bounces happily once.',
    'swells up even rounder and bigger with pride like a balloon slowly filling',
    // 판 b(12-04 02:55 — 장면 심사 · 첫 컷 판정 「부푸는 과정이 안 보임」): 보통 크기(시작 s4n)에서 같은 구도의 두 배로 부푼 끝 그림(s4p)으로
    'Wide low-angle shot of Kkamong on the desk from the start frame; the last frame is the given end frame. ACTION: Kkamong stays standing on the same spot on the desk the whole time and never jumps or floats. From 0.2 to 2.8 s its round fluffy body inflates like a balloon being pumped up, swelling steadily bigger and rounder until it is about twice its starting size exactly as in the end frame, its chest pushing out, its small wings spreading wide open, its spiky tail rising and its proud grin growing wider; from 2.8 to 4 s it stays big and round, wobbling proudly once in place. The gift box beside it stays exactly the same size and place. In the bottom-left corner Mongle on its stool watches with round amazed eyes.',
    'inflates like a balloon being pumped up, swelling steadily bigger and rounder until it is about twice its starting size', MB, true],
  ['s5', 3,
    'Medium shot of Kkamong on the desk from the start frame. ACTION: From 0 to 3 s Kkamong hugs the gift box closer to its chest with both small wings and rocks gently from side to side, its small felt mouth saying a few happy words with a touched wobbly smile, its glossy eyes glistening, its tail wagging slowly. Mongle is not in this shot.',
    'hugs the gift box closer to its chest with both small wings and rocks gently',
    'Medium shot of Kkamong on the desk from the start frame. ACTION: From 0 to 3 s Kkamong squeezes the gift box closer to its chest with both small wings and sways gently from side to side, its small felt mouth saying a few happy words with a touched wobbly smile, its glossy eyes glistening, its tail wagging slowly. Mongle is not in this shot.',
    'squeezes the gift box closer to its chest with both small wings and sways gently', '', true],
  ['s6', 3,
    'Close-up straight on of Mongle from the start frame. ACTION: From 0 to 1.6 s Mongle bounces up and down twice in a relaxed, carefree way and says a few cheerful casual words, its wide happy felt mouth opening and closing; from 1.6 to 3 s it settles back onto the stool and sways happily from side to side. Kkamong is not in this shot.',
    'bounces up and down twice in a relaxed, carefree way',
    'Close-up straight on of Mongle from the start frame. ACTION: From 0 to 1.6 s Mongle hops up and down twice in a relaxed, carefree way and says a few cheerful casual words, its wide happy felt mouth opening and closing; from 1.6 to 3 s it settles back onto the stool and sways happily from side to side. Kkamong is not in this shot.',
    'hops up and down twice in a relaxed, carefree way', MB, false],
  ['s7', 3,
    'Extreme close-up of Kkamong from the start frame. ACTION: From 0 to 0.5 s Kkamong stays frozen with wide hurt eyes; from 0.5 to 2.5 s its round fluffy body slowly deflates and shrinks smaller like a balloon losing its air, its pointed ears droop down flat, its small square cap slides crooked down to one side and its wings fold down limp; from 2.5 to 3 s it stays small and saggy with sulky half-closed eyes. Mongle is not in this shot.',
    'slowly deflates and shrinks smaller like a balloon losing its air',
    'Extreme close-up of Kkamong from the start frame. ACTION: From 0 to 0.5 s Kkamong stays frozen with wide hurt eyes; from 0.5 to 2.5 s its round fluffy body slowly sags and shrinks smaller like a balloon letting out its air, its pointed ears droop down flat, its small square cap slides crooked down to one side and its wings fold down limp; from 2.5 to 3 s it stays small and saggy with sulky half-closed eyes. Mongle is not in this shot.',
    'slowly sags and shrinks smaller like a balloon letting out its air', '', true],
  ['s8', 4,
    'Medium two-shot at desk height from the start frame. ACTION: From 0 to 1.5 s Mongle on the stool on the left presses itself down even flatter in a deep humble bow toward Kkamong, eyes squeezed shut, and says a few polite words; from 1.5 to 4 s Kkamong on the desk on the right slowly opens its sulky eye wider, its drooping ears lift back up, its tail starts to wag and its body begins to puff up round again.',
    'its drooping ears lift back up, its tail starts to wag',
    'Medium two-shot at desk height from the start frame. ACTION: From 0 to 1.5 s Mongle on the stool on the left presses itself down even flatter in a deep humble bow toward Kkamong, eyes squeezed shut, and says a few polite words; from 1.5 to 4 s Kkamong on the desk on the right slowly opens its sulky eye wider, its drooping ears perk back up, its tail begins to wag and its body begins to puff up round again.',
    'its drooping ears perk back up, its tail begins to wag', MB, true],
  ['s9', 5,
    'Wide shot of the felt lecture room from the start frame. ACTION: From 0 to 5 s Kkamong, puffed up big and round like a balloon and hugging the gift box with both small wings, beams with happy arc eyes and slowly floats straight up from the desk toward the top of the frame, its tail wagging and its wings fluttering gently, until by 5 s it is high up near the top of the frame. On the left below, Mongle on the stool tilts its dome back to watch it rise, its glossy bead eyes huge and round and its tiny round felt mouth open in amazement.',
    'slowly floats straight up from the desk toward the top of the frame',
    'Wide shot of the felt lecture room from the start frame. ACTION: From 0 to 5 s Kkamong, puffed up big and round like a balloon and hugging the gift box with both small wings, beams with happy arc eyes and slowly drifts straight up off the desk toward the top of the frame, its tail wagging and its wings fluttering gently, until by 5 s it is high up near the top of the frame. On the left below, Mongle on the stool tilts its dome back to watch it rise, its glossy bead eyes huge and round and its tiny round felt mouth open in amazement.',
    'slowly drifts straight up off the desk toward the top of the frame', MB, true],
];

const plan = {
  _예산: 150,
  _배우는말: [
    { 말: '드릴게요', 한글: '이거 드릴게요!', 읽기: 'иго дырилгэё!', 뜻: 'Танд бэлэг барья!', 초: 3.55, 칸: ['s3', 's3w'], 음성: ['m3', 'm3b'] },
  ],
};
const 지 = { 모델: 'M97 드릴게요 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
for (const [id, sec, a, ak, b, bk, mb, kk] of clips) {
  const text = 판 === 'b' ? b : a;
  const key = 판 === 'b' ? bk : ak;
  if (!text.includes(key)) throw new Error(`${id}: key가 글에 없음`);
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const 몽글나옴 = !/Mongle is not in this shot/.test(text);
  const prompt = text + (kk ? KD : '') + (몽글나옴 ? mb + MM : '') + BX + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: 판 === 'b' && id === 's4' ? 's4n' : 판 === 'b' && id === 's3w' ? 's3w2' : id, ...(판 === 'b' && id === 's4' ? { end: 's4p' } : {}), key };
  지.클립.push({ id, prompt });
}
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판, clips.reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
