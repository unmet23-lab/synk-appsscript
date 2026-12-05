// M73 「택시에서 네 마디」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_택시_mn_20261205/영상칸/_만들기.js [판]
// M67 「계산할때」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// B=s5,s8 처럼 주면 그 샷만 둘째 판(b) 글로. ONLY=s1,s2 처럼 주면 그 샷만 쓴다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
// 다시 구운 시작 그림 — s7은 12-05 장면 심사 뒤 s7v2(판/s7_191724.png)
const START = { s7: 's7v2', s12: 's12v2' };
const B판 = (process.env.B || '').split(',').filter(Boolean);
// C=s4,s7,s9 — 셋째 판(12-05 20:40 — 팔 돋음 · 흰자로 두 판이 다 걸린 샷). key 구절만 새로 바꾼다
const C판 = (process.env.C || '').split(',').filter(Boolean);
const CK = {
  s4: ['says a short happy sentence with a small proud smile', 'says a short happy sentence with a little proud smile'],
  s7: ['leans its whole dome toward the window', 'presses its whole dome toward the window'],
  s9: ['squishes gently against the back of the front seat like a jelly', 'sinks softly into the back of the front seat like dough'],
  s12: ['keeps its body still and gives one slow cheeky wink', 'keeps its body still and gives a single slow cheeky wink'],
};
const 판of = (id) => (C판.includes(id) ? 'c' : B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const KD = " KKAMONG is the small chocolate-brown fluffy felt baby dragon-bat taxi driver with two small pointed ears, one small plain navy-blue felt driver's cap sitting between its ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes and round glossy black eyes with a thin lime-green felt rim: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body. Kkamong has no horns, no teeth and no fangs. Its two small pointed ears keep exactly the same small shape and size the whole shot.";
// 12-05: s7 새 그림 두 판(b · c)에서 놀라는 순간 눈에 흰자 · 눈썹이 생겼다 — 몽글 공통 글에 눈 규칙을 앞에 둔다
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows, never cartoon eyes. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem. Mongle stays on the back seat.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const NOM = ' MONGLE is not in this shot.';
const ST = ' The taxi meter shows only a plain soft red glow: no digits, no numbers, no buttons. No signs, no license plates, no writing, no numbers anywhere. No round bokeh dots. No steam and no smoke cover anyone. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴, 까몽 나옴]
const clips = [
  ['s1', 3,
    'Wide shot inside the felt taxi at night from the start frame. ACTION: From 0 to 0.5 s Mongle, just landed on the middle of the caramel back seat, springs back up from its squashed landing into its full round dome shape with one soft bounce; from 0.5 to 3 s it settles and looks toward the driver with bright round eyes, while Kkamong in the driver\'s seat on the left, turned toward the back seat, blinks its glossy eyes twice with delight and lifts its small wings a little in excitement, with a small eager smile.',
    'springs back up from its squashed landing into its full round dome shape',
    'bounces back up from its squashed landing into its full round dome shape', true, true],
  ['s2', 5,
    'Extreme close-up of Mongle on the back seat from the start frame. ACTION: From 0 to 1.6 s Mongle\'s tiny felt mouth opens and closes as it says a short polite sentence clearly, its dome steady; from 1.6 to 2.3 s it tilts its whole dome forward in a small polite nod and comes back up; from 2.3 to 5 s it says the same short sentence again slowly and clearly, while outside the side window behind it the night street lights begin to slide past slowly as the taxi starts moving.',
    'tilts its whole dome forward in a small polite nod',
    'tips its whole dome forward in a small polite nod', true, false],
  ['s3', 3,
    'Wide shot inside the taxi from the start frame; the taxi is waiting at a red light. ACTION: From 0 to 3 s Kkamong in the driver\'s seat on the left keeps its wings resting on top of the steering wheel and its head turned halfway back toward the back seat, its small felt mouth opening and closing as it asks a short cheerful question with a big friendly smile, nodding once; Mongle on the back seat on the right looks at the driver and blinks once. The red light glow ahead stays still.',
    'asks a short cheerful question with a big friendly smile, nodding once',
    'asks a short cheerful question with a wide friendly smile, nodding once', true, true],
  // 첫 판(a) · 셋째 판(b 이름)에서 몽글에게 팔 돌기가 돋았다(통 튀기 · 부풀기가 몸짓을 불렀다) — 넷째 판은 몸을 움직이지 않고 입과 눈만
  ['s4', 5,
    'Close-up of Mongle on the back seat from the start frame. Mongle has NO arms and NO stubs: its sides stay perfectly smooth and round the whole shot, and its two eyes stay plain glossy black beads. ACTION: Mongle sits completely still on the seat the whole shot (it does not puff up, bounce, wiggle or move its body at all); from 0 to 1.5 s only its tiny felt mouth moves as it says a short happy sentence with a small proud smile; from 1.5 to 2.3 s its eyes curve into happy arcs for a moment; from 2.3 to 5 s its tiny mouth says the same short sentence again slowly, its blush getting pinker. Outside the window behind it, the night street lights slide past as soft streaks.',
    'says a short happy sentence with a small proud smile',
    'says a short happy sentence with a little proud smile', true, false],
  ['s5', 3,
    'Medium close shot of Kkamong in the driver\'s seat from the start frame. ACTION: From 0 to 3 s Kkamong keeps its happy curved eyes on the small rear-view mirror above the windshield (never on the road), lifting both small lime-green wings up and down twice in delight while its small felt mouth says a short excited compliment with a laugh; meanwhile, through the windshield ahead, the cream dormitory with the mint-green pointed roof slowly comes closer on the right side of the road as the taxi drives on smoothly.',
    'lifting both small lime-green wings up and down twice in delight',
    'raising both small lime-green wings up and down twice in delight', false, true],
  ['s6', 5,
    'Close-up of Mongle on the back seat from the start frame. ACTION: From 0 to 5 s Mongle keeps its eyes squeezed shut in shy happy curved lines, blushing pink, tilting its dome bashfully a little from side to side; its tiny felt mouth says a short shy phrase at 0.3 s and the same phrase again slowly at 2.6 s; meanwhile, right behind Mongle through the side window, the cream dormitory with the mint-green pointed roof slides past toward the left and disappears completely out of the window frame by 4 s as the taxi drives on, leaving only other dark houses in the window. Mongle never opens its eyes.',
    'slides past toward the left and disappears completely out of the window frame by 4 s',
    'glides past toward the left and disappears completely out of the window frame by 4 s', true, false],
  ['s7', 3,
    // 12-05 장면 심사 1판: 시선이 카메라를 향해 「기숙사를 보고 놀람」이 안 읽혔다 → 시작 그림 s7v2(몽글이 오른쪽 뒷유리 너머 기숙사를 본다)로 바꾸고 굳는 시간을 줄였다
    'Close-up inside the taxi from the start frame: Mongle on the left stares to the RIGHT out of the rear window at the dormitory behind. ACTION: From 0 to 0.4 s Mongle\'s glossy bead eyes pop even wider, still looking right at the window; from 0.4 to 1.2 s it leans its whole dome toward the window, its small round felt mouth saying a short surprised word; from 1.2 to 3 s it stays leaning toward the glass, blinking twice in disbelief, one light-blue sweat drop sliding down its side, while through the rear window the dormitory with the mint-green roof keeps getting smaller and farther away as the taxi drives on.',
    'leans its whole dome toward the window',
    'tilts its whole dome toward the window', true, false],
  ['s8', 3,
    'Close-up of Kkamong in the driver\'s seat from the start frame. ACTION: From 0 to 3 s Kkamong, eyes curved happily, chats on without noticing anything, its small felt mouth opening and closing as it asks another short cheerful question, tilting its head toward the back seat; its wings rest on top of the steering wheel; the night street keeps streaming past outside as the taxi drives on.',
    'chats on without noticing anything',
    'keeps chatting without noticing anything', false, true],
  ['s9', 5,
    // 첫 판(a)에서 앞좌석에 눌릴 때 몽글에게 분홍 팔이 돋았다 — 둘째 판부터 팔 없음 · 돔 전체로 눌림을 앞에 둔다
    'Extreme close-up of Mongle leaning forward from the back seat from the start frame. Mongle has NO arms and NO stubs: when it hits the seat, only its whole round dome squishes; nothing ever sticks out of its sides. ACTION: From 0 to 1.2 s Mongle shouts a short urgent sentence, its small felt mouth wide open, its whole dome leaning hard forward; at 1.2 s the taxi brakes suddenly and Mongle\'s soft dome squishes gently against the back of the front seat like a jelly; from 1.6 to 2.4 s it springs back into its full round dome shape on the back seat, a little dazed; from 2.4 to 5 s it says the same short sentence again slowly and clearly.',
    'squishes gently against the back of the front seat like a jelly',
    'squashes gently against the back of the front seat like a jelly', true, false],
  ['s10', 3,
    'Close-up of Kkamong in the driver\'s seat from the start frame; the taxi has stopped and the street outside is still. ACTION: From 0 to 1.5 s Kkamong keeps one small wing tip pressed to its forehead and laughs sheepishly, its small felt mouth saying a short embarrassed phrase; at 1.5 s its other wing tip taps the small meter box on the dashboard and the meter\'s soft red glow switches off completely; from 1.5 to 3 s it gives an apologetic little nod. Only its wing tips touch things.',
    'the meter\'s soft red glow switches off completely',
    'the meter\'s soft red glow goes completely dark', false, true],
  ['s11', 4,
    'Wide shot inside the taxi from the start frame, on the way back. ACTION: From 0 to 1 s Kkamong in the driver\'s seat on the left turns its head a little toward the back seat and its small mouth starts to open to chat again; at 1 s Mongle on the back seat on the right, wide awake and watching out of the side window, sees the dormitory with the mint-green roof appear right outside, leans toward the front and calls out a short clear sentence first, its small felt mouth wide open; from 2 to 4 s the taxi glides to a gentle stop with the dormitory right outside Mongle\'s window, and Kkamong blinks in surprise.',
    'calls out a short clear sentence first',
    'calls out a short sentence first, clearly', true, true],
  // 12-05 최종 확인(Fable 5.2) P1: 첫 s12 그림은 까몽이 뒷좌석에 앉은 것처럼 보였다 → 시작 그림 s12v2(운전석 앞 · 뒷좌석 뒤). 셋째 판까지 2초 뒤 몽글 팔 돌기 → 몽글 몸은 움직이지 않는다
  ['s12', 5,
    'Medium wide shot inside the stopped taxi from the start frame: Kkamong in the FRONT driver seat on the left, turned around over its own seat back; Mongle on the back seat on the right. Kkamong stays in the front seat the whole shot. Mongle has NO arms and NO stubs and keeps its body completely still the whole shot (no puffing, no bouncing): only its eyes and tiny mouth move. ACTION: From 0 to 1.8 s Kkamong stares at Mongle with wide shining amazed eyes and its small round felt mouth says a short admiring sentence slowly, its wings resting on its seat back; from 1.8 to 2.4 s the open eye of Mongle sparkles; from 2.4 to 4 s Mongle keeps its body still and gives one slow cheeky wink while its tiny felt mouth says a short playful phrase; from 4 to 5 s both stay still, the dormitory with the mint-green roof standing right outside the window.',
    'keeps its body still and gives one slow cheeky wink',
    'keeps its body still and gives a single slow cheeky wink', true, true],
];

const plan = {
  _예산: 200,
  _배우는말: [
    { 말: '기숙사로 가 주세요', 한글: '기숙사로 가 주세요.', 읽기: 'гисуксаро га жусэё.', 뜻: 'Дотуур байр луу явъя.', 초: 4.2, 칸: ['s2'], 음성: ['m2', 'm2b'] },
    { 말: '몽골에서 왔어요', 한글: '몽골에서 왔어요!', 읽기: 'монгорэсо вассоё!', 뜻: 'Би Монголоос ирсэн!', 초: 4.2, 칸: ['s4'], 음성: ['m5', 'm5b'] },
    { 말: '아직 잘 못해요', 한글: '아직 잘 못해요~', 읽기: 'ажиг жал мотэё~', 뜻: 'Одоохондоо сайн чадахгүй ээ~', 초: 4.2, 칸: ['s6'], 음성: ['m8', 'm8b'] },
    { 말: '여기서 세워 주세요', 한글: '여기서 세워 주세요!', 읽기: 'ёгисо сэвө жусэё!', 뜻: 'Энд зогсоорой!', 초: 4.2, 칸: ['s9'], 음성: ['m12', 'm12b'] },
  ],
};
const 지 = { 모델: 'M73 택시 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [id, sec, a, ak, bk, mg, kk] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const 판 = 판of(id);
  if (!a.includes(ak)) throw new Error(`${id}: key가 글에 없음`);
  const text = 판 === 'c' ? a.replace(CK[id][0], CK[id][1]) : 판 === 'b' ? a.replace(ak, bk) : a;
  const key = 판 === 'c' ? CK[id][1] : 판 === 'b' ? bk : ak;
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (kk ? KD : '') + (mg ? MB + MM : NOM) + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: START[id] || id, key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판기본, B판.length ? 'b: ' + B판.join(',') : '', (만 ? clips.filter((c) => 만.includes(c[0])) : clips).reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
