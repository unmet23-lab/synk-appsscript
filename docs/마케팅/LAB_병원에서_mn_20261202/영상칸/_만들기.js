// M66 「병원에서 네 마디」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_병원에서_mn_20261202/영상칸/_만들기.js [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT · 941×1672)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판 = process.argv[2] || 'a';
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MD = " Marin is the felt doctor with a deep navy-blue felt diver helmet hood, two large round plain matte yellow felt lens eyes with no rings, no holes and no pupils, a small oatmeal-beige felt body with small arms and hands, and a small plain white felt doctor's coat: it keeps exactly this look in every frame.";
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and the scalloped bottom edge of its felt hem stays resting on the round stool the whole time, with nothing ever showing under it.";
const MB9 = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem.";
const IT = ' The white cooling patch, the white mask, the mustard-yellow scarf and the light-blue ice bag stay plain felt with nothing on them.';
const SY = ' The syringe stays a cute chunky felt toy: pale-blue felt barrel, cream felt plunger and a short soft rounded cream felt tip, no sharp needle.';
const ST = ' No signs, no screens, no writing, no numbers and no red crosses appear anywhere. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), a 글, a key, b 글, b key, 몽글이 나오나(몸 규칙), 마린이 나오나, 물건 글, 주사기 글]
const clips = [
  ['h1', 3,
    'Wide shot of the felt clinic room from the start frame. ACTION: From 0 to 3 s Marin, the doctor in the white felt coat at the desk on the right, leans a little further toward Mongle and tilts its navy helmet to one side as it asks a short question, its small raised hand moving gently; on the left Mongle, flushed red-pink on the round stool, sways slowly from side to side with heavy drooping eyes, then sinks a little lower. The snowy window light stays soft.',
    'tilts its navy helmet to one side as it asks a short question',
    'Wide shot of the felt clinic room from the start frame. ACTION: From 0 to 3 s Marin, the doctor in the white felt coat at the desk on the right, leans in kindly and cocks its navy helmet as it asks a short question, its small raised hand moving gently; on the left Mongle, flushed red-pink on the round stool, rocks slowly from side to side with heavy sleepy eyes, then droops a little lower. The snowy window light stays soft.',
    'leans in kindly and cocks its navy helmet as it asks a short question', MB, true, '', ''],
  ['h2', 4,
    'Two-shot at stool height from the start frame. ACTION: From 0 to 1.2 s Mongle, flushed deep red-pink, keeps its heavy eyelids drooped and its tiny dark felt mouth (just a small soft felt oval, no teeth and no tongue) opens and closes as it says a few weak words, while Marin holds the small white felt cooling patch lightly against Mongle\'s dome; from 1.2 to 1.9 s Marin gently presses the small white felt cooling patch onto the upper front of Mongle\'s dome and lets go, the patch staying stuck there; from 2.1 to 3.8 s Mongle says the same words again, slower, sinking a little. Marin keeps its hand close by, its yellow lens eyes kind.',
    'gently presses the small white felt cooling patch onto the upper front of Mongle\'s dome',
    'Two-shot at stool height from the start frame. ACTION: From 0 to 1.2 s Mongle, flushed deep red-pink, keeps its heavy eyelids drooped and its tiny dark felt mouth (just a small soft felt oval, no teeth and no tongue) moves as it says a few weak words, while Marin holds the small white felt cooling patch lightly against Mongle\'s dome; from 1.2 to 1.9 s Marin softly sticks the small white felt cooling patch onto the top front of Mongle\'s dome and lets go, the patch staying there; from 2.1 to 3.8 s Mongle says the same words once more, slower, drooping a little. Marin keeps its hand close by, its yellow lens eyes kind.',
    'softly sticks the small white felt cooling patch onto the top front of Mongle\'s dome', MB, true, IT, ''],
  ['h3', 4,
    'Two-shot at stool height from the start frame. ACTION: From 0 to 0.8 s Mongle, with the white cooling patch on its dome, coughs hard twice, its whole soft dome squashing down and bouncing back each time; from 0.8 to 2 s it lifts its dome a little and its tiny dark felt mouth (a small soft felt oval, no teeth) moves as it says a few words; from 2 to 2.6 s Marin, the doctor beside it, gently fits the small plain white felt mask over the lower part of Mongle\'s face and takes its hands away; from 2.6 to 4 s Mongle, now wearing the mask, says the same words again slowly, nodding a little. For the whole shot Mongle\'s eyes stay squeezed shut as the same short stitched lines. Only Mongle and Marin are in the shot and nobody else ever enters.',
    'gently fits the small plain white felt mask over the lower part',
    'Two-shot at stool height from the start frame. ACTION: From 0 to 0.8 s Mongle, with the white cooling patch on its dome, gives two big coughs, its whole soft dome squishing down and popping back each time; from 0.8 to 2 s it lifts its dome a little and its tiny dark felt mouth (a small soft felt oval, no teeth) moves as it says a few words; from 2 to 2.6 s Marin, the doctor beside it, softly puts the small plain white felt mask on the lower part of Mongle\'s face and takes its hands away; from 2.6 to 4 s Mongle, now wearing the mask, says the same words once more slowly, nodding a little. For the whole shot Mongle\'s eyes stay squeezed shut as the same short stitched lines. Only Mongle and Marin are in the shot and nobody else ever enters.',
    'softly puts the small plain white felt mask on the lower part', MB, true, IT, ''],
  ['h4', 4,
    'Two-shot from the start frame. ACTION: From 0 to 1.4 s Mongle, wearing the cooling patch and the mask, looks up at Marin with its two solid glossy black bead eyes (no whites, no iris, no eyebrows) and says a few muffled words while Marin holds the half-wrapped scarf; from 1.4 to 2.2 s Marin finishes wrapping the mustard-yellow knitted felt scarf once around the middle of Mongle\'s dome and tucks the short end; from 2.2 to 4 s Mongle, now also wearing the scarf, a small felt teardrop growing at one eye, says the same muffled words again slowly, nodding once.',
    'finishes wrapping the mustard-yellow knitted felt scarf once around the middle',
    'Two-shot from the start frame. ACTION: From 0 to 1.4 s Mongle, wearing the cooling patch and the mask, gazes up at Marin with its two solid glossy black bead eyes (no whites, no iris, no eyebrows) and says a few muffled words while Marin holds the half-wrapped scarf; from 1.4 to 2.2 s Marin completes the loop of the mustard-yellow knitted felt scarf around the middle of Mongle\'s dome and tucks the short end in; from 2.2 to 4 s Mongle, now also wearing the scarf, a small felt teardrop growing at one eye, says the same muffled words once more slowly, nodding once.',
    'completes the loop of the mustard-yellow knitted felt scarf around the middle', MB, true, IT, ''],
  ['h5', 4,
    'Close high-angle shot from the start frame. ACTION: From 0 to 1.4 s Mongle, wearing the cooling patch, the mask and the scarf, squeezes its eyes shut into short stitched lines and says a few muffled words while Marin\'s two small beige hands hold the light-blue felt ice bag just above its dome; from 1.4 to 2 s Marin\'s hands lower the light-blue felt ice bag and set it gently on the very top of Mongle\'s dome, then let go, and the ice bag stays there; from 2 to 4 s Mongle sinks a little lower as if its head throbs and says the same muffled words again slowly.',
    'lower the light-blue felt ice bag and set it gently on the very top',
    'Close high-angle shot from the start frame. ACTION: From 0 to 1.4 s Mongle, wearing the cooling patch, the mask and the scarf, scrunches its eyes shut into short stitched lines and says a few muffled words while Marin\'s two small beige hands hold the light-blue felt ice bag just above its dome; from 1.4 to 2 s Marin\'s hands bring down the light-blue felt ice bag and rest it softly on the very top of Mongle\'s dome, then let go, and the ice bag stays there; from 2 to 4 s Mongle droops a little lower as if its head throbs and says the same muffled words once more slowly.',
    'bring down the light-blue felt ice bag and rest it softly on the very top', MB, true, IT, ''],
  ['h6', 3,
    'Medium-close shot of Marin from the start frame, like a stop-motion felt puppet. ACTION: From 0 to 1 s Marin\'s arm lifts the big chunky pale-blue felt toy syringe a little higher; from 1 to 2 s the whole navy helmet slowly tips a little further to one side; from 2 to 3 s the hand wiggles the syringe once and holds still. Only the arm, the syringe and the tilt of the whole helmet move. Marin\'s helmet is a solid felt hood with no face on it: the two big yellow discs stay completely flat, plain, round and empty in every frame, exactly as in the start frame, with no pupils, no eyelids, no lines, no mouth and no expression. MONGLE is not in this shot.',
    'arm lifts the big chunky pale-blue felt toy syringe a little higher',
    'Medium-close shot of Marin from the start frame, like a stop-motion felt puppet. ACTION: From 0 to 1 s Marin\'s arm raises the big chunky pale-blue felt toy syringe slightly; from 1 to 2 s the whole navy helmet slowly leans a little further to one side; from 2 to 3 s the hand wiggles the syringe once and holds still. Only the arm, the syringe and the tilt of the whole helmet move. Marin\'s helmet is a solid felt hood with no face on it: the two big yellow discs stay completely flat, plain, round and empty in every frame, exactly as in the start frame, with no pupils, no eyelids, no lines, no mouth and no expression. MONGLE is not in this shot.',
    'arm raises the big chunky pale-blue felt toy syringe slightly', '', true, '', SY],
  ['h7', 3,
    'Extreme close-up from the start frame, like a stop-motion felt puppet. ACTION: From 0 to 1 s the one small hand raises the pale-blue felt toy syringe slightly toward the camera; from 1 to 3 s it wiggles the syringe twice and holds it still. Only the hand and the syringe move. Marin\'s helmet stays softly behind: the yellow disc stays completely flat, plain, round and empty in every frame, with no pupils, no eyelids, no lines and no mouth. MONGLE is not in this shot.',
    'raises the pale-blue felt toy syringe slightly toward the camera',
    'Extreme close-up from the start frame, like a stop-motion felt puppet. ACTION: From 0 to 1 s the one small hand brings the pale-blue felt toy syringe a little closer to the camera; from 1 to 3 s it wiggles the syringe twice and holds it still. Only the hand and the syringe move. Marin\'s helmet stays softly behind: the yellow disc stays completely flat, plain, round and empty in every frame, with no pupils, no eyelids, no lines and no mouth. MONGLE is not in this shot.',
    'brings the pale-blue felt toy syringe a little closer to the camera', '', true, '', SY],
  ['h8', 3,
    'Extreme close shot of Mongle from the start frame. ACTION: From 0 to 3 s Mongle, pale and wearing the cooling patch, the mask, the scarf and the ice bag, stays completely frozen with its glossy bead eyes huge, round and still; only the big light-blue felt sweat drop slides slowly down the side of its dome, and at 1.5 s its dome stiffens and stretches a tiny bit taller. Marin is not in this shot.',
    'its dome stiffens and stretches a tiny bit taller',
    'Extreme close shot of Mongle from the start frame. ACTION: From 0 to 3 s Mongle, pale and wearing the cooling patch, the mask, the scarf and the ice bag, stays frozen stiff with its glossy bead eyes huge, round and still; the big light-blue felt sweat drop slides clearly all the way down the side of its dome from 0 to 1.2 s, and at 0.4 s its dome goes stiff and grows a tiny bit taller so that the ice bag on top hops up a little and lands again. Marin is not in this shot.',
    'at 0.4 s its dome goes stiff and grows a tiny bit taller', MB, false, IT, ''],
  ['h9', 3,
    'Wide shot of the felt clinic room from the start frame. ACTION: From 0 to 1.6 s Mongle, high in the air above the stool, beaming with happy arc eyes, its plain dark felt open smile (flat dark felt, no teeth and no tongue) opening and closing as it says a few bright words while the felt cooling patch, the mask, the scarf and the ice bag keep flying outward away from it; from 1.6 to 3 s Mongle drifts gently down and lands softly on the round stool, bouncing once, still beaming, as the four felt things fall softly onto the mint felt floor. On the right Marin, holding the syringe, leans back in surprise.',
    'drifts gently down and lands softly on the round stool, bouncing once',
    'Wide shot of the felt clinic room from the start frame. ACTION: From 0 to 1.6 s Mongle, high in the air above the stool, beaming with happy arc eyes, its plain dark felt open smile (flat dark felt, no teeth and no tongue) opening and closing as it says a few bright words while the felt cooling patch, the mask, the scarf and the ice bag keep sailing outward away from it; from 1.6 to 3 s Mongle floats down and lands softly back on the round stool with one bounce, still beaming, as the four felt things drop softly onto the mint felt floor. On the right Marin, holding the syringe, leans back in surprise.',
    'floats down and lands softly back on the round stool with one bounce', MB9, true, IT, SY],
  ['h10', 5,
    'Two-shot at stool height from the start frame. ACTION: From 0 to 1.2 s Mongle, on the stool with nothing on it any more, coughs once more, its dome squashing down and bouncing back, eyes squeezed shut; from 1.2 to 3.6 s it opens its two solid glossy black bead eyes (no whites, no iris, no eyebrows) and, with a tiny wobbly stitched felt smile (no teeth), says a few sheepish words, a felt sweat drop sliding; on the right Marin, holding the big felt toy syringe upright, tilts its navy helmet knowingly toward Mongle and nods slowly, its two yellow lens eyes staying completely plain and round, with nothing ever drawn or stitched on them, until the end. The patch, mask, scarf and ice bag stay lying on the floor.',
    'tilts its navy helmet knowingly toward Mongle and nods slowly',
    'Two-shot at stool height from the start frame. ACTION: From 0 to 1.2 s Mongle, on the stool with nothing on it any more, lets out one more cough, its dome squishing down and popping back, eyes squeezed shut; from 1.2 to 3.6 s it opens its two solid glossy black bead eyes (no whites, no iris, no eyebrows) and, with a tiny wobbly stitched felt smile (no teeth), says a few sheepish words, a felt sweat drop sliding; on the right Marin, holding the big felt toy syringe upright, cocks its navy helmet knowingly at Mongle and nods slowly, its two yellow lens eyes staying completely plain and round, with nothing ever drawn or stitched on them, until the end. The patch, mask, scarf and ice bag stay lying on the floor.',
    'cocks its navy helmet knowingly at Mongle and nods slowly', MB, true, IT, SY],
];

