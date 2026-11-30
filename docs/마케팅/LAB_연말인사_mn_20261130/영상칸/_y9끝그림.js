// M70 y9 — 첫 컷 v1 #41 「근무표가 집는 동작 없이 이미 손에 있다」를 고친다: 시작 그림 y9s(근무표 없음 · 손이 아래) → 끝 그림 y9(근무표를 든 손).
// 저장소 뿌리에서 node docs/마케팅/LAB_연말인사_mn_20261130/영상칸/_y9끝그림.js <c|d>
const fs = require('fs');
const path = require('path');
const V = __dirname;
const 판 = process.argv[2] || 'c';
const OW = ' The bakery owner is the felt woman with black bead eyes, rosy cheeks, short curly permed dark-brown wool hair, a plain white felt apron over a sage-green felt cardigan: her face, hair and clothes stay exactly the same in every frame.';
const ST = ' No signs, no screens, no writing and no numbers appear anywhere; the clipboard stays blank with only empty grid squares. Nothing is drawn over the picture. The camera does not move.';
const T = {
  c: ['whips a blank felt clipboard up from below the frame', (k) => `Extreme close-up of the owner from a low angle, from the start frame to the end frame. ACTION: From 0 to 0.7 s, her tears gone and her eyes sparkling with a sudden idea, she ${k} with both little felt hands; from 0.7 to 3 s she holds it up beside her face toward the camera, grinning wide and talking fast and cheerfully. Her cheeks stay dry. MONGLE is not in this shot.`],
  d: ['pops a blank felt clipboard up from under the counter', (k) => `Extreme close-up of the owner from a low angle, from the start frame to the end frame. ACTION: From 0 to 0.7 s, eyes suddenly bright with an idea, she ${k} with both little felt hands in one quick move; from 0.7 to 3 s she keeps it raised beside her face, beaming and talking excitedly. Her cheeks stay dry. MONGLE is not in this shot.`],
};
const [key, make] = T[판];
const 계 = JSON.parse(fs.readFileSync(path.join(V, '계획.json'), 'utf8'));
const 지 = JSON.parse(fs.readFileSync(path.join(V, '지시문.json'), 'utf8'));
계.y9 = { ...계.y9, start: 'y9s', end: 'y9', key };
const prompt = make(key) + OW + ST;
for (const c of 지.클립) if (c.id === 'y9') c.prompt = prompt;
fs.writeFileSync(path.join(V, '계획.json'), JSON.stringify(계, null, 2) + '\n');
fs.writeFileSync(path.join(V, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('y9', 판, prompt.split(key).length - 1);
