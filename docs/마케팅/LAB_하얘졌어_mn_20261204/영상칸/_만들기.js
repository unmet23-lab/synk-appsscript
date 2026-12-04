// M100 「떨릴 때 세 마디 — 머릿속이 하얘졌어」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_하얘졌어_mn_20261204/영상칸/_만들기.js [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT · 941×1672)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다. ONLY=c5,c6,c7 처럼 주면 그 샷만 쓴다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
// B=c5,c8 처럼 주면 그 샷만 둘째 판(b) 글로 — 접수된 뒤 막힌 판은 같은 key로 다시 못 낸다(12-04 c5 · unmet23 「비정상적인 활동」)
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MD = " MARIN is the felt examiner with a deep navy-blue felt diver helmet hood, two large round plain matte yellow felt lens eyes with no rings, no holes and no pupils (its face has no mouth: the two yellow discs stay plain and empty), a small oatmeal-beige felt body with small arms and hands, and one plain cream felt clipboard with a blank cream sheet with nothing written on it: it keeps exactly this look in every frame.";
const KD = " KKAMONG is the small chocolate-brown fluffy felt baby dragon-bat with two pointed ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes and round glossy black eyes with a thin lime-green felt rim: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body.";
const KW = " KKAMONG here is the same small baby dragon-bat (two pointed ears, small bat wings, a curled spiky tail, round glossy black eyes) but its whole body, ears, wings and tail are pure snow-white wool, and it stays pure snow-white in every frame. Kkamong has NO arms and NO hands, ever.";
const MBB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and the scalloped bottom edge of its felt hem rests on the honey-wood bench, with nothing ever showing under it.";
const MBS = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and the scalloped bottom edge of its felt hem rests on the round honey-wood stool, with nothing ever showing under it.";
const MBF = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem.";
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const ST = ' The wooden door stays plain: no sign, no number, no window in it. No signs, no screens, no writing, no numbers and no clock faces anywhere. No sweat beads and no droplets on any surface, only the one felt sweat drop where the start frame shows it. Nothing is drawn over the picture. The camera does not move.';
const CC = ' Exception for this shot only: Mongle\'s wool colour changes exactly as written in ACTION; everything else keeps its shape, size and colour.';
const KC = ' Exception for this shot only: Kkamong\'s wool colour changes exactly as written in ACTION; everything else keeps its shape, size and colour. Kkamong has no horns, no spikes on its head, no teeth and no fangs.';

