// M79 영상칸/지시문.json 만들기 — docs/마케팅에서 node LAB_종점_mn_20261127/영상칸/_만들기.js LAB_종점_mn_20261127
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const common = fs.readFileSync(path.join(dir, '../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const NOM = ' MONGLE is not in this shot.';
const DR = ' The driver is the felt man with black bead eyes, a small neat grey felt moustache, short grey hair, a navy felt cap with a thin gold band and a navy felt vest over a light-blue shirt with a dark tie: his face, moustache, cap and clothes stay exactly the same in every frame.';
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: the scalloped bottom edge of its felt hem stays resting on the seat or the ground the whole time, with nothing ever showing under it.";
const MBM = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; when it hops or rolls, it moves only as one soft round felt dome and nothing ever shows under its hem.";

const clips = [
  ['z1', 'The empty felt city bus at night from the start frame: Mongle sits alone on a navy window seat in the middle, asleep, eyes closed as short curved stitched lines; warm soft city lights blur past outside the window from right to left. ACTION: From 0 to 4 s Mongle nods its dome slowly forward once, very slowly, as if dozing off, and slowly comes back up a little, still asleep with closed stitched eyes, face at rest with no mouth. Only the blurred lights outside the window drift slowly from right to left. Nothing else moves.'],
  ['z2', 'Close shot of Mongle asleep against the dark bus window from the start frame. ACTION: From 0 to 4 s Mongle sinks a little lower against the window glass, its soft dome squashing a bit more where it touches the glass, eyes still closed as short curved stitched lines, face at rest with no mouth. Outside the window the few far-away lights slowly drift away to the left and it gets darker. Nothing else moves.'],
  ['z3', 'Long view down the empty bus aisle at night from the start frame: Mongle lies asleep across two navy seats in the near foreground on the left; the driver stands far down the aisle near the front. ACTION: From 0 to 4 s the driver walks slowly down the aisle toward the camera with calm small steps, his arms relaxed at his sides, his kind face visible, cap on. Mongle stays asleep and does not move, eyes closed as curved stitched lines. The windows stay pitch dark. The camera does not move.'],
  ['z4', 'Close two-shot from the start frame: the driver leans over the seat on the right, the top of sleeping Mongle in the lower left. ACTION: From 0 to 5 s the driver cups his hand beside his mouth and calls softly twice, his lips moving gently as he speaks, smiling kindly with crinkly eyes, his head tilting a little toward Mongle. Mongle stays asleep with closed stitched eyes and does not move. The camera does not move.'],
  ['z5', 'Extreme close-up of Mongle lying on the navy seat cushion from the start frame, its big round bead eyes. ACTION: From 0 to 0.4 s Mongle is still; at about 0.4 s both bead eyes pop open wide even a little bigger and stay wide and perfectly round, glossy black, face otherwise at rest with no mouth. The camera does not move.'],
  ['z6', 'Mongle sits upright by the big bus window from the start frame, glowing with joy, the starry grass hill outside. ACTION: From 0 to 4 s Mongle bounces twice on the seat with joy, its whole soft dome squashing and stretching, its face staying a big happy face: eyes curved into happy arcs, a big open happy felt mouth, pink blush. Outside the window the broad milky-way band and the few big stars stay still. No tears. The camera does not move.'],
  ['z7', 'Night grassy hillside from the start frame: the felt bus with its open lit door on the right, the driver small in the doorway, Mongle on the grass in the middle, the broad milky-way band above. ACTION: From 0 to 4 s Mongle tumbles sideways and rolls over once on the soft grass, its whole dome turning over, then rocks back upright, face staying happy with eyes curved into arcs and a big open smile. The driver in the doorway tilts his head, puzzled, and does not step out. No tears. The camera does not move.'],
  ['z8', 'Medium two-shot beside the open bus door at night from the start frame: Mongle on the left, the driver standing on the bottom step on the right. ACTION: From 0 to 5 s Mongle bounces two small hops toward the driver, beaming with hope, eyes curved into happy arcs, a small open smiling mouth, pink blush, and then stays still looking up at him, its mouth moving a little as if asking. The driver keeps a blank, slightly awkward face and slowly scratches the back of his cap with one hand. The camera does not move.'],
  ['z9', 'Close-up of the driver in the bus doorway at night from the start frame, warm door light on his face. ACTION: From 0 to 3 s the driver points his thumb back over his shoulder toward the dark road and says one short calm sentence, his mouth moving a little under the grey moustache, his face flat and deadpan, a little sorry, eyebrows slightly raised. The camera does not move.' + NOM],
  ['z10', 'Extreme close-up of Mongle frozen in shock on the dark grass from the start frame. ACTION: From 0 to 5 s Mongle stays frozen stiff, the sweat drop slides down slowly along its side, its huge round bead eyes stay wide, its tiny round open mouth moves a little as it speaks a few small words, and at about 3 s its eyes droop a little, sad and lost. Its body does not move otherwise. The camera does not move.'],
  ['z11', 'The bus stop at night from the start frame: Mongle sits alone on the small felt bench, the felt phone leaning against its side shows Mongle\'s mom on a video call, the broad milky-way band and a few big stars above. ACTION: From 0 to 5 s the mom on the phone screen smiles and nods slowly, warm and gentle. Mongle slowly tilts its dome up toward the stars with a soft touched smile, eyes curved, the small felt teardrop staying on its cheek. The stars stay still. Nothing else moves. The camera does not move.'],
];
const tails = { z1: MB, z2: MB, z3: MB + DR, z4: MB + DR, z5: MB, z6: MB, z7: MBM + DR, z8: MBM + DR, z9: DR, z10: MB, z11: MB };
for (const c of clips) c[1] = c[1] + (tails[c[0]] || '');
const plan = JSON.parse(fs.readFileSync(path.join(dir, '영상칸/계획.json'), 'utf8'));
for (const [id, p] of clips) {
  if (!p.includes(plan[id].key)) throw new Error(`key 없음 ${id}: ${plan[id].key}`);
}
const out = {
  모델: 'M79 종점이에요 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 몽글이 없는 샷(z9)은 「MONGLE is not in this shot」. 떨림 낱말(tremble · shake · shudder)을 쓰지 않는다.',
  공통: common,
  클립: clips.map(([id, prompt]) => ({ id, prompt })),
};
fs.writeFileSync(path.join(dir, '영상칸/지시문.json'), JSON.stringify(out, null, 2) + '\n');
console.log('ok', clips.length);
