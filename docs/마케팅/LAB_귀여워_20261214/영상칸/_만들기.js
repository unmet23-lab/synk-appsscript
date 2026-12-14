// E67 「ㄱㅇㅇ = 귀여워」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_귀여워_20261214/영상칸/_만들기.js [판]
// E66 「무인」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(B=s1,s3 처럼 샷만 골라도 된다).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 메신저 칸(2 · 5 · 6 · 8칸)은 Remotion이 그리므로 여기에 없다 — 몽글 칸 다섯(s1~s5)만 Flow로 굽는다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO open mouth, and NO nose anywhere on its smooth round coral wool face: when it reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank coral wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PH = ' The big felt phone on its small wooden stand keeps exactly its shape and its plain blank glowing screen: no icons, no text, no pictures ever appear on it, and it never moves.';
const ST = ' No people, no hands anywhere. No signs, no labels, no writing, no letters, no numbers anywhere. No steam, no smoke. No hearts, no sparkles drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key]
const clips = [
  ['s1', 3, 'Wide shot of the cozy felt bedroom at night from the start frame. ACTION: From 0 to 1 s Mongle on the quilt tilts its whole dome a little to one side toward the phone, as if posing for a selfie, happy arc eyes; at 1 s the phone screen flashes a little brighter for a moment, lighting Mongle; from 1.5 to 3 s Mongle straightens up and bounces once, pleased.',
    'tilts its whole dome a little to one side toward the phone', 'leans its whole dome a little to one side toward the phone'],
  ['s2', 3, 'Extreme close-up of Mongle from the start frame, lit by the cool white glow of a phone screen. ACTION: From 0 to 3 s Mongle stays frozen stiff in shock, its bead eyes slowly growing even bigger and rounder, its whole dome shrinking back a tiny bit, the small light-blue sweat drop sliding slowly down its side; the room behind stays softly blurred and still.',
    'stays frozen stiff in shock, its bead eyes slowly growing even bigger', 'stays frozen still in shock, its bead eyes slowly growing even bigger'],
  ['s3', 3, 'Medium close shot from the start frame. ACTION: From 0 to 2 s Mongle slowly tilts its whole dome even further over to one side, as if reading something sideways in the empty air above the phone, bead eyes round and puzzled; from 2 to 3 s it holds the tilt and leans in a little closer; the empty area above stays clear.',
    'slowly tilts its whole dome even further over to one side', 'slowly leans its whole dome even further over to one side'],
  ['s4', 3, 'Wide shot of the bedroom from the start frame. ACTION: From 0 to 3 s Mongle bounces happily on the soft quilt three times, squashing down and springing up, its happy arc eyes squeezed shut and its big bright pink felt blush glowing even pinker, shy and delighted; the phone stays still on its stand.',
    'bounces happily on the soft quilt three times', 'hops happily on the soft quilt three times'],
  ['s5', 3, 'Medium shot from the side of the bed from the start frame. ACTION: From 0 to 1 s Mongle, already leaning on the big round pillow, slowly sinks deeper back into the soft pillow, overwhelmed; from 1 to 3 s it lies there squashed and still, bead eyes tiny dots, the light-blue sweat drop sliding down; the phone screen at the left edge keeps glowing.',
    'slowly sinks deeper back into the soft pillow', 'slowly melts deeper back into the soft pillow'],
];
const 지시 = { 모델: 'E67 귀여워 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 120, _배우는말: [
  { 말: '귀여워', 한글: '귀여워…?!', 읽기: 'gwi-yeo-wo', 뜻: 'so cute?!', 초: 2.4, 칸: ['s4'], 음성: ['m7'] },
] };
for (const [id, dur, text, k1, k2] of clips) {
  const 판 = 판of(id);
  let t = 판 === 'b' ? text.replace(k1, k2) : text;
  t += MB + PH + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
