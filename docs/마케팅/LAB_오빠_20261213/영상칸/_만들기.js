// E65 「오빠」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_오빠_20261213/영상칸/_만들기.js [판]
// M103 「꿀잠」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(B=s1,s3 처럼 샷만 골라도 된다).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_*.png를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO open mouth, and NO nose anywhere on its smooth round coral wool face: when it speaks or reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank coral wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body. Mongle stays sitting on top of the wooden bar stool.";
const GP = ' The felt grandpa keeps exactly the same face, white curly hair, round gold glasses, white moustache, brown knitted vest and cream apron as in the start frame; his hands stay felt doll hands with five fingers.';
const GM = ' The felt grandma keeps exactly the same face, grey bun, dusty-pink cardigan and cream apron as in the start frame; her hands stay felt doll hands with five fingers.';
const STN = ' Everything that is grey stone in the start frame stays solid grey stone and does NOT move at all for the whole shot — no breathing, no blinking, no swaying; it never turns back into colour.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no labels, no writing, no numbers anywhere. No hearts, no sparkles drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 꼬리(몽글 · 할아버지 · 할머니 · 돌)]
const clips = [
  ['s1', 3, 'Wide shot in the felt café from the start frame. ACTION: From 0 to 3 s the felt grandpa behind the counter keeps calmly pouring a thin steady stream of coffee from the cream felt kettle into the cream cup, smiling; in the foreground Mongle on the tall bar stool bounces eagerly twice in place on top of the stool (it never leaves the stool), its blush glowing pinker; at the far right the pink cardigan sleeve on the counter stays still.',
    'bounces eagerly twice in place on top of the stool (it never leaves the stool)', 'wiggles its whole dome happily side to side while staying seated on the stool', 'MG'],
  ['s2', 3, 'Close shot of the grey stone grandpa statue behind the counter from the start frame. ACTION: From 0 to 3 s the stone grandpa, the stone kettle, the stone coffee stream and the stone cup stay completely frozen; only two or three tiny grey stone crumbs roll slowly off the edge of the stone saucer onto the wooden counter.',
    'two or three tiny grey stone crumbs roll slowly', 'two or three tiny grey stone crumbs tumble slowly', 'S'],
  ['s3', 3, 'Low-angle extreme close-up from the start frame. ACTION: From 0 to 3 s Mongle in the lower left slowly tilts its whole dome further back to look up at the frozen grey stone grandpa, its light-blue felt sweat drop slides slowly down its side, and its dome squashes a little smaller in worry; the small grey stone moustache piece lies still on the counter edge.',
    'slowly tilts its whole dome further back to look up', 'gently leans its whole dome further back to look up', 'MS'],
  ['s4', 4, 'Wide shot of the café counter from the start frame. ACTION: From 0 to 1.5 s the felt grandma on the right rises up a little more from behind the wooden cash register, cups one felt hand beside her mouth and leans toward Mongle with a mischievous smile, whispering; from 1.5 to 4 s she nods twice to Mongle, eyebrows raised, and Mongle on the bar stool leans its whole dome toward her and bobs once, listening; the grey stone grandpa in the middle stays frozen.',
    'cups one felt hand beside her mouth and leans toward Mongle', 'puts one felt hand beside her mouth and leans toward Mongle', 'MWS'],
  ['s5', 3, 'Medium shot in the felt café from the start frame. ACTION: From 0 to 3 s the felt grandpa, back in full warm colour, smiles warmly with crinkled eyes and pours a thin steady stream of coffee from the cream felt kettle into the cream cup; the small grey stone crumbs lie still around him on the counter; in the foreground Mongle on the bar stool bounces upright proudly once and stays tall.',
    'pours a thin steady stream of coffee', 'keeps pouring a thin steady stream of coffee', 'MG'],
  ['s6', 3, 'Wide shot behind the café counter from the start frame. ACTION: From 0 to 3 s the felt grandma, arm linked with the grandpa, leans her head sweetly against his shoulder and sways gently once with a loving playful smile; the felt grandpa smiles bashfully with his eyes squeezed shyly, his rosy cheeks glowing a little pinker, and he ducks his head slightly; Mongle on the bar stool in the foreground stays still, watching.',
    'leans her head sweetly against his shoulder and sways gently once', 'rests her head sweetly against his shoulder and sways gently once', 'MGW'],
  ['s7', 3, 'Extreme close-up of Mongle from the start frame. ACTION: From 0 to 1 s Mongle\'s bead eyes grow even bigger and rounder; from 1 to 3 s its whole dome stretches up taller and leans forward eagerly, its pink blush glowing brighter, as if it just got an idea.',
    'its whole dome stretches up taller and leans forward eagerly', 'its whole dome rises up taller and leans forward eagerly', 'M'],
  ['s8', 3, 'Close shot of Mongle on the bar stool from the start frame. ACTION: From 0 to 3 s Mongle slowly tilts its whole dome sweetly to one side and sways gently back and forth once, its eyes soft happy arcs and its pink blush glowing, in a cute flirty pose.',
    'slowly tilts its whole dome sweetly to one side and sways gently', 'slowly leans its whole dome sweetly to one side and sways gently', 'M'],
  ['s9', 4, 'Wide shot of the café counter from the start frame. ACTION: From 0 to 4 s the grey stone grandpa and the grey stone grandma stand completely frozen side by side; in the foreground Mongle on the bar stool squashes its whole dome smaller and smaller in worry while its two light-blue felt sweat drops slide slowly down, then it shrinks back a little.',
    'squashes its whole dome smaller and smaller in worry', 'shrinks its whole dome smaller and smaller in worry', 'MS'],
];
const 지시 = { 모델: 'E65 오빠 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 200, _배우는말: [
  { 말: '사장님', 한글: '사장님!', 읽기: 'sa-jang-nim!', 뜻: 'Boss!', 초: 2.5, 칸: ['s5'], 음성: ['m6'] },
] };
for (const [id, dur, text, k1, k2, who] of clips) {
  const 판 = 판of(id);
  let t = 판 === 'b' ? text.replace(k1, k2) : text;
  if (who.includes('M')) t += MB; else t += NOM;
  if (who.includes('G')) t += GP;
  if (who.includes('W')) t += GM;
  if (who.includes('S')) t += STN;
  t += ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
