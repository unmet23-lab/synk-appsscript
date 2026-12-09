// M83 「친구가 힘들 때 먹구름 걷어 주는 말」 영상칸/계획.json · 지시문.json 만들기
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle is COMPLETELY SILENT with a smooth uninterrupted coral felt face below its glossy solid black bead eyes — NEVER open or draw a mouth, lips, teeth or nose, and NEVER grow arms, hands, flippers or legs on any frame. Mongle's two eyes are ALWAYS plain glossy solid black beads with NO white of the eye, NO pupils, NO eyebrows. Mongle shows feeling ONLY by gently tilting, squashing or bouncing its whole smooth dome.";
const PP = ' The Korean friend felt doll keeps the exact same face, wavy dark-brown hair, brown wool coat and deep-navy felt scarf as in the start frame in every frame; his hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no writing, no text on phone screens, no numbers anywhere. No round bokeh dots. No snow or rain outside the tiny personal felt cloud. Nothing is drawn over the picture. The camera does not move.';

const clips = [
  ['s1', 3, 'Wide shot on the winter night felt park bench from the start frame. ACTION: From 0 to 1.5 s the Korean friend in the brown coat lets out a slow heavy sigh and bows his head slightly lower over his blank glowing phone while tiny blue felt raindrops drift slowly down from the dark felt cloud hovering only above his head; from 1.5 to 3 s Mongle on the left leans gently toward him with caring bead eyes.',
    'lets out a slow heavy sigh and bows his head slightly lower', 'heaves a slow quiet sigh and drops his head slightly lower', true],
  ['s2', 5, 'Medium close shot on the park bench from the start frame. ACTION: From 0 to 1.8 s Mongle leans softly against the friend\'s brown-coated arm with a gentle tender silent nod; from 1.8 to 5 s the friend glances sideways at Mongle with softened eyes while the dark cloud above him stays still with zero raindrops.',
    'leans softly against the friend\'s brown-coated arm', 'rests softly against the friend\'s brown-coated arm', true],
  ['s3', 3, 'Medium close shot on the park bench from the start frame. ACTION: From 0 to 1.2 s Mongle nods its coral wool dome gently twice in silent comfort; from 1.2 to 3 s the small grey felt cloud above the friend shrinks visibly smaller and lighter while the friend lifts his chin slightly.',
    'shrinks visibly smaller and lighter', 'fades visibly smaller and lighter', true],
  ['s4', 3, 'Extreme close-up of the friend\'s face under the warm amber streetlamp from the start frame. ACTION: From 0 to 1.8 s the friend slowly raises his gaze and a soft warm smile grows across his stitched mouth as his eyes brighten gently; from 1.8 to 3 s the tiny last wisp of grey cloud above his hair dissolves cleanly away.' + NOM,
    'a soft warm smile grows across his stitched mouth', 'a gentle warm smile spreads across his stitched mouth', false],
  ['s5', 5, 'Medium close shot on the bench under the clear crescent moon sky from the start frame. ACTION: From 0 to 2 s Mongle leans forward with a firm warm reassuring bounce, silently; from 2 to 5 s the friend blinks warmly and nods with a grateful smile under the clear moonlit sky.',
    'leans forward with a firm warm reassuring bounce', 'tips forward with a firm warm reassuring bounce', true],
  ['s6', 5, 'Wide shot on the bench under the clear starry night sky from the start frame. ACTION: From 0 to 2 s Mongle bounces cheerfully twice with bright happy arc eyes, silently; from 2 to 5 s the friend smiles brightly and glances affectionately down at the small brown paper bag sitting beside him on the bench while the golden felt stars glimmer gently.',
    'glances affectionately down at the small brown paper bag', 'looks warmly down at the small brown paper bag', true],
  ['s7', 3, 'Medium close shot on the bench from the start frame. ACTION: From 0 to 1.5 s the friend smiles brightly, gives Mongle an appreciative nod and starts rising smoothly from the bench while gesturing cheerfully; from 1.5 to 3 s Mongle bounces excitedly once ready to follow.',
    'starts rising smoothly from the bench while gesturing cheerfully', 'begins standing smoothly from the bench while gesturing cheerfully', true],
  ['s8', 3, 'Extreme close-up of the plain felt smartphone on the wooden bench from the start frame. ACTION: From 0 to 0.8 s the plain felt smartphone lies still; from 0.8 to 2 s the blank cool-blue screen pulses brightly once with a sharp alert flash and subtle tiny buzz vibration on the wood; from 2 to 3 s the blank blue screen stays lit steadily.' + NOM,
    'pulses brightly once with a sharp alert flash', 'lights up brightly once with a sharp alert glow', false],
  ['s9', 3, 'Wide shot on the winter night bench from the start frame. REVERSAL. ACTION: From 0 to 1.2 s Mongle collapses flat and tiny on the bench as the dark felt raincloud drops down right over Mongle\'s head with tiny blue raindrops falling; from 1.2 to 3 s the friend beside Mongle sits right back down with gentle concern and reaches smoothly into the small brown paper bag with both hands.',
    'collapses flat and tiny on the bench', 'slumps flat and tiny on the bench', true],
  ['s10', 3, 'Extreme close-up of tearful Mongle on the bench from the start frame. ACTION: From 0 to 1.2 s Mongle droops quietly under the dark cloud shadow as two tiny glossy blue felt teardrops glisten at its eyes; from 1.2 to 3 s the friend\'s two felt hands enter gently from the right and softly pull the warm white felt steamed bun cleanly apart into two halves.',
    'softly pull the warm white felt steamed bun cleanly apart', 'gently break the warm white felt steamed bun cleanly apart', true],
  ['s11', 3, 'Medium close shot on the starry bench from the start frame. ENDING PAYOFF. ACTION: From 0 to 1.2 s the friend smiles tenderly and sets the warm white felt bun half down right in front of Mongle as he speaks warmly; from 1.2 to 3 s the glowing red wool-felt heart above Mongle\'s head bobs gently upward while Mongle bounces back bright and happy with radiant curved arc eyes and rosy cheeks.',
    'sets the warm white felt bun half down right in front of Mongle', 'places the warm white felt bun half gently in front of Mongle', true],
];

