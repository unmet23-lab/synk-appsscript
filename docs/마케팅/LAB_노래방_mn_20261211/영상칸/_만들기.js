// M87 「노래방」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_노래방_mn_20261211/영상칸/_만들기.js [판]
// M103 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」).
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(12-09 몽글 입 규칙 — 코 · 입 없음). tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_*.png를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle's two eyes are ALWAYS plain glossy solid black beads, even when surprised: NO white of the eye, NO pupils, NO eyebrows. Mongle has ABSOLUTELY NO mouth, NO smile line, NO grin, NO open mouth, and NO nose anywhere on its smooth round coral wool face: when it speaks, sings or reacts, ONLY its whole dome stretches and bounces a little while the lower face stays completely blank coral wool. Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body.";
const PP = ' The felt doll-people keep exactly the same faces, hair and clothes as in the start frame in every frame (the young man in a navy sweater, the young woman in a cream coat and grey scarf); their hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' The big TV screen stays plain glowing colour with no writing. No signs, no labels, no writing, no numbers anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴]
const clips = [
  ['s1', 3, 'Wide shot of the felt karaoke room from the start frame. ACTION: From 0 to 1 s the young man by the screen lowers his microphone with a happy bow; from 1 to 3 s the young woman jumps up from the sofa shaking her felt tambourine high above her head, cheering with her mouth open, while Mongle at the left end of the sofa leans forward, its whole dome tilting in curiosity.',
    'shaking her felt tambourine high above her head', 'waving her felt tambourine high above her head', true],
  ['s2', 3, 'Extreme close-up of Mongle on the sofa from the start frame. ACTION: From 0 to 3 s Mongle bounces up and down on the cushion three times with excitement, its whole dome stretching tall on each bounce and squashing on each landing, its eyes sparkling and its blush glowing pinker.',
    'Mongle bounces up and down on the cushion three times', 'Mongle hops up and down on the cushion three times', true],
  ['s3', 3, 'Medium close shot at table height from the start frame. ACTION: From 0 to 1 s the young man points up at the glowing screen; from 1 to 3 s he slides the chunky grey karaoke remote across the low table toward the left edge with his other hand, raising his eyebrows with a friendly questioning grin as he speaks.',
    'he slides the chunky grey karaoke remote across the low table', 'he pushes the chunky grey karaoke remote across the low table', false],
  ['s4', 3, 'Extreme close-up on the low table from the start frame. ACTION: From 0 to 1.2 s Mongle leans its whole dome forward and presses down hard on the big round button of the grey remote, its body squashing flat with effort; at 1.2 s the remote panel glows a little brighter; from 1.2 to 3 s Mongle springs back up proudly, eyes turning into happy arcs.',
    'presses down hard on the big round button of the grey remote', 'squashes its whole round armless dome down on the big round button of the grey remote (its scalloped bottom hem stays flat on the table — no legs, feet, arms or stubs ever appear underneath or at the sides)', true],
  ['s5', 4, 'Wide shot of the karaoke room toward the door from the start frame. ACTION: From 0 to 1 s the little light on the intercom box blinks; from 1 to 4 s behind the small glass window in the door the smiling owner raises a big thumbs-up and nods, and the young man and young woman on the sofa turn toward the door and clap their hands together in delight; Mongle on the sofa bobs once.',
    'the smiling owner raises a big thumbs-up and nods', 'the smiling owner lifts a big thumbs-up and nods', true],
  ['s6', 3, 'Medium close shot of Mongle at the mic stand from the start frame. ACTION: From 0 to 1 s the young woman\'s hand slides the mic stand right in front of Mongle and leaves the frame; from 1 to 3 s Mongle closes its eyes into calm curved lines and slowly stretches its whole dome taller and taller, swaying gently from side to side as if singing a long, long note.',
    'slowly stretches its whole dome taller and taller', 'slowly grows its whole dome taller and taller', true],
  ['s7', 3, 'Wide shot of the whole karaoke room from the start frame. ACTION: From 0 to 3 s Mongle stays stretched tall at the mic stand with eyes closed, swaying slowly as it sings a long note, while the bottom of its dome bounces down on the grey remote at the table edge three times in quick little taps; on the sofa the young man and young woman sit frozen with tambourines stopped in mid-air, their mouths slowly dropping open as they stare at the screen.',
    'the bottom of its dome bounces down on the grey remote at the table edge three times', 'the whole smooth round armless dome leans sideways and its scalloped bottom hem squashes down on the grey remote lying right against it three times (the hem stays a plain scalloped edge — no arm, hand or tentacle ever reaches out)', true],
  ['s8', 3, 'Close shot from behind the sofa from the start frame. KEY MOMENT. ACTION: From 0 to 0.5 s the big screen flashes brighter gold; from 0.5 to 3 s plain coloured felt confetti squares tumble slowly down through the air, the young man and young woman in the foreground stay frozen with mouths wide open and tambourines held still, and Mongle behind them bobs up and down proudly with happy arc eyes.',
    'plain coloured felt confetti squares tumble slowly down through the air', 'plain coloured felt confetti squares drift slowly down through the air, while Mongle only bobs its smooth round armless dome gently up and down in place (it never raises, waves or spreads anything — no arms, no hands, no limbs appear at any moment)', true],
  ['s9', 3, 'Medium close shot of the two friends kneeling on the floor from the start frame. ACTION: From 0 to 3 s the young man and young woman shuffle forward on their knees and thrust their tambourines toward the camera together, shaking them eagerly, shouting together with bright begging faces.' + NOM,
    'thrust their tambourines toward the camera together', 'push their tambourines toward the camera together', false],
  ['s10', 3, 'Extreme close shot at table height from the start frame. ACTION: From 0 to 1 s the young woman points up toward the microphone with an excited grin while the young man lifts the grey remote; from 1 to 3 s both freeze, staring down at the remote panel with mouths falling open in disbelief, while Mongle beside them sways happily from side to side with blissful arc eyes.',
    'both freeze, staring down at the remote panel with mouths falling open', 'both stop dead, staring down at the remote panel with mouths falling open', true],
];
const 지시 = { 모델: 'M87 노래방 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
// 「초」는 샷 길이(3 · 4초)다 — 편에서는 s3 · s5 영상을 0.9 · 0.83배로 늦춰 3.2 · 4.8초 칸을 채운다(목소리는 늦추지 않음, 화면 글 시간은 ㉓가 잰다)
const 계획 = { _예산: 200, _배우는말: [
  { 말: '한 곡 더', 한글: '한 곡 더!', 읽기: 'хан гог до!', 뜻: 'Дахиад нэг дуу!', 초: 2.6, 칸: ['s2'], 음성: ['m2'] },
  { 말: '예약했어', 한글: '예약했어?', 읽기: 'еяк хэссо?', 뜻: 'Дуугаа захиалсан уу?', 초: 3.0, 칸: ['s3'], 음성: ['i3'] },
  { 말: '서비스 들어왔다', 한글: '서비스 들어왔다!', 읽기: 'собисы дыроватта!', 뜻: 'Үнэгүй цаг нэмэгдлээ!', 초: 4.0, 칸: ['s5'], 음성: ['h5'] },
] };
for (const [id, dur, text, k1, k2, mongle] of clips) {
  const 판 = 판of(id);
  const t = (판 === 'b' ? text.replace(k1, k2) : text) + (mongle ? MB : NOM.trim() ? '' : '') + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
