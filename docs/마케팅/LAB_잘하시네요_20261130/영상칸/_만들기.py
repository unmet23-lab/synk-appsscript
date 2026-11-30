# E54 「한국어 잘하시네요!」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py  (둘째 판 글: _만들기.py b)
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다(흰 떨림 선 — 11-26). 색종이 · 꽃가루 없음(빽빽한 점).
# 박수는 사람들이 친다. 몽글은 팔이 없어 꾸벅 · 폴짝 · 들썩으로만.
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by hopping, leaning and squashing its whole dome, "
         "and when it lands the scalloped bottom edge of its felt hem rests flat on the floor or seat with nothing ever showing under it.")
PEOPLE = ("The felt people keep exactly the same faces, hair, clothes and size in every frame, every felt hand keeps its fingers and never melts into another, "
          "every person keeps both feet on the floor, and nobody new comes in.")
STILL = "No confetti, no sparkles flying, no signs, no screens, no writing appear anywhere. Nothing is drawn over the picture."

SHOTS = [
  # 12-01 장면 심사 v1 답 4 · 첫 컷 v1(돌기 · 가방 색 · 손을 드는 동작이 빠짐) — 첫 칸은 몽글 높이의 가까운 칸(a1v2), 박수 칸은 박수 직전 그림(a2v2)에서 시작한다
  ('a1', 3, 'a1v2', 'bows once more, a little deeper, toward the officer',
   f"Medium-close shot at Mongle's height from the start frame. ACTION: from 0 to 1.2 s Mongle bows once more, a little deeper, toward the officer, its whole dome tipping forward, and a small felt mouth opens as if saying hello (its feeling: polite and a little nervous); from 1.2 s to the end it straightens up, eyes bright, and the officer's eyebrows rise in surprise. The travellers behind wait calmly. {PEOPLE} {MBODY} {STILL}"),
  ('a2', 4, 'a2v2', 'bursts into a joyful standing ovation',
   f"Wide shot from behind the officer's booth from the start frame. ACTION: from 0 to 0.6 s everyone stands still, looking at Mongle; from 0.6 s to the end the whole queue of travellers bursts into a joyful standing ovation — they let go of their suitcase handles and clap their felt hands high, beaming; from 0.8 s the old man lifts his flat cap off his head and waves it; from 1.0 s the officer in the near foreground lifts his felt hands off the booth and claps too. Mongle in the middle stays on the floor, its eyes growing big and round with surprise, then from 2.5 s it squashes down a little shyly with a pink blush. {PEOPLE} {MBODY} {STILL}"),
  ('a3', 5, 'a3', 'claps his felt hands slowly with a huge delighted smile',
   f"Close shot of the officer from the start frame. ACTION: from 0 s to the end the officer leans over the booth beaming, claps his felt hands slowly with a huge delighted smile and talks warmly, nodding; at 2.5 s he clasps his hands together in delight. In the bottom-left foreground Mongle's dome wiggles shyly and its blush grows pinker. {PEOPLE} {MBODY} {STILL}"),
  # 12-01 장면 심사 v1 · v2 답 3 · 4 「칭찬을 들은 몽글의 반응 얼굴」 — 칭찬 뒤 우쭐한 몽글 가까운 칸(위에 Beginner 알약)
  ('a4', 3, 'a4', 'wiggles once from side to side, smug and shy',
   f"Close shot of Mongle from the start frame. ACTION: from 0 to 1.0 s Mongle stretches its dome up a little taller with pride, eyes curved in proud happy arcs; from 1.0 s to the end it wiggles once from side to side, smug and shy, its blush growing pinker; behind it, out of focus, the officer keeps clapping. Its sides stay perfectly smooth and round; nothing ever sticks out of its body. {PEOPLE} {MBODY} {STILL}"),
  ('b1', 3, 'b1', 'leans toward the auntie with confidence',
   f"Wide shot of the night street-food tent from the start frame. ACTION: from 0 to 2.0 s Mongle on its stool leans toward the auntie with confidence, its small felt mouth opening and closing as it orders, eyes bright and proud; the auntie keeps stirring the pan slowly with the wooden spatula, listening; from 2.0 s she stops stirring and looks up at Mongle. {PEOPLE} {MBODY} {STILL}"),
  ('b2', 3, 'b2', 'leans far forward over the pan',
   f"Very close shot of the auntie from the start frame. ACTION: from 0 to 1.0 s the auntie leans far forward over the pan toward the camera, her eyes growing wide with surprise; from 1.0 s to the end she talks in amazement, her mouth moving, eyebrows high, the spatula paused in mid-air. Mongle's dome stays still at the bottom edge. {PEOPLE} {MBODY} {STILL}"),
  ('c1', 3, 'c1', 'chatters happily with big energy',
   f"Medium shot of the café table from the start frame. ACTION: from 0 s to the end Mongle chatters happily with big energy, its small felt mouth moving as it talks, its dome bouncing a little on the chair, eyes curved in happy arcs; the friend listens calmly holding his cup and blinks once at 1.5 s. {PEOPLE} {MBODY} {STILL}"),
  ('c2', 3, 'c2', 'says one short flat sentence',
   f"Very close shot of the friend from the start frame. ACTION: from 0 to 0.8 s the friend sips his coffee calmly; from 0.8 to 1.4 s he lowers the cup a little; from 1.4 s to the end he says one short flat sentence with a totally deadpan face, half-lidded eyes, barely moving his mouth. Nobody claps. Mongle's dome stays still at the bottom-left edge. {PEOPLE} {MBODY} {STILL}"),
  ('c3', 3, 'c3', 'its small felt mouth wobbles into a moved smile',
   f"Close shot of Mongle on its café chair from the start frame. ACTION: from 0 to 1.0 s Mongle sits still, its glossy eyes huge and shining with happy tears; from 1.0 s to the end its small felt mouth wobbles into a moved smile, the two felt teardrops slide a little down its cheeks, and its whole dome squashes and stretches softly with emotion. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  # 12-01: d1 첫 · 둘째 판 모두 공중에서 시작해 옆구리에서 팔이 나왔다 — 의자에 앉은 그림(d1v2)에서, 늘었다 줄었다만
  ('d1', 4, 'd1v2', 'stretching up tall and squashing down twice with excitement',
   f"Wide shot of the café from the start frame. ACTION: from 0 to 1.0 s the new traveller at the counter finishes the bow and straightens up; from 0.5 to 2.5 s Mongle on its chair cheers toward the traveller with its big mouth open, its whole dome stretching up tall and squashing down twice with excitement while its hem stays flat on the cushion; the traveller looks over at Mongle in surprise; from 1.5 s the friend, still seated with his cup, slowly turns his deadpan face toward Mongle. Mongle's sides stay perfectly smooth and round; nothing ever sticks out of its body. {PEOPLE} {MBODY} {STILL}"),
  ('d2', 4, 'd2', 'bounces on its chair cushion twice, cheering',
   f"Close two-shot at the café table from the start frame. ACTION: from 0 to 2.0 s Mongle bounces on its chair cushion twice, cheering with a big open happy mouth, eyes curved shut in joy; from 1.5 s to the end the friend slowly turns his deadpan face toward Mongle with half-lidded eyes and lets out one small tired sigh. {PEOPLE} {MBODY} {STILL}"),
]

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes)
B = {
  'a1': ('tips its round dome toward the officer once more', lambda t: t.replace('bows once more, a little deeper, toward the officer', 'tips its round dome toward the officer once more')),
  'a2': ('everyone breaks into happy applause at once', lambda t: t.replace('bursts into a joyful standing ovation', 'everyone breaks into happy applause at once')),
  'a3': ('applauds slowly, grinning from ear to ear', lambda t: t.replace('claps his felt hands slowly with a huge delighted smile', 'applauds slowly, grinning from ear to ear')),
  # 12-01: b1 첫 판은 0.5초부터 몽글 왼쪽 옆구리에 작은 혹이 생겼다 — 둘째 판은 기울기만, 옆구리는 늘 매끈하게
  'b1': ('tilts toward the auntie, proud and sure, its sides perfectly smooth', lambda t: t.replace('leans toward the auntie with confidence', 'tilts toward the auntie, proud and sure, its sides perfectly smooth (it only tilts its whole dome, nothing ever bulges out of its sides)')),
  'b2': ('bends right over the pan toward the camera', lambda t: t.replace('leans far forward over the pan', 'bends right over the pan')),
  'c1': ('talks and talks with lively energy', lambda t: t.replace('chatters happily with big energy', 'talks and talks with lively energy')),
  'c2': ('speaks one short sentence in a flat voice', lambda t: t.replace('says one short flat sentence', 'speaks one short sentence in a flat voice')),
  'c3': ('its little felt mouth curls into a touched smile', lambda t: t.replace('its small felt mouth wobbles into a moved smile', 'its little felt mouth curls into a touched smile')),
  # 12-01: d1 첫 판은 0.5 · 1.5 · 2.0초에 몽글 옆구리에서 팔이 뻗어 나왔다 — 둘째 판은 한 번 내려앉아 늘었다 줄었다만
  'd1': ('drops softly back down onto its chair cushion', lambda t: t.replace('bounces up and down over the chair twice with excitement', 'drops softly back down onto its chair cushion and stretches tall and squashes again with excitement — its sides stay perfectly smooth and round, nothing ever sticks out')),
  'd2': ('hops on its chair cushion twice, cheering', lambda t: t.replace('bounces on its chair cushion twice, cheering', 'hops on its chair cushion twice, cheering')),
}

