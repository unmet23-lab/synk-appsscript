# E55 「방 · 빵 · 팡」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py  (둘째 판 글: _만들기.py b)
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다(흰 떨림 선 — 11-26). 색종이 · 눈송이 없음(빽빽한 점).
# 몽글은 팔이 없다 — 열쇠는 사장님이, 휴지는 친구가 든다. 몽글은 기울기 · 부풀기 · 납작해지기 · 들썩이기로만.
# 굽는 영상 안의 카메라는 고정한다. 앵글은 칸을 바꿔서 움직인다.
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by leaning, puffing, squashing and stretching its whole dome, "
         "and the scalloped bottom edge of its felt hem rests flat on the step, ledge or bread with nothing ever showing under it.")
PEOPLE = ("The felt people keep exactly the same faces, hair, clothes and size in every frame, every felt hand keeps its fingers and never melts into another, "
          "and nobody new comes in.")
STILL = "The camera does not move. No confetti, no falling snow, no sparkles flying, no signs, no writing appear anywhere. Nothing is drawn over the picture."

SHOTS = [
  ('s1', 3, 's1', 'tips its dome up toward the bread shelves',
   f"Wide shot of the snowy bakery front from the start frame. ACTION: from 0 to 1.2 s Mongle on the step tips its dome up toward the bread shelves, eyes shining with hunger, and its small felt mouth opens and closes once as if ordering; the baker in the window leans forward a little, listening politely; from 1.2 s to the end the baker nods, smiles and turns his head toward the key board inside. The red balloon floats gently on its string. {PEOPLE} {MBODY} {STILL}"),
  ('s2', 3, 's2', 'holds the big golden room key out over the ledge',
   f"Medium-close shot at the window ledge from the start frame. ACTION: from 0 s to the end the baker, beaming helpfully, holds the big golden room key out over the ledge toward the camera and lays it down gently on the ledge at 1.6 s, then lifts his hand away with a proud little nod. The key stays one single key with its blank wooden tag the whole time. The top of Mongle's dome at the bottom edge stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s3', 3, 's3v3',  # 12-01 그림 검사 「눈 자리가 정본보다 낮다」로 s3v2를 다시 구운 판
   'stares down at the key without moving',
   f"Very close shot of Mongle from the start frame. ACTION: from 0 to 1.5 s Mongle stares down at the key without moving, its bead eyes round and puzzled; from 1.5 s it tilts its whole dome slowly to one side in confusion, and the small felt sweat drop slides a little down its side. MONGLE is alone in this shot; nobody else comes in. The key on the ledge does not move. {MBODY} {STILL}"),
  ('s4', 3, 's4', 'puffs its whole dome up round and blows out hard',
   f"Close side shot from the start frame. ACTION: from 0 to 0.8 s Mongle draws back a little and puffs its whole dome up round and blows out hard toward the balloon, its small round felt mouth pushing out a strong gust; from 0.8 s to the end the red balloon on its string swings far away in the gust and wobbles. Mongle stays on the step. {MBODY} {STILL}"),
  ('s5', 3, 's5', 'stays squashed flat like a soft pancake',
   f"Wide shot from the start frame, right after the balloon burst. ACTION: from 0 s to the end Mongle stays squashed flat like a soft pancake on the snowy step, its eyes squeezed shut, and slowly puffs back up a little at 2.0 s; the baker in the window keeps both felt hands up near his cheeks, startled, then slowly lowers them at 1.8 s; the limp balloon string sways and the two small red scraps stay still on the snow. {PEOPLE} {MBODY} {STILL}"),
  ('s6', 4, 's6', 'holds the single white tissue up in front of Mongle',
   f"Close two-shot on the step from the start frame. ACTION: from 0 s to the end the friend, crouching beside Mongle, holds the single white tissue up in front of Mongle by its top corner and talks kindly, his mouth moving as he explains, nodding once at 1.5 s; Mongle looks at the tissue with round curious eyes and gives one small nod at 2.5 s. The tissue hangs straight down and stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s7', 5, 's7', 'tissue hangs perfectly still the whole time',
   f"Very close shot of Mongle from the start frame. ACTION: from 0 to 0.8 s Mongle firms up its whole dome, standing straight and tense, eyes narrowed in focus; from 0.8 to 2.0 s its small felt mouth opens once, firmly and crisply, then presses shut again — with no puff of air at all; from 2.0 s to the end it stays firm and proud, a light pink of effort on its cheek. The tissue hangs perfectly still the whole time, it does not flutter or swing at all. Only the friend's felt fingers holding the tissue show at the top edge, and they stay still. {MBODY} {STILL}"),
  # 12-01 장면 심사 v1 「넘김 · 2」 답 4 — 「휴지를 든 청년 얼굴」 칸(s7b)을 더하고, 빵이 쏟아져 몽글을 덮는 과정이 한 샷 안에 보이게 빵 더미가 없는 그림(s8v2)부터
  ('s7b', 3, 's7b', 'beams and nods once proudly as he repeats the word',
   f"Close shot of the friend from the start frame. ACTION: from 0 to 0.6 s the friend beams at Mongle with delight; from 0.6 to 2.4 s he says one short word slowly and warmly, his mouth moving clearly, and beams and nods once proudly as he repeats the word; the tissue in his hand hangs straight and perfectly still the whole time. The top of Mongle's dome at the bottom-left edge stays still. {PEOPLE} {MBODY} {STILL}"),
  ('s8', 4, 's8v2', 'tumbles softly down onto the step and piles up around Mongle',
   f"Wide shot of the bakery front from the start frame. ACTION: from 0 to 3.0 s the laughing baker tips the huge wicker basket all the way over the ledge and a big avalanche of felt breads tumbles softly down onto the step and piles up around Mongle, higher and higher, until at 3.0 s only Mongle's upper dome and happy eyes show above the breads; Mongle keeps looking up with eyes wide in joy and a big open happy mouth; the friend steps back laughing. Each bread is one clear separate felt shape and they land and stay. No crumbs, no flying bits. {PEOPLE} {MBODY} {STILL}"),
  ('s9', 3, 's9', 'its eyes curve into blissful arcs and its blush glows',
   f"Close shot of the bread mountain from the start frame. ACTION: from 0 to 1.0 s only the top of Mongle's dome and its eyes peek out of the bread pile, still; from 1.0 s to the end its eyes curve into blissful arcs and its blush glows pinker as it sinks a tiny bit deeper into the soft breads, cosy and happy. The breads stay where they are. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s10', 5, 's10', 'lays the golden room key down beside the sleepy Mongle',
   f"Medium-wide evening shot of the bakery window from the start frame. ACTION: from 0 to 1.5 s Mongle on top of the bread mound lets its heavy eyes droop, very sleepy and full, and its small felt mouth opens in a tiny sleepy murmur; from 1.5 to 3.5 s the baker smiles fondly and lays the golden room key down beside the sleepy Mongle on the bread, then takes his hand away; from 3.5 s to the end Mongle's eyes close slowly into calm sleepy curves. The key stays one single key with its blank wooden tag. {PEOPLE} {MBODY} {STILL}"),
  ('s11', 4, 's11', 'its dome rising and falling slowly with each sleepy breath',
   f"Close evening shot from the start frame. ACTION: from 0 s to the end Mongle sleeps peacefully on the bread mound, its dome rising and falling slowly with each sleepy breath, a tiny content smile; the golden room key with its blank tag rests beside it and does not move. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
]

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes)
B = {
  's1': ('lifts its dome toward the warm bread shelves', 'tips its dome up toward the bread shelves'),
  's2': ('offers the big golden room key across the ledge', 'holds the big golden room key out over the ledge'),
  's3': ('gazes down at the key, frozen', 'stares down at the key without moving'),
  # 12-01 점검표 #29(상태가 바뀌는 순간을 건너뛰지 않는다) — 첫 판은 풍선이 휘청이기만 해 「펑」이 컷 사이에서 일어났다. 둘째 판은 샷 안에서 터지고 몽글이 납작해진다
  's4': ('the red balloon bursts with a pop and vanishes', 'from 0.8 s to the end the red balloon on its string swings far away in the gust and wobbles. Mongle stays on the step.', 'from 0.8 to 1.1 s the red balloon bends away in the gust, and at 1.1 s the red balloon bursts with a pop and vanishes, leaving only its limp cream string and two small red felt scraps falling to the snow; from 1.2 s to the end Mongle is blown backward and squashes down flat like a soft pancake on the step, eyes squeezed shut.'),
  's5': ('lies flattened like a soft pancake', 'stays squashed flat like a soft pancake'),
  's6': ('lifts the single white tissue in front of Mongle', 'holds the single white tissue up in front of Mongle'),
  's7': ('tissue does not move even a little', 'tissue hangs perfectly still the whole time'),
  's7b': ('grins and nods once with pride as he repeats the word', 'beams and nods once proudly as he repeats the word'),
  's8': ('rolls softly down onto the step and heaps up around Mongle', 'tumbles softly down onto the step and piles up around Mongle'),
  's9': ('its eyes melt into blissful arcs and its blush grows pinker', 'its eyes curve into blissful arcs and its blush glows'),
  's10': ('sets the golden room key down beside the sleepy Mongle', 'lays the golden room key down beside the sleepy Mongle'),
  's11': ('its dome gently rising and falling with each sleepy breath', 'its dome rising and falling slowly with each sleepy breath'),
}

