// M62 「집에 가고 싶어」 영상칸/계획.json · 지시문.json 만들기 — 저장소 뿌리에서 node docs/마케팅/LAB_집에가고싶어_mn_20261201/영상칸/_만들기.js [판]
// 판을 주면(b) 같은 샷을 낱말만 바꾼 둘째 글로 쓴다(제작 절차 「샷마다 두 판을 굽고 고른다」). 계획.json의 key도 그 판의 것으로 바꾼다.
// 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로. 샷 글에는 몇 초에 누가 무엇을 하는지. tremble · shake · shudder는 쓰지 않는다.
const fs = require('fs');
const path = require('path');
const here = __dirname;
const 판 = process.argv[2] || 'a';
const common = fs.readFileSync(path.join(here, '../../LAB_하루두편_설계_20261110/영상_공통글.txt'), 'utf8').trim();
const FD = ' The friend is the felt young man with black bead eyes, rosy cheeks, short tousled dark-brown wool hair with a light fringe, a chunky oatmeal-cream felt knit sweater with a white shirt collar: his face, hair and clothes stay exactly the same in every frame.';
const MB = " Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: the scalloped bottom edge of its felt hem stays resting on the book, the table or the ground the whole time, with nothing ever showing under it.";
const TK = ' The plane ticket stays a plain cream felt ticket with one small navy felt airplane shape and nothing else on it.';
const ST = ' No signs, no screens, no writing and no numbers appear anywhere. Nothing is drawn over the picture. The camera does not move.';

