// M70 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_연말인사_mn_20261130/영상칸/_만들기.js [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판 = process.argv[2] || 'a';
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const OW = ' The bakery owner is the felt woman with black bead eyes, rosy cheeks, short curly permed dark-brown wool hair, a plain white felt apron over a sage-green felt cardigan: her face, hair and clothes stay exactly the same in every frame.';
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: the scalloped bottom edge of its felt hem stays resting on the counter or the ground the whole time, with nothing ever showing under it.";
const ST = ' No signs, no screens, no writing and no numbers appear anywhere. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), a 글, a key, b 글, b key, 몽글이 나오나, 사장님이 나오나]
const clips = [
  ['y1', 3,
    'Wide shot of the cosy felt bakery at night from the start frame. ACTION: From 0 to 3 s the owner behind the counter keeps counting plain felt coins from the open register drawer, looking down, moving coins one by one with her little felt hands. Mongle on the counter on the left looks at her nervously and leans a little toward her and back once, the felt sweat drop sliding slightly. Snow keeps falling softly outside the window.',
    'keeps counting plain felt coins from the open register drawer',
    'Wide shot of the cosy felt bakery at night from the start frame. ACTION: From 0 to 3 s the owner behind the counter is busy stacking plain felt coins from the open register drawer into small piles, looking down. Mongle on the counter on the left watches her nervously and edges a tiny bit closer, the felt sweat drop sliding slightly. Snow keeps falling softly outside the window.',
    'stacking plain felt coins from the open register drawer into small piles', true, true],
  ['y2', 5,
    'Close shot on the counter from a slightly low angle, from the start frame. ACTION: From 0 to 2.2 s Mongle bows its whole soft dome deeply forward toward the owner and slowly comes back up, eyes curved into gentle arcs, a small sincere smile, pink blush; from 2.6 to 4.6 s it bows deeply once more and comes back up. The owner behind on the right stops over the register and watches it.',
    'bows its whole soft dome deeply forward toward the owner',
    'Close shot on the counter from a slightly low angle, from the start frame. ACTION: From 0 to 2.2 s Mongle tips its whole soft dome far forward in a deep polite bow toward the owner and rises again, eyes curved into gentle arcs, a small sincere smile, pink blush; from 2.6 to 4.6 s it bows deeply a second time and rises. The owner behind on the right pauses over the register, looking at it.',
    'tips its whole soft dome far forward in a deep polite bow', true, true],
  ['y3', 3,
    'Close shot of the owner across the counter from the start frame. ACTION: From 0 to 1 s she lifts her face from the coins in surprise; from 1 to 3 s a warm touched smile spreads over her face, her little felt hand pats her rosy cheek once and stays there, her eyes soften. The coins stay in her other hand. MONGLE is not in this shot.',
    'lifts her face from the coins in surprise',
    'Close shot of the owner across the counter from the start frame. ACTION: From 0 to 1 s she looks up from the coins, eyebrows rising; from 1 to 3 s her face melts into a warm touched smile, she presses her little felt hand gently to her rosy cheek, her eyes soften. The coins stay in her other hand. MONGLE is not in this shot.',
    'her face melts into a warm touched smile', false, true],
  ['y4', 5,
    'Medium two-shot over the counter from a slightly high angle, from the start frame. ACTION: From 0 to 2.4 s Mongle on the left bows its dome very deeply toward the owner and holds the bow, eyes closed as gentle curved stitched lines; from 2.8 to 4.6 s it bows deeply once more. The owner on the right keeps both little felt hands pressed over her heart, her shining eyes getting wetter, her smile wobbling happily, and nods slowly twice.',
    'bows its dome very deeply toward the owner and holds the bow',
    'Medium two-shot over the counter from a slightly high angle, from the start frame. ACTION: From 0 to 2.4 s Mongle on the left lowers its whole dome into a long deep bow toward the owner, eyes closed as gentle curved stitched lines; from 2.8 to 4.6 s it bows deeply again. The owner on the right holds both little felt hands over her heart, her eyes growing wet and shining, her happy smile wobbling, and she nods slowly.',
    'lowers its whole dome into a long deep bow toward the owner', true, true],
  ['y5', 3,
    'Extreme close-up of the owner\'s face from the start frame. ACTION: From 0 to 3 s the felt tear drops in the corners of her eyes slowly grow and one rolls down her rosy cheek, her eyebrows tilt up in the middle, her lips press into a wobbly happy smile and she sniffs once. MONGLE is not in this shot.',
    'one rolls down her rosy cheek',
    'Extreme close-up of the owner\'s face from the start frame. ACTION: From 0 to 3 s her eyes fill up with felt tears and a single tear slides slowly down her rosy cheek, her eyebrows lift in the middle, her happy smile quivers and she takes one small sniff. MONGLE is not in this shot.',
    'a single tear slides slowly down her rosy cheek', false, true],
  ['y6', 4,
    'Close shot from a low angle looking up at Mongle on the counter, from the start frame. ACTION: From 0 to 4 s Mongle leans its dome a little forward and back twice, gently, its small kind open felt mouth moving slowly as it says something warm, its big round glossy eyes shining, pink blush. The bakery lights behind stay softly blurred. The owner is not in this shot.',
    'its small kind open felt mouth moving slowly as it says something warm',
    'Close shot from a low angle looking up at Mongle on the counter, from the start frame. ACTION: From 0 to 4 s Mongle tilts its dome gently forward and back two times, its small kind felt mouth opening and closing slowly as if speaking softly, its big round glossy eyes shining, pink blush. The bakery lights behind stay softly blurred. The owner is not in this shot.',
    'its small kind felt mouth opening and closing slowly as if speaking softly', true, false],
  ['y7', 3,
    'Medium shot of the owner behind the counter from the start frame. ACTION: From 0 to 3 s she cries happy tears: she dabs her eyes twice with the corner of her white felt apron, her other hand on her chest, her shoulders bobbing as she sobs and smiles at the same time; her face stays visible above the apron corner. The back of Mongle\'s dome stays still in the lower-left foreground.',
    'she dabs her eyes twice with the corner of her white felt apron',
    'Medium shot of the owner behind the counter from the start frame. ACTION: From 0 to 3 s she sobs with happiness: she wipes her eyes with the corner of her white felt apron, then again, her other hand pressed to her chest, her shoulders bobbing as she laughs and cries together; her face stays visible above the apron corner. The back of Mongle\'s dome stays still in the lower-left foreground.',
    'she wipes her eyes with the corner of her white felt apron, then again', true, true],
  ['y8', 6,
    'Medium side shot at counter height from the start frame. ACTION: From 0 to 2.6 s Mongle on the left bows its dome all the way forward in a very deep polite bow toward the owner and slowly rises; from 3.2 to 5.6 s it bows all the way forward once more. The owner on the right, still dabbing a happy tear with her apron corner, looks down at it and nods.',
    'bows its dome all the way forward in a very deep polite bow',
    'Medium side shot at counter height from the start frame. ACTION: From 0 to 2.6 s Mongle on the left folds its whole dome far forward into the deepest polite bow toward the owner and slowly rises; from 3.2 to 5.6 s it folds forward into the deep bow again. The owner on the right, a happy tear on her cheek and her apron corner in one hand, watches it and nods.',
    'folds its whole dome far forward into the deepest polite bow', true, true],
  ['y9', 3,
    'Extreme close-up of the owner from a low angle, from the start frame. ACTION: From 0 to 0.8 s she whips the blank felt clipboard up toward the camera in one quick happy flourish; from 0.8 to 3 s she keeps holding it up beside her face with both little felt hands, her sparkling eyes wide and her big delighted open-mouth grin talking fast and cheerfully. Her cheeks stay dry. MONGLE is not in this shot.',
    'whips the blank felt clipboard up toward the camera in one quick happy flourish',
    'Extreme close-up of the owner from a low angle, from the start frame. ACTION: From 0 to 0.8 s she thrusts the blank felt clipboard up toward the camera with both little felt hands; from 0.8 to 3 s she holds it beside her face and bobs her head excitedly, her sparkling eyes wide, her big delighted grin talking fast. Her cheeks stay dry. MONGLE is not in this shot.',
    'thrusts the blank felt clipboard up toward the camera', false, true],
  ['y10', 3,
    'Extreme close-up of Mongle\'s face on the counter from the start frame. ACTION: From 0 to 3 s Mongle stays frozen stiff in shock, its glossy black bead eyes wide and perfectly round, its small round open felt mouth not moving; at 1 s one more felt sweat drop slides down its side. Nothing else moves. The owner is not in this shot.',
    'stays frozen stiff in shock',
    'Extreme close-up of Mongle\'s face on the counter from the start frame. ACTION: From 0 to 3 s Mongle is completely frozen with shock, glossy black bead eyes wide and perfectly round, small round open felt mouth still; at 1 s a felt sweat drop slowly runs down its side. Nothing else moves. The owner is not in this shot.',
    'is completely frozen with shock', true, false],
  // y11(문 앞 끝)은 11-30 이해 시험 v1 뒤 y11n(_새컷.js)으로 바꿨다 — 계획에서 뺀다
  ['y11', 5,
    'Wide shot across the snowy street at very early dawn from the start frame. ACTION: From 0 to 5 s soft snow keeps falling; the owner in the open bakery door waves cheerfully with one hand and holds up the tray of fresh round felt loaves with the other; Mongle on the doorstep below nods sleepily twice, its droopy stitched-line eyes almost closed and its tiny felt mouth opening in a slow yawn, a little snow on its dome.',
    'nods sleepily twice, its droopy stitched-line eyes almost closed',
    'Wide shot across the snowy street at very early dawn from the start frame. ACTION: From 0 to 5 s soft snow keeps falling; the owner leaning out of the open bakery door waves happily and lifts the tray of fresh round felt loaves; Mongle on the doorstep below sways sleepily forward and back, its droopy stitched-line eyes nearly shut and its tiny felt mouth opening in a big slow yawn, a little snow on its dome.',
    'sways sleepily forward and back, its droopy stitched-line eyes nearly shut', true, true],
];

