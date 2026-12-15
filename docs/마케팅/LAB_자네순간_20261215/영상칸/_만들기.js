// E74 「자! — 같은 소리, 네 순간」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_자네순간_20261215/영상칸/_만들기.js [판]
// E67 영상칸/_만들기.js 꼴. 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 수첩 · 풀이 · Z 글자는 Remotion이 그린다. 한 장면 먼저(12-15): s4 · s5부터.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO open mouth, and NO nose anywhere on its smooth round coral wool face. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PP = ' The felt people keep exactly their faces, hair, glasses and clothes from the start frame. The small coffee can keeps its plain cream band with no writing. The green chalkboard stays completely blank.';
const ST = ' No signs, no labels, no writing, no letters, no numbers anywhere. No steam, no smoke. No hearts, no sparkles, no motion lines drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key]
const clips = [
  ['s4', 3, 'Wide shot of the felt classroom from the start frame. ACTION: From 0 to 0.6 s the kind elderly professor in front of the blank chalkboard brings his two hands together in one clear cheerful clap in front of his chest and keeps smiling, as if saying "Alright, let\'s start!"; at the same moment the sleepy roommate in the mint hoodie finishes a big yawn and blinks slowly; from 0.6 to 3 s Mongle on the front-left desk stays upright, its bead eyes slowly drooping, its dome swaying very slightly as if suddenly very sleepy.',
    'brings his two hands together in one clear cheerful clap', 'claps his two hands together once, clearly and cheerfully,'],
  ['s5', 3, 'Medium close shot at desk height from the start frame. ACTION: From 0 to 0.8 s Mongle\'s drooping bead eyes close into short curved dark stitched lines; from 0.8 to 1.4 s its whole soft dome tips forward and flops face-down flat onto the wooden desk with a soft squash; from 1.4 to 3 s it lies there fast asleep, its dome rising and falling slowly with sleepy breaths; behind on the right the roommate turns his head toward Mongle with surprised round eyes.',
    'tips forward and flops face-down flat onto the wooden desk', 'tips forward and plops down flat onto the wooden desk'],
];
const 지시 = { 모델: 'E74 자 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
// 배우는 말: 5칸 교수님 「자!」(s4) — s7(몽글 「자!」)은 그 샷을 더할 때 켠다(점검이 없는 샷 이름을 막는다).
const 배우는말 = [
  { 말: '자', 한글: '자!', 읽기: 'ja!', 뜻: "Alright, let's start!", 초: 2.0, 칸: ['s4'], 음성: ['p1'] },
  ...(process.env.S7 ? [{ 말: '자', 한글: '자!', 읽기: 'ja!', 뜻: 'here you go', 초: 2.2, 칸: ['s7'], 음성: ['m9'] }] : []),
];
const 계획 = { _예산: 120, _배우는말: 배우는말 };
for (const [id, dur, text, k1, k2] of clips) {
  const 판 = 판of(id);
  let t = 판 === 'b' ? text.replace(k1, k2) : text;
  t += MB + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
