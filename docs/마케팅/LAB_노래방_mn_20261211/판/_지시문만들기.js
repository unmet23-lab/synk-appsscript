// M87 「노래방에서 쓰는 세 마디」 시작 그림 지시문 — 저장소 뿌리에서 node docs/마케팅/LAB_노래방_mn_20261211/판/_지시문만들기.js → 판/<칸>.txt · 판/_참고.json
// M103 판/_지시문만들기.js 꼴. 몽글 = 정본_4K/몽글_본체.png(12-09 표정 정본 — 코 · 입 · 팔 · 다리 없음). 사람 배역은 12-07 펠트 한국인 규칙:
//   ian = 이안 펠트 판(LAB_말로해_20261208/판/ian_root_074809.png, 남색 스웨터 · 회색 바지)
//   harin = 하린 펠트 판(LAB_선물받을때_mn_20261208/판/harin_root_080927.png, 크림 코트 · 회색 목도리)
//   owner = 은정 펠트 판(LAB_맛있을때_mn_20261207/판/owner_root_150931.png, 겨자색 앞치마) — 노래방 사장님, 5칸 문 유리창 너머만
// 뿌리 그림은 git 밖(공용 작업본) — 절대 경로로 넣는다. 방 · 소품은 s8(핵심 장면) 그림을 뒤 칸 참고로 넣어 잇는다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const SHARED = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅';
const HEAD = `Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean). Everything — people, furniture, props — is needle-felt and wool craft.

MONGLE (the Mongolian student, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (they may grow bigger and rounder, shrink into tiny dots, curve into happy arcs or squeeze into short curved stitched lines), pink felt blush, light-blue felt sweat drops, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO fins, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything; it presses or pushes things only with its whole body. Mongle is about knee-high to the adult doll-people.

IAN (Korean friend, keep 100% identical to the attached IAN reference): the needle-felt wool doll of a Korean young man — same face, same wavy brown felt hair, rosy felt cheeks, small bead eyes, small felt nose, stitched felt mouth — wearing the same navy felt sweater and grey felt trousers.

HARIN (Korean friend, keep 100% identical to the attached HARIN reference): the needle-felt wool doll of a Korean young woman — same face, same long chestnut-brown felt hair with bangs, rosy cheeks, small bead eyes, stitched smile — wearing the same cream felt coat with big pockets and the same grey felt scarf.

ROOM (always the same): a small cozy Korean karaoke room at night, all needle-felt: dark navy-indigo felt walls with a few soft round felt lights glowing violet and teal, a curved deep-purple felt sofa, a low wooden felt table in front of it holding two round felt tambourines, two plain felt soda cans (no labels) and ONE chunky dark-grey felt karaoke remote controller with big round felt buttons and a small blank glowing pale-blue panel (no writing), a big flat felt TV screen on the back wall glowing plain soft blue with NO text and NO pictures, one felt microphone on a short felt mic stand at Mongle height, a felt door on the right with a small glass window, and a small plain felt intercom box on the wall beside the door. No alcohol, no bottles, no glasses.

LAYOUT: keep the TOP 20% of the image calm and uncluttered (dark felt wall) — titles, counters and speech bubbles will be added later. Keep faces away from the bottom 15%.
`;
const TAIL = `
Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, scores, lyrics, symbols, signs, labels, screens with writing, speech bubbles, music notes, emoji or watermarks anywhere — every screen is plain glowing colour. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids, no disco-ball facets). No steam, no smoke, no fire, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.
`;
const R = {
  m: 'docs/캐릭터/정본_4K/몽글_본체.png',
  ian: `${SHARED}/LAB_말로해_20261208/판/ian_root_074809.png`,
  harin: `${SHARED}/LAB_선물받을때_mn_20261208/판/harin_root_080927.png`,
  owner: `${SHARED}/LAB_맛있을때_mn_20261207/판/owner_root_150931.png`,
};
const shots = {
  s8: [['m', 'ian', 'harin'], 'EXTREME CLOSE SHOT from low behind the sofa, KEY MOMENT. In the foreground IAN and HARIN sit side by side on the purple sofa, frozen in shock: mouths wide open, eyes big, each holding a felt tambourine stopped in mid-air. Behind them the big TV screen on the back wall has burst into a brilliant warm-gold glow with soft felt confetti pieces (plain coloured felt squares, no shapes with holes) floating in the air. Between them, further back, MONGLE stands in front of the mic stand stretched tall and glowing with pride, bead eyes curved into happy arcs, pink blush. The screen shows NO number and NO text, just gold light.'],
  s1: [['m', 'ian', 'harin', 's8'], 'WIDE SHOT of the whole karaoke room. IAN stands by the screen lowering a handheld felt microphone after finishing his song, smiling. HARIN jumps up from the sofa shaking a felt tambourine high, cheering, mouth open. At the far LEFT end of the sofa MONGLE sits with bead eyes wide and round, dome tilted in curiosity. Keep the room identical to the fourth reference image.'],
  s2: [['m', 's8'], 'EXTREME CLOSE-UP of MONGLE on the purple sofa, filling the lower-middle of the frame: Mongle bounces up off the cushion with excitement, dome slightly stretched, bead eyes big and sparkling, pink blush. Soft violet and teal room lights behind. Keep the room identical to the second reference image.'],
  s3: [['ian', 'm', 's8'], 'MEDIUM CLOSE SHOT at table height. IAN leans forward on the sofa, one hand pointing up at the plain blue TV screen, the other hand sliding the chunky grey karaoke REMOTE across the low table toward the left edge of the frame, friendly grin, eyebrows raised as if asking a question. Only the coral top of MONGLE\'s dome peeks in at the far left edge. Keep the room and remote identical to the third reference image.'],
  s4: [['m', 's8'], 'EXTREME CLOSE-UP on the low table: MONGLE leans its whole dome forward and presses down on the big round button of the chunky grey karaoke REMOTE with the front of its body (squashed with effort), bead eyes squeezed into determined short stitched lines, one light-blue sweat drop. The remote\'s small panel glows blank pale blue. Keep the remote identical to the second reference image.'],
  s5: [['ian', 'harin', 'owner', 's8'], 'WIDE SHOT of the room toward the door on the right. Through the small glass window in the felt door, the karaoke owner — keep her face and hair identical to the third reference image, wearing the same mustard felt apron — smiles and gives a big thumbs-up. The small intercom box beside the door has a tiny glowing light. On the sofa IAN and HARIN have turned toward the door with delighted surprised faces. MONGLE sits at the left end of the sofa, bead eyes round. Keep the room identical to the fourth reference image.'],
  s6: [['m', 'harin', 's8'], 'MEDIUM CLOSE SHOT of MONGLE standing on the floor right in front of the short felt mic stand, the microphone at the top of its dome: Mongle has closed its bead eyes into calm curved lines and stretched its whole dome tall and slightly swaying, deeply into singing a long song, soft pink blush, a warm spotlight glow from above. From the right edge HARIN\'s hand gently pushes the base of the mic stand toward Mongle. Keep the room identical to the third reference image.'],
  s7: [['m', 'ian', 'harin', 's8'], 'WIDE SHOT of the whole room. On the left MONGLE stands at the mic stand stretched tall, eyes closed, singing; Mongle\'s scalloped bottom hem is secretly pressing the big button of the grey karaoke REMOTE lying on the edge of the low table right beside it. On the sofa IAN and HARIN sit frozen with tambourines stopped in mid-air, staring up at the plain blue screen, not noticing the remote. Keep the room identical to the fourth reference image.'],
  s9: [['ian', 'harin', 's8'], 'MEDIUM CLOSE SHOT: IAN and HARIN kneel side by side on the felt floor and eagerly hold their tambourines out toward the camera (toward Mongle, out of frame), faces bright and pleading-excited, mouths open as if shouting together. Gold-and-violet room light. MONGLE is not in this shot. Keep both identical to the first two reference images and the room identical to the third.'],
  s10: [['m', 'ian', 'harin', 's8'], 'EXTREME CLOSE SHOT at table height. IAN holds the chunky grey karaoke REMOTE in both hands and HARIN leans in beside him, one finger pointing up toward the microphone; both have frozen mid-motion staring down at the remote\'s glowing pale-blue panel (blank, no text), mouths open in disbelief. Right beside them on the table edge MONGLE sways happily, bead eyes curved into blissful arcs, pink blush. Keep the room and remote identical to the fourth reference image.'],
};
const label = (r) => ({ m: 'Mongle reference', ian: 'IAN reference', harin: 'HARIN reference', owner: 'karaoke OWNER face reference', s8: 'key panel of the karaoke room' }[r] || r);
const out = {};
for (const [k, [refs, scene]] of Object.entries(shots)) {
  const names = refs.map((r, i) => `(${i + 1}) ${label(r)}`);
  fs.writeFileSync(path.join(here, `${k}.txt`), `${HEAD}\nAttached images in order: ${names.join(', ')}.\n\nSCENE:\n${scene}\n${TAIL}`);
  out[k] = refs.map((r) => R[r] || `@${r}`);
}
fs.writeFileSync(path.join(here, '_참고.json'), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(shots).join(' '));
