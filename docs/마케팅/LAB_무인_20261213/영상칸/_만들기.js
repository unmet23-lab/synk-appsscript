// E66 「무인」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_무인_20261213/영상칸/_만들기.js [판]
// E65 「오빠」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(B=s1,s3 처럼 샷만 골라도 된다).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO open mouth, and NO nose anywhere on its smooth round coral wool face: when it speaks or reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank coral wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const CAM = ' The round white felt CCTV camera keeps exactly its shape: one round black lens, a tiny red light, no face, no eyes; it only turns or tilts on its small wall arm as written.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No people, no hands, no staff anywhere. No signs, no labels, no writing, no numbers anywhere; the sign board and kiosk screen stay blank. No steam, no smoke. No hearts, no sparkles drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 꼬리(M 몽글 · C 카메라)]
const clips = [
  ['s1', 3, 'Wide night shot of the felt alley in front of the glowing little shop from the start frame. ACTION: From 0 to 3 s Mongle on the pavement in front of the glass door squashes its whole dome lower and lower twice, as if its tummy is rumbling, its tired bead eyes drooping; the warm light of the shop glows steadily.',
    'squashes its whole dome lower and lower twice', 'sinks its whole dome lower and lower twice', 'M'],
  ['s2', 3, 'Medium shot just inside the empty shop from the start frame. ACTION: From 0 to 3 s Mongle in the lower-left foreground slowly turns its whole dome left and then right, looking around the empty shop, bead eyes round and curious, and leans forward once; nothing else moves, nobody comes.',
    'slowly turns its whole dome left and then right', 'slowly swivels its whole dome left and then right', 'MC'],
  ['s3', 3, 'Extreme close-up of Mongle from the start frame. ACTION: From 0 to 3 s Mongle stretches its whole dome up taller and leans back as if calling out loudly, holds it, then sags back down a little, its sweat drop sliding slowly down; the empty shop behind stays still.',
    'stretches its whole dome up taller and leans back', 'rises its whole dome up taller and leans back', 'M'],
  ['s4', 3, 'Wide shot of the empty shop from the start frame. ACTION: From 0 to 1.5 s the round white CCTV camera in the upper right corner slowly turns on its wall arm until its lens points straight at Mongle, its tiny red light glowing; from 1.5 to 3 s Mongle on the floor freezes and squashes even flatter, bead eyes tiny dots.',
    'slowly turns on its wall arm until its lens points straight at Mongle', 'slowly swivels on its wall arm until its lens points straight at Mongle', 'MC'],
  ['s5', 3, 'Low-angle close shot from the start frame. ACTION: From 0 to 3 s Mongle in the lower-left foreground slowly tilts its whole dome further back, looking up from the CCTV camera to the blank wooden sign next to it, its bead eyes growing rounder; the camera and the sign stay still.',
    'slowly tilts its whole dome further back', 'gently leans its whole dome further back', 'MC'],
  ['s6', 3, 'Medium shot at the counter from the start frame. ACTION: From 0 to 1 s Mongle sits beside the white kiosk with relieved happy arc eyes; from 1 to 2 s it presses the big round green kiosk button once with the side of its whole soft dome, squashing gently against it, and the blank pale-blue screen glows a little brighter; from 2 to 3 s it bounces back upright. In the blurred background the round CCTV camera slowly turns to follow Mongle.',
    'presses the big round green kiosk button once with the side of its whole soft dome', 'bumps the big round green kiosk button once with the side of its whole soft dome', 'MC'],
  ['s7', 3, 'Extreme close-up of the silver ramen cooker from the start frame. ACTION: From 0 to 1.5 s clear water pours steadily from the short tap spout into the cream paper bowl; from 1 to 3 s the curly felt noodles bubble with round felt bubbles rising and popping gently; Mongle at the lower-left edge bounces once with joy, bead eyes shining. In the blurred background the CCTV camera tilts its lens down a little toward the bowl.',
    'clear water pours steadily from the short tap spout into the cream paper bowl', 'clear water flows steadily from the short tap spout into the cream paper bowl', 'MC'],
  ['s8', 3, 'Wide shot of the counter from the start frame. ACTION: From 0 to 1 s Mongle in front of the ramen cooker tips its whole dome far forward in a deep polite bow; from 1 to 2 s it holds the bow; from 2 to 3 s it rises slowly back up, eyes gentle curved lines, pink blush; the CCTV camera in the upper right stays still.',
    'tips its whole dome far forward in a deep polite bow', 'bends its whole dome far forward in a deep polite bow', 'MC'],
  ['s9', 3, 'Close shot of the round white felt CCTV camera on its wall arm from the start frame. ACTION: From 0 to 1.5 s the camera slowly tilts its whole round body far down on its wall arm, like a deep polite bow, its tiny red light glowing; from 1.5 to 3 s it slowly rises back up to face forward.',
    'slowly tilts its whole round body far down on its wall arm, like a deep polite bow', 'slowly dips its whole round body far down on its wall arm, like a deep polite bow', 'C'],
  ['s10', 3, 'Extreme close-up of Mongle from the start frame. ACTION: From 0 to 3 s Mongle stays tilted back looking up toward the upper right, its bead eyes huge and round, its whole dome shrinking a little smaller in surprise while its light-blue sweat drop slides slowly down.',
    'its whole dome shrinking a little smaller in surprise', 'its whole dome squashing a little smaller in surprise', 'M'],
];
const 지시 = { 모델: 'E66 무인 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 200, _배우는말: [
  { 말: '무인', 한글: '무인', 읽기: 'mu-in', 뜻: 'no staff', 초: 2.3, 칸: ['s5'], 음성: ['m5'] },
  { 말: '감사합니다', 한글: '감사합니다!', 읽기: 'gam-sa-ham-ni-da!', 뜻: 'Thank you!', 초: 2.6, 칸: ['s8'], 음성: ['m8'] },
] };
for (const [id, dur, text, k1, k2, who] of clips) {
  const 판 = 판of(id);
  let t = 판 === 'b' ? text.replace(k1, k2) : text;
  if (who.includes('M')) t += MB; else t += NOM;
  if (who.includes('C')) t += CAM;
  t += ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
