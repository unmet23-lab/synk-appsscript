# E56 「ㄱ ㄴ ㅁ ㅅ ㅇ — 입 모양 글자 다섯」 영상 칸 — 계획.json · 지시문.json을 쓴다. python -I -X utf8 _만들기.py  (둘째 판 글: _만들기.py b [칸…])
# 공통 글은 LAB_하루두편_설계_20261110/영상_공통글.txt 그대로(제작 절차 lab-whole-video). 샷 글에는 몇 초에 누가 무엇을 하는지.
# 몽글은 끝(s11 끝 그림 · s12) 전까지 입이 없다 — 공통 글의 「감정이 바뀌면 작은 입이 열릴 수 있다」를 샷 글에서 막는다(NOMOUTH).
# 입 인형은 마린이 든 펠트 소품이다 — 사람 입 · 잇몸 · 침으로 바뀌지 않는다. 목구멍은 매끈한 분홍 펠트 관(검은 구멍 없음).
# tremble · shake · shudder는 쓰지 않는다(흰 떨림 선 — 11-26). 굽는 영상 안의 카메라는 고정한다. 앵글은 칸을 바꿔서 움직인다.
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMON = (HERE.parent.parent / 'LAB_하루두편_설계_20261110' / '영상_공통글.txt').read_text(encoding='utf-8').strip()

MBODY = ("Mongle's sides stay smooth and round: no arms, hands, flippers or legs ever grow out of its body; it moves only by leaning, puffing, squashing and stretching its whole dome, "
         "and the scalloped bottom edge of its felt hem rests flat on the desk with nothing ever showing under it.")
NOMOUTH = ("NO MOUTH: in this shot Mongle has no mouth at all — its face is only its two glossy black bead eyes the whole time, even while it hums or strains; no mouth, no lips and no line ever opens or appears on its face.")
OTHERS = ("Marin and Kkamong keep exactly the same shapes, colours and size in every frame; Marin's small felt hands keep their shape and never melt into anything, "
          "and nobody new comes in.")
PUPPET = ("THE MOUTH PUPPET stays the same soft felt puppet in every frame: the same cherry-red felt lips, the same big smooth white felt teeth, the same smooth pink felt tongue; "
          "it never turns into a real human mouth, gums or spit, and its throat stays a smooth softly lit pink felt passage, never a dark hole.")
STILL = "The camera does not move. No steam, no smoke, no bubbles, no sparkles flying, no signs, no writing appear anywhere; the chalkboard stays blank. Nothing is drawn over the picture."