# 셋째 판(c) — python -I -X utf8 _만들기.py c 칸… : 시작 그림과 글을 통째로 바꾼다
# s8: 장면 심사 v2 「넘김 · 2」 · 첫 컷 v2 「다시」(#29 몽글이 웃기 시작하는 순간을 건너뜀 · #32 친구 자세가 바뀜 · #41 휴지) — 친구가 쪼그려 휴지를 든 채(s8v3), 샷 안에서 놀람 → 기쁨
# s4: 둘째 판은 풍선이 샷 안에서 터졌으나 0.5~1.0초에 몽글 밑에 발 둘이 생겼다 — 밑단이 계단에 붙어 있고 발이 없다고 적는다
C = {
  's8': ('s8v3', 'its face bursts into a huge happy smile',
         f"Wide shot of the bakery front from the start frame. ACTION: from 0 to 0.5 s everyone holds still — Mongle stands firm with its tense focused face and the friend crouches beside it holding the tissue still; from 0.5 s the beaming baker tips the huge wicker basket over the ledge and felt breads start to tumble softly down onto the step around Mongle; at 0.8 s Mongle's eyes pop wide open in surprise; from 1.3 s its face bursts into a huge happy smile with a big open mouth while the breads pile up around it, higher and higher, until at 3.0 s only its upper dome and happy face show above the breads; the friend stays crouched and laughs, still holding the tissue. Each bread is one clear separate felt shape and they land and stay. No crumbs, no flying bits. {PEOPLE} {MBODY} {STILL}"),
  's4': ('s4', 'the scalloped hem stays pressed flat on the step and no feet ever appear',
         f"Close side shot from the start frame. ACTION: from 0 to 0.8 s Mongle puffs its whole dome up round and blows out hard toward the balloon, its small round felt mouth pushing out a strong gust, while the scalloped hem stays pressed flat on the step and no feet ever appear; from 0.8 to 1.1 s the red balloon bends away in the gust, and at 1.1 s it bursts with a pop and vanishes, leaving only its limp cream string and two small red felt scraps falling to the snow; from 1.2 s to the end Mongle sinks down flat like a soft pancake on the step, eyes squeezed shut. Mongle has no feet and no legs: nothing ever shows under its hem. {MBODY} {STILL}"),
}
# 넷째 판(d) — s8을 낱말만 바꿔 한 판 더(같은 key는 다시 굽지 않는다)
D = {
  's8': ('s8v3', 'its whole face breaks into a giant joyful grin',
         C['s8'][2].replace('at 0.8 s Mongle\'s eyes pop wide open in surprise; from 1.3 s its face bursts into a huge happy smile with a big open mouth',
                            'at 0.8 s Mongle\'s eyes fly wide open in surprise; from 1.3 s its whole face breaks into a giant joyful grin with a big open mouth')),
}
assert D['s8'][2] != C['s8'][2]
# s4 넷째 · 다섯째 판(d · e) — 셋째 판도 0.5~1.2초에 발이 났다. 「부풀린다 · 들썩인다」 말이 몸을 들어 올리게 해서 빼고, 몸을 낮게 붙인 채 앞으로 기울여 분다고 적는다.
# 셋째 판은 입김이 흰 막대처럼 그려져서 바람은 보이지 않는다고 적는다.
S4_LOW = ("Close side shot from the start frame. ACTION: from 0 to 0.9 s Mongle stays low and wide, its whole round body resting on the step, and leans its dome forward toward the balloon, its small round felt mouth blowing hard; the air itself is invisible; "
          "from 0.6 to 1.0 s the red balloon bends away from Mongle, and at 1.0 s it bursts with a pop and vanishes, leaving only its limp cream string and two small red felt scraps falling to the snow; "
          "from 1.1 s to the end Mongle sinks down even flatter like a soft pancake, eyes squeezed shut. {KEY}. Mongle has no feet and no legs. {MBODY} {STILL}")
