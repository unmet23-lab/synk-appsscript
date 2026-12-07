// M71 「맛있을 때 네 마디」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_맛있을때_mn_20261207/영상칸/_만들기.js [판]
// M67 「계산할때」 영상칸/_만들기.js 꼴. 판을 주면(b) 같은 샷을 key 구절만 바꾼 둘째 글로 쓴다. B=s5,s8 처럼 주면 그 샷만 b. ONLY=s1,s2 처럼 주면 그 샷만.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
// 시작 그림은 판/<칸>_<시분초>.png(GPT)를 1080×1920으로 맞춘 영상칸/시작/<칸>.jpg다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판기본 = process.argv[2] || 'a';
const B판 = (process.env.B || '').split(',').filter(Boolean);
const 판of = (id) => (B판.includes(id) ? 'b' : 판기본);
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MD = ' THE OWNER is the needle-felt wool doll of a Korean woman in her mid-forties with felted wool skin, soft rosy felt cheeks, small glossy black bead eyes, a small soft felt nose, a gentle stitched felt mouth, shoulder-length dark brown wool hair loosely tied in a low bun, a plain cream felt long-sleeve top, a plain mustard-yellow felt apron with nothing written on it, brown felt trousers and one round honey-wood felt tray in her small felt hands: her face, hair and clothes stay exactly the same in every frame.';
const KD = ' KKAMONG is Mongle\'s friend, the small chocolate-brown fluffy felt baby dragon-bat with two pointed ears, small lime-green felt bat wings, a curled tail with small lime-green felt spikes and round glossy black eyes with a thin lime-green felt rim: it keeps exactly this look in every frame. Kkamong has NO arms and NO hands, ever: it moves only its wings, its tail, its ears, its face and its whole round body; it eats only by dipping its snout into a bowl. Kkamong has no horns, no teeth and no fangs.';
const MB = ' Mongle\'s sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and nothing ever shows under its scalloped felt hem. Mongle never holds anything; it eats only by leaning its whole dome toward a bowl.';
const MM = ' When Mongle speaks, its mouth is only a tiny dark felt mouth (a small soft felt oval, no teeth and no tongue).';
const NOM = ' MONGLE is not in this shot.';
const ST = ' The bowls, the plates and the food keep their shape and stay on the table. No chopsticks, spoons or cutlery appear. No signs, no menu, no writing, no numbers anywhere. No steam and no smoke anywhere. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), 글, key, b판 key, 몽글 나옴, 마린 나옴, 까몽 나옴]
const clips = [
  ['s1', 3,
    'Wide shot of the felt lunch table from the start frame. ACTION: From 0 to 0.8 s Mongle sits still after a bite, its face flat and blank, its bead eyes plain; at 0.8 s its tiny felt mouth opens briefly and says one short flat word without any excitement; from 1.0 to 3 s the owner standing at the right end of the table with her tray slowly droops: her head sinks down and her shoulders slump in disappointment. Across the table Kkamong looks at Mongle and blinks.',
    'her head sinks down and her shoulders slump in disappointment',
    'her head lowers and her shoulders slump in disappointment', true, true, true],
  ['s2', 5,
    'Medium shot at the table from the start frame. ACTION: From 0 to 0.6 s Mongle in the foreground glances toward the drooping owner on the right, then leans its whole dome down into the small black pot of steamed egg for a second bite; at 1.0 s it comes back up, its glossy bead eyes growing wide and bright, a small happy open felt mouth saying a short excited phrase; from 2.2 to 5 s in the background the owner lifts her head up straight in surprise and perks up, standing taller, her tray at her side, while Mongle says the same phrase again slowly and happily.',
    'lifts her head up straight in surprise and perks up, standing taller',
    'raises her head up straight in surprise and perks up, standing taller', true, true, false],
  ['s3', 5,
    'Medium shot at the table from the start frame. ACTION: From 0 to 2 s Mongle in the foreground melts with bliss over the steamed egg: its eyes squeezed shut into happy curved stitched lines, its soft dome slowly sagging wider like warm jelly and swaying gently, its tiny mouth saying a short dreamy phrase; from 1.5 to 5 s in the background the owner spins around happily once on one foot with her round tray held up high above her head; across the table in the middle background Kkamong quietly stretches its snout toward Mongle\'s rice bowl on the far side of the table, glancing sideways.',
    'spins around happily once on one foot with her round tray held up high above her head',
    'twirls around happily once on one foot with her round tray held up high above her head', true, true, true],
  ['s4', 5,
    'Medium shot at the table from the start frame. ACTION: From 0 to 1.4 s Mongle in the foreground leans over the plate of soy-sauce crab, its glossy bead eyes huge and shining, its small round felt mouth opening wide in amazement to say a short phrase; from 1.4 to 5 s in the background the owner hugs her round tray to her chest and hops up and down with joy twice, both small feet leaving the floor; across the table in the middle background Kkamong keeps its snout dipped in Mongle\'s rice bowl, happily gobbling the rice with its eyes closed, unnoticed.',
    'hugs her round tray to her chest and hops up and down with joy twice',
    'clutches her round tray to her chest and hops up and down with joy twice', true, true, true],
  ['s5', 3,
    'Extreme close-up of Mongle above its own rice bowl from the start frame. ACTION: From 0 to 0.5 s Mongle stares down at the empty bowl, frozen; from 0.5 to 1.2 s its bead eyes grow even bigger and rounder and its whole dome stretches up tall in shock; at 1.2 s its small round felt mouth opens to say a short shocked word; from 1.2 to 3 s it stays frozen staring at the empty bowl, the light-blue felt sweat drop slowly sliding down its side. The owner and Kkamong are not in this shot.',
    'its whole dome stretches up tall in shock',
    'its whole dome pulls up tall in shock', true, false, false],
  ['s6', 3,
    'Medium close shot of Kkamong at the table from the start frame. ACTION: From 0 to 0.6 s Kkamong freezes, caught, its cheeks puffed full of rice and white felt rice grains stuck all around its snout; from 0.6 to 1.6 s it slowly swallows, its puffed cheeks going down a little, and gives a small guilty smile, eyes sliding sideways; from 1.6 to 3 s it rubs the back of its head with one wing tip sheepishly and its small felt mouth gives a tiny embarrassed laugh. The empty rice bowl stays in front of it on the table. MONGLE is not in this shot.',
    'rubs the back of its head with one wing tip sheepishly',
    'scratches the back of its head with one wing tip sheepishly', false, false, true],
  ['s7', 5,
    'Wide shot of the low table from the start frame. ACTION: From 0 to 0.8 s Mongle looks from the plate of soy-sauce crab to Kkamong and back, then bursts into laughter, bouncing its dome; from 0.8 to 2 s Mongle turns toward the owner at the right end of the table and tilts its whole dome forward in a warm little bow, its tiny smiling mouth saying a short phrase; from 2 to 3.6 s the owner hugs her tray and twists bashfully side to side; from 3.6 to 5 s the owner turns and hurries off toward the right edge of the frame with small quick steps. Across the table Kkamong smiles sheepishly.',
    'tilts its whole dome forward in a warm little bow',
    'tips its whole dome forward in a warm little bow', true, true, true],
  ['s8', 3,
    'Wide shot of the low table from the start frame. ACTION: From 0 to 1.2 s The owner, standing at the table, gently presents the big new plate of soy-sauce crab and the two fresh full rice bowls that she has just set down in the middle of the table, sweeping her open small hand over them proudly; from 1.2 to 3 s Mongle and Kkamong both lean in toward the new food with huge sparkling eyes, bouncing a little with excitement.',
    'sweeping her open small hand over them proudly',
    'waving her open small hand over them proudly', true, true, true],
  ['s9', 3,
    'Close-up at the table from the start frame. ACTION: From 0 to 1 s Mongle sits frozen behind the two empty rice bowls, its cheeks puffed full and white felt rice grains stuck all over the front of its dome, eyes sliding sideways guiltily; at 0.8 s Kkamong across the table stretches one lime-green wing out straight toward Mongle, pointing, and its small felt mouth opens to say a short phrase in disbelief; from 1.5 to 3 s Mongle slowly swallows, its puffed cheeks going down, and gives a small sheepish smile, the sweat drop sliding down.',
    'stretches one lime-green wing out straight toward Mongle, pointing',
    'holds one lime-green wing out straight toward Mongle, pointing', true, false, true],
];

