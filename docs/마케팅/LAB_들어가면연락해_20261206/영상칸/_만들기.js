// E61 「들어가면 연락해」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_들어가면연락해_20261206/영상칸/_만들기.js [판]
// M73 「택시」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// B=s5,s8 처럼 주면 그 샷만 둘째 판(b) 글로. ONLY=s1,s2 처럼 주면 그 샷만 쓴다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
// 12-06 최종 확인(Fable 5.2) P2 「11칸에서 폰이 사라짐」 → 시작 그림 s10v2(폰이 앞에 보임)
const START = { s10: 's10v2' };
const B판 = (process.env.B || '').split(',').filter(Boolean);
const C판 = (process.env.C || '').split(',').filter(Boolean);
const CK = {};
const 판of = (id) => (C판.includes(id) ? 'c' : B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const KD = " KKAMONG is the small chocolate-brown fluffy felt baby dragon-bat with two small pointed ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes and round glossy black eyes with a thin lime-green felt rim, wearing one small plain beige felt trench coat: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body. Kkamong has no horns, no teeth and no fangs.";
const RD = " MARIN is the felt mascot with a deep navy-blue wool diver helmet hood, two large round plain sunny-yellow matte felt lens eyes (solid yellow discs, no pupils, no rings), an oatmeal-beige felt body with small felt arms and legs and a beige crossbody felt pouch with one tiny white felt daisy: it keeps exactly this look in every frame. Marin's yellow lens eyes may curve or widen to show feelings but never get pupils or rings. Its phone is in a plain mint-green felt case with a blank glowing screen.";
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows, never cartoon eyes. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const NOM = ' MONGLE is not in this shot.';
const ST = ' Phone and TV screens show only a plain soft blank glow: no text, no icons, no pictures. No signs, no writing, no numbers anywhere. No round bokeh dots, no tactile paving, no hand-straps. No steam and no smoke cover anyone. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴, 까몽 나옴, 마린 나옴]
const clips = [
  ['s1', 3,
    'Wide shot of the rainy felt alley at night from the start frame (a scene inside a TV drama). ACTION: From 0 to 0.4 s Kkamong in its beige trench coat lifts its head toward the camera; from 0.4 to 2.2 s it flings both small lime-green wings wide open and calls out one short heartfelt word with all its heart, its small round felt mouth wide open, its eyebrows lifted in longing (pleading and romantic, never angry); from 2.2 to 3 s it holds the pose, wings spread, gazing ahead. Thin silvery wool-thread rain keeps falling straight down the whole shot and the streetlamp glow stays still.',
    'flings both small lime-green wings wide open',
    'spreads both small lime-green wings wide open', false, true, false],
  ['s2', 3,
    'Extreme close-up of Mongle on the mustard sofa in the dark dorm room from the start frame, lit by the cool blue glow of a TV just out of frame. ACTION: From 0 to 0.6 s Mongle\'s tiny felt mouth opens in a delighted squeal; from 0.6 to 3 s its whole soft dome slowly melts and sags sideways like warm jelly, its eyes curved into dreamy happy arcs, its pink blush growing. The blue TV glow flickers softly on its face.',
    'slowly melts and sags sideways like warm jelly',
    'slowly sinks and droops sideways like warm jelly', true, false, false],
  ['s3', 3,
    'Wide shot at the subway station entrance at night from the start frame. ACTION: From 0 to 3 s Mongle on the left looks up at Marin with hopeful sparkling eyes and rocks its whole dome gently back and forth once, as if its heart is pounding; Marin on the right stands calmly holding its mint-green phone at its side, looking down at Mongle, and tilts its helmet a little. The round soft-green lamp above the entrance glows steadily.',
    'rocks its whole dome gently back and forth once, as if its heart is pounding',
    'sways its whole dome gently back and forth once, as if its heart is pounding', true, false, true],
  ['s4', 5,
    'Close shot of Marin alone at the station from the start frame, seen slightly from below. ACTION: From 0 to 1.6 s Marin raises one small hand and gives two light, casual little waves while saying a short easy sentence, its yellow lens eyes curved in a calm friendly smile; from 1.6 to 2.4 s it lowers its hand and nods once; from 2.4 to 5 s it says the same short sentence again slowly, relaxed and matter-of-fact, holding its mint-green phone in the other hand. Nothing dramatic happens.',
    'gives two light, casual little waves',
    'gives two small, casual little waves', false, false, true],
  ['s5', 3,
    'Extreme close-up of Mongle alone at the station from the start frame. ACTION: From 0 to 0.8 s Mongle stays frozen, its small flat eyes blinking once slowly; from 0.8 to 2 s its tiny felt mouth says a short flat word; from 2 to 3 s its whole dome sags down a little lower, deflated. The soft-green lamp glows behind it.',
    'its whole dome sags down a little lower, deflated',
    'its whole dome sinks down a little lower, deflated', true, false, false],
  ['s6', 3,
    'Wide shot at the station at night from the start frame. ACTION: From 0 to 3 s in the background Marin keeps trotting away down the street with its back to the camera, lifting one small hand in a quick wave without looking back, getting smaller; in the foreground Mongle stays alone at the top of the stairs, small and droopy, watching; one dry orange felt leaf drifts slowly through the air from right to left between them. Mongle\'s tiny felt mouth says a short sad word at 1.5 s.',
    'one dry orange felt leaf drifts slowly through the air from right to left',
    'one dry orange felt leaf floats slowly through the air from right to left', true, false, true],
  ['s7', 3,
    'Close shot in the empty night subway car from the start frame. ACTION: From 0 to 1 s Mongle on the light-blue bench looks down at the dark phone lying beside it; from 1 to 1.6 s nothing happens on the dark screen; from 1.6 to 3 s Mongle lets out a long sigh, its whole dome slumping lower, its droopy eyes half-closing. Outside the dark window behind it, soft streaks of passing light keep sliding by as the train moves. The phone screen stays completely dark the whole shot.',
    'lets out a long sigh, its whole dome slumping lower',
    'lets out a long sigh, its whole dome drooping lower', true, false, false],
  ['s8', 3,
    'Wide shot of the dorm room at night from the start frame. ACTION: From 0 to 0.5 s Mongle settles on the bed with a small soft bounce; at 0.5 s the coral-case phone lying on the blanket beside it buzzes (it jiggles a little on the blanket) and its screen glows bright soft blank white; from 0.8 to 3 s Mongle turns its whole dome toward the glowing phone in surprise, its bead eyes widening. The open door on the left stays still.',
    'buzzes (it jiggles a little on the blanket)',
    'buzzes (it hops a little on the blanket)', true, false, false],
  ['s9', 3,
    'Extreme close-up from the start frame: the glowing coral-case phone in the lower foreground on the blanket, and Mongle\'s coral dome and big round glossy black bead eyes just behind it. ACTION: From 0 to 1 s Mongle rises up a little higher over the phone, peeking down at the glowing screen; from 1 to 3 s its tiny felt mouth reads out a short question, its bead eyes round and curious, the white glow lighting its face from below. The screen stays blank white.',
    'rises up a little higher over the phone',
    'lifts up a little higher over the phone', true, false, false],
  ['s10', 3,
    'Close-up of Mongle on the bed from the start frame, the phone\'s glow lighting its face from below. ACTION: From 0 to 0.8 s Mongle\'s eyes go wide; from 0.8 to 2 s a deep pink blush spreads across both sides of its dome and its tiny felt mouth slowly says a short question again; from 2 to 3 s its dome lifts up a little as if its heart just jumped, and its eyes soften.',
    'a deep pink blush spreads across both sides of its dome',
    'a deep pink blush blooms across both sides of its dome', true, false, false],
  ['s11', 3,
    'Extreme close-up of Mongle on the sky-blue blanket from the start frame, the glowing phone in front of it. ACTION: From 0 to 3 s Mongle melts with happiness, its whole soft dome slowly sagging sideways like warm jelly, its eyes curved into dreamy happy arcs, its blush growing, its tiny felt mouth whispering a short happy phrase at 0.8 s. The phone screen stays blank white.',
    'its whole soft dome slowly sagging sideways like warm jelly',
    'its whole soft dome slowly drooping sideways like warm jelly', true, false, false],
  ['s12', 3,
    'Medium shot of Mongle and the phone on the blanket from the start frame. ACTION: From 0 to 0.6 s Mongle bounces its whole dome forward and presses gently down onto the phone screen; from 0.6 to 1.8 s its tiny felt mouth shouts a short happy phrase, its eyes squeezed into excited happy arcs; at 1.8 s it springs back up off the phone, beaming, and the screen glows a little brighter for a moment. Mongle\'s body never grows arms; it presses only with its whole dome.',
    'bounces its whole dome forward and presses gently down onto the phone screen',
    'tips its whole dome forward and presses gently down onto the phone screen', true, false, false],
  ['s13', 5,
    'Medium close shot of Marin in its bed at night from the start frame, holding its mint-green phone up in both small hands. ACTION: From 0 to 0.6 s Marin reads the screen; at 0.6 s its big yellow lens eyes go wide and round in surprise; from 0.8 to 2 s a soft pink blush appears under its helmet window and it shyly pulls the edge of the fluffy cream blanket up toward its helmet with one small hand; from 2 to 5 s it peeks over the blanket at the phone, gives one small happy nod and says a short shy sentence. Warm bedside lamp glow.',
    'shyly pulls the edge of the fluffy cream blanket up toward its helmet',
    'shyly tugs the edge of the fluffy cream blanket up toward its helmet', false, false, true],
];

const plan = {
  _예산: 200,
  _배우는말: [
    { 말: '들어가면 연락해', 한글: '들어가면 연락해.', 읽기: 'deureogamyeon yeollakhae', 뜻: 'Text me when you get home.', 초: 4.6, 칸: ['s4'], 음성: ['r1', 'r1b'] },
    { 말: '도착했어', 한글: '도착했어?', 읽기: 'dochakhaesseo?', 뜻: 'Did you get home?', 초: 4.4, 칸: ['s9', 's10'], 음성: ['m5', 'm5b'] },
  ],
};
const 지 = { 모델: 'E61 들어가면 연락해 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [id, sec, a, ak, bk, mg, kk, mr] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const 판 = 판of(id);
  if (!a.includes(ak)) throw new Error(`${id}: key가 글에 없음`);
  const text = 판 === 'c' ? a.replace(CK[id][0], CK[id][1]) : 판 === 'b' ? a.replace(ak, bk) : a;
  const key = 판 === 'c' ? CK[id][1] : 판 === 'b' ? bk : ak;
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (kk ? KD : '') + (mr ? RD : '') + (mg ? MB + MM : NOM) + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: START[id] || id, key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판기본, B판.length ? 'b: ' + B판.join(',') : '', (만 ? clips.filter((c) => 만.includes(c[0])) : clips).reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