# 셋째 판(c) — 둘째 판에서도 흠이 남은 샷만(python -I -X utf8 _만들기.py c 칸…). b1: 두 판 모두 몽글이 기울 때 왼쪽 옆구리에 혹이 생겼다 — 몸은 가만히, 입만
C = {
  # a2: 둘째 판(a2_b)은 할아버지 모자가 손에 들리지 않은 채 머리 위에 떴다가 도로 얹혔다(첫 컷 v2 #23 · #35) — 모자는 머리에 그대로
  'a2': ('everyone claps their felt hands together, hats staying on heads',
         lambda t: t.replace("from 0.6 s to the end the whole queue of travellers bursts into a joyful standing ovation — they let go of their suitcase handles and clap their felt hands high, beaming; from 0.8 s the old man lifts his flat cap off his head and waves it;",
                             "from 0.6 s to the end the whole queue of travellers bursts into joyful applause — they let go of their suitcase handles and everyone claps their felt hands together, hats staying on heads, beaming; the old man keeps his flat cap firmly on his head and claps too;")),
  'b1': ('sits perfectly still on its stool and only its small felt mouth moves',
         lambda t: t.replace('from 0 to 2.0 s Mongle on its stool leans toward the auntie with confidence, its small felt mouth opening and closing as it orders, eyes bright and proud;',
                             'from 0 to 2.0 s Mongle sits perfectly still on its stool and only its small felt mouth moves, opening and closing as it orders, eyes bright and proud — its body does not lean, tilt or bulge at all;')),
}

