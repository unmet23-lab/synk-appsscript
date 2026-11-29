# M85 「한 입만」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장(드세요 s1~s8에서 팔 · 다리가 나온 뒤 더한 것)을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다.
import json
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

RM = ("The roommate is the young felt man with short straight black wool hair with a small tuft at the crown, black bead eyes, "
      "straight black eyebrows, pink cheeks and loose mint-green felt pajamas with cream piping: his face, hair and clothes stay exactly the same in every frame.")
MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body, and it never stands up: "
         "the scalloped bottom edge of its felt hem stays resting on the floor the whole time, with nothing ever showing under it.")
NOM = "MONGLE is not in this shot."
FOOD = "The noodles and broth stay felt; nothing flies through the air; no steam, no smoke. Nothing is drawn over the picture."

SHOTS = [
  # id, 초, 시작 그림, key(한 번만 나오는 구절), 글
  ('r1', 3, 'r1', 'squashes and stretches its whole dome twice',
   f"Wide shot of the night studio room from the start frame, the full golden ramen pot on the low table. ACTION: from 0 to 1.2 s Mongle squashes and stretches its whole dome twice in excitement, its eyes curved into happy arcs and a small happy open felt mouth; from 1.2 s to the end it leans toward the pot and sways gently left and right, still smiling. The pot, the noodles and the egg stay exactly as they are. The roommate is not in this shot. {MBODY} {FOOD}"),
  ('r2', 4, 'r2', 'rubs his pressed palms together',
   f"Medium shot of the roommate kneeling beside the low table from the start frame. ACTION: from 0 to 1.5 s he rubs his pressed palms together and tilts his head to one side with a pleading pout and big hopeful eyes; from 1.5 to 2.6 s his mouth moves as if saying two short words sweetly; from 2.6 s to the end he leans a little closer to the full pot, still begging with puppy eyes. Mongle at the edge stays still, its round bead eyes on the roommate, face at rest. {RM} {MBODY} {FOOD}"),
  ('r3', 3, 'r3', 'lifts the huge tangle of noodles higher and higher',
   f"Extreme close-up from high above into the golden aluminium pot from the start frame. ACTION: from 0 to 2.2 s the roommate's felt hand with the wooden chopsticks lifts the huge tangle of noodles higher and higher out of the broth until the noodles stretch up out of the top of the frame, and the noodles left in the pot are visibly fewer; from 2.2 s to the end the chopsticks stay up. {NOM} {RM} {FOOD}"),
  ('r4', 3, 'r4b', 'the felt sweat drop slides slowly down',
   f"Close-up of Mongle's face from the start frame. ACTION: from 0 to 1.0 s Mongle's glossy bead eyes grow even bigger and rounder in shock; from 1.0 to 2.4 s the felt sweat drop slides slowly down the side of its dome and its small mouth wobbles; from 2.4 s to the end its whole dome leans back a little. The pot in the foreground stays still. {MBODY} {FOOD}"),
  ('r5', 4, 'r5', 'tilts the whole pot up to his mouth and gulps',
   f"Wide side shot from the start frame. ACTION: from 0 to 2.6 s the roommate, holding the golden pot by its two side handles, tilts the whole pot up to his mouth and gulps the noodles, his cheeks puffing bigger; from 2.6 s to the end he keeps the pot tilted at his mouth. From 0.8 s Mongle, beside him, leans its whole dome back in alarm, its eyes wide and its small mouth open. {RM} {MBODY} {FOOD}"),
  ('r6', 3, 'r6', 'tips the pot all the way up and drains the last broth',
   f"Extreme close-up of the roommate's face and the bottom of the pot from the start frame. ACTION: from 0 to 1.8 s he tips the pot all the way up and drains the last broth, eyes squeezed shut in bliss; from 1.8 s to the end he lowers the empty pot a little and lets out a happy open-mouthed sigh, cheeks pink. {NOM} {RM} {FOOD}"),
  ('r6p', 3, 'r6p', 'set it down on the tabletop with a small bump',
   f"High-angle close-up of the low table from the start frame. ACTION: from 0 to 0.8 s the roommate's two felt hands lower the empty golden pot the last little bit and set it down on the tabletop with a small bump; from 0.8 to 1.8 s his hands let go of the handles and slide up and out of the frame to the top-left; from 1.8 s to the end Mongle, behind the far edge of the table, leans its whole dome forward a little, its glossy bead eyes fixed on the empty pot. The chopsticks stay lying across the rim and the lid stays where it is. {RM} {MBODY} {FOOD}"),
  ('r7', 5, 'r7', 'bounces up and down twice in outrage',
   f"Close-up of Mongle behind the low table with the EMPTY golden pot in front of it, from the start frame. ACTION: from 0 to 0.8 s Mongle stares at the empty pot; from 0.8 to 2.2 s its small felt mouth opens wide as if shouting and its whole dome bounces up and down twice in outrage, squashing and stretching; from 2.2 to 3.6 s the felt teardrop grows a little and rolls down its cheek; from 3.6 s to the end its dome sags and its mouth wobbles sadly. The empty pot and the chopsticks stay still. {MBODY} {FOOD}"),
  ('r8', 3, 'r8', 'rubs the back of his head with a sheepish grin',
   f"Medium close-up of the roommate from the start frame. ACTION: from 0 to 1.5 s he rubs the back of his head with a sheepish grin, eyes squinting; from 1.5 s to the end he taps his phone twice with his thumb, the phone screen always turned away from the camera. {NOM} {RM} {FOOD}"),
  ('r9', 4, 'r9', 'chicken box across the table toward Mongle',
   f"Wide shot from slightly above from the start frame. ACTION: from 0 to 1.8 s the roommate slides the open kraft-brown chicken box across the table toward Mongle with both hands, smiling apologetically; from 1.8 s to the end he lets go and sits back. From 1.2 s Mongle's eyes grow round and it leans its whole dome toward the chicken. The chicken pieces stay in the box. {RM} {MBODY} {FOOD}"),
  ('r9m', 3, 'r9m', 'wiggles its buried dome happily from side to side',
   f"Close-up at table height from the start frame: Mongle's dome is buried head-first in the open chicken box. ACTION: from 0 to 1.6 s Mongle wiggles its buried dome happily from side to side and the golden felt chicken pieces around it sink lower as it gobbles them; from 1.6 s to the end the box is nearly empty and Mongle stays buried, giving one happy little bounce. In the background the roommate stays frozen with his hand half raised and his mouth open. The empty ramen pot stays still. {RM} {MBODY} {FOOD}"),
  ('r10', 4, 'r10', 'rocks happily from side to side',
   f"Medium shot from the start frame: Mongle behind the EMPTY chicken box, the roommate frozen behind it. ACTION: from 0 to 2.4 s Mongle rocks happily from side to side, its eyes curved into blissful arcs, a soft blush, a tiny satisfied smile; from 0 s to the end the roommate stays frozen in shock with his mouth open, and from 2.0 s he slowly lowers his raised hands. The box stays empty. {RM} {MBODY} {FOOD}"),
]

