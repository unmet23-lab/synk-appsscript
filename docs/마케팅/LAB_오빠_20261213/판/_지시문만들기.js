// E65 「오빠」 시작 그림 지시문 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_오빠_20261213/판/_지시문만들기.js
// M103 「꿀잠」 판/s*.txt 꼴. 굽기: node tools/그림굽기.js docs/마케팅/LAB_오빠_20261213 판/<이름>.txt <이름> <참고…>
const fs = require('fs');
const path = require('path');
const here = __dirname;

const HEAD = `Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean). Everything — people, furniture, cups, props — is needle-felt and wool craft.`;

const MONGLE = `MONGLE (the foreign student, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (they may grow bigger and rounder, shrink into tiny dots, curve into happy arcs or squeeze into short curved stitched lines), pink felt blush, light-blue felt sweat drops, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle sits on top of a tall round wooden felt bar stool in front of the counter, so its eyes are a little below the counter-top edge level of the grown-ups' chests: it always looks UP at them.`;

const GRANDPA = `GRANDPA (the café owner, a Korean man about seventy${'{REF_GP}'}): a needle-felt wool doll — fluffy white curly felt hair, round thin gold-wire glasses, a big soft white felt moustache, rosy felt cheeks, small glossy black bead eyes, small felt nose, kind face; cream felt shirt, warm brown knitted felt vest, plain cream felt apron. Five-fingered felt doll hands.`;

const GRANDMA = `GRANDMA (his wife, a Korean woman about seventy${'{REF_GM}'}): a needle-felt wool doll — soft grey felt hair in a neat low bun, rosy felt cheeks, small glossy black bead eyes, small felt nose, gentle smile; dusty-pink knitted felt cardigan over a cream blouse, plain cream felt apron. Five-fingered felt doll hands.`;

const STONE = `STONE GRANDPA: the exact same grandpa, same pose, same glasses, moustache, vest and apron, but completely turned into one solid matte light-grey stone statue — every part including hair, glasses, clothes and skin is the same flat grey stone colour with a fine felted-stone texture (like the grey felt statue in the attached reference). His bead eyes are wide open in shock, also grey stone.`;

const WORLD = `WORLD (the same in every panel): a cosy small Korean neighbourhood café in warm late-morning light, all needle-felt: a dark walnut-brown wooden felt counter across the frame, behind it a warm brown felt wall with one plain wooden shelf holding three plain cream felt jars and a small green felt potted plant, a glass-look felt pour-over coffee dripper on the back counter, and on the RIGHT end of the counter a small plain wooden cash register stand. Cream felt coffee cups on saucers. Nothing has writing on it.`;

const LAYOUT = `LAYOUT: keep the TOP 20% of the image calm and uncluttered (plain brown felt wall) — titles and speech bubbles will be added later. Keep faces away from the bottom 15%.`;

const TAIL = `Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, symbols, signs, labels, menus with writing, speech bubbles, emoji or watermarks anywhere. No real brands, no logos. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids). No steam, no smoke, no cartoon motion lines, no hearts. Keep Mongle's open bead eyes plain glossy black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.`;

