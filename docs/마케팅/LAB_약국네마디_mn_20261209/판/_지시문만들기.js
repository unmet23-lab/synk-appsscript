// M90 「한국 약국에서 감기 걸렸을 때」 시작 그림 지시문 — node docs/마케팅/LAB_약국네마디_mn_20261209/판/_지시문만들기.js
// 몽글 = 정본_4K/몽글_본체.png(12-09 표정 정본 — 코 · 입 · 팔 · 다리 없음, 하늘색 펠트 목도리 전 컷 고정)
// 약사 = 펠트 청년(LAB_빨리빨리_mn_20261126/판/nc_root_154011.png — 흰 약사 가운 + 민트 셔츠)
const fs = require('fs');
const path = require('path');
const here = __dirname;

const HEAD = `IMAGE BRIEF — one panel of a vertical cozy comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, bright, warm and refined (for young adults learning Korean). Everything — people, pharmacy counter, medicine boxes, candy jar, cooling patch, white paper medicine pouch, shelves — is handmade needle-felt and wool craft.

MONGLE (the Mongolian student with a mild winter cold, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy solid black bead eyes with NO whites. ALWAYS wearing a soft plain LIGHT-BLUE knit wool-felt winter scarf wrapped snugly around its lower rim in EVERY panel. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (glossy solid black beads, sleepy droopy lids, wide surprised beads, or warm happy arcs), rosy pink felt blush, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO fins, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle is about knee-high to the adult doll-people.

PHARMACIST (keep 100% identical to the attached pharmacist reference in EVERY panel): the felt doll of a friendly young Korean man from the reference — same face and neat dark hair — ALWAYS wearing a crisp plain WHITE felt pharmacist's lab coat over a soft pale-mint felt collared shirt. Small glossy black bead eyes, small felt nose, stitched felt mouth.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (soft plain pale-mint felt wall and clean blurred upper shelves) — titles and speech bubbles will be added later. Keep faces away from the bottom 16%.
`;

const TAIL = `
Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, Hangul, Latin, Cyrillic, crosses, medical symbols, signs, labels, logos, price tags, screens with writing, speech bubbles, emoji or watermarks anywhere. Plain blank felt medicine boxes and plain blank white felt paper pouches with ZERO printing. No polka dots, no dense speckles, no grids. No cartoon motion lines. Keep Mongle's open bead eyes plain glossy solid black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.
`;

const W = {
  pharmacy: 'WORLD: a bright, clean, cozy Korean neighbourhood pharmacy in the winter daytime, all needle-felt: a light-oak and white felt pharmacy counter, softly blurred plain pastel felt shelves behind with blank pastel felt boxes (ZERO text, ZERO symbols, ZERO crosses), soft pale-mint felt wall in the top 22%, warm sunlit indoor glow.',
};

const R = {
  m: 'docs/캐릭터/정본_4K/몽글_본체.png',
  pharm: 'docs/마케팅/LAB_빨리빨리_mn_20261126/판/nc_root_154011.png',
};

