// M71 사장님 다시 캐스팅(12-07 15시 회차) — 12-07 유호님 확정 「현실 한국인 배역은 마린·까몽 말고 PULSE 모델 펠트 인형」.
// 마린이 사장님으로 나온 시작 그림(영상칸/시작/s1~s4 · s7 · s8)을 그대로 두고 사장님만 PULSE F06 은정 펠트 판(판/owner_root_150931.png)으로 바꾼다.
// 저장소 뿌리에서 node docs/마케팅/LAB_맛있을때_mn_20261207/판/_사장님바꾸기.js → 판/<칸>o.txt
const fs = require('fs');
const path = require('path');
const here = __dirname;
const pose = {
  s1: 'standing at the RIGHT end of the table holding the round wooden tray against her chest, her whole body drooping in disappointment: head tilted down, shoulders slumped, a small sad pout',
  s2: 'standing in the RIGHT background beside the table with the tray held at her side, her head lifting up in surprise, eyebrows raised, starting to perk up',
  s3: 'in the RIGHT background spinning happily on one foot, the round tray held up high above her head in one small felt hand, a big delighted smile',
  s4: 'in the RIGHT background jumping up with joy, both small felt hands hugging the round tray to her chest, both feet off the floor, beaming',
  s7: 'standing at the RIGHT end of the table holding the round tray to her chest, head tilted bashfully, rosy cheeks, a shy happy smile, both feet together',
  s8: 'standing at the table, having just set down the big new plate of crab and two fresh rice bowls; the round tray held at her side in one small felt hand, her other hand gesturing to the plate with an open palm, smiling proudly',
};
const 까몽있음 = { s1: true, s2: false, s3: true, s4: true, s7: true, s8: true };
for (const [k, p] of Object.entries(pose)) {
  const refs = ['(1) the current panel to keep', '(2) THE OWNER reference', '(3) Mongle reference'];
  if (까몽있음[k]) refs.push('(4) Kkamong reference');
  const txt = `Use your image generation tool to create exactly ONE image. Do not write code, do not edit files, do not run shell commands. After the image is generated, reply with one short line describing it.

TASK: Recreate image (1) as faithfully as possible — same handmade needle-felt miniature diorama, same portrait 9:16 framing, same camera angle and shot size, same bright midday Korean home-style lunch restaurant, same low honey-wood felt table, same dishes, same positions, poses and expressions of Mongle${까몽있음[k] ? ' and Kkamong' : ''}, same lighting, and keep the TOP 22% of the image calm and uncluttered — with ONE change only:

REPLACE the navy-blue helmet mascot with yellow lens eyes (the restaurant owner in image (1)) with THE OWNER from image (2): the needle-felt wool doll of a Korean woman in her mid-forties — felted wool skin with soft rosy felt cheeks, small glossy black bead eyes, small soft felt nose, gentle stitched felt mouth, shoulder-length dark brown wool hair loosely tied in a low bun, plain cream felt long-sleeve top, plain mustard-yellow felt apron with nothing written on it, brown felt trousers, dark brown felt shoes, one round honey-wood felt tray. Keep her face, hair and clothes 100% identical to image (2). She stays at the same place in the frame where the old owner was, at a natural human-doll scale next to the table (her head clearly above the table top), ${p}. No navy helmet mascot anywhere any more.

Mongle${까몽있음[k] ? ' and Kkamong stay' : ' stays'} 100% identical to the canon references: MONGLE is the coral-pink needle-felted dome with a scalloped hem and one thin cream running stitch, glossy black bead eyes with NO whites, NO arms, NO legs, NO hands ever.${까몽있음[k] ? ' KKAMONG is the small dark-brown fluffy felt baby dragon-bat with pointed ears, small lime-green felt bat wings, a curled tail with lime-green felt spikes and round glossy black eyes with a thin lime-green rim; it has NO arms and NO hands.' : ''}

Attached images in order: ${refs.join(', ')}.

Only the characters in image (1), with the owner replaced. Everything is handmade needle-felt and wool miniature craft. Absolutely no text, letters, numbers, symbols, signs, menu boards, speech bubbles, emoji or watermarks anywhere. No chopsticks or spoons held by anyone. No glasses, no jewellery. No steam, no smoke, no cartoon motion lines.
`;
  fs.writeFileSync(path.join(here, `${k}o.txt`), txt);
}
console.log('ok', Object.keys(pose).join(' '));