D['s4'] = ('s4', "The bottom of Mongle's body stays glued flat to the step the whole time",
           S4_LOW.replace('{KEY}', "The bottom of Mongle's body stays glued flat to the step the whole time").replace('{MBODY}', MBODY).replace('{STILL}', STILL))
E = {'s4': ('s4', "Mongle's scalloped hem never leaves the snowy step",
            S4_LOW.replace('{KEY}', "Mongle's scalloped hem never leaves the snowy step, not even a little").replace('{MBODY}', MBODY).replace('{STILL}', STILL))}
for 판 in (D['s4'], E['s4']):
    assert 'puff' not in 판[2].split('MBODY')[0].split("Mongle's sides")[0], 'puff 말이 동작 글에 있음'
# 받은 이름: s4_d = E 글(조금 뜸) · s4_e = D 글(계단에 붙음 — 편에 씀). 둘 다 발 없음, 1.1초쯤 샷 안에서 터짐

# s9 셋째 · 넷째 판 — 12-02 첫 컷 v3 「다시」: 빵 너머로 눈만 보여 몽글이 천천히 다시 말하는 입이 안 보였다(#26 눈 모양도 그대로). 얼굴 전체가 보이는 새 그림(s9v2)에서 입이 천천히 말한다
S9_SAY = ("Close shot from the start frame. ACTION: from 0 to 0.5 s Mongle sits snugly in the bread heap, smiling with happy curved eyes; "
          "from 0.5 to 2.2 s it says one short word slowly and happily — {KEY}; "
          "from 2.2 s to the end its eyes curve into deep blissful arcs, its blush glows pinker and it sinks a tiny bit deeper into the soft breads, cosy and happy. "
          "The breads stay where they are. MONGLE is alone in this shot; nobody else comes in. " + MBODY + " " + STILL)
