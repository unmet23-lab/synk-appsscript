// M78 「교수님 앞에서 '몰라~' 하면?」 영상칸/계획.json · 지시문.json 만들기
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle is COMPLETELY SILENT with a smooth uninterrupted coral felt face below its glossy solid black bead eyes — NEVER open or draw a mouth, lips, teeth or nose, and NEVER grow arms, hands, flippers or legs on any frame. Mongle's two eyes are ALWAYS plain glossy solid black beads with NO white of the eye, NO pupils, NO eyebrows. Mongle shows feeling ONLY by gently tilting, squashing or bouncing its whole smooth dome.";
const PP = ' The felt doll-people keep exactly the same face, hair and clothes as in the start frame in every frame; their hands stay felt doll hands with five fingers.';
const ST = ' No signs, no writing, no chalk text, no numbers anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

const clips = [
  ['s1', 3, 'Wide shot on the sunny felt campus bench from the start frame. ACTION: From 0 to 1.5 s the Korean college friend taps the blank cream felt notebook twice with his finger and leans casually toward Mongle with a cheerful grin as he asks a question; from 1.5 to 3 s Mongle tilts its round coral dome slightly toward the notebook, bead eyes blinking curiously.',
    'taps the blank cream felt notebook twice with his finger', 'points at the blank cream felt notebook twice with his finger', true],
  ['s2', 3, 'Medium close shot on the campus bench from the start frame. ACTION: From 0 to 1.5 s Mongle sways its smooth coral wool dome playfully from side to side with one carefree silent bounce, happy arc eyes glowing; from 1.5 to 3 s the college friend laughs lightly and nods with an easy smile.',
    'sways its smooth coral wool dome playfully from side to side', 'rocks its smooth coral wool dome playfully from side to side', true],
  ['s3', 3, 'Wide shot in the sunny Seoul felt alley from the start frame. ACTION: From 0 to 1.8 s the Korean woman in the camel felt coat leans forward gently and points softly down the alley as she asks politely; from 1.8 to 3 s Mongle turns its dome upward toward her, bead eyes wide and alert.',
    'points softly down the alley as she asks politely', 'gestures softly down the alley as she asks politely', true],
  ['s4', 3, 'Extreme close-up of Mongle alone in the alley from the start frame. ACTION: From 0 to 0.8 s Mongle starts to bounce upward carelessly; from 0.8 to 1.8 s Mongle abruptly freezes mid-motion and pulls its dome slightly back in quiet alarm as the tiny blue sweat drop slides slowly down its temple; from 1.8 to 3 s Mongle stays still with slightly widened glossy solid black bead eyes.',
    'abruptly freezes mid-motion and pulls its dome slightly back', 'suddenly freezes mid-motion and draws its dome slightly back', true],
  ['s5', 5, 'Medium close shot in the alley from the start frame. ACTION: From 0 to 1.8 s Mongle lowers its whole coral dome smoothly into a polite 45-degree bow toward the woman silently and respectfully; from 1.8 to 5 s the woman in the camel coat smiles warmly and nods gently twice with kindness.',
    'lowers its whole coral dome smoothly into a polite 45-degree bow', 'tilts its whole coral dome smoothly into a polite 45-degree bow', true],
  ['s6', 3, 'Wide shot in the sunlit felt university lecture hall from the start frame. ACTION: From 0 to 1.5 s the bespectacled professor behind the wooden podium leans slightly forward and gestures firmly toward Mongle as he calls on Mongle; from 1.5 to 3 s Mongle on the desk freezes completely stiff while the blurred classmates stay motionless in quiet suspense.',
    'gestures firmly toward Mongle as he calls on Mongle', 'points firmly toward Mongle as he calls on Mongle', true],
  ['s7', 3, 'Extreme close-up of Mongle on the lecture-hall desk from the start frame. KEY COMIC MOMENT. ACTION: From 0 to 0.8 s Mongle starts to stretch up carelessly; from 0.8 to 2 s Mongle instantly squashes and shrinks its whole dome down tiny like a little bean, bright red blush deepening across its cheeks, bead eyes squeezing tightly shut as three light-blue felt sweat drops pop out; from 2 to 3 s Mongle holds tiny and frozen.',
    'instantly squashes and shrinks its whole dome down tiny like a little bean', 'rapidly squashes and shrinks its whole dome down tiny like a little bean', true],
  ['s8', 5, 'Medium close shot of Mongle on the wooden desk from the start frame. ACTION: From 0 to 1.2 s Mongle pops straight up from small to full height and then snaps sharply down into a dramatic rigid 90-degree formal bow; from 1.2 to 5 s Mongle holds the stiff 90-degree bow very steadily in silent formality, bead eyes squeezed tight.',
    'snaps sharply down into a dramatic rigid 90-degree formal bow', 'drops sharply down into a dramatic rigid 90-degree formal bow', true],
  ['s9', 3, 'Wide shot in the lecture hall from the start frame. WARM REVERSAL. ACTION: From 0 to 1.5 s the professor behind the podium throws his head back laughing warmly and claps his felt hands cheerfully three times; from 1.5 to 3 s Mongle at the desk stays upright with smooth coral sides and glossy solid black bead eyes, gently bobbing once in quiet relief without opening any mouth or growing arms.',
    'claps his felt hands cheerfully three times', 'claps both felt hands cheerfully three times', true],
  ['s10', 5, 'Medium close shot at the lecture-hall desk after class from the start frame. NEW COMIC TWIST. ACTION: From 0 to 1.5 s the college friend in the navy crewneck leans down casually beside the desk asking cheerfully; from 1.5 to 3 s overly tense Mongle snaps abruptly into a dramatic stiff 90-degree formal bow toward its own friend; from 3 to 5 s the friend blinks, laughs amusedly with one sweat drop sliding down his temple and waves his hand casually.',
    'snaps abruptly into a dramatic stiff 90-degree formal bow toward its own friend', 'drops abruptly into a dramatic stiff 90-degree formal bow toward its own friend', true],
];

const 지시 = { 모델: 'M78 모를때 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = {
  _예산: 180,
  _배우는말: [
    { 말: '몰라~', 한글: '몰라~', 읽기: 'молла~', 뜻: 'Мэдэхгүй ээ', 초: 2.7, 칸: ['s2'], 음성: ['m2'] },
    { 말: '잘 모르겠어요', 한글: '잘 모르겠어요…', 읽기: 'жал морыгэссөё', 뜻: 'Сайн мэдэхгүй байна', 초: 3.6, 칸: ['s5'], 음성: ['m5'] },
    { 말: '잘 모르겠습니다!!', 한글: '잘 모르겠습니다!!', 읽기: 'жал морыгэссымнида!', 뜻: 'Сайн мэдэхгүй байна', 초: 4.2, 칸: ['s8'], 음성: ['m8'] },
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
console.log(`M78 ${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
