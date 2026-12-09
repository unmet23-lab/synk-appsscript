// M90 「한국 약국에서 감기 걸렸을 때」 영상칸/계획.json · 지시문.json 만들기
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MB = " Mongle is COMPLETELY SILENT with a smooth uninterrupted coral felt face below its glossy solid black bead eyes — NEVER open or draw a mouth, lips, teeth or nose, and NEVER grow arms, hands, flippers or legs on any frame. Mongle's two eyes are ALWAYS plain glossy solid black beads with NO white of the eye, NO pupils, NO eyebrows. Mongle wears the exact same plain light-blue felt scarf around its lower rim in every frame. Mongle shows feeling ONLY by gently tilting, squashing or bouncing its whole smooth dome.";
const PP = ' The Korean pharmacist felt doll keeps the exact same face, neat dark hair, crisp white lab coat and pale-mint collared shirt as in the start frame in every frame; his hands stay felt doll hands with five fingers.';
const NOM = ' MONGLE is not in this shot.';
const ST = ' No signs, no writing, no symbols, no medical crosses, no text on boxes or pouches anywhere. No round bokeh dots. Nothing is drawn over the picture. The camera does not move.';

const clips = [
  ['s1', 3, 'Wide shot at the cozy felt Korean pharmacy counter from the start frame. ACTION: From 0 to 1.5 s scarf-wrapped Mongle on the left hops lightly up onto the counter and droops softly with rosy cheeks; from 1.5 to 3 s the pharmacist in the white lab coat leans gently forward with a kind caring smile as he greets Mongle.',
    'hops lightly up onto the counter and droops softly', 'settles lightly on the counter and droops softly', true],
  ['s2', 5, 'Medium close shot at the pharmacy counter from the start frame. ACTION: From 0 to 1.8 s scarf-wrapped Mongle stretches its dome upward earnestly with a gentle silent bounce; from 1.8 to 5 s the pharmacist smiles warmly and sets the small plain soft-orange felt pill box down on the counter with a gentle tap.',
    'sets the small plain soft-orange felt pill box down', 'places the small plain soft-orange felt pill box down', true],
  ['s3', 3, 'Medium close shot at the pharmacy counter from the start frame. ACTION: From 0 to 1.2 s Mongle nestles slightly down into its light-blue felt scarf, silently; from 1.2 to 3 s the pharmacist nods kindly and places the small honey-yellow felt lozenge jar right next to the orange pill box on the counter.',
    'places the small honey-yellow felt lozenge jar right next to', 'sets the small honey-yellow felt lozenge jar right beside', true],
  ['s4', 3, 'Extreme close-up across the pharmacy counter from the start frame. ACTION: From 0 to 3 s the orange pill box and honey lozenge jar sit neatly in foreground focus while in the softly blurred background the pharmacist turns slightly aside and discreetly dabs his faintly pink felt nose twice with a tiny white felt tissue, quietly sniffling.' + NOM,
    'discreetly dabs his faintly pink felt nose twice', 'quietly wipes his faintly pink felt nose twice', false],
  ['s5', 3, 'Medium close shot at the pharmacy counter from the start frame. ACTION: From 0 to 1.2 s rosy-cheeked Mongle sways slightly in silence; from 1.2 to 3 s the pharmacist lays the cool soft-blue felt gel patch neatly beside the pill box, then subtly tilts his head slightly aside hiding a tiny sniffle with his rosy nose tip.',
    'subtly tilts his head slightly aside hiding a tiny sniffle', 'briefly turns his head slightly aside hiding a tiny sniffle', true],
  ['s6', 5, 'Wide shot across the pharmacy counter from the start frame. ACTION: From 0 to 2.2 s the pharmacist neatly finishes packing the plain white paper-felt medicine pouches behind the counter; from 2.2 to 5 s scarf-wrapped Mongle tilts its coral dome curiously forward with bright glossy black bead eyes, silently.',
    'tilts its coral dome curiously forward with bright glossy black bead eyes', 'leans its coral dome curiously forward with bright glossy black bead eyes', true],
  ['s7', 3, 'Medium close shot of the pharmacist behind the counter from the start frame. ACTION: From 0 to 1.8 s the pharmacist smiles warmly and slides the neat plain white paper-felt medicine pouch smoothly forward across the counter toward the left as he explains kindly; from 1.8 to 3 s his pink nose twitches once slightly.' + NOM,
    'slides the neat plain white paper-felt medicine pouch smoothly forward', 'pushes the neat plain white paper-felt medicine pouch smoothly forward', false],
  ['s8', 3, 'Extreme close-up of the pharmacist alone behind the counter from the start frame. COMIC REVERSAL. ACTION: From 0 to 0.8 s the pharmacist inhales sharply, his rosy nose scrunching up and eyes squeezing shut; from 0.8 to 2 s he snaps his head sideways into the crook of his white lab-coat elbow in one huge comical sneeze as the tiny white felt tissue flutters slightly; from 2 to 3 s he rubs his red nose looking sheepish.' + NOM,
    'snaps his head sideways into the crook of his white lab-coat elbow in one huge comical sneeze', 'turns his head sharply into the crook of his white lab-coat elbow in one huge comical sneeze', false],
  ['s9', 3, 'Medium close shot of Mongle alone on the counter from the start frame. ACTION: From 0 to 1.5 s scarf-wrapped Mongle freezes with wide glossy solid black bead eyes blinking once in surprised curiosity; from 1.5 to 3 s Mongle slowly tilts its whole coral dome inquiringly to one side looking toward the right.',
    'slowly tilts its whole coral dome inquiringly to one side', 'gently tips its whole coral dome inquiringly to one side', true],
  ['s10', 5, 'Wide shot across the pharmacy counter from the start frame. ENDING PAYOFF. ACTION: From 0 to 1.8 s scarf-wrapped Mongle (leaving its own honey jar and blue cool patch beside it on the left) leans its smooth coral dome gently forward to nudge the white paper-felt medicine pouch cleanly back across the counter toward the pharmacist; from 1.8 to 5 s the red-nosed pharmacist catches the pouch with both hands and freezes staring down in stunned comical blankness as one light-blue sweat drop slides down his temple.',
    'nudge the white paper-felt medicine pouch cleanly back across the counter', 'push the white paper-felt medicine pouch smoothly back across the counter', true],
];

const 지시 = { 모델: 'M90 약국네마디 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 계획 = {
  _예산: 180,
  _배우는말: [
    { 말: '감기약 주세요.', 한글: '감기약 주세요.', 읽기: 'камгияк жусэё.', 뜻: 'Ханиадны эм өгнө үү.', 초: 3.6, 칸: ['s2'], 음성: ['m2'] },
    { 말: '목이 아파요.', 한글: '목이 아파요.', 읽기: 'моги апаё.', 뜻: 'Хоолой өвдөж байна.', 초: 3.0, 칸: ['s3'], 음성: ['m3'] },
    { 말: '열이 나요.', 한글: '열이 나요.', 읽기: 'ёри наё.', 뜻: 'Халуурч байна.', 초: 2.5, 칸: ['s5'], 음성: ['m5'] },
    { 말: '하루에 몇 번 먹어요?', 한글: '하루에 몇 번 먹어요?', 읽기: 'харуэ мёт ппөн могөё?', 뜻: 'Өдөрт хэдэн удаа уух вэ?', 초: 4.8, 칸: ['s6'], 음성: ['m6'] },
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
console.log(`M90 ${clips.length}샷 · 판 ${판기본}${B판.length ? ' · b ' + B판.join(',') : ''}`);