C['s9'] = ('s9v2', 'its small felt mouth opens round and wide, closes, then opens and closes once more',
           S9_SAY.replace('{KEY}', 'its small felt mouth opens round and wide, closes, then opens and closes once more, slowly'))
D['s9'] = ('s9v2', 'its little felt mouth slowly opens wide and shuts twice',
           S9_SAY.replace('{KEY}', 'its little felt mouth slowly opens wide and shuts twice, gently, like savouring the word'))

# s8b(새 칸) — 12-02 장면 심사 v3 답 4 · 첫 컷 v3 흠 #33이 같이 짚음: 빵이 쏟아질 때 몽글 얼굴이 바뀌는 순간이 넓은 샷(s8)에 작다. 넓은 샷 뒤에 얼굴 가까이.
# s8_c는 놀란 눈에 흰자가 생겨(정본 밖) 구슬 눈 그대로인 s8_d를 넓은 샷으로 쓴다 — 여기서도 흰자 없음을 적는다.
S8B = ("Close shot from the start frame. ACTION: from 0 to 0.3 s Mongle stays tense and focused while the breads tumble down around it; "
       "at 0.3 s a soft round felt roll lands gently on the top of its dome and rolls off; at 0.5 s its glossy black bead eyes open round in surprise "
       "(they stay plain black beads with no whites) and its small mouth opens in an 'oh'; from 0.9 s {KEY}, "
       "while more breads land softly around it and pile up against its sides. The baker's felt hands keep holding the tipped basket at the top. "
       "Each bread is one clear separate felt shape and they land and stay. No crumbs, no flying bits. " + PEOPLE + " " + MBODY + " " + STILL)
C['s8b'] = ('s8b', 'its whole face bursts into a huge happy smile with rosy cheeks',
            S8B.replace('{KEY}', 'its whole face bursts into a huge happy smile with rosy cheeks and a big open mouth'))
D['s8b'] = ('s8b', 'its face lights up in a giant joyful grin',
            S8B.replace('{KEY}', 'its face lights up in a giant joyful grin with a big open mouth and pink cheeks'))
DUR = {'s8b': 3, 's8c': 5, 's6b': 3}
# s6b(새 칸) — 12-02 이해 시험 v1: sonnet · haiku · opus 셋 다 「휴지가 왜 나오는지 모르겠다」. 스캔 조건 ⑵(팡에서는 휴지가 펄럭이고 빵에서는 가만히)를 화면에 둔다.
# 친구의 「빵! 바람 없이!」 뒤에 몽글이 휴지 앞에서 또 「팡!」 — 휴지가 세게 펄럭인다. 그다음 칸(s7)의 「빵 주세요!」에서는 꼼짝 않는다. 시작 그림은 s7과 같은 휴지 앞 아주 가까이.
S6B = ("Very close shot of Mongle from the start frame. ACTION: from 0 to 0.4 s Mongle leans its dome forward toward the tissue, keeping its whole round body low and resting on the step; "
       "from 0.4 to 1.0 s its small round felt mouth opens wide and blows out one strong burst of air as it says a short word (the air itself is invisible) — {KEY}, then swings back and keeps swaying; "
       "from 1.3 s to the end Mongle blinks with its eyes squeezed shut in surprise while the tissue slowly settles. Only the friend's felt fingers holding the tissue at its top corner show at the top edge, and they stay still. "
       "Mongle has no feet and no legs. " + MBODY + " " + STILL)
