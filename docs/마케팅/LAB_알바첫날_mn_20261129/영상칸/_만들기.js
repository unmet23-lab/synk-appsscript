// M75 영상칸/지시문.json 만들기 — docs/마케팅에서 node LAB_알바첫날_mn_20261129/영상칸/_만들기.js LAB_알바첫날_mn_20261129 [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const 판 = process.argv[3] || 'a';
const common = fs.readFileSync(path.join(dir, '../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const MA = ' The manager is the felt man with black bead eyes, thick short black felt eyebrows, short neat black wool hair, a mustard-yellow felt staff vest over a white felt shirt and a plain blank cream name badge: his face, hair and clothes stay exactly the same in every frame.';
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: the scalloped bottom edge of its felt hem stays resting on the floor or the counter the whole time, with nothing ever showing under it.";

// [칸, 길이, a 글, a key, b 글, b key]
const clips = [
  ['a2', 6,
    'Close shot behind the counter at night from the start frame: Mongle big in the centre, the manager smiling behind on the right. ACTION: From 0 to 2.5 s Mongle bows its whole soft dome deeply forward toward the manager and slowly comes back up, eyes curved into happy arcs, a small eager smile, pink blush; from 3 to 5.5 s it bows deeply forward a second time and comes back up. The manager nods warmly once and keeps smiling. The camera does not move.',
    'bows its whole soft dome deeply forward toward the manager',
    'Close shot behind the counter at night from the start frame: Mongle big in the centre, the manager smiling behind on the right. ACTION: From 0 to 2.5 s Mongle tips its whole soft dome far forward in a deep polite bow toward the manager and slowly rises again, eyes curved into happy arcs, a small eager smile, pink blush; from 3 to 5.5 s it bows deeply once more and rises again. The manager gives one warm nod and keeps smiling. The camera does not move.',
    'tips its whole soft dome far forward in a deep polite bow'],
  ['a3', 3,
    'Medium two-shot behind the counter at night from the start frame. ACTION: From 0 to 3 s the manager talks very fast and busily, his mouth moving quickly, his little felt hands darting quickly between the cash register and the shelves, eyebrows up. Mongle on the left stays still looking up at him, overwhelmed, eyes huge and round, the felt sweat drop slides a little down its side, its tiny open mouth wobbling. The camera does not move.',
    'his little felt hands darting quickly between the cash register and the shelves',
    'Medium two-shot behind the counter at night from the start frame. ACTION: From 0 to 3 s the manager rattles on very fast, his mouth moving quickly, his little felt hands flicking back and forth between the cash register and the shelves, eyebrows up. Mongle on the left stays still looking up at him, overwhelmed, eyes huge and round, the felt sweat drop slides a little down its side, its tiny open mouth wobbling. The camera does not move.',
    'his little felt hands flicking back and forth between the cash register and the shelves'],
  ['a4', 5,
    "Extreme close-up of Mongle's pleading face behind the counter at night from the start frame. ACTION: From 0 to 5 s Mongle's small open felt mouth moves slowly as it asks politely, its worried felt lids stay tilted down at the outer ends, its dome tilts a little to one side and back; the sweat drop stays. Its body does not move otherwise. The camera does not move.",
    'small open felt mouth moves slowly as it asks politely',
    "Extreme close-up of Mongle's pleading face behind the counter at night from the start frame. ACTION: From 0 to 5 s Mongle's small open felt mouth opens and closes slowly as it politely asks a question, its worried felt lids stay tilted down at the outer ends, its dome leans a little to one side and back; the sweat drop stays. Its body does not move otherwise. The camera does not move.",
    'opens and closes slowly as it politely asks a question'],
  ['a5', 3,
    "Medium shot from the start frame: the manager behind the counter facing the camera, the back of Mongle's dome blurred in the lower-left foreground. ACTION: From 0 to 3 s the manager, a little slower now, holds the dark felt barcode scanner up toward the blank snack packet and points at it once, talking calmly, his mouth moving at a gentle pace, a patient smile. Mongle's dome in the foreground stays still. The camera does not move.",
    'holds the dark felt barcode scanner up toward the blank snack packet',
    "Medium shot from the start frame: the manager behind the counter facing the camera, the back of Mongle's dome blurred in the lower-left foreground. ACTION: From 0 to 1 s the manager, a little slower now, shows the blank snack packet in his hand; at about 1 s he slowly lays the packet down flat on the counter in front of him and lets go of it; from 2 to 3 s he points the dark felt barcode scanner down at the packet on the counter, talking calmly, his mouth moving at a gentle pace, a patient smile. Mongle's dome in the foreground stays still. The camera does not move.",
    'slowly lays the packet down flat on the counter'],
  ['a6', 3,
    "Close shot from the side of the counter from the start frame: Mongle leaning toward the right with its eyes squeezed shut. ACTION: From 0 to 3 s Mongle leans its dome a little further forward, pleading again with its eyes squeezed shut as tight curved stitched lines, its small open mouth moving a little, its pink blush staying. The blurred mustard vest and hand at the right edge stay still. The camera does not move.",
    'pleading again with its eyes squeezed shut',
    "Close shot from the side of the counter from the start frame: Mongle leaning toward the right with its eyes squeezed shut. ACTION: From 0 to 3 s Mongle bobs its whole dome forward in two small quick apologetic bows toward the right, asking once more with its eyes pressed shut as tight curved stitched lines, its small open mouth moving with each bow, the sweat drop sliding a little, its pink blush staying. The blurred mustard vest and hand at the right edge stay still. The camera does not move.",
    'bobs its whole dome forward in two small quick apologetic bows'],
  ['a7', 4,
    'Wide low shot at counter height at night from the start frame. ACTION: From 0 to 4 s the manager moves in very slow motion like a slowed-down film: he lowers the barcode scanner in one very slow, big arc down onto the blank snack packet, his wide-open round mouth stretching each sound very slowly, eyebrows high. Mongle beside him on the left nods its whole dome up and down twice, slowly and happily, eyes curved into arcs. The camera does not move.',
    'lowers the barcode scanner in one very slow, big arc',
    'Wide low shot at counter height at night from the start frame. ACTION: From 0 to 3 s the manager moves in very slow motion like a slowed-down film: he brings the barcode scanner down in one very slow, wide sweep onto the blank snack packet, and his mouth slowly opens wide and closes three times, one long round syllable at about 0.2 s, 1.2 s and 2.2 s, eyebrows high. From 0 to 3 s Mongle beside him on the left stares up at him blankly and stays frozen, eyes wide and perfectly round, face at rest with no mouth. At about 3.2 s the eyes of Mongle curve into happy arcs, a small open smile appears, and it nods its whole dome down and up once; the manager smiles and stops moving. The camera does not move.',
    'brings the barcode scanner down in one very slow, wide sweep'],
  ['a9', 7,
    'Close shot by the tall glass door at dawn from the start frame. ACTION: From 0 to 0.8 s Mongle stays upright, smiling; from 0.8 to 3.2 s Mongle bows its dome forward politely toward the counter and comes back up; from 3.5 to 6 s it bows forward a second time and comes back up; from 6 to 7 s it stays upright, eyes curved into happy arcs, a small polite smile. Outside the glass the pale dawn street stays still. MANAGER is not in this shot. The camera does not move.',
    'bows its dome forward politely toward the counter',
    'Close shot by the tall glass door at dawn from the start frame. ACTION: From 0 to 0.8 s Mongle stays upright, smiling; from 0.8 to 3.2 s Mongle dips its dome forward in a polite bow toward the counter and rises again; from 3.5 to 6 s it bows forward once more and rises again; from 6 to 7 s it stays upright, eyes curved into happy arcs, a small polite smile. Outside the glass the pale dawn street stays still. MANAGER is not in this shot. The camera does not move.',
    'dips its dome forward in a polite bow toward the counter'],
  ['a10', 3,
    'Medium two-shot at dawn from the start frame. ACTION: From 0 to 3 s the manager behind the counter waves one hand cheerily side to side, his mouth moving as he says goodbye, eyes crinkled. Mongle in the near foreground stays still, turned back toward him. The camera does not move.',
    'waves one hand cheerily side to side',
    'Medium two-shot at dawn from the start frame. ACTION: From 0 to 3 s the manager behind the counter waves one little hand left and right cheerily, his mouth moving as he says goodbye, eyes crinkled. Mongle in the near foreground stays still, turned back toward him. The camera does not move.',
    'waves one little hand left and right cheerily'],
  ['a11', 3,
    "Extreme close-up of Mongle at the glass door at dawn from the start frame. ACTION: From 0 to 3 s Mongle's small open felt mouth moves quickly as it asks politely again, its worried felt lids stay tilted, the sweat drop stays, its body still. The camera does not move.",
    'moves quickly as it asks politely again',
    "Extreme close-up of Mongle at the glass door at dawn from the start frame. ACTION: From 0 to 3 s Mongle's small open felt mouth opens and closes quickly as it politely asks again, its worried felt lids stay tilted, the sweat drop stays, its body still. The camera does not move.",
    'opens and closes quickly as it politely asks again'],
  ['a12', 5,
    'Wide shot from the doorway at dawn from the start frame. ACTION: From 0 to 5 s the manager behind the counter moves in very slow motion like a slowed-down film: both his raised little felt hands wave in one very slow big arc, his wide-open round mouth stretching each sound very slowly, eyebrows high. Mongle small in the near foreground slowly tilts its dome, eyes curved into happy arcs. The camera does not move.',
    'both his raised little felt hands wave in one very slow big arc',
    'Wide shot from the doorway at dawn from the start frame. ACTION: From 0 to 5 s the manager behind the counter moves in very slow motion like a slowed-down film: both his raised little felt hands sway in one very slow wide wave, his wide-open round mouth stretching each sound very slowly, eyebrows high. Mongle small in the near foreground slowly tilts its dome, eyes curved into happy arcs. The camera does not move.',
    'both his raised little felt hands sway in one very slow wide wave'],
];
const withMa = new Set(['a2', 'a3', 'a5', 'a6', 'a7', 'a10', 'a12']);
const 계획파일 = path.join(dir, '영상칸/계획.json');
const 계획 = fs.existsSync(계획파일) ? JSON.parse(fs.readFileSync(계획파일, 'utf8')) : { _예산: 360 };
const out = [];
for (const [id, 초, pa, ka, pb, kb] of clips) {
  const p = (판 === 'b' ? pb : pa) + MB + (withMa.has(id) ? MA : '');
  const key = 판 === 'b' ? kb : ka;
  if (!p.includes(key)) throw new Error(`key 없음 ${id}`);
  out.push({ id, prompt: p });
  계획[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(초 * 3), dur: `${초}초`, proj: 'omni', start: (판 === 'b' && id === 'a7') ? 'a7n' : id, key };
}
fs.writeFileSync(계획파일, JSON.stringify(계획, null, 2) + '\n');
fs.writeFileSync(path.join(dir, '영상칸/지시문.json'), JSON.stringify({
  모델: 'M75 알바 첫날 세 마디 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 점장이 없는 샷(a4 · a9 · a11)은 점장을 부르지 않는다. 떨림 낱말(tremble · shake · shudder)을 쓰지 않는다. 판 ' + 판,
  공통: common,
  클립: out,
}, null, 2) + '\n');
console.log('ok', 판, out.length);