const plan = {
  _예산: 200,
  _배우는말: [
    { 말: '진짜 맛있어요', 한글: '진짜 맛있어요!', 읽기: 'жинчча масиссөё!', 뜻: 'Үнэхээр амттай байна!', 초: 4.2, 칸: ['s2'], 음성: ['m2', 'm2b'] },
    { 말: '입에서 녹아요', 한글: '입에서 녹아요~', 읽기: 'ибэсө ногаё~', 뜻: 'Амандаа хайлж байна~', 초: 4.2, 칸: ['s3'], 음성: ['m4', 'm4b'] },
    { 말: '밥도둑이네요', 한글: '밥도둑이네요!', 읽기: 'бабдодүгинэё!', 뜻: 'Будааны хулгайч = их амттай!', 초: 4.2, 칸: ['s4'], 음성: ['m6', 'm6b'] },
    { 말: '사장님, 최고예요', 한글: '사장님, 최고예요!', 읽기: 'сажан-ним, чүэгоеё!', 뜻: 'Та хамгийн шилдэг нь!', 초: 4.2, 칸: ['s7'], 음성: ['m10', 'm10b'] },
  ],
};
const 지 = { 모델: 'M71 맛있을때 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
const 만 = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [id, sec, a, ak, bk, mg, marin, kk] of clips.filter((c) => !만 || 만.includes(c[0]))) {
  const 판 = 판of(id);
  if (!a.includes(ak)) throw new Error(`${id}: key가 글에 없음`);
  const text = 판 === 'b' ? a.replace(ak, bk) : a;
  const key = 판 === 'b' ? bk : ak;
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (marin ? MD : '') + (kk ? KD : '') + (mg ? MB + MM : NOM) + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: id, key };
  지.클립.push({ id, prompt });
}
if (만) plan._배우는말 = plan._배우는말.filter((m) => m.칸.every((k) => 만.includes(k)));
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판기본, B판.length ? 'b: ' + B판.join(',') : '', (만 ? clips.filter((c) => 만.includes(c[0])) : clips).reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
