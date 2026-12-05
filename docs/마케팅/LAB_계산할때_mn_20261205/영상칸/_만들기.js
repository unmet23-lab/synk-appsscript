// M67 「계산할 때 네 마디」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_계산할때_mn_20261205/영상칸/_만들기.js [판]
// M100 「하얘졌어」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// B=s5,s8 처럼 주면 그 샷만 둘째 판(b) 글로. ONLY=s1,s2 처럼 주면 그 샷만 쓴다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MD = " MARIN is Mongle's felt friend with a deep navy-blue felt diver helmet hood, two large round plain matte yellow felt lens eyes with no rings, no holes and no pupils (its face has no mouth: the two yellow discs stay plain and empty), a small oatmeal-beige felt body with small arms and hands; its card is one plain blank mustard-yellow felt card: it keeps exactly this look in every frame.";
const KD = " KKAMONG is the small chocolate-brown fluffy felt baby dragon-bat restaurant owner with two pointed ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes, round glossy black eyes with a thin lime-green felt rim and one small plain brick-red felt apron: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body. Kkamong has no horns, no teeth and no fangs.";
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem. Mongle's card is one plain blank sky-blue felt card that only lies flat on top of its dome or on the counter; Mongle never holds it.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const NOM = ' MONGLE is not in this shot.';
const ST = ' The cards, the receipt and the card terminal stay completely blank: no writing, no numbers, no buttons. No signs, no screens with pictures, no writing, no numbers anywhere. The grill plates stay smooth with no holes. No steam and no smoke cover anyone. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴, 마린 나옴, 까몽 나옴]
const clips = [
  ['s1', 3,
    'Wide shot of the felt restaurant counter from the start frame. ACTION: From 0 to 0.6 s Mongle on the left hops in toward the counter with its blank sky-blue card lying on top of its dome, while Marin on the right leans in holding its blank mustard-yellow card out; at 0.6 s both cards fall onto the small round wooden tray at exactly the same moment, side by side, and both Mongle and Marin freeze there, leaning in; from 0.6 to 3 s Kkamong behind the counter blinks twice in surprise and looks from one card to the other; its two small rounded ears keep exactly the same small shape and size the whole shot (they never grow long or pointed).',
    'both cards fall onto the small round wooden tray at exactly the same moment',
    'both cards land on the small round wooden tray at exactly the same moment', true, true, true],
  ['s2', 4,
    'Extreme close-up of Mongle at the counter edge from the start frame. ACTION: From 0 to 1.3 s Mongle leans its whole round body forward and pushes its blank sky-blue card ahead along the counter with the front of its dome, its tiny felt mouth opening as it says a short determined phrase; from 1.3 to 2 s it squashes a little and settles; from 2 to 4 s it pushes the card forward a little again, slower, its cheeks blushing pinker, its tiny mouth saying the same short phrase again slowly and firmly. Marin and Kkamong are not in this shot.',
    'pushes its blank sky-blue card ahead along the counter with the front of its dome',
    'nudges its blank sky-blue card forward along the counter with the front of its dome', true, false, false],
  ['s3', 4,
    'Medium close shot at the counter from the start frame. ACTION: From 0 to 1.5 s Marin, with one small hand flat on Mongle\'s blank sky-blue card, slides the card back toward Mongle on the left and tilts its navy helmet side to side in a friendly no; from 1.5 to 2.2 s it gives the card one more gentle little push back; from 2.2 to 4 s Marin lifts its hand and wags one small finger kindly, tilting its helmet. Its yellow lens eyes stay plain empty matte yellow discs. At the left edge Mongle\'s coral side stays where it is and its bead eye blinks at the card.',
    'slides the card back toward Mongle on the left and tilts its navy helmet side to side in a friendly no',
    'pushes the card back toward Mongle on the left and tilts its navy helmet side to side in a friendly no', true, true, false],
  ['s4', 3,
    'Wide shot of the counter from the start frame. ACTION: From 0 to 3 s a playful pushing contest: Mongle on the left pushes the blank sky-blue card toward the right with its dome, then Marin on the right pushes it back toward the left with its small hand, then Mongle pushes it right again, the card sliding back and forth across the middle of the counter three times; behind the counter Kkamong turns its head left, right, left, right, following the card like watching a ball, a small felt sweat drop on its head.',
    'turns its head left, right, left, right, following the card like watching a ball',
    'swings its head left, right, left, right, following the card like watching a ball', true, true, true],
  ['s5', 3,
    'Close-up on top of the counter from the start frame. ACTION: From 0 to 0.5 s Mongle sits on top of the cream card terminal, having just plopped down, its dome squashing wide then bouncing back once; from 0.5 to 3 s it sits proudly on the terminal, puffing its dome up a little, eyes curved into smug happy arcs, its blank sky-blue card on top of its dome. In the background Kkamong behind the counter gives a small awkward smile and slowly lifts one wing a little.',
    'having just plopped down, its dome squashing wide then bouncing back once',
    'having just flopped down, its dome squashing wide then bouncing back once', true, false, true],
  ['s6', 3,
    // 첫 판(a)에서 까몽에게 갈색 팔이 돋아 영수증을 쥐었다(2.5~3초) — 둘째 판은 영수증이 왼쪽 날개 끝에만 붙어 있고 팔 · 손이 없다는 것을 앞에 둔다
    'Medium close shot of Kkamong behind the counter from the start frame. Kkamong has only two bat wings and NO arms: no arm, paw or hand ever grows from its body or its apron. ACTION: From 0 to 1 s Kkamong lifts its LEFT wing a little higher with the blank white receipt slip stuck to the very tip of that wing (the receipt stays on that same wing tip for the whole shot), and its small felt mouth opens as it says a short polite sentence with an awkward smile; from 1 to 3 s it sweeps its RIGHT wing out toward the right edge of the frame, pointing there with the wing tip, and nods toward that side twice. At the bottom left the top of Mongle\'s dome on the terminal stays still.',
    'sweeps its RIGHT wing out toward the right edge of the frame',
    'stretches its RIGHT wing out toward the right edge of the frame', true, false, true],
  ['s7', 3,
    'Extreme close-up of Mongle on the card terminal from the start frame. ACTION: From 0 to 0.4 s Mongle stares, its bead eyes huge and round; from 0.4 to 1.4 s its whole dome sinks and flattens like a balloon slowly losing air, while its blank sky-blue card slides off the top of its dome and drops out of the frame at the side; at 1.4 s its tiny felt mouth opens and says a short shocked word; from 1.4 to 3 s it stays flattened, eyes wide. Marin and Kkamong are not in this shot.',
    'sinks and flattens like a balloon slowly losing air',
    'sags and flattens like a balloon slowly losing air', true, false, false],
  ['s7r', 3,
    'Wide shot of the felt restaurant tables from the start frame. ACTION: From 0 to 3 s in the foreground on the left Mongle stays at the table facing the grill plate with its eyes squeezed shut happily, bobbing gently with delight over the food, never noticing anything; meanwhile Marin tiptoes away from the table toward the counter in the background, quietly and carefully, its blank mustard-yellow card in one small hand; at 2.2 s Marin reaches the counter and lays the card on the small tray in front of Kkamong, who nods once.',
    'tiptoes away from the table toward the counter in the background, quietly and carefully',
    'sneaks away from the table toward the counter in the background, quietly and carefully', true, true, true],
  ['s8', 4,
    'Medium close shot at the counter from the start frame. ACTION: From 0 to 2 s Marin gently pats the top of Mongle\'s dome twice with one small hand while lifting its blank mustard-yellow card a little in the other hand and tilting its navy helmet warmly; from 2 to 4 s it pats Mongle\'s dome once more, slowly. Its yellow lens eyes stay plain empty matte yellow discs. Mongle sits on the terminal, slightly flattened, with small droopy eyes and a tiny pout, and slowly perks up a little at the second pat.',
    'gently pats the top of Mongle\'s dome twice with one small hand',
    'softly pats the top of Mongle\'s dome twice with one small hand', true, true, false],
  ['s9', 4,
    'Extreme close-up of Mongle on the card terminal from the start frame. ACTION: From 0 to 1.2 s Mongle, cheeks blushing pink and eyes in happy grateful arcs, tilts its whole dome forward toward the right in a small polite bow, its tiny smiling felt mouth saying a short thankful phrase; from 1.2 to 2 s it comes back upright; from 2 to 4 s its eyes open into bright round glossy beads full of determination and it puffs its dome up a little, its blank sky-blue card on top of its dome. Marin and Kkamong are not in this shot.',
    'tilts its whole dome forward toward the right in a small polite bow',
    'tips its whole dome forward toward the right in a small polite bow', true, false, false],
  ['s10', 3,
    'Wide shot of the felt restaurant tables from the start frame. ACTION: From 0 to 3 s Mongle, its blank sky-blue card lying on top of its dome, bounces away from the table toward the counter on the right side of the frame like a jelly, squashing and springing its whole round dome forward in quick small bounces, leaning forward with determination; no legs, feet or arms ever appear and its sides stay smooth and round; the empty cushions and the fresh plate of meat stay still at the table behind it.',
    'bounces away from the table toward the counter on the right side of the frame like a jelly',
    'springs away from the table toward the counter on the right side of the frame like a jelly', true, false, false],
  ['s11', 5,
    // 최종 확인(Fable 5.2) 둘 · 셋이 끝 컷 까몽의 처진 귀(강아지처럼)와 울상 몽글을 짚어 시작 그림을 새로 구웠다(12-05 11:17) — 귀는 끝까지 선 채, 눈만 반쯤 감고 한숨
    'Medium shot of the counter from the start frame. ACTION: From 0 to 0.6 s Mongle and Marin stay face to face, fierce and stubborn; at 0.6 s Mongle\'s tiny felt mouth opens wide as it shouts a short phrase, its dome leaning toward the tray, and at 1.2 s Marin answers by thrusting its blank mustard-yellow card a little further forward toward the tray; from 1.6 to 5 s they both lean toward the tray, facing each other stubbornly, while behind the counter Kkamong slowly closes its half-closed eyes and lets out a long tired sigh, its round body sagging a little; Kkamong\'s two small pointed ears stay standing up exactly as in the start frame the whole shot (they never droop or fold).',
    'slowly closes its half-closed eyes and lets out a long tired sigh',
    'slowly shuts its half-closed eyes and lets out a long tired sigh', true, true, true],
];

