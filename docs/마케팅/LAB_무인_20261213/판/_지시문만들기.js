// E66 「무인」 시작 그림 지시문 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_무인_20261213/판/_지시문만들기.js
// E65 「오빠」 판/_지시문만들기.js 꼴. 굽기: node tools/그림굽기.js docs/마케팅/LAB_무인_20261213 판/<이름>.txt <이름> <참고…>
const fs = require('fs');
const path = require('path');
const here = __dirname;

const HEAD = `Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean). Everything — walls, machines, shelves, cups, props — is needle-felt and wool craft.`;

const MONGLE = `MONGLE (keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (they may grow bigger and rounder, shrink into tiny dots, curve into happy arcs), pink felt blush, light-blue felt sweat drops, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle is small: about the height of a ramen cup and a half, sitting on the floor or on the low wooden counter.`;

const SHOP = `SHOP (the same in every panel): a tiny Korean self-service ramen shop at 2 AM, all needle-felt, lit by soft warm-white ceiling light. Left wall: plain wooden felt shelves stacked with plain paper ramen cups in cream, red and orange (no writing). Middle: a low light-wood felt counter with TWO compact silver felt ramen cooker machines side by side — each has a flat round heating plate, a short tap spout above it and ONE big round button; on the left cooker's plate already sits one plain cream paper ramen bowl. Right of the cookers: a small white felt self-order kiosk on a stand with a blank glowing pale-blue screen and one big round green button below it. Upper RIGHT corner of the ceiling: one round white felt CCTV camera on a small wall arm — a soft rounded body, ONE glossy black lens, a tiny red felt light; it has no face, no eyes. Directly LEFT of the CCTV camera, high on the wall: one plain blank light-wood sign board (completely blank). Glass door on the far left, dark navy night outside. Nobody works here; the shop is empty.`;

const CCTV = `The CCTV camera must look cute and harmless (soft white felt, one round black lens, tiny red light), never scary.`;

const LAYOUT = `LAYOUT: keep the TOP 18% of the image calm and uncluttered — titles and speech bubbles will be added later. Keep important things away from the bottom 15%.`;

const TAIL = `Only what is described, nobody else — no people, no hands, no staff. Absolutely no text, letters, numbers, symbols, signs with writing, labels, logos, speech bubbles, emoji or watermarks anywhere (the sign board and the kiosk screen are blank). No real brands. No rings, holes or dense dot patterns anywhere. No steam, no smoke, no cartoon motion lines, no hearts. Mongle's open bead eyes are plain glossy black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.`;

// [이름, 몽글 나옴, 참고 설명, 장면]
const shots = [
  ['set', false, 'No attached images.',
    `ESTABLISHING WIDE SHOT of the empty shop interior seen from just inside the glass door, eye level of a small creature: the ramen-cup shelves on the left, the counter with the two silver ramen cookers (one paper bowl on the left cooker) and the white kiosk in the middle-right, the blank wooden sign and the round white CCTV camera high in the upper right corner. Nobody in the shop. MONGLE is not in this shot.`],
  ['s1', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference (seen through the glass door).',
    `WIDE SHOT OUTSIDE at 2 AM: a narrow quiet felt alley in deep navy night, one small shop glowing warm through its glass door and window (the shop interior from reference 2 visible softly inside: shelves of ramen cups, the counter). Above the door a plain blank light-wood sign board glows softly (blank). MONGLE sits on the alley pavement right in front of the glass door, lower-middle of the frame, its dome squashed low and bent forward as if its tummy is rumbling, bead eyes small and tired, pale blush. A few tiny warm felt street lights far behind.`],
  ['s2', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `MEDIUM SHOT just inside the shop door: MONGLE in the lower-left foreground, seen three-quarter from behind, has just come in and leans its whole dome forward, looking around the empty shop, bead eyes round and curious. In front of it the empty counter with the two silver ramen cookers and the white kiosk clearly visible, the shelves of ramen cups on the left, and high in the upper right corner the round white CCTV camera facing straight down at the counter. Nobody behind the counter.`],
  ['s3', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference (softly blurred background only).',
    `EXTREME CLOSE-UP of MONGLE alone, filling the lower-middle of the frame: its whole dome stretched tall and leaning back as if calling out loudly, bead eyes big and round, pink blush, one light-blue felt sweat drop. Behind it the empty shop softly blurred (shelves, counter). No other characters.`],
  ['s4', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `WIDE SHOT of the shop from the counter side: in the upper RIGHT corner the round white CCTV camera has turned its single black lens directly toward Mongle. MONGLE sits small on the floor in the lower-left middle, frozen, its dome squashed flat in surprise, bead eyes shrunk to tiny dots, two light-blue felt sweat drops. The counter with the cookers and kiosk between them.`],
  ['s5', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `LOW-ANGLE CLOSE SHOT looking up from beside Mongle: MONGLE's dome in the lower-left foreground, tilted back as it looks UP; high above in the upper-right half of the frame the round white CCTV camera on its wall arm and, right next to it on its left, the plain blank light-wood sign board (large, clearly visible, completely blank, centred around 35% from the top of the image). Mongle's bead eyes round and wondering. Warm light.`],
  ['s6', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `MEDIUM SHOT at the counter: MONGLE sits on the light-wood counter right next to the white kiosk and presses the kiosk's big round green button with the side of its whole soft dome, its body squashing gently against it, bead eyes curved into relieved happy arcs. Beside Mongle the left silver ramen cooker with the cream paper bowl on its plate. In the softly blurred background upper right, the round white CCTV camera is turned toward Mongle.`],
  ['s7', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `EXTREME CLOSE-UP of the left silver ramen cooker: clear felt water pours from the short tap spout into the cream paper bowl on the round plate, and the curly felt noodles inside bubble with round felt bubbles. MONGLE's dome peeks in from the lower-left edge, bead eyes sparkling with joy, pink blush. In the softly blurred background upper right, the round white CCTV camera tilts its lens down toward the bowl as if peeking.`],
  ['s8', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference.',
    `WIDE SHOT of the counter: MONGLE sits on the counter in front of the left silver ramen cooker (the paper bowl of noodles on its plate) and bows deeply toward the machine — its whole dome tipped far forward in a polite bow, eyes closed into gentle curved lines, pink blush. The kiosk on the right, and high in the upper right corner the round white CCTV camera facing Mongle.`],
  ['s9', false, 'Attached images in order: (1) the shop interior reference.',
    `CLOSE SHOT of the round white felt CCTV camera on its little wall arm in the upper corner of the shop, with the blank wooden sign board softly blurred to its left and the warm ceiling light: the camera's single glossy black lens is pointing straight forward and slightly down at us, its tiny red felt light glowing. Simple, cute, centred in the middle of the frame. MONGLE is not in this shot.`],
  ['s10', true, 'Attached images in order: (1) Mongle reference, (2) the shop interior reference (softly blurred background only).',
    `EXTREME CLOSE-UP of MONGLE alone in the lower-middle of the frame, its dome tilted back looking UP toward the upper right corner (off-frame camera), bead eyes huge and round in surprise, one light-blue felt sweat drop, pink blush. The warm shop softly blurred behind. No other characters.`],
];

for (const [name, mongle, refs, scene] of shots) {
  const parts = [HEAD];
  if (mongle) parts.push(MONGLE);
  parts.push(SHOP, CCTV, LAYOUT, refs, 'SCENE:\n' + scene, TAIL);
  fs.writeFileSync(path.join(here, name + '.txt'), parts.join('\n\n') + '\n');
}
console.log('지시문', shots.length, '장 →', here);
