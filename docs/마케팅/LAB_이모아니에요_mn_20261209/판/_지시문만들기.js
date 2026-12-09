// M80 「다 이모가 아니에요」 시작 그림 지시문 — 저장소 뿌리에서 node docs/마케팅/LAB_이모아니에요_mn_20261209/판/_지시문만들기.js → 판/<칸>.txt
// M74 판/_지시문만들기.js 꼴. 몽글 = 정본_4K/몽글_본체.png(12-09 표정 정본 — 코 · 입 없음). 사람 배역은 12-07 펠트 한국인 규칙:
//   imo = 은정 펠트 판(LAB_맛있을때_mn_20261207/판/owner_root_150931.png, 앞치마만 빨강) · alba = 이안 펠트 판(LAB_말로해_20261208/판/ian_root_074809.png)
//   doc = 펠트 청년(LAB_빨리빨리_mn_20261126/판/nc_root_154011.png)에 흰 가운 · boss(시장 사장님) · aunt(몽골 이모)는 이 편에서 새로 굽는다
//   (s9는 s8 그림, s11 · s12는 s10 그림을 참고로 넣어 같은 얼굴을 잇는다 — 참고 순서는 아래 REFS).
const fs = require('fs');
const path = require('path');
const here = __dirname;
const HEAD = `Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean). Everything — people, furniture, food, props — is needle-felt and wool craft.

MONGLE (the Mongolian student, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (they may grow bigger and rounder, shrink into tiny dots, curve into happy arcs or squeeze into short curved stitched lines), pink felt blush, light-blue felt sweat drops or a felt teardrop, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO fins, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle is about knee-high to the adult doll-people.

ADULT DOLL-PEOPLE (only those named in the panel): needle-felt wool dolls of Korean people, felted wool skin with rosy felt cheeks, small glossy black bead eyes, small felt nose, stitched felt mouth; when a reference image is attached for them keep their face and hair 100% identical to it.

LAYOUT: keep the TOP 20% of the image calm and uncluttered (plain felt wall or soft dark background) — titles and speech bubbles will be added later. Keep faces away from the bottom 15%.
`;
const TAIL = `
Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, symbols, signs, menus, labels, price tags, screens with writing, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids). No steam, no smoke, no fire, no cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.
`;
const W = {
  restaurant: 'WORLD: a small warm Korean neighbourhood restaurant at night, all needle-felt: warm terracotta-red felt wall, a low honey-wood felt table, a few small felt side-dish bowls, warm pendant lamp light from above.',
  cafe: 'WORLD: a bright small Korean neighbourhood cafe in the daytime, all needle-felt: soft mint-green felt wall, a light oak felt counter, a felt espresso machine in plain silver-grey felt with no buttons or dials marked, soft white daylight from the left.',
  clinic: 'WORLD: a calm small Korean clinic consulting room in the daytime, all needle-felt: pale sky-blue felt wall, a white felt desk, a small round felt stool, a potted felt plant, soft clean daylight.',
  market: 'WORLD: a lively Korean traditional market vegetable stall in the early evening, all needle-felt: a wooden felt stall with piles of felt white radishes, felt cabbages and felt tangerines in plain baskets, a striped orange-and-cream felt awning above, warm string-lamp glow (plain bulbs, no dots), blurred felt stalls behind.',
  room: 'WORLD: Mongle\'s small cozy Korean studio room at night, all needle-felt: warm beige felt wall, honey-wood felt floor, a low felt desk with one plain felt smartphone standing upright on a small stand, its screen glowing, a dark navy window with plain night.',
};
const R = {
  m: 'docs/캐릭터/정본_4K/몽글_본체.png',
  imo: 'docs/마케팅/LAB_맛있을때_mn_20261207/판/owner_root_150931.png',
  alba: 'docs/마케팅/LAB_말로해_20261208/판/ian_root_074809.png',
  doc: 'docs/마케팅/LAB_빨리빨리_mn_20261126/판/nc_root_154011.png',
};
const IMO = 'IMO (the restaurant auntie, reference image): the felt doll of a warm Korean woman in her fifties from the reference — same face, same wavy dark-brown hair in a low bun — but wearing a plain bright-RED felt apron (not yellow) over a cream felt sweater.';
const ALBA = 'ALBA (the young male cafe part-timer, reference image): the felt doll of a Korean man about twenty from the reference — same face and wavy brown hair — wearing a plain dark-green felt cafe apron over a plain white felt shirt.';
const DOC = 'DOCTOR (reference image): the felt doll of a young Korean man from the reference — same face and black hair — wearing a plain white felt doctor\'s coat over a light-blue felt shirt, with a plain dark-grey felt stethoscope around his neck.';
const BOSS = 'BOSS (the market stall owner): a big burly felt doll of a jolly Korean man in his fifties, round face, short black felt beard and moustache, short black hair, a plain navy felt winter vest over a plain grey felt sweater, a plain brown felt apron. Bead eyes, small felt nose, stitched mouth.';
const AUNT = 'AUNT (Mongle\'s real Mongolian aunt, seen ONLY inside the phone screen): a felt doll of a kind Mongolian woman in her forties with round rosy felt cheeks, black hair in a neat low bun, a plain deep-blue felt deel-style robe with a plain gold felt sash, standing behind the small wooden felt counter of her tiny grocery shop in Ulaanbaatar (plain shelves of felt jars and felt bread loaves behind her, no labels). The phone screen shows her like a live video call, softly lit.';
const shots = {
  s1: [['m', 'imo'], W.restaurant, `${IMO}\nWIDE SHOT, eye level with the table. On the LEFT, MONGLE sits on the felt bench at the low table in front of an empty felt plate, its whole dome stretched tall upward and leaning toward the auntie, bead eyes round and bright, pink blush. On the RIGHT, IMO leans in with a big warm smile and sets down onto the table a felt plate of bright yellow rolled omelette slices (gyeran-mari). Warm, happy.`],
  s2: [['m'], W.restaurant, 'EXTREME CLOSE-UP of MONGLE alone at the restaurant table: its bead eyes curved into two happy arcs, big pink blush, its whole dome puffed up proud and glowing; the yellow omelette plate softly blurred at the bottom edge. Clear calm warm-red felt wall area above Mongle (for a thought bubble added later).'],
  s3: [['m', 'alba'], W.cafe, `${ALBA}\nWIDE SHOT at counter height. KEY MOMENT. On the LEFT on top of the light oak felt counter, MONGLE stretches its whole dome tall and leans toward the part-timer, bead eyes bright and eager. On the RIGHT behind the counter, ALBA stands FROZEN in shock: eyes wide, mouth a small stiff open line, both hands holding a plain silver felt milk-steaming pitcher under the felt espresso machine — white felt milk foam is overflowing over the pitcher rim and running down onto the counter. One light-blue felt sweat drop on his forehead.`],
  s4: [['alba'], W.cafe, `${ALBA}\nEXTREME CLOSE-UP of ALBA's face and shoulders behind the counter: frozen stiff, eyes wide and blank, eyebrows raised high, a tiny stiff open mouth, ONE light-blue felt sweat drop sliding down his temple, a little white felt milk foam on his apron. Mongle is not in this shot.`],
  s5: [['m', 'alba'], W.cafe, `${ALBA}\nMEDIUM CLOSE SHOT. MONGLE on the counter in front (left of centre, filling the lower half), its dome squashed small and bowed politely forward, bead eyes soft and apologetic, pink blush, one tiny sweat drop. ALBA behind it on the right, now relaxed with a relieved small smile, wiping the counter with a plain felt cloth.`],
  s6: [['m', 'doc'], W.clinic, `${DOC}\nWIDE SHOT. MONGLE sits on the small round felt stool on the LEFT, dome stretched up toward the doctor, bead eyes curious. The DOCTOR sits at the white felt desk on the RIGHT turned toward Mongle, frozen in surprise with eyes wide — his felt stethoscope has slipped off his neck and is falling, already halfway down past his chest toward the floor.`],
  s7: [['m', 'doc'], W.clinic, `${DOC}\nMEDIUM CLOSE SHOT. MONGLE in front on the LEFT bows its whole dome deeply forward, bead eyes squeezed into two short curved stitched lines, pink blush. The DOCTOR on the RIGHT smiles warmly, both hands putting the felt stethoscope back around his neck.`],
  s8: [['m'], W.market, `${BOSS}\nWIDE SHOT at stall height. MONGLE sits on the ground on the LEFT in front of the stall, its dome shrunk very small like a little bean, bead eyes tiny dots of panic, THREE light-blue sweat drops. Behind the stall on the RIGHT, BOSS has turned to stare at Mongle, holding a big felt white radish in both hands, eyebrows raised, waiting. In the blurred background two other felt stall keepers also lean out and stare at Mongle. Tense, funny silence.`],
  s9: [['m', 's8'], W.market, `${BOSS} Keep BOSS 100% identical to the market owner in the second reference image.\nMEDIUM CLOSE SHOT. MONGLE on the LEFT has bounced back to full round size, dome stretched proud, bead eyes bright happy arcs, pink blush. BOSS on the RIGHT laughs a big hearty laugh, eyes closed in happy arcs, and is placing a small plain felt mesh-free cloth bag of bright orange felt tangerines on top of Mongle's dome.`],
  s10: [['m'], W.room, `${AUNT}\nWIDE SHOT at desk height. On the LEFT on the felt floor cushion, MONGLE bows its whole dome very deeply forward toward the upright phone, bead eyes squeezed into tight stitched lines, ONE sweat drop, very stiff and formal. On the RIGHT on the desk, the upright felt smartphone (screen large enough to see clearly, about one quarter of the image height) shows AUNT on a live video call standing behind her shop counter, looking puzzled. No writing on the phone.`],
  s11: [['s10'], 'WORLD: the screen of the felt smartphone from the reference image, filling the frame.', `${AUNT} Keep AUNT 100% identical to the woman on the phone screen in the reference image.\nEXTREME CLOSE-UP of the phone screen, filling the frame: AUNT behind her shop counter is frozen in surprise, eyes wide, mouth a small open circle — she is pouring milk tea from a plain felt kettle into a plain felt bowl on the counter and the creamy milk tea is overflowing the bowl and running across the counter. Mongle is not in this shot.`],
  s12: [['m', 's10'], W.room, `${AUNT} Keep AUNT 100% identical to the woman on the phone screen in the second reference image.\nMEDIUM CLOSE SHOT at desk height. MONGLE on the LEFT stretches its whole dome tall toward the upright phone with joy, bead eyes happy arcs with small felt tears of joy, big pink blush. On the phone screen on the RIGHT (large, about a third of the image), AUNT laughs warmly with her arms opened wide toward the camera as if to hug, her eyes happy arcs.`],
};
const out = {};
for (const [k, [refs, world, scene]] of Object.entries(shots)) {
  const names = refs.map((r, i) => `(${i + 1}) ${r === 'm' ? 'Mongle reference' : r === 's8' ? 'previous panel with BOSS' : r === 's10' ? 'previous panel with the phone and AUNT' : r.toUpperCase() + ' reference'}`);
  fs.writeFileSync(path.join(here, `${k}.txt`), `${HEAD}\n${world}\n\nAttached images in order: ${names.join(', ')}.\n\nSCENE:\n${scene}\n${TAIL}`);
  out[k] = refs.map((r) => R[r] || `@${r}`);
}
fs.writeFileSync(path.join(here, '_참고.json'), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(shots).join(' '));