const plan = {
  _예산: 200,
  _배우는말: [
    { 말: '내가 낼게', 한글: '내가 낼게!', 읽기: 'нэга нэлгэ!', 뜻: 'Би төлье!', 초: 4.0, 칸: ['s2'], 음성: ['m2', 'm2b'] },
    { 말: '됐어, 넣어 둬', 한글: '됐어, 넣어 둬.', 읽기: 'дүэссө, нө-ө дүө.', 뜻: 'Зүгээр, картаа буцааж ав.', 초: 4.0, 칸: ['s3'], 음성: ['r4', 'r4b'] },
    { 말: '다음엔 네가 사', 한글: '다음엔 네가 사.', 읽기: 'да-ымэн нига са.', 뜻: 'Дараа чи дайлаарай.', 초: 3.8, 칸: ['s8'], 음성: ['r11', 'r11b'] },
    { 말: '잘 먹었어', 한글: '잘 먹었어!', 읽기: 'жал мөгөссө!', 뜻: 'Сайхан хооллолоо, баярлалаа!', 초: 3.8, 칸: ['s9'], 음성: ['m13', 'm13b'] },
  ],
};
const 지 = { 모델: 'M67 계산할때 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [id, sec, a, ak, bk, mg, marin, kk] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const 판 = 판of(id);
  if (!a.includes(ak)) throw new Error(`${id}: key가 글에 없음`);
  const text = 판 === 'b' ? a.replace(ak, bk) : a;
  const key = 판 === 'b' ? bk : ak;
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (marin ? MD : '') + (kk ? KD : '') + (mg ? MB + MM : NOM) + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: id, key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판기본, B판.length ? 'b: ' + B판.join(',') : '', (만 ? clips.filter((c) => 만.includes(c[0])) : clips).reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
