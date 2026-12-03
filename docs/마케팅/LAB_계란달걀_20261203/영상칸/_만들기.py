# E60 「계란 · 달걀」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py  (둘째 판 글: _만들기.py b [칸…])
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글 몸 문장을 몽글이 나오는 샷마다 붙인다. tremble · shake · shudder는 쓰지 않는다(흰 떨림 선 — 11-26). 김 · 연기 · 지글 거품 없음.
# 몽글 · 까몽은 팔이 없다 — 달걀은 마린이 깨고, 에그타르트는 까몽 머리 위에 얹혀 있다. 몽글은 기울기 · 부풀기 · 납작해지기 · 들썩이기로만.
# 굽는 영상 안의 카메라는 고정한다. 앵글은 칸을 바꿔서 움직인다. 무늬 금지 — 빙글빙글 눈 · 별 · 소용돌이 없음.
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by leaning, puffing, squashing and stretching its whole dome, "
         "and the scalloped bottom edge of its felt hem rests flat on the counter with nothing ever showing under it.")
OTHERS = ("Marin and Kkamong keep exactly the same shapes, colours and size in every frame; Marin's small felt hands keep their shape and never melt into anything, "
          "and nobody new comes in.")
STILL = "The camera does not move. No steam, no smoke, no bubbles, no sparkles flying, no signs, no writing appear anywhere; the carton labels stay blank. Nothing is drawn over the picture."

