// M78 「교수님 앞에서 '몰라~' 하면?」 시작 그림 지시문 — node docs/마케팅/LAB_모를때_mn_20261209/판/_지시문만들기.js
// 몽글 = 정본_4K/몽글_본체.png(12-09 표정 정본 — 코 · 입 · 팔 · 다리 없음)
// 친구 = 이안 펠트(LAB_말로해_20261208/판/ian_root_074809.png, 남색 스웨트셔츠 고정)
// 모르는 어른 = 은정 펠트(LAB_맛있을때_mn_20261207/판/owner_root_150931.png, 카멜 코트 · 크림 목도리)
// 교수님 = s6에서 신규 펠트 안경 교수님 생성 → s9에 @s6 참조
const fs = require('fs');
const path = require('path');
const here = __dirname;

const HEAD = `IMAGE BRIEF — one panel of a vertical comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, cute but crisp and refined (for young adults learning Korean). Everything — people, furniture, benches, walls, notebooks, props — is needle-felt and wool craft.

MONGLE (the Mongolian university student, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy solid black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (they may grow bigger and rounder, shrink into tiny dots, curve into happy arcs or squeeze into short curved stitched lines), pink or bright red felt blush, light-blue felt sweat drops, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO fins, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle is about knee-high to the adult doll-people.

ADULT DOLL-PEOPLE (only those named in the panel): needle-felt wool dolls of Korean people, felted wool skin with rosy felt cheeks, small glossy black bead eyes, small felt nose, stitched felt mouth; when a reference image is attached for them keep their face, hair and clothes 100% identical to it.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (plain felt wall, chalkboard or soft sky/foliage) — titles and speech bubbles will be added later. Keep faces away from the bottom 16%.
`;

const TAIL = `
Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, chalk writing, symbols, signs, labels, screens with writing, speech bubbles, emoji or watermarks anywhere. No real brands, no logos, no flags. No rings, holes or dense dot patterns anywhere (no polka dots, no speckles, no grids). No cartoon motion lines. Keep Mongle's open bead eyes plain glossy black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.
`;

const W = {
  campus: 'WORLD: a bright sunny Korean university campus courtyard in the morning, all needle-felt: a warm honey-wood felt park bench under soft sage-green felt trees, a softly blurred warm brick campus building far behind, soft pale blue felt sky and calm foliage in the top 22%, warm cheerful daylight.',
  street: 'WORLD: a sunny afternoon quiet Seoul neighbourhood alley, all needle-felt: a warm cream-stone felt wall on the side, soft terracotta brick felt sidewalk, gentle afternoon sunlight casting soft shadows, calm plain cream wall and muted sky in the top 22%.',
  lecture: 'WORLD: a bright sunlit Korean university lecture hall in the daytime, all needle-felt: a large plain dark-green felt chalkboard (completely blank, zero chalk marks or writing) on a cream wall, a honey-wood felt professor podium and warm wooden felt student desks, calm plain dark-green chalkboard and cream wall in the top 22%.',
};

const R = {
  m: 'docs/캐릭터/정본_4K/몽글_본체.png',
  friend: 'docs/마케팅/LAB_말로해_20261208/판/ian_root_074809.png',
  adult: 'docs/마케팅/LAB_맛있을때_mn_20261207/판/owner_root_150931.png',
};

const FRIEND = 'FRIEND (the Korean male college friend, reference image): the felt doll of a friendly Korean college man around twenty from the reference — same face and wavy dark-brown hair — wearing a plain dark-navy felt crewneck sweatshirt over a white collared tee, plain charcoal pants.';
const ADULT = 'ADULT (the Korean passerby woman in her fifties, reference image): the felt doll of a warm Korean woman in her fifties from the reference — same face, same wavy dark-brown hair in a low bun — wearing a plain camel-beige wool felt coat and a soft cream felt scarf (no apron).';
const PROF = 'PROFESSOR (the Korean university professor): a dignified felt doll of a Korean professor in his late fifties with neat salt-and-pepper grey-black felt hair, round thin brown felt-rimmed glasses, a plain brown tweed-textured wool felt jacket over a light cream felt shirt and a dark-navy knit felt vest. Small glossy black bead eyes, small felt nose, stitched felt mouth.';