C['s6b'] = ('s7', 'the white tissue flaps up hard and flutters wildly',
            S6B.replace('{KEY}', 'the white tissue flaps up hard and flutters wildly in the gust'))
D['s6b'] = ('s7', 'the thin white tissue whips up and flaps about',
            S6B.replace('{KEY}', 'the thin white tissue whips up and flaps about in the gust'))
# s8c(새 칸) — 12-02 첫 컷 v3b 「다시」: s8b에서 휴지가 사라짐(#41), s8b → s9 사이 빵 배치가 바뀜(#39). s8b와 s9를 한 샷으로 합치고 친구 손과 휴지를 오른쪽 끝에 둔다(그림 s8c)
S8C = ("Close shot from the start frame. ACTION: from 0 to 0.3 s Mongle stays tense and focused while the breads tumble down around it; "
       "at 0.3 s a soft round felt roll lands gently on the top of its dome and rolls off; at 0.5 s its glossy black bead eyes open round in surprise "
       "(they stay plain black beads with no whites) and its small mouth opens in an 'oh'; from 0.9 s its whole face bursts into a huge happy smile with rosy cheeks "
       "while more breads land softly around it and pile up against its sides; from 2.0 to 3.6 s, sitting snugly in the bread heap, it says one short word slowly and happily — {KEY}; "
       "from 3.6 s to the end its eyes curve into blissful arcs. The baker's felt hands keep holding the tipped basket at the top, and the friend's felt fingers at the right edge "
       "keep holding the single white tissue straight and still the whole time. Each bread is one clear separate felt shape and they land and stay. No crumbs, no flying bits. "
       + PEOPLE + " " + MBODY + " " + STILL)
C['s8c'] = ('s8c', 'its small felt mouth opens round, closes, then opens and closes once more, slowly',
            S8C.replace('{KEY}', 'its small felt mouth opens round, closes, then opens and closes once more, slowly'))
D['s8c'] = ('s8c', 'its tiny felt mouth opens wide and shuts two times, unhurried',
            S8C.replace('{KEY}', 'its tiny felt mouth opens wide and shuts two times, unhurried, like savouring the word'))

if len(sys.argv) > 1 and sys.argv[1] in ('c', 'd', 'e'):
    판들 = {'c': C, 'd': D, 'e': E}[sys.argv[1]]
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    for 새 in sys.argv[2:]:  # 계획에 없는 새 칸은 붙인다
        if 새 not in 계:
            계[새] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(DUR[새] * 3), 'dur': f'{DUR[새]}초', 'proj': 'omni', 'start': 판들[새][0], 'key': ''}
            지['클립'].append({'id': 새, 'prompt': ''})
    for c in 지['클립']:
        if c['id'] in sys.argv[2:]:
            start, key, text = 판들[c['id']]
            assert key in text and text.count(key) == 1, c['id']
            for bad in ('tremble', 'shake', 'shudder'):
                assert bad not in text, (c['id'], bad)
            c['prompt'] = text
            계[c['id']]['key'] = key
            계[c['id']]['start'] = start
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{sys.argv[1]} 판 글로 바꿈', sys.argv[2:])
    sys.exit(0)

LEARN = [
  {'말': '빵 주세요', '한글': '빵 주세요!', '읽기': 'ppang ju-se-yo', '뜻': 'Bread, please!', '초': 3.6, '칸': ['s7', 's8', 's8c'], '음성': ['m3', 'm3b']},
]

if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    ids = sys.argv[2:] or list(B)
    for c in 지['클립']:
        if c['id'] in ids and c['id'] in B:
            new, old, *rest = B[c['id']]
            assert old in c['prompt'], c['id']
            c['prompt'] = c['prompt'].replace(old, rest[0] if rest else new)
            assert new in c['prompt'], c['id']
            계[c['id']]['key'] = new
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', ids)
    sys.exit(0)

plan = {'_예산': 170, '_배우는말': LEARN}
for sid, sec, start, key, text in SHOTS:
    assert key in text, sid
    for bad in ('tremble', 'shake', 'shudder'):
        assert bad not in text, (sid, bad)
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E55 방 · 빵 · 팡 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')
