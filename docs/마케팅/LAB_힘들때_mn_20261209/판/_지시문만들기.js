// M83 「친구가 힘들 때 먹구름 걷어 주는 말」 시작 그림 지시문 — node docs/마케팅/LAB_힘들때_mn_20261209/판/_지시문만들기.js
// 몽글 = 정본_4K/몽글_본체.png(12-09 표정 정본 — 코 · 입 · 팔 · 다리 없음)
// 친구 = 이안 펠트(LAB_말로해_20261208/판/ian_root_074809.png — 갈색 겨울 코트 + 짙은 남색 펠트 목도리 전 컷 고정)
const fs = require('fs');
const path = require('path');
const here = __dirname;

const HEAD = `IMAGE BRIEF — one panel of a vertical heartfelt comedy short: a handmade needle-felt miniature diorama photographed with a macro lens, portrait 9:16 (1080x1920), gentle depth of field, cozy handmade wool-felt textures everywhere, warm and touching yet crisp and refined (for young adults learning Korean). Everything — people, bench, streetlamp, cloud, raindrops, hoppang bun, paper bag, stars — is handmade needle-felt and wool craft.

MONGLE (the Mongolian friend, keep 100% identical to the attached Mongle reference): the coral-pink needle-felted wool dome-shaped mascot — coral wool colour, fine felted fuzz, scalloped bottom hem with one thin continuous cream running stitch, two glossy solid black bead eyes with NO whites. Mongle has NO nose and NO mouth, ever, in every emotion. Its feelings show ONLY through its bead eyes (round glossy black beads, happy curved arcs, or tiny light-blue felt teardrops), pink felt blush, and the tilt, squash and stretch of its whole soft dome body. Mongle has NO arms, NO legs, NO hands, NO feet, NO fins, NO tail and NO neck, ever — its sides are always smooth and round, it NEVER holds anything. Mongle is about knee-high to the adult doll-people.

FRIEND (keep 100% identical to the attached friend reference in EVERY panel): the felt doll of a Korean man about twenty from the reference — same face and wavy dark-brown hair — ALWAYS wearing the EXACT same plain warm-brown winter wool felt coat and a plain deep-navy felt scarf wrapped around his neck, plain dark charcoal trousers. Small glossy black bead eyes, small felt nose, stitched felt mouth.

LAYOUT: keep the TOP 22% of the image calm and uncluttered (plain deep-navy felt night sky, gentle crescent moon or stars only when specified) — titles and speech bubbles will be added later. Keep faces away from the bottom 16%.
`;

const TAIL = `
Only the characters named in this panel, nobody else. Absolutely no text, letters, numbers, symbols, signs, labels, logos, screens with readable writing, speech bubbles, emoji or watermarks anywhere. No real brands, no flags. No polka dots, no dense speckles, no grids. No falling snow or rain across the whole sky — the winter night sky is always clear deep-navy wool felt; rain drops appear ONLY directly under the tiny personal felt cloud when specified. No cartoon motion lines. Keep Mongle's open bead eyes plain glossy solid black with no whites; Mongle has NO nose, NO mouth, NO arms, NO hands, NO legs and NO feet.
`;

const W = {
  night: 'WORLD: a quiet, clear winter night in a cozy Seoul neighbourhood park, all needle-felt: a warm honey-wood felt park bench under one softly glowing warm-amber felt streetlamp on the side, soft dark evergreen felt bushes blurred behind, a clear calm deep-navy wool-felt night sky in the top 22%.',
  nightMoon: 'WORLD: the same clear winter night Seoul park bench under the warm-amber felt streetlamp, all needle-felt: clear deep-navy wool-felt night sky in the top 22% with a soft pale-yellow felt crescent moon glowing gently.',
  nightStars: 'WORLD: the same clear winter night Seoul park bench under the warm-amber felt streetlamp, all needle-felt: clear deep-navy wool-felt night sky with the soft pale-yellow felt crescent moon and three small gentle warm-gold felt stars shining softly.',
};

const R = {
  m: 'docs/캐릭터/정본_4K/몽글_본체.png',
  friend: 'docs/마케팅/LAB_말로해_20261208/판/ian_root_074809.png',
};