LEARN = [
  {'말': '한국어 잘하시네요', '한글': '한국어 잘하시네요!', '읽기': 'han-gu-geo jal-ha-si-ne-yo', '뜻': 'Your Korean is so good!', '초': 4.7, '칸': ['a3'], '음성': ['o1', 'o1b']},
]

if len(sys.argv) > 2 and sys.argv[1] == 'c':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    원 = {s[0]: s[4] for s in SHOTS}
    for c in 지['클립']:
        if c['id'] in sys.argv[2:]:
            key, f = C[c['id']]
            c['prompt'] = f(원[c['id']])
            assert key in c['prompt'], c['id']
            계[c['id']]['key'] = key
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('셋째 판(c) 글로 바꿈', sys.argv[2:])
    sys.exit(0)

if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    for c in 지['클립']:
        if c['id'] in B:
            key, f = B[c['id']]
            c['prompt'] = f(c['prompt'])
            assert key in c['prompt'], c['id']
            계[c['id']]['key'] = key
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', len(B))
    sys.exit(0)

plan = {'_예산': 120, '_배우는말': LEARN}
for sid, sec, start, key, text in SHOTS:
    assert key in text, sid
    for bad in ('tremble', 'shake', 'shudder'):
        assert bad not in text, (sid, bad)
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E54 한국어 잘하시네요 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')