// [칸, 길이(초), a 글, a key, b 글, b key, 몽글이 나오나, 친구가 나오나, 표가 나오나]
// v2 시작 그림(장면 심사 v1 뒤): 표에 게르를 더한 판 · 표 없는 반전 칸
const START = { h6: 'h6n', h7: 'h7g', h8: 'h8g' };
const clips = [
  ['h1', 3,
    'Wide shot of the quiet felt library reading room at night from the start frame. ACTION: From 0 to 3 s Mongle, squashed flat over the open book on top of the textbook stack on the left, slowly sinks even flatter with a long tired sigh, its heavy drooping eyelids closing halfway, then lifts a tiny bit and sinks again. On the right the friend keeps writing in his notebook with his pen, head down, turning one page. The lamps glow steadily.',
    'slowly sinks even flatter with a long tired sigh',
    'Wide shot of the quiet felt library reading room at night from the start frame. ACTION: From 0 to 3 s Mongle, lying flat over the open book on top of the textbook stack on the left, droops lower like melting pudding with a long weary sigh, its sleepy eyelids sagging, then puffs up very slightly and droops again. On the right the friend keeps writing with his pen, head down, and turns a page once. The lamps glow steadily.',
    'droops lower like melting pudding with a long weary sigh', true, true, false],
  ['h2', 5,
    'Close shot at table level on Mongle from the start frame. ACTION: From 0 to 2 s Mongle, squashed flat over the open book, whines softly, its small tired felt mouth opening and closing slowly, its drooping eyes half-closed; from 2 to 2.6 s it sinks a little flatter; from 2.6 to 4.6 s it whines the same words again, even slower and sleepier, eyes almost closed. The felt sweat drop slides slightly. The lamp glow behind stays soft. The friend is not in this shot.',
    'whines softly, its small tired felt mouth opening and closing slowly',
    'Close shot at table level on Mongle from the start frame. ACTION: From 0 to 2 s Mongle, melted flat over the open book, mumbles in a tired whine, its small sleepy felt mouth moving slowly, eyes drooping half-closed; from 2 to 2.6 s it flattens a little more; from 2.6 to 4.6 s it mumbles the same thing again, slower and sleepier, eyelids nearly shut. The felt sweat drop slides slightly. The lamp glow behind stays soft. The friend is not in this shot.',
    'mumbles in a tired whine, its small sleepy felt mouth moving slowly', true, false, false],
  ['h3', 3,
    'Close shot of the friend across the table from the start frame. ACTION: From 0 to 1 s he slowly lifts his eyes from his notebook toward the left, toward Mongle; from 1 to 3 s his face fills with deep sympathy — his eyebrows tilt up in the middle, his matte felt teardrops grow in the corners of his eyes, his lips press together and wobble, and he says a few soft words. He keeps holding his pen. MONGLE is not in this shot.',
    'his face fills with deep sympathy',
    'Close shot of the friend across the table from the start frame. ACTION: From 0 to 1 s he raises his gaze from his notebook toward the left, where Mongle is; from 1 to 3 s he is deeply moved — eyebrows rising in the middle, matte felt tears welling up in the corners of his eyes, lips trembling slightly as he speaks a few soft words. He keeps holding his pen. MONGLE is not in this shot.',
    'he is deeply moved — eyebrows rising in the middle', false, true, false],
  ['h4', 3,
    'High wide shot looking down on the table from the start frame. ACTION: From 0 to 3 s the friend hugs the squashed Mongle tightly and rocks it gently from side to side, sobbing, his cheek pressed on top of its dome, felt tears on his cheeks; Mongle, squeezed in his arms, blinks its wide round glossy bead eyes in confusion, its felt sweat drop sliding, and wobbles left and right with the rocking.',
    'hugs the squashed Mongle tightly and rocks it gently from side to side, sobbing',
    'High wide shot looking down on the table from the start frame. ACTION: From 0 to 3 s the friend squeezes the flattened Mongle in a tight sobbing hug and sways with it slowly left and right, his cheek resting on top of its dome, felt tears on his cheeks; Mongle, squished in his arms, stares with wide round glossy bead eyes, puzzled, its felt sweat drop sliding, swaying along with him.',
    'squeezes the flattened Mongle in a tight sobbing hug and sways with it slowly', true, true, false],
  ['h5', 3,
    'Extreme close shot at table level from the start frame. ACTION: From 0 to 1 s the friend pushes the plane ticket firmly forward toward the camera with his little felt hand, holding it out; from 1 to 3 s he holds it there steadily while his teary face behind it lights up into a brave, excited open-mouthed smile, nodding once as if saying "go!". The open book stays below. MONGLE is not in this shot.',
    'pushes the plane ticket firmly forward toward the camera',
    'Extreme close shot at table level from the start frame. ACTION: From 0 to 1 s the friend thrusts the plane ticket out toward the camera with his little felt hand while his tear-wet face behind it breaks into an eager, brave open-mouthed grin; from 1 to 2 s he nods firmly once; from 2 to 3 s he lays the ticket down flat on the open book right in front of the camera and slides it forward with his fingers, then lets go. The open book stays below. MONGLE is not in this shot.',
    'lays the ticket down flat on the open book right in front of the camera', false, true, true],
  ['h5n', 3,
    'Medium two-shot from the side at table height from the start frame. ACTION: From 0 to 1 s the friend, leaning across the divider with a happy teary grin, pushes the plane ticket closer, right in front of Mongle’s face; from 1 to 2 s Mongle, completely deadpan, tips its whole soft dome forward and pushes the friend’s hand with the ticket back toward him with the top of its dome; from 2 to 3 s the friend’s hand is pushed back over the divider and his grin freezes in surprise, while Mongle settles back flat on its book, still deadpan.',
    'tips its whole soft dome forward and pushes the friend',
    'Medium two-shot from the side at table height from the start frame. ACTION: From 0 to 1 s the friend leans further across the divider, beaming through his tears, and holds the plane ticket right up to Mongle’s face; from 1 to 2 s Mongle, flat and expressionless, leans its whole dome forward and nudges the friend’s hand and the ticket back across the divider with the top of its body; from 2 to 3 s the friend pulls back, his smile stuck in surprise, and Mongle sinks back flat onto its book, still expressionless.',
    'nudges the friend’s hand and the ticket back across the divider', true, true, true],
  ['h6', 4,
    'Close shot straight on at Mongle from the start frame. ACTION: From 0 to 4 s Mongle stays squashed flat over the blank open book and gazes straight ahead into the lens, flat and deadpan, its half-lidded glossy bead eyes unimpressed; from 0.6 to 2.6 s its tiny flat felt mouth moves slowly as it says a few flat words; then it blinks once, very slowly, and stays still. Nothing else moves.',
    'gazes straight ahead into the lens, flat and deadpan',
    'Close shot straight on at Mongle from the start frame. ACTION: From 0 to 4 s Mongle lies flat over the open book, looking straight into the camera, completely deadpan, its glossy bead eyes half-lidded and unimpressed; from 0.6 to 2.6 s its tiny straight felt mouth opens a little and moves slowly as it mutters a few flat words; then one slow heavy blink, and it stays still. Nothing else moves.',
    'looking straight into the camera, completely deadpan', true, false, false],
  ['h7', 3,
    'Close shot from a slightly low angle on the friend from the start frame. ACTION: From 0 to 3 s the friend stays frozen in awkward surprise, the felt tear stopped on his cheek; his small round open mouth closes slowly into an embarrassed wobbly grin, his pink blush grows deeper, and the plane ticket in his hand droops lower little by little. MONGLE is not in this shot.',
    'stays frozen in awkward surprise, the felt tear stopped on his cheek',
    'Close shot from a slightly low angle on the friend from the start frame. ACTION: From 0 to 3 s the friend freezes in awkward realisation, one felt tear halted on his cheek; his round little open mouth slowly turns into a sheepish wobbly smile, his cheeks blush deeper pink, and the plane ticket in his hand sags slowly downward. MONGLE is not in this shot.',
    'freezes in awkward realisation, one felt tear halted on his cheek', false, true, true],
  ['h8', 5,
    'Close side shot at table level from the start frame. ACTION: From 0 to 1 s Mongle, sitting round on the open book, gazes down at the plane ticket in front of it; from 1 to 2.8 s its glossy eyes get wetter and its small soft wobbly smile moves as it says a few quiet words; from 2.8 to 4.8 s it leans gently toward the ticket and says the same quiet words once more, its pink blush glowing. Warm lamp light from behind. The friend is not in this shot.',
    'gazes down at the plane ticket in front of it',
    'Close side shot at table level from the start frame. ACTION: From 0 to 1 s Mongle, round on the open book, looks down tenderly at the plane ticket lying before it; from 1 to 2.8 s its glossy bead eyes grow wetter as its small soft smile wobbles and it speaks a few quiet words; from 2.8 to 4.8 s it tilts gently closer to the ticket and quietly repeats the words, its pink blush glowing. Warm lamp light from behind. The friend is not in this shot.',
    'looks down tenderly at the plane ticket lying before it', true, false, true],
  // v3(이해 시험 v1): 「고향에도 가고 싶어」 둘째 말을 비행기 창가 자리로 옮긴다. 몽글은 왼쪽(비행기 앞)을 보고 앉아 있으니 창밖은 왼쪽에서 오른쪽으로 흐른다(슬롭 점검표 43).
  ['h8p', 3,
    'Close shot at seat level inside the felt airplane cabin from the start frame. ACTION: From 0 to 0.6 s Mongle, sitting round on the navy felt window seat, turns a little toward the window and gazes at the snowy land far below; from 0.6 to 2.8 s its small soft smile moves as it says a few quiet words, its glossy bead eyes wet with small felt teardrops, its pink blush glowing. Outside the window the white wool clouds and the snowy plain drift slowly past from left to right. The cream felt ticket with the navy airplane and the small white ger shapes lies still on the seat beside Mongle. Nobody else is in this shot.',
    'gazes at the snowy land far below',
    'Close shot at seat level inside the felt airplane cabin from the start frame. ACTION: From 0 to 0.6 s Mongle, round on the navy felt window seat, leans a little toward the window and looks out at the snowy plain far below; from 0.6 to 2.8 s its small hopeful smile moves as it murmurs a few quiet words, small felt teardrops shining at its glossy bead eyes, its pink blush warm. Outside the window the white wool clouds and the snowy plain slide slowly past from left to right. The cream felt ticket with the navy airplane and the small white ger shapes lies still on the seat beside Mongle. Nobody else is in this shot.',
    'looks out at the snowy plain far below', true, false, false],
  ['h9', 3,
    'Wide low shot in the snow from the start frame. ACTION: From 0 to 3 s Mongle bounces happily up and down twice in the fresh snow right in front of the orange-red door of the white ger, landing softly each time so the scalloped hem touches the snow, its eyes happy arcs and its big open joyful felt smile; a few fine snow crystals lift around it and settle. The sky stays clear and still.',
    'bounces happily up and down twice in the fresh snow',
    'Wide low shot in the snow from the start frame. ACTION: From 0 to 3 s Mongle hops joyfully two times on the spot in the fresh snow before the orange-red door of the white ger, its hem landing softly back on the snow each time, eyes curved in happy arcs, big open joyful felt smile; a little fine snow puffs up around it and falls back. The sky stays clear and still.',
    'hops joyfully two times on the spot in the fresh snow', true, false, false],
  ['h10', 5,
    'Close shot at floor level inside the ger from the start frame. ACTION: From 0 to 1.5 s Mongle, warm and sleepy on the colourful felt rug beside the glowing stove, slowly sinks a little lower with drowsy half-closed eyes; from 1.5 to 3.5 s its tiny sleepy wistful pout moves as it mumbles a few words to itself; from 3.5 to 5 s its eyes close almost completely and it stays still, a soft pink blush. The stove glows steadily. Nobody else is in this shot.',
    'slowly sinks a little lower with drowsy half-closed eyes',
    'Close shot at floor level inside the ger from the start frame. ACTION: From 0 to 1.5 s Mongle, cosy on the colourful felt rug next to the glowing stove, settles a little lower, its eyelids sleepy and half-shut; from 1.5 to 3.5 s its tiny wistful pout moves as it murmurs a few sleepy words to itself; from 3.5 to 5 s its eyes almost shut and it rests still, a soft pink blush. The stove glows steadily. Nobody else is in this shot.',
    'settles a little lower, its eyelids sleepy and half-shut', true, false, false],
];