# (칸, 초, 시작 그림, 끝 그림 또는 None, key, 글)
SHOTS = [
  ('s1', 3, 's1', None, 'dome sags a little lower with a tired sigh',
   f"Wide shot of the felt study desk from the start frame. ACTION: from 0 to 1.2 s Mongle's dome sags a little lower with a tired sigh and slowly rises back, as if mumbling with its face closed; from 1.2 to 2.2 s it sags once more and the two sweat drops slide down a little; from 2.2 s to the end it stays slumped and weary. Up on the top-right corner of the chalkboard frame, Kkamong stays curled up asleep, breathing slowly, and one of its pointed ears twitches once at 2.0 s. The blank study cards on the desk do not move. {NOMOUTH} {OTHERS} {MBODY} {STILL}"),
  ('s2', 3, 's2', None, 'lifts the mouth puppet up higher with a cheerful little bounce',
   f"Medium shot from the start frame. ACTION: from 0 to 0.6 s Marin lifts the mouth puppet up higher with a cheerful little bounce; from 0.6 to 1.8 s the puppet's cherry-red lips open wide and close once, as if saying 'Look!'; from 1.8 s to the end Marin holds the puppet up proudly, its helmet bobbing once. Mongle on the left turns its whole dome toward the puppet and its bead eyes grow round with curiosity. {NOMOUTH} {PUPPET} {OTHERS} {MBODY} {STILL}"),
  ('s3', 3, 's3', None, 'press together a little tighter',
   f"Extreme close-up of the closed felt lips from the start frame. ACTION: from 0 to 0.6 s the lips stay pressed shut; from 0.6 to 2.4 s the two plump cherry-red felt lips press together a little tighter and the felt around them puffs very slightly, as if humming 'mmm' with the lips sealed; from 2.4 s to the end they stay calmly shut. The lips never open; no teeth and no tongue appear. Marin's small beige felt arms at the bottom edge hold the puppet steady. {PUPPET} {STILL}"),
  ('s4', 4, 's4', 's4e', 'the back of the tongue rises up',
   f"Medium close shot of the left-facing side cutaway of the mouth puppet from the start frame. ACTION: from 0 to 1.6 s the tongue tip stays raised, touching just behind the upper front tooth, while Marin points at it; from 1.6 to 2.4 s the tongue tip slides gently down behind the lower front teeth and the back of the tongue rises up; from 2.4 s to the end the back of the tongue stays pressed up against the back of the roof, closing the throat, and Marin's pointing hand moves over to the raised back of the tongue. Only the tongue and Marin's arm move; the lips, teeth and roof stay exactly where they are. {PUPPET} {OTHERS} {STILL}"),
  ('s6', 3, 's6', None, 'grins wide showing its two small pointed fangs',
   f"Close shot from the start frame. ACTION: from 0 to 0.8 s Kkamong flutters into place in mid-air with small flaps of its lime-green wings, cheeky and proud; from 0.8 to 2.2 s it grins wide showing its two small pointed fangs, as if hissing a playful 'sss', and bobs closer to the camera once; from 2.2 s to the end it hovers grinning. Kkamong has exactly two small pointed white felt fangs on top, no more. At the bottom-left corner Mongle's dome and bead eyes look up at Kkamong in surprise. Kkamong has no arms and no hands, only its two small wings. {NOMOUTH} {PUPPET} {OTHERS} {MBODY} {STILL}"),
  ('s7', 3, 's7', None, 'the mouth opens a little wider',
   f"Extreme close-up of the left-facing side cutaway of the mouth puppet from the start frame. ACTION: from 0 to 0.8 s the mouth opens a little wider as if saying a long 'aaah'; from 0.8 s to the end it holds wide open, the tongue lying low and flat, and the soft rosy-pink felt throat passage at the back glows gently warmer. The teeth and lips keep their shape. {PUPPET} {STILL}"),
  ('s8', 3, 's8', None, 'bounces once eagerly',
   f"Close shot of Mongle from the start frame. ACTION: from 0 to 0.8 s Mongle bounces once eagerly, its bead eyes shining; from 0.8 to 2.0 s it squeezes its whole dome tight with effort as if trying hard to make a sound, its cheeks puffing slightly; from 2.0 s to the end it relaxes and leans its dome a little to one side, puzzled. MONGLE is alone in this shot; nobody else comes in. {NOMOUTH} {MBODY} {STILL}"),
  ('s9', 3, 's9', None, 'compresses its dome down and puffs it up again',
   f"Extreme close-up of Mongle from the start frame. ACTION: from 0 to 1.6 s Mongle compresses its dome down and puffs it up again twice, straining hard with its eyes scrunched; from 1.6 s to the end it freezes in surprise, its bead eyes popping open round, and the big sweat drop slides down a little. The space above its head stays empty. MONGLE is alone in this shot; nobody else comes in. {NOMOUTH} {MBODY} {STILL}"),
  ('s10', 3, 's10', None, 'sinks a little shorter',
   f"Wide shot of the desk from the start frame. ACTION: from 0 to 1.0 s Mongle in the center sinks a little shorter as if something heavy sat on its head, its eyes drooping with embarrassment; from 1.0 s to the end it stays squashed and blushing. On the left Marin points at Mongle's face and laughs, its helmet bobbing; on the right Kkamong rocks back and forth with laughter, its wings flapping. The tall empty space above Mongle's head stays completely empty. {NOMOUTH} {PUPPET} {OTHERS} {MBODY} {STILL}"),
  ('s11', 3, 's11', 's11e', 'a round felt mouth opens wide',
   f"Extreme close-up of Mongle from the start frame. ACTION: from 0 to 1.0 s Mongle puffs its dome up even rounder and fuller, its eyes squeezed angrily; from 1.0 to 1.4 s, for the very first time, a round felt mouth opens wide in the lower middle of its face as it shouts 'AH!', and its bead eyes pop open round; from 1.4 s to the end it holds the wide-open mouth and the tall stretched dome. Before 1.0 s its face has no mouth at all. Its open eyes stay plain glossy black beads with no whites. MONGLE is alone in this shot; nobody else comes in. {MBODY} {STILL}"),
  ('s12', 5, 's12', None, 'its small round mouth closes and opens once',
   f"Medium close shot from the start frame. ACTION: from 0 to 1.0 s Mongle stays frozen in amazement with its small round felt mouth open; from 1.0 to 1.6 s its small round mouth closes and opens once, as if saying a short word; from 1.6 to 3.0 s it leans its dome slowly forward in wonder, eyes round; from 3.0 s to the end it stays still and amazed. Behind it Marin leans in with wide yellow lens eyes, and Kkamong on the right lifts its wings in surprise and gives one happy flap at 3.0 s. Mongle's mouth stays the same simple dark-rose felt mouth and never grows teeth or lips. {PUPPET} {OTHERS} {MBODY} {STILL}"),
]

