// M70 이해 시험 v1 고침 — 새 샷 둘을 계획.json · 지시문.json에 더한다. 저장소 뿌리에서 node docs/마케팅/LAB_연말인사_mn_20261130/영상칸/_새컷.js <a|b>
// y8o: 넷째 말 둘째 번(잘… 부탁드립니다)을 같은 판 가깝게가 아니라 우는 사장님 얼굴 위에 얹는다(되풀이가 늘어진다 — haiku · GPT).
//      시작 y8o(앞치마로 눈물을 찍는 얼굴) → 끝 y9s(눈물을 그치고 생각이 떠오른 얼굴) — 다음 샷 y9의 시작 그림과 같다.
// y11n: 끝 새 사건을 눈 쌓인 문 앞에서 새해 새벽 빵집 안으로 — 지난 「알바 첫날」의 문 앞 끝과 같아 보임(GPT 9번).
const fs = require('fs');
const path = require('path');
const V = __dirname;
const 판 = process.argv[2] || 'a';
const OW = ' The bakery owner is the felt woman with black bead eyes, rosy cheeks, short curly permed dark-brown wool hair, a plain white felt apron over a sage-green felt cardigan: her face, hair and clothes stay exactly the same in every frame.';
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: the scalloped bottom edge of its felt hem stays resting on the counter the whole time, with nothing ever showing under it.";
const ST = ' No signs, no screens, no writing and no numbers appear anywhere. Nothing is drawn over the picture. The camera does not move.';
const ST2 = ' No signs, no screens, no writing and no numbers appear anywhere; the clipboard on the wall stays blank with only empty grid squares. Nothing is drawn over the picture. The camera does not move.';
const T = {
  y8o: {
    sec: 3, start: 'y8o', end: 'y9s', mongle: false,
    a: ['her eyes pop wide open with a sudden bright idea', (k) => `Extreme close-up of the owner from the start frame to the end frame. ACTION: From 0 to 1.2 s she keeps dabbing her happy tears with the corner of her white felt apron, eyes squeezed shut, smiling; at 1.2 s she stops, lowers the apron and ${k}; from 1.6 to 3 s her face lights up into a big open-mouthed delighted grin, her cheeks dry. MONGLE is not in this shot.`],
    b: ['her eyes snap open, shining with a brilliant idea', (k) => `Extreme close-up of the owner from the start frame to the end frame. ACTION: From 0 to 1.2 s she sniffles and wipes her eyes with the corner of her white felt apron, smiling through tears; at 1.2 s she stops mid-wipe, drops the apron, and ${k}; from 1.6 to 3 s a huge open-mouthed grin spreads over her face, her cheeks dry. MONGLE is not in this shot.`],
  },
  y11n: {
    sec: 5, start: 'y11n', mongle: true,
    a: ['nods off sleepily on the counter', (k) => `Medium-wide shot inside the cosy felt bakery at very early dawn from the start frame. ACTION: From 0 to 5 s the owner, cheerful and full of energy, slides the tray of round golden felt loaves out of the glowing felt oven and turns toward the counter with a bright smile; Mongle on the counter on the left, little white felt snowflakes on its head, ${k}, its droopy stitched-line eyes nearly shut, its small mouth mumbling slowly. Soft snow keeps falling outside the window while the sky outside turns pale blue.`],
    b: ['droops sleepily lower and lower', (k) => `Medium-wide shot inside the cosy felt bakery at very early dawn from the start frame. ACTION: From 0 to 5 s the owner, bright and bouncy, pulls the tray of round golden felt loaves from the glowing felt oven and beams toward the counter; Mongle on the counter on the left, white felt snowflakes melting on its head, ${k} and then lifts back up with a start, its stitched-line eyes heavy and nearly closed, its small mouth mumbling slowly. Snow keeps drifting down outside the window under a pale dawn sky.`],
  },
};
const 계 = JSON.parse(fs.readFileSync(path.join(V, '계획.json'), 'utf8'));
const 지 = JSON.parse(fs.readFileSync(path.join(V, '지시문.json'), 'utf8'));
for (const [id, t] of Object.entries(T)) {
  const [key, make] = t[판];
  const prompt = make(key) + OW + (t.mongle ? MB : '') + (id === 'y11n' ? ST2 : ST);
  if (/\b(shake|shaking|tremble|shudder)/i.test(prompt)) throw new Error(`${id}: 샷 글에 쓰지 않는 낱말`);
  계[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(t.sec * 3), dur: `${t.sec}초`, proj: 'omni', start: t.start, ...(t.end ? { end: t.end } : {}), key };
  const c = 지.클립.find((x) => x.id === id);
  if (c) c.prompt = prompt; else 지.클립.push({ id, prompt });
}
fs.writeFileSync(path.join(V, '계획.json'), JSON.stringify(계, null, 2) + '\n');
fs.writeFileSync(path.join(V, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('새 샷', 판, Object.keys(T).join(' '));