const shots = {
  s1: [['m', 'friend'], W.campus, `${FRIEND}\nWIDE SHOT at bench height. On the LEFT on the wooden felt bench sits MONGLE, relaxed and leaning slightly with round curious bead eyes. On the RIGHT on the same bench sits FRIEND holding open a completely blank plain cream felt notebook (zero writing, zero lines) on his lap and pointing one finger casually at it as he asks Mongle a question with an easy playful grin.`],
  s2: [['m', 'friend'], W.campus, `${FRIEND}\nMEDIUM CLOSE SHOT at bench height. On the LEFT on the bench, MONGLE tilts its coral wool dome playfully to one side, bead eyes curved into carefree happy arcs, gentle pink blush, relaxed posture. On the RIGHT, FRIEND chuckles warmly with a relaxed smile, the blank cream felt notebook resting on his lap.`],
  s3: [['m', 'adult'], W.street, `${ADULT}\nWIDE SHOT at sidewalk level. On the LEFT on the felt sidewalk sits MONGLE looking up with round slightly startled bead eyes. On the RIGHT stands ADULT in her camel felt coat and cream scarf, leaning gently forward with a polite smile and gesturing softly down the street as she asks for directions.`],
  s4: [['m'], W.street, `EXTREME CLOSE-UP of MONGLE alone in the sunny alley: a small subtle startled beat — MONGLE's coral dome tenses slightly upright, its two glossy black bead eyes widen slightly (still pure solid black with NO whites), ONE small light-blue felt sweat drop sits near its temple, light pink blush. Calm plain cream felt wall softly blurred behind. Nobody else in frame.`],
  s5: [['m', 'adult'], W.street, `${ADULT}\nMEDIUM CLOSE SHOT. On the LEFT in the foreground, MONGLE bows its whole coral wool dome politely forward at a gentle 45-degree angle, bead eyes soft and apologetic, light pink blush. On the RIGHT, ADULT smiles kindly and nods warmly in appreciation.`],
  s6: [['m'], W.lecture, `${PROF}\nWIDE SHOT in the university lecture hall. On the RIGHT standing behind the wooden felt podium in front of the large blank dark-green felt chalkboard, PROFESSOR stands tall holding a plain wooden pointer/hand gesturing toward Mongle with a serious expectant look behind his round glasses. On the LEFT at the front wooden felt student desk sits MONGLE looking very small and stiffly frozen. In the blurred far background, two indistinct felt classmates sit quietly. Calm blank dark-green chalkboard in the top 22%.`],
  s7: [['m'], W.lecture, `EXTREME CLOSE-UP of MONGLE alone on the wooden lecture-hall desk — KEY COMIC MOMENT! MONGLE's whole coral dome has squashed and shrunk way down into a tiny panicked little bean shape, intense bright-RED felt blush across its cheeks, bead eyes squeezed tightly into two tiny panicked curved stitched lines (NO whites, NO mouth, NO nose, NO arms), THREE distinct light-blue felt sweat drops popping off around its head. Calm plain dark-green felt chalkboard softly blurred in the background.`],
  s8: [['m'], W.lecture, `MEDIUM CLOSE SHOT of MONGLE alone on the wooden felt desk in the lecture hall: MONGLE has bowed its whole coral dome dramatically all the way forward at a rigid 90-degree angle, stretched low and flat in utmost formal respect, bead eyes squeezed tight into two firm curved stitched lines, rosy pink blush, one tiny sweat drop. Blank dark-green chalkboard softly blurred behind.`],
  s9: [['m', 's6'], W.lecture, `${PROF} Keep PROFESSOR 100% identical to the professor in the second reference image (same face, salt-and-pepper hair, round brown glasses, brown tweed felt jacket and navy vest).\nWIDE SHOT in the lecture hall — WARM REVERSAL! On the RIGHT behind the wooden podium, PROFESSOR throws his head back in a big hearty warm laugh, eyes curved into happy arcs, clapping both felt hands cheerfully! On the LEFT at the wooden desk, MONGLE has popped back upright, dome round and relieved, bead eyes bright and shining, soft pink blush. Two blurred felt classmates smile behind.`],
  s10: [['m', 'friend'], W.lecture, `${FRIEND} Keep FRIEND 100% identical to the college friend reference image (same face, wavy dark-brown hair, dark-navy crewneck sweatshirt over white collar).\nMEDIUM CLOSE SHOT at the wooden student desk after class with warm afternoon sunlight from a side window. NEW COMIC TWIST! On the RIGHT standing casually beside the desk leans FRIEND, looking down at Mongle with an amused, puzzled wry smile, eyebrows raised and ONE light-blue felt sweat drop on his temple. On the LEFT on top of the desk, overly stiff MONGLE is bowing its whole coral dome all the way forward at a dramatic rigid 90-degree angle toward its own friend, eyes squeezed tightly shut in formal panic!`],
};

const out = {};
for (const [k, [refs, world, scene]] of Object.entries(shots)) {
  const names = refs.map((r, i) => `(${i + 1}) ${r === 'm' ? 'Mongle reference' : r === 's6' ? 'previous panel with PROFESSOR' : r.toUpperCase() + ' reference'}`);
  fs.writeFileSync(path.join(here, `${k}.txt`), `${HEAD}\n${world}\n\nAttached images in order: ${names.join(', ')}.\n\nSCENE:\n${scene}\n${TAIL}`);
  out[k] = refs.map((r) => R[r] || `@${r}`);
}
fs.writeFileSync(path.join(here, '_참고.json'), JSON.stringify(out, null, 1) + '\n');
console.log('M78 prompts written:', Object.keys(shots).join(' '));