const plan = {
  _예산: 150,
  _배우는말: [
    { 말: '집에 가고 싶어', 한글: '집에 가고 싶어…', 읽기: 'жибэ гаго сипо…', 뜻: 'Гэртээ харимаар байна…', 초: 4.2, 칸: ['h2'], 음성: ['m1', 'm1b'] },
    { 말: '고향에도 가고 싶어', 한글: '…고향에도 가고 싶어', 읽기: '…гохянэдо гаго сипо', 뜻: '…Нутагтаа ч очмоор байна', 초: 4.6, 칸: ['h8', 'h8p'], 음성: ['m3', 'm3b'] },
  ],
};
const 지 = { 모델: 'M62 집에 가고 싶어 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로', 공통: common, 클립: [] };
for (const [id, sec, a, ak, b, bk, mongle, friend, ticket] of clips) {
  const text = 판 === 'b' ? b : a;
  const key = 판 === 'b' ? bk : ak;
  if (!text.includes(key)) throw new Error(`${id}: key가 글에 없음`);
  if (/tremble|shake|shudder/i.test(text)) throw new Error(`${id}: 떨림 낱말`);
  const prompt = text + (friend ? FD : '') + (mongle ? MB : '') + (ticket ? TK : '') + ST;
  plan[id] = { model: 'Omni 1.2 Flash', n: 1, cost: String(sec * 3), dur: `${sec}초`, proj: 'omni', start: START[id] || id, key };
  지.클립.push({ id, prompt });
}
fs.writeFileSync(path.join(here, '계획.json'), JSON.stringify(plan, null, 2) + '\n');
fs.writeFileSync(path.join(here, '지시문.json'), JSON.stringify(지, null, 2) + '\n');
console.log('계획 · 지시문 씀', 판, clips.reduce((s, c) => s + c[1] * 3, 0), '크레딧(한 판)');