SHOTS = [
  ('s1', 3, 's1', 'turns its dome toward the right egg carton and looks at it, puzzled',
   f"Wide shot of the felt kitchen counter from the start frame. ACTION: from 0 to 1.0 s Mongle turns its dome toward the left egg carton and looks at it; from 1.0 to 2.0 s it turns its dome toward the right egg carton and looks at it, puzzled, its small felt mouth opening once as if asking; from 2.0 s to the end it tilts its dome slightly in confusion and the small sweat drop slides a little. Marin on the right watches with friendly curved yellow eyes and gives one small nod at 1.5 s. The two cartons stay closed and do not move. {OTHERS} {MBODY} {STILL}"),
  ('s2', 3, 's2', 'tilts its whole dome slowly to one side',
   f"Close shot of Mongle from the start frame. ACTION: from 0 to 1.2 s Mongle tilts its whole dome slowly to one side, its small wavy felt mouth opening and closing once as if asking a question; from 1.2 s to the end it stays tilted, its bead eyes blink once and the sweat drop slides down a little. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s3', 3, 's3', 'taps both eggs gently on the rim of the pan at the same time',
   f"Medium shot at the stove from the start frame. ACTION: from 0 to 0.8 s Marin lifts both white felt eggs a little higher over the empty black frying pan with a cheerful little bounce; from 0.8 to 1.3 s it taps both eggs gently on the rim of the pan at the same time; at 1.3 s both eggs open neatly and from 1.3 to 2.2 s two eggs slide down into the pan side by side, each settling as one smooth white felt round with one smooth golden felt yolk; from 2.2 s to the end Marin lowers its empty hands and Mongle leans in closer with wide round eyes. The two eggs land apart with a clear gap of black pan between them: two separate white rounds, each with its own single yolk, and they never merge into one. Nothing splashes and no shell pieces fall. {OTHERS} {MBODY} {STILL}"),
  ('s4', 3, 's4', 'its eyes pop open even rounder in astonishment',
   f"Extreme close-up of the frying pan from the start frame. ACTION: the two fried eggs stay exactly the same and do not change at all; from 0 to 1.0 s Mongle's bead eyes at the bottom-left edge look from the left egg to the right egg and back; from 1.0 to 1.5 s its eyes pop open even rounder in astonishment and its dome rises a little higher over the rim of the pan; from 1.5 s to the end a small round felt mouth opens in surprise. Mongle stays low in the bottom-left corner, outside the pan, the whole time: it never climbs into the pan and never covers either egg, so both eggs stay fully visible to the last frame. Its open eyes stay plain glossy black beads with no whites. MONGLE is the only character in this shot. {MBODY} {STILL}"),
  ('s5', 5, 's5', 'gestures with one small arm toward the frying pan, then toward the two egg cartons',
   f"Medium two-shot from the start frame. ACTION: from 0 to 1.8 s Marin turns to Mongle and gestures with one small arm toward the frying pan, then toward the two egg cartons, explaining warmly with a cheerful nod, its helmet bobbing as it talks; from 1.8 to 2.2 s it pauses and smiles; from 2.2 to 4.0 s it gestures once more, slowly, toward the pan and then the cartons, nodding gently; from 4.0 s to the end it stands smiling. Mongle listens the whole time, nodding its dome slowly twice with round attentive eyes and a light blush. The eggs and cartons do not move. {OTHERS} {MBODY} {STILL}"),
  ('s6', 3, 's6', 'bounces once proudly',
   f"Close shot of Mongle from the start frame. ACTION: from 0 to 0.6 s Mongle's eyes stay curved into happy arcs; from 0.6 to 1.8 s it bounces once proudly and its small open smiling felt mouth opens and closes as if saying something cheerful; from 1.8 s to the end it stays puffed up proudly with bright pink blush. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s7', 3, 's7', 'flutters a little closer toward Mongle',
   f"Medium shot from the start frame. ACTION: from 0 to 1.0 s Kkamong flutters a little closer toward Mongle with small flaps of its lime-green wings, the single egg tart staying balanced on top of its head; from 1.0 to 2.0 s it hovers in front of Mongle, grinning proudly, and its small mouth opens wide as if announcing something; from 2.0 s to the end it bobs gently in the air. Mongle turns its dome toward Kkamong, its eyes going round. The egg tart stays one single tart on Kkamong's head and never falls or slides. Kkamong has no arms and no hands, only its two small wings. {OTHERS} {MBODY} {STILL}"),
  ('s8', 3, 's8', 'stretches up even taller in shock',
   f"Extreme close-up of Mongle from the start frame. ACTION: from 0 to 0.4 s Mongle's dome stretches up even taller in shock; from 0.4 to 1.6 s its small round wobbly felt mouth opens and closes twice as if shouting a question; from 1.6 s to the end it stays frozen in shock while the two sweat drops slide down a little. Its open eyes stay plain glossy black beads with no whites. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s9', 4, 's9', 'stays squashed flat and dizzy between the frying pan and the egg tart plate',
   f"Wide shot from the start frame. ACTION: from 0 s to the end Mongle stays squashed flat and dizzy between the frying pan and the egg tart plate, swaying its flattened dome very slightly from side to side with its eyes squeezed shut, its small wobbly felt mouth murmuring softly; behind it Marin laughs kindly, its helmet bobbing, and Kkamong sits grinning and flicks its tail once at 2.0 s. The two fried eggs and the single egg tart stay exactly where they are. No spinning, no swirls, no stars. {OTHERS} {MBODY} {STILL}"),
]

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes)
B = {
  's1': ('swivels its dome to the right egg carton and stares at it, baffled', 'turns its dome toward the right egg carton and looks at it, puzzled'),
  's2': ('leans its whole dome slowly over to one side', 'tilts its whole dome slowly to one side'),
  's3': ('knocks both eggs softly on the edge of the pan together', 'taps both eggs gently on the rim of the pan at the same time'),
  's4': ('its eyes grow even bigger and rounder in amazement', 'its eyes pop open even rounder in astonishment'),
  's5': ('points one small arm at the frying pan, then at the two egg cartons', 'gestures with one small arm toward the frying pan, then toward the two egg cartons'),
  's6': ('hops once with pride', 'bounces once proudly'),
  's7': ('glides a little nearer to Mongle', 'flutters a little closer toward Mongle'),
  's8': ('shoots up even taller in disbelief', 'stretches up even taller in shock'),
  's9': ('lies flattened and woozy between the frying pan and the egg tart plate', 'stays squashed flat and dizzy between the frying pan and the egg tart plate'),
}

