// M80 「다 이모가 아니에요」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_이모아니에요_mn_20261209/영상칸/_만들기.js [판]
// M73 「택시」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(12-09 몽글 입 규칙 — 코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_*.png를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO grin, NO open mouth, and NO nose anywhere on its smooth round white face: when it speaks or reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank white wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PP = ' The felt doll-people keep exactly the same face, hair and clothes as in the start frame in every frame; their hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no menus, no labels, no writing, no numbers anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴]
const clips = [
  ['s1', 3, 'Wide shot in the felt restaurant from the start frame. ACTION: From 0 to 1 s Mongle at the table stays seated solidly on its single continuous cream-stitched felt base with zero extra layers beneath its hem, gently bobbing its upper dome toward the auntie as it calls her; from 1 to 2 s the auntie in the red apron smiles warmly and sets the plate of yellow rolled omelette down on the table with a small tap, saying a short cheerful word; from 2 to 3 s Mongle\'s eyes curve into happy arcs and its blush grows pink.',
    'sets the plate of yellow rolled omelette down on the table with a small tap', 'puts the plate of yellow rolled omelette down on the table with a soft tap', true],
  ['s2', 3, 'Extreme close-up of Mongle from the start frame. ACTION: From 0 to 3 s Mongle\'s happy arc eyes stay curved, its blush glows pinker and its whole dome puffs up a little proudly and settles, swaying gently once from side to side with delight.',
    'its whole dome puffs up a little proudly and settles', 'its whole dome swells a little proudly and settles', true],
  ['s3', 3, 'Wide shot at the felt cafe counter from the start frame. KEY MOMENT. ACTION: From 0 to 0.8 s Mongle on the counter stretches tall toward the young part-timer with one confident bounce as it calls out; from 0.8 to 3 s the part-timer stays completely frozen, staring at Mongle with wide eyes, while the white felt milk foam keeps slowly overflowing from the silver pitcher in his hands and running down onto the counter in a growing puddle; one sweat drop slides down his forehead.',
    'stays completely frozen, staring at Mongle with wide eyes', 'stands completely frozen, staring at Mongle with wide eyes', true],
  ['s4', 3, 'Extreme close-up of the young part-timer\'s face from the start frame. ACTION: From 0 to 1.5 s he stays frozen with wide blank eyes, then his eyebrows twitch up once more and he asks a short stunned question under his breath, his stitched mouth barely moving; from 1.5 to 3 s the sweat drop slides slowly down his temple.' + NOM,
    'his eyebrows twitch up once more', 'his eyebrows lift up once more', false],
  ['s5', 3, 'Medium close shot at the cafe counter from the start frame. ACTION: From 0 to 1 s Mongle, squashed small and bowed forward, rises a little and bows its whole dome politely forward once as it speaks; from 1 to 3 s behind it the part-timer relaxes, smiles with relief and keeps wiping the counter with the felt cloth.',
    'bows its whole dome politely forward once', 'tips its whole dome politely forward once', true],
  ['s6', 3, 'Wide shot in the felt clinic from the start frame. ACTION: From 0 to 0.8 s Mongle on the stool tilts its dome curiously toward the doctor as it asks; from 0.8 to 2 s the doctor freezes in surprise and his felt stethoscope finishes slipping down and lands on the floor with a soft bounce; from 2 to 3 s he stares at Mongle, mouth a small open line.',
    'his felt stethoscope finishes slipping down and lands on the floor', 'his felt stethoscope slides the rest of the way down and lands on the floor', true],
  ['s7', 3, 'Medium close shot in the clinic from the start frame. ACTION: From 0 to 1.2 s Mongle bows its whole dome deeply forward and stays bowed as it speaks politely; from 1.2 to 3 s the doctor laughs warmly with relief and finishes hanging the felt stethoscope back around his neck with both hands.',
    'finishes hanging the felt stethoscope back around his neck', 'puts the felt stethoscope back around his neck', true],
  ['s8', 3, 'Wide shot at the felt market stall from the start frame. ACTION: From 0 to 3 s the big bearded owner keeps staring at tiny Mongle, eyebrows raised, slowly lowering the white felt radish onto the pile with a soft thud; the two stall keepers in the background lean out a little more to watch; Mongle stays tiny and very still, its eyes tiny dots, one more sweat drop appearing.',
    'slowly lowering the white felt radish onto the pile with a soft thud', 'slowly putting the white felt radish down onto the pile with a soft thud', true],
  ['s9', 3, 'Medium close shot at the market stall from the start frame. ACTION: From 0 to 1 s Mongle bounces once with pride as it calls out happily; from 1 to 3 s the bearded owner laughs a big hearty laugh, his shoulders rocking, and pats the cloth bag of orange felt tangerines sitting on top of Mongle\'s dome; Mongle\'s happy arc eyes glow.',
    'laughs a big hearty laugh, his shoulders rocking', 'laughs a big warm laugh, his shoulders rocking', true],
  ['s10', 5, 'Wide shot in Mongle\'s room at night from the start frame. ACTION: From 0 to 1 s Mongle sits upright facing the glowing phone on the desk; from 1 to 2 s it notices the shop counter behind the woman on the screen and flinches, its eyes shrinking into tiny dots; from 2 to 4 s it bows its whole dome very deeply and stiffly toward the phone and stays bowed; on the phone screen the woman behind the counter tilts her head, puzzled.',
    'bows its whole dome very deeply and stiffly toward the phone', 'bends its whole dome very deeply and stiffly toward the phone', true],
  ['s11', 3, 'Extreme close-up of the phone screen from the start frame. ACTION: From 0 to 1.5 s the Mongolian aunt stays frozen with wide eyes while the creamy milk tea keeps pouring from her felt kettle and overflowing the bowl across the counter; from 1.5 to 3 s she suddenly bursts into a big warm laugh, eyes curving into happy arcs.' + NOM,
    'the creamy milk tea keeps pouring from her felt kettle and overflowing the bowl', 'the creamy milk tea keeps flowing from her felt kettle and spilling over the bowl', false],
  ['s12', 3, 'Medium close shot in Mongle\'s room from the start frame. ACTION: From 0 to 1 s Mongle stays seated solidly on the beige cushion keeping its single smooth rounded felt dome and continuous cream dashed-stitch hem intact (no leg-like prongs, no jumping off the cushion), gently bobbing and swaying joyfully toward the phone as it calls out, small felt tears of joy at its happy arc eyes; from 1 to 3 s on the phone screen the aunt laughs and opens her arms wide toward the camera, and Mongle sways happily from side to side.',
    'gently bobbing and swaying joyfully toward the phone', 'gently bobbing and swaying happily toward the phone', true],
];
const 지시 = { 모델: 'M80 이모아니에요 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 200, _배우는말: [
  { 말: '저기요', 한글: '저기요!', 읽기: 'жогиё!', 뜻: 'Уучлаарай!', 초: 2.2, 칸: ['s5'], 음성: ['m5'] },
  { 말: '선생님', 한글: '선생님!', 읽기: 'сонсэнним!', 뜻: 'Эмч ээ! / Багш аа!', 초: 2.65, 칸: ['s7'], 음성: ['m7'] },
  { 말: '사장님', 한글: '사장님!', 읽기: 'сажанним!', 뜻: 'Дарга аа!', 초: 2.8, 칸: ['s9'], 음성: ['m9'] },
] };
for (const [id, dur, text, k1, k2, mongle] of clips) {
  const 판 = 판of(id);
  const t = (판 === 'b' ? text.replace(k1, k2) : text) + (mongle ? MB : '') + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
