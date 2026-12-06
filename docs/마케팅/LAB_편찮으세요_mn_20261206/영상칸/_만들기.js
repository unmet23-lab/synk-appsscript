// M104 「편찮으세요」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_편찮으세요_mn_20261206/영상칸/_만들기.js [판]
// M73 「택시」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// B=s5,s8 처럼 주면 그 샷만 둘째 판(b) 글로. ONLY=s1,s2 처럼 주면 그 샷만 쓴다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다(재채기는 jolts backward).
// 시작 그림은 판/<칸>_<시분초>.png(GPT)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
// 12-06 첫 컷 판정(GPT) 「다음 칸에서 그라인더가 사라짐」 → s10을 그라인더가 보이게 다시 구움(Flow에 올린 옛 s10과 이름을 가른다)
const START = { s10: 's10v2' };
const B판 = (process.env.B || '').split(',').filter(Boolean);
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MD = " MARIN is the cooking teacher with a deep navy-blue felt diver helmet hood, two large round plain matte yellow felt lens eyes with no rings, no holes and no pupils (its face has no mouth: the two yellow discs stay plain and empty unless the start frame shows them as yellow felt flowers or happy crescents), a small oatmeal-beige felt body with small arms, small hands and short legs, and one plain cream felt apron with no pattern: it keeps exactly this look in every frame. Marin has no mouth, so when it sneezes or speaks only its whole body and helmet move.";
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows, never cartoon eyes. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem. Mongle stays on top of the honey-wood counter.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const NOM = ' MONGLE is not in this shot.';
const ST = ' The recipe card on the wall stays blank. No signs, no writing, no numbers anywhere. No pepper grains and no powder anywhere; no steam and no smoke. Nothing is drawn over the picture. The camera does not move.';
const NOG = ' No pepper grinder is visible anywhere in this shot.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴, 마린 나옴, 그라인더 숨김]
const clips = [
  ['s1', 3,
    'Wide shot of the felt kitchen classroom from the start frame. ACTION: From 0 to 0.4 s Marin behind the counter on the left stirs the pot once with the ladle while its other hand stays low behind the pot; at 0.4 s Marin sneezes: its whole body jolts backward once with its navy helmet tipping back, then it rocks forward again by 1 s; at 0.4 s Mongle on top of the counter on the right gives one startled little hop straight up in surprise and lands back on the same spot, its glossy bead eyes popping wide; from 1 to 3 s both stay still, Mongle staring at Marin with round worried eyes.',
    'its whole body jolts backward once with its navy helmet tipping back',
    'its whole body snaps backward once with its navy helmet tipping back', true, true, false],
  ['s2', 3,
    'Close-up of Mongle on top of the counter from the start frame, looking up to the left. ACTION: From 0 to 1.4 s Mongle\'s tiny felt mouth opens and closes as it asks a short worried question, its eyes round and worried, its dome steady; from 1.4 to 3 s it waits, blinking once, its single light-blue sweat drop sliding a little down its side.',
    'asks a short worried question',
    'asks a short anxious question', true, false, true],
  ['s3', 3,
    'Extreme close-up of Marin from the start frame, its helmet turned away in a huff and one small hand on its hip. ACTION: From 0 to 0.7 s Marin stays turned away, giving one small offended lift of its helmet; at 0.7 s it sneezes hard: its whole body jolts backward and its navy helmet tips far back and wobbles to one side, then rocks forward again by 1.6 s; from 1.6 to 3 s it stays turned away with its hand on its hip. Its other hand stays behind its back the whole time.',
    'its whole body jolts backward and its navy helmet tips far back',
    'its whole body snaps backward and its navy helmet tips far back', false, true, true],
  ['s4', 3,
    'Close-up of Mongle on top of the counter from the start frame, in a small polite bow. ACTION: From 0 to 0.4 s Mongle tilts its whole dome a little further forward in a small polite bow; from 0.4 to 1.8 s its tiny felt mouth asks a short polite question, eyes earnest; from 1.8 to 3 s it stays bowed a little, waiting.',
    'tilts its whole dome a little further forward in a small polite bow',
    'tips its whole dome a little further forward in a small polite bow', true, false, true],
  ['s5', 3,
    'Wide shot of the kitchen classroom from the start frame. ACTION: From 0 to 1.0 s Marin behind the counter on the left wiggles its raised small hand in an uncertain so-so gesture; at 1.0 s Marin sneezes enormously: its whole body jolts far backward, helmet tipping right back, and the small stack of three empty cream bowls on the counter hops up and clatters back down; at 1.1 s Mongle on the right is pushed by the blast and rolls backward along the top of the counter like a soft ball, turning once, and comes to rest further right by 2.2 s, a little dizzy; from 2.2 to 3 s Marin rocks forward again. Marin\'s other hand stays behind its back.',
    'rolls backward along the top of the counter like a soft ball',
    'tumbles backward along the top of the counter like a soft ball', true, true, true],
  ['s6', 5,
    'Close-up of Mongle on top of the counter from the start frame, in a deep respectful bow. ACTION: From 0 to 0.4 s Mongle lowers its whole dome a little deeper into the bow, eyes softly closed; from 0.4 to 2.2 s its tiny felt mouth says a short polite question carefully and clearly, still bowing; from 2.2 to 2.8 s it stays bowed, still; from 2.8 to 4.6 s it says the same short question again slowly and clearly; from 4.6 to 5 s it stays bowed.',
    'lowers its whole dome a little deeper into the bow',
    'sinks its whole dome a little deeper into the bow', true, false, true],
  ['s7', 3,
    'Extreme close-up of Marin from the start frame, its two lens eyes shown as two yellow felt daisy flowers and one small hand on its chest. ACTION: From 0 to 3 s Marin, deeply touched, sways its helmet gently from side to side twice, its two yellow felt flower eyes staying exactly as in the start frame, its small hand pressed softly to its chest; its other hand stays behind its back the whole time.',
    'sways its helmet gently from side to side twice',
    'rocks its helmet gently from side to side twice', false, true, true],
  ['s8', 3,
    'Close shot across the counter from the start frame: Marin on the left and the tall honey-wood pepper mill between them, Mongle on the right. ACTION: From 0 to 0.8 s Marin tilts its helmet down toward the pepper mill as if it has just realised something; from 0.8 to 2.2 s Marin lifts the pepper mill a little higher toward Mongle with a playful tilt of its helmet, as if saying a short cheerful sentence; from 0 to 3 s Mongle stays still, its glossy bead eyes wide and round in surprise, its single sweat drop sliding a little down its side. The pepper mill keeps exactly the same shape the whole time.',
    'tilts its helmet down toward the pepper mill as if it has just realised something',
    'bends its helmet down toward the pepper mill as if it has just realised something', true, true, false],
  ['s9', 3,
    'Wide shot of the kitchen classroom from the start frame: the pepper mill stands on the counter in the centre, Mongle leans toward it with squeezed eyes. ACTION: From 0 to 0.9 s Mongle leans a little closer to the pepper mill, its eyes squeezed tight; at 0.9 s Mongle sneezes enormously: its whole coral dome stretches tall and then bounces high up into the air above the counter, flipping upright again, and lands back on the counter top by 2.1 s, squashing flat for a moment and springing back round; from 0.9 s Marin on the left jolts back in surprise, both small hands raised. The pepper mill stays standing still.',
    'its whole coral dome stretches tall and then bounces high up into the air above the counter',
    'its whole coral dome stretches tall and then springs high up into the air above the counter', true, true, false],
  ['s10', 3,
    'Close-up of Marin from the start frame, bending down toward the lower right in gentle concern. ACTION: From 0 to 0.8 s Marin bends a little further down toward the lower right, its small hand reaching out softly; from 0.8 to 2.2 s it tilts its helmet to one side as if asking a short worried question; from 2.2 to 3 s it stays bent forward, waiting.',
    'bends a little further down toward the lower right, its small hand reaching out softly',
    'leans a little further down toward the lower right, its small hand reaching out softly', false, true, false],
  ['s11', 3,
    'Extreme close-up of Mongle on top of the counter from the start frame, puffed up with pride. ACTION: From 0 to 0.5 s Mongle puffs its whole dome up a little taller and rounder; from 0.5 to 2 s its tiny felt mouth says a short proud sentence with a big proud smile, its eyes big and shining; from 2 to 3 s it stays puffed up and proud, blushing.',
    'puffs its whole dome up a little taller and rounder',
    'swells its whole dome up a little taller and rounder', true, false, false],
  ['s12', 5,
    'Medium close shot across the counter from the start frame: Marin on the left is laughing, Mongle on the right sits sheepishly. ACTION: From 0 to 2.5 s Marin laughs: its whole body bobs gently up and down several times with both small hands pressed to its tummy and its helmet tipped back, its eyes staying happy yellow crescents; from 0.8 to 2.2 s Mongle\'s tiny felt mouth says a short sheepish word, its eyes glancing sideways, blushing deeper; from 2.5 to 5 s Marin keeps chuckling softly while Mongle gives one small embarrassed squash and settles. The pepper mill on the counter stays still.',
    'its whole body bobs gently up and down several times with both small hands pressed to its tummy',
    'its whole body bounces gently up and down several times with both small hands pressed to its tummy', true, true, false],
];

const 계획 = { _예산: 260, _배우는말: [
  { 말: '편찮으세요', 한글: '선생님, 편찮으세요?', 읽기: 'сонсэнним, пёнчанысэё?', 뜻: 'Багш аа, бие тань тавгүй юу?', 초: 5.0, 칸: ['s6'], 음성: ['m3', 'm3b'] },
] };
const 지시문 = { 모델: 'M104 편찮으세요 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
for (const [id, dur, body, ka, kb, 몽글, 마린, 숨김] of clips) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const 판 = 판of(id);
  const key = 판 === 'b' ? kb : ka;
  let p = body;
  if (판 === 'b') p = p.replace(ka, kb);
  if (!p.includes(key)) throw new Error(`${id}: key 구절이 글에 없음`);
  p += (마린 ? MD : '') + (몽글 ? MB + MM : NOM) + (숨김 ? NOG : '') + ST;
  지시문.클립.push({ id, prompt: p });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: START[id] || id, key };
}
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시문, null, 1) + '\n');
console.log('샷', 지시문.클립.length, '· 판', 판기본, B판.length ? `(b: ${B판.join(',')})` : '');
