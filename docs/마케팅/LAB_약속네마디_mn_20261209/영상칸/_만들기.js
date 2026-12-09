// M77 「떠나기 전 어른께 하는 약속 네 마디」 영상칸/계획.json · 지시문.json 만들기
// 저장소 뿌리에서 node docs/마케팅/LAB_약속네마디_mn_20261209/영상칸/_만들기.js [판]
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads or simple curved black arc eyes: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO grin, and NO nose in EVERY single frame — even when happy, speaking, or laughing, the coral-pink wool below its eyes stays completely blank smooth felt. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PP = ' The felt grandma keeps exactly the same face, silver hair bun, glasses, cardigan and floral skirt as in the start frame in every frame; her hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no labels, no writing, no numbers anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴]
const clips = [
  ['s1', 3, 'Wide shot in the warm cozy felt boarding-house bedroom at night from the start frame. ACTION: From 0 to 1.2 s the silver-haired felt grandma sitting beside the half-packed open navy suitcase leans gently toward Mongle with a worried warm look and gestures softly toward the suitcase as she speaks; from 1.2 to 3 s Mongle stretches its whole round coral-pink dome tall and leans eagerly toward her with attentive glossy black bead eyes.',
    'leans gently toward Mongle with a worried warm look', 'tilts gently toward Mongle with a worried warm look', true],
  ['s2', 4, 'Medium close shot beside the open navy suitcase from the start frame. ACTION: From 0 to 1.5 s Mongle bows its whole round dome politely forward once toward the grandma with a neat little bounce; from 1.5 to 4 s the grandma smiles warmly and gently tucks a bright glass-lidded felt side-dish container into the open navy suitcase with both hands.',
    'tucks a bright glass-lidded felt side-dish container into the open navy suitcase', 'places a bright glass-lidded felt side-dish container into the open navy suitcase', true],
  ['s3', 5, 'Wide shot in the cozy room from the start frame. ACTION: From 0 to 1.6 s Mongle puffs its dome up brightly and tilts proudly toward the grandma; from 1.6 to 5 s the grandma wraps the cozy mustard-yellow knit felt scarf snugly around Mongle\'s lower dome and softly adds two more colorful felt food containers into the growing pile inside the navy suitcase.',
    'wraps the cozy mustard-yellow knit felt scarf snugly around Mongle\'s lower dome', 'drapes the cozy mustard-yellow knit felt scarf snugly around Mongle\'s lower dome', true],
  ['s4', 3, 'Close-up of the overflowing open navy felt suitcase from the start frame. ACTION: From 0 to 1.8 s the grandma\'s felt hands tuck another stack of colorful felt side-dish containers and chunky knit winter socks on top of the already bulging mound inside the navy suitcase; from 1.8 to 3 s the stacked containers settle with a soft cozy cushiony bounce.' + NOM,
    'tuck another stack of colorful felt side-dish containers and chunky knit winter socks', 'nestle another stack of colorful felt side-dish containers and chunky knit winter socks', false],
  ['s5', 5, 'Medium close shot beside the bulging suitcase from the start frame. ACTION: From 0 to 1.6 s Mongle wearing the mustard-yellow scarf bounces upward once eagerly and nods its whole dome happily toward the grandma; from 1.6 to 5 s the grandma beams with delight and stacks yet another colorful felt side-dish container higher onto the towering mountain inside the suitcase.',
    'stacks yet another colorful felt side-dish container higher onto the towering mountain', 'adds yet another colorful felt side-dish container higher onto the towering mountain', true],
  ['s6', 3, 'Wide shot in the warm bedroom from the start frame. ACTION: From 0 to 1 s the stuffed navy suitcase lid springs open wider as a couple of light felt socks bob up slightly on top of the mountain of containers; from 1 to 3 s Mongle beside the suitcase flinches slightly backward, its round glossy black bead eyes widening into tiny surprised dots as it stares up at the towering mound.',
    'the stuffed navy suitcase lid springs open wider', 'the packed navy suitcase lid pops open wider', true],
  ['s7', 4, 'Medium close shot from the start frame. ACTION: From 0 to 1.6 s Mongle wearing the mustard-yellow scarf bows its whole round dome deeply and sincerely forward toward the grandma and holds the bow warmly; from 1.6 to 4 s the grandma touches her cheek gently, her eyes curving into a deeply moved joyful smile as she nods back.',
    'bows its whole round dome deeply and sincerely forward toward the grandma', 'dips its whole round dome deeply and sincerely forward toward the grandma', true],
  ['s8', 3, 'Wide shot in the cozy bedroom from the start frame. ACTION: From 0 to 1.5 s the happy grandma proudly lifts the biggest red-lidded felt kimchi container with both hands and places it right on the peak of the huge overflowing mountain inside the navy suitcase; from 1.5 to 3 s the red-lidded container perches securely on top while the suitcase lid hangs completely unable to close and Mongle stares up in comic awe.',
    'proudly lifts the biggest red-lidded felt kimchi container with both hands', 'happily lifts the biggest red-lidded felt kimchi container with both hands', true],
  ['s9', 3, 'Medium close shot beside the bulging closed-lid suitcase from the start frame. ACTION: From 0 to 1.2 s the grandma laughs playfully and points cheerfully up toward the top of the bulging navy suitcase; from 1.2 to 3 s Mongle springs upward in one adorable little arc and lands softly right on top of the suitcase lid with a gentle squash-and-bounce.',
    'springs upward in one adorable little arc and lands softly right on top', 'hops upward in one adorable little arc and lands softly right on top', true],
  ['s10', 4, 'Wide shot in the warm bedroom from the start frame. KEY ENDING MOMENT. ACTION: From 0 to 4 s the silver-haired grandma and Mongle in its mustard scarf sit side by side on top of the hilariously bulging navy suitcase, bouncing gently up and down together in rhythmic playful hops to press the lid down while the grandma laughs joyfully with curved happy eyes and Mongle bounces rhythmically beside her with curved happy black arc eyes and zero mouth.',
    'bouncing gently up and down together in rhythmic playful hops', 'bobbing gently up and down together in rhythmic playful hops', true],
];

const 지시 = { 모델: 'M77 약속네마디 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 200, _배우는말: [
  { 말: '밥 잘 먹을게요', 한글: '밥 잘 먹을게요!', 읽기: 'паб жал мөгылккэё!', 뜻: 'Хоолоо сайн иднэ ээ!', 초: 3.8, 칸: ['s2'], 음성: ['m2'] },
  { 말: '따뜻하게 입을게요', 한글: '따뜻하게 입을게요!', 읽기: 'ттаттытагэ ибылккэё!', 뜻: 'Дулаан хувцаслана аа!', 초: 4.2, 칸: ['s3'], 음성: ['m3'] },
  { 말: '매일 연락할게요', 한글: '매일 연락할게요!', 읽기: 'мэил ёллакалккэё!', 뜻: 'Өдөр бүр холбоо барина аа!', 초: 4.1, 칸: ['s5'], 음성: ['m5'] },
  { 말: '꼭 다시 올게요', 한글: '꼭 다시 올게요!', 읽기: 'ккок таши олккэё!', 뜻: 'Заавал дахин ирнэ ээ!', 초: 3.8, 칸: ['s7'], 음성: ['m7'] },
] };

for (const [id, dur, text, k1, k2, mongle] of clips) {
  const 판 = 판of(id);
  const t = (판 === 'b' ? text.replace(k1, k2) : text) + (mongle ? MB : '') + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