# 셋째 판(c) — python -I -X utf8 _만들기.py c 칸… : 시작 그림과 글을 통째로 바꾼다
# s4: 첫 판은 1.5초부터 몽글이 팬에 올라가 왼쪽 알을 가렸고(받음 s4_a), 둘째 판은 노른자에 검은 점이 생겨 눈처럼 보이고 몽글 눈에 흰 테가 났다(s4_b).
# 몽글 몸은 움직이지 않고 눈만 커지게, 노른자는 아무것도 없는 매끈한 판으로 적는다. 12-03 09:10 첫 접수(s4r3)는 「비정상적인 활동」으로 실패해 낱말을 바꿔 다시 낸다.
C = {
  's4': ('s4', 'only its two glossy bead eyes slowly grow a little bigger and rounder',
         "Extreme close-up of the frying pan from the start frame. ACTION: the whole picture stays almost still; the two fried eggs stay exactly the same the whole time — each yolk stays one plain smooth golden felt dome with nothing on it, no dots, no marks, no faces; "
         "from 0 to 1.0 s Mongle at the bottom-left corner looks from the left egg to the right egg; from 1.0 to 1.6 s only its two glossy bead eyes slowly grow a little bigger and rounder in astonishment while its body stays exactly where it is; from 1.6 s to the end a small round felt mouth opens in surprise. "
         f"Mongle's body never moves up or forward, never climbs into the pan and never covers either egg. Its eyes stay solid glossy black beads with no white rims, no whites and no highlights drawn as white circles. MONGLE is the only character in this shot. {MBODY} {STILL}"),
  # s6: 첫 판(s6_a)은 0.5초부터 몽글 옆구리에 작은 팔이 돋았다 — 「통통 튄다」가 몸을 띄우며 팔을 불렀다. 제자리에서 몸만 부풀었다 가라앉는다
  's6': ('s6', 'swells up a little taller with pride and settles back down',
         "Close shot of Mongle from the start frame. ACTION: from 0 to 0.6 s Mongle's eyes stay curved into happy arcs; from 0.6 to 1.8 s its whole round dome swells up a little taller with pride and settles back down while its small open smiling felt mouth opens and closes as if saying something cheerful; from 1.8 s to the end it stays still and proud with bright pink blush. "
         f"Mongle stays seated on the counter the whole time and never leaves it. Its sides stay perfectly smooth and round: nothing sticks out of them, no arms, no hands, no stubs, no flippers. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
}

if len(sys.argv) > 1 and sys.argv[1] == 'c':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    for c in 지['클립']:
        if c['id'] in sys.argv[2:]:
            start, key, text = C[c['id']]
            assert key in text and text.count(key) == 1, c['id']
            for bad in ('tremble', 'shake', 'shudder'):
                assert bad not in text, (c['id'], bad)
            c['prompt'] = text
            계[c['id']]['key'] = key
            계[c['id']]['start'] = start
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('셋째 판(c) 글로 바꿈', sys.argv[2:])
    sys.exit(0)

LEARN = [
  {'말': '계란, 달걀, 같은 거야', '한글': '계란 = 달걀', '읽기': 'gye-ran = dal-gyal', '뜻': 'Same egg, two names!', '초': 3.8, '칸': ['s5'], '음성': ['r2', 'r2b']},
]

if len(sys.argv) > 1 and sys.argv[1] == 'b':
    지 = json.loads((HERE / '지시문.json').read_text(encoding='utf-8'))
    계 = json.loads((HERE / '계획.json').read_text(encoding='utf-8'))
    ids = sys.argv[2:] or list(B)
    for c in 지['클립']:
        if c['id'] in ids and c['id'] in B:
            new, old = B[c['id']]
            assert old in c['prompt'], c['id']
            c['prompt'] = c['prompt'].replace(old, new)
            assert new in c['prompt'] and c['prompt'].count(new) == 1, c['id']
            계[c['id']]['key'] = new
    (HERE / '지시문.json').write_text(json.dumps(지, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (HERE / '계획.json').write_text(json.dumps(계, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('둘째 판(b) 글로 바꿈', ids)
    sys.exit(0)

plan = {'_예산': 100, '_배우는말': LEARN}
for sid, sec, start, key, text in SHOTS:
    assert key in text and text.count(key) == 1, sid
    for bad in ('tremble', 'shake', 'shudder'):
        assert bad not in text, (sid, bad)
    plan[sid] = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E60 계란 · 달걀 — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[4]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')