const shots = {
  s1: [['m', 'pharm'], W.pharmacy, `WIDE SHOT at pharmacy counter height. On the LEFT on top of the clean white-and-oak felt counter sits MONGLE wrapped snugly in its plain light-blue wool-felt scarf, cheeks rosy pink, bead eyes slightly sleepy and droopy with a winter cold. On the RIGHT behind the counter stands PHARMACIST in his crisp white lab coat over a pale-mint shirt, leaning forward gently with a warm caring smile.`],
  s2: [['m', 'pharm'], W.pharmacy, `MEDIUM CLOSE SHOT at counter height. On the LEFT on the counter, scarf-wrapped MONGLE stretches its dome up earnestly speaking its first line, rosy cheeks. On the RIGHT behind the counter, PHARMACIST smiles kindly and sets a small plain soft-orange blank felt pill box down on the counter between them.`],
  s3: [['m', 'pharm'], W.pharmacy, `MEDIUM CLOSE SHOT at counter height. On the LEFT on the counter, MONGLE nestles down snugly into its light-blue felt scarf looking slightly uncomfortable. On the RIGHT, PHARMACIST nods sympathetically and sets a cute small plain honey-yellow felt lozenge jar beside the orange pill box on the counter.`],
  s4: [['pharm'], W.pharmacy, `EXTREME CLOSE-UP looking across the pharmacy counter: in the sharp foreground on the counter sit the plain soft-orange felt pill box and the honey-yellow felt lozenge jar. In the soft mid-background behind the counter, PHARMACIST is slightly turned aside discreetly dabbing his faintly rosy felt nose tip with a tiny plain white felt tissue (a subtle clue he also has a cold!). Mongle is not in this shot.`],
  s5: [['m', 'pharm'], W.pharmacy, `MEDIUM CLOSE SHOT at counter height. On the LEFT on the counter, scarf-wrapped MONGLE has bright flushed rosy cheeks and slightly droopy eyes. On the RIGHT behind the counter, PHARMACIST sets a cool soft-blue plain felt gel cooling patch next to the pill box and lozenge jar — his own nose tip is noticeably rosy pink and he glances slightly aside holding back a sniffle.`],
  s6: [['m', 'pharm'], W.pharmacy, `WIDE SHOT across the pharmacy counter. On the RIGHT behind the counter, PHARMACIST neatly packs two small plain white blank paper-felt medicine pouches while placing the honey lozenge jar and cool blue patch on Mongle's side. On the LEFT on the counter, scarf-wrapped MONGLE tilts its dome curiously forward with bright attentive glossy black bead eyes asking its final question.`],
  s7: [['pharm'], W.pharmacy, `MEDIUM CLOSE SHOT focused on PHARMACIST's smiling face and hands across the counter: PHARMACIST beams warmly and slides a neat plain blank white paper-felt medicine pouch forward across the light-oak counter (the second small pouch and cool patch sit near the left edge). His nose tip is slightly pink. Mongle is not in this shot.`],
  s8: [['pharm'], W.pharmacy, `EXTREME CLOSE-UP of PHARMACIST ALONE behind the counter — BIG COMIC REVERSAL! PHARMACIST has thrown his head sharply aside into the crook of his white lab-coat elbow in a HUGE comical sneeze: eyes squeezed tightly shut, nose bright rosy pink, shoulders hunched tightly, one tiny white felt tissue fluttering up slightly from his other hand. Clean pale-mint felt wall behind. Mongle is NOT in this shot.`],
  s9: [['m'], W.pharmacy, `MEDIUM CLOSE SHOT of MONGLE ALONE on the counter wrapped in its light-blue felt scarf: MONGLE's glossy solid black bead eyes are wide and round in comical surprise (NO whites, NO mouth, NO nose, NO arms), whole coral dome tilted inquisitively to one side looking toward the right; its own cool blue patch and honey lozenge jar sit neatly on the counter right beside Mongle.`],
  s10: [['m', 'pharm'], W.pharmacy, `WIDE SHOT across the pharmacy counter — WARM COMIC ENDING! On the LEFT on the counter, scarf-wrapped MONGLE (with its own honey lozenge jar and cool blue patch resting safely beside it on the left) leans its soft coral dome forward gently pushing one neat plain white felt medicine pouch back across the counter toward the pharmacist, bead eyes warm and earnest! On the RIGHT behind the counter, red-nosed PHARMACIST holds the returned white pouch with both hands staring down in stunned comical blankness, eyebrows raised high and ONE light-blue felt sweat drop on his forehead.`],
};

const out = {};
for (const [k, [refs, world, scene]] of Object.entries(shots)) {
  const names = refs.map((r, i) => `(${i + 1}) ${r === 'm' ? 'Mongle reference' : 'PHARMACIST reference'}`);
  fs.writeFileSync(path.join(here, `${k}.txt`), `${HEAD}\n${world}\n\nAttached images in order: ${names.join(', ')}.\n\nSCENE:\n${scene}\n${TAIL}`);
  out[k] = refs.map((r) => R[r]);
}
fs.writeFileSync(path.join(here, '_참고.json'), JSON.stringify(out, null, 1) + '\n');
console.log('M90 prompts written:', Object.keys(shots).join(' '));