const 시작이름 = { h3: 'h3v2', h6: 'h6v2', h7: 'h7v2' }; // 다시 구운 시작 그림(h3 — 손만 보이면 사람이 끼어듦 · h6 — 반쯤 감은 눈에 웃는 선이 생김)
const plan = {
  _예산: 120,
  _배우는말: [
    { 말: '열이 나요', 한글: '열이 나요…', 읽기: 'ёри наё…', 뜻: 'Халуурч байна…', 초: 3.8, 칸: ['h2'], 음성: ['m1', 'm1b'] },
    { 말: '기침이 나요', 한글: '기침이 나요…', 읽기: 'гичими наё…', 뜻: 'Ханиалгаж байна…', 초: 3.8, 칸: ['h3'], 음성: ['m2', 'm2b'] },
    { 말: '목이 아파요', 한글: '목이 아파요…', 읽기: 'моги апаё…', 뜻: 'Хоолой өвдөж байна…', 초: 3.8, 칸: ['h4'], 음성: ['m3', 'm3b'] },
    { 말: '머리가 아파요', 한글: '머리가 아파요…', 읽기: 'морига апаё…', 뜻: 'Толгой өвдөж байна…', 초: 3.8, 칸: ['h5'], 음성: ['m4', 'm4b'] },
  ],
};
const 지 = { 모델: 'M66 병원에서 네 마디 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(",") : null; // 시작 그림이 먼저 선 샷만(예: ONLY=h6,h7,h8,h9)
for (const [id, sec, a, ak, b, bk, mb, marin, it, sy] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const text = 판 === 'b' ? b : a;
  const key = 판 === 'b' ? bk : ak;
  if (!text.includes(key)) throw new Error(`${id}: key가 글에 없음`);
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (marin ? MD : '') + mb + it + sy + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: 시작이름[id] || id, key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판, clips.reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