// [칸, 길이(초), a 글, a key, b 글, b key, 몽글 몸 규칙, 마린, 까몽(KD · KW · ''), 색 바뀜]
const clips = [
  ['c1', 3,
    'Wide shot of the felt hallway from the start frame. ACTION: From 0 to 0.9 s Mongle, sitting small on the bench right beside the closed door, glances sideways at the door with small nervous eyes; at 0.9 s the closed wooden door gives one sudden small rattle in its frame, and Mongle springs straight up off the bench in fright, its whole dome stretching tall, then drops back onto the same spot by 1.6 s, squashing flat for a moment; from 1.6 to 3 s it stays low with its eyes fixed wide on the door. At 0.9 s Kkamong, at the far left end of the bench, flinches too, its pointed ears shooting up, then slowly lowering again.',
    'springs straight up off the bench in fright',
    'Wide shot of the felt hallway from the start frame. ACTION: From 0 to 0.9 s Mongle, sitting small on the bench right beside the closed door, peeks sideways at the door with small nervous eyes; at 0.9 s the closed wooden door gives one sudden small rattle in its frame, and Mongle hops straight up off the bench in fright, its whole dome stretching tall, then lands back on the same spot by 1.6 s, squashing flat for a moment; from 1.6 to 3 s it stays low with its eyes fixed wide on the door. At 0.9 s Kkamong, at the far left end of the bench, startles too, its pointed ears shooting up, then slowly lowering again.',
    'hops straight up off the bench in fright', MBB, false, KD, false],
  ['c2', 4,
    'Close-up of Mongle on the bench from the start frame. ACTION: From 0 to 4 s Mongle stays squashed low and flat on the bench, its small glossy bead eyes darting left and right; its tiny wavy felt mouth moves as it says a few small worried words at 0.3 s and again slowly at 2.1 s; the single light-blue felt sweat drop slowly slides down the side of its dome. Marin and Kkamong are not in this shot.',
    'its small glossy bead eyes darting left and right',
    'Close-up of Mongle on the bench from the start frame. ACTION: From 0 to 4 s Mongle stays squashed low and flat on the bench, its small glossy bead eyes glancing nervously from side to side; its tiny wavy felt mouth moves as it says a few small worried words at 0.3 s and again slowly at 2.1 s; the single light-blue felt sweat drop slowly slides down the side of its dome. Marin and Kkamong are not in this shot.',
    'its small glossy bead eyes glancing nervously from side to side', MBB, false, '', false],
  ['c3', 3,
    'Medium shot in the hallway from the start frame. ACTION: From 0 to 1.5 s Marin, leaning out of the open doorway on the right, waves its small free hand toward Mongle in a friendly come-in gesture and tilts its navy helmet as it calls out a few cheerful words, the blank clipboard held against its chest; at 0.4 s Mongle in the left foreground stretches tall in alarm, eyes wide; from 1.5 to 3 s Mongle shrinks slowly back down while, further back on the bench, Kkamong cranes its neck higher to peek at the open door.',
    'waves its small free hand toward Mongle in a friendly come-in gesture',
    'Medium shot in the hallway from the start frame. ACTION: From 0 to 1.5 s Marin, leaning out of the open doorway on the right, beckons Mongle in with a friendly wave of its small free hand and tilts its navy helmet as it calls out a few cheerful words, the blank clipboard held against its chest; at 0.4 s Mongle in the left foreground stretches tall in alarm, eyes wide; from 1.5 to 3 s Mongle shrinks slowly back down while, further back on the bench, Kkamong cranes its neck higher to peek at the open door.',
    'beckons Mongle in with a friendly wave of its small free hand', MBB, true, KD, false],
  ['c4', 5,
    'Extreme close-up of Mongle from the start frame. ACTION: At 0.4 s, 1.3 s, 2.2 s and 3.1 s Mongle\'s whole soft dome swells a little rounder in one quick heartbeat pulse and shrinks back each time, like a heart thumping; its glossy bead eyes stay wide and round, its small round felt mouth opening and closing as it says a few panicked words at 0.3 s and again slowly at 2.1 s; the pink blush deepens. Marin and Kkamong are not in this shot.',
    'swells a little rounder in one quick heartbeat pulse',
    'Extreme close-up of Mongle from the start frame. ACTION: At 0.4 s, 1.3 s, 2.2 s and 3.1 s Mongle\'s whole soft dome puffs out clearly bigger, about one and a quarter times its size, in one quick heartbeat throb, then snaps back to its normal size each time, like a big heart thumping; its glossy bead eyes stay wide and round, its small round felt mouth opening and closing as it says a few panicked words at 0.3 s and again slowly at 2.1 s; the pink blush deepens. Marin and Kkamong are not in this shot.',
    'puffs out clearly bigger, about one and a quarter times its size', MBB, false, '', false],
  ['c5', 3,
    'Wide side view of the felt test room from the start frame. ACTION: From 0 to 1.6 s Marin, behind the desk on the right, lifts the blank clipboard a little higher and tilts its navy helmet kindly toward Mongle as it asks a short friendly question, its small hand gesturing once; on the left Mongle on the round stool sits stiff and slowly stretches taller with tension; from 1.6 to 3 s both wait. At the narrow gap of the door on the left edge, Kkamong\'s pointed ear twitches once and its peeking eye stays fixed on Mongle.',
    'lifts the blank clipboard a little higher and tilts its navy helmet kindly',
    'Wide side view of the felt test room from the start frame. ACTION: From 0 to 1.6 s Marin, behind the desk on the right, raises the blank clipboard a little and leans its navy helmet kindly toward Mongle as it asks a short friendly question, its small hand gesturing once; on the left Mongle on the round stool sits stiff and slowly stretches taller with tension; from 1.6 to 3 s both wait. At the narrow gap of the door on the left edge, Kkamong\'s pointed ear twitches once and its peeking eye stays fixed on Mongle.',
    'raises the blank clipboard a little and leans its navy helmet kindly', MBS, true, KD, false],
  ['c6', 3,
    'Extreme close-up of Mongle from the start frame; the last frame is the given end frame. ACTION: From 0 to 0.5 s Mongle stays frozen completely stiff, eyes wide and still; from 0.5 to 2.3 s its coral-pink wool drains to pure snow-white like a colour washing away, starting at the very top of its dome and sweeping steadily down to its scalloped hem, exactly as in the end frame; from 2.3 to 3 s it stays white and frozen. Its shape, size, eyes and tiny flat mouth never change. Marin and Kkamong are not in this shot.',
    'drains to pure snow-white like a colour washing away',
    'Extreme close-up of Mongle from the start frame; the last frame is the given end frame. ACTION: From 0 to 0.5 s Mongle stays frozen completely stiff, eyes wide and still; from 0.5 to 2.3 s its coral-pink wool fades to pure snow-white like colour draining out of it, beginning at the very top of its dome and sweeping steadily down to its scalloped hem, exactly as in the end frame; from 2.3 to 3 s it stays white and frozen. Its shape, size, eyes and tiny flat mouth never change. Marin and Kkamong are not in this shot.',
    'fades to pure snow-white like colour draining out of it', MBS, false, '', true],
  ['c7', 5,
    'Medium close shot of the pure snow-white Mongle on the round stool from the start frame. ACTION: From 0 to 1.6 s white Mongle slowly tips over to one side, dazed, its small blank bead eyes drifting, its tiny felt mouth opening a little as it mumbles a few weak words; from 1.6 to 2.4 s it wobbles slowly back upright; from 2.4 to 4 s it mumbles the same words again slowly, staring at nothing. Mongle stays pure snow-white the whole shot. Marin and Kkamong are not in this shot.',
    'slowly tips over to one side, dazed',
    'Medium close shot of the pure snow-white Mongle on the round stool from the start frame. ACTION: From 0 to 1.6 s white Mongle slowly leans over to one side in a blank daze, its small bead eyes drifting, its tiny felt mouth opening a little as it mumbles a few weak words; from 1.6 to 2.4 s it wobbles slowly back upright; from 2.4 to 4 s it mumbles the same words again slowly, staring at nothing. Mongle stays pure snow-white the whole shot. Marin and Kkamong are not in this shot.',
    'slowly leans over to one side in a blank daze', MBS, false, '', false],
  ['c8', 3,
    'Medium shot of Marin at the desk from the start frame. ACTION: From 0 to 1 s Marin lays the blank clipboard flat on the desk with one small hand; from 1 to 3 s it raises its other small hand in a calm, gentle take-your-time gesture, moving it slowly down twice, and tilts its navy helmet kindly to one side as it says a few soft words. Its yellow lens eyes stay plain empty matte yellow discs. Mongle and Kkamong are not in this shot.',
    'raises its other small hand in a calm, gentle take-your-time gesture',
    'Medium shot of Marin at the desk from the start frame. ACTION: From 0 to 1 s Marin sets the blank clipboard down flat on the desk with one small hand; from 1 to 3 s it lifts its other small hand in a calm, soothing take-your-time gesture, lowering it slowly twice, and tilts its navy helmet kindly to one side as it says a few soft words. Its yellow lens eyes stay plain empty matte yellow discs. Mongle and Kkamong are not in this shot.',
    'lifts its other small hand in a calm, soothing take-your-time gesture', '', true, '', false],
  ['c9', 3,
    'Extreme close-up of Mongle from the start frame; the last frame is the given end frame. ACTION: From 0 to 1.2 s warm coral-pink colour flows back into Mongle\'s white wool, rising steadily from its scalloped hem up to the top of its dome; from 1.2 to 3 s Mongle, coral-pink again, stretches up a little taller and beams, its eyes curving into happy arcs and its wide open happy felt smile moving as it says a few bright confident words, pink blush appearing, exactly as in the end frame. Marin and Kkamong are not in this shot.',
    'warm coral-pink colour flows back into Mongle\'s white wool',
    'Extreme close-up of Mongle from the start frame; the last frame is the given end frame. ACTION: From 0 to 1.2 s warm coral-pink colour seeps back into Mongle\'s white wool, rising steadily from its scalloped hem up to the top of its dome; from 1.2 to 3 s Mongle, coral-pink again, stretches up a little taller and beams, its eyes curving into happy arcs and its wide open happy felt smile moving as it says a few bright confident words, pink blush appearing, exactly as in the end frame. Marin and Kkamong are not in this shot.',
    'warm coral-pink colour seeps back into Mongle\'s white wool', MBS, false, '', true],
  // 이해 시험 v1 둘이 「끝의 하얀 용이 아까 그 갈색 용인지 · 왜 하얘졌는지」 — 문틈으로 지켜보던 까몽이 자기 차례를 앞두고 새하얗게 질리는 샷(12-04)
  ['k1', 3,
    'Close-up of the door gap from the start frame; the last frame is the given end frame. ACTION: From 0 to 0.6 s Kkamong peeks through the narrow door gap, frozen, staring wide-eyed into the room; from 0.6 to 2.2 s its chocolate-brown wool turns pure snow-white as the colour slips away from the tips of its ears down over its whole head, exactly as in the end frame; from 2.2 to 3 s it stays white and frozen. Its shape, eyes and tiny closed mouth never change. Mongle and Marin are not in this shot.',
    'chocolate-brown wool turns pure snow-white as the colour slips away from the tips of its ears',
    'Close-up of the door gap from the start frame; the last frame is the given end frame. ACTION: From 0 to 0.6 s Kkamong peeks through the narrow door gap, frozen, staring wide-eyed into the room; from 0.6 to 2.2 s its chocolate-brown wool goes pure snow-white as the colour seeps away from the tips of its ears down over its whole head, exactly as in the end frame; from 2.2 to 3 s it stays white and frozen. Its shape, eyes and tiny closed mouth never change. Mongle and Marin are not in this shot.',
    'chocolate-brown wool goes pure snow-white as the colour seeps away from the tips of its ears', '', false, KD, 'k'],
  ['c10', 4,
    'Wide shot of the felt hallway from the start frame. ACTION: From 0 to 1.2 s Mongle, coral-pink, bounces happily once on the floor in front of the open door; at 1.2 s it notices the bench and stops, its happy arc eyes opening into round surprised bead eyes, and its tiny felt mouth says a few small words at 1.6 s; Kkamong on the bench, pure snow-white all over, sits stiff and frozen with its white wings clamped to its sides, then from 2.2 s slowly turns its head toward Mongle with small blank eyes, its tiny mouth moving weakly as it mumbles a few words.',
    'its happy arc eyes opening into round surprised bead eyes',
    'Wide shot of the felt hallway from the start frame. ACTION: From 0 to 1.2 s Mongle, coral-pink, hops happily once on the floor in front of the open door; at 1.2 s it spots the bench and stops, its happy arc eyes popping open into round surprised bead eyes, and its tiny felt mouth says a few small words at 1.6 s; Kkamong on the bench, pure snow-white all over, sits stiff and frozen with its white wings clamped to its sides, then from 2.2 s slowly turns its head toward Mongle with small blank eyes, its tiny mouth moving weakly as it mumbles a few words.',
    'its happy arc eyes popping open into round surprised bead eyes', MBF, false, KW, false],
];