// [이름, 나오는 인물(M · G · W · S=돌 할아버지 · SW=돌 할머니), 참고 설명, 장면]
const shots = [
  ['root', 'GW', 'Attached images in order: (1) a stone-statue style reference (only for the stone look, not used here).',
    `CHARACTER LINE-UP: medium-wide shot behind the café counter. GRANDPA stands on the left behind the counter holding a plain cream felt coffee kettle, smiling warmly; GRANDMA stands on the right next to the small wooden cash register, smiling gently. Both seen from the waist up, facing camera three-quarter, clearly lit, full faces and clothes visible. No Mongle in this panel.`],
  ['s1', 'MG', 'Attached images in order: (1) Mongle reference, (2) grandpa and grandma reference (use ONLY the grandpa; grandma is not in this panel).',
    `WIDE SHOT from slightly behind and beside Mongle: MONGLE sits on the tall wooden bar stool in the lower-left foreground, its back three-quarter to us, its whole dome leaning eagerly toward the counter, bead eyes big and sparkling, pink blush. Behind the counter in the middle, GRANDPA calmly pours coffee from a plain cream felt kettle into a cream felt cup on a saucer — a thin glossy brown felt coffee stream between kettle spout and cup. On the far right end of the counter, beside the wooden cash register, only the dusty-pink knitted cardigan sleeve of someone just out of frame is visible on the counter edge.`],
  ['s2', 'S', 'Attached images in order: (1) grandpa and grandma reference (use ONLY the grandpa), (2) stone-statue style reference.',
    `CLOSE SHOT of STONE GRANDPA behind the counter, chest-up, frozen mid-pour: the kettle tilted, the thin coffee stream between spout and cup ALSO turned into a solid grey stone rod, the cup grey stone too. His stone eyes wide open in shock behind stone glasses, stone moustache. The warm brown felt wall and shelf behind stay in full warm colour — ONLY grandpa, kettle, coffee stream and cup are grey stone. A few tiny grey stone crumbs rest on the counter.`],
  ['s3', 'MS', 'Attached images in order: (1) Mongle reference, (2) stone grandpa reference.',
    `LOW-ANGLE EXTREME CLOSE-UP from beside the counter edge: MONGLE's face fills the lower-left of the frame, dome tilted back as it looks UP at STONE GRANDPA towering above on the right (we see his grey stone chin, big stone moustache and stone glasses from below, and his stone arm still holding the tilted grey stone kettle mid-pour with the solid grey stone coffee stream going down into the grey stone cup — exactly the same frozen pose as in the attached stone grandpa reference, nothing removed). Mongle's bead eyes are small worried dots, one light-blue felt sweat drop on its forehead, pale blush. On the dark walnut counter edge between them lies one small broken-off grey stone piece of the moustache.`],
  ['s4', 'MSW', 'Attached images in order: (1) Mongle reference, (2) grandpa and grandma reference, (3) stone grandpa reference.',
    `WIDE SHOT of the counter: STONE GRANDPA stands frozen grey in the middle, mid-pour. On the right, GRANDMA (in full normal colour) has just popped up from behind the wooden cash register, leaning over the counter toward Mongle with one felt hand cupped beside her mouth in a secret whisper, eyebrows raised, a small mischievous smile. MONGLE on the tall wooden bar stool in the lower-left foreground leans its whole dome toward her, bead eyes round and curious.`],
  ['s5', 'MG', 'Attached images in order: (1) Mongle reference, (2) grandpa and grandma reference (use ONLY the grandpa; grandma is not in this panel), (3) the panel just before (same café).',
    `MEDIUM SHOT: GRANDPA is back to full normal colour, smiling warmly with crinkled eyes, pouring coffee from the cream felt kettle into the cream cup again; around his feet and on the counter lie scattered small grey stone crumbs and flakes that just fell off him. MONGLE on the tall bar stool in the lower-left foreground bounces upright proudly, eyes curved into happy arcs, pink blush.`],
  ['s6', 'MGW', 'Attached images in order: (1) Mongle reference, (2) grandpa and grandma reference, (3) the panel just before (same café).',
    `WIDE SHOT behind the counter: GRANDMA has stepped beside GRANDPA and links her arm through his, leaning her head sweetly toward his shoulder with a playful loving smile. GRANDPA blushes bright rosy-pink across his cheeks and ears, smiling bashfully, eyes squeezed shyly, still holding the kettle. MONGLE on the tall bar stool in the lower-left foreground (back three-quarter view) watches them, dome tilted, bead eyes wide.`],
  ['s7', 'M', 'Attached images in order: (1) Mongle reference, (2) the café panel (for the same background).',
    `EXTREME CLOSE-UP of MONGLE alone, its face filling the lower-middle of the frame, the warm brown felt café wall softly blurred behind: bead eyes huge, round and shining with a sudden idea, bright pink blush, its whole dome stretched tall and leaning forward eagerly. No other characters in this panel.`],
  ['s8', 'M', 'Attached images in order: (1) Mongle reference, (2) the café panel (for the same background and stool).',
    `CLOSE SHOT of MONGLE on the tall wooden bar stool seen from the grown-ups' side of the counter (the dark walnut counter edge across the bottom of the frame): Mongle tilts its whole dome sweetly to one side in a cute, flirty pose, eyes curved into soft happy arcs, deep pink blush — copying a sweet way of calling someone. The café seating area softly blurred behind it. No other characters in this panel.`],
  ['s9', 'MSSW', 'Attached images in order: (1) Mongle reference, (2) grandpa and grandma reference, (3) stone grandpa reference.',
    `WIDE SHOT of the counter: BOTH grown-ups are now solid matte light-grey stone statues. On the left-middle STONE GRANDPA is frozen with his arm still linked, bashful stone smile turned into stone shock. Beside him STONE GRANDMA — the same grandma, same bun, cardigan and apron, all turned into the same flat grey stone — is frozen glaring sideways down at Mongle with narrowed jealous stone eyes and pursed lips, one hand on her hip (cute, not scary). The warm brown café wall and shelf stay in full warm colour. MONGLE on the tall bar stool in the lower-left foreground between and below them, bead eyes tiny worried dots, two light-blue felt sweat drops, dome squashed small.`],
];

const refNote = (who) => who;
for (const [name, cast, refs, scene] of shots) {
  const parts = [HEAD];
  if (cast.includes('M')) parts.push(MONGLE);
  if (cast.includes('G') || cast.includes('S')) parts.push(GRANDPA.replace('{REF_GP}', name === 'root' ? '' : ', keep 100% identical to the attached grandpa reference'));
  if (cast.includes('W')) parts.push(GRANDMA.replace('{REF_GM}', name === 'root' ? '' : ', keep 100% identical to the attached grandma reference'));
  if (cast.includes('S')) parts.push(STONE);
  parts.push(WORLD, LAYOUT, refs, 'SCENE:\n' + scene, TAIL);
  fs.writeFileSync(path.join(here, name + '.txt'), parts.join('\n\n') + '\n');
}
console.log('지시문', shots.length, '장 →', here);