import sys
if len(sys.argv) > 1 and sys.argv[1] == 'b':
    pass
plan = {'_예산': 180, '_배우는말': [
  {'말': '한 입만', '한글': '한 입만~', '읽기': 'ханнимман~', '뜻': 'Ганцхан амсъя~', '초': 3.8, '칸': ['r2'], '음성': ['f1', 'f1b']},
  {'말': '다 먹었잖아', '한글': '다 먹었잖아!!', '읽기': 'та моготчана!!', '뜻': 'Бүгдийг нь идчихлээ шүү дээ!!', '초': 4.2, '칸': ['r7'], '음성': ['m2', 'm2b']},
]}
for sid, sec, start, key, _ in SHOTS:
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
    assert key in _, sid
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'M85 한 입만 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes). python -I -X utf8 _만들기.py b
import sys
B = {
  'r1': ('hops in place once with joy', "Wide shot of the night studio room from the start frame. ACTION: from 0 to 1.0 s Mongle hops in place once with joy and lands with a soft squash, eyes curved into happy arcs, a small happy open mouth; from 1.0 s to the end it wiggles left and right in front of the full pot. The pot, the noodles and the egg stay exactly as they are. The roommate is not in this shot."),
  'r2': ('looks up with big pleading eyes and a pout', "Medium shot of the roommate kneeling beside the low table from the start frame. ACTION: from 0 to 1.2 s he bows his head a little with his palms pressed together; from 1.2 to 2.6 s he looks up with big pleading eyes and a pout and his mouth moves as if saying two short words; from 2.6 s to the end he keeps begging, leaning toward the pot. Mongle at the edge stays still, face at rest."),
  'r3': ('pull a huge bundle of noodles up and up', "Extreme close-up from high above into the golden aluminium pot from the start frame. ACTION: from 0 to 2.4 s the roommate's felt hand and wooden chopsticks pull a huge bundle of noodles up and up, the noodles stretching long out of the top of the frame, and the pot below is left with far fewer noodles; from 2.4 s to the end the chopsticks hold still. MONGLE is not in this shot."),
  'r4': ('the sweat drop grows bigger and slides down', "Close-up of Mongle's face from the start frame. ACTION: from 0 to 1.2 s Mongle's glossy bead eyes grow wider; from 1.2 to 2.4 s the sweat drop grows bigger and slides down the side of its dome while its small mouth opens and closes once; from 2.4 s to the end it stays frozen, staring. The pot in the foreground stays still."),
  'r5': ('raises the pot higher, tipping it toward his mouth', "Wide side shot from the start frame. ACTION: from 0 to 2.8 s the roommate raises the pot higher, tipping it toward his mouth by its two side handles, gulping with puffed cheeks; from 2.8 s to the end he keeps drinking. From 0.6 s Mongle, beside him, squashes down low in shock, eyes wide and its small mouth open."),
  'r6p': ('lets go of the handles with a little pat', "High-angle close-up of the low table from the start frame. ACTION: from 0 to 1.0 s the roommate's two felt hands set the empty golden pot down on the tabletop; from 1.0 to 2.0 s he lets go of the handles with a little pat on the rim and his hands slide up and out of the frame to the top-left; from 2.0 s to the end Mongle, behind the far edge of the table, keeps its glossy bead eyes on the empty pot and its eyes grow a little rounder. The chopsticks stay lying across the rim and the lid stays where it is."),
  'r6': ('lowers it showing a satisfied wide grin', "Extreme close-up of the roommate's face and the bottom of the pot from the start frame. ACTION: from 0 to 1.6 s he gulps the last broth with the pot tipped all the way up, eyes squeezed shut; from 1.6 s to the end he lowers it showing a satisfied wide grin, eyes still closed, cheeks pink. MONGLE is not in this shot."),
  'r7': ('its dome stretches tall and squashes twice', "Close-up of Mongle behind the low table with the EMPTY golden pot in front of it, from the start frame. ACTION: from 0 to 0.6 s Mongle stares at the empty pot; from 0.6 to 2.2 s its small felt mouth opens wide in an indignant shout while its dome stretches tall and squashes twice; from 2.2 to 3.8 s the felt teardrop rolls down; from 3.8 s to the end its dome slumps and its mouth wobbles. The empty pot and the chopsticks stay still."),
  'r8': ('laughs sheepishly scratching his head', "Medium close-up of the roommate from the start frame. ACTION: from 0 to 1.4 s he laughs sheepishly scratching his head, eyes squinting; from 1.4 s to the end he looks down at his phone and taps it twice, its screen always turned away from the camera. MONGLE is not in this shot."),
  'r9': ('opens his palm toward Mongle, offering the chicken', "Wide shot from slightly above from the start frame. ACTION: from 0 to 1.6 s the roommate pushes the open kraft-brown chicken box toward Mongle; from 1.6 s to the end he opens his palm toward Mongle, offering the chicken with an apologetic smile. From 1.4 s Mongle bounces once on the spot, eyes round. The chicken pieces stay in the box."),
  'r9m': ('bobs up and down inside the box twice', "Close-up at table height from the start frame: Mongle's dome is buried head-first in the open chicken box. ACTION: from 0 to 1.8 s Mongle's buried dome bobs up and down inside the box twice as it gobbles the golden felt chicken, the pile sinking lower each time; from 1.8 s to the end the box is almost empty. In the background the roommate stays frozen with one hand half raised and his mouth open. The empty ramen pot stays still."),
  'r10': ('stares with his mouth wide open, slowly lowering his hands', "Medium shot from the start frame: Mongle behind the EMPTY chicken box, the roommate behind it. ACTION: from 0 to 2.6 s Mongle sways happily with blissful arc eyes and a soft blush; the whole time the roommate stares with his mouth wide open, slowly lowering his hands. The box and the pot stay empty."),
}
if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    for c in 지['클립']:
        if c['id'] in B:
            key, text = B[c['id']]
            tail = c['prompt'].split(' The roommate is the young felt man')[-1] if 'The roommate is the young felt man' in c['prompt'] else ''
            extra = (' The roommate is the young felt man' + tail) if tail else (' ' + MBODY + ' ' + FOOD)
            c['prompt'] = text + extra
            assert key in c['prompt']
            계[c['id']]['key'] = key
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', len(B))