# 둘째 판(b) — 같은 샷을 낱말만 바꾼 글과 새 key로 한 판 더(제작 절차 lab-two-takes)
B = {
  's1': ('dome droops a bit lower with a weary sigh', 'dome sags a little lower with a tired sigh'),
  's2': ('raises the mouth puppet higher with a happy little hop', 'lifts the mouth puppet up higher with a cheerful little bounce'),
  's3': ('squeeze together a bit more firmly', 'press together a little tighter'),
  's4': ('the rear of the tongue lifts up', 'the back of the tongue rises up'),
  's6': ('smiles broadly to show its two small pointed fangs', 'grins wide showing its two small pointed fangs'),
  's7': ('the mouth stretches open a bit more', 'the mouth opens a little wider'),
  's8': ('hops once with excitement', 'bounces once eagerly'),
  's9': ('squashes its dome down and swells it up again', 'compresses its dome down and puffs it up again'),
  's10': ('slumps down a little lower', 'sinks a little shorter'),
  's11': ('a round felt mouth bursts wide open', 'a round felt mouth opens wide'),
  's12': ('its little round mouth shuts and opens once', 'its small round mouth closes and opens once'),
}

LEARN = [
  {'말': '입… 있었어', '한글': '입… 있었어?!', '읽기': 'ip… i-sseo-sseo?!', '뜻': 'I HAD a mouth?!', '초': 4.0, '칸': ['s12'], '음성': ['m5', 'm5b']},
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

plan = {'_예산': 240, '_배우는말': LEARN}
for sid, sec, start, end, key, text in SHOTS:
    assert key in text and text.count(key) == 1, sid
    for bad in ('tremble', 'shake', 'shudder'):
        assert bad not in text, (sid, bad)
    p = {'model': 'Omni 1.2 Flash', 'n': 1, 'cost': str(sec * 3), 'dur': f'{sec}초', 'proj': 'omni', 'start': start, 'key': key}
    if end:
        p['end'] = end
    plan[sid] = p
(HERE / '계획.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(HERE / '지시문.json').write_text(json.dumps({
  '모델': 'E56 ㄱ ㄴ ㅁ ㅅ ㅇ — LAB 편 전체를 영상으로(제작 절차 lab-whole-video). 공통 글은 영상_공통글.txt 그대로',
  '공통': COMMON,
  '클립': [{'id': s[0], 'prompt': s[5]} for s in SHOTS],
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('계획 · 지시문 씀', sum(s[1] * 3 for s in SHOTS), '크레딧(한 판)')
