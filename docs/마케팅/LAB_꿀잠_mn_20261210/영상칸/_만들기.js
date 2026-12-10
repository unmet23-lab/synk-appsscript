// M103 「꿀잠」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_꿀잠_mn_20261210/영상칸/_만들기.js [판]
// M80 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(12-09 몽글 입 규칙 — 코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_*.png를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO grin, NO open mouth, and NO nose anywhere on its smooth round coral wool face: when it speaks or reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank coral wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PP = ' The felt doll-person keeps exactly the same face, hair and grey hoodie as in the start frame in every frame; his hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no labels, no writing, no numbers anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴]
const clips = [
  ['s1', 3, 'Wide shot in the felt dorm room at night from the start frame. ACTION: From 0 to 1 s the young man in the grey hoodie flings his arms up and the plain white felt papers flutter in the air above him; from 1 to 2 s he flops back onto his navy bed with a happy bounce, laughing, as the papers drift down; from 2 to 3 s Mongle on the desk watches him, its whole dome tilting slowly to one side in curiosity.',
    'he flops back onto his navy bed with a happy bounce', 'he drops back onto his navy bed with a happy bounce', true],
  ['s2', 3, 'Extreme close-up of Mongle from the start frame. ACTION: From 0 to 3 s the felt thought cloud above Mongle bobs gently and the little honey jar and pillow inside it wobble softly; Mongle\'s eyes sparkle, its blush glows pinker and its whole dome tilts slowly to one side, then the other, wondering.',
    'its whole dome tilts slowly to one side, then the other', 'its whole dome leans slowly to one side, then the other', true],
  ['s3', 3, 'Medium close shot at floor level from the start frame. ACTION: From 0 to 3 s Mongle leans its whole squashed dome against the big amber honey jar and pushes it along the felt floor in two short determined shoves toward the head of the bed; the jar slides a little each time and stops with a soft bump against the bed leg; Mongle\'s eyes stay squeezed into determined stitched lines and a sweat drop slides down.',
    'pushes it along the felt floor in two short determined shoves', 'nudges it along the felt floor in two short determined shoves', true],
  ['s4', 3, 'Extreme close-up of the white felt pillow from the start frame. ACTION: From 0 to 3 s a thick glossy ribbon of golden honey keeps pouring slowly from the tipped jar onto the middle of the pillow and spreads outward into a shiny golden puddle that grows bigger; the coral dome at the corner bobs happily once.',
    'keeps pouring slowly from the tipped jar', 'keeps flowing slowly from the tipped jar', true],
  ['s5', 3, 'Wide shot in the dorm room from the start frame. KEY MOMENT. ACTION: From 0 to 1 s Mongle, stuck flat on the honey pillow, tries to rise and its dome lifts a little while glossy honey strings stretch from its wool to the pillow, then it sinks back with a sticky squish; from 1 to 3 s the small chubby felt bee flies in through the open window in a slow wobbly curve toward Mongle, and the young man on the right bed props himself up on one elbow and stares, eyebrows raised.',
    'the small chubby felt bee flies in through the open window in a slow wobbly curve', 'the small chubby felt bee drifts in through the open window in a slow wobbly curve', true],
  ['s6', 3, 'Medium close shot of Mongle on the honey pillow from the start frame. ACTION: From 0 to 3 s Mongle slowly lifts its dome upward and long glossy golden honey strings stretch longer and longer between its wool and the pillow, then it sinks back down with a soft squish; the small felt bee circles slowly above its head; Mongle\'s eyes stay tiny worried dots.',
    'long glossy golden honey strings stretch longer and longer', 'long glossy golden honey strings pull longer and longer', true],
  ['s7', 5, 'Medium close shot of the young man on his bed from the start frame. ACTION: From 0 to 5 s he keeps laughing hard, holding his stomach with one hand, his shoulders rocking, and points gently toward the left with the other hand as he explains something warmly through his laughter; his eyes stay happy arcs.' + NOM,
    'he keeps laughing hard, holding his stomach with one hand', 'he keeps laughing heartily, holding his stomach with one hand', false],
  ['s8', 3, 'Wide shot of the dark dorm room in a soft honey-golden glow from the start frame. ACTION: From 0 to 3 s Mongle sleeps peacefully on the clean pillow, its dome rising and falling slowly with each breath, its sleeping arc eyes calm; on the right bed the young man, eyes closed and half asleep, slowly drags the honey pillow from the foot of his bed up under his head and settles his cheek onto it.',
    'slowly drags the honey pillow from the foot of his bed up under his head', 'slowly pulls the honey pillow from the foot of his bed up under his head', true],
  ['s9', 3, 'Wide shot of the dorm room in bright morning light from the start frame. ACTION: From 0 to 3 s the two little felt bells on the round alarm clock jiggle side to side as it rings; the young man stays asleep face-down on the honey pillow and stirs a little; the small felt bee on his head flutters its wings; Mongle on the left bed blinks at him slowly.',
    'the two little felt bells on the round alarm clock jiggle side to side', 'the two little felt bells on the round alarm clock wobble side to side', true],
  ['s10', 3, 'Extreme close-up of the young man\'s face from the start frame. ACTION: From 0 to 3 s he slowly lifts his head up from the honey pillow and long glossy golden honey strings stretch from his cheek and hair down to the pillow, getting longer; his half-open eyes blink once, dazed, and he mumbles something sleepily; the felt bee on his hair flutters its wings.' + NOM,
    'long glossy golden honey strings stretch from his cheek and hair', 'long glossy golden honey strings pull from his cheek and hair', false],
];
// 장면 심사 v1(맥락 없는 Opus · 넘김 · 볼 이유 2 — 「떨어지는 움직임이 없고 벌이 와도 아무 일이 안 일어난다」)을 받은 둘째 판 — B에 넣으면 이 글 · 시작 그림을 쓴다
const ALT = {
  s5: ['s5b', 'Wide shot in the dorm room from the start frame. KEY MOMENT. ACTION: From 0 to 0.7 s Mongle, hovering just above the honey-covered pillow with its dome squashed in anticipation, drops straight down onto the pillow; at 0.7 s it lands flat with a big sticky SPLAT, its dome squashing wide and glossy golden honey splashing up around its hem in thick drops; from 0.7 to 1.5 s it sinks into the honey and sticks; from 1.5 to 3 s the small chubby felt bee flies in through the open window toward Mongle, and the young man on the right bed props himself up on one elbow and stares, eyebrows raised.', 'drops straight down onto the pillow'],
  s6: ['s6', 'Medium close shot of Mongle on the honey pillow from the start frame. ACTION: From 0 to 1.2 s the small chubby felt bee circles once and lands right on top of Mongle\'s dome; at 1.2 s Mongle startles — its whole dome springs straight up tall in surprise, eyes popping wide, and long glossy golden honey strings stretch very long between its wool and the pillow; from 2 to 3 s the honey strings pull Mongle back down onto the pillow with a soft sticky squish while the bee clings on top, wings fluttering.', 'its whole dome springs straight up tall in surprise'],
};
const 지시 = { 모델: 'M103 꿀잠 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = { _예산: 200, _배우는말: [
  { 말: '꿀잠', 한글: '꿀잠', 읽기: 'кулжам', 뜻: 'Зөгийн бал шиг амттай, гүн нойр', 초: 4.4, 칸: ['s7'], 음성: ['r7'] },
] };
for (const [id, dur, text, k1, k2, mongle] of clips) {
  const 판 = 판of(id);
  const alt = 판 === 'b' && ALT[id];
  const t = (alt ? alt[1] : 판 === 'b' ? text.replace(k1, k2) : text) + (mongle ? MB : '') + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: alt ? alt[0] : id, key: alt ? alt[2] : 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