const shots = {
  s1: [['m', 'friend'], W.night, `WIDE SHOT at bench height. On the RIGHT of the wooden felt bench sits FRIEND in his brown wool coat and deep-navy scarf, head bowed low looking down sadly at a plain blank glowing felt smartphone in his hands; beside him on the bench sits a small unopened plain kraft-brown felt paper bag. Hovering ONLY right above Friend's head is one plump dark-grey wool-felt raincloud with four tiny light-blue felt raindrops hanging beneath it. On the LEFT of the bench sits MONGLE watching Friend with gentle worried bead eyes, beside a second plain blank dark felt smartphone resting on the bench.`],
  s2: [['m', 'friend'], W.night, `MEDIUM CLOSE SHOT on the wooden felt bench. MONGLE on the LEFT leans gently against Friend's brown-coated arm with soft warm compassionate bead eyes and gentle pink blush. FRIEND on the RIGHT still sits with shoulders slightly slumped in his brown coat and navy scarf, glancing sideways at Mongle. Directly above Friend's head, the dark-grey felt raincloud is still there, but ALL raindrops have STOPPED — zero raindrops.`],
  s3: [['m', 'friend'], W.night, `MEDIUM CLOSE SHOT on the bench. MONGLE on the LEFT nods its soft coral dome warmly with encouraging curved bead eyes and pink blush. FRIEND on the RIGHT lifts his chin slightly, his expression softening. Directly above Friend's head, the grey felt raincloud has shrunk to HALF its previous size — small and lighter grey, zero raindrops.`],
  s4: [['friend'], W.night, `EXTREME CLOSE-UP of FRIEND's face and navy scarf on the park bench under the warm amber streetlamp glow: Friend lifts his head with gentle relieved bead eyes and a small tender smile forming on his stitched mouth; only a tiny fading wisp of pale grey felt cloud lingers high above his hair. Warm comforting rim light. Mongle is not in this shot.`],
  s5: [['m', 'friend'], W.nightMoon, `MEDIUM CLOSE SHOT on the bench. MONGLE on the LEFT leans forward firmly with bright earnest solid black bead eyes and rosy cheeks, encouraging its friend. FRIEND on the RIGHT looks at Mongle with warm clear eyes and a grateful smile. Above Friend's head the raincloud is COMPLETELY GONE — clear deep-navy night sky with soft pale crescent moon glow.`],
  s6: [['m', 'friend'], W.nightStars, `WIDE SHOT at bench height under the starry clear winter night sky. On the LEFT on the bench, MONGLE bounces up happily, dome stretched bright and joyful with curved happy arc eyes. On the RIGHT, FRIEND smiles warmly and glances down affectionately at the small plain kraft-brown felt paper bag sitting untouched beside him on the bench. Clear starry night sky with crescent moon and three warm-gold felt stars.`],
  s7: [['m', 'friend'], W.nightStars, `MEDIUM CLOSE SHOT on the bench. FRIEND on the RIGHT rises half-way up from the bench with a bright cheerful grin, gesturing warmly toward Mongle to head off together, his brown wool coat and navy scarf neat. MONGLE on the LEFT looks up cheerfully ready to hop along.`],
  s8: [['m'], W.nightStars, `EXTREME CLOSE-UP looking slightly down at the wooden park bench surface: MONGLE's plain felt smartphone lying on the wooden bench has just lit up with a bright cool-blue blank glowing screen (ABSOLUTELY NO text, letters, icons or numbers on the screen — just a clean soft cool-blue illuminated felt screen face). Mongle's coral felt edge is softly blurred at the very bottom left corner. Nobody else visible.`],
  s9: [['m', 'friend'], W.nightStars, `WIDE SHOT at bench height — EMOTIONAL REVERSAL! On the LEFT on the wooden bench, MONGLE has collapsed flat and tiny in heartbreak, and NOW a plump dark-grey wool-felt raincloud with three tiny light-blue felt raindrops hovers ONLY over MONGLE's head! On the RIGHT, FRIEND has sat right back down beside Mongle, looking gently concerned as he opens the small kraft-brown felt paper bag on the bench with both hands.`],
  s10: [['m'], W.nightStars, `EXTREME CLOSE-UP of MONGLE on the bench under the shadow of the dark felt raincloud: MONGLE's coral dome is drooped small and sad, two tiny glossy light-blue felt teardrops resting beside its glossy black bead eyes (NO mouth, NO nose, NO arms). Entering gently from the RIGHT side of the frame, FRIEND's two wool-felt hands (brown coat cuffs visible at edge) are gently breaking open a soft round white felt steamed bun (hoppang) cleanly into two warm halves.`],
  s11: [['m', 'friend'], W.nightStars, `MEDIUM CLOSE SHOT on the bench — WARM ENDING PAYOFF! On the RIGHT, FRIEND leans in warmly with a big tender smile, setting one warm white felt hoppang half right on the bench in front of Mongle while holding the other half. On the LEFT, MONGLE has bounced right back round and glowing, bead eyes curved into radiant happy arcs with rosy pink blush — and floating right above Mongle's head, the dark cloud has transformed into one bright plump glowing RED wool-felt heart! Starry night sky softly behind.`],
};

const out = {};
for (const [k, [refs, world, scene]] of Object.entries(shots)) {
  const names = refs.map((r, i) => `(${i + 1}) ${r === 'm' ? 'Mongle reference' : 'FRIEND reference'}`);
  fs.writeFileSync(path.join(here, `${k}.txt`), `${HEAD}\n${world}\n\nAttached images in order: ${names.join(', ')}.\n\nSCENE:\n${scene}\n${TAIL}`);
  out[k] = refs.map((r) => R[r]);
}
fs.writeFileSync(path.join(here, '_참고.json'), JSON.stringify(out, null, 1) + '\n');
console.log('M83 prompts written:', Object.keys(shots).join(' '));