// 시작 · 끝 그림 이름(영상칸/시작/<이름>.jpg) — c6은 c6w(새하얀 몽글)로 끝나고, c9는 c6w에서 시작해 c9e(산호색 활짝)로 끝난다
const 시작 = { c9: 'c6w' };
const 끝 = { c6: 'c6w', c9: 'c9e', k1: 'k1w' };
const plan = {
  _예산: 220,
  _배우는말: [
    { 말: '너무 떨려', 한글: '너무 떨려…', 읽기: 'ному ттоллё…', 뜻: 'Их догдолж байна…', 초: 3.8, 칸: ['c2'], 음성: ['m2', 'm2b'] },
    { 말: '가슴이 두근두근해', 한글: '가슴이 두근두근해!', 읽기: 'гасыми дугындугынхэ!', 뜻: 'Зүрх минь дэлсэж байна!', 초: 4.3, 칸: ['c4'], 음성: ['m4', 'm4b'] },
    { 말: '머릿속이 하얘졌어', 한글: '머릿속이 하얘졌어…', 읽기: 'мориссоги хаяжёссо…', 뜻: 'Юу ч бодогдохгүй боллоо…', 초: 4.2, 칸: ['c7'], 음성: ['m7', 'm7b'] },
  ],
};
const 지 = { 모델: 'M100 하얘졌어 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [id, sec, a, ak, b, bk, mb, marin, kk, cc] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const 판 = 판of(id);
  const text = 판 === 'b' ? b : a;
  const key = 판 === 'b' ? bk : ak;
  if (!text.includes(key)) throw new Error(`${id}: key가 글에 없음`);
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const 몽글나옴 = mb !== '';
  const prompt = text + (cc === 'k' ? KC : cc ? CC : '') + (marin ? MD : '') + kk + (몽글나옴 ? mb + MM : '') + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: 시작[id] || id, ...(끝[id] ? { end: 끝[id] } : {}), key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판기본, B판.length ? 'b: ' + B판.join(',') : '', (만 ? clips.filter((c) => 만.includes(c[0])) : clips).reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