const 지시 = { 모델: 'M83 힘들때 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = {
  _예산: 200,
  _배우는말: [
    { 말: '많이 힘들었지?', 한글: '많이 힘들었지?', 읽기: 'мани химдырөжжи?', 뜻: 'Их хэцүү байсан биз дээ?', 초: 4.1, 칸: ['s2'], 음성: ['m2'] },
    { 말: '수고했어.', 한글: '수고했어.', 읽기: 'сугохэссө.', 뜻: 'Чи их хичээсэн шүү.', 초: 3.0, 칸: ['s3'], 음성: ['m3'] },
    { 말: '네 잘못 아니야.', 한글: '네 잘못 아니야.', 읽기: 'нэ жалмөт ания.', 뜻: 'Чиний буруу биш ээ.', 초: 3.6, 칸: ['s5'], 음성: ['m5'] },
    { 말: '따뜻한 거 먹으러 가자!', 한글: '따뜻한 거 먹으러 가자!', 읽기: 'ттаттытхан гө могырө гажа!', 뜻: 'Халуун юм идэхээр явъя!', 초: 5.0, 칸: ['s6'], 음성: ['m6'] },
  ],
};

for (const [id, dur, text, k1, k2, mongle] of clips) {
  const 판 = 판of(id);
  const t = (판 === 'b' ? text.replace(k1, k2) : text) + (mongle ? MB : '') + PP + ST;
  지시.클립.push({ id, prompt: t });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(dur * 3), dur: `${dur}초`, proj: 'omni', start: id, key: 판 === 'b' ? k2 : k1 };
}
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지시, null, 2) + '\n');
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(계획, null, 2) + '\n');
console.log(`M83 ${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