const plan = {
  _예산: 150,
  _배우는말: [
    { 말: '올 한 해 감사했습니다', 한글: '올 한 해 감사했습니다', 읽기: 'ол хан хэ гамсахэссымнида', 뜻: 'Энэ жил баярлалаа', 초: 4.3, 칸: ['y2'], 음성: ['m1', 'm1b'] },
    { 말: '새해 복 많이 받으세요', 한글: '새해 복 많이 받으세요', 읽기: 'сэхэ бог мани бадыусэё', 뜻: 'Шинэ оны мэнд хүргэе!', 초: 4.4, 칸: ['y4'], 음성: ['m2', 'm2b'] },
    { 말: '건강하세요', 한글: '건강하세요', 읽기: 'гонганхасэё', 뜻: 'Эрүүл энх байгаарай', 초: 3.8, 칸: ['y6'], 음성: ['m3', 'm3b'] },
    { 말: '내년에도 잘 부탁드립니다', 한글: '내년에도 잘 부탁드립니다', 읽기: 'нэнёндо жал бутагдыримнида', 뜻: 'Ирэх жил ч хамтдаа сайн ажиллая!', 초: 5.6, 칸: ['y8'], 음성: ['m4', 'm4b'] },
  ],
};
const 지 = { 모델: 'M70 연말에 사장님께 네 마디 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
for (const [id, sec, a, ak, b, bk, mongle, owner] of clips) {
  const text = 판 === 'b' ? b : a;
  const key = 판 === 'b' ? bk : ak;
  if (!text.includes(key)) throw new Error(`${id}: key가 글에 없음`);
  const prompt = text + (owner ? OW : '') + (mongle ? MB : '') + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: id, key };
  지.클립.push({ id, prompt });
}
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판, clips.reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
